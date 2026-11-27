"""Request/response schemas for authentication and the current user (Module 01)."""

import uuid
from datetime import datetime
from typing import Any, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.business import BusinessStatus, MemberStatus
from app.schemas.fields import Email, FullName, LoginPhone, Password, RequestModel, SupportedLanguage

# --------------------------------------------------------------------------- requests


class RegisterRequest(RequestModel):
    phone: LoginPhone
    password: Password = Field(examples=["S3cure-pass"])
    full_name: FullName
    preferred_language: SupportedLanguage = SupportedLanguage.TG


class LoginRequest(RequestModel):
    # Not normalized/validated strictly: a malformed phone simply fails as INVALID_CREDENTIALS.
    phone: str = Field(min_length=1, max_length=32, examples=["+992901234567"])
    password: Password = Field(examples=["S3cure-pass"])


class RefreshRequest(RequestModel):
    refresh_token: str = Field(min_length=1, max_length=256)


class LogoutRequest(RequestModel):
    refresh_token: str = Field(min_length=1, max_length=256)


class ChangePasswordRequest(RequestModel):
    current_password: Password
    new_password: Password


class UpdateMeRequest(RequestModel):
    """Partial update of the signed-in user's profile. The phone number cannot be changed in Mini."""

    full_name: FullName | None = None
    email: Email = None
    preferred_language: SupportedLanguage | None = None

    @model_validator(mode="after")
    def _required_not_cleared(self) -> Self:
        for field_name in ("full_name", "preferred_language"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                msg = f"{field_name} cannot be empty."
                raise ValueError(msg)
        return self

    def changes(self) -> dict[str, Any]:
        return self.model_dump(include=self.model_fields_set, mode="json")


# --------------------------------------------------------------------------- responses


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    phone: str
    full_name: str
    email: str | None
    preferred_language: SupportedLanguage
    must_change_password: bool
    created_at: datetime


class TokenPair(BaseModel):
    token_type: str = "bearer"  # noqa: S105 - OAuth token type, not a secret
    access_token: str
    access_token_expires_in: int = Field(description="Seconds until the access token expires.")
    refresh_token: str
    refresh_token_expires_at: datetime


class AuthResponse(BaseModel):
    user: UserResponse
    tokens: TokenPair


class MyBusinessMembership(BaseModel):
    business_id: uuid.UUID
    business_name: str
    business_status: BusinessStatus
    role: str
    status: MemberStatus


class MeResponse(UserResponse):
    businesses: list[MyBusinessMembership]
