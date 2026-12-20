"""Password recovery (Module 01.1-C, Directive §20): SMS one-time code and support-assisted reset.

Flow: request code → verify code (returns a single-use reset token) → reset password.

Account-enumeration protection: for every well-formed request the same work is done (a challenge row is
written and audited) whether or not the number has an account; the SMS is sent only for an active account
and only AFTER the response (FastAPI background task). Every response is identical for known and unknown
numbers. Rate limits are keyed by IP and by phone number, never by account.

Codes are 6 digits, stored as HMAC-SHA-256 under a server key, valid 10 minutes, at most 5 attempts, and a new
request invalidates older codes. Codes and reset tokens are never logged or audited.
"""

import hashlib
import hmac
import secrets
import string
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder
from app.core.keys import KeyPurpose, keyed_hash, purpose_key
from app.core.passwords import hash_password, password_problem
from app.core.rate_limit import Policies, RateLimiter
from app.core.refresh_tokens import sha256_hex
from app.core.sms import SmsMessage, SmsSender
from app.models.security import PasswordRecoveryChallenge, PasswordResetToken
from app.models.user import IP_ADDRESS_MAX, User
from app.repositories.user_repository import AuthSessionRepository, UserRepository
from app.services.auth_errors import (
    InvalidRecoveryCodeError,
    InvalidResetTokenError,
    RecoveryUnavailableError,
)
from app.services.auth_service import (
    UNKNOWN_IP,
    ClientInfo,
    RevokeReason,
    ensure_password_allowed,
    login_subject,
)
from app.services.common import commit, record

CODE_DIGITS = 6
CODE_TTL = timedelta(minutes=10)
MAX_CODE_ATTEMPTS = 5
RESET_TOKEN_TTL = timedelta(minutes=10)
RESEND_AFTER_SECONDS = Policies.RECOVERY_RESEND_PHONE.window_seconds
TEMPORARY_PASSWORD_LENGTH = 12

_SMS_TEXT = {
    "tg": "FINLEDIQ: рамзи барқарорсозӣ {code}. 10 дақиқа эътибор дорад. Онро ба касе нагӯед.",  # noqa: RUF001
    "ru": "FINLEDIQ: код восстановления {code}. Действует 10 минут. Никому его не сообщайте.",  # noqa: RUF001
    "en": "FINLEDIQ: your recovery code is {code}. Valid for 10 minutes. Do not share it.",
}


@dataclass(frozen=True, slots=True)
class RecoveryRequested:
    resend_after_seconds: int
    outgoing: SmsMessage | None  # sent by the API layer after the response; None for unknown numbers


@dataclass(frozen=True, slots=True)
class ResetTokenIssued:
    reset_token: str
    expires_in: int


def _now() -> datetime:
    return datetime.now(UTC)


def _code_hash(challenge_id: uuid.UUID, code: str) -> str:
    message = f"{challenge_id.hex}|{code}".encode()
    return hmac.new(purpose_key(KeyPurpose.RECOVERY_CODE), message, hashlib.sha256).hexdigest()


def _phone_hash(subject: str) -> str:
    return keyed_hash(KeyPurpose.PHONE_LOOKUP, "recovery|" + subject)


def new_temporary_password() -> str:
    alphabet = string.ascii_letters + string.digits
    while True:
        candidate = "".join(secrets.choice(alphabet) for _ in range(TEMPORARY_PASSWORD_LENGTH))
        if password_problem(candidate) is None and any(c.isdigit() for c in candidate):
            return candidate


