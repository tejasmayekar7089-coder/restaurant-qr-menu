from datetime import datetime
from decimal import Decimal
import uuid

from pydantic import BaseModel, Field


class OrderItemIn(BaseModel):
    dish_id: str = Field(min_length=1, max_length=120)
    quantity: int = Field(ge=1, le=50)


class OrderCreateIn(BaseModel):
    restaurant_id: str = Field(min_length=1, max_length=80)
    table_number: str = Field(min_length=1, max_length=16)
    order_type: str = Field(default="DIRECT", max_length=24)
    items: list[OrderItemIn] = Field(min_length=1, max_length=50)
    notes: str = Field(default="", max_length=300)
    idempotency_key: str | None = Field(default=None, min_length=4, max_length=128)
    recovery_secret: str | None = Field(default=None, min_length=16, max_length=128)


class OrderItemOut(BaseModel):
    id: uuid.UUID
    menu_item_id: uuid.UUID
    dish_slug: str
    dish_name_snapshot: str
    dietary_snapshot: str
    quantity: int
    unit_price_snapshot: Decimal
    line_total: Decimal


class LinkedWaiterSummaryOut(BaseModel):
    id: uuid.UUID
    request_number: str
    request_type: str
    status: str
    assigned_waiter_name: str | None = None


class OrderOut(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    restaurant_slug: str
    restaurant_name: str
    table_id: uuid.UUID
    table_number: str
    order_number: str
    order_type: str
    status: str
    subtotal: Decimal
    gst_rate: Decimal
    gst_amount: Decimal
    total_amount: Decimal
    notes: str
    waiter_request_id: uuid.UUID | None = None
    assigned_waiter_name: str | None = None
    linked_waiter_request: LinkedWaiterSummaryOut | None = None
    items: list[OrderItemOut]
    created_at: datetime
    updated_at: datetime


class OrderCreateResponse(BaseModel):
    order: OrderOut
    tracking_token: str | None = None
    duplicate: bool = False
    recovered: bool = False


class OrderStatusUpdateIn(BaseModel):
    status: str = Field(min_length=1, max_length=24)


class PaginatedOrdersOut(BaseModel):
    items: list[OrderOut]
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminDashboardOut(BaseModel):
    restaurant_id: uuid.UUID
    restaurant_slug: str
    restaurant_name: str
    total_orders: int
    direct_orders: int
    waiter_assisted_orders: int
    pending_waiter_requests: int
    pending_cart_reviews: int
    pending_assistance: int
    preparing_orders: int
    queued_orders: int
    ready_orders: int
    served_or_completed_orders: int
    active_orders_count: int
    recent_orders: list[OrderOut]
