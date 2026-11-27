"""Request/response schemas for business members (staff) (Module 01)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.models.business import MemberStatus
from app.schemas.fields import FullName, LoginPhone, Password, RequestModel, SupportedLanguage


class SellerCreate(RequestModel):
    """Owner creates a seller account with a temporary password (seller must change it at first sign-in)."""

    phone: LoginPhone
    full_name: FullName
    temporary_password: Password = Field(examples=["Temp-2026x"])
    preferred_language: SupportedLanguage = SupportedLanguage.TG


class MemberStatusUpdate(RequestModel):
    status: MemberStatus


class MemberPasswordReset(RequestModel):
    temporary_password: Password = Field(examples=["Temp-2026y"])


class MemberResponse(BaseModel):
    id: uuid.UUID = Field(description="Membership id (use in member URLs).")
    user_id: uuid.UUID
    phone: str
    full_name: str
    role: str
    status: MemberStatus
    must_change_password: bool
    created_at: datetime
    updated_at: datetime


class MemberListResponse(BaseModel):
    items: list[MemberResponse]
    total: int
