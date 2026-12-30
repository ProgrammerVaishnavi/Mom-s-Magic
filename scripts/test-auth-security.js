#!/usr/bin/env node
/* ==========================================================================
   Mom's Magic — Repeatable Phase 1 Auth & Security Test Suite
   Usage:
     node scripts/test-auth-security.js          # local unit + config checks
     node scripts/test-auth-security.js --live   # adds read-only live Render + Supabase RLS probes
   Safe: NEVER writes to production DB, NEVER creates orders/users, NEVER prints secrets.
   ========================================================================== */

"use strict";

const fs = require("fs");
const vm = require("vm");
const { execSync } = require("child_process");

let passed = 0;
let failed = 0;

function check(label, condition, detail) {
  if (condition) {
    passed++;
    console.log("PASS  " + label);
  } else {
    failed++;
    console.error("FAIL  " + label + (detail ? " -> " + detail : ""));
  }
}

function makeAuthSandbox(href, origin, search, hash) {
  const store = { momsMagicUser: '{"email":"old@example.com"}', momsMagicCart: '[{"dishId":"poha","qty":1}]' };
  const sandbox = {
    window: {
      location: { href, origin, search: search || "", hash: hash || "" },
      localStorage: {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
      },
      dispatchEvent: () => {},
      CustomEvent: class {}
    },
    document: { readyState: "complete", addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null },
    URL,
    URLSearchParams,
    CustomEvent: class {},
    _store: store
  };
  vm.createContext(sandbox);
  const code = fs.readFileSync("landing-page/assets/js/auth.js", "utf8");
  vm.runInContext(code, sandbox);
  return sandbox;
}

/* 1. Syntax checks */
for (const file of [
  "landing-page/assets/js/auth.js",
  "landing-page/assets/js/admin.js",
  "backend/server.js"
]) {
  try {
    execSync(`node --check "${file}"`, { stdio: "pipe" });
    check("syntax: " + file, true);
  } catch (e) {
    check("syntax: " + file, false, e.stderr.toString().trim());
  }
}

/* 2. Open-redirect & password reset URL protection */
const sbProd = makeAuthSandbox(
  "https://mom-s-magic-landing-page.vercel.app/login.html",
  "https://mom-s-magic-landing-page.vercel.app"
);
const authProd = sbProd.window.MomsMagicAuth;
const redirectCases = [
  ["order.html", "order.html"],
  ["explore.html", "explore.html"],
  ["tiffin.html", "tiffin.html"],
  ["admin.html", "admin.html"],
  ["login.html?reset=1", "login.html?reset=1"],
  ["https://evil.com", "index.html"],
  ["http://evil.com/admin.html", "index.html"],
  ["//evil.com", "index.html"],
  ["javascript:alert(1)", "index.html"],
  ["data:text/html,<script>alert(1)</script>", "index.html"],
  ["\\\\evil.com", "index.html"],
  ["/\\evil.com", "index.html"],
  ["index.html/../evil.html", "index.html"],
  ["evil.html", "index.html"],
  ["order.html\r\nSet-Cookie: evil=1", "index.html"],
  ["", "index.html"]
];
for (const [inp, exp] of redirectCases) {
  const got = authProd.getSafeReturnUrl(inp, "index.html");
  check(`getSafeReturnUrl(${JSON.stringify(inp)}) === ${JSON.stringify(exp)}`, got === exp, `got ${JSON.stringify(got)}`);
}

/* 3. OAuth error parsing & friendly error mapping */
const sbErrQuery = makeAuthSandbox(
  "https://mom-s-magic-landing-page.vercel.app/login.html?error=access_denied&error_description=User+denied",
  "https://mom-s-magic-landing-page.vercel.app",
  "?error=access_denied&error_description=User+denied",
  ""
);
check(
  "OAuth query error parsed cleanly",
  typeof sbErrQuery.window.getOAuthErrorFromUrl() === "string" && sbErrQuery.window.getOAuthErrorFromUrl().length > 0
);
const sbErrHash = makeAuthSandbox(
  "https://mom-s-magic-landing-page.vercel.app/login.html#error=access_denied",
  "https://mom-s-magic-landing-page.vercel.app",
  "",
  "#error=access_denied"
);
check(
  "OAuth hash access_denied mapped cleanly",
  /cancelled/i.test(sbErrHash.window.getOAuthErrorFromUrl() || "")
);
check(
  "formatAuthError hides raw invalid credentials",
  /Incorrect email or password/i.test(authProd.formatAuthError({ message: "Invalid login credentials" }))
);
check(
  "formatAuthError handles rate limit",
  /Too many attempts/i.test(authProd.formatAuthError({ message: "over_email_send_rate_limit" }))
);

