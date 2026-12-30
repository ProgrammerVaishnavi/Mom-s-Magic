#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Hosted Staging Verification for Migration 008
 * Strictly locked to moms-magic-staging (cgoyeohykdtbfceiyluc).
 * Hard-blocks live production project (adrbdmqrhqnprvavxpio).
 * NEVER prints passwords, keys, or tokens.
 *
 * Tests direct API / RPC calls (no frontend!) covering:
 *   - 2-hour IST same-day order cutoff & exact boundary helpers
 *   - Advance-date ordering allowed, past dates rejected
 *   - Invalid/reversed delivery window rejected by DB trigger
 *   - Duplicate pause request rejected
 *   - Non-admin approve_tiffin_pause & record_tiffin_delivery_progress rejected
 *   - Exact subscription extension by skipped service days (zero extra fee)
 *   - Duplicate pause extension rejected
 *   - Cancellation blocked once order preparation starts
 *   - One-day portion reserved & restored exactly once
 *   - Weekly/monthly COD settlement (agreed price, collected subtracted, credit case, no portion inflation)
 *   - Customer B isolation & direct RPC bypass blocked
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const ALLOWED_REF = "cgoyeohykdtbfceiyluc";
const LIVE_REF = "adrbdmqrhqnprvavxpio";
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
  console.error(`HARD BLOCK: target "${hostRef}" is NOT allowed. Strictly locked to "${ALLOWED_REF}".`);
  process.exit(2);
}

let passed = 0, failed = 0;
const runId = crypto.randomBytes(4).toString("hex");
function check(label, ok, detail = "") {
  if (ok) { console.log(`  PASS  ${label}`); passed++; }
  else { console.error(`  FAIL  ${label}${detail ? " — " + String(detail).slice(0, 260) : ""}`); failed++; }
}

