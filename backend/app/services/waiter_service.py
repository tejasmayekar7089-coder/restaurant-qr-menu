from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
import math
import uuid

from sqlalchemy import func, select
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
from app.models import Order, OrderItem, Restaurant, WaiterRequest, WaiterRequestItem
from app.schemas.waiter import (
    PaginatedWaiterRequestsOut,
    WaiterConfirmOrderResponse,
    WaiterRequestCreateIn,
    WaiterRequestCreateResponse,
    WaiterRequestItemOut,
    WaiterRequestOut,
    WaiterRequestUpdateIn,
)
from app.services.order_service import _load_order_with_relations, _to_order_out, resolve_and_price_items
from app.services.restaurant_service import resolve_active_table, resolve_restaurant

logger = logging.getLogger(__name__)

WAITER_REQUEST_TYPES = ("ASSISTANCE_ONLY", "CART_REVIEW")
WAITER_REQUEST_STATUSES = (
    "SENT",
    "ACCEPTED",
    "ASSIGNED",
    "ON_THE_WAY",
    "COMPLETED",
)
WAITER_STATUS_INDEX = {status: idx for idx, status in enumerate(WAITER_REQUEST_STATUSES)}
RECOVERY_TTL_MINUTES = 15


def _to_waiter_request_out(
    req: WaiterRequest,
    restaurant: Restaurant,
) -> WaiterRequestOut:
    linked = req.linked_order
    return WaiterRequestOut(
        id=req.id,
        restaurant_id=req.restaurant_id,
        restaurant_slug=restaurant.slug,
        restaurant_name=restaurant.name,
        table_id=req.table_id,
        table_number=req.table_number,
        request_number=req.request_number,
        request_type=req.request_type,
        status=req.status,
        note=req.note,
        assigned_waiter_name=req.assigned_waiter_name,
        gst_rate=req.gst_rate,
        estimated_subtotal=req.estimated_subtotal,
        estimated_gst=req.estimated_gst,
        estimated_total=req.estimated_total,
        linked_order_id=linked.id if linked else None,
        linked_order_number=linked.order_number if linked else None,
        linked_order_status=linked.status if linked else None,
        items=[
            WaiterRequestItemOut(
                id=item.id,
                menu_item_id=item.menu_item_id,
                dish_slug=item.dish_slug,
                dish_name_snapshot=item.dish_name_snapshot,
                dietary_snapshot=item.dietary_snapshot,
                quantity=item.quantity,
                unit_price_snapshot=item.unit_price_snapshot,
                line_total=item.line_total,
            )
            for item in req.items
        ],
        created_at=req.created_at,
        updated_at=req.updated_at,
    )


def _load_waiter_request_with_relations(db: Session, request_id: uuid.UUID) -> WaiterRequest:
    return db.execute(
        select(WaiterRequest)
        .options(selectinload(WaiterRequest.items), selectinload(WaiterRequest.linked_order))
        .where(WaiterRequest.id == request_id)
    ).scalar_one()


def _canonical_waiter_payload(
    *,
    restaurant_id: uuid.UUID,
    table_id: uuid.UUID,
    request_type: str,
    note: str,
    items: list[tuple[uuid.UUID, int]],
) -> str:
    return hash_canonical_payload(
        {
            "restaurant_id": str(restaurant_id),
            "table_id": str(table_id),
            "request_type": request_type,
            "note": note,
            "items": sorted(
                [{"id": str(mid), "qty": qty} for mid, qty in items],
                key=lambda x: x["id"],
            ),
        }
    )


