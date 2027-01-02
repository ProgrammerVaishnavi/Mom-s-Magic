# Mom's Magic

Homestyle Indian meal ordering and Daily Tiffin subscription web application built for students and hostel/PG residents in **Lucknow, India**.

> **Current Status (2027-01-02):** **Final IBM Virtual Internship / College Demo Release is LIVE.** Production Supabase (`adrbdmqrhqnprvavxpio`) runs `001`–`006` + `008` + `009` + `010` + `011` + `012` + `013` (`007` remains excluded).  
> **Live Frontend:** https://mom-s-magic-landing-page.vercel.app · **Live API:** https://moms-magic-api.onrender.com/health

---

## Features

- **Landing Page (`index.html`):** Full-bleed hero video, offerings overview, Tiffin Pass spotlight, Share modal, Info/Privacy/Terms/Help modals, and Web3Forms Contact & Reviews form.
- **Food Ordering (`order.html` & `explore.html`):** 7 categories, `Pure Veg` / `Non-Veg` / `Available now only` / `Budget` / multi-select `Meal Type` filters with URL sync, Thali Customiser, dynamic live stock badges (`Available`, `Only 2 left`, `Only 1 left`, `Sold Out`, `Unavailable`), stale-cart stock guards, unified single-page Cart & Checkout drawer (`COD` + server-enforced **Demo Manual UPI**), map-based structured Lucknow addresses (`Home`, `Hostel`, `PG`, `Work`, `Other`), **My Orders** with 5-step tracking & 10-min pre-prep cancellation, and **View Bill** digital receipts.
- **Digital Billing & Receipts (`receipt-bill.js` / `receipt-bill.css`):** Branded A4-print-friendly **Food Order Bills** and separate **Daily Tiffin Subscription Bills** with server-calculated historical prices, decoded customisations, accurate COD/Demo UPI/Rejected/Refunded/Cancelled statuses, **Download PDF** (zero-dependency pure-JS PDF 1.4), and **Print Bill**.
- **Daily Tiffin (`tiffin.html`):** Live `Asia/Kolkata` menu across 6 meal slots (`Breakfast`, `Brunch`, `Lunch`, `Salads & Fruits`, `Evening Snacks`, `Dinner`), per-slot customisation, `One day` / `Weekly` / `Monthly` plans, 2-hour same-day cutoff, pause/skip requests (9:00 PM IST day-before cutoff), approved end-date extensions (`₹0` extra), COD/Demo UPI checkout, **My Tiffin Plan** with **View Bill**, and COD settlement visibility.
- **Authentication & Password Recovery (`login.html`, `signup.html`, `reset-password.html`):** Supabase Auth (email/password, email verification resend, Google OAuth), visible **Admin Login** links with role-verified `is_admin()` login gate, dedicated `reset-password.html` supporting `PASSWORD_RECOVERY`, `otp_expired` messaging + **Request New Link**, and scanner-safe `?token_hash=...&type=recovery` verification.
- **Kitchen Admin Dashboard (`admin.html`):** Protected by database-enforced `public.is_admin()` + Postgres RLS. Sections: **Overview**, **Orders** (Kanban + **View Bill / Download PDF / Print Bill**), **Tiffin Plans**, **Dish Catalogue** (Add/Edit/Duplicate/Activate/Archive/Restore + camera/gallery upload to `menu-images`), **Daily Menu & Inventory** (date-based IST stock, low-stock & sold-out alerts banner + notification bell, safe **Reset Stock (IST)** with live preview, Copy Previous Day, Publish/Draft), **Daily Tiffin Menu**, **Payments** (Demo/Manual UPI verification queue), and **Settings**.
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
| **Payments (v1)** | Cash on Delivery (COD) + Server-Enforced Demo Manual UPI (`demoMode: true`, non-payable QR, admin-only verification) |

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
- Applied upgrades on live & staging (`008`, `009`, `010`, `011`, `012`, `013`) + rollback scripts (`006`–`013`) + unapplied proposal (`007`, **do not apply**): `supabase/proposals/`
- Seed & demo data: `supabase/seed.sql` (37 dishes, 30 add-ons) and optional dynamic IST demo inventory seed `supabase/proposals/demo_seed_inventory_and_tiffin.sql` (8 existing dishes + 7 upcoming days of Daily Tiffin slots; run manually after owner review)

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
