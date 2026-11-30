"""PostgreSQL driver selection.

psycopg normally uses its compiled extension from ``psycopg[binary]``. On Windows machines with
**Smart App Control / App Control for Business** enabled, that unsigned extension can be blocked
(WinError 4551). In that case — and only then — fall back to psycopg's pure-Python implementation on top
of the ``libpq.dll`` shipped with the local PostgreSQL installation.

This never weakens or bypasses the security policy: it simply uses a library the policy allows.
On Linux/production the compiled extension loads and this function does nothing.
"""

import glob
import importlib
import logging
import os
import sys

logger = logging.getLogger("finlediq.driver")

_WINDOWS_PG_BIN_GLOB = r"C:\Program Files\PostgreSQL\*\bin\libpq.dll"


def _compiled_driver_available() -> bool:
    try:
        importlib.import_module("psycopg_binary.pq")
    except ImportError:
        return False
    return True


def _windows_libpq_dir() -> str | None:
    explicit = os.environ.get("FINLEDIQ_LIBPQ_DIR")
    if explicit:
        return explicit
    candidates = sorted(glob.glob(_WINDOWS_PG_BIN_GLOB))
    return os.path.dirname(candidates[-1]) if candidates else None


def ensure_postgres_driver() -> None:
    """Select a loadable psycopg implementation. Must run before ``psycopg`` is first imported."""
    if os.environ.get("PSYCOPG_IMPL") or "psycopg" in sys.modules or _compiled_driver_available():
        return
    libpq_dir = _windows_libpq_dir() if sys.platform == "win32" else None
    if libpq_dir:
        os.environ["PATH"] = libpq_dir + os.pathsep + os.environ.get("PATH", "")
    os.environ["PSYCOPG_IMPL"] = "python"
    logger.warning(
        "psycopg compiled extension unavailable (blocked or missing); using pure-Python driver with libpq%s.",
        f" from {libpq_dir}" if libpq_dir else "",
    )
