# FINLEDIQ Mini — Module 02 API Contract (Products & Barcodes)

**For:** frontend developer · **Status:** **implemented** in the backend (2026-11-30); see the spec §25 for verification.
Field names and codes are stable from here on; any change will appear in the change log.
**Spec:** [../mini/modules/module-02-products-barcodes/MODULE_SPEC.md](../mini/modules/module-02-products-barcodes/MODULE_SPEC.md)

All general rules of the [Module 01 contract §0](mini-module-01-business-account-access.md) apply: base URL
`/api/v1`, Bearer token, error envelope, `X-Request-ID`, 422 for unknown fields, token refresh,
`PASSWORD_CHANGE_REQUIRED`. `{b}` = `/api/v1/businesses/{business_id}`.

---

## 0. Module rules for the frontend

| Topic | Rule |
|---|---|
| Money in requests | **Decimal strings only**: `"7"`, `"7.5"`, `"7.50"`. JSON numbers (`7`, `7.5`) → 422. Selling price: ≤ 2 decimals; purchase price: ≤ 4 decimals; both ≥ 0 |
| Money in responses | Decimal strings with 2–4 decimals: `"7.00"`, `"3.50"`, `"0.125"`. Show with `currency`. Never do money arithmetic with JS floats |
| Permissions | From `my_permissions` of `GET {b}`: `product:read` (owner, seller), `product:manage` (owner), `product_cost:read` (owner). Use `includes(...)`; **never compare the whole list** |
| Purchase price | Always `null` for sellers (no `product_cost:read`), whatever is stored. Hide the field and column for them |
| Deactivated business | Every write → 409 `BUSINESS_DEACTIVATED` (listed again under each write endpoint below). Reads keep working |
| Not found | 404 `NOT_FOUND` means both "does not exist" and "not in this shop" |
| Order of checks | Request validation (422) happens **before** the business, permission and status checks — see §7.6 |

> **Change to Module 01 (in effect):** `my_permissions` of a seller is now `["business:read", "product:read"]`;
> the owner additionally has `product:manage` and `product_cost:read`. Once the shop has products (active or
> deactivated), `PATCH {b}/settings` with a different `base_currency` returns `409 BASE_CURRENCY_LOCKED`
> (field `base_currency`). See the Module 01 contract change log.

---

## 1. Units — `GET /api/v1/product-units` · signed in

A fixed list; codes never change. Cache it for the session; show `labels[language]`.

```json
{
  "items": [
    { "code": "pcs",  "fractional": false, "quantity_decimals": 0, "labels": { "tg": "дона",  "ru": "шт",   "en": "pcs" } },
    { "code": "pack", "fractional": false, "quantity_decimals": 0, "labels": { "tg": "баста", "ru": "упак", "en": "pack" } },
    { "code": "box",  "fractional": false, "quantity_decimals": 0, "labels": { "tg": "қуттӣ", "ru": "кор",  "en": "box" } },
    { "code": "kg",   "fractional": true,  "quantity_decimals": 3, "labels": { "tg": "кг",    "ru": "кг",   "en": "kg" } },
    { "code": "g",    "fractional": true,  "quantity_decimals": 3, "labels": { "tg": "г",     "ru": "г",    "en": "g" } },
    { "code": "l",    "fractional": true,  "quantity_decimals": 3, "labels": { "tg": "л",     "ru": "л",    "en": "l" } },
    { "code": "ml",   "fractional": true,  "quantity_decimals": 3, "labels": { "tg": "мл",    "ru": "мл",   "en": "ml" } },
    { "code": "m",    "fractional": true,  "quantity_decimals": 3, "labels": { "tg": "м",     "ru": "м",    "en": "m" } }
  ]
}
```
`quantity_decimals` matters for quantity inputs in stock and checkout (Modules 03/04). The label wording is
still being reviewed and may change; the codes will not.

---

## 2. Categories

### Category object

