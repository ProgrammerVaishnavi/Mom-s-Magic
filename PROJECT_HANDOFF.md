# Mom's Magic — Complete Project Handoff & Architecture Guide

> **Last updated:** 2027-01-02 · **FINAL IBM VIRTUAL INTERNSHIP / COLLEGE DEMO STATUS — LIVE:** Production (`adrbdmqrhqnprvavxpio`) & Staging (`cgoyeohykdtbfceiyluc`) both run migrations **`001`–`006` + `008`–`013`** (`007` excluded). Key milestones deployed: Structured Map Addresses (`fe172ff` / `011`), COD + Server-Enforced Demo Manual UPI & Order Tracking (`a87f2b4` / `012`), Admin Dish Catalogue / Camera Photo Upload / Daily Dish Inventory (`e4f3aec` / `013`), Admin Login Gate & Role-Aware Navigation (`af9f8dc`), Dedicated Password Recovery (`741abad` / `reset-password.html`), Zero-Migration Digital Billing & A4 PDF Receipts (`173ef83`), and Low-Stock Alerts + Safe Preview Reset Stock (IST) + Dynamic IST Demo Seed (`supabase/proposals/demo_seed_inventory_and_tiffin.sql`, NOT auto-run on production). See [README.md](README.md) and [progress.md](progress.md).
> **Purpose of this file:** Give any AI assistant or developer a complete, self-contained picture of the entire **Mom's Magic** codebase (frontend, Express backend, Supabase database, RLS, RPCs, Storage, Auth, Admin panel, deployments, business rules, security posture, known issues, and exact next steps) — **without exposing any secrets, passwords, private keys, or OAuth secrets.**

---

## 1. Project Overview

**Mom's Magic** is a homestyle Indian meal ordering and personalised daily tiffin subscription web platform designed for college students, hostel/PG residents, and people living away from home in **Lucknow, India**.

- **Business model (v1):** Individual meal orders + recurring Daily Tiffin subscriptions (`One day`, `Weekly`, `Monthly`) with **Cash on Delivery (COD)**.
- **User types:**
  1. **Customers / Guests:** Browse meals, filter by diet/availability/budget/cuisine/meal style, customise thalis, manage cart & saved addresses, place COD orders, cancel within 10 minutes, build & customise Daily Tiffin plans, pause/skip (before 9:00 PM IST day before), cancel tiffin plans, send contact enquiries/reviews via Web3Forms.
  2. **Kitchen Admin (owner only):** Accesses `admin.html`, gated by database-enforced `public.is_admin()` + Postgres RLS. Manages orders (Kanban + drawer), tiffin subscriptions & pause requests, menu dishes (with real device photo uploads), daily tiffin menus (calendar + 6 sections + draft/publish + live preview), and views real-DB KPIs and 7-day charts.
- **Owner workflow rules (from `AGENTS.md`):**
  - Plain HTML/CSS/vanilla JS on the frontend — **no framework, no bundler**.
  - One phase at a time; ask before deleting files, dropping tables, or modifying live data.
  - Never invent prices, neighbourhoods, policies, or contact details.
  - Non-programmer owner: always give exact click-by-click dashboard steps.
  - Always escape user/DB text (`textContent`), compute prices server-side, enforce RLS on every table, and never expose `service_role` or private credentials in `landing-page/`.

---

## 2. Live Architecture & Deployment Map

