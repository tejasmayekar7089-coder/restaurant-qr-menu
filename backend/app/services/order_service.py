from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
import math
import uuid

from sqlalchemy import case, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AppError
from app.core.money import calculate_order_totals, quantize_money
from app.core.security import (
    generate_opaque_token,
    hash_canonical_payload,
    hash_token,
    verify_token_hash,
)
from app.models import MenuItem, Order, OrderItem, Restaurant, WaiterRequest
from app.schemas.order import (
    AdminDashboardOut,
    LinkedWaiterSummaryOut,
    OrderCreateIn,
    OrderCreateResponse,
    OrderItemIn,
    OrderItemOut,
    OrderOut,
    PaginatedOrdersOut,
)
from app.services.restaurant_service import resolve_active_table, resolve_restaurant

logger = logging.getLogger(__name__)

ORDER_STATUSES = (
    "RECEIVED",
    "ACCEPTED",
    "PREPARING",
    "READY",
    "SERVED",
    "COMPLETED",
)
ORDER_STATUS_INDEX = {status: idx for idx, status in enumerate(ORDER_STATUSES)}
RECOVERY_TTL_MINUTES = 15
MAX_ITEM_QUANTITY = 50


def resolve_and_price_items(
    db: Session,
    restaurant_id: uuid.UUID,
    raw_items: list[OrderItemIn],
) -> tuple[list[tuple[MenuItem, int, Decimal]], Decimal]:
    """Validate submitted items against PostgreSQL menu_items and price from DB."""
    if not raw_items:
        raise AppError(
            "Your cart is empty. Add at least one dish before submitting.",
            code="EMPTY_CART",
            status_code=400,
        )

    merged_quantities: dict[uuid.UUID, int] = {}
    ordered_menu_items: dict[uuid.UUID, MenuItem] = {}

    for entry in raw_items:
        raw_id = entry.dish_id.strip()
        if not raw_id:
            raise AppError("Invalid menu item identifier.", code="INVALID_ITEM", status_code=400)

        parsed_uuid: uuid.UUID | None = None
        try:
            parsed_uuid = uuid.UUID(raw_id)
        except ValueError:
            parsed_uuid = None

        if parsed_uuid is not None:
            menu_item = db.execute(
                select(MenuItem).where(
                    MenuItem.id == parsed_uuid,
                    MenuItem.restaurant_id == restaurant_id,
                )
            ).scalar_one_or_none()
        else:
            menu_item = db.execute(
                select(MenuItem).where(
                    MenuItem.slug == raw_id.lower(),
                    MenuItem.restaurant_id == restaurant_id,
                )
            ).scalar_one_or_none()

        if not menu_item or menu_item.is_archived:
            raise AppError(
                f"Dish '{raw_id}' does not exist on this restaurant's menu.",
                code="UNKNOWN_DISH",
                status_code=400,
            )
        if not menu_item.is_available:
            raise AppError(
                f"'{menu_item.name}' is currently unavailable. Please remove it from your cart.",
                code="UNAVAILABLE_DISH",
                status_code=400,
            )

        next_qty = merged_quantities.get(menu_item.id, 0) + entry.quantity
        if next_qty < 1 or next_qty > MAX_ITEM_QUANTITY:
            raise AppError(
                f"Quantity for '{menu_item.name}' must be between 1 and {MAX_ITEM_QUANTITY}.",
                code="INVALID_QUANTITY",
                status_code=400,
            )
        merged_quantities[menu_item.id] = next_qty
        ordered_menu_items[menu_item.id] = menu_item

    priced_lines: list[tuple[MenuItem, int, Decimal]] = []
    subtotal = Decimal("0.00")
    for menu_id, qty in merged_quantities.items():
        menu_item = ordered_menu_items[menu_id]
        unit_price = quantize_money(menu_item.price)
        line_total = quantize_money(unit_price * qty)
        subtotal += line_total
        priced_lines.append((menu_item, qty, line_total))

    return priced_lines, quantize_money(subtotal)


