# Mom's Magic — Project Progress & Technical Handoff

> Generated strictly from actual repository files and updated **2026-12-27** for **Vercel (frontend) + Render (backend) + Supabase (database/auth)** compatibility. No secrets, API keys, access keys, client IDs, or tokens are included here — only variable names and file locations.

---

## Project overview

**Mom's Magic** is a frontend-only web application for ordering homestyle Indian meals and customisable daily tiffin subscriptions, primarily aimed at college students living in hostels/PGs and everyday consumers who want home-cooked food from neighborhood home chefs or partner kitchens.

**Primary users:**
- **Customers / Students:** Browse daily homemade dishes by meal slot, dietary preference (`Pure Veg` / `Non-Veg`), availability, budget, cuisine, and meal type; customise thalis; build One day / Weekly / Monthly daily tiffin plans; manage a cart and saved addresses; view demo order/tiffin history; submit contact enquiries or reviews.
- **Prospective Home Chefs:** Currently offered only a `mailto:` waitlist link on the landing page (no onboarding portal or admin UI exists yet).
- **Admins / Kitchen Partners:** Not found (menu data and daily tiffin slots are currently edited manually in static JS data files).

---

## Tech stack

- **Framework:** None (plain static HTML, CSS, and vanilla JavaScript)
- **Language:** HTML5, CSS3, JavaScript (ES5/ES6+, browser globals & IIFEs)
- **Styling:** Custom CSS with CSS custom properties (`style.css`, `order.css`, `explore.css`, `tiffin.css`)
- **Fonts (CDN):** Google Fonts — `Literata` (serif headings) and `Plus Jakarta Sans` (body/UI sans)
- **Git repository:** Initialized on branch `main` with `.gitignore` excluding `client_secret_*.json`, `.env*`, `*.zip`, and `node_modules/`.
- **Frontend hosting config:** `vercel.json` (static output directory `landing-page/`, no build command, security headers + asset cache headers).
- **Backend API (`backend/`):** Node.js (`>=20`) + Express (`4.21.2`), `cors`, `helmet`, `express-rate-limit`, `dotenv`, `@supabase/supabase-js` — configured for **Render** via `render.yaml`.
- **Frontend package manager / build tool:** Not found (no frontend framework or bundler).
- **Build tool:** Not found (no Vite, Webpack, Parcel, or bundler config)
- **Third-party client scripts / APIs:**
  - Google Identity Services (`https://accounts.google.com/gsi/client`) — version managed by Google CDN
  - Web3Forms REST endpoint (`https://api.web3forms.com/submit`) — called via `fetch()`
  - Pexels Search API (`https://api.pexels.com/v1/search`) — code wired via `fetch()`, key not configured
- **Test framework / Linter:** Not found

---

## Folder and file tree

*(No `node_modules`, `.git`, or build folders exist in the workspace.)*

```text
Mom's Magic/
├── .gitignore                           # Excludes client_secret_*.json, .env*, *.zip, OS/editor files, node_modules/
├── .env.example                         # Environment variable name template (zero secrets)
├── vercel.json                          # Vercel static frontend config (publishes landing-page/ only + security headers)
├── render.yaml                          # Render Blueprint for backend/ Express Web Service (/health check, env var names)
├── DEPLOYMENT.md                        # Click-by-click Vercel + Render + Supabase deployment guide
├── AGENTS.md                            # Project working & security rules (Vercel frontend + Render backend + Supabase)
├── PROMPTS.md                           # 10-phase roadmap (Phase 0 through Phase 9)
├── progress.md                          # This handoff document
├── backend/                             # Render Node.js/Express API service (connects Vercel frontend to Supabase)
│   ├── package.json                     # Express, CORS, Helmet, rate-limit, dotenv, @supabase/supabase-js
│   ├── .env.example                     # Backend env var template (zero secrets)
│   └── server.js                        # /health, /api/menu, /api/tiffin/today, /api/orders, /api/tiffin/subscriptions, /api/photos proxy
├── supabase/                            # Phase 2 Supabase database layer (not yet applied to a live project)
│   ├── README.md                        # Click-by-click guide to create Supabase project, run SQL, set admin & OAuth URLs
│   ├── seed.sql                         # Idempotent sample seed data (37 dishes, 30 addons, 4 tiffin slots; is_sample_data = true)
│   └── migrations/
│       ├── 001_initial_schema.sql       # 8 tables (profiles, addresses, dishes, addons, daily_tiffin_menus, orders, order_items, tiffin_subscriptions) + RLS + triggers
│       ├── 002_rpc_functions.sql        # Server-side RPCs: place_order, create_tiffin_subscription, request_tiffin_pause, cancel_tiffin_subscription (Asia/Kolkata time, idempotency, server pricing)
│       ├── 003_grants.sql               # Public read & authenticated grants for live Supabase tables
│       ├── 004_delivery_and_cancellation.sql # Server-side Lucknow ₹30 / free ≥₹199 delivery fee, 10-min cancel_order RPC, 9 PM IST tiffin pause cutoff (APPLIED live — cancel_order verified)
│       ├── 005_tiffin_cutoff_guard.sql  # Enforces 9 PM IST cutoff in create_tiffin_subscription, validates email/roti/spice, returns plan_code on cancel (APPLIED live — email validation fingerprinted)
│       └── 006_admin_dashboard_upgrades.sql # Hardened in Phase 2 (status backfill fix, published-only RLS, FOR UPDATE portion lock, search_path, PUBLIC revoke, menu-images bucket) — PENDING owner approval/execution
├── client_secret_*.json                 # PRIVATE Google OAuth credential JSON (DO NOT deploy or commit; ignored by .gitignore)
├── daily_tiffin.png                     # Design reference screenshot (unused by app)
├── explor.png                           # Design reference screenshot (unused by app)
├── oder_now.png                         # Design reference screenshot (unused by app)
└── landing-page/                        # Static website root
    ├── index.html                       # Marketing landing page + hero video + Web3Forms Contact & Reviews modal + Share modal
    ├── order.html                       # Full food ordering UI (categories, Veg/Non-Veg + Meal Type filters, dish grid, customiser, Blinkit-style cart & address drawer, quick-login modal, My Orders history)
    ├── explore.html                     # Full menu explorer with category pills, sidebar filters, Chef's Picks strip, customiser, cart drawer
    ├── tiffin.html                      # "Today's Meal" daily tiffin builder (4 slot tabs, per-slot customisation, summary panel, My Tiffin Plan history)
    ├── policy.html                      # Delivery & Cancellation Policy page (Lucknow area, ₹30 / free ≥₹199, 10-min cancel, 9 PM IST tiffin cutoff)
    ├── admin.html                       # Owner-only RLS-protected kitchen admin panel (Overview, Kanban Orders, Tiffin Plans + Pause Requests, Menu + Export, Today's Menu + Live Preview, Settings)
    ├── login.html                       # Email/password login + Google Sign-In page
    ├── signup.html                      # Account signup + Google Sign-In demo page
    ├── style.css                        # Global tokens, landing page, auth pages, shared profile dropdown, Contact/Reviews/Share modals
    ├── order.css                        # Ordering page, filters, meal-type dropdown, dish cards, cart drawer, address flow, quick-login modal, footer
    ├── explore.css                      # Explore page layout, category pills, collapsible mobile filter sidebar, Chef's Picks
    ├── tiffin.css                       # Today's Meal tiffin page, slot tabs, customisation panel, sticky summary / mobile bottom sheet
    ├── order.js                         # Ordering logic: categories, Veg/Non-Veg + Meal Type filters, dish grid, customiser, cart & address drawer, quick-login modal, My Orders history
    ├── explore.js                       # Explore logic: category tabs, sidebar filters, sorting, Chef's Picks, customiser, synced cart drawer
    ├── tiffin.js                        # Daily Tiffin logic: slot tabs, per-slot customisation/reset, live pricing, validation, plan confirmation & history
    ├── cover_video.mp4                  # Duplicate video file at landing-page root (~5.1 MB; index.html loads assets/cover_video.mp4)
    ├── landingpage.zip                  # Archived zip snapshot (unused by app)
    ├── image-prompts.md                 # Documentation/notes for image prompts
    ├── README.md                        # Google OAuth setup instructions
    └── assets/
        ├── cover_video.mp4              # Active hero background video for index.html
        ├── hero-poster.jpg              # Hero video poster fallback
        ├── masala-dosa.jpg              # Legacy/duplicate root asset (not referenced by IMAGES)
        ├── momos.jpg                    # Legacy/duplicate root asset (not referenced by IMAGES)
        ├── rajma-chawal.jpg             # Legacy/duplicate root asset (not referenced by IMAGES)
        ├── placeholder-masala-dosa.svg  # Legacy SVG placeholder (unused)
        ├── placeholder-momos.svg        # Legacy SVG placeholder (unused)
        ├── placeholder-rajma-chawal.svg # Legacy SVG placeholder (unused)
        ├── categories/                  # 7 local category photos (breakfast, brunch, lunch, salads, fresh-fruits, evening-snacks, dinner .jpg)
        ├── dishes/                      # 37 local compressed dish photos (.jpg — all 37 dishes mapped & verified)
        ├── why/                         # 4 editorial photos (made-with-love, homemade-taste, comfort-of-home, our-story .jpg)
        ├── css/
        │   └── admin.css                # Kitchen admin panel styles (sidebar desktop, bottom tab bar mobile, Kanban, drawers, preview)
        ├── data/
        │   ├── delivery.js              # Placeholder Lucknow delivery fee, service area, 10-min cancel, and 9 PM IST tiffin cutoff rules
        │   ├── dishes.js                # 37 placeholder dishes, CUISINE_OPTIONS, MEAL_STYLE_OPTIONS, CATEGORIES, THALI_OPTIONS
        │   ├── todays-menu.js           # Placeholder Daily Tiffin menu (date, partner label, 4 meal slots, delivery slot labels)
        │   ├── tiffin-options.js        # Placeholder tiffin customisation options & extra pricing
        │   ├── images.js                # Local asset path map (IMAGES) + legacy loadImage() helper
        │   └── fallbacks.js             # Legacy SVG fallback generator (no longer loaded by order.html)
        └── js/
            ├── api-config.js            # Runtime API_BASE_URL config for Vercel frontend -> Render backend (no secrets)
            ├── auth.js                  # Shared Supabase Auth client, navbar profile widget/dropdown, session helpers
            ├── menu-api.js              # Shared Supabase menu & daily tiffin loader
            ├── orders-api.js            # Supabase addresses CRUD, place_order RPC, listMyOrders, and cancelOrder RPC
            ├── tiffin-api.js            # Supabase create_tiffin_subscription, listMyTiffinPlans, requestPause & cancelTiffinPlan RPCs
            ├── admin.js                 # Kitchen admin panel logic (Supabase Auth + is_admin(), Kanban drag/drop, live preview, JS backup exports)
            ├── images.js                # Pexels API getPhoto() helper (localStorage cache "momsMagicImages"), IMAGE_QUERIES map, applyPhotoWithFallback()
            └── meal-filter.js           # Shared multi-select Meal Type dropdown & URL query-string filter sync helper
```

