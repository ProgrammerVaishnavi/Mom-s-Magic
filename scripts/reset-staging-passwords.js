#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Local-Only Staging Password Reset Utility
 *
 * Strictly locked to staging project ref: cgoyeohykdtbfceiyluc
 * NEVER touches live production project: adrbdmqrhqnprvavxpio
 * NEVER logs, prints, or stores secret keys, passwords, or auth tokens.
 * NEVER creates, deletes, or changes user IDs, profiles, or roles.
 *
 * Run interactively via scripts/reset-staging-passwords.ps1 so the temporary
 * staging secret key is entered in a masked terminal prompt and never touches
 * chat, source code, disk, or shell history.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ALLOWED_STAGING_REF = "cgoyeohykdtbfceiyluc";
const LIVE_PROJECT_REF = "adrbdmqrhqnprvavxpio";
const ROOT = path.resolve(__dirname, "..");
const ENV_FILE = path.join(os.homedir(), ".moms-magic-staging", "staging.env");

// Reuse already-installed supabase-js from backend/node_modules (zero new installs)
let createClient;
try {
  ({ createClient } = require(path.join(ROOT, "backend", "node_modules", "@supabase", "supabase-js")));
} catch (err) {
  console.error("ERROR: Could not load @supabase/supabase-js from backend/node_modules.");
  process.exit(1);
}

function readEnvLines(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Staging env file not found: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  return raw.split(/\r?\n/);
}

function parseEnv(lines) {
  const map = {};
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    map[k] = v;
  }
  return map;
}

function generateStrongPassword(length = 24) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#%-_";
  const all = upper + lower + digits + symbols;

  // Guarantee at least one char from each class, shuffled with crypto.randomInt
  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)]
  ];
  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

function updateEnvPasswords(filePath, updates) {
  const lines = readEnvLines(filePath);
  const seen = new Set();
  const nextLines = lines.map((rawLine) => {
    const eq = rawLine.indexOf("=");
    if (eq <= 0 || rawLine.trim().startsWith("#")) return rawLine;
    const key = rawLine.slice(0, eq).trim();
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      seen.add(key);
      return `${key}=${updates[key]}`;
    }
    return rawLine;
  });
  for (const [k, v] of Object.entries(updates)) {
    if (!seen.has(k)) nextLines.push(`${k}=${v}`);
  }
  fs.writeFileSync(filePath, nextLines.join("\r\n") + "\r\n", { encoding: "utf8" });
}

async function listAllUsers(adminClient) {
  const users = [];
  let page = 1;
  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 200 });
    if (error) {
      throw new Error(`Failed to list staging users: ${error.message}`);
    }
    const batch = (data && data.users) || [];
    users.push(...batch);
    if (batch.length < 200) break;
    page++;
  }
  return users;
}