def _to_order_out(order: Order, restaurant: Restaurant) -> OrderOut:
    linked_summary = None
    if order.waiter_request is not None:
        linked_summary = LinkedWaiterSummaryOut(
            id=order.waiter_request.id,
            request_number=order.waiter_request.request_number,
            request_type=order.waiter_request.request_type,
            status=order.waiter_request.status,
            assigned_waiter_name=order.waiter_request.assigned_waiter_name,
        )

    return OrderOut(
        id=order.id,
        restaurant_id=order.restaurant_id,
        restaurant_slug=restaurant.slug,
        restaurant_name=restaurant.name,
        table_id=order.table_id,
        table_number=order.table_number,
        order_number=order.order_number,
        order_type=order.order_type,
        status=order.status,
        subtotal=order.subtotal,
        gst_rate=order.gst_rate,
        gst_amount=order.gst_amount,
        total_amount=order.total_amount,
        notes=order.notes,
        waiter_request_id=order.waiter_request_id,
        assigned_waiter_name=order.assigned_waiter_name,
        linked_waiter_request=linked_summary,
        items=[
            OrderItemOut(
                id=item.id,
                menu_item_id=item.menu_item_id,
                dish_slug=item.dish_slug,
                dish_name_snapshot=item.dish_name_snapshot,
                dietary_snapshot=item.dietary_snapshot,
                quantity=item.quantity,
                unit_price_snapshot=item.unit_price_snapshot,
                line_total=item.line_total,
            )
            for item in order.items
        ],
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


def _load_order_with_relations(db: Session, order_id: uuid.UUID) -> Order:
    return db.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.waiter_request))
        .where(Order.id == order_id)
    ).scalar_one()


def _canonical_order_payload(
    *,
    restaurant_id: uuid.UUID,
    table_id: uuid.UUID,
    order_type: str,
    notes: str,
    priced_lines: list[tuple[MenuItem, int, Decimal]],
) -> str:
    return hash_canonical_payload(
        {
            "restaurant_id": str(restaurant_id),
            "table_id": str(table_id),
            "order_type": order_type,
            "notes": notes,
            "items": sorted(
                [{"id": str(m.id), "qty": qty} for m, qty, _ in priced_lines],
                key=lambda x: x["id"],
            ),
        }
    )


def _handle_idempotent_order_replay(
    db: Session,
    existing: Order,
    restaurant: Restaurant,
    payload_hash: str,
    recovery_secret: str | None,
) -> OrderCreateResponse:
    if existing.idempotency_payload_hash and existing.idempotency_payload_hash != payload_hash:
        raise AppError(
            "Idempotency key was already used with a different order payload.",
            code="IDEMPOTENCY_CONFLICT",
            status_code=409,
        )

    now = datetime.now(timezone.utc)
    if (
        recovery_secret
        and existing.recovery_token_hash
        and existing.recovery_expires_at is not None
        and now <= existing.recovery_expires_at
        and verify_token_hash(recovery_secret, existing.recovery_token_hash)
    ):
        fresh_token = generate_opaque_token()
        existing.tracking_token_hash = hash_token(fresh_token)
        existing.recovery_token_hash = None
        existing.recovery_expires_at = None
        db.commit()
        loaded = _load_order_with_relations(db, existing.id)
        return OrderCreateResponse(
            order=_to_order_out(loaded, restaurant),
            tracking_token=fresh_token,
            duplicate=True,
            recovered=True,
        )

    loaded = _load_order_with_relations(db, existing.id)
    return OrderCreateResponse(
        order=_to_order_out(loaded, restaurant),
        tracking_token=None,
        duplicate=True,
        recovered=False,
    )


