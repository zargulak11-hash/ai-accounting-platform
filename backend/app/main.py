"""FINLEDIQ Mini API application factory.

Run locally (from backend/, with backend/.env configured):

    uvicorn app.main:create_app --factory --reload

The app is intentionally not created at import time: configuration is validated when the factory runs.
"""

import logging
import re
import uuid
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.errors import register_error_handlers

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


def create_app() -> FastAPI:
    settings: Settings = get_settings()
    logging.basicConfig(level=settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="FINLEDIQ Mini — backend API. Module 01: Business Account & Access.",
    )
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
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
