# Phase 9 Report — Final Launch Preparation

> **Status:** **COMPLETE ON STAGING (`cgoyeohykdtbfceiyluc`) — READY FOR PRODUCTION ROLLOUT APPROVAL**  
> **Live Supabase (`adrbdmqrhqnprvavxpio`):** **NOT MODIFIED** (`001`–`005` active; `006 → 008 → 009 → 010` pending owner approval)  
> **Staging Supabase (`cgoyeohykdtbfceiyluc`):** **`006`, `008`, `009`, and `010` ALL APPLIED & VERIFIED**  
> **Proposal `007`:** Untouched  
> **Date:** 2026-12-30  

---

## 1. Original Phase 9 Scope (`PROMPTS.md`)

> Guide me step by step to deploy as a Render Static Site from a private GitHub repository, with landing-page/ as the publish directory and no build step. Do not create a Render web service or database. Set the live URL in Supabase Auth and Google Cloud, set up email sending for verification and reset mails, update the privacy and terms text, add a 404 page, and give me a go-live checklist and rollback steps.

Extended with the owner's final Phase 9 requirements:
- **Final auth-required checkout policy** (browse/explore/add-to-cart public; login required for placing orders, starting tiffin plans, and viewing private orders/plans; cart preserved across login redirect; server/API/RPC enforcement).
- **Final polish** (favicon across all pages, branded `404.html`, `admin.html` meta description, updated `policy.html`).
- **Complete release documentation** (`README.md`, `PRODUCTION_RELEASE_CHECKLIST.md`, `PRODUCTION_DEPLOYMENT_GUIDE.md`).

---

## 2. Three-Bucket Status Separation (Honest Snapshot)

### A. Completed Development (Local Repo — Uncommitted, Pending Approval)
- Auth-required checkout enforced in `orders-api.js`, `tiffin-api.js`, `order.js`, `explore.js`, `tiffin.js`, and `backend/server.js` (`requireAuthenticatedRequest()` returning `HTTP 401` on missing/invalid Bearer JWT).
- Cart preserved in `localStorage` (`momsMagicCart`) across `login.html?next=order.html|explore.html` redirects.
- Proposed migration **`010_require_auth_checkout_proposal.sql`** (`SHA-256: 8346F619381D346DD564874C03C32400DFF4103F74691984F5A609E981A8E66F`, **applied & verified on staging**) + **`010_rollback_reference.sql`** (revokes `anon` execute on `place_order` / `create_tiffin_subscription` + defense-in-depth `BEFORE INSERT` triggers supporting both `request.jwt.claim.role` and `request.jwt.claims` JSON; zero duplication of `004`/`008` logic; does NOT touch `007`).
- Added branded SVG favicon (`landing-page/assets/favicon.svg`) linked on all 9 HTML pages, added `landing-page/404.html`, added `<meta name="description">` to `admin.html`, updated `policy.html` (pre-prep cancel rule + Section 4 login-required checkout).
- Created `README.md`, `PRODUCTION_RELEASE_CHECKLIST.md`, and `PRODUCTION_DEPLOYMENT_GUIDE.md` (covering both existing Vercel+Render and original Render Static Site option).

### B. Verified Staging & Isolated Test Results
| Suite | Target | Result |
|---|---|---|
| `node scripts/test-staging-010.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`17 passed, 0 failed`** |
| `node scripts/test-phase8-security.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`12 passed, 0 open findings`** |
| `node scripts/test-staging-009.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`24 passed, 0 failed`** |
| `node scripts/test-staging-008.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`20 passed, 0 failed`** |
| `node scripts/test-staging-phase5.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`17 passed, 0 failed`** |
| `node scripts/test-staging-integration.js` | Hosted staging `cgoyeohykdtbfceiyluc` | **`77 passed, 0 failed`** |
| `node scripts/test-auth-security.js --live` | Live read-only + local static | **`53 passed, 0 failed`** |
| `node scripts/test-phase2-db.js --live` | Live read-only + static SQL/JS | **`79 passed, 0 failed, 1 pending`** *(live `006` pending)* |
| `phase8-unit-checks.js` (`delivery.js`, `tiffin-api.js`, `auth.js`) | Local Node VM | **`9 passed, 0 failed`** |
| `test-010-proposal.mjs` (incl. `anon` block, trigger bypass test, rollback) | Isolated PGlite PG 19.0 | **`7 passed, 0 failed`** |
| `test-009-proposal.mjs` (incl. `notify pgrst` & rollback) | Isolated PGlite PG 19.0 | **`21 passed, 0 failed`** |

**Grand total verified:** **`336 passed, 0 failed`** (`1` expected pending live `006`).

*(Browser QA verification — completed on `http://127.0.0.1:8089` → staging `cgoyeohykdtbfceiyluc`:)*
- **`/404.html` (`1280×800`, `375×812`):** HTTP `200`, Mom's Magic branding & CTAs clean, `0px` overflow, `0` console errors.
- **`/assets/favicon.svg`:** HTTP `200` (no 404); linked on `explore.html`, `tiffin.html`, and all other HTML pages.
- **`/policy.html` (`1280×800`, `375×812`):** HTTP `200`, pre-prep cancel rule + Section 4 login-required checkout clean, `0px` overflow, `0` console errors *(duplicate `4.` heading caught & renumbered to `5.`/`6.`)*.
- **Unauthenticated cart + login redirect (`/order.html`):** Added dish (`2 → 3`), clicked `Login to Proceed`, redirected to `login.html?next=order.html`; returning confirmed cart persisted (`3` items, `₹280`).

