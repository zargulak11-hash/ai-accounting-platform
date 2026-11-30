"""Authentication (Module 01): registration, sign-in, token refresh, sign-out, password change.

Security properties:
* Passwords: Argon2id; policy in ``app.core.passwords``; transparent rehash on sign-in.
* Unknown phone numbers cost the same time as wrong passwords (dummy hash) and return the same error.
* Lockout: after N consecutive failures the account is locked for M minutes (configurable).
* Refresh tokens: opaque, stored as SHA-256 hashes, rotated on every use. Presenting an already-rotated
  token revokes the whole session (token theft detection).
* Every authenticated request re-checks the session, so sign-out and password changes apply immediately.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder
from app.core.config import get_settings
from app.core.errors import NotAuthenticatedError, TokenExpiredError
from app.core.passwords import dummy_hash, hash_password, needs_rehash, password_problem, verify_password
from app.core.security import Principal
from app.core.tokens import (
    InvalidTokenError,
    create_access_token,
    decode_access_token,
    hash_refresh_token,
    new_refresh_token,
)
from app.core.tokens import TokenExpiredError as JwtExpiredError
from app.models.user import IP_ADDRESS_MAX, USER_AGENT_MAX, AuthSession, User
from app.repositories.user_repository import AuthSessionRepository, UserRepository
from app.schemas.auth import RegisterRequest
from app.schemas.fields import normalize_login_phone
from app.services.auth_errors import (
    AccountLockedError,
    InvalidCredentialsError,
    InvalidCurrentPasswordError,
    InvalidRefreshTokenError,
    PhoneAlreadyRegisteredError,
    SessionEndedError,
    WeakPasswordError,
)
from app.services.common import commit, flush, record

_ENTITY = "user"
PHONE_UNIQUE_ERRORS = {"uq_users_phone": PhoneAlreadyRegisteredError}


class RevokeReason:
    LOGOUT = "logout"
    PASSWORD_CHANGED = "password_changed"  # noqa: S105 - label, not a secret
    PASSWORD_RESET = "password_reset"  # noqa: S105 - label, not a secret
    REFRESH_REUSE = "refresh_token_reuse"
    MEMBER_DEACTIVATED = "member_deactivated"
    USER_INACTIVE = "user_inactive"


@dataclass(frozen=True, slots=True)
class ClientInfo:
    user_agent: str | None = None
    ip_address: str | None = None


@dataclass(frozen=True, slots=True)
class IssuedTokens:
    access_token: str
    access_token_expires_in: int
    refresh_token: str
    refresh_token_expires_at: datetime


@dataclass(frozen=True, slots=True)
class AuthResult:
    user: User
    tokens: IssuedTokens


def _now() -> datetime:
    return datetime.now(UTC)


def ensure_password_allowed(password: str, phone: str | None, field: str = "password") -> None:
    problem = password_problem(password, phone)
    if problem is not None:
        raise WeakPasswordError(problem, field=field)


class AuthService:
    def __init__(self, session: Session, audit: AuditRecorder) -> None:
        self._session = session
        self._users = UserRepository(session)
        self._sessions = AuthSessionRepository(session)
        self._audit = audit

    # ================================================================= registration & sign-in

    def register(self, data: RegisterRequest, client: ClientInfo) -> AuthResult:
        ensure_password_allowed(data.password, data.phone)
        if self._users.get_by_phone(data.phone) is not None:
            raise PhoneAlreadyRegisteredError()
        user = User(
            id=uuid.uuid4(),
            phone=data.phone,
            full_name=data.full_name,
            preferred_language=data.preferred_language.value,
            password_hash=hash_password(data.password),
        )
        self._users.add(user)
        flush(self._session, PHONE_UNIQUE_ERRORS)
        tokens = self._start_session(user, client)
        commit(self._session, PHONE_UNIQUE_ERRORS)
        record(self._audit, "user.registered", entity_type=_ENTITY, entity_id=user.id, actor_user_id=user.id)
        return AuthResult(user=user, tokens=tokens)

    def login(self, phone: str, password: str, client: ClientInfo) -> AuthResult:
        user = self._find_user_for_login(phone)
        if user is None:
            verify_password(dummy_hash(), password)  # equal timing for unknown numbers
            raise InvalidCredentialsError()

        now = _now()
        if user.locked_until is not None and user.locked_until > now:
            raise AccountLockedError(int((user.locked_until - now).total_seconds()) + 1)
        if not verify_password(user.password_hash, password):
            self._register_failed_login(user, now)
        if not user.is_active:
            raise InvalidCredentialsError()

        user.failed_login_attempts = 0
        user.locked_until = None
        user.last_login_at = now
        if needs_rehash(user.password_hash):
            user.password_hash = hash_password(password)
        tokens = self._start_session(user, client)
        commit(self._session)
        record(
            self._audit, "auth.login_succeeded", entity_type=_ENTITY, entity_id=user.id, actor_user_id=user.id
        )
        return AuthResult(user=user, tokens=tokens)

    def _find_user_for_login(self, raw_phone: str) -> User | None:
        try:
            phone = normalize_login_phone(raw_phone)
        except ValueError:
            return None
        return self._users.get_by_phone(phone)

    def _register_failed_login(self, user: User, now: datetime) -> None:
        settings = get_settings()
        user.failed_login_attempts += 1
        locked = user.failed_login_attempts >= settings.login_max_failed_attempts
        if locked:
            user.failed_login_attempts = 0
            user.locked_until = now + timedelta(minutes=settings.login_lockout_minutes)
        commit(self._session)
        record(self._audit, "auth.login_failed", entity_type=_ENTITY, entity_id=user.id, actor_user_id=None)
        if locked:
            raise AccountLockedError(settings.login_lockout_minutes * 60)
        raise InvalidCredentialsError()

    # ================================================================= tokens

    def refresh(self, refresh_token: str, client: ClientInfo) -> IssuedTokens:
        token_hash = hash_refresh_token(refresh_token)
        auth_session = self._sessions.get_by_refresh_hash(token_hash)
        now = _now()
        if auth_session is None:
            self._handle_possible_reuse(token_hash, now)
            raise InvalidRefreshTokenError()
        if auth_session.revoked_at is not None or auth_session.expires_at <= now:
            raise InvalidRefreshTokenError()
        user = self._users.get(auth_session.user_id)
        if user is None or not user.is_active:
            self._revoke(auth_session, now, RevokeReason.USER_INACTIVE)
            commit(self._session)
            raise InvalidRefreshTokenError()

        new_token = new_refresh_token()
        auth_session.previous_refresh_token_hash = auth_session.refresh_token_hash
        auth_session.refresh_token_hash = hash_refresh_token(new_token)
        auth_session.last_used_at = now
        auth_session.user_agent = _truncate(client.user_agent, USER_AGENT_MAX) or auth_session.user_agent
        access_token, expires_in = create_access_token(user.id, auth_session.id, now)
        commit(self._session)
        return IssuedTokens(access_token, expires_in, new_token, auth_session.expires_at)

    def _handle_possible_reuse(self, token_hash: str, now: datetime) -> None:
        """A rotated (old) refresh token was presented: assume theft and end that session."""
        reused = self._sessions.get_by_previous_refresh_hash(token_hash)
        if reused is None or reused.revoked_at is not None:
            return
        self._revoke(reused, now, RevokeReason.REFRESH_REUSE)
        commit(self._session)
        record(
            self._audit,
            "auth.refresh_token_reuse_detected",
            entity_type="auth_session",
            entity_id=reused.id,
            actor_user_id=None,
        )

    def logout(self, refresh_token: str) -> None:
        """Idempotent: unknown or already-revoked tokens are ignored."""
        auth_session = self._sessions.get_by_refresh_hash(hash_refresh_token(refresh_token))
        if auth_session is None or auth_session.revoked_at is not None:
            return
        self._revoke(auth_session, _now(), RevokeReason.LOGOUT)
        commit(self._session)
        record(
            self._audit,
            "auth.logout",
            entity_type=_ENTITY,
            entity_id=auth_session.user_id,
            actor_user_id=auth_session.user_id,
        )

    def authenticate(self, access_token: str) -> tuple[User, Principal]:
        """Resolve a Bearer access token to the active user and session (used by the API dependency)."""
        try:
            claims = decode_access_token(access_token)
        except JwtExpiredError:
            raise TokenExpiredError() from None
        except InvalidTokenError:
            raise NotAuthenticatedError() from None
        auth_session = self._sessions.get(claims.session_id)
        if (
            auth_session is None
            or auth_session.user_id != claims.user_id
            or auth_session.revoked_at is not None
            or auth_session.expires_at <= _now()
        ):
            raise SessionEndedError()
        user = self._users.get(claims.user_id)
        if user is None or not user.is_active:
            raise SessionEndedError()
        return user, Principal(user_id=user.id, session_id=auth_session.id)

    # ================================================================= password

    def change_password(self, principal: Principal, current_password: str, new_password: str) -> None:
        """Change own password; ends all OTHER sessions; clears the must-change flag."""
        user = self._users.get(principal.user_id)
        if user is None:
            raise SessionEndedError()
        if not verify_password(user.password_hash, current_password):
            raise InvalidCurrentPasswordError()
        ensure_password_allowed(new_password, user.phone, field="new_password")
        if verify_password(user.password_hash, new_password):
            raise WeakPasswordError(
                "The new password must be different from the current one.", "new_password"
            )

        now = _now()
        user.password_hash = hash_password(new_password)
        user.password_changed_at = now
        user.must_change_password = False
        self._sessions.revoke_all_for_user(
            user.id, now=now, reason=RevokeReason.PASSWORD_CHANGED, except_session_id=principal.session_id
        )
        commit(self._session)
        record(
            self._audit,
            "user.password_changed",
            entity_type=_ENTITY,
            entity_id=user.id,
            actor_user_id=user.id,
            changes={"password": {"old": "***", "new": "***"}},
        )

    # ================================================================= internals

    def _start_session(self, user: User, client: ClientInfo) -> IssuedTokens:
        now = _now()
        refresh_token = new_refresh_token()
        auth_session = AuthSession(
            id=uuid.uuid4(),
            user_id=user.id,
            refresh_token_hash=hash_refresh_token(refresh_token),
            created_at=now,
            last_used_at=now,
            expires_at=now + timedelta(days=get_settings().refresh_token_ttl_days),
            user_agent=_truncate(client.user_agent, USER_AGENT_MAX),
            ip_address=_truncate(client.ip_address, IP_ADDRESS_MAX),
        )
        self._sessions.add(auth_session)
        access_token, expires_in = create_access_token(user.id, auth_session.id, now)
        return IssuedTokens(access_token, expires_in, refresh_token, auth_session.expires_at)

    @staticmethod
    def _revoke(auth_session: AuthSession, now: datetime, reason: str) -> None:
        auth_session.revoked_at = now
        auth_session.revoke_reason = reason


def _truncate(value: str | None, limit: int) -> str | None:
    return None if value is None else value[:limit]
