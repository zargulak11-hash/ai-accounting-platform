# Module 01 — Business Account & Access (FINLEDIQ Mini)

| | |
|---|---|
| Spec status | **Decisions applied** (product-owner answers of 2026-11-26); open questions listed in §14 |
| Backend | **Implemented** — verification status in §13 |
| Frontend | NOT STARTED (Madina) — contract: [../../../api/mini-module-01-business-account-access.md](../../../api/mini-module-01-business-account-access.md) |
| Architecture | [../../ARCHITECTURE.md](../../ARCHITECTURE.md) |

## 1. Purpose

Let a shop owner create an account, create their business (shop), configure it, and give sellers their own
sign-in — so every later module (products, checkout, stock, debts, expenses, reports) knows **which business**
data belongs to and **who** is acting, with what rights.

## 2. Business requirements (DECIDED)

| ID | Requirement |
|---|---|
| BR-01 | People sign in with **phone number + password**. No SMS/OTP. |
| BR-02 | Anyone can register; a new account has no business until it creates one. |
| BR-03 | The creator of a business is its **owner**. Exactly one owner per business. |
| BR-04 | The owner creates **seller** accounts directly (phone, name, temporary password). No invitations. |
| BR-05 | A seller must replace the temporary password at first sign-in before doing anything else. |
| BR-06 | Defaults: currency **TJS**, time zone **Asia/Dushanbe**, language **Tajik (tg)**; Russian (ru) and English (en) also supported. The owner may choose another ISO currency. |
| BR-07 | Business data is never deleted by users; a business can be deactivated and restored by its owner. |
| BR-08 | A user must never see or change another business's data. |

## 3. Scope

**In scope:** registration, sign-in, token refresh, sign-out, own profile, own password change; business
create/read/list/update/deactivate/restore; business settings; staff list, create seller, activate/deactivate
seller, reset seller password; account lockout; audit events.

**Out of scope (Module 01):** password reset by SMS/email (no provider in Mini); linking an existing account
to a second business; transferring ownership; more roles (manager, accountant); a persistent audit-log screen;
branches; logo file upload (only a URL field); products, sales, payments (Modules 02–07).

## 4. Roles and permissions

| Permission | Owner | Seller |
|---|:-:|:-:|
| `business:read` — view business and settings | ✓ | ✓ |
| `business:update` — edit business profile | ✓ | |
| `business_settings:update` — currency, time zone, language, date format | ✓ | |
| `business:deactivate`, `business:restore` | ✓ | |
| `member:read` — list staff | ✓ | |
| `member:manage` — create/deactivate sellers, reset seller password | ✓ | |
| `product:read` — list/search/view/look up products, list categories *(added by Module 02)* | ✓ | ✓ |
| `product:manage` — manage products, barcodes, categories *(added by Module 02)* | ✓ | |
| `product_cost:read` — see purchase prices *(added by Module 02)* | ✓ | |

Every signed-in user may: view/update own profile, change own password, create a new business (becoming its owner).
Module 02 product permissions: [Module 02 spec §15](../module-02-products-barcodes/MODULE_SPEC.md).
Seller checkout permissions are added by Module 04.

## 5. User workflows

1. **Owner onboarding:** Register (phone, password, name) → tokens returned → `POST /businesses` (only name
   required) → owner lands on the business dashboard.
2. **Sign-in:** phone + password → tokens; client keeps the access token in memory and refreshes it with the
   refresh token before/after it expires (401 `TOKEN_EXPIRED`).
3. **Add a seller:** owner → Staff → "Add seller" (phone, name, temporary password) → tells the seller the
   temporary password in person.
4. **Seller first sign-in:** sign in with temporary password → `user.must_change_password = true` → app shows
   "Set your password" → `POST /me/change-password` → normal use.
