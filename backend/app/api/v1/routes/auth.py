import logging

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthenticatedAdmin,
    get_current_admin,
    limit_login_requests,
)
from app.core.exceptions import AppError
from app.core.security import create_access_token, verify_password
from app.db.session import get_db
from app.models import AdminUser, Restaurant
from app.schemas.auth import (
    AdminLoginRequest,
    AdminLoginResponse,
    AdminProfileOut,
    LogoutResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])


def _to_admin_profile(admin: AdminUser, restaurant: Restaurant) -> AdminProfileOut:
    return AdminProfileOut(
        id=admin.id,
        email=admin.email,
        full_name=admin.full_name,
        role=admin.role,
        restaurant_id=restaurant.id,
        restaurant_slug=restaurant.slug,
        restaurant_name=restaurant.name,
    )


@router.post(
    "/login",
    response_model=AdminLoginResponse,
    dependencies=[Depends(limit_login_requests)],
)
def login_admin(payload: AdminLoginRequest, db: Session = Depends(get_db)) -> AdminLoginResponse:
    clean_email = payload.email.strip().lower()
    if "@" not in clean_email or len(payload.password.strip()) < 6:
        raise AppError(
            "Invalid email or password.",
            code="INVALID_CREDENTIALS",
            status_code=401,
        )

    row = db.execute(
        select(AdminUser, Restaurant)
        .join(Restaurant, AdminUser.restaurant_id == Restaurant.id)
        .where(AdminUser.email == clean_email)
    ).first()

    if not row:
        raise AppError(
            "Invalid email or password.",
            code="INVALID_CREDENTIALS",
            status_code=401,
        )

    admin, restaurant = row
    if not verify_password(payload.password, admin.password_hash):
        logger.warning("Failed admin login attempt for admin_id=%s", admin.id)
        raise AppError(
            "Invalid email or password.",
            code="INVALID_CREDENTIALS",
            status_code=401,
        )

    if not admin.is_active or not restaurant.is_active:
        raise AppError(
            "This admin account or restaurant is inactive.",
            code="ACCOUNT_DISABLED",
            status_code=403,
        )

    if payload.restaurant_slug:
        requested_slug = payload.restaurant_slug.strip().lower()
        if requested_slug and requested_slug != restaurant.slug:
            raise AppError(
                "Invalid credentials for the requested restaurant.",
                code="RESTAURANT_MISMATCH",
                status_code=403,
            )

    access_token, expires_in = create_access_token(
        admin_id=admin.id,
        restaurant_id=restaurant.id,
        restaurant_slug=restaurant.slug,
        email=admin.email,
        role=admin.role,
    )
    logger.info("Admin logged in: admin_id=%s restaurant=%s", admin.id, restaurant.slug)
    return AdminLoginResponse(
        access_token=access_token,
        expires_in=expires_in,
        admin=_to_admin_profile(admin, restaurant),
    )


@router.get("/me", response_model=AdminProfileOut)
def get_admin_me(
    current: AuthenticatedAdmin = Depends(get_current_admin),
) -> AdminProfileOut:
    return _to_admin_profile(current.admin, current.restaurant)


@router.post("/logout", response_model=LogoutResponse)
def logout_admin(
    current: AuthenticatedAdmin = Depends(get_current_admin),
) -> LogoutResponse:
    logger.info(
        "Admin logged out: admin_id=%s restaurant=%s",
        current.admin_id,
        current.restaurant_slug,
    )
    return LogoutResponse(ok=True)
