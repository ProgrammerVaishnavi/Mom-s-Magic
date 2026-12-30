#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Phase 2 Supabase STAGING Integration Test Suite
 *
 * Reads configuration from environment variables or a private env file OUTSIDE
 * this Git repository and OUTSIDE landing-page/:
 *   Default path: %USERPROFILE%/.moms-magic-staging/staging.env
 *
 * Safety guarantees:
 *   - NEVER logs passwords, access tokens, or full API keys.
 *   - NEVER accepts or uses a service_role / secret key.
 *   - HARD-BLOCKS execution if target URL matches live production Supabase.
 *   - Cleans up temporary test dishes, daily menus, and Storage uploads.
 *
 * Usage:
 *   node scripts/test-staging-integration.js --check-config
 *   node scripts/test-staging-integration.js
 *   node scripts/test-staging-integration.js --expect-ref <staging-ref>
 *   node scripts/test-staging-integration.js --env-file "C:\path\to\staging.env"
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const LIVE_PROJECT_REF = "adrbdmqrhqnprvavxpio";
const DEFAULT_ENV_FILE = path.join(os.homedir(), ".moms-magic-staging", "staging.env");
const RESULTS_FILE = path.join(os.homedir(), ".moms-magic-staging", "last-results.json");

const ARGS = process.argv.slice(2);
const CHECK_ONLY = ARGS.includes("--check-config");
const envFileIdx = ARGS.indexOf("--env-file");
const ENV_FILE = envFileIdx >= 0 && ARGS[envFileIdx + 1] ? ARGS[envFileIdx + 1] : DEFAULT_ENV_FILE;
const expectRefIdx = ARGS.indexOf("--expect-ref");
const EXPECTED_REF = expectRefIdx >= 0 && ARGS[expectRefIdx + 1] ? ARGS[expectRefIdx + 1].trim().toLowerCase() : "";

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const lines = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const fileVars = parseEnvFile(ENV_FILE);
function cfg(name) {
  const v = process.env[name] !== undefined && process.env[name] !== "" ? process.env[name] : fileVars[name];
  return (v || "").trim();
}

function isPlaceholder(v) {
  return !v || /REPLACE_WITH_/i.test(v);
}

// Read live URL & public key strictly from api-config.js to enforce the anti-live guard
const cfgCtx = { window: {} };
vm.createContext(cfgCtx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "landing-page/assets/js/api-config.js"), "utf8"), cfgCtx);
const LIVE_URL = String(cfgCtx.window.MOMS_MAGIC_CONFIG.SUPABASE_URL || "").replace(/\/+$/, "").toLowerCase();
const LIVE_ANON_KEY = String(cfgCtx.window.MOMS_MAGIC_CONFIG.SUPABASE_ANON_KEY || "").trim();

const STAGING_URL = cfg("STAGING_SUPABASE_URL").replace(/\/+$/, "");
const STAGING_ANON_KEY = cfg("STAGING_SUPABASE_ANON_KEY");
const ADMIN_EMAIL = cfg("STAGING_ADMIN_EMAIL");
const ADMIN_PASSWORD = cfg("STAGING_ADMIN_PASSWORD");
const CUST_A_EMAIL = cfg("STAGING_CUSTOMER_A_EMAIL");
const CUST_A_PASSWORD = cfg("STAGING_CUSTOMER_A_PASSWORD");
const CUST_B_EMAIL = cfg("STAGING_CUSTOMER_B_EMAIL");
const CUST_B_PASSWORD = cfg("STAGING_CUSTOMER_B_PASSWORD");

// Validate config presence WITHOUT leaking any secret values
const missing = [];
for (const [k, v] of [
  ["STAGING_SUPABASE_URL", STAGING_URL],
  ["STAGING_SUPABASE_ANON_KEY", STAGING_ANON_KEY],
  ["STAGING_ADMIN_EMAIL", ADMIN_EMAIL],
  ["STAGING_ADMIN_PASSWORD", ADMIN_PASSWORD],
  ["STAGING_CUSTOMER_A_EMAIL", CUST_A_EMAIL],
  ["STAGING_CUSTOMER_A_PASSWORD", CUST_A_PASSWORD],
  ["STAGING_CUSTOMER_B_EMAIL", CUST_B_EMAIL],
  ["STAGING_CUSTOMER_B_PASSWORD", CUST_B_PASSWORD]
]) {
  if (isPlaceholder(v)) missing.push(k);
}

if (LIVE_ANON_KEY && STAGING_ANON_KEY && STAGING_ANON_KEY === LIVE_ANON_KEY) {
  console.error("HARD BLOCK: STAGING_SUPABASE_ANON_KEY matches the LIVE production publishable key! Replace it with the key from moms-magic-staging.");
  process.exit(2);
}

// Refuse service_role / secret keys immediately
if (/^sb_secret_/i.test(STAGING_ANON_KEY)) {
  console.error("BLOCKED: STAGING_SUPABASE_ANON_KEY looks like a secret/service_role key. Use the public publishable/anon key ONLY.");
  process.exit(2);
}
if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(STAGING_ANON_KEY)) {
  try {
    const payload = JSON.parse(Buffer.from(STAGING_ANON_KEY.split(".")[1], "base64url").toString("utf8"));
    if (payload.role && payload.role !== "anon") {
      console.error(`BLOCKED: Provided JWT key has role="${payload.role}". Only the public "anon" key is allowed.`);
      process.exit(2);
    }
  } catch {}
}

