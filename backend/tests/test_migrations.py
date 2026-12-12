from decimal import Decimal
from pathlib import Path
import uuid

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import (
    AdminUser,
    Category,
    MenuItem,
    Order,
    OrderItem,
    Restaurant,
    RestaurantTable,
    WaiterRequest,
    WaiterRequestItem,
)


def _get_test_db_url() -> str:
    settings = get_settings()
    url = settings.TEST_DATABASE_URL
    if not url or "CHANGE_ME" in url:
        raise RuntimeError(
            "TEST_DATABASE_URL is not configured with real local PostgreSQL credentials in backend/.env."
        )
    return url


def _build_alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_alembic_upgrade_downgrade_and_zero_drift() -> None:
    db_url = _get_test_db_url()
    cfg = _build_alembic_config(db_url)

    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    command.check(cfg)

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        assert tables == {
            "alembic_version",
            "restaurants",
            "admin_users",
            "categories",
            "menu_items",
            "restaurant_tables",
            "orders",
            "order_items",
            "waiter_requests",
            "waiter_request_items",
        }
    finally:
        engine.dispose()


def test_postgresql_isolation_non_cascade_and_checks() -> None:
    db_url = _get_test_db_url()
    cfg = _build_alembic_config(db_url)
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")

    engine = create_engine(db_url)
    try:
        with Session(engine) as session:
            r1 = Restaurant(slug="kesar-a", name="Kesar A")
            r2 = Restaurant(slug="kesar-b", name="Kesar B")
            session.add_all([r1, r2])
            session.flush()

            admin1 = AdminUser(
                restaurant_id=r1.id,
                email="admin1@example.com",
                password_hash="hashed-secret",
                full_name="Admin One",
            )
            t1 = RestaurantTable(restaurant_id=r1.id, table_number="01", label="Table 1")
            t2 = RestaurantTable(restaurant_id=r2.id, table_number="01", label="Table 1")
            cat1 = Category(restaurant_id=r1.id, slug="mains", name="Mains")
            cat2 = Category(restaurant_id=r2.id, slug="mains", name="Mains")
            session.add_all([admin1, t1, t2, cat1, cat2])
            session.flush()

            dish1 = MenuItem(
                restaurant_id=r1.id,
                category_id=cat1.id,
                slug="dish-1",
                name="Dish 1",
                price=Decimal("250.00"),
                dietary="veg",
            )
            dish2 = MenuItem(
                restaurant_id=r2.id,
                category_id=cat2.id,
                slug="dish-2",
                name="Dish 2",
                price=Decimal("300.00"),
                dietary="veg",
            )
            session.add_all([dish1, dish2])
            session.flush()

            order1 = Order(
                restaurant_id=r1.id,
                table_id=t1.id,
                table_number="01",
                order_number="ORD-101",
                order_type="DIRECT",
                status="RECEIVED",
                subtotal=Decimal("250.00"),
                gst_rate=Decimal("0.0500"),
                gst_amount=Decimal("12.50"),
                total_amount=Decimal("262.50"),
                tracking_token_hash="a" * 64,
                idempotency_key="idem-1",
                idempotency_payload_hash="p" * 64,
            )
            wr1 = WaiterRequest(
                restaurant_id=r1.id,
                table_id=t1.id,
                table_number="01",
                request_number="WR-201",
                request_type="CART_REVIEW",
                status="SENT",
                tracking_token_hash="b" * 64,
            )
            wr2 = WaiterRequest(
                restaurant_id=r2.id,
                table_id=t2.id,
                table_number="01",
                request_number="WR-201",
                request_type="CART_REVIEW",
                status="SENT",
                tracking_token_hash="c" * 64,
            )
            session.add_all([order1, wr1, wr2])
            session.flush()

            item1 = OrderItem(
                order_id=order1.id,
                restaurant_id=r1.id,
                menu_item_id=dish1.id,
                dish_slug=dish1.slug,
                dish_name_snapshot=dish1.name,
                dietary_snapshot="veg",
                quantity=1,
                unit_price_snapshot=Decimal("250.00"),
                line_total=Decimal("250.00"),
            )
            session.add(item1)
            session.commit()

            # 1. Deleting restaurant with historical orders must fail (ON DELETE RESTRICT)
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.delete(r1)
                    session.flush()

            # 2. Cross-restaurant Category on MenuItem must fail
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.add(
                        MenuItem(
                            id=uuid.uuid4(),
                            restaurant_id=r1.id,
                            category_id=cat2.id,
                            slug="bad-dish",
                            name="Bad Dish",
                            price=Decimal("100.00"),
                            dietary="veg",
                        )
                    )
                    session.flush()

            # 3. Cross-restaurant Table on Order must fail
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.add(
                        Order(
                            restaurant_id=r1.id,
                            table_id=t2.id,
                            table_number="01",
                            order_number="ORD-102",
                            order_type="DIRECT",
                            status="RECEIVED",
                            subtotal=Decimal("250.00"),
                            gst_rate=Decimal("0.0500"),
                            gst_amount=Decimal("12.50"),
                            total_amount=Decimal("262.50"),
                            tracking_token_hash="e" * 64,
                        )
                    )
                    session.flush()

            # 4. Cross-restaurant MenuItem on OrderItem must fail
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.add(
                        OrderItem(
                            order_id=order1.id,
                            restaurant_id=r1.id,
                            menu_item_id=dish2.id,
                            dish_slug=dish2.slug,
                            dish_name_snapshot=dish2.name,
                            dietary_snapshot="veg",
                            quantity=1,
                            unit_price_snapshot=Decimal("300.00"),
                            line_total=Decimal("300.00"),
                        )
                    )
                    session.flush()

            # 5. Cross-restaurant MenuItem on WaiterRequestItem must fail
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.add(
                        WaiterRequestItem(
                            waiter_request_id=wr1.id,
                            restaurant_id=r1.id,
                            menu_item_id=dish2.id,
                            dish_slug=dish2.slug,
                            dish_name_snapshot=dish2.name,
                            dietary_snapshot="veg",
                            quantity=1,
                            unit_price_snapshot=Decimal("300.00"),
                            line_total=Decimal("300.00"),
                        )
                    )
                    session.flush()

            # 6. Cross-restaurant WaiterRequest on Order must fail
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.add(
                        Order(
                            restaurant_id=r1.id,
                            table_id=t1.id,
                            table_number="01",
                            order_number="ORD-103",
                            order_type="WAITER_ASSISTED",
                            status="RECEIVED",
                            subtotal=Decimal("250.00"),
                            gst_rate=Decimal("0.0500"),
                            gst_amount=Decimal("12.50"),
                            total_amount=Decimal("262.50"),
                            waiter_request_id=wr2.id,
                            tracking_token_hash="d" * 64,
                        )
                    )
                    session.flush()

            # 7. Duplicate idempotency_key in same restaurant must fail partial unique index
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.add(
                        Order(
                            restaurant_id=r1.id,
                            table_id=t1.id,
                            table_number="01",
                            order_number="ORD-104",
                            order_type="DIRECT",
                            status="RECEIVED",
                            subtotal=Decimal("250.00"),
                            gst_rate=Decimal("0.0500"),
                            gst_amount=Decimal("12.50"),
                            total_amount=Decimal("262.50"),
                            tracking_token_hash="f" * 64,
                            idempotency_key="idem-1",
                            idempotency_payload_hash="q" * 64,
                        )
                    )
                    session.flush()

            # 8. Invalid quantity must fail CHECK constraint
            with pytest.raises(IntegrityError):
                with session.begin_nested():
                    session.add(
                        OrderItem(
                            order_id=order1.id,
                            restaurant_id=r1.id,
                            menu_item_id=dish1.id,
                            dish_slug=dish1.slug,
                            dish_name_snapshot=dish1.name,
                            dietary_snapshot="veg",
                            quantity=0,
                            unit_price_snapshot=Decimal("250.00"),
                            line_total=Decimal("0.00"),
                        )
                    )
                    session.flush()
    finally:
        engine.dispose()
