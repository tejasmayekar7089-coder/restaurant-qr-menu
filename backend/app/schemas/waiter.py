from datetime import datetime
from decimal import Decimal
import uuid

from pydantic import BaseModel, Field

from app.schemas.order import OrderItemIn, OrderOut


class WaiterRequestCreateIn(BaseModel):
    restaurant_id: str = Field(min_length=1, max_length=80)
    table_number: str = Field(min_length=1, max_length=16)
    request_type: str = Field(min_length=1, max_length=24)
    items: list[OrderItemIn] = Field(default_factory=list, max_length=50)
    note: str = Field(default="", max_length=300)
    idempotency_key: str | None = Field(default=None, min_length=4, max_length=128)
    recovery_secret: str | None = Field(default=None, min_length=16, max_length=128)


class WaiterRequestItemOut(BaseModel):
    id: uuid.UUID
    menu_item_id: uuid.UUID
    dish_slug: str
    dish_name_snapshot: str
    dietary_snapshot: str
    quantity: int
    unit_price_snapshot: Decimal
    line_total: Decimal


class WaiterRequestOut(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    restaurant_slug: str
    restaurant_name: str
    table_id: uuid.UUID
    table_number: str
    request_number: str
    request_type: str
    status: str
    note: str
    assigned_waiter_name: str | None = None
    gst_rate: Decimal
    estimated_subtotal: Decimal
    estimated_gst: Decimal
    estimated_total: Decimal
    linked_order_id: uuid.UUID | None = None
    linked_order_number: str | None = None
    linked_order_status: str | None = None
    items: list[WaiterRequestItemOut]
    created_at: datetime
    updated_at: datetime


class WaiterRequestCreateResponse(BaseModel):
    waiter_request: WaiterRequestOut
    tracking_token: str | None = None
    duplicate: bool = False
    recovered: bool = False


class WaiterConfirmOrderResponse(BaseModel):
    order: OrderOut
    waiter_request: WaiterRequestOut
    tracking_token: str | None = None
    already_confirmed: bool = False


class WaiterRequestUpdateIn(BaseModel):
    status: str | None = Field(default=None, max_length=24)
    assigned_waiter_name: str | None = Field(default=None, max_length=120)


class PaginatedWaiterRequestsOut(BaseModel):
    items: list[WaiterRequestOut]
    total: int
    page: int
    page_size: int
    total_pages: int
