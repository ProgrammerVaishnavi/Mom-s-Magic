#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — v1.1 Location Autocomplete & Lucknow Filter Verification Suite
 * - Zero secrets required or printed.
 * - Tests syntax, config hygiene, frontend security (no Geoapify key/direct URL),
 *   Lucknow boundary classification, and live local Express proxy routes.
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
let passed = 0;
let failed = 0;

function check(label, ok, detail = "") {
  if (ok) {
    console.log(`  PASS  ${label}`);
    passed++;
  } else {
    console.log(`  FAIL  ${label}${detail ? " — " + detail : ""}`);
    failed++;
  }
}

function isLucknowLocation(props) {
  if (!props || typeof props !== "object") return false;
  const fields = [
    props.city,
    props.county,
    props.state_district,
    props.municipality,
    props.district,
    props.suburb
  ]
    .map((v) => String(v || "").toLowerCase().trim())
    .filter(Boolean);
  if (fields.some((val) => /\blucknow\b/.test(val))) return true;
  const postcode = String(props.postcode || "").replace(/\s+/g, "");
  if (/^226\d{3}$/.test(postcode)) return true;
  const formatted = String(props.formatted || "").toLowerCase();
  if (/\blucknow\b/.test(formatted)) return true;
  return false;
}

async function waitForHealth(port, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`);
      if (r.ok) return await r.json();
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error("Local backend did not start within timeout.");
}

async function main() {
  console.log("\n=== Mom's Magic v1.1 Location Verification Suite ===");

  /* 1. Config & security hygiene */
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const perm = (vercel.headers[0].headers.find((h) => h.key === "Permissions-Policy") || {}).value || "";
  check("vercel.json allows geolocation=(self)", perm.includes("geolocation=(self)"), perm);

  const renderYaml = fs.readFileSync(path.join(ROOT, "render.yaml"), "utf8");
  check("render.yaml declares GEOAPIFY_API_KEY with sync: false", /GEOAPIFY_API_KEY[\s\S]{0,60}sync:\s*false/.test(renderYaml));

  const backendEnvExample = fs.readFileSync(path.join(ROOT, "backend", ".env.example"), "utf8");
  check("backend/.env.example documents GEOAPIFY_API_KEY placeholder", /^GEOAPIFY_API_KEY=$/m.test(backendEnvExample));

  const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
  check(".gitignore excludes .env files", /\.env/.test(gitignore));

  /* 2. Frontend exposure audit (no Geoapify API calls or keys in landing-page/) */
  const scanFiles = [
    "landing-page/assets/js/location-autocomplete.js",
    "landing-page/assets/js/api-config.js",
    "landing-page/order.html",
    "landing-page/explore.html",
    "landing-page/tiffin.html",
    "landing-page/order.js",
    "landing-page/explore.js",
    "landing-page/tiffin.js"
  ];
  let leakedDirectUrl = false;
  let leakedApiKeyParam = false;
  for (const rel of scanFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    if (/api\.geoapify\.com/i.test(content)) leakedDirectUrl = true;
    if (/apiKey\s*=/i.test(content)) leakedApiKeyParam = true;
  }
  check("No direct api.geoapify.com URLs in frontend", !leakedDirectUrl);
  check("No apiKey= query params in frontend", !leakedApiKeyParam);

  /* 3. HTML wiring & CSS balance */
  for (const page of ["order.html", "explore.html", "tiffin.html"]) {
    const html = fs.readFileSync(path.join(ROOT, "landing-page", page), "utf8");
    check(`${page} includes location.css`, html.includes("assets/css/location.css"));
    check(`${page} includes location-autocomplete.js`, html.includes("assets/js/location-autocomplete.js"));
  }
  const locCss = fs.readFileSync(path.join(ROOT, "landing-page", "assets", "css", "location.css"), "utf8");
  const openB = (locCss.match(/\{/g) || []).length;
  const closeB = (locCss.match(/\}/g) || []).length;
  check("location.css braces balanced", openB === closeB && openB > 0, `${openB}/${closeB}`);

  /* 4. Lucknow filtering unit checks */
  check("Lucknow city matched (Gomti Nagar)", isLucknowLocation({ suburb: "Gomti Nagar", city: "Lucknow", postcode: "226010" }));
  check("Lucknow postcode 226xxx matched", isLucknowLocation({ postcode: "226024", city: "" }));
  check("Lucknow formatted string matched", isLucknowLocation({ formatted: "Hazratganj, Lucknow, Uttar Pradesh, India" }));
  check("Delhi rejected as outside Lucknow", !isLucknowLocation({ suburb: "Connaught Place", city: "New Delhi", postcode: "110001", formatted: "New Delhi, Delhi, India" }));
  check("Mumbai rejected as outside Lucknow", !isLucknowLocation({ city: "Mumbai", postcode: "400001", formatted: "Mumbai, Maharashtra, India" }));
  check("Bengaluru rejected as outside Lucknow", !isLucknowLocation({ city: "Bengaluru", postcode: "560001", formatted: "Bengaluru, Karnataka, India" }));

  /* 5. Live Express backend proxy test (no key set — verifies safe degradation) */
  const testPort = 3987;
  const child = spawn(process.execPath, [path.join(ROOT, "backend", "server.js")], {
    env: { ...process.env, PORT: String(testPort), GEOAPIFY_API_KEY: "", NODE_ENV: "test" },
    stdio: ["ignore", "pipe", "pipe"]
  });

  try {
    const health = await waitForHealth(testPort);
    check("/health responds ok with geoapifyConfigured=false", health.status === "ok" && health.geoapifyConfigured === false, JSON.stringify(health));

    const shortRes = await fetch(`http://127.0.0.1:${testPort}/api/location/autocomplete?text=a`);
    const shortJson = await shortRes.json();
    check("autocomplete short query (<2 chars) returns empty []", shortRes.status === 200 && Array.isArray(shortJson.suggestions) && shortJson.suggestions.length === 0);

    const noKeyRes = await fetch(`http://127.0.0.1:${testPort}/api/location/autocomplete?text=Gomti%20Nagar`);
    const noKeyJson = await noKeyRes.json();
    check("autocomplete without key returns safe 503 configured=false", noKeyRes.status === 503 && noKeyJson.configured === false);

    const badLatRes = await fetch(`http://127.0.0.1:${testPort}/api/location/reverse?lat=999&lon=80.9`);
    check("reverse with invalid lat returns 400", badLatRes.status === 400);

    const nanRes = await fetch(`http://127.0.0.1:${testPort}/api/location/reverse?lat=abc&lon=80.9`);
    check("reverse with NaN lat returns 400", nanRes.status === 400);

    const revNoKeyRes = await fetch(`http://127.0.0.1:${testPort}/api/location/reverse?lat=26.8467&lon=80.9462`);
    const revNoKeyJson = await revNoKeyRes.json();
    check("reverse without key returns safe 503 configured=false", revNoKeyRes.status === 503 && revNoKeyJson.configured === false);
  } finally {
    child.kill("SIGTERM");
  }

  /* 6. Check if private local backend/.env exists (boolean only — NEVER print values) */
  const hasBackendEnv = fs.existsSync(path.join(ROOT, "backend", ".env"));
  let hasKeyName = false;
  if (hasBackendEnv) {
    const raw = fs.readFileSync(path.join(ROOT, "backend", ".env"), "utf8");
    hasKeyName = /^\s*GEOAPIFY_API_KEY\s*=\s*.+/m.test(raw);
  }
  console.log(`\n  INFO  backend/.env exists: ${hasBackendEnv}`);
  console.log(`  INFO  GEOAPIFY_API_KEY populated in backend/.env: ${hasKeyName}`);
  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Test runner error:", err.message);
  process.exit(1);
});
