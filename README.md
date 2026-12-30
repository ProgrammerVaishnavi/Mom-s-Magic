# Mom's Magic

Homestyle Indian meal ordering and Daily Tiffin subscription web application built for students and hostel/PG residents in **Lucknow, India**.

> **Current Status (2026-12-30):** **Release v1.0 is LIVE** (`8f7d16ff9f9fe66994321f18a4ea70e8984f2b6d`). Live Supabase (`adrbdmqrhqnprvavxpio`) runs `001`–`006` + `008` + `009` + `010` (`007` excluded).  
> **Live Frontend:** https://mom-s-magic-landing-page.vercel.app · **Live API:** https://moms-magic-api.onrender.com/health

---

## Features

- **Landing Page (`index.html`):** Full-bleed hero video, offerings overview, Tiffin Pass spotlight, Share modal, Info/Privacy/Terms/Help modals, and Web3Forms Contact & Reviews form.
- **Food Ordering (`order.html` & `explore.html`):** 7 categories, `Pure Veg` / `Non-Veg` / `Available now only` / `Budget` / multi-select `Meal Type` filters with URL sync, Thali Customiser, synced Cart Drawer, saved Supabase addresses, and **My Orders** history with 10-minute pre-prep cancellation.
- **Daily Tiffin (`tiffin.html`):** Live `Asia/Kolkata` menu across 6 meal slots (`Breakfast`, `Brunch`, `Lunch`, `Salads & Fruits`, `Evening Snacks`, `Dinner`), per-slot customisation, `One day` / `Weekly` / `Monthly` plans, 2-hour same-day cutoff, pause/skip requests (9:00 PM IST day-before cutoff), approved end-date extensions (`₹0` extra), and COD settlement visibility.
- **Authentication (`login.html` & `signup.html`):** Supabase Auth (email/password, email verification resend, password reset `?reset=1`, Google OAuth), `Remember Me` storage adapter, safe `next=` redirects, and cart-preserving checkout login gate.
- **Kitchen Admin Dashboard (`admin.html`):** Protected by database-enforced `public.is_admin()` + Postgres RLS. Paid-COD-only Overview KPIs, 7-day trend chart, Order Kanban & transition guards, Dish/Add-on CRUD with `menu-images` Storage uploads, Daily Menu calendar & Draft/Publish/Mark Unavailable controls, and Tiffin pause approval + delivery/COD progress tracking.
- **Policy & Error Pages (`policy.html`, `404.html`):** Plain-language Delivery & Cancellation Policy and branded 404 fallback.

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | Plain HTML5, CSS3, vanilla JavaScript (ES6+), Google Fonts (`Literata`, `Plus Jakarta Sans`) — no framework, no bundler |
| **Frontend Hosting** | Vercel static site (`vercel.json`, output directory `landing-page/` only) — *alternative Render Static Site guide in `PRODUCTION_DEPLOYMENT_GUIDE.md`* |
| **Backend API** | Node.js `>=20`, Express `4.21.2`, `@supabase/supabase-js`, `cors`, `helmet`, `express-rate-limit` (`backend/server.js`, `render.yaml`) |
| **Database, Auth & Storage** | Supabase (PostgreSQL, Auth, Row Level Security, PL/pgSQL RPCs, `menu-images` Storage bucket) |
| **Contact Form** | Web3Forms REST API |
| **Payments (v1)** | Cash on Delivery (COD) |

---

## Approved Business Rules

- **Service Area:** Lucknow, India (v1).
- **Delivery Fees:** `₹30` below `₹199`; **Free** at `₹199` or more. Daily Tiffin delivery is included.
- **Default Delivery Windows (IST):** Breakfast `7:00 AM - 9:00 AM`, Brunch `10:00 AM - 11:30 AM`, Lunch `12:00 PM - 2:00 PM`, Salads & Fruits `3:00 PM - 4:00 PM`, Evening Snacks `4:00 PM - 6:00 PM`, Dinner `7:00 PM - 9:00 PM`.
- **Same-Day Order Cutoff:** `2 hours` before the selected meal delivery window starts (`Asia/Kolkata`). Advance dates allowed; past dates rejected.
- **Individual Order Cancellation:** Within `10 minutes` of placement, **provided kitchen preparation has not started**.
- **Tiffin Pause / Skip:** Request before `9:00 PM IST` on the day before. Approved skipped service days extend the end date by exact matching weekdays at `₹0` extra charge.
- **Weekly/Monthly Cancellation Settlement (COD):** Charge only delivered meals at the **agreed** subscription `per_day_price`, subtract `amount_collected` (negative = credit owed), zero daily portion inflation.
- **Checkout Authentication Policy:** Browsing, exploring, and adding to cart are public; placing orders, starting tiffin plans, and viewing private orders/plans require login (cart preserved across redirect).

---

## Database Structure (`supabase/`)

8 core tables (RLS enabled on every table): `profiles`, `addresses`, `dishes`, `addons`, `daily_tiffin_menus`, `orders`, `order_items`, `tiffin_subscriptions`.
Proposed migration `009` (applied on staging) adds `tiffin_pause_requests` and view `customer_tiffin_subscriptions`.
Proposed migration `010` (not yet applied) enforces authenticated-only `place_order` / `create_tiffin_subscription` at the database level.

- Active migrations (`001`–`006`): `supabase/migrations/`
- Applied upgrades on live & staging (`008`, `009`, `010`) + rollback references (`006_rollback`, `008_rollback`, `009_rollback`, `010_rollback`) + unapplied proposal (`007`): `supabase/proposals/`
- Seed data: `supabase/seed.sql` (37 dishes, 30 add-ons, sample tiffin slots)

---

## Local Setup & Testing

```bash
# 1. Static frontend preview
python -m http.server 8080 --directory landing-page
# Open http://localhost:8080/index.html

# 2. Optional Express API locally
cd backend
npm install
cp .env.example .env   # fill SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_ORIGINS
npm start
```

Automated checks (staging tests require private `%USERPROFILE%\.moms-magic-staging\staging.env` outside Git):
```bash
node scripts/test-auth-security.js --live
node scripts/test-phase2-db.js --live
node scripts/test-staging-integration.js
node scripts/test-staging-008.js
node scripts/test-staging-phase5.js
node scripts/test-staging-009.js
node scripts/test-phase8-security.js
```

---

## Documentation Index

- [PHASE_9_REPORT.md](PHASE_9_REPORT.md) — Final Phase 9 launch-prep report
- [PRODUCTION_RELEASE_CHECKLIST.md](PRODUCTION_RELEASE_CHECKLIST.md) — Pre-flight, migration hashes, backup & rollback checklist
- [PRODUCTION_DEPLOYMENT_GUIDE.md](PRODUCTION_DEPLOYMENT_GUIDE.md) — Click-by-click production rollout guide
- [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) — Full architecture & phase history
- [progress.md](progress.md) — Chronological build log
- Phase reports: `PHASE_1_SECURITY_REPORT.md` … `PHASE_8_REPORT.md`
