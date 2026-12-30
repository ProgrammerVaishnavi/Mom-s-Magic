/**
 * Mom's Magic — Hosted Staging Verification Suite: Migration 010
 * Enforces Phase 9 Final Checkout Policy (auth required on orders & tiffin plans).
 * Target STRICTLY: moms-magic-staging (cgoyeohykdtbfceiyluc)
 * HARD-BLOCKS live production project (adrbdmqrhqnprvavxpio).
 *
 * Run: node scripts/test-staging-010.js
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { spawn } = require("child_process");

const LIVE_REF = "adrbdmqrhqnprvavxpio";
const EXPECTED_STAGING_REF = "cgoyeohykdtbfceiyluc";
const ENV_PATH = path.join(os.homedir(), ".moms-magic-staging", "staging.env");

function loadEnv() {
  if (!fs.existsSync(ENV_PATH)) throw new Error("Missing staging.env at " + ENV_PATH);
  const out = {};
  for (const line of fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i > 0) out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}

const env = loadEnv();
const URL_BASE = String(env.STAGING_SUPABASE_URL || "").replace(/\/+$/, "");
const ANON_KEY = String(env.STAGING_SUPABASE_ANON_KEY || "").trim();
if (!URL_BASE || URL_BASE.includes(LIVE_REF) || !URL_BASE.includes(EXPECTED_STAGING_REF)) {
  console.error("HARD BLOCK: target must be staging " + EXPECTED_STAGING_REF + " only.");
  process.exit(2);
}

let passed = 0, failed = 0;
function check(label, ok, detail = "") {
  if (ok) { console.log("  PASS ", label); passed++; }
  else { console.error("  FAIL ", label, detail ? "— " + detail : ""); failed++; }
}

async function req(p, { method = "GET", token, body, headers = {} } = {}) {
  const res = await fetch(URL_BASE + p, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: "Bearer " + (token || ANON_KEY),
      "Content-Type": "application/json",
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  return { status: res.status, ok: res.ok, json, text };
}

async function signIn(email, password) {
  const r = await req("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
  if (!r.ok || !r.json || !r.json.access_token) throw new Error("Sign-in failed for " + email + " (" + r.status + ")");
  return r.json;
}

async function testExpressAuthGate() {
  return new Promise((resolve) => {
    const proc = spawn(process.execPath, [path.resolve("backend/server.js")], {
      cwd: path.resolve("."),
      env: { ...process.env, PORT: "3998", SUPABASE_URL: URL_BASE, SUPABASE_ANON_KEY: ANON_KEY },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let done = false;
    const finish = (ok, detail) => {
      if (done) return;
      done = true;
      proc.kill();
      resolve({ ok, detail });
    };
    proc.stdout.on("data", async (d) => {
      if (!d.toString().includes("listening")) return;
      try {
        const oAnon = await fetch("http://127.0.0.1:3998/api/orders", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [] })
        });
        const oBad = await fetch("http://127.0.0.1:3998/api/orders", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer invalid.jwt.token" }, body: JSON.stringify({ items: [] })
        });
        const tAnon = await fetch("http://127.0.0.1:3998/api/tiffin/subscriptions", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({})
        });
        finish(
          oAnon.status === 401 && oBad.status === 401 && tAnon.status === 401,
          `oAnon=${oAnon.status} oBad=${oBad.status} tAnon=${tAnon.status}`
        );
      } catch (e) {
        finish(false, e.message);
      }
    });
    setTimeout(() => finish(false, "Express API timeout"), 8000);
  });
}

(async () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const testDate = "2027-08-05";
  console.log(`\n=== Hosted Staging Verification: Migration 010 (ref: ${EXPECTED_STAGING_REF}, run: ${runId}) ===`);

  const admin = await signIn(env.STAGING_ADMIN_EMAIL, env.STAGING_ADMIN_PASSWORD);
  const custA = await signIn(env.STAGING_CUSTOMER_A_EMAIL, env.STAGING_CUSTOMER_A_PASSWORD);
  const custB = await signIn(env.STAGING_CUSTOMER_B_EMAIL, env.STAGING_CUSTOMER_B_PASSWORD);

  // 1. Guests CAN browse menus
  const anonDishes = await req("/rest/v1/dishes?select=id,name,price,available&limit=5");
  check("Guest (anon) can browse public dishes", anonDishes.ok && Array.isArray(anonDishes.json) && anonDishes.json.length > 0, anonDishes.text);
  const dishId = anonDishes.json.find((d) => d.available).id;

  const anonAddons = await req("/rest/v1/addons?select=id,label,price&limit=5");
  check("Guest (anon) can browse public addons", anonAddons.ok && Array.isArray(anonAddons.json) && anonAddons.json.length > 0, anonAddons.text);

  // Seed temporary future menu as admin
  const menuRes = await req("/rest/v1/daily_tiffin_menus", {
    method: "POST", token: admin.access_token,
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: {
      menu_date: testDate, slot: "lunch", title: "010 Test Lunch",
      base_price: 120, default_roti_count: 4, items: [{ name: "Dal", quantity: "1 bowl" }],
      delivery_slots: ["12:00 PM - 2:00 PM"], active: true, status: "published", available_portions: 5
    }
  });
  check("Admin can publish temporary daily menu", menuRes.ok, menuRes.text);

  const ordPayload = {
    idempotency_key: "o010-anon-" + runId,
    customer_name: "Guest", customer_email: "guest@test.com",
    customer_phone: "9999999999", delivery_address: "Hostel 1",
    items: [{ dish_id: dishId, quantity: 1 }]
  };
  const subPayload = {
    idempotency_key: "t010-anon-" + runId,
    customer_name: "Guest", customer_email: "guest@test.com",
    delivery_address: "Hostel 1", menu_date: testDate, start_date: testDate,
    plan_type: "one-day", slots: [{ slot: "lunch" }]
  };

  // 2. Guests CANNOT place orders or create tiffin subscriptions via direct RPC
  const anonOrd = await req("/rest/v1/rpc/place_order", { method: "POST", body: { p_payload: ordPayload } });
  check("Guest (anon) blocked from place_order RPC", !anonOrd.ok && /401|403/.test(String(anonOrd.status)), `${anonOrd.status}: ${anonOrd.text}`);

  const anonSub = await req("/rest/v1/rpc/create_tiffin_subscription", { method: "POST", body: { p_payload: subPayload } });
  check("Guest (anon) blocked from create_tiffin_subscription RPC", !anonSub.ok && /401|403/.test(String(anonSub.status)), `${anonSub.status}: ${anonSub.text}`);

  // 3. Unauthorized direct table INSERTs rejected
  const anonInsOrd = await req("/rest/v1/orders", {
    method: "POST",
    body: { customer_name: "Guest", customer_email: "g@t.com", customer_phone: "9999999999", delivery_address: "X", subtotal: 10, total_amount: 10 }
  });
  check("Guest direct INSERT into public.orders rejected", !anonInsOrd.ok, `${anonInsOrd.status}: ${anonInsOrd.text}`);

  const anonInsSub = await req("/rest/v1/tiffin_subscriptions", {
    method: "POST",
    body: { delivery_address: "X", menu_date: testDate, start_date: testDate, plan_type: "one-day", per_day_price: 10, scheduled_days: 1, total_price: 10 }
  });
  check("Guest direct INSERT into public.tiffin_subscriptions rejected", !anonInsSub.ok, `${anonInsSub.status}: ${anonInsSub.text}`);

  // 4. Invalid / forged JWT rejected on Supabase RPC
  const badJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDAiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImV4cCI6MTYwMDAwMDAwMH0.invalidsig";
  const badOrd = await req("/rest/v1/rpc/place_order", { method: "POST", token: badJwt, body: { p_payload: ordPayload } });
  check("Invalid/expired JWT rejected by Supabase place_order RPC", !badOrd.ok && badOrd.status === 401, `${badOrd.status}: ${badOrd.text}`);

  const badSub = await req("/rest/v1/rpc/create_tiffin_subscription", { method: "POST", token: badJwt, body: { p_payload: subPayload } });
  check("Invalid/expired JWT rejected by Supabase create_tiffin_subscription RPC", !badSub.ok && badSub.status === 401, `${badSub.status}: ${badSub.text}`);

  // 5. Express API auth gate (missing & invalid JWT -> 401)
  const apiRes = await testExpressAuthGate();
  check("Express API rejects missing/invalid JWT on orders & tiffin (401)", apiRes.ok, apiRes.detail);

  // 6. Authenticated Customer A CAN place orders & tiffin subscriptions, and user_id spoofing is ignored/blocked!
  const authOrd = await req("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.access_token,
    body: { p_payload: {
      idempotency_key: "o010-auth-" + runId,
      user_id: custB.user.id, // spoof attempt — server MUST ignore and bind auth.uid()!
      customer_name: "Cust A", customer_email: env.STAGING_CUSTOMER_A_EMAIL,
      customer_phone: "9999999999", delivery_address: "Hostel 010",
      items: [{ dish_id: dishId, quantity: 1 }]
    }}
  });
  const ordId = authOrd.json && authOrd.json.id;
  check("Authenticated Customer A place_order succeeds", authOrd.ok && Boolean(ordId), authOrd.text);

  const aSees = await req(`/rest/v1/orders?id=eq.${ordId}&select=id,user_id`, { token: custA.access_token });
  const bSees = await req(`/rest/v1/orders?id=eq.${ordId}&select=id`, { token: custB.access_token });
  check("Spoofed user_id ignored — order bound strictly to Customer A (not B)",
    aSees.ok && aSees.json.length === 1 && aSees.json[0].user_id === custA.user.id &&
    bSees.ok && bSees.json.length === 0, `${aSees.text} | ${bSees.text}`);

  const authSub = await req("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custA.access_token,
    body: { p_payload: {
      idempotency_key: "t010-auth-" + runId,
      user_id: custB.user.id, // spoof attempt
      customer_name: "Cust A", customer_email: env.STAGING_CUSTOMER_A_EMAIL,
      delivery_address: "Hostel 010", menu_date: testDate, start_date: testDate,
      plan_type: "one-day", slots: [{ slot: "lunch" }]
    }}
  });
  const subId = authSub.json && authSub.json.id;
  check("Authenticated Customer A create_tiffin_subscription succeeds", authSub.ok && Boolean(subId), authSub.text);

  const aSub = await req(`/rest/v1/customer_tiffin_subscriptions?id=eq.${subId}&select=id,user_id`, { token: custA.access_token });
  const bSub = await req(`/rest/v1/customer_tiffin_subscriptions?id=eq.${subId}&select=id`, { token: custB.access_token });
  check("Spoofed user_id ignored on tiffin plan — bound strictly to Customer A (not B)",
    aSub.ok && aSub.json.length === 1 && aSub.json[0].user_id === custA.user.id &&
    bSub.ok && bSub.json.length === 0, `${aSub.text} | ${bSub.text}`);

  // 7. Customer B cannot read Customer A's private orders directly
  const anonOrders = await req("/rest/v1/orders?select=id&limit=5");
  check("Guest (anon) cannot view private orders", !anonOrders.ok || anonOrders.json.length === 0, anonOrders.text);

  // 8. Admin remains operational (reads order & cancels temporary test order cleanly, deletes temp menu)
  const admOrd = await req(`/rest/v1/orders?id=eq.${ordId}&select=id,order_status`, { token: admin.access_token });
  check("Admin can read authenticated customer order", admOrd.ok && admOrd.json.length === 1, admOrd.text);

  // 9. Open redirect protection unit check (intended return URLs allowed, external blocked)
  const authSandbox = { window: { location: { origin: "https://mom-s-magic-landing-page.vercel.app" } }, URL, URLSearchParams, localStorage: { getItem:()=>null, setItem:()=>{}, removeItem:()=>{} }, sessionStorage: { getItem:()=>null, setItem:()=>{}, removeItem:()=>{} }, document: { addEventListener:()=>{}, querySelectorAll:()=>[] }, console };
  vm.runInNewContext(fs.readFileSync("landing-page/assets/js/auth.js", "utf8"), authSandbox);
  const gsr = authSandbox.window.getSafeReturnUrl;
  check("Safe return URLs allow order/explore/tiffin & block external attacks",
    gsr("order.html") === "order.html" &&
    gsr("explore.html") === "explore.html" &&
    gsr("tiffin.html") === "tiffin.html" &&
    gsr("https://evil.com") === "index.html" &&
    gsr("//evil.com") === "index.html" &&
    gsr("javascript:alert(1)") === "index.html"
  );

  // Clean up: cancel Customer A's fresh test plan (restores portion) & delete temp menu
  if (subId) await req("/rest/v1/rpc/cancel_tiffin_subscription", { method: "POST", token: custA.access_token, body: { p_subscription_id: subId } });
  if (ordId) await req(`/rest/v1/orders?id=eq.${ordId}`, { method: "PATCH", token: admin.access_token, body: { order_status: "cancelled" } });
  await req(`/rest/v1/daily_tiffin_menus?menu_date=eq.${testDate}`, { method: "DELETE", token: admin.access_token });

  console.log(`\nMigration 010 Hosted Staging Summary: ${passed} passed, ${failed} failed (ref: ${EXPECTED_STAGING_REF})`);
  if (failed > 0) process.exit(1);
})();
