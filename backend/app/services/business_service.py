"""Business management (Module 01): create, read, list, update, settings, deactivate, restore.

Authorization is delegated to ``BusinessAccessService``; routes contain no business logic.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder
from app.core.guards import ChangeGuardRegistry, GuardContext, GuardedChange
from app.core.permissions import MemberRole, Permission
from app.core.reference_data import normalize_identifier
from app.core.security import Principal
from app.models.business import Business, BusinessMember, BusinessSettings, BusinessStatus
from app.repositories.business_repository import BusinessListQuery, BusinessRepository
from app.schemas.business import (
    BusinessCreate,
    BusinessSettingsUpdate,
    BusinessSort,
    BusinessStatusFilter,
    BusinessUpdate,
)
from app.services.business_access import BusinessAccess, BusinessAccessService
from app.services.business_errors import (
    BaseCurrencyLockedError,
    BusinessAlreadyDeactivatedError,
    BusinessNotDeactivatedError,
    ConfirmationMismatchError,
    DuplicateBusinessError,
)
from app.services.common import apply_changes, check_version, commit, flush, record
from app.services.guard_registry import default_guard_registry

logger = logging.getLogger("finlediq.guards")

_ENTITY = "business"
_SETTINGS_ENTITY = "business_settings"
_IDENTITY_FIELDS = (
    "name",
    "legal_name",
    "registration_number",
    "tax_identification_number",
    "country_code",
    "city",
    "address",
    "phone",
    "email",
    "website",
    "logo_url",
)
_IDENTIFIER_FIELDS = {"tax_identification_number", "registration_number", "country_code"}
# Unique index → field, for a concurrent insert that wins the race after our pre-check.
_UNIQUE_ERRORS = {
    "uq_businesses_country_tax_id": lambda: DuplicateBusinessError("tax_identification_number"),
    "uq_businesses_country_registration_number": lambda: DuplicateBusinessError("registration_number"),
}


@dataclass(frozen=True, slots=True)
class BusinessPage:
    items: list[tuple[Business, MemberRole]]
    page: int
    page_size: int
    total: int


def _normalized(value: str | None) -> str | None:
    return None if value is None else normalize_identifier(value)


class BusinessService:
    def __init__(
        self, session: Session, audit: AuditRecorder, guards: ChangeGuardRegistry | None = None
    ) -> None:
        self._session = session
        self._repo = BusinessRepository(session)
        self._access = BusinessAccessService(session)
        self._audit = audit
        # Default = full registry, so the base-currency lock is enforced wherever the service is built.
        self._guards = guards if guards is not None else default_guard_registry()

    # ================================================================= queries

    def get_business(self, principal: Principal, business_id: uuid.UUID) -> BusinessAccess:
        return self._access.authorize(principal, business_id, Permission.BUSINESS_READ)

    def list_businesses(
        self,
        principal: Principal,
        *,
        search: str | None,
        status: BusinessStatusFilter,
        sort: BusinessSort,
        page: int,
        page_size: int,
    ) -> BusinessPage:
        query = BusinessListQuery(
            user_id=principal.user_id,
            search=(search or "").strip() or None,
            status=status,
            sort=sort,
            offset=(page - 1) * page_size,
            limit=page_size,
        )
        rows, total = self._repo.list_for_member(query)
        return BusinessPage(
            items=[(b, MemberRole(role)) for b, role in rows], page=page, page_size=page_size, total=total
        )

    def get_settings(self, principal: Principal, business_id: uuid.UUID) -> BusinessSettings:
        return self._access.authorize(principal, business_id, Permission.BUSINESS_READ).business.settings

    # ================================================================= commands

    def create_business(self, principal: Principal, data: BusinessCreate) -> BusinessAccess:
        """Create a business, its settings and the caller's OWNER membership in one transaction.

        The owner role is always assigned by the server; clients cannot choose roles.
        """
        identity = data.model_dump(include=set(_IDENTITY_FIELDS))
        tax_norm = _normalized(data.tax_identification_number)
        reg_norm = _normalized(data.registration_number)
        self._ensure_identifiers_unique(data.country_code, tax_norm, reg_norm, exclude=None)

        business = Business(
            id=uuid.uuid4(),
            **identity,
            tax_identification_number_normalized=tax_norm,
            registration_number_normalized=reg_norm,
            status=BusinessStatus.ACTIVE.value,
            created_by=principal.user_id,
        )
        business.settings = BusinessSettings(
            base_currency=data.base_currency,
            timezone=data.timezone,
            language=data.language.value,
            date_format=data.date_format.value,
        )
        owner = BusinessMember(
            business_id=business.id, user_id=principal.user_id, role=MemberRole.OWNER.value
        )
        self._repo.add_business(business)
        flush(self._session, _UNIQUE_ERRORS)  # the business row must exist before the membership FK insert
        self._repo.add_member(owner)
        commit(self._session, _UNIQUE_ERRORS)

        created = {k: {"old": None, "new": v} for k, v in identity.items() if v is not None}
        self._record("business.created", business.id, principal, created)
        return BusinessAccess(business=business, member=owner, role=MemberRole.OWNER)

    def update_business(
        self, principal: Principal, business_id: uuid.UUID, data: BusinessUpdate
    ) -> BusinessAccess:
        access = self._access.authorize(
            principal, business_id, Permission.BUSINESS_UPDATE, require_active=True
        )
        business = access.business
        check_version(business.version, data.version)

        diff = apply_changes(business, data.changes())
        if not diff:
            return access
        if diff.keys() & _IDENTIFIER_FIELDS:
            business.tax_identification_number_normalized = _normalized(business.tax_identification_number)
            business.registration_number_normalized = _normalized(business.registration_number)
            self._ensure_identifiers_unique(
                business.country_code,
                business.tax_identification_number_normalized,
                business.registration_number_normalized,
                exclude=business.id,
            )
        commit(self._session, _UNIQUE_ERRORS)
        self._record("business.updated", business.id, principal, diff)
        return access

    def update_settings(
        self, principal: Principal, business_id: uuid.UUID, data: BusinessSettingsUpdate
    ) -> BusinessSettings:
        access = self._access.authorize(
            principal, business_id, Permission.BUSINESS_SETTINGS_UPDATE, require_active=True
        )
        settings = access.business.settings
        changes = data.changes()
        new_currency = changes.get("base_currency")
        if new_currency is not None and new_currency != settings.base_currency:
            # Lock first, then ask the guards: a concurrent product creation holds FOR SHARE on this row,
            # so it either finished before (and the guard sees it) or waits until we commit.
            settings = self._repo.lock_settings(business_id, shared=False)
            if new_currency != settings.base_currency:
                self._ensure_currency_change_allowed(business_id)
        check_version(settings.version, data.version)
        diff = apply_changes(settings, changes)
        if diff:
            commit(self._session)
            record(
                self._audit,
                "business_settings.updated",
                entity_type=_SETTINGS_ENTITY,
                entity_id=business_id,
                actor_user_id=principal.user_id,
                business_id=business_id,
                changes=diff,
            )
        return settings

    def deactivate_business(self, principal: Principal, business_id: uuid.UUID, confirm_name: str) -> None:
        """Soft-deactivate a business: data is retained and the owner can restore it.

        Safety: owner-only, the business name must be typed as confirmation, the business must be active.
        """
        access = self._access.authorize(principal, business_id, Permission.BUSINESS_DEACTIVATE)
        business = access.business
        if business.status == BusinessStatus.DEACTIVATED.value:
            raise BusinessAlreadyDeactivatedError()
        if " ".join(confirm_name.split()).casefold() != business.name.casefold():
            raise ConfirmationMismatchError()

        business.status = BusinessStatus.DEACTIVATED.value
        business.deactivated_at = datetime.now(UTC)
        business.deactivated_by = principal.user_id
        commit(self._session)
        change = {"status": {"old": BusinessStatus.ACTIVE.value, "new": BusinessStatus.DEACTIVATED.value}}
        self._record("business.deactivated", business.id, principal, change)

    def restore_business(self, principal: Principal, business_id: uuid.UUID) -> BusinessAccess:
        access = self._access.authorize(principal, business_id, Permission.BUSINESS_RESTORE)
        business = access.business
        if business.status != BusinessStatus.DEACTIVATED.value:
            raise BusinessNotDeactivatedError()

        business.status = BusinessStatus.ACTIVE.value
        business.deactivated_at = None
        business.deactivated_by = None
        commit(self._session)
        change = {"status": {"old": BusinessStatus.DEACTIVATED.value, "new": BusinessStatus.ACTIVE.value}}
        self._record("business.restored", business.id, principal, change)
        return access

    # ================================================================= internals

    def _ensure_currency_change_allowed(self, business_id: uuid.UUID) -> None:
        reasons = self._guards.blocking_reasons(
            GuardedChange.BASE_CURRENCY_CHANGE, self._session, GuardContext(business_id=business_id)
        )
        if reasons:
            logger.info("base currency change blocked business=%s reasons=%s", business_id, reasons)
            self._session.rollback()
            raise BaseCurrencyLockedError()

    def _ensure_identifiers_unique(
        self, country_code: str, tax_norm: str | None, reg_norm: str | None, *, exclude: uuid.UUID | None
    ) -> None:
        conflict = self._repo.find_identifier_conflict(
            country_code=country_code,
            tax_id_normalized=tax_norm,
            registration_normalized=reg_norm,
            exclude_business_id=exclude,
        )
        if conflict is not None:
            self._session.rollback()
            raise DuplicateBusinessError(conflict.field)

    def _record(
        self, action: str, business_id: uuid.UUID, principal: Principal, changes: dict[str, dict[str, Any]]
    ) -> None:
        record(
            self._audit,
            action,
            entity_type=_ENTITY,
            entity_id=business_id,
            actor_user_id=principal.user_id,
            business_id=business_id,
            changes=changes,
        )
