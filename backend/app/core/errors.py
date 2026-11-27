"""Application errors and the standard error envelope (see docs/mini/ARCHITECTURE.md section 7).

Services raise ``AppError`` subclasses with stable ``code`` values and user-friendly messages.
Global handlers convert every error to:

    {"error": {"code": "...", "message": "...", "details": [...], "request_id": "..."}}

Internal details (SQL, stack traces) are logged server-side and never returned to clients.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("finlediq.errors")


class AppError(Exception):
    status_code: int = status.HTTP_400_BAD_REQUEST
    code: str = "BAD_REQUEST"
    message: str = "The request could not be processed."

    def __init__(
        self,
        message: str | None = None,
        details: list[dict[str, Any]] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.message = message or self.message
        self.details = details or []
        self.headers = headers
        super().__init__(self.message)


class NotAuthenticatedError(AppError):
    status_code = status.HTTP_401_UNAUTHORIZED
    code = "NOT_AUTHENTICATED"
    message = "Please sign in to continue."

    def __init__(self, message: str | None = None) -> None:
        super().__init__(message, headers={"WWW-Authenticate": "Bearer"})


class TokenExpiredError(NotAuthenticatedError):
    code = "TOKEN_EXPIRED"
    message = "Your session has expired. Refresh the access token or sign in again."


class TooManyRequestsError(AppError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    code = "TOO_MANY_REQUESTS"
    message = "Too many attempts. Please wait and try again."


class PermissionDeniedError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "PERMISSION_DENIED"
    message = "You do not have permission to perform this action."


class NotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "NOT_FOUND"
    message = "The requested item was not found."


class ConflictError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "CONFLICT"
    message = "The request conflicts with the current state of the data."


class BusinessValidationError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT
    code = "VALIDATION_ERROR"
    message = "Some information is missing or invalid."


def _request_id(request: Request) -> str | None:
    return getattr(request.state, "request_id", None)


def error_body(
    code: str, message: str, request: Request, details: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    return {
        "error": {
            "code": code,
            "message": message,
            "details": details or [],
            "request_id": _request_id(request),
        }
    }


def _field_path(loc: tuple[int | str, ...]) -> str:
    # Drop the location prefix ("body", "query", "path") so the frontend gets plain field names.
    parts = (
        [str(p) for p in loc[1:]]
        if loc and loc[0] in {"body", "query", "path", "header"}
        else list(map(str, loc))
    )
    return ".".join(parts) or "request"


def _friendly_message(err: dict[str, Any]) -> str:
    err_type = str(err.get("type", ""))
    ctx = err.get("ctx") or {}
    if err_type == "missing" or (err_type.endswith("_type") and err.get("input", "") is None):
        return "This field is required."
    if err_type == "extra_forbidden":
        return "This field is not allowed or cannot be changed here."
    if err_type == "string_too_long":
        return f"Must be at most {ctx.get('max_length')} characters."
    if err_type == "uuid_parsing":
        return "Must be a valid identifier (UUID)."
    message = str(err.get("msg", "Invalid value."))
    # Pydantic prefixes custom validator messages with "Value error, ".
    message = message.removeprefix("Value error, ")
    if message.startswith("value is not a valid email address"):
        return "Enter a valid email address, for example info@example.com."
    return message


async def _app_error_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, AppError):  # pragma: no cover - registration guarantees the type
        raise TypeError(type(exc))
    return JSONResponse(
        status_code=exc.status_code,
        content=error_body(exc.code, exc.message, request, exc.details),
        headers=exc.headers,
    )


async def _validation_error_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):  # pragma: no cover
        raise TypeError(type(exc))
    errors = exc.errors()
    if any(e.get("type") == "json_invalid" for e in errors):
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content=error_body("MALFORMED_REQUEST", "The request body is not valid JSON.", request),
        )
    details = [
        {"field": _field_path(tuple(e.get("loc", ()))), "message": _friendly_message(e)} for e in errors
    ]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content=error_body("VALIDATION_ERROR", "Some information is missing or invalid.", request, details),
    )


_HTTP_CODES = {
    400: "BAD_REQUEST",
    401: "NOT_AUTHENTICATED",
    403: "PERMISSION_DENIED",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    429: "TOO_MANY_REQUESTS",
}


async def _http_error_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, StarletteHTTPException):  # pragma: no cover
        raise TypeError(type(exc))
    code = _HTTP_CODES.get(exc.status_code, "HTTP_ERROR")
    message = exc.detail if isinstance(exc.detail, str) else "The request could not be processed."
    if exc.status_code == status.HTTP_404_NOT_FOUND:
        message = "The requested item was not found."
    return JSONResponse(
        status_code=exc.status_code,
        content=error_body(code, message, request),
        headers=getattr(exc, "headers", None),
    )


async def _unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    request_id = _request_id(request)
    logger.exception("Unhandled error (request_id=%s)", request_id, exc_info=exc)
    # Starlette runs this handler outside the request-id middleware, so the header is added here.
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content=error_body(
            "INTERNAL_ERROR",
            "Something went wrong on our side. Please try again; if it continues, contact support "
            "with the request ID.",
            request,
        ),
        headers={"X-Request-ID": request_id} if request_id else None,
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error_handler)
    app.add_exception_handler(RequestValidationError, _validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, _http_error_handler)
    app.add_exception_handler(Exception, _unhandled_error_handler)
