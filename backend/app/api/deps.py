from dataclasses import dataclass
import uuid

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.rate_limit import extract_client_key, rate_limiter
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models import AdminUser, Restaurant

_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedAdmin:
    admin: AdminUser
    restaurant: Restaurant

    @property
    def admin_id(self) -> uuid.UUID:
        return self.admin.id

    @property
    def restaurant_id(self) -> uuid.UUID:
        return self.restaurant.id

    @property
    def restaurant_slug(self) -> str:
        return self.restaurant.slug


def get_current_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthenticatedAdmin:
    """Validate Bearer JWT and verify admin & single-restaurant ownership against PostgreSQL."""
    if not credentials or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise AppError(
            "Authentication required.",
            code="UNAUTHORIZED",
            status_code=401,
        )

    claims = decode_access_token(credentials.credentials)

    try:
        admin_id = uuid.UUID(str(claims["sub"]))
        token_restaurant_id = uuid.UUID(str(claims["restaurant_id"]))
    except (ValueError, TypeError, KeyError) as exc:
        raise AppError(
            "Invalid authentication token claims.",
            code="INVALID_TOKEN",
            status_code=401,
        ) from exc

    row = db.execute(
        select(AdminUser, Restaurant)
        .join(Restaurant, AdminUser.restaurant_id == Restaurant.id)
        .where(
            AdminUser.id == admin_id,
            AdminUser.restaurant_id == token_restaurant_id,
        )
    ).first()

    if not row:
        raise AppError(
            "Admin account or restaurant access not found.",
            code="FORBIDDEN",
            status_code=403,
        )

    admin_user, restaurant = row
    if not admin_user.is_active:
        raise AppError(
            "Admin account is disabled.",
            code="ACCOUNT_DISABLED",
            status_code=403,
        )
    if not restaurant.is_active:
        raise AppError(
            "Restaurant account is deactivated.",
            code="RESTAURANT_INACTIVE",
            status_code=403,
        )

    return AuthenticatedAdmin(admin=admin_user, restaurant=restaurant)


def limit_login_requests(request: Request) -> None:
    settings = get_settings()
    rate_limiter.check(
        extract_client_key(request, "login"),
        settings.LOGIN_RATE_LIMIT_PER_MINUTE,
    )


def limit_order_requests(request: Request) -> None:
    settings = get_settings()
    rate_limiter.check(
        extract_client_key(request, "order"),
        settings.ORDER_RATE_LIMIT_PER_MINUTE,
    )
