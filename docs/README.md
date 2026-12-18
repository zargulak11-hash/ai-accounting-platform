# FINLEDIQ Mini — Documentation

FINLEDIQ Mini is a business management platform for small businesses and shops (barcode checkout, products,
stock, purchases, customer debts, expenses, daily reports). These documents are the single source of truth
for the backend and frontend developers.

## Start here

| Document | For | What it contains |
|---|---|---|
| [mini/ARCHITECTURE.md](mini/ARCHITECTURE.md) | Everyone | Stack, layers, tenancy, authentication, database/API conventions, error format, testing |
| [mini/MODULES.md](mini/MODULES.md) | Everyone | The Mini modules, their order, and why Module 01 comes first |
| [../backend/README.md](../backend/README.md) | Backend | Local setup, database, migrations, running the API, quality checks |

## Modules

| # | Module | Specification | Frontend API contract | Backend | Frontend |
|---|---|---|---|---|---|
| 01 | Business Account & Access | [MODULE_SPEC.md](mini/modules/module-01-business-account-access/MODULE_SPEC.md) | [mini-module-01-business-account-access.md](api/mini-module-01-business-account-access.md) | Implemented (extended by Module 02: product permissions, base-currency lock) | Not started |
| 02 | Products & Barcodes | [MODULE_SPEC.md](mini/modules/module-02-products-barcodes/MODULE_SPEC.md) | [mini-module-02-products-barcodes.md](api/mini-module-02-products-barcodes.md) | Implemented; full suite passing (see spec §25) | Not started |
| 03–07 | Purchases & Stock, Sales & Checkout, Customers & Debts, Expenses, Daily Report | Requirements pending | — | Not started | Not started |

## How we work

1. **Specify:** requirements and open questions in the module's `MODULE_SPEC.md`; product-owner decisions are recorded there.
2. **Backend:** implement, test, and publish the API contract in `docs/api/`.
3. **Frontend:** build against the API contract (mock responses follow its examples exactly).
4. **Integrate and test** the complete module, verify its acceptance criteria, then start the next module.

Contract changes are made in the spec/contract first, recorded in its change log, and communicated to both
developers before code changes.

## Conventions used in these documents

- **DECIDED** — approved by the product owner.
- **TECHNICAL** — engineering decision; may be revised by the team.
- **OPEN** — needs a product-owner decision; not implemented until decided.
