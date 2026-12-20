# FINLEDIQ Mini — Module 01.1 API Contract (Account Security)

**For:** frontend and mobile developers · **Status:** implemented in the backend on branch `zarina`
(2026-12-10), **not committed**. Product decisions D-02, D-03, D-04, D-06 and N-10 are still **PROPOSED**:
the features they control are behind settings whose defaults keep today's behaviour (see §1).

All general rules of the [Module 01 contract §0](mini-module-01-business-account-access.md) still apply:
base URL `/api/v1`, `Authorization: Bearer <access token>`, the error envelope, `X-Request-ID`, 422 for
unknown fields. **No existing error code or field was renamed or removed.**

**Audit atomicity (D-05, PROPOSED):** every change that is audited (sign-in, sign-out, sessions, passwords,
recovery, profile, businesses, members, products) writes its `audit_events` row in the **same database
transaction**. If the audit row cannot be written, the change is rolled back and the request answers **500
`INTERNAL_ERROR`** (with `X-Request-ID`); nothing is half-saved. Clients treat it like any other 500.

---

## 1. Settings that change behaviour (server side)

| Setting | Default | Decision | Effect |
|---|---|---|---|
| `FINLEDIQ_AUTH_COOKIE_MODE` | `body` | D-03 (PROPOSED) | `body`: as today, refresh token in JSON. `both`: transition, cookie for clients that send `X-CSRF-Token` at sign-in. `cookie`: web uses only the HttpOnly cookie |
| `FINLEDIQ_WEB_ORIGINS` | `[]` | — | Exact origin(s) of the React app. Required for `both`/`cookie`. The Official Website must not be listed |
| `FINLEDIQ_MOBILE_CLIENTS_ENABLED` | `false` | N-10 (PROPOSED) | Allows `X-Client-Type: mobile` (Flutter). Off: 404 `FEATURE_NOT_AVAILABLE` |
| `FINLEDIQ_SESSION_IDLE_TIMEOUT_DAYS` | `14` | D-02 (PROPOSED) | Session ends after this many days without a refresh |
| `FINLEDIQ_REFRESH_TOKEN_TTL_DAYS` | `30` | D-02 (PROPOSED) | Absolute session lifetime (existing setting) |
| `FINLEDIQ_STAFF_ACCOUNTS_ENABLED` | `true` | D-04 (PROPOSED) | `false`: seller memberships grant no access; staff create/reset/re-activate → 404 `FEATURE_NOT_AVAILABLE` |
| `FINLEDIQ_SMS_PROVIDER` | `disabled` | D-06 (PROPOSED) | `disabled`: recovery request → 503 `RECOVERY_UNAVAILABLE`. `fake`: local/test only (refused when deployed). **No real SMS provider exists** |

The client can read the current state from `GET /me` → `features` (§6).

---

## 2. Refresh token and session lifecycle

- **Access token:** unchanged (JWT, 15 minutes, `Authorization: Bearer`). Keep it in memory only.
- **Refresh token:** new format `v1.<32 hex>.<number>.<43 chars>`. Treat it as an opaque string. Tokens
  issued before this release keep working and are converted on their next refresh.
- **Rotation:** every refresh returns a new refresh token.
- **Grace window (10 s):** if the *previous* refresh token is sent again within 10 seconds of the rotation
  (two tabs, a lost response, a retry), the server answers **200 with the same new tokens**. No client
  retry logic is required.
- **Reuse detection:** an older refresh token, or the previous one after the grace window, ends the whole
  session (401 `INVALID_REFRESH_TOKEN`; the access token then gets 401 `SESSION_ENDED`).
- **Expiry:** the session ends after 14 days without a refresh (idle) or 30 days after sign-in
  (absolute), whichever comes first. Expired sessions answer with the **existing** codes:
  `INVALID_REFRESH_TOKEN` on refresh and `SESSION_ENDED` on other endpoints. No new code was introduced, so
  the current frontend handling (sign out) is correct.
- **Password change / reset / support reset** end sessions as before (change: other sessions; reset: all).

---

## 3. Web refresh cookie and CSRF (modes `both` and `cookie`)

### 3.1 Cookies (set by the server; JavaScript cannot read them)

| Cookie | Content | Attributes |
|---|---|---|
| `__Host-finlediq_rt` | Refresh token | `Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=<until session end>`, no `Domain` |
| `__Host-finlediq_pre` | Pre-sign-in CSRF nonce | Same attributes, `Max-Age=3600`; removed after sign-in |

Requests must be sent with credentials (`withCredentials: true` for axios, `credentials: "include"` for
fetch) when the API is on another origin. HTTPS is required (also locally: use the Vite proxy so the cookie
is first-party).

