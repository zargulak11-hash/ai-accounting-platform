# FINLEDIQ Mini — Module 01 API Contract (Business Account & Access)

**For:** frontend developer · **Backend status:** implemented (see the spec for verification status)
**Spec:** [../mini/modules/module-01-business-account-access/MODULE_SPEC.md](../mini/modules/module-01-business-account-access/MODULE_SPEC.md)
**Live docs (when the backend runs):** `GET /docs` (Swagger UI) and `GET /openapi.json`

Field names and codes below are a **contract**: they will not change without a documented change notice.

---

## 0. General rules

| Topic | Rule |
|---|---|
| Base URL | `http://<host>:8000/api/v1` |
| Format | JSON, `snake_case`. IDs are UUID strings. Timestamps ISO-8601 UTC (`2026-11-26T10:00:00Z`). |
| Auth header | `Authorization: Bearer <access_token>` on every endpoint except register/login/refresh/logout. |
| Access token | Lives **15 min** (`access_token_expires_in` seconds). Keep it in memory. |
| Refresh token | Lives up to **30 days** from sign-in (`refresh_token_expires_at`). **Changes on every refresh** — always store the newest one; an old one ends the session. |
| Request ID | Every response has header `X-Request-ID`; show it in "something went wrong" messages. |
| Unknown fields | Sending fields that are not documented returns **422** — never send `id`, `status`, `role`, etc. |
| Permissions | Check `my_permissions` with `includes(...)`. **Never compare the whole list**: later modules add codes (Module 02 added `product:*`). |