```json
{
  "id": "0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d",
  "name": "Drinks",
  "status": "active",
  "product_count": 42,
  "deactivated_at": null,
  "version": 1,
  "created_at": "2026-12-01T08:00:00Z",
  "updated_at": "2026-12-01T08:00:00Z"
}
```
`product_count` = active products in the category.

There is **no `GET` for a single category**. To load one (for example into an edit form), take it from the
list: `GET {b}/product-categories?status=all` and pick it by `id`. Categories are few and the list is not paginated.

### 2.1 List — `GET {b}/product-categories` · `product:read`
Query `status` = `active` (default) | `deactivated` | `all`. Sorted by name, no pagination.
→ `200 { "items": [ ... ], "total": 3 }`

### 2.2 Create — `POST {b}/product-categories` · `product:manage`
`{ "name": "Drinks" }` (2–100 chars, see §7.2) → `201` with the category object in the body.
**No `Location` header** (there is no single-category `GET` for it to point to); use the `id` from the body.
Errors: `409 DUPLICATE_CATEGORY` (field `name`; case is ignored: "drinks" = "Drinks") · `409 BUSINESS_DEACTIVATED` · `403` · `422`.

### 2.3 Rename — `PATCH {b}/product-categories/{category_id}` · `product:manage`
`name` is required; `version` is **optional**. With `version`, a stale value → `409 VERSION_CONFLICT`; without it,
the rename is applied to the current version (last write wins).
```json
{ "name": "Soft drinks", "version": 1 }
{ "name": "Soft drinks" }
```
Both → `200` category. Errors: `409 DUPLICATE_CATEGORY` · `409 VERSION_CONFLICT` · `409 BUSINESS_DEACTIVATED` · `404` · `403` · `422`.

### 2.4 Deactivate / restore — `POST {b}/product-categories/{category_id}/deactivate` · `/restore` · `product:manage`
No body → `200` category. Products keep the category, but it can no longer be chosen.
Errors: `409 CATEGORY_ALREADY_DEACTIVATED` / `409 CATEGORY_NOT_DEACTIVATED` · `409 BUSINESS_DEACTIVATED` · `404` · `403`.

---

## 3. Products

### Product object (`ProductResponse`)

Owner view:
```json
{
  "id": "5d2c1b0a-9e8f-4a7b-8c6d-5e4f3a2b1c0d",
  "name": "Coca-Cola 0.5 L",
  "description": null,
  "sku": "COLA-05",
  "unit": "pcs",
  "category": { "id": "0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d", "name": "Drinks" },
  "purchase_price": "5.20",
  "selling_price": "7.00",
  "currency": "TJS",
  "barcodes": [
    { "id": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", "barcode": "5449000000996", "created_at": "2026-12-01T09:00:00Z" }
  ],
  "status": "active",
  "deactivated_at": null,
  "version": 1,
  "created_at": "2026-12-01T09:00:00Z",
  "updated_at": "2026-12-01T09:00:00Z"
}
```
Seller view: identical, except that `"purchase_price": null`.

- `category` may be `null`, or point to a deactivated category. The embedded `category` has **only `id` and
  `name` — no status**. To show whether it is deactivated, look its `id` up in `GET {b}/product-categories?status=all`
  (§2.1). There is no other way to get a category's status.
- `barcodes` may be empty. Products without barcodes are found by name or SKU search.
- Barcodes are listed in the order they were added; barcodes added in the same request are sorted by code.

### Field rules (form hints)

| Field | Rule |
|---|---|
| `name` | required, 2–200 characters after trimming (§7.2); may repeat across products |
| `description` | optional, up to 2,000 characters |
| `sku` | optional, up to 64 characters: letters, digits, `- _ . /`, no spaces; unique in the shop (case is ignored) |
| `unit` | unit code from §1; default `pcs` |
| `category_id` | optional; an active category of this shop |
| `selling_price` | required, decimal string, ≥ 0 (0 allowed), up to 2 decimals |
| `purchase_price` | optional, decimal string, ≥ 0, up to 4 decimals; may be higher than the selling price |
| `barcodes` | create only: 0–10 strings, 1–64 **printable ASCII** characters (§7.1), no spaces, no repeats; stored exactly as scanned (case-sensitive) |

