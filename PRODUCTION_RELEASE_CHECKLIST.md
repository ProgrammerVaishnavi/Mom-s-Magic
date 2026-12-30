# Production Release Checklist — Mom's Magic

> **Status:** Prepared for owner review — **DO NOT execute until approved.**  
> **Live Supabase:** `adrbdmqrhqnprvavxpio` (currently `001`–`005` only)  
> **Staging Supabase:** `cgoyeohykdtbfceiyluc` (`001`–`006` + `008` + `009` + `010` verified — **`336/336`**)  
> **Proposal `007`:** **DO NOT APPLY** (`supabase/proposals/007_rpc_abuse_hardening_proposal.sql`)  
> **Last updated:** 2026-12-30  

---

## 1. Pre-Release Backup Check (Private Folder Outside Git)

Folder verified: `C:\Users\krishna\.moms-magic-backups\`
- `backup-20261230-103935\`:
  - `addons_rows.csv` (`3,806 bytes`)
  - `daily_tiffin_menus_rows.csv` (`3,010 bytes`)
  - `dishes_rows.csv` (`10,568 bytes`)
  - `profiles_rows.csv` (`1,127 bytes`)
  - `Supabase Snippet Untitled query.csv` (`3,010 bytes`)
  - `Supabase Snippet Untitled query (1).csv` (`200,497 bytes`)
  - `Supabase Snippet Untitled query (2).csv` (`86,169 bytes`)
- `removed-legacy-assets-2026-12-30\`: byte-verified copies of the 5 removed legacy files (`7.47 MB`).
- **Known limitation (honest):** `moms-magic-live-snapshot.json` is `3 bytes` (empty UTF-8 BOM from earlier clipboard attempt). CSV exports do **not** back up Auth password hashes or Storage binaries. Before live migrations, verify `orders`, `order_items`, `tiffin_subscriptions`, and `addresses` row counts are still `0` (or re-export if any live rows exist).

---

## 2. Live Supabase Migration Order & SHA-256 Verification

Verify each file hash in PowerShell before pasting into **LIVE** SQL Editor (`adrbdmqrhqnprvavxpio`). **Run in exact order:**

| Step | File | SHA-256 | Rollback File | Status on Live |
|---|---|---|---|---|
| 1 | `supabase/migrations/006_admin_dashboard_upgrades.sql` | `A2EECF5FF4B9ABEE7E06AC425D87E8906CDBFBED27259597DEC7706AFAD75207` | `supabase/proposals/006_rollback_reference.sql` | Pending approval |
| 2 | `supabase/proposals/008_approved_business_rules_proposal.sql` | `74100D73682EDD7EC70788C0B9E261F0ED808875EE54A852CDE4CC2E781A4CD9` | `supabase/proposals/008_rollback_reference.sql` | Pending approval |
| 3 | `supabase/proposals/009_multi_pause_and_security_hardening_proposal.sql` | `29FB6B37D5C5025223DBAC1F99660A888B7C7192F130D53D1A082E7F53F57DF1` | `supabase/proposals/009_rollback_reference.sql` | Pending approval |
| 4 *(optional)* | `supabase/proposals/010_require_auth_checkout_proposal.sql` | `8346F619381D346DD564874C03C32400DFF4103F74691984F5A609E981A8E66F` | `supabase/proposals/010_rollback_reference.sql` | Pending approval *(enforces login-required checkout at DB level)* |

- [ ] Confirmed `001`–`005` already applied on `adrbdmqrhqnprvavxpio`
- [ ] Confirmed **`007`** is NOT executed
- [ ] Each migration returned `Success. No rows returned` in SQL Editor

---

## 3. Git & Secret Hygiene Checklist

- [x] `.gitignore` excludes `client_secret_*.json`, `.env*`, `*.zip`, `moms-magic-backups/`, `.moms-magic-backups/`, `*.dump`
- [x] `git ls-files` contains zero secrets, zero backups, zero private keys (only `.env.example` templates)
- [x] `landing-page/` contains zero `service_role` keys (only public URL + publishable `anon` key)
- [ ] Owner reviews `git status` and approves single release commit + push to `main`

Suggested release commit message:
```text
Release v1.0 (Phases 2-9): DB upgrades (006/008/009), auth-required checkout, favicon, 404, responsive fixes, and 7.47MB asset cleanup
```

---

## 4. Hosting Configuration Checklist

### Vercel (Current Live Frontend)
- [x] Framework Preset: `Other`
- [x] Root Directory: *(blank / repo root)*
- [x] Output Directory: `landing-page` (via `vercel.json`)
- [x] Security headers active (`CSP`, `HSTS`, `COOP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`)
- [ ] Confirm custom `404.html` serves cleanly on unknown URLs after deploy

### Render Web Service (`moms-magic-api` — Optional REST Layer)
- [x] Root Directory: `backend`
- [x] Build Command: `npm install`
- [x] Start Command: `npm start`
- [x] Health Check Path: `/health`
- [ ] Verify env vars set on Render: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ALLOWED_ORIGINS` (matching live Vercel URL), optional `PEXELS_API_KEY`
- [ ] Confirm `POST /api/orders` & `POST /api/tiffin/subscriptions` return `401` without Bearer JWT after redeploy

