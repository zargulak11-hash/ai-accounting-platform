"""Tenant authorization: resolve the caller's access to a business.

Every service that touches business-scoped data (this module and all later Mini modules) must start with
``BusinessAccessService.authorize``. It is the single place that enforces tenant isolation:

* not a member, deactivated member, or unknown business → 404 (existence is not revealed)
* member whose role lacks the permission                → 403 PERMISSION_DENIED
* write to a deactivated business                       → 409 BUSINESS_DEACTIVATED
"""

import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.errors import PermissionDeniedError
from app.core.permissions import MemberRole, Permission, permissions_for, role_has_permission
from app.core.security import Principal
from app.models.business import Business, BusinessMember, BusinessStatus
from app.repositories.business_repository import BusinessRepository
from app.services.business_errors import BusinessDeactivatedError, BusinessNotFoundError


@dataclass(frozen=True, slots=True)
class BusinessAccess:
    business: Business
    member: BusinessMember
    role: MemberRole

    @property
    def permissions(self) -> list[str]:
        return permissions_for(self.role)


class BusinessAccessService:
    def __init__(self, session: Session) -> None:
        self._repo = BusinessRepository(session)

    def authorize(
        self,
        principal: Principal,
        business_id: uuid.UUID,
        permission: Permission,
        *,
        require_active: bool = False,
    ) -> BusinessAccess:
        found = self._repo.get_with_membership(business_id, principal.user_id)
        if found is None:
            raise BusinessNotFoundError()
        business, member = found
        role = MemberRole(member.role)
        if not role_has_permission(role, permission):
            raise PermissionDeniedError()
        if require_active and business.status != BusinessStatus.ACTIVE.value:
            raise BusinessDeactivatedError()
        return BusinessAccess(business=business, member=member, role=role)

    def lock_settings_for_share(self, access: BusinessAccess) -> None:
        """Hold a shared lock on the business settings until commit/rollback.

        Called by writers whose data depends on the base currency (Module 02 product creation), so a
        concurrent base-currency change (which takes ``FOR UPDATE`` and then runs its guards) can never slip
        between them. Takes an authorized ``BusinessAccess`` so it cannot be used without authorization.
        """
        self._repo.lock_settings(access.business.id, shared=True)
