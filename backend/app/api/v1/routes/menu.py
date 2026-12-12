from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.menu import PublicMenuResponse
from app.services.menu_service import get_public_menu

router = APIRouter(prefix="/menu", tags=["menu"])


@router.get("/{restaurant_id}", response_model=PublicMenuResponse)
def fetch_public_menu(
    restaurant_id: str,
    q: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=80),
    db: Session = Depends(get_db),
) -> PublicMenuResponse:
    """Return the active restaurant profile, categories, tables, and menu items (60s cached)."""
    return get_public_menu(db, restaurant_id, search_query=q, category_slug=category)
