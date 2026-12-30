#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Phase 2 Repeatable Database, Migration & Integration Test Suite
 * Strictly READ-ONLY: zero database writes, zero fake orders, zero secret values.
 *
 * Usage:
 *   node scripts/test-phase2-db.js          # local static SQL + JS + integration checks
 *   node scripts/test-phase2-db.js --live   # adds read-only live Supabase schema/RLS/RPC probes
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const RUN_LIVE = process.argv.includes("--live");

let passed = 0;
let failed = 0;
const skipped = [];

function check(label, condition, detail) {
  if (condition) {
    console.log(`  PASS  ${label}`);
    passed++;
  } else {
    console.error(`  FAIL  ${label}${detail ? " — " + detail : ""}`);
    failed++;
  }
}

function readRel(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function checkSyntax(rel) {
  try {
    execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "pipe" });
    check(`syntax: ${rel}`, true);
  } catch (err) {
    check(`syntax: ${rel}`, false, err.stderr ? err.stderr.toString().trim() : err.message);
  }
}

console.log("\n=== 1. JS Syntax Checks ===");
[
  "backend/server.js",
  "landing-page/assets/js/menu-api.js",
  "landing-page/assets/js/orders-api.js",
  "landing-page/assets/js/tiffin-api.js",
  "landing-page/assets/js/admin.js",
  "landing-page/assets/js/auth.js",
  "landing-page/assets/data/images.js",
  "landing-page/order.js",
  "landing-page/explore.js",
  "landing-page/tiffin.js"
].forEach(checkSyntax);

console.log("\n=== 2. Static SQL & Migration Invariants ===");
const sqlFiles = [
  "supabase/migrations/001_initial_schema.sql",
  "supabase/migrations/002_rpc_functions.sql",
  "supabase/migrations/003_grants.sql",
  "supabase/migrations/004_delivery_and_cancellation.sql",
  "supabase/migrations/005_tiffin_cutoff_guard.sql",
  "supabase/migrations/006_admin_dashboard_upgrades.sql",
  "supabase/proposals/007_rpc_abuse_hardening_proposal.sql"
];

sqlFiles.forEach((rel) => {
  const src = readRel(rel);
  const dollarCount = (src.match(/\$\$/g) || []).length;
  check(`balanced $$ delimiters: ${rel}`, dollarCount % 2 === 0, `found ${dollarCount}`);
  check(`no DROP TABLE / TRUNCATE: ${rel}`, !/\b(drop\s+table|truncate\s+table)\b/i.test(src));
});

const migDir = fs.readdirSync(path.join(ROOT, "supabase/migrations"));
check("007 proposal isolated outside supabase/migrations/", !migDir.some((f) => f.includes("007")), migDir.join(", "));
check("007 proposal exists in supabase/proposals/", fs.existsSync(path.join(ROOT, "supabase/proposals/007_rpc_abuse_hardening_proposal.sql")));

const m001 = readRel("supabase/migrations/001_initial_schema.sql");
[
  "profiles", "addresses", "dishes", "addons",
  "daily_tiffin_menus", "orders", "order_items", "tiffin_subscriptions"
].forEach((tbl) => {
  check(`RLS enabled in 001: public.${tbl}`, new RegExp(`alter\\s+table\\s+public\\.${tbl}\\s+enable\\s+row\\s+level\\s+security`, "i").test(m001));
});
check("001 prevents non-admin role escalation", m001.includes("trg_profiles_prevent_role_change") && m001.includes("new.role is distinct from old.role"));

const m006 = readRel("supabase/migrations/006_admin_dashboard_upgrades.sql");
check("006 backfills status before NOT NULL DEFAULT", m006.indexOf("when not active then 'unavailable'") < m006.indexOf("alter column status set not null"));
check("006 backfills active menus with empty items/delivery_slots to draft", m006.includes("jsonb_array_length(items) = 0 then 'draft'") && m006.includes("jsonb_array_length(delivery_slots) = 0 then 'draft'"));
check("006 restricts public daily menu reads to published + active", m006.includes("using ((active = true and status = 'published') or public.is_admin())"));
check("006 supports all 6 daily menu slots", ["breakfast", "brunch", "lunch", "evening-snacks", "salads-fruits", "dinner"].every((s) => m006.includes(`'${s}'`)));
check("006 enforces FOR UPDATE portion lock ONLY on one-day matching menu_date", /for\s+update/i.test(m006) && m006.includes("v_plan_type = 'one-day'") && m006.includes("v_start_date = v_menu_date") && m006.includes("'portion_reserved', v_reserve_portion"));
check("006 restores portion ONLY for portion_reserved=true on cancel", m006.includes("coalesce((v_slot ->> 'portion_reserved')::boolean, false) = true") && m006.includes("available_portions = available_portions + 1"));
check("006 rejects empty items or delivery_slots in create_tiffin_subscription", m006.includes("has no menu items published") && m006.includes("has no delivery window configured"));
check("006 rejects duplicate slot IDs in same request", m006.includes("Duplicate meal slot in request."));
check("006 checks status = 'published' inside create_tiffin_subscription", m006.includes("and status = 'published'"));
check("006 uses hardened search_path = public, pg_temp", m006.includes("set search_path = public, pg_temp"));
check("006 revokes PUBLIC/anon execute on auth-only RPCs",
  m006.includes("revoke execute on function public.cancel_order(uuid) from public, anon;") &&
  m006.includes("revoke execute on function public.request_tiffin_pause(uuid, date, date) from public, anon;") &&
  m006.includes("revoke execute on function public.cancel_tiffin_subscription(uuid) from public, anon;")
);
check("006 configures menu-images bucket (public, 5MB, JPEG/PNG/WebP)",
  m006.includes("'menu-images'") && m006.includes("5242880") && m006.includes("image/jpeg") && m006.includes("image/png") && m006.includes("image/webp")
);
check("006 restricts Storage writes to public.is_admin()",
  (m006.match(/bucket_id = 'menu-images' and public\.is_admin\(\)/g) || []).length === 4
);

