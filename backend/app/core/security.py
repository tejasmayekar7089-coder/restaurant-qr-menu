from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import secrets
from typing import Any
import uuid

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings
from app.core.exceptions import AppError

_password_hasher = PasswordHash.recommended()


def hash_password(plain_password: str) -> str:
    """Hash an admin password with Argon2."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against its stored Argon2 hash."""
    if not plain_password or not password_hash:
        return False
    try:
        return _password_hasher.verify(plain_password, password_hash)
    except Exception:
        return False


def generate_opaque_token(nbytes: int = 32) -> str:
    """Generate a high-entropy URL-safe tracking token."""
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    """Hash a tracking token or recovery secret with SHA-256 hex."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def verify_token_hash(raw_token: str | None, expected_hash: str | None) -> bool:
    """Constant-time comparison between a raw token and its stored SHA-256 digest."""
    if not raw_token or not expected_hash:
        return False
    actual = hash_token(raw_token)
    return hmac.compare_digest(actual, expected_hash)


def hash_canonical_payload(payload: dict[str, Any]) -> str:
    """Deterministic SHA-256 hash of a normalized idempotent request payload."""
    serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _get_jwt_secret() -> str:
    settings = get_settings()
    secret = settings.JWT_SECRET_KEY
    if not secret or "CHANGE_ME" in secret or len(secret) < 32:
        raise AppError(
            "Server authentication key is not configured.",
            code="AUTH_NOT_CONFIGURED",
            status_code=500,
        )
    return secret


def create_access_token(
    *,
    admin_id: uuid.UUID,
    restaurant_id: uuid.UUID,
    restaurant_slug: str,
    email: str,
    role: str,
) -> tuple[str, int]:
    """Create a signed JWT access token scoped to one admin & one restaurant."""
    settings = get_settings()
    secret = _get_jwt_secret()
    expires_seconds = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    now = datetime.now(timezone.utc)
    exp = now + timedelta(seconds=expires_seconds)
    claims = {
        "sub": str(admin_id),
        "restaurant_id": str(restaurant_id),
        "restaurant_slug": restaurant_slug,
        "email": email,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(claims, secret, algorithm=settings.JWT_ALGORITHM)
    return token, expires_seconds


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a signed JWT access token."""
    settings = get_settings()
    secret = _get_jwt_secret()
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "restaurant_id", "exp", "iat"]},
        )
        return payload
    except jwt.ExpiredSignatureError as exc:
        raise AppError(
            "Your admin session has expired. Please sign in again.",
            code="TOKEN_EXPIRED",
            status_code=401,
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise AppError(
            "Invalid authentication credentials.",
            code="INVALID_TOKEN",
            status_code=401,
        ) from exc
