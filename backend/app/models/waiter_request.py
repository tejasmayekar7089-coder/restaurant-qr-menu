from datetime import datetime, timezone
from decimal import Decimal
import uuid

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class WaiterRequest(Base):
    __tablename__ = "waiter_requests"
    __table_args__ = (
        UniqueConstraint("id", "restaurant_id", name="uq_waiter_requests_id_restaurant"),
        UniqueConstraint(
            "restaurant_id",
            "request_number",
            name="uq_waiter_requests_restaurant_request_number",
        ),
        Index(
            "uq_waiter_requests_restaurant_idempotency",
            "restaurant_id",
            "idempotency_key",
            unique=True,
            postgresql_where=text("idempotency_key IS NOT NULL"),
        ),
        Index(
            "ix_waiter_requests_restaurant_status_created",
            "restaurant_id",
            "status",
            "created_at",
        ),
        Index(
            "ix_waiter_requests_restaurant_created",
            "restaurant_id",
            "created_at",
        ),
        CheckConstraint(
            "request_type IN ('ASSISTANCE_ONLY', 'CART_REVIEW')",
            name="request_type_valid",
        ),
        CheckConstraint(
            "status IN ('SENT', 'ACCEPTED', 'ASSIGNED', 'ON_THE_WAY', 'COMPLETED')",
            name="status_valid",
        ),
        CheckConstraint("gst_rate >= 0 AND gst_rate <= 1", name="gst_rate_range"),
        CheckConstraint("estimated_subtotal >= 0", name="est_subtotal_non_negative"),
        CheckConstraint("estimated_gst >= 0", name="est_gst_non_negative"),
        CheckConstraint("estimated_total >= 0", name="est_total_non_negative"),
        ForeignKeyConstraint(
            ["table_id", "restaurant_id"],
            ["restaurant_tables.id", "restaurant_tables.restaurant_id"],
            ondelete="RESTRICT",
            name="wr_table_same_restaurant",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    restaurant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("restaurants.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    table_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    table_number: Mapped[str] = mapped_column(String(16), nullable=False)
    request_number: Mapped[str] = mapped_column(String(32), nullable=False)
    request_type: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="SENT")
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    assigned_waiter_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    gst_rate: Mapped[Decimal] = mapped_column(
        Numeric(5, 4), nullable=False, default=Decimal("0.0500")
    )
    estimated_subtotal: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00")
    )
    estimated_gst: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00")
    )
    estimated_total: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00")
    )
    tracking_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    idempotency_payload_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    recovery_token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    recovery_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    items: Mapped[list["WaiterRequestItem"]] = relationship(
        back_populates="waiter_request", passive_deletes=True
    )
    linked_order: Mapped["Order | None"] = relationship(
        back_populates="waiter_request",
        uselist=False,
    )


class WaiterRequestItem(Base):
    __tablename__ = "waiter_request_items"
    __table_args__ = (
        CheckConstraint("quantity >= 1 AND quantity <= 50", name="quantity_range"),
        CheckConstraint("unit_price_snapshot >= 0", name="unit_price_non_negative"),
        CheckConstraint("line_total >= 0", name="line_total_non_negative"),
        CheckConstraint("dietary_snapshot IN ('veg', 'non-veg')", name="dietary_valid"),
        ForeignKeyConstraint(
            ["waiter_request_id", "restaurant_id"],
            ["waiter_requests.id", "waiter_requests.restaurant_id"],
            ondelete="RESTRICT",
            name="wr_item_request_same_restaurant",
        ),
        ForeignKeyConstraint(
            ["menu_item_id", "restaurant_id"],
            ["menu_items.id", "menu_items.restaurant_id"],
            ondelete="RESTRICT",
            name="wr_item_menu_same_restaurant",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    waiter_request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), index=True, nullable=False
    )
    restaurant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("restaurants.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    menu_item_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    dish_slug: Mapped[str] = mapped_column(String(120), nullable=False)
    dish_name_snapshot: Mapped[str] = mapped_column(String(160), nullable=False)
    dietary_snapshot: Mapped[str] = mapped_column(String(16), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price_snapshot: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    line_total: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)

    waiter_request: Mapped["WaiterRequest"] = relationship(back_populates="items")
