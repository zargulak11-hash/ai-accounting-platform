"""Shared API schemas: error envelope and pagination (docs/mini/ARCHITECTURE.md section 7)."""

from typing import Any

from pydantic import BaseModel, Field


class ErrorDetail(BaseModel):
    field: str = Field(examples=["email"])
    message: str = Field(examples=["Enter a valid email address."])


class ErrorBody(BaseModel):
    code: str = Field(examples=["VALIDATION_ERROR"])
    message: str = Field(examples=["Some information is missing or invalid."])
    details: list[ErrorDetail] = Field(default_factory=list)
    request_id: str | None = Field(default=None, examples=["b2f3c0de9a8b4c1e"])


class ErrorResponse(BaseModel):
    error: ErrorBody


def error_responses(*codes: int) -> dict[int | str, dict[str, Any]]:
    """OpenAPI `responses=` helper documenting the standard error envelope for the given status codes."""
    descriptions = {
        400: "Malformed request (e.g. invalid JSON).",
        401: "Not authenticated.",
        403: "Authenticated, but the user's role does not allow this action.",
        404: "Company not found, or the user is not a member of it.",
        409: "Conflict with the current state (duplicate, deactivated company, stale version).",
        422: "Validation failed; see `details` for field-level messages.",
        429: "Too many attempts; see the `Retry-After` header.",
        503: "The feature is temporarily unavailable (e.g. no SMS provider configured).",
    }
    return {code: {"model": ErrorResponse, "description": descriptions[code]} for code in codes}
