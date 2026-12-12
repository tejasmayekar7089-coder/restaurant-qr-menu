from decimal import Decimal
import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Numeric
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

import app.models  # noqa: F401
from app.core.config import Settings
from app.core.logging import SecretRedactingFilter
from app.core.money import calculate_order_totals, quantize_money
from app.db.base import Base
from app.db.session import get_engine
from app.main import create_app


EXPECTED_TABLES = {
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


def test_health_endpoint() -> None:
    app = create_app()
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert "env" in payload


def test_settings_pooling_cache_and_defaults() -> None:
    settings = Settings(
        APP_ENV="test",
        CORS_ALLOWED_ORIGINS="http://localhost:5173, http://127.0.0.1:5173",
    )
    assert settings.API_V1_PREFIX == "/api"
    assert settings.DB_POOL_SIZE == 5
    assert settings.DB_MAX_OVERFLOW == 5
    assert settings.DB_POOL_TIMEOUT == 30
    assert settings.DB_POOL_RECYCLE == 1800
    assert settings.MENU_CACHE_TTL_SECONDS == 60
    assert settings.cors_origins_list == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


def test_engine_configures_connection_pooling() -> None:
    engine = get_engine(
        "postgresql+psycopg://postgres:offline@127.0.0.1:5432/offline_db"
    )
    try:
        assert engine.pool.size() == 5
        assert engine.pool._max_overflow == 5
        assert engine.pool._timeout == 30
        assert engine.pool._recycle == 1800
    finally:
        engine.dispose()


def test_money_decimal_round_half_up() -> None:
    assert quantize_money(Decimal("10.005")) == Decimal("10.01")
    subtotal, gst, total = calculate_order_totals(Decimal("10.50"), Decimal("0.0500"))
    assert subtotal == Decimal("10.50")
    assert gst == Decimal("0.53")
    assert total == Decimal("11.03")

    subtotal2, gst2, total2 = calculate_order_totals(Decimal("123.45"), Decimal("0.0500"))
    assert subtotal2 == Decimal("123.45")
    assert gst2 == Decimal("6.17")
    assert total2 == Decimal("129.62")


def test_log_redacting_filter_masks_secrets() -> None:
    redactor = SecretRedactingFilter()
    record = logging.LogRecord(
        name="app.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Authorization: Bearer eyJabc.def.ghi password=mysecret tracking_token=raw123",
        args=(),
        exc_info=None,
    )
    assert redactor.filter(record) is True
    assert "eyJabc" not in record.msg
    assert "mysecret" not in record.msg
    assert "raw123" not in record.msg


def test_exactly_nine_tables_registered() -> None:
    assert set(Base.metadata.tables.keys()) == EXPECTED_TABLES


def test_postgresql_ddl_compiles_for_all_tables() -> None:
    pg_dialect = postgresql.dialect()
    for table in Base.metadata.sorted_tables:
        ddl = str(CreateTable(table).compile(dialect=pg_dialect))
        assert f"CREATE TABLE {table.name}" in ddl
        for index in table.indexes:
            idx_ddl = str(CreateIndex(index).compile(dialect=pg_dialect))
            assert "CREATE" in idx_ddl


def test_monetary_idempotency_and_non_cascade_constraints() -> None:
    orders = Base.metadata.tables["orders"]
    for col_name in ("subtotal", "gst_amount", "total_amount"):
        col_type = orders.c[col_name].type
        assert isinstance(col_type, Numeric)
        assert col_type.precision == 10
        assert col_type.scale == 2

    assert "idempotency_payload_hash" in orders.c
    assert "tracking_token_hash" in orders.c
    assert "recovery_token_hash" in orders.c
    assert "recovery_expires_at" in orders.c

    waiter_requests = Base.metadata.tables["waiter_requests"]
    assert "idempotency_payload_hash" in waiter_requests.c
    assert "recovery_token_hash" in waiter_requests.c
    assert "gst_rate" in waiter_requests.c

    # Verify restaurant deactivation column exists and historical FKs do not CASCADE delete
    restaurants = Base.metadata.tables["restaurants"]
    assert "is_active" in restaurants.c

    for table_name in ("orders", "order_items", "waiter_requests", "waiter_request_items"):
        table = Base.metadata.tables[table_name]
        fks = [c for c in table.constraints if isinstance(c, ForeignKeyConstraint)]
        assert fks
        for fk in fks:
            assert fk.ondelete == "RESTRICT", (
                f"Expected RESTRICT on {table_name}.{fk.name}, got {fk.ondelete}"
            )

    order_checks = {
        c.name
        for c in orders.constraints
        if isinstance(c, CheckConstraint)
    }
    assert any("order_type_valid" in (name or "") for name in order_checks)
    assert any("status_valid" in (name or "") for name in order_checks)


def test_alembic_initial_migration_offline_sql_generation(
    capsys: pytest.CaptureFixture[str],
) -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option(
        "sqlalchemy.url",
        "postgresql+psycopg://postgres:offline@127.0.0.1:5432/offline_db",
    )

    command.upgrade(cfg, "head", sql=True)
    sql_output = capsys.readouterr().out

    for table_name in EXPECTED_TABLES:
        assert f"CREATE TABLE {table_name}" in sql_output
    assert "uq_orders_restaurant_idempotency" in sql_output
    assert "uq_waiter_requests_restaurant_idempotency" in sql_output
    assert "ix_orders_restaurant_status_created" in sql_output
    assert "ix_menu_items_restaurant_catalog" in sql_output
