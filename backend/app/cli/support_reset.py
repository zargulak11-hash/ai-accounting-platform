"""Support-assisted password recovery (Directive §20). Server shell only — there is no admin web surface.

    python -m app.cli.support_reset --phone "+992 90 123 45 67" --case-ref SUP-2026-0042

Use only after the support procedure has verified the caller's identity (that procedure is a pending PO
decision). Prints a one-time temporary password exactly once; the user must change it at next sign-in, and
every session of the account is ended. The action is audited with the case reference hidden.
"""

import argparse
import sys

from app.core.audit import CompositeAuditRecorder, DatabaseAuditRecorder, logging_recorder
from app.core.database import get_session_factory
from app.core.sms import get_sms_sender
from app.services.recovery_service import RecoveryService


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--phone", required=True, help="Account phone number")
    parser.add_argument("--case-ref", required=True, help="Support case reference (required)")
    args = parser.parse_args(argv)

    with get_session_factory()() as session:
        audit = CompositeAuditRecorder(logging_recorder(), DatabaseAuditRecorder(session, request_id="cli"))
        service = RecoveryService(session, audit, get_sms_sender())
        try:
            temporary = service.support_reset(args.phone, args.case_ref)
        except (LookupError, ValueError) as exc:
            print(f"Not changed: {exc}", file=sys.stderr)
            return 1
    print("Temporary password (give it to the verified account holder once):")
    print(temporary)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
