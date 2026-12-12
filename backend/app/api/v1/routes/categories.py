from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.menu import PublicCategoriesResponse
from app.services.menu_service import get_public_categories

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("/{restaurant_id}", response_model=PublicCategoriesResponse)
def fetch_public_categories(
    restaurant_id: str,
    db: Session = Depends(get_db),
) -> PublicCategoriesResponse:
    """Return active categories with dish counts for a restaurant (60s cached)."""
    return get_public_categories(db, restaurant_id)
