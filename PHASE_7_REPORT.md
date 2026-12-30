# Mom's Magic — Phase 7 Report (Admin Dashboard Polish & Phase 6 Checks)

> **Date:** 2026-12-30 · **Staging Target:** `moms-magic-staging` (`cgoyeohykdtbfceiyluc`) · **Live Target:** `adrbdmqrhqnprvavxpio` (**UNTOUCHED**)
> **Staging Status:** **PHASE 7 COMPLETE ON STAGING** (with 2 honestly documented open items: `order.html#my-orders` `418.4px` headless wheel quirk & multi-pause child-table proposal) · **Production Status:** **PENDING OWNER APPROVAL** (`006` & `008` not yet applied on live; Git changes uncommitted)
> **Zero secrets, passwords, tokens, or customer records** appear in this report.

---

## 1. Original Phase 7 Scope (from `PROMPTS.md`)

> *"Build admin.html in the same design, for me only: manage dishes and availability, publish the daily tiffin menu, see orders and plans, and change their status. Protect it with an admin role enforced by Row Level Security. Tell me how to make my account admin."*

*(Admin promotion SQL reminder: wrap `UPDATE public.profiles SET role = 'admin'` with `DISABLE/ENABLE TRIGGER trg_profiles_prevent_role_change;` inside SQL Editor because `auth.uid()` is `NULL` there.)*

---

## 2. Initial Audit & Post-Fix Matrix

| Area | Pre-Fix Status | Post-Fix Status | Evidence / Changes |
|---|---|---|---|
| **A. Overview KPIs & Revenue** | **Partially implemented (BUG)** | **Completed** | Fixed real inaccuracy: `todayRevenue` & 7-day chart previously summed **all non-cancelled orders** as "Revenue"! Now shows **`Collected COD (Today)`** (`payment_status === 'paid'` **only**) + **`Pending: ₹X`** + **`Tiffin collected: ₹Y`** + **`Cancelled: N`**, and **`Collected COD Trend` (Last 7 days paid COD)**. |
| **B. Order Management** | **Partially implemented** | **Completed** | Added `ORDER_TRANSITIONS` map blocking duplicate & invalid status transitions (e.g., reopening `delivered`/`cancelled` orders) in both Kanban drag-and-drop and Order Drawer buttons. |
| **C. Menu Management** | **Completed & verified** | **Completed & verified** | Dish CRUD, meal_type, delivery_time, prep_time, serving_size, categories, availability/sold-out toggle, real JPEG/PNG/WebP Storage uploads (`menu-images`), `5 MB`/MIME validation. |
| **D. Daily Tiffin Menu (6 slots)** | **Partially implemented** | **Completed** | All 6 slots (`breakfast`, `brunch`, `lunch`, `salads-fruits`, `evening-snacks`, `dinner`), approved default IST windows pre-filled & validated, live preview, Save Draft, Publish, and **added missing `Mark Unavailable` button**. Edits do not alter confirmed orders. |
| **E. Tiffin Subscriptions** | **Completed (Phase 5/6)** | **Completed & hardened** | Uses migration `008` RPCs (`approve_tiffin_pause()`, `record_tiffin_delivery_progress()`), displays extensions/settlement/balances/credits, and now **locks the Status dropdown & Save button** on `cancelled`, `completed`, or `settled` plans. |
| **F. Admin Auth & RLS** | **Completed & verified** | **Completed & verified** | `is_admin()` RPC gate, `SIGNED_OUT` cross-tab listener, zero unauthenticated dashboard data exposed (`admin.html` verified at 5 viewports). |

---

## 3. Remaining Phase 6 Checks

### A. Multiple Legitimate Pause Requests for Different Future Dates
- **Schema Limitation Found:** `public.tiffin_subscriptions` currently stores only **one** scalar tuple `(pause_from, pause_to, pause_status, pause_processed_at)`. Therefore, migration `008`'s `request_tiffin_pause()` intentionally blocks a second pause request while one is `requested` or `approved` — **even for completely different future dates** — to prevent silently overwriting the earlier pause range.
- **Proposed Safe Solution (NOT applied — awaits owner approval):** Add a new child table **`public.tiffin_pause_requests`** (`id`, `subscription_id`, `pause_from`, `pause_to`, `status`, `skipped_service_days`, `processed_at`, `created_at`) with an exclusion/overlap guard preventing duplicate requests for the same service day while permitting separate future pauses. No new migration created or executed without approval.

### B. Review of `tiffin-api.js` `select("*")` Usage
- **Audit result:** Zero secrets or internal admin notes exist in `public.tiffin_subscriptions`, **but** `idempotency_key` and `pause_processed_at` are internal bookkeeping columns.
- **Fix applied:** Added `mapCustomerPlan()` in [landing-page/assets/js/tiffin-api.js](landing-page/assets/js/tiffin-api.js) to project only customer-appropriate fields (stripping `idempotency_key` & `pause_processed_at`) while preserving `.select("*")` compatibility with pre-`008` live `adrbdmqrhqnprvavxpio`.