### 3.2 Required on every request that uses the cookie (sign-in, refresh, sign-out)

1. `Origin` equal to one of `FINLEDIQ_WEB_ORIGINS` (browsers send it automatically).
2. `Sec-Fetch-Site` (sent by browsers) must be `same-origin` or `same-site`.
3. `Content-Type: application/json` (send `{}` when there is no body).
4. `X-CSRF-Token: <token>`.

A failure gives **403 `CSRF_CHECK_FAILED`** (a non-JSON body gives 422 before the check).

### 3.3 Getting the CSRF token

| Situation | How |
|---|---|
| Before sign-in / sign-up | `GET /auth/csrf` → `{csrf_token}` and the `__Host-finlediq_pre` cookie |
| After sign-in / refresh | `tokens.csrf_token` in the response (stable for the whole session) |
| After a page reload | `GET /auth/csrf` → returns the session's token when the refresh cookie is valid |

### 3.4 Credential source rules (security)

- If the refresh token came **from the cookie**, the response **never** contains it (`refresh_token: null`),
  even if the request says `X-Client-Type: mobile`.
- Cookie **and** body token in one request → **400 `CONFLICTING_CREDENTIALS`**.
- Mode `cookie`: body refresh tokens from web clients are refused (401 `INVALID_REFRESH_TOKEN`).
- Mode `body`: cookies are ignored entirely.

---

## 4. Endpoints — sign-in and tokens

| Method, URL | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET `/auth/csrf` | Public | — | 200 `{csrf_token}` (+ pre cookie when not signed in) | 403 `CSRF_CHECK_FAILED` (cross-site fetch), 404 `FEATURE_NOT_AVAILABLE` (mode `body`), 429 |
| POST `/auth/register` | Public | as before | 201 `AuthResponse` | as before, **+** 403 `CSRF_CHECK_FAILED`, 404/400 client type, 429 `RATE_LIMITED` |
| POST `/auth/login` | Public | as before | 200 `AuthResponse` | as before (401 `INVALID_CREDENTIALS`, 429 `ACCOUNT_TEMPORARILY_LOCKED`), **+** 403, 429 `RATE_LIMITED` |
| POST `/auth/refresh` | Cookie **or** body token | `{}` (cookie) or `{refresh_token}` | 200 `TokenPair` | 400 `CONFLICTING_CREDENTIALS`, 401 `INVALID_REFRESH_TOKEN`, 403 `CSRF_CHECK_FAILED`, 429 `RATE_LIMITED` |
| POST `/auth/logout` | Cookie or body token | `{}` or `{refresh_token}` | 204 (also for unknown/ended sessions); clears the cookie | 400, 403 `CSRF_CHECK_FAILED`, 422 |

`TokenPair` (additive changes only):

```json
{
  "token_type": "bearer",
  "access_token": "…",
  "access_token_expires_in": 900,
  "refresh_token": "v1.…  (null when the cookie is used)",
  "refresh_token_expires_at": "2027-01-09T10:00:00Z",
  "csrf_token": "…  (null for body-token clients)"
}
```

**Client type header:** `X-Client-Type: web` (default when absent) or `mobile`. Mobile clients use body tokens,
get no cookies and need no CSRF token. Any other value → 400 `UNSUPPORTED_CLIENT_TYPE`; `mobile` while
mobile clients are disabled → 404 `FEATURE_NOT_AVAILABLE`.

**Sign-in throttling:** after 5 failed attempts for one phone number from one address within 15 minutes, and
after 20 failures for one number from any address within an hour, sign-in answers **429
`ACCOUNT_TEMPORARILY_LOCKED`** with `Retry-After` (seconds). This now happens **for every phone number,
registered or not**, so the answer no longer reveals whether an account exists. Too many requests from one
address → 429 `RATE_LIMITED` with `Retry-After`. A successful sign-in resets the counters.

---

## 5. Endpoints — device sessions (§19)

All require `Authorization: Bearer`. Blocked while a password change is required (403
`PASSWORD_CHANGE_REQUIRED`), like other endpoints.

| Method, URL | Request | Success | Errors |
|---|---|---|---|
| GET `/me/sessions` | — | 200 `{items: [Session]}` active sessions, newest first | 401 |
| DELETE `/me/sessions/{session_id}` | — | 204 (also if already ended). Ending the current session signs this device out and clears the cookie | 401, 404 `SESSION_NOT_FOUND` (not mine / unknown) |
| POST `/me/sessions/revoke-others` | — | 200 `{revoked: n}` | 401 |
| PATCH `/me/sessions/current` | `{device_label}` 1–60 chars, trimmed | 200 `Session` | 401, 422 |

