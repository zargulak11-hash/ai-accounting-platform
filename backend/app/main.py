"""FINLEDIQ Mini API application factory.

Run locally (from backend/, with backend/.env configured):

    uvicorn app.main:create_app --factory --reload

The app is intentionally not created at import time: configuration is validated when the factory runs.
"""

import logging
import re
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth_transport import CLIENT_TYPE_HEADER
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.csrf import CSRF_HEADER
from app.core.database import get_engine
from app.core.db_privileges import application_role_problems
from app.core.errors import register_error_handlers

logger = logging.getLogger("finlediq.app")
REQUEST_ID_HEADER = "X-Request-ID"
_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9\-]{1,64}$")


def _request_id_middleware(app: FastAPI) -> None:
    @app.middleware("http")
    async def add_request_id(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        incoming = request.headers.get(REQUEST_ID_HEADER, "")
        request_id = incoming if _SAFE_REQUEST_ID.fullmatch(incoming) else uuid.uuid4().hex
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers[REQUEST_ID_HEADER] = request_id
        return response


CORS_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]
CORS_HEADERS = ["Authorization", "Content-Type", CSRF_HEADER, CLIENT_TYPE_HEADER, REQUEST_ID_HEADER]


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    verify_database_role()
    yield


def verify_database_role() -> None:
    """Deployed: refuse to start when the login or current database role is unsafe for the audit log
    (``app.core.db_privileges``: own rights and direct/indirect role memberships). Elsewhere: log only."""
    settings = get_settings()
    with get_engine().connect() as connection:
        problems = application_role_problems(connection)
    if not problems:
        return
    if settings.is_deployed:
        msg = "Unsafe database role for the API: " + "; ".join(problems) + "."
        raise RuntimeError(msg)
    logger.warning("Database role check (ignored outside staging/production): %s", "; ".join(problems))


def create_app() -> FastAPI:
    settings: Settings = get_settings()
    logging.basicConfig(level=settings.log_level)

    docs = settings.api_docs_enabled
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="FINLEDIQ Mini — backend API. Module 01 (Business Account & Access), Module 01.1 "
        "(account security: sessions, refresh cookie, recovery), Module 02 (Products & Barcodes).",
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
        lifespan=_lifespan if settings.is_deployed else None,
    )
    if settings.cors_origins:
        # Exact origins only (validated in Settings; "*" is refused because credentials are allowed).
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=CORS_METHODS,
            allow_headers=CORS_HEADERS,
            # Retry-After lets a cross-origin frontend show the sign-in lockout time (429).
            expose_headers=[REQUEST_ID_HEADER, "Location", "Retry-After"],
        )
    _request_id_middleware(app)
    register_error_handlers(app)
    app.include_router(api_router)

    @app.get("/health", tags=["System"], summary="Liveness check")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app