---

## Pages and routes

All routes are static `.html` files inside `landing-page/`:

| Route / File | Components & Purpose | Status |
|---|---|---|
| `index.html` | Hero with looping video + overlay nav (no Explore Menu link), `#meals` pillars + 3 signature dish cards, `#tiffin-pass` plan spotlight, `#offerings` 4-card grid, footer with Info/Privacy/Terms/Help modals, **Share Mom's Magic** modal, and **Contact & Reviews** modal (Web3Forms) | Done (frontend demo) |
| `order.html` | Sticky navbar (logo -> `index.html`, Home -> `order.html`, location/search, Explore Menu, Daily Tiffin, Auth/Profile, Cart), greeting when logged in, 7 category circles, filter bar (`Pure Veg`, `Non-Veg`, `Available now only`, `Budget`, multi-select `Meal Type`, `Clear all`), 37-dish grid, Thali Customiser modal, Why Mom's Magic, Our Story, `#my-orders` history, two-step Cart drawer (`My Cart` + tip -> `Select delivery address` / guest checkout), `+91` quick-login modal | Done (frontend demo; no backend/payments) |
| `explore.html` | Sticky navbar, heading, horizontal category tabs, `Chef's Picks` strip (hidden when filtering/searching), left filter sidebar (collapsible on mobile: `Pure Veg`, `Non-Veg`, `Available now only`, `Budget`, multi-select `Meal Type`, `Sort`), 3-col/2-col/1-col dish grid, Thali Customiser modal, synced Cart drawer, Daily Tiffin CTA banner | Done (frontend demo; 37/37 dishes have local photos) |
| `tiffin.html` | "Today's Meal" header + menu date, 4 checkbox slot tabs (`Breakfast`, `Brunch`, `Lunch`, `Dinner`), per-slot meal card with independent customisation (roti type/count, spice level, salad, achar, extras, reset), sticky desktop / bottom-sheet mobile summary panel (plan type, IST start date, Mon–Sun checkboxes, address, delivery slot, pause/skip date range with 9 PM IST cutoff, Cash on Delivery note, server-side submit with idempotency), `#my-plan` history with view, inline pause/skip & cancel | Done (Phase 6 wired to Supabase RPCs) |
| `policy.html` | Delivery & Cancellation Policy page linked in every footer (Lucknow service area, `₹30` fee under `₹199` / free `>= ₹199`, tiffin delivery included, 10-min cancel window, 9:00 PM IST pause/skip cutoff, `"Final policy to be confirmed before launch."`) | Done (placeholder rules pending launch confirmation) |
| `admin.html` | Owner-only admin dashboard (`is_admin()` RPC + Postgres RLS): Orders status/payment updates, Tiffin Plans status/pause/payment updates, Dishes CRUD + availability/featured toggles, Daily Tiffin Menu publisher (4 slots per IST date + copy latest menu) | Done (Phase 7 built; promote owner account to `role = 'admin'` in Supabase) |
| `login.html` | Email/password login form, Google Sign-In button, link to Signup, shared landing footer | Done (frontend demo — no credential verification) |
| `signup.html` | Full name, email, phone, password & confirm password signup form, Google Sign-In button, link to Login, shared landing footer | Done (frontend demo — no user creation/hashing) |

**Missing / Not found:** No admin dashboard, home chef onboarding portal, order tracking page, forgot-password page, 404 page, or booking calendar exists in this repository.

---

## Forms and inputs

| Page & Form ID | Fields | Validation | Current Submit Behavior |
|---|---|---|---|
| `index.html` `#site-contact-form` (inside Contact & Reviews modal) | Topic pills (`Ask for Help`, `Give a Review`, `Home Chef`), optional 1–5 star rating (on `Give a Review`), `name` (required), `email` (required), `message` (required), hidden honeypot `botcheck` | Custom JS (`novalidate`): rejects blank/spaces-only values and invalid email format via regex | `POST` JSON to `https://api.web3forms.com/submit` via `fetch()` in background; disables button (`Sending...`); shows `Message sent. Thank you!` and resets on success; keeps input and shows error on failure. Subject: `"New message from my website"`, `replyto` set to visitor email. |
| `login.html` `#login-form` | `email` (required), `password` (required) | Custom JS (`novalidate`): email regex, password length >= 8 | Saves `{ name (derived from email), email, picture: null, provider: "email", loggedInAt }` to `localStorage["momsMagicUser"]` and redirects to `index.html`. **Does not check password.** |
| `signup.html` `#signup-form` | `name` (required), `email` (required), `phone` (required), `password` (required), `confirm` (required) | Custom JS (`novalidate`): non-empty name, email regex, 7–15 phone digits, password >= 8 chars, confirm match | Saves user object (excluding phone & password!) to `localStorage["momsMagicUser"]` and redirects to `index.html`. |
| `order.html` `#quick-auth-form` (guest cart modal) | 10-digit Indian mobile number (`+91` prefix) | Client-side phone check (10 digits) | Demo-only quick login (no real OTP sent); stores demo user in `localStorage`. |
| `order.html` `#address-form` (logged-in cart drawer) | Label pills (`Home`, `Hostel`, `PG`, `Other`), `addr-name`, `addr-phone`, `addr-text` | Required fields, phone check | Saves/edits address per email in `localStorage["momsMagicAddresses"]`. |
| `order.html` & `explore.html` `#checkout-form` | `name`, `email`, `phone`, `address` (pre-filled name/email if logged in) | Required fields, email/phone format | Saves order record to `localStorage["momsMagicOrders"]` keyed by email (if logged in), clears `momsMagicCart`, displays `"Order Saved!"` with `"Payment is not connected yet."` |
| `tiffin.html` (summary controls, no `<form>` wrapper) | Slot checkboxes, per-slot customisations, plan type (`One day`/`Weekly`/`Monthly`), `start-date`, Mon–Sun checkboxes, `delivery-address`, `delivery-time`, optional `pause-from`/`pause-to`, `demo-ack` checkbox | Custom JS on button click: >= 1 slot, start date not in past, >= 1 weekday for Weekly/Monthly, non-empty address, valid pause range, `demo-ack` checked | Saves plan object to `localStorage["momsMagicTiffin"]` keyed by email (if logged in), shows `"Plan Confirmed!"` demo message. |
| Search & location inputs (`order.html`, `explore.html`, `tiffin.html`) | `#location-input` (UI only on `order.html`/`explore.html`/`tiffin.html`), `#search-input` (live client filter) | None | Search filters dish arrays client-side and syncs `?q=` query string on `order.html`/`explore.html`. |

**Booking calendar:** Not found in this repository.

---

## Features needing a backend

