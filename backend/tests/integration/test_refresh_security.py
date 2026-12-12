"""Module 01.1 refresh-token lifecycle (N-1) against PostgreSQL: rotation, grace window, reuse detection,
forged tokens, legacy tokens, idle expiry and real concurrent refreshes on separate connections."""

import threading
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import Engine, select, text
from sqlalchemy.orm import Session

from app.cli.maintenance import main as maintenance_main
from app.cli.maintenance import revoke_all_sessions
from app.core import refresh_tokens
from app.models.user import AuthSession
from app.services.auth_errors import InvalidRefreshTokenError, SessionEndedError
from app.services.auth_service import AuthService, ClientInfo, IssuedTokens, RevokeReason
from tests.conftest import InMemoryAuditRecorder, SettingsEnv
from tests.factories import DEFAULT_PASSWORD, make_user

pytestmark = pytest.mark.db

CLIENT = ClientInfo(user_agent="pytest", ip_address="198.51.100.7")


@pytest.fixture
def service(db_session: Session, audit: InMemoryAuditRecorder) -> AuthService:
    return AuthService(db_session, audit)


def _signed_in(service: AuthService, db_session: Session) -> IssuedTokens:
    user = make_user(db_session)
    return service.login(user.phone, DEFAULT_PASSWORD, CLIENT).tokens


def _row(db_session: Session, session_id: uuid.UUID) -> AuthSession:
    row = db_session.get(AuthSession, session_id, populate_existing=True)
    assert row is not None
    return row


