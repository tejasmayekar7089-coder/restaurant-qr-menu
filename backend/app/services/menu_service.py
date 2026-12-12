import re
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.cache import menu_cache
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.money import quantize_money, quantize_rate
from app.models import Category, MenuItem, Restaurant, RestaurantTable
from app.schemas.menu import (
    CategoryCreateIn,
    CategoryOut,
    CategoryReorderIn,
    CategoryUpdateIn,
    MenuItemCreateIn,
    MenuItemOut,
    MenuItemUpdateIn,
    PublicCategoriesResponse,
    PublicMenuResponse,
    RestaurantPublicOut,
    RestaurantSettingsUpdateIn,
    RestaurantTableCreateIn,
    RestaurantTableOut,
)
from app.services.restaurant_service import normalize_table_number, resolve_restaurant

_SLUG_CLEAN_RE = re.compile(r"[^a-z0-9]+")


def _slugify(value: str, fallback: str = "item") -> str:
    slug = _SLUG_CLEAN_RE.sub("-", value.strip().lower()).strip("-")
    return slug or fallback


def _cache_key(restaurant_id: uuid.UUID) -> str:
    return f"menu:{restaurant_id}"


def invalidate_menu_cache(restaurant_id: uuid.UUID) -> None:
    menu_cache.invalidate_prefix(f"menu:{restaurant_id}")


def _to_restaurant_out(restaurant: Restaurant) -> RestaurantPublicOut:
    return RestaurantPublicOut(
        id=restaurant.id,
        slug=restaurant.slug,
        name=restaurant.name,
        cuisine_type=restaurant.cuisine_type,
        description=restaurant.description,
        location=restaurant.location,
        opening_hours=restaurant.opening_hours,
        logo_url=restaurant.logo_url,
        hero_image_url=restaurant.hero_image_url,
        is_open=restaurant.is_open,
        gst_rate=restaurant.gst_rate,
    )


