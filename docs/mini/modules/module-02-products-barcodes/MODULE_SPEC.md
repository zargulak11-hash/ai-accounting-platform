# Module 02 — Products & Barcodes (FINLEDIQ Mini)

| | |
|---|---|
| Spec status | **Decisions applied** (product-owner answers of 2026-11-29, §21). Remaining items are marked **OPEN** (§22) |
| Backend | **Implemented** (2026-11-30) — verification in §25. Development database at `0003_mini_products_barcodes (head)` since 2026-12-04 |
| Module 01 changes | M01-1…M01-8 **approved and implemented**; M01-9 not approved (see §20) |
| Frontend | NOT STARTED (Madina) — contract: [../../../api/mini-module-02-products-barcodes.md](../../../api/mini-module-02-products-barcodes.md) · handoff: [FRONTEND_HANDOFF.md](FRONTEND_HANDOFF.md) |
| Architecture | [../../ARCHITECTURE.md](../../ARCHITECTURE.md) · depends on [Module 01](../module-01-business-account-access/MODULE_SPEC.md) |

Labels: **DECIDED** (product owner) · **TECHNICAL** (engineering, may be revised) · **OPEN** (not decided; not implemented).

---

## 1. Purpose and responsibilities

Give each shop a **product catalog** for checkout: the seller scans a barcode (or searches by name or SKU), and
the right product and its selling price are shown.

Module 02 is responsible for:

- products: name, description, SKU, unit, category, purchase price, selling price, active/deactivated status;
- barcodes: 0–10 per product, unique **within a business**, and lookup by barcode;
- product categories, which each business manages itself;
- the fixed list of units of measure;
- search, filtering and pagination of the catalog;
- the internal read interface and change guards that Modules 03 and 04 use (§19).

## 2. Scope and exclusions

**In scope:** create, view, list, update, deactivate and restore products; add and remove barcodes; barcode
lookup; search (name, SKU, barcode); filters; categories (create, list, rename, deactivate, restore); units
list; validation; tenant isolation; audit events; DB constraints; migration `0003`; the generic change-guard
mechanism (§11); the product-exists currency guard (§11.2).

**Owned by later modules (Module 02 must not implement them):**

| Excluded | Owner |
|---|---|
| Stock quantities, balances, movements, corrections, low-stock alerts | Module 03 |
| Purchases, receiving goods, suppliers, actual cost per delivery | Module 03 |
| Sales, sale lines, checkout, payments, **discounts and promotions** | Module 04 |
| Customers and debts | Module 05 |
| Expenses | Module 06 |
| Daily report, margins and profit | Module 07 |

**Excluded from Mini for now (DECIDED D-13, deferred):** product images, variants, bundles/kits, price history,
multiple price lists, scale barcodes (weight or price embedded in the code), barcode generation and label
printing, CSV/Excel import. **Hard deletion of products: not allowed** (DECIDED).
**VAT/tax per product: OPEN** (O-01, an architectural decision for Module 04).

## 3. Functional requirements

| ID | Requirement |
|---|---|
| FR-01 | The owner creates a product. Only `name` and `selling_price` are required (`unit` defaults to `pcs`). |
| FR-02 | The owner updates product fields. Partial update with optional optimistic locking (`version`). |
| FR-03 | Owner and seller view product details. |
| FR-04 | Owner and seller list products, with pagination, sorting, search and filters. |
| FR-05 | The owner deactivates and restores products. Deactivated products cannot be sold (Module 04). |
| FR-06 | A product has 0–10 barcodes. The owner adds them on create or later, and removes them. |
| FR-07 | Owner and seller look up a product by its exact barcode (scanner input). |
| FR-08 | Search `q` matches name (contains, case-insensitive), SKU (prefix, case-insensitive) and barcode (exact). Products without barcodes are fully searchable by name and SKU. |
| FR-09 | The owner manages categories (create, rename, deactivate, restore). Owner and seller list them. |
| FR-10 | Anyone signed in can read the fixed unit list with tg/ru/en labels. |
| FR-11 | Seller responses never contain a purchase price value (§15). |
| FR-12 | Every change emits an audit event (field names only, as in Module 01). |
| FR-13 | Module 02 registers a guard that blocks base-currency changes once the business has products (§11.2). It takes effect only when the Module 01 change in §20 is approved and implemented. |

## 4. Business rules

| ID | Rule | Label |
|---|---|---|
| BR-01 | Every product, barcode and category belongs to exactly one business (`business_id` NOT NULL). | DECIDED |
| BR-02 | Access only through `BusinessAccessService.authorize()` with an **active** membership. Another business's data → 404, and its existence is never revealed. | DECIDED |
| BR-03 | A barcode is unique within a business. The same barcode may exist in other businesses. | DECIDED |
| BR-04 | Barcodes and SKUs stay reserved while their product is deactivated. To reuse a barcode or SKU, remove it from the old product first (barcode: remove endpoint; SKU: clear the field). There is no move endpoint. | DECIDED D-03 |
| BR-05 | The SKU is optional and typed by the owner. It is unique per business and case-insensitive. It is never auto-generated. | DECIDED D-04 |
| BR-06 | Products may have no barcode. They are found by name or SKU. | DECIDED D-02 |
| BR-07 | Money: `NUMERIC(19,4)` / `Decimal` / **decimal strings** in requests and responses. Never floats. | DECIDED D-07 |
| BR-08 | Prices are in the business base currency. Products have no currency field. | DECIDED D-06 |
| BR-09 | `selling_price` is required, ≥ 0 (0 allowed) and has at most 2 decimals. `purchase_price` is optional, ≥ 0 and has at most 4 decimals. Selling below purchase price is allowed. | DECIDED D-07 |
| BR-10 | Units come from a fixed list with stable codes (§6.1). Categories are managed per business, flat, and optional. | DECIDED D-01 |
| BR-11 | Product names are not unique. Category names are unique per business, case-insensitive. | DECIDED D-08 |
| BR-12 | Products and categories are never hard-deleted (deactivate/restore). Barcode rows are physically removed, with an audit event. | DECIDED / TECHNICAL |
| BR-13 | A deactivated business is read-only: writes → 409 `BUSINESS_DEACTIVATED`. | DECIDED (Module 01) |
| BR-14 | A deactivated category cannot be assigned to a product. Products already in it keep it. | TECHNICAL |
| BR-15 | No quantities or stock in Module 02. | DECIDED |
| BR-16 | Only the owner writes the catalog. Sellers can list, search, view and look up products. | DECIDED D-05 |
| BR-17 | Once a business has at least one product (any status), its base currency cannot be changed: 409 `BASE_CURRENCY_LOCKED`. | DECIDED D-06 (needs the Module 01 change in §20) |
| BR-18 | A product's unit cannot be changed once stock movements exist for it. The guard is provided by Module 03 through §11. | DECIDED D-12 (active from Module 03) |