5. **Seller leaves:** owner deactivates the seller → seller loses access immediately (signed out if they work only here).
6. **Seller forgot password:** owner → "Reset password" → new temporary password → step 4 again.
7. **Close the shop:** owner → Deactivate (type the business name to confirm) → business read-only; Restore any time.

## 6. Database entities (migration `0002_mini_business_access`)

| Table | Key columns | Constraints / indexes |
|---|---|---|
| `users` | id, phone (E.164), full_name, email?, preferred_language, password_hash, password_changed_at, must_change_password, is_active, failed_login_attempts, locked_until?, last_login_at? | `uq_users_phone`; CHECK phone `^\+[1-9][0-9]{7,14}$`; CHECK full_name not blank; CHECK attempts ≥ 0 |
| `auth_sessions` | id, user_id → users (CASCADE), refresh_token_hash (SHA-256), previous_refresh_token_hash?, created_at, last_used_at?, expires_at, revoked_at?, revoke_reason?, user_agent?, ip_address? | `uq_auth_sessions_refresh_token_hash`; indexes on user_id, previous hash |
| `businesses` | id, name, legal_name?, registration_number?, tax_identification_number?, *_normalized, country_code, city?, address?, phone?, email?, website?, logo_url?, status, created_by → users, deactivated_at?, deactivated_by → users, version | unique (country, normalized tax id) and (country, normalized registration no.) when present; CHECK status/country/name; index lower(name), status |
| `business_settings` | business_id (PK, → businesses CASCADE), base_currency, timezone, language, date_format, version | CHECK currency `^[A-Z]{3}$` |
| `business_members` | id, business_id → businesses (RESTRICT), user_id → users (RESTRICT), role, status | unique (business_id, user_id); **one owner per business** (partial unique index); CHECK role ∈ {owner, seller}, status ∈ {active, deactivated} |

Relationships: user 1—N sessions; user N—M business via `business_members`; business 1—1 settings.

## 7. Backend architecture

| Layer | Files |
|---|---|
| Routers | `app/api/v1/auth.py` (`/auth`, `/me`), `businesses.py`, `members.py`; `app/api/deps.py` (Bearer auth, services) |
| Services | `auth_service.py`, `account_service.py`, `business_service.py`, `member_service.py`, `business_access.py` (tenant authorization), `common.py` |
| Repositories | `user_repository.py` (users, sessions), `business_repository.py` (businesses, members) |
| Models | `app/models/user.py`, `app/models/business.py` |
| Schemas | `app/schemas/fields.py` (shared validated types), `auth.py`, `business.py`, `member.py`, `common.py` |
| Core | `config.py`, `passwords.py`, `tokens.py`, `permissions.py`, `errors.py`, `audit.py`, `security.py` |

## 8. API endpoints

Full request/response examples and error tables: **[Frontend API contract](../../../api/mini-module-01-business-account-access.md)**.

| Method | Path | Auth | Permission |
|---|---|---|---|
| POST | `/api/v1/auth/register` | public | — |
| POST | `/api/v1/auth/login` | public | — |
| POST | `/api/v1/auth/refresh` | refresh token | — |
| POST | `/api/v1/auth/logout` | refresh token | — |
| GET | `/api/v1/me` | Bearer (allowed during forced password change) | own |
| PATCH | `/api/v1/me` | Bearer | own |
| POST | `/api/v1/me/change-password` | Bearer (allowed during forced password change) | own |
| POST | `/api/v1/businesses` | Bearer | any user |
| GET | `/api/v1/businesses` | Bearer | own memberships |
| GET | `/api/v1/businesses/{business_id}` | Bearer | `business:read` |
| PATCH | `/api/v1/businesses/{business_id}` | Bearer | `business:update` |
| DELETE | `/api/v1/businesses/{business_id}?confirm_name=` | Bearer | `business:deactivate` |
| POST | `/api/v1/businesses/{business_id}/restore` | Bearer | `business:restore` |
| GET | `/api/v1/businesses/{business_id}/settings` | Bearer | `business:read` |
| PATCH | `/api/v1/businesses/{business_id}/settings` | Bearer | `business_settings:update` |
| GET | `/api/v1/businesses/{business_id}/members` | Bearer | `member:read` |
| POST | `/api/v1/businesses/{business_id}/members` | Bearer | `member:manage` |
| PATCH | `/api/v1/businesses/{business_id}/members/{member_id}` | Bearer | `member:manage` |
| POST | `/api/v1/businesses/{business_id}/members/{member_id}/reset-password` | Bearer | `member:manage` |