### 3.1 List / search — `GET {b}/products` · `product:read`

| Query | Values | Default |
|---|---|---|
| `page`, `page_size` | ≥ 1; 1–100 | 1, 25 |
| `q` | ≤ 100 chars: name contains (case is ignored) · SKU starts with (case is ignored) · barcode equals | — |
| `status` | `active` · `deactivated` · `all` | `active` |
| `category_id` | UUID, or `none` (products without a category) | — |
| `has_barcode` | `true` · `false` | — |
| `sort` | `name` · `-name` · `created_at` · `-created_at` · `updated_at` · `-updated_at` · `selling_price` · `-selling_price` | `name` |

→ `200 { "items": [ ...product objects... ], "page": 1, "page_size": 25, "total": 1 }`.
An unknown `category_id` gives an empty list. An empty or blank `q` is ignored (§7.4). A page after the last
one returns `items: []` with the real `total` (§7.5).

### 3.2 Create — `POST {b}/products` · `product:manage`

```json
{
  "name": "Coca-Cola 0.5 L",
  "sku": "COLA-05",
  "unit": "pcs",
  "category_id": "0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d",
  "purchase_price": "5.20",
  "selling_price": "7.00",
  "barcodes": ["5449000000996"]
}
```
Minimal: `{ "name": "Bread", "selling_price": "3" }` → `201` product + `Location: /api/v1/businesses/{business_id}/products/{id}`.

| HTTP | code | field | When |
|---|---|---|---|
| 409 | `DUPLICATE_BARCODE` | `barcodes` | barcode already used in this shop (including by a deactivated product); `message` names that product |
| 409 | `DUPLICATE_SKU` | `sku` | SKU already used in this shop (including by a deactivated product) |
| 422 | `CATEGORY_NOT_FOUND` | `category_id` | not a category of this shop |
| 422 | `CATEGORY_DEACTIVATED` | `category_id` | the category is deactivated |
| 422 | `VALIDATION_ERROR` | various | format, required fields, price sent as a number, repeated barcodes |
| 409 | `BUSINESS_DEACTIVATED` | — | |
| 403 | `PERMISSION_DENIED` | — | seller |

```json
{
  "error": {
    "code": "DUPLICATE_BARCODE",
    "message": "Barcode 5449000000996 is already used by the product \"Coca-Cola 0.5 L\".",
    "details": [{ "field": "barcodes", "message": "This barcode is already used in your shop." }],
    "request_id": "6f0c2b8e5d3a4f61a2b9c7d8e1f0a3b4"
  }
}
```
To reuse a barcode or SKU from another product: remove the barcode from that product (§4.2), or clear its SKU
(§3.5), then try again. There is no "move barcode" operation.

### 3.3 Barcode lookup — `GET {b}/products/lookup?barcode=<code>` · `product:read`
Exact match within this shop; URL-encode the code. → `200` product. **Deactivated products are returned** with
`status: "deactivated"`: show "This product is deactivated".
Errors: `404 BARCODE_NOT_FOUND` (owner: offer "Create product with this barcode") · `422 VALIDATION_ERROR` with
`field: "barcode"` — the message depends on the input (§7.1).

### 3.4 Get — `GET {b}/products/{product_id}` · `product:read` → `200` · `404`.

### 3.5 Update — `PATCH {b}/products/{product_id}` · `product:manage`
Send only the fields that changed: `name`, `description`, `sku`, `unit`, `category_id`, `purchase_price`,
`selling_price`, optional `version`. Clear `description`, `sku`, `category_id` or `purchase_price` with `null`
(`""` also works for `description` and `sku`). `name`, `unit` and `selling_price` cannot be cleared (§7.3:
sending `null` gives `field: "request"`). `barcodes` and `status` → 422 (`"This field is not allowed or cannot be
changed here."`). `{ "selling_price": "7.50", "version": 1 }` → `200` (`version` 2). Deactivated products can be
edited. Keeping a product's current category is allowed even if that category has been deactivated (the category is
checked only when `category_id` changes).

