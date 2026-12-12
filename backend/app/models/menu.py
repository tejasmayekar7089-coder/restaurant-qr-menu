from datetime import datetime, timezone
from decimal import Decimal
import uuid

from sqlalchemy import (
    Boolean,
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
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("restaurant_id", "slug", name="uq_categories_restaurant_slug"),
        UniqueConstraint("id", "restaurant_id", name="uq_categories_id_restaurant"),
        CheckConstraint("display_order >= 0", name="display_order_non_negative"),
        Index(
            "ix_categories_restaurant_active_order",
            "restaurant_id",
            "is_active",
            "display_order",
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
    slug: Mapped[str] = mapped_column(String(80), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    restaurant: Mapped["Restaurant"] = relationship(back_populates="categories")
    menu_items: Mapped[list["MenuItem"]] = relationship(
        back_populates="category",
        overlaps="restaurant,menu_items",
    )


class MenuItem(Base):
    __tablename__ = "menu_items"
    __table_args__ = (
        UniqueConstraint("restaurant_id", "slug", name="uq_menu_items_restaurant_slug"),
        UniqueConstraint("id", "restaurant_id", name="uq_menu_items_id_restaurant"),
        CheckConstraint("price >= 0", name="price_non_negative"),
        CheckConstraint("dietary IN ('veg', 'non-veg')", name="dietary_valid"),
        ForeignKeyConstraint(
            ["category_id", "restaurant_id"],
            ["categories.id", "categories.restaurant_id"],
            ondelete="RESTRICT",
            name="menu_item_category_same_restaurant",
        ),
        Index(
            "ix_menu_items_restaurant_catalog",
            "restaurant_id",
            "is_archived",
            "is_available",
            "category_id",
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
    category_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    short_description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    detail_description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    dietary: Mapped[str] = mapped_column(String(16), nullable=False, default="veg")
    badge: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tags: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    portion: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    spice_level: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    prep_time: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    ingredients: Mapped[str] = mapped_column(Text, nullable=False, default="")
    allergen_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    image_url: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    restaurant: Mapped["Restaurant"] = relationship(
        back_populates="menu_items",
        overlaps="category,menu_items",
    )
    category: Mapped["Category"] = relationship(
        back_populates="menu_items",
        overlaps="restaurant,menu_items",
    )