## 9. Validation rules (summary)

| Field | Rule |
|---|---|
| Sign-in phone | International format; spaces/dashes/brackets removed; `00` prefix → `+`; E.164 `+` + 8–15 digits |
| Password | 8–128 chars, no leading/trailing spaces, ≥ 3 distinct characters, not the phone number; new ≠ current |
| Full name / business name | 2–120 / 2–200 chars after trimming |
| Country / currency / time zone | ISO 3166-1 alpha-2 / ISO 4217 (no metals/funds) / IANA zone |
| Language | `tg`, `ru`, `en` · Date format: `DD.MM.YYYY`, `YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY` |
| Tax / registration number | letters, digits, space, `-./`; unique per country after normalization |
| Unknown request fields | rejected with 422 (mass-assignment protection) |

## 10. Error handling

Standard envelope (ARCHITECTURE §7). Module-specific codes: `INVALID_CREDENTIALS`, `ACCOUNT_TEMPORARILY_LOCKED`,
`TOKEN_EXPIRED`, `SESSION_ENDED`, `INVALID_REFRESH_TOKEN`, `PASSWORD_CHANGE_REQUIRED`, `PHONE_ALREADY_REGISTERED`,
`WEAK_PASSWORD`, `INVALID_CURRENT_PASSWORD`, `DUPLICATE_BUSINESS`, `BUSINESS_DEACTIVATED`,
`BUSINESS_ALREADY_DEACTIVATED`, `BUSINESS_NOT_DEACTIVATED`, `CONFIRMATION_MISMATCH`, `VERSION_CONFLICT`,
`OWNER_MEMBER_IMMUTABLE`, `MEMBER_HAS_OTHER_BUSINESSES`, `BASE_CURRENCY_LOCKED` *(since Module 02)*, plus the
generic `VALIDATION_ERROR`, `MALFORMED_REQUEST`, `NOT_AUTHENTICATED`, `PERMISSION_DENIED`, `NOT_FOUND`, `INTERNAL_ERROR`.

**Base-currency lock (since Module 02):** `update_settings` refuses a different `base_currency` with
`409 BASE_CURRENCY_LOCKED` when a registered change guard blocks it (today: the business has products). The
settings row is locked `FOR UPDATE` before the guards run; product creation holds `FOR SHARE` on the same row, so
the two cannot race. Mechanism: `app/core/guards.py`, composition root `app/services/guard_registry.py`
([Module 02 spec §11](../module-02-products-barcodes/MODULE_SPEC.md)).

## 11. Security

- Tenant isolation through `BusinessAccessService` on every business-scoped call; 404 for non-members.
- Argon2id passwords; timing-equalized unknown-phone sign-in; lockout with `Retry-After`.
- Short-lived JWT + rotating hashed refresh tokens with reuse detection; session re-checked per request.
- Forced password change for owner-created credentials; owner can never change the owner membership.
- No secrets/hashes in responses or logs; generic 500 with request id; CORS allow-list from config.
- Production-by-default configuration refuses to start without DB URL and a strong JWT secret.

## 12. Acceptance criteria

