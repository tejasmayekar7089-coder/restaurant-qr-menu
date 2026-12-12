"""Idempotent initial demo data seed script for Kesar Courtyard.

Run explicitly via:
    .venv\\Scripts\\python.exe -m scripts.seed_demo

Reads SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD from environment / backend/.env.
Never overwrites existing records or prints credentials.
"""

from decimal import Decimal
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import get_session_factory
from app.models import AdminUser, Category, MenuItem, Restaurant, RestaurantTable

DEMO_RESTAURANT = {
    "slug": "kesar-courtyard",
    "name": "Kesar Courtyard",
    "cuisine_type": "Modern Indian · Artisanal Chinese",
    "description": (
        "Slow-simmered regional Indian classics and wok-tossed Indo-Chinese plates, "
        "crafted with seasonal produce and served in our sunlit Bandra courtyard."
    ),
    "location": "Pali Hill Road, Bandra West, Mumbai",
    "opening_hours": "12:00 PM – 11:30 PM",
    "logo_url": "/images/restaurant/kesar-logo.jpg",
    "hero_image_url": "/images/restaurant/kesar-hero.jpg",
    "is_active": True,
    "is_open": True,
    "gst_rate": Decimal("0.0500"),
}

DEMO_CATEGORIES = [
    {"slug": "starters", "name": "Starters", "display_order": 0},
    {"slug": "main-course", "name": "Main Course", "display_order": 1},
    {"slug": "indian", "name": "Indian", "display_order": 2},
    {"slug": "chinese", "name": "Chinese", "display_order": 3},
    {"slug": "beverages", "name": "Beverages", "display_order": 4},
    {"slug": "desserts", "name": "Desserts", "display_order": 5},
]