function todayIST(offsetDays = 0) {
  const d = new Date(Date.now() + 5.5 * 3600000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

async function api(urlPath, { method = "GET", token = null, body = undefined, headers = {} } = {}) {
  const h = {
    apikey: ANON_KEY,
    Authorization: "Bearer " + (token || ANON_KEY),
    ...headers
  };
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
  return { token: r.json.access_token, userId: r.json.user.id, email: r.json.user.email };
}

async function main() {
  console.log(`\n=== Hosted Staging Verification: Migration 008 (ref: ${hostRef}, run: ${runId}) ===`);
  const admin = await signIn(kv.STAGING_ADMIN_EMAIL, kv.STAGING_ADMIN_PASSWORD);
  const custA = await signIn(kv.STAGING_CUSTOMER_A_EMAIL, kv.STAGING_CUSTOMER_A_PASSWORD);
  const custB = await signIn(kv.STAGING_CUSTOMER_B_EMAIL, kv.STAGING_CUSTOMER_B_PASSWORD);

  const today = todayIST(0);
  const futureDate = "2027-03-01"; // Monday — deterministic weekday math!
  const testDates = [today, futureDate];

  // 1. Exact IST 2-hour boundary via DB RPC
  const bOpen = await api("/rest/v1/rpc/is_same_day_window_closed", {
    method: "POST", body: { p_delivery_date: "2026-12-30", p_window: "12:00 PM - 2:00 PM", p_now: "2026-12-30T04:29:59Z" }
  });
  const bExact = await api("/rest/v1/rpc/is_same_day_window_closed", {
    method: "POST", body: { p_delivery_date: "2026-12-30", p_window: "12:00 PM - 2:00 PM", p_now: "2026-12-30T04:30:00Z" }
  });
  const bPast = await api("/rest/v1/rpc/is_same_day_window_closed", {
    method: "POST", body: { p_delivery_date: "2026-12-29", p_window: "12:00 PM - 2:00 PM", p_now: "2026-12-30T04:29:59Z" }
  });
  const bAdv = await api("/rest/v1/rpc/is_same_day_window_closed", {
    method: "POST", body: { p_delivery_date: "2026-12-31", p_window: "7:00 AM - 9:00 AM", p_now: "2026-12-30T18:00:00Z" }
  });
  check("Exact 2-hr IST boundary (09:59 open, 10:00 closed, past closed, advance open)",
    bOpen.status === 200 && bOpen.json === false && bExact.json === true && bPast.json === true && bAdv.json === false,
    `${bOpen.text}|${bExact.text}|${bPast.text}|${bAdv.text}`);

  // 2. Invalid delivery window rejected on publish (DB trigger)
  const badWin = await api("/rest/v1/daily_tiffin_menus", {
    method: "POST", token: admin.token,
    body: { menu_date: futureDate, slot: "brunch", title: "Bad", base_price: 90, items: [{ name: "X" }], delivery_slots: ["2:00 PM - 12:00 PM"], active: true, status: "published" }
  });
  check("Invalid/reversed delivery window rejected by DB trigger", badWin.status >= 400 && /invalid delivery window/i.test(badWin.text), badWin.text);

  // 3. Seed expired today window + future menus for tests (use upsert so repeatable)
  await api("/rest/v1/daily_tiffin_menus?on_conflict=menu_date,slot", {
    method: "POST", token: admin.token, headers: { Prefer: "resolution=merge-duplicates" },
    body: [
      { menu_date: today, slot: "breakfast", title: "Expired Breakfast", base_price: 80, default_roti_count: 2, items: [{ name: "Poha" }], delivery_slots: ["2:00 AM - 2:30 AM"], active: true, status: "published", available_portions: 2, is_sample_data: true },
      { menu_date: futureDate, slot: "lunch", title: "Test Lunch 008", base_price: 120, default_roti_count: 2, items: [{ name: "Dal" }], delivery_slots: ["12:00 PM - 2:00 PM"], active: true, status: "published", available_portions: 2, is_sample_data: true },
      { menu_date: futureDate, slot: "dinner", title: "Test Dinner 008", base_price: 130, default_roti_count: 2, items: [{ name: "Roti" }], delivery_slots: ["7:00 PM - 9:00 PM"], active: true, status: "published", available_portions: 1, is_sample_data: true }
    ]
  });

  // 4. Direct RPC attempt to bypass frontend 2-hr cutoff MUST fail!
  const bypassCutoff = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custA.token,
    body: { p_payload: { idempotency_key: `t008-cut-${runId}`, customer_name: "A", customer_email: custA.email, delivery_address: "R1", menu_date: today, start_date: today, plan_type: "one-day", slots: [{ slot: "breakfast" }] } }
  });
  check("Direct RPC call bypassing 2-hr same-day cutoff rejected", bypassCutoff.status >= 400 && /ordering is closed/i.test(bypassCutoff.text), bypassCutoff.text);

  // 5. Past date rejected
  const pastOrd = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custA.token,
    body: { p_payload: { customer_name: "A", customer_email: custA.email, delivery_address: "R1", menu_date: today, start_date: "2020-01-01", plan_type: "one-day", slots: [{ slot: "breakfast" }] } }
  });
  check("Past start date rejected by RPC", pastOrd.status >= 400 && /past/i.test(pastOrd.text), pastOrd.text);

  // 6. Weekly plan advance-date ordering, pause, duplicate guard, non-admin approve block, admin extend ONCE, double approve block
  const wk = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custA.token,
    body: { p_payload: { idempotency_key: `t008-wk-${runId}`, customer_name: "A", customer_email: custA.email, delivery_address: "R1", menu_date: futureDate, start_date: futureDate, plan_type: "weekly", weekdays: [1,2,3,4,5,6], slots: [{ slot: "lunch" }] } }
  });
  const wkId = wk.json?.id;
  const agreedTotal = wk.json?.total_price;
  check("Advance-date weekly plan created (agreed ₹120/day)", wk.status === 200 && wk.json?.per_day_price === 120, wk.text);

  const p1 = await api("/rest/v1/rpc/request_tiffin_pause", {
    method: "POST", token: custA.token,
    body: { p_subscription_id: wkId, p_pause_from: "2027-03-01", p_pause_to: "2027-03-02" }
  });
  check("Customer A requests pause for 2 service days", p1.status === 200 && p1.json?.pause_status === "requested", p1.text);

  const pDup = await api("/rest/v1/rpc/request_tiffin_pause", {
    method: "POST", token: custA.token,
    body: { p_subscription_id: wkId, p_pause_from: "2027-03-03", p_pause_to: "2027-03-03" }
  });
  check("Duplicate pause request rejected", pDup.status >= 400 && /already requested/i.test(pDup.text), pDup.text);

  const nonAdmApp = await api("/rest/v1/rpc/approve_tiffin_pause", {
    method: "POST", token: custA.token, body: { p_subscription_id: wkId }
  });
  check("Non-admin approve_tiffin_pause rejected", nonAdmApp.status >= 400 && /only admins/i.test(nonAdmApp.text), nonAdmApp.text);

  const nonAdmProg = await api("/rest/v1/rpc/record_tiffin_delivery_progress", {
    method: "POST", token: custA.token, body: { p_subscription_id: wkId, p_delivered_days: 2, p_amount_collected: 100 }
  });
  check("Non-admin record_tiffin_delivery_progress rejected", nonAdmProg.status >= 400 && /only admins/i.test(nonAdmProg.text), nonAdmProg.text);

  const anonApp = await api("/rest/v1/rpc/approve_tiffin_pause", { method: "POST", body: { p_subscription_id: wkId } });
  check("Anon EXECUTE denied on approve_tiffin_pause", anonApp.status === 401 || anonApp.status === 403 || /permission denied/i.test(anonApp.text), anonApp.text);

  const app1 = await api("/rest/v1/rpc/approve_tiffin_pause", {
    method: "POST", token: admin.token, body: { p_subscription_id: wkId }
  });
  check("Admin approves pause & extends 2 service days to 2027-03-09 (zero extra charge)",
    app1.status === 200 && app1.json?.skipped_service_days === 2 && app1.json?.extended_end_date === "2027-03-09" && app1.json?.total_price === agreedTotal,
    app1.text);

  const app2 = await api("/rest/v1/rpc/approve_tiffin_pause", {
    method: "POST", token: admin.token, body: { p_subscription_id: wkId }
  });
  check("Double pause approval rejected (no duplicate extension)", app2.status >= 400 && /already processed|no pending/i.test(app2.text), app2.text);

  // 7. Raise menu price to ₹999, record 2 delivered days + ₹100 collected -> cancel MUST settle at agreed ₹120!
  await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${futureDate}&slot=eq.lunch`, {
    method: "PATCH", token: admin.token, body: { base_price: 999 }
  });
  const prog = await api("/rest/v1/rpc/record_tiffin_delivery_progress", {
    method: "POST", token: admin.token, body: { p_subscription_id: wkId, p_delivered_days: 2, p_amount_collected: 100 }
  });
  check("Admin records 2 delivered days & ₹100 collected", prog.status === 200 && prog.json?.delivered_days === 2, prog.text);

  const crossCancel = await api("/rest/v1/rpc/cancel_tiffin_subscription", {
    method: "POST", token: custB.token, body: { p_subscription_id: wkId }
  });
  check("Customer B cannot cancel Customer A's plan", crossCancel.status >= 400 && /not found/i.test(crossCancel.text), crossCancel.text);

  const wkCancel = await api("/rest/v1/rpc/cancel_tiffin_subscription", {
    method: "POST", token: custA.token, body: { p_subscription_id: wkId }
  });
  check("Weekly COD settlement uses agreed ₹120 (2*120=240 - 100 collected = ₹140 due; ₹999 ignored)",
    wkCancel.status === 200 && wkCancel.json?.settlement_amount === 240 && wkCancel.json?.balance_due === 140,
    wkCancel.text);

  const lunchQtyAfterWk = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${futureDate}&slot=eq.lunch&select=available_portions`, { token: admin.token });
  check("Weekly cancel does NOT inflate portions (stays 2)", lunchQtyAfterWk.json?.[0]?.available_portions === 2, lunchQtyAfterWk.text);

  const wkCancel2 = await api("/rest/v1/rpc/cancel_tiffin_subscription", {
    method: "POST", token: custA.token, body: { p_subscription_id: wkId }
  });
  check("Double cancel rejected cleanly (idempotent)", wkCancel2.status >= 400 && /already cancelled/i.test(wkCancel2.text), wkCancel2.text);

  // 8. Monthly over-collected credit case
  const mo = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custB.token,
    body: { p_payload: { idempotency_key: `t008-mo-${runId}`, customer_name: "B", customer_email: custB.email, delivery_address: "R2", menu_date: futureDate, start_date: futureDate, plan_type: "monthly", weekdays: [1,2,3,4,5,6], slots: [{ slot: "lunch" }] } }
  });
  await api("/rest/v1/rpc/record_tiffin_delivery_progress", {
    method: "POST", token: admin.token, body: { p_subscription_id: mo.json?.id, p_delivered_days: 1, p_amount_collected: 1500 }
  });
  const moCancel = await api("/rest/v1/rpc/cancel_tiffin_subscription", {
    method: "POST", token: custB.token, body: { p_subscription_id: mo.json?.id }
  });
  check("Monthly over-collected COD settlement computes negative credit (-501)",
    moCancel.status === 200 && moCancel.json?.settlement_amount === 999 && moCancel.json?.balance_due === -501,
    moCancel.text);

  // 9. One-day portion reserve + restore exactly once
  const od = await api("/rest/v1/rpc/create_tiffin_subscription", {
    method: "POST", token: custA.token,
    body: { p_payload: { idempotency_key: `t008-od-${runId}`, customer_name: "A", customer_email: custA.email, delivery_address: "R1", menu_date: futureDate, start_date: futureDate, plan_type: "one-day", slots: [{ slot: "dinner" }] } }
  });
  const q1 = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${futureDate}&slot=eq.dinner&select=available_portions`, { token: admin.token });
  await api("/rest/v1/rpc/cancel_tiffin_subscription", { method: "POST", token: custA.token, body: { p_subscription_id: od.json?.id } });
  const q2 = await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${futureDate}&slot=eq.dinner&select=available_portions`, { token: admin.token });
  check("One-day reserves 1 -> 0 and cancel restores 0 -> 1 exactly once", q1.json?.[0]?.available_portions === 0 && q2.json?.[0]?.available_portions === 1);

  // 10. Individual order cannot be cancelled once preparation starts
  const ord = await api("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.token,
    body: { p_payload: { idempotency_key: `t008-ord-${runId}`, customer_name: "A", customer_email: custA.email, customer_phone: "9876543210", delivery_address: "R1", items: [{ dish_id: "dal-tadka-thali", quantity: 1 }] } }
  });
  const ordId = ord.json?.id;
  await api(`/rest/v1/orders?id=eq.${ordId}`, { method: "PATCH", token: admin.token, body: { order_status: "preparing" } });
  const prepCancel = await api("/rest/v1/rpc/cancel_order", { method: "POST", token: custA.token, body: { p_order_id: ordId } });
  check("Individual order cancel blocked once preparation starts", prepCancel.status >= 400 && /cancellation window closed/i.test(prepCancel.text), prepCancel.text);

  // 11. Cleanup synthetic daily menu rows
  for (const dt of testDates) {
    await api(`/rest/v1/daily_tiffin_menus?menu_date=eq.${dt}`, { method: "DELETE", token: admin.token });
  }
  console.log(`\nSummary: ${passed} passed, ${failed} failed (project ref: ${hostRef})`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => { console.error("FATAL:", e.message); process.exit(1); });
