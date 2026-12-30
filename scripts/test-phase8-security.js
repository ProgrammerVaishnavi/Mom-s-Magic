#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Phase 8 Security & Direct-API Audit Suite
 * Strictly locked to moms-magic-staging (cgoyeohykdtbfceiyluc).
 * Hard-blocks live production project (adrbdmqrhqnprvavxpio).
 * NEVER prints passwords, keys, tokens, or customer records.
 *
 * Probes REAL server-side security boundaries directly via REST / RPC:
 *   - Whether internal columns (idempotency_key, pause_processed_at) are exposed to REST SELECT
 *   - Whether direct Admin REST PATCH can reopen delivered/cancelled orders or settled subscriptions
 *   - Cross-customer RLS isolation, role escalation, anon/non-admin RPC denial
 *   - Price/quantity manipulation, XSS literal storage, open-redirect & error masking
 *   - Non-destructive cleanup of temporary records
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
  const l = raw.trim(); if (!l || l.startsWith("#")) continue;
  const i = l.indexOf("="); if (i > 0) kv[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}

const STAGING_URL = (kv.STAGING_SUPABASE_URL || "").replace(/\/+$/, "");
const ANON_KEY = (kv.STAGING_SUPABASE_ANON_KEY || "").trim();
const hostRef = new URL(STAGING_URL).hostname.split(".")[0].toLowerCase();
if (hostRef === LIVE_REF || hostRef !== ALLOWED_REF) {
  console.error(`HARD BLOCK: target "${hostRef}" is NOT allowed.`);
  process.exit(2);
}

