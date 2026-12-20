# FINLEDIQ Mini — Module 01.1 Frontend Handoff (Account Security)

**For:** Madina (React frontend) · **From:** backend (Zarina) · **Date:** 2026-12-10, rewritten 2026-12-11

**Status:** backend implemented and tested on branch `zarina` (649 passed, 1 skipped), **not committed**.
**No frontend integration has been tested yet**: nothing here is verified against the React app.
Full contract: [docs/api/mini-module-01-1-account-security.md](../../../api/mini-module-01-1-account-security.md).
If this handoff and the code disagree, the code wins; please tell the backend.

Decisions D-02…D-06 are **PROPOSED, not approved** (plain-language summary:
[PO_DECISION_BRIEF.md](PO_DECISION_BRIEF.md)). The backend keeps today's behaviour until they are approved.

**Confirmed product rule PR-01 (2026-12-12): one shop = one shop account.** Employees get no FINLEDIQ logins;
there are **no seller/staff accounts in Mini**. Do not build new seller or staff screens, and do not build new
"seller view" variants (the owner/seller screens in the Module 02 handoff are superseded). Keep the existing Staff
code, as in task 4.1. Whether employees may use the shop account, and with what limits, is still open (PR-01
C-1): build nothing for that yet.

---

## 1. Your work plan (in order)

### Phase 1 — start now (no decision needed; works with today's settings)

- [ ] **1.1 Nothing breaks.** With default settings the current app keeps working. Confirm it against the
  `zarina` backend: sign-in, refresh, sign-out, `GET /me`. Responses only gained fields
  (`tokens.csrf_token`, `GET /me` → `features`); refresh tokens have a new format — keep treating them as opaque.
- [ ] **1.2 Error messages (tg/ru/en)** for the new codes in §5, including `Retry-After` for both 429 codes.
- [ ] **1.3 500 handling.** Any saving request can answer 500 `INTERNAL_ERROR` when its audit record cannot be
  saved; the change is then **not** saved. Show the generic error with `error.request_id`; never assume success.
- [ ] **1.4 Feature flags.** After sign-in read `GET /me` → `features` (§4.4) and hide what is off. Before
  sign-in, `GET /auth/csrf` tells you the transport: **404 `FEATURE_NOT_AVAILABLE` = body mode (today)**,
  200 = cookie mode.
- [ ] **1.5 Devices screen** (Directive §19), endpoints in §4.2: list sessions, mark "this device", rename this
  device, sign out one device, sign out all other devices. After signing out the **current** device, go to the
  sign-in page. Under PR-01 this is also how a trader signs out a departed employee's device.
- [ ] **1.6 Shop selector** (Review 01.1-G): no new endpoint. List from `GET /me` → `businesses`; the selected
  shop is in the URL (`/b/{business_id}`); remember the last shop per device in localStorage (a shop id is not a
  secret). On switching, never show the previous shop's data while loading. A server-side "last shop" is an
  optional PO decision and is **not** built.
- [ ] **1.7 Support-reset users.** A user reset by FINLEDIQ support signs in with a temporary password and gets
  `user.must_change_password: true` → existing change-password flow (no new work if it already works).

### Phase 2 — after **D-03** is approved (you must also sign D-03) and the web addresses are known

- [ ] **2.1** Implement the cookie flow in §3 (sign-in, refresh, reload, sign-out, CSRF retry).
- [ ] **2.2** Remove the refresh token from `token-store.ts` and from memory once the server runs `cookie` mode.
  Keep the access token and CSRF token **in memory only** (never localStorage).
- [ ] **2.3** Tests in §6.

### Phase 3 — after **D-06** is approved **and** a real SMS provider is connected

