"""Staff (business members) management (Module 01). Owner-only.

Approved Mini rules: roles are OWNER and SELLER; the owner creates seller accounts directly with a
temporary password; the seller must change it at first sign-in.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder
from app.core.config import get_settings
from app.core.passwords import hash_password
from app.core.permissions import MemberRole, Permission
from app.core.security import Principal
from app.models.business import BusinessMember, MemberStatus
from app.models.user import User
from app.repositories.business_repository import BusinessRepository
from app.repositories.user_repository import AuthSessionRepository, UserRepository
from app.schemas.member import SellerCreate
from app.services.auth_errors import FeatureNotAvailableError, PhoneAlreadyRegisteredError
from app.services.auth_service import PHONE_UNIQUE_ERRORS, RevokeReason, ensure_password_allowed
from app.services.business_access import BusinessAccessService
from app.services.business_errors import (
    MemberHasOtherBusinessesError,
    MemberNotFoundError,
    OwnerMemberImmutableError,
)
from app.services.common import commit, flush, record

_ENTITY = "business_member"


def _require_staff_accounts() -> None:
    """Directive §13: seller sign-in is hidden from Mini unless ``staff_accounts_enabled`` (D-04)."""
    if not get_settings().staff_accounts_enabled:
        raise FeatureNotAvailableError()


class MemberService:
    def __init__(self, session: Session, audit: AuditRecorder) -> None:
        self._session = session
        self._access = BusinessAccessService(session)
        self._businesses = BusinessRepository(session)
        self._users = UserRepository(session)
        self._sessions = AuthSessionRepository(session)
        self._audit = audit

    def list_members(self, principal: Principal, business_id: uuid.UUID) -> list[BusinessMember]:
        self._access.authorize(principal, business_id, Permission.MEMBER_READ)
        return self._businesses.list_members(business_id)

    def create_seller(
        self, principal: Principal, business_id: uuid.UUID, data: SellerCreate
    ) -> BusinessMember:
        _require_staff_accounts()
        self._access.authorize(principal, business_id, Permission.MEMBER_MANAGE, require_active=True)
        ensure_password_allowed(data.temporary_password, data.phone, field="temporary_password")
        if self._users.get_by_phone(data.phone) is not None:
            # Linking an existing account to a second business is an open product decision.
            raise PhoneAlreadyRegisteredError()

        user = User(
            id=uuid.uuid4(),
            phone=data.phone,
            full_name=data.full_name,
            preferred_language=data.preferred_language.value,
            password_hash=hash_password(data.temporary_password),
            must_change_password=True,
        )
        self._users.add(user)
        flush(self._session, PHONE_UNIQUE_ERRORS)
        member = BusinessMember(
            id=uuid.uuid4(), business_id=business_id, user_id=user.id, role=MemberRole.SELLER.value
        )
        member.user = user
        self._businesses.add_member(member)
        self._record(
            "business_member.created", member, principal, {"role": {"old": None, "new": member.role}}
        )
        commit(self._session, PHONE_UNIQUE_ERRORS)
        return member

    def update_status(
        self, principal: Principal, business_id: uuid.UUID, member_id: uuid.UUID, status: MemberStatus
    ) -> BusinessMember:
        if status is MemberStatus.ACTIVE:
            _require_staff_accounts()  # deactivating stays possible, so existing records can be cleaned up
        member = self._managed_member(principal, business_id, member_id)
        if member.status == status.value:
            return member
        change = {"status": {"old": member.status, "new": status.value}}
        member.status = status.value
        if status is MemberStatus.DEACTIVATED and self._works_only_here(member):
            self._sessions.revoke_all_for_user(
                member.user_id, now=datetime.now(UTC), reason=RevokeReason.MEMBER_DEACTIVATED
            )
        self._record("business_member.status_changed", member, principal, change)
        commit(self._session)
        return member

    def reset_password(
        self, principal: Principal, business_id: uuid.UUID, member_id: uuid.UUID, temporary_password: str
    ) -> BusinessMember:
        _require_staff_accounts()
        member = self._managed_member(principal, business_id, member_id)
        if not self._works_only_here(member):
            raise MemberHasOtherBusinessesError()
        user = member.user
        ensure_password_allowed(temporary_password, user.phone, field="temporary_password")
        now = datetime.now(UTC)
        user.password_hash = hash_password(temporary_password)
        user.password_changed_at = now
        user.must_change_password = True
        self._sessions.revoke_all_for_user(user.id, now=now, reason=RevokeReason.PASSWORD_RESET)
        self._record(
            "business_member.password_reset", member, principal, {"password": {"old": "***", "new": "***"}}
        )
        commit(self._session)
        return member

    # ================================================================= internals

    def _managed_member(
        self, principal: Principal, business_id: uuid.UUID, member_id: uuid.UUID
    ) -> BusinessMember:
        self._access.authorize(principal, business_id, Permission.MEMBER_MANAGE, require_active=True)
        member = self._businesses.get_member(business_id, member_id)
        if member is None:
            raise MemberNotFoundError()
        if member.role == MemberRole.OWNER.value:
            raise OwnerMemberImmutableError()
        return member

    def _works_only_here(self, member: BusinessMember) -> bool:
        return self._businesses.count_other_memberships(member.user_id, member.business_id) == 0

    def _record(
        self, action: str, member: BusinessMember, principal: Principal, changes: dict[str, dict[str, Any]]
    ) -> None:
        record(
            self._audit,
            action,
            entity_type=_ENTITY,
            entity_id=member.id,
            actor_user_id=principal.user_id,
            business_id=member.business_id,
            changes=changes,
        )