### C. Pending Production Rollout (Requires Explicit Owner Approval)
1. **Apply live migrations on `adrbdmqrhqnprvavxpio`** in exact order: `006 → 008 → 009 → 010` (SHA-256 hashes in `PRODUCTION_RELEASE_CHECKLIST.md`; do NOT apply `007`).
2. **Commit & push to GitHub `main`** and confirm Vercel + Render auto-deploy cleanly.
3. **Live smoke tests & dashboard items:** Web3Forms origin lock + 1 real test submission, live Google OAuth login & password reset email delivery, physical phone swipe check on `order.html#my-orders`, final Privacy/Terms/support email/Instagram URL confirmation.

---

## 3. Remaining Honest Limitations

- **`moms-magic-live-snapshot.json`:** Still `3 bytes` (empty UTF-8 BOM). Partial backups exist as 7 valid CSV exports in `C:\Users\krishna\.moms-magic-backups\backup-20261230-103935\`. CSV exports do not cover Auth password hashes or Storage binaries.
- **DB-level auth checkout (`010`):** **RESOLVED & VERIFIED on staging (`17/17`)** — pending live rollout to `adrbdmqrhqnprvavxpio` only.
- **Staging Google OAuth:** Disabled on `moms-magic-staging` (`google=false`); live `adrbdmqrhqnprvavxpio` has `google=true`.
- **Physical phone check (`L-3`):** Headless Chromium `mouse.wheel` shifted `order.html` to `418.4px` at `320/375/390px` despite `0` scrollbar and all visible containers `<= clientWidth`. Verify on a physical iOS/Android device by opening `order.html#my-orders` and swiping left/right outside the category/filter rows.
- **Direct root credentials on disk:** `client_secret_5009906061-*.json` and `.env.local` exist in the project root (safely gitignored, zero history leaks). Move/back up outside OneDrive if desired.

---

## 4. Files Created or Modified in Phase 9

### Created
- `landing-page/assets/favicon.svg`
- `landing-page/404.html`
- `supabase/proposals/010_require_auth_checkout_proposal.sql` *(proposed only, NOT applied)*
- `supabase/proposals/010_rollback_reference.sql`
- `README.md`
- `PRODUCTION_RELEASE_CHECKLIST.md`
- `PRODUCTION_DEPLOYMENT_GUIDE.md`
- `PHASE_9_REPORT.md`

### Modified
- `backend/server.js` *(added `requireAuthenticatedRequest()` on `POST /api/orders` & `POST /api/tiffin/subscriptions`)*
- `landing-page/assets/js/orders-api.js` *(auth check in `placeOrder()`)*
- `landing-page/assets/js/tiffin-api.js` *(auth check in `createTiffinSubscription()`)*
- `landing-page/order.js` *(redirect unauthenticated submit to `login.html?next=order.html` keeping cart)*
- `landing-page/explore.js` *(redirect unauthenticated checkout & submit to `login.html?next=explore.html` keeping cart)*
- `landing-page/tiffin.js` *(redirect unauthenticated confirm to `login.html?next=tiffin.html`)*
- `landing-page/policy.html` *(pre-prep cancel rule + Section 4 login-required checkout + favicon)*
- `landing-page/index.html`, `order.html`, `explore.html`, `tiffin.html`, `login.html`, `signup.html`, `admin.html` *(added `assets/favicon.svg`; added `meta description` to `admin.html`)*
- `PROJECT_HANDOFF.md`, `progress.md`
