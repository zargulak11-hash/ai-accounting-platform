"""Request/response schemas for authentication and the current user (Module 01)."""

import uuid
from datetime import datetime
from typing import Any, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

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
    """Body tokens (mobile, and web in ``body``/``both`` mode). Web clients using the HttpOnly cookie send
    ``{}``; sending a body token AND the cookie is refused (400 CONFLICTING_CREDENTIALS)."""

    refresh_token: str | None = Field(default=None, min_length=1, max_length=256)


class LogoutRequest(RequestModel):
    refresh_token: str | None = Field(default=None, min_length=1, max_length=256)


class SessionLabelRequest(RequestModel):
    device_label: str = Field(min_length=1, max_length=60, examples=["Shop tablet"])

    @field_validator("device_label")
    @classmethod
    def _trimmed(cls, value: str) -> str:
        value = value.strip()
        if not value:
            msg = "The device name cannot be empty."
            raise ValueError(msg)
        return value


class RecoveryRequest(RequestModel):
    # Not validated strictly: a malformed number gets the same 202 as any other (no enumeration).
    phone: str = Field(min_length=1, max_length=32, examples=["+992901234567"])


class RecoveryVerifyRequest(RequestModel):
    phone: str = Field(min_length=1, max_length=32, examples=["+992901234567"])
    code: str = Field(pattern=r"^[0-9]{6}$", examples=["123456"])


class RecoveryResetRequest(RequestModel):
    reset_token: str = Field(min_length=1, max_length=128)
    new_password: Password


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
    refresh_token: str | None = Field(
        description="Body-token clients only. null when the refresh token travels in the HttpOnly cookie."
    )
    refresh_token_expires_at: datetime = Field(description="Absolute end of the session.")
    csrf_token: str | None = Field(
        default=None,
        description="Cookie clients only: send it as X-CSRF-Token on /auth/refresh and /auth/logout.",
    )


class AuthResponse(BaseModel):
    user: UserResponse
    tokens: TokenPair


class CsrfResponse(BaseModel):
    csrf_token: str


class SessionResponse(BaseModel):
    id: uuid.UUID
    client_type: str
    device_label: str | None
    user_agent: str | None
    ip_address_masked: str | None = Field(description="Last known address, IPv4 /24 or IPv6 /48.")
    created_at: datetime
    last_used_at: datetime | None
    expires_at: datetime = Field(description="Absolute end of the session.")
    idle_expires_at: datetime = Field(description="The session ends at this time unless it is used.")
    current: bool


class SessionListResponse(BaseModel):
    items: list[SessionResponse]


class RevokedSessionsResponse(BaseModel):
    revoked: int


class RecoveryRequestedResponse(BaseModel):
    resend_after_seconds: int


class ResetTokenResponse(BaseModel):
    reset_token: str
    expires_in: int = Field(description="Seconds until the reset token expires.")


class FeatureFlags(BaseModel):
    staff_accounts: bool = Field(description="Seller sign-in and staff management (Directive §13).")
    password_recovery_sms: bool = Field(description="SMS password recovery can be used.")
    refresh_cookie: bool = Field(description="The web refresh cookie can be used (mode both or cookie).")


class MyBusinessMembership(BaseModel):
    business_id: uuid.UUID
    business_name: str
    business_status: BusinessStatus
    role: str
    status: MemberStatus


class MeResponse(UserResponse):
    businesses: list[MyBusinessMembership]
    features: FeatureFlags
