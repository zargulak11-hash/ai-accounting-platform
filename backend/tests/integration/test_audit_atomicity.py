"""Audit atomicity (Directive 01.1-E): an audit row and its business change commit or roll back together.

These tests use the REAL ``DatabaseAuditRecorder``. API tests use a ``get_db`` override that rolls the
session back on error, exactly like the production dependency, so a failed request really is rolled back.
"""

import uuid
from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import AuditEvent, DatabaseAuditRecorder, has_pending_audit
from app.core.database import get_db
from app.core.rate_limit import Policies, RateLimiter
from app.models.security import AuditEventRecord
from app.models.user import AuthSession, User
from app.schemas.auth import UpdateMeRequest
from app.services.account_service import AccountService
from app.services.auth_service import RevokeReason
from tests.factories import make_user, principal_for, register

pytestmark = pytest.mark.db


def _audit_count(session: Session, action: str, entity_id: uuid.UUID) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(AuditEventRecord)
            .where(AuditEventRecord.action == action, AuditEventRecord.entity_id == entity_id)
        )
        or 0
    )


def _event(entity_id: uuid.UUID) -> AuditEvent:
    return AuditEvent(
        action="test.event", entity_type="test", entity_id=entity_id, actor_user_id=None, business_id=None
    )


@pytest.fixture
def audited_client(db_session: Session) -> Iterator[TestClient]:
    """Real audit recorder; ``get_db`` rolls back on error like ``app.core.database.get_db``."""
    from app.main import create_app  # noqa: PLC0415 - import after test configuration is applied

    def _db() -> Iterator[Session]:
        try:
            yield db_session
        except Exception:
            db_session.rollback()
            raise

    app = create_app()
    app.dependency_overrides[get_db] = _db
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client


def _reject_audit_inserts(db_session: Session) -> None:
    """Make every INSERT into audit_events fail with a real database error. The DDL lives in the test's
    outer transaction (always rolled back), so it never reaches the shared schema."""
    db_session.execute(
        text(
            "CREATE FUNCTION test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS "
            "$$ BEGIN RAISE EXCEPTION 'audit insert rejected by test'; END $$"
        )
    )
    db_session.execute(
        text(
            "CREATE TRIGGER test_reject_audit BEFORE INSERT ON audit_events "
            "FOR EACH ROW EXECUTE FUNCTION test_reject_audit()"
        )
    )
    db_session.commit()  # releases the test savepoint; the trigger stays until the outer rollback


class TestSameTransaction:
    def test_recorder_does_not_commit(self, db_session: Session) -> None:
        entity = uuid.uuid4()
        DatabaseAuditRecorder(db_session).record(_event(entity))
        assert has_pending_audit(db_session)
        db_session.rollback()
        assert not has_pending_audit(db_session)
        assert _audit_count(db_session, "test.event", entity) == 0

    def test_commit_persists_and_clears_the_pending_mark(self, db_session: Session) -> None:
        entity = uuid.uuid4()
        DatabaseAuditRecorder(db_session).record(_event(entity))
        db_session.commit()
        assert not has_pending_audit(db_session)
        assert _audit_count(db_session, "test.event", entity) == 1

    def test_business_rollback_leaves_no_audit_event(self, db_session: Session) -> None:
        """The change fails when it is flushed at commit time: change AND audit row are both gone."""
        user = make_user(db_session, full_name="Before Name")
        db_session.commit()
        # A second user with the same phone: its INSERT violates the unique constraint at commit.
        db_session.add(User(id=uuid.uuid4(), phone=user.phone, full_name="Clash", password_hash="x"))
        service = AccountService(db_session, DatabaseAuditRecorder(db_session))

        with pytest.raises(IntegrityError):
            service.update_profile(principal_for(user), UpdateMeRequest(full_name="After Name"))

        assert not has_pending_audit(db_session)
        assert _audit_count(db_session, "user.profile_updated", user.id) == 0
        reloaded = db_session.get(User, user.id, populate_existing=True)
        assert reloaded is not None
        assert reloaded.full_name == "Before Name"

    def test_rate_limiter_refuses_to_commit_a_pending_audit_event(self, db_session: Session) -> None:
        entity = uuid.uuid4()
        DatabaseAuditRecorder(db_session).record(_event(entity))
        with pytest.raises(RuntimeError, match="audit event is pending"):
            RateLimiter(db_session).hit(Policies.LOGIN_IP, "198.51.100.9", datetime.now(UTC))
        db_session.rollback()
        assert _audit_count(db_session, "test.event", entity) == 0


class TestAuditFailureRollsBackTheChange:
    def test_failed_audit_insert_returns_500_and_keeps_the_old_value(
        self, audited_client: TestClient, db_session: Session
    ) -> None:
        owner = register(audited_client)  # full_name "Test Owner"
        _reject_audit_inserts(db_session)

        response = audited_client.patch("/api/v1/me", json={"full_name": "After Name"}, headers=owner.headers)

        assert response.status_code == 500
        assert response.json()["error"]["code"] == "INTERNAL_ERROR"
        assert not has_pending_audit(db_session)
        reloaded = db_session.get(User, uuid.UUID(owner.id), populate_existing=True)
        assert reloaded is not None
        assert reloaded.full_name == "Test Owner"

    def test_failed_audit_insert_rolls_back_a_service_change(self, db_session: Session) -> None:
        user = make_user(db_session, full_name="Before Name")
        db_session.commit()
        _reject_audit_inserts(db_session)
        service = AccountService(db_session, DatabaseAuditRecorder(db_session))

        with pytest.raises(DBAPIError, match="audit insert rejected by test"):
            service.update_profile(principal_for(user), UpdateMeRequest(full_name="After Name"))
        db_session.rollback()  # what get_db does on any error

        reloaded = db_session.get(User, user.id, populate_existing=True)
        assert reloaded is not None
        assert reloaded.full_name == "Before Name"


class TestSecurityEventsPersistOnErrors:
    def test_failed_login_audit_event_persists(self, audited_client: TestClient, db_session: Session) -> None:
        owner = register(audited_client)
        response = audited_client.post(
            "/api/v1/auth/login", json={"phone": owner.phone, "password": "Wrong-pass-1"}
        )
        assert response.status_code == 401
        db_session.rollback()  # whatever was still open is gone; committed rows stay
        assert _audit_count(db_session, "auth.login_failed", uuid.UUID(owner.id)) == 1

    def test_refresh_token_reuse_audit_event_persists(
        self, audited_client: TestClient, db_session: Session
    ) -> None:
        owner = register(audited_client)
        gen0 = owner.refresh_token
        gen1 = audited_client.post("/api/v1/auth/refresh", json={"refresh_token": gen0})
        assert gen1.status_code == 200, gen1.text
        gen2 = audited_client.post(
            "/api/v1/auth/refresh", json={"refresh_token": gen1.json()["refresh_token"]}
        )
        assert gen2.status_code == 200, gen2.text

        reused = audited_client.post("/api/v1/auth/refresh", json={"refresh_token": gen0})

        assert reused.status_code == 401
        db_session.rollback()
        auth_session = db_session.scalar(
            select(AuthSession).where(AuthSession.user_id == uuid.UUID(owner.id))
        )
        assert auth_session is not None
        assert auth_session.revoke_reason == RevokeReason.REFRESH_REUSE
        assert _audit_count(db_session, "auth.refresh_token_reuse_detected", auth_session.id) == 1
