"""User accounts and authentication sessions (Module 01)."""

import uuid
from datetime import datetime

from sqlalchemy import (
    CHAR,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    false,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

PHONE_E164_MAX = 16  # "+" and up to 15 digits
FULL_NAME_MAX = 120
EMAIL_MAX = 254
LANGUAGE_MAX = 8
PASSWORD_HASH_MAX = 255
TOKEN_HASH_LENGTH = 64  # SHA-256 hex
USER_AGENT_MAX = 255
IP_ADDRESS_MAX = 45  # IPv6 text form


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A person who signs in to FINLEDIQ with phone + password. Global (not tenant-scoped)."""

    __tablename__ = "users"

    phone: Mapped[str] = mapped_column(String(PHONE_E164_MAX), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(FULL_NAME_MAX), nullable=False)
    email: Mapped[str | None] = mapped_column(String(EMAIL_MAX))
    preferred_language: Mapped[str] = mapped_column(String(LANGUAGE_MAX), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(PASSWORD_HASH_MAX), nullable=False)
    password_changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    must_change_password: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    failed_login_attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint(r"phone ~ '^\+[1-9][0-9]{7,14}$'", name="phone_e164"),
        CheckConstraint("length(trim(full_name)) > 0", name="full_name_not_blank"),
        CheckConstraint("failed_login_attempts >= 0", name="failed_login_attempts_non_negative"),
    )


class AuthSession(UUIDPrimaryKeyMixin, Base):
    """One signed-in device. Holds the hash of the current refresh token (rotated on every refresh)."""

    __tablename__ = "auth_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    refresh_token_hash: Mapped[str] = mapped_column(CHAR(TOKEN_HASH_LENGTH), nullable=False, unique=True)
    previous_refresh_token_hash: Mapped[str | None] = mapped_column(CHAR(TOKEN_HASH_LENGTH))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoke_reason: Mapped[str | None] = mapped_column(String(32))
    user_agent: Mapped[str | None] = mapped_column(String(USER_AGENT_MAX))
    ip_address: Mapped[str | None] = mapped_column(String(IP_ADDRESS_MAX))

    __table_args__ = (
        Index("ix_auth_sessions_user_id", "user_id"),
        Index("ix_auth_sessions_previous_refresh_token_hash", "previous_refresh_token_hash"),
    )
