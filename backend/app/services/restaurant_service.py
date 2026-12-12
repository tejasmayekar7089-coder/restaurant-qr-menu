import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.models import Restaurant, RestaurantTable


def normalize_slug(value: str) -> str:
    return value.strip().lower()


def normalize_table_number(value: str) -> str:
    raw = value.strip()
    if raw.isdigit():
        return raw.zfill(2)
    return raw


def resolve_restaurant(
    db: Session,
    identifier: str,
    *,
    for_update: bool = False,
    require_active: bool = True,
) -> Restaurant:
    """Resolve a restaurant by UUID or slug, enforcing active status when required."""
    raw = (identifier or "").strip()
    if not raw:
        raise AppError(
            "Restaurant identifier is required.",
            code="INVALID_RESTAURANT",
            status_code=400,
        )

    stmt = select(Restaurant)
    parsed_uuid: uuid.UUID | None = None
    try:
        parsed_uuid = uuid.UUID(raw)
    except ValueError:
        parsed_uuid = None

    if parsed_uuid is not None:
        stmt = stmt.where(Restaurant.id == parsed_uuid)
    else:
        stmt = stmt.where(Restaurant.slug == normalize_slug(raw))

    if for_update:
        stmt = stmt.with_for_update()

    restaurant = db.execute(stmt).scalar_one_or_none()
    if not restaurant:
        raise AppError(
            "Restaurant not found.",
            code="RESTAURANT_NOT_FOUND",
            status_code=404,
        )
    if require_active and not restaurant.is_active:
        raise AppError(
            "This restaurant is currently inactive.",
            code="RESTAURANT_INACTIVE",
            status_code=403,
        )
    return restaurant


def resolve_active_table(
    db: Session,
    restaurant_id: uuid.UUID,
    raw_table_number: str,
) -> RestaurantTable:
    """Validate table context against restaurant_tables scoped to restaurant_id."""
    clean_raw = (raw_table_number or "").strip()
    if not clean_raw:
        raise AppError(
            "A valid table number is required.",
            code="INVALID_TABLE",
            status_code=400,
        )

    normalized = normalize_table_number(clean_raw)
    candidates = {clean_raw, normalized}
    if clean_raw.isdigit():
        candidates.add(str(int(clean_raw)))

    table = db.execute(
        select(RestaurantTable).where(
            RestaurantTable.restaurant_id == restaurant_id,
            RestaurantTable.table_number.in_(candidates),
        )
    ).scalar_one_or_none()

    if not table:
        # Case-insensitive fallback if alphanumeric table labels exist
        table = db.execute(
            select(RestaurantTable).where(
                RestaurantTable.restaurant_id == restaurant_id,
                func.lower(RestaurantTable.table_number) == clean_raw.lower(),
            )
        ).scalar_one_or_none()

    if not table:
        raise AppError(
            f"Table '{clean_raw}' is not registered for this restaurant.",
            code="INVALID_TABLE",
            status_code=400,
        )
    if not table.is_active:
        raise AppError(
            f"Table '{table.table_number}' is currently inactive.",
            code="TABLE_INACTIVE",
            status_code=400,
        )
    return table
