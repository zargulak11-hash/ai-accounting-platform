"""Authentication / account errors of Module 01 and 01.1 with stable codes for the frontend.

Existing Module 01 codes are never renamed (E-04 compatibility); Module 01.1 only adds codes.
"""

from fastapi import status

from app.core.errors import (
    AppError,
    BusinessValidationError,
    ConflictError,
    NotAuthenticatedError,
    NotFoundError,
    PermissionDeniedError,
    TooManyRequestsError,
)

# ----------------------------------------------------------------------------- Module 01.1


class ConflictingCredentialsError(AppError):
    code = "CONFLICTING_CREDENTIALS"
    message = "Send the refresh token either in the cookie or in the request body, not both."


class UnsupportedClientTypeError(AppError):
    code = "UNSUPPORTED_CLIENT_TYPE"
    message = "The X-Client-Type header must be 'web' or 'mobile'."


class FeatureNotAvailableError(NotFoundError):
    code = "FEATURE_NOT_AVAILABLE"
    message = "This feature is not available."


class SessionNotFoundError(NotFoundError):
    code = "SESSION_NOT_FOUND"
    message = "The session was not found."


class RecoveryUnavailableError(AppError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "RECOVERY_UNAVAILABLE"
    message = "Password recovery by SMS is not available yet. Please contact FINLEDIQ support."


class InvalidRecoveryCodeError(AppError):
    code = "INVALID_RECOVERY_CODE"
    message = "The code is incorrect or has expired. Request a new code and try again."


class InvalidResetTokenError(AppError):
    code = "INVALID_RESET_TOKEN"
    message = "This password reset link has expired. Start password recovery again."


# ----------------------------------------------------------------------------- Module 01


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