def _handle_idempotent_waiter_replay(
    db: Session,
    existing: WaiterRequest,
    restaurant: Restaurant,
    payload_hash: str,
    recovery_secret: str | None,
) -> WaiterRequestCreateResponse:
    if existing.idempotency_payload_hash and existing.idempotency_payload_hash != payload_hash:
        raise AppError(
            "Idempotency key was already used with a different waiter request payload.",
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
        loaded = _load_waiter_request_with_relations(db, existing.id)
        return WaiterRequestCreateResponse(
            waiter_request=_to_waiter_request_out(loaded, restaurant),
            tracking_token=fresh_token,
            duplicate=True,
            recovered=True,
        )

    loaded = _load_waiter_request_with_relations(db, existing.id)
    return WaiterRequestCreateResponse(
        waiter_request=_to_waiter_request_out(loaded, restaurant),
        tracking_token=None,
        duplicate=True,
        recovered=False,
    )


def create_waiter_request(
    db: Session,
    payload: WaiterRequestCreateIn,
    *,
    header_idempotency_key: str | None = None,
    header_recovery_secret: str | None = None,
) -> WaiterRequestCreateResponse:
    clean_type = payload.request_type.strip().upper()
    if clean_type not in WAITER_REQUEST_TYPES:
        raise AppError(
            "Waiter request type must be ASSISTANCE_ONLY or CART_REVIEW.",
            code="INVALID_REQUEST_TYPE",
            status_code=400,
        )

    idem_key = (header_idempotency_key or payload.idempotency_key or "").strip() or None
    recovery_secret = (header_recovery_secret or payload.recovery_secret or "").strip() or None
    clean_note = payload.note.strip()

    restaurant = resolve_restaurant(db, payload.restaurant_id, for_update=True, require_active=True)
    if not restaurant.is_open:
        raise AppError(
            f"{restaurant.name} is currently closed for new requests.",
            code="RESTAURANT_CLOSED",
            status_code=409,
        )
    table = resolve_active_table(db, restaurant.id, payload.table_number)

    if clean_type == "CART_REVIEW":
        priced_lines, subtotal = resolve_and_price_items(db, restaurant.id, payload.items)
        subtotal_q, gst_q, total_q = calculate_order_totals(subtotal, restaurant.gst_rate)
        canon_items = [(m.id, qty) for m, qty, _ in priced_lines]
    else:
        priced_lines = []
        subtotal_q = Decimal("0.00")
        gst_q = Decimal("0.00")
        total_q = Decimal("0.00")
        canon_items = []

    payload_hash = _canonical_waiter_payload(
        restaurant_id=restaurant.id,
        table_id=table.id,
        request_type=clean_type,
        note=clean_note,
        items=canon_items,
    )

    if idem_key:
        existing = db.execute(
            select(WaiterRequest).where(
                WaiterRequest.restaurant_id == restaurant.id,
                WaiterRequest.idempotency_key == idem_key,
            )
        ).scalar_one_or_none()
        if existing is not None:
            return _handle_idempotent_waiter_replay(
                db, existing, restaurant, payload_hash, recovery_secret
            )

    seq_val = restaurant.next_request_seq
    restaurant.next_request_seq = seq_val + 1
    request_number = f"#WR-{seq_val}"

    raw_tracking_token = generate_opaque_token()
    now = datetime.now(timezone.utc)
    wr = WaiterRequest(
        restaurant_id=restaurant.id,
        table_id=table.id,
        table_number=table.table_number,
        request_number=request_number,
        request_type=clean_type,
        status="SENT",
        note=clean_note,
        gst_rate=restaurant.gst_rate,
        estimated_subtotal=subtotal_q,
        estimated_gst=gst_q,
        estimated_total=total_q,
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
    db.add(wr)
    db.flush()

    for menu_item, qty, line_total in priced_lines:
        db.add(
            WaiterRequestItem(
                waiter_request_id=wr.id,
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
                select(WaiterRequest).where(
                    WaiterRequest.restaurant_id == restaurant.id,
                    WaiterRequest.idempotency_key == idem_key,
                )
            ).scalar_one_or_none()
            if existing is not None:
                return _handle_idempotent_waiter_replay(
                    db, existing, restaurant, payload_hash, recovery_secret
                )
        raise AppError(
            "Unable to save waiter request due to a conflict.",
            code="WAITER_REQUEST_CONFLICT",
            status_code=409,
        ) from exc

    loaded = _load_waiter_request_with_relations(db, wr.id)
    logger.info(
        "Waiter request created: request_id=%s number=%s type=%s restaurant=%s",
        loaded.id,
        loaded.request_number,
        loaded.request_type,
        restaurant.slug,
    )
    return WaiterRequestCreateResponse(
        waiter_request=_to_waiter_request_out(loaded, restaurant),
        tracking_token=raw_tracking_token,
        duplicate=False,
        recovered=False,
    )


def get_waiter_request_by_tracking_token(
    db: Session,
    tracking_token: str,
) -> WaiterRequestOut:
    raw = (tracking_token or "").strip()
    if len(raw) < 16:
        raise AppError(
            "Waiter request not found.",
            code="WAITER_REQUEST_NOT_FOUND",
            status_code=404,
        )

    token_digest = hash_token(raw)
    wr = db.execute(
        select(WaiterRequest)
        .options(selectinload(WaiterRequest.items), selectinload(WaiterRequest.linked_order))
        .where(WaiterRequest.tracking_token_hash == token_digest)
    ).scalar_one_or_none()

    if not wr:
        raise AppError(
            "Waiter request not found.",
            code="WAITER_REQUEST_NOT_FOUND",
            status_code=404,
        )

    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == wr.restaurant_id)
    ).scalar_one()
    return _to_waiter_request_out(wr, restaurant)


def confirm_waiter_request_order(
    db: Session,
    tracking_token: str,
) -> WaiterConfirmOrderResponse:
    """Confirm a CART_REVIEW waiter request into a linked WAITER_ASSISTED order atomically."""
    raw = (tracking_token or "").strip()
    if len(raw) < 16:
        raise AppError(
            "Waiter request not found.",
            code="WAITER_REQUEST_NOT_FOUND",
            status_code=404,
        )

    token_digest = hash_token(raw)
    wr = db.execute(
        select(WaiterRequest)
        .where(WaiterRequest.tracking_token_hash == token_digest)
        .with_for_update()
    ).scalar_one_or_none()
    if not wr:
        raise AppError(
            "Waiter request not found.",
            code="WAITER_REQUEST_NOT_FOUND",
            status_code=404,
        )

    restaurant = db.execute(
        select(Restaurant)
        .where(Restaurant.id == wr.restaurant_id)
        .with_for_update()
    ).scalar_one()

    existing_order = db.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.waiter_request))
        .where(Order.waiter_request_id == wr.id)
    ).scalar_one_or_none()
    if existing_order is not None:
        loaded_wr = _load_waiter_request_with_relations(db, wr.id)
        return WaiterConfirmOrderResponse(
            order=_to_order_out(existing_order, restaurant),
            waiter_request=_to_waiter_request_out(loaded_wr, restaurant),
            tracking_token=None,
            already_confirmed=True,
        )

    if wr.request_type != "CART_REVIEW":
        raise AppError(
            "Assistance-only requests do not contain food items to confirm.",
            code="ASSISTANCE_ONLY_NO_ORDER",
            status_code=400,
        )

    wr_items = (
        db.execute(
            select(WaiterRequestItem).where(WaiterRequestItem.waiter_request_id == wr.id)
        )
        .scalars()
        .all()
    )
    if not wr_items:
        raise AppError(
            "This cart review request has no items to confirm.",
            code="EMPTY_CART",
            status_code=400,
        )

    subtotal_q, gst_q, total_q = calculate_order_totals(
        sum((quantize_money(item.line_total) for item in wr_items), Decimal("0.00")),
        wr.gst_rate,
    )

    seq_val = restaurant.next_order_seq
    restaurant.next_order_seq = seq_val + 1
    order_number = f"#ORD-{seq_val}"

    raw_order_token = generate_opaque_token()
    order = Order(
        restaurant_id=restaurant.id,
        table_id=wr.table_id,
        table_number=wr.table_number,
        order_number=order_number,
        order_type="WAITER_ASSISTED",
        status="RECEIVED",
        subtotal=subtotal_q,
        gst_rate=wr.gst_rate,
        gst_amount=gst_q,
        total_amount=total_q,
        notes=wr.note,
        waiter_request_id=wr.id,
        assigned_waiter_name=wr.assigned_waiter_name,
        tracking_token_hash=hash_token(raw_order_token),
    )
    db.add(order)
    db.flush()

    for wr_item in wr_items:
        db.add(
            OrderItem(
                order_id=order.id,
                restaurant_id=restaurant.id,
                menu_item_id=wr_item.menu_item_id,
                dish_slug=wr_item.dish_slug,
                dish_name_snapshot=wr_item.dish_name_snapshot,
                dietary_snapshot=wr_item.dietary_snapshot,
                quantity=wr_item.quantity,
                unit_price_snapshot=wr_item.unit_price_snapshot,
                line_total=wr_item.line_total,
            )
        )

    wr.status = "COMPLETED"

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing_after = db.execute(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.waiter_request))
            .where(Order.waiter_request_id == wr.id)
        ).scalar_one_or_none()
        if existing_after is not None:
            loaded_wr = _load_waiter_request_with_relations(db, wr.id)
            return WaiterConfirmOrderResponse(
                order=_to_order_out(existing_after, restaurant),
                waiter_request=_to_waiter_request_out(loaded_wr, restaurant),
                tracking_token=None,
                already_confirmed=True,
            )
        raise

    loaded_order = _load_order_with_relations(db, order.id)
    loaded_wr = _load_waiter_request_with_relations(db, wr.id)
    logger.info(
        "Waiter-assisted order confirmed: order_id=%s request_id=%s restaurant=%s",
        loaded_order.id,
        loaded_wr.id,
        restaurant.slug,
    )
    return WaiterConfirmOrderResponse(
        order=_to_order_out(loaded_order, restaurant),
        waiter_request=_to_waiter_request_out(loaded_wr, restaurant),
        tracking_token=raw_order_token,
        already_confirmed=False,
    )