| # | Criterion | Evidence |
|---|---|---|
| AC-01 | A person can register with phone + password and sign in | `test_auth_api.py` |
| AC-02 | Wrong password / unknown phone give the same error; 5 failures lock the account (429) | `test_auth_api.py`, `test_auth_service.py` |
| AC-03 | Refresh rotates tokens; replaying an old refresh token ends the session; sign-out ends it | `test_auth_api.py`, `test_auth_service.py` |
| AC-04 | Creating a business needs only a name; defaults TJS / Asia/Dushanbe / tg; creator is owner | `test_businesses_api.py` |
| AC-05 | Owner can update profile and settings; optimistic locking returns 409 on stale version | `test_businesses_api.py` |
| AC-06 | Owner can deactivate (with name confirmation) and restore; deactivated business is read-only | `test_businesses_api.py` |
| AC-07 | Owner creates a seller; seller must change the temporary password before using the app | `test_members_api.py` |
| AC-08 | Seller can read the business but gets 403 on every owner action | `test_security_api.py` |
| AC-09 | Deactivating a seller removes access immediately; reset password forces a new change | `test_members_api.py` |
| AC-10 | Any user gets 404 for businesses/members of other businesses; lists never show them | `test_security_api.py` |
| AC-11 | Every protected endpoint returns 401 without a valid token | `test_security_api.py` |
| AC-12 | Migrations apply on an empty DB, match the models, and round-trip | `test_database.py` |
| AC-13 | Ruff, format and mypy --strict pass | CI/local command |
| AC-14 | Frontend can implement all screens from the API contract without guessing | Review by Madina |

## 13. Verification status

**2026-11-27 — VERIFIED on PostgreSQL 18.6 (local `finlediq_test`): 211 passed, 0 failed, 0 skipped.**
Ruff and `mypy --strict` pass. Migrations `0001 → 0002` applied to the development database `finlediq`.

| Area | Passed |
|---|---|
| Authentication (register, login, lockout, refresh rotation/reuse, logout, password change) | 29 |
| Authentication required on every protected endpoint (no / garbage / wrong-scheme token) | 45 |
| Tenant isolation (cross-business 404, lists) | 11 |
| Authorization: seller vs owner | 8 |
| Businesses & settings (incl. role checks, locking, deactivation) | 26 |
| Staff management & forced password change | 19 |
| Security hardening (mass assignment, error leakage, secrets in responses, invalid ids) | 7 |
| Database constraints | 6 |
| Migrations (models ↔ migrations diff; full 0001/0002 downgrade/upgrade round-trip) | 2 |
| Pure unit (config, passwords, tokens, permissions, schemas) | 58 |

AC-01…AC-13 are met by these tests. AC-14 (frontend can implement from the contract) awaits review by the
frontend developer.

## 14. Open questions (product owner)

1. Owner forgot password: without SMS/email there is no self-service reset. Accept support-assisted reset for Mini?
2. Should one phone number be able to work in **two businesses** (e.g. a seller in two shops)? Today: 409 `PHONE_ALREADY_REGISTERED`.
3. Is ownership transfer needed in Mini?
4. Is a persistent audit log (who changed what) required in Mini, and who may view it?
5. Which business profile fields are required in Tajikistan (e.g. INN/tax number mandatory?). Today all except name are optional.
6. Should base currency be locked once the first sale exists (Module 04)? (Proposed: yes.)
   *Partly answered 2026-11-29 (Module 02, D-06): locked once the business has products; implemented. Module 04
   adds the sales guard.*
7. Session length: 30-day absolute sign-in for shop devices acceptable?

## 15. Change history

| Date | Change |
|---|---|
| 2026-11-26 | Created for FINLEDIQ Mini; replaces the superseded "Company Management" module. Decisions: phone+password, owner+seller, TJS/Asia/Dushanbe/tg-ru-en. |
| 2026-11-30 | Module 02 changes M01-1…M01-8 (approved): product permissions added (seller gets `product:read`); base-currency lock with change guards and settings row locking (`BASE_CURRENCY_LOCKED`); tests updated/added. Verification numbers in §13 are those of 2026-11-27; the current suite is reported in the Module 02 spec §25. |