1. **Authentication & Sessions:** Replace `localStorage["momsMagicUser"]` demo auth with real email/password hashing, password reset, phone OTP login (`#quick-auth-form`), server-side verification of Google OAuth ID tokens (`response.credential`), and secure HTTP-only cookie/JWT sessions.
2. **Menu & Daily Tiffin Catalog Management:** Move `dishes.js`, `todays-menu.js`, and `tiffin-options.js` into a database/API with real availability toggles, pricing, and image URLs.
3. **Orders & Cart Checkout:** Persist individual orders, apply real delivery/tip/tax calculations server-side, assign order IDs and statuses (`Pending`, `Preparing`, `Out for delivery`, `Delivered`, `Cancelled`).
4. **Daily Tiffin Subscriptions & Pause/Skip Requests:** Store recurring plans, selected weekdays, delivery time-slot capacity, pause/skip requests, and renewal/expiry dates.
5. **Saved User Addresses:** Persist per-user delivery addresses instead of `localStorage["momsMagicAddresses"]`.
6. **Payments:** Payment gateway integration (e.g., Razorpay / Stripe / UPI) with webhooks and server-side verification. Currently explicitly stubbed as demo/not connected.
7. **Contact, Reviews & Home Chef Waitlist:** Web3Forms currently handles email delivery for `#site-contact-form`. Reviews/star ratings are not stored or displayed publicly yet; Home Chef onboarding is only a `mailto:` link.
8. **Image Fetching / Media Uploads:** Move the Pexels API key (or replace with uploaded cloud storage like S3/Cloudinary/R2) to a backend proxy so no API keys are exposed in browser JS.
9. **Admin / Kitchen Partner Portal:** Needed for home chefs or admins to publish daily tiffin menus, update dish availability, manage orders, confirm pause requests, and approve reviews.
10. **Serviceability / Location Filtering:** `#location-input` currently does not filter kitchens/dishes by hostel or service area.

---

## Existing API calls, backend code, database, authentication and third-party services

- **Backend code / SQL:** Phase 2 SQL schema, RLS policies, and server-side RPCs now exist in `supabase/` (`001_initial_schema.sql`, `002_rpc_functions.sql`, `seed.sql`), **not yet connected** to a live Supabase project or wired into the frontend.
- **Database:** Schema ready for **Supabase (PostgreSQL)** with RLS enabled on all 8 tables (`profiles`, `addresses`, `dishes`, `addons`, `daily_tiffin_menus`, `orders`, `order_items`, `tiffin_subscriptions`). Not yet deployed.
- **Booking calendar:** Not found.
- **Existing API calls:**
  1. `POST https://api.web3forms.com/submit` — called from `landing-page/index.html` (`#site-contact-form`) using hardcoded `WEB3FORMS_ACCESS_KEY` (value hidden).
  2. `GET https://api.pexels.com/v1/search?query=...&per_page=1&orientation=landscape` — implemented in `landing-page/assets/js/images.js` (`getPhoto()`), guarded by `hasUsableApiKey()` so it does **not** fire requests while `PEXELS_API_KEY` remains the placeholder string `"YOUR_PEXELS_API_KEY"`.
- **Authentication (Supabase Auth):**
  - Shared client in `landing-page/assets/js/auth.js` using `@supabase/supabase-js@2` (CDN) with **only** the public `SUPABASE_URL` & publishable (`anon`) key from `landing-page/assets/js/api-config.js`.
  - Real email/password signup (stores `name` and `phone` in Auth metadata so Phase 2 trigger inserts into `public.profiles`), email verification + resend link, password reset (`resetPasswordForEmail` + `updateUser`), Google Sign-In via `signInWithOAuth({ provider: "google" })`, safe `next=` return redirect, and `signOut()` keeping `momsMagicCart` intact.
  - Fake `+91` quick-login modal removed from `order.html` / `order.js`; guests clicking `Login to Proceed` redirect to `login.html?next=order.html` with their cart preserved.
- **Client-side storage (`localStorage` keys):**
  - `momsMagicUser` — active demo user object
  - `momsMagicCart` — shared cart array between `order.html` and `explore.html`
  - `momsMagicOrders` — per-email dictionary of placed demo orders
  - `momsMagicTiffin` — per-email dictionary of confirmed demo tiffin plans
  - `momsMagicAddresses` — per-email dictionary of saved delivery addresses (`order.js`)
  - `momsMagicImages` — cached Pexels URL map keyed by search query (`assets/js/images.js`)
- **Other external links/services:** Google Fonts CDN, `https://www.instagram.com/` (generic placeholder URL), `https://wa.me/` & `https://twitter.com/intent/tweet` (Share modal), `https://www.pexels.com` (attribution), `mailto:` links on `index.html` and Gmail compose link on `login.html` / `signup.html` footers.

---

## Hardcoded, dummy or mocked data, and the likely data models needed

All data files explicitly carry placeholder comments:

- **`assets/data/dishes.js`:** 37 placeholder dishes (31 veg, 6 non-veg) covering 9 cuisines (`Punjabi`, `Maharashtrian`, `Rajasthani`, `Bihari`, `South Indian`, `Gujarati`, `Bengali`, `North Indian Home`, `Street Food`), 4 meal styles (`Individual meal`, `Snack`, `Fruit`, `Salad`), 7 categories, and `THALI_OPTIONS` (rotis, rice, dal, 2 placeholder sabzi options, salad, curd, add-ons).
- **`assets/data/todays-menu.js`:** Fixed placeholder date (`"27 December 2026"`), generic `"Home chef partner"` label, 4 meal slots (`breakfast`, `brunch`, `lunch`, `dinner`), base prices, and placeholder delivery windows marked `"(to be confirmed)"`.
- **`assets/data/tiffin-options.js`:** Placeholder prices for extra rotis, salad, achar (Mango/Lemon/Mixed Veg), extras (Extra Dal, Curd, Papad, Sweet), and plan types (`one-day`, `weekly`, `monthly`).
- **Hardcoded personal email:** Appears in `index.html` (`Home Chef Waitlist` card and `Help Center` modal), `login.html` footer, and `signup.html` footer.
- **Hardcoded generic Instagram URL:** `https://www.instagram.com/` (not a real brand handle).

**Likely database models needed:**
- `users`: `id`, `name`, `email`, `phone`, `password_hash`, `auth_provider` (`email`/`google`/`phone`), `google_sub`, `avatar_url`, `role` (`customer`/`chef`/`admin`), `created_at`
- `addresses`: `id`, `user_id`, `label` (`Home`/`Hostel`/`PG`/`Other`), `recipient_name`, `phone`, `full_address`, `area`, `is_default`
- `dishes`: `id`, `slug`, `name`, `description`, `price`, `diet_type` (`veg`/`nonveg`), `cuisine`, `meal_type`, `categories[]`, `available`, `delivery_time`, `featured`, `image_url`, `kitchen_id`
- `thali_option_groups` / `addons`: `id`, `name`, `price`, `is_active`, `scope` (`thali`/`tiffin`)
- `daily_tiffin_menus`: `id`, `menu_date`, `partner_id`, `slot` (`breakfast`/`brunch`/`lunch`/`dinner`), `title`, `base_price`, `items[]`, `delivery_windows[]`, `image_url`
- `orders` & `order_items`: `id`, `user_id` (nullable for guests), `guest_contact`, `address_snapshot`, `subtotal`, `tip_amount`, `delivery_fee`, `total`, `payment_status`, `order_status`, `created_at`; line items with `dish_id`, `qty`, `customisations`, `unit_price`
- `tiffin_subscriptions`: `id`, `user_id` (nullable), `address_snapshot`, `plan_type`, `start_date`, `weekdays[]`, `delivery_window`, `slots[]` (with per-slot customisations), `pause_from`, `pause_to`, `pause_status`, `price_per_day`, `total_price`, `payment_status`, `status`
- `contact_messages` / `reviews`: `id`, `topic`, `name`, `email`, `rating` (nullable 1–5), `message`, `approved`, `created_at`
- `chef_applications`: `id`, `name`, `email`, `phone`, `area`, `kitchen_notes`, `status`, `created_at`

---

## Environment variable names and configuration files

- **`.env`:** Not found (**`.env.example`** added at project root with variable names only — zero secrets)
- **Config files (`package.json`, `vercel.json`, `netlify.toml`, `Dockerfile`):** Not found (`.gitignore` exists at root)
- **Existing credential file in project root:** `client_secret_*.json` (contains private Google OAuth credentials — **contents not reproduced here**; must NOT be deployed or committed to Git)
- **Hardcoded config constants currently in frontend JS (variable names only):**
  - `WEB3FORMS_ACCESS_KEY` (`landing-page/index.html`) — hardcoded value redacted here
  - `GOOGLE_CLIENT_ID` (`landing-page/login.html`, `landing-page/signup.html`) — public OAuth client ID, redacted here
  - `PEXELS_API_KEY` (`landing-page/assets/js/images.js`) — currently placeholder string `"YOUR_PEXELS_API_KEY"`
- **Recommended backend env vars when adding a server:**
  - `DATABASE_URL`
  - `SESSION_SECRET` / `JWT_SECRET`
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
  - `PEXELS_API_KEY`
  - `WEB3FORMS_ACCESS_KEY` (or `SMTP_*` / email provider key)
  - `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`
  - `OTP_PROVIDER_API_KEY` (if keeping `+91` mobile login)
  - `ALLOWED_ORIGINS`

---

## Install, run and build commands

- **Install command:** Not found (no dependencies or package manager)
- **Build command:** Not found (no build step; serve `landing-page/` directly as static files)
- **Run locally (static preview):**
  ```bash
  python -m http.server 8080 --directory landing-page
  ```
  Then open `http://localhost:8080/index.html`.
- **Build status:** Not applicable / Not tested (no build script exists).

---

## Deployment details

- **Hosting setup:** Configured via `vercel.json` (**Vercel** static frontend publishing `landing-page/` only) and `render.yaml` (**Render** Node.js Web Service running `backend/server.js`). See `DEPLOYMENT.md` for click-by-click setup.
- **Domain:** Not found (update `ALLOWED_ORIGINS` on Render, `API_BASE_URL` in `landing-page/assets/js/api-config.js`, Supabase Redirect URLs, and Google Cloud origins after deployment).
- **Rendering mode:** Static client-side HTML/CSS/JS on Vercel + REST API server on Render (`node >= 20`).
- **Important deployment note:** Only `landing-page/` is published to Vercel, keeping `client_secret_*.json`, `backend/`, `supabase/`, and `.env` private. Add the live HTTPS Vercel origin to Render `ALLOWED_ORIGINS`, Supabase Auth, and Google Cloud Console.