# ---------------------------------------------------------------------------
# Admin Waiter Request Queries & Updates
# ---------------------------------------------------------------------------


def list_admin_waiter_requests(
    db: Session,
    restaurant: Restaurant,
    *,
    page: int = 1,
    page_size: int = 20,
    status_filter: str | None = None,
) -> PaginatedWaiterRequestsOut:
    filters = [WaiterRequest.restaurant_id == restaurant.id]
    clean_status = (status_filter or "").strip().upper()
    if clean_status and clean_status != "ALL":
        if clean_status not in WAITER_STATUS_INDEX:
            raise AppError(
                f"Invalid waiter request status '{clean_status}'.",
                code="INVALID_STATUS",
                status_code=400,
            )
        filters.append(WaiterRequest.status == clean_status)

    total = int(
        db.execute(select(func.count(WaiterRequest.id)).where(*filters)).scalar_one()
    )
    offset = (page - 1) * page_size
    requests = (
        db.execute(
            select(WaiterRequest)
            .options(
                selectinload(WaiterRequest.items),
                selectinload(WaiterRequest.linked_order),
            )
            .where(*filters)
            .order_by(WaiterRequest.created_at.desc())
            .offset(offset)
            .limit(page_size)
        )
        .scalars()
        .all()
    )

    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    return PaginatedWaiterRequestsOut(
        items=[_to_waiter_request_out(req, restaurant) for req in requests],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def update_admin_waiter_request(
    db: Session,
    restaurant: Restaurant,
    request_id: uuid.UUID,
    payload: WaiterRequestUpdateIn,
) -> WaiterRequestOut:
    wr = db.execute(
        select(WaiterRequest)
        .where(
            WaiterRequest.id == request_id,
            WaiterRequest.restaurant_id == restaurant.id,
        )
        .with_for_update()
    ).scalar_one_or_none()
    if not wr:
        raise AppError(
            "Waiter request not found.",
            code="WAITER_REQUEST_NOT_FOUND",
            status_code=404,
        )

    if payload.assigned_waiter_name is not None:
        clean_waiter = payload.assigned_waiter_name.strip()
        if not clean_waiter:
            raise AppError(
                "Please enter a valid waiter name.",
                code="INVALID_WAITER",
                status_code=400,
            )
        wr.assigned_waiter_name = clean_waiter
        if payload.status is None and wr.status in ("SENT", "ACCEPTED"):
            wr.status = "ASSIGNED"

    if payload.status is not None:
        next_status = payload.status.strip().upper()
        if next_status not in WAITER_STATUS_INDEX:
            raise AppError(
                f"Unsupported waiter request status '{payload.status}'.",
                code="INVALID_STATUS",
                status_code=400,
            )
        current_idx = WAITER_STATUS_INDEX[wr.status]
        next_idx = WAITER_STATUS_INDEX[next_status]
        if next_idx <= current_idx:
            raise AppError(
                f"Cannot transition waiter request from {wr.status} to {next_status}.",
                code="INVALID_TRANSITION",
                status_code=409,
            )
        if next_status in ("ASSIGNED", "ON_THE_WAY") and not wr.assigned_waiter_name:
            raise AppError(
                "Assign a waiter before marking the request Assigned or On The Way.",
                code="WAITER_REQUIRED",
                status_code=400,
            )
        wr.status = next_status

    db.commit()
    loaded = _load_waiter_request_with_relations(db, wr.id)
    return _to_waiter_request_out(loaded, restaurant)
