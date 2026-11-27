"""One-time local PostgreSQL setup for FINLEDIQ Mini (development + test databases).

Run in YOUR OWN terminal (it asks for the PostgreSQL superuser password with hidden input):

    cd backend
    .venv/Scripts/python scripts/setup_local_db.py          # Windows
    .venv/bin/python scripts/setup_local_db.py              # Linux/macOS

What it does — non-destructive and idempotent:
* Connects to PostgreSQL as the superuser you name (default ``postgres``) — password is never stored.
* Creates the login role ``finlediq`` with a freshly generated random password, ONLY if the role does not
  exist. An existing role is never altered: you are asked for its password instead.
* Creates databases ``finlediq`` and ``finlediq_test`` owned by ``finlediq``, ONLY if they do not exist.
  Nothing is ever dropped, altered or emptied.
* Writes ``backend/.env`` from ``.env.example`` (database URLs + a random JWT secret), ONLY if ``.env``
  does not exist yet. ``.env`` is git-ignored. No secret is printed.
* Verifies that ``finlediq`` can connect to both databases.
"""

import argparse
import getpass
import secrets
import sys
from pathlib import Path
from urllib.parse import quote

from app.core.driver import ensure_postgres_driver

ensure_postgres_driver()  # must run before psycopg is imported (Windows Smart App Control fallback)

import psycopg  # noqa: E402
from psycopg import sql  # noqa: E402

APP_ROLE = "finlediq"
DATABASES = ("finlediq", "finlediq_test")
BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"
ENV_EXAMPLE = BACKEND_DIR / ".env.example"


def _say(message: str) -> None:
    print(f"[setup] {message}")


def _admin_connection(host: str, port: int, admin_user: str) -> psycopg.Connection[tuple[object, ...]]:
    password = getpass.getpass(f"PostgreSQL password for superuser '{admin_user}' (hidden): ")
    try:
        return psycopg.connect(
            host=host, port=port, user=admin_user, password=password, dbname="postgres", autocommit=True
        )
    except psycopg.OperationalError as exc:
        _say(f"Could not connect as '{admin_user}': {str(exc).strip().splitlines()[-1]}")
        sys.exit(1)


def _ensure_role(conn: psycopg.Connection[tuple[object, ...]], host: str, port: int) -> str:
    exists = conn.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (APP_ROLE,)).fetchone()
    if exists is None:
        password = secrets.token_urlsafe(24)
        conn.execute(
            sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                sql.Identifier(APP_ROLE), sql.Literal(password)
            )
        )
        _say(f"Created role '{APP_ROLE}' with a generated password (stored only in backend/.env).")
        return password
    _say(f"Role '{APP_ROLE}' already exists — it will NOT be changed.")
    password = getpass.getpass(f"Existing password of role '{APP_ROLE}' (hidden): ")
    _check_login(host, port, password, "postgres")
    return password


def _ensure_databases(conn: psycopg.Connection[tuple[object, ...]]) -> None:
    for name in DATABASES:
        row = conn.execute(
            "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = %s", (name,)
        ).fetchone()
        if row is None:
            conn.execute(
                sql.SQL("CREATE DATABASE {} OWNER {}").format(sql.Identifier(name), sql.Identifier(APP_ROLE))
            )
            _say(f"Created database '{name}' (owner '{APP_ROLE}').")
        elif row[0] != APP_ROLE:
            _say(f"Database '{name}' exists but is owned by '{row[0]}', not '{APP_ROLE}'. Not changed.")
            _say("Fix ownership yourself if migrations/tests fail with permission errors.")
        else:
            _say(f"Database '{name}' already exists (owner '{APP_ROLE}') — not changed.")


def _check_login(host: str, port: int, password: str, dbname: str) -> None:
    try:
        with psycopg.connect(host=host, port=port, user=APP_ROLE, password=password, dbname=dbname) as c:
            c.execute("SELECT 1")
    except psycopg.OperationalError as exc:
        _say(f"'{APP_ROLE}' cannot connect to '{dbname}': {str(exc).strip().splitlines()[-1]}")
        sys.exit(1)


def _write_env(host: str, port: int, password: str) -> None:
    if ENV_FILE.exists():
        _say("backend/.env already exists — NOT overwritten. Check its database URLs manually.")
        return
    base = f"postgresql+psycopg://{APP_ROLE}:{quote(password, safe='')}@{host}:{port}"
    replacements = {
        "FINLEDIQ_DATABASE_URL=": f"FINLEDIQ_DATABASE_URL={base}/finlediq",
        "FINLEDIQ_TEST_DATABASE_URL=": f"FINLEDIQ_TEST_DATABASE_URL={base}/finlediq_test",
        "FINLEDIQ_JWT_SECRET=": f"FINLEDIQ_JWT_SECRET={secrets.token_urlsafe(48)}",
    }

    def render(line: str) -> str:
        return next((value for prefix, value in replacements.items() if line.startswith(prefix)), line)

    lines = [render(line) for line in ENV_EXAMPLE.read_text(encoding="utf-8").splitlines()]
    ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    _say("Wrote backend/.env (git-ignored). Secrets were not printed.")


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--host", default="localhost")
    parser.add_argument("--port", type=int, default=5432)
    parser.add_argument("--admin-user", default="postgres")
    args = parser.parse_args()

    with _admin_connection(args.host, args.port, args.admin_user) as conn:
        password = _ensure_role(conn, args.host, args.port)
        _ensure_databases(conn)
    for name in DATABASES:
        _check_login(args.host, args.port, password, name)
    _say(f"Verified: '{APP_ROLE}' can connect to {', '.join(DATABASES)}.")
    _write_env(args.host, args.port, password)
    _say("Done. Next: tell Claude the database is ready (migrations and tests are run for you).")


if __name__ == "__main__":
    main()