def create_direct_order(
    db: Session,
    payload: OrderCreateIn,
    *,
    header_idempotency_key: str | None = None,
    header_recovery_secret: str | None = None,
) -> OrderCreateResponse:
    clean_order_type = payload.order_type.strip().upper()
    if clean_order_type != "DIRECT":
        raise AppError(
            "Direct order endpoint only accepts order_type DIRECT.",
            code="INVALID_ORDER_TYPE",
            status_code=400,
        )

    idem_key = (header_idempotency_key or payload.idempotency_key or "").strip() or None
    recovery_secret = (header_recovery_secret or payload.recovery_secret or "").strip() or None
    clean_notes = payload.notes.strip()

    restaurant = resolve_restaurant(db, payload.restaurant_id, for_update=True, require_active=True)
    if not restaurant.is_open:
        raise AppError(
            f"{restaurant.name} is currently closed for new orders.",
            code="RESTAURANT_CLOSED",
            status_code=409,
        )

    table = resolve_active_table(db, restaurant.id, payload.table_number)
    priced_lines, subtotal = resolve_and_price_items(db, restaurant.id, payload.items)
    payload_hash = _canonical_order_payload(
        restaurant_id=restaurant.id,
        table_id=table.id,
        order_type="DIRECT",
        notes=clean_notes,
        priced_lines=priced_lines,
    )

    if idem_key:
        existing = db.execute(
            select(Order).where(
                Order.restaurant_id == restaurant.id,
                Order.idempotency_key == idem_key,
            )
        ).scalar_one_or_none()
        if existing is not None:
            return _handle_idempotent_order_replay(
                db, existing, restaurant, payload_hash, recovery_secret
            )

    subtotal_q, gst_q, total_q = calculate_order_totals(subtotal, restaurant.gst_rate)
    seq_val = restaurant.next_order_seq
    restaurant.next_order_seq = seq_val + 1
    order_number = f"#ORD-{seq_val}"

    raw_tracking_token = generate_opaque_token()
    now = datetime.now(timezone.utc)
    order = Order(
        restaurant_id=restaurant.id,
        table_id=table.id,
        table_number=table.table_number,
        order_number=order_number,
        order_type="DIRECT",
        status="RECEIVED",
        subtotal=subtotal_q,
        gst_rate=restaurant.gst_rate,
        gst_amount=gst_q,
        total_amount=total_q,
        notes=clean_notes,
        tracking_token_hash=hash_token(raw_tracking_token),
        idempotency_key=idem_key,
        idempotency_payload_hash=payload_hash if idem_key else None,
        recovery_token_hash=hash_token(recovery_secret) if (idem_key and recovery_secret) else None,
        recovery_expires_at=(
            now + timedelta(minutes=RECOVERY_TTL_MINUTES)
            if (idem_key and recovery_secret)
            else None
        ),
    )
    db.add(order)
    db.flush()

    for menu_item, qty, line_total in priced_lines:
        db.add(
            OrderItem(
                order_id=order.id,
                restaurant_id=restaurant.id,
                menu_item_id=menu_item.id,
                dish_slug=menu_item.slug,
                dish_name_snapshot=menu_item.name,
                dietary_snapshot=menu_item.dietary,
                quantity=qty,
                unit_price_snapshot=quantize_money(menu_item.price),
                line_total=line_total,
            )
        )

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if idem_key:
            existing = db.execute(
                select(Order).where(
                    Order.restaurant_id == restaurant.id,
                    Order.idempotency_key == idem_key,
                )
            ).scalar_one_or_none()
            if existing is not None:
                return _handle_idempotent_order_replay(
                    db, existing, restaurant, payload_hash, recovery_secret
                )
        raise AppError(
            "Unable to save order due to a database constraint conflict.",
            code="ORDER_CONFLICT",
            status_code=409,
        ) from exc

    loaded = _load_order_with_relations(db, order.id)
    logger.info(
        "Direct order created: order_id=%s order_number=%s restaurant=%s table=%s",
        loaded.id,
        loaded.order_number,
        restaurant.slug,
        table.table_number,
    )
    return OrderCreateResponse(
        order=_to_order_out(loaded, restaurant),
        tracking_token=raw_tracking_token,
        duplicate=False,
        recovered=False,
    )


def get_order_by_tracking_token(db: Session, tracking_token: str) -> OrderOut:
    raw = (tracking_token or "").strip()
    if len(raw) < 16:
        raise AppError("Order not found.", code="ORDER_NOT_FOUND", status_code=404)

    token_digest = hash_token(raw)
    order = db.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.waiter_request))
        .where(Order.tracking_token_hash == token_digest)
    ).scalar_one_or_none()

    if not order:
        raise AppError("Order not found.", code="ORDER_NOT_FOUND", status_code=404)

    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == order.restaurant_id)
    ).scalar_one()
    return _to_order_out(order, restaurant)


# ---------------------------------------------------------------------------
# Admin Order Queries & Mutations
# ---------------------------------------------------------------------------


def get_admin_dashboard(db: Session, restaurant: Restaurant) -> AdminDashboardOut:
    order_stats = db.execute(
        select(
            func.count(Order.id).label("total_orders"),
            func.coalesce(
                func.sum(case((Order.order_type == "DIRECT", 1), else_=0)), 0
            ).label("direct_orders"),
            func.coalesce(
                func.sum(case((Order.order_type == "WAITER_ASSISTED", 1), else_=0)), 0
            ).label("waiter_assisted_orders"),
            func.coalesce(
                func.sum(case((Order.status == "PREPARING", 1), else_=0)), 0
            ).label("preparing_orders"),
            func.coalesce(
                func.sum(
                    case((Order.status.in_(("RECEIVED", "ACCEPTED")), 1), else_=0)
                ),
                0,
            ).label("queued_orders"),
            func.coalesce(
                func.sum(case((Order.status == "READY", 1), else_=0)), 0
            ).label("ready_orders"),
            func.coalesce(
                func.sum(
                    case((Order.status.in_(("SERVED", "COMPLETED")), 1), else_=0)
                ),
                0,
            ).label("served_or_completed_orders"),
            func.coalesce(
                func.sum(case((Order.status != "COMPLETED", 1), else_=0)), 0
            ).label("active_orders_count"),
        ).where(Order.restaurant_id == restaurant.id)
    ).one()

    req_stats = db.execute(
        select(
            func.count(WaiterRequest.id).label("pending_waiter_requests"),
            func.coalesce(
                func.sum(
                    case((WaiterRequest.request_type == "CART_REVIEW", 1), else_=0)
                ),
                0,
            ).label("pending_cart_reviews"),
        ).where(
            WaiterRequest.restaurant_id == restaurant.id,
            WaiterRequest.status != "COMPLETED",
        )
    ).one()

    recent_orders = (
        db.execute(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.waiter_request))
            .where(Order.restaurant_id == restaurant.id)
            .order_by(Order.created_at.desc())
            .limit(5)
        )
        .scalars()
        .all()
    )

    pending_total = int(req_stats.pending_waiter_requests or 0)
    pending_cart = int(req_stats.pending_cart_reviews or 0)

    return AdminDashboardOut(
        restaurant_id=restaurant.id,
        restaurant_slug=restaurant.slug,
        restaurant_name=restaurant.name,
        total_orders=int(order_stats.total_orders or 0),
        direct_orders=int(order_stats.direct_orders or 0),
        waiter_assisted_orders=int(order_stats.waiter_assisted_orders or 0),
        pending_waiter_requests=pending_total,
        pending_cart_reviews=pending_cart,
        pending_assistance=max(0, pending_total - pending_cart),
        preparing_orders=int(order_stats.preparing_orders or 0),
        queued_orders=int(order_stats.queued_orders or 0),
        ready_orders=int(order_stats.ready_orders or 0),
        served_or_completed_orders=int(order_stats.served_or_completed_orders or 0),
        active_orders_count=int(order_stats.active_orders_count or 0),
        recent_orders=[_to_order_out(o, restaurant) for o in recent_orders],
    )