## 5. Product data model

| Field | Type (API) | Required | Rules |
|---|---|---|---|
| `id` | UUID | server | |
| `name` | string | ✓ | trimmed, inner whitespace collapsed, 2–200 chars, not unique |
| `description` | string \| null | | ≤ 2,000 chars; `""` → null |
| `sku` | string \| null | | ≤ 64 chars, `[0-9A-Za-z-_./]`, no spaces; unique per business, case-insensitive |
| `unit` | unit code | default `pcs` | §6.1 |
| `category_id` | UUID \| null | | an **active** category of the **same** business |
| `purchase_price` | decimal string \| null | | ≥ 0, ≤ 4 decimals, < 10¹⁵; **never returned to sellers** |
| `selling_price` | decimal string | ✓ | ≥ 0, ≤ 2 decimals, < 10¹⁵ |
| `barcodes` | barcode objects | | 0–10 (§7) |
| `status` | `active` \| `deactivated` | server | |
| `deactivated_at`, `version`, `created_at`, `updated_at` | | server | |

Responses also contain `currency` (the business base currency) and `category` (`{id, name}` or null).

## 6. Units and categories

### 6.1 Units — fixed reference data (DECIDED D-01)

Kept in code (`app/core/units.py`). Stored on the product as `VARCHAR(16)` with a `CHECK`. Codes are
**stable** and never renamed; labels may be reworded without a migration.

| Code | tg | ru | en | Fractional quantities |
|---|---|---|---|:-:|
| `pcs` | дона | шт | pcs | no — whole numbers only |
| `pack` | баста | упак | pack | no — whole numbers only |
| `box` | қуттӣ | кор | box | no — whole numbers only |
| `kg` | кг | кг | kg | yes — up to 3 decimals |
| `g` | г | г | g | yes — up to 3 decimals |
| `l` | л | л | l | yes — up to 3 decimals |
| `ml` | мл | мл | ml | yes — up to 3 decimals |
| `m` | м | м | m | yes — up to 3 decimals |

Module 02 stores no quantities. The precision is published (`fractional`, `quantity_decimals`) so that
Modules 03 and 04 can enforce it. Label wording: see O-02.
Adding a unit later is a code change plus a migration that replaces the unit `CHECK`.

### 6.2 Categories — managed per business (DECIDED D-01, D-08)

- A flat list with no subcategories, optional on products. Only the owner manages categories.
- Name 2–100 chars; unique per business by `name_normalized` (trimmed, inner whitespace collapsed, case-folded).
  Case folding can lengthen a name (`ß` → `ss`), so the folded form must also fit 100 characters; otherwise
  422 `VALIDATION_ERROR` on `name` (fixed 2026-12-04, F-01 — before, such a name caused a database error).
- There is no single-category `GET`; clients read categories from the list (`status=all`).
- Deactivate/restore. Deactivated categories cannot be assigned (`CATEGORY_DEACTIVATED`) but stay visible on
  existing products.
- The list returns `product_count` (active products). No default categories are created.

## 7. Barcode design (DECIDED D-02, D-03, D-09, D-14)

- **Storage:** table `product_barcodes`, max **10** per product. Responses list barcodes in the order they were
  added; barcodes added in the same request are sorted by code.
- **Format:** 1–64 printable ASCII characters with no spaces (`^[!-~]{1,64}$`), trimmed, stored exactly as
  scanned, **case-sensitive**. This accepts EAN-8/13, UPC-A, ITF-14, Code 128, Code 39 and in-store codes.
- **No check-digit validation on the server** (D-09). The UI may warn when an EAN-13 typed by hand looks wrong.
- **No normalization between symbologies** (UPC-A `012345678905` ≠ EAN-13 `0012345678905`).
- **Uniqueness:** `UNIQUE (business_id, barcode)` over all products, **including deactivated ones** (D-03).
  The service checks first, and the DB constraint guards against races → 409 `DUPLICATE_BARCODE`. The message
  names the product that already has the code (same business, so this is safe).
- **Reuse:** remove the barcode from the old product (`DELETE …/barcodes/{id}`), then add it to the new one.
  There is **no move endpoint** (D-03).
- Duplicate codes within one request → 422 `VALIDATION_ERROR`.
- **Lookup:** exact match within the business. It returns active **and** deactivated products, with `status`.
  Unknown → 404 `BARCODE_NOT_FOUND`.
- **Remove:** physical delete with an audit event. Sale lines (Module 04) keep a snapshot of the scanned code.

## 8. SKU design (DECIDED D-04)

- Optional, typed by the owner, never generated.
- Stored as entered (`sku`), plus `sku_normalized` (upper case) for uniqueness and search.
- `UNIQUE (business_id, sku_normalized) WHERE sku_normalized IS NOT NULL` → 409 `DUPLICATE_SKU`.
- Stays reserved while the product is deactivated (D-03). Free it by clearing `sku` on the old product.

