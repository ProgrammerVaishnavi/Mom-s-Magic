/**
 * Mom's Magic — Hosted Staging Verification Suite: Migration 009
 * Target STRICTLY: moms-magic-staging (cgoyeohykdtbfceiyluc)
 * HARD-BLOCKS live production project (adrbdmqrhqnprvavxpio).
 *
 * Run: node scripts/test-staging-009.js
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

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

(async () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const testDate = "2027-07-01";
  console.log(`\n=== Hosted Staging Verification: Migration 009 (ref: ${EXPECTED_STAGING_REF}, run: ${runId}) ===`);

  const admin = await signIn(env.STAGING_ADMIN_EMAIL, env.STAGING_ADMIN_PASSWORD);
  const custA = await signIn(env.STAGING_CUSTOMER_A_EMAIL, env.STAGING_CUSTOMER_A_PASSWORD);
  const custB = await signIn(env.STAGING_CUSTOMER_B_EMAIL, env.STAGING_CUSTOMER_B_PASSWORD);

  // 1. Seed temporary future daily menu
  const menuRes = await req("/rest/v1/daily_tiffin_menus", {
    method: "POST",
    token: admin.access_token,
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: {
      menu_date: testDate, slot: "lunch", title: "009 Test Lunch",
      base_price: 120, default_roti_count: 4, items: [{ name: "Dal", quantity: "1 bowl" }],
      delivery_slots: ["12:00 PM - 2:00 PM"], active: true, status: "published", available_portions: 5
    }
  });
  check("Admin seeds temporary future menu for 009 tests", menuRes.ok, menuRes.text);

  // 2. Column-level restrictions & customer_tiffin_subscriptions view
  const cIdem = await req("/rest/v1/tiffin_subscriptions?select=idempotency_key&limit=1", { token: custA.access_token });
  check("Customer REST SELECT idempotency_key denied (42501)", !cIdem.ok && /42501|permission denied/i.test(cIdem.text), cIdem.text);

  const cProc = await req("/rest/v1/tiffin_subscriptions?select=pause_processed_at&limit=1", { token: custA.access_token });
  check("Customer REST SELECT pause_processed_at denied (42501)", !cProc.ok && /42501|permission denied/i.test(cProc.text), cProc.text);

  const aStar = await req("/rest/v1/tiffin_subscriptions?select=id,plan_code,status&limit=5", { token: custA.access_token });
  check("Customer explicit safe column SELECT works", aStar.ok, aStar.text);

  const anonView = await req("/rest/v1/customer_tiffin_subscriptions?select=id&limit=5");
  check("Anon blocked from customer_tiffin_subscriptions view", !anonView.ok || (Array.isArray(anonView.json) && anonView.json.length === 0), anonView.text);

  // 3. Create monthly plan for Customer A with initial pause (tests legacy + multi-pause!)
  const createRes = await req("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custA.access_token,
    body: { p_payload: {
      idempotency_key: "t009-" + runId,
      customer_name: "Cust A", customer_email: env.STAGING_CUSTOMER_A_EMAIL,
      delivery_address: "Hostel 009", menu_date: testDate, start_date: testDate,
      plan_type: "monthly", weekdays: [1,2,3,4,5,6], slots: [{ slot: "lunch" }],
      pause_from: "2027-07-02", pause_to: "2027-07-03"
    }}
  });
  check("Customer A creates monthly plan with initial pause", createRes.ok && createRes.json && createRes.json.id, createRes.text);
  const subId = createRes.json && createRes.json.id;
  const agreedTotal = createRes.json && createRes.json.total_price;

  // Verify safe view returns Customer A's row without internal fields & hides from Customer B!
  const viewA = await req(`/rest/v1/customer_tiffin_subscriptions?id=eq.${subId}`, { token: custA.access_token });
  check("customer_tiffin_subscriptions returns A's row without idempotency_key/pause_processed_at",
    viewA.ok && Array.isArray(viewA.json) && viewA.json.length === 1 &&
    !("idempotency_key" in viewA.json[0]) && !("pause_processed_at" in viewA.json[0]), viewA.text);

  const viewB = await req(`/rest/v1/customer_tiffin_subscriptions?id=eq.${subId}`, { token: custB.access_token });
  check("Customer B cannot read A's row via customer_tiffin_subscriptions view (RLS)",
    viewB.ok && Array.isArray(viewB.json) && viewB.json.length === 0, viewB.text);

  // 4. Multi-pause: Customer A requests 2 separate future pauses & overlap rejected
  const p1 = await req("/rest/v1/rpc/request_additional_tiffin_pause", {
    method: "POST", token: custA.access_token,
    body: { p_subscription_id: subId, p_pause_from: "2027-07-07", p_pause_to: "2027-07-08", p_reason: "Exam 1" }
  });
  check("Customer A requests additional future pause #1", p1.ok && p1.json && p1.json.status === "requested", p1.text);
  const p1Id = p1.json && p1.json.id;

  const pOverlap = await req("/rest/v1/rpc/request_additional_tiffin_pause", {
    method: "POST", token: custA.access_token,
    body: { p_subscription_id: subId, p_pause_from: "2027-07-08", p_pause_to: "2027-07-09", p_reason: "Overlap" }
  });
  check("Overlapping pause request rejected by DB trigger", !pOverlap.ok && /overlap/i.test(pOverlap.text), pOverlap.text);

  const p2 = await req("/rest/v1/rpc/request_additional_tiffin_pause", {
    method: "POST", token: custA.access_token,
    body: { p_subscription_id: subId, p_pause_from: "2027-07-14", p_pause_to: "2027-07-14", p_reason: "Reject test" }
  });
  check("Customer A requests separate future pause #2", p2.ok && p2.json && p2.json.status === "requested", p2.text);
  const p2Id = p2.json && p2.json.id;

  const bPause = await req(`/rest/v1/tiffin_pause_requests?subscription_id=eq.${subId}`, { token: custB.access_token });
  check("Customer B cannot see Customer A's pause requests (RLS)", bPause.ok && bPause.json.length === 0, bPause.text);

  const custApprove = await req("/rest/v1/rpc/approve_tiffin_pause_request", {
    method: "POST", token: custA.access_token,
    body: { p_request_id: p1Id, p_decision: "approved" }
  });
  check("Customer A blocked from approving own pause request", !custApprove.ok && /only admins/i.test(custApprove.text), custApprove.text);

  const admApp1 = await req("/rest/v1/rpc/approve_tiffin_pause_request", {
    method: "POST", token: admin.access_token,
    body: { p_request_id: p1Id, p_decision: "approved" }
  });
  check("Admin approves pause #1 (+2 days, ₹0 extra)",
    admApp1.ok && admApp1.json && admApp1.json.skipped_service_days === 2 && admApp1.json.total_price === agreedTotal, admApp1.text);

  const admApp1Dup = await req("/rest/v1/rpc/approve_tiffin_pause_request", {
    method: "POST", token: admin.access_token,
    body: { p_request_id: p1Id, p_decision: "approved" }
  });
  check("Double-approving pause #1 rejected", !admApp1Dup.ok && /already been approved/i.test(admApp1Dup.text), admApp1Dup.text);

  const admRej2 = await req("/rest/v1/rpc/approve_tiffin_pause_request", {
    method: "POST", token: admin.access_token,
    body: { p_request_id: p2Id, p_decision: "rejected" }
  });
  check("Admin rejects pause #2 (extended_days unchanged)",
    admRej2.ok && admRej2.json && admRej2.json.status === "rejected" && admRej2.json.extended_days === admApp1.json.extended_days, admRej2.text);

  // 5. Cancel + COD settlement + terminal lock (direct Admin REST PATCH blocked!)
  const prog = await req("/rest/v1/rpc/record_tiffin_delivery_progress", {
    method: "POST", token: admin.access_token,
    body: { p_subscription_id: subId, p_delivered_days: 3, p_amount_collected: 200 }
  });
  check("Admin records 3 delivered days & ₹200 collected", prog.ok, prog.text);

  const cancelSub = await req("/rest/v1/rpc/cancel_tiffin_subscription", {
    method: "POST", token: custA.access_token,
    body: { p_subscription_id: subId }
  });
  check("Cancel settles accurately (3*120=360 - 200 = ₹160 due)",
    cancelSub.ok && cancelSub.json && cancelSub.json.settlement_amount === 360 && cancelSub.json.balance_due === 160, cancelSub.text);

  const reopenSub = await req(`/rest/v1/tiffin_subscriptions?id=eq.${subId}`, {
    method: "PATCH", token: admin.access_token, body: { status: "active" }
  });
  check("Direct Admin PATCH blocked from reopening cancelled/settled plan",
    !reopenSub.ok && /cannot modify/i.test(reopenSub.text), reopenSub.text);

  // 6. Orders: invalid jump pending->delivered & reopening cancelled/delivered blocked even for Admin
  const dishes = await req("/rest/v1/dishes?available=eq.true&select=id&limit=1");
  const dishId = dishes.json[0].id;
  const ordRes = await req("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.access_token,
    body: { p_payload: {
      idempotency_key: "o009-" + runId,
      customer_name: "Cust A", customer_email: env.STAGING_CUSTOMER_A_EMAIL,
      customer_phone: "9999999999", delivery_address: "Hostel 009",
      items: [{ dish_id: dishId, quantity: 1 }]
    }}
  });
  const ordId = ordRes.json && ordRes.json.id;
  check("Customer A places temporary order", ordRes.ok && Boolean(ordId), ordRes.text);

  const badJump = await req(`/rest/v1/orders?id=eq.${ordId}`, {
    method: "PATCH", token: admin.access_token, body: { order_status: "delivered" }
  });
  check("Direct Admin PATCH blocks invalid jump pending -> delivered",
    !badJump.ok && /invalid order status transition/i.test(badJump.text), badJump.text);

  await req(`/rest/v1/orders?id=eq.${ordId}`, {
    method: "PATCH", token: admin.access_token, body: { order_status: "cancelled" }
  });
  const reopenOrd = await req(`/rest/v1/orders?id=eq.${ordId}`, {
    method: "PATCH", token: admin.access_token, body: { order_status: "pending" }
  });
  check("Direct Admin PATCH blocks reopening cancelled -> pending",
    !reopenOrd.ok && /terminal state/i.test(reopenOrd.text), reopenOrd.text);

  // Verify delivered order cannot be reopened either
  const ord2 = await req("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.access_token,
    body: { p_payload: {
      idempotency_key: "o009b-" + runId,
      customer_name: "Cust A", customer_email: env.STAGING_CUSTOMER_A_EMAIL,
      customer_phone: "9999999999", delivery_address: "Hostel 009",
      items: [{ dish_id: dishId, quantity: 1 }]
    }}
  });
  const ord2Id = ord2.json && ord2.json.id;
  await req(`/rest/v1/orders?id=eq.${ord2Id}`, { method: "PATCH", token: admin.access_token, body: { order_status: "confirmed" } });
  await req(`/rest/v1/orders?id=eq.${ord2Id}`, { method: "PATCH", token: admin.access_token, body: { order_status: "preparing" } });
  await req(`/rest/v1/orders?id=eq.${ord2Id}`, { method: "PATCH", token: admin.access_token, body: { order_status: "out_for_delivery" } });
  const delOk = await req(`/rest/v1/orders?id=eq.${ord2Id}`, { method: "PATCH", token: admin.access_token, body: { order_status: "delivered", payment_status: "paid" } });
  check("Valid order transition chain reaches delivered + paid", delOk.ok, delOk.text);

  const reopenDel = await req(`/rest/v1/orders?id=eq.${ord2Id}`, {
    method: "PATCH", token: admin.access_token, body: { order_status: "preparing" }
  });
  check("Direct Admin PATCH blocks reopening delivered -> preparing",
    !reopenDel.ok && /terminal state/i.test(reopenDel.text), reopenDel.text);

  // Clean up temporary menu
  await req(`/rest/v1/daily_tiffin_menus?menu_date=eq.${testDate}`, { method: "DELETE", token: admin.access_token });

  console.log(`\nMigration 009 Hosted Staging Summary: ${passed} passed, ${failed} failed (ref: ${EXPECTED_STAGING_REF})`);
  if (failed > 0) process.exit(1);
})();