| HTTP | code | field | When |
|---|---|---|---|
| 409 | `DUPLICATE_SKU` | `sku` | SKU already used by another product of this shop (including a deactivated one) |
| 409 | `VERSION_CONFLICT` | — | `version` is stale |
| 409 | `PRODUCT_UNIT_LOCKED` | `unit` | unit change refused by a guard — **cannot happen yet**: the guard arrives with Module 03 (stock) |
| 409 | `BUSINESS_DEACTIVATED` | — | |
| 422 | `CATEGORY_NOT_FOUND` / `CATEGORY_DEACTIVATED` | `category_id` | a different category that is not of this shop / is deactivated |
| 422 | `VALIDATION_ERROR` | field name, or `request` | format, length, unknown field (`barcodes`, `status`, …), price sent as a number, a required field cleared (§7.3) |
| 404 | `NOT_FOUND` | — | product not in this shop |
| 403 | `PERMISSION_DENIED` | — | seller |

`DUPLICATE_BARCODE` and `TOO_MANY_BARCODES` cannot occur here, because this endpoint does not accept barcodes.

### 3.6 Deactivate / restore — `POST {b}/products/{product_id}/deactivate` · `/restore` · `product:manage`
No body → `200` product. A deactivated product is hidden from the default list and cannot be sold. Its
barcodes and SKU stay reserved. Errors: `409 PRODUCT_ALREADY_DEACTIVATED` / `409 PRODUCT_NOT_DEACTIVATED` ·
`409 BUSINESS_DEACTIVATED` · `404` · `403`.

---

## 4. Barcodes of a product · `product:manage`

### 4.1 Add — `POST {b}/products/{product_id}/barcodes`
`{ "barcode": "4870001234567" }` → `201` **product** (with the new barcode), `Location: …/products/{product_id}`.
Works on deactivated products too.
Errors: `409 DUPLICATE_BARCODE` (field `barcode`; also when this product already has it) · `422 TOO_MANY_BARCODES`
(checked first) · `422` (format) · `409 BUSINESS_DEACTIVATED` · `404` · `403`.

### 4.2 Remove — `DELETE {b}/products/{product_id}/barcodes/{barcode_id}`
`barcode_id` is the `id` from `product.barcodes[]`, not the code. → `200` product without that barcode (a body, not
`204`). The code is free to use on another product. Errors: `404` (product, or this barcode id is not on this
product) · `409 BUSINESS_DEACTIVATED` · `403`.

---

## 5. Error codes added by Module 02

| HTTP | code | Meaning |
|---|---|---|
| 404 | `BARCODE_NOT_FOUND` | No product in this shop has this barcode (lookup) |
| 409 | `DUPLICATE_BARCODE` | Barcode already used in this shop |
| 409 | `DUPLICATE_SKU` | SKU already used in this shop |
| 409 | `DUPLICATE_CATEGORY` | Category name already exists in this shop |
| 409 | `PRODUCT_ALREADY_DEACTIVATED` / `PRODUCT_NOT_DEACTIVATED` | Nothing to deactivate / restore |
| 409 | `CATEGORY_ALREADY_DEACTIVATED` / `CATEGORY_NOT_DEACTIVATED` | Same for categories |
| 409 | `PRODUCT_UNIT_LOCKED` | Unit cannot change once stock exists (active from Module 03) |
| 422 | `CATEGORY_NOT_FOUND` | `category_id` is not a category of this shop |
| 422 | `CATEGORY_DEACTIVATED` | Chosen category is deactivated |
| 422 | `TOO_MANY_BARCODES` | Product already has 10 barcodes |
| 409 | `BASE_CURRENCY_LOCKED` | (Module 01 settings) base currency cannot change once products exist |