- [ ] **3.1** "Forgot password?" (only when `features.password_recovery_sms` is true): phone → 6-digit code →
  new password (§4.3). Always show the same text for every number ("If this number has an account, we sent a
  code"); 60-second resend timer; then go to sign-in.
- [ ] **3.2** While SMS is off: 503 `RECOVERY_UNAVAILABLE` → "Recovery by SMS is not available yet — contact
  FINLEDIQ support".

### Phase 4 — after **D-04** is approved (the direction is already fixed by PR-01)

- [ ] **4.1** Hide staff management when `features.staff_accounts` is false (keep the code; do not delete it).
  Under PR-01 the Mini app should not offer "add seller", "reset seller password" or "re-activate seller".
- [ ] **4.2** Leftover sellers: with the switch off, the backend still lets the owner **list** and **deactivate**
  existing sellers. Whether the app shows such a clean-up list is **not decided**; ask the PO before building it.

---

## 2. Server settings you depend on

| Setting | Default | Meaning for the frontend |
|---|---|---|
| `FINLEDIQ_AUTH_COOKIE_MODE` | `body` | `body`: today (refresh token in JSON). `both`: transition — web clients that send `X-CSRF-Token` at sign-in get the cookie, others get the body token. `cookie`: web uses only the cookie |
| `FINLEDIQ_WEB_ORIGINS` | `[]` | Exact origin(s) of the React app, e.g. `["https://app.example.tj"]`. Required for `both`/`cookie`; checked against the `Origin` header |
| `FINLEDIQ_CORS_ORIGINS` | local dev ports | Needed **only** if the app calls the API from another origin. Not needed behind the Vite proxy / same origin |
| `FINLEDIQ_STAFF_ACCOUNTS_ENABLED` | `true` | → `features.staff_accounts`. PR-01 requires `false`; switching it is the D-04 operational step, not done yet. Never hard-code it: read the flag |
| `FINLEDIQ_SMS_PROVIDER` | `disabled` | → `features.password_recovery_sms` (`fake` exists for local testing only) |
| `FINLEDIQ_MOBILE_CLIENTS_ENABLED` | `false` | `X-Client-Type: mobile` (Flutter); not for the web app |

Origins are exact (`scheme://host[:port]`; no path, no `*`). **The cookie only works if the app and the API are
on the same site** (same registrable domain, or the API behind the app's own address, e.g. the Vite proxy
locally). Two unrelated hosting domains will not work — production addresses are still missing (M-1).

---

## 3. Cookie and CSRF flow (Phase 2; server mode `both` or `cookie`)

**Cookies** (set by the server; JavaScript cannot read them): `__Host-finlediq_rt` (refresh token) and
`__Host-finlediq_pre` (short-lived pre-sign-in nonce). Both `Path=/; Secure; HttpOnly; SameSite=Strict`.
HTTPS is required (browsers treat `localhost` as secure).

**Every cookie request** (sign-in, sign-up, refresh, sign-out) must have:

1. `credentials: "include"` (fetch) / `withCredentials: true` (axios) when the API is on another origin;
2. `Content-Type: application/json` (send `{}` when there is no body);
3. `X-CSRF-Token: <token>`;
4. an `Origin` in `FINLEDIQ_WEB_ORIGINS` and `Sec-Fetch-Site` `same-origin`/`same-site` (browsers send both).

Otherwise: **403 `CSRF_CHECK_FAILED`** (a non-JSON body gives 422 first).

| Step | Request | Result |
|---|---|---|
| App start / reload | `GET /auth/csrf` | 200 `{csrf_token}`: the **session's** token if the refresh cookie is valid, otherwise a pre-sign-in token (+ `__Host-finlediq_pre` cookie). 404 = body mode |
| Restore session | `POST /auth/refresh` body `{}` + `X-CSRF-Token` | 200 `TokenPair` with `refresh_token: null`, new `access_token`, `csrf_token`. 401 → show sign-in |
| Sign in / sign up | `POST /auth/login` / `/auth/register` + pre-sign-in `X-CSRF-Token` | `tokens.refresh_token: null`, `tokens.csrf_token` = the session token (keep it in memory; stable for the session) |
| Access token expired (401 `TOKEN_EXPIRED`) | `POST /auth/refresh` `{}` + `X-CSRF-Token` | as above; keep the single-flight refresh you already have |
| Sign out | `POST /auth/logout` `{}` + `X-CSRF-Token` | 204; the server clears the cookie. Clear memory |
| 403 `CSRF_CHECK_FAILED` | `GET /auth/csrf`, retry **once** | still 403 → show sign-in |

Rules: **never** send `refresh_token` in the body together with the cookie (400 `CONFLICTING_CREDENTIALS`);
in `cookie` mode a body refresh token from the web app is refused (401). Two tabs refreshing with the same
cookie within 10 seconds both get 200 with the same new tokens.

---

## 4. Endpoints (base `/api/v1`)

### 4.1 Sign-in and tokens

| Method, URL | Auth | Body | Success | Main errors |
|---|---|---|---|---|
| GET `/auth/csrf` | Public | — | 200 `{csrf_token}` | 403 `CSRF_CHECK_FAILED`, 404 `FEATURE_NOT_AVAILABLE` (body mode), 429 |
| POST `/auth/register` | Public | as before | 201 `AuthResponse` | 403, 409 `PHONE_ALREADY_REGISTERED`, 422 `WEAK_PASSWORD`, 429 `RATE_LIMITED` |
| POST `/auth/login` | Public | `{phone, password}` | 200 `AuthResponse` | 401 `INVALID_CREDENTIALS`, 403, 429 `ACCOUNT_TEMPORARILY_LOCKED` / `RATE_LIMITED` |
| POST `/auth/refresh` | cookie **or** body token | `{}` or `{refresh_token}` | 200 `TokenPair` | 400 `CONFLICTING_CREDENTIALS`, 401 `INVALID_REFRESH_TOKEN`, 403, 429 |
| POST `/auth/logout` | cookie or body token | `{}` or `{refresh_token}` | 204 (also for unknown/ended sessions) | 400, 403, 422 |

`TokenPair`: `token_type`, `access_token`, `access_token_expires_in` (900), `refresh_token` (null with the
cookie), `refresh_token_expires_at`, `csrf_token` (null for body-token clients).

### 4.2 Devices (all need `Authorization: Bearer`; 403 `PASSWORD_CHANGE_REQUIRED` while a password change is due)

| Method, URL | Body | Success | Errors |
|---|---|---|---|
| GET `/me/sessions` | — | 200 `{items: [Session]}`, newest first | 401 |
| DELETE `/me/sessions/{session_id}` | — | 204 (also if already ended); for the current session the cookie is cleared | 401, 404 `SESSION_NOT_FOUND` |
| POST `/me/sessions/revoke-others` | — | 200 `{revoked: n}` | 401 |
| PATCH `/me/sessions/current` | `{device_label}` (1–60 chars) | 200 `Session` | 401, 422 |

`Session`: `id`, `client_type`, `device_label`, `user_agent`, `ip_address_masked` (e.g. `203.0.113.x`),
`created_at`, `last_used_at`, `expires_at` (absolute end), `idle_expires_at` (ends then unless used), `current`.

### 4.3 Password recovery (Phase 3; public)

| Method, URL | Body | Success | Errors |
|---|---|---|---|
| POST `/auth/password-recovery/request` | `{phone}` | 202 `{resend_after_seconds: 60}` for **every** number | 422, 429 `RATE_LIMITED`, 503 `RECOVERY_UNAVAILABLE` |
| POST `/auth/password-recovery/verify` | `{phone, code}` (6 digits) | 200 `{reset_token, expires_in: 600}` | 400 `INVALID_RECOVERY_CODE` (always the same), 422, 429 |
| POST `/auth/password-recovery/reset` | `{reset_token, new_password}` | 204; **all** sessions end → go to sign-in | 400 `INVALID_RESET_TOKEN`, 422 `WEAK_PASSWORD` (token stays usable), 429 |

Codes: valid 10 minutes, 5 attempts, a new request replaces the old code; one request per minute and 5 per day
per number.

### 4.4 `GET /me` → `features`

`{"staff_accounts": bool, "password_recovery_sms": bool, "refresh_cookie": bool}` — `refresh_cookie` is true in
modes `both` and `cookie`.

### 4.5 Session lifetime

Ends after 14 days unused or 30 days after sign-in (PROPOSED, D-02). Expiry uses the **existing** answers:
401 `INVALID_REFRESH_TOKEN` on refresh, 401 `SESSION_ENDED` elsewhere → show sign-in. Changing the password ends
all **other** sessions; a recovery or support reset ends **all** sessions.

---

## 5. Errors

Envelope (unchanged): `{"error": {"code", "message", "details": [], "request_id"}}`; `X-Request-ID` header.

| Code | HTTP | What the app does |
|---|---|---|
| `CSRF_CHECK_FAILED` | 403 | `GET /auth/csrf`, retry once; then sign-in |
| `CONFLICTING_CREDENTIALS` | 400 | Bug: do not send a body token with the cookie |
| `UNSUPPORTED_CLIENT_TYPE` | 400 | Bug: `X-Client-Type` must be `web` or `mobile` (or absent) |
| `FEATURE_NOT_AVAILABLE` | 404 | Hide the feature |
| `SESSION_NOT_FOUND` | 404 | Reload the device list |
| `RATE_LIMITED` | 429 | "Wait N seconds" (`Retry-After`) |
| `ACCOUNT_TEMPORARILY_LOCKED` | 429 | Same, for sign-in (now for every number, registered or not) |
| `RECOVERY_UNAVAILABLE` | 503 | "Contact FINLEDIQ support" |
| `INVALID_RECOVERY_CODE` | 400 | "The code is incorrect or has expired" |
| `INVALID_RESET_TOKEN` | 400 | Restart recovery |
| `INTERNAL_ERROR` | 500 | Generic error with `request_id`; the change was not saved |

Unchanged: `INVALID_CREDENTIALS`, `INVALID_REFRESH_TOKEN`, `SESSION_ENDED`, `TOKEN_EXPIRED`,
`NOT_AUTHENTICATED`, `PASSWORD_CHANGE_REQUIRED`, `PHONE_ALREADY_REGISTERED`, `WEAK_PASSWORD`,
`INVALID_CURRENT_PASSWORD`.

---

## 6. Tests required before frontend integration is accepted

Run against the `zarina` backend with a real browser (or Playwright) — MSW alone does not prove cookies work.

**Phase 1 (body mode):**
1. Sign-in, refresh, sign-out and `GET /me` still work unchanged.
2. Devices: the list marks "this device"; renaming works; signing out another device makes that device's next
   refresh fail (401); signing out the current device goes to sign-in; "sign out all others" keeps this device.
3. Every new error code shows its message in tg/ru/en; 429 shows the wait time.

**Phase 2 (`both`, then `cookie`):**
4. Reload keeps the user signed in; no refresh token in JS memory, localStorage or response bodies.
5. Two tabs refreshing at the same moment both stay signed in (AC-11).
6. Signing out in one tab ends the other tab on its next refresh.
7. A stale CSRF token triggers one `GET /auth/csrf` retry, then works.
8. In `both` mode an old app version (body tokens) still works.

**Phase 3 (with a real SMS provider):**
9. Known and unknown numbers show identical screens and timings; wrong code, expired code and the resend timer
   behave as in §4.3; after reset every device is signed out.
