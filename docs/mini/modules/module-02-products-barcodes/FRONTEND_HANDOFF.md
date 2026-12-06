# FINLEDIQ Mini — Module 02 Frontend Handoff (Products & Barcodes)

**For:** Madina (React frontend) · **From:** backend · **Date:** 2026-12-04
**Status:** backend implemented, not yet committed on branch `zarina`; development database at migration
`0003_mini_products_barcodes`.

**Verified against the source code** (not only the documents): routers `backend/app/api/v1/{products,product_categories,product_units}.py`,
schemas `backend/app/schemas/{product,money,fields}.py`, services `product_service.py`, `product_category_service.py`,
`business_access.py`, `common.py`, repository `product_repository.py`, model `models/product.py`,
errors `core/errors.py`, `services/{product_errors,business_errors,auth_errors}.py`, permissions `core/permissions.py`.
The backend test suite passed (488 tests) on 2026-12-04.

Related documents:
- API contract: [docs/api/mini-module-02-products-barcodes.md](../../../api/mini-module-02-products-barcodes.md)
- Module spec: [MODULE_SPEC.md](MODULE_SPEC.md)
- Module 01 contract (general API rules): [docs/api/mini-module-01-business-account-access.md](../../../api/mini-module-01-business-account-access.md)

If this handoff and the code ever disagree, the code wins; please tell the backend so the documents can be fixed.

---

## A. Module overview

### Purpose
Module 02 is the shop's **product catalog**: what the shop sells, at what price, in which unit, under which
barcodes. It is the base for the core Mini workflow (scan a barcode → see the product and price → checkout),
but **checkout itself is not part of Module 02**.

### What Module 02 owns
| Area | Contents |
|---|---|
| Products | name, description, SKU, unit, category, purchase price (owner only), selling price, status |
| Barcodes | 0–10 barcodes per product, unique within the shop |
| Categories | flat list per shop (no sub-categories), unique names (case is ignored) |
| Units | a fixed list of 8 units with tg/ru/en labels (read-only reference data) |
| Lookup | find a product by an exact barcode |
| Base-currency lock | once a shop has any product, Module 01 settings refuse a change of base currency |

### What it does NOT own (future modules; do not build UI for these)
| Not in Module 02 | Where it belongs |
|---|---|
| Stock quantities, stock movements, receiving goods, suppliers | Module 03 — Purchases & Stock |
| Sales, checkout, cart, payment methods, "Пардохт шуд" | Module 04 — Sales & Checkout |
| Customers, debts | Module 05 |
| Expenses | Module 06 |
| Daily report | Module 07 |
| Product images, variants, bundles, price history, price lists, scale barcodes, label printing, import, hard delete | Not in Mini |
| VAT / tax on products | Undecided (open item O-01) — show nothing tax-related |

---

## B. API configuration

### Base URL
| Setting | Value (from the existing frontend) |
|---|---|
| `VITE_API_BASE_URL` | default `/api/v1` (`frontend/src/lib/config.ts`) |
| Dev proxy | Vite proxies `/api` → `DEV_API_PROXY_TARGET`, default `http://127.0.0.1:8000` (`frontend/vite.config.ts`) |
| Backend locally | from `backend/`: `uvicorn app.main:create_app --factory --reload` (port 8000 by default) |
| API explorer | `http://127.0.0.1:8000/docs` (Swagger UI), `http://127.0.0.1:8000/openapi.json` |
| Production URL | **Not defined yet.** Do not hard-code one. Cross-origin use needs the backend `FINLEDIQ_CORS_ORIGINS` list. |

All Module 02 business routes start with `{b}` = `/businesses/{business_id}` relative to the base URL
(full path: `/api/v1/businesses/{business_id}/…`). The units route is `/product-units` (not per business).

### Authentication (Module 01 behaviour, already implemented in `frontend/src/lib/api/client.ts`)
- Every Module 02 endpoint needs `Authorization: Bearer <access token>`. Use the shared `http` instance from
  `@/lib/api`; it adds the header, refreshes tokens and converts errors to `ApiError`. Do not create a new Axios instance.
- Access token: JWT, **15 minutes** (`access_token_expires_in` in seconds). Refresh token: opaque, **30-day absolute**
  session, **rotated on every refresh**; a replayed old refresh token ends the session. The existing client already does
  single-flight refresh and one retry on `401 TOKEN_EXPIRED`.
- `401 NOT_AUTHENTICATED` / `SESSION_ENDED` / `INVALID_REFRESH_TOKEN` → the client ends the session (already handled).
- `403 PASSWORD_CHANGE_REQUIRED` → the client emits `password-change-required` (already handled). Every Module 02 endpoint,
  including `/product-units`, returns it while the user must change a temporary password.
- Tokens are kept in memory only (existing decision). Nothing changes for Module 02.

### Headers and content type
| Header | Use |
|---|---|
| `Authorization: Bearer …` | Added by the shared client |
| `Accept: application/json` | Added by the shared client |
| `Content-Type: application/json` | For requests with a body (Axios sets it for objects) |
| `X-Request-ID` | Optional on requests; **always returned**. Shown to the user in error alerts (the existing `ApiError.requestId`) |
| `Location` | Returned only by `POST {b}/products` and `POST {b}/products/{id}/barcodes` (see §C). Exposed through CORS |

- Request bodies are JSON with `snake_case` fields. **Unknown fields → 422** (`"This field is not allowed or cannot be changed here."`).
- Malformed JSON → `400 MALFORMED_REQUEST`.
- `deactivate` / `restore` endpoints take **no body**.
- `DELETE …/barcodes/{barcode_id}` returns **200 with the product** (not 204).
- IDs are UUID strings; timestamps are ISO-8601 UTC strings.

---

## C. Endpoint reference (15 endpoints)

### Summary

