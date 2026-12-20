"""AuthService rules against the PostgreSQL test database."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotAuthenticatedError, TokenExpiredError
from app.core.tokens import create_access_token
from app.models.user import AuthSession, User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import RegisterRequest
from app.services.auth_errors import (
    AccountLockedError,
    InvalidCredentialsError,
    InvalidCurrentPasswordError,
    InvalidRefreshTokenError,
    PhoneAlreadyRegisteredError,
    SessionEndedError,
    WeakPasswordError,
)
from app.services.auth_service import AuthService, ClientInfo
from tests.conftest import InMemoryAuditRecorder
from tests.factories import DEFAULT_PASSWORD, random_phone

pytestmark = pytest.mark.db

CLIENT = ClientInfo(user_agent="pytest", ip_address="127.0.0.1")


@pytest.fixture
def service(db_session: Session, audit: InMemoryAuditRecorder) -> AuthService:
    return AuthService(db_session, audit)


def _register(service: AuthService, phone: str | None = None, password: str = DEFAULT_PASSWORD) -> User:
    request = RegisterRequest(phone=phone or random_phone(), password=password, full_name="Owner One")
    return service.register(request, CLIENT).user


class TestRegister:
    def test_creates_user_with_hashed_password_and_session(
        self, service: AuthService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        result = service.register(
            RegisterRequest(phone="+992 90 111 22 33", password=DEFAULT_PASSWORD, full_name="Owner One"),
            CLIENT,
        )
        user = result.user
        assert user.phone == "+992901112233"
        assert user.password_hash.startswith("$argon2id$")
        assert DEFAULT_PASSWORD not in user.password_hash
        assert user.must_change_password is False
        sessions = db_session.scalars(select(AuthSession).where(AuthSession.user_id == user.id)).all()
        assert len(sessions) == 1
        assert sessions[0].refresh_token_hash != result.tokens.refresh_token
        assert sessions[0].user_agent == "pytest"
        assert audit.actions() == ["user.registered"]

    def test_duplicate_phone(self, service: AuthService) -> None:
        phone = random_phone()
        _register(service, phone)
        with pytest.raises(PhoneAlreadyRegisteredError):
            _register(service, phone)

    def test_concurrent_duplicate_phone_is_409_not_500(
        self, service: AuthService, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        phone = random_phone()
        _register(service, phone)
        # Simulate a concurrent registration that slipped past the pre-check: the DB constraint must win.
        monkeypatch.setattr(UserRepository, "get_by_phone", lambda *_a, **_k: None)
        with pytest.raises(PhoneAlreadyRegisteredError):
            _register(service, phone)

    def test_weak_password(self, service: AuthService) -> None:
        with pytest.raises(WeakPasswordError):
            _register(service, password="1234567")


class TestLogin:
    def test_success_resets_counters(self, service: AuthService) -> None:
        user = _register(service)
        user.failed_login_attempts = 3
        result = service.login(user.phone, DEFAULT_PASSWORD, CLIENT)
        assert result.user.failed_login_attempts == 0
        assert result.user.last_login_at is not None

    def test_login_accepts_formatted_phone(self, service: AuthService) -> None:
        _register(service, "+992901234500")
        assert service.login("+992 90 123 45 00", DEFAULT_PASSWORD, CLIENT).user.phone == "+992901234500"

    @pytest.mark.parametrize("phone", ["+992999999999", "garbage"])
    def test_unknown_phone_gives_generic_error(self, service: AuthService, phone: str) -> None:
        with pytest.raises(InvalidCredentialsError):
            service.login(phone, DEFAULT_PASSWORD, CLIENT)

    def test_lockout_after_repeated_failures(
        self, service: AuthService, audit: InMemoryAuditRecorder
    ) -> None:
        user = _register(service)
        for _ in range(4):
            with pytest.raises(InvalidCredentialsError):
                service.login(user.phone, "Wrong-pass-0", CLIENT)
        with pytest.raises(AccountLockedError) as locked:
            service.login(user.phone, "Wrong-pass-0", CLIENT)
        assert locked.value.headers == {"Retry-After": "900"}
        # Even the correct password is refused while locked.
        with pytest.raises(AccountLockedError):
            service.login(user.phone, DEFAULT_PASSWORD, CLIENT)
        assert audit.actions().count("auth.login_failed") == 5

    def test_lock_expires(self, service: AuthService) -> None:
        user = _register(service)
        user.locked_until = datetime.now(UTC) - timedelta(seconds=1)
        assert service.login(user.phone, DEFAULT_PASSWORD, CLIENT).user.locked_until is None

    def test_inactive_user_cannot_sign_in(self, service: AuthService) -> None:
        user = _register(service)
        user.is_active = False
        with pytest.raises(InvalidCredentialsError):
            service.login(user.phone, DEFAULT_PASSWORD, CLIENT)


class TestTokens:
    def test_refresh_rotates_token(self, service: AuthService) -> None:
        phone = random_phone()
        first = service.register(
            RegisterRequest(phone=phone, password=DEFAULT_PASSWORD, full_name="Owner One"), CLIENT
        ).tokens
        second = service.refresh(first.refresh_token, CLIENT)
        assert second.refresh_token != first.refresh_token
        user, _ = service.authenticate(second.access_token)
        assert user.phone == phone
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh("totally-unknown-token", CLIENT)

    def test_reuse_of_rotated_token_ends_session(
        self, service: AuthService, audit: InMemoryAuditRecorder, db_session: Session
    ) -> None:
        tokens = service.register(
            RegisterRequest(phone=random_phone(), password=DEFAULT_PASSWORD, full_name="Owner One"), CLIENT
        ).tokens
        rotated = service.refresh(tokens.refresh_token, CLIENT)
        auth_session = db_session.get(AuthSession, tokens.session_id)
        assert auth_session is not None
        assert auth_session.rotated_at is not None
        auth_session.rotated_at -= timedelta(seconds=11)  # outside the 10 s grace window
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(tokens.refresh_token, CLIENT)  # attacker replays the old token
        assert "auth.refresh_token_reuse_detected" in audit.actions()
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(rotated.refresh_token, CLIENT)  # legitimate token is dead too
        with pytest.raises(SessionEndedError):
            service.authenticate(rotated.access_token)

    def test_expired_session_cannot_refresh(self, service: AuthService, db_session: Session) -> None:
        result = service.register(
            RegisterRequest(phone=random_phone(), password=DEFAULT_PASSWORD, full_name="Owner One"), CLIENT
        )
        session = db_session.scalars(select(AuthSession).where(AuthSession.user_id == result.user.id)).one()
        session.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(result.tokens.refresh_token, CLIENT)

    def test_logout_is_idempotent_and_ends_session(self, service: AuthService) -> None:
        tokens = service.register(
            RegisterRequest(phone=random_phone(), password=DEFAULT_PASSWORD, full_name="Owner One"), CLIENT
        ).tokens
        service.logout(tokens.refresh_token)
        service.logout(tokens.refresh_token)
        service.logout("unknown")
        with pytest.raises(SessionEndedError):
            service.authenticate(tokens.access_token)

    def test_expired_access_token(self, service: AuthService) -> None:
        user = _register(service)
        token, _ = create_access_token(user.id, user.id, now=datetime.now(UTC) - timedelta(hours=2))
        with pytest.raises(TokenExpiredError):
            service.authenticate(token)

    def test_token_for_unknown_session(self, service: AuthService) -> None:
        user = _register(service)
        token, _ = create_access_token(user.id, user.id)
        with pytest.raises(NotAuthenticatedError):
            service.authenticate(token)


class TestChangePassword:
    def test_change_password_ends_other_sessions_only(self, service: AuthService) -> None:
        phone = random_phone()
        first = service.register(
            RegisterRequest(phone=phone, password=DEFAULT_PASSWORD, full_name="Owner One"), CLIENT
        ).tokens
        other = service.login(phone, DEFAULT_PASSWORD, CLIENT).tokens
        user, principal = service.authenticate(first.access_token)
        user.must_change_password = True

        service.change_password(principal, DEFAULT_PASSWORD, "Brand-new-pass-2")
        assert user.must_change_password is False
        service.authenticate(first.access_token)  # current session survives
        with pytest.raises(SessionEndedError):
            service.authenticate(other.access_token)
        assert service.login(phone, "Brand-new-pass-2", CLIENT).user.id == user.id

    def test_wrong_current_password(self, service: AuthService) -> None:
        tokens = service.register(
            RegisterRequest(phone=random_phone(), password=DEFAULT_PASSWORD, full_name="Owner One"), CLIENT
        ).tokens
        _, principal = service.authenticate(tokens.access_token)
        with pytest.raises(InvalidCurrentPasswordError):
            service.change_password(principal, "Not-my-pass-1", "Brand-new-pass-2")

    def test_new_password_must_differ_and_follow_policy(self, service: AuthService) -> None:
        tokens = service.register(
            RegisterRequest(phone=random_phone(), password=DEFAULT_PASSWORD, full_name="Owner One"), CLIENT
        ).tokens
        _, principal = service.authenticate(tokens.access_token)
        with pytest.raises(WeakPasswordError):
            service.change_password(principal, DEFAULT_PASSWORD, DEFAULT_PASSWORD)
        with pytest.raises(WeakPasswordError):
            service.change_password(principal, DEFAULT_PASSWORD, "short")