## 9. Price representation (DECIDED D-06, D-07)

| Layer | Representation |
|---|---|
| PostgreSQL | `NUMERIC(19,4)`; `CHECK (selling_price >= 0)`, `CHECK (purchase_price IS NULL OR purchase_price >= 0)` |
| Python | `decimal.Decimal`, never `float` |
| JSON request | **decimal string only**: `"7"`, `"7.5"`, `"7.50"`. JSON numbers (`7`, `7.5`) → 422, so no precision is lost on the client |
| JSON response | decimal string with 2–4 decimals: at least 2, zeros after the 2nd decimal dropped (`"7.00"`, `"3.50"`, `"0.125"`, `"0.1234"`) |
| Currency | `currency` in the response = business base currency |

Validation: `selling_price` 0 ≤ x < 10¹⁵ with ≤ 2 decimals; `purchase_price` 0 ≤ x < 10¹⁵ with ≤ 4 decimals.
Rejected: negatives, `NaN`, `Infinity`, exponents (`"1e3"`), leading `+`, empty strings for `selling_price`.
A zero selling price and selling below purchase price are both allowed (no warning from the API).

## 10. Database schema (migration `0003_mini_products_barcodes`)

All tables: UUID PK, `TimestampMixin`, named constraints, `VARCHAR + CHECK` enums, FKs `ON DELETE RESTRICT`.

### 10.1 `product_categories`

| Column | Type | Null | Notes |
|---|---|:-:|---|
| `id` | UUID | | PK |
| `business_id` | UUID | | FK → `businesses.id` |
| `name` | VARCHAR(100) | | CHECK not blank |
| `name_normalized` | VARCHAR(100) | | lower(trimmed name) |
| `status` | VARCHAR(20) | | default `active`; CHECK ∈ {active, deactivated} |
| `deactivated_at` | TIMESTAMPTZ | ✓ | |
| `version` | INTEGER | | default 1; `version_id_col` |
| `created_at`, `updated_at` | TIMESTAMPTZ | | |

`uq_product_categories_business_id_name_normalized`; `uq_product_categories_business_id_id` (target of the
composite FK).

### 10.2 `products`

| Column | Type | Null | Notes |
|---|---|:-:|---|
| `id` | UUID | | PK |
| `business_id` | UUID | | FK → `businesses.id` |
| `category_id` | UUID | ✓ | composite FK `(business_id, category_id)` → `product_categories (business_id, id)` |
| `name` | VARCHAR(200) | | CHECK not blank |
| `description` | VARCHAR(2000) | ✓ | |
| `sku`, `sku_normalized` | VARCHAR(64) | ✓ | |
| `unit` | VARCHAR(16) | | CHECK ∈ unit codes |
| `purchase_price` | NUMERIC(19,4) | ✓ | CHECK ≥ 0 |
| `selling_price` | NUMERIC(19,4) | | CHECK ≥ 0 |
| `status` | VARCHAR(20) | | default `active`; CHECK |
| `deactivated_at` | TIMESTAMPTZ | ✓ | |
| `created_by`, `updated_by` | UUID | | FK → `users.id` |
| `version` | INTEGER | | default 1; `version_id_col` |
| `created_at`, `updated_at` | TIMESTAMPTZ | | |

- `uq_products_business_id_id (business_id, id)` — composite FK target for barcodes and for Modules 03/04.
- `uq_products_business_sku (business_id, sku_normalized) WHERE sku_normalized IS NOT NULL`.
- `ix_products_business_status_name (business_id, status, lower(name))`, `ix_products_business_category
  (business_id, category_id)`, `ix_products_business_created_at (business_id, created_at)`.
- No quantity, stock, tax or cost-calculation columns.

### 10.3 `product_barcodes`

| Column | Type | Null | Notes |
|---|---|:-:|---|
| `id` | UUID | | PK |
| `business_id` | UUID | | tenant key for the unique index |
| `product_id` | UUID | | composite FK `(business_id, product_id)` → `products (business_id, id)` |
| `barcode` | VARCHAR(64) | | CHECK `^[!-~]{1,64}$` |
| `created_by` | UUID | | FK → `users.id` |
| `created_at`, `updated_at` | TIMESTAMPTZ | | |

`uq_product_barcodes_business_id_barcode` (also serves the lookup); `ix_product_barcodes_product_id`.

### 10.4 Search and size (DECIDED D-14, TECHNICAL)

The design target is **about 20,000 products per business**. Name search is `ILIKE '%term%'`, scoped by
`business_id` and served by the per-business indexes. At this size it needs no `pg_trgm` extension. Trigram
indexes can be added later in a migration only, with no API change. SKU search uses a prefix match on
`sku_normalized`; barcode search uses the unique index. Page size is at most 100.

## 11. Change guards (generic mechanism — DECIDED D-06, D-12)

### 11.1 Design (TECHNICAL)

Some changes in one module must be refused because of data owned by another module. Examples: base currency
(Module 01) vs. products (02) and sales (04); a product's unit (02) vs. stock movements (03). Modules must not
read each other's tables (Architecture §3), so a small **guard registry** is used:

```python
# app/core/guards.py — generic, imports no models
class GuardedChange(StrEnum):
    BASE_CURRENCY_CHANGE = "business.base_currency_change"   # context: business_id
    PRODUCT_UNIT_CHANGE  = "product.unit_change"             # context: business_id, product_id

@dataclass(frozen=True, slots=True)
class GuardContext:
    business_id: uuid.UUID
    entity_id: uuid.UUID | None = None

class ChangeGuard(Protocol):
    reason: str                                   # stable, e.g. "products_exist"
    def blocks(self, session: Session, context: GuardContext) -> bool: ...

class ChangeGuardRegistry:
    def register(self, change: GuardedChange, guard: ChangeGuard) -> None: ...
    def blocking_reasons(self, change, session, context) -> list[str]: ...   # [] = allowed
```

