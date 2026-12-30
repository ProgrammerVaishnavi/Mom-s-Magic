# Mom's Magic — Phase 5 Report (Orders, Addresses & Admin COD Settlement UI)

> **Date:** 2026-12-30 · **Staging Target:** `moms-magic-staging` (`cgoyeohykdtbfceiyluc`) · **Live Target:** `adrbdmqrhqnprvavxpio` (**UNTOUCHED**)
> **Staging Status:** **PHASE 5 COMPLETE ON STAGING** · **Production Status:** **PENDING OWNER APPROVAL** (`006` & `008` not yet applied on live; Git changes uncommitted)
> **Zero secrets, passwords, tokens, or customer records** appear in this report.

---

## 1. Original Phase 5 Scope (from `PROMPTS.md`)

> *"Save addresses and orders in Supabase with Cash on Delivery. A server-side function must validate items, availability and quantity and calculate the total. Prevent duplicate orders from double clicks. Show the order ID and status in My Orders. Ask me for delivery fee, service area and cancellation rule. Replace 'demo' and 'payment not connected' wording with accurate text."*

---

## 2. Phase 4 Cleanup Verification

- **Outdated COD settlement note in `PHASE_4_REPORT.md`:** Fixed line 52 to reflect the approved `008` COD settlement rule (`delivered_days × agreed per_day_price − amount_collected`).
- **Delivery fee threshold consistency (`₹199`):** Verified identical across `delivery.js` (`freeAbove: 199`), `004_delivery_and_cancellation.sql` (`v_free_above := 199`), `order.html`, `explore.html`, and `policy.html`.
- **Exact `₹198` / `₹199` / `₹200` fee verification (frontend + hosted staging RPC):**
  - `₹198` → `delivery_fee = ₹30`, `total = ₹228` (**PASS** on both `delivery.js` & `place_order` RPC)
  - `₹199` → `delivery_fee = ₹0`, `total = ₹199` (**PASS** on both `delivery.js` & `place_order` RPC)
  - `₹200` → `delivery_fee = ₹0`, `total = ₹200` (**PASS** on both `delivery.js` & `place_order` RPC)
- **Individual order cutoff scope note:** On-demand individual food orders (`place_order`) have no future meal-slot date or delivery window (estimated `"Within 1 hour"`). The approved 2-hour IST cutoff applies strictly to scheduled Daily Tiffin slots (`create_tiffin_subscription()`), verified blocked on direct RPC calls.
- **Confirmed delivery schedule immutability:** Verified on hosted staging (`2027-03-08`): Customer A confirmed `"12:00 PM - 2:00 PM"` at `₹120/day`; Admin then edited the menu row to `"1:00 PM - 3:00 PM"` and `₹444`; Customer A's confirmed subscription remained `"12:00 PM - 2:00 PM"` and `₹120/day`.
- **Complete Phase 3 auth regression on hosted staging:** Wrong password rejected (`400`), Admin/Customer A/B sign-in passed, refresh token passed, logout succeeded (`204`).

---

## 3. Initial Phase 5 Audit & Status

| Requirement | Status | Evidence / Notes |
|---|---|---|
| Save addresses in Supabase (`public.addresses`, RLS-protected) | **Completed & verified** | Create, edit, isolate from Customer B, delete verified on hosted staging. |
| Save COD orders via server-side `place_order` RPC | **Completed & verified** | Validates dish existence, availability, quantity (`1–20`), customisations, fee (`₹30` / free `≥₹199`), tip, and writes immutable `order_items` snapshots. |
| Prevent duplicate orders from double clicks (`idempotency_key`) | **Completed & verified** | Retry returns `duplicate: true` and exact same order ID. |
| Show order ID & status in **My Orders** + 10-min cancel | **Completed & verified** | `orders-api.js` selects `order_code`, `order_status`, `order_items`; cancel blocked once `preparing` starts or `> 10 min`. |
| Remove `"demo"` and `"payment not connected"` wording | **Completed & verified** | Codebase search found **`0`** remaining matches in `landing-page/*.html`, `*.js`, and `assets/js/*.js`; browser QA confirmed accurate Cash on Delivery copy. |
| Admin UI: Pause approval RPC, delivered days, COD collected, balances/credits | **Completed (implemented in Phase 5)** | Upgraded `admin.js`: `decidePause(p, "approved")` now calls `approve_tiffin_pause()` RPC (extending end date atomically once!); `openTiffinDrawer()` now shows subscription status badge, pause extension days/end date, accrued/final settlement, balance due / credit owed badge, and calls `record_tiffin_delivery_progress()` RPC (locked once cancelled/completed/settled). |

---

## 4. Files Modified / Created in Phase 5