class RecoveryService:
    def __init__(self, session: Session, audit: AuditRecorder, sms: SmsSender) -> None:
        self._session = session
        self._users = UserRepository(session)
        self._sessions = AuthSessionRepository(session)
        self._limiter = RateLimiter(session)
        self._audit = audit
        self._sms = sms

    # ================================================================= SMS recovery

    def request_code(self, raw_phone: str, client: ClientInfo) -> RecoveryRequested:
        now = _now()
        self._limiter.enforce(Policies.RECOVERY_REQUEST_IP, client.ip_address or UNKNOWN_IP, now)
        if not self._sms.available:
            raise RecoveryUnavailableError()
        subject = login_subject(raw_phone)
        self._limiter.enforce(Policies.RECOVERY_RESEND_PHONE, subject, now)
        self._limiter.enforce(Policies.RECOVERY_DAILY_PHONE, subject, now)

        phone_hash = _phone_hash(subject)
        user = self._users.get_by_phone(subject)
        recipient = user if user is not None and user.is_active else None
        self._session.execute(
            update(PasswordRecoveryChallenge)
            .where(
                PasswordRecoveryChallenge.phone_hash == phone_hash,
                PasswordRecoveryChallenge.consumed_at.is_(None),
            )
            .values(consumed_at=now)
        )
        challenge_id = uuid.uuid4()
        code = f"{secrets.randbelow(10**CODE_DIGITS):0{CODE_DIGITS}d}"
        self._session.add(
            PasswordRecoveryChallenge(
                id=challenge_id,
                user_id=recipient.id if recipient is not None else None,
                phone_hash=phone_hash,
                code_hash=_code_hash(challenge_id, code),
                expires_at=now + CODE_TTL,
                created_ip=(client.ip_address or "")[:IP_ADDRESS_MAX] or None,
                created_at=now,
            )
        )
        record(
            self._audit,
            "auth.password_recovery_requested",
            entity_type="password_recovery_challenge",
            entity_id=challenge_id,
            actor_user_id=None,
        )
        commit(self._session)
        outgoing = None
        if recipient is not None:
            text = _SMS_TEXT.get(recipient.preferred_language, _SMS_TEXT["en"]).format(code=code)
            outgoing = SmsMessage(phone=recipient.phone, body=text)
        return RecoveryRequested(resend_after_seconds=RESEND_AFTER_SECONDS, outgoing=outgoing)

    def verify_code(self, raw_phone: str, code: str, client: ClientInfo) -> ResetTokenIssued:
        now = _now()
        self._limiter.enforce(Policies.RECOVERY_VERIFY_IP, client.ip_address or UNKNOWN_IP, now)
        challenge = self._session.scalar(
            select(PasswordRecoveryChallenge)
            .where(
                PasswordRecoveryChallenge.phone_hash == _phone_hash(login_subject(raw_phone)),
                PasswordRecoveryChallenge.consumed_at.is_(None),
                PasswordRecoveryChallenge.expires_at > now,
            )
            .order_by(PasswordRecoveryChallenge.created_at.desc())
            .limit(1)
            .with_for_update()
        )
        if challenge is None:
            raise InvalidRecoveryCodeError()
        challenge.attempts += 1
        user = self._users.get(challenge.user_id) if challenge.user_id is not None else None
        correct = hmac.compare_digest(_code_hash(challenge.id, code), challenge.code_hash)
        if not correct or user is None or not user.is_active:
            if challenge.attempts >= MAX_CODE_ATTEMPTS:
                challenge.consumed_at = now
            commit(self._session)
            raise InvalidRecoveryCodeError()

        challenge.consumed_at = now
        reset_token = secrets.token_urlsafe(32)
        self._session.add(
            PasswordResetToken(
                id=uuid.uuid4(),
                user_id=user.id,
                token_hash=sha256_hex(reset_token),
                expires_at=now + RESET_TOKEN_TTL,
                created_at=now,
            )
        )
        record(
            self._audit,
            "auth.password_recovery_verified",
            entity_type="user",
            entity_id=user.id,
            actor_user_id=None,
        )
        commit(self._session)
        return ResetTokenIssued(reset_token=reset_token, expires_in=int(RESET_TOKEN_TTL.total_seconds()))

    def reset_password(self, reset_token: str, new_password: str, client: ClientInfo) -> None:
        now = _now()
        ip = client.ip_address or UNKNOWN_IP
        self._limiter.enforce(Policies.RECOVERY_RESET_IP, ip, now)
        row = self._session.scalar(
            select(PasswordResetToken)
            .where(PasswordResetToken.token_hash == sha256_hex(reset_token))
            .with_for_update()
        )
        if row is None or row.consumed_at is not None or row.expires_at <= now:
            raise InvalidResetTokenError()
        user = self._users.get(row.user_id)
        if user is None or not user.is_active:
            raise InvalidResetTokenError()
        ensure_password_allowed(new_password, user.phone, field="new_password")

        row.consumed_at = now
        self._session.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user.id, PasswordResetToken.consumed_at.is_(None))
            .values(consumed_at=now)
        )
        self._set_password(user, new_password, now, must_change=False, reason=RevokeReason.PASSWORD_RESET)
        self._limiter.reset(Policies.login_failures_ip_phone(), f"{ip}|{user.phone}")
        record(
            self._audit,
            "user.password_reset_by_recovery",
            entity_type="user",
            entity_id=user.id,
            actor_user_id=user.id,
            changes={"password": {"old": "***", "new": "***"}},
        )
        commit(self._session)

    # ================================================================= support-assisted recovery

    def support_reset(self, phone: str, case_reference: str) -> str:
        """Server-shell only (``python -m app.cli.support_reset``). Returns a one-time temporary password; the
        user must change it at next sign-in and every session is ended."""
        user = self._users.get_by_phone(login_subject(phone))
        if user is None:
            msg = "No account with this phone number."
            raise LookupError(msg)
        if not case_reference.strip():
            msg = "A support case reference is required."
            raise ValueError(msg)
        temporary = new_temporary_password()
        self._set_password(user, temporary, _now(), must_change=True, reason=RevokeReason.SUPPORT_RESET)
        record(
            self._audit,
            "user.password_reset_by_support",
            entity_type="user",
            entity_id=user.id,
            actor_user_id=None,
            changes={"password": {"old": "***", "new": "***"}, "case_reference": {"old": None, "new": "***"}},
        )
        commit(self._session)
        return temporary

    # ================================================================= internals

    def _set_password(
        self, user: User, password: str, now: datetime, *, must_change: bool, reason: str
    ) -> None:
        user.password_hash = hash_password(password)
        user.password_changed_at = now
        user.must_change_password = must_change
        user.failed_login_attempts = 0
        user.locked_until = None
        self._sessions.revoke_all_for_user(user.id, now=now, reason=reason)
        self._limiter.reset(Policies.LOGIN_FAILURES_PHONE, user.phone)