- **Composition root** `app/services/guard_registry.py` builds the default registry. It is the only file that
  imports guards from several modules. Each guard is owned by its module and uses that module's repository:
  - Module 02: `ProductsExistGuard` → `BASE_CURRENCY_CHANGE` (`EXISTS` on products of the business, any status).
  - Module 03 (later): `StockMovementsExistGuard` → `PRODUCT_UNIT_CHANGE`.
  - Module 04 (later): `SalesExistGuard` → `BASE_CURRENCY_CHANGE`.
- The protected service asks the registry and raises **its own** error with a stable code. The guard reasons
  are logged but never sent to the client.
- Guards are injected through service constructors (defaulting to the composition-root registry), so unit
  tests can pass an empty or fake registry.
- Guards are cheap single `EXISTS` queries.

### 11.2 Base-currency lock (DECIDED D-06; requires the Module 01 change in §20)

- `PATCH /businesses/{id}/settings` with a **different** `base_currency` → if any guard blocks →
  `409 BASE_CURRENCY_LOCKED` (field `base_currency`). Sending the same currency, or changing other settings, still works.
- **Race safety:** the settings update locks the `business_settings` row (`SELECT … FOR UPDATE`) before running
  the guards. Product creation (Module 02) locks the same row `FOR SHARE` through the Module 01 method
  `BusinessAccessService.lock_settings_for_share`, so Module 02 never reads Module 01 tables directly. A product
  therefore cannot be created between the guard check and the currency change. This is verified with two real
  database connections (`tests/integration/test_currency_lock_concurrency.py`).
- There is no override in Mini. An owner who chose the wrong currency must change it before adding the first product.
- *Correction (2026-11-30):* an earlier draft said Module 02 would take the `FOR SHARE` lock even without the
  Module 01 change. That was not possible without reading a Module 01 table, so the share lock is part of the
  Module 01 change M01-5 (approved and implemented).

### 11.3 Unit-change lock (DECIDED D-12; active from Module 03)

`ProductService.update` runs `PRODUCT_UNIT_CHANGE` guards when `unit` changes → `409 PRODUCT_UNIT_LOCKED`
(field `unit`). In Module 02 no guard is registered yet, so the unit can always be changed. The error code is
reserved in the contract now.

## 12. Relationships and constraints

```
businesses 1──N product_categories
businesses 1──N products N──0..1 product_categories     (same business: composite FK)
products   1──N product_barcodes                        (same business: composite FK)
users      1──N products.created_by/updated_by, product_barcodes.created_by
products   1──N (Module 03) stock tables, (Module 04) sale_lines — via (business_id, product_id)
```

- RESTRICT everywhere: rows that are still referenced cannot be deleted.
- Composite FKs make cross-tenant references impossible at the DB level.
- `version_id_col` → 409 `VERSION_CONFLICT` (existing `common.py`).
- Unique-constraint violations are mapped to `DUPLICATE_BARCODE` / `DUPLICATE_SKU` / `DUPLICATE_CATEGORY` through
  the existing `ConstraintErrorMap`, so a race never produces a 500.

## 13. API endpoints

All need a Bearer token and are blocked during a forced password change. Details are in the
[API contract](../../../api/mini-module-02-products-barcodes.md). `{b}` = `/api/v1/businesses/{business_id}`.

| # | Method | Path | Permission | Result |
|---|---|---|---|---|
| 1 | GET | `/api/v1/product-units` | signed in | 200 |
| 2 | GET | `{b}/product-categories` | `product:read` | 200 |
| 3 | POST | `{b}/product-categories` | `product:manage` | 201 (no `Location`: no single-category `GET`) |
| 4 | PATCH | `{b}/product-categories/{category_id}` | `product:manage` | 200 |
| 5 | POST | `{b}/product-categories/{category_id}/deactivate` | `product:manage` | 200 |
| 6 | POST | `{b}/product-categories/{category_id}/restore` | `product:manage` | 200 |
| 7 | GET | `{b}/products` | `product:read` | 200 paginated |
| 8 | POST | `{b}/products` | `product:manage` | 201 + `Location` |
| 9 | GET | `{b}/products/lookup?barcode=` | `product:read` | 200 · 404 `BARCODE_NOT_FOUND` |
| 10 | GET | `{b}/products/{product_id}` | `product:read` | 200 |
| 11 | PATCH | `{b}/products/{product_id}` | `product:manage` | 200 |
| 12 | POST | `{b}/products/{product_id}/deactivate` | `product:manage` | 200 |
| 13 | POST | `{b}/products/{product_id}/restore` | `product:manage` | 200 |
| 14 | POST | `{b}/products/{product_id}/barcodes` | `product:manage` | 201 product |
| 15 | DELETE | `{b}/products/{product_id}/barcodes/{barcode_id}` | `product:manage` | 200 product |

TECHNICAL notes: explicit deactivate/restore actions (no `DELETE` for products); `lookup` is declared before
`/{product_id}`; the barcode goes in the query string; `PATCH` accepts no `barcodes` or `status`; no
barcode-move endpoint (D-03).

## 14. Validation and error cases

