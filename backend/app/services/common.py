"""Small helpers shared by services: transactional commit with error mapping, change diffs, audit."""

import uuid
from collections.abc import Callable, Mapping
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.core.audit import AuditEvent, AuditRecorder
from app.core.errors import AppError
from app.services.business_errors import VersionConflictError

ConstraintErrorMap = Mapping[str, Callable[[], AppError]]


def _write(
    session: Session, operation: Callable[[], None], constraint_errors: ConstraintErrorMap | None
) -> None:
    """Run a flush/commit; translate known constraint violations and optimistic-lock failures.

    Unique checks done before writing can be won by a concurrent request; the database constraint is the
    final guard, and its violation must surface as the same business error (e.g. 409), never as a 500.
    """
    try:
        operation()
    except IntegrityError as exc:
        session.rollback()
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
        if isinstance(constraint, str) and constraint_errors and constraint in constraint_errors:
            raise constraint_errors[constraint]() from None
        raise
    except StaleDataError:
        session.rollback()
        raise VersionConflictError() from None


def flush(session: Session, constraint_errors: ConstraintErrorMap | None = None) -> None:
    """Flush pending inserts (e.g. a parent row before its children) with constraint-error mapping."""
    _write(session, session.flush, constraint_errors)


def commit(session: Session, constraint_errors: ConstraintErrorMap | None = None) -> None:
    """Commit the transaction with constraint-error mapping."""
    _write(session, session.commit, constraint_errors)


def apply_changes(target: object, changes: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    """Set changed attributes on ``target``; return an audit diff of values that actually changed."""
    diff: dict[str, dict[str, Any]] = {}
    for field_name, new_value in changes.items():
        old_value = getattr(target, field_name)
        if old_value != new_value:
            diff[field_name] = {"old": old_value, "new": new_value}
            setattr(target, field_name, new_value)
    return diff


def check_version(current: int, expected: int | None) -> None:
    if expected is not None and expected != current:
        raise VersionConflictError()


def record(
    audit: AuditRecorder,
    action: str,
    *,
    entity_type: str,
    entity_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    business_id: uuid.UUID | None = None,
    changes: dict[str, dict[str, Any]] | None = None,
) -> None:
    audit.record(
        AuditEvent(
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            actor_user_id=actor_user_id,
            business_id=business_id,
            changes=changes or {},
        )
    )
