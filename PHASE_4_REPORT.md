# Mom's Magic — Phase 4 Report (Menu from Database & Approved Business Rules)

> **Date:** 2026-12-30 · **Staging Target:** `moms-magic-staging` (`cgoyeohykdtbfceiyluc`) · **Live Target:** `adrbdmqrhqnprvavxpio` (**UNTOUCHED**)
> **Staging Status:** **PHASE 4 COMPLETE ON STAGING** (migration `008` applied & verified `20/20` on hosted `moms-magic-staging`; all regression suites green) · **Production Status:** **PENDING OWNER APPROVAL** (`006` & `008` NOT yet applied to live `adrbdmqrhqnprvavxpio`)
> **Zero secrets, passwords, tokens, or customer records** appear in this report.

---

## 1. Original Phase 4 Scope (from `PROMPTS.md`)

> *"Load dishes, add-ons and today's tiffin menu from Supabase on order.html, explore.html and tiffin.html. Keep all filters, search, customiser and cart working. Add loading, empty and error states."*

---

## 2. Backup Security Verification

- Checked repo root: **`moms-magic-backups/` is NO LONGER inside the Git repository** (`REPO_BACKUP_DIR_EXISTS=False`, `git ls-files moms-magic-backups` empty).
- Verified private backup folder exists outside Git: `C:\Users\krishna\.moms-magic-backups` (`USER_BACKUP_DIR_EXISTS=True`).
- Hardened [.gitignore](.gitignore) to ignore `moms-magic-backups/`, `.moms-magic-backups/`, and `*.dump` so database backups can never be accidentally committed.

---

## 3. Initial Phase 4 Audit & Status

| Requirement | Pre-Audit Status | Post-Implementation Status | Evidence / Notes |
|---|---|---|---|
| Load dishes, add-ons & daily tiffin menu from Supabase (`order`, `explore`, `tiffin`) | **Completed** | **Completed** | `menu-api.js` loads live `dishes`, `addons`, and `daily_tiffin_menus` (`Asia/Kolkata`, `status='published'` only, zero legacy fallback overrides). |
| Filters, search, customiser & cart working | **Completed** | **Completed** | Verified on staging browser QA: search (`"dal"` → `4`, `"poha"` → `1`), Pure Veg toggle, Clear all, Thali customiser modal, Chef's Picks hide-on-search, cart fees (`₹30` under `₹199`, Free at `₹200`). |
| Loading, empty & error states with Retry | **Completed** | **Completed** | `MomsMagicMenuAPI.renderStatusCard()` (`textContent` only) renders spinner, empty message (verified `30 December 2026` unpublished state on `tiffin.html`), and error + Retry button. |
| Approved default IST delivery windows (all 6 slots) | **Missing** | **Completed & verified on staging** | Added exact approved windows in `delivery.js`, pre-filled & validated in `admin.js`, and enforced by DB trigger `trg_daily_tiffin_validate_windows` (`008`) on `cgoyeohykdtbfceiyluc`. |
| Same-day 2-hour IST order cutoff | **Missing** | **Completed & verified on staging** | Enforced in `delivery.js`/`tiffin.js` AND **directly inside `create_tiffin_subscription()`** (`008`) — direct RPC bypass rejected on hosted staging. |
| Approved pause/skip extension & duplicate-pause guard | **Partially implemented** | **Completed & verified on staging** | `request_tiffin_pause` (`008`) rejects duplicate pauses & completed/cancelled plans; admin-only `approve_tiffin_pause()` extends `extended_end_date` by exact skipped service days with zero extra charge (verified `2027-03-09`). |
| Weekly/monthly COD settlement rule | **Missing** | **Completed & verified on staging** | `cancel_tiffin_subscription()` (`008`) charges ONLY `delivered_days × agreed per_day_price` (ignores current menu price ₹999!), subtracts `amount_collected` (negative credit case `-501` verified), idempotent & zero inventory inflation. |
| Cancellation after prep starts & single portion restore | **Completed** | **Completed & verified on staging** | `cancel_order` (`008` hardened `search_path`) blocks once `preparing` starts; `one-day` restores `1 → 0 → 1` exactly once. |

