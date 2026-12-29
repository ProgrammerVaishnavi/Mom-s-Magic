# Mom's Magic — Phase 1 Production Security & Authentication Hardening Report

> **Date:** 2026-12-29 · **Branch:** `main` · **Status:** Code-level hardening complete; **NOT yet marked production-complete** until the manual credential rotation and live authentication tests below are verified.
> **Zero secret values** are reproduced anywhere in this report.

---

## 1. Initial Security Audit Summary

| Area | Audit Result |
|---|---|
| Git history & tracked files | **Clean.** `0` secrets, `.env*`, `client_secret_*.json`, `.zip`, `.pem`, or `.key` files tracked or found in `git log --all`. |
| `.gitignore` | **Strong.** Ignores `client_secret_*.json`, `*client_secret*.json`, `.env`, `.env.*`, `*.env`, `*.pem`, `*.key`, `*.zip`, `*.tar.gz`, `node_modules/`. |
| Local private files | Root `client_secret_*.json` (gitignored) & root `.env.local` (`266` bytes, gitignored) sit safely outside `landing-page/`. **`landing-page/.env.local` exists inside the public directory, but is `0` bytes (empty).** Not deleted pending owner approval. |
| Backend npm dependencies (`backend/`) | `npm audit --omit=dev` → **`found 0 vulnerabilities`**. |
| Frontend XSS / DOM sinks | **Clean.** Only 4 non-empty `innerHTML` uses exist across all public & admin files (`index.html:700`, `order.js:1164`, `order.js:1186`, `tiffin.js:387`), all static hardcoded HTML/SVG strings. `admin.js` has **`0` non-empty `innerHTML`** (`24/24` empty clears). |
| Exposed secret from prior chat screenshot | **CRITICAL — MANUAL ACTION REQUIRED.** Google OAuth Client Secret (ending in `BOio`) was previously shown in a user-uploaded Supabase screenshot. Rotation has **not** yet been verified. |

---

## 2. Issues Discovered & Severity