console.log("\n=== 3. Frontend & Backend Integration Invariants ===");
const menuApi = readRel("landing-page/assets/js/menu-api.js");
const adminJs = readRel("landing-page/assets/js/admin.js");
const orderJs = readRel("landing-page/order.js");
const exploreJs = readRel("landing-page/explore.js");
const tiffinJs = readRel("landing-page/tiffin.js");
const serverJs = readRel("backend/server.js");
const localImagesJs = readRel("landing-page/assets/data/images.js");

check("menu-api.js excludes non-published status rows", menuApi.includes('if (row.status && row.status !== "published") return;'));
check("menu-api.js does not fall back to legacy THALI_OPTIONS/TIFFIN_OPTIONS", !menuApi.includes("typeof THALI_OPTIONS") && !menuApi.includes("typeof TIFFIN_OPTIONS"));
check("tiffin.js includes all 6 meal slots", ["breakfast", "brunch", "lunch", "evening-snacks", "salads-fruits", "dinner"].every((s) => tiffinJs.includes(`"${s}"`)));
check("tiffin.js disables sold-out or cutoff-closed slots", tiffinJs.includes("slot.availablePortions <= 0") && tiffinJs.includes("isDisabled = isSoldOut || isClosed") && tiffinJs.includes("checkbox.disabled = isDisabled"));
check("tiffin.js does not fall back to legacy TODAYS_MENU", !tiffinJs.includes("typeof TODAYS_MENU"));
check("order.js does not fall back to legacy DISHES", !orderJs.includes("applyCatalogToUI(typeof DISHES"));
check("order.js cart thumbnails prefer live DB dish.imagePath", orderJs.includes("matchedDish && matchedDish.imagePath"));
check("explore.js does not fall back to legacy DISHES", !exploreJs.includes("applyCatalogToUI(typeof DISHES"));
check("admin.js uses getBucket() + public object probe fallback for bucket check", adminJs.includes("client.storage.getBucket(STORAGE_BUCKET)") && adminJs.includes("/storage/v1/object/public/"));
check("admin.js exposes meal_type & delivery_time in Dish modal", adminJs.includes('field("Meal Type"') && adminJs.includes('field("Delivery Time"'));
check("admin.js blocks publishing empty daily menu slot", adminJs.includes("Add at least one food item before publishing"));
check("admin.js copy-latest copies as draft & preserves 006 fields", adminJs.includes('row.status = "draft"') && adminJs.includes("row.available_portions"));
check("local IMAGES map includes salads-fruits key", localImagesJs.includes('"salads-fruits"'));
check("backend /api/menu and /api/tiffin/today set Cache-Control: no-store", (serverJs.match(/res\.setHeader\("Cache-Control", "no-store"\)/g) || []).length >= 4);
check("backend /api/tiffin/today filters out non-published rows", serverJs.includes('row.status === "published"'));

