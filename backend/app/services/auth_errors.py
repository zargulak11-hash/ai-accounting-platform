"""Authentication / account errors of Module 01 with stable codes for the frontend."""

from app.core.errors import (
    BusinessValidationError,
    ConflictError,
    NotAuthenticatedError,
    PermissionDeniedError,
    TooManyRequestsError,
)


class InvalidCredentialsError(NotAuthenticatedError):
    code = "INVALID_CREDENTIALS"
    message = "The phone number or password is incorrect."


class AccountLockedError(TooManyRequestsError):
    code = "ACCOUNT_TEMPORARILY_LOCKED"

    def __init__(self, retry_after_seconds: int) -> None:
        minutes = max(1, -(-retry_after_seconds // 60))
        super().__init__(
            f"Too many failed sign-in attempts. Try again in {minutes} minute(s).",
            headers={"Retry-After": str(retry_after_seconds)},
        )


class InvalidRefreshTokenError(NotAuthenticatedError):
    code = "INVALID_REFRESH_TOKEN"
    message = "Your session has ended. Please sign in again."


class SessionEndedError(NotAuthenticatedError):
    code = "SESSION_ENDED"
    message = "Your session has ended. Please sign in again."


class PasswordChangeRequiredError(PermissionDeniedError):
    code = "PASSWORD_CHANGE_REQUIRED"
    message = "Please set a new password before continuing."


class PhoneAlreadyRegisteredError(ConflictError):
    code = "PHONE_ALREADY_REGISTERED"

    def __init__(self) -> None:
        super().__init__(
            "This phone number already has a FINLEDIQ account.",
            details=[{"field": "phone", "message": "This phone number is already registered."}],
        )


class WeakPasswordError(BusinessValidationError):
    code = "WEAK_PASSWORD"

    def __init__(self, reason: str, field: str = "password") -> None:
        super().__init__(reason, details=[{"field": field, "message": reason}])


class InvalidCurrentPasswordError(BusinessValidationError):
    code = "INVALID_CURRENT_PASSWORD"

    def __init__(self) -> None:
        super().__init__(
            "The current password is incorrect.",
            details=[{"field": "current_password", "message": "The current password is incorrect."}],
        )