- **Modified:**
  - [landing-page/assets/js/admin.js](landing-page/assets/js/admin.js) — wired `approve_tiffin_pause()` RPC inside `decidePause()`, added **COD Delivery & Settlement** panel + `record_tiffin_delivery_progress()` RPC form + pending pause actions + extension details inside `openTiffinDrawer()`, with graceful fallback message if `008` is not yet applied on a target DB.
  - [PHASE_4_REPORT.md](PHASE_4_REPORT.md) — corrected outdated COD settlement note on line 52.
- **Created:**
  - [scripts/test-staging-phase5.js](scripts/test-staging-phase5.js) — repeatable hosted staging suite covering `₹198`/`₹199`/`₹200` fees, auth regression, address CRUD/isolation, order transitions, schedule immutability, and cleanup.
  - [PHASE_5_REPORT.md](PHASE_5_REPORT.md) (this report)
- **Updated docs:** [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md), [progress.md](progress.md)
- **Compatibility guard:** Kept `tiffin-api.js` customer SELECT limited to pre-`008` columns so live `adrbdmqrhqnprvavxpio` stays 100% compatible until live `008` is approved and applied.
- **Migrations `001`–`006`, staging `008`, and proposal `007`:** **Untouched.**

---

## 5. Actual Test Results

| Suite | Target | Result |
|---|---|---|
| [scripts/test-staging-phase5.js](scripts/test-staging-phase5.js) (`₹198`/`₹199`/`₹200`, auth, address CRUD, order transitions, schedule immutability) | Hosted **`moms-magic-staging`** (`cgoyeohykdtbfceiyluc`) | **`17 passed, 0 failed`** |
| [scripts/test-staging-008.js](scripts/test-staging-008.js) (2-hr cutoff, window trigger, pause extend, COD settlement, prep cancel) | Hosted **`moms-magic-staging`** (`cgoyeohykdtbfceiyluc`) | **`20 passed, 0 failed`** |
| [scripts/test-staging-integration.js](scripts/test-staging-integration.js) `--expect-ref cgoyeohykdtbfceiyluc` | Hosted **`moms-magic-staging`** (`cgoyeohykdtbfceiyluc`) | **`77 passed, 0 failed`** |
| [scripts/test-phase2-db.js](scripts/test-phase2-db.js) `--live` | Hosted **`moms-magic-staging`** (`cgoyeohykdtbfceiyluc`) | **`80 passed, 0 failed, 0 pending`** |
| [scripts/test-auth-security.js](scripts/test-auth-security.js) `--live` | Live **`adrbdmqrhqnprvavxpio`** (read-only) | **`53 passed, 0 failed`** |
| **Phase 5 Staging Browser QA** (`http://127.0.0.1:8089` → `cgoyeohykdtbfceiyluc`) | `order.html`, `explore.html`, `tiffin.html`, `admin.html` (`1280×800` & `375×812`) | **`4/4 pages PASS`** (`0` console errors, `0` failed requests, `0` overflow at `375×812`) |

### Browser QA Highlights
- **`order.html`:** `37` staging dishes loaded; cart drawer verified `₹80 + ₹30 fee = ₹110` and `₹200 → Delivery: Free`; accurate Cash on Delivery copy; `0` errors; `0` overflow at `375×812`.
- **`explore.html`:** `37` catalogue + `4` Chef's Picks loaded; zero stale `"demo"` wording; `0` errors; `0` overflow at `375×812`.
- **`tiffin.html`:** Clean unpublished empty state for `30 December 2026`, disabled submit, accurate COD wording; `0` errors; `0` overflow at `375×812`.
- **`admin.html`:** Admin Gate renders cleanly at `1280×800` and `375×812`, zero unauthenticated admin content exposed; `0` errors.

*(All temporary fee dishes, address, and `2027-03-08` menu were deleted cleanly; preview server stopped immediately after QA.)*

---

## 6. Remaining Limitations & Production Rollout Prerequisites

1. **Customer-side `My Tiffin Plan` display of `008` fields** (`extended_days`, `extended_end_date`, `settlement_amount`, `balance_due`): deferred intentionally until live `008` is deployed so `tiffin-api.js` never breaks live `adrbdmqrhqnprvavxpio` (`column does not exist`).
2. **Authenticated interactive admin drawer click-through** (opening a real paused plan inside `admin.html` UI after signing in): backend RPCs verified `20/20` & `17/17` via direct JWT API calls; visual click-through in browser can be performed once signed in as staging admin.
3. **Production rollout (still deferred awaiting owner approval):**
   - Apply `006_admin_dashboard_upgrades.sql` → `008_approved_business_rules_proposal.sql` to live `adrbdmqrhqnprvavxpio` (**never** `007`).
   - Commit & push Phase 2–5 code changes to GitHub and verify Vercel/Render deployments.
   - *(Optional)* Enable Google OAuth on `moms-magic-staging` (`google=false`).

**No online payments added (COD only v1). Do not start Phase 6 until approved.**