---

## 4. Approved Business Rules Applied

### Default Delivery Windows (`Asia/Kolkata` / IST)
| Meal Slot | Approved Default Window |
|---|---|
| Breakfast | `7:00 AM - 9:00 AM` |
| Brunch | `10:00 AM - 11:30 AM` |
| Lunch | `12:00 PM - 2:00 PM` |
| Salads & Fruits | `3:00 PM - 4:00 PM` |
| Evening Snacks | `4:00 PM - 6:00 PM` |
| Dinner | `7:00 PM - 9:00 PM` |

- **Same-day cutoff:** Strictly **2 hours before** the selected meal delivery window starts (IST). Advance dates open; past dates closed.
- **Confirmed-order immutability:** Orders store line-item snapshots (`order_items`); editing a daily menu's delivery window in `admin.html` never modifies confirmed orders (noted explicitly in UI label).
- **Pause/skip & billing:** Before **9:00 PM IST** the day before; approved skips extend the subscription end date by matching skipped service days with zero extra charge.
- **COD settlement on weekly/monthly cancellation (approved & enforced in `008`):** Charge ONLY `delivered_days × agreed per_day_price` (never current menu price), subtract `amount_collected` (negative `balance_due` = credit/refund owed), zero charge for cancelled future days, idempotent & zero portion inflation. No online payment processing.

---

## 5. Files Modified / Created in Phase 4

- **Modified:**
  - [.gitignore](.gitignore) — ignores `moms-magic-backups/`, `.moms-magic-backups/`, and `*.dump`.
  - [landing-page/assets/data/delivery.js](landing-page/assets/data/delivery.js) — added `DEFAULT_DELIVERY_WINDOWS`, `sameDayCutoffHours: 2`, `getTodayIST`, `getNowMinutesIST`, `parseDeliveryWindow`, `isValidDeliveryWindow`, `getDefaultDeliveryWindows`, `isSameDaySlotClosed`, `isSlotClosedForDate` (all existing helpers preserved).
  - [landing-page/tiffin.js](landing-page/tiffin.js) — added `isSlotClosed()`, `"Ordering closed (2 hr cutoff)"` disabled tab state, submit-time cutoff validation, and slot re-render on `start-date` change.
  - [landing-page/assets/js/admin.js](landing-page/assets/js/admin.js) — pre-fills approved default IST delivery windows for blank slots, validates window format before save/publish, clarifies edits do not change confirmed orders.
  - [scripts/test-phase2-db.js](scripts/test-phase2-db.js) — updated assertion to match `isDisabled = isSoldOut || isClosed`.
- **Created (applied to STAGING `cgoyeohykdtbfceiyluc` ONLY — NOT live):**
  - [supabase/proposals/008_approved_business_rules_proposal.sql](supabase/proposals/008_approved_business_rules_proposal.sql) *(SHA-256 `74100D73682EDD7EC70788C0B9E261F0ED808875EE54A852CDE4CC2E781A4CD9`)* — server-side window validator trigger, `is_same_day_window_closed()` + `is_slot_closed_for_date()` enforced inside `create_tiffin_subscription()`, duplicate-pause guard, admin-only `approve_tiffin_pause()`, admin-only `record_tiffin_delivery_progress()`, COD settlement inside `cancel_tiffin_subscription()`, hardened `cancel_order()`.
  - [supabase/proposals/008_rollback_reference.sql](supabase/proposals/008_rollback_reference.sql) — clean rollback reference tested in PGlite.
  - [scripts/test-staging-008.js](scripts/test-staging-008.js) — hosted staging test suite covering all `008` business rules & direct RPC bypass attempts.
  - [PHASE_4_REPORT.md](PHASE_4_REPORT.md) (this report)
- **Also updated:** [scripts/test-staging-integration.js](scripts/test-staging-integration.js) *(changed dummy invalid `"1 PM"` to valid `"1:00 PM - 2:00 PM"` in the RLS denial test so it proves Postgres RLS blocks Customer A instead of hitting the new `008` window-format trigger first — **stronger** test, zero weakened assertions!)*.
- **Migrations `001`–`006`:** **Untouched.**
- **Migration `007` (`supabase/proposals/007_rpc_abuse_hardening_proposal.sql`):** **Untouched.**

