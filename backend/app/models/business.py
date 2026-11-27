"""Business (tenant) aggregate: identity data, settings and members (Module 01).

A *business* is a FINLEDIQ Mini tenant — typically one shop. Every business record of later modules
(products, sales, stock, debts, expenses) belongs to exactly one business.
"""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.permissions import MemberRole
from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, enum_check
from app.models.user import User

# Column length limits (shared with request schemas).
NAME_MAX = 200
LEGAL_NAME_MAX = 255
IDENTIFIER_MAX = 64
CITY_MAX = 120
ADDRESS_MAX = 500
PHONE_MAX = 32
EMAIL_MAX = 254
URL_MAX = 2048
TIMEZONE_MAX = 64
LANGUAGE_MAX = 8
DATE_FORMAT_MAX = 16


class BusinessStatus(StrEnum):
    ACTIVE = "active"
    DEACTIVATED = "deactivated"


class MemberStatus(StrEnum):
    ACTIVE = "active"
    DEACTIVATED = "deactivated"


class Business(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A business is never hard-deleted; it can be deactivated and restored by its owner."""

    __tablename__ = "businesses"

    name: Mapped[str] = mapped_column(String(NAME_MAX), nullable=False)
    legal_name: Mapped[str | None] = mapped_column(String(LEGAL_NAME_MAX))
    registration_number: Mapped[str | None] = mapped_column(String(IDENTIFIER_MAX))
    registration_number_normalized: Mapped[str | None] = mapped_column(String(IDENTIFIER_MAX))
    tax_identification_number: Mapped[str | None] = mapped_column(String(IDENTIFIER_MAX))
    tax_identification_number_normalized: Mapped[str | None] = mapped_column(String(IDENTIFIER_MAX))
    country_code: Mapped[str] = mapped_column(CHAR(2), nullable=False)
    city: Mapped[str | None] = mapped_column(String(CITY_MAX))
    address: Mapped[str | None] = mapped_column(String(ADDRESS_MAX))
    phone: Mapped[str | None] = mapped_column(String(PHONE_MAX))
    email: Mapped[str | None] = mapped_column(String(EMAIL_MAX))
    website: Mapped[str | None] = mapped_column(String(URL_MAX))
    logo_url: Mapped[str | None] = mapped_column(String(URL_MAX))
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=BusinessStatus.ACTIVE.value,
        server_default=BusinessStatus.ACTIVE.value,
    )
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deactivated_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    settings: Mapped["BusinessSettings"] = relationship(
        back_populates="business", uselist=False, lazy="joined", cascade="all, delete-orphan"
    )

    __mapper_args__ = {"version_id_col": version}
    __table_args__ = (
        enum_check("status", BusinessStatus, "status_valid"),
        CheckConstraint("country_code ~ '^[A-Z]{2}$'", name="country_code_format"),
        CheckConstraint("length(trim(name)) > 0", name="name_not_blank"),
        # Country-aware uniqueness: the same number may legitimately exist in different countries.
        Index(
            "uq_businesses_country_tax_id",
            "country_code",
            "tax_identification_number_normalized",
            unique=True,
            postgresql_where=text("tax_identification_number_normalized IS NOT NULL"),
        ),
        Index(
            "uq_businesses_country_registration_number",
            "country_code",
            "registration_number_normalized",
            unique=True,
            postgresql_where=text("registration_number_normalized IS NOT NULL"),
        ),
        Index("ix_businesses_status", "status"),
        Index("ix_businesses_name_lower", text("lower(name)")),
    )


class BusinessSettings(TimestampMixin, Base):
    """Business configuration, kept separate from identity data (1:1 with businesses)."""

    __tablename__ = "business_settings"

    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    base_currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    timezone: Mapped[str] = mapped_column(String(TIMEZONE_MAX), nullable=False)
    language: Mapped[str] = mapped_column(String(LANGUAGE_MAX), nullable=False)
    date_format: Mapped[str] = mapped_column(String(DATE_FORMAT_MAX), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    business: Mapped[Business] = relationship(back_populates="settings")

    __mapper_args__ = {"version_id_col": version}
    __table_args__ = (CheckConstraint("base_currency ~ '^[A-Z]{3}$'", name="base_currency_format"),)


class BusinessMember(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A user's role in a business. Exactly one OWNER per business (partial unique index)."""

    __tablename__ = "business_members"

    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="RESTRICT"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=MemberStatus.ACTIVE.value,
        server_default=MemberStatus.ACTIVE.value,
    )

    user: Mapped[User] = relationship(lazy="joined")

    __table_args__ = (
        UniqueConstraint("business_id", "user_id"),
        Index("ix_business_members_user_id", "user_id"),
        Index(
            "uq_business_members_one_owner",
            "business_id",
            unique=True,
            postgresql_where=text("role = 'owner'"),
        ),
        enum_check("role", MemberRole, "role_valid"),
        enum_check("status", MemberStatus, "status_valid"),
    )