let projectRef = "";
if (!isPlaceholder(STAGING_URL)) {
  let parsed;
  try {
    parsed = new URL(STAGING_URL);
  } catch {
    console.error("BLOCKED: STAGING_SUPABASE_URL is not a valid URL.");
    process.exit(2);
  }
  if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".supabase.co")) {
    console.error("BLOCKED: STAGING_SUPABASE_URL must be an https://<project-ref>.supabase.co URL.");
    process.exit(2);
  }
  projectRef = parsed.hostname.split(".")[0].toLowerCase();
  if (projectRef === LIVE_PROJECT_REF || STAGING_URL.toLowerCase() === LIVE_URL) {
    console.error("HARD BLOCK: STAGING_SUPABASE_URL points to the LIVE production database! Refusing to run.");
    process.exit(2);
  }
  if (EXPECTED_REF && projectRef !== EXPECTED_REF) {
    console.error(`HARD BLOCK: Staging project ref "${projectRef}" does not match --expect-ref "${EXPECTED_REF}".`);
    process.exit(2);
  }
}

console.log(`Config file: ${ENV_FILE} (${fs.existsSync(ENV_FILE) ? "found" : "not found"})`);
if (projectRef) console.log(`Target Supabase project ref: ${projectRef} (verified NOT live)`);

if (missing.length > 0) {
  console.error("\nMissing staging configuration variables:");
  missing.forEach((k) => console.error(`  - ${k}`));
  console.error("\nFill in your private staging env file locally (never paste passwords into chat) and re-run.");
  process.exit(1);
}

if (CHECK_ONLY) {
  console.log("PASS  Staging config is complete, uses a public key, and is verified NOT live.");
  process.exit(0);
}

// ============================================================================
// Helpers (strictly safe logging — never print Authorization headers or passwords)
// ============================================================================
let passed = 0;
let failed = 0;
const findings = [];
const runId = crypto.randomBytes(4).toString("hex");

function record(section, label, ok, detail) {
  const entry = { section, label, status: ok ? "PASS" : "FAIL", detail: detail ? String(detail).slice(0, 260) : "" };
  findings.push(entry);
  if (ok) {
    passed++;
    console.log(`  PASS  ${label}`);
  } else {
    failed++;
    console.error(`  FAIL  ${label}${entry.detail ? " — " + entry.detail : ""}`);
  }
}

function note(msg) {
  console.log(`  INFO  ${msg}`);
}

function todayIST(offsetDays = 0) {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000 + offsetDays * 86400000);
  return ist.toISOString().slice(0, 10);
}

async function api(urlPath, { method = "GET", token = null, headers = {}, body = undefined } = {}) {
  const h = {
    apikey: STAGING_ANON_KEY,
    Authorization: "Bearer " + (token || STAGING_ANON_KEY),
    ...headers
  };
  let payload = body;
  if (body !== undefined && !(body instanceof Buffer) && !(body instanceof Uint8Array) && typeof body !== "string") {
    h["Content-Type"] = h["Content-Type"] || "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(STAGING_URL + urlPath, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, json, text };
}

async function signIn(email, password) {
  const r = await api("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password }
  });
  if (r.status !== 200 || !r.json || !r.json.access_token || !r.json.user) {
    throw new Error(`Sign-in failed (HTTP ${r.status}): ${r.json?.error_description || r.json?.msg || "check email/password/Auto Confirm"}`);
  }
  return { token: r.json.access_token, userId: r.json.user.id, email: r.json.user.email };
}

// Tiny valid image buffers with real magic bytes
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
const TINY_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
  0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
  0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
  0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
  0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32,
  0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x09, 0xff, 0xc4, 0x00, 0x14, 0x10, 0x01, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
  0x37, 0xff, 0xd9
]);
// Minimal valid 1x1 lossy WebP
const TINY_WEBP = Buffer.from(
  "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
  "base64"
);

// Track resources for clean teardown
const cleanup = {
  storagePaths: [],
  dishIds: [],
  menuDates: []
};

let admin, custA, custB;