| # | Method | Path | Permission | Success | `Location` |
|---|---|---|---|---|---|
| 1 | GET | `/product-units` | signed in (no business) | 200 `UnitListResponse` | — |
| 2 | GET | `{b}/product-categories` | `product:read` | 200 `CategoryListResponse` | — |
| 3 | POST | `{b}/product-categories` | `product:manage` | **201** `CategoryResponse` | **No** |
| 4 | PATCH | `{b}/product-categories/{category_id}` | `product:manage` | 200 `CategoryResponse` | — |
| 5 | POST | `{b}/product-categories/{category_id}/deactivate` | `product:manage` | 200 `CategoryResponse` | — |
| 6 | POST | `{b}/product-categories/{category_id}/restore` | `product:manage` | 200 `CategoryResponse` | — |
| 7 | GET | `{b}/products` | `product:read` | 200 `ProductListResponse` | — |
| 8 | POST | `{b}/products` | `product:manage` | **201** `ProductResponse` | **Yes** → `/api/v1/businesses/{business_id}/products/{product_id}` |
| 9 | GET | `{b}/products/lookup?barcode=…` | `product:read` | 200 `ProductResponse` | — |
| 10 | GET | `{b}/products/{product_id}` | `product:read` | 200 `ProductResponse` | — |
| 11 | PATCH | `{b}/products/{product_id}` | `product:manage` | 200 `ProductResponse` | — |
| 12 | POST | `{b}/products/{product_id}/deactivate` | `product:manage` | 200 `ProductResponse` | — |
| 13 | POST | `{b}/products/{product_id}/restore` | `product:manage` | 200 `ProductResponse` | — |
| 14 | POST | `{b}/products/{product_id}/barcodes` | `product:manage` | **201** `ProductResponse` (whole product) | **Yes** → the **product** URL (same as #8) |
| 15 | DELETE | `{b}/products/{product_id}/barcodes/{barcode_id}` | `product:manage` | 200 `ProductResponse` (whole product) | — |

Roles: `product:read` = owner and seller. `product:manage` and `product_cost:read` = owner only.
Every response body is JSON, so you never need the `Location` header: use the `id` in the body.

### Errors shared by many endpoints

Use these sets in the per-endpoint lists below.

| Set | HTTP · code | When | Who handles it |
|---|---|---|---|
| **AUTH** | 401 `NOT_AUTHENTICATED` / `TOKEN_EXPIRED` / `SESSION_ENDED` / `INVALID_REFRESH_TOKEN` | missing/expired/ended session | shared client |
| | 403 `PASSWORD_CHANGE_REQUIRED` | temporary password not yet changed | shared client |
| **BIZ** | 404 `NOT_FOUND` ("Business not found.") | unknown business, not a member, or a **deactivated member** (existence is never revealed) | page (BusinessGate already shows "business not found") |
| | 422 `VALIDATION_ERROR` | path id is not a UUID (`field`: `business_id`, `product_id`, …) | page |
| **WRITE** | 403 `PERMISSION_DENIED` | caller lacks `product:manage` (seller) | page |
| | 409 `BUSINESS_DEACTIVATED` | the business is deactivated (checked after the permission) | page |
| | 400 `MALFORMED_REQUEST` | body is not valid JSON (endpoints with a body only) | page |
| **ALL** | 500 `INTERNAL_ERROR` | unexpected server error; show the request id | page |

**Order of checks** (useful for tests): authentication → request validation (path, query, body → 422) → business
membership (404) → permission (403) → business active (409) → the resource (404) → business rules (409/422).
So a seller who sends an invalid body gets **422**, not 403. A seller on a deactivated business gets **403**.
(Malformed JSON is rejected with `400` as soon as the body is read, before any other check.) A `422` therefore
does not mean the caller may make the change; nothing is written in any of these cases. (API contract §7.6.)

`404` codes: the business, a product, a category and a product's barcode all use the code `NOT_FOUND` (only the
message differs; never branch on messages). The barcode **lookup** is the exception: `404 BARCODE_NOT_FOUND`.

---

### 1. `GET /product-units`
- **Permission:** any signed-in user (no business id).
- **Query / body:** none.
- **200:** `{ "items": UnitResponse[] }` — always these 8, in this order:

| code | fractional | quantity_decimals | tg | ru | en |
|---|---|---|---|---|---|
| `pcs` | false | 0 | дона | шт | pcs |
| `pack` | false | 0 | баста | упак | pack |
| `box` | false | 0 | қуттӣ | кор | box |
| `kg` | true | 3 | кг | кг | kg |
| `g` | true | 3 | г | г | g |
| `l` | true | 3 | л | л | l |
| `ml` | true | 3 | мл | мл | ml |
| `m` | true | 3 | м | м | m |

- **Errors:** AUTH, ALL. (No `total` field in this response.)
- Codes are permanent; label wording may still change (open item O-02). Always show `labels[language]` from the API.
- `fractional` / `quantity_decimals` are for quantity inputs in Modules 03/04. Module 02 has **no quantity fields**.

### 2. `GET {b}/product-categories`
- **Permission:** `product:read` (owner, seller). Works on a deactivated business (read).
- **Query:** `status` = `active` (default) | `deactivated` | `all`. Invalid value → 422 (`field: "status"`).
- **200:** `{ "items": CategoryResponse[], "total": number }` — **not paginated**, sorted by name (case is ignored).
- `product_count` = number of **active** products in the category.
- **Errors:** AUTH, BIZ, ALL.
- There is **no GET for a single category**. To edit one, take it from this list (`status=all`) by `id`.

### 3. `POST {b}/product-categories`
- **Permission:** `product:manage` (owner), active business.
- **Body:** `{ "name": string }`.
- **201:** `CategoryResponse` (`status: "active"`, `product_count: 0`, `version: 1`). **No `Location` header.**
- **Errors:** AUTH, BIZ, WRITE, ALL, plus:
  - `409 DUPLICATE_CATEGORY` (`field: "name"`) — the name exists in this shop, **including deactivated categories** and
    ignoring case and repeated spaces ("drinks" = "Drinks" = " Drinks "). Tell the owner to restore the old one or pick another name.
  - `422 VALIDATION_ERROR` (`field: "name"`) — missing/blank, shorter than 2 or longer than 100 characters, or too long
    after case folding (§F).

### 4. `PATCH {b}/product-categories/{category_id}`
- **Permission:** `product:manage`, active business.
- **Body:** `{ "name": string, "version"?: number }`. `name` is **required**. `version` is optional (≥ 1).
  - With `version`: a stale value → `409 VERSION_CONFLICT`. Without it: last write wins. **Send `version`.**
  - Same name as now (exactly) → `200`, nothing changes (version unchanged).
  - A case-only rename ("drinks" → "Drinks") is allowed.
- **200:** `CategoryResponse` (with the current `product_count`).
- **Errors:** AUTH, BIZ, WRITE, ALL, plus `404 NOT_FOUND` (category), `409 DUPLICATE_CATEGORY`, `409 VERSION_CONFLICT`, `422`.
- Renaming a **deactivated** category is allowed.