| Layer | Technology | Hosting / Live Status | Config File |
|---|---|---|---|
| **Frontend** | Plain HTML5, CSS3, vanilla JavaScript (ES6+), Google Fonts (`Literata` + `Plus Jakarta Sans`) | **Vercel** (static site, output directory `landing-page/` only) — live at `https://mom-s-magic-landing-page.vercel.app` | `vercel.json` |
| **Backend REST API** | Node.js `>=20`, Express `4.21.2`, `@supabase/supabase-js`, `cors`, `helmet`, `express-rate-limit`, `dotenv` | **Render** (Web Service `moms-magic-api`, free tier) — **LIVE** at `https://moms-magic-api.onrender.com` | `render.yaml`, `backend/package.json` |
| **Database, Auth & Storage** | **Supabase** (PostgreSQL + Auth + Row Level Security + PL/pgSQL RPCs + Storage) | **LIVE** at `https://adrbdmqrhqnprvavxpio.supabase.co` | `supabase/migrations/*.sql`, `supabase/seed.sql` |
| **Contact & Review Form** | **Web3Forms** REST API (`POST https://api.web3forms.com/submit`) | Live client-side integration in `landing-page/index.html` | Public access key in `index.html` (value redacted here) |
| **Source Control** | Git (`main` branch) | GitHub (`ProgrammerVaishnavi/Mom-s-Magic`) | `.gitignore` |

> **Important architectural note:** The frontend talks **directly to Supabase** (via `@supabase/supabase-js@2` CDN using only the public URL + publishable `anon` key, protected by Postgres RLS) for Auth, menu reads, orders, addresses, tiffin subscriptions, admin CRUD, and Storage uploads. The **Render Express API** (`backend/server.js`) provides an optional REST layer (`/health`, `/api/menu`, `/api/tiffin/today`, `/api/orders`, `/api/tiffin/subscriptions`, `/api/photos` Pexels proxy) with CORS, Helmet, and rate limiting.

---

## 3. Repository Structure

```text
Mom's Magic/
├── .gitignore                        # Ignores client_secret_*.json, .env*, *.zip, node_modules/
├── .env.example                      # Root env variable name template (no secrets)
├── vercel.json                       # Static outputDirectory: "landing-page" + security/cache headers
├── render.yaml                       # Render Blueprint for backend/ Express API (/health check)
├── DEPLOYMENT.md                     # Click-by-click Vercel + Render + Supabase setup guide
├── AGENTS.md                         # Working & non-negotiable security rules
├── PROMPTS.md                        # Original 10-phase roadmap (Phase 0 – Phase 9)
├── progress.md                       # Chronological phase log
├── PROJECT_HANDOFF.md                # This complete technical reference
├── backend/
│   ├── .env.example                  # Backend env variable names template
│   ├── package.json                  # Express 4.21.2, @supabase/supabase-js 2.49, cors, helmet, rate-limit, dotenv
│   ├── package-lock.json
│   └── server.js                     # Express API (Render Web Service)
├── supabase/
│   ├── README.md                     # Supabase setup guide
│   ├── seed.sql                      # 37 dishes, 30 addons, 4 sample tiffin slots (is_sample_data = true)
│   └── migrations/
│       ├── 001_initial_schema.sql    # 8 tables + triggers + is_admin() + RLS + base grants
│       ├── 002_rpc_functions.sql     # Server-side RPCs (orders, tiffin, pause, cancel)
│       ├── 003_grants.sql            # Explicit least-privilege anon/authenticated grants
│       ├── 004_delivery_and_cancellation.sql  # Lucknow ₹30/free≥₹199, cancel_order (10m), 9 PM IST pause cutoff
│       ├── 005_tiffin_cutoff_guard.sql        # 9 PM IST cutoff on create_tiffin_subscription + email/roti/spice checks + plan_code on cancel
│       └── 006_admin_dashboard_upgrades.sql   # Extra columns + 2 extra daily slots + `menu-images` Storage bucket
└── landing-page/                     # ONLY directory deployed by Vercel
    ├── index.html                    # Landing page (hero video, offerings, Share & Web3Forms Contact/Reviews modals)
    ├── order.html / order.css / order.js      # Full food ordering UI, filters, customiser, cart, addresses, My Orders
    ├── explore.html / explore.css / explore.js # Menu explorer, category pills, Chef's Picks, sidebar filters, synced cart
    ├── tiffin.html / tiffin.css / tiffin.js   # Today's Meal builder, per-slot customisation, summary, My Tiffin Plan
    ├── policy.html                   # Delivery & Cancellation Policy page (linked in all 7 public footers)
    ├── login.html                    # Supabase Auth login, email verification resend, forgot/reset password, Google OAuth
    ├── signup.html                   # Supabase Auth signup (name, email, phone, password) + Google OAuth
    ├── admin.html                    # Owner-only SaaS kitchen admin dashboard (noindex, not linked publicly)
    ├── style.css                     # Shared design tokens, landing page, auth pages, profile menu, modals, history badges
    ├── README.md                     # Google OAuth setup notes
    ├── image-prompts.md              # Image prompt documentation
    └── assets/
        ├── css/
        │   └── admin.css             # Kitchen admin dashboard stylesheet (v4)
        ├── js/
        │   ├── api-config.js         # Public runtime config: API_BASE_URL (Render), SUPABASE_URL, SUPABASE_ANON_KEY
        │   ├── auth.js               # Shared Supabase Auth client, safe next= redirects, navbar profile dropdown
        │   ├── menu-api.js           # Loads dishes, addons, and daily_tiffin_menus (IST) + status card helper
        │   ├── orders-api.js         # Addresses CRUD, place_order RPC, cancel_order RPC, listMyOrders
        │   ├── tiffin-api.js         # create_tiffin_subscription, listMyTiffinPlans, request_tiffin_pause, cancel_tiffin_subscription
        │   ├── admin.js              # Admin dashboard logic (v5 — KPIs, SVG charts, Kanban, Storage uploads, calendar, Admin Sign Up btn)
        │   ├── meal-filter.js        # Shared multi-select Meal Type dropdown & URL query-string filter sync
        │   └── images.js             # Optional Pexels helper with localStorage cache + fallback renderer
        ├── data/
        │   ├── delivery.js           # Lucknow fee, freeAbove, cancel window & 9 PM IST cutoff constants + helpers
        │   ├── dishes.js             # Legacy/fallback 37 placeholder dishes + filter constants
        │   ├── todays-menu.js        # Legacy/fallback Daily Tiffin structure
        │   ├── tiffin-options.js     # Legacy/fallback tiffin option schema
        │   ├── images.js             # Local path map for all 37 dishes, 7 categories, 4 why/story images
        │   └── fallbacks.js          # Legacy unused SVG fallback file
        ├── dishes/                   # 37 compressed local dish photos (.jpg, 1200×800)
        ├── categories/               # 7 compressed category photos (.jpg)
        ├── why/                      # 4 editorial photos (.jpg)
        ├── cover_video.mp4           # Active hero background video for index.html
        └── hero-poster.jpg           # Hero video poster
```