DEMO_DISHES = [
    {
        "slug": "paneer-tikka-angara",
        "category_slug": "starters",
        "name": "Paneer Tikka Angara",
        "short_description": (
            "Char-grilled cottage cheese marinated in Kashmiri chili, hung curd, and roasted cumin."
        ),
        "detail_description": (
            "House-pressed cottage cheese cubes marinated overnight in Kashmiri red chili, hung curd, "
            "roasted cumin, and smoked over glowing charcoal. Served with mint-coriander chutney "
            "and pickled shallots."
        ),
        "price": Decimal("380.00"),
        "dietary": "veg",
        "badge": "Bestseller",
        "tags": ["starters", "indian"],
        "portion": "6 pieces",
        "spice_level": "Medium",
        "prep_time": "18 mins",
        "ingredients": (
            "Artisanal paneer, hung yogurt, Kashmiri chili, ginger-garlic paste, mustard oil, "
            "chaat masala, fresh mint."
        ),
        "allergen_note": (
            "Contains dairy. Please let your table server know if you prefer a mild spice level "
            "or Jain preparation."
        ),
        "image_url": "/images/dishes/paneer-tikka-angara.jpg",
        "is_available": True,
    },
    {
        "slug": "crispy-honey-chili-lotus-stem",
        "category_slug": "starters",
        "name": "Crispy Honey Chili Lotus Stem",
        "short_description": (
            "Thinly sliced lotus root tossed in smoked red chili glaze, wildflower honey, and sesame."
        ),
        "detail_description": (
            "Thinly sliced lotus root tossed in smoked red chili glaze, wildflower honey, "
            "and toasted sesame."
        ),
        "price": Decimal("360.00"),
        "dietary": "veg",
        "badge": "Chef's Special",
        "tags": ["starters", "chinese"],
        "portion": "1 plate",
        "spice_level": "Medium",
        "prep_time": "15 mins",
        "ingredients": (
            "Lotus stem, smoked red chili glaze, wildflower honey, toasted white sesame, spring onion."
        ),
        "allergen_note": "Contains sesame. Please inform your server of any dietary preferences.",
        "image_url": "/images/dishes/crispy-honey-chili-lotus-stem.jpg",
        "is_available": True,
    },
    {
        "slug": "steamed-jade-edamame-dim-sum",
        "category_slug": "starters",
        "name": "Steamed Jade Edamame Dim Sum",
        "short_description": (
            "Delicate hand-pleated dumplings filled with crushed edamame, water chestnut, and truffle oil."
        ),
        "detail_description": (
            "Delicate hand-pleated dumplings filled with crushed edamame, water chestnut, "
            "and truffle oil."
        ),
        "price": Decimal("420.00"),
        "dietary": "veg",
        "badge": None,
        "tags": ["starters", "chinese"],
        "portion": "6 pieces",
        "spice_level": "Mild",
        "prep_time": "20 mins",
        "ingredients": "Edamame, water chestnut, wheat starch wrapper, white truffle oil, ginger.",
        "allergen_note": "Contains soy and gluten. Currently unavailable.",
        "image_url": "/images/dishes/steamed-jade-edamame-dim-sum.jpg",
        "is_available": False,
    },
    {
        "slug": "old-delhi-murgh-makhani",
        "category_slug": "main-course",
        "name": "Old Delhi Murgh Makhani",
        "short_description": (
            "Tandoor-roasted chicken tikka simmered in heirloom tomato makhani gravy and kasuri methi."
        ),
        "detail_description": (
            "Tandoor-roasted chicken tikka simmered in heirloom tomato makhani gravy and kasuri methi."
        ),
        "price": Decimal("540.00"),
        "dietary": "non-veg",
        "badge": "Bestseller",
        "tags": ["main-course", "indian"],
        "portion": "1 bowl",
        "spice_level": "Mild",
        "prep_time": "22 mins",
        "ingredients": (
            "Tandoori chicken tikka, heirloom tomatoes, cultured butter, cream, kasuri methi, "
            "ginger juliennes."
        ),
        "allergen_note": "Contains dairy. Prepared in a kitchen that handles nuts.",
        "image_url": "/images/dishes/old-delhi-murgh-makhani.jpg",
        "is_available": True,
    },
    {
        "slug": "24-hour-dal-makhani",
        "category_slug": "main-course",
        "name": "24-Hour Dal Makhani",
        "short_description": (
            "Whole black urad lentils slow-simmered over charcoal with white butter and cream."
        ),
        "detail_description": (
            "Whole black urad lentils slow-simmered over charcoal with white butter and cream."
        ),
        "price": Decimal("410.00"),
        "dietary": "veg",
        "badge": None,
        "tags": ["main-course", "indian"],
        "portion": "1 bowl",
        "spice_level": "Mild",
        "prep_time": "15 mins",
        "ingredients": (
            "Whole black urad lentils, tomato puree, white butter, fresh cream, roasted cumin, ginger."
        ),
        "allergen_note": "Contains dairy. Can be prepared with reduced cream on request.",
        "image_url": "/images/dishes/24-hour-dal-makhani.jpg",
        "is_available": True,
    },
    {
        "slug": "burnt-garlic-hakka-noodles",
        "category_slug": "main-course",
        "name": "Burnt Garlic Hakka Noodles",
        "short_description": (
            "Wok-tossed artisanal wheat noodles with crispy roasted garlic, bell peppers, and bok choy."
        ),
        "detail_description": (
            "Wok-tossed artisanal wheat noodles with crispy roasted garlic, bell peppers, and bok choy."
        ),
        "price": Decimal("340.00"),
        "dietary": "veg",
        "badge": None,
        "tags": ["main-course", "chinese"],
        "portion": "1 bowl",
        "spice_level": "Medium",
        "prep_time": "16 mins",
        "ingredients": (
            "Artisanal wheat noodles, roasted garlic, bell peppers, bok choy, light soy, sesame oil."
        ),
        "allergen_note": "Contains wheat (gluten), soy, and sesame.",
        "image_url": "/images/dishes/burnt-garlic-hakka-noodles.jpg",
        "is_available": True,
    },
    {
        "slug": "kashmiri-saffron-kahwa",
        "category_slug": "beverages",
        "name": "Kashmiri Saffron Kahwa",
        "short_description": (
            "Fragrant green tea brewed with Pampore saffron strands, cardamom, cinnamon, and almonds."
        ),
        "detail_description": (
            "Fragrant green tea brewed with Pampore saffron strands, cardamom, cinnamon, and almonds."
        ),
        "price": Decimal("220.00"),
        "dietary": "veg",
        "badge": None,
        "tags": ["beverages", "indian"],
        "portion": "1 pot",
        "spice_level": "Mild",
        "prep_time": "10 mins",
        "ingredients": (
            "Green tea leaves, Pampore saffron, green cardamom, Ceylon cinnamon, slivered almonds."
        ),
        "allergen_note": "Contains tree nuts (almonds). Can be served without almonds on request.",
        "image_url": "/images/dishes/kashmiri-saffron-kahwa.jpg",
        "is_available": True,
    },
    {
        "slug": "rasmalai-tres-leches",
        "category_slug": "desserts",
        "name": "Rasmalai Tres Leches",
        "short_description": (
            "Cardamom sponge soaked in saffron-infused three-milk reduction, topped with pistachios."
        ),
        "detail_description": (
            "Cardamom sponge soaked in saffron-infused three-milk reduction, topped with pistachios."
        ),
        "price": Decimal("320.00"),
        "dietary": "veg",
        "badge": "Chef's Special",
        "tags": ["desserts", "indian"],
        "portion": "1 portion",
        "spice_level": "Sweet",
        "prep_time": "10 mins",
        "ingredients": (
            "Cardamom sponge cake, saffron milk reduction, whipped cream, roasted pistachios, "
            "rose petals."
        ),
        "allergen_note": "Contains dairy, gluten, and tree nuts (pistachios).",
        "image_url": "/images/dishes/rasmalai-tres-leches.jpg",
        "is_available": True,
    },
]