---

## Errors, broken links, security risks and incomplete parts

- **Broken internal links / local asset paths:** None found across all 6 HTML pages (`explore.html`, `index.html`, `login.html`, `order.html`, `signup.html`, `tiffin.html`).
- **Critical security risks before production:**
  - `client_secret_*.json` lives in the project root. Ensure a `.gitignore` excludes it and **never** deploy the project root (only `landing-page/`).
  - Google Sign-In decodes the JWT solely on the client without verifying Google's signature or issuing a server session.
  - Email/password login accepts any email + >= 8-char password without verification.
  - Quick-login modal (`+91`) has no real OTP verification.
  - `WEB3FORMS_ACCESS_KEY` is hardcoded in `index.html` (standard for Web3Forms static sites, though domain restrictions should be configured in Web3Forms dashboard).
  - `PEXELS_API_KEY` would be exposed client-side if pasted directly into `assets/js/images.js` — proxy through a backend in production.
- **Incomplete / minor issues:**
  - No live Pexels key configured (`PEXELS_API_KEY` is placeholder); all **37/37** dishes now have compressed local `.jpg` files in `assets/dishes/`.
  - `chicken-momos.jpg` and 34 other large category/dish JPGs were compressed in Phase 1 (`30.03 MB -> 5.54 MB`, saving `24.50 MB`). `fish-curry-rice.jpg` and `chicken-momos.jpg` are still Wikimedia Commons photos visually distinct from the warm editorial set.
  - `landing-page/cover_video.mp4` duplicates `landing-page/assets/cover_video.mp4`, and legacy files (`landingpage.zip`, `assets/data/fallbacks.js`, `assets/*.jpg`, `assets/placeholder-*.svg`, plus root screenshots `daily_tiffin.png`, `explor.png`, `oder_now.png`) remain on disk awaiting user deletion approval.
  - Google Sign-In logs `[GSI_LOGGER]: The given origin is not allowed` on `localhost` ports until Authorized JavaScript origins are added in Google Cloud Console.
  - On `order.html` at `375px` mobile width, closed `.cart-drawer` now hides cleanly with `visibility: hidden; pointer-events: none;` (verified open/close works with 0 errors), and `overflow-x: clip;` is set on `html`, `body`, and `.order-page`. **Remaining minor note:** horizontal wheel `mouse.wheel(400, 0)` on `h1` still shifts `order.html` by `58.4px` in the headless browser (whereas `tiffin.html` stays locked at `0px`). Bounding-box scan confirmed 0 static elements outside `#categories-row`, `.filters-bar`, and `.cart-drawer` exceed `360px`; likely a headless/scroll-container quirk to double-check on a real mobile device.
  - Instagram link points to generic `https://www.instagram.com/`.
  - `order.html` and `explore.html` `Home` nav links point to `order.html`, while the brand logo points to `index.html`.
  - No payment integration, real order dispatch, review storage, or admin UI exists yet.
  - Automated checks tested `#site-contact-form` validation only; a live test submission to Web3Forms has not yet been verified end-to-end by the user.

---

## Progress checklist

### Done
- [x] **Phase 0:** Created `.gitignore` (excludes `client_secret_*.json`, `.env*`, `*.zip`), copied `AGENTS.md` and `PROMPTS.md` to root, initialized Git (`main`), confirmed zero secrets/zips tracked, created initial commit (`8d91dac`)
- [x] **Phase 1 (non-destructive):** Unified copyright year to `© 2026` on `tiffin.html`; compressed 35 oversized dish/category JPGs (`30.03 MB -> 5.54 MB`, saving `24.50 MB`); added `overflow-x: clip` (`style.css`/`order.css`), `min-width: 0` (`.order-page main`), and `visibility: hidden; pointer-events: none;` on closed `.cart-drawer` (open/close verified)
- [x] **Vercel + Render compatibility:** Added `vercel.json` (static `landing-page/` + security headers), `render.yaml` (Render Web Service Blueprint), `backend/` Express API scaffold (`server.js`, `package.json`, `.env.example`), `landing-page/assets/js/api-config.js`, and `DEPLOYMENT.md`; **Render API is LIVE** at `https://moms-magic-api.onrender.com` (`/health`, `/api/menu`, `/api/tiffin/today`, CORS verified for Vercel & `localhost:8080`, `supabaseConfigured: true`, `2026-12-28` tiffin menu live!).
- [x] **Phase 2 (SQL files ready):** Created `.env.example`, `supabase/migrations/001_initial_schema.sql` (8 tables + RLS + triggers + `is_admin()`), `supabase/migrations/002_rpc_functions.sql` (server-side pricing, `Asia/Kolkata` date validation, idempotency, pause/cancel RPCs), `supabase/seed.sql` (37 dishes, 30 addons, 4 tiffin slots marked `is_sample_data = true`), and click-by-click `supabase/README.md` (audited: 8/8 RLS, balanced `$$`, all addon IDs matched, 0 secret leaks)
- [x] Landing page (`index.html`) with hero video, real offering/tiffin claims, Share modal, Info/Privacy/Terms/Help modals
- [x] Contact & Reviews modal (`#site-contact-form`) wired to Web3Forms with required Name/Email/Message, validation, honeypot, disabled `"Sending..."` state, and inline status
- [x] Ordering page (`order.html`) with 7 categories, `Pure Veg` / `Non-Veg` toggles, `Available now only`, `Budget`, multi-select `Meal Type` (cuisine + meal style with URL sync), 37 dishes, Thali customiser, cart drawer with tip & saved addresses, guest checkout, quick-login modal, `#my-orders` history
- [x] Explore Menu page (`explore.html`) with category tabs, `Chef's Picks`, desktop sidebar / mobile collapsible filters, sorting, synced cart
- [x] Daily Tiffin "Today's Meal" page (`tiffin.html`) with 4 slot tabs, independent per-slot customisation/reset, sticky/bottom-sheet summary, pause/skip range, `#my-plan` history
- [x] Shared frontend auth helper (`assets/js/auth.js`) with profile circle & dropdown across `index.html`, `order.html`, `tiffin.html`, `explore.html`
- [x] Image loader (`assets/js/images.js`) wired across all pages with `momsMagicImages` caching and warm beige first-letter fallbacks; Pexels footer attribution on all 6 pages
- [x] 0 broken internal links verified across all 6 HTML pages

### Partly done
- [~] **Phase 1 cleanup:** Unused/duplicate files listed for user approval (not deleted yet); Instagram URL & support email confirmation pending; minor `order.html` `58.4px` horizontal wheel shift in headless browser noted for real-device check
- [~] **Phase 2 database:** SQL migrations, RPCs, seed data, and setup guide are written and audited locally — user needs to create the free Supabase project and run the 3 SQL files in SQL Editor
- [x] Dish photography: All **37/37** dishes have compressed local `.jpg` files (`1200×800`, exact case-matched in `assets/data/images.js`); verified on `order.html` and `explore.html` with 0 fallback letters and 0 broken images *(optional later: swap/refresh the 2 Wikimedia non-veg photos or enable Render Pexels proxy)*
- [x] **Phase 3 (Supabase Auth — staging verified; see `PHASE_3_REPORT.md`):** Audited original `PROMPTS.md` Phase 3 scope. Fixed remaining gaps: honored `#remember-me` via `localStorage`/`sessionStorage` adapter in `auth.js`, added `maybeExistingAccount` non-enumerating detection for duplicate signups, added `hasActiveSession()` expiry guard on `login.html?reset=1`, added `formatAuthError()` consistently across resend/reset/update flows, added `pageshow` bfcache Google button reset on `login.html`/`signup.html`, and updated stale header comments. Verified: `6/6` unit tests, `53/53` Phase 1 regression, `80/80` Phase 2 staging, `77/77` hosted staging integration, and `6/6` staging browser QA pages (`http://127.0.0.1:8089` → `cgoyeohykdtbfceiyluc`, `0` console errors, `0` overflow at `375×812`). Staging Google OAuth (`google=false`), live email delivery, live `006`, and Git commit/push/deploy remain pending owner action/approval.
- [~] Web3Forms contact form: client code & validation verified; live email delivery awaits user end-to-end test

