# Mom's Magic — Map-Based Structured Address System Report

> Implemented and tested locally without modifying the live database, existing migrations (`001`–`010`), production environment, or committing/pushing/deploying.

---

## 1. Existing `public.addresses` Schema Audit

Audited [001_initial_schema.sql](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/supabase/migrations/001_initial_schema.sql):
- **Existing columns:** `id`, `user_id`, `label` (`Home`/`Hostel`/`PG`/`Other`), `recipient_name`, `phone`, `full_address`, `area`, `is_default`, `created_at`, `updated_at`.
- **Existing RLS (already strong, preserved untouched):**
  - `addresses_select_own_or_admin` (`auth.uid() = user_id or public.is_admin()`)
  - `addresses_insert_own` (`auth.uid() = user_id`)
  - `addresses_update_own` (`auth.uid() = user_id`)
  - `addresses_delete_own` (`auth.uid() = user_id`)
- **Snapshot integrity:** Confirmed orders (`orders.delivery_address`) and tiffin plans (`tiffin_subscriptions.delivery_address`) store **independent text snapshots**. Editing or deleting a saved address never mutates past orders or plans.

### Backward-Compatible Migration Proposal (NOT Applied)
- **Proposal:** [supabase/proposals/011_structured_addresses_proposal.sql](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/supabase/proposals/011_structured_addresses_proposal.sql)
  - Adds nullable/defaulted columns only: `details jsonb default '{}'`, `city text default 'Lucknow'`, `pincode text` (`^\d{6}$`), `landmark text`, `delivery_instructions text`, `latitude double precision` (`-90..90`), `longitude double precision` (`-180..180`), `in_lucknow boolean` (nullable for legacy rows).
  - Preserves all existing rows and RLS policies 100% intact.
- **Rollback:** [supabase/proposals/011_structured_addresses_rollback.sql](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/supabase/proposals/011_structured_addresses_rollback.sql)
- **Pre-`011` compatibility:** [orders-api.js](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/assets/js/orders-api.js) queries extended columns first and falls back cleanly to base v1.0 columns on Postgres `42703` (`undefined_column`). The UI works seamlessly **right now** even before `011` is approved.

---

## 2. Architecture & Security Design

- **Private Geoapify Map Tile Proxy ([backend/server.js](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/backend/server.js)):**
  - Added `GET /api/location/tile/:z/:x/:y.png` (`tileLimiter`: `180 req/min` per IP, zoom strictly restricted to `10..19`, `x/y` bounds validated, `7s` abort timeout, `Cache-Control: public, max-age=86400`).
  - **No browser-visible Geoapify key required** — `GEOAPIFY_API_KEY` stays 100% private on Render / `backend/.env`.
  - *(Optional future optimization: if Render free-tier bandwidth ever grows heavy, you may create a **separate HTTP-referrer-restricted** Geoapify tile key strictly limited to your Vercel domain for direct CDN tile loading.)*
- **CSP Update ([vercel.json](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/vercel.json)):**
  - Added `https://cdn.jsdelivr.net` to `style-src` for Leaflet CSS (`script-src` already allowed `cdn.jsdelivr.net`).
  - Added `https://moms-magic-api.onrender.com` to `img-src` for proxied map tiles.
- **Privacy & Policy:**
  - Zero automatic GPS prompt — `navigator.geolocation.getCurrentPosition()` fires **only** when the user explicitly clicks **Use Current Location** (`maximumAge: 0`).
  - Pin drag / map click reverse geocoding is debounced (`700ms`) and cached by rounded `lat,lon` (`4` decimals) to stay inside free-tier limits.
  - Approximate Lucknow badges explicitly state: *"Approximate match in Lucknow — final serviceability confirmed at checkout."*
  - Header location changes **never** overwrite saved addresses.
  - Saving an address **never** places an order automatically — customer must select an address and confirm checkout.
  - Required attribution displayed: `© Geoapify | © OpenStreetMap contributors`.
  - Manual-entry fallback automatically displays if Leaflet CDN or map tiles are unavailable.

---

## 3. UI & Checkout Integration