*(Note: legacy unused files still on disk awaiting owner deletion approval: `landing-page/landingpage.zip`, `landing-page/cover_video.mp4`, `landing-page/assets/{masala-dosa,momos,rajma-chawal}.jpg`, `landing-page/assets/placeholder-*.svg`, `landing-page/assets/data/fallbacks.js`, and root screenshots `{daily_tiffin,explor,oder_now}.png`.)*

---

## 4. Frontend Details (Every Page)

All pages share `style.css` design tokens, `Literata` (editorial serif headings) and `Plus Jakarta Sans` (UI sans-serif), responsive from `375px` mobile to wide desktop (`1440px+`), and load `api-config.js` + `@supabase/supabase-js@2` + `auth.js`.

| Page | Purpose & Key Features | LocalStorage Keys Used |
|---|---|---|
| `index.html` | Marketing landing page with looping hero video, offerings, Tiffin Pass spotlight, Share modal, Info/Privacy/Terms/Help modals, and **Contact & Reviews** modal (`#site-contact-form` → Web3Forms, honeypot `botcheck`, optional 1–5 star rating for reviews). | `momsMagicUser` (navbar display cache) |
| `order.html` | Primary ordering page. 7 category circles, filter bar (`Pure Veg`, `Non-Veg`, `Available now only`, `Budget`, multi-select `Meal Type` with cuisine+style groups and URL sync), 37-dish grid, Thali Customiser modal, two-step Cart drawer (tip, dynamic Lucknow delivery fee, saved Supabase addresses, `#checkout-summary-box`), **My Orders** with status badges and 10-min `Cancel order` button. | `momsMagicCart` |
| `explore.html` | Full menu explorer with horizontal category tabs, `Chef's Picks` strip (hidden while filtering), desktop filter sidebar / mobile collapsible panel, sorting, Thali Customiser modal, synced Cart drawer & checkout summary. | `momsMagicCart` |
| `tiffin.html` | "Today's Meal" builder loading today's active menu from Supabase (`Asia/Kolkata`). 4 checkbox slot tabs, independent per-slot customisation (roti type/count, spice, salad, achar, extras, reset), sticky desktop / bottom-sheet mobile summary (`One day`/`Weekly`/`Monthly`, IST start date, Mon–Sun checkboxes, delivery window, optional pause/skip range with 9 PM IST cutoff check, Cash on Delivery note), and **My Tiffin Plan** (view, inline pause/skip, cancel). | None for plans (Supabase only; `momsMagicCart` untouched) |
| `policy.html` | Plain-language **Delivery & Cancellation Policy** (Lucknow service area, ₹30 / free ≥₹199, tiffin delivery included, 10-min order cancel, 9 PM IST pause cutoff, `"Final policy to be confirmed before launch."`). Linked from every public footer. | None |
| `login.html` | Real Supabase Auth login (Email/Password + Google OAuth), unverified-email resend button, Forgot Password + `?reset=1` recovery flow, safe `next=` redirect (`index`, `order`, `explore`, `tiffin`, `admin`). | Managed by Supabase SDK + display cache |
| `signup.html` | Real Supabase Auth signup (`name`, `email`, `phone`, `password`, `confirm`), stores `name`/`phone` in user metadata so DB trigger populates `public.profiles`, Google OAuth, safe `next=` redirect. | Managed by Supabase SDK + display cache |
| `admin.html` | Owner-only kitchen dashboard (`#FAF8F5` cream, white cards, `#A85E4C` terracotta, soft sage green). Gate shows **Admin Sign In**, **Admin Sign Up** (`signup.html?next=admin.html`), and **Back to Store**. Once `public.is_admin()` returns `true`, shows: collapsible sidebar + mobile drawer, top bar search/notifications/profile menu, **Overview** (7 live KPIs, inline SVG Orders bar & Revenue area charts, Recent Orders, Popular Dishes, Today's Availability, Upcoming Tiffin Deliveries), **Orders** (5-column Kanban, drag-and-drop, date/status/payment filters, Order Drawer, Accept/Prepare/Out/Deliver/Reject-with-reason), **Tiffin Plans** (status filters, Pause/Skip Approve/Decline, Detail Drawer), **Menu** (large photo cards, 9 categories, Add/Edit modal with real device JPG/PNG/WebP uploads to Supabase Storage `menu-images`), **Today's Menu** (interactive monthly calendar, 6 sections, meal photo upload, multi-item add/remove, available portions, Draft/Published/Unavailable, live customer preview), and **Settings**. | Managed by Supabase SDK |

**Uploaded Image Priority (Customer Sync):**
- `menu-api.js`, `order.js`, `explore.js`, and `tiffin.js` check admin-uploaded `dish.imagePath` / `slot.imageUrl` **first**, then fall back to local `IMAGES[id]`, and finally to a warm beige first-letter circle (never broken image icons).

---

## 5. Express Backend API (`backend/server.js` — Live on Render)

- **Base URL:** `https://moms-magic-api.onrender.com`
- **Security middleware:** `trust proxy` = `1`, `helmet()`, JSON body limit `100kb`, strict `CORS` allowlist (`ALLOWED_ORIGINS`), rate limiter on `/api/` (`60 req / min / IP`), safe global error handler (no stack traces in production).
- **Per-request Supabase scoping:** Creates a Supabase client with `SUPABASE_ANON_KEY` and forwards the caller's `Authorization: Bearer <jwt>` header so **Postgres RLS still enforces every permission**.

| Method & Route | Purpose | Auth / Notes |
|---|---|---|
| `GET /` | Service banner | Public |
| `GET /health` | Render health check (`status`, `supabaseConfigured`, `pexelsProxyConfigured`, `timeIST`) | Public — **verified HTTP 200 live** |
| `GET /api/menu` | Lists `dishes` + available `addons` from Supabase | Public — **verified HTTP 200 live** (CORS allowed for Vercel) |
| `GET /api/tiffin/today?date=YYYY-MM-DD` | Returns active `daily_tiffin_menus` slots for date (default IST today) | Public — **verified HTTP 200 live** (returns `2026-12-28` Breakfast ₹150) |
| `POST /api/orders` | Forwards payload to `place_order` RPC (server-side pricing) | Public or Bearer JWT |
| `POST /api/tiffin/subscriptions` | Forwards payload to `create_tiffin_subscription` RPC | Public or Bearer JWT |
| `GET /api/photos?query=...&size=medium\|large` | Optional in-memory cached Pexels proxy (keeps `PEXELS_API_KEY` private) | Public — returns `{ url: null }` if key unset |

> **Render Free Tier note:** Sleeps after ~15 min of inactivity; first wake-up request can take ~30–60 seconds.

---

## 6. Database Schema, RLS, RPCs & Storage (Supabase Postgres)

### Tables (`001_initial_schema.sql`, RLS enabled on ALL 8 tables)

1. **`public.profiles`** — extends `auth.users(id)`. Columns: `id`, `name`, `email`, `phone`, `avatar_url`, `role` (`'customer' | 'admin'`, default `'customer'`), timestamps.
   - Trigger `on_auth_user_created` auto-inserts profile on signup.
   - Trigger `trg_profiles_prevent_role_change` blocks non-admins from escalating their own `role`.
   - RLS: select/update own row or admin.
2. **`public.addresses`** — customer delivery addresses (`label`: `'Home' | 'Hostel' | 'PG' | 'Other'`, `recipient_name`, `phone`, `full_address`, `area`, `is_default`).
   - RLS: full CRUD strictly restricted to `auth.uid() = user_id` (admin can select).
3. **`public.dishes`** — menu catalog (`id` text slug, `name`, `description`, `price` int INR, `diet_type` `'veg' | 'nonveg'`, `cuisine`, `meal_type`, `categories text[]`, `available`, `delivery_time`, `featured`, `image_query`, `image_path`, `is_sample_data`).
   - Migration `006` adds optional `prep_time`, `serving_size`.
   - RLS: public SELECT; **admin-only** INSERT/UPDATE/DELETE.
4. **`public.addons`** — server-side pricing source of truth for thali & tiffin customisations (`scope`: `'thali' | 'tiffin'`, `group_name`, `label`, `price`, `available`, `sort_order`).
   - RLS: public SELECT; **admin-only** write.
5. **`public.daily_tiffin_menus`** — daily meal slots (`menu_date`, `slot`, `title`, `partner_label`, `base_price`, `default_roti_count`, `items jsonb`, `delivery_slots jsonb`, `image_key`, `image_query`, `active`, unique `(menu_date, slot)`).
   - Migration `006` adds `description`, `image_url`, `available_portions`, `status` (`'draft' | 'published' | 'unavailable'`) and expands allowed `slot` values to `'breakfast' | 'brunch' | 'lunch' | 'evening-snacks' | 'salads-fruits' | 'dinner'`.
   - RLS: public SELECT active rows; **admin-only** full read/write.
6. **`public.orders`** — COD orders (`order_code`, `user_id`, `idempotency_key` unique, customer/address snapshot, `subtotal`, `tip_amount`, `delivery_fee`, `total_amount`, `payment_method` `'cod'`, `payment_status` `'pending' | 'paid' | 'refunded'`, `order_status` `'pending' | 'confirmed' | 'preparing' | 'out_for_delivery' | 'delivered' | 'cancelled'`, `notes`).
   - Migration `006` adds optional `cancel_reason`.
   - RLS: customers SELECT own only; writes go through `place_order` / `cancel_order` RPCs or admin.
7. **`public.order_items`** — immutable line-item snapshot written by `place_order` (`dish_id`, `dish_name`, `quantity`, `unit_base_price`, `customisations jsonb`, `unit_total_price`, `line_total_price`).
   - RLS: SELECT own order items or admin.
8. **`public.tiffin_subscriptions`** — recurring plans (`plan_code`, `user_id`, `idempotency_key`, customer/address, `delivery_time`, `menu_date`, `plan_type` `'one-day' | 'weekly' | 'monthly'`, `start_date`, `weekdays int[]`, `slots jsonb`, `per_day_price`, `scheduled_days`, `total_price`, `pause_from`, `pause_to`, `pause_status` `'none' | 'requested' | 'approved' | 'rejected'`, `payment_status`, `status` `'pending' | 'active' | 'paused' | 'cancelled' | 'completed'`).
   - RLS: SELECT own only; mutations via RPCs or admin.

### Server-Side RPC Functions (`002`, `004`, `005`)
- `public.is_admin()` — returns `true` only if caller's `public.profiles.role = 'admin'`.
- `public.place_order(p_payload jsonb)` — validates items/availability/quantity (`1–20`), calculates thali add-on pricing from DB, enforces **Lucknow delivery fee (`₹30` under `₹199`, `₹0` at `₹199+`)**, handles `idempotency_key`, inserts order + items atomically.
- `public.cancel_order(p_order_id uuid)` — authenticated owner only; enforces **10-minute window** from `created_at` and `'pending'|'confirmed'` status. *(Verified live on Supabase.)*
- `public.create_tiffin_subscription(p_payload jsonb)` — validates India time (`Asia/Kolkata`) `start_date >= today`, weekdays, slots, customisations, server-calculated per-day & total price, idempotency, and (in `005`) **9:00 PM IST day-before cutoff** on optional `pause_from`.
- `public.request_tiffin_pause(p_subscription_id uuid, p_pause_from date, p_pause_to date)` — authenticated owner only; enforces **9:00 PM IST day-before cutoff** (`"Cutoff passed for this delivery."`).
- `public.cancel_tiffin_subscription(p_subscription_id uuid)` — authenticated owner only; cancels `pending`/`active`/`paused` plan (in `005`, also returns `plan_code`).

### Supabase Storage (`006_admin_dashboard_upgrades.sql`)
- Bucket: **`menu-images`** (public read, `5 MB` max, MIME types `image/jpeg`, `image/png`, `image/webp`).
- Policies: public `SELECT`; **admin-only** (`public.is_admin()`) `INSERT`, `UPDATE`, `DELETE`.

### Seed Data (`supabase/seed.sql`)
- **37 dishes** (31 veg, 6 non-veg) across 9 cuisines (`Punjabi`, `Maharashtrian`, `Rajasthani`, `Bihari`, `South Indian`, `Gujarati`, `Bengali`, `North Indian Home`, `Street Food`), **30 addons**, and **4 sample tiffin slots** (originally seeded `2026-12-27`; live `2026-12-28` menu now has at least `Breakfast` published).

---

## 7. Authentication & Google OAuth Setup

- **Client:** `@supabase/supabase-js@2` (CDN) initialised in `landing-page/assets/js/auth.js` (`persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: true`).
- **Providers enabled live on Supabase:** `email: true`, `google: true` (`phone: false`, `anonymous_users: false`).
- **Callback URI in Google Cloud:** `https://adrbdmqrhqnprvavxpio.supabase.co/auth/v1/callback`.
- **Required Google Cloud → Authorized JavaScript origins:**
  - `https://mom-s-magic-landing-page.vercel.app`
  - `http://localhost:8080`
- **Required Supabase → Authentication → URL Configuration:**
  - **Site URL:** `https://mom-s-magic-landing-page.vercel.app`
  - **Redirect URLs:** `https://mom-s-magic-landing-page.vercel.app/**` AND `http://localhost:8080/**`
- **Promoting an Admin Account (one-time SQL step):**
  ```sql
  update public.profiles
  set role = 'admin'
  where lower(email) = lower('your-admin-email@gmail.com');
  ```
- **Local preview command (important — always serve `landing-page/` as root `/`!):**
  ```bash
  python -m http.server 8080 --directory "landing-page"
  ```
  *(Serving the project root instead of `landing-page/` causes broken relative CSS/JS on `/landing-page#access_token=...`.)*

---

## 8. Business Rules (Placeholders — Confirm Before Launch)

Defined in `landing-page/assets/data/delivery.js` and mirrored in SQL (`004`/`005`):
- **Service area:** `Lucknow` only (no specific neighbourhoods invented yet).
- **Individual order delivery fee:** `₹30` below `₹199`, **Free** at `₹199` or more.
- **Daily Tiffin delivery:** Included in listed tiffin plan price.
- **Individual order cancellation:** Allowed within **10 minutes** of placing it; after 10 minutes shows `"Cancellation window closed."`
- **Daily Tiffin pause/skip cutoff:** Strictly before **9:00 PM IST the day before delivery**; at or after shows `"Cutoff passed for this delivery."`
- **Still open / unconfirmed:** Exact approved Lucknow neighbourhoods, same-day Daily Tiffin order hour cut-off, tiffin cancellation notice/refund policy, business operating hours, final support email & Instagram handle.

---

## 9. Environment Variable Names (NO Values Included)

| Location | Variable Names |
|---|---|
| **Render (`backend/`)** | `NODE_ENV`, `PORT` (Render sets automatically), `ALLOWED_ORIGINS`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `PEXELS_API_KEY` *(optional)* |
| **Frontend (`landing-page/assets/js/api-config.js`)** | `API_BASE_URL` (public), `SUPABASE_URL` (public), `SUPABASE_ANON_KEY` (public publishable key only — **never `service_role`**) |
| **Frontend (`landing-page/index.html`)** | `WEB3FORMS_ACCESS_KEY` (public by design — lock allowed domain in Web3Forms dashboard) |
| **Supabase Dashboard** | Google OAuth `Client ID` & `Client Secret` (configured under **Authentication → Providers → Google**) |
| **Local private files (gitignored)** | `client_secret_*.json` (root), `landing-page/.env.local` *(recommended to move out of `landing-page/`)* |

---

## 10. Current Status & Recent Commit Timeline

| Milestone | Commit(s) | Status |
|---|---|---|
| Phase 0: `.gitignore`, Git init, safety | `8d91dac` | Done |
| Phase 1: `© 2026`, compressed 35 JPGs (`30MB → 5.5MB`), mobile drawer fix | `4ccf1fd` | Done (unused file cleanup awaits approval) |
| Phase 2: Supabase schema, RLS, RPCs, seed | `ec5f512`, `b3bd319` (`003_grants`) | Done & live |
| Vercel + Render setup & live deploy | `982917b`, `a25076c` | **Live** (Vercel + Render verified HTTP 200) |
| All 37 dish photos generated/mapped | `05e9c88` | Done (37/37 verified) |
| Phase 3: Supabase Auth (email, verify, reset, Google) | `397905d` | Done (rotate Google secret + confirm Site URL) |
| Phase 4: Menu & Daily Tiffin loaded from Supabase | `b3bd319` | Done & live |
| Phase 5: Addresses & COD orders (`place_order` RPC) | `6f33407` | Done & live |
| Lucknow delivery, 10m cancel, 9 PM IST cutoff, `policy.html` | `757e1a0` | Done (`004` verified live) |
| Phase 6: Daily Tiffin plans, pause/skip & cancel RPCs | `9e48b67` | Done |
| Phase 7: Kitchen Admin Dashboard (v4 SaaS + Storage uploads + Admin Sign Up btn) | `a719e7d` → `b0249c0` → `0a03b70` | Done & live |
| Phase 8: Security, XSS, link, RLS & 8-page sweep | `e15d3af` | Read-only audit complete |
| Phase 1 Security Hardening (auth, CSP, API limits, `007` isolated, test suite) | `c3bcf36`, `76ea695`, `5889a12` | **Live & verified** (all 7 headers active, `53/53` tests, `0` CSP errors across 8 pages) |
| Phase 2 Database Audit & Hosted Staging (`006` hardened, `admin.js` bucket fix, 6-slot sync, `77/77` staging passed) | *(pending commit)* | **Staging PASSED** (`77/77` hosted, `80/80` staging suite, `53/53` Phase 1; awaits live backup + `006` approval + push approval) |
| Phase 8 Testing, Security Audit & Responsive QA (`009` applied on staging, `7.47 MB` cleaned, `login`/`signup`/header fixes verified) | *(pending commit)* | **COMPLETE ON STAGING** (`12/12` P8, `24/24` `009`, `20/20` `008`, `17/17` P5, `77/77` staging, `53/53` P1, `79/79` P2 live read-only, `9/9` units, `21/21` PGlite) |
| Phase 9 Final Launch Prep (`010` applied on staging, auth-required checkout, `favicon.svg`, `404.html`, `policy.html`, `README`, release docs) | *(pending commit)* | **COMPLETE ON STAGING** (**`17/17`** `010`, **`336/336`** total; live rollout & push await approval) |

---

## 11. Known Pending Items & Security Actions (Guide Next AI Here)

**HIGH PRIORITY (Owner Dashboard Actions):**
1. **Complete manual authenticated tests** (email/password login vs Google independence — including confirming Google Sign-In works after activating CSP/COOP, `login.html?reset=1` reset email, normal-customer `admin.html` denial + role-escalation error, admin cross-tab sign-out lock, and 2-customer RLS isolation). *(Not yet verified.)*
2. **Run SQL migration `006_admin_dashboard_upgrades.sql`** in Supabase SQL Editor if you want live `menu-images` Storage uploads (do NOT run proposed `supabase/proposals/007_rpc_abuse_hardening_proposal.sql` unless reviewed).
3. **Deferred until commercial launch:** Custom SMTP, custom domain, paid always-on hosting, strict nonce CSP, CAPTCHA, admin MFA enforcement, Web3Forms domain lock, and online payments.

**MEDIUM PRIORITY (Testing & Verification):**
7. **Complete authenticated end-to-end tests** (untested by AI because no test credentials were used):
   - Signup → verify email → login → reset password → Google Sign-In on Vercel.
   - Two-customer RLS isolation test (Customer A vs Customer B cannot read/modify each other's orders, addresses, or tiffin plans; neither can call admin writes or escalate `profiles.role`).
   - Place real COD order → verify appears in Admin Kanban → move status → verify updates in customer **My Orders** → test 10-min cancel.
   - Create real Daily Tiffin plan → test inline pause/skip (before/after 9 PM IST) → Approve/Decline in Admin → test cancel.
   - Upload real dish JPG/PNG/WebP photo in Admin → confirm renders on `order.html` / `explore.html`.
8. **Publish full daily menu** (`Breakfast`, `Brunch`, `Lunch`, `Dinner`, etc.) via `admin.html`.

**LOW PRIORITY / PHASE 9 LAUNCH POLISH:**
9. Lock **Web3Forms** allowed domain inside Web3Forms dashboard.
10. Delete approved legacy/unused files (`landing-page/landingpage.zip`, `landing-page/cover_video.mp4`, legacy SVGs/root images, root reference PNGs).
11. Finalise real **Privacy Policy**, **Terms of Service**, custom **404.html**, approved Lucknow neighbourhoods, operating hours, support email & Instagram URL.
12. Fix minor visual polish noted in Phase 8: `login.html` / `signup.html` top nav contrast & `375px` translucent card bleed.
13. Optional future enhancements: kitchen settings DB table, email/WhatsApp order notifications via Render webhook, Razorpay/UPI online payments (replacing COD-only v1), and custom domain setup.
