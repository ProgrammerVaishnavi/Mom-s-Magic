# Mom's Magic — Deployment Guide (Vercel Frontend + Render Backend + Supabase)

Architecture:
- **Frontend (Static HTML/CSS/JS):** **Vercel** — publishes **only** `landing-page/` (configured in `vercel.json`)
- **Backend (Node.js/Express API):** **Render** — runs `backend/server.js` (configured in `render.yaml`)
- **Database & Auth:** **Supabase** (Postgres + Auth + Row Level Security — migrations in `supabase/`)
- **Contact Form:** **Web3Forms** (keeps working directly from `index.html`)

---

## Step 1: Set up Supabase (Database & Auth)
Follow [supabase/README.md](supabase/README.md) to:
1. Create a free Supabase project (Mumbai region).
2. Run `001_initial_schema.sql`, `002_rpc_functions.sql`, and `seed.sql` in **SQL Editor**.
3. Copy your public **Project URL** and **publishable (`anon`) key**. *(Never copy `service_role` into frontend or public files.)*

---

## Step 2: Deploy Backend to Render (`backend/`)
1. Push this project to a **private GitHub repository** (confirm `client_secret_*.json` and `.env` are NOT on GitHub!).
2. Go to [https://render.com](https://render.com) → **Sign in with GitHub**.
3. Click **New + → Blueprint** (reads `render.yaml` automatically) **OR** **New + → Web Service**:
   - **Repository:** your private Mom's Magic repo
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
   - **Instance Type:** `Free`
4. Under **Environment Variables**, add:
   - `NODE_ENV` = `production`
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_ANON_KEY` = your Supabase publishable (`anon`) key
   - `ALLOWED_ORIGINS` = `https://your-project.vercel.app,http://localhost:8080` *(update once Vercel gives your exact URL)*
   - `PEXELS_API_KEY` = *(optional — keeps your Pexels key private on Render)*
5. Click **Deploy Web Service**.
6. Once live, open `https://<your-render-service>.onrender.com/health` — confirm it returns `{"status":"ok", ...}`.

> Note: Render Free tier sleeps after ~15 min of inactivity; the first request after sleep can take ~30–60 seconds to wake up.

---

## Step 3: Deploy Frontend to Vercel (`landing-page/`)
1. Go to [https://vercel.com](https://vercel.com) → **Sign in with GitHub**.
2. Click **Add New… → Project** and import your private Mom's Magic repo.
3. Confirm settings (auto-detected from `vercel.json`):
   - **Framework Preset:** `Other`
   - **Build Command:** *(empty / none)*
   - **Output Directory:** `landing-page`
4. Click **Deploy**.
5. Copy your live Vercel URL (e.g., `https://moms-magic.vercel.app`).

---

## Step 4: Connect Vercel, Render, Supabase & Google
1. In **Render → Environment Variables**, update `ALLOWED_ORIGINS` to include your exact Vercel URL (no trailing slash), then redeploy.
2. In `landing-page/assets/js/api-config.js`, set `API_BASE_URL` (production branch) to your Render URL (`https://<your-render-service>.onrender.com`), commit, and push so Vercel redeploys.
3. In **Supabase → Authentication → URL Configuration**, add your Vercel URL (`https://moms-magic.vercel.app/**`) to **Redirect URLs** and set **Site URL** when ready to go live.
4. In **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Web Client ID**, add your Vercel URL under **Authorized JavaScript origins**.
