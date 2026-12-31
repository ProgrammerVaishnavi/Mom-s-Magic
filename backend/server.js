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
const GEOAPIFY_API_KEY = (process.env.GEOAPIFY_API_KEY || "").trim();

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:8080,http://127.0.0.1:8080,http://localhost:8089,http://127.0.0.1:8089")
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
    geoapifyConfigured: Boolean(GEOAPIFY_API_KEY),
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
   Location Autocomplete & Reverse Geocoding Proxy (Geoapify — private key)
   -------------------------------------------------------------------------- */
const LOCATION_CACHE_TTL_MS = 5 * 60 * 1000;
const locationCache = new Map();
const locationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many location lookups. Please wait a moment and try again." }
});

function getCachedLocation(key) {
  const entry = locationCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    locationCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedLocation(key, value) {
  if (locationCache.size >= 500) {
    const oldestKey = locationCache.keys().next().value;
    if (oldestKey !== undefined) locationCache.delete(oldestKey);
  }
  locationCache.set(key, { value, expiresAt: Date.now() + LOCATION_CACHE_TTL_MS });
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

function normalizeCompact(val) {
  return String(val || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function tokenizeQuery(val) {
  return String(val || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 2 && !["lucknow", "lko", "up", "uttar", "pradesh", "india", "in"].includes(tok));
}

function isTransitFeature(props, item) {
  const cat = String((props && props.category) || (item && item.category) || "").toLowerCase();
  if (/^(public_transport|railway|airport|transport\.rail|transport\.air)\b/.test(cat)) {
    return true;
  }
  const primary = String((props && props.name) || (item && item.title) || "").toLowerCase();
  return /\b(railway\s+station|train\s+station|junction|airport|aerodrome|bus\s+stand|bus\s+stop|bus\s+station|metro\s+station)\b/.test(primary);
}

function normalizeGeoapifyFeature(feature) {
  const props = (feature && feature.properties) || {};
  const resultType = String(props.result_type || "").toLowerCase().trim();
  const category = String(props.category || "").toLowerCase().trim();
  const name = String(props.name || "").trim();
  const line1 = String(props.address_line1 || "").trim();
  const label = String(props.formatted || [props.address_line1, props.address_line2].filter(Boolean).join(", ")).trim();
  const suburb = String(props.suburb || props.neighbourhood || props.quarter || "").trim();
  const district = String(props.district || "").trim();
  const city = String(props.city || props.county || props.state_district || "").trim();
  const area = String(suburb || district || line1 || "").trim();
  const state = String(props.state || "").trim();
  const postcode = String(props.postcode || "").trim();
  const lat = Number.isFinite(Number(props.lat)) ? Number(props.lat) : null;
  const lon = Number.isFinite(Number(props.lon)) ? Number(props.lon) : null;
  const countryCode = String(props.country_code || "").toLowerCase().trim();
  const confidence = Number.isFinite(Number(props.rank && props.rank.confidence))
    ? Number(props.rank.confidence)
    : 0;
  const isLocality = ["suburb", "neighbourhood", "quarter", "city_block", "district", "locality", "city", "town", "village"].includes(resultType);
  const title = isLocality
    ? (suburb || name || district || city || label)
    : (name || line1 || suburb || district || city || label);
  return {
    id: String(props.place_id || `${lat},${lon},${label}`).slice(0, 120),
    title,
    label,
    area,
    city,
    state,
    postcode,
    lat,
    lon,
    countryCode,
    resultType,
    category,
    inLucknow: isLucknowLocation(props),
    _confidence: confidence,
    _isTransit: isTransitFeature(props, { title, category })
  };
}

function scoreGeoapifyCandidate(item, rawQuery, coreQuery) {
  const wantsTransit = /\b(station|railway|train|junction|jn|airport|aerodrome|terminal|metro|bus\s*stop|bus\s*stand)\b/i.test(rawQuery);
  const qCompact = normalizeCompact(coreQuery || rawQuery);
  const titleCompact = normalizeCompact(item.title);
  const areaCompact = normalizeCompact(item.area);
  const labelCompact = normalizeCompact(item.label);
  const coreTokens = tokenizeQuery(coreQuery || rawQuery);

  let score = 0;
  if (item.inLucknow) score += 100;

  let textMatch = false;
  if (qCompact) {
    if (titleCompact === qCompact || areaCompact === qCompact) {
      score += 120;
      textMatch = true;
    } else if (titleCompact.startsWith(qCompact) || areaCompact.startsWith(qCompact)) {
      score += 80;
      textMatch = true;
    } else if (titleCompact.includes(qCompact) || areaCompact.includes(qCompact)) {
      score += 55;
      textMatch = true;
    } else if (labelCompact.includes(qCompact)) {
      score += 35;
      textMatch = true;
    }
  }

  let matchedTokens = 0;
  for (const tok of coreTokens) {
    if (labelCompact.includes(tok)) matchedTokens++;
  }
  if (coreTokens.length > 0) {
    score += Math.round(25 * (matchedTokens / coreTokens.length));
    if (matchedTokens === 0 && !textMatch) score -= 120;
  }

  if (["suburb", "neighbourhood", "quarter", "city_block", "district", "locality"].includes(item.resultType)) {
    score += 60;
  } else if (["city", "town", "village", "postcode"].includes(item.resultType)) {
    score += 35;
  } else if (["street", "building"].includes(item.resultType)) {
    score += 25;
  } else if (item.resultType === "amenity") {
    score += 5;
  }

  score += Math.round(15 * (item._confidence || 0));

  if (item._isTransit && !wantsTransit) {
    score -= 90;
  }

  return {
    score,
    textMatch,
    fullTokenMatch: coreTokens.length === 0 || matchedTokens === coreTokens.length,
    isTransit: item._isTransit,
    wantsTransit
  };
}

function stripInternalGeoFields(item) {
  return {
    id: item.id,
    title: item.title,
    label: item.label,
    area: item.area,
    city: item.city,
    state: item.state,
    postcode: item.postcode,
    lat: item.lat,
    lon: item.lon,
    countryCode: item.countryCode,
    resultType: item.resultType,
    category: item.category,
    inLucknow: item.inLucknow
  };
}

app.get("/api/location/autocomplete", locationLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const text = typeof req.query.text === "string" ? req.query.text.trim().slice(0, 120) : "";

  if (text.length < 2) {
    return res.json({ configured: Boolean(GEOAPIFY_API_KEY), suggestions: [] });
  }
  if (!GEOAPIFY_API_KEY) {
    return res.status(503).json({
      configured: false,
      suggestions: [],
      error: "Location autocomplete is not configured on the server yet."
    });
  }

  const cacheKey = `ac::v2::${text.toLowerCase()}`;
  const cached = getCachedLocation(cacheKey);
  if (cached) {
    return res.json({ configured: true, suggestions: cached, cached: true });
  }

  try {
    // Strip trailing ", Lucknow..." when querying inside the Lucknow bounding box
    // because Geoapify returns higher-confidence suburb matches for "Rajajipuram"
    // than for "Rajajipuram Lucknow".
    const coreText = text.replace(/[\s,]+lucknow\b.*$/i, "").trim();
    const localQuery = coreText.length >= 2 ? coreText : text;

    const fetchGeo = async (params) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const r = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${params.toString()}`, {
          signal: controller.signal
        });
        if (!r.ok) return { ok: false, features: [] };
        const json = await r.json();
        return { ok: true, features: Array.isArray(json && json.features) ? json.features : [] };
      } finally {
        clearTimeout(timer);
      }
    };

    const lkoRectParams = new URLSearchParams({
      text: localQuery,
      limit: "12",
      lang: "en",
      filter: "rect:80.70,26.65,81.20,27.05",
      apiKey: GEOAPIFY_API_KEY
    });

    const localResult = await fetchGeo(lkoRectParams);
    let combined = localResult.features.map(normalizeGeoapifyFeature).filter((item) => item.label.length > 0);
    let anyOk = localResult.ok;

    // 2. If fewer than 4 local Lucknow matches, widen to India (with Lucknow bias)
    //    so users searching another city still see clear "Outside Lucknow" feedback.
    if (combined.length < 4) {
      const indiaParams = new URLSearchParams({
        text,
        limit: "8",
        lang: "en",
        filter: "countrycode:in",
        bias: "proximity:80.9462,26.8467",
        apiKey: GEOAPIFY_API_KEY
      });
      const widerResult = await fetchGeo(indiaParams);
      anyOk = anyOk || widerResult.ok;
      const seen = new Set(combined.map((item) => item.id));
      for (const item of widerResult.features.map(normalizeGeoapifyFeature)) {
        if (item.label.length > 0 && !seen.has(item.id)) {
          seen.add(item.id);
          combined.push(item);
        }
      }
    }

    if (!anyOk) {
      return res.status(502).json({
        configured: true,
        suggestions: [],
        error: "Location lookup failed. Please type your area manually."
      });
    }

    // Score, deduplicate, and filter out unrelated transit/noise matches
    const scored = combined.map((item) => ({
      item,
      meta: scoreGeoapifyCandidate(item, text, localQuery)
    }));

    const hasStrongLocal = scored.some(
      (x) => x.item.inLucknow && (x.meta.textMatch || x.meta.fullTokenMatch) && !x.meta.isTransit
    );

    let filtered = scored;
    if (hasStrongLocal) {
      filtered = scored.filter(
        (x) => (x.meta.textMatch || x.meta.fullTokenMatch) && (x.meta.wantsTransit || !x.meta.isTransit)
      );
      if (filtered.length === 0) filtered = scored;
    }

    filtered.sort((a, b) => b.meta.score - a.meta.score);

    const seenLabels = new Set();
    const suggestions = [];
    for (const entry of filtered) {
      const labelKey = normalizeCompact(entry.item.label);
      if (seenLabels.has(labelKey)) continue;
      seenLabels.add(labelKey);
      suggestions.push(stripInternalGeoFields(entry.item));
      if (suggestions.length >= 6) break;
    }

    setCachedLocation(cacheKey, suggestions);
    return res.json({ configured: true, suggestions });
  } catch {
    return res.status(502).json({
      configured: true,
      suggestions: [],
      error: "Location service is temporarily unavailable."
    });
  }
});

app.get("/api/location/reverse", locationLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return res.status(400).json({ error: "Invalid latitude or longitude." });
  }
  if (!GEOAPIFY_API_KEY) {
    return res.status(503).json({
      configured: false,
      location: null,
      error: "Location detection is not configured on the server yet."
    });
  }

  const roundedLat = lat.toFixed(4);
  const roundedLon = lon.toFixed(4);
  const cacheKey = `rev::${roundedLat},${roundedLon}`;
  const cached = getCachedLocation(cacheKey);
  if (cached) {
    return res.json({ configured: true, location: cached, cached: true });
  }

  try {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      lang: "en",
      apiKey: GEOAPIFY_API_KEY
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let response;
    try {
      response = await fetch(`https://api.geoapify.com/v1/geocode/reverse?${params.toString()}`, {
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      return res.status(502).json({
        configured: true,
        location: null,
        error: "Could not resolve your current location. Please type your area manually."
      });
    }

    const data = await response.json();
    const feature = data && Array.isArray(data.features) ? data.features[0] : null;
    const location = feature ? normalizeGeoapifyFeature(feature) : null;

    if (!location || !location.label) {
      return res.status(404).json({
        configured: true,
        location: null,
        error: "Could not find an address for your coordinates."
      });
    }

    setCachedLocation(cacheKey, location);
    return res.json({ configured: true, location });
  } catch {
    return res.status(502).json({
      configured: true,
      location: null,
      error: "Location service is temporarily unavailable."
    });
  }
});

/* Geoapify Raster Map Tile Proxy (keeps GEOAPIFY_API_KEY private on server) */
const tileLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many map tile requests. Please pause a moment." }
});

app.get("/api/location/tile/:z/:x/:y.png", tileLimiter, async (req, res) => {
  const z = Number(req.params.z);
  const x = Number(req.params.x);
  const y = Number(req.params.y);
  const maxIndex = Math.pow(2, z) - 1;

  if (
    !Number.isInteger(z) || z < 10 || z > 19 ||
    !Number.isInteger(x) || x < 0 || x > maxIndex ||
    !Number.isInteger(y) || y < 0 || y > maxIndex
  ) {
    return res.status(400).json({ error: "Invalid tile coordinates." });
  }

  if (!GEOAPIFY_API_KEY) {
    return res.status(503).json({
      configured: false,
      error: "Map tiles are not configured on the server yet."
    });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let tileRes;
    try {
      const tileUrl = `https://maps.geoapify.com/v1/tile/osm-carto/${z}/${x}/${y}.png?apiKey=${encodeURIComponent(GEOAPIFY_API_KEY)}`;
      tileRes = await fetch(tileUrl, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }

    if (!tileRes.ok) {
      return res.status(502).end();
    }

    const buf = Buffer.from(await tileRes.arrayBuffer());
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    return res.send(buf);
  } catch {
    return res.status(502).end();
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
