# Mom's Magic — Phase 2 Database, Supabase & Data Integration Report

> **Date:** 2026-12-29 · **Mode:** Read-only live audit + non-production PostgreSQL 19.0 (`PGlite`) staging execution (**zero live DB writes, migrations, deletions, or Git pushes**) · **Status:** **READY FOR OWNER APPROVAL TO RUN MIGRATION `006`**
> **Zero secrets, passwords, tokens, or customer records** appear anywhere in this report.

---

## 1. Current Database & Migration Status (Live Supabase)

Project: `https://adrbdmqrhqnprvavxpio.supabase.co` · Audit date: `2026-12-29` (`Asia/Kolkata`)

| Migration File | Live Status | Evidence (Read-Only Probe) |
|---|---|---|
| `001_initial_schema.sql` | **APPLIED** | All 8 tables present; RLS blocks anon SELECT on all 5 private tables (`HTTP 401 / 42501`). |
| `002_rpc_functions.sql` | **APPLIED** | `is_admin()`, `place_order()`, `create_tiffin_subscription()`, `request_tiffin_pause()`, `cancel_tiffin_subscription()` all respond. |
| `003_grants.sql` | **APPLIED** | `anon` can SELECT `dishes`, `addons`, `daily_tiffin_menus` (`HTTP 200`); denied on private tables (`HTTP 401`). |
| `004_delivery_and_cancellation.sql` | **APPLIED** *(function confirmed)* | `cancel_order(000…)` returns `P0001: "Please log in to cancel an order."` (not `PGRST202`). |
| `005_tiffin_cutoff_guard.sql` | **APPLIED** *(fingerprinted live)* | `create_tiffin_subscription` with invalid email returns `P0001: "Please provide a valid email address."` — present **only** in `005`. |
| `006_admin_dashboard_upgrades.sql` | **PENDING (NOT APPLIED)** | All 7 columns return `HTTP 400: column … does not exist`. Storage bucket `menu-images` returns `404 NoSuchBucket`. |
| `supabase/proposals/007_rpc_abuse_hardening_proposal.sql` | **PROPOSED ONLY (NOT APPLIED)** | Isolated outside `supabase/migrations/`. **Do not run.** |

---

## 2. Local Staging Environment & Windows 11 Setup Instructions

### What Was Executed Locally Today (Free, Isolated, Zero Admin Rights)
- Detected on this machine (`Microsoft Windows 11 Home Single Language`):
  - `node`, `npm`, `winget`, `scoop` — **installed**
  - `wsl` — **not installed**
  - `docker`, `supabase`, `psql`, `pg_dump` — **not installed**
- Installed **`@electric-sql/pglite` (real PostgreSQL 19.0 WASM engine)** strictly inside our temporary scratch folder (outside this repo and `landing-page/`) to execute `001 → 002 → 003 → 004 → 005 → seed.sql → legacy 2026-12-28 drift → 006 (twice!)` and run full RLS/RPC tests against real PostgreSQL.

### Exact Free Installation Instructions for Full Multi-Connection Local Supabase (Windows 11 Home)
1. **Install WSL 2** (run PowerShell **as Administrator**, then restart Windows):
   ```powershell
   wsl --install
   ```
2. **Install Docker Desktop** (free for personal/student use):
   ```powershell
   winget install Docker.DockerDesktop
   ```
   Open Docker Desktop once, accept the license, and confirm it uses the **WSL 2 backend** in *Settings → General*.
3. **Install Supabase CLI** (free via Scoop, already installed on this machine):
   ```powershell
   scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
   scoop install supabase
   ```
4. **Install PostgreSQL client tools** (`psql` & `pg_dump` for full recoverable backups):
   ```powershell
   winget install PostgreSQL.PostgreSQL.16
   ```
   *(You only need the **Command Line Tools** component.)*
5. **Start local Supabase** (inside the repo root, with Docker Desktop running):
   ```powershell
   supabase init          # only if supabase/config.toml does not exist yet
   supabase start         # starts local Postgres, GoTrue Auth, PostgREST & Storage
   supabase db reset      # runs supabase/migrations/001..006 + seed.sql cleanly
   ```

