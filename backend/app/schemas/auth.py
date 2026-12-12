import uuid

from pydantic import BaseModel, Field


class AdminLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=200)
    restaurant_slug: str | None = Field(default=None, max_length=80)


class AdminProfileOut(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: str
    restaurant_id: uuid.UUID
    restaurant_slug: str
    restaurant_name: str


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    admin: AdminProfileOut


class LogoutResponse(BaseModel):
    ok: bool = True
