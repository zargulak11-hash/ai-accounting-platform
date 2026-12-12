"""Shared rate limits stored in PostgreSQL (Module 01.1-D, design N-3).

Fixed-window counters in ``rate_limit_buckets``; one atomic ``INSERT ... ON CONFLICT DO UPDATE`` per hit, so
concurrent requests in different API processes can never both slip under a limit. Subjects (phone numbers,
IPs) are stored only as keyed hashes.

A hit is COMMITTED immediately (its own transaction): a request that later fails or rolls back still counts.
Call ``hit``/``check`` before doing other work in the request's session; ``hit`` refuses to run while an
audit row is pending (see ``app.core.audit``).
"""

import math
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.core.audit import has_pending_audit
from app.core.config import get_settings
from app.core.errors import TooManyRequestsError
from app.core.keys import KeyPurpose, keyed_hash
from app.models.security import RateLimitBucket

_KEY_HASH_CHARS = 40


@dataclass(frozen=True, slots=True)
class RatePolicy:
    name: str
    limit: int
    window_seconds: int


@dataclass(frozen=True, slots=True)
class RateDecision:
    count: int
    limit: int
    retry_after_seconds: int

    @property
    def exceeded(self) -> bool:
        """True once the limit has been reached (the request that reaches it is the last one allowed)."""
        return self.count >= self.limit


class RateLimitedError(TooManyRequestsError):
    code = "RATE_LIMITED"

    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__(
            "Too many requests. Please wait and try again.",
            headers={"Retry-After": str(max(1, retry_after_seconds))},
        )


class Policies:
    """Defaults (N-3, tune with M-4). Login lockout values come from the existing Module 01 settings."""

    @staticmethod
    def login_failures_ip_phone() -> RatePolicy:
        s = get_settings()
        return RatePolicy("login_fail_ipp", s.login_max_failed_attempts, s.login_lockout_minutes * 60)

    LOGIN_FAILURES_PHONE = RatePolicy("login_fail_phone", 20, 3600)  # L-1: ceiling across all IPs
    LOGIN_IP = RatePolicy("login_ip", 100, 900)
    REGISTER_IP = RatePolicy("register_ip", 20, 3600)
    REFRESH_IP = RatePolicy("refresh_ip", 600, 900)
    CSRF_IP = RatePolicy("csrf_ip", 600, 900)
    RECOVERY_REQUEST_IP = RatePolicy("rec_req_ip", 10, 3600)
    RECOVERY_RESEND_PHONE = RatePolicy("rec_resend", 1, 60)
    RECOVERY_DAILY_PHONE = RatePolicy("rec_day", 5, 86400)
    RECOVERY_VERIFY_IP = RatePolicy("rec_verify_ip", 30, 3600)
    RECOVERY_RESET_IP = RatePolicy("rec_reset_ip", 30, 3600)


def bucket_key(policy: RatePolicy, subject: str) -> str:
    return f"{policy.name}:{keyed_hash(KeyPurpose.PHONE_LOOKUP, subject)[:_KEY_HASH_CHARS]}"


_UPSERT = text(
    """
    INSERT INTO rate_limit_buckets (key, window_start, count, expires_at)
    VALUES (:key, :now, 1, :expires)
    ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limit_buckets.expires_at <= :now THEN 1
                     ELSE rate_limit_buckets.count + 1 END,
        window_start = CASE WHEN rate_limit_buckets.expires_at <= :now THEN :now
                            ELSE rate_limit_buckets.window_start END,
        expires_at = CASE WHEN rate_limit_buckets.expires_at <= :now THEN :expires
                          ELSE rate_limit_buckets.expires_at END
    RETURNING count, expires_at
    """
)


def _retry_after(expires_at: datetime, now: datetime) -> int:
    return max(1, math.ceil((expires_at - now).total_seconds()))


class RateLimiter:
    def __init__(self, session: Session) -> None:
        self._session = session

    def hit(self, policy: RatePolicy, subject: str, now: datetime) -> RateDecision:
        """Count one event and commit. Returns the count INCLUDING this event.

        The count is committed at once (it must survive the request's error response), so it must never
        run while an audit row is pending: that commit would persist the audit row ahead of its operation.
        """
        if has_pending_audit(self._session):
            msg = "rate limiter commit refused: an audit event is pending in this transaction"
            raise RuntimeError(msg)
        expires = now + timedelta(seconds=policy.window_seconds)
        row = self._session.execute(
            _UPSERT, {"key": bucket_key(policy, subject), "now": now, "expires": expires}
        ).one()
        self._session.commit()
        count, expires_at = int(row[0]), row[1]
        return RateDecision(
            count=count, limit=policy.limit, retry_after_seconds=_retry_after(expires_at, now)
        )

    def peek(self, policy: RatePolicy, subject: str, now: datetime) -> RateDecision:
        """Current count without counting (0 when the window has expired)."""
        bucket = self._session.scalar(
            select(RateLimitBucket).where(
                RateLimitBucket.key == bucket_key(policy, subject), RateLimitBucket.expires_at > now
            )
        )
        if bucket is None:
            return RateDecision(count=0, limit=policy.limit, retry_after_seconds=0)
        return RateDecision(
            count=bucket.count, limit=policy.limit, retry_after_seconds=_retry_after(bucket.expires_at, now)
        )

    def enforce(self, policy: RatePolicy, subject: str, now: datetime) -> None:
        """Count one request; raise ``RateLimitedError`` (429) when it goes OVER the limit."""
        decision = self.hit(policy, subject, now)
        if decision.count > decision.limit:
            raise RateLimitedError(decision.retry_after_seconds)

    def reset(self, policy: RatePolicy, subject: str) -> None:
        """Remove a bucket (does not commit: part of the caller's transaction)."""
        self._session.execute(
            delete(RateLimitBucket).where(RateLimitBucket.key == bucket_key(policy, subject))
        )


def purge_expired_buckets(session: Session, now: datetime) -> int:
    result = session.execute(delete(RateLimitBucket).where(RateLimitBucket.expires_at <= now))
    session.commit()
    return int(getattr(result, "rowcount", 0) or 0)
