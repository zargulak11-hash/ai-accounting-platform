"""Authentication (Modules 01 and 01.1): registration, sign-in, refresh, sign-out, sessions, password change.

Security properties:
* Passwords: Argon2id; policy in ``app.core.passwords``; transparent rehash on sign-in.
* Unknown phone numbers cost the same time as wrong passwords (dummy hash) and return the same error.
* Sign-in throttling (N-3): failures are counted per (IP + phone) and per phone in shared rate-limit buckets,
  for EVERY phone number, registered or not, so 429 ACCOUNT_TEMPORARILY_LOCKED does not reveal whether an
  account exists.
* Refresh tokens (N-1): ``v<key>.<session>.<generation>.<mac>``; see ``app.core.refresh_tokens``.
  - the MAC is verified before the session row is locked;
  - the current generation rotates; the previous generation within ``refresh_reuse_grace_seconds`` of the
    rotation receives the SAME current token again (idempotent: concurrent tabs and lost responses);
  - any other valid older generation is reuse → the whole session is revoked;
  - an invalid MAC is just 401 (no revocation: an attacker cannot end someone else's session).
* Sessions expire after ``session_idle_timeout_days`` without a refresh and ``refresh_token_ttl_days`` after
  sign-in, whichever comes first. Every authenticated request re-checks the session.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import NoReturn

from sqlalchemy.orm import Session

from app.core import refresh_tokens
from app.core.audit import AuditRecorder
from app.core.config import get_settings
from app.core.errors import NotAuthenticatedError, TokenExpiredError
from app.core.passwords import dummy_hash, hash_password, needs_rehash, password_problem, verify_password
from app.core.rate_limit import Policies, RateLimiter
from app.core.security import Principal
from app.core.tokens import InvalidTokenError, create_access_token, decode_access_token
from app.core.tokens import TokenExpiredError as JwtExpiredError
from app.models.user import (
    DEVICE_LABEL_MAX,
    IP_ADDRESS_MAX,
    USER_AGENT_MAX,
    AuthSession,
    ClientType,
    User,
)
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
    SessionNotFoundError,
    WeakPasswordError,
)
from app.services.common import commit, flush, record

_ENTITY = "user"
_SESSION_ENTITY = "auth_session"
PHONE_UNIQUE_ERRORS = {"uq_users_phone": PhoneAlreadyRegisteredError}
UNKNOWN_IP = "unknown"


class RevokeReason:
    LOGOUT = "logout"
    PASSWORD_CHANGED = "password_changed"  # noqa: S105 - label, not a secret
    PASSWORD_RESET = "password_reset"  # noqa: S105 - label, not a secret
    REFRESH_REUSE = "refresh_token_reuse"
    MEMBER_DEACTIVATED = "member_deactivated"
    USER_INACTIVE = "user_inactive"
    EXPIRED = "expired"
    REVOKED_BY_USER = "revoked_by_user"
    SUPPORT_RESET = "support_reset"


@dataclass(frozen=True, slots=True)
class ClientInfo:
    user_agent: str | None = None
    ip_address: str | None = None
    client_type: ClientType = ClientType.WEB


@dataclass(frozen=True, slots=True)
class IssuedTokens:
    access_token: str
    access_token_expires_in: int
    refresh_token: str
    refresh_token_expires_at: datetime
    session_id: uuid.UUID


@dataclass(frozen=True, slots=True)
class AuthResult:
    user: User
    tokens: IssuedTokens


@dataclass(frozen=True, slots=True)
class SessionView:
    session: AuthSession
    idle_expires_at: datetime
    current: bool


def _now() -> datetime:
    return datetime.now(UTC)


def _truncate(value: str | None, limit: int) -> str | None:
    return None if value is None else value[:limit]


def ensure_password_allowed(password: str, phone: str | None, field: str = "password") -> None:
    problem = password_problem(password, phone)
    if problem is not None:
        raise WeakPasswordError(problem, field=field)


def idle_expires_at(auth_session: AuthSession) -> datetime:
    last_activity = auth_session.last_used_at or auth_session.created_at
    return last_activity + timedelta(days=get_settings().session_idle_timeout_days)


def session_is_expired(auth_session: AuthSession, now: datetime) -> bool:
    return auth_session.expires_at <= now or idle_expires_at(auth_session) <= now


def login_subject(raw_phone: str) -> str:
    """The rate-limit subject for a sign-in phone: normalized E.164 when possible, else the trimmed input."""
    try:
        return str(normalize_login_phone(raw_phone))
    except ValueError:
        return raw_phone.strip().lower()


class AuthService:
    def __init__(self, session: Session, audit: AuditRecorder) -> None:
        self._session = session
        self._users = UserRepository(session)
        self._sessions = AuthSessionRepository(session)
        self._limiter = RateLimiter(session)
        self._audit = audit

    # ================================================================= registration & sign-in

    def register(self, data: RegisterRequest, client: ClientInfo) -> AuthResult:
        now = _now()
        self._limiter.enforce(Policies.REGISTER_IP, client.ip_address or UNKNOWN_IP, now)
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
        tokens = self._start_session(user, client, now)
        record(self._audit, "user.registered", entity_type=_ENTITY, entity_id=user.id, actor_user_id=user.id)
        commit(self._session, PHONE_UNIQUE_ERRORS)
        return AuthResult(user=user, tokens=tokens)

    def login(self, phone: str, password: str, client: ClientInfo) -> AuthResult:
        now = _now()
        ip = client.ip_address or UNKNOWN_IP
        self._limiter.enforce(Policies.LOGIN_IP, ip, now)
        subject = login_subject(phone)
        pair_policy, pair_subject = Policies.login_failures_ip_phone(), f"{ip}|{subject}"
        for policy, key in ((pair_policy, pair_subject), (Policies.LOGIN_FAILURES_PHONE, subject)):
            decision = self._limiter.peek(policy, key, now)
            if decision.exceeded:
                raise AccountLockedError(decision.retry_after_seconds)

        user = self._find_user_for_login(phone)
        if user is None:
            verify_password(dummy_hash(), password)  # equal timing for unknown numbers
            self._login_failed(None, pair_subject, subject, now)
        if not verify_password(user.password_hash, password) or not user.is_active:
            self._login_failed(user, pair_subject, subject, now)

        user.failed_login_attempts = 0
        user.locked_until = None
        user.last_login_at = now
        if needs_rehash(user.password_hash):
            user.password_hash = hash_password(password)
        self._limiter.reset(pair_policy, pair_subject)
        self._limiter.reset(Policies.LOGIN_FAILURES_PHONE, subject)
        tokens = self._start_session(user, client, now)
        record(
            self._audit, "auth.login_succeeded", entity_type=_ENTITY, entity_id=user.id, actor_user_id=user.id
        )
        commit(self._session)
        return AuthResult(user=user, tokens=tokens)

    def _find_user_for_login(self, raw_phone: str) -> User | None:
        try:
            phone = normalize_login_phone(raw_phone)
        except ValueError:
            return None
        return self._users.get_by_phone(phone)

    def _login_failed(self, user: User | None, pair_subject: str, subject: str, now: datetime) -> NoReturn:
        """Count the failure for registered and unknown numbers alike; raise 401 or (at the limit) 429.

        The counters commit first (rate limiter); the audit row is then committed on its own, before the
        error is raised, so the security event persists although the request fails.
        """
        pair = self._limiter.hit(Policies.login_failures_ip_phone(), pair_subject, now)
        phone = self._limiter.hit(Policies.LOGIN_FAILURES_PHONE, subject, now)
        if user is not None:
            record(
                self._audit, "auth.login_failed", entity_type=_ENTITY, entity_id=user.id, actor_user_id=None
            )
            commit(self._session)
        locked = [d for d in (pair, phone) if d.exceeded]
        if locked:
            raise AccountLockedError(max(d.retry_after_seconds for d in locked))
        raise InvalidCredentialsError()

    # ================================================================= refresh tokens

    def refresh(self, refresh_token: str, client: ClientInfo) -> IssuedTokens:
        now = _now()
        self._limiter.enforce(Policies.REFRESH_IP, client.ip_address or UNKNOWN_IP, now)
        parsed = refresh_tokens.parse(refresh_token)
        if parsed is None:
            return self._refresh_legacy(refresh_token, client, now)

        candidate = self._sessions.get(parsed.session_id)
        if (
            candidate is None
            or candidate.family_seed is None
            or not refresh_tokens.verify(parsed, candidate.family_seed)
        ):
            raise InvalidRefreshTokenError()  # forged/unknown: no lock taken, nothing revoked

        auth_session = self._sessions.get_for_update(parsed.session_id)
        if auth_session is None or auth_session.revoked_at is not None:
            raise InvalidRefreshTokenError()
        current = auth_session.refresh_generation
        if parsed.generation == current:
            user = self._usable_session_user(auth_session, now)
            return self._rotate(auth_session, user, client, now)
        if parsed.generation == current - 1 and self._within_grace(auth_session, now):
            user = self._usable_session_user(auth_session, now)
            return self._reissue_current(auth_session, user, now)
        self._revoke_for_reuse(auth_session, now)
        raise InvalidRefreshTokenError()

    def _refresh_legacy(self, refresh_token: str, client: ClientInfo, now: datetime) -> IssuedTokens:
        """Opaque tokens issued before Module 01.1: hash lookup, then conversion to the new format."""
        token_hash = refresh_tokens.sha256_hex(refresh_token)
        auth_session = self._sessions.get_by_refresh_hash(token_hash)
        if auth_session is None:
            previous = self._sessions.get_by_previous_refresh_hash(token_hash)
            if previous is None or previous.revoked_at is not None:
                raise InvalidRefreshTokenError()
            if previous.family_seed is not None and self._within_grace(previous, now):
                # A concurrent request already converted this session: hand out the same current token.
                user = self._usable_session_user(previous, now)
                return self._reissue_current(previous, user, now)
            self._revoke_for_reuse(previous, now)
            raise InvalidRefreshTokenError()
        if auth_session.revoked_at is not None or auth_session.family_seed is not None:
            raise InvalidRefreshTokenError()
        user = self._usable_session_user(auth_session, now)
        auth_session.family_seed = refresh_tokens.new_family_seed()
        auth_session.refresh_generation = 0
        token = refresh_tokens.issue(auth_session.id, 0, auth_session.family_seed)
        return self._store_rotation(auth_session, user, token, client, now)

    def _rotate(
        self, auth_session: AuthSession, user: User, client: ClientInfo, now: datetime
    ) -> IssuedTokens:
        seed = auth_session.family_seed
        if seed is None:  # pragma: no cover - guarded by the callers
            raise InvalidRefreshTokenError()
        auth_session.refresh_generation += 1
        token = refresh_tokens.issue(auth_session.id, auth_session.refresh_generation, seed)
        return self._store_rotation(auth_session, user, token, client, now)

    def _store_rotation(
        self, auth_session: AuthSession, user: User, token: str, client: ClientInfo, now: datetime
    ) -> IssuedTokens:
        auth_session.previous_refresh_token_hash = auth_session.refresh_token_hash
        auth_session.refresh_token_hash = refresh_tokens.sha256_hex(token)
        auth_session.rotated_at = now
        auth_session.last_used_at = now
        auth_session.last_ip_address = _truncate(client.ip_address, IP_ADDRESS_MAX)
        auth_session.user_agent = _truncate(client.user_agent, USER_AGENT_MAX) or auth_session.user_agent
        access_token, expires_in = create_access_token(user.id, auth_session.id, now)
        commit(self._session)
        return IssuedTokens(access_token, expires_in, token, auth_session.expires_at, auth_session.id)

    def _reissue_current(self, auth_session: AuthSession, user: User, now: datetime) -> IssuedTokens:
        seed = auth_session.family_seed
        if seed is None:  # pragma: no cover - guarded by the callers
            raise InvalidRefreshTokenError()
        token = refresh_tokens.issue(auth_session.id, auth_session.refresh_generation, seed)
        access_token, expires_in = create_access_token(user.id, auth_session.id, now)
        commit(self._session)  # releases the row lock; nothing changed
        return IssuedTokens(access_token, expires_in, token, auth_session.expires_at, auth_session.id)

    @staticmethod
    def _within_grace(auth_session: AuthSession, now: datetime) -> bool:
        grace = timedelta(seconds=get_settings().refresh_reuse_grace_seconds)
        return auth_session.rotated_at is not None and now - auth_session.rotated_at <= grace

    def _usable_session_user(self, auth_session: AuthSession, now: datetime) -> User:
        """The session must be unexpired and its user active; otherwise it is ended and 401 is raised."""
        if session_is_expired(auth_session, now):
            self._revoke(auth_session, now, RevokeReason.EXPIRED)
            commit(self._session)
            raise InvalidRefreshTokenError()
        user = self._users.get(auth_session.user_id)
        if user is None or not user.is_active:
            self._revoke(auth_session, now, RevokeReason.USER_INACTIVE)
            commit(self._session)
            raise InvalidRefreshTokenError()
        return user

    def _revoke_for_reuse(self, auth_session: AuthSession, now: datetime) -> None:
        """A valid but outdated refresh token was presented: assume theft and end that session.

        Revocation and audit row commit together here, before the caller raises its 401."""
        if auth_session.revoked_at is not None:
            return
        self._revoke(auth_session, now, RevokeReason.REFRESH_REUSE)
        record(
            self._audit,
            "auth.refresh_token_reuse_detected",
            entity_type=_SESSION_ENTITY,
            entity_id=auth_session.id,
            actor_user_id=None,
        )
        commit(self._session)

    def count_csrf_request(self, client: ClientInfo) -> None:
        self._limiter.enforce(Policies.CSRF_IP, client.ip_address or UNKNOWN_IP, _now())

    def session_for_refresh_token(self, refresh_token: str) -> uuid.UUID | None:
        """Session id of a refresh token whose MAC is valid and whose session is not revoked (no lock, no
        rotation, no activity update). Used to hand out the session-bound CSRF token."""
        parsed = refresh_tokens.parse(refresh_token)
        if parsed is None:
            return None
        auth_session = self._sessions.get(parsed.session_id)
        if (
            auth_session is None
            or auth_session.family_seed is None
            or auth_session.revoked_at is not None
            or not refresh_tokens.verify(parsed, auth_session.family_seed)
        ):
            return None
        return auth_session.id

    def logout(self, refresh_token: str) -> None:
        """Idempotent: unknown, forged or already-revoked tokens are ignored."""
        parsed = refresh_tokens.parse(refresh_token)
        auth_session: AuthSession | None
        if parsed is None:
            auth_session = self._sessions.get_by_refresh_hash(refresh_tokens.sha256_hex(refresh_token))
        else:
            candidate = self._sessions.get(parsed.session_id)
            valid = (
                candidate is not None
                and candidate.family_seed is not None
                and refresh_tokens.verify(parsed, candidate.family_seed)
            )
            auth_session = self._sessions.get_for_update(parsed.session_id) if valid else None
        if auth_session is None or auth_session.revoked_at is not None:
            return
        self._revoke(auth_session, _now(), RevokeReason.LOGOUT)
        record(
            self._audit,
            "auth.logout",
            entity_type=_ENTITY,
            entity_id=auth_session.user_id,
            actor_user_id=auth_session.user_id,
        )
        commit(self._session)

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
            or session_is_expired(auth_session, _now())
        ):
            raise SessionEndedError()
        user = self._users.get(claims.user_id)
        if user is None or not user.is_active:
            raise SessionEndedError()
        return user, Principal(user_id=user.id, session_id=auth_session.id)

    # ================================================================= device sessions (§19)

    def list_sessions(self, principal: Principal) -> list[SessionView]:
        now = _now()
        return [
            SessionView(session=s, idle_expires_at=idle_expires_at(s), current=s.id == principal.session_id)
            for s in self._sessions.list_active_for_user(principal.user_id)
            if not session_is_expired(s, now)
        ]

    def revoke_session(self, principal: Principal, session_id: uuid.UUID) -> None:
        """Revoke one of the caller's sessions (also the current one). Idempotent for revoked sessions."""
        auth_session = self._sessions.get_for_update(session_id)
        if auth_session is None or auth_session.user_id != principal.user_id:
            raise SessionNotFoundError()
        if auth_session.revoked_at is not None:
            return
        self._revoke(auth_session, _now(), RevokeReason.REVOKED_BY_USER)
        record(
            self._audit,
            "auth.session_revoked",
            entity_type=_SESSION_ENTITY,
            entity_id=auth_session.id,
            actor_user_id=principal.user_id,
        )
        commit(self._session)

    def revoke_other_sessions(self, principal: Principal) -> int:
        revoked = self._sessions.revoke_all_for_user(
            principal.user_id,
            now=_now(),
            reason=RevokeReason.REVOKED_BY_USER,
            except_session_id=principal.session_id,
        )
        record(
            self._audit,
            "auth.other_sessions_revoked",
            entity_type=_ENTITY,
            entity_id=principal.user_id,
            actor_user_id=principal.user_id,
        )
        commit(self._session)
        return revoked

    def label_current_session(self, principal: Principal, device_label: str) -> SessionView:
        auth_session = self._sessions.get(principal.session_id)
        if auth_session is None or auth_session.user_id != principal.user_id:
            raise SessionEndedError()
        auth_session.device_label = device_label[:DEVICE_LABEL_MAX]
        commit(self._session)
        return SessionView(auth_session, idle_expires_at(auth_session), current=True)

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
        record(
            self._audit,
            "user.password_changed",
            entity_type=_ENTITY,
            entity_id=user.id,
            actor_user_id=user.id,
            changes={"password": {"old": "***", "new": "***"}},
        )
        commit(self._session)

    # ================================================================= internals

    def _start_session(self, user: User, client: ClientInfo, now: datetime) -> IssuedTokens:
        session_id = uuid.uuid4()
        seed = refresh_tokens.new_family_seed()
        refresh_token = refresh_tokens.issue(session_id, 0, seed)
        ip = _truncate(client.ip_address, IP_ADDRESS_MAX)
        auth_session = AuthSession(
            id=session_id,
            user_id=user.id,
            refresh_token_hash=refresh_tokens.sha256_hex(refresh_token),
            refresh_generation=0,
            family_seed=seed,
            client_type=client.client_type.value,
            created_at=now,
            last_used_at=now,
            expires_at=now + timedelta(days=get_settings().refresh_token_ttl_days),
            user_agent=_truncate(client.user_agent, USER_AGENT_MAX),
            ip_address=ip,
            last_ip_address=ip,
        )
        self._sessions.add(auth_session)
        access_token, expires_in = create_access_token(user.id, auth_session.id, now)
        return IssuedTokens(access_token, expires_in, refresh_token, auth_session.expires_at, session_id)

    @staticmethod
    def _revoke(auth_session: AuthSession, now: datetime, reason: str) -> None:
        auth_session.revoked_at = now
        auth_session.revoke_reason = reason