| # | Severity | Issue | Resolution |
|---|---|---|---|
| 1 | **CRITICAL** | Google OAuth Client Secret (ending in `BOio`) was exposed in a prior chat screenshot; two secrets were enabled (`****JGIW` & `****BOio`). | Manual rotation required in Google Cloud + Supabase (exact steps in Section 5). |
| 2 | **HIGH** | Supabase Auth `Site URL` was still set to `http://localhost:8080/landing-page`, causing Google Sign-In on Vercel to return to `localhost:8080/landing-page#access_token=...`. | Manual fix required in Supabase URL Configuration (Section 5). |
| 3 | **HIGH** | **Password Reset Redirect Bug in `auth.js`:** `sendPasswordReset()` called `getAbsoluteRedirectUrl("login.html?reset=1")`, but `"login.html"` was missing from `ALLOWED_RETURN_PAGES`, silently redirecting reset links to `index.html`. | **FIXED** in `landing-page/assets/js/auth.js`. |
| 4 | **MEDIUM** | **Open-redirect edge cases in `getSafeReturnUrl()`:** Did not reject backslashes (`\`), path traversal (`..`), control characters/CRLF, or validate via `new URL()` same-origin check. | **FIXED** in `landing-page/assets/js/auth.js` (`12/12` unit tests passed). |
| 5 | **MEDIUM** | **OAuth redirect errors ignored on `login.html` / `signup.html`:** Error query/hash parameters returned by Google/Supabase were not displayed to the user. | **FIXED** (`getOAuthErrorFromUrl()` + `formatAuthError()` using safe `textContent`). |
| 6 | **MEDIUM** | **Admin UI lacked live session-expiry / cross-tab sign-out guard:** `admin.js` checked `getSession()` / `is_admin()` only on `boot()`. (RLS still blocked API calls, but UI stayed visible.) | **FIXED** in `landing-page/assets/js/admin.js` via `client.auth.onAuthStateChange`. Added read-only MFA assurance level status display in Settings. |
| 7 | **MEDIUM** | **`vercel.json` lacked `Content-Security-Policy`, `Strict-Transport-Security`, and `Cross-Origin-Opener-Policy`.** | **FIXED** in `vercel.json` (tailored to Supabase, Render API, Web3Forms, Google Fonts, `cdn.jsdelivr.net`, blob/data upload previews, Pexels, and hero video). |
| 8 | **MEDIUM** | **`backend/server.js` write routes shared the general `60 req/min` limit** and did not reject non-object bodies or emit `Cache-Control: no-store`. | **FIXED** (`writeLimiter`: `15 req/min/IP`, `isPlainObject()` guard, `no-store`, `crossOriginResourcePolicy: "cross-origin"`). |
| 9 | **MEDIUM** | **Direct Supabase RPC abuse risk:** Browsers can call `place_order` / `create_tiffin_subscription` directly, bypassing Express rate limits. | **PROPOSED** (unexecuted) SQL migration created at `supabase/migrations/007_rpc_abuse_hardening_proposal.sql`. |
| 10 | **LOW** | Empty `landing-page/.env.local` (`0` bytes) sits inside the Vercel publish directory (gitignored). | Awaiting owner approval to delete. |
| 11 | **LOW** | CSP currently retains `'unsafe-inline'` for `script-src` / `style-src` because existing pages contain inline scripts & styles. | Documented as a Known Limitation (Phase 2/later refactor if strict nonce/external scripts desired). |
| 12 | **LOW** | `WEB3FORMS_ACCESS_KEY` is public in `index.html` by design. | Lock allowed domain in Web3Forms dashboard. |

---

## 3. Files Modified & Created

- **Modified:**
  - `landing-page/assets/js/auth.js` — added `"login.html"` to `ALLOWED_RETURN_PAGES`, hardened `getSafeReturnUrl()` & `getAbsoluteRedirectUrl()`, added `formatAuthError()` & `getOAuthErrorFromUrl()`.
  - `landing-page/login.html` — displays OAuth redirect errors and friendly `formatAuthError()` messages via `textContent`.
  - `landing-page/signup.html` — displays OAuth redirect errors and friendly `formatAuthError()` messages via `textContent`.
  - `landing-page/assets/js/admin.js` — immediate UI lock on `SIGNED_OUT` / expired session + read-only MFA (AAL2) status check in Settings.
  - `landing-page/admin.html` — bumped `admin.js?v=6`.
  - `vercel.json` — added `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, and `Content-Security-Policy`.
  - `backend/server.js` — added `writeLimiter` (`15/min/IP`), `isPlainObject()` validation, `Cache-Control: no-store`, explicit Helmet `crossOriginResourcePolicy`.
- **Created (Proposed SQL — NOT executed):**
  - `supabase/migrations/007_rpc_abuse_hardening_proposal.sql` — optional `is_admin_mfa()` (AAL2), email/time indexes, `check_recent_order_limit()` helper, and notes on revoking `anon` execute if guest checkout is disabled.
- **Documentation Updated:**
  - `PHASE_1_SECURITY_REPORT.md` (this file), `progress.md`, `PROJECT_HANDOFF.md`.

---

## 4. Tests Performed & Results

- **Syntax checks:** `node --check` passed on `landing-page/assets/js/auth.js`, `landing-page/assets/js/admin.js`, and `backend/server.js`.
- **JSON validation:** `vercel.json` parsed cleanly with all 7 security headers.
- **Unit tests (`12/12` passed):** `getSafeReturnUrl` allowed `order.html`, `admin.html`, `login.html?reset=1`; blocked `https://evil.com`, `//evil.com`, `javascript:alert(1)`, `\\evil.com`, `/\evil.com`, `index.html/../evil.html`, `evil.html`, CRLF injection, and empty string; verified `formatAuthError()` mapping.
- **Dependency audit:** `backend/` `npm audit --omit=dev` → `0` vulnerabilities.
- **Live Render & Supabase checks (read-only / rejection-only, verified 2026-12-29):**
  - `GET https://moms-magic-api.onrender.com/health` → `200` (`supabaseConfigured: true`, `timeIST: "2026-12-29"`)
  - `GET /api/menu` with attacker origin `https://evil-attacker.example` → **`403`** (`Access-Control-Allow-Origin: null`)
  - `POST /api/orders` empty payload → **`400`** (`"Customer name is required."`)
  - Supabase anonymous `SELECT` on `profiles`, `orders`, `tiffin_subscriptions` → **`401`** (blocked)
  - Supabase anonymous `PATCH profiles { role: "admin" }` → **`401`** (blocked)
  - Supabase anonymous `POST rpc/is_admin` → `200 false`
  - Supabase anonymous `INSERT dishes` → **`401`** (blocked)
  - Supabase anonymous Storage `menu-images` upload probe → **`400 NoSuchBucket`** *(confirms migration `006_admin_dashboard_upgrades.sql` has not yet been run on live Supabase)*
- **Tests requiring manual credentials / dashboard setup (NOT run against live users):**
  - End-to-end Google OAuth callback after Site URL update & secret rotation.
  - Email verification delivery, forgot-password email delivery, and `?reset=1` live completion.
  - Two-customer RLS isolation test (Customer A vs Customer B) with two verified real accounts.
  - Admin MFA (AAL2) enrollment & enforcement.
  - Live `menu-images` Storage upload by authenticated admin (requires migration `006`).

---

## 5. Click-by-Click External Dashboard Checklist

### A. Google Cloud Console (CRITICAL)
1. Open [https://console.cloud.google.com](https://console.cloud.google.com) → project **Mom's Magic** → **Google Auth Platform → Clients → client 1**.
2. Under **Authorized JavaScript origins**, click **+ Add URI** and add:
   - `https://mom-s-magic-landing-page.vercel.app`
   - Keep `http://localhost:8080` *(remove any trailing slash)*.
3. Under **Authorized redirect URIs**, keep `https://adrbdmqrhqnprvavxpio.supabase.co/auth/v1/callback`.
4. Under **Client secrets**, click **+ Add secret** → copy the **new** secret (never paste into chat).
5. Click **Save**. *(After updating Supabase below, come back and **Disable + Delete** both old secrets `****JGIW` and `****BOio`.)*
6. Open **Audience** → ensure **Publishing status** is **In production** (or add your test Gmail accounts under **Test users**).

*Verify:* No warning on client page; only 1 active secret remains.

### B. Supabase Dashboard (CRITICAL)
1. **Providers → Google:** Paste the **new** Google Client Secret from Step A → click **Save**.
2. **Authentication → URL Configuration:**
   - **Site URL:** `https://mom-s-magic-landing-page.vercel.app`
   - **Redirect URLs** (prefer explicit URLs over wildcards):
     - `https://mom-s-magic-landing-page.vercel.app/index.html`
     - `https://mom-s-magic-landing-page.vercel.app/order.html`
     - `https://mom-s-magic-landing-page.vercel.app/explore.html`
     - `https://mom-s-magic-landing-page.vercel.app/tiffin.html`
     - `https://mom-s-magic-landing-page.vercel.app/admin.html`
     - `https://mom-s-magic-landing-page.vercel.app/login.html?reset=1`
     - `http://localhost:8080/index.html`
     - `http://localhost:8080/admin.html`
     - `http://localhost:8080/login.html?reset=1`
   - Click **Save**.
3. **Authentication → Sign In / Providers → Email:** Ensure **Confirm email** is **ON**.
4. **Authentication → Rate Limits:** Keep conservative limits enabled (e.g., default signup/login/OTP/email caps).
5. **Authentication → Emails / SMTP Settings:** Configure a custom SMTP provider (Resend, Brevo, Postmark, etc.) before launch so verification & reset emails aren't capped by Supabase's low built-in limit.
6. **Authentication → Attack Protection (CAPTCHA):** Optionally enable Cloudflare Turnstile or hCaptcha for production signup/reset spam protection.
7. **Authentication → MFA:** Enable **TOTP Authenticator** and enroll your own admin account before ever activating `public.is_admin_mfa()` from migration `007`.
8. **SQL Editor (review before running):** Confirm `005` & `006` are applied; review `007_rpc_abuse_hardening_proposal.sql` before deciding whether to apply it.

*Verify:* Click **Continue with Google** on `https://mom-s-magic-landing-page.vercel.app/login.html` → returns logged in to the Vercel site (never `localhost:8080`).

### C. Vercel Dashboard
1. Open your **Mom's Magic** project → **Settings → General**.
2. Confirm **Output Directory** is `landing-page` and **Framework Preset** is `Other`.
3. Confirm **no** private secrets (`service_role`, `GOOGLE_CLIENT_SECRET`, `PEXELS_API_KEY`) exist in **Settings → Environment Variables**.
4. After pushing commits, verify response headers on `https://mom-s-magic-landing-page.vercel.app` include `Content-Security-Policy` and `Strict-Transport-Security`.

### D. Render Dashboard
1. Open service **`moms-magic-api`** → **Environment**.
2. Confirm `ALLOWED_ORIGINS` is exact (no trailing slashes, no `*`):
   `https://mom-s-magic-landing-page.vercel.app,http://localhost:8080`
3. Confirm **no** `SUPABASE_SERVICE_ROLE_KEY` is set unless a future trusted admin route needs it.
4. Confirm **Auto-Deploy** is enabled on `main` (picks up `backend/server.js` rate-limit hardening once pushed).

### E. GitHub Security Settings
1. Open `ProgrammerVaishnavi/Mom-s-Magic` → **Settings → Code security**.
2. Keep repository **Private** until launch (or enable **Secret scanning** + **Push protection** + **Dependabot alerts** if available on your plan).
3. Review **Settings → Collaborators** to confirm only trusted accounts have access.

---

## 6. Known Limitations
- CSP uses `'unsafe-inline'` for scripts/styles due to inline `<script>` blocks in `index.html`, `login.html`, and `signup.html`. Removing `'unsafe-inline'` requires extracting inline scripts into external `.js` files in a future phase.
- Guest checkout requires `place_order` and `create_tiffin_subscription` to stay callable by `anon`; if bot spam becomes an issue, apply `007` rate limits or require verified login.
- Render Free tier sleeps after ~15 minutes of inactivity (~30–60s cold start).
- Admin MFA (AAL2) is currently informational only (`Settings` tab) so the owner cannot accidentally lock themselves out before enrolling.

---

## 7. Final Phase 1 Readiness Checklist

- [x] Git history & tracked files audited (0 secrets)
- [x] `backend/` npm dependencies audited (`0` vulnerabilities)
- [x] Password reset redirect bug (`login.html?reset=1`) fixed
- [x] Open-redirect hardening (`\`, `..`, CRLF, same-origin `URL`) fixed & unit tested (`12/12`)
- [x] OAuth error display & friendly messages added on `login.html` / `signup.html`
- [x] Admin mid-session logout / expiry lock added in `admin.js`
- [x] CSP, HSTS & COOP headers added in `vercel.json`
- [x] Express write rate limiter, plain-object body guard & `no-store` added
- [x] Proposed DB abuse hardening & MFA helper written (`007_rpc_abuse_hardening_proposal.sql`, unexecuted)
- [ ] **Owner rotates Google OAuth Client Secret** and deletes both old secrets
- [ ] **Owner updates Supabase Site URL & explicit Redirect URLs**
- [ ] **Owner adds Vercel origin to Google Cloud Authorized JavaScript origins**
- [ ] **Owner approves deleting empty `landing-page/.env.local` (0 bytes)**
- [ ] **Owner approves pushing Phase 1 commits to GitHub**
- [ ] **Live end-to-end Auth + Two-Customer RLS isolation test completed**
