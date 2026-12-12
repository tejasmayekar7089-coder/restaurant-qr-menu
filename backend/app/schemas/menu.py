from datetime import datetime
from decimal import Decimal
import uuid

from pydantic import BaseModel, Field, field_validator


class RestaurantPublicOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    cuisine_type: str
    description: str
    location: str
    opening_hours: str
    logo_url: str
    hero_image_url: str
    is_open: bool
    gst_rate: Decimal


class RestaurantSettingsUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    cuisine_type: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    location: str | None = Field(default=None, max_length=200)
    opening_hours: str | None = Field(default=None, max_length=120)
    logo_url: str | None = Field(default=None, max_length=2048)
    hero_image_url: str | None = Field(default=None, max_length=2048)
    is_open: bool | None = None
    gst_rate: Decimal | None = Field(default=None, ge=Decimal("0"), le=Decimal("1"))


class RestaurantTableOut(BaseModel):
    id: uuid.UUID
    table_number: str
    label: str
    capacity: int
    is_active: bool


class RestaurantTableCreateIn(BaseModel):
    table_number: str = Field(min_length=1, max_length=16)
    label: str = Field(default="", max_length=64)
    capacity: int = Field(default=4, ge=1, le=50)
    is_active: bool = True


class CategoryOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    display_order: int
    is_active: bool
    dish_count: int = 0


class CategoryCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str | None = Field(default=None, max_length=80)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool = True


class CategoryUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None


class CategoryReorderIn(BaseModel):
    category_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


class PublicCategoriesResponse(BaseModel):
    restaurant_id: uuid.UUID
    restaurant_slug: str
    categories: list[CategoryOut]


class MenuItemOut(BaseModel):
    id: uuid.UUID
    category_id: uuid.UUID
    category_slug: str
    category_name: str
    slug: str
    name: str
    short_description: str
    detail_description: str
    price: Decimal
    dietary: str
    badge: str | None = None
    tags: list[str]
    portion: str
    spice_level: str
    prep_time: str
    ingredients: str
    allergen_note: str
    image_url: str
    is_available: bool
    created_at: datetime
    updated_at: datetime


class MenuItemCreateIn(BaseModel):
    category_id: uuid.UUID
    name: str = Field(min_length=2, max_length=160)
    slug: str | None = Field(default=None, max_length=120)
    short_description: str = Field(default="", max_length=500)
    detail_description: str = Field(default="", max_length=2000)
    price: Decimal = Field(ge=Decimal("0"), le=Decimal("100000"))
    dietary: str = Field(default="veg")
    badge: str | None = Field(default=None, max_length=64)
    tags: list[str] = Field(default_factory=list, max_length=10)
    portion: str = Field(default="", max_length=64)
    spice_level: str = Field(default="", max_length=64)
    prep_time: str = Field(default="", max_length=64)
    ingredients: str = Field(default="", max_length=1000)
    allergen_note: str = Field(default="", max_length=1000)
    image_url: str = Field(default="", max_length=2048)
    is_available: bool = True

    @field_validator("dietary")
    @classmethod
    def validate_dietary(cls, value: str) -> str:
        clean = value.strip().lower()
        if clean not in ("veg", "non-veg"):
            raise ValueError("dietary must be 'veg' or 'non-veg'.")
        return clean


class MenuItemUpdateIn(BaseModel):
    category_id: uuid.UUID | None = None
    name: str | None = Field(default=None, min_length=2, max_length=160)
    short_description: str | None = Field(default=None, max_length=500)
    detail_description: str | None = Field(default=None, max_length=2000)
    price: Decimal | None = Field(default=None, ge=Decimal("0"), le=Decimal("100000"))
    dietary: str | None = None
    badge: str | None = Field(default=None, max_length=64)
    tags: list[str] | None = Field(default=None, max_length=10)
    portion: str | None = Field(default=None, max_length=64)
    spice_level: str | None = Field(default=None, max_length=64)
    prep_time: str | None = Field(default=None, max_length=64)
    ingredients: str | None = Field(default=None, max_length=1000)
    allergen_note: str | None = Field(default=None, max_length=1000)
    image_url: str | None = Field(default=None, max_length=2048)
    is_available: bool | None = None

    @field_validator("dietary")
    @classmethod
    def validate_dietary(cls, value: str | None) -> str | None:
        if value is None:
            return None
        clean = value.strip().lower()
        if clean not in ("veg", "non-veg"):
            raise ValueError("dietary must be 'veg' or 'non-veg'.")
        return clean


class PublicMenuResponse(BaseModel):
    restaurant: RestaurantPublicOut
    categories: list[CategoryOut]
    items: list[MenuItemOut]
    active_tables: list[str]
