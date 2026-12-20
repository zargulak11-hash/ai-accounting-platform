# FINLEDIQ Mini — Decision Register

| | |
|---|---|
| Status | **PROPOSED — awaiting approval.** No D-item is approved yet. One **confirmed product requirement**, [PR-01 "one shop = one shop account"](#pr-01--one-shop--one-shop-account-confirmed), was recorded on 2026-12-12. It is a product rule, not an approval of any D-item; four clarifications (C-1…C-4) remain open. The Module 01.1 backend for D-02…D-06 is implemented on branch `zarina` (uncommitted) behind settings that keep today's behaviour; see [the decision brief](modules/module-01-1-account-security/PO_DECISION_BRIEF.md) for where it differs from the text below. |
| Created | 2026-12-08 |
| Sources | [`../MASTER_PRODUCT_ARCHITECTURE.md`](../MASTER_PRODUCT_ARCHITECTURE.md) (the Directive) · [`MASTER_ARCHITECTURE_REVIEW.md`](MASTER_ARCHITECTURE_REVIEW.md) (the Review) |
| Approvers | **PO** = product owner · **Madina** = frontend · **Zarina** = backend |

**How to approve:** for each item, write `APPROVED`, `APPROVED WITH CHANGES: …` or `REJECTED: …` in its
**Status** row, with a date and a name. An item is decided only when every approver it lists has signed. When
an item is approved, its text is copied into the documents it affects (item D-01).

## Confirmed product requirements

A confirmed requirement is a product rule. It does **not** approve any D-item, setting change, data change or
deployment step; those keep their own status below.

### PR-01 — One shop = one shop account (CONFIRMED)

| | |
|---|---|
| **Rule** (recorded as given) | **ONE SHOP = ONE SHOP ACCOUNT.** The account belongs to the shop, not to an individual employee. 1. Each shop has one permanent shop account. 2. Employees do not receive separate FINLEDIQ login accounts. 3. When an employee leaves and a new employee joins, the shop account remains unchanged. 4. The new employee continues working through the same shop account. 5. Shop data must remain intact when employees change: products, sales, customers, settings, and history. 6. The system must not depend on a particular employee remaining at the shop. 7. Do not introduce separate seller/staff login accounts as part of this model. |
| **Status** | **CONFIRMED** product requirement, communicated to backend as confirmed on 2026-12-12. PO name and date for the record: ______ |
| **What it settles** | Mini has **no per-employee logins**. Separate seller/staff login accounts are not part of the Mini model (D-04 direction; D-09 option (b) excluded). |
| **What it does not settle** | (1) The **operational** steps in D-04: switching seller access off in each environment, the M-9 seller count, and hiding the endpoints from the API documentation. (2) Clarifications **C-1…C-4** below. (3) Any change to code, settings or data: none has been made. |
| **Agrees with the Directive** | §3 (one account, separate shop data), §4 (employees have no FINLEDIQ accounts), §13 ("Do not create one FINLEDIQ account per employee"). |
| **Conflicts with the Directive** | Rule 4 says employees work **through the shop account**. Directive §4 says "Only the trader signs into FINLEDIQ", and §13 says "Do not give ordinary employees the trader's full account credentials". See **C-1**. |
| **Status of the existing system** | See [the decision brief](modules/module-01-1-account-security/PO_DECISION_BRIEF.md#does-the-current-system-follow-pr-01). Shop data follows rule 5. Seller logins are still **on by default** (`FINLEDIQ_STAFF_ACCOUNTS_ENABLED=true`), which does not meet rules 2 and 7 until D-04 is carried out. |

#### Clarifications needed for PR-01 (OPEN)

| # | Question | Why it matters | Who decides |
|---|---|---|---|
| C-1 | **May employees sign in with the shop account?** Rule 4 says yes; Directive §4 and §13 say no. | The shop account has **every owner permission**: purchase prices, shop settings, deactivating the shop, changing the password, signing out devices. There is no limited employee view. Possible answers: (i) employees use the account with full access; (ii) a limited "counter mode" on the shop account (D-09 (c)), which is not a separate login but needs new design and a security review; (iii) only the trader signs in, and employees work without FINLEDIQ. | PO |
| C-2 | **One account per shop, or one account for all of a trader's shops?** Directive §3 says one trader account manages several shops, and this is how it is built (shop selector). Rule 1 says each shop has one shop account. | If employees use the account (C-1 (i)) and one account covers several shops, an employee of shop A can open shops B and C. | PO |
| C-3 | **Whose phone number is the shop account's?** Today the account is identified by a phone number. It **cannot be changed** (there is no endpoint for it), and SMS recovery (D-06) sends codes to it. There is no transfer of shop ownership to another account. | If the account was registered with an employee's personal number, the shop depends on that person (rule 6). A "change the account phone number" feature (support-verified) would need its own approval. | PO (rule); backend (feature, after approval) |
| C-4 | **Is it acceptable that history records the shop account, not the person?** The audit log and `created_by` / `updated_by` fields store the account. With a shared account they cannot say which employee acted. | Disputes about who did what (sales, cash, stock) from Module 04 onwards. Naming the employee without a login (for example, picking a name from the employee records in Directive §5) needs design before Module 04. | PO |

**Consequences of a shared account to note (no decision needed now):**

- 5 wrong passwords lock the **whole shop's** account for 15 minutes.
- When an employee leaves, the trader should change the password, which signs out every other device, or sign out that employee's devices from the devices screen. Both work today.
- A support password reset (D-06) signs out every device in the shop.

## Summary

| ID | Decision | PO | Madina | Zarina | Blocks Module 01.1? |
|---|---|:-:|:-:|:-:|---|
| D-01 | Align the outdated Mini documents with the Directive | ✓ | ✓ | ✓ | **Yes**: first step |
| D-02 | Session policy: 14 days idle, 30 days absolute | ✓ | ✓ | ✓ | **Yes** |
| D-03 | HttpOnly refresh cookie with Secure, SameSite and CSRF protection | ✓ | ✓ (**must review**) | ✓ | **Yes** (needs the domains, §Missing info) |
| D-04 | Existing sellers: Option A, block access without changing their records. **Direction confirmed by PR-01**; operational approval pending | ✓ | ✓ | ✓ | **Yes** |
| D-05 | Persistent audit log, with visibility limits for Owner and Platform Admin | ✓ | ✓ | ✓ | **Yes** |
| D-06 | SMS recovery built with a test provider; disabled in production until a real provider is verified | ✓ | ✓ | ✓ | **Yes** |
| D-07 | Employees & Payroll stays a roadmap *proposal*. Module numbers 07/08 are not final | ✓ | — | — | No |
| D-08 | Salary is counted once, never twice across payroll, expenses, advances and payments | ✓ | — | ✓ | No (binding for Modules 06/07/08) |
| D-09 | OPEN: how sales are recorded when the trader is absent | ✓ | ✓ | ✓ | No (**blocks Module 04**) |

---

## D-01 — Align the outdated Mini documents with the Directive

| | |
|---|---|
| **Proposed decision** | Update the documents below so they match the Directive. Each change is listed in a change-log entry. No requirement is changed beyond what the Directive and the approved items in this register say. |
| **Reason** | Today's documents contradict the Directive. [`ARCHITECTURE.md`](ARCHITECTURE.md) §1 describes seller checkout ("Пардохт шуд"), and §5 says "No SMS/OTP". [`MODULES.md`](MODULES.md) has no Employees or Payroll and assumes seller accounts. The Module 01 spec BR-01 says "No SMS/OTP", and its open questions 1, 4 and 7 are answered by the Directive. Building Module 01.1 against contradictory documents would be a risk. |
| **Documents affected** | `docs/README.md` (module table; add Module 01.1 and links to the Directive, Review and this register) · `docs/mini/ARCHITECTURE.md` §1, §5, §8 · `docs/mini/MODULES.md` (add 01.1; mark 03–08 as a proposal pending D-07) · `docs/mini/modules/module-01-business-account-access/MODULE_SPEC.md` (BR-01, scope, §14 answers, change log) · a new Module 01.1 spec and API contract (written after this register is approved). |
| **Backend impact** | Documents only. |
| **Frontend impact** | Documents only. Madina reads the updated contracts before building the 01.1 frontend. |
| **Migration impact** | None. |
| **Developer approval** | Madina ✓ and Zarina ✓ (the documents are shared contracts). |
| **PO approval** | **Required.** The PO approves the wording before it is merged. |
| **Status** | PROPOSED |

## D-02 — Session policy: 14 days idle, 30 days absolute

| | |
|---|---|
| **Proposed decision** | A session ends after **14 days without use** (no refresh) or **30 days after sign-in**, whichever comes first. The access token stays valid for 15 minutes. Both limits are configurable settings (`FINLEDIQ_SESSION_IDLE_TIMEOUT_DAYS`, the existing `FINLEDIQ_REFRESH_TOKEN_TTL_DAYS`). Changing your password ends all other sessions; a recovery reset ends **all** sessions. |
| **Reason** | Directive §19 asks us to "define idle expiration and absolute session expiration" and keep the trader signed in. Shop devices are used daily, so 14 days idle rarely signs anyone out, while a lost device stops working within two weeks. The 30-day maximum is today's value (Module 01 open question 7). |
| **Backend impact** | Checks on refresh *and* on every request: reject when `last_used_at` + idle timeout has passed (new error `SESSION_EXPIRED`). `last_used_at` is updated on refresh. The session list shows `idle_expires_at`. Tests for both expiry limits. |
| **Frontend impact** | Handle 401 `SESSION_EXPIRED`: go to sign-in with a "Your session expired" message (tg/ru/en). No timers on the client. |
| **Migration impact** | None required (the idle limit is calculated from the existing `last_used_at`). An index on `auth_sessions (user_id, revoked_at)` is added in migration `0004` to make listing sessions fast. |
| **Developer approval** | Zarina ✓. Madina ✓ (error handling and wording). |
| **PO approval** | **Required** (the values are a product choice). |
| **Status** | PROPOSED |

## D-03 — HttpOnly refresh-token cookie

| | |
|---|---|
| **Proposed decision** | The **refresh token** moves into a cookie: `HttpOnly; Secure; SameSite=Strict` (or `Lax`, see Missing info), `Path=/api/v1/auth`, no `Domain` attribute (host-only), `Max-Age` = the remaining absolute lifetime. The **access token** stays in JavaScript memory only. **CSRF protection:** cookie-authenticated requests (`/auth/refresh`, `/auth/logout`) must send the header `X-Requested-With: finlediq` and an `Origin` on the configured allow-list, otherwise 403 `CSRF_CHECK_FAILED`. CORS allows explicit origins only (never `*`). The existing JSON-body refresh token stays accepted during a transition period, then is switched off by a setting. |
| **Reason** | Directive §19: "stays signed in on their device" and "do not store long-lived secrets in localStorage". Today tokens are in memory only (Madina's decision of 2026-11-28), so every reload signs the trader out. An HttpOnly cookie survives reloads, and JavaScript, including any injected script, cannot read it. SameSite plus the custom header and the Origin check block cross-site request forgery. |
| **Backend impact** | Refresh and logout read the cookie and set or clear it. Login, register and recovery-reset responses set it. CSRF and Origin check. Settings: `FINLEDIQ_AUTH_COOKIE_MODE` (`body`, `both` or `cookie`), `FINLEDIQ_COOKIE_SAMESITE`, a validated CORS origin list (refuse to start with a wildcard when cookie mode is on). Local development over HTTP needs a documented exception for `Secure`; it is never allowed when deployed. |
| **Frontend impact** | **Reverses the in-memory decision of 2026-11-28; Madina must review it.** `fetch` with `credentials: "include"` for auth calls, plus the `X-Requested-With` header. On startup, call `/auth/refresh` to restore the session. Stop reading `refresh_token` from response bodies. Logout calls the endpoint and clears memory. The `TokenStore` interface stays, so only `token-store.ts`, `client.ts` and the auth API change. MSW tests must simulate cookies. When several tabs refresh at the same moment, they must share one refresh call (a cross-tab lock or `BroadcastChannel`), or the backend's 10-second grace window applies (Review F-15.5). |
| **Migration impact** | None. |
| **Developer approval** | **Madina ✓ (required: frontend architecture change)** · Zarina ✓. |
| **PO approval** | **Required.** It cannot be configured for production until the **deployment domains** are known (see Missing info). |
| **Status** | PROPOSED |

## D-04 — Existing sellers: Option A (restrict access, keep records)

| | |
|---|---|
| **Proposed decision** | Add a global setting `FINLEDIQ_STAFF_ACCOUNTS_ENABLED`, **default `false`** in Mini. While it is off: (1) `authorize()` treats a **seller** membership as no access (404 on every shop route); (2) creating a seller, resetting a seller password and reactivating a seller return 404 `FEATURE_NOT_AVAILABLE` and are left out of OpenAPI; (3) the owner can still **list** and **deactivate** sellers; (4) `GET /me` lists no shops for a seller-only user; (5) seller users, memberships, passwords and sessions are **not deleted or modified**. Turning the setting on restores today's behaviour exactly. |
| **Effect of PR-01 (2026-12-12)** | PR-01 settles the **direction**: Mini has no separate seller/staff logins (rules 2 and 7). D-04 now decides only **how the existing seller code and records are handled**: (1) set `FINLEDIQ_STAFF_ACCOUNTS_ENABLED=false` in every deployed environment. The code default is still `true`, so owners can still create seller logins, which **does not meet PR-01** until it is switched. Changing the default in code is a backend change that needs approval. (2) Option A: keep the records, block access. (3) The M-9 count. (4) Hide the endpoints from the API documentation (not built yet). Under PR-01, switching the setting back **on** would bring back seller logins, so it is no longer a simple rollback: it needs a new PO decision. |
| **Reason** | PR-01, and Directive §13: hide Seller login, "do not destroy the old code or schema", "preserve … a future staff-access tier", and "ensure hidden endpoints cannot accidentally grant access". Blocking at the authorization level closes access even for sellers who already hold valid tokens, without any data migration. |
| **Backend impact** | One check in `BusinessAccessService`, member service and router gating, and a filter on `/me`. Existing Seller tests run with the setting on; new tests cover it off (Review SEC-7). Module 02 seller behaviour stays in the code but cannot be reached while the setting is off. |
| **Frontend impact** | Hide Staff navigation and seller screens. Proposed: `GET /me` returns `features: {staff_accounts: bool}` so the UI follows the backend setting and doesn't hard-code it. The existing Staff code is kept, not deleted. |
| **Migration impact** | **None** (no data change). Option B, deactivating seller memberships through a migration, is **not** proposed. Existing seller users, memberships, sessions and history stay as they are; shop data does not depend on them (details: [decision brief](modules/module-01-1-account-security/PO_DECISION_BRIEF.md#what-happens-to-existing-seller-accounts)). |
| **Developer approval** | Zarina ✓ · Madina ✓ (UI hiding and the `features` field). |
| **PO approval** | **Required** for the operational steps above, after the M-9 count. The earlier note "the setting is the way back" for D-09 no longer applies: PR-01 rule 7 excludes seller logins. |
| **Status** | PROPOSED: direction confirmed by PR-01 (2026-12-12). Operational approval, M-9 and the documentation-hiding change are still pending. **Not approved.** |

## D-05 — Persistent audit log and who can see it

| | |
|---|---|
| **Proposed decision** | Approve an **append-only `audit_events` table**, written **in the same database transaction** as the change it records, keeping today's log line as a second output. Stored per event: time, actor user, business (nullable), action, entity type and id, **names** of changed fields (never values), request id, masked IP. Never stored: passwords, tokens, codes, full phone numbers, money values or personal data values. |
| **Visibility: Owner** | Sees events for **their own shops only** (`business_id` of a shop where they are the active owner). Sees **their own account** events (sign-ins, sessions, password changes and recoveries). Never sees other traders' events, and never sees platform-only events (support actions appear to the owner only as "Password reset by FINLEDIQ support"). Read-only. **The owner screen is not part of Module 01.1**; 01.1 only records events. |
| **Visibility: Seller** | None (and sellers are hidden; D-04). |
| **Visibility: Platform Admin / Support** | **No access through the product API.** Read access only through server-side support tooling, for a specific case reference, read-only. Every lookup is itself audited (`support.audit_viewed`). No access to business financial data through the audit log (it contains field names, not values). A real admin console with separate accounts and MFA needs its own later approval (Review F-4.6). |
| **Retention** | Proposed: keep for **at least 3 years**; no deletion through the API. The exact period depends on Tajikistan legal requirements (see Missing info). |
| **Reason** | Directive §17.9 ("audit records for important operations"), §18 (audit logging) and §20 (recovery audit logs). Today events are only logged, and only **after** commit, so a crash can lose them (Review F-15.6). |
| **Backend impact** | A new `DatabaseAuditRecorder`; `record()` moves inside the transaction (a change in `services/common.py` and every call site). The database role cannot UPDATE or DELETE rows (a trigger). Tests check that no values are stored. |
| **Frontend impact** | None in 01.1. Later: an owner "Activity" screen (separate approval). |
| **Migration impact** | Migration `0004`: the `audit_events` table, indexes `(business_id, occurred_at)` and `(actor_user_id, occurred_at)`, and the no-update/no-delete trigger. |
| **Developer approval** | Zarina ✓ · Madina ✓ (informed; no 01.1 UI). |
| **PO approval** | **Required:** the principle, the visibility limits and the retention period. |
| **Status** | PROPOSED |

## D-06 — SMS recovery: test provider now, disabled in production

| | |
|---|---|
| **Proposed decision** | Build the full recovery flow (request code → verify → reset; Review §10.2 R-1…R-3) behind an `SmsProvider` interface. Implementations: `fake` (tests: stores messages in memory) and `console` (local development: writes a masked notice and the code **only** to the local console). **Production and staging refuse to enable recovery** unless `FINLEDIQ_SMS_PROVIDER` names a real provider that has passed a verification check. Until then, R-1 returns 503 `RECOVERY_UNAVAILABLE` for every phone number (the same answer whether the account exists or not). Support-assisted recovery (a server CLI with a case reference, fully audited) works without SMS. |
| **Reason** | Directive §20: SMS plus support-assisted recovery; "do not claim SMS delivery works until an actual provider is selected and integrated". Building against an interface lets the work go ahead without the provider. |
| **Backend impact** | Provider interface and two implementations. `password_recovery_challenges` and `password_reset_tokens`. Hashed codes (HMAC), 10-minute expiry, 5 attempts, 60-second resend, daily caps, rate limits stored in PostgreSQL, uniform responses, the SMS sent after the response. Support CLI. Startup check that refuses the `console` or `fake` provider when deployed. New secret `FINLEDIQ_RECOVERY_CODE_SECRET`. |
| **Frontend impact** | A three-step recovery screen; a resend timer; generic messages; a clear "Recovery by SMS is not available yet — contact FINLEDIQ support" message on 503 (tg/ru/en). |
| **Migration impact** | Migration `0004`: `password_recovery_challenges`, `password_reset_tokens`, `rate_limit_buckets`. |
| **Developer approval** | Zarina ✓ · Madina ✓ (flow and wording). |
| **PO approval** | **Required:** the approach now; the **provider choice** and the **support identity-check procedure** later (Missing info). |
| **Status** | PROPOSED |

## D-07 — Employees & Payroll: roadmap proposal only

| | |
|---|---|
| **Proposed decision** | Record "Employees & Payroll" as a **proposed** module, with the scope in Review §5–§8, **without** assigning a module number. The full roadmap (Sales, Customers & Debts, Expenses, Employees & Payroll, Reports) is reviewed before any number is fixed. Until then the documents say "Modules 04+: order and numbering pending roadmap review". |
| **Reason** | Directive §16: Employees and Payroll must be on the roadmap, but must not be forced into a module "without evaluating scope and dependencies". Its dependencies on Stock (goods taken) and Expenses (counting salaries once) make its position matter. |
| **Backend impact** | None now. Module 03 reserves the `employee_issue` stock movement type (already PENDING USER APPROVAL). |
| **Frontend impact** | None now. |
| **Migration impact** | None now. |
| **Developer approval** | Not required at this stage (both review the roadmap later). |
| **PO approval** | **Required:** to confirm it is a proposal, and later to approve the roadmap itself. |
| **Status** | PROPOSED |

## D-08 — Salary is counted once

| | |
|---|---|
| **Proposed decision** | Binding accounting rule for all future modules: **payroll expense** = the trader-approved salary obligation of the period, recorded **once** by Payroll. **Advances** and **salary payments** are cash outflows that *reduce what is still owed*; they are **never** an additional expense. The **Expenses** module does **not** accept salary entries (no "salaries" category, or only a read-only total taken from Payroll). Reports take payroll only from Payroll. Employee money and goods taken are **receivables**, not expenses, unless the trader explicitly writes them off. |
| **Reason** | Directive §6 ("do not count the same payment twice in expenses or cash movements"), §8, §17.4. The Directive's expense list (§10) includes "Employee salaries", which would double-count payroll (Review F-2.2, F-9.3). |
| **Backend impact** | Future modules only. Test scenarios A-5…A-8 (Review §16) become mandatory. |
| **Frontend impact** | Future: the expense category list has no "salaries" entry; payroll is shown as a separate line in reports. |
| **Migration impact** | None now. |
| **Developer approval** | Zarina ✓ (accounting integrity). Madina: informed. |
| **PO approval** | **Required.** |
| **Status** | PROPOSED |

## D-09 — OPEN: recording sales when the trader is absent

| | |
|---|---|
| **Question** | Employees cannot sign in (§4), must not be given the trader's credentials (§13), and Seller login is hidden (D-04). **Who records a sale when the trader is not in the shop?** |
| **Options** | (a) **Trader only:** the trader records sales later from paper or memory (simplest; less accurate stock and cash during the day). (b) ~~**Staff-access tier:** switch the preserved Seller login back on for subscribing shops~~. **Excluded by PR-01 rule 7** (2026-12-12). (c) **Counter mode:** a restricted shop-device mode (for example an owner-enabled device with an employee PIN that can only record sales). New design; highest effort. (d) **Shared shop account:** employees record sales through the shop account (PR-01 rule 4). This depends on PR-01 **C-1** (employees would have full owner access today) and **C-4** (who made the sale is not recorded). |
| **Reason it matters** | Module 04's design (permissions, `recorded_by`, payment confirmation, how stock decreases) depends on the answer. The earlier Mini design assumed (b). |
| **Backend impact** | (a) none extra; (b) seller permissions for sales + D-04 setting on; (c) new device and PIN model and a security review. |
| **Frontend impact** | (a) none extra; (b) reuse the Staff screens; (c) new counter UI. |
| **Migration impact** | (a) none; (b) none; (c) new tables. |
| **Developer approval** | Madina ✓ · Zarina ✓ (on feasibility). |
| **PO approval** | **Required before the Module 04 spec starts.** Not needed for Module 01.1. PR-01 points to (d), or to (a)/(c); the answer to C-1 decides between them. |
| **Status** | **OPEN** (option (b) removed by PR-01) |

---

## Missing technical information

| # | Needed | Why | Needed for | Who provides it |
|---|---|---|---|---|
| M-1 | **Production frontend URL and API URL** (exact hostnames, e.g. `app.finlediq.tj` and `api.finlediq.tj`) | Cookies with `SameSite` work only if frontend and API are on the **same site** (same registrable domain). If they are on different domains, for example a `*.vercel.app` frontend and a `*.onrender.com` API (both are on the public suffix list, so each subdomain counts as its own site), browsers treat the refresh cookie as third-party and block it. In that case the API must be served under the frontend's domain (a reverse-proxy path such as `/api`). The hostnames also set the CORS allow-list and the CSRF `Origin` list | **D-03 (blocker for production)** | PO + hosting owner |
| M-2 | Staging URLs | Same reasons as M-1, for pre-production testing | D-03 | PO |
| M-3 | **Hosting and TLS topology**: reverse proxy or load balancer, where HTTPS terminates, the proxies' IP addresses | `Secure` cookies need HTTPS. Trusted-proxy settings are needed to record real client IPs for the device list and rate limits (Review F-15.11) | D-02, D-03, D-06 | Hosting owner |
| M-4 | Number of API processes or instances | Rate limits must be shared between processes (planned in PostgreSQL; confirms there is no need for Redis) | D-06 | Hosting owner |
| M-5 | **Native mobile apps** planned? | Cookie auth suits browsers. Native apps would keep the body-token mode (stored in the OS secure storage), so `AUTH_COOKIE_MODE=both` would stay permanently | D-03 | PO |
| M-6 | **SMS provider** for Tajikistan: name, API, sender name registration, costs, delivery-report support | Required to switch on production recovery | D-06 (production) | PO |
| M-7 | **Support identity-check procedure** and named support operators | Support-assisted recovery must not become a way to take over accounts | D-06 | PO |
| M-8 | **Audit retention period** and any Tajikistan record-keeping or legal requirement | Sets the retention and the clean-up policy | D-05 | PO (legal advice if needed) |
| M-9 | **Do seller accounts exist in any shared or production database?** (a count only; no personal data) | To confirm that Option A affects no live shop, and how many former sellers would lose access under PR-01. Backend does not query shared data without permission | D-04 | PO grants read-only permission, or the database owner reports the count |
| M-10 | Whether any frontend is already deployed to real users | Changing the token mode is a breaking change for deployed clients; tells us how long the `both` transition must last | D-03 | PO / Madina |

---

## Next steps after approval

1. Signed items are copied into the documents (D-01).
2. The Module 01.1 spec and API contract are written from Review §10 and the approved items, then approved by
   the PO, Madina and Zarina.
3. Implementation of Module 01.1 starts (backend, then frontend), with migration `0004` tested only on
   `finlediq_test`.

## Change log

| Date | Change |
|---|---|
| 2026-12-08 | Created with D-01…D-09 (proposed) and missing information M-1…M-10. |
| 2026-12-11 | Status line corrected: the Module 01.1 backend is implemented (uncommitted) behind settings. No decision text or status changed; all items remain PROPOSED (D-09 OPEN). |
| 2026-12-12 | Recorded confirmed product requirement **PR-01 "one shop = one shop account"**, with open clarifications C-1…C-4 (C-1 notes a conflict with Directive §4/§13). D-04: added the effect of PR-01; the status stays PROPOSED (direction confirmed, operational approval pending). D-09: option (b) excluded, option (d) added; the status stays OPEN. M-9 reason extended. No code, settings or data changed. |