| Situation | HTTP | `code` | field |
|---|---|---|---|
| Missing/invalid fields, unknown field, `barcodes`/`status` in PATCH | 422 | `VALIDATION_ERROR` | field |
| Product PATCH sends `null` for `name`, `unit` or `selling_price` (whole-request rule) | 422 | `VALIDATION_ERROR` | `request` |
| Lookup query missing / empty / > 256 chars / invalid format | 422 | `VALIDATION_ERROR` | `barcode` (message per case: API contract §7.1) |
| Price sent as a JSON number, negative, too many decimals, too large, NaN, exponent | 422 | `VALIDATION_ERROR` | price field |
| Unknown unit; duplicate barcodes in a request; > 10 barcodes on create | 422 | `VALIDATION_ERROR` | `unit` / `barcodes` |
| Adding an 11th barcode | 422 | `TOO_MANY_BARCODES` | `barcode` |
| `category_id` unknown / from another business | 422 | `CATEGORY_NOT_FOUND` | `category_id` |
| `category_id` deactivated | 422 | `CATEGORY_DEACTIVATED` | `category_id` |
| Barcode / SKU / category name already used in this business | 409 | `DUPLICATE_BARCODE` / `DUPLICATE_SKU` / `DUPLICATE_CATEGORY` | field |
| Stale `version` | 409 | `VERSION_CONFLICT` | — |
| Deactivate twice / restore an active product or category | 409 | `PRODUCT_ALREADY_DEACTIVATED` / `PRODUCT_NOT_DEACTIVATED` / `CATEGORY_ALREADY_DEACTIVATED` / `CATEGORY_NOT_DEACTIVATED` | — |
| Unit change blocked by a guard (from Module 03) | 409 | `PRODUCT_UNIT_LOCKED` | `unit` |
| Write on a deactivated business | 409 | `BUSINESS_DEACTIVATED` | — |
| Seller calls an owner endpoint | 403 | `PERMISSION_DENIED` | — |
| Business/product/category/barcode not in this business | 404 | `NOT_FOUND` | — |
| Lookup with no match | 404 | `BARCODE_NOT_FOUND` | — |
| (Module 01 settings, after §20) base currency change with products | 409 | `BASE_CURRENCY_LOCKED` | `base_currency` |

An unknown or foreign `category_id` in a body gives 422 with the same message in both cases, so nothing is revealed.

Order of checks (framework behaviour, unchanged): malformed JSON (400) → authentication (401 / forced password
change 403) → request validation (422) → business membership (404) → permission (403) → business active (409) →
resource (404) → business rules. A seller sending an invalid body therefore gets 422 before the 403; nothing is
written. Product `PATCH` cannot return `DUPLICATE_BARCODE` or `TOO_MANY_BARCODES` (it accepts no barcodes).
Details: API contract §3.5, §7.3, §7.6.

## 15. Owner and Seller permissions (DECIDED D-05, D-10)

| Permission | Owner | Seller | Covers |
|---|:-:|:-:|---|
| `product:read` | ✓ | ✓ | list, search, view, lookup products; list categories |
| `product:manage` | ✓ | | create/update/deactivate/restore products and categories; add/remove barcodes |
| `product_cost:read` | ✓ | | receive `purchase_price` values |

**Purchase price is never shown to sellers:** for callers without `product_cost:read`, `purchase_price` is
always `null` in every product response (get, list, lookup), whatever the stored value. Sorting, filtering and
search never use purchase price, so it cannot be inferred. Sellers cannot write it. The field stays in the
schema, so the response shape is the same for every role (TECHNICAL).

Changing the shared permission table is a Module 01 contract change; it is described in §20.

## 16. Tenant isolation strategy

1. Every service method starts with `BusinessAccessService.authorize(..., require_active=<write>)`. The business id
   in the URL is never trusted.
2. Every repository query filters on the **authorized** `business_id`, including lookups by
   `product_id`/`category_id`/`barcode_id`. A foreign id → `None` → 404.
3. `DELETE …/products/{p}/barcodes/{bc}` checks `barcode.product_id = p` **and** `barcode.business_id = b`.
4. Uniqueness checks, and their error messages, involve only the caller's business.
5. Composite FKs `(business_id, …)` give defence in depth at the DB level.
6. Tests use two businesses with the **same** barcode and SKU to prove that lists, search and lookup stay isolated.
7. Guards receive the authorized `business_id` only.

## 17. Test plan

As in Module 01: real auth flow, rolled-back transactions on `finlediq_test`, `pytest.mark.db`.

| File | Covers |
|---|---|
| `tests/unit/test_product_schemas.py` | normalization; prices (strings only; numbers/NaN/exponent/negative/too many decimals rejected; 0 accepted); output formatting; units incl. `fractional`/`quantity_decimals`; duplicate barcodes; extra fields |
| `tests/unit/test_guards.py` | registry: no guards → allowed; blocking guard → reasons; several guards |
| `tests/unit/test_product_service.py` | rules, duplicate pre-checks and race mapping, category rules, versions, audit, `PRODUCT_UNIT_LOCKED` with a fake guard, `ProductsExistGuard` |
| `tests/integration/test_products_api.py` | all product/barcode/lookup endpoints, filters, sorting, search without barcodes, seller `purchase_price: null` everywhere, `Location` headers |
| `tests/integration/test_product_categories_api.py` | categories, case-insensitive uniqueness, deactivated not assignable, `product_count` |
| `tests/integration/test_security_api.py` (extended) | new endpoints in the 401 / cross-tenant 404 / seller 403 matrices; mass assignment; same barcode/SKU in two businesses |
| `tests/integration/test_database.py` (extended) | CHECKs, unique indexes, composite FKs, RESTRICT, models ↔ migrations diff, `0003 → 0002 → base → head` round-trip |
| `tests/integration/test_currency_lock_concurrency.py` | Two real connections: a currency change waits for an in-flight product creation (and vice versa); afterwards the guard blocks the change |
| `tests/unit/test_business_service.py`, `tests/integration/test_businesses_api.py` (extended, M01-6) | `BASE_CURRENCY_LOCKED` with active/deactivated products; same currency and other settings still allowed; injected registries; lock taken only for a currency change |

Module 01 tests stay green; the two permission assertions are updated with **exact** lists (§20, M01-1).

## 18. Alembic migration plan and code layout

- `backend/alembic/versions/<date>_0003_mini_products_barcodes.py`, revision `0003_mini_products_barcodes`,
  `down_revision = "0002_mini_business_access"`.
- upgrade: create `product_categories` → `products` → `product_barcodes`. It touches no Module 01 tables and
  migrates or drops no data. The SQL is reviewed with `alembic upgrade head --sql`.