def list_admin_orders(
    db: Session,
    restaurant: Restaurant,
    *,
    page: int = 1,
    page_size: int = 20,
    status_filter: str | None = None,
    order_type_filter: str | None = None,
    search_q: str | None = None,
) -> PaginatedOrdersOut:
    filters = [Order.restaurant_id == restaurant.id]

    clean_status = (status_filter or "").strip().upper()
    if clean_status and clean_status != "ALL":
        if clean_status not in ORDER_STATUS_INDEX:
            raise AppError(
                f"Invalid order status filter '{clean_status}'.",
                code="INVALID_STATUS",
                status_code=400,
            )
        filters.append(Order.status == clean_status)

    clean_type = (order_type_filter or "").strip().upper()
    if clean_type and clean_type != "ALL":
        if clean_type not in ("DIRECT", "WAITER_ASSISTED"):
            raise AppError(
                f"Invalid order type filter '{clean_type}'.",
                code="INVALID_ORDER_TYPE",
                status_code=400,
            )
        filters.append(Order.order_type == clean_type)

    clean_q = (search_q or "").strip()
    if clean_q:
        like_term = f"%{clean_q}%"
        filters.append(
            or_(
                Order.order_number.ilike(like_term),
                Order.table_number.ilike(like_term),
            )
        )

    total = int(
        db.execute(select(func.count(Order.id)).where(*filters)).scalar_one()
    )
    offset = (page - 1) * page_size
    orders = (
        db.execute(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.waiter_request))
            .where(*filters)
            .order_by(Order.created_at.desc())
            .offset(offset)
            .limit(page_size)
        )
        .scalars()
        .all()
    )

    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    return PaginatedOrdersOut(
        items=[_to_order_out(o, restaurant) for o in orders],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_admin_order_detail(
    db: Session,
    restaurant: Restaurant,
    order_id: uuid.UUID,
) -> OrderOut:
    order = db.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.waiter_request))
        .where(Order.id == order_id, Order.restaurant_id == restaurant.id)
    ).scalar_one_or_none()
    if not order:
        raise AppError("Order not found.", code="ORDER_NOT_FOUND", status_code=404)
    return _to_order_out(order, restaurant)


def update_admin_order_status(
    db: Session,
    restaurant: Restaurant,
    order_id: uuid.UUID,
    next_status_raw: str,
) -> OrderOut:
    next_status = next_status_raw.strip().upper()
    if next_status not in ORDER_STATUS_INDEX:
        raise AppError(
            f"Unsupported kitchen status '{next_status_raw}'.",
            code="INVALID_STATUS",
            status_code=400,
        )

    order = db.execute(
        select(Order)
        .where(Order.id == order_id, Order.restaurant_id == restaurant.id)
        .with_for_update()
    ).scalar_one_or_none()
    if not order:
        raise AppError("Order not found.", code="ORDER_NOT_FOUND", status_code=404)

    current_idx = ORDER_STATUS_INDEX[order.status]
    next_idx = ORDER_STATUS_INDEX[next_status]
    if next_idx <= current_idx:
        raise AppError(
            f"Cannot move order status from {order.status} to {next_status}.",
            code="INVALID_TRANSITION",
            status_code=409,
        )

    order.status = next_status
    db.commit()
    loaded = _load_order_with_relations(db, order.id)
    logger.info(
        "Order status updated: order_id=%s status=%s restaurant=%s",
        loaded.id,
        loaded.status,
        restaurant.slug,
    )
    return _to_order_out(loaded, restaurant)