### Pending
- [ ] Phase 1 wrap-up: delete approved unused/duplicate files, replace generic Instagram URL / confirm support email
- [ ] Phase 2 live setup: create free Supabase project and run `001_initial_schema.sql`, `002_rpc_functions.sql`, and `seed.sql`
- [~] **Phase 3 live auth test:** Code is wired and UI/validation verified; live signup/login/verification email/reset/Google OAuth flow awaits user enabling Google provider & Redirect URLs in Supabase Dashboard
- [x] **Phase 4 (Menu, Approved Business Rules & COD Settlement — COMPLETE ON STAGING; see `PHASE_4_REPORT.md`):** `moms-magic-backups/` moved outside Git & gitignored (`*.dump`). Applied approved 6 default IST delivery windows & 2-hour same-day order cutoff in `delivery.js`, `tiffin.js`, and `admin.js`. Applied owner-approved **`008_approved_business_rules_proposal.sql` to `moms-magic-staging` (`cgoyeohykdtbfceiyluc`) ONLY** (server-side window trigger, 2-hr cutoff in `create_tiffin_subscription()`, duplicate-pause guard, admin-only `approve_tiffin_pause()` extension with zero extra charge, admin-only `record_tiffin_delivery_progress()`, COD settlement at agreed `per_day_price × delivered_days - amount_collected` with negative credit support & zero weekly/monthly inflation, hardened `cancel_order` blocking once `preparing`). Verified: **`20/20` hosted `test-staging-008.js`**, **`77/77` `test-staging-integration.js`**, **`80/80` Phase 2 staging**, **`53/53` Phase 1 live read-only**, **`15/15` PGlite (incl. rollback)**, **`4/4` unit groups**, **`4/4` staging browser QA pages**. Live DB (`006`/`008`), `007`, and Git commit/push remain untouched/deferred.
- [x] **Phase 5 (Orders, Addresses & Admin COD Settlement UI — COMPLETE ON STAGING; see `PHASE_5_REPORT.md`):** Verified `₹198`/`₹199`/`₹200` delivery fee boundaries on both `delivery.js` & live staging `place_order` (`₹30`, `₹0`, `₹0`), confirmed schedule immutability when editing future menu windows, full Phase 3 auth regression (`wrong pw`, login, refresh, logout), address CRUD + isolation, order state transitions (`pending → confirmed → preparing → delivered + COD paid`), cancel blocked once `preparing`, and `0` remaining `"demo"`/`"payment not connected"` strings. Fixed outdated COD note in `PHASE_4_REPORT.md`. Wired `approve_tiffin_pause()` & `record_tiffin_delivery_progress()` RPCs + settlement/credit/extension UI into `admin.js` Tiffin Plan drawer. Verified: **`17/17` `test-staging-phase5.js`**, **`20/20` `test-staging-008.js`**, **`77/77` `test-staging-integration.js`**, **`80/80` Phase 2 staging**, **`53/53` Phase 1 live**, **`4/4` staging browser QA pages** (`0` errors, `0` overflow at `375×812`). Live DB (`006`/`008`) & Git push await owner approval.
- [~] **Phase 5 live order write test:** Server-side `place_order` rejection (`empty cart -> HTTP 400`) verified live; placing a real authenticated order & saving an address awaits user testing with a real logged-in customer account + owner confirming delivery fee, service area, and cancellation rule
- [x] **Delivery, service area, cancellation & policy rules (placeholder):** Added `assets/data/delivery.js` (Lucknow, `₹30` under `₹199`, free `>= ₹199`, tiffin delivery included, 10-min order cancel window, 9:00 PM IST day-before tiffin pause cutoff), updated cart drawer & checkout summary (`order.html`/`order.js`, `explore.html`/`explore.js`), Lucknow location note (`order`, `explore`, `tiffin`), 10-min `Cancel order` button in **My Orders**, 9 PM IST cutoff check in `tiffin.js`, `policy.html` linked from all 7 footers, `orders-api.js` `cancelOrder()`, and `supabase/migrations/004_delivery_and_cancellation.sql`. Verified with 20/20 Node unit tests + live browser checks.
- [ ] Run `supabase/migrations/004_delivery_and_cancellation.sql` and `supabase/migrations/005_tiffin_cutoff_guard.sql` in **Supabase SQL Editor** so server-side RPCs enforce the Lucknow fee, 10-min `cancel_order`, and 9 PM IST cutoff on both create & pause.
- [x] **Phase 6 (Daily Tiffin Lifecycle & My Tiffin Plan — COMPLETE ON STAGING; see `PHASE_6_REPORT.md`):** Switched `tiffin-api.js` `listMyTiffinPlans()` to `.select("*")` (works with `008` staging & pre-`008` live). Fixed `tiffin.js`: disabled Pause/Skip button when `pause_status` is `requested`/`approved` (prevents duplicate pause attempts), displayed approved pause extensions (`+N day(s)`, end date, ₹0 extra) and final COD settlement / credit owed on saved plan cards, and included settlement summary in cancel confirmation toast. Verified: **`6/6` Phase 6 lifecycle edge cases** (spoofed pricing ignored, duplicate retry idempotent, sold-out rejected, completed plan blocks pause/cancel, refresh persistence), **`6/6` Phase 3 auth units**, **`17/17` Phase 5**, **`20/20` `008`**, **`77/77` staging integration**, **`80/80` Phase 2 staging**, **`53/53` Phase 1 live**, and **`5/5` `tiffin.html` responsive QA** (`1280×800`, `768×1024`, `375×812`, `0` errors, `0px` shift). Noted pre-existing `order.html` `58.4px` wheel quirk in headless mobile check for Phase 8/9 polish. Live DB (`006`/`008`) & Git push await approval.
- [~] **Phase 6 live write test:** Authenticated plan creation, pause/skip, and cancel await running `004`/`005` in Supabase SQL Editor, publishing today's tiffin menu (`2026-12-28` or via Phase 7 `admin.html`), and testing with a logged-in customer account.
- [ ] Phase 7: Build RLS-protected `admin.html`
- [x] **Phase 7 (Admin Dashboard Polish & Phase 6 Checks — COMPLETE ON STAGING; see `PHASE_7_REPORT.md`):** Fixed Overview & 7-day chart to count **paid COD (`payment_status === 'paid'`) only** (showing `Pending` & `Tiffin collected` & `Cancelled` separately), added `ORDER_TRANSITIONS` guard blocking duplicate/invalid status changes, added **`Mark Unavailable`** button in Today's Menu, locked status selector on `cancelled`/`completed`/`settled` tiffin plans, and added `mapCustomerPlan()` in `tiffin-api.js` (strips `idempotency_key` & `pause_processed_at`). Documented scalar multi-pause limitation (proposes `tiffin_pause_requests` child table — not applied). Verified: **`3/3` Phase 7 units**, **`17/17` Phase 5**, **`20/20` `008`**, **`77/77` staging integration**, **`80/80` Phase 2 staging**, **`53/53` Phase 1 live**, **`5/5` `admin.html` viewports**, and **`2/2` `tiffin.html#my-plan`** (`0` errors, `0px` shift). Noted `order.html#my-orders` `418.4px` headless wheel quirk (`0` of `476` scanned `button/a/img/div` exceed `360px`) for Phase 8 DevTools/real-device check. Live DB (`006`/`008`) & Git push await approval.
- [ ] Run `supabase/migrations/006_admin_dashboard_upgrades.sql` in **Supabase SQL Editor** to activate device photo uploads (`menu-images` bucket), prep time/serving size, cancel reasons, and draft/portion/extra slots in Today's Menu.
- [~] **Phase 7 live admin test:** Promote owner account to `role = 'admin'` in Supabase SQL Editor, then sign in on `admin.html` to publish today's tiffin menu (`2026-12-28`) and verify live order/plan/dish updates.
- [x] **Phase 8 (Audit & Testing sweep — read-only):** Audited all 111 tracked files & Git history (`0` secrets, `0` forbidden tracked files, `0` JS syntax errors across 18 files, `0` broken local links across 8 HTML pages, `0` dynamic XSS sinks — 4 static `innerHTML` uses reviewed). Verified live Supabase blocks anonymous access to `profiles`, `addresses`, `orders`, `order_items`, `tiffin_subscriptions`, `dishes` INSERT, `orders` PATCH, and `profiles` role escalation (`HTTP 401`), `is_admin` returns `false`, and all 5 RPCs (`place_order`, `cancel_order`, `create_tiffin_subscription`, `request_tiffin_pause`, `cancel_tiffin_subscription`) enforce validation/auth (`HTTP 400`). Verified all 8 pages on desktop (`1280×800`) and `375×812` mobile (`0` broken imgs, `0` overflow, `0` console errors). Issues ranked by severity reported to owner before any fixes.
- [x] **Phase 8 Testing & Security Check (COMPLETE ON STAGING — `0` Critical / `0` High open; see `PHASE_8_REPORT.md`):** Owner applied **`009_multi_pause_and_security_hardening_proposal.sql`** (`SHA-256: 29FB6B37...57DF1`) to **`moms-magic-staging` (`cgoyeohykdtbfceiyluc`) ONLY**; updated `tiffin-api.js` and `admin.js` to explicit safe column lists (`42703` pre-`008` fallback; live probes verified `HTTP 200` with `idempotency_key=false`, `pause_processed_at=false`). Fixed **`style.css`** `.site-nav.site-nav--solid` dark header collapse (`login.html`/`signup.html`), fixed **`order.css`** `.order-nav__location > p, #service-area-note` alignment (`yDiff=0.00px`, `pinCenterY=0.00px` on `order.html`, `explore.html`, `tiffin.html`), and safely backed up outside Git (`C:\Users\krishna\.moms-magic-backups\removed-legacy-assets-2026-12-30\`) + removed **`5` confirmed unused legacy files (`7,829,081 bytes` / `7.47 MB` saved)**. Verified: **`12/12` `test-phase8-security.js`**, **`24/24` `test-staging-009.js`**, **`20/20` `test-staging-008.js`**, **`17/17` `test-staging-phase5.js`**, **`77/77` `test-staging-integration.js`**, **`53/53` `test-auth-security.js --live`**, **`79/79` `test-phase2-db.js --live` (`1` pending live `006`)**, **`9/9` unit checks**, **`21/21` PGlite**, `7×6` browser matrix (`0` console errors, `0` broken images). Live DB (`006`/`008`/`009`), `007`, and Git commit/push remain untouched/deferred; physical phone check noted for `order.html` `418.4px` Chromium wheel quirk.
- [~] **Phase 8 pending owner approval/action:** Move `landing-page/.env.local` out of `landing-page/`, set Render URL in `api-config.js`, run `005_tiffin_cutoff_guard.sql` if pending, complete two-customer RLS isolation test with 2 real test accounts, publish today's tiffin menu via `admin.html`, decide on minor visual/cleanup fixes (`login.html`/`signup.html` nav contrast & mobile bleed, legacy unused files, Web3Forms domain lock).
- [x] **Phase 1 Security Hardening (pushed `5889a12` & fully verified live — college-demo ready):** Owner completed Google secret rotation, revoked old secrets, configured origins/Site URL/redirect URLs, verified live Google login, and fixed Vercel settings (Framework Preset `Other`, Root Directory cleared, Output Directory `landing-page`, redeployed). Verified live on **all 8 Vercel pages + 3 assets**: all 7 `vercel.json` headers (`Content-Security-Policy`, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) + asset `Cache-Control` active, all 5 private paths `404`, **`0` JS errors / `0` CSP violations / `0` broken non-media assets** across `/`, `/order.html`, `/explore.html`, `/tiffin.html`, `/policy.html`, `/login.html` (incl. `?error=access_denied`), `/signup.html`, and `/admin.html`. **Render** verified live (`GET /health` `200`, `POST /api/orders []` → `400 "Invalid order payload."`, `no-store`, `CORP: cross-origin`). `node scripts/test-auth-security.js --live` passed **`53/53`**. Manual authenticated & 2-customer RLS isolation tests remain unverified by AI. `006` remains unexecuted on Supabase; `supabase/proposals/007_rpc_abuse_hardening_proposal.sql` remains isolated outside `supabase/migrations/`. Custom SMTP, custom domain, and paid hosting deferred for commercial launch. See `PHASE_1_SECURITY_REPORT.md`.
- [x] **Phase 2 Database Audit, Staging & Integration Tests (NO live DB writes; see `PHASE_2_DATABASE_REPORT.md`):** Proven live status: `001`–`005` applied, **`006` pending**, `007` isolated in `supabase/proposals/`. Hardened `006` (incomplete legacy `active=true` rows backfill to `'draft'`, `daily_tiffin_public_read` requires `status='published'`, atomic `FOR UPDATE` portion decrement & cancel restore scoped strictly to `one-day` matching `menu_date` via `portion_reserved`, rejects empty `items`/`delivery_slots` & duplicate slots, `search_path = public, pg_temp`, revokes `PUBLIC`/`anon` on auth-only RPCs, `menu-images` bucket). Added editable **Delivery Time Windows** + empty-window publish guard + `storage.buckets` RLS public-object probe fallback in `admin.js`. Added masked staging password reset utility (`scripts/reset-staging-passwords.{js,ps1}`) and full staging suite (`scripts/test-staging-integration.js`). **Verified on hosted `moms-magic-staging` (`cgoyeohykdtbfceiyluc`): `77 passed, 0 failed`** (Auth, 2-customer RLS, real JPG/PNG/WebP uploads + rejections, 6 slots, server pricing, idempotency, true concurrent HTTP race for last 1 portion, rollback, cancel restore, weekly/monthly isolation). **Phase 2 suite:** **`80/80` staging**, **`79/80` live (`1` pending live `006`)**. **Phase 1 regression:** **`53/53`**. **PGlite PG 19.0:** **`51/51`**. **Awaiting owner `pg_dump` backup + approval before running `006` live and pushing to GitHub.**
- [x] **Phase 9 Final Launch Preparation (COMPLETE ON STAGING — `336/336` verified, awaiting production approval; see `PHASE_9_REPORT.md`):** Owner applied **`010_require_auth_checkout_proposal.sql`** (`SHA-256: 8346F619...E66F`) to **`moms-magic-staging` (`cgoyeohykdtbfceiyluc`) ONLY**; auth-required checkout enforced across `orders-api.js`, `tiffin-api.js`, `order.js`, `explore.js`, `tiffin.js`, `backend/server.js`, and Postgres (`REVOKE` + defense-in-depth triggers). Added `assets/favicon.svg`, `404.html`, `admin.html` meta description, updated `policy.html` (pre-prep cancel + Section 4 account requirement + fixed numbering), `README.md`, `PRODUCTION_RELEASE_CHECKLIST.md`, and `PRODUCTION_DEPLOYMENT_GUIDE.md`. Final hosted results: **`17/17` `test-staging-010.js`**, **`12/12` `test-phase8-security.js`**, **`24/24` `test-staging-009.js`**, **`20/20` `test-staging-008.js`**, **`17/17` `test-staging-phase5.js`**, **`77/77` `test-staging-integration.js`**, **`53/53` `test-auth-security.js --live`**, **`79/79` `test-phase2-db.js --live` (`1` pending live `006`)**, **`9/9` unit checks**, **`7/7` `010` PGlite**, **`21/21` `009` PGlite** (**`336 passed, 0 failed`**). Live DB (`006 → 008 → 009 → 010`), `007`, Git commit/push, and deploys remain paused awaiting explicit owner approval.
- [x] **v1.1 Location Autocomplete & Lucknow Filter (COMMITTED & PUSHED `dc8f0b8` — Vercel LIVE, Render code LIVE awaiting `GEOAPIFY_API_KEY` save/restart in Render Dashboard):** Added private server-side Geoapify proxy endpoints in `backend/server.js` (`/api/location/autocomplete` with Lucknow bounding-box-first `rect:80.70,26.65,81.20,27.05` + India fallback, `/api/location/reverse`, `geoapifyConfigured` in `/health`, rate-limited 30/min, 5-min TTL cache, zero key exposure), declared `GEOAPIFY_API_KEY` in `backend/.env.example` and `render.yaml` (`sync: false`), updated `vercel.json` `Permissions-Policy` to `geolocation=(self)`, created `landing-page/assets/js/location-autocomplete.js` and `landing-page/assets/css/location.css`, wired into `order.html`/`explore.html`/`tiffin.html`.
- [x] **v1.2 Complete Responsive UI Upgrade (LOCAL COMPLETE & VERIFIED — awaiting approval to commit/push/deploy; see `RESPONSIVE_UI_REPORT.md`):** Audited all 11 pages/states across all 11 requested viewports (`320×568` through `1920×1080`, `121` real headless Chrome checks + before/after screenshots). Fixed root cause of `order.html` / `order.html#my-orders` `419px` mobile layout expansion (`.cart-drawer` closed state -> `display: none; max-width: min(26rem, 100vw); height: 100dvh;`), fixed location input/GPS icon overlap (`order.css`/`location.css`), added `.loc-action-btn[hidden] { display: none; }`, wrapped mobile `.filters-bar` cleanly (no sliced labels), hid clunky native scrollbars on touch carousels, fixed `tiffin.html` tablet footer wrapping & bottom-bar overlap (`padding-bottom: 5.5rem` < `1024px`, `85dvh` sheet), added fluid `clamp()`/`text-wrap: balance` typography (`style.css`/`order.css`/`explore.css`), stacked `.dish-card__actions` below `360px`, and added touch momentum scrolling on `.adm-table-scroll` (`admin.css`). **After audit:** **`0` overflow, `0` offending elements, `0` viewport mismatches, `0` broken images, `0` JS errors across `121/121` checks.** No live DB changes, no Git commit/push/deploy performed.
- [x] **Map-Based Structured Address System (DEPLOYED `fca1d8f` — Vercel & Render LIVE; optional `011` migration remains proposal only):** Added backward-compatible `supabase/proposals/011_structured_addresses_proposal.sql` + rollback (NOT applied to any DB). Added private Geoapify raster map tile proxy `/api/location/tile/:z/:x/:y.png` (`backend/server.js`, `180/min`, zoom `10..19`, zero key exposure) and updated `vercel.json` CSP. Added `deleteAddress()` + `42703` fallback in `orders-api.js`. Built reusable `address-manager.js` + `address-manager.css` integrated into `order.html`, `explore.html`, and `tiffin.html`.
- [x] **My Orders & Auth-Aware Footer Fix (DEPLOYED `2abe138` — Vercel LIVE):** Fixed `orders-api.js` `listMyOrders()` so missing client/session throws structured `CLIENT_UNAVAILABLE` / `UNAUTHENTICATED` errors instead of silently returning `[]` ("No orders yet"), and included `dish_id` with `42703` fallback. Redesigned `#my-orders` in `order.html`/`order.js`/`style.css` (order ID/date, food thumbnails, qty, line prices, delivery address, COD status, status badge, expandable `View Details`, 10-min `Cancel Order`, shopping-bag empty state + `Explore Menu` CTA, loading & error states with `Retry`, removed full email display, automatic refresh on checkout & retry fallback `loadUser() || user`). Tightened `#story` → `#my-orders` gap (`104px` → `40px`). Added `updateAuthAwareFooter()` in `auth.js` (replaces `Login`/`Sign Up` with `My Orders`, `My Tiffin Plan`, and `Log out` for logged-in users; preserves `Login`/`Sign Up` for guests). Verified: **`14/14` My Orders/footer/staging RLS test** (real Customer A `5` orders, Customer B `0`, `0` overlap), **`53/53` `test-auth-security.js --live`**, **`80/80` `test-phase2-db.js --live`**. No live DB schema changes.
- [x] **Cart Drawer Product Images Fix (DEPLOYED `b9d9888` — Vercel LIVE):** Added `resolveCartThumbPath(item)` in `order.js` and `explore.js` (live Supabase `menuDishes` `imagePath` → persisted `item.image` → `IMAGES[dishId]` → dish name match → graceful warm-beige first-letter fallback via `onerror`). Persisted `image` in `momsMagicCart` when adding from menu cards or Customise modal, backfilled missing `image` on qty increment, and triggered `renderCart()` after Supabase menu load so older cart entries hydrate automatically. Unified cart item card layout and styling in `order.css` across `order.html` and `explore.html` (`68px` mobile / `84px` tablet & desktop rounded thumbnails, dish name + price top row, customisation summary, matching orange quantity stepper + `Remove` button, wrapping safely at `320px`). Verified: **`42/42` headless Chrome QA** (`order.html` & `explore.html` at `320×568`, `375×812`, `768×1024`, `1280×800`, screenshots checked, `0` console/page errors, `0` overflow), **`53/53` `test-auth-security.js --live`**, **`80/80` `test-phase2-db.js --live`**. No live DB schema changes.
- [x] **Two-Stage Cart-to-Checkout Drawer Redesign (DEPLOYED `9b3f5b5` — Vercel LIVE):** Created shared `landing-page/assets/js/cart-checkout.js` and unified `order.html`, `explore.html`, `order.js`, `explore.js`, `order.css`, and `address-manager.js`. Separated drawer into Stage 1 (**Your Cart**: dish thumbnails, qty, Remove, single Subtotal, `Proceed to Checkout`), Stage 2 (**Checkout**: Back arrow, Selected Delivery Address card with `Change / Add Address` launching saved-address & map editor, NO `<textarea>` address box, compact Recipient Contact, optional Tip pills, single Bill Summary, Cash on Delivery badge, and `Place Order` disabled until valid address + contact details), and Stage 3 (**Order Placed** confirmation with `View My Orders` link). Pinned header & footer with ONLY central `.cart-drawer__body` scrollable, zero nested scrollbars, and `html/body.mm-scroll-locked` preserved across nested address modals. Duplicate-submit guarded via `isPlacingOrder` + disabled button + `idempotencyKey`. Fixed `.cart-back-btn[hidden] { display: none !important; }` after screenshot inspection. Verified: **`33/33` headless Chrome QA** (`320×568`, `375×812`, `768×1024`, `1280×800`, screenshots inspected, `0` errors), **`53/53` `test-auth-security.js --live`**, **`80/80` `test-phase2-db.js --live`**. No live DB schema changes.
- [x] **Shared Reusable Cart & Checkout Component + Cross-Page Sync (DEPLOYED `40abe61` — Vercel LIVE):** Extracted canonical stylesheet `landing-page/assets/css/cart-checkout.css` (loaded identically after `order.css`/`explore.css` on both pages) and made `landing-page/assets/js/cart-checkout.js` self-mount ONE single drawer template into `#mm-cart-drawer-root`, eliminating ~195 duplicated HTML lines from `order.html` and `explore.html`. Added user-scoped cross-page & cross-tab sync (`localStorage["momsMagicCheckoutDraft"]`: `selectedAddressId`, `tipAmount`, `contact` + live `storage` listener for `momsMagicCart`), cleared on logout / `SIGNED_OUT` (`auth.js`) and order placement (never wiped during initial silent session check). Added generous `1.75rem` bottom padding inside `.cart-drawer__body` and loading/error/disabled states on address/contact controls.
- [x] **Explore Menu Checkout Bug Fix (DEPLOYED `75d690d` — Vercel LIVE):** Fixed 3 real checkout blockers in `landing-page/assets/js/cart-checkout.js` (plus redundant `storage` listener cleanup in `explore.js` and prominent warning styling on `#checkout-ready-hint` in `cart-checkout.css`): (1) event name typo `momsMagicLocationChanged` → `momsMagicLocationChange` so updating/clearing header location immediately re-evaluates `Place Order`; (2) verified Lucknow saved delivery address (`inLucknow === true`) is no longer blocked by a stale outside-Lucknow header location; (3) saving a customer's **first** delivery address inside the picker now auto-selects it via `onChange(list)` instead of leaving `selectedAddress === null` and `Place Order` disabled. Verified: **`9/9` REAL authenticated staging E2E** starting from `explore.html` on `cgoyeohykdtbfceiyluc`, **`14/14` parity & sync QA**, **`53/53` `test-auth-security.js --live`**, **`80/80` `test-phase2-db.js --live`**. No live DB orders or schema changes made.
- [x] **Explore Cart Icon Stale-Cache Fix (DEPLOYED `25e9808` — Vercel LIVE):** Root cause of cart icon doing nothing with `aria-expanded="false"` on returning browsers: `vercel.json` applied `Cache-Control: public, max-age=86400, stale-while-revalidate=604800` to all of `/assets/(.*)` including JS/CSS. Fixed `vercel.json` to cache only media files for 24h while setting `max-age=0, must-revalidate` on `/assets/(js|css|data)/(.*)`, and added cache-busting query strings.
- [x] **Universal 3-Page Cart, Checkout & Map Address System (DEPLOYED `5bfbb5d` — Vercel LIVE):** Integrated the shared food cart drawer (`MomsMagicCheckout.mountStandalone()`) and shared saved-address preview card (`#tiffin-selected-addr` + `#tiffin-open-addr-picker`) into `tiffin.html` and `tiffin.js` while keeping tiffin subscription pricing separate. Upgraded `address-manager.css` map modal to centered 2-panel desktop (`66rem`), adaptive tablet (`46rem`), and full-screen mobile (`100dvh`).
- [x] **Single-Page Checkout Drawer Redesign (DEPLOYED `d3be4a7` — Vercel LIVE):** Redesigned the shared `cart-checkout.js` + `cart-checkout.css` drawer (used identically by `order.html`, `explore.html`, and `tiffin.html`) as a single-page Blinkit-inspired checkout drawer in Mom's Magic's warm cream/beige/terracotta/brown theme. Removed the separate `Proceed to Checkout` stage. Exact order: sticky `My Cart` header (back/close) → realistic prep info (no fake ETA) → product cards with thumbnails/customisations/prices/qty/Remove → single Bill Details (`₹30` below `₹199`, `Free >= ₹199`, no handling/small-cart/donation fees) → optional tip pills (default `₹0`) → compact editable Recipient Details (auto-filled from selected address) → Cash on Delivery & policy card → sticky bottom dock with Selected Delivery Address + `Change` button (opens saved-address selector & map modal) + `₹TOTAL | Place COD Order >` button (`Login to Place Order >` for guests). Bumped `?v=20261231d` across all 3 pages. Verified: **`16/16` single-page QA + real staging COD order (`MM-036355DD`, `₹240`, Free delivery)** across `order.html`, `explore.html`, and `tiffin.html` at `375×812`, `768×1024`, and `1280×800` (`21px` bottom clearance above sticky dock, `0` errors, screenshots visually checked), **`53/53` `test-auth-security.js --live`**, **`80/80` `test-phase2-db.js --live`**. No DB schema changes.
- [x] **Structured Delivery Address Save Fix & Location Search Accuracy (DEPLOYED `fe172ff` — Vercel & Render LIVE; `011` on staging & prod):** Fixed PostgREST `PGRST204` (`Could not find the 'city' column of 'addresses' in the schema cache.`). Updated `supabase/proposals/011_structured_addresses_proposal.sql` and rollback (all 12 structured fields, expands `label` check constraint to include **`'Work'`**, adds `NOTIFY pgrst, 'reload schema'`). Owner applied `011` to `moms-magic-staging` (`cgoyeohykdtbfceiyluc`) and production (`adrbdmqrhqnprvavxpio`); migration `007` untouched. Fixed `orders-api.js` (`PGRST204` fallback, `'Work'` support, `parseCoord()` fixing `null`/`""` → `(0,0)` bug). Fixed `address-manager.js` & `cart-checkout.js` (`Work` category/fields/icon, optional `Floor` on `Other`, Save Address immediately selects & closes picker, `try/catch` & selection preservation on Delete, `AbortController` + sequence guard on search, duplicate prefix guard for `Near`/`Floor`/`Flat`/`Room`). Improved `/api/location/autocomplete` in `backend/server.js`. Bumped `?v=20261231e` across `order.html`, `explore.html`, `tiffin.html`. Verified: **`16/16` post-`011` staging API + 3-page browser QA**, **`25/25` `test-address-system.js`**, **`20/20` location ranking & pre-`011` fallback**, **`25/25` `test-v11-location.js`**, **`53/53` `test-auth-security.js --live`**, **`80/80` `test-phase2-db.js --live`**. No production test orders created.
- [x] **Final Payment & Order Lifecycle — COD + Manual UPI Demo Mode (DEPLOYED `a87f2b4` — Vercel & Render LIVE; `012` applied to STAGING & PRODUCTION):** Address system (`fe172ff`) left completely untouched. Added `supabase/proposals/012_manual_upi_payments_proposal.sql` + rollback (server-enforced `is_demo_payment_mode()` returning `true`, cross-table advisory-locked unique `upi_reference` across `orders` & `tiffin_subscriptions`, tampering trigger blocking non-admin payment updates, customer `submit_payment_reference()` RPC, admin-only `verify_order_payment()` / `verify_tiffin_payment()` RPCs requiring explicit `p_refund_confirmed = true` + note for refunds, updated `009` column grants & `customer_tiffin_subscriptions` view). Owner applied `012` to staging (`cgoyeohykdtbfceiyluc`) and production (`adrbdmqrhqnprvavxpio`); `007` untouched. Added `landing-page/assets/data/payment-config.js` (`demoMode: true`, non-payable `DEMO MODE / DO NOT PAY` SVG QR, copyable `demo.momsmagic@upi`, `Generate Demo Ref`). Upgraded `orders-api.js`, `tiffin-api.js`, `cart-checkout.js`/`cart-checkout.css` (shared COD/Demo UPI selector + upgraded confirmation card with Order ID across `order.html`, `explore.html`, `tiffin.html`), `order.js` (5-step tracking stepper + inline UTR submission), `tiffin.html`/`tiffin.js` (Daily Tiffin COD/Demo UPI + My Tiffin Plan UTR submission), and `admin.html`/`admin.js` (`DEMO UPI` badges, `Awaiting Verification` filter/alerts, admin-only Verify/Reject/Confirm-Refund RPC buttons, revenue KPI & 7-day chart strictly excluding `is_demo_payment === true`). Bumped `?v=20261231f`. Verified: **`25/25` PGlite Postgres isolation + rollback `012`**, **`20/20` hosted staging E2E (`0` console/400 errors)**, **`21/21` 4-page responsive QA (`375px`/`768px`/`1280px`)**, **`53/53` `test-auth-security.js --live`**. No production test orders created.
- [x] **Admin Dish Catalogue, Camera/Photo Upload & Daily Menu/Inventory (DEPLOYED `e4f3aec` — Vercel & Render LIVE; `013` applied to STAGING & PRODUCTION):** Preserved `a87f2b4` (COD/Demo UPI), `fe172ff` (address system), Daily Tiffin, and migration `007` untouched. Added `supabase/proposals/013_daily_dish_inventory_proposal.sql` + rollback (`dishes.is_archived`, `dishes.allow_customisation`, `orders.inventory_date`, `orders.stock_restored`, `order_items.inventory_reserved`, date-based IST `public.daily_dish_inventory` table with RLS & `guard_daily_dish_inventory_stock` trigger preventing `prepared_qty < reserved_qty`, atomic `FOR UPDATE` stock deduction inside `place_order()`, exact-once restore to original `inventory_date` inside `cancel_order()`, admin-only `adjust_daily_dish_stock()` & `copy_previous_dish_menu()` copying as `draft` with `reserved_qty = 0`). Owner applied `013` to staging (`cgoyeohykdtbfceiyluc`) and production (`adrbdmqrhqnprvavxpio`). Upgraded `admin.html`/`admin.css`/`admin.js` (navigation: Overview, Orders, Tiffin Plans, Dish Catalogue, Daily Menu & Inventory, Daily Tiffin Menu, Payments, Settings; 7 core categories; Add/Edit/Duplicate/Activate/Archive/Restore dish; camera `capture="environment"` + Gallery/PC upload with canvas compression, preview, progress bar & validation reusing `menu-images` bucket; date-based IST inventory KPIs, filters, progress bars, `+5`/adjust/unavailable/draft/publish/copy-previous-day; Payments verification queue; quick-fill Daily Tiffin menu from catalogue), `menu-api.js`, `order.js`, `explore.js`, and `order.css` (dynamic `Available`/`Only 2 left`/`Only 1 left`/`Sold Out`/`Unavailable` badges, serving size + prep time, `allowCustomisation` toggle, stale cart guards on add, customise & cart `+` stepper). Bumped `?v=20261231g`. Verified: **`15/15` PGlite (`013` + rollback)**, **`67/67` headless Chrome responsive QA (`375px`/`768px`/`1024px`/`1280px`)**, **`23/23` hosted staging E2E**, **`20/20` `test-staging-012.js`**, **`53/53` `test-auth-security.js --live`**, **`80/80` `test-phase2-db.js --live`**, **`25/25` `test-address-system.js`**, and **`9/9` production read-only probes** (no production test orders).
- [x] **Admin Access & Password Recovery Fixes (DEPLOYED `af9f8dc` & `741abad` — Vercel & Render LIVE):** Added visible **Admin Login** links in `index.html` footer and `login.html`, role-verified `is_admin()` gate on `login.html?next=admin.html` (signs out non-admins with `"This account does not have administrator access."`), `Admin Dashboard` profile dropdown link shown strictly for verified admins (`auth.js`), and **View Customer Website** links in `admin.html`. Added dedicated `reset-password.html` handling `PASSWORD_RECOVERY`, `otp_expired`, scanner-safe `?token_hash=...&type=recovery` confirmation, Show/Hide password toggles, validation, expired message + Request New Link form, and legacy `login.html?reset=1` forwarding. Verified: **`10/10` staging dual-role QA**, **`11/11` recovery QA**, **`53/53` `test-auth-security.js --live`**.
- [x] **Digital Billing & Receipt Generation System (DEPLOYED `173ef83` — Vercel & Render LIVE; zero DB migrations):** Built reusable `landing-page/assets/js/receipt-bill.js` + `landing-page/assets/css/receipt-bill.css` using exact brand palette (`#FAF5EB`, `#FFFDF8`, `#A04420`, `#3F2C24`, `#E8B56D`, `#292524`), zero dynamic `innerHTML`, zero external PDF deps (built-in pure-JS A4 PDF 1.4 writer), and A4 `@media print` styling. Supports both **Food Order Bills** and separate **Daily Tiffin Subscription Bills**. Wired **View Bill** into Order Confirmation, **My Orders**, **Daily Tiffin** confirmation & **My Tiffin Plan**, and **View Bill / Download PDF / Print Bill** into **Admin Dashboard** drawers. Verified: **`23/23` `test-billing-e2e.js`** + live Vercel/Render `8/8`.
- [x] **Daily Inventory Polish — Low-Stock Alerts, Safe Reset Stock (IST) Preview & Dynamic IST Demo Seed (FINAL RELEASE — deploying):** Added `#inv-alert-banner` and Notification Bell low-stock (`≤2`) / sold-out (`0`) alerts in `admin.html` / `admin.js`. Upgraded **Reset Stock (IST)** (`#inv-reset-stock-btn`) with configurable replenishment target quantity and live per-dish confirmation preview using `Math.max(prepared_qty, reserved_qty, target)` (never reduces existing prepared stock, preserves reserved quantities & historical records). Updated `supabase/proposals/demo_seed_inventory_and_tiffin.sql` to use 100% dynamic IST dates (`today` for 8 existing dishes incl. Veg Momos Rs.60 · 12 pieces/plate · 10 plates; `+1..+7` days for all 6 Daily Tiffin slots — NOT auto-run on production). Updated `README.md`, `PROJECT_HANDOFF.md`, and `progress.md`. Verified: **`9/9` full customer-to-admin workflow E2E** (Place → Deduct → Unpaid Bill → Confirm → Deliver → Collect COD → Paid PDF Receipt → Reset Stock Preview), **`10/10` demo seed & alert staging QA**, **`23/23` `test-staging-013.js`**, **`20/20` `test-staging-012.js`**, **`23/23` `test-billing-e2e.js`**, **`53/53` `test-auth-security.js --live`**, **`25/25` `test-address-system.js`**.

---

## Questions only I can answer

1. **Hosting & budget:** Which hosting/database stack do you prefer (e.g., free tier Vercel/Netlify + Supabase/Firebase vs. Render/Railway + Postgres), and what is your monthly budget?
2. **Domain:** Do you already have a custom domain name (needed for Google OAuth origins, Web3Forms restrictions, and email sender setup)?
3. **Backend framework preference:** Do you want a full-stack JS framework (Node/Express or Next.js), Python (FastAPI/Django), or a BaaS (Supabase / Firebase)?
4. **Authentication methods:** Which sign-in methods do you want in production — Email/Password, Google Sign-In, `+91` Mobile OTP (SMS cost), or all three?
5. **Payments:** Which payment gateway (e.g., Razorpay, Cash on Delivery only, UPI QR) and refund/cancellation policy do you want?
6. **Admin & Home Chef needs:** Will only you manage the daily menu/orders, or do you need a separate login portal for partner home chefs to update menus and confirm pause requests?
7. **Service area & delivery:** Which city/campuses/hostels are served, what are the real delivery fees and time slots, and will pricing be fixed or vary by kitchen?
8. **Reviews & Contact:** Should `Give a Review` submissions stay email-only via Web3Forms, or be stored in a database and shown publicly on the website after moderation?
9. **Social & Contact details:** What is your real Instagram handle URL, and should the hardcoded support email remain exposed in `mailto:` links on `index.html`, `login.html`, and `signup.html`?
10. **Images:** Will you provide a Pexels API key (proxied via backend) or upload your own food photos (and replace/compress the 8 fallback dishes + 2 Wikimedia non-veg photos)?
