"""Security housekeeping for operators (server shell only).

    python -m app.cli.maintenance purge-rate-limits
    python -m app.cli.maintenance revoke-all-sessions --confirm    # after restoring a database backup

* ``purge-rate-limits`` removes expired rate-limit buckets (safe to run from cron).
* ``revoke-all-sessions`` signs every user out. Run it after ANY database restore: restored rows bring back
  older refresh-token generations, which would otherwise be accepted again (runbook item S-3).

Retention of recovery challenges, reset tokens and audit events is a pending decision (N-5 / M-8); audit
events can only be removed through ``audit_purge_before`` by the maintenance role, never when younger than
3 years.
"""

import argparse
from datetime import UTC, datetime

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.database import get_session_factory
from app.core.rate_limit import purge_expired_buckets
from app.models.user import AuthSession

RESTORE_REVOKE_REASON = "restore_revocation"


def revoke_all_sessions(session: Session, now: datetime) -> int:
    result = session.execute(
        update(AuthSession)
        .where(AuthSession.revoked_at.is_(None))
        .values(revoked_at=now, revoke_reason=RESTORE_REVOKE_REASON)
    )
    session.commit()
    return int(getattr(result, "rowcount", 0) or 0)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("command", choices=["purge-rate-limits", "revoke-all-sessions"])
    parser.add_argument("--confirm", action="store_true", help="Required for revoke-all-sessions")
    args = parser.parse_args(argv)
    if args.command == "revoke-all-sessions" and not args.confirm:
        parser.error("revoke-all-sessions signs every user out; add --confirm to proceed.")
    with get_session_factory()() as session:
        now = datetime.now(UTC)
        if args.command == "purge-rate-limits":
            print(f"Removed {purge_expired_buckets(session, now)} expired rate-limit bucket(s).")
        else:
            print(f"Revoked {revoke_all_sessions(session, now)} session(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