async function main() {
  console.log(`\n=== Mom's Magic Staging Integration Tests (ref: ${projectRef}, run: ${runId}) ===`);

  // --------------------------------------------------------------------------
  // 1. Target verification & schema / migration 006 checks (read-only first!)
  // --------------------------------------------------------------------------
  console.log("\n--- Section 1: Schema, Tables, Migration 006 & Seed Data ---");
  for (const tbl of ["profiles", "addresses", "dishes", "addons", "daily_tiffin_menus", "orders", "order_items", "tiffin_subscriptions"]) {
    const r = await api(`/rest/v1/${tbl}?select=*&limit=1`);
    if (["dishes", "addons", "daily_tiffin_menus"].includes(tbl)) {
      record("schema", `public.${tbl} readable by anon`, r.status === 200, `HTTP ${r.status}`);
    } else {
      record("schema", `public.${tbl} blocked for anon`, r.status === 401, `HTTP ${r.status}`);
    }
  }

  // Migration 006 columns
  const colChecks = [
    ["dishes", "prep_time,serving_size"],
    ["orders", "cancel_reason"],
    ["daily_tiffin_menus", "description,image_url,available_portions,status"]
  ];
  for (const [tbl, cols] of colChecks) {
    const r = await api(`/rest/v1/${tbl}?select=${cols}&limit=0`);
    record("migration006", `006 columns exist on public.${tbl} (${cols})`, r.status === 200 || r.status === 401, `HTTP ${r.status} ${r.text}`);
  }

  // Seed data presence
  const seedDishes = await api("/rest/v1/dishes?select=id");
  const seedAddons = await api("/rest/v1/addons?select=id");
  const seedMenus = await api("/rest/v1/daily_tiffin_menus?select=menu_date,slot,status");
  const dishCount = Array.isArray(seedDishes.json) ? seedDishes.json.length : 0;
  const addonCount = Array.isArray(seedAddons.json) ? seedAddons.json.length : 0;
  const menuCount = Array.isArray(seedMenus.json) ? seedMenus.json.length : 0;
  note(`Staging row counts visible to anon: dishes=${dishCount}, addons=${addonCount}, published_menus=${menuCount}`);

  // Confirm auth-only RPCs deny anon
  for (const [rpc, body] of [
    ["cancel_order", { p_order_id: "00000000-0000-0000-0000-000000000000" }],
    ["request_tiffin_pause", { p_subscription_id: "00000000-0000-0000-0000-000000000000", p_pause_from: todayIST(2), p_pause_to: todayIST(2) }],
    ["cancel_tiffin_subscription", { p_subscription_id: "00000000-0000-0000-0000-000000000000" }]
  ]) {
    const r = await api(`/rest/v1/rpc/${rpc}`, { method: "POST", body });
    record("rpc", `anon EXECUTE denied on ${rpc}`, r.status === 401 || r.status === 403 || /permission denied/i.test(r.text), `HTTP ${r.status} ${r.text}`);
  }

  const anonIsAdmin = await api("/rest/v1/rpc/is_admin", { method: "POST", body: {} });
  record("rpc", "is_admin() === false for anon", anonIsAdmin.status === 200 && anonIsAdmin.json === false, anonIsAdmin.text);

  // --------------------------------------------------------------------------
  // 2. Authentication (real GoTrue JWTs for Admin, Customer A, Customer B)
  // --------------------------------------------------------------------------
  console.log("\n--- Section 2: Real GoTrue Authentication & Roles ---");
  try {
    admin = await signIn(ADMIN_EMAIL, ADMIN_PASSWORD);
    record("auth", "Admin signed in via GoTrue", true);
  } catch (e) {
    record("auth", "Admin signed in via GoTrue", false, e.message);
  }
  try {
    custA = await signIn(CUST_A_EMAIL, CUST_A_PASSWORD);
    record("auth", "Customer A signed in via GoTrue", true);
  } catch (e) {
    record("auth", "Customer A signed in via GoTrue", false, e.message);
  }
  try {
    custB = await signIn(CUST_B_EMAIL, CUST_B_PASSWORD);
    record("auth", "Customer B signed in via GoTrue", true);
  } catch (e) {
    record("auth", "Customer B signed in via GoTrue", false, e.message);
  }

  if (!admin || !custA || !custB) {
    console.error("\nCannot proceed with authenticated tests until all 3 staging accounts can sign in.");
    saveResults();
    process.exit(1);
  }

  const distinctAccounts = new Set([admin.userId, custA.userId, custB.userId]).size === 3;
  record("auth", "All 3 staging accounts are distinct users", distinctAccounts);

  const rAdminRole = await api("/rest/v1/rpc/is_admin", { method: "POST", token: admin.token, body: {} });
  const rCustARole = await api("/rest/v1/rpc/is_admin", { method: "POST", token: custA.token, body: {} });
  const rCustBRole = await api("/rest/v1/rpc/is_admin", { method: "POST", token: custB.token, body: {} });
  record("auth", "is_admin() === true for Admin", rAdminRole.status === 200 && rAdminRole.json === true, rAdminRole.text);
  record("auth", "is_admin() === false for Customer A", rCustARole.status === 200 && rCustARole.json === false, rCustARole.text);
  record("auth", "is_admin() === false for Customer B", rCustBRole.status === 200 && rCustBRole.json === false, rCustBRole.text);

  // Confirm orders.cancel_reason via admin select
  const cancelReasonCol = await api("/rest/v1/orders?select=cancel_reason&limit=0", { token: admin.token });
  record("migration006", "orders.cancel_reason accessible to Admin", cancelReasonCol.status === 200, `HTTP ${cancelReasonCol.status} ${cancelReasonCol.text}`);

  // Confirm menu-images bucket exists & is public.
  // Note: Supabase RLS on storage.buckets can return 404 NoSuchBucket to non-service_role keys even when
  // the bucket exists; confirm via public object URL probe (NoSuchKey = bucket exists & public).
  const bucketRes = await api("/storage/v1/bucket/menu-images", { token: admin.token });
  if (bucketRes.status === 200 && bucketRes.json) {
    record("storage", "menu-images bucket exists & is public", bucketRes.json.public === true, `HTTP ${bucketRes.status}`);
    record("storage", "menu-images file_size_limit === 5242880", bucketRes.json.file_size_limit === 5242880, String(bucketRes.json.file_size_limit));
    const mimes = bucketRes.json.allowed_mime_types || [];
    record("storage", "menu-images allows JPEG, PNG, WebP only",
      ["image/jpeg", "image/png", "image/webp"].every((m) => mimes.includes(m)) && mimes.length === 3,
      JSON.stringify(mimes));
  } else {
    const objProbe = await fetch(`${STAGING_URL}/storage/v1/object/public/menu-images/__stg_probe__`);
    const objProbeText = await objProbe.text();
    const existsViaPublic = objProbe.status === 200 || /NoSuchKey|Object not found/i.test(objProbeText);
    record("storage", "menu-images bucket exists (via public object probe; bucket metadata restricted to service_role)",
      existsViaPublic, `bucket HTTP ${bucketRes.status}, objProbe HTTP ${objProbe.status} ${objProbeText}`);
  }

  // --------------------------------------------------------------------------
  // 3. Storage Tests (JPEG, PNG, WebP, Public Read, Non-Admin Deny, Invalid/Oversized)
  // --------------------------------------------------------------------------
  console.log("\n--- Section 3: Supabase Storage (menu-images) ---");
  const uploadedUrls = {};
  for (const [ext, mime, buf] of [
    ["jpg", "image/jpeg", TINY_JPEG],
    ["png", "image/png", TINY_PNG],
    ["webp", "image/webp", TINY_WEBP]
  ]) {
    const objPath = `staging-test/${runId}.${ext}`;
    const up = await api(`/storage/v1/object/menu-images/${objPath}`, {
      method: "POST",
      token: admin.token,
      headers: { "Content-Type": mime, "x-upsert": "true" },
      body: buf
    });
    const ok = up.status === 200 || up.status === 201;
    record("storage", `Admin uploads valid ${ext.toUpperCase()}`, ok, `HTTP ${up.status} ${up.text}`);
    if (ok) {
      cleanup.storagePaths.push(objPath);
      const pubUrl = `/storage/v1/object/public/menu-images/${objPath}`;
      uploadedUrls[ext] = STAGING_URL + pubUrl;
      const getPub = await fetch(uploadedUrls[ext]);
      record("storage", `Customer/anon can view uploaded ${ext.toUpperCase()}`, getPub.status === 200, `HTTP ${getPub.status}`);
    }
  }

  // Customer A upload / update / delete blocked
  const custUp = await api(`/storage/v1/object/menu-images/staging-test/${runId}-cust.png`, {
    method: "POST",
    token: custA.token,
    headers: { "Content-Type": "image/png" },
    body: TINY_PNG
  });
  record("storage", "Non-admin (Customer A) upload rejected", custUp.status === 400 || custUp.status === 401 || custUp.status === 403, `HTTP ${custUp.status} ${custUp.text}`);

  if (cleanup.storagePaths.length > 0) {
    const targetObj = cleanup.storagePaths[0];
    const custOver = await api(`/storage/v1/object/menu-images/${targetObj}`, {
      method: "PUT",
      token: custA.token,
      headers: { "Content-Type": "image/jpeg" },
      body: TINY_JPEG
    });
    record("storage", "Non-admin (Customer A) overwrite rejected", custOver.status === 400 || custOver.status === 401 || custOver.status === 403, `HTTP ${custOver.status} ${custOver.text}`);

    const custDel = await api(`/storage/v1/object/menu-images/${targetObj}`, {
      method: "DELETE",
      token: custA.token
    });
    // Supabase returns 200 [] OR 400/403 when RLS blocks delete; verify file still exists publicly!
    const stillThere = await fetch(STAGING_URL + `/storage/v1/object/public/menu-images/${targetObj}`);
    record("storage", "Non-admin (Customer A) delete blocked (file persists)", stillThere.status === 200, `delete HTTP ${custDel.status}, get HTTP ${stillThere.status}`);
  }

  // Invalid MIME type rejected (even for Admin)
  const badMime = await api(`/storage/v1/object/menu-images/staging-test/${runId}-bad.txt`, {
    method: "POST",
    token: admin.token,
    headers: { "Content-Type": "text/plain" },
    body: Buffer.from("not an image")
  });
  record("storage", "Invalid MIME type (text/plain) rejected", badMime.status >= 400, `HTTP ${badMime.status} ${badMime.text}`);

  const badSvg = await api(`/storage/v1/object/menu-images/staging-test/${runId}-bad.svg`, {
    method: "POST",
    token: admin.token,
    headers: { "Content-Type": "image/svg+xml" },
    body: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>")
  });
  record("storage", "Invalid MIME type (image/svg+xml) rejected", badSvg.status >= 400, `HTTP ${badSvg.status} ${badSvg.text}`);

  // Oversized file (> 5 MB) rejected
  const oversized = Buffer.alloc(5 * 1024 * 1024 + 102400, 0x42);
  const bigUp = await api(`/storage/v1/object/menu-images/staging-test/${runId}-big.png`, {
    method: "POST",
    token: admin.token,
    headers: { "Content-Type": "image/png" },
    body: oversized
  });
  record("storage", "Oversized file (> 5 MB) rejected", bigUp.status >= 400, `HTTP ${bigUp.status} ${bigUp.text}`);

  // --------------------------------------------------------------------------
  // 4. RLS Privilege & Mutation Checks
  // --------------------------------------------------------------------------
  console.log("\n--- Section 4: RLS Role Escalation & Admin Mutation Guards ---");
  const escA = await api(`/rest/v1/profiles?id=eq.${custA.userId}`, {
    method: "PATCH",
    token: custA.token,
    headers: { Prefer: "return=representation" },
    body: { role: "admin" }
  });
  record("rls", "Customer A blocked from escalating own role to admin", escA.status >= 400 || /not allowed/i.test(escA.text), `HTTP ${escA.status} ${escA.text}`);

  const escCheck = await api("/rest/v1/rpc/is_admin", { method: "POST", token: custA.token, body: {} });
  record("rls", "Customer A is_admin() remains false after escalation attempt", escCheck.status === 200 && escCheck.json === false);

  const custDishIns = await api("/rest/v1/dishes", {
    method: "POST",
    token: custA.token,
    body: {
      id: `hack-dish-${runId}`,
      name: "Hack",
      price: 1,
      cuisine: "North Indian Home",
      meal_type: "Individual meal",
      categories: ["breakfast"],
      diet_type: "veg",
      available: true
    }
  });
  record("rls", "Customer A blocked from inserting into public.dishes (RLS)",
    custDishIns.status === 403 || /row-level security/i.test(custDishIns.text),
    `HTTP ${custDishIns.status} ${custDishIns.text}`);

  const custMenuIns = await api("/rest/v1/daily_tiffin_menus", {
    method: "POST",
    token: custA.token,
    body: { menu_date: todayIST(29), slot: "lunch", title: "Hack", base_price: 1, active: true, status: "published", items: ["x"], delivery_slots: ["1:00 PM - 2:00 PM"] }
  });
  record("rls", "Customer A blocked from inserting into public.daily_tiffin_menus (RLS)",
    custMenuIns.status === 403 || /row-level security/i.test(custMenuIns.text),
    `HTTP ${custMenuIns.status} ${custMenuIns.text}`);

  // --------------------------------------------------------------------------
  // 5. Menu Integration (Dish CRUD + Image + All 6 Daily Menu Slots + Draft Visibility)
  // --------------------------------------------------------------------------
  console.log("\n--- Section 5: Menu Integration (Dishes, Image URL, 6 Slots, Drafts) ---");
  const testDishId = `staging-test-dish-${runId}`;
  const testDishImg = uploadedUrls.png || uploadedUrls.jpg || null;
  const insDish = await api("/rest/v1/dishes", {
    method: "POST",
    token: admin.token,
    headers: { Prefer: "return=representation" },
    body: {
      id: testDishId,
      name: `Staging Test Thali ${runId}`,
      description: "Temporary staging integration test dish",
      cuisine: "North Indian Home",
      meal_type: "Individual meal",
      categories: ["lunch"],
      delivery_time: "30 mins",
      prep_time: "20 mins",
      serving_size: "1 Thali",
      price: 120,
      diet_type: "veg",
      available: true,
      image_path: testDishImg,
      is_sample_data: true
    }
  });
  record("menu", "Admin creates dish with 006 metadata & uploaded image URL", insDish.status === 201, `HTTP ${insDish.status} ${insDish.text}`);
  if (insDish.status === 201) cleanup.dishIds.push(testDishId);

  const pubDishRead = await api(`/rest/v1/dishes?id=eq.${testDishId}&select=id,name,price,image_path,prep_time,serving_size`);
  record("menu", "Customer/anon sees new dish & uploaded image URL",
    pubDishRead.status === 200 && Array.isArray(pubDishRead.json) && pubDishRead.json.length === 1 && pubDishRead.json[0].image_path === testDishImg,
    pubDishRead.text);

  const editDish = await api(`/rest/v1/dishes?id=eq.${testDishId}`, {
    method: "PATCH",
    token: admin.token,
    headers: { Prefer: "return=representation" },
    body: { name: `Staging Test Thali Edited ${runId}`, price: 120 }
  });
  record("menu", "Admin edits dish", editDish.status === 200, `HTTP ${editDish.status} ${editDish.text}`);
  const editedRead = await api(`/rest/v1/dishes?id=eq.${testDishId}&select=name`);
  record("menu", "Edited dish name appears immediately for customers",
    editedRead.status === 200 && editedRead.json?.[0]?.name === `Staging Test Thali Edited ${runId}`,
    editedRead.text);

  // Test all 6 meal slots + draft/unavailable hidden + invalid slot rejected
  const menuDate6 = todayIST(20);
  cleanup.menuDates.push(menuDate6);
  const sixSlots = ["breakfast", "brunch", "lunch", "evening-snacks", "salads-fruits", "dinner"];
  for (let i = 0; i < sixSlots.length; i++) {
    const slot = sixSlots[i];
    const rowStatus = i === 1 ? "draft" : i === 2 ? "unavailable" : "published";
    const rowActive = rowStatus !== "unavailable";
    const mRes = await api("/rest/v1/daily_tiffin_menus", {
      method: "POST",
      token: admin.token,
      headers: { Prefer: "return=representation" },
      body: {
        menu_date: menuDate6,
        slot,
        title: `Test ${slot}`,
        description: `Staging test for ${slot}`,
        base_price: 100,
        default_roti_count: 2,
        items: [`Item for ${slot}`],
        delivery_slots: ["1:00 PM - 2:00 PM"],
        active: rowActive,
        status: rowStatus,
        available_portions: 5,
        is_sample_data: true
      }
    });
    record("menu", `Admin creates slot "${slot}" (status=${rowStatus})`, mRes.status === 201, `HTTP ${mRes.status} ${mRes.text}`);
  }

  const badSlot = await api("/rest/v1/daily_tiffin_menus", {
    method: "POST",
    token: admin.token,
    body: { menu_date: menuDate6, slot: "midnight", title: "Invalid", base_price: 100, items: ["x"], delivery_slots: ["1 AM"], active: true, status: "published" }
  });
  record("menu", 'Invalid slot "midnight" rejected by CHECK constraint', badSlot.status >= 400, `HTTP ${badSlot.status}`);

  const anonMenus = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${menuDate6}&select=slot,status,active`);
  const visibleSlots = (anonMenus.json || []).map((r) => r.slot);
  record("menu", "Draft & unavailable menus hidden from anon/customers",
    anonMenus.status === 200 && visibleSlots.length === 4 && !visibleSlots.includes("brunch") && !visibleSlots.includes("lunch"),
    JSON.stringify(visibleSlots));

  const custMenus = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${menuDate6}&select=slot,status`, { token: custA.token });
  record("menu", "Draft & unavailable menus hidden from Customer A",
    custMenus.status === 200 && (custMenus.json || []).length === 4,
    JSON.stringify(custMenus.json));

  const adminMenus = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${menuDate6}&select=slot,status`, { token: admin.token });
  record("menu", "Admin sees ALL 6 menus (including draft & unavailable)",
    adminMenus.status === 200 && (adminMenus.json || []).length === 6,
    JSON.stringify(adminMenus.json));

  // --------------------------------------------------------------------------
  // 6. Database Transactions: Pricing, Fees, Idempotency & Cross-User Isolation
  // --------------------------------------------------------------------------
  console.log("\n--- Section 6: Server-Side Pricing, Idempotency & Customer Isolation ---");

  // Customer A saves own address (exact public.addresses columns from 001_initial_schema.sql)
  const addrA = await api("/rest/v1/addresses", {
    method: "POST",
    token: custA.token,
    headers: { Prefer: "return=representation" },
    body: {
      user_id: custA.userId,
      label: "Hostel",
      recipient_name: "Customer A Staging",
      phone: "9876543210",
      full_address: `Room 101, Staging Hostel (${runId})`,
      area: "Test Area",
      is_default: false
    }
  });
  record("rls", "Customer A inserts own address", addrA.status === 201, `HTTP ${addrA.status} ${addrA.text}`);
  const addrAId = addrA.json?.[0]?.id;

  // Order under ₹199 with spoofed price/total/delivery_fee (must be ignored!)
  const idemOrder1 = `stg-ord-${runId}-1`;
  const ordA1 = await api("/rest/v1/rpc/place_order", {
    method: "POST",
    token: custA.token,
    body: {
      p_payload: {
        idempotency_key: idemOrder1,
        customer_name: "Customer A Staging",
        customer_email: custA.email,
        customer_phone: "9876543210",
        delivery_address: "Room 101, Staging Hostel",
        tip_amount: 25,
        delivery_fee: 0,      // SPOOFED
        total_amount: 1,      // SPOOFED
        subtotal: 1,          // SPOOFED
        items: [{ dish_id: testDishId, quantity: 1, price: 1, unit_total_price: 1 }]
      }
    }
  });
  record("tx", "place_order calculates ₹120 + ₹30 fee + ₹25 tip = ₹175 (ignores spoofed totals)",
    ordA1.status === 200 && ordA1.json?.subtotal === 120 && ordA1.json?.delivery_fee === 30 && ordA1.json?.total_amount === 175,
    ordA1.text);
  const orderA1Id = ordA1.json?.id;

  // Duplicate idempotency retry
  const ordA1Dup = await api("/rest/v1/rpc/place_order", {
    method: "POST",
    token: custA.token,
    body: {
      p_payload: {
        idempotency_key: idemOrder1,
        customer_name: "Customer A Staging",
        customer_email: custA.email,
        customer_phone: "9876543210",
        delivery_address: "Room 101, Staging Hostel",
        tip_amount: 25,
        items: [{ dish_id: testDishId, quantity: 1 }]
      }
    }
  });
  record("tx", "Duplicate order retry returns duplicate:true & same order ID",
    ordA1Dup.status === 200 && ordA1Dup.json?.duplicate === true && ordA1Dup.json?.id === orderA1Id,
    ordA1Dup.text);

  // Order >= ₹199 gets free delivery
  const ordA2 = await api("/rest/v1/rpc/place_order", {
    method: "POST",
    token: custA.token,
    body: {
      p_payload: {
        idempotency_key: `stg-ord-${runId}-2`,
        customer_name: "Customer A Staging",
        customer_email: custA.email,
        customer_phone: "9876543210",
        delivery_address: "Room 101, Staging Hostel",
        items: [{ dish_id: testDishId, quantity: 2 }]
      }
    }
  });
  record("tx", "place_order >= ₹199 (₹240) gives delivery_fee=0",
    ordA2.status === 200 && ordA2.json?.subtotal === 240 && ordA2.json?.delivery_fee === 0 && ordA2.json?.total_amount === 240,
    ordA2.text);

  // Cross-user isolation: Customer B sees 0 of A's rows
  if (addrAId) {
    const bAddr = await api(`/rest/v1/addresses?id=eq.${addrAId}&select=id`, { token: custB.token });
    record("rls", "Customer B cannot read Customer A's address", bAddr.status === 200 && Array.isArray(bAddr.json) && bAddr.json.length === 0, bAddr.text);
  }
  if (orderA1Id) {
    const bOrd = await api(`/rest/v1/orders?id=eq.${orderA1Id}&select=id`, { token: custB.token });
    record("rls", "Customer B cannot read Customer A's order", bOrd.status === 200 && Array.isArray(bOrd.json) && bOrd.json.length === 0, bOrd.text);

    const bItems = await api(`/rest/v1/order_items?order_id=eq.${orderA1Id}&select=id`, { token: custB.token });
    record("rls", "Customer B cannot read Customer A's order_items", bItems.status === 200 && Array.isArray(bItems.json) && bItems.json.length === 0, bItems.text);

    const bCancel = await api("/rest/v1/rpc/cancel_order", { method: "POST", token: custB.token, body: { p_order_id: orderA1Id } });
    record("rls", "Customer B cannot cancel Customer A's order", bCancel.status >= 400 && /not found/i.test(bCancel.text), bCancel.text);

    const aProfileFromB = await api(`/rest/v1/profiles?id=eq.${custA.userId}&select=id,email`, { token: custB.token });
    record("rls", "Customer B cannot read Customer A's profile", aProfileFromB.status === 200 && Array.isArray(aProfileFromB.json) && aProfileFromB.json.length === 0, aProfileFromB.text);

    const admOrd = await api(`/rest/v1/orders?id=eq.${orderA1Id}&select=id,cancel_reason`, { token: admin.token });
    record("rls", "Admin can read Customer A's order", admOrd.status === 200 && admOrd.json?.length === 1, admOrd.text);

    // Customer A cancels own fresh order (<10 min)
    const aCancel = await api("/rest/v1/rpc/cancel_order", { method: "POST", token: custA.token, body: { p_order_id: orderA1Id } });
    record("tx", "Customer A cancels own fresh order (<10 min)", aCancel.status === 200 && aCancel.json?.order_status === "cancelled", aCancel.text);
  }

  // --------------------------------------------------------------------------
  // 7. Real Concurrent HTTP Race, Rollback, Cancel Restore & Multi-Day Isolation
  // --------------------------------------------------------------------------
  console.log("\n--- Section 7: Concurrency Race, Rollback, Cancel Restore & Weekly/Monthly ---");
  const raceDate = todayIST(21);
  cleanup.menuDates.push(raceDate);
  const setupMenus = [
    { slot: "lunch", available_portions: 1, title: "Race Lunch" },
    { slot: "evening-snacks", available_portions: 1, title: "Rollback Snack" },
    { slot: "dinner", available_portions: 0, title: "Sold Out Dinner" },
    { slot: "breakfast", available_portions: 2, title: "Multi-Day Breakfast" }
  ];
  for (const m of setupMenus) {
    await api("/rest/v1/daily_tiffin_menus", {
      method: "POST",
      token: admin.token,
      body: {
        menu_date: raceDate,
        slot: m.slot,
        title: m.title,
        base_price: 100,
        default_roti_count: 2,
        items: ["Staging Item"],
        delivery_slots: ["1:00 PM - 2:00 PM"],
        active: true,
        status: "published",
        available_portions: m.available_portions,
        is_sample_data: true
      }
    });
  }

  // TRUE concurrent HTTP race for last 1 portion of raceDate / lunch!
  const [raceA, raceB] = await Promise.all([
    api("/rest/v1/rpc/create_tiffin_subscription", {
      method: "POST",
      token: custA.token,
      body: {
        p_payload: {
          idempotency_key: `stg-race-${runId}-a`,
          customer_name: "Customer A",
          customer_email: custA.email,
          delivery_address: "Room 101",
          menu_date: raceDate,
          start_date: raceDate,
          plan_type: "one-day",
          slots: [{ slot: "lunch" }]
        }
      }
    }),
    api("/rest/v1/rpc/create_tiffin_subscription", {
      method: "POST",
      token: custB.token,
      body: {
        p_payload: {
          idempotency_key: `stg-race-${runId}-b`,
          customer_name: "Customer B",
          customer_email: custB.email,
          delivery_address: "Room 202",
          menu_date: raceDate,
          start_date: raceDate,
          plan_type: "one-day",
          slots: [{ slot: "lunch" }]
        }
      }
    })
  ]);
  const winners = [];
  if (raceA.status === 200) winners.push({ who: "A", user: custA, subId: raceA.json?.id });
  if (raceB.status === 200) winners.push({ who: "B", user: custB, subId: raceB.json?.id });
  const losers = [];
  if (raceA.status !== 200) losers.push(raceA);
  if (raceB.status !== 200) losers.push(raceB);

  const afterRace = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${raceDate}&slot=eq.lunch&select=available_portions`, { token: admin.token });
  const lunchAfterRace = afterRace.json?.[0]?.available_portions;
  record("concurrency", "Concurrent race for last 1 portion: EXACTLY 1 succeeds, 1 gets sold-out",
    winners.length === 1 && losers.length === 1 && /sold out/i.test(losers[0].text) && lunchAfterRace === 0,
    `winners=${winners.length}, lunchAfter=${lunchAfterRace}, loser=${losers[0]?.text}`);

  // Winner's subscription hidden from loser + cancel restores exactly once
  if (winners.length === 1) {
    const w = winners[0];
    const other = w.who === "A" ? custB : custA;
    const otherRead = await api(`/rest/v1/tiffin_subscriptions?id=eq.${w.subId}&select=id`, { token: other.token });
    record("rls", "Other customer cannot read winner's tiffin subscription", otherRead.status === 200 && Array.isArray(otherRead.json) && otherRead.json.length === 0, otherRead.text);

    const otherCancel = await api("/rest/v1/rpc/cancel_tiffin_subscription", { method: "POST", token: other.token, body: { p_subscription_id: w.subId } });
    record("rls", "Other customer cannot cancel winner's tiffin subscription", otherCancel.status >= 400 && /not found/i.test(otherCancel.text), otherCancel.text);

    const c1 = await api("/rest/v1/rpc/cancel_tiffin_subscription", { method: "POST", token: w.user.token, body: { p_subscription_id: w.subId } });
    const afterC1 = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${raceDate}&slot=eq.lunch&select=available_portions`, { token: admin.token });
    record("tx", "Cancel one-day plan restores portion 0 → 1", c1.status === 200 && afterC1.json?.[0]?.available_portions === 1, `status=${c1.status}, qty=${afterC1.json?.[0]?.available_portions}`);

    const c2 = await api("/rest/v1/rpc/cancel_tiffin_subscription", { method: "POST", token: w.user.token, body: { p_subscription_id: w.subId } });
    const afterC2 = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${raceDate}&slot=eq.lunch&select=available_portions`, { token: admin.token });
    record("tx", "Double cancel rejected & does NOT double-restore portion", c2.status >= 400 && /already cancelled/i.test(c2.text) && afterC2.json?.[0]?.available_portions === 1, `status=${c2.status}, qty=${afterC2.json?.[0]?.available_portions}`);
  }

  // Transaction rollback: evening-snacks (1 left) + dinner (0 left)
  const rollbackRes = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST",
    token: custA.token,
    body: {
      p_payload: {
        idempotency_key: `stg-rb-${runId}`,
        customer_name: "Customer A",
        customer_email: custA.email,
        delivery_address: "Room 101",
        menu_date: raceDate,
        start_date: raceDate,
        plan_type: "one-day",
        slots: [{ slot: "evening-snacks" }, { slot: "dinner" }]
      }
    }
  });
  const afterRb = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${raceDate}&slot=eq.evening-snacks&select=available_portions`, { token: admin.token });
  record("tx", "Multi-slot sold-out failure rolls back slot 1 (stays 1)",
    rollbackRes.status >= 400 && /sold out/i.test(rollbackRes.text) && afterRb.json?.[0]?.available_portions === 1,
    `err=${rollbackRes.text}, snacksAfter=${afterRb.json?.[0]?.available_portions}`);

  // Weekly & monthly subscriptions MUST NOT decrement single menu_date portions
  const wk = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST",
    token: custA.token,
    body: {
      p_payload: {
        idempotency_key: `stg-wk-${runId}`,
        customer_name: "Customer A",
        customer_email: custA.email,
        delivery_address: "Room 101",
        menu_date: raceDate,
        start_date: raceDate,
        plan_type: "weekly",
        weekdays: [1, 2, 3, 4, 5, 6],
        slots: [{ slot: "breakfast" }]
      }
    }
  });
  const mo = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST",
    token: custB.token,
    body: {
      p_payload: {
        idempotency_key: `stg-mo-${runId}`,
        customer_name: "Customer B",
        customer_email: custB.email,
        delivery_address: "Room 202",
        menu_date: raceDate,
        start_date: raceDate,
        plan_type: "monthly",
        weekdays: [1, 2, 3, 4, 5, 6],
        slots: [{ slot: "breakfast" }]
      }
    }
  });
  const afterMulti = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${raceDate}&slot=eq.breakfast&select=available_portions`, { token: admin.token });
  record("tx", "Weekly & monthly plans do NOT consume single menu_date portions (stays 2)",
    wk.status === 200 && mo.status === 200 && afterMulti.json?.[0]?.available_portions === 2,
    `wk=${wk.status}, mo=${mo.status}, breakfastAfter=${afterMulti.json?.[0]?.available_portions}`);

  if (wk.status === 200 && wk.json?.id) {
    const wkCancel = await api("/rest/v1/rpc/cancel_tiffin_subscription", { method: "POST", token: custA.token, body: { p_subscription_id: wk.json.id } });
    const afterWkCancel = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${raceDate}&slot=eq.breakfast&select=available_portions`, { token: admin.token });
    record("tx", "Cancelling weekly plan does NOT inflate portion count (stays 2)",
      wkCancel.status === 200 && afterWkCancel.json?.[0]?.available_portions === 2,
      `qty=${afterWkCancel.json?.[0]?.available_portions}`);
  }

  // --------------------------------------------------------------------------
  // 8. Cleanup temporary test records (dish, menus, storage files)
  // --------------------------------------------------------------------------
  console.log("\n--- Section 8: Cleanup Temporary Test Artifacts ---");
  for (const id of cleanup.dishIds) {
    const d = await api(`/rest/v1/dishes?id=eq.${id}`, { method: "DELETE", token: admin.token });
    record("cleanup", `Admin deletes test dish ${id}`, d.status === 200 || d.status === 204, `HTTP ${d.status}`);
  }
  for (const dt of cleanup.menuDates) {
    const d = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${dt}`, { method: "DELETE", token: admin.token });
    record("cleanup", `Admin deletes test daily menus for ${dt}`, d.status === 200 || d.status === 204, `HTTP ${d.status}`);
  }
  if (cleanup.storagePaths.length > 0) {
    const d = await api("/storage/v1/object/menu-images", {
      method: "DELETE",
      token: admin.token,
      body: { prefixes: cleanup.storagePaths }
    });
    record("cleanup", `Admin deletes ${cleanup.storagePaths.length} test Storage files`, d.status === 200, `HTTP ${d.status}`);
  }

  note("Test orders, address, and tiffin subscriptions remain ONLY under your dedicated staging test accounts in moms-magic-staging (expected: RLS keeps order/subscription audit history non-deletable).");

  saveResults();
  console.log(`\nSummary: ${passed} passed, ${failed} failed (project ref: ${projectRef})`);
  process.exit(failed > 0 ? 1 : 0);
}

function saveResults() {
  try {
    fs.mkdirSync(path.dirname(RESULTS_FILE), { recursive: true });
    fs.writeFileSync(RESULTS_FILE, JSON.stringify({
      ranAt: new Date().toISOString(),
      projectRef,
      runId,
      passed,
      failed,
      findings
    }, null, 2));
  } catch {}
}

main().catch((err) => {
  console.error("FATAL:", err.message);
  saveResults();
  process.exit(1);
});
