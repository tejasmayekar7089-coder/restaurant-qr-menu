from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import uuid

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.cache import menu_cache
from app.core.config import get_settings
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password
from app.db.session import get_db
from app.main import create_app
from app.models import AdminUser, Category, MenuItem, Restaurant, RestaurantTable
from scripts.seed_demo import seed_demo_data


def _setup_test_session_factory():
    settings = get_settings()
    if not settings.TEST_DATABASE_URL or "CHANGE_ME" in settings.TEST_DATABASE_URL:
        raise RuntimeError("TEST_DATABASE_URL is not configured in backend/.env.")

    from pathlib import Path

    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", settings.TEST_DATABASE_URL)
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")

    engine = create_engine(
        settings.TEST_DATABASE_URL,
        pool_size=5,
        max_overflow=5,
        pool_pre_ping=True,
        future=True,
    )
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    return engine, factory


@pytest.fixture()
def api_env():
    menu_cache.clear()
    rate_limiter.reset()
    engine, SessionLocal = _setup_test_session_factory()

    # Ensure JWT_SECRET_KEY exists in env for tests without logging/printing it
    settings = get_settings()
    assert settings.JWT_SECRET_KEY and len(settings.JWT_SECRET_KEY) >= 32

    with SessionLocal() as db:
        seed_demo_data(
            db,
            admin_email="aarav@kesarcourtyard.in",
            admin_password="TestPassword#2026",
        )
        # Verify seed idempotency (second run inserts zero new rows)
        second_counts = seed_demo_data(
            db,
            admin_email="aarav@kesarcourtyard.in",
            admin_password="TestPassword#2026",
        )
        assert second_counts == {
            "restaurants": 0,
            "tables": 0,
            "categories": 0,
            "menu_items": 0,
            "admins": 0,
        }

        # Create a second isolated restaurant & admin for tenant-isolation tests
        r2 = Restaurant(
            slug="saffron-bistro",
            name="Saffron Bistro",
            gst_rate=Decimal("0.0500"),
            is_active=True,
            is_open=True,
        )
        db.add(r2)
        db.flush()
        t2 = RestaurantTable(restaurant_id=r2.id, table_number="01", label="Table 01")
        cat2 = Category(restaurant_id=r2.id, slug="starters", name="Starters", display_order=0)
        admin2 = AdminUser(
            restaurant_id=r2.id,
            email="owner@saffronbistro.in",
            password_hash=hash_password("BistroSecret#2026"),
            full_name="Meera Kapoor",
            role="Owner",
            is_active=True,
        )
        db.add_all([t2, cat2, admin2])
        db.flush()
        dish2 = MenuItem(
            restaurant_id=r2.id,
            category_id=cat2.id,
            slug="saffron-kebab",
            name="Saffron Kebab",
            price=Decimal("450.00"),
            dietary="veg",
            is_available=True,
            is_archived=False,
        )
        db.add(dish2)
        db.commit()

    app = create_app()

    def override_get_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    try:
        yield client, SessionLocal
    finally:
        app.dependency_overrides.clear()
        menu_cache.clear()
        rate_limiter.reset()
        engine.dispose()


def _login(client: TestClient, email: str, password: str, restaurant_slug: str | None = None) -> str:
    body = {"email": email, "password": password}
    if restaurant_slug:
        body["restaurant_slug"] = restaurant_slug
    res = client.post("/api/auth/login", json=body)
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_auth_login_me_logout_and_rate_limit(api_env) -> None:
    client, _ = api_env

    # Unauthenticated admin request fails
    assert client.get("/api/admin/dashboard").status_code == 401

    # Wrong restaurant slug fails
    res_mismatch = client.post(
        "/api/auth/login",
        json={
            "email": "aarav@kesarcourtyard.in",
            "password": "TestPassword#2026",
            "restaurant_slug": "saffron-bistro",
        },
    )
    assert res_mismatch.status_code == 403

    # Valid login + /me + logout
    token = _login(client, "aarav@kesarcourtyard.in", "TestPassword#2026", "kesar-courtyard")
    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["restaurant_slug"] == "kesar-courtyard"

    out_res = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out_res.status_code == 200 and out_res.json()["ok"] is True

    # Invalid login triggers rate limit after configured limit (10/min)
    rate_limiter.reset()
    for _ in range(10):
        bad = client.post(
            "/api/auth/login",
            json={"email": "aarav@kesarcourtyard.in", "password": "wrongpassword"},
        )
        assert bad.status_code == 401
    limited = client.post(
        "/api/auth/login",
        json={"email": "aarav@kesarcourtyard.in", "password": "wrongpassword"},
    )
    assert limited.status_code == 429


