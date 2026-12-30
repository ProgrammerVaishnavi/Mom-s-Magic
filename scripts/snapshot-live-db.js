#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Read-Only Live Database Snapshot Utility
 *
 * Uses the official Supabase Management API read-only endpoint:
 *   POST https://api.supabase.com/v1/projects/adrbdmqrhqnprvavxpio/database/query/read-only
 *
 * Safety guarantees:
 *   - Strictly locked to live project ref: adrbdmqrhqnprvavxpio
 *   - Uses read-only endpoint ONLY (runs as supabase_read_only_user)
 *   - Reads temporary token from env var ONLY and deletes it immediately
 *   - NEVER prints tokens, emails, names, phones, addresses, or row contents
 *   - Saves outside Git, OneDrive, and landing-page/
 *   - Re-reads and validates the saved JSON file immediately after writing
 *
 * Run via: powershell -ExecutionPolicy Bypass -File scripts/snapshot-live-db.ps1
 */

const fs = require("fs");
const os = require("os");
const path = require("path");

const LIVE_REF = "adrbdmqrhqnprvavxpio";
const API_URL = `https://api.supabase.com/v1/projects/${LIVE_REF}/database/query/read-only`;
const BACKUP_DIR = path.join(os.homedir(), ".moms-magic-backups");
const OUT_FILE = path.join(BACKUP_DIR, "moms-magic-live-snapshot.json");

const TABLES = [
  "profiles",
  "addresses",
  "dishes",
  "addons",
  "daily_tiffin_menus",
  "orders",
  "order_items",
  "tiffin_subscriptions"
];

async function runReadOnlyQuery(token, query) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({ query })
  });
  const text = await res.text();
  if (!res.ok) {
    // Print HTTP status and safe error message only (never echo token)
    let msg = text.slice(0, 300);
    try {
      const parsed = JSON.parse(text);
      msg = parsed.message || parsed.error || msg;
    } catch {}
    throw new Error(`Management API HTTP ${res.status}: ${msg}`);
  }
  return JSON.parse(text);
}

