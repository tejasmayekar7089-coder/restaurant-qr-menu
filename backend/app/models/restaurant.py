from datetime import datetime, timezone
from decimal import Decimal
import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Restaurant(Base):
    __tablename__ = "restaurants"
    __table_args__ = (
        CheckConstraint("gst_rate >= 0 AND gst_rate <= 1", name="gst_rate_range"),
        CheckConstraint("next_order_seq >= 1", name="next_order_seq_positive"),
        CheckConstraint("next_request_seq >= 1", name="next_request_seq_positive"),
        Index("ix_restaurants_is_active", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    cuisine_type: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    location: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    opening_hours: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    logo_url: Mapped[str] = mapped_column(Text, nullable=False, default="")
    hero_image_url: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    gst_rate: Mapped[Decimal] = mapped_column(
        Numeric(5, 4), nullable=False, default=Decimal("0.0500")
    )
    next_order_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=101)
    next_request_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=201)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    admins: Mapped[list["AdminUser"]] = relationship(
        back_populates="restaurant", passive_deletes=True
    )
    tables: Mapped[list["RestaurantTable"]] = relationship(
        back_populates="restaurant", passive_deletes=True
    )
    categories: Mapped[list["Category"]] = relationship(
        back_populates="restaurant", passive_deletes=True
    )
    menu_items: Mapped[list["MenuItem"]] = relationship(
        back_populates="restaurant", passive_deletes=True
    )


class RestaurantTable(Base):
    __tablename__ = "restaurant_tables"
    __table_args__ = (
        UniqueConstraint(
            "restaurant_id",
            "table_number",
            name="uq_restaurant_tables_restaurant_table_number",
        ),
        UniqueConstraint(
            "id",
            "restaurant_id",
            name="uq_restaurant_tables_id_restaurant",
        ),
        CheckConstraint("capacity >= 1", name="capacity_positive"),
        Index("ix_restaurant_tables_restaurant_active", "restaurant_id", "is_active"),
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
    table_number: Mapped[str] = mapped_column(String(16), nullable=False)
    label: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    restaurant: Mapped["Restaurant"] = relationship(back_populates="tables")
