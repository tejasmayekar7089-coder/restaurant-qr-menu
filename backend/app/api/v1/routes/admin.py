import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedAdmin, get_current_admin
from app.db.session import get_db
from app.schemas.menu import (
    CategoryCreateIn,
    CategoryOut,
    CategoryReorderIn,
    CategoryUpdateIn,
    MenuItemCreateIn,
    MenuItemOut,
    MenuItemUpdateIn,
    RestaurantPublicOut,
    RestaurantSettingsUpdateIn,
    RestaurantTableCreateIn,
    RestaurantTableOut,
)
from app.schemas.order import (
    AdminDashboardOut,
    OrderOut,
    OrderStatusUpdateIn,
    PaginatedOrdersOut,
)
from app.schemas.waiter import (
    PaginatedWaiterRequestsOut,
    WaiterRequestOut,
    WaiterRequestUpdateIn,
)
from app.services.menu_service import (
    archive_admin_menu_item,
    create_admin_category,
    create_admin_menu_item,
    create_admin_table,
    delete_admin_category,
    get_admin_menu_item,
    get_restaurant_settings,
    list_admin_categories,
    list_admin_menu_items,
    list_admin_tables,
    reorder_admin_categories,
    update_admin_category,
    update_admin_menu_item,
    update_restaurant_settings,
)
from app.services.order_service import (
    get_admin_dashboard,
    get_admin_order_detail,
    list_admin_orders,
    update_admin_order_status,
)
from app.services.waiter_service import (
    list_admin_waiter_requests,
    update_admin_waiter_request,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/dashboard", response_model=AdminDashboardOut)
def admin_dashboard(
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminDashboardOut:
    return get_admin_dashboard(db, current.restaurant)


@router.get("/orders", response_model=PaginatedOrdersOut)
def admin_list_orders(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status: str | None = Query(default=None, max_length=24),
    order_type: str | None = Query(default=None, max_length=24),
    q: str | None = Query(default=None, max_length=64),
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> PaginatedOrdersOut:
    return list_admin_orders(
        db,
        current.restaurant,
        page=page,
        page_size=page_size,
        status_filter=status,
        order_type_filter=order_type,
        search_q=q,
    )


@router.get("/orders/{order_id}", response_model=OrderOut)
def admin_get_order(
    order_id: uuid.UUID,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> OrderOut:
    return get_admin_order_detail(db, current.restaurant, order_id)


@router.patch("/orders/{order_id}", response_model=OrderOut)
def admin_update_order(
    order_id: uuid.UUID,
    payload: OrderStatusUpdateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> OrderOut:
    return update_admin_order_status(db, current.restaurant, order_id, payload.status)


@router.get("/waiter-requests", response_model=PaginatedWaiterRequestsOut)
def admin_list_waiter_requests(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status: str | None = Query(default=None, max_length=24),
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> PaginatedWaiterRequestsOut:
    return list_admin_waiter_requests(
        db,
        current.restaurant,
        page=page,
        page_size=page_size,
        status_filter=status,
    )


@router.patch("/waiter-requests/{request_id}", response_model=WaiterRequestOut)
def admin_update_waiter_request(
    request_id: uuid.UUID,
    payload: WaiterRequestUpdateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> WaiterRequestOut:
    return update_admin_waiter_request(db, current.restaurant, request_id, payload)


# ---------------------------------------------------------------------------
# Menu Items CRUD
# ---------------------------------------------------------------------------


@router.get("/menu", response_model=list[MenuItemOut])
def admin_list_menu(
    q: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=80),
    available: str | None = Query(default=None, max_length=24),
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[MenuItemOut]:
    return list_admin_menu_items(
        db,
        current.restaurant_id,
        search_query=q,
        category_slug=category,
        availability=available,
    )


@router.get("/menu/{item_id}", response_model=MenuItemOut)
def admin_get_menu_item(
    item_id: uuid.UUID,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> MenuItemOut:
    return get_admin_menu_item(db, current.restaurant_id, item_id)


@router.post("/menu", response_model=MenuItemOut, status_code=201)
def admin_create_menu_item(
    payload: MenuItemCreateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> MenuItemOut:
    return create_admin_menu_item(db, current.restaurant_id, payload)


@router.patch("/menu/{item_id}", response_model=MenuItemOut)
def admin_update_menu_item(
    item_id: uuid.UUID,
    payload: MenuItemUpdateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> MenuItemOut:
    return update_admin_menu_item(db, current.restaurant_id, item_id, payload)


@router.delete("/menu/{item_id}")
def admin_delete_menu_item(
    item_id: uuid.UUID,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict[str, str | bool]:
    return archive_admin_menu_item(db, current.restaurant_id, item_id)


# ---------------------------------------------------------------------------
# Categories CRUD
# ---------------------------------------------------------------------------


@router.get("/categories", response_model=list[CategoryOut])
def admin_list_categories(
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[CategoryOut]:
    return list_admin_categories(db, current.restaurant_id)


@router.post("/categories", response_model=CategoryOut, status_code=201)
def admin_create_category(
    payload: CategoryCreateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> CategoryOut:
    return create_admin_category(db, current.restaurant_id, payload)


@router.post("/categories/reorder", response_model=list[CategoryOut])
def admin_reorder_categories(
    payload: CategoryReorderIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[CategoryOut]:
    return reorder_admin_categories(db, current.restaurant_id, payload)


@router.patch("/categories/{category_id}", response_model=CategoryOut)
def admin_update_category(
    category_id: uuid.UUID,
    payload: CategoryUpdateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> CategoryOut:
    return update_admin_category(db, current.restaurant_id, category_id, payload)


@router.delete("/categories/{category_id}")
def admin_delete_category(
    category_id: uuid.UUID,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict[str, str | bool]:
    return delete_admin_category(db, current.restaurant_id, category_id)


# ---------------------------------------------------------------------------
# Restaurant Settings & Tables
# ---------------------------------------------------------------------------


@router.get("/settings", response_model=RestaurantPublicOut)
def admin_get_settings(
    current: AuthenticatedAdmin = Depends(get_current_admin),
) -> RestaurantPublicOut:
    return get_restaurant_settings(current.restaurant)


@router.patch("/settings", response_model=RestaurantPublicOut)
def admin_update_settings(
    payload: RestaurantSettingsUpdateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> RestaurantPublicOut:
    return update_restaurant_settings(db, current.restaurant, payload)


@router.get("/tables", response_model=list[RestaurantTableOut])
def admin_list_tables(
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[RestaurantTableOut]:
    return list_admin_tables(db, current.restaurant_id)


@router.post("/tables", response_model=RestaurantTableOut, status_code=201)
def admin_create_table(
    payload: RestaurantTableCreateIn,
    current: AuthenticatedAdmin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> RestaurantTableOut:
    return create_admin_table(db, current.restaurant_id, payload)
