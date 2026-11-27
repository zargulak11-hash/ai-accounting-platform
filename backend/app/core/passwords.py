"""Password hashing (Argon2id via argon2-cffi) and password policy."""

from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128


@lru_cache
def _hasher() -> PasswordHasher:
    return PasswordHasher()  # library defaults: Argon2id, RFC 9106 low-memory profile


def hash_password(password: str) -> str:
    return _hasher().hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher().verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    return _hasher().check_needs_rehash(password_hash)


@lru_cache
def dummy_hash() -> str:
    """Hash used to spend equal time when the phone number is unknown (prevents timing enumeration)."""
    return hash_password("finlediq-dummy-password")


def password_problem(password: str, phone: str | None = None) -> str | None:
    """Return a user-friendly reason why ``password`` is not acceptable, or None if it is fine."""
    if len(password) < PASSWORD_MIN_LENGTH:
        return f"The password must be at least {PASSWORD_MIN_LENGTH} characters."
    if len(password) > PASSWORD_MAX_LENGTH:
        return f"The password must be at most {PASSWORD_MAX_LENGTH} characters."
    if password.strip() != password or not password.strip():
        return "The password must not start or end with spaces."
    if len(set(password)) < 3:  # noqa: PLR2004 - "aaaaaaaa", "12121212"
        return "The password is too simple."
    if phone is not None and "".join(ch for ch in phone if ch.isdigit()).endswith(password):
        return "The password must not be your phone number."
    return None