- **Reusable module:** [address-manager.js](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/assets/js/address-manager.js) & [address-manager.css](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/assets/css/address-manager.css)
  - **Saved Address Selection Panel:** `+ Add a new address` button (form hidden by default), category SVG icon (**Home**, **Hostel**, **PG**, **Other**), formatted address, recipient contact, Lucknow badge, **Edit**, **Delete** with inline confirmation (`Delete? → Confirm / Cancel`), terracotta selected border + `✓ Selected`.
  - **Responsive Map Address Editor Modal:**
    - Desktop (`>= 900px`): interactive **Leaflet.js** map left + locality card & attribution below map; structured form right.
    - Mobile (`< 900px`): map top (`248px`), structured form below, full-width bottom **Save Address** bar (`95dvh` rounded sheet on `< 480px`).
    - Structured dynamic fields:
      - **Home:** Flat / House number, Building name, Floor (optional)
      - **Hostel:** Hostel name, College / University (optional), Room number, Floor (optional)
      - **PG:** PG accommodation name, Room number, Floor (optional)
      - **Other:** Building / Location name, Address details
      - **Common:** Area / Locality, City, PIN code (6 digits), Nearby landmark (optional), Delivery instructions (optional), Recipient full name, Mobile number.
- **Integrated into all 3 ordering flows:**
  - [order.html](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/order.html) / [order.js](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/order.js) — cart drawer Step 2 Select Delivery Address panel.
  - [explore.html](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/explore.html) / [explore.js](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/explore.js) — `Choose saved / Map` picker button above `#checkout-address`.
  - [tiffin.html](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/tiffin.html) / [tiffin.js](file:///c:/Users/krishna/OneDrive/Desktop/Mom's%20Magic/landing-page/tiffin.js) — `Choose saved / Map` picker button above `#delivery-address`.

---

## 4. Test Results

| Suite | Result | Verified |
|---|---|---|
| `node scripts/test-address-system.js` | **`24/24 passed`** | `011` proposal/rollback isolated outside `migrations/`; CSP allows Leaflet CSS & Render tiles; **0** direct Geoapify URLs / `apiKey=` in frontend; CSS braces balanced (`84/84`); HTML wiring on all 3 pages; backend tile proxy rejects invalid zoom/x (`400`) & serves real Lucknow PNG tile (`HTTP 200`, `3,171 bytes`); real Chrome QA opens Map Editor (4 pills), swaps dynamic fields for Hostel/PG/Other, blocks empty required fields & invalid PIN, saves Hostel address cleanly, renders saved card with selected state & formatted text, inline Delete confirmation (`no window.confirm`), mobile `375px` modal zero overflow (`vw=375, sw=375, modalRight=375`), `0` JS runtime errors. |
| `node scripts/test-v11-location.js` | **`25/25 passed`** | Location proxy, Lucknow filtering, `.gitignore`, zero frontend key leaks intact. |
| `node scripts/test-auth-security.js --live` | **`53/53 passed`** | Existing Auth, CSP, Render CORS/auth, and Supabase RLS intact. |

*(Automated CRUD test used synthetic in-memory stubs so zero live/staging records were modified. Live authenticated Supabase CRUD testing of proposal `011` awaits owner approval to run `011` on `moms-magic-staging` first.)*

---

## 5. Files Created / Modified
- **Created:**
  - `supabase/proposals/011_structured_addresses_proposal.sql`
  - `supabase/proposals/011_structured_addresses_rollback.sql`
  - `landing-page/assets/css/address-manager.css`
  - `landing-page/assets/js/address-manager.js`
  - `scripts/test-address-system.js`
  - `ADDRESS_SYSTEM_REPORT.md`
- **Modified:**
  - `backend/server.js`, `vercel.json`, `landing-page/assets/js/orders-api.js`
  - `landing-page/order.html`, `landing-page/order.js`
  - `landing-page/explore.html`, `landing-page/explore.js`
  - `landing-page/tiffin.html`, `landing-page/tiffin.js`
  - `progress.md`

---

## 6. Next Steps (Requires Your Approval)
1. **Optional staging DB test:** Run `supabase/proposals/011_structured_addresses_proposal.sql` on **`moms-magic-staging`** (never live first) to persist structured `details`, `city`, `pincode`, `landmark`, `delivery_instructions`, `latitude`, `longitude`, and `in_lucknow`.
2. **Render env var check:** Confirm `GEOAPIFY_API_KEY` is saved & restarted on Render (`moms-magic-api`) so live autocomplete, reverse geocoding, and map tiles work over HTTPS.
3. **Commit / push / deploy** both v1.2 responsive polish + Map-Based Address System once you review and approve.
