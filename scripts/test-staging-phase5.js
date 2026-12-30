#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Phase 5 Hosted Staging Verification Suite
 * Strictly locked to moms-magic-staging (cgoyeohykdtbfceiyluc).
 * Hard-blocks live production project (adrbdmqrhqnprvavxpio).
 * NEVER prints passwords, tokens, or API keys.
 *
 * Verifies:
 *   - Exact delivery fee threshold at ₹198 (fee 30), ₹199 (fee 0), ₹200 (fee 0) on BOTH delivery.js & place_order RPC
 *   - Confirmed delivery schedule immutability when admin edits future menu window & price
 *   - Complete Phase 3 auth regression on staging (wrong password, login, refresh, logout)
 *   - Full Address CRUD (save, edit, read, isolate from Customer B, delete)
 *   - Full Order workflow (place, customisations, idempotency, state transitions, cancel blocked once preparing)
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ALLOWED_REF = "cgoyeohykdtbfceiyluc";
const LIVE_REF = "adrbdmqrhqnprvavxpio";
const ROOT = path.resolve(__dirname, "..");
const ENV_FILE = path.join(os.homedir(), ".moms-magic-staging", "staging.env");

const kv = {};
for (const raw of fs.readFileSync(ENV_FILE, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
  const l = raw.trim();
  if (!l || l.startsWith("#")) continue;
  const i = l.indexOf("=");
  if (i > 0) kv[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}

const STAGING_URL = (kv.STAGING_SUPABASE_URL || "").replace(/\/+$/, "");
const ANON_KEY = (kv.STAGING_SUPABASE_ANON_KEY || "").trim();
const hostRef = new URL(STAGING_URL).hostname.split(".")[0].toLowerCase();
if (hostRef === LIVE_REF || hostRef !== ALLOWED_REF) {
  console.error(`HARD BLOCK: target "${hostRef}" is NOT allowed.`);
  process.exit(2);
}

// Load frontend delivery.js into VM
const dWin = {};
vm.runInContext(
  fs.readFileSync(path.join(ROOT, "landing-page/assets/data/delivery.js"), "utf8"),
  vm.createContext({ window: dWin, Intl, Date, Math, Number, String, Array, RegExp, console })
);

let passed = 0, failed = 0;
const runId = crypto.randomBytes(4).toString("hex");
function check(label, ok, detail = "") {
  if (ok) { console.log(`  PASS  ${label}`); passed++; }
  else { console.error(`  FAIL  ${label}${detail ? " — " + String(detail).slice(0, 260) : ""}`); failed++; }
}

async function api(urlPath, { method = "GET", token = null, body = undefined, headers = {} } = {}) {
  const h = { apikey: ANON_KEY, Authorization: "Bearer " + (token || ANON_KEY), ...headers };
  let payload = body;
  if (body !== undefined && typeof body !== "string") {
    h["Content-Type"] = h["Content-Type"] || "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(STAGING_URL + urlPath, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

async function signIn(email, password) {
  const r = await api("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
  if (r.status !== 200 || !r.json?.access_token) throw new Error(`Auth failed (HTTP ${r.status})`);
  return { token: r.json.access_token, refreshToken: r.json.refresh_token, userId: r.json.user.id, email: r.json.user.email };
}

async function main() {
  console.log(`\n=== Phase 5 Hosted Staging Verification (ref: ${hostRef}, run: ${runId}) ===`);

  // 1. Frontend delivery fee boundaries
  const fe = dWin.MomsMagicDelivery;
  check("Frontend delivery.js fee: ₹198 -> ₹30, ₹199 -> ₹0, ₹200 -> ₹0",
    fe.getDeliveryFee(198) === 30 && fe.getDeliveryFee(199) === 0 && fe.getDeliveryFee(200) === 0);

  // 2. Phase 3 auth regression on hosted staging
  const badAuth = await api("/auth/v1/token?grant_type=password", {
    method: "POST", body: { email: kv.STAGING_CUSTOMER_A_EMAIL, password: "wrong-password-12345" }
  });
  check("Staging auth rejects wrong password (HTTP 400)", badAuth.status === 400);

  const admin = await signIn(kv.STAGING_ADMIN_EMAIL, kv.STAGING_ADMIN_PASSWORD);
  const custA = await signIn(kv.STAGING_CUSTOMER_A_EMAIL, kv.STAGING_CUSTOMER_A_PASSWORD);
  const custB = await signIn(kv.STAGING_CUSTOMER_B_EMAIL, kv.STAGING_CUSTOMER_B_PASSWORD);
  check("Staging auth signs in Admin, Customer A & Customer B", true);

  const refreshed = await api("/auth/v1/token?grant_type=refresh_token", {
    method: "POST", body: { refresh_token: custA.refreshToken }
  });
  check("Staging auth refresh token succeeds", refreshed.status === 200 && Boolean(refreshed.json?.access_token));
  if (refreshed.json?.access_token) custA.token = refreshed.json.access_token;

  // 3. Server-side delivery fee boundary (₹198, ₹199, ₹200) using temp dishes
  const dishIds = [`p5-198-${runId}`, `p5-199-${runId}`, `p5-200-${runId}`];
  const prices = [198, 199, 200];
  for (let i = 0; i < 3; i++) {
    await api("/rest/v1/dishes", {
      method: "POST", token: admin.token,
      body: { id: dishIds[i], name: `Fee Test ${prices[i]}`, price: prices[i], cuisine: "North Indian Home", meal_type: "Individual meal", categories: ["lunch"], diet_type: "veg", available: true, is_sample_data: true }
    });
  }

  for (const [idx, expectedFee] of [[0, 30], [1, 0], [2, 0]]) {
    const r = await api("/rest/v1/rpc/place_order", {
      method: "POST", token: custA.token,
      body: {
        p_payload: {
          idempotency_key: `p5-fee-${runId}-${prices[idx]}`,
          customer_name: "Customer A", customer_email: custA.email, customer_phone: "9876543210",
          delivery_address: "Room 101, Phase 5", tip_amount: 0,
          items: [{ dish_id: dishIds[idx], quantity: 1 }]
        }
      }
    });
    check(`Server place_order fee: ₹${prices[idx]} -> delivery_fee=₹${expectedFee}, total=₹${prices[idx] + expectedFee}`,
      r.status === 200 && r.json?.subtotal === prices[idx] && r.json?.delivery_fee === expectedFee && r.json?.total_amount === prices[idx] + expectedFee,
      r.text);
  }

  // 4. Address CRUD + cross-user isolation
  const aCreate = await api("/rest/v1/addresses", {
    method: "POST", token: custA.token, headers: { Prefer: "return=representation" },
    body: { user_id: custA.userId, label: "Hostel", recipient_name: "A Test", phone: "9876543210", full_address: `Room 5-${runId}`, area: "Lucknow Test", is_default: false }
  });
  const addrId = aCreate.json?.[0]?.id;
  check("Customer A creates saved address", aCreate.status === 201 && Boolean(addrId), aCreate.text);

  const aEdit = await api(`/rest/v1/addresses?id=eq.${addrId}`, {
    method: "PATCH", token: custA.token, headers: { Prefer: "return=representation" },
    body: { label: "PG", area: "Updated Area" }
  });
  check("Customer A edits own address", aEdit.status === 200 && aEdit.json?.[0]?.label === "PG", aEdit.text);

  const bSeeAddr = await api(`/rest/v1/addresses?id=eq.${addrId}&select=id`, { token: custB.token });
  check("Customer B cannot see Customer A's address", bSeeAddr.status === 200 && bSeeAddr.json?.length === 0);

  const aDel = await api(`/rest/v1/addresses?id=eq.${addrId}`, { method: "DELETE", token: custA.token });
  check("Customer A deletes own temporary address", aDel.status === 200 || aDel.status === 204);

  // 5. Full order state transitions (pending -> confirmed -> preparing -> delivered)
  const ordRes = await api("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.token,
    body: {
      p_payload: {
        idempotency_key: `p5-flow-${runId}`,
        customer_name: "Customer A", customer_email: custA.email, customer_phone: "9876543210",
        delivery_address: "Room 101, Phase 5",
        items: [{ dish_id: dishIds[0], quantity: 1, customisations: { rotis: 3, salad: true } }]
      }
    }
  });
  const ordId = ordRes.json?.id;
  const dupRes = await api("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.token,
    body: {
      p_payload: {
        idempotency_key: `p5-flow-${runId}`,
        customer_name: "Customer A", customer_email: custA.email, customer_phone: "9876543210",
        delivery_address: "Room 101, Phase 5",
        items: [{ dish_id: dishIds[0], quantity: 1 }]
      }
    }
  });
  check("Order placed & duplicate idempotency retry blocked", ordRes.status === 200 && dupRes.json?.duplicate === true && dupRes.json?.id === ordId);

  const itemsRead = await api(`/rest/v1/order_items?order_id=eq.${ordId}&select=dish_name,quantity,unit_total_price`, { token: custA.token });
  check("Order line items snapshot saved & readable by owner", itemsRead.status === 200 && itemsRead.json?.length === 1);

  await api(`/rest/v1/orders?id=eq.${ordId}`, { method: "PATCH", token: admin.token, body: { order_status: "confirmed" } });
  await api(`/rest/v1/orders?id=eq.${ordId}`, { method: "PATCH", token: admin.token, body: { order_status: "preparing" } });
  const cAfterPrep = await api("/rest/v1/rpc/cancel_order", { method: "POST", token: custA.token, body: { p_order_id: ordId } });
  check("Customer cannot cancel once Admin sets order to preparing", cAfterPrep.status >= 400 && /cancellation window closed/i.test(cAfterPrep.text));

  const deliv = await api(`/rest/v1/orders?id=eq.${ordId}`, { method: "PATCH", token: admin.token, headers: { Prefer: "return=representation" }, body: { order_status: "delivered", payment_status: "paid" } });
  check("Admin transitions order to delivered + COD paid", deliv.status === 200 && deliv.json?.[0]?.order_status === "delivered" && deliv.json?.[0]?.payment_status === "paid");

  // 6. Confirmed delivery schedule immutability when admin edits future menu window & price
  const schedDate = "2027-03-08";
  await api("/rest/v1/daily_tiffin_menus?on_conflict=menu_date,slot", {
    method: "POST", token: admin.token, headers: { Prefer: "resolution=merge-duplicates" },
    body: { menu_date: schedDate, slot: "lunch", title: "Immut Lunch", base_price: 120, default_roti_count: 2, items: [{ name: "Dal" }], delivery_slots: ["12:00 PM - 2:00 PM"], active: true, status: "published", available_portions: 5, is_sample_data: true }
  });
  const sub = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custA.token,
    body: { p_payload: { idempotency_key: `p5-imm-${runId}`, customer_name: "A", customer_email: custA.email, delivery_address: "R1", delivery_time: "12:00 PM - 2:00 PM", menu_date: schedDate, start_date: schedDate, plan_type: "one-day", slots: [{ slot: "lunch" }] } }
  });
  const subId = sub.json?.id;
  await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${schedDate}&slot=eq.lunch`, {
    method: "PATCH", token: admin.token, body: { delivery_slots: ["1:00 PM - 3:00 PM"], base_price: 444 }
  });
  const subRead = await api(`/rest/v1/tiffin_subscriptions?id=eq.${subId}&select=delivery_time,per_day_price`, { token: custA.token });
  check("Confirmed delivery window & agreed price unchanged after admin edits menu",
    subRead.status === 200 && subRead.json?.[0]?.delivery_time === "12:00 PM - 2:00 PM" && subRead.json?.[0]?.per_day_price === 120,
    subRead.text);

  // Logout regression check
  const tempUser = await signIn(kv.STAGING_CUSTOMER_B_EMAIL, kv.STAGING_CUSTOMER_B_PASSWORD);
  const out = await api("/auth/v1/logout", { method: "POST", token: tempUser.token });
  check("Staging auth logout succeeds (HTTP 204)", out.status === 204 || out.status === 200, `HTTP ${out.status}`);

  // 7. Cleanup temporary dishes & future menu
  for (const id of dishIds) {
    await api(`/rest/v1/dishes?id=eq.${id}`, { method: "DELETE", token: admin.token });
  }
  await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${schedDate}`, { method: "DELETE", token: admin.token });
  console.log(`  INFO  Temporary fee dishes & ${schedDate} menu deleted cleanly.`);

  console.log(`\nPhase 5 Staging Summary: ${passed} passed, ${failed} failed (project ref: ${hostRef})`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => { console.error("FATAL:", e.message); process.exit(1); });
