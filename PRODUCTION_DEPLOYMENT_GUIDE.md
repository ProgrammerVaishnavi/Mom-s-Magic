# Production Deployment Guide — Mom's Magic

> **Click-by-click instructions for a non-programmer owner.**  
> **Nothing here has been run on production yet.** Follow these steps only when you are ready to go live.

---

## Step 1 — Confirm Live Database Has Zero Unexpected Customer Rows

1. Open **Supabase Dashboard** → select your **LIVE** project (`adrbdmqrhqnprvavxpio`).
2. Click **SQL Editor** → **New query** → paste and **Run**:
   ```sql
   select 'orders' as tbl, count(*) from public.orders
   union all select 'order_items', count(*) from public.order_items
   union all select 'tiffin_subscriptions', count(*) from public.tiffin_subscriptions
   union all select 'addresses', count(*) from public.addresses;
   ```
3. Confirm row counts match what you expect (your private CSV backups are already saved at `C:\Users\krishna\.moms-magic-backups\backup-20261230-103935\`).

---

## Step 2 — Apply Approved SQL Migrations to LIVE (`adrbdmqrhqnprvavxpio`)

Run **one file at a time**, in this exact order, in **PowerShell** (verify hash + copy) → **Supabase Live SQL Editor** → **New query** → **`Ctrl+V`** → **Run**:

1. **Migration `006`** (`A2EECF5FF4B9ABEE7E06AC425D87E8906CDBFBED27259597DEC7706AFAD75207`):
   ```powershell
   $f = "c:\Users\krishna\OneDrive\Desktop\Mom's Magic\supabase\migrations\006_admin_dashboard_upgrades.sql"
   (Get-FileHash $f -Algorithm SHA256).Hash; Get-Content $f -Raw | Set-Clipboard
   ```
2. **Migration `008`** (`74100D73682EDD7EC70788C0B9E261F0ED808875EE54A852CDE4CC2E781A4CD9`):
   ```powershell
   $f = "c:\Users\krishna\OneDrive\Desktop\Mom's Magic\supabase\proposals\008_approved_business_rules_proposal.sql"
   (Get-FileHash $f -Algorithm SHA256).Hash; Get-Content $f -Raw | Set-Clipboard
   ```
3. **Migration `009`** (`29FB6B37D5C5025223DBAC1F99660A888B7C7192F130D53D1A082E7F53F57DF1`):
   ```powershell
   $f = "c:\Users\krishna\OneDrive\Desktop\Mom's Magic\supabase\proposals\009_multi_pause_and_security_hardening_proposal.sql"
   (Get-FileHash $f -Algorithm SHA256).Hash; Get-Content $f -Raw | Set-Clipboard
   ```
4. **Migration `010` *(verified `17/17` on staging `cgoyeohykdtbfceiyluc`)*** (`8346F619381D346DD564874C03C32400DFF4103F74691984F5A609E981A8E66F`):
   ```powershell
   $f = "c:\Users\krishna\OneDrive\Desktop\Mom's Magic\supabase\proposals\010_require_auth_checkout_proposal.sql"
   (Get-FileHash $f -Algorithm SHA256).Hash; Get-Content $f -Raw | Set-Clipboard
   ```
5. **Do NOT run `007_rpc_abuse_hardening_proposal.sql`.**

---

## Step 3 — Commit & Push to GitHub (Only After Approval)

```powershell
cd "c:\Users\krishna\OneDrive\Desktop\Mom's Magic"
git status
git add -A
git commit -m "Release v1.0 (Phases 2-9): DB upgrades, auth-required checkout, favicon, 404, responsive fixes, and 7.47MB asset cleanup"
git push origin main
```

---

## Step 4 — Verify Vercel & Render Auto-Deploy

### Option A — Keep Current Vercel + Render Setup (Recommended, Already Live)
- **Vercel (`mom-s-magic-landing-page.vercel.app`):** Auto-deploys on push to `main`. Verify **Settings → General**: Framework Preset = `Other`, Root Directory = *(blank)*, Output Directory = `landing-page`.
- **Render (`moms-magic-api.onrender.com`):** Auto-deploys `backend/` on push to `main`. Verify **Environment**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ALLOWED_ORIGINS` (`https://mom-s-magic-landing-page.vercel.app`).

### Option B — Alternative Render Static Site (Original `PROMPTS.md` Phase 9 Option)
If you ever prefer hosting the frontend on Render instead of Vercel (free, no web service or DB needed):
1. Push your repo to a **private** GitHub repository.
2. Open **Render Dashboard** → **New +** → **Static Site**.
3. Connect the private GitHub repository → select branch `main`.
4. Leave **Build Command** blank.
5. Set **Publish Directory** to **`landing-page`**.
6. Click **Create Static Site**. Copy the generated `https://<your-site>.onrender.com` URL and update Supabase Auth, Google Cloud, and Web3Forms allowed origins below.

---

## Step 5 — Auth, Google Cloud & Web3Forms Settings

1. **Supabase Live Auth → URL Configuration:**
   - **Site URL:** your live frontend URL (e.g. `https://mom-s-magic-landing-page.vercel.app`).
   - **Redirect URLs:** add `/login.html`, `/login.html?reset=1`, `/signup.html` on that domain.
2. **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID:**
   - **Authorized JavaScript origins:** your live frontend origin (no trailing slash).
   - **Authorized redirect URIs:** `https://adrbdmqrhqnprvavxpio.supabase.co/auth/v1/callback`.
3. **Web3Forms Dashboard:** Lock allowed domain to your live frontend URL so strangers cannot reuse your public form key.
4. **Email delivery note:** Free Supabase default SMTP works for low-volume demos/testing but may rate-limit or land in spam. Add a free-tier custom SMTP provider (Resend/Brevo) before high-volume commercial launch.

---

## Step 6 — Run Post-Deployment Smoke Checks

```powershell
node scripts/test-auth-security.js --live
node scripts/test-phase2-db.js --live
```
- Expect `test-auth-security.js --live` → **`53/53`**
- Expect `test-phase2-db.js --live` → **`80/80`** (confirms live `006` + `menu-images` bucket!)
- Then complete the manual smoke tests in [PRODUCTION_RELEASE_CHECKLIST.md](PRODUCTION_RELEASE_CHECKLIST.md).
