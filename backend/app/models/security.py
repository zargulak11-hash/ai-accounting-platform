"""Account-security tables (Module 01.1): password recovery, rate-limit buckets and the audit log.

None of these tables store a secret in clear text: recovery codes and reset tokens are stored as keyed or
plain SHA-256 hashes; phone numbers and IPs used as rate-limit keys are keyed hashes; audit rows hold field
NAMES only, never values.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDPrimaryKeyMixin
from app.models.user import IP_ADDRESS_MAX, TOKEN_HASH_LENGTH

RATE_LIMIT_KEY_MAX = 96
AUDIT_ACTION_MAX = 64
AUDIT_ENTITY_TYPE_MAX = 40
REQUEST_ID_MAX = 64


class PasswordRecoveryChallenge(UUIDPrimaryKeyMixin, Base):
    """One SMS recovery code. Created for EVERY well-formed request, also for unknown phone numbers
    (``user_id`` NULL), so known and unknown numbers cause the same database work."""

    __tablename__ = "password_recovery_challenges"

    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    phone_hash: Mapped[str] = mapped_column(CHAR(TOKEN_HASH_LENGTH), nullable=False)
    code_hash: Mapped[str] = mapped_column(CHAR(TOKEN_HASH_LENGTH), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_ip: Mapped[str | None] = mapped_column(String(IP_ADDRESS_MAX))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint("attempts >= 0", name="attempts_non_negative"),
        Index("ix_password_recovery_challenges_phone_hash_created_at", "phone_hash", "created_at"),
        Index("ix_password_recovery_challenges_user_id", "user_id"),
    )


class PasswordResetToken(UUIDPrimaryKeyMixin, Base):
    """Single-use token issued after a correct recovery code; only its SHA-256 hash is stored."""

    __tablename__ = "password_reset_tokens"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[str] = mapped_column(CHAR(TOKEN_HASH_LENGTH), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (Index("ix_password_reset_tokens_user_id", "user_id"),)


class RateLimitBucket(Base):
    """Fixed-window counter shared by all API processes. ``key`` = "<policy>:<keyed hash of the subject>"."""

    __tablename__ = "rate_limit_buckets"

    key: Mapped[str] = mapped_column(String(RATE_LIMIT_KEY_MAX), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    count: Mapped[int] = mapped_column(Integer, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        CheckConstraint("count >= 0", name="count_non_negative"),
        Index("ix_rate_limit_buckets_expires_at", "expires_at"),
    )


class AuditEventRecord(UUIDPrimaryKeyMixin, Base):
    """Append-only audit log (UPDATE/DELETE/TRUNCATE are refused by triggers; see migration 0004).

    No foreign keys: audit rows must outlive (and never block) the rows they describe.
    """

    __tablename__ = "audit_events"

    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    action: Mapped[str] = mapped_column(String(AUDIT_ACTION_MAX), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(AUDIT_ENTITY_TYPE_MAX), nullable=False)
    entity_id: Mapped[uuid.UUID] = mapped_column(nullable=False)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column()
    business_id: Mapped[uuid.UUID | None] = mapped_column()
    changed_fields: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'::text[]")
    )
    request_id: Mapped[str | None] = mapped_column(String(REQUEST_ID_MAX))
    ip_masked: Mapped[str | None] = mapped_column(String(IP_ADDRESS_MAX))

    __table_args__ = (
        Index("ix_audit_events_occurred_at", "occurred_at"),
        Index("ix_audit_events_business_id_occurred_at", "business_id", "occurred_at"),
        Index("ix_audit_events_actor_user_id_occurred_at", "actor_user_id", "occurred_at"),
    )