### 5. `POST {b}/product-categories/{category_id}/deactivate`
- **Permission:** `product:manage`, active business. **No body.**
- **200:** `CategoryResponse` with `status: "deactivated"`, `deactivated_at` set.
- Products keep this category; it can no longer be **assigned** to a product (create/change → `422 CATEGORY_DEACTIVATED`).
  Deactivation is allowed even if the category has products.
- **Errors:** AUTH, BIZ, WRITE (no 400), ALL, plus `404 NOT_FOUND`, `409 CATEGORY_ALREADY_DEACTIVATED`.

### 6. `POST {b}/product-categories/{category_id}/restore`
- **Permission:** `product:manage`, active business. **No body.**
- **200:** `CategoryResponse` with `status: "active"`, `deactivated_at: null`.
- **Errors:** AUTH, BIZ, WRITE (no 400), ALL, plus `404 NOT_FOUND`, `409 CATEGORY_NOT_DEACTIVATED`.

### 7. `GET {b}/products`
- **Permission:** `product:read` (owner, seller). Works on a deactivated business.
- **Query:**

| Param | Values | Default | Notes |
|---|---|---|---|
| `page` | integer ≥ 1 | 1 | not capped; past the end → `items: []` with the real `total` |
| `page_size` | 1–100 | 25 | > 100 → 422 |
| `q` | ≤ 100 chars | — | trimmed; empty/blank = no search. Matches **name contains** (case ignored) **or SKU starts with** (case ignored) **or barcode equals** (exact, case-sensitive). `%` and `_` are literal |
| `status` | `active` · `deactivated` · `all` | `active` | |
| `category_id` | a category UUID, or `none` | — | `none` = products without a category. Unknown UUID → empty list (no error). Not a UUID and not `none` → 422 `Must be a valid identifier (UUID) or "none".` |
| `has_barcode` | `true` · `false` | — | omit for "any" |
| `sort` | `name` · `-name` · `created_at` · `-created_at` · `updated_at` · `-updated_at` · `selling_price` · `-selling_price` | `name` | `-` = descending; name sort ignores case; ties are ordered by id (stable paging) |

- **200:** `{ "items": ProductResponse[], "page": number, "page_size": number, "total": number }`.
  Empty shop: `{ "items": [], "page": 1, "page_size": 25, "total": 0 }`.
- **Errors:** AUTH, BIZ, ALL, `422` (bad query value; `field` = the parameter name).

### 8. `POST {b}/products`
- **Permission:** `product:manage`, active business.
- **Body (`ProductCreateRequest`):**

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | **yes** | 2–200 chars after whitespace normalization |
| `description` | string \| null | no | ≤ 2000 chars; `""` → null |
| `sku` | string \| null | no | ≤ 64 chars, `[0-9A-Za-z-_./]`, unique in the shop (case ignored); `""` → null |
| `unit` | unit code | no | default `pcs`. Omit it rather than sending `null` |
| `category_id` | UUID \| null | no | must be an **active** category of this shop |
| `purchase_price` | decimal string \| null | no | ≥ 0, ≤ 4 decimals |
| `selling_price` | decimal string | **yes** | ≥ 0 (0 allowed), ≤ 2 decimals |
| `barcodes` | string[] | no | 0–10 codes, no repeats, each valid (§F). Omit or `[]` for none; `null` → 422 |

- **201:** `ProductResponse` (`status: "active"`, `version: 1`) **+ `Location`**.
- **Errors:** AUTH, BIZ, WRITE, ALL, plus:

| HTTP · code | `details[].field` | When |
|---|---|---|
| 409 `DUPLICATE_BARCODE` | `barcodes` | a code is already used in this shop (also by a deactivated product). `message` names that product |
| 409 `DUPLICATE_SKU` | `sku` | SKU used by another product (also deactivated) |
| 422 `CATEGORY_NOT_FOUND` | `category_id` | not a category of this shop |
| 422 `CATEGORY_DEACTIVATED` | `category_id` | category is deactivated |
| 422 `VALIDATION_ERROR` | field name, `barcodes.<index>`, or `barcodes` | format/required/length; price sent as a JSON number; > 10 or repeated barcodes (`barcodes`) |

### 9. `GET {b}/products/lookup?barcode=<code>`
- **Permission:** `product:read` (owner, seller).
- **Query:** `barcode` (required; URL-encode it — use Axios `params`). Ends are trimmed, then it must match the barcode format.
- **200:** `ProductResponse`. **Deactivated products are returned too** (`status: "deactivated"`) — show that clearly.
- **Errors:** AUTH, BIZ, ALL, plus:
  - `404 BARCODE_NOT_FOUND` — no product in this shop has this code. Owner: offer "Create a product with this barcode".
  - `422 VALIDATION_ERROR` (`field: "barcode"`), message depends on the input (API contract §7.1):

    | Input | Message |
    |---|---|
    | no `barcode` parameter | `This field is required.` |
    | `barcode=` (empty) | `String should have at least 1 character` (framework text) |
    | > 256 characters | `Must be at most 256 characters.` |
    | only spaces, inner space, non-ASCII, or 65–256 characters | `A barcode has 1 to 64 letters, digits or symbols and no spaces.` |

    Best: trim and check `^[!-~]{1,64}$` in the UI before calling, so these rarely reach the user.
- Matching is **exact and case-sensitive**.

### 10. `GET {b}/products/{product_id}`
- **Permission:** `product:read`.
- **200:** `ProductResponse`. Deactivated products are returned.
- **Errors:** AUTH, BIZ, ALL, `404 NOT_FOUND` (product does not exist or belongs to another shop).

### 11. `PATCH {b}/products/{product_id}`
- **Permission:** `product:manage`, active business.
- **Body (`ProductUpdateRequest`):** send **only the fields that changed**, plus `version`:
  `name`, `description`, `sku`, `unit`, `category_id`, `purchase_price`, `selling_price`, `version`.
  - Clear `description`, `sku`, `category_id`, `purchase_price` with `null` (`""` also clears text fields).
  - `name`, `unit`, `selling_price` **cannot be cleared**: `null` → `422` with **`field: "request"`** and a message
    such as `name cannot be empty.` / `name, selling_price cannot be empty.` (a whole-request rule, not a field
    error). A blank-string name (`""`, `"   "`) is a normal field error instead: `field: "name"`, `This field is required.`
  - `barcodes` and `status` are **not accepted** (→ 422); use endpoints #12–#15.
  - `version` optional; stale → `409 VERSION_CONFLICT`. **Always send it.**
  - Nothing actually changed → `200`, same `version`.
  - Keeping a product's current, now-deactivated category is allowed (the check runs only when `category_id` changes).
  - Deactivated products can be edited.
