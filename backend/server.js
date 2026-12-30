"use strict";

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

/* --------------------------------------------------------------------------
   Configuration (all secrets stay in Render env vars, never in frontend)
   -------------------------------------------------------------------------- */
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || "").trim();
const PEXELS_API_KEY = (process.env.PEXELS_API_KEY || "").trim();

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:8080,http://127.0.0.1:8080")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);

function hasSupabaseConfig() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

/**
 * Creates a request-scoped Supabase client using the anon key and forwarding
 * the caller's Bearer JWT (when present) so Postgres RLS enforces ownership.
 */
function getSupabaseForRequest(req) {
  if (!hasSupabaseConfig()) return null;
  const authHeader = req.headers.authorization || "";
  const globalHeaders = authHeader.startsWith("Bearer ")
    ? { Authorization: authHeader }
    : {};
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: globalHeaders }
  });
}

function getTodayIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

/* --------------------------------------------------------------------------
   Security, CORS & Rate Limiting
   -------------------------------------------------------------------------- */
app.set("trust proxy", 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(express.json({ limit: "100kb" }));

app.use(
  cors({
    origin(origin, callback) {
      // Allow server-to-server / health-check calls with no Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      if (ALLOWED_ORIGINS.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new Error("Origin not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600
  })
);

app.use(
  "/api/",
  rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Please try again in a minute." }
  })
);

// Stricter rate limit for order/tiffin creation routes to curb automated spam
const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many submissions. Please wait a minute and try again." }
});

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

/* --------------------------------------------------------------------------
   Health Check (used by Render)
   -------------------------------------------------------------------------- */
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "moms-magic-api",
    supabaseConfigured: hasSupabaseConfig(),
    pexelsProxyConfigured: Boolean(PEXELS_API_KEY),
    timeIST: getTodayIST()
  });
});

app.get("/", (_req, res) => {
  res.json({
    service: "Mom's Magic API",
    health: "/health"
  });
});

/* --------------------------------------------------------------------------
   Public Menu Routes (reads from Supabase Postgres)
   -------------------------------------------------------------------------- */
app.get("/api/menu", async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const supabase = getSupabaseForRequest(req);
    if (!supabase) {
      return res.status(503).json({
        error: "Database is not configured yet. Set SUPABASE_URL and SUPABASE_ANON_KEY on Render."
      });
    }

    const [dishesRes, addonsRes] = await Promise.all([
      supabase.from("dishes").select("*").order("name", { ascending: true }),
      supabase.from("addons").select("*").eq("available", true).order("sort_order", { ascending: true })
    ]);

    if (dishesRes.error) throw dishesRes.error;
    if (addonsRes.error) throw addonsRes.error;

    return res.json({
      dishes: dishesRes.data || [],
      addons: addonsRes.data || []
    });
  } catch (err) {
    return next(err);
  }
});

app.get("/api/tiffin/today", async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const supabase = getSupabaseForRequest(req);
    if (!supabase) {
      return res.status(503).json({
        error: "Database is not configured yet. Set SUPABASE_URL and SUPABASE_ANON_KEY on Render."
      });
    }

    const dateParam = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getTodayIST();

    const { data, error } = await supabase
      .from("daily_tiffin_menus")
      .select("*")
      .eq("menu_date", dateParam)
      .eq("active", true);

    if (error) throw error;

    // Exclude draft/unavailable menus once migration 006 adds the `status` column
    const publishedSlots = (data || []).filter((row) => !row.status || row.status === "published");

    return res.json({
      menu_date: dateParam,
      slots: publishedSlots
    });
  } catch (err) {
    return next(err);
  }
});

/* --------------------------------------------------------------------------
   Orders & Tiffin Subscriptions (auth required + server-side Postgres RPCs)
   -------------------------------------------------------------------------- */
async function requireAuthenticatedRequest(req, res) {
  const supabase = getSupabaseForRequest(req);
  if (!supabase) {
    res.status(503).json({ error: "Service is not configured yet." });
    return null;
  }
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ") || authHeader.length < 20) {
    res.status(401).json({ error: "Please log in to continue." });
    return null;
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data || !data.user) {
    res.status(401).json({ error: "Session expired or invalid. Please log in again." });
    return null;
  }
  return supabase;
}

app.post("/api/orders", writeLimiter, async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ error: "Invalid order payload." });
    }
    const supabase = await requireAuthenticatedRequest(req, res);
    if (!supabase) return;

    const { data, error } = await supabase.rpc("place_order", {
      p_payload: req.body
    });

    if (error) {
      return res.status(400).json({ error: error.message || "Could not place order." });
    }

    return res.status(201).json(data);
  } catch (err) {
    return next(err);
  }
});

app.post("/api/tiffin/subscriptions", writeLimiter, async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ error: "Invalid tiffin subscription payload." });
    }
    const supabase = await requireAuthenticatedRequest(req, res);
    if (!supabase) return;

    const { data, error } = await supabase.rpc("create_tiffin_subscription", {
      p_payload: req.body
    });

    if (error) {
      return res.status(400).json({ error: error.message || "Could not create tiffin plan." });
    }

    return res.status(201).json(data);
  } catch (err) {
    return next(err);
  }
});

/* --------------------------------------------------------------------------
   Optional Pexels Proxy (keeps PEXELS_API_KEY private on Render)
   -------------------------------------------------------------------------- */
const photoCache = new Map();

app.get("/api/photos", async (req, res) => {
  const query = typeof req.query.query === "string" ? req.query.query.trim().slice(0, 120) : "";
  const size = req.query.size === "large" ? "large" : "medium";

  if (!query) {
    return res.status(400).json({ error: "Missing query parameter." });
  }
  if (!PEXELS_API_KEY) {
    return res.json({ url: null });
  }

  const cacheKey = `${query.toLowerCase()}::${size}`;
  if (photoCache.has(cacheKey)) {
    return res.json({ url: photoCache.get(cacheKey) });
  }

  try {
    const endpoint =
      "https://api.pexels.com/v1/search?query=" +
      encodeURIComponent(query) +
      "&per_page=1&orientation=landscape";
    const response = await fetch(endpoint, {
      headers: { Authorization: PEXELS_API_KEY }
    });
    if (!response.ok) {
      return res.json({ url: null });
    }
    const json = await response.json();
    const photo = json && Array.isArray(json.photos) ? json.photos[0] : null;
    const url = (photo && photo.src && (photo.src[size] || photo.src.medium || photo.src.large)) || null;
    if (url && photoCache.size < 500) {
      photoCache.set(cacheKey, url);
    }
    return res.json({ url });
  } catch {
    return res.json({ url: null });
  }
});

/* --------------------------------------------------------------------------
   404 & Safe Global Error Handler
   -------------------------------------------------------------------------- */
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found." });
});

app.use((err, _req, res, _next) => {
  if (err && err.message === "Origin not allowed by CORS") {
    return res.status(403).json({ error: "Origin not allowed." });
  }
  if (!IS_PROD) {
    console.error("[moms-magic-api]", err);
  }
  return res.status(500).json({
    error: IS_PROD ? "Internal server error." : (err && err.message) || "Internal server error."
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Mom's Magic API listening on port ${PORT}`);
});