- downgrade: drop the three tables in reverse order (dev/test only).
- The Module 01 currency lock needs **no** migration.

| Layer | New files | Shared files changed |
|---|---|---|
| Core | `app/core/units.py`, `app/core/guards.py` | `app/core/permissions.py` (§20 M01-1) |
| Models | `app/models/product.py` | `app/models/__init__.py` |
| Schemas | `app/schemas/product.py`, `app/schemas/money.py` | — |
| Repositories | `app/repositories/product_repository.py` | — |
| Services | `product_service.py`, `product_category_service.py`, `product_catalog.py`, `product_errors.py`, `product_guards.py`, `guard_registry.py` | — |
| API | `app/api/v1/products.py`, `product_categories.py`, `product_units.py` | `router.py`, `deps.py`, `presenters.py` |
| Tests | §17 | `tests/factories.py`; Module 01 assertions (§20) |
| Docs | — | `docs/README.md`, `MODULES.md`, `ARCHITECTURE.md` §10, Module 01 docs (§20) — at implementation |

## 19. Compatibility with Modules 03 and 04

| Need | Module 02 provides |
|---|---|
| Tenant-safe FK target | `UNIQUE (business_id, id)` on `products`. Later tables use `(business_id, product_id)` |
| Read products without touching tables | `ProductCatalog` (internal): `get_for_business`, `get_many_for_business`, `find_by_barcode`. The caller has already authorized |
| Sellable check | `status == "active"`. Module 04 rejects deactivated products |
| Quantity precision | `UNITS[code].fractional` / `quantity_decimals` (0 or 3). Modules 03/04 validate quantities |
| History safety | Module 04 copies name, unit, selling price, currency and the scanned barcode into sale lines. Products are never deleted |
| Purchase cost | `purchase_price` is a manually maintained reference price in Module 02. **D-11 deferred:** if Module 03 later updates it or computes costs, it uses a `ProductCatalog` method or its own tables. No Module 02 schema change is needed |
| Unit lock | `PRODUCT_UNIT_CHANGE` guard registered by Module 03 (§11.3) |
| Currency lock | Module 04 registers `SalesExistGuard` for `BASE_CURRENCY_CHANGE` (§11.2) |
| Concurrency | `version_id_col` on products. Module 04 may lock product rows `FOR SHARE` while creating a sale |
| Discounts | Module 04 (D-13). The product stays a plain list price |
| VAT/tax | **OPEN (O-01).** If tax is needed, Module 04 may require a product tax field, added by a later additive migration |

## 20. Module 01 changes

Needed to complete D-06 and D-10. **M01-1…M01-8 were approved on 2026-11-30 and are implemented.**
**M01-9** (rewording "Company not found" in `app/schemas/common.py`) was **not approved** and was not made (O-05).

| ID | File | Change | Backward compatibility |
|---|---|---|---|
| M01-1 | `app/core/permissions.py` | Add `PRODUCT_READ`, `PRODUCT_MANAGE`, `PRODUCT_COST_READ`. The seller role becomes `{business:read, product:read}`. The owner role is unchanged in code (`frozenset(Permission)`) and gets the three codes automatically | Additive: existing codes and response shapes are unchanged; `my_permissions` gets longer |
| M01-2 | `tests/integration/test_businesses_api.py:181`, `tests/unit/test_core.py:134` | Update the seller assertions to the **exact** new list `["business:read", "product:read"]` | Test-only |
| M01-3 | `app/services/business_service.py` (`update_settings`) | Lock the settings row `FOR UPDATE`. If `base_currency` changes, run the `BASE_CURRENCY_CHANGE` guards → `BaseCurrencyLockedError`. The guard registry is a constructor parameter that defaults to the composition root | Same signature for existing callers; behaviour changes only when products exist |
| M01-4 | `app/services/business_errors.py` | `BaseCurrencyLockedError(ConflictError)`, code `BASE_CURRENCY_LOCKED`, field `base_currency` | New code |
| M01-5 | `app/repositories/business_repository.py`, `app/services/business_access.py` | `BusinessRepository.lock_settings(business_id, shared=…)` (`FOR UPDATE` / `FOR SHARE`); `BusinessAccessService.lock_settings_for_share(access)` used by product creation | Additive |
| M01-6 | Module 01 tests | New tests: currency change allowed without products; 409 with products (active or deactivated); same-currency PATCH still OK | Additive |
| M01-7 | `docs/api/mini-module-01-business-account-access.md` | §3 `my_permissions` example and the seller note; §3.8 new error `409 BASE_CURRENCY_LOCKED`; change-log entry | Contract notice to the frontend |
| M01-8 | `docs/mini/modules/module-01-business-account-access/MODULE_SPEC.md` | §4 permission table (seller `product:read`), §10 error code, §14 Q6 marked answered for products, change history | Docs |

Frontend impact: check permissions with `includes(...)`, never compare whole lists. Handle
`BASE_CURRENCY_LOCKED` on the settings screen.

## 21. Decisions (product owner, 2026-11-29)