- **200:** `ProductResponse` with the new `version`.
- **Errors:** AUTH, BIZ, WRITE, ALL, plus `404 NOT_FOUND`, `409 VERSION_CONFLICT`, `409 DUPLICATE_SKU`,
  `422 CATEGORY_NOT_FOUND`, `422 CATEGORY_DEACTIVATED`, `422 VALIDATION_ERROR`, and `409 PRODUCT_UNIT_LOCKED`
  (`field: "unit"`). **`PRODUCT_UNIT_LOCKED` cannot happen yet**: no guard is registered until Module 03 adds stock.
  Handle the code anyway (show the message on the unit field).
  `DUPLICATE_BARCODE` and `TOO_MANY_BARCODES` **cannot** come from this endpoint (it accepts no barcodes).

### 12. `POST {b}/products/{product_id}/deactivate`
- **Permission:** `product:manage`, active business. **No body.**
- **200:** `ProductResponse` (`status: "deactivated"`, `deactivated_at` set, new `version`).
- Hidden from the default list (`status=active`); still found by lookup and by `status=deactivated|all`. Its SKU and barcodes stay reserved.
- **Errors:** AUTH, BIZ, WRITE (no 400), ALL, `404 NOT_FOUND`, `409 PRODUCT_ALREADY_DEACTIVATED`.

### 13. `POST {b}/products/{product_id}/restore`
- **Permission:** `product:manage`, active business. **No body.**
- **200:** `ProductResponse` (`status: "active"`, `deactivated_at: null`, new `version`).
- Restore works even if the product's category is deactivated (the product keeps it).
- **Errors:** AUTH, BIZ, WRITE (no 400), ALL, `404 NOT_FOUND`, `409 PRODUCT_NOT_DEACTIVATED`.

### 14. `POST {b}/products/{product_id}/barcodes`
- **Permission:** `product:manage`, active business. Works on deactivated products too.
- **Body:** `{ "barcode": string }`.
- **201:** the **whole** `ProductResponse` including the new barcode, **+ `Location`** (the product URL).
- **Errors:** AUTH, BIZ, WRITE, ALL, plus:
  - `404 NOT_FOUND` (product)
  - `422 TOO_MANY_BARCODES` (`field: "barcode"`) — the product already has 10 (checked first)
  - `409 DUPLICATE_BARCODE` (`field: "barcode"`) — used by another product **or already on this product**
  - `422 VALIDATION_ERROR` (`field: "barcode"`) — invalid format
