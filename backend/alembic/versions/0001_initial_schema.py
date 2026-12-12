"""Initial simplified 9-table multi-restaurant schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-12 00:00:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "restaurants",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("cuisine_type", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("location", sa.String(length=200), nullable=False),
        sa.Column("opening_hours", sa.String(length=120), nullable=False),
        sa.Column("logo_url", sa.Text(), nullable=False),
        sa.Column("hero_image_url", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("is_open", sa.Boolean(), nullable=False),
        sa.Column("gst_rate", sa.Numeric(precision=5, scale=4), nullable=False),
        sa.Column("next_order_seq", sa.Integer(), nullable=False),
        sa.Column("next_request_seq", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "gst_rate >= 0 AND gst_rate <= 1",
            name=op.f("ck_restaurants_gst_rate_range"),
        ),
        sa.CheckConstraint(
            "next_order_seq >= 1",
            name=op.f("ck_restaurants_next_order_seq_positive"),
        ),
        sa.CheckConstraint(
            "next_request_seq >= 1",
            name=op.f("ck_restaurants_next_request_seq_positive"),
        ),
        sa.PrimaryKeyConstraint("id", name="pk_restaurants"),
    )
    op.create_index("ix_restaurants_is_active", "restaurants", ["is_active"], unique=False)
    op.create_index("ix_restaurants_slug", "restaurants", ["slug"], unique=True)

    op.create_table(
        "admin_users",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_admin_users_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_admin_users"),
    )
    op.create_index("ix_admin_users_email", "admin_users", ["email"], unique=True)
    op.create_index(
        "ix_admin_users_restaurant_active",
        "admin_users",
        ["restaurant_id", "is_active"],
        unique=False,
    )
    op.create_index(
        "ix_admin_users_restaurant_id", "admin_users", ["restaurant_id"], unique=False
    )

    op.create_table(
        "categories",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "display_order >= 0",
            name=op.f("ck_categories_display_order_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_categories_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_categories"),
        sa.UniqueConstraint("id", "restaurant_id", name="uq_categories_id_restaurant"),
        sa.UniqueConstraint("restaurant_id", "slug", name="uq_categories_restaurant_slug"),
    )
    op.create_index(
        "ix_categories_restaurant_active_order",
        "categories",
        ["restaurant_id", "is_active", "display_order"],
        unique=False,
    )
    op.create_index(
        "ix_categories_restaurant_id", "categories", ["restaurant_id"], unique=False
    )

    op.create_table(
        "restaurant_tables",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("table_number", sa.String(length=16), nullable=False),
        sa.Column("label", sa.String(length=64), nullable=False),
        sa.Column("capacity", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "capacity >= 1",
            name=op.f("ck_restaurant_tables_capacity_positive"),
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_restaurant_tables_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_restaurant_tables"),
        sa.UniqueConstraint(
            "id", "restaurant_id", name="uq_restaurant_tables_id_restaurant"
        ),
        sa.UniqueConstraint(
            "restaurant_id",
            "table_number",
            name="uq_restaurant_tables_restaurant_table_number",
        ),
    )
    op.create_index(
        "ix_restaurant_tables_restaurant_active",
        "restaurant_tables",
        ["restaurant_id", "is_active"],
        unique=False,
    )
    op.create_index(
        "ix_restaurant_tables_restaurant_id",
        "restaurant_tables",
        ["restaurant_id"],
        unique=False,
    )

    op.create_table(
        "menu_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("category_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("short_description", sa.Text(), nullable=False),
        sa.Column("detail_description", sa.Text(), nullable=False),
        sa.Column("price", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("dietary", sa.String(length=16), nullable=False),
        sa.Column("badge", sa.String(length=64), nullable=True),
        sa.Column("tags", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("portion", sa.String(length=64), nullable=False),
        sa.Column("spice_level", sa.String(length=64), nullable=False),
        sa.Column("prep_time", sa.String(length=64), nullable=False),
        sa.Column("ingredients", sa.Text(), nullable=False),
        sa.Column("allergen_note", sa.Text(), nullable=False),
        sa.Column("image_url", sa.Text(), nullable=False),
        sa.Column("is_available", sa.Boolean(), nullable=False),
        sa.Column("is_archived", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "dietary IN ('veg', 'non-veg')",
            name=op.f("ck_menu_items_dietary_valid"),
        ),
        sa.CheckConstraint(
            "price >= 0",
            name=op.f("ck_menu_items_price_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["category_id", "restaurant_id"],
            ["categories.id", "categories.restaurant_id"],
            name="menu_item_category_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_menu_items_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_menu_items"),
        sa.UniqueConstraint("id", "restaurant_id", name="uq_menu_items_id_restaurant"),
        sa.UniqueConstraint("restaurant_id", "slug", name="uq_menu_items_restaurant_slug"),
    )
    op.create_index(
        "ix_menu_items_restaurant_catalog",
        "menu_items",
        ["restaurant_id", "is_archived", "is_available", "category_id"],
        unique=False,
    )
    op.create_index(
        "ix_menu_items_restaurant_id", "menu_items", ["restaurant_id"], unique=False
    )

    op.create_table(
        "waiter_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("table_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("table_number", sa.String(length=16), nullable=False),
        sa.Column("request_number", sa.String(length=32), nullable=False),
        sa.Column("request_type", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("assigned_waiter_name", sa.String(length=120), nullable=True),
        sa.Column("gst_rate", sa.Numeric(precision=5, scale=4), nullable=False),
        sa.Column("estimated_subtotal", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("estimated_gst", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("estimated_total", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("tracking_token_hash", sa.String(length=64), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("idempotency_payload_hash", sa.String(length=64), nullable=True),
        sa.Column("recovery_token_hash", sa.String(length=64), nullable=True),
        sa.Column("recovery_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "estimated_gst >= 0",
            name=op.f("ck_waiter_requests_est_gst_non_negative"),
        ),
        sa.CheckConstraint(
            "estimated_subtotal >= 0",
            name=op.f("ck_waiter_requests_est_subtotal_non_negative"),
        ),
        sa.CheckConstraint(
            "estimated_total >= 0",
            name=op.f("ck_waiter_requests_est_total_non_negative"),
        ),
        sa.CheckConstraint(
            "gst_rate >= 0 AND gst_rate <= 1",
            name=op.f("ck_waiter_requests_gst_rate_range"),
        ),
        sa.CheckConstraint(
            "request_type IN ('ASSISTANCE_ONLY', 'CART_REVIEW')",
            name=op.f("ck_waiter_requests_request_type_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('SENT', 'ACCEPTED', 'ASSIGNED', 'ON_THE_WAY', 'COMPLETED')",
            name=op.f("ck_waiter_requests_status_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_waiter_requests_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["table_id", "restaurant_id"],
            ["restaurant_tables.id", "restaurant_tables.restaurant_id"],
            name="wr_table_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_waiter_requests"),
        sa.UniqueConstraint(
            "id", "restaurant_id", name="uq_waiter_requests_id_restaurant"
        ),
        sa.UniqueConstraint(
            "restaurant_id",
            "request_number",
            name="uq_waiter_requests_restaurant_request_number",
        ),
    )
    op.create_index(
        "ix_waiter_requests_restaurant_created",
        "waiter_requests",
        ["restaurant_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_waiter_requests_restaurant_id",
        "waiter_requests",
        ["restaurant_id"],
        unique=False,
    )
    op.create_index(
        "ix_waiter_requests_restaurant_status_created",
        "waiter_requests",
        ["restaurant_id", "status", "created_at"],
        unique=False,
    )
    op.create_index(
        "uq_waiter_requests_restaurant_idempotency",
        "waiter_requests",
        ["restaurant_id", "idempotency_key"],
        unique=True,
        postgresql_where=sa.text("idempotency_key IS NOT NULL"),
    )

    op.create_table(
        "orders",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("table_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("table_number", sa.String(length=16), nullable=False),
        sa.Column("order_number", sa.String(length=32), nullable=False),
        sa.Column("order_type", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("subtotal", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("gst_rate", sa.Numeric(precision=5, scale=4), nullable=False),
        sa.Column("gst_amount", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("total_amount", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("waiter_request_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("assigned_waiter_name", sa.String(length=120), nullable=True),
        sa.Column("tracking_token_hash", sa.String(length=64), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("idempotency_payload_hash", sa.String(length=64), nullable=True),
        sa.Column("recovery_token_hash", sa.String(length=64), nullable=True),
        sa.Column("recovery_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "gst_amount >= 0",
            name=op.f("ck_orders_gst_amount_non_negative"),
        ),
        sa.CheckConstraint(
            "gst_rate >= 0 AND gst_rate <= 1",
            name=op.f("ck_orders_gst_rate_range"),
        ),
        sa.CheckConstraint(
            "order_type IN ('DIRECT', 'WAITER_ASSISTED')",
            name=op.f("ck_orders_order_type_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('RECEIVED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED')",
            name=op.f("ck_orders_status_valid"),
        ),
        sa.CheckConstraint(
            "subtotal >= 0",
            name=op.f("ck_orders_subtotal_non_negative"),
        ),
        sa.CheckConstraint(
            "total_amount >= 0",
            name=op.f("ck_orders_total_amount_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_orders_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["table_id", "restaurant_id"],
            ["restaurant_tables.id", "restaurant_tables.restaurant_id"],
            name="order_table_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["waiter_request_id", "restaurant_id"],
            ["waiter_requests.id", "waiter_requests.restaurant_id"],
            name="order_waiter_request_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_orders"),
        sa.UniqueConstraint("id", "restaurant_id", name="uq_orders_id_restaurant"),
        sa.UniqueConstraint(
            "restaurant_id", "order_number", name="uq_orders_restaurant_order_number"
        ),
        sa.UniqueConstraint("waiter_request_id", name="uq_orders_waiter_request_id"),
    )
    op.create_index(
        "ix_orders_restaurant_created",
        "orders",
        ["restaurant_id", "created_at"],
        unique=False,
    )
    op.create_index("ix_orders_restaurant_id", "orders", ["restaurant_id"], unique=False)
    op.create_index(
        "ix_orders_restaurant_status_created",
        "orders",
        ["restaurant_id", "status", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_orders_restaurant_type_created",
        "orders",
        ["restaurant_id", "order_type", "created_at"],
        unique=False,
    )
    op.create_index(
        "uq_orders_restaurant_idempotency",
        "orders",
        ["restaurant_id", "idempotency_key"],
        unique=True,
        postgresql_where=sa.text("idempotency_key IS NOT NULL"),
    )

    op.create_table(
        "waiter_request_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("waiter_request_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("menu_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dish_slug", sa.String(length=120), nullable=False),
        sa.Column("dish_name_snapshot", sa.String(length=160), nullable=False),
        sa.Column("dietary_snapshot", sa.String(length=16), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price_snapshot", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("line_total", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.CheckConstraint(
            "dietary_snapshot IN ('veg', 'non-veg')",
            name=op.f("ck_waiter_request_items_dietary_valid"),
        ),
        sa.CheckConstraint(
            "line_total >= 0",
            name=op.f("ck_waiter_request_items_line_total_non_negative"),
        ),
        sa.CheckConstraint(
            "quantity >= 1 AND quantity <= 50",
            name=op.f("ck_waiter_request_items_quantity_range"),
        ),
        sa.CheckConstraint(
            "unit_price_snapshot >= 0",
            name=op.f("ck_waiter_request_items_unit_price_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["menu_item_id", "restaurant_id"],
            ["menu_items.id", "menu_items.restaurant_id"],
            name="wr_item_menu_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_waiter_request_items_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["waiter_request_id", "restaurant_id"],
            ["waiter_requests.id", "waiter_requests.restaurant_id"],
            name="wr_item_request_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_waiter_request_items"),
    )
    op.create_index(
        "ix_waiter_request_items_restaurant_id",
        "waiter_request_items",
        ["restaurant_id"],
        unique=False,
    )
    op.create_index(
        "ix_waiter_request_items_waiter_request_id",
        "waiter_request_items",
        ["waiter_request_id"],
        unique=False,
    )

    op.create_table(
        "order_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("menu_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dish_slug", sa.String(length=120), nullable=False),
        sa.Column("dish_name_snapshot", sa.String(length=160), nullable=False),
        sa.Column("dietary_snapshot", sa.String(length=16), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price_snapshot", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("line_total", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.CheckConstraint(
            "dietary_snapshot IN ('veg', 'non-veg')",
            name=op.f("ck_order_items_dietary_valid"),
        ),
        sa.CheckConstraint(
            "line_total >= 0",
            name=op.f("ck_order_items_line_total_non_negative"),
        ),
        sa.CheckConstraint(
            "quantity >= 1 AND quantity <= 50",
            name=op.f("ck_order_items_quantity_range"),
        ),
        sa.CheckConstraint(
            "unit_price_snapshot >= 0",
            name=op.f("ck_order_items_unit_price_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["menu_item_id", "restaurant_id"],
            ["menu_items.id", "menu_items.restaurant_id"],
            name="order_item_menu_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["order_id", "restaurant_id"],
            ["orders.id", "orders.restaurant_id"],
            name="order_item_order_same_restaurant",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name="fk_order_items_restaurant_id_restaurants",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_order_items"),
    )
    op.create_index("ix_order_items_order_id", "order_items", ["order_id"], unique=False)
    op.create_index(
        "ix_order_items_restaurant_id", "order_items", ["restaurant_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_order_items_restaurant_id", table_name="order_items")
    op.drop_index("ix_order_items_order_id", table_name="order_items")
    op.drop_table("order_items")
    op.drop_index(
        "ix_waiter_request_items_waiter_request_id", table_name="waiter_request_items"
    )
    op.drop_index(
        "ix_waiter_request_items_restaurant_id", table_name="waiter_request_items"
    )
    op.drop_table("waiter_request_items")
    op.drop_index("uq_orders_restaurant_idempotency", table_name="orders")
    op.drop_index("ix_orders_restaurant_type_created", table_name="orders")
    op.drop_index("ix_orders_restaurant_status_created", table_name="orders")
    op.drop_index("ix_orders_restaurant_id", table_name="orders")
    op.drop_index("ix_orders_restaurant_created", table_name="orders")
    op.drop_table("orders")
    op.drop_index(
        "uq_waiter_requests_restaurant_idempotency", table_name="waiter_requests"
    )
    op.drop_index(
        "ix_waiter_requests_restaurant_status_created", table_name="waiter_requests"
    )
    op.drop_index("ix_waiter_requests_restaurant_id", table_name="waiter_requests")
    op.drop_index(
        "ix_waiter_requests_restaurant_created", table_name="waiter_requests"
    )
    op.drop_table("waiter_requests")
    op.drop_index("ix_menu_items_restaurant_id", table_name="menu_items")
    op.drop_index("ix_menu_items_restaurant_catalog", table_name="menu_items")
    op.drop_table("menu_items")
    op.drop_index(
        "ix_restaurant_tables_restaurant_id", table_name="restaurant_tables"
    )
    op.drop_index(
        "ix_restaurant_tables_restaurant_active", table_name="restaurant_tables"
    )
    op.drop_table("restaurant_tables")
    op.drop_index("ix_categories_restaurant_id", table_name="categories")
    op.drop_index(
        "ix_categories_restaurant_active_order", table_name="categories"
    )
    op.drop_table("categories")
    op.drop_index("ix_admin_users_restaurant_id", table_name="admin_users")
    op.drop_index("ix_admin_users_restaurant_active", table_name="admin_users")
    op.drop_index("ix_admin_users_email", table_name="admin_users")
    op.drop_table("admin_users")
    op.drop_index("ix_restaurants_slug", table_name="restaurants")
    op.drop_index("ix_restaurants_is_active", table_name="restaurants")
    op.drop_table("restaurants")
