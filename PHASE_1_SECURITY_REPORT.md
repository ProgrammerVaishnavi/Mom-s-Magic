# Mom's Magic — Phase 1 Production Security & Authentication Hardening Report

> **Date:** 2026-12-29 · **Branch:** `main` · **Status:** **READY FOR COLLEGE / PORTFOLIO DEMO** *(code-level hardening + manual OAuth rotation complete; pending push to deploy CSP/API/auth-bug fixes + optional manual 2-customer & password-reset checks).* Commercial production items are intentionally deferred below.
> **Zero secret values** are reproduced anywhere in this report.

---

## 1. Readiness Comparison: College Demo vs. Commercial Production

| Category | College / Portfolio Demo | Commercial Production Launch |
|---|---|---|
| Google OAuth secret rotation & old secrets revoked | **Done** (owner confirmed 2026-12-29) | Done |
| Google origins, Supabase Site URL & redirect URLs | **Done** (owner confirmed + live Google login verified) | Review explicit URLs again if custom domain is added |
| Git history & frontend secret hygiene | **Done** (`0` secrets, empty `landing-page/.env.local` removed) | Done |
| Open-redirect & password reset bug fixes (`auth.js`) | **Done locally** — push to deploy to Vercel | Done after push + live reset check |
| Security headers (`CSP`, `HSTS`, `COOP`) in `vercel.json` | **Done locally** — push to deploy | Optionally remove `'unsafe-inline'` via externalized scripts |
| Express API `writeLimiter` (`15/min`), body guard, `no-store` | **Done locally** — push to deploy on Render | Consider paid always-on hosting (no cold sleep) |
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
| 3 | **HIGH** | `auth.js` password reset redirect bug (`login.html` missing from `ALLOWED_RETURN_PAGES`) | **Fixed locally** (`login.html?reset=1` verified) |
| 4 | **MEDIUM** | Open-redirect edge cases (`\`, `..`, CRLF, same-origin check) | **Fixed locally** (`16/16` redirect tests passed) |
| 5 | **MEDIUM** | OAuth errors in URL query/hash not displayed on `login.html`/`signup.html` | **Fixed locally** (`getOAuthErrorFromUrl()` + `formatAuthError()` via `textContent`) |
| 6 | **MEDIUM** | `admin.js` lacked live `SIGNED_OUT` / expired-session UI lock | **Fixed locally** (`onAuthStateChange` locks `#admin-app` immediately) |
| 7 | **MEDIUM** | `vercel.json` lacked `CSP`, `HSTS`, and `COOP` | **Fixed locally** (tested against Supabase HTTPS/WSS, Render, Web3Forms, Fonts, `blob:`/`data:` uploads, `'self'` video) |
| 8 | **MEDIUM** | `backend/server.js` lacked stricter write rate limit, plain-object body guard & `no-store` | **Fixed locally** (`writeLimiter`: `15/min/IP`) |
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
5. **Post-Push Deployment Checks (after approving push):**
   - Confirm Vercel serves `Content-Security-Policy`, `Strict-Transport-Security`, and `Cross-Origin-Opener-Policy` headers on `https://mom-s-magic-landing-page.vercel.app`.
   - Open `index.html` (confirm hero video plays), `order.html` (confirm all 37 dish photos load), `login.html` (confirm Google Sign-In still works), and `admin.html` (confirm no CSP console errors).
   - Confirm Render (`https://moms-magic-api.onrender.com/health`) auto-deploys cleanly with `200 OK`.

---

## 6. Deferred Commercial-Launch Items (Out of Scope for Phase 1 Demo)
- Custom SMTP email provider, custom domain, paid always-on hosting, strict nonce-based CSP (removing `'unsafe-inline'`), Cloudflare Turnstile/hCaptcha, Web3Forms domain lock, admin MFA (AAL2) enforcement, and online payments.
