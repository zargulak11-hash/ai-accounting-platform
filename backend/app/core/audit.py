"""Audit integration interface.

Services emit ``AuditEvent`` objects through the ``AuditRecorder`` protocol. Two recorders exist:

* ``LoggingAuditRecorder`` — one structured log line per event (action, entity and the NAMES of changed
  fields; values are never logged).
* ``DatabaseAuditRecorder`` (Module 01.1) — one row in the append-only ``audit_events`` table, with field
  names only, the request id and a masked IP address.

The API uses both (``CompositeAuditRecorder``).

Atomicity (Directive 01.1-E): services call ``record()`` BEFORE their ``commit()``. The database recorder
inserts the row inside the caller's open transaction and never commits, so the change and its audit row are
committed together or rolled back together. A failed audit insert propagates: the request fails (500) and
the business change is rolled back with it (fail-closed). Security events on failure paths (failed sign-in,
refresh-token reuse) are recorded and then committed by the service before it raises its error.

While an audit row is pending, ``has_pending_audit(session)`` is true; code that commits on its own (the
rate limiter) refuses to run then, so it can never commit an audit row ahead of its operation.
"""

import logging
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Annotated, Any, Protocol
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy import event as sa_event
from sqlalchemy import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, SessionTransaction

from app.core.client_ip import mask_ip, resolve_client_ip
from app.core.database import get_db
from app.models.security import (
    AUDIT_ACTION_MAX,
    AUDIT_ENTITY_TYPE_MAX,
    REQUEST_ID_MAX,
    AuditEventRecord,
)

logger = logging.getLogger("finlediq.audit")

_PENDING_AUDIT = "finlediq.audit_pending"


def has_pending_audit(session: Session) -> bool:
    """True while an audit row was inserted in the session's current, not yet ended transaction."""
    return bool(session.info.get(_PENDING_AUDIT))


@sa_event.listens_for(Session, "after_transaction_end")
def _clear_pending_audit(session: Session, transaction: SessionTransaction) -> None:
    if transaction.parent is None:  # the session's root transaction committed or rolled back
        session.info.pop(_PENDING_AUDIT, None)


@dataclass(frozen=True, slots=True)
class AuditEvent:
    action: str
    entity_type: str
    entity_id: UUID
    actor_user_id: UUID | None
    business_id: UUID | None
    changes: dict[str, dict[str, Any]] = field(default_factory=dict)
    occurred_at: datetime = field(default_factory=lambda: datetime.now(UTC))


class AuditRecorder(Protocol):
    def record(self, event: AuditEvent) -> None: ...


class LoggingAuditRecorder:
    def record(self, event: AuditEvent) -> None:
        logger.info(
            "audit action=%s entity=%s:%s actor=%s business=%s changed_fields=%s",
            event.action,
            event.entity_type,
            event.entity_id,
            event.actor_user_id,
            event.business_id,
            sorted(event.changes),
        )


class DatabaseAuditRecorder:
    """Inserts into ``audit_events`` with plain INSERT (no RETURNING: the app role has INSERT only).

    The INSERT is sent at once, inside the caller's transaction; it is never committed here.
    """

    def __init__(
        self, session: Session, *, request_id: str | None = None, ip_masked: str | None = None
    ) -> None:
        self._session = session
        self._request_id = request_id[:REQUEST_ID_MAX] if request_id else None
        self._ip_masked = ip_masked

    def record(self, event: AuditEvent) -> None:
        values = {
            "id": uuid.uuid4(),
            "occurred_at": event.occurred_at,
            "action": event.action[:AUDIT_ACTION_MAX],
            "entity_type": event.entity_type[:AUDIT_ENTITY_TYPE_MAX],
            "entity_id": event.entity_id,
            "actor_user_id": event.actor_user_id,
            "business_id": event.business_id,
            "changed_fields": sorted(event.changes),
            "request_id": self._request_id,
            "ip_masked": self._ip_masked,
        }
        try:
            self._session.execute(insert(AuditEventRecord).values(**values))
        except SQLAlchemyError:
            logger.exception("audit write failed action=%s entity=%s", event.action, event.entity_type)
            raise  # fail closed: the caller's transaction (and its change) is rolled back
        self._session.info[_PENDING_AUDIT] = True


class CompositeAuditRecorder:
    def __init__(self, *recorders: AuditRecorder) -> None:
        self._recorders = recorders

    def record(self, event: AuditEvent) -> None:
        for recorder in self._recorders:
            recorder.record(event)


_logging_recorder = LoggingAuditRecorder()


def logging_recorder() -> AuditRecorder:
    return _logging_recorder


def get_audit_recorder(request: Request, session: Annotated[Session, Depends(get_db)]) -> AuditRecorder:
    """FastAPI dependency: log line + persistent row, on the request's own database session."""
    peer = request.client.host if request.client else None
    ip = resolve_client_ip(peer, request.headers.get("x-forwarded-for"))
    database = DatabaseAuditRecorder(
        session, request_id=getattr(request.state, "request_id", None), ip_masked=mask_ip(ip)
    )
    return CompositeAuditRecorder(_logging_recorder, database)
