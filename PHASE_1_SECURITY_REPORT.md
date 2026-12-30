# Mom's Magic — Phase 1 Production Security & Authentication Hardening Report

> **Date:** 2026-12-29 · **Branch:** `main` · **Pushed Commit:** `5889a12` (`a25076c..5889a12`) · **Status:** **READY FOR COLLEGE / PORTFOLIO DEMO** *(code pushed, ALL 7 Vercel security headers live & verified across all 8 pages under active CSP with `0` errors, Render API verified live, `53/53` automated tests passed; only manual authenticated & 2-customer RLS checks remain unverified by AI).* Commercial production items are intentionally deferred below.
> **Zero secret values** are reproduced anywhere in this report.

---

## 1. Readiness Comparison: College Demo vs. Commercial Production

| Category | College / Portfolio Demo | Commercial Production Launch |
|---|---|---|
| Google OAuth secret rotation & old secrets revoked | **Done** (owner confirmed 2026-12-29) | Done |
| Google origins, Supabase Site URL & redirect URLs | **Done** (owner confirmed + live Google login verified) | Review explicit URLs again if custom domain is added |
| Git history & frontend secret hygiene | **Done** (`0` secrets, empty `landing-page/.env.local` removed) | Done |
| Open-redirect & password reset bug fixes (`auth.js`) | **Deployed & verified** on Vercel (`5889a12`) | Done after live reset email test |
| Security headers (`CSP`, `HSTS`, `COOP`) in `vercel.json` | **Live & verified** on all 8 Vercel pages + assets (`0` CSP violations under active policy) | Optionally remove `'unsafe-inline'` via externalized scripts |
| Express API `writeLimiter` (`15/min`), body guard, `no-store` | **Deployed & verified live** on Render (`POST /api/orders []` → `400 "Invalid order payload."`, `no-store`, `corp: cross-origin`) | Consider paid always-on hosting (no cold sleep) |
| Direct Supabase RPC anti-spam (guest checkout preserved) | Acceptable for demo; `007` drafted (unexecuted) | Enable `check_recent_order_limit()` / CAPTCHA / verified-only checkout |
| Email sending (Custom SMTP) | **Deferred** (Supabase built-in mailer OK for small demo) | **Required** (Resend / Brevo / Postmark) |
| Custom domain | **Deferred** (`vercel.app` & `onrender.com` fine for demo) | **Required** before launch |
| Paid hosting (Vercel/Render/Supabase) | **Deferred** (free tiers fine for demo) | **Recommended** for SLA, backups, no Render sleep |
| Admin MFA (TOTP / AAL2) | Optional (read-only status shown in Settings) | **Strongly recommended** before switching to `is_admin_mfa()` |
| Online payments (Razorpay / UPI) | Cash on Delivery v1 | Future phase |

---

