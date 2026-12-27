# Mom's Magic — Supabase Setup Guide (Click-by-Click)

> **Security rule:** Never paste your **service_role** key or `client_secret_*.json` into `landing-page/`. Only the **Project URL** and **publishable (anon) key** belong in frontend code.

---

## 1. Create a Free Supabase Project
1. Go to [https://supabase.com](https://supabase.com) and click **Start your project** (sign in with GitHub or email).
2. Click **New project**.
3. Choose your organization, then fill in:
   - **Name:** `moms-magic`
   - **Database Password:** click **Generate a password** and save it in a password manager (you do **not** put this in the website files).
   - **Region:** choose the closest Indian region (e.g., **South Asia (Mumbai)**).
   - **Pricing Plan:** **Free**.
4. Click **Create new project** and wait ~1–2 minutes until the dashboard says it is ready.

---

## 2. Run the Database Migrations & Sample Seed Data
1. In the left sidebar, click **SQL Editor**.
2. Click **+ New query**.
3. Open `supabase/migrations/001_initial_schema.sql` from this project, copy **all** text, paste it into the SQL Editor, and click **Run** (confirm `Success. No rows returned`).
4. Click **+ New query**, paste all of `supabase/migrations/002_rpc_functions.sql`, and click **Run**.
5. Click **+ New query**, paste all of `supabase/seed.sql`, and click **Run**.
6. Click **Table Editor** in the left sidebar — confirm you see:
   - `profiles`, `addresses`, `dishes` (37 sample rows), `addons`, `daily_tiffin_menus` (4 sample slot rows), `orders`, `order_items`, `tiffin_subscriptions`.
   - Every table shows the green **RLS enabled** badge.

> **Reminder:** All rows inserted by `seed.sql` are marked `is_sample_data = true`. Replace them with your real menu, prices, and daily tiffin items before launch.

---

## 3. Copy Your Public Project URL & Publishable (anon) Key
1. In the left sidebar, click **Project Settings** (gear icon) → **API** (or **Data API** / **API Keys**).
2. Copy:
   - **Project URL** (looks like `https://xxxxxxxx.supabase.co`)
   - **Publishable / `anon` key** (public key safe for `landing-page/`)
3. **Do NOT copy or expose** the `service_role` / `secret` key anywhere in `landing-page/`.

---

## 4. Make Your Own Account an Admin (after Phase 3 Login)
1. Sign up on Mom's Magic using your own email address.
2. In Supabase → **SQL Editor → + New query**, run (replacing the email):
   ```sql
   update public.profiles
   set role = 'admin'
   where lower(email) = lower('YOUR_EMAIL_HERE');
   ```
3. Confirm it updated `1 row`. Now only your account passes `public.is_admin()` in Postgres RLS.

---

## 5. Auth Redirect URLs (Localhost & Live Render Site)
1. In Supabase → **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:8080` *(update to your Render HTTPS URL in Phase 9)*
   - **Redirect URLs:** add:
     - `http://localhost:8080/**`
     - `http://localhost:8080/index.html`
     - `http://localhost:8080/login.html`
     - *(later)* `https://your-site.onrender.com/**`
2. Click **Save**.

---

## 6. Enable Google Sign-In in Supabase (Phase 3)
1. In Supabase → **Authentication → Providers → Google**, toggle **Enable Sign in with Google**.
2. Paste your Google OAuth **Client ID** and **Client Secret** (from your private `client_secret_*.json` outside the repo).
3. Copy the **Callback URL** shown in Supabase (ends with `/auth/v1/callback`).
4. In **Google Cloud Console → APIs & Services → Credentials → your OAuth 2.0 Web Client ID**:
   - Add that Supabase Callback URL under **Authorized redirect URIs**.
   - Add `http://localhost:8080` (and later your Render HTTPS URL) under **Authorized JavaScript origins**.
5. Save both dashboards.