| # | Decision | Status |
|---|---|---|
| D-01 | Units pcs, pack, box, kg, g, l, ml, m with stable codes and tg/ru/en labels. kg, g, l, ml, m allow fractional quantities (up to 3 decimals); pcs, pack, box allow whole numbers only. Categories managed per business, flat, optional | DECIDED (label wording: O-02) |
| D-02 | Option A: products may have no barcode; they stay searchable by name and SKU | DECIDED |
| D-03 | Option A: barcodes and SKUs stay reserved while a product is deactivated; remove them from the old product before reuse; no move endpoint | DECIDED |
| D-04 | Option A: SKU optional, typed by the owner, unique per business, case-insensitive | DECIDED |
| D-05 | Only the owner creates/updates/deactivates/restores products and categories; sellers list, search, view and look up; seller responses never expose `purchase_price` | DECIDED |
| D-06 | Prices in base currency; once products exist, a base-currency change → 409 `BASE_CURRENCY_LOCKED`; generic guard mechanism; Module 01 changes documented separately (§20) | DECIDED (implementation of M01: O-04) |
| D-07 | Selling price required, ≥ 0, 2 decimals, zero allowed; purchase price optional, ≥ 0, 4 decimals; selling below purchase allowed; decimal strings in requests and responses | DECIDED |
| D-08 | Option A: product names not unique; category names unique per business, case-insensitive | DECIDED |
| D-09 | No mandatory server-side check-digit validation | DECIDED |
| D-10 | Seller gets `product:read`; updated tests use exact lists; Module 01 contract change documented (§20); no Module 01 change at the planning stage | DECIDED (implementation: O-04) |
| D-11 | Purchase-price updates deferred to Module 03 planning; Module 02 keeps a manual price and stays compatible with future cost calculation; no automatic updates now | DEFERRED (O-03) |
| D-12 | Option A: unit changes blocked once stock movements exist; Module 03 provides the guard via §11 | DECIDED |
| D-13 | Deferred: images, variants, bundles/kits, price history, multiple price lists, scale barcodes, barcode generation/labels, CSV/Excel import. Discounts/promotions → Module 04. Hard deletion not allowed. **VAT/tax: OPEN** | DECIDED except VAT (O-01) |
| D-14 | Max 10 barcodes per product; design target ≈ 20,000 products per business; max page size 100; description max 2,000 characters | DECIDED |

## 22. Open issues

| # | Issue | Owner / when | Blocks Module 02? |
|---|---|---|---|
| O-01 | **VAT/tax and fiscal receipts** — establish the target shops' fiscal receipt and tax requirements (tax regime, VAT rates, fiscal device/registration). An architectural decision for Module 04; may add an optional product tax field later | Product owner, before Module 04 | No |
| O-02 | **Unit label wording** in Tajik and Russian (§6.1) should be checked by a native speaker. Codes are stable; labels can change without a migration | Product owner | No |
| O-03 | **D-11** — whether receiving goods updates `purchase_price`, or costs are computed in Module 03 | Module 03 planning | No |
| O-04 | ~~Approval to implement the Module 01 changes M01-1…M01-8~~ — **CLOSED 2026-11-30**: approved and implemented | — | — |
| O-05 | Pre-existing wording in `app/schemas/common.py`: the 404 description says "Company not found". **Not approved for change (M01-9)**; it stays as is | Product owner | No |
| O-07 | ~~Upgrade the development database `finlediq` from `0002`~~ — **CLOSED 2026-12-04**: with the owner's approval, from `backend/`: `python -m alembic -x target=finlediq current` showed `0002_mini_business_access`; `python -m alembic -x target=finlediq upgrade head` ran `0002 → 0003`; `current` now shows **`0003_mini_products_barcodes (head)`** (see §25). Online Alembic commands **must** name their target (`-x target=finlediq` or `-x target=finlediq_test`); without it they are refused before connecting (see `backend/README.md` §2) | — | — |
| O-06 | Inherited Module 01 open questions (§14 there) are unchanged, except that Q6 is answered for products by D-06 | Product owner | No |

## 23. Acceptance criteria

| # | Criterion | Evidence (planned) |
|---|---|---|
| AC-01 | Owner creates a product with only name and selling price; unit defaults to `pcs` | `test_products_api.py` |
| AC-02 | Owner updates a product; stale `version` → 409 | `test_products_api.py` |
| AC-03 | Deactivate/restore; deactivated hidden from the default list, returned by lookup with `status: deactivated` | `test_products_api.py` |
| AC-04 | Barcodes: add/remove, max 10, unique per business incl. deactivated products, same code allowed in another business | `test_products_api.py`, `test_security_api.py`, `test_database.py` |
| AC-05 | SKU unique per business, case-insensitive, reserved while deactivated; category names unique, case-insensitive; product names may repeat | `test_products_api.py`, `test_product_categories_api.py` |
| AC-06 | Exact barcode lookup; unknown → 404 `BARCODE_NOT_FOUND` | `test_products_api.py` |
| AC-07 | Pagination (≤ 100), sort, `q` on name/SKU/barcode (products without barcodes found by name/SKU), filters | `test_products_api.py` |
| AC-08 | Prices exact end-to-end; only decimal strings accepted; 0 selling price allowed; selling < purchase allowed | `test_product_schemas.py`, `test_products_api.py` |
| AC-09 | Seller: read/search/view/lookup allowed; 403 on every write; `purchase_price` always null | `test_security_api.py`, `test_products_api.py` |
| AC-10 | Cross-business access → 404 everywhere; lists never leak | `test_security_api.py` |
| AC-11 | Every new endpoint → 401 without a valid token | `test_security_api.py` |
| AC-12 | Writes on a deactivated business → 409 `BUSINESS_DEACTIVATED` | `test_products_api.py` |
| AC-13 | DB constraints, composite FKs and RESTRICT hold | `test_database.py` |
| AC-14 | Migration 0003 applies, matches the models and round-trips; all Module 01 tests green (with M01-2) | full suite |
| AC-15 | Guard registry works; `PRODUCT_UNIT_LOCKED` raised when a guard blocks; `ProductsExistGuard` correct | `test_guards.py`, `test_product_service.py` |
| AC-16 | Base-currency change with products → 409 `BASE_CURRENCY_LOCKED`; cannot race with product creation | `test_business_service.py`, `test_businesses_api.py`, `test_currency_lock_concurrency.py` |
| AC-17 | No stock, purchase, sale, discount or tax logic in Module 02 | review |
| AC-18 | Ruff, format and `mypy --strict` pass | local/CI |
| AC-19 | The frontend can build all product screens from the contract | Madina |

## 24. Change history