`Session`:

```json
{
  "id": "uuid",
  "client_type": "web",
  "device_label": "Shop tablet",
  "user_agent": "Mozilla/5.0 …",
  "ip_address_masked": "203.0.113.x",
  "created_at": "…", "last_used_at": "…",
  "expires_at": "… absolute end",
  "idle_expires_at": "… ends at this time unless used",
  "current": true
}
```

---

## 6. `GET /me` — new field `features`

```json
"features": { "staff_accounts": true, "password_recovery_sms": false, "refresh_cookie": false }
```

Use it to hide the staff screens (`staff_accounts`), the "Forgot password?" SMS flow
(`password_recovery_sms`) and to choose the token transport (`refresh_cookie`).

---

## 7. Endpoints — password recovery (§20)

Public. Only usable when `features.password_recovery_sms` is true (no real SMS provider is integrated yet).

| Method, URL | Request | Success | Errors |
|---|---|---|---|
| POST `/auth/password-recovery/request` | `{phone}` | **202 `{resend_after_seconds: 60}` for every number** (known, unknown or malformed) | 422, 429 `RATE_LIMITED` (one per minute and 5 per day per number; per address), 503 `RECOVERY_UNAVAILABLE` |
| POST `/auth/password-recovery/verify` | `{phone, code}` (6 digits) | 200 `{reset_token, expires_in: 600}` | 400 `INVALID_RECOVERY_CODE` (wrong, expired, used, unknown number — all the same), 422, 429 |
| POST `/auth/password-recovery/reset` | `{reset_token, new_password}` | 204. All sessions of the account end; sign in with the new password | 400 `INVALID_RESET_TOKEN`, 422 `WEAK_PASSWORD` (the token stays usable), 429 |

Codes are valid 10 minutes, allow 5 attempts, and a new request replaces the previous code. The reset token is
single use and valid 10 minutes. Show the same messages for every number: never tell the user whether the
number has an account.

**Support-assisted recovery** has no API: FINLEDIQ support runs
`python -m app.cli.support_reset --phone … --case-ref …` on the server, which ends all sessions and prints a
temporary password; the user must change it at the next sign-in (existing `must_change_password` flow).

---

## 8. Staff accounts hidden (`FINLEDIQ_STAFF_ACCOUNTS_ENABLED=false`, D-04 Option A)

- `POST {b}/members`, `POST {b}/members/{id}/reset-password` and `PATCH {b}/members/{id}` with
  `status: "active"` → 404 `FEATURE_NOT_AVAILABLE` (the same answer for every phone number).
- Existing seller accounts can still sign in, but every shop is 404 for them and `GET /me` lists no businesses.
- The owner can still list sellers and deactivate them. No data is changed; setting the flag back restores
  today's behaviour.

---

## 9. New error codes

| Code | HTTP | Meaning / frontend action |
|---|---|---|
| `CSRF_CHECK_FAILED` | 403 | Reload the CSRF token (`GET /auth/csrf`) and retry once; otherwise sign in again |
| `CONFLICTING_CREDENTIALS` | 400 | Client bug: do not send `refresh_token` in the body when using the cookie |
| `UNSUPPORTED_CLIENT_TYPE` | 400 | Client bug: `X-Client-Type` must be `web` or `mobile` |
| `FEATURE_NOT_AVAILABLE` | 404 | Hide the feature (see `features`) |
| `SESSION_NOT_FOUND` | 404 | Refresh the session list |
| `RATE_LIMITED` | 429 | Wait `Retry-After` seconds |
| `RECOVERY_UNAVAILABLE` | 503 | Show "contact FINLEDIQ support" |
| `INVALID_RECOVERY_CODE` | 400 | "The code is incorrect or has expired" |
| `INVALID_RESET_TOKEN` | 400 | Restart recovery |

Unchanged and still used: `INVALID_CREDENTIALS`, `ACCOUNT_TEMPORARILY_LOCKED`, `INVALID_REFRESH_TOKEN`,
`SESSION_ENDED`, `TOKEN_EXPIRED`, `NOT_AUTHENTICATED`, `PASSWORD_CHANGE_REQUIRED`, `PHONE_ALREADY_REGISTERED`,
`WEAK_PASSWORD`, `INVALID_CURRENT_PASSWORD`.

---

## 10. Change log

| Date | Change |
|---|---|
| 2026-12-10 | First version (backend implemented, uncommitted). |
| 2026-12-11 | Audit rows are written in the same transaction as the change; an audit failure now answers 500 and rolls the change back (previously it was only logged). No endpoint, field or code changed. |