### Error format (all errors)

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some information is missing or invalid.",
    "details": [{ "field": "phone", "message": "Enter the phone number in international format, for example +992 90 123 45 67." }],
    "request_id": "6f0c2b8e5d3a4f61a2b9c7d8e1f0a3b4"
  }
}
```

Show `message` to the user; use `details[].field` to highlight form fields; branch logic on `code` (never on text).

### Status codes and what the frontend should do

| HTTP | Typical `code` | Frontend behaviour |
|---|---|---|
| 400 | `MALFORMED_REQUEST` | Bug in the client — log it |
| 401 | `TOKEN_EXPIRED` | Call `/auth/refresh` once, retry the request |
| 401 | `NOT_AUTHENTICATED`, `SESSION_ENDED`, `INVALID_REFRESH_TOKEN` | Clear tokens → sign-in screen |
| 401 | `INVALID_CREDENTIALS` | "Phone number or password is incorrect" on the sign-in form |
| 403 | `PASSWORD_CHANGE_REQUIRED` | Go to "Set new password" screen |
| 403 | `PERMISSION_DENIED` | "You don't have access to this action" (should not happen if the UI uses `my_permissions`) |
| 404 | `NOT_FOUND` | Not found / no access (same message) |
| 409 | see each endpoint | Show `message` |
| 422 | `VALIDATION_ERROR` and specific codes | Show field errors from `details` |
| 429 | `ACCOUNT_TEMPORARILY_LOCKED` | Show `message`; header `Retry-After` = seconds |
| 500 | `INTERNAL_ERROR` | Generic error + `request_id` |

### Token handling recipe

1. After register/login store `tokens.access_token` (memory) and `tokens.refresh_token` (secure storage).
2. On 401 `TOKEN_EXPIRED` → `POST /auth/refresh` → store **both** new tokens → retry. Allow only **one** refresh
   at a time (parallel refreshes with the same token end the session).
3. If refresh fails (401) → sign-in screen.
4. After login, if `user.must_change_password` is `true` → force the "Set new password" screen.

---

## 1. Authentication

### 1.1 Register — `POST /auth/register` · public

Request:
```json
{ "phone": "+992 90 123 45 67", "password": "Dushanbe-2026", "full_name": "Rustam Karimov", "preferred_language": "tg" }
```
`preferred_language` optional (`tg` default, `ru`, `en`).

Response `201`:
```json
{
  "user": {
    "id": "3f1d2c4b-8a9e-4c1d-9b2a-1e2f3a4b5c6d",
    "phone": "+992901234567",
    "full_name": "Rustam Karimov",
    "email": null,
    "preferred_language": "tg",
    "must_change_password": false,
    "created_at": "2026-11-26T10:00:00Z"
  },
  "tokens": {
    "token_type": "bearer",
    "access_token": "eyJhbGciOiJIUzI1NiIs...",
    "access_token_expires_in": 900,
    "refresh_token": "q8Zr0...base64url...",
    "refresh_token_expires_at": "2026-12-26T10:00:00Z"
  }
}
```
Errors: `409 PHONE_ALREADY_REGISTERED` (field `phone`) · `422 WEAK_PASSWORD` (field `password`) · `422 VALIDATION_ERROR`.

### 1.2 Sign in — `POST /auth/login` · public

Request: `{ "phone": "+992901234567", "password": "Dushanbe-2026" }` (spaces/dashes in the phone are fine).
Response `200`: same shape as register.
Errors: `401 INVALID_CREDENTIALS` (same for unknown phone and wrong password) · `429 ACCOUNT_TEMPORARILY_LOCKED`
after 5 failed attempts in a row (locked 15 min; `Retry-After` header).

### 1.3 Refresh — `POST /auth/refresh` · public (refresh token is the credential)

Request: `{ "refresh_token": "q8Zr0..." }`
Response `200`:
```json
{ "token_type": "bearer", "access_token": "eyJ...", "access_token_expires_in": 900, "refresh_token": "NEW...", "refresh_token_expires_at": "2026-12-26T10:00:00Z" }
```
The previous refresh token stops working. `refresh_token_expires_at` does **not** move forward (30 days from sign-in).
Errors: `401 INVALID_REFRESH_TOKEN`.

### 1.4 Sign out — `POST /auth/logout` · public

Request: `{ "refresh_token": "..." }` → `204` (always, even for unknown tokens). Then clear local tokens.

---

## 2. Current user

### 2.1 Me — `GET /me` · Bearer (works while a password change is required)

Response `200`:
```json
{
  "id": "3f1d2c4b-8a9e-4c1d-9b2a-1e2f3a4b5c6d",
  "phone": "+992901234567",
  "full_name": "Rustam Karimov",
  "email": null,
  "preferred_language": "tg",
  "must_change_password": false,
  "created_at": "2026-11-26T10:00:00Z",
  "businesses": [
    {
      "business_id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
      "business_name": "Dilshod Market",
      "business_status": "active",
      "role": "owner",
      "status": "active"
    }
  ]
}
```
`businesses` lists **all** memberships, including deactivated ones (`status: "deactivated"` = no access any more).
Use it after sign-in: 0 businesses → "Create your business"; 1 → open it; several → business picker.

### 2.2 Update profile — `PATCH /me` · Bearer

Request (any subset): `{ "full_name": "Rustam K.", "email": "rustam@example.tj", "preferred_language": "ru" }`
`email` can be cleared with `null` or `""`. Phone cannot be changed. Response `200`: same as `GET /me`.

### 2.3 Change password — `POST /me/change-password` · Bearer (works while a password change is required)

Request: `{ "current_password": "Temp-2026x", "new_password": "My-own-pass-1" }` → `204`.
Other devices are signed out; the current session stays signed in. `must_change_password` becomes `false`.
Errors: `422 INVALID_CURRENT_PASSWORD` (field `current_password`) · `422 WEAK_PASSWORD` (field `new_password`).

**Password rules (show as hint):** 8–128 characters, not only one or two repeated characters, not the phone
number, no spaces at the start/end, new password must differ from the current one.

---

## 3. Businesses

### Business object (`BusinessResponse`)

```json
{
  "id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "name": "Dilshod Market",
  "legal_name": null,
  "registration_number": null,
  "tax_identification_number": "510012345",
  "country_code": "TJ",
  "city": "Dushanbe",
  "address": "Rudaki Avenue 10",
  "phone": "+992 37 221 00 00",
  "email": null,
  "website": null,
  "logo_url": null,
  "base_currency": "TJS",
  "timezone": "Asia/Dushanbe",
  "status": "active",
  "deactivated_at": null,
  "my_role": "owner",
  "my_permissions": ["business:deactivate", "business:read", "business:restore", "business:update", "business_settings:update", "member:manage", "member:read", "product:manage", "product:read", "product_cost:read"],
  "version": 1,
  "created_at": "2026-11-26T10:05:00Z",
  "updated_at": "2026-11-26T10:05:00Z"
}
```
**Use `my_permissions` to show/hide buttons** (with `includes`). A seller gets `["business:read", "product:read"]`
(since Module 02; previously `["business:read"]`). Product permissions are described in the
[Module 02 contract](mini-module-02-products-barcodes.md).

### 3.1 Create — `POST /businesses` · Bearer · any signed-in user

Only `name` is required. Optional: `legal_name`, `registration_number`, `tax_identification_number`,
`country_code` (default `TJ`), `city`, `address`, `phone`, `email`, `website`, `logo_url`,
`base_currency` (default `TJS`), `timezone` (default `Asia/Dushanbe`), `language` (default `tg`),
`date_format` (default `DD.MM.YYYY`).

Request: `{ "name": "Dilshod Market", "city": "Dushanbe" }` → `201` business object, header `Location`.
Errors: `409 DUPLICATE_BUSINESS` (field `tax_identification_number` or `registration_number`) · `422`.

### 3.2 List mine — `GET /businesses` · Bearer

Query: `page` (≥1, default 1) · `page_size` (1–100, default 25) · `q` (search name/legal name, ≤100 chars) ·
`status` = `active` (default) | `deactivated` | `all` · `sort` = `name` | `-name` | `created_at` | `-created_at` (default) | `updated_at` | `-updated_at`.

Response `200`:
```json
{
  "items": [
    { "id": "9b8a...", "name": "Dilshod Market", "city": "Dushanbe", "logo_url": null, "base_currency": "TJS",
      "status": "active", "my_role": "owner", "created_at": "2026-11-26T10:05:00Z", "updated_at": "2026-11-26T10:05:00Z" }
  ],
  "page": 1, "page_size": 25, "total": 1
}
```

### 3.3 Get — `GET /businesses/{business_id}` · `business:read` → `200` business object · `404`.

### 3.4 Update — `PATCH /businesses/{business_id}` · `business:update` (owner)

Send only changed fields. Clear an optional field with `null` or `""`. `name` and `country_code` cannot be
cleared. Currency/time zone/language are **not** accepted here (use settings).
Send `"version": <current version>` to avoid overwriting someone else's change.

Request: `{ "city": "Khujand", "phone": "", "version": 1 }` → `200` business object (`version` +1).
Errors: `409 VERSION_CONFLICT` (reload and retry) · `409 DUPLICATE_BUSINESS` · `409 BUSINESS_DEACTIVATED` · `403` · `422`.

### 3.5 Deactivate — `DELETE /businesses/{business_id}?confirm_name=<business name>` · owner

The user must type the business name (case and extra spaces ignored). → `204`. Nothing is deleted; the
business becomes read-only and disappears from the default list (`status=active`).
Errors: `422 CONFIRMATION_MISMATCH` (field `confirm_name`) · `422` if `confirm_name` missing · `409 BUSINESS_ALREADY_DEACTIVATED`.

### 3.6 Restore — `POST /businesses/{business_id}/restore` · owner → `200` business object
Errors: `409 BUSINESS_NOT_DEACTIVATED`.

### 3.7 Settings — `GET /businesses/{business_id}/settings` · `business:read`

```json
{ "business_id": "9b8a...", "base_currency": "TJS", "timezone": "Asia/Dushanbe", "language": "tg", "date_format": "DD.MM.YYYY", "version": 1, "updated_at": "2026-11-26T10:05:00Z" }
```

### 3.8 Update settings — `PATCH /businesses/{business_id}/settings` · owner

Any subset of `base_currency` (ISO code), `timezone` (IANA, e.g. `Asia/Dushanbe`), `language` (`tg`|`ru`|`en`),
`date_format` (`DD.MM.YYYY`|`YYYY-MM-DD`|`DD/MM/YYYY`|`MM/DD/YYYY`), optional `version`. Values cannot be `null`.
→ `200` settings object. Errors: `409 VERSION_CONFLICT` · `409 BUSINESS_DEACTIVATED` · `422` ·
`409 BASE_CURRENCY_LOCKED` (field `base_currency`).

**Base-currency lock (since Module 02):** once the business has at least one product (active or deactivated),
a **different** `base_currency` is refused with `409 BASE_CURRENCY_LOCKED`, and nothing in the request is saved.
Sending the current currency, or changing only other settings, still works. Disable the currency field when the
business has products. Module 04 will extend the same lock to sales.

```json
{ "error": { "code": "BASE_CURRENCY_LOCKED", "message": "The base currency cannot be changed after products have been added.",
  "details": [{ "field": "base_currency", "message": "The base currency is locked because this business already has products." }],
  "request_id": "6f0c2b8e5d3a4f61a2b9c7d8e1f0a3b4" } }
