"""The signed-in user's own account (Module 01): profile and business memberships."""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder
from app.core.security import Principal
from app.models.business import Business, BusinessMember
from app.models.user import User
from app.repositories.business_repository import BusinessRepository
from app.repositories.user_repository import UserRepository
from app.schemas.auth import UpdateMeRequest
from app.services.auth_errors import SessionEndedError
from app.services.common import apply_changes, commit, record


@dataclass(frozen=True, slots=True)
class AccountView:
    user: User
    memberships: list[tuple[BusinessMember, Business]]


class AccountService:
    def __init__(self, session: Session, audit: AuditRecorder) -> None:
        self._session = session
        self._users = UserRepository(session)
        self._businesses = BusinessRepository(session)
        self._audit = audit

    def get_account(self, principal: Principal) -> AccountView:
        user = self._load(principal)
        return AccountView(user=user, memberships=self._businesses.memberships_of_user(user.id))

    def update_profile(self, principal: Principal, data: UpdateMeRequest) -> AccountView:
        user = self._load(principal)
        diff = apply_changes(user, data.changes())
        if diff:
            commit(self._session)
            record(
                self._audit,
                "user.profile_updated",
                entity_type="user",
                entity_id=user.id,
                actor_user_id=user.id,
                changes=diff,
            )
        return self.get_account(principal)

    def _load(self, principal: Principal) -> User:
        user = self._users.get(principal.user_id)
        if user is None:
            raise SessionEndedError()
        return user