Reused: `VALIDATION_ERROR`, `NOT_FOUND`, `PERMISSION_DENIED`, `VERSION_CONFLICT`, `BUSINESS_DEACTIVATED`, auth codes.

---

## 6. Screens

| Screen | Uses |
|---|---|
| Product list (search, status tabs, category filter, sorting, paging) | 3.1, 2.1 |
| Product form (units, category picker, prices as strings, barcodes) | 1, 2.1, 3.2, 3.5 |
| Scan-to-find (unknown → "create with this barcode" for the owner) | 3.3, 3.2 |
| Product details (barcodes add/remove, deactivate/restore) | 3.4, 3.6, 4.1, 4.2 |
| Categories (owner) | 2.1–2.4 |
| Seller: read-only list/search/lookup; no purchase price; no edit buttons | 3.1, 3.3, 3.4 |
| Business settings (Module 01): handle `BASE_CURRENCY_LOCKED` | Module 01 §3.8 |

Not in Mini: images, variants, bundles, price history, price lists, scale barcodes, label printing, import,
product deletion. VAT/tax is undecided.

## 7. Input details and edge cases

### 7.1 Barcode format
1–64 **printable ASCII** characters (`!` … `~`, i.e. `^[!-~]{1,64}$`): digits, Latin letters and symbols. No
spaces inside, no Cyrillic or other non-ASCII letters. Spaces at the ends are trimmed. The same rule applies to
`barcodes` (create), `barcode` (add) and the lookup query.

| Input | Result |
|---|---|
| `"5449000000996"`, `"A/B?1%"`, `" 4870001234567 "` (trimmed) | accepted |
| `"12 34"` (inner space), `"штрих"` (Cyrillic), `""` | `422 VALIDATION_ERROR` |

Error message for an invalid barcode in a body (`barcodes`, `barcode`):
`"A barcode has 1 to 64 letters, digits or symbols and no spaces."`

The **lookup query** is checked in two steps — first the raw parameter, then (after trimming) the barcode format —
so its message depends on the input (all `422 VALIDATION_ERROR`, `field: "barcode"`):

| `GET {b}/products/lookup…` | `details[0].message` |
|---|---|
| no `barcode` parameter | `This field is required.` |
| `?barcode=` (empty) | `String should have at least 1 character` (framework message, English, no final dot) |
| more than 256 characters | `Must be at most 256 characters.` |
| only spaces, inner space, non-ASCII, or 65–256 characters | `A barcode has 1 to 64 letters, digits or symbols and no spaces.` |

Do not show these texts by matching them; trim the input and check `^[!-~]{1,64}$` before calling, and fall back
to the backend message.

### 7.2 Names and text fields
| Field | Normalization |
|---|---|
| product `name`, category `name` | Ends trimmed and **every run of whitespace inside (spaces, tabs, line breaks) collapsed to one space**: `"  Soft   drinks "` → `"Soft drinks"`. Length limits count the result. A missing or blank (`""`, `"   "`) name → `422`, `field: "name"`, `"This field is required."`; product `PATCH` with `"name": null` → see §7.3 |
| category `name` uniqueness | Compared case-insensitively after the step above. Some letters get longer when case is ignored (`ß` → `ss`, `ﬁ` → `fi`); the name must still fit 100 characters **in that form**, otherwise `422` with `"The category name is too long (maximum 100 characters; some letters, such as \"ß\", count as two)."` |
| `description` | Ends trimmed; inner spaces and line breaks are kept; `""` → `null` |
| `sku` | Ends trimmed; `""` → `null`; inner spaces are rejected |

