# Module 01.1 — Decisions for the Product Owner

**For:** the Product Owner · **From:** backend (Zarina) · **Date:** 2026-12-11, updated 2026-12-12 (PR-01)

**Nothing in this brief is approved.** Each item explains a pending decision in plain words, what the system
does today, and a **recommendation** from the backend (a suggestion, not a decision). To decide, write
`APPROVED`, `APPROVED WITH CHANGES: …` or `REJECTED: …` in the item's **Status** row in
[`DECISION_REGISTER.md`](../../DECISION_REGISTER.md), with a date and your name.

**Where things stand:** the backend for Module 01.1 is built and tested (649 automated tests pass), but **not
committed**. Every feature that depends on your decision is behind a setting that keeps **today's behaviour**
until you decide. Nothing changes for traders until a decision is signed and the setting is switched.

---

## Confirmed: one shop = one shop account (PR-01)

This is a **confirmed product rule** (recorded 2026-12-12 as
[PR-01 in the Register](../../DECISION_REGISTER.md#pr-01--one-shop--one-shop-account-confirmed)). It is not a
decision waiting for approval.

> **ONE SHOP = ONE SHOP ACCOUNT.** The account belongs to the shop, not to an individual employee.
> 1. Each shop has one permanent shop account.
> 2. Employees do not receive separate FINLEDIQ login accounts.
> 3. When an employee leaves and a new employee joins, the shop account remains unchanged.
> 4. The new employee continues working through the same shop account.
> 5. Shop data must remain intact when employees change: products, sales, customers, settings, and history.
> 6. The system must not depend on a particular employee remaining at the shop.
> 7. Do not introduce separate seller/staff login accounts as part of this model.

**What is confirmed and what is still open:**

| Confirmed by the rule | Still needs a decision or a step |
|---|---|
| No separate logins for employees; no seller/staff accounts in Mini | Switching seller logins **off** in each environment, the seller count (M-9), and hiding the old endpoints from the API documentation (D-04) |
| Shop data belongs to the shop and survives staff changes | The four questions below (C-1…C-4) |
| | Any code, setting or data change: **none has been made** |

**Four questions the rule leaves open** (please answer in the Register, PR-01 C-1…C-4):

1. **C-1: May employees sign in with the shop account?** The rule says yes (rule 4). The Master Directive says
   no: "Only the trader signs into FINLEDIQ" (§4), and "Do not give ordinary employees the trader's full account
   credentials" (§13). The two documents disagree, so please say which one applies. Today the shop account can do
   **everything**: see purchase prices, change shop settings, close the shop, change the password, sign out other
   devices. There is no limited employee view. Choices: (i) employees use it with full access; (ii) build a
   limited "counter mode" on the shop account (no separate login; needs design); (iii) only the trader signs in.
2. **C-2: One account per shop, or one for all of a trader's shops?** Today one account can run several shops,
   as the Directive (§3) asks. If employees use that account, an employee of one shop can open the trader's
   other shops.
3. **C-3: Whose phone number is it?** The account is identified by its phone number. That number **cannot be
   changed** today, and SMS password recovery will send codes to it. If an employee's personal number was used,
   the shop depends on that person. Recommendation: the account should use a number owned by the shop or the
   trader. A support-checked "change account phone number" feature can be added later, with your approval.
4. **C-4: Is "done by the shop account" enough in the history?** With a shared account, the activity history
   and the "created by" fields show the account, not which employee acted. That may matter for sales and cash
   disputes from Module 04 onwards.

**Good to know with a shared account:** 5 wrong passwords lock the whole shop out for 15 minutes. When an
employee leaves, the trader should change the password, which signs out every other device, or sign out that
employee's devices on the devices screen. Both work today.

## Does the current system follow PR-01?

| Rule | Today | Follows? |
|---|---|---|
| 1. One permanent shop account | Each shop has exactly one owner account (the database enforces it). A shop cannot be moved to another account. One account can run several shops (C-2). | Yes, subject to C-2 |
| 2 and 7. No employee logins | Seller logins exist, and are **on** by default (`FINLEDIQ_STAFF_ACCOUNTS_ENABLED=true`): an owner can create one today. The off switch is built and tested, but not switched. | **No, until D-04 is carried out** |
| 3 and 4. Same account across staff changes | Nothing about the account changes when staff change. The trader can change the password and sign out devices. Rule 4 conflicts with the Directive (C-1). | Yes, subject to C-1 |
| 5. Shop data intact | Products, categories, barcodes and settings belong to the **shop** (`business_id`), not to a person. Records point to the account that created them, and the database refuses to delete an account that records point to. Sales and customers do not exist yet (Modules 04/05). | Yes |
| 6. Not dependent on one employee | The account's phone number cannot be changed (C-3). | Depends on C-3 |

**Documents that still describe seller accounts** (to be corrected under D-01): `docs/mini/ARCHITECTURE.md`
§1, §4, §5; `docs/mini/MODULES.md` rows 01 and 04; the Module 01 and Module 02 specs; the Module 02 frontend
handoff (owner and seller screens); the Module 03 spec. Each now carries this pointer or is listed here. Their
seller content is **superseded by PR-01**.

## What happens to existing seller accounts

Nothing is deleted or changed automatically. Under D-04 Option A, once seller logins are switched **off**:

| Item | What happens |
|---|---|
| The seller's login (phone and password) | Kept. The seller can still sign in, but **sees no shops**: every shop answers "not found", including for devices already signed in. |
| The seller's link to the shop (membership) | Kept, unchanged. The owner can still see it and **deactivate** it, which also signs out all the seller's devices. The owner cannot create sellers, reset their passwords or re-activate them. |
| Shop data (products, prices, settings) | Not affected. It belongs to the shop. Sellers could only **read** products, so no product record was created by a seller. |
| History (sign-ins, activity log) | Kept. The activity log cannot be changed or deleted, and stays for the retention period (D-05). Past entries still show which seller account acted. |
| The seller's phone number | Stays registered to that seller account, so it cannot be used to register a new account. That person can still sign in and **open their own shop**, which becomes their own shop account. |
| Switching back on | Would restore seller access exactly. Under PR-01 rule 7, that needs a new PO decision. |

How many seller accounts exist in live databases is unknown (M-9). The backend has not looked, because that
needs permission.

---

## D-01 — Update the older Mini documents

| | |
|---|---|
| **In everyday words** | Some older planning documents still say things the Master Directive has replaced (for example "no SMS", and sellers using checkout). We want to correct them so nobody builds from the wrong document. |
| **Today** | Not done. The old documents are unchanged; the Directive wins where they disagree. |
| **If you approve** | The backend rewrites the listed sections; you approve the final wording before it is saved. No software changes. |
| **If you reject** | The documents keep contradicting the Directive; new team members may follow the wrong one. |
| **Recommendation** | Approve. It is documentation only and removes a known risk. |

## D-02 — How long a trader stays signed in

| | |
|---|---|
| **In everyday words** | A device stays signed in until it is **unused for 14 days**, or for **30 days at most** after sign-in, whichever comes first. Then the trader signs in again. |
| **Today** | Built exactly like that (both numbers are settings and can be changed without new code). When a session ends, the app gets the **same "signed out" answer it already handles**. The proposal mentioned a new answer called `SESSION_EXPIRED`; it was **not** added, so the current app needs no change. |
| **Choices** | Keep 14 / 30 days · choose other numbers (shorter = safer for lost phones, longer = fewer sign-ins) · ask for the separate "session expired" message (small extra work for backend and frontend, lets the app say "your session expired" instead of a plain sign-in page). |
| **Recommendation** | Approve 14 / 30 days and the existing "signed out" answer. Shops use their devices daily, so 14 days unused rarely affects anyone, while a lost phone stops working within two weeks. |

## D-03 — Staying signed in after a page reload (secure cookie)

| | |
|---|---|
| **In everyday words** | Today the web app forgets the sign-in when the page is reloaded. With this change, the browser keeps a protected "stay signed in" cookie that page scripts cannot read, so the trader stays signed in safely. |
| **Today** | Built, but **switched off** (setting `FINLEDIQ_AUTH_COOKIE_MODE=body`, today's behaviour). The built version is **stronger than the text in the Register**: instead of a fixed `X-Requested-With` header it uses a secret per-session security code (`X-CSRF-Token`), and a cookie type (`__Host-`) that browsers lock to our exact site. Please approve **this** version. |
| **What it needs from you** | (1) The real **web address of the app and of the API** (M-1). This cookie only works when both are on the **same website** — for example `app.finlediq.tj` and `api.finlediq.tj`, or the API served under the app's own address. Two unrelated hosting addresses (for example a `vercel.app` app and an `onrender.com` API) will **not** work. (2) Whether **native mobile apps** are planned (M-5): they would keep the current method. (3) Whether any web app is already **used by real traders** (M-10), which decides how long the old and new methods run side by side. |
| **If you approve** | Madina connects the app to the cookie (see her checklist in `FRONTEND_HANDOFF.md`); we switch the setting to `both`, then to `cookie`. |
| **If you reject** | Traders keep being signed out on every page reload; the Directive's "stays signed in" (§19) is not met for the web app. |
| **Recommendation** | Approve the built version, and send the production and staging web addresses. Madina must also sign, because it changes how her app stores sign-in. |

## D-04 — Old seller (staff) accounts

| | |
|---|---|
| **In everyday words** | The first version let owners create seller logins. **PR-01 (confirmed) settles that Mini has no seller or staff logins.** What is left is the practical part: switching the old seller logins off, and what happens to any that already exist. |
| **Today** | Built behind a switch, `FINLEDIQ_STAFF_ACCOUNTS_ENABLED`, currently **on**. That means owners can still create seller logins, which **does not follow PR-01** yet. When switched **off**: sellers keep their records, but every shop is closed to them; owners can no longer create sellers, reset their passwords or re-activate them; owners can still see and deactivate them. Nothing is deleted (see "What happens to existing seller accounts" above). |
| **Still to approve** | (1) Switch it **off** in every environment. (2) Optionally, make "off" the default in the code (a small backend change, after approval). (3) Hide the seller endpoints from the developer documentation (not built; that documentation is off in production anyway). A second option, permanently deactivating sellers in the database, is **not** proposed. |
| **What it needs from you** | Whether seller accounts exist in any shared or live database (M-9). A count is enough. |
| **Changed by PR-01** | Earlier, switching back on was described as "the way back" to staff access. Under PR-01 rule 7 that would bring back seller logins, so it now needs a new decision. |
| **Recommendation** | Approve the switch-off and the default change, after the seller count (M-9) confirms which shops are affected. D-04 stays **PROPOSED** until you sign it. |

## D-05 — Permanent activity history (audit log)

| | |
|---|---|
| **In everyday words** | FINLEDIQ keeps a permanent record of important actions (sign-ins, password changes, shop and product changes) — who, what, when — but **never** the values (no passwords, codes, prices or personal data). Nobody, not even FINLEDIQ staff through the app, can change or delete a record. |
| **Today** | Built and active. Each record is saved **together with the change itself**: either both are saved or neither is. If a record cannot be saved, the change is **refused** and the trader sees a "please try again" error instead of a change with no record. Old records can only be removed after **3 years**, by a separate maintenance account. Owners **cannot yet see** this history (no screen; not part of 01.1). |
| **Decisions needed** | (1) The principle. (2) Who may see it later: the proposal says owners see their own shops and account only; FINLEDIQ support only for a specific support case, and every look is itself recorded. (3) **How long to keep records** (M-8): 3 years minimum is a placeholder — Tajik record-keeping law may require longer. (4) Whether "refuse the change if it cannot be recorded" is acceptable (safer for disputes; in a database outage the change would fail anyway). |
| **Recommendation** | Approve the principle and the visibility limits; approve "refuse if not recorded"; get legal advice on the retention period before production. |

## D-06 — Forgotten password

| | |
|---|---|
| **In everyday words** | A trader who forgets the password gets a 6-digit code by SMS and sets a new password. If SMS is not possible, FINLEDIQ support can reset it after checking who the person is. |
| **Today** | The full SMS flow is built, but **switched off**, because **no SMS company is connected** (the Directive says we must not claim SMS works until a real provider is integrated). While off, "Forgot password?" answers "not available, contact support" for every number. **Support reset works now**: a support person runs a server command with a case number; the trader gets a temporary password and must change it at the next sign-in, and all their devices are signed out. |
| **Differences from the proposal** | The proposal also mentioned a "console" test mode and a separate secret key; the built version uses a test-only mode that is refused in production, and derives its key from an existing secret. Same safety, fewer settings. |
| **Decisions needed** | (1) The approach (now). (2) **Which SMS company** to use in Tajikistan (M-6): name, sender name registration, price, delivery reports. (3) **How support checks identity** before resetting a password, and who the support operators are (M-7). Without (3), support reset could be misused to take over accounts. |
| **Recommendation** | Approve the approach now; choose the SMS provider and write the identity-check procedure before switching recovery on in production. Until then keep SMS recovery off and use support reset with a written procedure. |

## 01.1-G — Remembering the last shop across devices (optional)

| | |
|---|---|
| **In everyday words** | A trader with several shops opens the app on a new device. Should it open the shop they used last on another device, or the shop list? |
| **Today** | Not built. Each device can remember its own last shop (the frontend stores it locally; a shop id is not secret). |
| **If you approve** | One small database field and one endpoint (`last_business_id`), plus a small frontend change. |
| **Recommendation** | Not needed now. Per-device memory covers most traders; revisit when multi-shop traders ask for it. |

---

## Information only you (or the hosting owner) can give

| # | Needed | Blocks |
|---|---|---|
| M-1 / M-2 | Exact production and staging web addresses of the app and the API | D-03 in production |
| M-3 | Where HTTPS ends, and the address of any proxy or load balancer | Correct device addresses and rate limits in production |
| M-5 | Native mobile apps planned? | D-03 transition length |
| M-6 | SMS provider | D-06 in production |
| M-7 | Support identity-check procedure and named operators | D-06 support reset in production |
| M-8 | Audit retention period (legal) | D-05 |
| M-9 | Number of existing seller accounts in any live database | D-04 |
| M-10 | Is any frontend already used by real traders? | D-03 transition |
| C-1…C-4 | Answers to the four PR-01 questions above | D-09 / Module 04; C-3 also affects D-06 |

Two documents named in the latest instructions — the **Unified SaaS Ecosystem Proposal** and **Technical
Review T-1…T-8** — are **not in the repository**. Please add them (or confirm they are superseded), so the final
cross-check (AC-18) can be completed.
