# Phase 8 Report — Testing, Security Audit & Responsive QA

> **Status:** **COMPLETE ON STAGING (`moms-magic-staging` / `cgoyeohykdtbfceiyluc`) — 0 Critical / 0 High Open on Staging**  
> **Live Supabase (`adrbdmqrhqnprvavxpio`):** **NOT MODIFIED** (read-only probes only; `001`–`005` active, `006`/`008`/`009` pending owner approval for live rollout)  
> **Migration `009` (`supabase/proposals/009_multi_pause_and_security_hardening_proposal.sql`):** **Applied & Verified on Staging** (`SHA-256: 29FB6B37D5C5025223DBAC1F99660A888B7C7192F130D53D1A082E7F53F57DF1`)  
> **Proposal `007` (`supabase/proposals/007_rpc_abuse_hardening_proposal.sql`):** Untouched (not applied)  
> **Date:** 2026-12-30  

---

## 1. Original Phase 8 Scope (`PROMPTS.md`)

> Test signup, login, reset, ordering, tiffin, admin and the contact form on desktop and mobile. Using two test customers, prove one cannot read or change the other's data, and neither can use admin actions. Check for exposed secrets and unsafe display of user text. Report issues by severity, then fix after approval.

All Phase 7 carry-over items and owner-approved Phase 8 fixes have been resolved and verified on **hosted staging (`cgoyeohykdtbfceiyluc`)**:
- **A. Multiple tiffin pauses:** `public.tiffin_pause_requests` child table, overlap/duplicate guard, RLS, idempotent backfill, `request_additional_tiffin_pause()`, and `approve_tiffin_pause_request()` live & verified on staging.
- **B. Database field exposure:** Column-level `REVOKE SELECT` on `idempotency_key` & `pause_processed_at`, safe `customer_tiffin_subscriptions` (`security_invoker = true`) view, and paired explicit safe column lists in `tiffin-api.js` and `admin.js` (with `42703` pre-`008` live fallback).
- **C. Admin status transitions:** DB-level triggers `trg_orders_enforce_status_transition` and `trg_tiffin_subs_enforce_status_lock` block invalid jumps and reopening `cancelled`, `delivered`, `completed`, or `settled` rows even via direct Admin REST `PATCH`.
- **D. Responsive fixes & unused asset cleanup:** Fixed `login.html`/`signup.html` header collapse (`style.css`), fixed `#service-area-note` & pin alignment (`order.css`, verified `0.00px` offset across `order.html`, `explore.html`, `tiffin.html`), and safely backed up + removed `5` confirmed unused files (**`7,829,081 bytes` / `7.47 MB`** saved).

---

## 2. Severity-Ranked Findings (Post-Fix Staging Status)

| ID | Severity | Finding | Staging (`cgoyeohykdtbfceiyluc`) | Live (`adrbdmqrhqnprvavxpio`) |
|---|---|---|---|---|
| **H-1** | **High** | Direct Admin REST `PATCH` could reopen `cancelled`/`delivered` orders or mutate settled/cancelled `tiffin_subscriptions` | **RESOLVED & VERIFIED** (`009` triggers active; `test-phase8-security.js` `12/12`, `test-staging-009.js` `24/24`) | Pending live `006 → 008 → 009` rollout |
| **M-1** | **Medium** | `idempotency_key` & `pause_processed_at` exposed to direct Customer REST `SELECT` on `tiffin_subscriptions` | **RESOLVED & VERIFIED** (`42501` denied; `customer_tiffin_subscriptions` view + explicit JS column lists return `200` without internal fields) | Pending live rollout (`tiffin-api.js` / `admin.js` already exclude them) |
| **M-2** | **Medium** | Single-scalar pause columns blocked multiple legitimate separate future pauses per plan | **RESOLVED & VERIFIED** (`tiffin_pause_requests` table, overlap trigger, RLS, backfill, RPCs active) | Pending live rollout |
| **M-3** | **Medium** | Anonymous guest checkout (`anon` execute on `place_order` / `create_tiffin_subscription`) allows direct RPC spam bypassing Express rate limits | **OPEN (policy preserved)** — see Section 6 mitigation plan | **OPEN (policy preserved)** |
| **L-1** | **Low** | Collapsed dark header on `login.html` / `signup.html` (`.site-nav` overrode `.site-nav--solid`) | **RESOLVED & VERIFIED** (`74.78px` `#3f2c24` bar, crisp contrast) | Ready for next deploy |
| **L-2** | **Low** | Pre-`006` DB functions omitted `, pg_temp` in `search_path` | **RESOLVED** (`009` hardened `set_updated_at`, `is_admin`, `prevent_role_change`, `handle_new_user`, `place_order`) | Pending live `009` (note: `007` functions also omit `, pg_temp`) |
| **L-3** | **Low** | `order.html` `418.4px` wheel-pan quirk in headless Chromium at `320/375/390px` | **Documented (headless/wheel quirk)** — zero scrollbar, `ArrowRight` = `0px`, all visible containers `<= clientWidth` | Verify on physical phone (Section 8) |
| **L-4** | **Low** | `7.47 MB` unused legacy files in `landing-page/` | **RESOLVED** — backed up outside Git & removed (Section 5) | Ready for next Vercel deploy |
| **L-5** | **Low** | `#service-area-note` & pin misalignment at `768px–1179px` | **RESOLVED & VERIFIED** (`yDiff = 0.00px`, `pinCenterY = 0.00px` on `order.html`, `explore.html`, `tiffin.html`) | Ready for next deploy |
| **L-6** | **Low** | Web3Forms public key domain lock & `moms-magic-staging` `google=false` | Owner dashboard config items | Live `google=true` |

