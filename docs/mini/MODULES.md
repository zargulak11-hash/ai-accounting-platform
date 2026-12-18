# FINLEDIQ Mini — Modules and Development Order

> Module 01 scope and decisions: **DECIDED** (product owner, 2026-11-26).
> Module 02 scope and decisions: **DECIDED** (product owner, 2026-11-29; D-01…D-14 in its spec).
> Modules 03–07: order and boundaries are a **PROPOSAL** derived from the known Mini workflow and records
> (products, sales, purchases, expenses, stock balances, customer debts, daily income/expenses). Their
> detailed requirements do not exist yet and must be approved before each module starts.
>
> **Superseded in part (2026-12-12):** confirmed product requirement
> [PR-01 "one shop = one shop account"](DECISION_REGISTER.md#pr-01--one-shop--one-shop-account-confirmed):
> no seller/staff accounts in Mini. The "staff (owner/seller)" scope of row 01, the seller checkout in row 04, and
> the seller-account reason below are superseded. Who records sales is still OPEN (D-09). Full update: D-01 (pending).

Workflow per module: **Backend → Frontend → Integration & testing → acceptance → next module.**

| # | Module | Owns (proposed) | Depends on | Status |
|---|---|---|---|---|
| 01 | **Business Account & Access** | users, sign-in sessions, businesses, settings, staff (owner/seller) | — | Backend implemented; see spec |
| 02 | **Products & Barcodes** | products, barcodes, prices, units, categories (no stock) | 01 | Backend implemented; see [spec](modules/module-02-products-barcodes/MODULE_SPEC.md) |
| 03 | Purchases & Stock | stock balances and movements, receiving goods (purchases), suppliers (if required), adjustments | 01, 02 | Requirements needed |
| 04 | Sales & Checkout | sales, sale lines, payment methods, **seller-confirmed payments** ("Пардохт шуд"), stock decrease | 01, 02, 03 | Requirements needed |
| 05 | Customers & Debts | customers, sales on credit, debt repayments | 01, 04 | Requirements needed |
| 06 | Expenses | expense records and categories | 01 | Requirements needed |
| 07 | Daily Report | daily income/expenses by payment method, cash summary | 04, 05, 06 | Requirements needed |

## Why Module 01 comes first

1. **Every record belongs to a business.** Products, sales, stock, debts and expenses all need a
   `business_id` and tenant isolation; that requires the business and membership model to exist first.
2. **Every action is performed by a signed-in person with a role.** The audit identified that real
   authentication was missing; checkout (Module 04) needs seller accounts that only the owner can create.
3. **It fixes the shared rules once** — authentication, authorization (`BusinessAccessService`), error
   format, settings (currency TJS, timezone, language) — that every later module reuses.

## Why this order for 02–07 (proposal)

- Checkout (04) cannot find a product by barcode without 02, and cannot decrease stock without 03.
- Debts (05) arise from sales on credit, so they follow 04.
- Expenses (06) are independent and could move earlier if the owner prefers.
- The daily report (07) aggregates 04, 05 and 06, so it comes last.
