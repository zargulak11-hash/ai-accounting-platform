"""Audit integration interface.

Services emit ``AuditEvent`` objects through the ``AuditRecorder`` protocol. The current
``LoggingAuditRecorder`` writes one structured log line per event containing the action, entity and the
NAMES of changed fields — values are deliberately not logged, so logs stay free of personal/business data.

A persistent, append-only audit table is an open product decision for FINLEDIQ Mini; when approved it
replaces this recorder without changing any service code.
"""

import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Protocol
from uuid import UUID

logger = logging.getLogger("finlediq.audit")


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


_default_recorder = LoggingAuditRecorder()


def get_audit_recorder() -> AuditRecorder:
    return _default_recorder