> **Alternative (zero Docker needed):** Create a second free **Supabase Staging Project** in the Mumbai region (free tier allows 2 active projects) and run migrations there before production.

---

## 3. Recoverable Database Backup Procedure (NOT CSVs!)

> **Important:** CSV table exports and `information_schema.columns` snapshots are **NOT** complete recoverable backups — they omit constraints, foreign keys, indexes, triggers, PL/pgSQL functions, grants, and RLS policies.

Keep **all** backups in a private folder **outside `landing-page/` and outside the Git repository** (e.g., `C:\Users\<you>\Documents\moms-magic-backups\`). Never commit or share connection strings or dumps.

### Full Recoverable PostgreSQL Backup (`pg_dump`)
1. In **Supabase Dashboard → Connect → Session pooler / Direct connection**, copy your PostgreSQL connection string (do NOT paste it into chat or code).
2. Store it temporarily in your PowerShell session:
   ```powershell
   $env:SUPABASE_DB_URL = Read-Host "Paste Supabase DB URL"
   New-Item -ItemType Directory -Force -Path "$HOME\Documents\moms-magic-backups" | Out-Null
   $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
   ```
3. **Full custom-format dump** (schema + data + constraints + FKs + indexes + triggers + functions + grants + RLS policies for `public`):
   ```powershell
   pg_dump --format=custom --no-owner --no-acl --schema=public `
     --file "$HOME\Documents\moms-magic-backups\moms-magic-public-$stamp.dump" `
     "$env:SUPABASE_DB_URL"
   ```
4. **Optional plain-SQL inspectable backup** (separate schema & data):
   ```powershell
   pg_dump --schema-only --no-owner --no-acl --schema=public `
     --file "$HOME\Documents\moms-magic-backups\moms-magic-schema-$stamp.sql" "$env:SUPABASE_DB_URL"
   pg_dump --data-only --no-owner --no-acl --schema=public `
     --file "$HOME\Documents\moms-magic-backups\moms-magic-data-$stamp.sql" "$env:SUPABASE_DB_URL"
   ```
5. **Verify the dump is readable** before making changes:
   ```powershell
   pg_restore --list "$HOME\Documents\moms-magic-backups\moms-magic-public-$stamp.dump" | Select-Object -First 30
   ```
6. **Restore command** (into an empty staging database — never overwrite live directly):
   ```powershell
   pg_restore --no-owner --no-acl --clean --if-exists --dbname "$STAGING_DB_URL" `
     "$HOME\Documents\moms-magic-backups\moms-magic-public-$stamp.dump"
   ```
7. Clear the session variable when done: `Remove-Item Env:SUPABASE_DB_URL`.

### Critical Limitations (Auth & Storage Are NOT Fully Covered by `public` Dump)
- **Supabase Auth (`auth.users`, `auth.identities`, hashed passwords, OAuth links, sessions):** `public.profiles` holds foreign keys to `auth.users(id)`. A `public`-only dump does **not** back up Auth credentials, Google OAuth settings, Redirect URLs, or SMTP configs. To back up Auth records as well, use Supabase CLI (`supabase db dump --schema auth` or Supabase Pro automatic backups) — and remember **Auth client secrets/Redirect URLs** must be documented separately from the Dashboard.
- **Supabase Storage (`storage.objects` & binary image files):** `pg_dump` captures **only metadata rows**, **NOT** the actual uploaded JPEG/PNG/WebP image files inside buckets. Currently `menu-images` does not exist yet on live (`0` uploaded files), so nothing is lost today; once live uploads begin, back up bucket objects separately via Supabase Storage API / CLI or S3-compatible sync.
- **Free Tier note:** Scheduled automatic backups & Point-in-Time Recovery (PITR) require a paid Supabase Pro plan.

---

## 4. Actual Migration `006` Execution Report (Real PostgreSQL 19.0 Staging)

Engine: **`PostgreSQL 19.0 (PGlite 0.6.4)`** (isolated scratch directory, exact repo SQL files loaded verbatim — only `create extension "pgcrypto"` commented out because PG13+ includes `gen_random_uuid()` natively).

**Full upgrade chain tested:** `001` → `002` → `003` → `004` → `005` → `seed.sql` → simulated live `2026-12-28` incomplete `active=true` drift rows + inactive `2026-12-26` row → **`006` (Run #1)** → **`006` (Run #2, idempotency check)**.

### Result: **`51 passed, 0 failed`**

| Category | Executed Test | Actual Postgres Result |
|---|---|---|
| Upgrade & Idempotency | `001` → `005` + `seed.sql` | **PASS** — all executed cleanly |
| Upgrade & Idempotency | `006` run #1 & run #2 | **PASS** — idempotent, zero errors |
| Auth Trigger Safety | `handle_new_user()` with spoofed `role:'admin'` metadata | **PASS** — created as `'customer'` |
| Legacy Drift (#6) | 4 active `2026-12-28` rows (missing items/delivery_slots) | **PASS** — ALL 4 backfilled to `'draft'` |
| Legacy Drift (#6) | Inactive `2026-12-26` row (`active=false`) | **PASS** — backfilled to `'unavailable'` |
| Legacy Drift (#6) | 4 complete `seed.sql` rows for today (`IST`) | **PASS** — backfilled to `'published'` |
| Draft RLS Protection | `anon` SELECT on `2026-12-26` / `2026-12-28` | **PASS** — `0` rows visible |
| Empty-Menu RPC Guard | Forced `published` row with `items=[]` | **PASS** — rejected (`no menu items published`) |
| Missing-Window RPC Guard | Forced `published` row with `delivery_slots=[]` | **PASS** — rejected (`no delivery window configured`) |
| 6 Meal Slots | Insert `evening-snacks` & `salads-fruits` | **PASS** — all 6 accepted |
| Slot Constraint | Insert invalid slot `'midnight'` | **PASS** — rejected by CHECK constraint |
| Portion Isolation (#5) | `weekly` plan on `lunch` (`available_portions=2`) | **PASS** — stayed `2` (`portion_reserved: false`) |
| Portion Isolation (#5) | `monthly` plan on `lunch` (`available_portions=2`) | **PASS** — stayed `2` (`portion_reserved: false`) |
| Portion Enforcement | `one-day` plan matching `menu_date` (`available_portions=2`) | **PASS** — decremented `2 → 1` |
| Idempotent Retry | Repeat same `idempotency_key` (`od-idem-1`) | **PASS** — `duplicate: true`, portion stayed `1` |
| Duplicate Slot Guard | Same slot twice in one request | **PASS** — rejected (`Duplicate meal slot in request.`) |
| Transaction Rollback | 2-slot request: `evening-snacks` (`1` left) + `dinner` (`0` left) | **PASS** — rejected (`sold out`), `evening-snacks` rolled back & stayed `1` |
| Cancel Restore | Cancel `one-day` reserved plan | **PASS** — restored `1 → 2` |
| No Double-Restore | Cancel same plan twice | **PASS** — rejected (`already cancelled`), stayed `2` |
| Weekly Cancel | Cancel `weekly` plan (`portion_reserved: false`) | **PASS** — stayed `2` (no inflation!) |
| 9 PM IST Cutoff | `pause_from = today` | **PASS** — rejected (`Cutoff passed for this delivery.`) |
| `place_order` Pricing | ₹120 subtotal + ₹25 tip | **PASS** — `delivery_fee=30`, `total=175` |
| `place_order` Free Tier | ₹210 subtotal | **PASS** — `delivery_fee=0`, `total=210` |
| `place_order` Idempotency | Repeat `idempotency_key` (`ord-a-1`) | **PASS** — `duplicate: true`, same `order.id` |
| 10-Min Cancel Window | Order aged `11 minutes` | **PASS** — rejected (`Cancellation window closed.`) |
| Anon RPC Revoke | `anon` calls `cancel_order` / `request_tiffin_pause` / `cancel_tiffin_subscription` | **PASS** — all 3 `permission denied` |
| Customer B Isolation | Queries A's `addresses`, `orders`, `order_items`, `tiffin_subscriptions`, `profiles` | **PASS** — `0` of A's rows; ONLY own profile |
| Cross-User RPC Block | Customer B calls `cancel_order` / `cancel_tiffin_subscription` on A's IDs | **PASS** — `Order not found.` / `Tiffin plan not found.` |
| Role Escalation Block | Customer A updates own `profiles.role = 'admin'` | **PASS** — trigger raised `You are not allowed to change account roles.` |
| Non-Admin Write Block | Customer A inserts into `dishes` & `storage.objects` (`menu-images`) | **PASS** — RLS violation |
| Customer A Own Cancel | Customer A cancels own fresh order (<10 min) | **PASS** — `cancelled` |
| Admin Full Access | `is_admin()`, read all orders (`2`), read drafts (`4`), write `menu-images`, update `cancel_reason` | **PASS** — all allowed |
| Storage Bucket Meta | `menu-images` config in `storage.buckets` | **PASS** — `public=true`, `5242880` B, `jpeg/png/webp` |

### Real Discovery During Staging Execution (Admin Bootstrap Trigger Note)
- `trg_profiles_prevent_role_change` blocks even a direct superuser `UPDATE public.profiles SET role = 'admin'` when `auth.uid()` is `NULL`. For initial owner promotion in SQL Editor, wrap it safely:
  ```sql
  alter table public.profiles disable trigger trg_profiles_prevent_role_change;
  update public.profiles set role = 'admin' where lower(email) = lower('your-admin-email@gmail.com');
  alter table public.profiles enable trigger trg_profiles_prevent_role_change;
  ```
  *(No change made to `001_initial_schema.sql` — existing defense-in-depth trigger remains intact.)*

### Honest Limits of PGlite Staging (Not Yet Multi-Connection Verified)
- **True parallel two-connection OS lock contention** on `SELECT ... FOR UPDATE`: PGlite is single-connection WASM Postgres. Row locking, rollback, idempotency, and sold-out rejection were all **executed in real Postgres**, but testing two simultaneous HTTP requests racing for the last portion requires **Docker/local Supabase** or a **Supabase Staging project**.
- **Real Supabase GoTrue Auth JWTs & HTTP Storage uploads:** Tested against simulated `auth.users` / `storage.objects` tables with real Postgres RLS; end-to-end signed JWTs and multipart binary upload enforcement (5 MB/MIME) should be verified once `006` is applied on staging/live.

---

## 5. Multi-Day Portion Scoping & Future Scheduling Gaps (Item #5)

- **Why single-date decrement is WRONG for weekly/monthly plans:** A weekly or monthly plan spans 7 or 30 calendar dates. Decrementing `daily_tiffin_menus.available_portions` on `menu_date` alone steals a portion from today (even when `start_date` is next week) and fails to reserve future dates.
- **How `006` isolates this cleanly:**
  - `available_portions` is locked (`FOR UPDATE`) and decremented **ONLY** when `plan_type = 'one-day' AND start_date = menu_date`.
  - Each slot saved in `tiffin_subscriptions.slots` records `"portion_reserved": true|false`.
  - `cancel_tiffin_subscription` restores `+1` **only** when `portion_reserved = true`.
  - `weekly` and `monthly` subscriptions record `"portion_reserved": false` and do **not** decrement a single date's counter.
- **Missing schema needed before Phase 3 multi-day tiffin scheduling (do NOT invent policies yet):**
  - A `public.tiffin_deliveries` child table (one row per subscription × scheduled date × slot) to track per-day preparation/delivery status, skip paused dates accurately in billing, attach rotating daily menus, and reserve per-date portions atomically.
  - Owner decisions needed before Phase 3: pause/skip billing credit policy, same-day order cutoff hour, and whether delivery windows are fixed per slot or configurable per day.

---

## 6. Legacy Incomplete `2026-12-28` Menus (Item #6)

- Live rows on `2026-12-28` (`breakfast`: 1 item / 0 windows; `brunch`, `lunch`, `dinner`: 0 items / 0 windows) were **NOT modified or deleted**.
- When `006` runs, its backfill **automatically marks all 4 incomplete `2026-12-28` rows as `status = 'draft'`** (preserved intact, hidden from public RLS, and rejected by `create_tiffin_subscription` even if someone accidentally toggles `status = 'published'`).
- In `admin.js`, publishing a slot with 0 items OR 0 delivery time windows is now blocked with a clear error message, and an editable **Delivery Time Windows** textarea was added to **Today's Menu**.

---

## 7. Security, Storage & Migration `007` Confirmation

- **Migration `007`:** Remains isolated in [supabase/proposals/007_rpc_abuse_hardening_proposal.sql](supabase/proposals/007_rpc_abuse_hardening_proposal.sql) outside `supabase/migrations/`. **Not executed.**
- **Guest checkout policy:** Unchanged (`anon` still allowed on `place_order` / `create_tiffin_subscription` per owner instruction). Direct RPC abuse risk remains documented for commercial launch.
- **Storage (`menu-images`):** Public read, admin-only write/update/delete, `5 MB`, `image/jpeg`, `image/png`, `image/webp`. Not yet live until `006` runs.

---

## 8. Test Suite Summary

| Suite | Result |
|---|---|
| **Hosted Supabase staging integration** (`cgoyeohykdtbfceiyluc`, Auth + RLS + Storage + Race + Rollback) | **`77 passed, 0 failed`** |
| `node scripts/test-phase2-db.js --live` against **staging** (`cgoyeohykdtbfceiyluc`) | **`80 passed, 0 failed, 0 pending`** |
| Real PostgreSQL 19.0 (`PGlite`) staging (`001`–`005` → `seed` → drift → `006` ×2 → RLS/portions/rollback) | **`51 passed, 0 failed`** |
| `node scripts/test-phase2-db.js --live` against **live** (`adrbdmqrhqnprvavxpio`, read-only) | **`79 passed, 0 failed, 1 pending`** *(live `006`)* |
| `node scripts/test-auth-security.js --live` (Phase 1 regression) | **`53 passed, 0 failed`** |
| Local browser checks (`order.html`, `explore.html`, `tiffin.html` at `1280×800` & `375×812`) | **Passed** (`0` console errors, `0` overflow, live sold-out states respected, no legacy fallback override) |

---

## 9. Files Modified / Created in Phase 2

- **Hardened migration:** [supabase/migrations/006_admin_dashboard_upgrades.sql](supabase/migrations/006_admin_dashboard_upgrades.sql)
- **Integration & UI guards:** [admin.js](landing-page/assets/js/admin.js), [menu-api.js](landing-page/assets/js/menu-api.js), [tiffin.js](landing-page/tiffin.js), [order.js](landing-page/order.js), [explore.js](landing-page/explore.js), [images.js](landing-page/assets/data/images.js), [backend/server.js](backend/server.js)
- **Tests & Docs:** [scripts/test-phase2-db.js](scripts/test-phase2-db.js), [PHASE_2_DATABASE_REPORT.md](PHASE_2_DATABASE_REPORT.md), [progress.md](progress.md), [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md)
- **Kept untouched:** [supabase/proposals/007_rpc_abuse_hardening_proposal.sql](supabase/proposals/007_rpc_abuse_hardening_proposal.sql)

---

## 10. Approval Checklist Before Running `006` Live

1. Run a **recoverable `pg_dump` backup** (Section 3) into a private folder outside this repo. *(Install PostgreSQL 16 CLI tools via `winget install PostgreSQL.PostgreSQL.16` if not yet installed.)*
2. *(Optional recommended)* Run `006` on a free **Supabase Staging Project** or local Docker Supabase first to confirm parallel 2-connection lock contention & real Storage uploads.
3. **Approve running [006_admin_dashboard_upgrades.sql](supabase/migrations/006_admin_dashboard_upgrades.sql)** in **Supabase Dashboard → SQL Editor → New query → Run**.
4. Immediately after running `006`, run `node scripts/test-phase2-db.js --live` (expect **`80 passed, 0 failed, 0 pending`**).
5. In `admin.html → Today's Menu`, review the 4 auto-drafted `2026-12-28` rows and publish today's real menu with items + delivery windows.
6. Confirm when you are ready to commit & push the Phase 2 code fixes to GitHub (`landing-page/` & `backend/`).

---

## 11. Hosted Supabase Staging Integration Results

> **Status:** **PASSED — `77 passed, 0 failed`** (`2026-12-30`, run `df369af3`, project **`moms-magic-staging`**, ref `cgoyeohykdtbfceiyluc`, verified **NOT** live). Zero live database writes, zero production config changes, zero secrets printed.

- **Script:** [scripts/test-staging-integration.js](scripts/test-staging-integration.js) *(anti-live guard checks BOTH live URL `adrbdmqrhqnprvavxpio` AND live publishable key; rejects `service_role`/secret keys)*
- **Password reset utility used:** [reset-staging-passwords.js](scripts/reset-staging-passwords.js) + [reset-staging-passwords.ps1](scripts/reset-staging-passwords.ps1) *(masked prompt, preserved all 3 existing user IDs, profiles & roles via `auth.admin.updateUserById()`)*
- **Seed status on staging:** `dishes=37`, `addons=30` loaded. *(Note: `supabase/seed.sql` inserts `daily_tiffin_menus` without specifying `status`, so on a post-`006` DB those 4 sample rows default to `status = 'draft'` — hidden from public RLS, confirming draft protection works.)*

### Actual Hosted Staging Results (`77 passed, 0 failed`)

| Test Area | Result | Evidence |
|---|---|---|
| Schema, 8 tables & `006` columns | **PASS** | 5 private tables blocked (`401`), 3 public readable (`200`), all 7 `006` columns present |
| RPC anon EXECUTE revokes | **PASS** | `cancel_order`, `request_tiffin_pause`, `cancel_tiffin_subscription` denied for `anon`; `is_admin()` returns `false` |
| Real GoTrue Auth & roles | **PASS** | Admin, Customer A & Customer B all distinct JWTs; `is_admin()` = `true` / `false` / `false` |
| Storage `menu-images` bucket | **PASS** | Real JPG, PNG & WebP uploaded by Admin; public/anon HTTP `200` view; Customer A upload/overwrite/delete blocked; `text/plain`, `image/svg+xml`, and `> 5 MB` all rejected |
| RLS escalation & admin mutation guards | **PASS** | Customer A blocked from setting `profiles.role='admin'`, inserting into `dishes`, and inserting into `daily_tiffin_menus` |
| Menu CRUD & uploaded image visibility | **PASS** | Admin creates dish with `006` metadata + uploaded image URL → customer sees immediately; edit propagates immediately |
| All 6 meal slots & draft visibility | **PASS** | All 6 slots accepted; `'midnight'` rejected; `draft` & `unavailable` hidden from anon & Customer A; Admin sees all 6 |
| Server-side pricing, fees & idempotency | **PASS** | ₹120 + ₹30 fee + ₹25 tip = ₹175 (spoofed totals ignored); duplicate retry returns `duplicate: true` & same ID; ₹240 gives `delivery_fee=0` |
| Cross-user RLS isolation | **PASS** | Customer B sees `0` of A's `addresses`, `orders`, `order_items`, `profiles`, `tiffin_subscriptions`; blocked from `cancel_order` & `cancel_tiffin_subscription` on A's IDs |
| Customer own cancel (<10 min) | **PASS** | Customer A cancels own fresh order |
| **True parallel concurrent HTTP race** | **PASS** | Simultaneous `Promise.all` for last `1` `one-day` portion: **EXACTLY 1 succeeds, 1 gets `sold out`**, `available_portions === 0` |
| Transaction rollback | **PASS** | Multi-slot request (`evening-snacks`=`1`, `dinner`=`0`) fails with `sold out` and rolls back `evening-snacks` to `1` |
| Cancel restore & no double-restore | **PASS** | Cancel `one-day` restores `0 → 1`; second cancel rejected (`already cancelled`), stays `1` |
| Weekly & monthly portion isolation | **PASS** | Both plans keep `available_portions` at `2`; cancelling weekly leaves it at `2` |
| Cleanup | **PASS** | Temporary test dish, 2 test menu dates, and 3 test Storage files deleted via Admin API |

### Real Bug Caught & Fixed During Hosted Staging Testing
1. **`landing-page/assets/js/admin.js` — `detectCapabilities()` (`storage.buckets` RLS):** On hosted Supabase, `GET /storage/v1/bucket/menu-images` (`client.storage.getBucket()`) returned `HTTP 400 NoSuchBucket` **even to an authenticated Admin JWT** because `storage.buckets` restricts metadata reads to `service_role`. **Fix:** kept `getBucket()` first and added a fallback probe to `/storage/v1/object/public/menu-images/__cap_probe__` (`NoSuchKey` / `Object not found` confirms bucket exists without exposing `storage.buckets`).
2. **`scripts/test-phase2-db.js`:** Applied the same public-object probe fix so `test-phase2-db.js --live` accurately reports **`80/80`** on staging and **`79/80 (1 pending)`** on live (`adrbdmqrhqnprvavxpio`).
3. **`scripts/test-staging-integration.js`:** Fixed test payloads to match exact `001_initial_schema.sql` columns (`dishes.categories[]`, `addresses.recipient_name / phone / full_address / area`) so RLS & `place_order` tests ran end-to-end.

### Remaining Staging Note
- **Security hygiene reminder:** Make sure the temporary staging secret key created for `reset-staging-passwords.ps1` has been **revoked/deleted** in `moms-magic-staging → Project Settings → API Keys`.
- **Optional `seed.sql` note:** Running `seed.sql` after `006` leaves the 4 sample daily menus as `'draft'` until published in `admin.html` (or explicitly setting `status = 'published'`).
- **Live DB untouched:** `adrbdmqrhqnprvavxpio` still awaits **owner backup + explicit approval** before applying `006_admin_dashboard_upgrades.sql`.

---

## 12. No-Installation Pre-Migration Safety Plan (Supabase Dashboard + Tested Rollback)

> **Purpose:** Safe pre-migration snapshot for owners who do **not** want to install PostgreSQL, `pg_dump`, Docker, or Supabase CLI. Zero extra software required.

### A. Live Data Verification (`adrbdmqrhqnprvavxpio`)
- **Verified read-only (public tables):** `dishes = 37` (**all 37 `is_sample_data = true`**), `addons = 30` (**all 30 `is_sample_data = true`**), `daily_tiffin_menus = 8` (`4` sample rows on `2026-12-27`, `4` incomplete `active=true, is_sample_data=false` rows on `2026-12-28` that `006` auto-backfills to `'draft'`).
- **Private tables (RLS-locked `HTTP 401` to AI):** Run this **read-only** query in **Live Supabase (`adrbdmqrhqnprvavxpio`) → SQL Editor → New query → Run** to see exact counts across all 8 tables:
  ```sql
  select table_name,
         (xpath('/row/cnt/text()', query_to_xml(
           format('select count(*) as cnt from %I.%I', table_schema, table_name),
           false, true, ''
         )))[1]::text::int as row_count
  from information_schema.tables
  where table_schema = 'public'
  order by table_name;
  ```

### B. Dashboard CSV Export + Schema/Function Snapshot (No Installs)
Create a private folder **outside Git, OneDrive, and `landing-page/`** (e.g., `C:\Users\krishna\.moms-magic-backups\`) and save:
1. **CSV exports of all 8 tables** (*Live Supabase → Table Editor → select table → `...` / Export → Export as CSV*):
   - `profiles`, `addresses`, `dishes`, `addons`, `daily_tiffin_menus`, `orders`, `order_items`, `tiffin_subscriptions`.
   - *(Tip: if `orders`/`addresses`/`tiffin_subscriptions` have `0` rows, there is zero live customer data at risk!)*
2. **Schema, constraints, triggers, RLS policies & RPC function definitions snapshot** (*Live Supabase → SQL Editor → New query → Run → Download CSV/JSON*):
   ```sql
   select 'function' as kind, proname as name, pg_get_functiondef(p.oid) as definition
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
   union all
   select 'policy', policyname || ' on ' || tablename,
          format('cmd=%s permissive=%s using=%s check=%s', cmd, permissive, coalesce(qual,''), coalesce(with_check,''))
   from pg_policies where schemaname = 'public'
   union all
   select 'constraint', conname || ' on ' || conrelid::regclass::text, pg_get_constraintdef(oid)
   from pg_constraint where connamespace = 'public'::regnamespace
   union all
   select 'trigger', tgname || ' on ' || tgrelid::regclass::text, pg_get_triggerdef(oid)
   from pg_trigger where not tgisinternal and tgrelid::regclass::text like 'public.%'
   order by 1, 2;
   ```
3. **Repository migration files (`001`–`005`)** already serve as the reproducible schema definition alongside that snapshot.

### C. Explicit Limitations of This Partial Backup Approach
- **NOT a full `pg_dump`:** CSV exports do not preserve PostgreSQL column types, sequences, constraints, triggers, RLS policies, or grants on their own — you must keep the SQL snapshot **plus** `supabase/migrations/001`–`005` together.
- **Supabase Auth NOT backed up:** `auth.users` hashed passwords, Google OAuth credentials, Redirect URLs, and SMTP settings are excluded.
- **Supabase Storage binary files NOT backed up:** Currently live `menu-images` does **not** exist yet (`0` uploaded files), so nothing binary is lost today; once live uploads begin, back them up separately.
- **No automatic Point-in-Time Recovery (PITR)** on the Supabase free tier.
- **Manual restore effort:** Re-importing CSVs after a catastrophic failure takes manual ordering (respecting foreign keys: `profiles` → `addresses` / `orders` → `order_items`).

### D. Tested Rollback Plan for Migration `006`
- **Rollback SQL:** [supabase/proposals/006_rollback_reference.sql](supabase/proposals/006_rollback_reference.sql) *(kept strictly outside `supabase/migrations/` — emergency manual use only)*.
- **Executed & verified in real PostgreSQL 19.0 (`PGlite`):** **`10 passed, 0 failed`**:
  - Restores pre-`006` `daily_tiffin_public_read` policy (`active = true or public.is_admin()`).
  - Removes the 4 `menu_images_*` Storage policies (keeps bucket & uploaded images safe).
  - Restores `create_tiffin_subscription` and `cancel_tiffin_subscription` **verbatim from `005`**.
  - Reverts 4-slot CHECK constraint **when no extra slots exist**, and **safely skips** reverting it when `evening-snacks` / `salads-fruits` rows exist (zero data loss!).
  - Preserves all `37` dishes, `30` addons, and `8` menus cleanly.
  - Forward re-apply of `006` after rollback succeeds cleanly.

### E. Ready for Owner Approval
1. Run the row-count SQL + save CSV/SQL snapshots to `C:\Users\krishna\.moms-magic-backups\`.
2. Explicitly approve running [006_admin_dashboard_upgrades.sql](supabase/migrations/006_admin_dashboard_upgrades.sql) on live **`adrbdmqrhqnprvavxpio`** *(never run `007`)*.
3. *(After live `006` passes `80/80`)* Approve committing & pushing Phase 2 changes to GitHub for Vercel/Render deploy & final verification.