---

## 5. Authentication & Email Checklist

- **Live Supabase (`adrbdmqrhqnprvavxpio`):** `email` + `google` providers **ENABLED** (previously verified live).
- **Staging Supabase (`cgoyeohykdtbfceiyluc`):** `email` enabled; `google=false` (staging Google OAuth not tested end-to-end).
- [ ] Verify Supabase **Site URL** matches your live HTTPS URL
- [ ] Verify Supabase **Redirect URLs** include live `login.html`, `login.html?reset=1`, and `signup.html`
- [ ] Verify Google Cloud **Authorized JavaScript origins** & **Authorized redirect URIs** match live URL + Supabase callback URL
- [ ] **Known free-tier limitation:** Supabase default SMTP has strict hourly email limits and may land in spam; custom SMTP (e.g., Resend/Brevo) is deferred until commercial launch.

---

## 6. Post-Deployment Smoke Test Checklist

- [ ] `node scripts/test-auth-security.js --live` → **`53/53`**
- [ ] `node scripts/test-phase2-db.js --live` → **`80/80`** (after live `006`!)
- [ ] Live Render `/health` → `HTTP 200`; unauthenticated `POST /api/orders` → `HTTP 401`
- [ ] Live `index.html`: hero video plays, dish images load, Web3Forms contact form sends 1 real test email (and domain is locked in Web3Forms dashboard)
- [ ] Live `order.html`, `explore.html`, `tiffin.html`: unauthenticated cart works; clicking checkout redirects to `login.html?next=...` with cart preserved
- [ ] Live `404.html`: visiting `/does-not-exist` shows branded Mom's Magic 404 page
- [ ] Live `favicon.svg`: browser tab shows `"M"` icon with zero `/favicon.ico` 404
- [ ] Physical phone check on `order.html#my-orders` (swipe outside horizontal scrollers — confirm no blank right strip)
- [ ] Live Google sign-in + email login + logout + password reset email tested by owner
- [ ] Admin sign-in on `admin.html` loads KPIs, dishes, Storage upload, and daily menu publish cleanly

---

## 7. Rollback Triggers & Recovery Order

**Trigger rollback immediately if:** `500`/database errors block menu reads, login breaks, admin cannot load dashboard, or checkout throws unexpected `42501`/`42703` errors.

1. **Frontend/API rollback (fastest):** Revert to previous deployment in **Vercel Deployments** (Instant Rollback) and **Render Deploys** (Manual Deploy of previous commit).
2. **Database rollback (reverse order only):**
   - If `010` applied → run `supabase/proposals/010_rollback_reference.sql`
   - If `009` applied → run `supabase/proposals/009_rollback_reference.sql`
   - If `008` applied → run `supabase/proposals/008_rollback_reference.sql`
   - If `006` applied → run `supabase/proposals/006_rollback_reference.sql`
3. Re-run `node scripts/test-auth-security.js --live` and verify live storefront loads cleanly.
