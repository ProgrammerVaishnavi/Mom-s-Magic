/* ==========================================================================
   Mom's Magic — Frontend Runtime Config (Vercel Static Frontend)
   Safe public configuration ONLY. Never put secrets or service role keys here.
   ========================================================================== */

(function (global) {
  "use strict";

  const isLocalHost =
    global.location.hostname === "localhost" ||
    global.location.hostname === "127.0.0.1";

  const CONFIG = {
    // After deploying the backend to Render, replace the production URL below:
    // e.g. "https://moms-magic-api.onrender.com" (no trailing slash)
    API_BASE_URL: isLocalHost ? "http://localhost:3000" : "",

    // Public Supabase config (Phase 3 — safe for browser, protected by RLS)
    SUPABASE_URL: "",
    SUPABASE_ANON_KEY: ""
  };

  function apiUrl(path) {
    const cleanPath = String(path || "").startsWith("/") ? path : "/" + path;
    if (!CONFIG.API_BASE_URL) return "";
    return CONFIG.API_BASE_URL.replace(/\/+$/, "") + cleanPath;
  }

  global.MOMS_MAGIC_CONFIG = CONFIG;
  global.momsMagicApiUrl = apiUrl;
})(window);
