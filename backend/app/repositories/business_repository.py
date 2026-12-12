"""Data access for businesses and business members.

Tenant isolation rule: every query that returns business data to a user is joined with an ACTIVE
membership of that user. Repositories never commit; the service layer owns transactions.
"""

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import ColumnElement, Select, UnaryExpression, and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.core.permissions import MemberRole, accessible_roles
from app.models.business import Business, BusinessMember, BusinessSettings, BusinessStatus, MemberStatus
from app.schemas.business import BusinessSort, BusinessStatusFilter

_SORT_COLUMNS: dict[BusinessSort, UnaryExpression[Any]] = {
    BusinessSort.NAME_ASC: func.lower(Business.name).asc(),
    BusinessSort.NAME_DESC: func.lower(Business.name).desc(),
    BusinessSort.CREATED_ASC: Business.created_at.asc(),
    BusinessSort.CREATED_DESC: Business.created_at.desc(),
    BusinessSort.UPDATED_ASC: Business.updated_at.asc(),
    BusinessSort.UPDATED_DESC: Business.updated_at.desc(),
}


@dataclass(frozen=True, slots=True)
class BusinessListQuery:
    user_id: uuid.UUID
    search: str | None
    status: BusinessStatusFilter
    sort: BusinessSort
    offset: int
    limit: int


@dataclass(frozen=True, slots=True)
class IdentifierConflict:
    field: str


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _usable_role() -> ColumnElement[bool]:
    """Seller memberships grant nothing while staff accounts are disabled (Directive §13, D-04 Option A).

    The rows stay unchanged; re-enabling ``staff_accounts_enabled`` restores today's behaviour exactly.
    """
    return BusinessMember.role.in_([r.value for r in accessible_roles()])


def _active_membership_join(user_id: uuid.UUID) -> ColumnElement[bool]:
    return and_(
        BusinessMember.business_id == Business.id,
        BusinessMember.user_id == user_id,
        BusinessMember.status == MemberStatus.ACTIVE.value,
        _usable_role(),
    )


class BusinessRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    # ----------------------------------------------------------------- writes

    def add_business(self, business: Business) -> None:
        self._session.add(business)

    def add_member(self, member: BusinessMember) -> None:
        self._session.add(member)

    # ----------------------------------------------------------------- tenant-scoped reads

    def get_with_membership(
        self, business_id: uuid.UUID, user_id: uuid.UUID
    ) -> tuple[Business, BusinessMember] | None:
        """The business and the caller's ACTIVE membership, or None if the caller is not a member."""
        stmt = (
            select(Business, BusinessMember)
            .join(BusinessMember, _active_membership_join(user_id))
            .where(Business.id == business_id)
        )
        row = self._session.execute(stmt).first()
        return None if row is None else (row[0], row[1])

    def lock_settings(self, business_id: uuid.UUID, *, shared: bool) -> BusinessSettings:
        """Row-lock the settings of an (already authorized) business until the transaction ends.

        ``shared=False`` → ``FOR UPDATE`` (base-currency change); ``shared=True`` → ``FOR SHARE`` (writers of
        data that depends on the currency, e.g. product creation). The loaded object is refreshed.
        """
        stmt = (
            select(BusinessSettings)
            .where(BusinessSettings.business_id == business_id)
            .with_for_update(read=shared)
            .execution_options(populate_existing=True)
        )
        return self._session.scalars(stmt).one()

    def list_for_member(self, query: BusinessListQuery) -> tuple[list[tuple[Business, str]], int]:
        base = self._filtered(
            select(Business, BusinessMember.role).join(
                BusinessMember, _active_membership_join(query.user_id)
            ),
            query,
        )
        count_stmt = select(func.count()).select_from(base.with_only_columns(Business.id).subquery())
        total = int(self._session.execute(count_stmt).scalar_one())
        page_stmt = (
            base.order_by(_SORT_COLUMNS[query.sort], Business.id).offset(query.offset).limit(query.limit)
        )
        rows = [(business, role) for business, role in self._session.execute(page_stmt).all()]
        return rows, total

    @staticmethod
    def _filtered(stmt: Select[Business, str], query: BusinessListQuery) -> Select[Business, str]:
        if query.status is not BusinessStatusFilter.ALL:
            stmt = stmt.where(Business.status == BusinessStatus(query.status.value).value)
        if query.search:
            pattern = f"%{_escape_like(query.search)}%"
            stmt = stmt.where(
                or_(
                    Business.name.ilike(pattern, escape="\\"), Business.legal_name.ilike(pattern, escape="\\")
                )
            )
        return stmt

    def memberships_of_user(self, user_id: uuid.UUID) -> list[tuple[BusinessMember, Business]]:
        """All memberships of a user (any status), for the /me endpoint. Only the user's own rows."""
        stmt = (
            select(BusinessMember, Business)
            .join(Business, Business.id == BusinessMember.business_id)
            .where(BusinessMember.user_id == user_id, _usable_role())
            .order_by(func.lower(Business.name), Business.id)
        )
        return [(m, b) for m, b in self._session.execute(stmt).all()]

    # ----------------------------------------------------------------- members of one business

    def list_members(self, business_id: uuid.UUID) -> list[BusinessMember]:
        """Owner first, then staff by creation time (id breaks ties: now() is per transaction)."""
        owner_first = case((BusinessMember.role == MemberRole.OWNER.value, 0), else_=1)
        stmt = (
            select(BusinessMember)
            .where(BusinessMember.business_id == business_id)
            .order_by(owner_first, BusinessMember.created_at, BusinessMember.id)
        )
        return list(self._session.scalars(stmt))

    def get_member(self, business_id: uuid.UUID, member_id: uuid.UUID) -> BusinessMember | None:
        stmt = select(BusinessMember).where(
            BusinessMember.id == member_id, BusinessMember.business_id == business_id
        )
        return self._session.scalar(stmt)

    def count_other_memberships(self, user_id: uuid.UUID, business_id: uuid.UUID) -> int:
        stmt = select(func.count()).where(
            BusinessMember.user_id == user_id, BusinessMember.business_id != business_id
        )
        return int(self._session.execute(stmt).scalar_one())

    # ----------------------------------------------------------------- global uniqueness checks

    def find_identifier_conflict(
        self,
        *,
        country_code: str,
        tax_id_normalized: str | None,
        registration_normalized: str | None,
        exclude_business_id: uuid.UUID | None = None,
    ) -> IdentifierConflict | None:
        """Country-scoped uniqueness of tax ID / registration number across ALL businesses.

        Only reports WHICH field conflicts — never any data of the other business.
        """
        checks = (
            ("tax_identification_number", Business.tax_identification_number_normalized, tax_id_normalized),
            ("registration_number", Business.registration_number_normalized, registration_normalized),
        )
        for field_name, column, value in checks:
            if value is None:
                continue
            stmt = select(Business.id).where(Business.country_code == country_code, column == value)
            if exclude_business_id is not None:
                stmt = stmt.where(Business.id != exclude_business_id)
            if self._session.execute(stmt.limit(1)).first() is not None:
                return IdentifierConflict(field=field_name)
        return None
