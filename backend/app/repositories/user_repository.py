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

    def get_by_refresh_hash(self, token_hash: str) -> AuthSession | None:
        stmt = select(AuthSession).where(AuthSession.refresh_token_hash == token_hash).with_for_update()
        return self._session.scalar(stmt)

    def get_by_previous_refresh_hash(self, token_hash: str) -> AuthSession | None:
        return self._session.scalar(
            select(AuthSession).where(AuthSession.previous_refresh_token_hash == token_hash)
        )

    def revoke_all_for_user(
        self, user_id: uuid.UUID, *, now: datetime, reason: str, except_session_id: uuid.UUID | None = None
    ) -> None:
        stmt = (
            update(AuthSession)
            .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=now, revoke_reason=reason)
        )
        if except_session_id is not None:
            stmt = stmt.where(AuthSession.id != except_session_id)
        self._session.execute(stmt, execution_options={"synchronize_session": "fetch"})