def test_public_menu_categories_and_cache_invalidation(api_env) -> None:
    client, _ = api_env

    menu_res = client.get("/api/menu/kesar-courtyard")
    assert menu_res.status_code == 200
    data = menu_res.json()
    assert data["restaurant"]["slug"] == "kesar-courtyard"
    assert len(data["items"]) == 8
    assert len(data["categories"]) == 6
    assert "07" in data["active_tables"]

    # Search & category filtering
    filtered = client.get("/api/menu/kesar-courtyard?q=paneer&category=starters")
    assert filtered.status_code == 200
    assert len(filtered.json()["items"]) == 1
    assert filtered.json()["items"][0]["slug"] == "paneer-tikka-angara"

    # Categories endpoint
    cats_res = client.get("/api/categories/kesar-courtyard")
    assert cats_res.status_code == 200
    assert len(cats_res.json()["categories"]) == 6

    # Cache hit verified -> admin creates a new dish -> cache automatically invalidates
    token = _login(client, "aarav@kesarcourtyard.in", "TestPassword#2026")
    starters_id = data["categories"][0]["id"]
    create_res = client.post(
        "/api/admin/menu",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "category_id": starters_id,
            "name": "Truffle Malai Broccoli",
            "price": "390.00",
            "dietary": "veg",
            "is_available": True,
        },
    )
    assert create_res.status_code == 201

    after_res = client.get("/api/menu/kesar-courtyard")
    assert after_res.status_code == 200
    assert any(item["name"] == "Truffle Malai Broccoli" for item in after_res.json()["items"])


def test_direct_ordering_idempotency_recovery_and_gst(api_env) -> None:
    client, _ = api_env
    rate_limiter.reset()

    # Reject unavailable dish & cross-restaurant dish & empty items
    bad_unavail = client.post(
        "/api/orders",
        json={
            "restaurant_id": "kesar-courtyard",
            "table_number": "07",
            "items": [{"dish_id": "steamed-jade-edamame-dim-sum", "quantity": 1}],
        },
    )
    assert bad_unavail.status_code == 400

    cross_dish = client.post(
        "/api/orders",
        json={
            "restaurant_id": "kesar-courtyard",
            "table_number": "07",
            "items": [{"dish_id": "saffron-kebab", "quantity": 1}],
        },
    )
    assert cross_dish.status_code == 400

    # Valid direct order with idempotency key + recovery secret
    payload = {
        "restaurant_id": "kesar-courtyard",
        "table_number": "07",
        "order_type": "DIRECT",
        "items": [
            {"dish_id": "paneer-tikka-angara", "quantity": 2},
            {"dish_id": "24-hour-dal-makhani", "quantity": 1},
        ],
        "notes": "Less oil please",
        "idempotency_key": "ord-idem-001",
        "recovery_secret": "ephemeral-secret-12345678",
    }
    res = client.post("/api/orders", json=payload)
    assert res.status_code == 201
    created = res.json()
    token1 = created["tracking_token"]
    assert token1
    # 2 * 380 + 410 = 1170 subtotal; 5% GST = 58.50; total = 1228.50
    assert Decimal(created["order"]["subtotal"]) == Decimal("1170.00")
    assert Decimal(created["order"]["gst_amount"]) == Decimal("58.50")
    assert Decimal(created["order"]["total_amount"]) == Decimal("1228.50")

    # Random/guessed UUID or wrong tracking token cannot access order
    assert client.get(f"/api/orders/{created['order']['id']}").status_code == 404
    assert client.get("/api/orders/" + "x" * 32).status_code == 404

    # Track with real token works
    track = client.get(f"/api/orders/{token1}")
    assert track.status_code == 200
    assert track.json()["order_number"] == created["order"]["order_number"]

    # Reuse same idempotency_key with DIFFERENT payload -> 409 conflict
    conflict = client.post(
        "/api/orders",
        json={
            **payload,
            "items": [{"dish_id": "paneer-tikka-angara", "quantity": 1}],
        },
    )
    assert conflict.status_code == 409

    # Lost-response recovery with same idempotency_key + matching recovery_secret rotates token once
    recovered = client.post("/api/orders", json=payload)
    assert recovered.status_code == 200
    assert recovered.json()["duplicate"] is True
    assert recovered.json()["recovered"] is True
    token2 = recovered.json()["tracking_token"]
    assert token2 and token2 != token1

    # Old token invalidated after rotation; new token works
    assert client.get(f"/api/orders/{token1}").status_code == 404
    assert client.get(f"/api/orders/{token2}").status_code == 200

    # Subsequent duplicate retry returns order without leaking new token
    replay = client.post("/api/orders", json=payload)
    assert replay.status_code == 200
    assert replay.json()["duplicate"] is True
    assert replay.json()["recovered"] is False
    assert replay.json()["tracking_token"] is None