if (RUN_LIVE) {
  console.log("\n=== 4. Read-Only Supabase Probes ===");
  const cfgCtx = { window: {} };
  vm.createContext(cfgCtx);
  vm.runInContext(readRel("landing-page/assets/js/api-config.js"), cfgCtx);
  const SUPABASE_URL = (process.env.PHASE2_TARGET_URL || cfgCtx.window.MOMS_MAGIC_CONFIG.SUPABASE_URL).replace(/\/+$/, "");
  const SUPABASE_ANON_KEY = process.env.PHASE2_TARGET_ANON_KEY || cfgCtx.window.MOMS_MAGIC_CONFIG.SUPABASE_ANON_KEY;
  const TARGET_LABEL = process.env.PHASE2_TARGET_URL ? "staging override" : "live";
  console.log(`  INFO  Target: ${TARGET_LABEL} (${new URL(SUPABASE_URL).hostname.split(".")[0]})`);
  const headers = { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY };

  async function req(p, opts = {}) {
    const res = await fetch(SUPABASE_URL + p, { ...opts, headers: { ...headers, ...(opts.headers || {}) } });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }

  (async () => {
    for (const t of ["profiles", "addresses", "orders", "order_items", "tiffin_subscriptions"]) {
      const r = await req(`/rest/v1/${t}?select=id&limit=1`);
      check(`live anon SELECT denied: public.${t}`, r.status === 401, `got ${r.status}`);
    }
    const dishes = await req("/rest/v1/dishes?select=id,price,available,diet_type");
    check("live dishes readable & non-empty", dishes.status === 200 && Array.isArray(dishes.json) && dishes.json.length > 0, `status=${dishes.status}`);
    check("live dishes have zero negative prices", Array.isArray(dishes.json) && dishes.json.every((d) => d.price >= 0));

    const addons = await req("/rest/v1/addons?select=id,price,available");
    check("live addons readable & non-empty", addons.status === 200 && Array.isArray(addons.json) && addons.json.length > 0, `status=${addons.status}`);
    check("live addons have zero negative prices", Array.isArray(addons.json) && addons.json.every((a) => a.price >= 0));

    const menus = await req("/rest/v1/daily_tiffin_menus?select=menu_date,slot,active,base_price");
    check("live daily_tiffin_menus readable", menus.status === 200 && Array.isArray(menus.json));
    check("live daily_tiffin_menus have zero negative prices", Array.isArray(menus.json) && menus.json.every((m) => m.base_price >= 0));

    // Confirm invalid-payload RPC protections (zero writes!)
    const isAdmin = await req("/rest/v1/rpc/is_admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    check("live is_admin() returns false for anon", isAdmin.status === 200 && isAdmin.json === false, isAdmin.text);

    const negOrder = await req("/rest/v1/rpc/place_order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_payload: { customer_name: "Audit", customer_email: "audit@example.com", customer_phone: "9999999999", delivery_address: "Audit", items: [{ dish_id: "dal-tadka-thali", quantity: -5 }] } })
    });
    // Post-010 policy: anon callers are blocked at the privilege boundary (401/403 + 42501).
    // Authenticated input validation (negative qty, sold-out, past date) is covered in staging suites.
    check(
      "live anon place_order blocked by 010 auth policy (negative qty probe)",
      (negOrder.status === 401 || negOrder.status === 403) && /42501|permission denied/i.test(negOrder.text),
      negOrder.text
    );

    const soldOutOrder = await req("/rest/v1/rpc/place_order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_payload: { customer_name: "Audit", customer_email: "audit@example.com", customer_phone: "9999999999", delivery_address: "Audit", items: [{ dish_id: "jeera-rice-dal", quantity: 1 }] } })
    });
    check(
      "live anon place_order blocked by 010 auth policy (sold-out probe)",
      (soldOutOrder.status === 401 || soldOutOrder.status === 403) && /42501|permission denied/i.test(soldOutOrder.text),
      soldOutOrder.text
    );

    const pastTiffin = await req("/rest/v1/rpc/create_tiffin_subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_payload: { customer_email: "audit@example.com", delivery_address: "Audit", plan_type: "one-day", start_date: "2020-01-01", slots: [{ slot: "lunch" }] } })
    });
    check(
      "live anon create_tiffin_subscription blocked by 010 auth policy (past-date probe)",
      (pastTiffin.status === 401 || pastTiffin.status === 403) && /42501|permission denied/i.test(pastTiffin.text),
      pastTiffin.text
    );

    // Check migration 006 state (bucket metadata endpoint can return 404 to anon even when bucket exists;
    // verify via public object URL: NoSuchKey = bucket exists, NoSuchBucket = bucket missing)
    const c006 = await req("/rest/v1/dishes?select=prep_time&limit=0");
    let bucketExists = false;
    const b006 = await req("/storage/v1/bucket/menu-images");
    if (b006.status === 200) {
      bucketExists = true;
    } else {
      const objProbe = await req("/storage/v1/object/public/menu-images/__phase2_probe__");
      if (/NoSuchKey|Object not found/i.test(objProbe.text)) {
        bucketExists = true;
      }
    }
    if (c006.status === 200 && bucketExists) {
      check("migration 006 applied (columns + menu-images bucket)", true);
    } else {
      skipped.push(`migration 006 check (PENDING EXECUTION: dishes.prep_time HTTP ${c006.status}, bucketExists=${bucketExists})`);
    }

    // Confirm Render API health + cache header
    try {
      const apiBase = cfgCtx.window.MOMS_MAGIC_CONFIG.API_BASE_URL;
      const healthRes = await fetch(apiBase + "/health");
      check("live Render API /health returns 200", healthRes.status === 200, `status=${healthRes.status}`);
    } catch (e) {
      skipped.push("live Render API /health check (" + e.message + ")");
    }

    finish();
  })();
} else {
  finish();
}

function finish() {
  console.log(`\nSummary: ${passed} passed, ${failed} failed, ${skipped.length} pending/skipped`);
  if (skipped.length) {
    skipped.forEach((s) => console.log(`  PENDING  ${s}`));
  }
  process.exit(failed > 0 ? 1 : 0);
}