def seed_demo_data(
    db: Session,
    *,
    admin_email: str,
    admin_password: str,
) -> dict[str, int]:
    """Idempotently insert demo restaurant, tables, categories, menu items, and one admin."""
    clean_email = (admin_email or "").strip().lower()
    if "@" not in clean_email or len((admin_password or "").strip()) < 8:
        raise RuntimeError(
            "SEED_ADMIN_EMAIL and a strong SEED_ADMIN_PASSWORD (min 8 chars) "
            "must be set in backend/.env or environment variables."
        )

    counts = {"restaurants": 0, "tables": 0, "categories": 0, "menu_items": 0, "admins": 0}

    restaurant = db.execute(
        select(Restaurant).where(Restaurant.slug == DEMO_RESTAURANT["slug"])
    ).scalar_one_or_none()
    if restaurant is None:
        restaurant = Restaurant(**DEMO_RESTAURANT)
        db.add(restaurant)
        db.flush()
        counts["restaurants"] += 1
    else:
        if not restaurant.logo_url or restaurant.logo_url.startswith(
            "https://lh3.googleusercontent.com/aida/"
        ):
            restaurant.logo_url = DEMO_RESTAURANT["logo_url"]
        if not restaurant.hero_image_url or restaurant.hero_image_url.startswith(
            "https://lh3.googleusercontent.com/aida/"
        ):
            restaurant.hero_image_url = DEMO_RESTAURANT["hero_image_url"]

    # Seed Tables 01..12 idempotently
    for idx in range(1, 13):
        table_num = str(idx).zfill(2)
        existing_table = db.execute(
            select(RestaurantTable.id).where(
                RestaurantTable.restaurant_id == restaurant.id,
                RestaurantTable.table_number == table_num,
            )
        ).scalar_one_or_none()
        if existing_table is None:
            db.add(
                RestaurantTable(
                    restaurant_id=restaurant.id,
                    table_number=table_num,
                    label=f"Table {table_num}",
                    capacity=4 if idx <= 8 else 6,
                    is_active=True,
                )
            )
            counts["tables"] += 1

    # Seed Categories idempotently
    cat_map: dict[str, Category] = {}
    for cat_data in DEMO_CATEGORIES:
        cat = db.execute(
            select(Category).where(
                Category.restaurant_id == restaurant.id,
                Category.slug == cat_data["slug"],
            )
        ).scalar_one_or_none()
        if cat is None:
            cat = Category(
                restaurant_id=restaurant.id,
                slug=cat_data["slug"],
                name=cat_data["name"],
                display_order=cat_data["display_order"],
                is_active=True,
            )
            db.add(cat)
            db.flush()
            counts["categories"] += 1
        cat_map[cat.slug] = cat

    # Seed Menu Items idempotently (and repair expired temporary Stitch aida image URLs if present)
    for dish_data in DEMO_DISHES:
        existing_item = db.execute(
            select(MenuItem).where(
                MenuItem.restaurant_id == restaurant.id,
                MenuItem.slug == dish_data["slug"],
            )
        ).scalar_one_or_none()
        if existing_item is None:
            category = cat_map[dish_data["category_slug"]]
            db.add(
                MenuItem(
                    restaurant_id=restaurant.id,
                    category_id=category.id,
                    slug=dish_data["slug"],
                    name=dish_data["name"],
                    short_description=dish_data["short_description"],
                    detail_description=dish_data["detail_description"],
                    price=dish_data["price"],
                    dietary=dish_data["dietary"],
                    badge=dish_data["badge"],
                    tags=dish_data["tags"],
                    portion=dish_data["portion"],
                    spice_level=dish_data["spice_level"],
                    prep_time=dish_data["prep_time"],
                    ingredients=dish_data["ingredients"],
                    allergen_note=dish_data["allergen_note"],
                    image_url=dish_data["image_url"],
                    is_available=dish_data["is_available"],
                    is_archived=False,
                )
            )
            counts["menu_items"] += 1
        elif not existing_item.image_url or existing_item.image_url.startswith(
            "https://lh3.googleusercontent.com/aida/"
        ):
            existing_item.image_url = dish_data["image_url"]

    # Seed initial admin account idempotently (never overwrites existing password/profile)
    existing_admin = db.execute(
        select(AdminUser.id).where(AdminUser.email == clean_email)
    ).scalar_one_or_none()
    if existing_admin is None:
        db.add(
            AdminUser(
                restaurant_id=restaurant.id,
                email=clean_email,
                password_hash=hash_password(admin_password),
                full_name="Aarav Mehta",
                role="General Manager",
                is_active=True,
            )
        )
        counts["admins"] += 1

    db.commit()
    return counts


def main() -> int:
    settings = get_settings()
    if not settings.DATABASE_URL:
        print("DATABASE_URL is not configured.", file=sys.stderr)
        return 1

    session_factory = get_session_factory()
    with session_factory() as db:
        try:
            counts = seed_demo_data(
                db,
                admin_email=settings.SEED_ADMIN_EMAIL,
                admin_password=settings.SEED_ADMIN_PASSWORD,
            )
        except Exception as exc:
            db.rollback()
            print(f"Seed failed: {exc}", file=sys.stderr)
            return 1

    print(
        f"Seed complete (inserted: restaurants={counts['restaurants']}, "
        f"tables={counts['tables']}, categories={counts['categories']}, "
        f"menu_items={counts['menu_items']}, admins={counts['admins']})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