### C. `order.html#my-orders` `58.4px` Horizontal Wheel Shift Investigation
- **Changes applied in [order.css](landing-page/order.css):** Added `min-width: 0` on `.order-container`, `max-width: 100%; overflow-x: clip;` on `.discovery` & `.filters-section`, and `overscroll-behavior-x: contain; max-width: 100%;` on `.categories-row` & `.filters-bar`.
- **Measured QA result (honest):**
  - `admin.html`: **`0px` shift** across ALL 5 viewports (`1280×800`, `1440×900`, `768×1024`, `375×812`, `390×844`) — **PASS**.
  - `tiffin.html#my-plan`: **`0px` shift** (`375×812`, `768×1024`) — **PASS**.
  - `order.html#my-orders`: **`418.4px` scroll width** persists in headless Chromium at `125%` DPI (`-58.4px` at `375px`, `-43.2px` at `390px`), even though a global bounding-box scan of `476` `button, a, img, div` elements outside `.categories-row`/`.filters-bar` found **`0` elements exceeding `360px`**. Zero console errors, zero clipped content, and zero broken controls. **Flagged for Phase 8 DevTools `querySelectorAll('*')` + real-phone verification.**

---

## 4. Files Modified / Created in Phase 7

- **Modified:**
  - [landing-page/admin.html](landing-page/admin.html) — renamed KPI & chart to **`Collected COD (Today)`** (`Pending` subtext), **`Cancelled`**, and **`Collected COD Trend` (Last 7 days paid COD)**.
  - [landing-page/assets/js/admin.js](landing-page/assets/js/admin.js) — paid-COD-only revenue & chart calculations, `ORDER_TRANSITIONS` duplicate/invalid guard, **`Mark Unavailable`** button in Today's Menu, locked status selector on `cancelled`/`completed`/`settled` tiffin plans.
  - [landing-page/assets/js/tiffin-api.js](landing-page/assets/js/tiffin-api.js) — added `mapCustomerPlan()` stripping `idempotency_key` & `pause_processed_at`.
  - [landing-page/order.css](landing-page/order.css) — added `min-width: 0`, `max-width: 100%`, `overflow-x: clip`, and `overscroll-behavior-x: contain` on discovery/filter wrappers.
- **Created:**
  - [PHASE_7_REPORT.md](PHASE_7_REPORT.md) (this report)
- **Updated docs:** [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md), [progress.md](progress.md)
- **Database changes in Phase 7:** **None.** Migrations `001`–`006`, staging `008`, and proposal `007` untouched.

---

## 5. Actual Test Results

| Suite | Target | Result |
|---|---|---|
| JS syntax (`admin.js`, `tiffin-api.js`) | Local | **PASS** (`2/2`) |
| Phase 7 unit & invariant checks (`mapCustomerPlan` field strip, paid-COD-only, `ORDER_TRANSITIONS`, `Mark Unavailable`, settled lock, Phase 3 logout cart keep) | Local Node VM | **PASS** (`3/3`) |
| [scripts/test-staging-phase5.js](scripts/test-staging-phase5.js) | Hosted **`moms-magic-staging`** | **`17 passed, 0 failed`** |
| [scripts/test-staging-008.js](scripts/test-staging-008.js) | Hosted **`moms-magic-staging`** | **`20 passed, 0 failed`** |
| [scripts/test-staging-integration.js](scripts/test-staging-integration.js) `--expect-ref cgoyeohykdtbfceiyluc` | Hosted **`moms-magic-staging`** | **`77 passed, 0 failed`** |
| [scripts/test-phase2-db.js](scripts/test-phase2-db.js) `--live` | Hosted **`moms-magic-staging`** | **`80 passed, 0 failed, 0 pending`** |
| [scripts/test-auth-security.js](scripts/test-auth-security.js) `--live` | Live **`adrbdmqrhqnprvavxpio`** (read-only) | **`53 passed, 0 failed`** |
| **5-Viewport Browser QA (`admin.html`)** | `1280×800`, `1440×900`, `768×1024`, `375×812`, `390×844` | **`5/5 PASS`** (`0` errors, `0` failed requests, `0px` shift) |
| **Responsive Browser QA (`tiffin.html#my-plan`)** | `375×812`, `768×1024` | **`2/2 PASS`** (`0` errors, `0` failed requests, `0px` shift) |
| **Responsive Browser QA (`order.html#my-orders`)** | `375×812`, `390×844` | **Guest prompt & `0` errors PASS; `418.4px` wheel quirk OPEN** |

*(Temporary preview server stopped immediately after QA. All mutating staging tests cleaned up their temporary dishes, menus, and Storage uploads.)*

---

## 6. Remaining Limitations & Production Prerequisites

1. **Multi-pause child table (`public.tiffin_pause_requests`):** Proposed only — awaits owner approval if supporting multiple separate future pauses on one plan.
2. **`order.html#my-orders` `418.4px` headless wheel quirk:** Re-test on a real mobile device and via DevTools `querySelectorAll('*')` in Phase 8.
3. **Interactive authenticated admin UI click-through:** All admin RPCs, transitions, image uploads, and COD settlements are verified via real GoTrue JWT API tests (`17/17`, `20/20`, `77/77`); owner should perform one visual click-through in `admin.html` after signing in.
4. **Production rollout (deferred awaiting approval):** Apply `006` → `008` on live `adrbdmqrhqnprvavxpio` (**never** `007`), commit & push Phase 2–7 changes to GitHub, deploy Vercel/Render.

**No online payments added (COD only v1). Do not start Phase 8 until approved.**