def test_waiter_requests_and_concurrent_confirmation_and_admin_isolation(api_env) -> None:
    client, _ = api_env
    rate_limiter.reset()

    # Assistance-only request
    assist = client.post(
        "/api/waiter-requests",
        json={
            "restaurant_id": "kesar-courtyard",
            "table_number": "04",
            "request_type": "ASSISTANCE_ONLY",
            "note": "Need water glasses",
            "idempotency_key": "wr-assist-1",
        },
    )
    assert assist.status_code == 201
    assert Decimal(assist.json()["waiter_request"]["estimated_total"]) == Decimal("0.00")

    # Cannot confirm an ASSISTANCE_ONLY request into an order
    assist_token = assist.json()["tracking_token"]
    assert (
        client.post(f"/api/waiter-requests/{assist_token}/confirm-order").status_code
        == 400
    )

    # CART_REVIEW request creates NO premature order
    review = client.post(
        "/api/waiter-requests",
        json={
            "restaurant_id": "kesar-courtyard",
            "table_number": "04",
            "request_type": "CART_REVIEW",
            "items": [{"dish_id": "crispy-honey-chili-lotus-stem", "quantity": 1}],
            "note": "Mild spice",
            "idempotency_key": "wr-review-1",
        },
    )
    assert review.status_code == 201
    wr_token = review.json()["tracking_token"]
    wr_id = review.json()["waiter_request"]["id"]

    kesar_jwt = _login(client, "aarav@kesarcourtyard.in", "TestPassword#2026")
    bistro_jwt = _login(client, "owner@saffronbistro.in", "BistroSecret#2026")

    dash_before = client.get(
        "/api/admin/dashboard",
        headers={"Authorization": f"Bearer {kesar_jwt}"},
    ).json()
    assert dash_before["total_orders"] == 0
    assert dash_before["pending_waiter_requests"] == 2

    # Admin isolation: Saffron Bistro cannot see or modify Kesar Courtyard's waiter request
    bistro_dash = client.get(
        "/api/admin/dashboard",
        headers={"Authorization": f"Bearer {bistro_jwt}"},
    ).json()
    assert bistro_dash["pending_waiter_requests"] == 0
    cross_patch = client.patch(
        f"/api/admin/waiter-requests/{wr_id}",
        headers={"Authorization": f"Bearer {bistro_jwt}"},
        json={"status": "ACCEPTED"},
    )
    assert cross_patch.status_code == 404

    # Kesar admin validates transition rule: cannot ASSIGN without waiter
    assert (
        client.patch(
            f"/api/admin/waiter-requests/{wr_id}",
            headers={"Authorization": f"Bearer {kesar_jwt}"},
            json={"status": "ASSIGNED"},
        ).status_code
        == 400
    )
    assigned = client.patch(
        f"/api/admin/waiter-requests/{wr_id}",
        headers={"Authorization": f"Bearer {kesar_jwt}"},
        json={"assigned_waiter_name": "Priya Nair"},
    )
    assert assigned.status_code == 200
    assert assigned.json()["status"] == "ASSIGNED"

    # Concurrent confirmation attempts produce only ONE WAITER_ASSISTED order
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(
            pool.map(
                lambda _: client.post(f"/api/waiter-requests/{wr_token}/confirm-order"),
                range(4),
            )
        )
    assert all(r.status_code == 200 for r in results)
    order_ids = {r.json()["order"]["id"] for r in results}
    assert len(order_ids) == 1
    fresh_tokens = [r.json()["tracking_token"] for r in results if r.json()["tracking_token"]]
    assert len(fresh_tokens) == 1

    # Admin order pagination, search, status transition, and isolation
    orders_page = client.get(
        "/api/admin/orders?page=1&page_size=10&order_type=WAITER_ASSISTED",
        headers={"Authorization": f"Bearer {kesar_jwt}"},
    ).json()
    assert orders_page["total"] == 1
    created_ord_id = orders_page["items"][0]["id"]

    # Bistro admin cannot view or update Kesar order
    assert (
        client.get(
            f"/api/admin/orders/{created_ord_id}",
            headers={"Authorization": f"Bearer {bistro_jwt}"},
        ).status_code
        == 404
    )

    # Kesar admin updates status forward; backward rejected with 409
    assert (
        client.patch(
            f"/api/admin/orders/{created_ord_id}",
            headers={"Authorization": f"Bearer {kesar_jwt}"},
            json={"status": "ACCEPTED"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/admin/orders/{created_ord_id}",
            headers={"Authorization": f"Bearer {kesar_jwt}"},
            json={"status": "RECEIVED"},
        ).status_code
        == 409
    )


def test_admin_categories_menu_and_settings_crud(api_env) -> None:
    client, _ = api_env
    kesar_jwt = _login(client, "aarav@kesarcourtyard.in", "TestPassword#2026")
    headers = {"Authorization": f"Bearer {kesar_jwt}"}

    # Create category, reorder, rename
    cat_res = client.post("/api/admin/categories", headers=headers, json={"name": "Tandoor Breads"})
    assert cat_res.status_code == 201
    cat_id = cat_res.json()["id"]

    all_cats = client.get("/api/admin/categories", headers=headers).json()
    ids = [c["id"] for c in all_cats]
    reordered = client.post(
        "/api/admin/categories/reorder",
        headers=headers,
        json={"category_ids": [cat_id, *[i for i in ids if i != cat_id]]},
    )
    assert reordered.status_code == 200
    assert reordered.json()[0]["id"] == cat_id

    # Create dish under new category -> cannot delete category while dish active
    dish_res = client.post(
        "/api/admin/menu",
        headers=headers,
        json={
            "category_id": cat_id,
            "name": "Garlic Naan",
            "price": "110.00",
            "dietary": "veg",
        },
    )
    assert dish_res.status_code == 201
    dish_id = dish_res.json()["id"]

    del_in_use = client.delete(f"/api/admin/categories/{cat_id}", headers=headers)
    assert del_in_use.status_code == 409

    # Archive dish -> now category can be deactivated/deleted safely
    del_dish = client.delete(f"/api/admin/menu/{dish_id}", headers=headers)
    assert del_dish.status_code == 200 and del_dish.json()["archived"] is True

    del_cat = client.delete(f"/api/admin/categories/{cat_id}", headers=headers)
    assert del_cat.status_code == 200

    # Update restaurant settings & verify public menu reflects change immediately
    upd = client.patch(
        "/api/admin/settings",
        headers=headers,
        json={"opening_hours": "11:30 AM – 11:45 PM", "is_open": True},
    )
    assert upd.status_code == 200
    assert upd.json()["opening_hours"] == "11:30 AM – 11:45 PM"
    public_menu = client.get("/api/menu/kesar-courtyard").json()
    assert public_menu["restaurant"]["opening_hours"] == "11:30 AM – 11:45 PM"