def _to_menu_item_out(item: MenuItem, category: Category) -> MenuItemOut:
    tags = list(item.tags) if isinstance(item.tags, list) else []
    if category.slug not in tags:
        tags = [category.slug, *tags]
    return MenuItemOut(
        id=item.id,
        category_id=item.category_id,
        category_slug=category.slug,
        category_name=category.name,
        slug=item.slug,
        name=item.name,
        short_description=item.short_description,
        detail_description=item.detail_description,
        price=item.price,
        dietary=item.dietary,
        badge=item.badge,
        tags=tags,
        portion=item.portion,
        spice_level=item.spice_level,
        prep_time=item.prep_time,
        ingredients=item.ingredients,
        allergen_note=item.allergen_note,
        image_url=item.image_url,
        is_available=item.is_available,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


def _build_cached_menu(db: Session, restaurant: Restaurant) -> PublicMenuResponse:
    cached = menu_cache.get(_cache_key(restaurant.id))
    if cached is not None:
        return cached

    categories = (
        db.execute(
            select(Category)
            .where(
                Category.restaurant_id == restaurant.id,
                Category.is_active.is_(True),
            )
            .order_by(Category.display_order.asc(), Category.name.asc())
        )
        .scalars()
        .all()
    )

    cat_map = {c.id: c for c in categories}

    rows = db.execute(
        select(MenuItem, Category)
        .join(Category, MenuItem.category_id == Category.id)
        .where(
            MenuItem.restaurant_id == restaurant.id,
            MenuItem.is_archived.is_(False),
            Category.restaurant_id == restaurant.id,
            Category.is_active.is_(True),
        )
        .order_by(Category.display_order.asc(), MenuItem.created_at.asc(), MenuItem.name.asc())
    ).all()

    items_out = [_to_menu_item_out(item, cat) for item, cat in rows]

    counts_by_cat: dict[str, int] = {}
    for item_out in items_out:
        for tag in item_out.tags:
            counts_by_cat[tag] = counts_by_cat.get(tag, 0) + 1

    categories_out = [
        CategoryOut(
            id=c.id,
            slug=c.slug,
            name=c.name,
            display_order=c.display_order,
            is_active=c.is_active,
            dish_count=counts_by_cat.get(c.slug, 0)
            or sum(1 for item in items_out if item.category_id == c.id),
        )
        for c in categories
    ]

    tables = (
        db.execute(
            select(RestaurantTable.table_number)
            .where(
                RestaurantTable.restaurant_id == restaurant.id,
                RestaurantTable.is_active.is_(True),
            )
            .order_by(RestaurantTable.table_number.asc())
        )
        .scalars()
        .all()
    )

    response = PublicMenuResponse(
        restaurant=_to_restaurant_out(restaurant),
        categories=categories_out,
        items=items_out,
        active_tables=list(tables),
    )
    settings = get_settings()
    menu_cache.set(
        _cache_key(restaurant.id),
        response,
        ttl_seconds=settings.MENU_CACHE_TTL_SECONDS,
    )
    return response


def get_public_menu(
    db: Session,
    restaurant_identifier: str,
    *,
    search_query: str | None = None,
    category_slug: str | None = None,
) -> PublicMenuResponse:
    restaurant = resolve_restaurant(db, restaurant_identifier, require_active=True)
    full_menu = _build_cached_menu(db, restaurant)

    q = (search_query or "").strip().lower()
    cat = (category_slug or "").strip().lower()
    if not q and (not cat or cat == "all"):
        return full_menu

    filtered = []
    for item in full_menu.items:
        matches_cat = not cat or cat == "all" or item.category_slug == cat or cat in item.tags
        if not matches_cat:
            continue
        if q:
            haystack = " ".join(
                [
                    item.name,
                    item.short_description,
                    item.detail_description,
                    item.ingredients,
                    item.category_name,
                    " ".join(item.tags),
                ]
            ).lower()
            if q not in haystack:
                continue
        filtered.append(item)

    return PublicMenuResponse(
        restaurant=full_menu.restaurant,
        categories=full_menu.categories,
        items=filtered,
        active_tables=full_menu.active_tables,
    )


def get_public_categories(
    db: Session,
    restaurant_identifier: str,
) -> PublicCategoriesResponse:
    menu_data = get_public_menu(db, restaurant_identifier)
    return PublicCategoriesResponse(
        restaurant_id=menu_data.restaurant.id,
        restaurant_slug=menu_data.restaurant.slug,
        categories=menu_data.categories,
    )


# ---------------------------------------------------------------------------
# Admin Category Management
# ---------------------------------------------------------------------------


def list_admin_categories(db: Session, restaurant_id: uuid.UUID) -> list[CategoryOut]:
    categories = (
        db.execute(
            select(Category)
            .where(Category.restaurant_id == restaurant_id)
            .order_by(Category.display_order.asc(), Category.name.asc())
        )
        .scalars()
        .all()
    )
    rows = db.execute(
        select(MenuItem.category_id, func.count(MenuItem.id))
        .where(
            MenuItem.restaurant_id == restaurant_id,
            MenuItem.is_archived.is_(False),
        )
        .group_by(MenuItem.category_id)
    ).all()
    count_map = {cat_id: count for cat_id, count in rows}

    return [
        CategoryOut(
            id=cat.id,
            slug=cat.slug,
            name=cat.name,
            display_order=cat.display_order,
            is_active=cat.is_active,
            dish_count=int(count_map.get(cat.id, 0)),
        )
        for cat in categories
    ]


def create_admin_category(
    db: Session, restaurant_id: uuid.UUID, payload: CategoryCreateIn
) -> CategoryOut:
    name = payload.name.strip()
    base_slug = _slugify(payload.slug or name, fallback="category")

    slug = base_slug
    suffix = 2
    while (
        db.execute(
            select(Category.id).where(
                Category.restaurant_id == restaurant_id,
                Category.slug == slug,
            )
        ).scalar_one_or_none()
        is not None
    ):
        slug = f"{base_slug}-{suffix}"
        suffix += 1

    if payload.display_order is None:
        max_order = db.execute(
            select(func.coalesce(func.max(Category.display_order), -1)).where(
                Category.restaurant_id == restaurant_id
            )
        ).scalar_one()
        display_order = int(max_order) + 1
    else:
        display_order = payload.display_order

    cat = Category(
        restaurant_id=restaurant_id,
        slug=slug,
        name=name,
        display_order=display_order,
        is_active=payload.is_active,
    )
    db.add(cat)
    db.commit()
    db.refresh(cat)
    invalidate_menu_cache(restaurant_id)
    return CategoryOut(
        id=cat.id,
        slug=cat.slug,
        name=cat.name,
        display_order=cat.display_order,
        is_active=cat.is_active,
        dish_count=0,
    )


def update_admin_category(
    db: Session,
    restaurant_id: uuid.UUID,
    category_id: uuid.UUID,
    payload: CategoryUpdateIn,
) -> CategoryOut:
    cat = db.execute(
        select(Category).where(
            Category.id == category_id,
            Category.restaurant_id == restaurant_id,
        )
    ).scalar_one_or_none()
    if not cat:
        raise AppError("Category not found.", code="CATEGORY_NOT_FOUND", status_code=404)

    if payload.name is not None:
        cat.name = payload.name.strip()
    if payload.display_order is not None:
        cat.display_order = payload.display_order
    if payload.is_active is not None:
        cat.is_active = payload.is_active

    db.commit()
    db.refresh(cat)
    invalidate_menu_cache(restaurant_id)

    dish_count = db.execute(
        select(func.count(MenuItem.id)).where(
            MenuItem.restaurant_id == restaurant_id,
            MenuItem.category_id == cat.id,
            MenuItem.is_archived.is_(False),
        )
    ).scalar_one()

    return CategoryOut(
        id=cat.id,
        slug=cat.slug,
        name=cat.name,
        display_order=cat.display_order,
        is_active=cat.is_active,
        dish_count=int(dish_count),
    )


def reorder_admin_categories(
    db: Session, restaurant_id: uuid.UUID, payload: CategoryReorderIn
) -> list[CategoryOut]:
    categories = (
        db.execute(
            select(Category).where(Category.restaurant_id == restaurant_id)
        )
        .scalars()
        .all()
    )
    cat_map = {cat.id: cat for cat in categories}
    for cid in payload.category_ids:
        if cid not in cat_map:
            raise AppError(
                "One or more categories do not belong to this restaurant.",
                code="CATEGORY_NOT_FOUND",
                status_code=404,
            )

    seen: set[uuid.UUID] = set()
    order_idx = 0
    for cid in payload.category_ids:
        if cid not in seen:
            cat_map[cid].display_order = order_idx
            seen.add(cid)
            order_idx += 1

    for cat in sorted(categories, key=lambda c: c.display_order):
        if cat.id not in seen:
            cat.display_order = order_idx
            order_idx += 1

    db.commit()
    invalidate_menu_cache(restaurant_id)
    return list_admin_categories(db, restaurant_id)


def delete_admin_category(
    db: Session, restaurant_id: uuid.UUID, category_id: uuid.UUID
) -> dict[str, str | bool]:
    cat = db.execute(
        select(Category).where(
            Category.id == category_id,
            Category.restaurant_id == restaurant_id,
        )
    ).scalar_one_or_none()
    if not cat:
        raise AppError("Category not found.", code="CATEGORY_NOT_FOUND", status_code=404)

    active_dish_count = db.execute(
        select(func.count(MenuItem.id)).where(
            MenuItem.restaurant_id == restaurant_id,
            MenuItem.category_id == cat.id,
            MenuItem.is_archived.is_(False),
        )
    ).scalar_one()
    if active_dish_count > 0:
        raise AppError(
            "Cannot delete a category that still contains active menu items. Move or remove its dishes first.",
            code="CATEGORY_IN_USE",
            status_code=409,
        )

    total_dish_refs = db.execute(
        select(func.count(MenuItem.id)).where(
            MenuItem.restaurant_id == restaurant_id,
            MenuItem.category_id == cat.id,
        )
    ).scalar_one()

    if total_dish_refs > 0:
        cat.is_active = False
        db.commit()
        invalidate_menu_cache(restaurant_id)
        return {"deleted": False, "deactivated": True, "id": str(cat.id)}

    db.delete(cat)
    db.commit()
    invalidate_menu_cache(restaurant_id)
    return {"deleted": True, "deactivated": False, "id": str(cat.id)}


# ---------------------------------------------------------------------------
# Admin Menu Item Management
# ---------------------------------------------------------------------------


def list_admin_menu_items(
    db: Session,
    restaurant_id: uuid.UUID,
    *,
    search_query: str | None = None,
    category_slug: str | None = None,
    availability: str | None = None,
) -> list[MenuItemOut]:
    stmt = (
        select(MenuItem, Category)
        .join(Category, MenuItem.category_id == Category.id)
        .where(
            MenuItem.restaurant_id == restaurant_id,
            Category.restaurant_id == restaurant_id,
            MenuItem.is_archived.is_(False),
        )
        .order_by(Category.display_order.asc(), MenuItem.created_at.asc(), MenuItem.name.asc())
    )
    rows = db.execute(stmt).all()
    q = (search_query or "").strip().lower()
    cat_filter = (category_slug or "").strip().lower()
    avail_filter = (availability or "").strip().lower()

    results: list[MenuItemOut] = []
    for item, cat in rows:
        if q and q not in item.name.lower() and q not in item.short_description.lower():
            continue
        if cat_filter and cat_filter != "all":
            if cat.slug != cat_filter and cat.name.lower() != cat_filter and cat_filter not in (item.tags or []):
                continue
        if avail_filter == "available" and not item.is_available:
            continue
        if avail_filter == "unavailable" and item.is_available:
            continue
        results.append(_to_menu_item_out(item, cat))
    return results


def get_admin_menu_item(
    db: Session, restaurant_id: uuid.UUID, item_id: uuid.UUID
) -> MenuItemOut:
    row = db.execute(
        select(MenuItem, Category)
        .join(Category, MenuItem.category_id == Category.id)
        .where(
            MenuItem.id == item_id,
            MenuItem.restaurant_id == restaurant_id,
            MenuItem.is_archived.is_(False),
        )
    ).first()
    if not row:
        raise AppError("Menu item not found.", code="DISH_NOT_FOUND", status_code=404)
    return _to_menu_item_out(row[0], row[1])


def create_admin_menu_item(
    db: Session, restaurant_id: uuid.UUID, payload: MenuItemCreateIn
) -> MenuItemOut:
    cat = db.execute(
        select(Category).where(
            Category.id == payload.category_id,
            Category.restaurant_id == restaurant_id,
        )
    ).scalar_one_or_none()
    if not cat:
        raise AppError(
            "Selected category does not belong to this restaurant.",
            code="CATEGORY_NOT_FOUND",
            status_code=404,
        )

    base_slug = _slugify(payload.slug or payload.name, fallback="dish")
    slug = base_slug
    suffix = 2
    while (
        db.execute(
            select(MenuItem.id).where(
                MenuItem.restaurant_id == restaurant_id,
                MenuItem.slug == slug,
            )
        ).scalar_one_or_none()
        is not None
    ):
        slug = f"{base_slug}-{suffix}"
        suffix += 1

    clean_tags = [str(t).strip().lower() for t in payload.tags if str(t).strip()]
    if cat.slug not in clean_tags:
        clean_tags.insert(0, cat.slug)

    item = MenuItem(
        restaurant_id=restaurant_id,
        category_id=cat.id,
        slug=slug,
        name=payload.name.strip(),
        short_description=payload.short_description.strip(),
        detail_description=(payload.detail_description or payload.short_description).strip(),
        price=quantize_money(payload.price),
        dietary=payload.dietary,
        badge=payload.badge.strip() if payload.badge and payload.badge.strip() else None,
        tags=clean_tags,
        portion=payload.portion.strip() or "1 serving",
        spice_level=payload.spice_level.strip() or "Medium",
        prep_time=payload.prep_time.strip() or "15 mins",
        ingredients=payload.ingredients.strip(),
        allergen_note=payload.allergen_note.strip(),
        image_url=payload.image_url.strip(),
        is_available=payload.is_available,
        is_archived=False,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    invalidate_menu_cache(restaurant_id)
    return _to_menu_item_out(item, cat)


def update_admin_menu_item(
    db: Session,
    restaurant_id: uuid.UUID,
    item_id: uuid.UUID,
    payload: MenuItemUpdateIn,
) -> MenuItemOut:
    item = db.execute(
        select(MenuItem).where(
            MenuItem.id == item_id,
            MenuItem.restaurant_id == restaurant_id,
            MenuItem.is_archived.is_(False),
        )
    ).scalar_one_or_none()
    if not item:
        raise AppError("Menu item not found.", code="DISH_NOT_FOUND", status_code=404)

    target_cat_id = payload.category_id or item.category_id
    cat = db.execute(
        select(Category).where(
            Category.id == target_cat_id,
            Category.restaurant_id == restaurant_id,
        )
    ).scalar_one_or_none()
    if not cat:
        raise AppError(
            "Selected category does not belong to this restaurant.",
            code="CATEGORY_NOT_FOUND",
            status_code=404,
        )

    if payload.category_id is not None:
        item.category_id = cat.id
    if payload.name is not None:
        item.name = payload.name.strip()
    if payload.short_description is not None:
        item.short_description = payload.short_description.strip()
    if payload.detail_description is not None:
        item.detail_description = payload.detail_description.strip()
    if payload.price is not None:
        item.price = quantize_money(payload.price)
    if payload.dietary is not None:
        item.dietary = payload.dietary
    if payload.badge is not None:
        clean_badge = payload.badge.strip()
        item.badge = clean_badge if clean_badge and clean_badge.lower() != "none" else None
    if payload.tags is not None:
        clean_tags = [str(t).strip().lower() for t in payload.tags if str(t).strip()]
        if cat.slug not in clean_tags:
            clean_tags.insert(0, cat.slug)
        item.tags = clean_tags
    elif payload.category_id is not None:
        existing_tags = list(item.tags) if isinstance(item.tags, list) else []
        if cat.slug not in existing_tags:
            item.tags = [cat.slug, *existing_tags]
    if payload.portion is not None:
        item.portion = payload.portion.strip()
    if payload.spice_level is not None:
        item.spice_level = payload.spice_level.strip()
    if payload.prep_time is not None:
        item.prep_time = payload.prep_time.strip()
    if payload.ingredients is not None:
        item.ingredients = payload.ingredients.strip()
    if payload.allergen_note is not None:
        item.allergen_note = payload.allergen_note.strip()
    if payload.image_url is not None:
        item.image_url = payload.image_url.strip()
    if payload.is_available is not None:
        item.is_available = payload.is_available

    db.commit()
    db.refresh(item)
    invalidate_menu_cache(restaurant_id)
    return _to_menu_item_out(item, cat)


def archive_admin_menu_item(
    db: Session, restaurant_id: uuid.UUID, item_id: uuid.UUID
) -> dict[str, str | bool]:
    """Soft-archive a menu item so historical order_items snapshots stay intact."""
    item = db.execute(
        select(MenuItem).where(
            MenuItem.id == item_id,
            MenuItem.restaurant_id == restaurant_id,
            MenuItem.is_archived.is_(False),
        )
    ).scalar_one_or_none()
    if not item:
        raise AppError("Menu item not found.", code="DISH_NOT_FOUND", status_code=404)

    item.is_archived = True
    item.is_available = False
    db.commit()
    invalidate_menu_cache(restaurant_id)
    return {"archived": True, "id": str(item.id)}


# ---------------------------------------------------------------------------
# Admin Restaurant Settings & Tables
# ---------------------------------------------------------------------------


def get_restaurant_settings(restaurant: Restaurant) -> RestaurantPublicOut:
    return _to_restaurant_out(restaurant)


def update_restaurant_settings(
    db: Session,
    restaurant: Restaurant,
    payload: RestaurantSettingsUpdateIn,
) -> RestaurantPublicOut:
    if payload.name is not None:
        restaurant.name = payload.name.strip()
    if payload.cuisine_type is not None:
        restaurant.cuisine_type = payload.cuisine_type.strip()
    if payload.description is not None:
        restaurant.description = payload.description.strip()
    if payload.location is not None:
        restaurant.location = payload.location.strip()
    if payload.opening_hours is not None:
        restaurant.opening_hours = payload.opening_hours.strip()
    if payload.logo_url is not None:
        restaurant.logo_url = payload.logo_url.strip()
    if payload.hero_image_url is not None:
        restaurant.hero_image_url = payload.hero_image_url.strip()
    if payload.is_open is not None:
        restaurant.is_open = payload.is_open
    if payload.gst_rate is not None:
        restaurant.gst_rate = quantize_rate(payload.gst_rate)

    db.commit()
    db.refresh(restaurant)
    invalidate_menu_cache(restaurant.id)
    return _to_restaurant_out(restaurant)


def list_admin_tables(db: Session, restaurant_id: uuid.UUID) -> list[RestaurantTableOut]:
    tables = (
        db.execute(
            select(RestaurantTable)
            .where(RestaurantTable.restaurant_id == restaurant_id)
            .order_by(RestaurantTable.table_number.asc())
        )
        .scalars()
        .all()
    )
    return [
        RestaurantTableOut(
            id=t.id,
            table_number=t.table_number,
            label=t.label,
            capacity=t.capacity,
            is_active=t.is_active,
        )
        for t in tables
    ]


def create_admin_table(
    db: Session, restaurant_id: uuid.UUID, payload: RestaurantTableCreateIn
) -> RestaurantTableOut:
    clean_num = normalize_table_number(payload.table_number)
    existing = db.execute(
        select(RestaurantTable.id).where(
            RestaurantTable.restaurant_id == restaurant_id,
            RestaurantTable.table_number == clean_num,
        )
    ).scalar_one_or_none()
    if existing:
        raise AppError(
            f"Table '{clean_num}' already exists.",
            code="TABLE_EXISTS",
            status_code=409,
        )

    table = RestaurantTable(
        restaurant_id=restaurant_id,
        table_number=clean_num,
        label=payload.label.strip() or f"Table {clean_num}",
        capacity=payload.capacity,
        is_active=payload.is_active,
    )
    db.add(table)
    db.commit()
    db.refresh(table)
    invalidate_menu_cache(restaurant_id)
    return RestaurantTableOut(
        id=table.id,
        table_number=table.table_number,
        label=table.label,
        capacity=table.capacity,
        is_active=table.is_active,
    )
