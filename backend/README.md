# FINLEDIQ Mini — Backend

FastAPI · PostgreSQL · SQLAlchemy 2.1 (sync, psycopg 3) · Alembic · Pydantic 2 · pytest · Ruff · mypy (strict)

- Architecture: [../docs/mini/ARCHITECTURE.md](../docs/mini/ARCHITECTURE.md)
- Modules & order: [../docs/mini/MODULES.md](../docs/mini/MODULES.md)
- Module 01 spec: [../docs/mini/modules/module-01-business-account-access/MODULE_SPEC.md](../docs/mini/modules/module-01-business-account-access/MODULE_SPEC.md)
- Frontend API contract: [../docs/api/mini-module-01-business-account-access.md](../docs/api/mini-module-01-business-account-access.md)

## 1. One-time setup

Requirements: Python 3.12+ (tested on 3.14), PostgreSQL 14+ (tested target: 18).

```bash
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"      # Windows; on Linux/macOS: .venv/bin/python
```

Create the database role, the two databases and `backend/.env` with the setup script. Run it in your own
terminal — it asks for the PostgreSQL superuser password with hidden input and never stores or prints it:

```bash
.venv/Scripts/python scripts/setup_local_db.py      # options: --host --port --admin-user (default postgres)
```

The script is idempotent and non-destructive: it creates role `finlediq` (random password), databases
`finlediq` and `finlediq_test` (owner `finlediq`) only if missing, never drops/alters anything, and writes
`.env` (database URLs + random JWT secret) only if it does not exist. `.env` is git-ignored.

Manual alternative (as superuser): `CREATE ROLE finlediq LOGIN PASSWORD '...'; CREATE DATABASE finlediq OWNER
finlediq; CREATE DATABASE finlediq_test OWNER finlediq;` then copy `.env.example` to `.env` and fill it in.

### Windows: Smart App Control

If Windows **Smart App Control** is on, it may block unsigned compiled extensions (error 4551, "An Application
Control policy has blocked this file"). Do not disable it; the project works around it safely:

- **psycopg:** `app/core/driver.py` automatically switches to psycopg's pure-Python driver using the
  `libpq.dll` of the local PostgreSQL installation (`C:\Program Files\PostgreSQL\<ver>\bin`, or set
  `FINLEDIQ_LIBPQ_DIR`). Nothing to configure.
- **mypy:** mypy ≥ 1.19 needs the compiled `librt` runtime. Install the pure-Python mypy 1.18.2 wheel:
  `pip download mypy==1.18.2 --no-deps --only-binary=:all: --platform any -d wheels` then
  `pip install --force-reinstall --no-deps wheels/mypy-1.18.2-py3-none-any.whl`.

## 2. Database migrations

Alembic never chooses a database by itself. Every command that **connects** must name its target with
`-x target=<name>`; the name must equal the database in the matching URL from `.env`:

| Target | URL used |
|---|---|
| `finlediq` | `FINLEDIQ_DATABASE_URL` (development) |
| `finlediq_test` | `FINLEDIQ_TEST_DATABASE_URL` (tests) |

A missing, empty or unknown target, a target that is not the configured database, or two URLs naming the
same database is refused before anything connects (`FAILED: …`, no URL or password is printed).

Online (connects to the named database):

```bash
.venv/Scripts/python -m alembic -x target=finlediq current         # applied revision, development
.venv/Scripts/python -m alembic -x target=finlediq upgrade head    # apply migrations, development
.venv/Scripts/python -m alembic -x target=finlediq_test current    # applied revision, test database
.venv/Scripts/python -m alembic -x target=finlediq_test check      # models vs. schema, test database
```

Offline (never connects, no target needed):

```bash
.venv/Scripts/python -m alembic heads                 # migration head(s)
.venv/Scripts/python -m alembic history               # migration chain
.venv/Scripts/python -m alembic upgrade head --sql    # print the SQL only
```

The test suite drives Alembic in code with its own `_test` URL and needs no target. Never run
`alembic downgrade` against a database with real data (downgrades drop tables).

## 3. Run the API

```bash
.venv/Scripts/python -m uvicorn app.main:create_app --factory --reload
```

Interactive docs: http://127.0.0.1:8000/docs · OpenAPI JSON: http://127.0.0.1:8000/openapi.json

## 4. Quality checks

```bash
.venv/Scripts/python -m ruff check .
.venv/Scripts/python -m ruff format --check .
.venv/Scripts/python -m mypy app tests alembic/env.py
.venv/Scripts/python -m pytest                      # all tests (needs FINLEDIQ_TEST_DATABASE_URL)
.venv/Scripts/python -m pytest -m "not db"          # tests that need no database
```

Database tests rebuild the schema in the `_test` database with the real migrations and roll back every
test; they refuse to run against a database whose name does not end with `_test`.

## 5. Layout

```
app/
  api/            HTTP layer: routers (v1/), dependencies (deps.py: auth, services), presenters
  core/           config, database, errors, security value objects, passwords, tokens, permissions, audit
  models/         SQLAlchemy models (one module per aggregate)
  schemas/        Pydantic request/response contracts
  repositories/   database queries (tenant-scoped; never commit)
  services/       business rules, authorization, transactions, audit events
alembic/versions/ migrations (linear history)
tests/unit/       no-DB tests + service tests (DB)
tests/integration/ HTTP, security, database and migration tests (DB)
```