| Date | Change |
|---|---|
| 2026-11-29 | First proposal (planning only). |
| 2026-11-29 | Product-owner decisions D-01…D-14 applied: g and ml fractional; en labels; strings-only prices; zero price allowed; generic change guards (§11); Module 01 changes documented (§20); open issues listed (§22). |
| 2026-11-30 | Backend implemented with M01-1…M01-8 (M01-9 not approved). §11.2 correction (share lock lives in Module 01, M01-5). Barcode order clarified (§7). O-04 closed, O-07 added. Verification in §25. |
| 2026-12-01 | Re-verified after restoring the work on top of `main` (437 passed, §25). No scope or behaviour change. |
| 2026-12-02 | Alembic target safety (project-wide, not a Module 02 change): online commands require `-x target=…`; verified with 469 tests (§25). |
| 2026-12-04 | F-01: category names too long once case-folded → 422 (was a 500). F-02: category create no longer sends a `Location` header (no single-category `GET`). F-04: O-07 uses the explicit Alembic target. API contract §7 added (input details and edge cases). No schema or migration change. |
| 2026-12-04 | Development database upgraded to `0003_mini_products_barcodes (head)`; O-07 closed; verification record added (§25, 488 passed). Documentation alignment with the API contract and the new [FRONTEND_HANDOFF.md](FRONTEND_HANDOFF.md): `request` field path for cleared required fields, lookup messages, order of checks (§14). No behaviour change. |

## 25. Verification status

**Current state (2026-12-04):** development database `finlediq` at **`0003_mini_products_barcodes (head)`**; test
database `finlediq_test` at the same head; backend suite **488 passed**.

**2026-12-04 — DEVELOPMENT DATABASE UPGRADED and RE-VERIFIED.** After confirming that the `finlediq` target
resolves to the local development database only: `current` = `0002_mini_business_access` →
`python -m alembic -x target=finlediq upgrade head` (one step, `0002 → 0003`) → `current` =
`0003_mini_products_barcodes (head)`. Read-only schema check on `finlediq` (`current_database() = finlediq`, read-only
transaction): the three catalog tables exist and are empty; all 22 named constraints and 5 indexes of migration 0003
are present and validated; prices are `numeric(19,4)`; no stock or quantity columns. Then, on the test database
only: full suite **488 passed, 0 failed** (1 known Starlette/httpx deprecation warning); Ruff, `ruff format --check`
(87 files), `mypy app --strict` (59 source files) and `mypy app tests alembic/env.py` (82 source files) pass. No
Alembic command was run against `finlediq_test` (the suite's own fixture rebuilds it, as in every run). The 488
includes the F-01/F-02 tests added the same day (§24).

Earlier records, kept for history (newest first; "still at `0002`" was true when written):

**2026-12-02 — RE-VERIFIED after the Alembic target-safety change (local `finlediq_test`): 469 passed, 0 failed,
0 skipped** (437 + 32 new pure tests in `tests/unit/test_migration_target.py`). Ruff, `ruff format --check`,
`mypy app --strict` (59 source files) and `mypy app tests alembic/env.py` (82 source files) pass.
`python -m alembic -x target=finlediq_test check` (after confirming `current_database() = finlediq_test`):
"No new upgrade operations detected"; `current` = `0003_mini_products_barcodes (head)`. Online commands without a
valid target are refused before connecting. The development database `finlediq` was not accessed and is still at
`0002` (O-07).

**2026-12-01 — RE-VERIFIED on top of `main` (`e71c7de`, includes Module 01 fix `c2781c2`), local `finlediq_test`:
437 passed, 0 failed, 0 skipped.** The +1 is Module 01's `test_downgrade_to_0001_with_seller_members` from
`main` (`test_database.py` now has 17 tests). Ruff, `ruff format --check`, `mypy app --strict` and
`mypy app tests alembic/env.py` (80 source files) pass. `alembic check` against `finlediq_test` at head
`0003_mini_products_barcodes`: "No new upgrade operations detected". Not re-checked: the development database
(O-07).

**2026-11-30 — VERIFIED on PostgreSQL 18 (local `finlediq_test`): 436 passed, 0 failed, 0 skipped** (Module 01
baseline before this module: 211). Ruff, `ruff format --check` and `mypy --strict` (80 source files) pass.
`alembic check` on the test database at head: "No new upgrade operations detected"; single head
`0003_mini_products_barcodes`; offline SQL (`alembic upgrade 0002_mini_business_access:head --sql`) reviewed.
The development database `finlediq` is still at `0002` (O-07).

| Test file | Tests | Covers |
|---|---:|---|
| `tests/unit/test_product_schemas.py` | 62 | money strings (numbers/NaN/exponent/negative rejected; 2/4 decimals; formatting), names, SKU, barcodes, units, mass assignment |
| `tests/unit/test_guards.py` | 9 | registry behaviour, default wiring, every module importable first (no import cycles) |
| `tests/unit/test_product_service.py` | 18 | create/update/lifecycle, uniqueness incl. races, categories, unit-change guard, catalog API, products-exist guard |
| `tests/integration/test_products_api.py` | 35 | all product/barcode/lookup/unit endpoints, filters, search, seller never receives purchase prices |
| `tests/integration/test_product_categories_api.py` | 4 | category endpoints, uniqueness, counts, seller read-only |
| `tests/integration/test_currency_lock_concurrency.py` | 2 | real two-connection race between product creation and a currency change |
| `tests/integration/test_security_api.py` | 150 | every endpoint (Modules 01+02): 401 matrix, cross-tenant 404, seller 403, foreign ids under own URL, mass assignment |
| `tests/integration/test_database.py` | 16 | Module 02 CHECKs, unique indexes, composite FKs, RESTRICT, exact NUMERIC, migrations round-trip |
| Module 01 files (incl. M01-2/M01-6 additions) | 140 | unchanged behaviour + exact permission lists + base-currency lock |