async function main() {
  const token = (process.env.SUPABASE_TEMP_READ_TOKEN || "").trim();
  delete process.env.SUPABASE_TEMP_READ_TOKEN;

  if (!token) {
    console.error("BLOCKED: No temporary read-only token provided. Run via scripts/snapshot-live-db.ps1.");
    process.exit(2);
  }
  if (/^sb_(publishable|secret)_/i.test(token)) {
    console.error("BLOCKED: That looks like a Project API key, not a Supabase Personal Access Token (sbp_...).");
    process.exit(2);
  }

  console.log(`\nTarget: LIVE project ${LIVE_REF} (strictly READ-ONLY Management API)`);
  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  const limitations = [
    "Partial logical snapshot via Supabase Management API /database/query/read-only (not a full pg_dump).",
    "Excludes Supabase Auth credentials (auth.users password hashes, Google OAuth secrets, Redirect URLs, SMTP settings).",
    "Excludes Supabase Storage binary image files (metadata checked separately if accessible).",
    "Experimental beta endpoint running as supabase_read_only_user; subject to change by Supabase.",
    "Restore from JSON requires manual SQL/CSV re-import in FK order (profiles -> addresses/orders -> order_items)."
  ];

  // Run schema-qualified read-only queries individually for clarity and graceful permission handling
  const snapshot = {
    captured_at: new Date().toISOString(),
    project: LIVE_REF,
    method: "supabase_management_api_read_only",
    data: {},
    columns: [],
    functions: [],
    policies: [],
    constraints: [],
    triggers: [],
    storage_buckets: null,
    limitations
  };

  console.log("Step 1/4: Capturing public table rows (no row contents displayed)...");
  for (const tbl of TABLES) {
    const rows = await runReadOnlyQuery(token, `select * from public.${tbl};`);
    if (!Array.isArray(rows)) {
      throw new Error(`Unexpected response shape for public.${tbl}`);
    }
    snapshot.data[tbl] = rows;
    console.log(`  READ  public.${tbl}: ${rows.length} rows`);
  }

  console.log("Step 2/4: Capturing schema definitions (columns, functions, policies, constraints, triggers)...");
  snapshot.columns = await runReadOnlyQuery(
    token,
    `select table_name, ordinal_position, column_name, data_type, udt_name, is_nullable, column_default
     from information_schema.columns
     where table_schema = 'public'
     order by table_name, ordinal_position;`
  );
  snapshot.functions = await runReadOnlyQuery(
    token,
    `select p.proname as name, pg_catalog.pg_get_functiondef(p.oid) as definition
     from pg_catalog.pg_proc p
     join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
     order by p.proname;`
  );
  snapshot.policies = await runReadOnlyQuery(
    token,
    `select tablename, policyname, permissive, roles, cmd, qual, with_check
     from pg_catalog.pg_policies
     where schemaname = 'public'
     order by tablename, policyname;`
  );
  snapshot.constraints = await runReadOnlyQuery(
    token,
    `select c.conrelid::regclass::text as table_name, c.conname as constraint_name,
            c.contype as type, pg_catalog.pg_get_constraintdef(c.oid) as definition
     from pg_catalog.pg_constraint c
     where c.connamespace = 'public'::regnamespace
     order by 1, 2;`
  );
  snapshot.triggers = await runReadOnlyQuery(
    token,
    `select t.tgrelid::regclass::text as table_name, t.tgname as trigger_name,
            pg_catalog.pg_get_triggerdef(t.oid) as definition
     from pg_catalog.pg_trigger t
     join pg_catalog.pg_class c on c.oid = t.tgrelid
     join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where not t.tgisinternal and n.nspname = 'public'
     order by 1, 2;`
  );

  // Optional read-only check on storage.buckets metadata
  try {
    snapshot.storage_buckets = await runReadOnlyQuery(
      token,
      `select id, name, public, file_size_limit, allowed_mime_types from storage.buckets order by id;`
    );
  } catch (err) {
    snapshot.storage_buckets = null;
    snapshot.limitations.push(`storage.buckets metadata unavailable via read-only role: ${err.message}`);
  }

  console.log("Step 3/4: Writing snapshot directly to private backup folder...");
  const jsonText = JSON.stringify(snapshot, null, 2);
  fs.writeFileSync(OUT_FILE, jsonText, { encoding: "utf8" });

  console.log("Step 4/4: Re-reading & validating saved file from disk...");
  const stat = fs.statSync(OUT_FILE);
  const verify = JSON.parse(fs.readFileSync(OUT_FILE, "utf8"));
  const allTablesPresent = TABLES.every((t) => Array.isArray(verify.data && verify.data[t]));
  const fnNames = (verify.functions || []).map((f) => f.name);

  console.log(`  FILE   ${OUT_FILE}`);
  console.log(`  SIZE   ${stat.size} bytes`);
  console.log(`  TABLES ${TABLES.map((t) => `${t}=${verify.data[t].length}`).join(", ")}`);
  console.log(`  SCHEMA columns=${verify.columns.length}, functions=${verify.functions.length}, policies=${verify.policies.length}, constraints=${verify.constraints.length}, triggers=${verify.triggers.length}`);
  console.log(`  FUNCS  [${fnNames.join(", ")}]`);
  console.log(`  BUCKETS ${Array.isArray(verify.storage_buckets) ? verify.storage_buckets.map((b) => b.id).join(", ") || "(none)" : "(not readable)"}`);

  const valid =
    verify.project === LIVE_REF &&
    stat.size > 10000 &&
    allTablesPresent &&
    verify.columns.length >= 60 &&
    verify.functions.length >= 5 &&
    verify.policies.length >= 10 &&
    verify.constraints.length >= 10 &&
    verify.triggers.length >= 4;

  if (!valid) {
    console.error("\nVALIDATION FAILED — do NOT run migration 006 yet.");
    process.exit(1);
  }

  // Warn if catalog counts differ from earlier read-only audit
  if (verify.data.dishes.length !== 37 || verify.data.addons.length !== 30) {
    console.warn(`  WARN   Catalog counts changed since audit (dishes=${verify.data.dishes.length}, addons=${verify.data.addons.length}).`);
  }

  console.log("\nPASS: Combined live snapshot saved and validated (zero private rows printed).");
  console.log("IMPORTANT: Revoke/delete your temporary access token at https://supabase.com/dashboard/account/tokens");
}

main().catch((err) => {
  console.error("FATAL:", err.message);
  process.exit(1);
});