- There is no "move barcode" operation: remove it from the other product first (#15), then add it.

### 15. `DELETE {b}/products/{product_id}/barcodes/{barcode_id}`
- **Permission:** `product:manage`, active business. Works on deactivated products too.
- `barcode_id` is the barcode's `id` from `product.barcodes[]`, **not** the code itself.
- **200:** the whole `ProductResponse` without that barcode. The code is free to use again immediately.
- **Errors:** AUTH, BIZ, WRITE (no 400), ALL, `404 NOT_FOUND` (product, or this barcode id is not on this product).

---

## D. Frontend screens and components

These describe **what the backend supports**. Layout and visuals follow the existing design system (see §K).
Route names below are suggestions that match the existing `/b/:businessId/...` pattern.

### D.1 Products list — suggested `/b/:businessId/products`
- **Data:** #7 (list), #2 (`status=all`, for the category filter and names), #1 (unit labels).
- **Search box** → `q` (≤ 100 chars; debounce; reset to page 1 on change). One box finds by name, SKU prefix or exact barcode.
- **Status tabs:** Active (default) / Deactivated / All → `status`.
- **Category filter:** "All", "No category" (`category_id=none`), then categories from #2. Deactivated categories may be
  listed (marked) because products can still have them.
- **Has barcode filter (optional):** any / with / without → `has_barcode`.
- **Sort select:** the 8 `sort` values.
- **Columns:** name · SKU · category name · unit label · selling price + currency · **purchase price (owner only, see §E)**
  · status badge · barcodes count (optional).
- **Pagination:** from `total` and `page_size`: `pages = max(1, ceil(total / page_size))` (same pattern as
  `BusinessPickerPage`). If a page comes back empty while `total > 0`, go to the last page.
- **Owner actions:** "New product" button → form. Row click → details (both roles).
- **Barcode scan field (owner and seller):** an input that calls #9 on Enter:
  - 200 → open the product details (show a "deactivated" badge if so).
  - `404 BARCODE_NOT_FOUND` → seller: "No product with this barcode"; owner: also a "Create product with this barcode"
    button that opens the create form with `barcodes: [code]` prefilled.
  - 422 → show the barcode format message.

### D.2 Product create / edit form
- **Data:** #1 (units), #2 `status=active` (category choices), #8 (create), #11 (edit).
- **Fields:** name (required) · description (multi-line) · SKU · unit select (default `pcs`) · category select
  (optional, "No category") · selling price (required, text input) · purchase price (owner only, optional, text input).
- **Create only:** barcodes list (0–10 entries, no duplicates). In **edit**, barcodes are not part of the form; they are
  managed on the details page (#14/#15), because `PATCH` rejects `barcodes`.
- **Edit:**
  - Pre-fill from the latest `ProductResponse`; send only changed fields plus `version`.
  - If the product's current category is deactivated, show it as the selected (disabled-looking) option; sending it
    unchanged is fine, choosing it again after changing away is not (`422 CATEGORY_DEACTIVATED`).
  - Clearing an optional field sends `null`.
- **Prices:** always send strings exactly as typed (trimmed), never `Number(...)`. See §F for the accepted format.
- **Errors:** map `details[].field` to form fields with the existing `applyApiFieldErrors`; anything not mapped →
  form-level `ErrorAlert` (see §G for `barcodes.0` and `request`).
- **After success:** replace cached product data with the response; invalidate the product list queries.

### D.3 Product details — suggested `/b/:businessId/products/:productId`
- **Data:** #10. Show name, description, SKU, unit label, category (mark if deactivated — see §G), selling price + currency,
  purchase price (owner only), barcodes, status, `deactivated_at`, created/updated dates (existing date formatter).
- **Owner actions:** Edit (form) · Deactivate / Restore (`ConfirmDialog`, #12/#13) · Add barcode (#14) · Remove barcode (#15, confirm).
  Every action returns the full product: replace the page data with it.
- **Seller:** read-only, no action buttons, no purchase price.
- `404 NOT_FOUND` → "Product not found" state with a link back to the list.

### D.4 Categories management — suggested `/b/:businessId/categories`
- **Data:** #2 with a status filter (Active / Deactivated / All).
- **Columns:** name · active product count (`product_count`) · status.
- **Owner actions:** Create (dialog, #3) · Rename (dialog, #4, send `version`) · Deactivate / Restore (#5/#6, confirm).
  No delete. No single-category GET: edit using the row from the list, then refresh the list.
- **Seller:** the backend lets sellers **read** the list (needed for the product filter). Whether sellers see this page
  at all is a UI decision (see §L, unknown U-2).

### D.5 Unit selection
- Load #1 once per session (it never changes during a session: long `staleTime`). Show `labels[current language]`
  with the existing i18n language; store and send the `code`.
- Default `pcs`. Units are not editable by users.

### D.6 Search and pagination (shared rules)
- Keep list parameters in the URL query string (so back/forward and refresh keep the view) — suggestion.
- Changing `q`, `status`, `category_id`, `has_barcode`, `sort` or `page_size` → reset to page 1.
- `page_size` choices must stay within 1–100.

---

## E. Permissions (Owner vs Seller)

Read permissions from `my_permissions` of `GET {b}` (already loaded by `BusinessGate` into `useBusinessAccess()`).
Check single codes with `can(...)` / `canChange(...)`; **never compare whole lists** and never use `my_role` for this.

| Code | Owner | Seller | Frontend use |
|---|---|---|---|
| `product:read` | ✓ | ✓ | product list, details, lookup, categories list, units |
| `product:manage` | ✓ | — | create/edit/deactivate/restore products and categories; add/remove barcodes |
| `product_cost:read` | ✓ | — | show the purchase price field/column |

**Seller (verified in code):**
- Can list, search, filter and sort products; open product details; look up by barcode; list categories; load units.
- Cannot create, edit, deactivate or restore products or categories, or add/remove barcodes → `403 PERMISSION_DENIED`.
- `purchase_price` is **always `null`** for a seller, whatever is stored (the presenter removes it). Hide the field
  and column based on **`can("product_cost:read")`**, not on whether the value is null (an owner's product may simply have no purchase price).

**Owner:**
- Everything above, plus all writes (while the business is active).
- Sees `purchase_price` (it may be `null` when not set).

**Deactivated business (owner):** reads work; every write returns `409 BUSINESS_DEACTIVATED`. Use the existing
`canChange("product:manage")` to hide or disable write actions (it is false when the business is read-only).

UI checks only hide actions; the backend enforces every permission and tenant boundary regardless.

---

## F. Validation rules (exact backend rules)

| Field | Rule | Backend message (422 unless noted) |
|---|---|---|
| Product `name` | Whitespace is normalized (ends trimmed, inner runs → one space), then **2–200** characters. Required. Duplicates across products are allowed | `The product name must be between 2 and 200 characters.` · missing or blank string: `This field is required.` (`field: "name"`) · `null` in PATCH: `name cannot be empty.` (`field: "request"`) |
| Category `name` | Same normalization, **2–100** characters; then the case-folded form (`ß`→`ss`, `ﬁ`→`fi`) must also be ≤ 100 | `The category name must be between 2 and 100 characters.` · `The category name is too long (maximum 100 characters; some letters, such as "ß", count as two).` |
| Category uniqueness | Per shop, case and repeated spaces ignored; deactivated categories count | 409 `DUPLICATE_CATEGORY` |
| `description` | Ends trimmed, **inner spaces and line breaks kept**; `""` → null; ≤ **2000** characters | `Must be at most 2000 characters.` |
| `sku` | Ends trimmed; `""` → null; ≤ **64** characters; only `0-9 A-Z a-z - _ . /`; no spaces. Stored as typed; uniqueness ignores case (`cola-05` = `COLA-05`); deactivated products count | `An SKU has up to 64 letters, digits, dashes, underscores, dots or slashes, no spaces.` · 409 `DUPLICATE_SKU` |
| Barcode | Ends trimmed, then `^[!-~]{1,64}$`: 1–64 **printable ASCII** characters (digits, Latin letters, symbols), no spaces, no Cyrillic. Stored exactly as scanned (**case-sensitive**). Unique per shop, including deactivated products | `A barcode has 1 to 64 letters, digits or symbols and no spaces.` · 409 `DUPLICATE_BARCODE` |
| Barcodes list (create) | ≤ **10**, no repeats | `A product can have at most 10 barcodes.` · `Each barcode may appear only once.` (field `barcodes`) |
| Barcodes per product (add) | ≤ 10 total | 422 `TOO_MANY_BARCODES` |
| `selling_price` | **JSON string**; regex `^[0-9]+(\.[0-9]{1,2})?$` after trimming; ≥ 0 (0 allowed); ≤ 15 integer digits; ≤ **2** decimals | see below |
| `purchase_price` | Same, but ≤ **4** decimals; optional/nullable; may exceed the selling price | see below |
| `unit` | One of `pcs pack box kg g l ml m` | Pydantic's enum message (lists the allowed values) |
| `category_id` | UUID of an active category of this shop | `Must be a valid identifier (UUID).` · 422 `CATEGORY_NOT_FOUND` / `CATEGORY_DEACTIVATED` |
| `version` | integer ≥ 1 (optional) | 409 `VERSION_CONFLICT` when stale |

**Money input messages:**
- a JSON number (`7`, `7.5`) or other non-string → `Send the amount as a decimal string, for example "12.50".`
- negative, sign, exponent, comma, `.5`, `7.`, letters, empty → `Enter an amount of zero or more, for example "12.50".`
- more than 15 integer digits → `The amount is too large.`
- too many decimals → `Use at most 2 decimal places.` / `Use at most 4 decimal places.`

**Money output:** decimal strings with **2–4 decimals**: `"7.00"`, `"3.50"`, `"0.125"`, `"5.2000"` is returned as `"5.20"`.
Always shown with `currency` (the business base currency, e.g. `"TJS"`). Never do money arithmetic with JS numbers.
To display, format the string itself (split on `.`); do not round-trip through `Number`.

**Units and decimal precision:** units carry `quantity_decimals` (0 or 3) for **quantities**, which Module 02 does not
have. Prices do not depend on the unit (selling ≤ 2 decimals, purchase ≤ 4 decimals for every unit).

**Version / concurrency:** products and categories have `version`. It increases when the record changes. Send
the `version` you displayed with every `PATCH`; on `409 VERSION_CONFLICT` reload the record and let the user re-apply.
After any action, replace your copy with the response (it carries the current `version`).

Suggested client-side checks (Zod, mirroring the above) are fine, but the backend is the final authority; always
show backend field errors too.

---

## G. UI state handling

| State | What the backend does | Suggested UI |
|---|---|---|
| Loading | — | `Skeleton` rows for lists, `PageSpinner`/skeleton for details |
| Empty shop | `{ items: [], total: 0 }` with no filters | `EmptyState`: owner → "Add your first product" button; seller → plain text |
| Search/filter with no results | `items: []`, `total: 0` | "No products match" + "Clear filters" |
| Page beyond the last | `items: []`, `total > 0` (not an error) | jump to the last page |
| Validation error | `422 VALIDATION_ERROR`, `details[]` with `field` | map to fields; unknown fields → form `ErrorAlert` |
| — list item fields | `field: "barcodes.0"` (0-based index) | map to the matching barcode row |
| — whole-list rules | `field: "barcodes"` (> 10, repeats) | message under the barcodes list |
| — clearing a required field on PATCH | `null` for `name`/`unit`/`selling_price` → whole-request error `field: "request"`, message e.g. `name cannot be empty.` (confirmed 2026-12-04 against the real schema and error handlers without a database; the suite has a schema-level test but **no API-level test** of this field path) | form-level alert; better: prevent it client-side |
| — query params | `field` = parameter name (`q`, `page_size`, `barcode`, `category_id`, …) | reset the bad filter |
| Business-rule 422 | `CATEGORY_NOT_FOUND`, `CATEGORY_DEACTIVATED`, `TOO_MANY_BARCODES` (with `details`) | show on the field; refresh the category list |
| Permission denied | `403 PERMISSION_DENIED` | should not happen if buttons are hidden; show `ErrorAlert` |
| Not found | `404 NOT_FOUND` (product/category/barcode); `404 BARCODE_NOT_FOUND` (lookup) | "not found" state with a way back; lookup → see D.1 |
| Business not accessible | `404 NOT_FOUND` from any `{b}` route | existing `BusinessNotFoundState` |
| Version conflict | `409 VERSION_CONFLICT` | "Changed by someone else" + Reload; keep the user's input if possible |
| Duplicates | `409 DUPLICATE_SKU` / `DUPLICATE_BARCODE` / `DUPLICATE_CATEGORY` (with field `details`) | show on the field; for barcodes the top-level `message` names the product using it |
| Lifecycle conflicts | `409 PRODUCT_ALREADY_DEACTIVATED`, `PRODUCT_NOT_DEACTIVATED`, `CATEGORY_ALREADY_DEACTIVATED`, `CATEGORY_NOT_DEACTIVATED` | someone else already did it: refresh and show the current status |
| Business deactivated | `409 BUSINESS_DEACTIVATED` on writes | existing `DeactivatedBanner`; hide/disable write actions |
| Network / timeout | `CLIENT_NETWORK_ERROR` / `CLIENT_TIMEOUT` (frontend codes) | `LoadFailedState` with Retry |
| Server error | `500 INTERNAL_ERROR` + `request_id` | `ErrorAlert` showing the request id |
| Deactivated product | `status: "deactivated"`, `deactivated_at` | status `Badge`; owner sees Restore; lookup result shows a clear "deactivated" notice |
| Deactivated category | `status: "deactivated"` in the category list; **a product's `category` object has only `id` and `name`, no status** (API contract §3) | look up the category id in `GET {b}/product-categories?status=all` to mark it; there is no other source |

Error text: use the existing `errorMessage(error, t)` (translated text by `code`, else the backend message).
Module 02 codes have **no translation keys yet** (see §K).

---

## H. Important business rules

1. **No stock in Module 02.** No quantity, stock balance or stock movement fields exist, in the API or the database.
   Do not show stock columns or "in stock" badges.
2. **No purchases, no sales, no checkout** in Module 02 (Modules 03 and 04).
3. **No hard delete.** Products and categories are deactivated and restored. Barcodes are the only thing that is
   removed (detached from the product).
4. **Deactivated products keep their SKU and barcodes reserved.** Another product cannot use them until they are
   cleared/removed from the deactivated product.
5. **Category names are unique per shop, ignoring case and repeated spaces**, including deactivated categories.
6. **Categories are flat** (no parent/child). A deactivated category stays on its products but cannot be newly assigned.
7. **Base currency lock (Module 01 settings):** once the shop has **any** product (active or deactivated), changing
   `base_currency` in `PATCH {b}/settings` returns `409 BASE_CURRENCY_LOCKED` (`field: "base_currency"`). The existing
   Settings page already maps the `base_currency` field error; only a translation key is missing.
8. **All prices are in the business base currency**; `currency` is returned on every product.
9. **Selling price is required** and may be `0`. Purchase price is optional, owner-only, and may be higher than the selling price.
10. **Product names may repeat**; SKU and barcodes may not (per shop).
11. **Barcodes:** up to 10 per product, exact and case-sensitive, ASCII only; lookup finds deactivated products too.
12. **Unit change** is currently always allowed; from Module 03 on it will be refused once stock exists (`PRODUCT_UNIT_LOCKED`).
13. **Tenant isolation:** ids from another shop behave like unknown ids (404 / `CATEGORY_NOT_FOUND`).

---

## I. TypeScript API models

Matches `backend/app/schemas/product.py` exactly. Suggested place: a new "Module 02" section in
`frontend/src/lib/api/types.ts` (it is re-exported by `@/lib/api`), following the existing conventions.

```ts
// ----------------------------------------------------------------------------- Module 02: products

/** Extend the existing Permission union (Module 01 types.ts) with: */
//   | "product:read" | "product:manage" | "product_cost:read"

/** Money as a decimal string, e.g. "12.50". Never a JS number. */
export type DecimalString = string;

export type UnitCode = "pcs" | "pack" | "box" | "kg" | "g" | "l" | "ml" | "m";
export type ProductStatus = "active" | "deactivated";
export type CategoryStatus = "active" | "deactivated";
export type CatalogStatusFilter = "active" | "deactivated" | "all";
export type ProductSort =
  | "name" | "-name"
  | "created_at" | "-created_at"
  | "updated_at" | "-updated_at"
  | "selling_price" | "-selling_price";

// --- units
export interface UnitLabels {
  tg: string;
  ru: string;
  en: string;
}

export interface UnitResponse {
  code: UnitCode;
  fractional: boolean;
  /** 0 or 3; for quantities in Modules 03/04 (Module 02 has no quantities). */
  quantity_decimals: number;
  labels: UnitLabels;
}

export interface UnitListResponse {
  items: UnitResponse[];
}

// --- categories
export interface CategoryResponse {
  id: Uuid;
  name: string;
  status: CategoryStatus;
  /** Number of ACTIVE products in this category. */
  product_count: number;
  deactivated_at: IsoDateTime | null;
  version: number;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface CategoryListResponse {
  items: CategoryResponse[];
  total: number;
}

export interface CategoryCreateRequest {
  name: string;
}

export interface CategoryUpdateRequest {
  name: string;
  version?: number;
}

export interface CategoryListParams {
  status?: CatalogStatusFilter;
}

// --- products
/** Category as embedded in a product (no status: join with the category list if needed). */
export interface CategoryRef {
  id: Uuid;
  name: string;
}

export interface ProductBarcodeResponse {
  /** Use this id for DELETE …/barcodes/{barcode_id}. */
  id: Uuid;
  barcode: string;
  created_at: IsoDateTime;
}

export interface ProductResponse {
  id: Uuid;
  name: string;
  description: string | null;
  sku: string | null;
  unit: UnitCode;
  category: CategoryRef | null;
  /** Always null for callers without product_cost:read (sellers). */
  purchase_price: DecimalString | null;
  selling_price: DecimalString;
  /** Business base currency, e.g. "TJS". */
  currency: string;
  barcodes: ProductBarcodeResponse[];
  status: ProductStatus;
  deactivated_at: IsoDateTime | null;
  version: number;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface ProductListResponse {
  items: ProductResponse[];
  page: number;
  page_size: number;
  total: number;
}

export interface ProductListParams {
  page?: number;
  /** 1–100, default 25. */
  page_size?: number;
  /** ≤ 100 characters. */
  q?: string;
  status?: CatalogStatusFilter;
  /** A category id, or "none" for products without a category. */
  category_id?: Uuid | "none";
  has_barcode?: boolean;
  sort?: ProductSort;
}

export interface ProductCreateRequest {
  name: string;
  description?: string | null;
  sku?: string | null;
  /** Default "pcs". */
  unit?: UnitCode;
  category_id?: Uuid | null;
  purchase_price?: DecimalString | null;
  selling_price: DecimalString;
  /** 0–10 codes; omit or [] for none (null is rejected). */
  barcodes?: string[];
}

/** Partial update: send only changed fields. `barcodes` and `status` are not accepted. */
export interface ProductUpdateRequest {
  name?: string;
  description?: string | null;
  sku?: string | null;
  unit?: UnitCode;
  category_id?: Uuid | null;
  purchase_price?: DecimalString | null;
  /** Cannot be cleared. */
  selling_price?: DecimalString;
  version?: number;
}

export interface BarcodeCreateRequest {
  barcode: string;
}

export interface BarcodeLookupParams {
  barcode: string;
}
```

There are **no** fields for stock, quantity, images, VAT, cost history or barcode type. Do not add them.

---

## J. Frontend integration checklist

**Setup**
- [ ] Backend running locally at migration head `0003_mini_products_barcodes`; `npm run dev` with the `/api` proxy.
- [ ] Test accounts: one owner and one seller of the same shop (create the seller from the Staff page).

**Types and API layer**
- [ ] Add `product:read`, `product:manage`, `product_cost:read` to the `Permission` union.
- [ ] Add the §I types.
- [ ] `features/products/api.ts` (and `features/categories/api.ts` or one combined module) with one function per endpoint, using `http` from `@/lib/api` and Axios `params` for queries.
- [ ] Query keys for units, categories (per business + status) and products (list params, detail) under `queryKeys`.
- [ ] Invalidate/replace caches after every write (list + detail + categories where `product_count` changes).

**Screens**
- [ ] Products list: search, status tabs, category filter (incl. "none"), has-barcode filter, sort, pagination, empty states.
- [ ] Barcode scan/lookup input with the 200 / `BARCODE_NOT_FOUND` / 422 cases; owner "create with this barcode".
- [ ] Product create form (with barcodes) and edit form (without barcodes, sends changed fields + `version`).
- [ ] Product details with barcode add/remove, deactivate/restore (confirm dialogs).
- [ ] Categories page: list with status filter, create, rename (with `version`), deactivate/restore.
- [ ] Units select from `GET /product-units`, labels in the current language.
- [ ] Routes, `paths`, sidebar items (`BusinessGate` nav) gated by `can("product:read")`; write routes/actions by `canChange("product:manage")`.

**Rules to verify by hand**
- [ ] Prices are sent as strings; typing `7`, `7.5`, `7.50` works; `7.555` (selling) shows the backend message.
- [ ] Prices are displayed from the string with the currency; no float rounding anywhere.
- [ ] Seller: no create/edit/deactivate/barcode buttons, no purchase price column/field, categories read-only (or hidden).
- [ ] Owner on a deactivated business: writes hidden/disabled; reads work.
- [ ] Duplicate SKU (different case) → 409 on the SKU field; duplicate barcode → 409 with the product name in the message.
- [ ] Duplicate category name in different case → 409 `DUPLICATE_CATEGORY`.
- [ ] `ß`×51 category name → 422 with the "count as two" message.
- [ ] Two tabs edit the same product → second save gets `409 VERSION_CONFLICT` with Reload.
- [ ] Deactivated product: hidden from the default list, shown under Deactivated/All, found by lookup with a notice, restorable.
- [ ] Deactivated category: not offered in the product form; still shown on products that have it.
- [ ] Page beyond the end and empty search behave as in §G.
- [ ] After the first product exists, Settings → change base currency shows `BASE_CURRENCY_LOCKED` on the currency field.
- [ ] `X-Request-ID` shown in server-error alerts.

**Quality**
- [ ] i18n keys added in `en.ts` (and handed to the team for `tg`/`ru`); `npm run i18n:check`.
- [ ] Component/API tests with MSW fixtures shaped exactly like §I (owner and seller variants: seller `purchase_price: null`).
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` all pass.

---

## K. Existing frontend — inspection results (2026-12-04, read-only)

| Topic | Found |
|---|---|
| Stack | React 19.3, TypeScript 5.9 (strict), Vite 7.3, Tailwind CSS 4.3, React Router 7.18, TanStack Query 5, React Hook Form 7 + Zod 4, Axios 1.21, lucide-react icons; tests: Vitest 4, Testing Library, MSW 2 (`frontend/package.json`) |
| Structure | `src/app` (router, providers), `src/routes` (`paths.ts`, guards, `BusinessGate`, `RequirePermission`), `src/lib/api` (client, errors, token store, types), `src/lib/i18n` (tg/ru/en), `src/components/{ui,layout,forms}`, `src/features/{auth,account,business,members}` |
| API client | `src/lib/api/client.ts`: Bearer header, single-flight refresh, retry on `TOKEN_EXPIRED`, typed `ApiError` with `fieldErrors()` and `requestId`. Feature modules import `http` from `@/lib/api` (pattern: `features/members/api.ts`) |
| Auth integration | `RequireAuth`, `RequirePasswordSet`, session events; memory-only tokens |
| Routing | `createBrowserRouter`, lazy pages; business pages under `/b/:businessId` inside `BusinessGate`; nav items built in `BusinessGate`; permission gate `RequirePermission` |
| Business context | `useBusinessAccess()` → `can(permission)`, `canChange(permission)`, `isReadOnly` (from `my_permissions` and business status) |
| UI components | Button, Input, Select, Card, Dialog, ConfirmDialog, Table (THead/TBody/TR/TH/TD), Badge, Alert, ErrorAlert, Spinner/PageSpinner, Skeleton, EmptyState, DetailRow, ListRow, StatCard, Toast; layout: AppShell, Sidebar, PageHeader, StatusStates (NotFound, BusinessNotFound, Forbidden, LoadFailed), DeactivatedBanner |
| Forms | `FormField`, `applyApiFieldErrors(error, setError, fields)` (exact field-name match) |
| Design tokens | Tailwind theme "FINLEDIQ Dark Premium Emerald" in `src/styles/index.css` (`--color-canvas`, `--color-surface*`, `--color-fg*`, `--color-line*`, `--color-success/warning/danger/info`, …). Reuse these; do not add new colors without the design owner |
| i18n | `src/lib/i18n/messages/{en,ru,tg}.ts`; error texts keyed `errors.<CODE>`; `errorMessage()` falls back to the backend message |

**Missing pieces for Module 02** (to be built; none of these require a new dependency):
1. `Permission` union lacks `product:read`, `product:manage`, `product_cost:read` — `can("product:read")` will not type-check until added.
2. No product/category/unit types, API functions, query keys, routes, paths or sidebar items.
3. No i18n keys for the new screens or the Module 02 error codes: `BARCODE_NOT_FOUND`, `DUPLICATE_BARCODE`, `DUPLICATE_SKU`,
   `DUPLICATE_CATEGORY`, `PRODUCT_ALREADY_DEACTIVATED`, `PRODUCT_NOT_DEACTIVATED`, `CATEGORY_ALREADY_DEACTIVATED`,
   `CATEGORY_NOT_DEACTIVATED`, `PRODUCT_UNIT_LOCKED`, `CATEGORY_NOT_FOUND`, `CATEGORY_DEACTIVATED`, `TOO_MANY_BARCODES`,
   and `BASE_CURRENCY_LOCKED` (Module 01 settings). Until added, the English backend message is shown.
4. No multi-line text input component (needed for `description`); build one in `components/ui` with the existing field classes.
5. No reusable pagination component (the business list has inline pagination you can extract or copy).
6. No money display helper (`src/lib/format` has only `date.ts`); add a string-based formatter.
7. `applyApiFieldErrors` matches field names exactly: barcode rows (`barcodes.0`) need a mapping to your field-array
   names, and `field: "request"` must go to the form-level alert.
8. MSW fixtures for products, categories and units.

---

## L. Open questions

None of these is decided here. The grouping is an engineering suggestion about **when** an answer is needed; the
answers themselves belong to the people named. Nothing below may be built before it is answered (in particular,
no camera scanning and no tax fields).

### L.A — Required before frontend implementation starts

| # | Question | Why it blocks | Who decides |
|---|---|---|---|
| U-1 | **Barcode input method for Module 02.** The backend only receives a text code. A text input works with USB/Bluetooth scanners that type the code and press Enter. Camera scanning would need a new library and is **not approved**. Confirm that Module 02 uses a text input only | Decides the lookup component and whether a dependency request is needed | Product owner |
| U-2 | **Seller access to categories:** a read-only Categories page, or only the category filter on the products list? (The backend allows sellers to list categories either way.) | Decides routes, guards and sidebar items | Product owner |
| U-3 | **Navigation:** where Products and Categories appear in the sidebar (order, one item or two) | Decides routes and the `BusinessGate` nav list | Product owner / design |

### L.B — Can be decided during frontend implementation

| # | Question | Who decides |
|---|---|---|
| U-4 | Should price inputs accept a **comma** as the decimal separator and convert it to `.` before sending? (The backend rejects `"12,50"`; whatever is chosen, the request must contain a dot.) | Product owner / Madina |
| U-5 | Money **display** format (thousands separator, currency placement such as `7.00 TJS`). Not defined by the backend; it returns a decimal string plus `currency` | Product owner / design |
| U-6 | tg/ru wording of the new screens and Module 02 error messages (English fallback works meanwhile) | Translators / product owner |
| U-7 | Case-insensitive **name** search and name sorting for Cyrillic/Tajik letters depend on the PostgreSQL locale. Not verified (no database access in the documentation phases). Test with real Tajik/Russian names during implementation and report any surprise | Backend to confirm |

### L.C — Can be postponed to a later module or release

| # | Question | When |
|---|---|---|
| U-8 | Unit label wording (O-02). No frontend impact: labels always come from `GET /product-units` | Product owner, any time |
| U-9 | Production API URL and CORS origins. Local development uses the Vite proxy; nothing to configure now | Deployment planning |
| U-10 | VAT / fiscal receipts (O-01). Nothing to build in Module 02 | Product owner, before Module 04 |
| U-11 | Camera barcode scanning, if ever wanted. Needs product approval and a dependency decision | Later release |

---

## M. Change log

| Date | Change |
|---|---|
| 2026-12-04 | First version, written from the backend source code (15 endpoints) and the existing frontend structure. |
| 2026-12-04 | Aligned with the updated API contract and spec (no behaviour change): exact lookup messages per input (#9); `field: "request"` when clearing required fields, distinct from blank-name field errors (#11, §F, §G); PATCH cannot return barcode errors; category status only from the category list; open questions grouped by when they are needed (§L). |
