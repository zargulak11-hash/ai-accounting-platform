# FINLEDIQ Mini — Master Architecture Review (Directive §25)

| | |
|---|---|
| Status | **DRAFT FOR PRODUCT-OWNER REVIEW.** Nothing in this report is implemented or approved. |
| Date | 2026-12-08 |
| Author | Backend (Zarina's workstream), prepared by Claude Code |
| Source of requirements | [`docs/MASTER_PRODUCT_ARCHITECTURE.md`](../MASTER_PRODUCT_ARCHITECTURE.md) (the "Directive", §1–§25) |
| Repository state audited | Branch `zarina` at `b96a5a6` (Modules 01 and 02 backend, 488 passing tests as last verified on 2026-12-06); frontend read-only from the `madina` worktree (`e71c7de`, plus 15 uncommitted Module 02 frontend files) |
| Approved work order (PO, 2026-12-08) | (1) this report → (2) Module 01.1 → (3) revise, approve and implement Module 03 |

## How to read this report

Every finding uses the same five fields, as the product owner asked:

| Field | Meaning |
|---|---|
| **Directive** | What the Directive requires (with its § number). These requirements are **confirmed by Madina and Zarina**: the product owner adopted the Directive as authoritative on 2026-12-08. |
| **Fact** | What is in the repository today. Every fact was **verified in source code or documents** (file paths given), not assumed. |
| **Gap** | The difference or contradiction between the Directive and the facts. |
| **Action** | **Technical recommendation** from backend. It is not a decision. |
| **Approval** | `PO` = the product owner must decide · `TEAM` = engineering decision that Madina and Zarina agree · `—` = no approval needed beyond normal review. |

Finding IDs are `F-<section>.<n>`. Section 19 collects every open decision, and the closing summary lists the
blockers in priority order.

---

## 1. Executive Summary

**The foundation is sound and largely matches the Directive.** We have:

- secure phone + password authentication: Argon2id, JWT access tokens and rotating refresh tokens;
- tenancy based on membership, checked on every request;
- composite tenant foreign keys;
- money stored as NUMERIC/Decimal;
- one account that can already own several shops.

Module 02 (products and barcodes) is scoped to one business and can be kept unchanged.

**Main gaps, in order of importance:**

1. **Old documents contradict the Directive.** The current Mini documents still describe a product where
   sellers sign in, use a barcode checkout and press "Пардохт шуд", with **no SMS**
   ([`ARCHITECTURE.md`](ARCHITECTURE.md) §1 and §5, [`MODULES.md`](MODULES.md), Module 01 spec BR-01). The
   Directive says only the trader signs in, Seller login is hidden, and SMS recovery is required. These
   documents must be updated, with approval, before Module 01.1 can be specified without contradictions.
2. **No device/session management API.** Sessions are stored, and every request checks them, but users cannot
   list or revoke their devices. There is no idle timeout.
3. **The "stay signed in" requirement conflicts with how tokens are stored today.** The frontend keeps tokens
   in memory only (Madina's decision of 2026-11-28), so reloading the page signs the trader out. The Directive
   wants persistent sign-in without long-lived secrets in localStorage. The usual answer is an **HttpOnly
   refresh-token cookie**, which depends on the deployment domains (not known yet).
4. **No password recovery.** There is also no SMS provider, no persistent rate limiting beyond the per-account
   lockout, and no tooling for platform admins or support.
5. **The per-account lockout can be abused to lock a trader out.** Anyone who knows the trader's phone number
   can lock the account repeatedly. Rate limiting must move to per-IP plus per-account limits with backoff.
6. **Audit events go to logs only.** The Directive (§17.9, §20) needs persistent audit records.
7. **Employees and Payroll are not on the roadmap**, and the Directive's expense list includes "Employee
   salaries", which could double-count payroll (F-9.3).
8. **A product question is unresolved.** If employees cannot sign in and must not get the trader's password,
   **who records sales at the counter when the trader is absent?** This does not block Module 01.1, but it
   blocks Module 04, and it decides whether Seller login is *hidden* or *retired*.

**Recommendation:** proceed to Module 01.1 with the scope in §10, after the blocking decisions at the end of
this report are made. Module 01.1 is additive: it removes no tables and no endpoints.

---

## 2. Confirmed FINLEDIQ Product Model

These items come from the Directive, which the product owner confirmed on 2026-12-08.

| # | Confirmed requirement | Directive |
|---|---|---|
| P-1 | SaaS accounting and shop management for small independent shops and traders, **not** supermarkets or ERP | §1 |
| P-2 | Internal management system, **not** a customer-facing POS or receipt product | §1, §15 |
| P-3 | The trader often rents the shop. The landlord has no account. Rent is a business expense | §2 |
| P-4 | FINLEDIQ subscription billing is a separate platform domain, never mixed with business data | §2, §21 |
| P-5 | One trader = one account. One account manages many isolated shops, switches between them without signing in again, and can use several devices | §3 |
| P-6 | Employees are **business records without a login** | §4, §13 |
| P-7 | Employee management, salaries, advances, attendance, and goods or money taken by employees | §5–§9 |
| P-8 | Expense management with a paid/unpaid and recurring/one-time distinction | §10 |
| P-9 | Seller/Staff login is hidden in Mini, kept for a possible future staff-access tier, and existing sellers are handled safely | §13 |
| P-10 | Password recovery by SMS plus support-assisted recovery. SMS is not claimed until a provider is integrated | §11, §20 |
| P-11 | Device and session management, with idle and absolute expiry | §19 |
| P-12 | Financial rules: Decimal, no double-counting, reversals only, audit trail, business-scoped records, database transactions | §17 |

**Challenges to the Directive** (the Directive asks us to "challenge weak assumptions", §25):

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-2.1 | Only the trader signs in (§4). Do not share the trader's credentials (§13). Record internal sales (§15) | Module 04 was planned around **seller** checkout ([`MODULES.md`](MODULES.md) row 04; `core/permissions.py` docstring: "Checkout permissions are added by Module 04") | In a shop where employees sell while the trader is away, sales can only be recorded by (a) the trader later, (b) employees using the trader's account, which the Directive forbids, or (c) some form of limited staff access | Decide **before Module 04** between: (a) trader-only entry (simplest); (b) re-enable the existing Seller login as a paid "staff access" tier; (c) a future restricted "counter mode" on a shop device. Until then, **hide** Seller login (don't delete it). This keeps (b) possible, as §13 asks | **PO** (not a Module 01.1 blocker) |
| F-2.2 | "Employee salaries" is listed as an expense category (§10). Payroll computes salary expense (§6, §9) | — | If both exist, the same salary would be counted twice (§6: "Do not count the same payment twice") | Make salary expense come **only** from Payroll. The Expenses module must not offer a "salaries" category, or must show it only as a read-only total from Payroll (F-9.3) | **PO** |
| F-2.3 | Platform billing is separate from business accounting (§21) | — | A trader paying for FINLEDIQ *is* a real expense for their own business | Allow the trader to record their FINLEDIQ fee manually as an ordinary expense, for example under "software". The platform's billing records are never copied into business data automatically | **PO** (confirmation) |
| F-2.4 | §24: "Do not start Module 03 yet" | A draft Module 03 spec exists (untracked) | — | Already decided on 2026-12-08: Module 03 waits for Module 01.1. The spec stays a draft | Done |

---

## 3. Current Architecture Audit

All facts were verified on 2026-12-08 in `backend/app/**` and `docs/**`.

### 3.1 Stack and structure

- FastAPI with **synchronous** SQLAlchemy 2.1 and psycopg 3, PostgreSQL, Alembic (one linear history), Pydantic 2,
  PyJWT HS256, argon2-cffi. Quality tools: Ruff and mypy `--strict`.
- Layers ([`ARCHITECTURE.md`](ARCHITECTURE.md) §3): routers → services (business rules, authorization,
  commits, audit) → repositories (queries, never commit) → models.
- Migrations: `0001_company_tables` → `0002_mini_business_access` → `0003_mini_products_barcodes`. Every Alembic
  command that connects must name its database (`-x target=finlediq` or `-x target=finlediq_test`), and
  commands without one are refused (`core/migration_target.py`).
- Tests: 17 test files (unit and integration). The test database name must end in `_test`, and each test runs
  in a transaction that is rolled back. 488 tests passed at the last verification (2026-12-06).

### 3.2 Module 01 — what exists

| Area | Verified fact | Where |
|---|---|---|
| Users | `users`: global (not tied to a business), unique E.164 `phone`, `password_hash` (Argon2id), `must_change_password`, `is_active`, `failed_login_attempts`, `locked_until`, `last_login_at` | `models/user.py` |
| Sessions | `auth_sessions`: one row per signed-in device. Stores `refresh_token_hash` (SHA-256, unique), `previous_refresh_token_hash`, `created_at`, `last_used_at`, `expires_at` (absolute), `revoked_at`, `revoke_reason`, `user_agent`, `ip_address` | `models/user.py` |
| Tokens | Access JWT valid 15 min (claims `sub`, `sid`). Refresh token is opaque, valid 30 days absolute, rotated on every refresh. Reusing the *previous* token revokes the session. **Every request reloads the session row**, so revocation is immediate | `services/auth_service.py`, `core/config.py` |
| Endpoints | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` (refresh token sent in the **JSON body**). `GET` and `PATCH /me`. `POST /me/change-password` (revokes the user's *other* sessions) | `api/v1/auth.py` |
| Lockout | **Per account:** 5 failures → locked for 15 min (`429` + `Retry-After`). An unknown phone number costs the same time and returns the same error as a wrong password | `auth_service.py` |
| Businesses | Any signed-in user can create a business and becomes its owner. There is no limit on how many. `GET /businesses` lists businesses where the caller is an active member. `GET /me` returns `businesses[]` with role and status | `api/v1/businesses.py`, `schemas/auth.py` |
| Membership | `business_members` (unique `(business_id,user_id)`; a partial unique index allows only **one owner**). Roles are `owner` and `seller` | `models/business.py` |
| Authorization | `BusinessAccessService.authorize()` runs on every business-scoped call. It answers 404 to non-members (existence is not revealed), 403 `PERMISSION_DENIED`, and 409 `BUSINESS_DEACTIVATED` for writes. Permissions are `resource:action` codes. The seller has only `business:read` and `product:read` | `services/business_access.py`, `core/permissions.py` |
| Staff | `/businesses/{id}/members`: list, create seller (new user with a temporary password and `must_change_password`), activate or deactivate, reset password. Owner only | `api/v1/members.py`, `services/member_service.py` |
| Audit | `AuditRecorder` protocol. The current recorder writes **log lines with field names only**. Events are recorded **after** commit | `core/audit.py`, `services/common.py` |
| Config | The default environment is `production`, which requires a database URL and a JWT secret of at least 32 characters. CORS is allowed for configured origins with `allow_credentials=True` | `core/config.py`, `main.py` |
| Client IP | `request.client.host`. There is **no trusted-proxy handling**, so behind a reverse proxy every session records the proxy's IP | `api/deps.py` |
| Platform admin | **None.** There is no admin role or tooling. `users.is_active` exists, but no API changes it | — |
| Rate limiting | **None** apart from the per-account lockout. Register, refresh and all other endpoints have no limit | — |

### 3.3 Module 02 — what exists

- Tables `product_categories`, `products` and `product_barcodes`, all with `business_id`. `UNIQUE(business_id,id)`
  on `products` is the target of composite foreign keys.
- Units in `core/units.py`. Money uses `NUMERIC(19,4)`, and the API rejects JSON numbers for money.
- Change guards: `ProductsExistGuard` locks the base currency once products exist. `PRODUCT_UNIT_CHANGE` is the
  hook point for Module 03.
- Internal read API: `ProductCatalog`.
- Seller access: `product:read` only. Cost prices are removed from seller responses.
- **Known defect (found during the Module 03 design):** `ProductService.update_product` loads the product
  *without* `FOR UPDATE` before checking whether its unit may change. This allows a race once stock exists.
  It is harmless today, because no stock exists yet. It is recorded as M02-B/C in the Module 03 draft spec.

### 3.4 Documentation state

| Document | State | Conflict with the Directive |
|---|---|---|
| [`docs/mini/ARCHITECTURE.md`](ARCHITECTURE.md) | Active, tracked | §1 seller checkout ("Пардохт шуд"); §5 "No SMS/OTP in Mini" |
| [`docs/mini/MODULES.md`](MODULES.md) | Active, tracked | Modules 05–07 = Customers & Debts, Expenses, Daily Report. **No Employees or Payroll.** Module 04 assumes seller accounts |
| Module 01 spec | Active, tracked | BR-01 "No SMS/OTP". Open questions 1 (owner recovery), 4 (audit log) and 7 (session length) are **answered by the Directive** |
| `docs/architecture/`, `docs/modules/`, `docs/templates/`, `docs/decisions/` | **Untracked.** Every file carries a "SUPERSEDED (old 30-module plan)" banner | Not authoritative. See the note on file location at the end of this report |
| `docs/MASTER_PRODUCT_ARCHITECTURE.md` | Untracked; copied on 2026-12-08 | It *is* the Directive |

### 3.5 Frontend facts relevant to the backend (read-only)

- Tokens are kept **in memory only**, by design ("reloading or closing the tab ends the browser-side
  session"; `frontend/src/lib/api/token-store.ts`, Madina's decision of 2026-11-28). The `TokenStore`
  interface allows the storage strategy to be swapped later.
- The only thing kept in localStorage is the interface language.
- Query keys include the business id (12 uses in `lib/query-keys.ts`), so cached data is already separated per
  shop.
- There is a `/businesses` list page. There is no persistent shop switcher in the layout.

---

## 4. Recommended Account and Multi-Business Architecture

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-4.1 | One trader account, many shops (§3.1–3.4) | Supported. A user can create any number of businesses and is the owner of each (`business_service.create_business`) | None | Keep it. Shop limits per subscription will be decided later (§21) | — |
| F-4.2 | Switch shops without signing in again (§3.5) | The business id is in every URL. `GET /me` returns all memberships | No server-side gap. The frontend has no persistent switcher | Keep shop selection **on the client** (stateless). **Do not** add a server-side "current business" to the session: it would mix shops across browser tabs. Details in F-4.5 | TEAM |
| F-4.3 | Data isolation (§3.7, §18) | Membership is checked on every call. Composite foreign keys exist in Module 02 | None for today's tables | Every new table follows the same rule: `business_id NOT NULL` plus composite foreign keys plus authorization in the service layer. Cross-tenant tests are required for every endpoint (§16) | — |
| F-4.4 | Same account on several devices (§3.6) | Several sessions per user are allowed | Sessions cannot be managed (see §10 and F-14.2) | Module 01.1 adds the device and session API | — |
| F-4.5 | A clear Business Selector (§3) | — | Opening the app on a second device does not remember the last shop | **Optional:** add `users.last_business_id` (nullable), updated by `PUT /me/last-business`, so the app reopens the last shop on any device. Read it through `GET /me`. Skip this if localStorage on each device is enough (a shop id is not a secret) | **PO** (low) |
| F-4.6 | Platform administrators separate from shop accounts (§11) | No admin concept exists | Support-assisted recovery (§20) needs a trusted operator | **Never** model admins as `business_members`. Module 01.1 gives support a **command-line tool** run on the server, with every use audited, for recovery only. A real admin console is future work, with its own users, MFA and audit | **PO** |
| F-4.7 | Seller hidden, kept for a future tier (§13) | Seller role, endpoints and tests exist | Seller is still fully active | Add a feature switch (§10, F-10.6) | **PO** |
| F-4.8 | Employees separate from users (§4, §13) | No employees table | — | A separate `employees` table with **no** foreign key to `users` and no credentials (§5) | — |

---

## 5. Employee Management Architecture

**Placement:** a new module, "Employees & Payroll" (§12). Not part of Module 01.1.

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-5.1 | Employees: add, edit, deactivate, history (§5) | Nothing exists | Whole feature missing | Add the `employees` table and API below | PO (module scope) |
| F-5.2 | Sensitive data protected (§5) | Only the owner role exists in practice | — | Phone, salary and notes are visible only with `employee:read` (owner). Never written to logs (field names only, as today). If a staff tier returns, sellers get no employee permissions | — |
| F-5.3 | Each employee belongs to exactly one business (§5) | — | — | `business_id NOT NULL`. The same person in two shops = two records | — |
| F-5.4 | "View employee history" (§5) | Audit goes to logs only | History needs persistent storage | Field changes go to the persistent audit table (F-15.6). Salary changes go to dated salary terms (§6), never overwritten | PO (audit table) |
| F-5.5 | Employees vs authenticated sellers must not be confused (§4) | Sellers are `users` + `business_members` | — | No automatic link. If a staff tier returns, an *optional* `employees.user_id` link can be added later, with approval | — |

**Proposed `employees` schema** (recommendation):

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| business_id | uuid NOT NULL → businesses | `UNIQUE(business_id,id)` so other tables can use composite foreign keys |
| full_name | varchar(120) NOT NULL | not blank |
| phone | varchar(16) NULL | E.164 if given. **Not unique** (it is not a login) |
| job_title | varchar(80) NULL | |
| employment_start_date | date NOT NULL | |
| employment_end_date | date NULL | ≥ start date. Set when the employee is deactivated |
| status | varchar(20) | `active` or `inactive` (CHECK) |
| notes | varchar(2000) NULL | |
| created_by, updated_by | uuid → users | |
| created_at, updated_at, version | | optimistic locking |

Salary is **not** a column on this table. It lives in `employee_salary_terms` (§6), so a raise never overwrites
history.

---

## 6. Payroll and Salary Advance Architecture

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-6.1 | Monthly salary, several payments per month, automatic remaining amount (§6) | Nothing exists | — | An append-only ledger per employee, plus salary periods (below) | PO |
| F-6.2 | Keep obligation, advance, payment and remaining payable separate (§6) | — | — | Each has its own transaction type. Remaining payable is **always calculated**, never stored as an editable number | — |
| F-6.3 | Each advance has amount, date, method, description, business, employee, who recorded it, timestamp (§6) | — | — | All are columns on `employee_transactions` | — |
| F-6.4 | Never overwrite. Keep full history (§6, §17.7) | — | — | Append-only. Mistakes are corrected with a `reversal` row (`reverses_id` unique) | — |
| F-6.5 | Do not count the same payment twice in expenses or cash (§6) | — | Conflicts with the "salaries" expense category (F-2.2) | Payroll **owns** salary expense (accrual) and salary cash out (advances and payments). Reports read them from Payroll only | PO |
| F-6.6 | Salary payment frequency (§5) | — | Only monthly salaries are specified | Support **monthly** only in the first version, and keep a `frequency` column for later | PO |

**Proposed model:**

- `employee_salary_terms`: id, business_id, employee_id, monthly_amount NUMERIC(19,4) > 0, currency,
  frequency (`monthly`), effective_from date, created_by. Rows are never edited; a new rule starts from a new date.
- `payroll_periods`: id, business_id, employee_id, period (first day of the month), salary_obligation
  NUMERIC (taken from the terms, **approved by the trader**), status `open → approved → closed`, approved_by,
  approved_at. Unique `(business_id, employee_id, period)`. The trader can see and approve the calculation (§7).
- `employee_transactions` (the ledger): id, business_id, employee_id, period_id NULL, type, amount > 0,
  currency, occurred_on, payment_method (`cash|card|bank_transfer|other`, for cash types), description,
  approval_status, `reverses_id` unique NULL, recorded_by, created_at.
  Types:
  - `salary_advance`: cash out; reduces salary payable.
  - `salary_payment`: cash out; reduces salary payable.
  - `deduction`: approved by the trader, with a reason; reduces payable; no cash movement.
  - `money_taken`: cash out; becomes **employee debt**; does **not** reduce salary unless converted.
  - `goods_taken`: no cash movement; employee debt (or another category); has a linked stock movement (§8).
  - `debt_repayment`: cash in; reduces employee debt.
  - `debt_to_salary_offset`: trader-approved; moves an amount from employee debt into a deduction.
  - `reversal`.

**Calculations** (each one shown on screen, §9):

```
salary_payable(period) = obligation − Σadvances − Σpayments − Σapproved deductions   (reversals subtract)
employee_debt          = Σmoney_taken + Σgoods_taken(debt) − Σdebt_repayment − Σoffsets
payroll_expense(period)= approved obligation of the period   (accrual: belongs to the period worked)
payroll_cash_out(range)= Σadvances + Σpayments by occurred_on (cash basis)
```

Directive example (§6, §9): obligation 3,000, advances 500 + 300 + 200 = 1,000 → remaining 2,000. A final
payment of 2,000 → remaining 0. Expense for the period = 3,000, counted **once**. Cash out = 3,000, spread over
the payment dates.

Payroll endpoints (outline; full contracts will be in that module's spec):

| Method | URL | Permission | Purpose |
|---|---|---|---|
| GET, POST | `/businesses/{b}/employees` | employee:read, employee:manage | List and add employees (§5) |
| GET, PATCH | `/businesses/{b}/employees/{e}` | employee:read, employee:manage | View and edit an employee (§5) |
| POST | `/businesses/{b}/employees/{e}/deactivate`, `/restore` | employee:manage | Deactivate without deleting (§5) |
| GET, POST | `/businesses/{b}/employees/{e}/salary-terms` | payroll:read, payroll:manage | Assign or change a salary with history (§6) |
| GET | `/businesses/{b}/employees/{e}/ledger` | payroll:read | Full transaction history (§6) |
| POST | `/businesses/{b}/employees/{e}/transactions` | payroll:manage | Record an advance, payment, money taken, repayment, etc. (§6, §8) |
| POST | `/businesses/{b}/employee-transactions/{t}/reverse` | payroll:manage | Correct a mistake without deleting (§17.8) |
| GET, POST | `/businesses/{b}/payroll-periods` (+ `/{p}/approve`, `/{p}/close`) | payroll:read, payroll:manage | Monthly calculation that the trader inspects and approves (§7, §9) |
| GET | `/businesses/{b}/payroll-report?period=` | payroll:read | Payroll report (§9) |

---

## 7. Attendance Architecture

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-7.1 | Record attendance, absence, approved leave, other statuses (§7) | — | — | `attendance_records`: business_id, employee_id, work_date, status (`present`, `absent`, `approved_leave`, `sick`, `day_off`, `other`), note, recorded_by. Unique `(employee_id, work_date)` | PO (status list) |
| F-7.2 | Attendance summaries (§7) | — | — | A calculated per-period summary (counts by status), shown with the payroll period | — |
| F-7.3 | **No automatic salary deductions** without an approved, configured policy (§7) | — | — | Attendance **never** creates a deduction. A deduction is always a separate transaction, approved by the trader, that may *cite* attendance as its reason. Configurable policies come later, as a separate approval | — |
| F-7.4 | Changes are traceable; deductions reversed by adjustment (§7) | — | Is correcting attendance itself an edit or a reversal? | Attendance is an operational record, not a financial one. Allow edits **with an audit entry** (old and new status). Financial deductions are only corrected by reversal | PO |
| F-7.5 | No hard-coded labour-law assumptions (§7) | — | — | No built-in penalties, overtime or working-day rules in the first version | — |

Endpoints: `GET /businesses/{b}/attendance?employee_id&from&to` (payroll:read);
`PUT /businesses/{b}/employees/{e}/attendance/{date}` (payroll:manage; creates or replaces that day, audited);
`GET /businesses/{b}/attendance/summary?period=` (payroll:read).

---

## 8. Employee Money and Goods Transactions

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-8.1 | Money taken, goods taken, advance and other debts are different things (§8) | — | — | Separate transaction types (§6) | — |
| F-8.2 | Goods taken: products, quantities, **stock movement**, valuation, category (§8) | No stock yet. The Module 03 draft reserves only `sale` and `sale_return` | No movement type for this | Module 03 reserves `employee_issue` (and `employee_issue_reversal`). The movement is valued at **WAC cost**. A `goods_taken` transaction holds the cost value and links to the movement (same business, composite foreign key) | **PENDING USER APPROVAL** (already listed for the Module 03 revision) |
| F-8.3 | Category: employee debt, personal purchase or other (§8) | — | **Open:** is a personal purchase charged at **cost** or at the **selling price**? | Recommendation: *debt* is valued at cost. A *personal purchase* is a **sale** in Module 04 (revenue at the agreed price, cost of goods at WAC) and should be recorded there, not as an employee transaction | **PO** |
| F-8.4 | No automatic deduction from salary (§8) | — | — | Only a `debt_to_salary_offset` explicitly approved by the trader moves debt into salary | — |
| F-8.5 | No double-counting between stock, employee balances and payroll expense (§8) | — | — | Goods taken as debt: stock value goes down, employee receivable goes up. **No expense.** If the debt is later written off, a `write_off` adds an expense once. Money taken: cash goes down, receivable goes up. **No expense** | PO (write-off rule) |
| F-8.6 | Approval status of money taken (§8) | — | — | `approval_status` (`approved` or `pending`). Only approved rows count in the balances | PO |

---

## 9. Expense Management Architecture

**Placement:** Module 06 "Expenses", already on the roadmap. The Directive refines its content.

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-9.1 | Fields: business, category, amount, currency, date, method, description, optional document reference, created by, created at (§10) | Nothing exists | — | `expenses` table (below) | — |
| F-9.2 | Default category list (§10) | — | — | `expense_categories`: built-in defaults (rent, electricity, water, internet, transport, delivery, repairs, packaging, cleaning, taxes_fees, software, other) plus categories the trader adds per business | PO (list) |
| F-9.3 | "Employee salaries" as an expense category (§10) | — | **Would double-count payroll** (F-2.2, F-6.5) | Leave it out of Expenses. Reports show "Payroll" as its own line, taken from Payroll | **PO** |
| F-9.4 | Paid vs unpaid. Unpaid ≠ cash (§10) | — | — | `payment_status` is `unpaid` or `paid`. Paying an unpaid expense later records an `expense_payment` (cash out). It does **not** create a second expense | PO |
| F-9.5 | Recurring vs one-time (§10) | — | — | `recurring_expense_templates` (category, amount, day of month). Each month the app **suggests** a draft expense and the trader confirms it. Nothing is posted automatically | PO |
| F-9.6 | Optional attachment (§10) | No file storage exists (Module 01 stores only a logo URL) | Uploading files needs storage | First version: `document_reference` text only. Uploads are a separate decision (storage, size, virus scanning) | PO |
| F-9.7 | Period, e.g. "December" (§10) | — | — | `period_month date NULL`: the month the cost belongs to, separate from the payment date | — |
| F-9.8 | Corrections (§17.8) | — | — | An expense is voided (`status=voided` with a reason, audited), never deleted. Editing a recorded expense is **not** allowed: void it and create a new one | PO |

`expenses`: id, business_id, category_id (composite FK), amount NUMERIC(19,4) > 0, currency, expense_date,
period_month, payment_status, payment_method NULL, paid_at NULL, description, document_reference,
recurring_template_id NULL, status (`recorded` or `voided`), void_reason, created_by, created_at, version.

---

## 10. Module 01.1 Implementation Plan

**Goal:** account, session and recovery features from the Directive (§11, §13, §19, §20). Strictly
**additive**: no tables, columns or endpoints are removed.

| # | Item | Directive | Summary | Approval |
|---|---|---|---|---|
| 01.1-A | Device sessions | §19 | List my sessions, revoke one, revoke all others. Optional device label. Idle expiry. Mark the current session | PO (expiry values) |
| 01.1-B | Persistent sign-in (refresh cookie) | §19 | `HttpOnly; Secure; SameSite` cookie holding the refresh token, scoped to `/api/v1/auth`. The access token stays in memory. CSRF defence: requests must carry `X-Requested-With`, and the `Origin` must be allowed. The body-based refresh stays available during a transition | **PO + TEAM** (blocker: domains) |
| 01.1-C | Password recovery | §20 | Request code by SMS, verify it, reset the password. Sending SMS goes through a **provider interface**. Until a real provider is chosen, only a dev/test provider exists and the feature is **disabled in production**. Support-assisted recovery via a command-line tool | **PO** (provider, support procedure) |
| 01.1-D | Rate limiting | §18, §20 | Shared rate limits in PostgreSQL (buckets per IP and per phone/account) for register, login, refresh, recovery and sends. The per-account lockout becomes progressive backoff (F-15.3) | TEAM |
| 01.1-E | Persistent audit log | §17.9, §18, §20 | `audit_events` table, append-only, written **in the same transaction** as the change. The logging recorder stays as a second output | **PO** (open question 4 in the Module 01 spec) |
| 01.1-F | Hide Seller login | §13 | Global setting `FINLEDIQ_STAFF_ACCOUNTS_ENABLED` (default **false**) | **PO** (existing sellers) |
| 01.1-G | Business Selector support | §3, §11 | No new endpoint is required. Optional `last_business_id` (F-4.5). Document the client-side selection contract | PO (optional part) |
| 01.1-H | Trusted proxy and client IP | §19 (devices) | Setting for trusted proxy addresses, so `X-Forwarded-For` is honoured only from known proxies. Update `ip_address` and `last_used_at` on refresh | TEAM |
| 01.1-I | Document updates | — | Update ARCHITECTURE §1 and §5, MODULES.md, the Module 01 spec (BR-01, open questions 1/4/7) and the API contract | PO approves the wording |

### 10.1 Hiding Seller login (01.1-F): proposal

When `staff_accounts_enabled = false`:

1. `POST /members` (create seller), `POST /members/{id}/reset-password`, and `PATCH /members/{id}` with
   `status=active` return **404** `FEATURE_NOT_AVAILABLE`. Endpoints that are hidden from the API should not
   advertise themselves. They are left out of the OpenAPI document.
2. `BusinessAccessService.authorize()` treats a **seller** membership as *no access* (404). This keeps
   **existing** seller accounts from reaching any shop data, even with a valid token. Their memberships stay
   in the database unchanged.
3. Sign-in still works for those users (we never reveal which accounts exist), but `GET /me` lists no
   businesses for a seller-only user.
4. The owner can still **list** and **deactivate** sellers (`GET /members`, `PATCH` to `deactivated`), so
   existing records can be cleaned up.
5. When the setting is `true`, today's behaviour is restored exactly. The current Seller tests run in that
   mode, and new tests cover the hidden mode.

**Existing seller records:** the number in any shared or production database is **unknown**. Backend does not
query real data without permission. **Option A (recommended):** do not migrate any data; rule 2 blocks access.
**Option B:** a one-off migration step deactivates seller memberships. That changes records, so it needs
explicit approval.

### 10.2 Session and recovery API (proposed contracts)

All endpoints are under `/api/v1`. Errors use the standard envelope. "Auth: Bearer" means the access token
plus the session-row check. Business authorization: **not applicable** (these concern the account, not a shop).

| # | Method, URL | Auth | Request | Response | Validation | Errors | Why it exists |
|---|---|---|---|---|---|---|---|
| S-1 | GET `/me/sessions` | Bearer | — | 200 `{items:[{id, device_label, user_agent_summary, ip_address_masked, created_at, last_used_at, expires_at, idle_expires_at, current: bool}]}`. Active sessions only, newest first | — | 401 | §19 "account page shows active sessions" |
| S-2 | DELETE `/me/sessions/{session_id}` | Bearer | — | 204 (idempotent; also 204 if already revoked) | The session must belong to the caller | 401, 404 (not the caller's, or unknown) | §19 "revoke a specific device", lost or stolen device |
| S-3 | POST `/me/sessions/revoke-others` | Bearer | — | 200 `{revoked: n}` | — | 401 | §19 "revoke all other sessions" |
| S-4 | PATCH `/me/sessions/current` | Bearer | `{device_label: str ≤ 60}` | 200 session | Trimmed, not blank | 401, 422 | Lets the trader recognise devices ("Shop tablet"). **Optional**: drop it if user-agent parsing is enough |
| S-5 | POST `/auth/refresh` (changed) | Refresh cookie **or** body token | `{}` or `{refresh_token}` | 200 `TokenPair`. With a cookie: `refresh_token` is not in the body and a new `Set-Cookie` is sent | Requires `X-Requested-With` when the cookie is used | 401 `INVALID_REFRESH_TOKEN`, `SESSION_EXPIRED` (idle or absolute), 403 `CSRF_CHECK_FAILED`, 429 | §19 stay signed in without localStorage |
| S-6 | POST `/auth/logout` (changed) | Cookie or body | as today | 204 and the cookie is cleared | — | 400, 422 | Unchanged purpose |
| R-1 | POST `/auth/password-recovery/request` | Public | `{phone}` | **202 always** `{resend_after_seconds}` | Phone normalized. Invalid format → still 202 (prevents account enumeration) | 429 (rate limit per IP, uniform), 503 `RECOVERY_UNAVAILABLE` (no provider configured; the same for every phone) | §20 SMS recovery |
| R-2 | POST `/auth/password-recovery/verify` | Public | `{phone, code}` | 200 `{reset_token, expires_in}` (single use, 10 min) | 6 digits | 400 `INVALID_RECOVERY_CODE` (the same for an unknown phone, a wrong code or an expired code), 429 | Checks the code before a new password is chosen |
| R-3 | POST `/auth/password-recovery/reset` | Public (reset token) | `{reset_token, new_password}` | 204 | Password policy, as at registration | 400 `INVALID_RESET_TOKEN`, 422 `WEAK_PASSWORD` | §20 reset, then **all sessions revoked** and the lockout cleared |
| — | Support CLI `python -m app.cli.support_reset --phone …` | Server shell only | The operator enters a case reference | Prints a single-use temporary password. Sets `must_change_password` and revokes all sessions | Requires `--case-ref` | — | §20 support-assisted recovery, without creating an admin web surface |

**Recovery rules (proposed defaults):**

- Code: 6 digits, stored as an HMAC-SHA-256 hash with a server secret, valid **10 min**, at most **5 attempts**
  per code. Requesting a new code invalidates the previous one.
- Limits: resend after **60 s**; at most **5 codes per phone per 24 h**; per-IP limits.
- Every request, verification, reset and support reset is audited (field names only, phone masked).
- The response time for unknown numbers is made uniform by sending the SMS **after** the response (a
  background task or queue) and doing the same database work in both cases.

### 10.3 Migration proposal: `0004_mini_account_security`

All changes are additive. The model ↔ migration diff test and a downgrade/upgrade round trip run on the test
database only.

| Change | Detail |
|---|---|
| `auth_sessions` + `device_label varchar(60) NULL`, `last_ip_address varchar(45) NULL` | Existing rows: NULL |
| Idle expiry | Calculated from `last_used_at` + `session_idle_timeout_days` (setting). No column needed. Index on `(user_id, revoked_at)` |
| `password_recovery_challenges` | id, user_id NULL (NULL for unknown phone numbers, to keep the work uniform), phone_hash, code_hash, attempts, expires_at, consumed_at, created_ip, created_at. Index `(phone_hash, created_at)` |
| `password_reset_tokens` | id, user_id, token_hash UNIQUE, expires_at, consumed_at |
| `rate_limit_buckets` | key varchar(200) PK, window_start, count. Cleaned up periodically |
| `audit_events` (if 01.1-E is approved) | id, occurred_at, actor_user_id NULL, business_id NULL, action, entity_type, entity_id, changed_fields text[], request_id, ip_masked. **No values.** The application role cannot UPDATE or DELETE it (a trigger rejects it) |
| `users.last_business_id uuid NULL` (if F-4.5 is approved) | FK → businesses, ON DELETE SET NULL |

**Consequence:** the draft Module 03 migration moves to `0005`.

### 10.4 Implementation order inside 01.1

D (rate limits) → E (audit) → H (proxy and IP) → A (sessions) → B (cookie) → C (recovery, using A/D/E) →
F (Seller hiding) → G → I (documents). Each step has its own tests. Seller hiding comes late, so the current
Seller tests stay green while other parts are built.

---

## 11. Module 02 Compatibility

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-11.1 | Preserve Module 02; do not rebuild it (§12) | Implemented and tested | None | No functional change in 01.1 | — |
| F-11.2 | The catalogue is scoped to the selected shop (§12) | Every product route is `/businesses/{b}/…`, and frontend query keys include the business id | None | — | — |
| F-11.3 | Seller hiding (§13) | The seller has `product:read`, and responses strip cost prices | Once sellers are hidden, that path is inactive | Keep the code. Tests run with the staff setting on | — |
| F-11.4 | Integration with inventory (§12) | `PRODUCT_UNIT_CHANGE` guard hook. `ProductCatalog` | Unit-change race (§3.3) | Fix when Module 03 starts (Module 03 draft M02-A…E). Not part of 01.1 | PO (with Module 03) |
| F-11.5 | `products.purchase_price` vs purchase costs | It is a manually entered reference price | — | Stays manual. Module 03 does not overwrite it (draft U-05b) | PO (with Module 03) |

---

## 12. Modules 03–07 Roadmap

**Fact:** [`MODULES.md`](MODULES.md) proposes 03 Purchases & Stock, 04 Sales & Checkout, 05 Customers & Debts,
06 Expenses, 07 Daily Report. Its own text says these are **proposals**, without detailed requirements. The
Directive asks us to place Employees and Payroll (§16) and not to invent the scope of 05–07.

**Gap:** Employees and Payroll do not appear. Module 04 assumes seller checkout (F-2.1). "Daily Report" is
narrower than the reports the Directive lists (P&L, cash flow, debts, payroll).

**Recommended roadmap** (PO approval required; it changes the number of modules from 7 to 8):

| # | Module | Depends on | Why here |
|---|---|---|---|
| 01 | Business Account & Access | — | done |
| **01.1** | **Account security & shop switching** | 01 | approved order |
| 02 | Products & Barcodes | 01 | done |
| 03 | Purchases & Stock (with `employee_issue` reserved) | 01, 02 | approved order |
| 04 | Sales (internal recording; who records sales decided by F-2.1) | 01–03 | needs stock |
| 05 | Customers & Debts | 04 | debts come from credit sales |
| 06 | Expenses | 01 | independent; **could move before 04** |
| **07** | **Employees & Payroll** (employees, salary terms, ledger, attendance, goods and money taken) | 01, 03 (goods taken), 06 (not counting salaries twice in reports) | needs stock and the expense boundary |
| 08 | Reports (daily summary, P&L, cash flow, debts, payroll) | 04–07 | combines everything |

**Alternative (keeps seven modules):** merge Employees & Payroll into 06 as "Expenses & Payroll". This is
**not recommended**: it makes one module too large, and the two features depend on different modules.

**Alternative (employees earlier):** build employee records only (no payroll) before Module 03, so receipts can
link to an `employee_id` straight away. This is not recommended: the free-text note that is pending approval
is enough until Module 07.

---

## 13. Database Schema Proposal (summary)

Conventions for all new tables:

- UUID primary keys;
- `business_id NOT NULL`;
- `UNIQUE(business_id,id)` wherever another table will use a composite foreign key;
- money as `NUMERIC(19,4)` with a currency column;
- enumerations as `VARCHAR` + `CHECK`;
- `created_by` / `recorded_by` → users;
- TIMESTAMPTZ in UTC;
- financial tables are append-only, with corrections by reversal or void;
- optimistic `version` columns on editable master data.

| Table | Module | Section |
|---|---|---|
| `auth_sessions` (+columns), `password_recovery_challenges`, `password_reset_tokens`, `rate_limit_buckets`, `audit_events`, `users.last_business_id` (optional) | 01.1 | §10.3 |
| suppliers, purchases, purchase_items, goods_receipts(+items), stock_balances, stock_movements (+`employee_issue`), stock_adjustments(+items), supplier_payments, document_counters, idempotency_keys | 03 | Module 03 draft §5 |
| sales, sale_lines, sale_payments | 04 | later |
| customers, customer_debt_transactions | 05 | later |
| expense_categories, expenses, expense_payments, recurring_expense_templates | 06 | §9 |
| employees, employee_salary_terms, payroll_periods, employee_transactions, attendance_records | 07 | §5–§8 |

Shared building blocks proposed in the Module 03 draft (`document_counters`, `idempotency_keys`) should be
**general-purpose**, not specific to purchases, because Modules 04–07 need them too.

---

## 14. API Contract Proposal

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-14.1 | For each endpoint: method, URL, request, response, authentication, business authorization, validation, errors, purpose (§22) | Module 01 and 02 contracts are in `docs/api/` | Module 03 draft lacks "why it exists" (already noted) | Every new contract gets a "Purpose" column. Module 01.1 contracts are in §10.2 | — |
| F-14.2 | Session API (§19) | Not present | — | S-1…S-6 (§10.2) | PO |
| F-14.3 | Recovery API (§20) | Not present | — | R-1…R-3 plus the support CLI (§10.2) | PO |
| F-14.4 | Business Selector API (§3) | `GET /me` and `GET /businesses` already sufficient | — | **No new endpoint.** Optional `PUT /me/last-business` `{business_id}` → 204. It requires an active membership, otherwise 404. Purpose: reopen the last shop on any device | PO (optional) |
| F-14.5 | Don't create endpoints just because they sound useful (§22) | — | — | S-4 (device label) and F-4.5 are marked **optional** for that reason | PO |
| F-14.6 | Hidden Seller endpoints are safe (§13) | They are fully active | — | §10.1: 404 `FEATURE_NOT_AVAILABLE` and left out of OpenAPI while the setting is off | PO |

The Employees/Payroll and Expenses endpoints (§6, §7, §9) are **outlines**. Their full request, response and
error contracts will be written in their own module specs before implementation (§23: frontend and backend
agree first).

---

## 15. Security and Tenant Isolation Review

| ID | Directive | Fact | Gap | Action | Approval |
|---|---|---|---|---|---|
| F-15.1 | Identity, membership, permission and business scope checked on each request (§18) | Done (`authorize()` on every business route; session row checked on every request) | None | Keep. Add a test that lists every route and asserts it is protected (one already exists for Modules 01 and 02) | — |
| F-15.2 | Ownership of referenced resources is validated (§18) | Composite foreign keys plus service checks in Module 02 | — | Same rule for every new module | — |
| F-15.3 | Rate limiting and abuse prevention (§18) | Per-account lockout only. **Anyone who knows a trader's phone can lock them out** (5 wrong passwords → 15 min, repeatable). No limits on register or refresh | **Abuse risk** | Limits per IP and per IP+phone in PostgreSQL. Progressive per-account delay instead of a hard lock, or a lock that ignores a device which has signed in successfully before (needs a device cookie). Cap registrations per IP | TEAM (PO informed) |
| F-15.4 | Secure token storage (§19) | Memory only (no long-lived secret on disk). Refresh token sent in the JSON body | Contradicts "stay signed in" | 01.1-B HttpOnly cookie | PO + TEAM |
| F-15.5 | Refresh-token reuse detection (§19) | Detects reuse of the **immediately previous** token only. Older stolen tokens just fail, without revoking the session | Partial | Track a token family: keep the hashes of every rotated token per session (`auth_refresh_tokens` history) or a generation counter, and revoke on any reuse. Allow a **10-second grace** for the previous token, so two browser tabs refreshing at once don't sign the user out | TEAM |
| F-15.6 | Audit logging (§17.9, §18, §20) | Log lines only, emitted **after** commit, so a crash between commit and log loses the event | Gap | 01.1-E persistent table written in the same transaction | PO |
| F-15.7 | Idle and absolute expiry (§19) | Absolute 30 days. **No idle expiry** | Gap | Proposal: idle **14 days**, absolute **30 days** (unchanged). Signing in again is quick, and shop devices are used daily | **PO** |
| F-15.8 | Password change invalidates sessions per policy (§19) | Change: other sessions revoked. Seller reset: all revoked | Recovery reset not implemented | Recovery reset revokes **all** sessions (§20) | — |
| F-15.9 | Platform admins separate (§11) | None exist | — | Support CLI only (F-4.6). No admin endpoints in the public API | PO |
| F-15.10 | Account enumeration (§20) | Login already behaves the same for unknown numbers. **Register returns 409 `PHONE_ALREADY_REGISTERED`**, which reveals that an account exists | **Conflicts with §20's spirit** | Option: register responds generically and sends an SMS to the existing owner (needs SMS). For now, rate-limit register (F-15.3) and accept the remaining risk until SMS exists | **PO** |
| F-15.11 | Client IP for devices (§19) | Proxy IP recorded when behind a proxy | Device list would be misleading | 01.1-H trusted-proxy setting | TEAM |
| F-15.12 | No secrets exposed (§24) | Secrets come from the environment; the default is production; logs contain no values | — | The SMS provider key and the recovery HMAC secret follow the same rule (required when deployed) | — |
| F-15.13 | CORS with credentials | `allow_credentials=True` for configured origins | With cookies this becomes security-relevant | Explicit origin list only (no wildcard), checked at startup, plus the CSRF header (01.1-B) | TEAM |

**Security acceptance criteria (Module 01.1):**

- **SEC-1** A revoked session (S-2, S-3, recovery reset) cannot use its access token on the very next request
  or its refresh token at any time.
- **SEC-2** Idle and absolute expiry are enforced on refresh and on every request.
- **SEC-3** Recovery responses for registered and unknown phone numbers are identical in status, body and
  headers. Timing differences are below the test's tolerance (no SMS is sent inline).
- **SEC-4** Codes and reset tokens are single use and expire. A sixth attempt fails even with the right code.
- **SEC-5** No plain code, token, password or phone appears in logs or audit records.
- **SEC-6** Rate limits hold across several worker processes (they are stored in the database).
- **SEC-7** With staff accounts disabled, a seller with a valid token gets 404 on every business route, and
  the create, reset and reactivate seller endpoints return 404.
- **SEC-8** With the refresh cookie, a cross-site refresh without the CSRF header gets 403. The cookie is
  `HttpOnly; Secure`, with SameSite as approved, and scoped to the auth path.
- **SEC-9** A user cannot list or revoke another user's sessions (404).
- **SEC-10** Every existing Module 01 and Module 02 security test still passes.

---

## 16. Financial Integrity Review

**The rules from Directive §17 and their status:**

| # | Rule | Today | Future modules |
|---|---|---|---|
| 1–2 | NUMERIC and Decimal; never floats | ✓ (`schemas/money.py`; the API rejects JSON numbers) | Reuse |
| 3 | Explicit currency | ✓ (a currency is stored next to every amount; the base currency locks once products exist) | Business base currency only (Module 03 proposal) |
| 4 | Prevent double-counting | n/a yet | The rule set below |
| 5 | Keep revenue, expenses, inventory, employee liabilities and cash separate | n/a | Each has its own subledger with one owner |
| 6–8 | History; never overwrite; reversals | Module 02 deactivates instead of deleting | Append-only financial tables |
| 9 | Audit | Logs only | 01.1-E |
| 10 | Every record scoped to a business | ✓ | Reuse |
| 11 | DB transactions for multi-record changes | ✓ (services commit once) | Reuse, with a documented lock order |
| 12 | Consistent accounting rules | Not documented | **Write them down and approve them (below)** |

**Proposed accounting model (PO approval required):**

- **No general ledger in Mini.** Each module keeps a **subledger** with a single owner: stock, supplier
  payables, customer receivables, employee balances, expenses, cash movements. Reports are built from these
  according to written rules. A double-entry general ledger can be added later on top of the same records,
  which also covers the country-specific extension point (§17).
- **Profit and loss (accrual, by period):**
  revenue (sales) − cost of goods sold (WAC at sale) = **gross profit**; minus operating expenses (by
  `period_month`, paid or unpaid) minus payroll expense (approved obligation of the period) minus write-offs
  = **net profit**.
- **Cash flow (cash basis, by date):**
  - in = paid sales, customer debt repayments, employee debt repayments;
  - out = supplier payments, paid expenses and expense payments, salary advances and payments, money taken
    by employees.
- **Never expenses:** purchases (they are inventory), supplier payments (they settle a payable), employee
  advances (they settle payroll), goods or money taken by employees (they create a receivable).

**Accounting test matrix (each test checks that every report adds up after every scenario):**

| # | Scenario | Expected |
|---|---|---|
| A-1 | Purchase received 1,000, then paid 1,000 | Inventory +1,000. Payable +1,000 then 0. Cash −1,000. **Expense 0** |
| A-2 | Partial payment 400 of 1,000 | Payable 600. Cash −400 |
| A-3 | Sale of goods with WAC cost 600 for 900, paid | Revenue 900, cost of goods 600, gross profit 300, cash +900, inventory −600 |
| A-4 | Rent 2,000 recorded unpaid in December, paid in January | December expense 2,000, December cash 0. January cash −2,000, January expense 0 |
| A-5 | Salary 3,000. Advances 500 + 300 + 200. Final payment 2,000 | Payroll expense 3,000 (once). Cash −3,000. Payable 0. **No Expenses-module entry** |
| A-6 | Employee takes goods (cost 150) as debt | Inventory −150, employee receivable +150, expense 0, payroll unchanged |
| A-7 | The trader approves offsetting the 150 debt against salary | Receivable 0, salary payable −150. Expense unchanged (still 3,000) |
| A-8 | Employee takes 200 cash, approved as debt | Cash −200, receivable +200, expense 0 |
| A-9 | An advance is recorded twice by mistake, then reversed | Net effect of one advance. The history shows both rows plus the reversal |
| A-10 | Goods receipt reversed | Inventory and payable return to their earlier values. The stock movement ledger equals the balance |
| A-11 | Expense voided | It disappears from expense and cash totals and stays visible in the history |
| A-12 | Two shops of one trader | Every total above is calculated per shop. Nothing leaks between them |
| A-13 | Trader records their FINLEDIQ subscription fee | Ordinary "software" expense. Platform billing records are untouched |

---

## 17. Backend Implementation Sequence

1. **Decisions** (closing summary, items 1–8) → update the Mini documents (01.1-I).
2. **Module 01.1** in the order of §10.4. Migration `0004`. Updated API contract in
   `docs/api/mini-module-01-business-account-access.md`. Full suite, typecheck, lint, and migration round trip
   on `finlediq_test` only.
3. Module 01.1 frontend (Madina), then integration, then acceptance.
4. **Module 03**: revise the draft spec (the six PENDING USER APPROVAL items, migration `0005`, general-purpose
   counters and idempotency, the M02 race fix), approval, implementation.
5. Modules 04 → 05 → 06 → 07 (Employees & Payroll) → 08 (Reports), each with its spec approved first.
   F-2.1 must be decided before Module 04.

Dependencies: SMS recovery cannot go to **production** until a provider is chosen, but all of 01.1 can be built
and tested with the dev provider. The cookie mode (01.1-B) needs the deployment domains.

---

## 18. Required Frontend Coordination (Madina)

| Item | What the frontend needs | Blocking for |
|---|---|---|
| Shop switcher | A persistent switcher in the layout, fed by `GET /me`. On switch: route to `/b/{id}`, keep cached data per shop (already keyed by business id), and never show the previous shop's data while loading | 01.1-G |
| Token storage change | Replace the memory store with cookie-based refresh (`credentials: "include"`, `X-Requested-With`). Restore the session on reload by calling `/auth/refresh` at startup. Uses the existing `TokenStore` interface | 01.1-B; **reverses the decision of 2026-11-28 (needs Madina's agreement)** |
| Devices screen | List, label (optional), revoke one, revoke all others. Mark "this device" | 01.1-A |
| Password recovery | Three steps (phone → code → new password). Generic messages. A resend timer from `resend_after_seconds`. Clear "SMS unavailable" message on 503 | 01.1-C |
| Hide Staff | Remove the Staff navigation and seller screens while staff accounts are disabled. Exposing the setting to the frontend through `GET /me` (`features.staff_accounts`) is **proposed** | 01.1-F |
| i18n | New tg, ru and en keys for all of the above, plus new error codes | all |
| Contracts first | Every 01.1 contract is agreed before implementation (§23) | all |

---

## 19. Risks and Open Questions

### 19.1 Risks

| Risk | Impact | Mitigation |
|---|---|---|
| R-1 Mini documents contradict the Directive | Wrong implementation | Update the documents first (01.1-I) |
| R-2 No SMS provider | Recovery cannot ship to production | Provider interface plus support CLI. Feature off in production until a provider is integrated (§20: "do not claim it works") |
| R-3 Cookie mode depends on domains | Cross-site cookies are blocked by browsers | Serve the frontend and API from the same site (for example `app.` and `api.` under one domain). Decide before 01.1-B |
| R-4 Hiding Seller with active sellers | Lost access for shops that rely on them, or data exposure if not hidden properly | Authorization-level block (§10.1). Data audit with permission. Decide F-2.1 |
| R-5 Lockout abuse | A trader locked out by a stranger | F-15.3 |
| R-6 Scope growth (employees, payroll, expenses, reports) | Mini becomes an ERP (Directive closing line) | Small first versions: monthly salary only, no automatic deductions, no uploads, no general ledger |
| R-7 Migration renumbering | Module 03 draft numbering out of date | Revise it when Module 03 resumes |
| R-8 Uncommitted work | The Module 02 frontend (madina, 15 files) and untracked documents can be lost | Commit or back up on PO instruction (not done; outside this task) |

### 19.2 Open questions (all decisions, gathered in one place)

| ID | Question | Recommendation | Blocks 01.1? |
|---|---|---|---|
| Q-1 | Approve updating ARCHITECTURE.md, MODULES.md and the Module 01 spec to match the Directive (§3.4) | Yes | **Yes** |
| Q-2 | Session expiry: idle and absolute values (F-15.7) | Idle 14 days, absolute 30 days | **Yes** |
| Q-3 | Persistent sign-in through an HttpOnly refresh cookie (01.1-B) and the deployment domains (R-3) | Yes, same site | **Yes** (for B) |
| Q-4 | SMS provider: which one, who signs the contract, sender name | Choose a provider. Dev provider until then | Not for building it; **yes for production** |
| Q-5 | Support-assisted recovery: identity check procedure and who may run the CLI | Written procedure; named operators only | **Yes** (for C) |
| Q-6 | Persistent audit table in 01.1 (F-15.6). Who can view it | Yes; owner views own-shop events later | **Yes** (for E) |
| Q-7 | Existing seller records: Option A (block access, no data change) or B (deactivate) (§10.1) | A | **Yes** (for F) |
| Q-8 | Who records sales when the trader is absent (F-2.1) | Decide before Module 04 | No |
| Q-9 | Registration enumeration (F-15.10): accept until SMS exists? | Accept, with rate limits | No |
| Q-10 | Optional `last_business_id` (F-4.5) and device label (S-4) | Label yes, last business optional | No |
| Q-11 | Roadmap: Employees & Payroll as Module 07 and Reports as 08 (§12) | Yes | No (needed before Module 06) |
| Q-12 | Salary only from Payroll; no "salaries" expense category (F-2.2, F-9.3) | Yes | No |
| Q-13 | Goods taken: debt at cost; personal purchase recorded as a sale (F-8.3) | Yes | No (needed for 03 and 07) |
| Q-14 | Write-off of employee debt as an expense (F-8.5) | Yes, explicit action | No |
| Q-15 | Attendance statuses and whether edits are allowed (F-7.1, F-7.4) | List in F-7.1; edits audited | No |
| Q-16 | Expenses: categories, unpaid → payment, recurring as suggestions, no uploads in v1, void-only corrections (F-9.2–F-9.8) | As proposed | No |
| Q-17 | No general ledger in Mini; subledgers plus documented rules (§16) | Yes | No (needed before Module 03 revision) |
| Q-18 | Monthly salary frequency only in v1 (F-6.6) | Yes | No |
| Q-19 | Trader may record the FINLEDIQ fee as an own expense (F-2.3) | Yes | No |
| Q-20 | Module 03 items marked **PENDING USER APPROVAL** on 2026-12-08: owner-only; `employee_issue`; free text now and an optional employee link later; roadmap placement; rate limiting; endpoint justifications | Confirm when Module 03 resumes | No |

---

## 20. Acceptance Criteria (for this review and for Module 01.1)

**This review is accepted when:**

- **AC-R1** The product owner has answered Q-1…Q-7, or explicitly deferred them.
- **AC-R2** The roadmap (Q-11) is approved or amended.
- **AC-R3** The Mini documents are updated to match (01.1-I).

**Module 01.1 is done when:**

- **AC-1** S-1…S-6 and R-1…R-3 match their contracts (`docs/api/` updated), including every error code.
- **AC-2** SEC-1…SEC-10 pass as automated tests.
- **AC-3** Migration `0004` upgrades and downgrades cleanly on `finlediq_test`, and the model ↔ migration diff
  test is clean. No existing data is changed (Option A).
- **AC-4** The full backend suite passes (all 488 existing tests or their updated equivalents, plus new ones).
  mypy `--strict` and Ruff are clean.
- **AC-5** The Seller code path still passes its tests with the staff setting on. With it off, sellers have no
  access to any shop data.
- **AC-6** In production, SMS recovery is disabled until a real provider is configured. The support CLI works
  and is audited.
- **AC-7** The frontend switcher, devices screen, recovery flow and cookie session are integrated and tested
  (Madina), and the contracts were agreed before coding.
- **AC-8** No regression in Module 02.

---

### Note on file location

The product owner suggested `docs/architecture/MASTER_ARCHITECTURE_REVIEW.md`. That folder is **untracked**,
and every file in it carries a "SUPERSEDED: old 30-module plan" banner. An authoritative document saved there
would sit among superseded ones. The active Mini documents live in `docs/mini/` (`ARCHITECTURE.md`,
`MODULES.md`), so this report is saved as `docs/mini/MASTER_ARCHITECTURE_REVIEW.md`. No existing file was
changed. Moving it is a one-step change if the product owner prefers the other path.