```

---

## 4. Staff (owner only)

### Member object (`MemberResponse`)

```json
{
  "id": "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f",
  "user_id": "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d",
  "phone": "+992930001122",
  "full_name": "Seller One",
  "role": "seller",
  "status": "active",
  "must_change_password": true,
  "created_at": "2026-11-26T11:00:00Z",
  "updated_at": "2026-11-26T11:00:00Z"
}
```
`id` is the **membership id** used in member URLs (not the user id).

### 4.1 List — `GET /businesses/{business_id}/members` · `member:read`
→ `200` `{ "items": [ ...member objects (owner first, then by creation)... ], "total": 2 }` (no pagination).

### 4.2 Create seller — `POST /businesses/{business_id}/members` · `member:manage`

Request: `{ "phone": "+992 93 000 11 22", "full_name": "Seller One", "temporary_password": "Temp-2026x", "preferred_language": "ru" }`
→ `201` member object (`must_change_password: true`), header `Location`.
The owner gives the temporary password to the seller in person; it is never shown again.
Errors: `409 PHONE_ALREADY_REGISTERED` (field `phone` — this number already has an account; Mini cannot add it to a second business) ·
`422 WEAK_PASSWORD` (field `temporary_password`) · `409 BUSINESS_DEACTIVATED`.

### 4.3 Activate / deactivate — `PATCH /businesses/{business_id}/members/{member_id}` · `member:manage`

Request: `{ "status": "deactivated" }` or `{ "status": "active" }` → `200` member object.
A deactivated seller loses access immediately (signed out on all devices if they work only in this business).
Errors: `409 OWNER_MEMBER_IMMUTABLE` (the owner row) · `404` unknown member.

### 4.4 Reset seller password — `POST /businesses/{business_id}/members/{member_id}/reset-password` · `member:manage`

Request: `{ "temporary_password": "Temp-2026y" }` → `200` member object (`must_change_password: true`).
The seller is signed out everywhere and must set a new password at next sign-in.
Errors: `409 OWNER_MEMBER_IMMUTABLE` · `409 MEMBER_HAS_OTHER_BUSINESSES` · `422 WEAK_PASSWORD`.

---

## 5. Screens and operations the frontend must support

| Screen | Uses |
|---|---|
| Sign up | 1.1 |
| Sign in (+ locked message) | 1.2 |
| Set new password (forced for sellers / after reset) | 2.3 |
| Business picker / "create your business" | 2.1, 3.2 |
| Create business (name required, advanced fields optional) | 3.1 |
| Business profile view/edit | 3.3, 3.4 |
| Business settings (currency, time zone, language, date format) | 3.7, 3.8 |
| Deactivate business (type name to confirm) / Restore | 3.5, 3.6 |
| Staff list / Add seller / Deactivate–activate / Reset password | 4.1–4.4 |
| My profile / Change password / Sign out | 2.1–2.3, 1.4 |
| Token refresh in the HTTP client | 1.3 |

Business rules the UI must reflect: one owner per business; sellers only view business info in Module 01;
deactivated businesses are read-only; the phone number is the sign-in identity and cannot be edited.

## 6. Change log

| Date | Change |
|---|---|
| 2026-11-26 | First version (Module 01 backend). |
| 2026-11-30 | **Module 02 change notice (additive):** `my_permissions` gained `product:read` (owner, seller), `product:manage` and `product_cost:read` (owner); seller list is now `["business:read", "product:read"]`. New error `409 BASE_CURRENCY_LOCKED` on `PATCH /businesses/{id}/settings` once products exist. No field or response-shape changes. |