## 2. Initial Audit & Completed Fixes

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | **CRITICAL** | Google OAuth Client Secret exposed in earlier screenshot | **Resolved** — owner rotated secret, revoked old secrets, verified live Google login |
| 2 | **HIGH** | Supabase `Site URL` pointed to `localhost:8080/landing-page` | **Resolved** — owner updated Site URL & redirect URLs; live Google login verified |
| 3 | **HIGH** | `auth.js` password reset redirect bug (`login.html` missing from `ALLOWED_RETURN_PAGES`) | **Deployed live** (`5889a12`; live `auth.js` marker verified) |
| 4 | **MEDIUM** | Open-redirect edge cases (`\`, `..`, CRLF, same-origin check) | **Deployed live** (`5889a12`; `16/16` redirect tests passed) |
| 5 | **MEDIUM** | OAuth errors in URL query/hash not displayed on `login.html`/`signup.html` | **Deployed live** (`5889a12`; live `auth.js` marker verified) |
| 6 | **MEDIUM** | `admin.js` lacked live `SIGNED_OUT` / expired-session UI lock | **Deployed live** (`5889a12`; live `admin.js?v=6` verified) |
| 7 | **MEDIUM** | `vercel.json` lacked `CSP`, `HSTS`, and `COOP` | **Resolved & verified live** (owner cleared Vercel Root Directory, set Framework Preset `Other`, Output Directory `landing-page`, and redeployed; all 7 headers + asset `Cache-Control` verified live across all 8 pages with `0` CSP violations) |
| 8 | **MEDIUM** | `backend/server.js` lacked stricter write rate limit, plain-object body guard & `no-store` | **Deployed & verified live** on Render (`POST /api/orders []` → `400`, `no-store`, `cross-origin`) |
| 9 | **LOW** | Empty `landing-page/.env.local` (`0` bytes) inside publish directory | **Removed** (verified `0` bytes & unused; root `.env.local` intact) |
| 10 | **MEDIUM** | Direct Supabase RPC abuse bypassing Express | **Documented & proposed** in unexecuted `supabase/proposals/007_rpc_abuse_hardening_proposal.sql` (isolated outside `supabase/migrations/`!) |

---

## 3. Repeatable Automated Test Suite (`scripts/test-auth-security.js`)

Run anytime safely (zero DB writes, zero secrets printed):
```bash
node scripts/test-auth-security.js          # local unit + config checks
node scripts/test-auth-security.js --live   # adds read-only live Render + Supabase RLS probes
```

**Verified result (2026-12-29): `53 passed, 0 failed`**
- **Syntax (`3/3`):** `auth.js`, `admin.js`, `backend/server.js`
- **Open-redirect & password reset URLs (`16/16`):** allowed `order.html`, `explore.html`, `tiffin.html`, `admin.html`, `login.html?reset=1`; blocked external URLs, `//evil.com`, `javascript:`, `data:`, backslashes, traversal (`..`), CRLF, unknown pages, empty string
- **OAuth error parsing & friendly error mapping (`4/4`):** query error, hash `access_denied`, invalid credentials, rate limit
- **Logout behavior (`2/2`):** clears `momsMagicUser`, preserves `momsMagicCart`
- **Admin/Backend/Vercel security invariants (`15/15`):** `admin.js` `0` non-empty `innerHTML`, `is_admin()` RPC gate, `SIGNED_OUT` lock; `backend` `writeLimiter` (`15/min`), `isPlainObject()`, `no-store`; `vercel.json` `outputDirectory: landing-page`, HSTS, OAuth-safe COOP, CSP compatibility checks; `landing-page/.env.local` absent
- **Live Render API probes (`3/3`):** `/health` `200`, evil CORS origin `403` (`ACAOrigin: null`), empty order `400`
- **Live Supabase anonymous RLS probes (`9/9`):** `profiles`, `addresses`, `orders`, `order_items`, `tiffin_subscriptions` SELECT all `401`; `profiles` role PATCH `401`; `is_admin()` `false`; `dishes` INSERT `401`; both `email` and `google` providers enabled

> Note: `vercel.json` publishes only `landing-page/`, so `scripts/test-auth-security.js` is **never** deployed to Vercel.

---

## 4. Review of Direct Supabase RPC Abuse & Migration `007`

- **Current state:** `place_order` and `create_tiffin_subscription` allow `anon` so guests can check out without logging in. Pricing, quantities, item availability, and IST dates are all validated server-side in Postgres.
- **Risk:** Because browsers can invoke Supabase RPCs directly, an attacker can bypass Express's `writeLimiter` and submit fake guest COD orders or tiffin plans.
- **Review of [007_rpc_abuse_hardening_proposal.sql](supabase/proposals/007_rpc_abuse_hardening_proposal.sql) *(NOT executed; moved to `supabase/proposals/` so auto-migration runners cannot pick it up)*:**
  - `public.is_admin_mfa()` checks `public.is_admin()` AND `auth.jwt() ->> 'aal' = 'aal2'`. **Safe to keep dormant** — do NOT wire into RLS policies until the admin account has enrolled TOTP MFA, or the owner would lock themselves out.
  - `public.check_recent_order_limit()` is properly revoked from `public, anon, authenticated` (only callable from `security definer` RPCs).
  - **Minor note before ever applying `007`:** `idx_tiffin_email_created` is included, so add a matching `check_recent_tiffin_limit()` helper if you also want per-email throttling on `create_tiffin_subscription`.
  - **Recommendation (keeps guest checkout intact):** Keep `anon` allowed for your college demo; for commercial launch, enable CAPTCHA + `check_recent_order_limit()` (e.g., max 5 orders / 10 min per email) inside `place_order` — only revoke `anon` execute if you decide to require login before checkout.

---

## 5. Manual Authenticated Tests Remaining (Click-by-Click)

*(Not executed by AI because they require real verified customer/admin credentials and avoiding test records in production.)*

1. **Email/Password independence vs. Google login:**
   - Sign out, create a test account with Email/Password on `signup.html`, verify the email, log in on `login.html`, confirm profile initials appear, and log out.
   - Sign in separately with **Google** and confirm both methods work independently.
2. **Password Recovery (`login.html?reset=1`):** *(test after pushing `c3bcf36`)*
   - On `login.html` click **Forgot password?**, submit your test email, open the email link → confirm it lands on **`login.html?reset=1`** (NOT `index.html`), set a new 8+ char password, and sign in with it.
3. **Admin Authorisation & Session Expiry:**
   - While signed in as a **normal customer**, open `admin.html` → confirm `"Access denied"` appears and zero admin controls load.
   - In DevTools Console as the normal customer, run:
     `await getSupabaseClient().from("profiles").update({ role: "admin" }).eq("id", (await getSupabaseClient().auth.getUser()).data.user.id)` → confirm error (`"You are not allowed to change account roles."`).
   - Sign in as **admin** on `admin.html`, then sign out from a **second tab** → confirm the first tab immediately locks `#admin-app` and displays `"Session ended"`.
4. **Two-Customer RLS Isolation:**
   - As **Customer A**, save an address and place 1 test order (or view existing).
   - As **Customer B**, open **My Orders** and **My Tiffin Plan** → confirm Customer A's records are completely invisible.
5. **Post-Push & Post-Vercel-Redeploy Live Verification (Completed 2026-12-29):**
   - **Git remote:** `origin/main` confirmed at `5889a12154bcefac2a33600129062e95cbf0d7a7`.
   - **Vercel configuration fix (owner completed):** Framework Preset = `Other`, Root Directory = *(empty / repo root)*, Output Directory = `landing-page`, redeployed.
   - **Vercel live HTTP headers (verified `200` on ALL 8 pages + 3 checked assets):**
     - Pages checked: `/`, `/order.html`, `/explore.html`, `/tiffin.html`, `/policy.html`, `/login.html`, `/signup.html`, `/admin.html` (`Cache-Control: public, max-age=0, must-revalidate`).
     - Assets checked: `/assets/js/auth.js`, `/assets/js/admin.js?v=6`, `/assets/cover_video.mp4` (`Cache-Control: public, max-age=86400, stale-while-revalidate=604800`).
     - Active headers on every response:
       - `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://adrbdmqrhqnprvavxpio.supabase.co https://images.pexels.com; media-src 'self' https://adrbdmqrhqnprvavxpio.supabase.co; connect-src 'self' https://adrbdmqrhqnprvavxpio.supabase.co wss://adrbdmqrhqnprvavxpio.supabase.co https://moms-magic-api.onrender.com https://api.web3forms.com https://api.pexels.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://api.web3forms.com; object-src 'none'; upgrade-insecure-requests`
       - `Strict-Transport-Security`: `max-age=31536000; includeSubDomains`
       - `Cross-Origin-Opener-Policy`: `same-origin-allow-popups`
       - `X-Content-Type-Options`: `nosniff`
       - `X-Frame-Options`: `DENY`
       - `Referrer-Policy`: `strict-origin-when-cross-origin`
       - `Permissions-Policy`: `camera=(), microphone=(), geolocation=()`
     - Repo-only / private paths verified **`404`**: `/landing-page/index.html`, `/vercel.json`, `/backend/server.js`, `/.env.local`, `/client_secret.json`.
   - **Render deploy (`https://moms-magic-api.onrender.com`):** Verified live! `GET /health` → `200` (`supabaseConfigured: true`, `timeIST: "2026-12-29"`; note free tier may cold-start after idle sleep). `POST /api/orders` with `[]` → `400 {"error":"Invalid order payload."}`, `Cache-Control: no-store`, `Cross-Origin-Resource-Policy: cross-origin`, `X-Content-Type-Options: nosniff`.
   - **Live test suite (re-run post-redeploy):** `node scripts/test-auth-security.js --live` → **`53 passed, 0 failed`**.
   - **All-8-page read-only browser verification under active CSP** (`https://mom-s-magic-landing-page.vercel.app`, **`0` JS console errors, `0` CSP violations, `0` broken non-media assets**):
     - `/` (`index.html`): `200`; hero visible, `<video>` streaming (`assets/cover_video.mp4` `206`), `hero-poster.jpg` & editorial dish images `200`, Google Fonts `200`, Contact & Reviews modal opens cleanly.
     - `/order.html`: `200`; live Supabase `dishes`/`addons` `200`, `37` `.dish-card` rendered, category & dish images loaded cleanly.
     - `/explore.html`: `200`; live Supabase `dishes`/`addons` `200`, `4` Chef's Picks + `37` grid cards (`41` `.dish-card` total), images loaded cleanly.
     - `/tiffin.html`: `200`; live Supabase `dishes`/`daily_tiffin_menus` (`2026-12-29`)/`addons` `200`, clean unpublished empty state.
     - `/policy.html`: `200`; heading + all 5 numbered rules + header/footer rendered cleanly.
     - `/login.html`: `200`; Google Sign-In button, Email/Password form, Forgot Password, and `@supabase/supabase-js@2` CDN `200`; `?error=access_denied&error_description=Cancelled` rendered `"Cancelled"` cleanly via UI without JS/CSP error.
     - `/signup.html`: `200`; `"Sign up with Google"` button & 5-field signup form rendered cleanly. *(Pre-existing minor visual note: light top-nav link text on light background at `1280px`, noted in Phase 8.)*
     - `/admin.html`: `200`; `"Admin sign-in required"` gate shown (`Admin Sign In`, `Admin Sign Up`, `Back to Store`); `#admin-app` hidden.
   - **Still pending (MANUAL / NOT YET VERIFIED):** Items 1–4 above (email/password vs Google independence, `login.html?reset=1` email link, normal-customer `admin.html` denial + role-escalation error + cross-tab admin sign-out lock, and 2-customer RLS isolation). Also note Google OAuth popup/redirect sign-in itself was verified prior to CSP activation; re-check once after login as part of item 1.

---

## 6. Deferred Commercial-Launch Items (Out of Scope for Phase 1 Demo)
- Custom SMTP email provider, custom domain, paid always-on hosting, strict nonce-based CSP (removing `'unsafe-inline'`), Cloudflare Turnstile/hCaptcha, Web3Forms domain lock, admin MFA (AAL2) enforcement, and online payments.