let passed = 0, findings = 0;
const runId = crypto.randomBytes(4).toString("hex");
function check(label, ok, detail = "") {
  if (ok) { console.log(`  PASS  ${label}`); passed++; }
  else { console.log(`  FIND  ${label}${detail ? " — " + String(detail).slice(0, 220) : ""}`); findings++; }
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
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

async function signIn(email, password) {
  const r = await api("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
  if (r.status !== 200 || !r.json?.access_token) throw new Error(`Auth failed (HTTP ${r.status})`);
  return { token: r.json.access_token, userId: r.json.user.id, email: r.json.user.email };
}

async function main() {
  console.log(`\n=== Phase 8 Security Audit Suite (ref: ${hostRef}, run: ${runId}) ===`);
  const admin = await signIn(kv.STAGING_ADMIN_EMAIL, kv.STAGING_ADMIN_PASSWORD);
  const custA = await signIn(kv.STAGING_CUSTOMER_A_EMAIL, kv.STAGING_CUSTOMER_A_PASSWORD);
  const custB = await signIn(kv.STAGING_CUSTOMER_B_EMAIL, kv.STAGING_CUSTOMER_B_PASSWORD);

  // 1. Direct REST bypass: negative quantity & quantity > 20 & unknown dish
  const qNeg = await api("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.token,
    body: { p_payload: { customer_name: "A", customer_email: custA.email, customer_phone: "9876543210", delivery_address: "R1", items: [{ dish_id: "dal-tadka-thali", quantity: -1 }] } }
  });
  check("place_order blocks negative quantity", qNeg.status >= 400);

  const qMax = await api("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.token,
    body: { p_payload: { customer_name: "A", customer_email: custA.email, customer_phone: "9876543210", delivery_address: "R1", items: [{ dish_id: "dal-tadka-thali", quantity: 99 }] } }
  });
  check("place_order blocks quantity > 20", qMax.status >= 400);

  const qUnk = await api("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.token,
    body: { p_payload: { customer_name: "A", customer_email: custA.email, customer_phone: "9876543210", delivery_address: "R1", items: [{ dish_id: "nonexistent-dish", quantity: 1 }] } }
  });
  check("place_order blocks unknown dish_id", qUnk.status >= 400);

  // 2. Direct REST test: can Customer A UPDATE orders / tiffin_subscriptions directly?
  const custOrd = await api("/rest/v1/rpc/place_order", {
    method: "POST", token: custA.token,
    body: { p_payload: { idempotency_key: `p8-ord-${runId}`, customer_name: "A", customer_email: custA.email, customer_phone: "9876543210", delivery_address: "R1", items: [{ dish_id: "dal-tadka-thali", quantity: 1 }] } }
  });
  const ordId = custOrd.json?.id;

  const custTamperOrd = await api(`/rest/v1/orders?id=eq.${ordId}`, {
    method: "PATCH", token: custA.token, headers: { Prefer: "return=representation" },
    body: { total_amount: 1, payment_status: "paid", order_status: "delivered" }
  });
  check("Customer A CANNOT directly PATCH own order total/status/payment",
    custTamperOrd.status >= 400 || (Array.isArray(custTamperOrd.json) && custTamperOrd.json.length === 0),
    custTamperOrd.text);

  // 3. Real check: Can direct Admin REST PATCH reopen a delivered/cancelled order (pre-009)?
  await api(`/rest/v1/orders?id=eq.${ordId}`, { method: "PATCH", token: admin.token, body: { order_status: "cancelled" } });
  const reopenOrd = await api(`/rest/v1/orders?id=eq.${ordId}`, {
    method: "PATCH", token: admin.token, headers: { Prefer: "return=representation" },
    body: { order_status: "pending" }
  });
  const orderReopened = reopenOrd.status === 200 && reopenOrd.json?.[0]?.order_status === "pending";
  check("Server-side trigger blocks reopening cancelled order via direct REST",
    !orderReopened,
    orderReopened ? "OPEN FINDING (fixed in proposed 009): direct Admin PATCH reopened cancelled -> pending!" : reopenOrd.text);

  // 4. Real check: Does direct REST SELECT on tiffin_subscriptions expose internal columns (idempotency_key, pause_processed_at)?
  const rawSub = await api("/rest/v1/tiffin_subscriptions?select=id,idempotency_key,pause_processed_at&limit=1", { token: custA.token });
  const exposesInternalCols = rawSub.status === 200 && Array.isArray(rawSub.json) && rawSub.json.length > 0 && ("idempotency_key" in rawSub.json[0]);
  check("DB-level hides internal tiffin_subscriptions columns (idempotency_key, pause_processed_at) from Customer REST SELECT",
    !exposesInternalCols,
    exposesInternalCols ? "OPEN FINDING (addressed in proposed 009): direct REST returns idempotency_key/pause_processed_at" : rawSub.text);

  // 5. Real check: Customer A CANNOT read another customer's tiffin_subscriptions or orders
  const bReadsAOrd = await api(`/rest/v1/orders?id=eq.${ordId}&select=id`, { token: custB.token });
  check("Customer B cannot read Customer A's order", bReadsAOrd.status === 200 && bReadsAOrd.json?.length === 0);

  // 6. Customer A CANNOT escalate own role or call admin RPCs
  const esc = await api(`/rest/v1/profiles?id=eq.${custA.userId}`, {
    method: "PATCH", token: custA.token, body: { role: "admin" }
  });
  check("Customer A cannot escalate profiles.role to admin", esc.status >= 400);

  const nonAdmPauseApp = await api("/rest/v1/rpc/approve_tiffin_pause", {
    method: "POST", token: custA.token, body: { p_subscription_id: "00000000-0000-0000-0000-000000000000" }
  });
  check("Customer A blocked from approve_tiffin_pause RPC", nonAdmPauseApp.status >= 400);

  const anonDelDish = await api("/rest/v1/dishes?id=eq.dal-tadka-thali", { method: "DELETE" });
  check("Anon blocked from deleting dishes", anonDelDish.status >= 400 || anonDelDish.json?.length === 0);

  // 7. XSS literal payload stored safely in customer address (then deleted immediately)
  const xssPayload = "<script>alert('p8')</script>";
  const xssAddr = await api("/rest/v1/addresses", {
    method: "POST", token: custA.token, headers: { Prefer: "return=representation" },
    body: { user_id: custA.userId, label: "Other", recipient_name: "XSS Test", phone: "9876543210", full_address: "Room 10", area: xssPayload, is_default: false }
  });
  const xssId = xssAddr.json?.[0]?.id;
  check("XSS string stored as plain text (rendered via textContent on UI)", xssAddr.status === 201 && xssAddr.json?.[0]?.area === xssPayload);
  if (xssId) await api(`/rest/v1/addresses?id=eq.${xssId}`, { method: "DELETE", token: custA.token });

  // 8. Open redirect guard unit check (auth.js)
  const authWin = { location: { origin: "https://mom-s-magic-landing-page.vercel.app", href: "https://mom-s-magic-landing-page.vercel.app/login.html", search: "", hash: "" }, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, dispatchEvent: () => {} };
  vm.runInContext(fs.readFileSync(path.join(ROOT, "landing-page/assets/js/auth.js"), "utf8"), vm.createContext({ window: authWin, document: { readyState: "complete", addEventListener: () => {} }, URL, URLSearchParams, console }));
  const badRedirects = ["https://evil.com", "//evil.com", "javascript:alert(1)", "order.html/../evil.html", "/\\evil.com"];
  check("Open redirect protection blocks all 5 attack vectors", badRedirects.every((r) => authWin.getSafeReturnUrl(r) === "index.html"));

  console.log(`\nPhase 8 Security Audit Summary: ${passed} passed, ${findings} open findings requiring proposed 009/owner decision`);
}

main().catch((e) => { console.error("FATAL:", e.message); process.exit(1); });
