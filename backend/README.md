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

## 4a. Module 01.1 — account security operations

API contract: [../docs/api/mini-module-01-1-account-security.md](../docs/api/mini-module-01-1-account-security.md).
New settings are listed in `.env.example` (refresh-token secret, cookie mode, session lifetimes, staff accounts,
SMS provider, trusted proxies).

```bash
python -m app.cli.support_reset --phone "+992..." --case-ref SUP-...   # support-assisted password reset
python -m app.cli.maintenance purge-rate-limits                        # remove expired rate-limit buckets
python -m app.cli.maintenance revoke-all-sessions --confirm            # after restoring a backup (signs all out)
```

Production rolls back by restoring a backup, never by downgrading `0004`; after any restore, revoke all
sessions (restored rows bring back older refresh-token generations).

### Database roles (PROPOSED — nothing here is run by any tool or test; each step needs approval)

PostgreSQL roles belong to the whole server (cluster); privileges on tables belong to one database. The scripts
keep the two apart:

| Script | Scope | Run as | Purpose |
|---|---|---|---|
| `scripts/provision_db_roles.sql` | cluster (`-d postgres`) | superuser or CREATEROLE | staging/production roles `finlediq_owner` (NOLOGIN), `finlediq_migrator`, `finlediq_app`, `finlediq_maintenance` |
| `scripts/provision_test_db_roles.sql` | cluster (`-d postgres`) | superuser or CREATEROLE | LOCAL only: NOLOGIN `finlediq_app` / `finlediq_maintenance`, SET-only membership for the test login |
| `scripts/grant_db_privileges.sql` | one database (`-d <db>`) | the table owner | the grants of migration `0004`, for a database already at `0004` before the roles existed |

None of the scripts changes the owner of a schema, table or database (PostgreSQL 16+ required). Staging and
production: create the database `OWNER finlediq_owner`, then migrate as `finlediq_migrator` with
`-x role=finlediq_owner` (Alembic runs `SET ROLE`, so every object is owned by `finlediq_owner`; the migrator
inherits nothing and can create nothing without it, and Alembic refuses a deployed run without the option).
Migration `0004` then grants the app and maintenance roles; it fails there if they are missing, and the API
refuses to start as a superuser or CREATEROLE role, the table owner, with UPDATE/DELETE/TRUNCATE on
`audit_events`, with EXECUTE on the purge function, with CREATE in schema `public`, or when ANY chain of role
memberships (direct or indirect, whatever its INHERIT/SET/ADMIN options) leads from it to a role that is
privileged over the audit log (owner of the table, its functions, the schema or the database; superuser;
CREATEROLE; write or grant rights on `audit_events`; the purge right). Both the login (`session_user`) and the
current role are checked, because PostgreSQL authorizes `SET ROLE`/`RESET ROLE` against the login. The test
login may switch to `finlediq_app`/`finlediq_maintenance` for testing; it is never the application role, and the
check refuses it accordingly.

Verifying role enforcement locally (only `finlediq_test` gets privileges; `finlediq` is not touched):

```powershell
# 1. cluster-wide, once, by an administrator (creates two NOLOGIN roles; no database object changes)
psql -v ON_ERROR_STOP=1 -v test_login=finlediq -U postgres -d postgres -f scripts/provision_test_db_roles.sql
# 2. pytest rebuilds finlediq_test (downgrade base / upgrade head) and 0004 now applies the grants there
.\.venv\Scripts\python.exe -m pytest tests/integration/test_audit_and_privileges.py -v -rs
```

`TestProvisionedRoles` must then report PASSED (5 tests), not SKIPPED; until it does, role enforcement is not
verified. Undo steps are at the top of `scripts/provision_test_db_roles.sql`.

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