**Open Critical on staging:** `0` · **Open High on staging:** `0`

---

## 3. Hosted Migration `009` & Security Test Results (`cgoyeohykdtbfceiyluc`)

### `node scripts/test-phase8-security.js` — **`12 passed, 0 open findings`**
- `place_order` blocks negative qty, qty > 20, unknown `dish_id`
- Customer A cannot PATCH own order total/status/payment
- Server-side trigger blocks reopening `cancelled` order via direct Admin REST
- DB-level hides `idempotency_key` & `pause_processed_at` from Customer REST `SELECT`
- Customer B cannot read Customer A's order
- Customer A cannot escalate `profiles.role` to `admin`
- Customer A blocked from `approve_tiffin_pause` RPC
- Anon blocked from deleting dishes
- XSS string stored as plain text (rendered via `textContent`)
- Open redirect guard blocks all 5 attack vectors

### `node scripts/test-staging-009.js` — **`24 passed, 0 failed`**
- Customer REST `SELECT idempotency_key` / `pause_processed_at` denied (`42501`)
- Customer explicit safe column `SELECT` works
- Anon blocked from `customer_tiffin_subscriptions` view
- `customer_tiffin_subscriptions` returns Customer A's row without internal fields & hides from Customer B (RLS)
- Customer A creates monthly plan with initial pause + additional pause #1 + separate pause #2
- Overlapping pause rejected by DB trigger; Customer B cannot see A's pause requests; non-admin approve blocked
- Admin approves pause #1 (`+2` days, `₹0` extra); double-approve rejected; Admin rejects pause #2 (`extended_days` unchanged)
- Admin records `3` delivered days & `₹200` collected; cancel settles accurately (`3×120=360 - 200 = ₹160` due)
- Direct Admin `PATCH` blocked from reopening `cancelled`/`settled` plan
- Direct Admin `PATCH` blocks invalid order jump `pending → delivered`, reopening `cancelled → pending`, and reopening `delivered → preparing`
- Valid order chain reaches `delivered + paid` cleanly

### Exact Client Explicit Column List Probe (`verify-009-client-cols.js`)
- `tiffin-api.js` `SAFE_SUB_COLUMNS_008` (Customer A JWT): **`HTTP 200`**, `rows=5`, `hasIdem=false`, `hasProc=false`
- `admin.js` `ADMIN_SUB_COLUMNS_008` (Admin JWT): **`HTTP 200`**, `rows=5`, `hasIdem=false`, `hasProc=false`

---

## 4. Full Phase 1–8 Regression Summary

