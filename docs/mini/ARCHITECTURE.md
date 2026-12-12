# FINLEDIQ Mini — Backend Architecture

> **Status:** ACTIVE (replaces the earlier 30-module FINLEDIQ plan, which is no longer part of the repository).
> Labels: **DECIDED** = approved by the product owner · **TECHNICAL** = engineering decision, may be revised
> by the team · **OPEN** = needs a product-owner decision (see the list at the end).
>
> **Superseded in part (2026-12-12):** confirmed product requirement
> [PR-01 "one shop = one shop account"](DECISION_REGISTER.md#pr-01--one-shop--one-shop-account-confirmed):
> employees get no separate logins, and there are no seller/staff accounts in Mini. Where this document describes
> seller checkout (§1), the seller role (§4) or seller accounts (§5), PR-01 wins. The full rewrite is item D-01
> (pending); the backend code is unchanged.

## 1. Product context (DECIDED)

FINLEDIQ Mini is for small businesses and shops. Core workflow: scan a barcode → product and price shown →
added to checkout → seller selects a payment method → presses **"Пардохт шуд"** → the sale is stored and
stock, income and debts are updated. Later tiers (FINLEDIQ Business, Enterprise) are out of scope.

**Payments:** no integration with DS, Alif, terminals, banks or payment providers in Mini. A payment is
recorded as **seller-confirmed**; it must never be presented as provider- or bank-verified. Payment records
(Module 04) will carry a `confirmation_source` field (`seller_confirmed` now; `provider_verified` reserved for
future integrations) so integrations can be added without redesign.

## 2. Stack (TECHNICAL — unchanged from the existing foundation)

| Concern | Choice |
|---|---|
| Language | Python ≥ 3.12 (developed on 3.14) |
| API | FastAPI, versioned under `/api/v1` |
| Database | PostgreSQL; SQLAlchemy 2.1 ORM, **synchronous** sessions (psycopg 3); routes are sync `def` |
| Migrations | Alembic, one linear history |
| Validation | Pydantic 2 |
| Auth | PyJWT (HS256 access tokens), argon2-cffi (Argon2id password hashes) |
| Quality | pytest + FastAPI TestClient, Ruff, mypy `--strict` |

## 3. Layers and module boundaries (TECHNICAL)

```
api/ (routers, deps, presenters)  →  services/  →  repositories/  →  models/  ↔  PostgreSQL
            ↑ schemas/ define every request/response contract
```

- **Routers** translate HTTP ↔ service calls only. No business rules, no queries.
- **Services** own business rules, authorization, transactions (`commit`) and audit events.
- **Repositories** own queries; they never commit. Tenant-scoped reads always join the caller's membership.
- **Each module owns its tables.** Other modules use its services, never its tables directly.
- Shared helpers: `services/common.py` (commit with constraint-error mapping, change diffs, audit),
  `services/business_access.py` (tenant authorization, reused by every later module).
- **Change guards** (`core/guards.py`, composition root `services/guard_registry.py`): when a change in one module
  must be refused because of data owned by another module (e.g. base currency once products exist; a product's
  unit once stock exists), the owning module registers a guard and the protected service asks the registry. Guard
  modules import only their own repositories; only `guard_registry.py` knows guards of several modules, which
  keeps imports acyclic. Services take the registry in their constructor (tests inject fakes).
- **Internal read APIs for other modules** (e.g. `services/product_catalog.py`) do no authorization themselves;
  callers pass a business id they have already authorized.

## 4. Tenancy and authorization (TECHNICAL, roles DECIDED)

- The tenant is the **business** (one shop). Every business-owned record of every module has `business_id`.
- Business resources live under **`/api/v1/businesses/{business_id}/…`**. The ID in the URL is never trusted:
  `BusinessAccessService.authorize()` loads the caller's **active** membership for that business on every
  request and checks the role's permission.
  - not a member / deactivated member / unknown id → **404** (other tenants' existence is not revealed)
  - member without permission → **403 PERMISSION_DENIED**
  - write to a deactivated business → **409 BUSINESS_DEACTIVATED**
- Roles (DECIDED): **owner** (one per business, enforced by a partial unique index) and **seller**.
  Permissions are `resource:action` codes in `core/permissions.py`; later modules add their codes there
  (Module 02: `product:read` for both roles, `product:manage` and `product_cost:read` for the owner).
- Defence in depth: tables of later modules carry `business_id` and reference each other through composite
  foreign keys `(business_id, …)` (e.g. `products (business_id, id)`), so cross-tenant rows are impossible at the DB level.

## 5. Authentication (login method DECIDED, mechanism TECHNICAL)

- Sign-in with **phone (E.164) + password**. No SMS/OTP in Mini.
- Passwords: Argon2id, policy ≥ 8 chars, not trivial, not the phone number; rehash on sign-in if parameters change.
- **Access token:** JWT HS256, 15 min, `Authorization: Bearer <token>`. Claims: `sub` user id, `sid` session id.
- **Refresh token:** random opaque string, 30-day **absolute** session lifetime, stored only as SHA-256,
  **rotated on every refresh**; replaying a rotated token revokes the session (theft detection).
- Every request re-checks the session row, so sign-out, password change/reset and seller deactivation take
  effect immediately.
- Lockout: 5 consecutive failed sign-ins → 15 min lock (`429` + `Retry-After`). Unknown phone numbers take
  the same time and return the same error as wrong passwords.
- Sellers created by the owner have `must_change_password=true`; until they change it, every endpoint except
  `GET /me` and `POST /me/change-password` returns `403 PASSWORD_CHANGE_REQUIRED`.

## 6. Database conventions (TECHNICAL)

- UUID primary keys; `snake_case` plural tables; named constraints via a naming convention
  (`pk_`, `fk_`, `uq_`, `ck_`, `ix_`) so migrations are deterministic.
- `created_at`/`updated_at` `TIMESTAMPTZ` (UTC, server default `now()`).
- Enumerations: `VARCHAR` + `CHECK`.
- **Money:** `NUMERIC(19,4)` in the database, `Decimal` in Python, **decimal strings** in JSON (`"125.50"`),
  always with a currency code. Never floats. Requests must send strings; JSON numbers are rejected with 422
  (shared types in `schemas/money.py`, introduced by Module 02).
- Optimistic locking (`version` column) for records edited by several people.
- Business data is never hard-deleted by the API (deactivate/restore).

## 7. API conventions (TECHNICAL)

- JSON, `snake_case`, UUID ids, ISO-8601 UTC timestamps.
- Status codes: 200, 201 (+`Location` when the created resource has its own `GET` endpoint), 204,
  400 (malformed JSON), 401, 403, 404, 409, 422, 429, 500.
- **Error envelope** (every error):
  `{"error": {"code": "STABLE_CODE", "message": "user-friendly text", "details": [{"field": "...", "message": "..."}], "request_id": "..."}}`
- Lists: `?page=1&page_size=25` (max 100), `?sort=field|-field`, `?q=` search → `{items, page, page_size, total}`.
- Every response carries `X-Request-ID` (client may send one; it is echoed if safe).
- OpenAPI at `/openapi.json`, Swagger UI at `/docs`.

## 8. Logging and audit (TECHNICAL; persistence OPEN)

- Standard `logging`; no passwords, tokens, hashes or personal values are logged. Unhandled errors are
  logged server-side with the request id and returned as a generic 500.
- Services emit `AuditEvent`s (actor, action, entity, business, changed fields). Today they are written as
  structured log lines containing **field names only**. A persistent, append-only audit table is an OPEN
  decision; adding it does not change service code.

## 9. Configuration (TECHNICAL)

Environment variables with prefix `FINLEDIQ_` (or `backend/.env`); see `backend/.env.example`.
`FINLEDIQ_ENVIRONMENT` defaults to **production**, which refuses to start without `DATABASE_URL` and a
≥ 32-character `JWT_SECRET`. Local development opts in with `FINLEDIQ_ENVIRONMENT=local`.

## 10. Migrations (TECHNICAL)

- Linear Alembic history; one revision per module change; reviewed in the PR.
- **Never edit a migration that has been applied to a shared database; never delete migrations.**
- Upgrades must not drop data. Downgrades are for development/test databases only.
- **Explicit target, fail closed:** an Alembic command that connects must name its database
  (`-x target=finlediq` or `-x target=finlediq_test`); the name is checked against the configured URLs
  (`app/core/migration_target.py`). There is no fallback to the application database; missing, unknown or
  ambiguous targets are refused before connecting. Offline SQL (`--sql`), `heads` and `history` need no target.
- History: `0001_company_tables` (old Company module, preserved) → `0002_mini_business_access`
  (users, sessions, rename company → business) → `0003_mini_products_barcodes` (product categories, products,
  product barcodes).

## 11. Testing (TECHNICAL)

- `tests/unit`: pure tests (no DB) + service tests against the test DB.
- `tests/integration`: HTTP tests through the real auth flow (no auth mocking), security tests (every
  protected endpoint, tenant isolation, role checks, mass assignment), database constraint tests, and
  migration tests (models ↔ migrations diff, full downgrade/upgrade round-trip).
- The test DB name must end with `_test`; each test runs in a rolled-back transaction.

## 12. Open product decisions

See the Module 01 spec, section "Open questions", and [MODULES.md](MODULES.md) for Modules 02–07.