async function main() {
  // 1. Read temporary secret key from process env ONLY and immediately wipe it from process.env
  const tempSecretKey = (process.env.STAGING_TEMP_SECRET_KEY || "").trim();
  delete process.env.STAGING_TEMP_SECRET_KEY;

  if (!tempSecretKey) {
    console.error("BLOCKED: No temporary secret key provided. Run via scripts/reset-staging-passwords.ps1.");
    process.exit(2);
  }

  // 2. Load staging.env and verify strictly locked to cgoyeohykdtbfceiyluc
  const lines = readEnvLines(ENV_FILE);
  const cfg = parseEnv(lines);

  const stagingUrl = (cfg.STAGING_SUPABASE_URL || "").replace(/\/+$/, "");
  const stagingAnonKey = (cfg.STAGING_SUPABASE_ANON_KEY || "").trim();

  let parsedUrl;
  try {
    parsedUrl = new URL(stagingUrl);
  } catch {
    console.error("BLOCKED: STAGING_SUPABASE_URL is invalid.");
    process.exit(2);
  }

  const targetRef = parsedUrl.hostname.split(".")[0].toLowerCase();
  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.hostname.toLowerCase() !== `${ALLOWED_STAGING_REF}.supabase.co` ||
    targetRef === LIVE_PROJECT_REF ||
    targetRef !== ALLOWED_STAGING_REF
  ) {
    console.error(`HARD BLOCK: Target ref "${targetRef}" is NOT allowed. Strictly locked to "${ALLOWED_STAGING_REF}".`);
    process.exit(2);
  }

  // Verify anon key does not match live api-config.js
  const cfgCtx = { window: {} };
  vm.createContext(cfgCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "landing-page", "assets", "js", "api-config.js"), "utf8"), cfgCtx);
  const liveAnonKey = String(cfgCtx.window.MOMS_MAGIC_CONFIG.SUPABASE_ANON_KEY || "").trim();
  if (!stagingAnonKey || stagingAnonKey === liveAnonKey || /^sb_secret_/i.test(stagingAnonKey)) {
    console.error("HARD BLOCK: STAGING_SUPABASE_ANON_KEY is missing, secret, or matches live production.");
    process.exit(2);
  }

  // 3. Validate temporary secret key shape & claims (NEVER print it!)
  if (tempSecretKey === stagingAnonKey || tempSecretKey === liveAnonKey || /^sb_publishable_/i.test(tempSecretKey)) {
    console.error("BLOCKED: Provided key is a publishable/anon key, not a temporary staging secret (service_role) key.");
    process.exit(2);
  }
  if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(tempSecretKey)) {
    try {
      const payload = JSON.parse(Buffer.from(tempSecretKey.split(".")[1], "base64url").toString("utf8"));
      if (payload.ref && String(payload.ref).toLowerCase() === LIVE_PROJECT_REF) {
        console.error("HARD BLOCK: Provided JWT secret key belongs to the LIVE production project!");
        process.exit(2);
      }
      if (payload.ref && String(payload.ref).toLowerCase() !== ALLOWED_STAGING_REF) {
        console.error(`HARD BLOCK: Provided JWT secret key belongs to "${payload.ref}", not "${ALLOWED_STAGING_REF}".`);
        process.exit(2);
      }
      if (payload.role && payload.role !== "service_role") {
        console.error(`BLOCKED: Provided JWT has role "${payload.role}", expected "service_role".`);
        process.exit(2);
      }
    } catch {
      console.error("BLOCKED: Could not parse provided JWT key.");
      process.exit(2);
    }
  }

  const targets = [
    { roleLabel: "Admin", emailKey: "STAGING_ADMIN_EMAIL", passKey: "STAGING_ADMIN_PASSWORD", expectAdmin: true },
    { roleLabel: "Customer A", emailKey: "STAGING_CUSTOMER_A_EMAIL", passKey: "STAGING_CUSTOMER_A_PASSWORD", expectAdmin: false },
    { roleLabel: "Customer B", emailKey: "STAGING_CUSTOMER_B_EMAIL", passKey: "STAGING_CUSTOMER_B_PASSWORD", expectAdmin: false }
  ];

  for (const t of targets) {
    t.email = (cfg[t.emailKey] || "").trim().toLowerCase();
    if (!t.email || !t.email.includes("@")) {
      console.error(`BLOCKED: ${t.emailKey} is missing or invalid in staging.env.`);
      process.exit(1);
    }
  }

  console.log(`\nTarget staging project: ${ALLOWED_STAGING_REF} (verified NOT live)`);
  console.log("Step 1/4: Finding the 3 existing staging accounts (no accounts created or deleted)...");

  const adminClient = createClient(stagingUrl, tempSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const existingUsers = await listAllUsers(adminClient);
  for (const t of targets) {
    const match = existingUsers.find((u) => (u.email || "").trim().toLowerCase() === t.email);
    if (!match) {
      console.error(`BLOCKED: Existing user for ${t.roleLabel} was not found in ${ALLOWED_STAGING_REF}. No changes made.`);
      process.exit(1);
    }
    t.userId = match.id;
    t.wasConfirmed = Boolean(match.email_confirmed_at);
    console.log(`  FOUND  ${t.roleLabel} (confirmed=${t.wasConfirmed}, user_id preserved)`);
  }

  console.log("Step 2/4: Generating 3 unique strong random passwords & updating via auth.admin.updateUserById()...");
  const newPasswords = {};
  const generatedSet = new Set();
  for (const t of targets) {
    let pw;
    do {
      pw = generateStrongPassword(24);
    } while (generatedSet.has(pw));
    generatedSet.add(pw);
    t.newPassword = pw;
    newPasswords[t.passKey] = pw;
  }

  const updated = [];
  for (const t of targets) {
    const { data, error } = await adminClient.auth.admin.updateUserById(t.userId, {
      password: t.newPassword
    });
    if (error || !data || !data.user || data.user.id !== t.userId) {
      console.error(`FAIL   Could not update ${t.roleLabel}: ${error ? error.message : "unexpected response"}`);
      process.exit(1);
    }
    updated.push(t.roleLabel);
    console.log(`  UPDATED  ${t.roleLabel} (user_id, profile & role untouched)`);
  }

  console.log("Step 3/4: Saving new passwords privately to staging.env (no values printed)...");
  updateEnvPasswords(ENV_FILE, newPasswords);
  console.log("  SAVED   Updated password lines in %USERPROFILE%\\.moms-magic-staging\\staging.env");

  console.log("Step 4/4: Verifying sign-in & preserved roles using the PUBLIC anon key...");
  const anonClient = createClient(stagingUrl, stagingAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  let allOk = true;
  for (const t of targets) {
    const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
      email: t.email,
      password: t.newPassword
    });
    // Drop plaintext ref right after call
    t.newPassword = null;

    if (signInErr || !signInData || !signInData.session || !signInData.user) {
      console.error(`  FAIL  ${t.roleLabel} sign-in failed: ${signInErr ? signInErr.message : "no session"}`);
      allOk = false;
      continue;
    }

    const idPreserved = signInData.user.id === t.userId;
    const { data: isAdminVal, error: rpcErr } = await anonClient.rpc("is_admin");
    await anonClient.auth.signOut();

    const roleOk = !rpcErr && Boolean(isAdminVal) === t.expectAdmin;
    if (idPreserved && roleOk) {
      console.log(`  PASS  ${t.roleLabel} signed in | id preserved=true | is_admin()=${isAdminVal}`);
    } else {
      console.error(`  FAIL  ${t.roleLabel} check failed | id preserved=${idPreserved} | is_admin()=${isAdminVal} | rpcErr=${rpcErr ? rpcErr.message : "none"}`);
      allOk = false;
    }
  }

  console.log("\n======================================================================");
  console.log("IMPORTANT: REVOKE / DELETE your temporary staging secret key NOW in:");
  console.log("  Supabase Dashboard -> moms-magic-staging -> Project Settings -> API Keys");
  console.log("======================================================================\n");

  if (!allOk) process.exit(1);
  console.log("DONE: All 3 staging passwords reset, saved privately, and verified.");
}

main().catch((err) => {
  console.error("FATAL:", err.message);
  process.exit(1);
});
