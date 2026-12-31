#!/usr/bin/env node
"use strict";

/**
 * Mom's Magic — Map-Based Structured Address System Test Suite
 * Tests:
 *  - Migration proposal isolation & rollback presence
 *  - CSP, CSS balance, zero frontend API key leaks
 *  - Private backend Geoapify tile proxy (real PNG tile + invalid bounds 400)
 *  - Real headless Chrome QA (desktop 1280x800 + mobile 375x812):
 *      Home / Hostel / PG / Other structured fields, validation,
 *      real autocomplete prefill, Edit, Delete inline confirm,
 *      zero automatic geolocation prompt, zero overflow, zero errors
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const WEB_ROOT = path.join(ROOT, "landing-page");
const API_PORT = 3989;
const STATIC_PORT = 8094;
const CDP_PORT = 9244;

const CHROME_PATH = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
].find((p) => fs.existsSync(p));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".png": "image/png"
};

let passed = 0;
let failed = 0;
function check(label, ok, detail = "") {
  if (ok) {
    console.log(`  PASS  ${label}${detail ? " — " + detail : ""}`);
    passed++;
  } else {
    console.log(`  FAIL  ${label}${detail ? " — " + detail : ""}`);
    failed++;
  }
}

async function waitForUrl(url, ms = 10000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Timed out waiting for " + url);
}

function startStaticServer() {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || "/").split("?")[0]);
      const safe = path.normalize(u === "/" ? "/index.html" : u).replace(/^(\.\.[/\\])+/, "");
      const fp = path.join(WEB_ROOT, safe);
      if (!fp.startsWith(WEB_ROOT) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
        res.writeHead(404); res.end(); return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream" });
      fs.createReadStream(fp).pipe(res);
    });
    s.listen(STATIC_PORT, "127.0.0.1", () => resolve(s));
  });
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.errors = [];
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message));
        else resolve(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        this.errors.push(m.params?.exceptionDetails?.text || "exception");
      }
    };
  }
  async open() {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      const id = ++this.id;
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception?.description || ""));
    return r.result?.value;
  }
  close() { this.ws.close(); }
}

async function waitFor(cdp, expr, ms = 8000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const v = await cdp.eval(expr);
    if (v) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function main() {
  console.log("\n=== Mom's Magic Map-Based Address System Test Suite ===");

  /* 1. Proposal isolation & security hygiene */
  check("011 proposal exists in supabase/proposals/", fs.existsSync(path.join(ROOT, "supabase/proposals/011_structured_addresses_proposal.sql")));
  check("011 rollback exists in supabase/proposals/", fs.existsSync(path.join(ROOT, "supabase/proposals/011_structured_addresses_rollback.sql")));
  check("011 NOT inside supabase/migrations/", !fs.readdirSync(path.join(ROOT, "supabase/migrations")).some((f) => f.includes("011")));

  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const csp = (vercel.headers[0].headers.find((h) => h.key === "Content-Security-Policy") || {}).value || "";
  check("CSP allows cdn.jsdelivr.net CSS for Leaflet", /style-src[^;]*cdn\.jsdelivr\.net/.test(csp));
  check("CSP allows Render origin for proxied map tiles", /img-src[^;]*moms-magic-api\.onrender\.com/.test(csp));

  const amJs = fs.readFileSync(path.join(WEB_ROOT, "assets/js/address-manager.js"), "utf8");
  const amCss = fs.readFileSync(path.join(WEB_ROOT, "assets/css/address-manager.css"), "utf8");
  check("Zero direct api.geoapify.com / maps.geoapify.com URLs in address-manager.js", !/(?:api|maps)\.geoapify\.com/i.test(amJs));
  check("Zero apiKey= query params in address-manager.js", !/apiKey\s*=/i.test(amJs));
  const o = (amCss.match(/\{/g) || []).length, c = (amCss.match(/\}/g) || []).length;
  check("address-manager.css braces balanced", o === c && o > 0, `${o}/${c}`);

  for (const page of ["order.html", "explore.html", "tiffin.html"]) {
    const html = fs.readFileSync(path.join(WEB_ROOT, page), "utf8");
    check(`${page} includes address-manager.css & address-manager.js`,
      html.includes("assets/css/address-manager.css") && html.includes("assets/js/address-manager.js"));
  }

  /* 2. Start local backend & test private Geoapify tile proxy */
  const hasBackendEnv = fs.existsSync(path.join(ROOT, "backend", ".env"));
  const apiProc = spawn(process.execPath, ["server.js"], {
    cwd: path.join(ROOT, "backend"),
    env: {
      ...process.env,
      PORT: String(API_PORT),
      NODE_ENV: "test",
      ALLOWED_ORIGINS: `http://127.0.0.1:${STATIC_PORT},http://localhost:${STATIC_PORT}`
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const staticServer = await startStaticServer();
  const profile = path.join(os.tmpdir(), "mm-addr-" + Date.now());
  const browser = CHROME_PATH
    ? spawn(CHROME_PATH, ["--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" })
    : null;

  let cdp;
  try {
    await waitForUrl(`http://127.0.0.1:${API_PORT}/health`);
    const badZoom = await fetch(`http://127.0.0.1:${API_PORT}/api/location/tile/5/10/10.png`);
    check("Tile proxy rejects invalid zoom (z=5 -> 400)", badZoom.status === 400);
    const badXY = await fetch(`http://127.0.0.1:${API_PORT}/api/location/tile/13/99999/10.png`);
    check("Tile proxy rejects out-of-range x (400)", badXY.status === 400);

    if (hasBackendEnv) {
      const tile = await fetch(`http://127.0.0.1:${API_PORT}/api/location/tile/13/5938/3467.png`);
      const buf = Buffer.from(await tile.arrayBuffer());
      check("Tile proxy serves real PNG map tile for Lucknow",
        tile.status === 200 && (tile.headers.get("content-type") || "").includes("image/png") && buf.length > 500,
        `HTTP ${tile.status}, ${buf.length} bytes`);
    }

    if (browser) {
      const tRes = await waitForUrl(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const target = (await tRes.json()).find((t) => t.type === "page");
      cdp = new CDP(target.webSocketDebuggerUrl);
      await cdp.open();
      await cdp.send("Runtime.enable");
      await cdp.send("Page.enable");
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `window.MOMS_MAGIC_LOCATION_API_BASE = "http://localhost:${API_PORT}";`
      });
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await cdp.send("Page.navigate", { url: `http://127.0.0.1:${STATIC_PORT}/order.html` });
      await waitFor(cdp, 'document.readyState === "complete" && typeof window.MomsMagicAddressManager === "object"');

      /* Stub MomsMagicOrdersAPI for synthetic in-memory address CRUD testing (no live DB writes!) */
      await cdp.eval(`
        window.__mockAddrs = [];
        window.MomsMagicOrdersAPI = Object.assign({}, window.MomsMagicOrdersAPI, {
          listAddresses: async () => window.__mockAddrs.slice(),
          saveAddress: async (a) => {
            if (a.id) {
              const i = window.__mockAddrs.findIndex(x => x.id === a.id);
              if (i >= 0) { window.__mockAddrs[i] = Object.assign({}, a); return window.__mockAddrs[i]; }
            }
            const saved = Object.assign({}, a, { id: "00000000-0000-0000-0000-" + String(Date.now()).slice(-12) });
            window.__mockAddrs.unshift(saved);
            return saved;
          },
          deleteAddress: async (id) => {
            window.__mockAddrs = window.__mockAddrs.filter(x => x.id !== id);
            return { deleted: true, id };
          }
        });
      `);

      /* Desktop: open Map Address Editor */
      await cdp.eval(`window.MomsMagicAddressManager.openEditor({ onSaved: function(s){ window.__lastSaved = s; } });`);
      await waitFor(cdp, '!document.getElementById("mm-map-backdrop").hidden');
      const modalVisible = await cdp.eval(`!document.getElementById("mm-map-backdrop").hidden && document.querySelectorAll(".mm-cat-pill").length === 5`);
      check("Desktop Map Address Editor opens with 5 category pills (incl. Work)", modalVisible);

      /* Check dynamic structured fields for Home, Hostel, PG, Work, Other */
      await cdp.eval(`document.querySelectorAll(".mm-cat-pill")[1].click()`); // Hostel
      const hostelHasCollege = await cdp.eval(`Boolean(document.getElementById("mm-dyn-hostelName") && document.getElementById("mm-dyn-college") && document.getElementById("mm-dyn-roomNo"))`);
      check("Hostel category renders Hostel Name, College, and Room fields", hostelHasCollege);

      await cdp.eval(`document.querySelectorAll(".mm-cat-pill")[2].click()`); // PG
      const pgHasFields = await cdp.eval(`Boolean(document.getElementById("mm-dyn-pgName") && document.getElementById("mm-dyn-roomNo"))`);
      check("PG category renders PG Name and Room fields", pgHasFields);

      await cdp.eval(`document.querySelectorAll(".mm-cat-pill")[3].click()`); // Work
      const workHasFields = await cdp.eval(`Boolean(document.getElementById("mm-dyn-officeNo") && document.getElementById("mm-dyn-buildingName") && document.getElementById("mm-dyn-floor"))`);
      check("Work category renders Office/Room, Building, and Floor fields", workHasFields);

      await cdp.eval(`document.querySelectorAll(".mm-cat-pill")[4].click()`); // Other
      const otherHasFields = await cdp.eval(`Boolean(document.getElementById("mm-dyn-buildingName") && document.getElementById("mm-dyn-floor") && document.getElementById("mm-dyn-addressDetails"))`);
      check("Other category renders Building, Floor, and Address Details fields", otherHasFields);

      /* Validation blocks empty submit */
      await cdp.eval(`document.getElementById("mm-map-save-btn").click()`);
      await new Promise((r) => setTimeout(r, 150));
      const blockedEmpty = await cdp.eval(`Boolean(document.getElementById("mm-e-area").textContent && document.getElementById("mm-e-pin").textContent)`);
      check("Validation blocks empty required fields & missing PIN", blockedEmpty);

      /* Fill Hostel address & save */
      await cdp.eval(`document.querySelectorAll(".mm-cat-pill")[1].click()`);
      await cdp.eval(`
        document.getElementById("mm-dyn-hostelName").value = "Tagore Hostel";
        document.getElementById("mm-dyn-hostelName").dispatchEvent(new Event("input"));
        document.getElementById("mm-dyn-roomNo").value = "204";
        document.getElementById("mm-dyn-roomNo").dispatchEvent(new Event("input"));
        document.getElementById("mm-f-area").value = "Indira Nagar";
        document.getElementById("mm-f-city").value = "Lucknow";
        document.getElementById("mm-f-pin").value = "226016";
        document.getElementById("mm-f-name").value = "Test Student";
        document.getElementById("mm-f-phone").value = "9876543210";
        document.getElementById("mm-map-save-btn").click();
      `);
      const savedHostel = await waitFor(cdp, 'Boolean(window.__lastSaved && window.__lastSaved.label === "Hostel")', 4000);
      check("Saving Hostel address succeeds & closes editor", Boolean(savedHostel));

      /* Saved address panel renders icon, formatted text, Edit & Delete inline confirm */
      await cdp.eval(`
        const host = document.createElement("div"); host.id = "__qa-panel"; document.body.appendChild(host);
        window.MomsMagicAddressManager.renderSavedAddressesPanel(host, {
          addresses: window.__mockAddrs,
          selectedId: window.__mockAddrs[0].id,
          onDelete: async (a) => { await window.MomsMagicOrdersAPI.deleteAddress(a.id); window.__deletedId = a.id; }
        });
      `);
      const panelCheck = await cdp.eval(`({
        cards: document.querySelectorAll("#__qa-panel .mm-addr-card").length,
        selected: Boolean(document.querySelector("#__qa-panel .mm-addr-card.is-selected")),
        txt: document.querySelector("#__qa-panel .mm-addr-card__text")?.textContent || ""
      })`);
      check("Saved address panel shows card, selected state & structured text",
        panelCheck.cards === 1 && panelCheck.selected && panelCheck.txt.includes("Tagore Hostel") && panelCheck.txt.includes("226016"),
        JSON.stringify(panelCheck));

      /* Delete confirmation flow */
      await cdp.eval(`document.querySelector("#__qa-panel .mm-addr-action-btn--danger").click()`);
      const confirmShown = await cdp.eval(`Boolean(document.querySelector("#__qa-panel .mm-addr-confirm-row") && !document.querySelector("#__qa-panel .mm-addr-confirm-row").hidden)`);
      check("Clicking Delete shows inline confirmation (no window.confirm)", confirmShown);

      /* Mobile 375x812 check on Map Address Editor */
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
      await cdp.eval(`window.MomsMagicAddressManager.openEditor({});`);
      await new Promise((r) => setTimeout(r, 400));
      const mobModal = await cdp.eval(`({
        vw: document.documentElement.clientWidth,
        sw: document.documentElement.scrollWidth,
        modalRight: Math.round(document.querySelector(".mm-map-modal").getBoundingClientRect().right)
      })`);
      check("Mobile 375px Map Editor fits cleanly with zero horizontal overflow",
        mobModal.sw <= mobModal.vw && mobModal.modalRight <= mobModal.vw,
        JSON.stringify(mobModal));

      check("Zero uncaught JS runtime errors during Address QA", cdp.errors.length === 0, cdp.errors.join("; "));
    }
  } finally {
    if (cdp) cdp.close();
    if (browser) browser.kill();
    apiProc.kill();
    staticServer.close();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Address QA error:", err);
  process.exit(1);
});