class TestRotation:
    def test_new_format_and_hashes_kept_for_downgrade(
        self, service: AuthService, db_session: Session
    ) -> None:
        tokens = _signed_in(service, db_session)
        parsed = refresh_tokens.parse(tokens.refresh_token)
        assert parsed is not None
        assert parsed.session_id == tokens.session_id
        assert parsed.generation == 0
        row = _row(db_session, tokens.session_id)
        # S-6: pre-01.1 code looks sessions up by SHA-256 of the presented token; that keeps working.
        assert row.refresh_token_hash == refresh_tokens.sha256_hex(tokens.refresh_token)
        assert row.family_seed is not None
        assert len(row.family_seed) == 32
        assert row.client_type == "web"
        assert row.last_ip_address == "198.51.100.7"

        rotated = service.refresh(tokens.refresh_token, CLIENT)
        row = _row(db_session, tokens.session_id)
        assert row.refresh_generation == 1
        assert row.rotated_at is not None
        assert row.refresh_token_hash == refresh_tokens.sha256_hex(rotated.refresh_token)
        assert row.previous_refresh_token_hash == refresh_tokens.sha256_hex(tokens.refresh_token)

    def test_grace_window_returns_the_same_current_token(
        self, service: AuthService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        tokens = _signed_in(service, db_session)
        first = service.refresh(tokens.refresh_token, CLIENT)
        again = service.refresh(tokens.refresh_token, CLIENT)  # second tab / retried request
        assert again.refresh_token == first.refresh_token
        assert _row(db_session, tokens.session_id).refresh_generation == 1  # no extra rotation
        assert "auth.refresh_token_reuse_detected" not in audit.actions()
        service.authenticate(again.access_token)

    def test_previous_token_after_grace_and_older_tokens_revoke(
        self, service: AuthService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        tokens = _signed_in(service, db_session)
        gen1 = service.refresh(tokens.refresh_token, CLIENT)
        gen2 = service.refresh(gen1.refresh_token, CLIENT)
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(tokens.refresh_token, CLIENT)  # generation 0 is two behind: reuse
        row = _row(db_session, tokens.session_id)
        assert row.revoke_reason == RevokeReason.REFRESH_REUSE
        assert audit.actions().count("auth.refresh_token_reuse_detected") == 1
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(gen2.refresh_token, CLIENT)  # the legitimate holder is signed out too
        with pytest.raises(SessionEndedError):
            service.authenticate(gen2.access_token)

    def test_grace_window_is_configurable_to_zero(
        self, service: AuthService, db_session: Session, settings_env: SettingsEnv
    ) -> None:
        settings_env(refresh_reuse_grace_seconds="0")
        tokens = _signed_in(service, db_session)
        service.refresh(tokens.refresh_token, CLIENT)
        _row(db_session, tokens.session_id).rotated_at = datetime.now(UTC) - timedelta(milliseconds=5)
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(tokens.refresh_token, CLIENT)


class TestForgedTokens:
    def test_invalid_mac_is_rejected_without_revoking(
        self, service: AuthService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        tokens = _signed_in(service, db_session)
        parsed = refresh_tokens.parse(tokens.refresh_token)
        assert parsed is not None
        forged_old = f"v1.{parsed.session_id.hex}.0.{'A' * 43}"
        forged_future = f"v1.{parsed.session_id.hex}.9.{parsed.mac}"
        for forged in (forged_old, forged_future, f"v9.{parsed.session_id.hex}.0.{parsed.mac}"):
            with pytest.raises(InvalidRefreshTokenError):
                service.refresh(forged, CLIENT)
        assert _row(db_session, tokens.session_id).revoked_at is None
        assert "auth.refresh_token_reuse_detected" not in audit.actions()
        service.logout(forged_old)  # forged logout is a no-op
        assert _row(db_session, tokens.session_id).revoked_at is None
        service.refresh(tokens.refresh_token, CLIENT)  # the real token still works


class TestLegacyTokens:
    def _legacy_session(self, db_session: Session) -> tuple[str, uuid.UUID]:
        user = make_user(db_session)
        legacy = "L" * 64  # an opaque pre-01.1 token
        session_id = uuid.uuid4()
        now = datetime.now(UTC)
        db_session.add(
            AuthSession(
                id=session_id,
                user_id=user.id,
                refresh_token_hash=refresh_tokens.sha256_hex(legacy + session_id.hex),
                created_at=now,
                last_used_at=now,
                expires_at=now + timedelta(days=30),
            )
        )
        db_session.flush()
        return legacy + session_id.hex, session_id

    def test_legacy_token_is_converted_once(self, service: AuthService, db_session: Session) -> None:
        legacy, session_id = self._legacy_session(db_session)
        converted = service.refresh(legacy, CLIENT)
        parsed = refresh_tokens.parse(converted.refresh_token)
        assert parsed is not None
        assert parsed.session_id == session_id
        assert _row(db_session, session_id).family_seed is not None
        # S-5: a concurrent request with the same legacy token inside the grace window gets the same token.
        assert service.refresh(legacy, CLIENT).refresh_token == converted.refresh_token
        _row(db_session, session_id).rotated_at = datetime.now(UTC) - timedelta(seconds=30)
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(legacy, CLIENT)
        assert _row(db_session, session_id).revoke_reason == RevokeReason.REFRESH_REUSE


class TestRestoreRunbook:
    def test_revoke_all_sessions_after_restore(self, service: AuthService, db_session: Session) -> None:
        """S-3 / AC-15: after a backup restore every session is ended, so old generations cannot return."""
        tokens = _signed_in(service, db_session)
        assert revoke_all_sessions(db_session, datetime.now(UTC)) >= 1
        with pytest.raises(SessionEndedError):
            service.authenticate(tokens.access_token)
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(tokens.refresh_token, CLIENT)

    def test_cli_requires_confirmation(self) -> None:
        with pytest.raises(SystemExit):
            maintenance_main(["revoke-all-sessions"])


class TestExpiry:
    def test_idle_timeout_ends_the_session(self, service: AuthService, db_session: Session) -> None:
        tokens = _signed_in(service, db_session)
        row = _row(db_session, tokens.session_id)
        row.last_used_at = datetime.now(UTC) - timedelta(days=14, seconds=1)
        with pytest.raises(SessionEndedError):
            service.authenticate(tokens.access_token)
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(tokens.refresh_token, CLIENT)
        assert _row(db_session, tokens.session_id).revoke_reason == RevokeReason.EXPIRED

    def test_activity_keeps_the_session_alive(self, service: AuthService, db_session: Session) -> None:
        tokens = _signed_in(service, db_session)
        row = _row(db_session, tokens.session_id)
        row.last_used_at = datetime.now(UTC) - timedelta(days=13)
        refreshed = service.refresh(tokens.refresh_token, CLIENT)
        last_used = _row(db_session, tokens.session_id).last_used_at
        assert last_used is not None
        assert last_used > datetime.now(UTC) - timedelta(minutes=1)
        service.authenticate(refreshed.access_token)

    def test_absolute_expiry_wins_over_activity(self, service: AuthService, db_session: Session) -> None:
        tokens = _signed_in(service, db_session)
        _row(db_session, tokens.session_id).expires_at = datetime.now(UTC) - timedelta(seconds=1)
        with pytest.raises(InvalidRefreshTokenError):
            service.refresh(tokens.refresh_token, CLIENT)


# ----------------------------------------------------------------------------- real concurrency


@pytest.fixture
def committed_tokens(engine: Engine) -> Iterator[IssuedTokens]:
    """A committed user + session (deleted again afterwards): row locks must be visible across connections."""
    with Session(engine, expire_on_commit=False) as session:
        user = make_user(session)
        session.commit()
        tokens = (
            AuthService(session, InMemoryAuditRecorder()).login(user.phone, DEFAULT_PASSWORD, CLIENT).tokens
        )
        user_id = user.id
    try:
        yield tokens
    finally:
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM auth_sessions WHERE user_id = :u"), {"u": user_id})
            conn.execute(text("DELETE FROM rate_limit_buckets"))
            conn.execute(text("DELETE FROM users WHERE id = :u"), {"u": user_id})


def test_concurrent_refresh_with_the_same_token_is_consistent(
    engine: Engine, committed_tokens: IssuedTokens
) -> None:
    """V-1 regression: two tabs refreshing at once both get the same new token; nothing is revoked."""
    barrier = threading.Barrier(2)
    results: list[str] = []
    errors: list[BaseException] = []

    def worker() -> None:
        try:
            with Session(engine, expire_on_commit=False) as session:
                service = AuthService(session, InMemoryAuditRecorder())
                barrier.wait(timeout=10)
                results.append(service.refresh(committed_tokens.refresh_token, CLIENT).refresh_token)
        except BaseException as exc:
            errors.append(exc)

    threads = [threading.Thread(target=worker) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert errors == []
    assert len(results) == 2
    assert results[0] == results[1]
    with Session(engine) as session:
        row = session.get(AuthSession, committed_tokens.session_id)
        assert row is not None
        assert row.revoked_at is None
        assert row.refresh_generation == 1


def test_forged_token_never_waits_for_the_row_lock(engine: Engine, committed_tokens: IssuedTokens) -> None:
    """SEC-25: the MAC is checked before FOR UPDATE, so a forged token cannot queue on a victim's row."""
    parsed = refresh_tokens.parse(committed_tokens.refresh_token)
    assert parsed is not None
    forged = f"v1.{parsed.session_id.hex}.0.{'B' * 43}"
    with Session(engine) as holder, Session(engine) as attacker:
        holder.execute(select(AuthSession).where(AuthSession.id == parsed.session_id).with_for_update()).one()
        attacker.execute(text("SET lock_timeout = '300ms'"))
        with pytest.raises(InvalidRefreshTokenError):  # not LockNotAvailable
            AuthService(attacker, InMemoryAuditRecorder()).refresh(forged, CLIENT)
        holder.rollback()
