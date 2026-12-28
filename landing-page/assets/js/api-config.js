/* ==========================================================================
   Mom's Magic — Frontend Runtime Config (Vercel Static Frontend)
   Safe public configuration ONLY. Never put secrets or service role keys here.
   ========================================================================== */

(function (global) {
  "use strict";

  const CONFIG = {
    // Live Render backend API URL (no trailing slash)
    API_BASE_URL: "https://moms-magic-api.onrender.com",

    // Public Supabase config (Phase 3 — safe for browser, protected by RLS)
    SUPABASE_URL: "https://adrbdmqrhqnprvavxpio.supabase.co",
    SUPABASE_ANON_KEY: "sb_publishable_DjXoH4ZjByqkWpnv_gkElw_QXmT8eM1",
  };

  function apiUrl(path) {
    const cleanPath = String(path || "").startsWith("/") ? path : "/" + path;
    if (!CONFIG.API_BASE_URL) return "";
    return CONFIG.API_BASE_URL.replace(/\/+$/, "") + cleanPath;
  }

  global.MOMS_MAGIC_CONFIG = CONFIG;
  global.momsMagicApiUrl = apiUrl;
})(window);