/* 4. Logout clears cached user while keeping cart */
(async () => {
  await authProd.logout();
  check("logout removes momsMagicUser", !sbProd._store.momsMagicUser);
  check("logout preserves momsMagicCart", Boolean(sbProd._store.momsMagicCart));

  /* 5. Security invariants in admin.js & server.js & vercel.json */
  const adminJs = fs.readFileSync("landing-page/assets/js/admin.js", "utf8");
  const innerAll = (adminJs.match(/innerHTML/g) || []).length;
  const innerEmpty = (adminJs.match(/innerHTML\s*=\s*"";/g) || []).length;
  check("admin.js has 0 non-empty innerHTML", innerAll === innerEmpty, `${innerAll} total, ${innerEmpty} empty`);
  check("admin.js enforces server is_admin() RPC", /rpc\(["']is_admin["']\)/.test(adminJs));
  check("admin.js listens for SIGNED_OUT session expiry", /onAuthStateChange[\s\S]{0,120}SIGNED_OUT/.test(adminJs));

  const serverJs = fs.readFileSync("backend/server.js", "utf8");
  check("backend has writeLimiter (15/min)", /writeLimiter\s*=\s*rateLimit\([\s\S]{0,160}max:\s*15/.test(serverJs));
  check("backend validates plain-object POST body", /isPlainObject\(req\.body\)/.test(serverJs));
  check("backend sets Cache-Control: no-store on writes", /Cache-Control["'],\s*["']no-store/.test(serverJs));

  const vercel = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  const hdrMap = Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value]));
  const csp = hdrMap["Content-Security-Policy"] || "";
  check("vercel.json publishes only landing-page", vercel.outputDirectory === "landing-page");
  check("vercel.json has HSTS", /max-age=\d+/.test(hdrMap["Strict-Transport-Security"] || ""));
  check("vercel.json has OAuth-safe COOP", hdrMap["Cross-Origin-Opener-Policy"] === "same-origin-allow-popups");
  check("CSP allows Supabase HTTPS + WSS", csp.includes("https://adrbdmqrhqnprvavxpio.supabase.co") && csp.includes("wss://adrbdmqrhqnprvavxpio.supabase.co"));
  check("CSP allows Render API", csp.includes("https://moms-magic-api.onrender.com"));
  check("CSP allows Web3Forms", csp.includes("https://api.web3forms.com"));
  check("CSP allows blob: & data: image upload previews", csp.includes("blob:") && csp.includes("data:"));
  check("CSP allows self hero video", /media-src[^;]*'self'/.test(csp));
  check("CSP blocks framing & objects", csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'"));

  /* 6. Empty env file inside landing-page/ removed */
  check("landing-page/.env.local absent", !fs.existsSync("landing-page/.env.local"));

  /* 7. Optional live read-only / rejection-only probes */
  if (process.argv.includes("--live")) {
    const cfg = fs.readFileSync("landing-page/assets/js/api-config.js", "utf8");
    const url = (cfg.match(/SUPABASE_URL\s*[:=]\s*["']([^"']+)["']/) || [])[1];
    const key = (cfg.match(/SUPABASE_(?:PUBLISHABLE|ANON)_KEY\s*[:=]\s*["']([^"']+)["']/) || [])[1];
    const h = { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" };

    const rHealth = await fetch("https://moms-magic-api.onrender.com/health");
    check("live Render /health HTTP 200", rHealth.status === 200);

    const rEvil = await fetch("https://moms-magic-api.onrender.com/api/menu", { headers: { Origin: "https://evil-attacker.example" } });
    check("live Render blocks evil CORS (403)", rEvil.status === 403 && !rEvil.headers.get("access-control-allow-origin"));

    const rOrder = await fetch("https://moms-magic-api.onrender.com/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://mom-s-magic-landing-page.vercel.app" },
      body: JSON.stringify({ items: [] })
    });
    check("live Render rejects unauthenticated order (401)", rOrder.status === 401);

    for (const table of ["profiles", "addresses", "orders", "order_items", "tiffin_subscriptions"]) {
      const r = await fetch(`${url}/rest/v1/${table}?select=id`, { headers: h });
      check(`live Supabase anon SELECT ${table} blocked (401)`, r.status === 401, `got ${r.status}`);
    }

    const rEsc = await fetch(`${url}/rest/v1/profiles?id=eq.00000000-0000-0000-0000-000000000000`, {
      method: "PATCH", headers: h, body: JSON.stringify({ role: "admin" })
    });
    check("live Supabase anon role escalation blocked (401)", rEsc.status === 401);

    const rAdm = await fetch(`${url}/rest/v1/rpc/is_admin`, { method: "POST", headers: h, body: "{}" });
    const admBody = await rAdm.text();
    check("live Supabase anon is_admin() === false", rAdm.status === 200 && admBody.trim() === "false", admBody);

    const rDish = await fetch(`${url}/rest/v1/dishes`, {
      method: "POST", headers: h, body: JSON.stringify({ id: "sec-probe", name: "X", price: 1, diet_type: "veg", cuisine: "Punjabi", meal_type: "Snack" })
    });
    check("live Supabase anon dishes INSERT blocked (401)", rDish.status === 401);

    const rAuth = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    const authCfg = await rAuth.json();
    check("live Supabase email & google auth both enabled", authCfg.external.email === true && authCfg.external.google === true);
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
})();