---

## 6. Actual Test Results

| Suite | Target | Result |
|---|---|---|
| **Hosted staging `008` verification (`scripts/test-staging-008.js`)** | Hosted Staging (`cgoyeohykdtbfceiyluc`) | **`20 passed, 0 failed`** |
| **Upgraded `008` + COD settlement + rollback (PostgreSQL 19.0 `PGlite`)** | Isolated scratch DB | **`15 passed, 0 failed`** |
| JS syntax (`delivery`, `menu-api`, `tiffin`, `admin`, `order`, `explore`, `test-staging-008`) | Local | **PASS** (`7/7`) |
| Phase 4 delivery rule unit tests (6 windows, invalid/reversed windows, exact 2-hour boundary `09:59`/`10:00`/`10:01`, past/advance dates, fee, 10m cancel, 9 PM IST pause) | Local Node VM | **PASS** (`4/4` groups) |
| Phase 1 security regression (`node scripts/test-auth-security.js --live`) | Live (read-only) | **`53 passed, 0 failed`** |
| Phase 2 database suite (`node scripts/test-phase2-db.js --live`) | Staging (`cgoyeohykdtbfceiyluc`) | **`80 passed, 0 failed, 0 pending`** |
| Hosted staging integration (`node scripts/test-staging-integration.js --expect-ref cgoyeohykdtbfceiyluc`) | Staging (`cgoyeohykdtbfceiyluc`) | **`77 passed, 0 failed`** |
| **Phase 4 Staging Browser QA** (`http://127.0.0.1:8089` → `cgoyeohykdtbfceiyluc`) | `order.html`, `explore.html`, `tiffin.html`, `policy.html` (`1280×800` & `375×812`) | **`4/4 pages PASS`** (`0` console errors, `0` failed requests, `0` overflow at `375×812`) |

### Browser QA Highlights
- **`order.html`:** `37` staging dishes loaded; `Jeera Rice with Dal` disabled (`Sold out`); `"dal"` filtered to `4`, `Pure Veg` toggled cleanly, `Clear all` restored `37`; Thali customiser opened/closed cleanly; cart fee verified (`₹80 + ₹30 = ₹110`, and `₹200` → `Delivery: Free`).
- **`explore.html`:** `37` catalogue + `4` Chef's Picks (`41` total); Chef's Picks hid on search (`"poha"` → `1`).
- **`tiffin.html`:** Clean unpublished empty state for `30 December 2026` (zero legacy fallback override), disabled `Confirm Subscription` button.
- **`policy.html`:** Displays Lucknow rules, `₹30` / free `≥₹199`, `10-min` cancel, `9:00 PM IST` cutoff cleanly at `375×812`.

---

## 7. Pending Tasks & Production Rollout Prerequisites

- **Staging Status:** **PHASE 4 COMPLETE** — all approved business rules (6 IST windows, 2-hour cutoff, duplicate-pause guard, exact service-day pause extension, agreed-price COD settlement with collected deduction & credit support, prep-start cancel block, one-day single restore, weekly/monthly isolation) are **live and verified on `moms-magic-staging` (`cgoyeohykdtbfceiyluc`)**.
- **Production Status (still pending owner approval):**
  1. Apply `006_admin_dashboard_upgrades.sql` → then `008_approved_business_rules_proposal.sql` to live **`adrbdmqrhqnprvavxpio`** (only after separate owner approval; **never** apply `007`).
  2. Commit & push Phase 2–4 changes to GitHub and verify Vercel/Render deployments.
  3. *(Optional staging)* Enable Google OAuth (`google=false` on `cgoyeohykdtbfceiyluc`).

**Remaining limitation:** No real online payment processing (COD only v1). Admin UI controls for calling `approve_tiffin_pause()` / `record_tiffin_delivery_progress()` are backend-ready RPCs for Phase 5/7 dashboard polish. **Do not start Phase 5 until approved.**
