"""Data access for users and authentication sessions. Repositories never commit."""

import uuid
from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.user import AuthSession, User


class UserRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, user: User) -> None:
        self._session.add(user)

    def get(self, user_id: uuid.UUID) -> User | None:
        return self._session.get(User, user_id)

    def get_by_phone(self, phone: str) -> User | None:
        return self._session.scalar(select(User).where(User.phone == phone))


class AuthSessionRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, auth_session: AuthSession) -> None:
        self._session.add(auth_session)

    def get(self, session_id: uuid.UUID) -> AuthSession | None:
        return self._session.get(AuthSession, session_id)

    # Locking reads refresh the loaded object (``populate_existing``): a concurrent refresh may have rotated
    # the row while this request waited for the lock. Pending changes are flushed first so they are kept.

    def get_for_update(self, session_id: uuid.UUID) -> AuthSession | None:
        self._session.flush()
        return self._session.get(AuthSession, session_id, with_for_update=True, populate_existing=True)

    def get_by_refresh_hash(self, token_hash: str) -> AuthSession | None:
        self._session.flush()
        stmt = select(AuthSession).where(AuthSession.refresh_token_hash == token_hash).with_for_update()
        return self._session.scalar(stmt.execution_options(populate_existing=True))

    def get_by_previous_refresh_hash(self, token_hash: str) -> AuthSession | None:
        self._session.flush()
        stmt = (
            select(AuthSession).where(AuthSession.previous_refresh_token_hash == token_hash).with_for_update()
        )
        return self._session.scalar(stmt.execution_options(populate_existing=True))

    def list_active_for_user(self, user_id: uuid.UUID) -> list[AuthSession]:
        stmt = (
            select(AuthSession)
            .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
            .order_by(AuthSession.created_at.desc(), AuthSession.id)
        )
        return list(self._session.scalars(stmt))

    def revoke_all_for_user(
        self, user_id: uuid.UUID, *, now: datetime, reason: str, except_session_id: uuid.UUID | None = None
    ) -> int:
        stmt = (
            update(AuthSession)
            .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=now, revoke_reason=reason)
        )
        if except_session_id is not None:
            stmt = stmt.where(AuthSession.id != except_session_id)
        result = self._session.execute(stmt, execution_options={"synchronize_session": "fetch"})
        return int(getattr(result, "rowcount", 0) or 0)