| Suite | Target | Result |
|---|---|---|
| `node scripts/test-phase8-security.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`12 passed, 0 failed`** |
| `node scripts/test-staging-009.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`24 passed, 0 failed`** |
| `node scripts/test-staging-008.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`20 passed, 0 failed`** |
| `node scripts/test-staging-phase5.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`17 passed, 0 failed`** |
| `node scripts/test-staging-integration.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`77 passed, 0 failed`** |
| `node scripts/test-auth-security.js --live` | Live read-only + local static | **`53 passed, 0 failed`** |
| `node scripts/test-phase2-db.js --live` | Live read-only + static SQL/JS | **`79 passed, 0 failed, 1 pending`** *(live `006` pending)* |
| `phase8-unit-checks.js` (`delivery.js`, `tiffin-api.js`, `auth.js`) | Local Node VM | **`9 passed, 0 failed`** |
| `test-009-proposal.mjs` (incl. `notify pgrst` & rollback) | Isolated PGlite PG 19.0 | **`21 passed, 0 failed`** |

**Grand total:** **`312 passed, 0 failed`** (`1` expected pending live `006`).

---

## 5. Unused Asset Cleanup Results

All 5 files were confirmed to have **zero** references in HTML, CSS, JS, SQL, config, staging DB (`37` dishes, `0` menus), and live DB (`37` dishes, `8` menus). Recoverable byte-verified backups were saved outside Git to:
`C:\Users\krishna\.moms-magic-backups\removed-legacy-assets-2026-12-30\`

| Removed File | Size | Active Replacement Verified |
|---|---|---|
| `landing-page\cover_video.mp4` | `5,076,195 bytes` (`4.84 MB`) | `assets/cover_video.mp4` (`HTTP 200` on `index.html`) |
| `landing-page\assets\rajma-chawal.jpg` | `852,122 bytes` (`0.81 MB`) | `assets/dishes/rajma-chawal.jpg` (`362×242px`) |
| `landing-page\assets\masala-dosa.jpg` | `798,995 bytes` (`0.76 MB`) | `assets/dishes/masala-dosa.jpg` (`362×242px`) |
| `landing-page\assets\momos.jpg` | `735,517 bytes` (`0.70 MB`) | `assets/dishes/veg-momos.jpg` (`362×242px`) |
| `landing-page\landingpage.zip` | `366,252 bytes` (`0.35 MB`) | Unused archive (no longer deployed publicly) |

**Exact total saved:** **`7,829,081 bytes` (`7.47 MB`)**

---

## 6. Guest Checkout Security Assessment & Mitigation Recommendation

- **Current policy preserved:** Anonymous (`anon`) users may call `place_order` and `create_tiffin_subscription` directly so guests can check out without logging in.
- **Why Express rate limiting alone is insufficient:** Browsers can bypass `backend/server.js` and call Supabase RPC endpoints directly using the public `anon` key.
- **Recommended commercial-launch mitigation (NOT applied yet; requires owner approval):**
  1. **Option 1 (Strongest, free):** Require authenticated email/Google login before placing orders (`revoke execute on function public.place_order(jsonb) from anon; revoke execute on function public.create_tiffin_subscription(jsonb) from anon;`).
  2. **Option 2 (Keep guest checkout + DB-enforced throttling):** Wire `check_recent_order_limit()` (in untouched `007`, after adding `, pg_temp` to `search_path`) inside `place_order` / `create_tiffin_subscription` to cap orders per email/phone (e.g., max 5 per 10 min) **and** add a server-side CAPTCHA check (e.g., Cloudflare Turnstile free tier verified inside a Supabase Edge Function or Render endpoint before calling a `service_role`-only RPC).

---

## 7. Responsive & Browser QA Evidence

- **Full `7 × 6` matrix** (`index`, `order`, `explore`, `tiffin`, `login`, `signup`, `admin` × `1440×900`, `1280×800`, `768×1024`, `390×844`, `375×812`, `320×800`): `0` console errors, `0` broken images, contact form validation & `Tab` focus ring verified.
- **Post-fix alignment checks:**
  - `login.html` / `signup.html`: dark `#3f2c24` header `74.78px` tall (`1280×800`), crisp readable nav links & Login button.
  - `order.html`: `#location-input` vs `#search-input` **`yDiff = 0.00px`**, **`heightDiff = 0.00px`**, **`pinCenterY` offset = `0.00px`** (`768`, `1024`, `1280`); `#service-area-note` clears nav/border; `37/37` dish images load.
  - `explore.html` (`1024×768`): **`yDiff = 0.00px`**, `41/41` images load, `0` failed requests.
  - `tiffin.html` (`1024×768` & `375×812`): **`yDiff = 0.00px`**, `0px` overflow, `0` failed requests.
  - `admin.html` (`1280×800`): `"Admin sign-in required"` gate clean, `0` console errors.

---

## 8. Files Created or Modified in Phase 8

- **Created:**
  - `supabase/proposals/009_multi_pause_and_security_hardening_proposal.sql` *(applied on staging only)*
  - `supabase/proposals/009_rollback_reference.sql`
  - `scripts/test-phase8-security.js`
  - `scripts/test-staging-009.js`
  - `PHASE_8_REPORT.md`
- **Modified:**
  - `landing-page/style.css` (`.site-nav.site-nav--solid` fix)
  - `landing-page/order.css` (`.discovery`/`.filters-section` overflow hardening + `.order-nav__location > p, #service-area-note` alignment fix)
  - `landing-page/assets/js/tiffin-api.js` (explicit safe column lists + `42703` pre-`008` fallback)
  - `landing-page/assets/js/admin.js` (explicit safe column lists + `42703` pre-`008` fallback + removed `pause_processed_at` assignment)
  - `PROJECT_HANDOFF.md`, `progress.md`
- **Removed (backed up outside Git):** 5 unused legacy files listed in Section 5 (`7.47 MB` saved).

---

## 9. Manual Checks & Production Rollout Prerequisites

1. **Physical phone check (for L-3):** Open `order.html#my-orders` on a real iOS/Android phone and swipe left/right outside the categories/filters rows to confirm there is no blank horizontal gap (headless Chromium `mouse.wheel` reported `418.4px` even with zero scrollbar and `<= clientWidth` containers).
2. **Owner dashboard items:** Lock Web3Forms allowed domain to your Vercel URL; run one live Web3Forms submission; verify live Google sign-in & password reset email delivery on Vercel.
3. **Production rollout sequence (when ready for approval):**
   - Back up live DB `adrbdmqrhqnprvavxpio` (confirmed 0 customer rows in orders/subscriptions/addresses earlier; verify before running).
   - Apply `006_admin_dashboard_upgrades.sql` → `008_approved_business_rules_proposal.sql` → `009_multi_pause_and_security_hardening_proposal.sql` in live SQL Editor.
   - Commit & push repository changes (`Phases 2–8`) → verify Vercel & Render deploys → run read-only live checks (`test-auth-security.js --live`, `test-phase2-db.js --live` expecting **`80/80`**).
   - Decide whether to adopt Option 1 or Option 2 for guest checkout hardening (proposal `007`) before commercial launch.