### 7.3 Validation error field paths
`details[].field` is the field name without a location prefix. For an item of a list it is `field.index`
(0-based). For query parameters it is the parameter name (`page_size`, `barcode`, `category_id`).
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some information is missing or invalid.",
    "details": [{ "field": "barcodes.0", "message": "A barcode has 1 to 64 letters, digits or symbols and no spaces." }],
    "request_id": "6f0c2b8e5d3a4f61a2b9c7d8e1f0a3b4"
  }
}
```
Rules about the whole list (more than 10 barcodes, repeated barcodes) use `field: "barcodes"`.

**Clearing a required field in product `PATCH`** is a rule about the whole request, not about one field. Sending
`null` for `name`, `unit` or `selling_price` gives **`field: "request"`** and a message naming the field(s):
```json
{ "field": "request", "message": "name cannot be empty." }
{ "field": "request", "message": "name, selling_price cannot be empty." }
```
Show it as a form-level message (or prevent it in the form). This differs from field errors such as a 1-character
name (`field: "name"`, `"The product name must be between 2 and 200 characters."`) or a blank-string name
(`field: "name"`, `"This field is required."`). This was confirmed against the real schema and error handlers
(2026-12-04, without a database); the test suite has a schema-level test for the rule but **no API-level test of
the `"request"` field path** yet.

### 7.4 Empty search
`q` is trimmed. `GET {b}/products?q=` and `?q=%20%20` behave exactly like no `q` at all (full list with the
other filters). `q` longer than 100 characters → `422`.

### 7.5 Pages after the end
`page` is not capped. A page after the last one is not an error:
`GET {b}/products?page=5&page_size=25` with 3 products →
```json
{ "items": [], "page": 5, "page_size": 25, "total": 3 }
```
Use `total` to compute the page count; an empty shop gives `{ "items": [], "page": 1, "page_size": 25, "total": 0 }`.

### 7.6 Order of checks
For every Module 02 endpoint the backend checks, in this order:

1. malformed JSON body → `400 MALFORMED_REQUEST` (before anything else, even authentication);
2. authentication → `401`, forced password change → `403 PASSWORD_CHANGE_REQUIRED`;
3. request validation (path ids, query parameters, body) → `422 VALIDATION_ERROR`;
4. business membership → `404 NOT_FOUND`;
5. permission → `403 PERMISSION_DENIED`;
6. business active (writes only) → `409 BUSINESS_DEACTIVATED`;
7. the product/category/barcode → `404`, then business rules (`409`/`422` with module codes).

So a **seller who sends an invalid body gets `422`, not `403`**, and a seller writing to a deactivated business gets
`403`. A `422` therefore does not mean the caller is allowed to make the change. Nothing is written in any of
these cases.

---

## 8. Change log

| Date | Change |
|---|---|
| 2026-11-29 | First proposal. |
| 2026-11-29 | Decisions applied: money as strings only (numbers rejected); 0 selling price allowed; g and ml fractional; `quantity_decimals` and `en` labels on units; seller `purchase_price` always null; reserved codes and no move endpoint; `PRODUCT_UNIT_LOCKED` reserved; `BASE_CURRENCY_LOCKED` planned for Module 01 settings. |
| 2026-11-30 | Implemented. Clarified: barcodes added in the same request are sorted by code. `BASE_CURRENCY_LOCKED` is live. No field or code changes. |
| 2026-12-04 | **Behaviour change:** `POST {b}/product-categories` no longer sends a `Location` header (it pointed to a URL with no `GET`); status `201` and body unchanged. **Fix:** a category name that is too long once case is ignored (e.g. 100 × `ß`) now returns `422 VALIDATION_ERROR` (field `name`) instead of a server error. Documented (no behaviour change): no single-category `GET`; optional `version` on category rename; ASCII-only barcodes; name trimming; field paths like `barcodes.0`; empty `q`; pages after the end (§7). No new fields or codes. |
| 2026-12-04 | Documentation only, **no behaviour change**: product `category` has no status (use the category list, §3); product `PATCH` lists only its possible errors (no `DUPLICATE_BARCODE`); clearing `name`/`unit`/`selling_price` → `field: "request"` (§7.3); lookup messages per input (§7.1); `BUSINESS_DEACTIVATED` listed on every write endpoint; order of checks, 422 before 403 (§7.6); barcode remove returns `200` with the product. |
