// Replace with your Pexels API key. This is a frontend-only demo. Move the key to a backend before production.
const PEXELS_API_KEY = "YOUR_PEXELS_API_KEY";

const PEXELS_CACHE_KEY = "momsMagicImages";
const PEXELS_SEARCH_URL = "https://api.pexels.com/v1/search";

const IMAGE_QUERIES = {
  /* ---- Categories ---- */
  breakfast: "Indian breakfast",
  brunch: "Indian brunch",
  lunch: "Indian lunch thali",
  salads: "Indian salad",
  "fresh-fruits": "fresh fruit bowl",
  "evening-snacks": "Indian evening snack",
  dinner: "Indian dinner",

  /* ---- Tiffin Slots ---- */
  "tiffin-breakfast": "Indian breakfast thali",
  "tiffin-brunch": "Indian brunch dosa",
  "tiffin-lunch": "Indian lunch thali",
  "tiffin-dinner": "Indian dinner roti sabzi",

  /* ---- Dishes ---- */
  "aloo-paratha-curd": "aloo paratha curd",
  "sattu-paratha": "sattu paratha Bihari breakfast",
  thepla: "methi thepla Gujarati flatbread",
  dhokla: "khaman dhokla Gujarati snack",
  poha: "poha Indian breakfast",
  "idli-sambar": "idli sambar",
  "egg-bhurji-paratha": "egg bhurji paratha Indian",
  "masala-dosa": "masala dosa",
  "misal-pav": "misal pav Maharashtrian food",
  "dal-tadka-thali": "dal tadka thali",
  "chole-bhature": "chole bhature Punjabi meal",
  "rajma-chawal": "rajma chawal",
  "litti-chokha": "litti chokha Bihari food",
  "aloo-posto-rice": "aloo posto Bengali rice",
  "paneer-butter-masala-thali": "paneer butter masala thali",
  "chicken-curry-thali": "Indian chicken curry thali",
  "egg-curry-rice": "Indian egg curry rice",
  "roti-sabzi-thali": "roti sabzi thali",
  "dal-baati-churma": "dal baati churma Rajasthani",
  "ker-sangri": "ker sangri Rajasthani sabzi",
  "jeera-rice-dal": "jeera rice dal",
  "chicken-biryani": "chicken biryani raita",
  "fish-curry-rice": "Bengali fish curry rice",
  "cucumber-onion-salad": "cucumber onion salad",
  "sprouts-chaat": "sprouts chaat",
  "seasonal-fruit-bowl": "seasonal fruit bowl",
  "apple-banana-duo": "apple banana fruit",
  "fresh-papaya-chunks": "fresh papaya bowl",
  "pomegranate-cup": "pomegranate seeds cup",
  samosa: "samosa",
  "veg-momos": "veg momos",
  "chicken-momos": "steamed chicken momos chutney",
  "mishti-doi": "mishti doi Bengali sweet curd",
  "namkeen-mixture-pack": "Indian namkeen mixture snack",
  "tea-biscuits-pack": "tea biscuits pack",
  "homestyle-slice-cake": "sliced pound cake snack",
  "roasted-makhana": "roasted makhana fox nuts",

  /* ---- Why Mom's Magic & Editorial ---- */
  "why-default": "homemade Indian food home kitchen",
  "made-with-love": "mother cooking Indian kitchen",
  "homemade-taste": "homemade dal rice",
  "comfort-of-home": "family dinner Indian",
  "our-story": "Indian mother cooking kitchen",
  hero: "Indian home cooked food table"
};

/* Deduplicate concurrent requests for the same query */
const _inFlightRequests = new Map();

function readImageCache() {
  try {
    const raw = localStorage.getItem(PEXELS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeImageCache(cache) {
  try {
    localStorage.setItem(PEXELS_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

function hasUsableApiKey() {
  return (
    typeof PEXELS_API_KEY === "string" &&
    PEXELS_API_KEY.trim() !== "" &&
    PEXELS_API_KEY !== "YOUR_PEXELS_API_KEY"
  );
}

/**
 * Fetches a single landscape photo URL from Pexels and caches it in localStorage
 * under "momsMagicImages" keyed by query.
 * @param {string} query Search phrase for Pexels.
 * @param {"medium"|"large"} [size="medium"] Use "large" for dish detail views.
 * @returns {Promise<string|null>} Photo URL or null if unavailable / failed.
 */
async function getPhoto(query, size) {
  const cleanQuery = typeof query === "string" ? query.trim() : "";
  if (!cleanQuery) return null;

  const preferredSize = size === "large" ? "large" : "medium";
  const cache = readImageCache();
  const cachedEntry = cache[cleanQuery];

  /* Support both plain URL strings (spec cache format) and size objects */
  if (typeof cachedEntry === "string" && cachedEntry) {
    return cachedEntry;
  }
  if (cachedEntry && typeof cachedEntry === "object") {
    const cachedUrl = cachedEntry[preferredSize] || cachedEntry.medium || cachedEntry.large;
    if (cachedUrl) return cachedUrl;
  }

  /* Avoid sending a guaranteed 401 request when the placeholder key is untouched */
  if (!hasUsableApiKey()) {
    return null;
  }

  if (_inFlightRequests.has(cleanQuery)) {
    const sharedResult = await _inFlightRequests.get(cleanQuery);
    if (!sharedResult) return null;
    return typeof sharedResult === "string"
      ? sharedResult
      : sharedResult[preferredSize] || sharedResult.medium || sharedResult.large || null;
  }

  const requestPromise = (async function () {
    try {
      const endpoint =
        PEXELS_SEARCH_URL +
        "?query=" +
        encodeURIComponent(cleanQuery) +
        "&per_page=1&orientation=landscape";

      const response = await fetch(endpoint, {
        headers: {
          Authorization: PEXELS_API_KEY
        }
      });

      if (!response.ok) {
        return null;
      }

      const data = await response.json();
      const firstPhoto = data && Array.isArray(data.photos) ? data.photos[0] : null;
      const src = firstPhoto && firstPhoto.src ? firstPhoto.src : null;
      const mediumUrl = src && src.medium ? src.medium : null;
      const largeUrl = src && src.large ? src.large : mediumUrl;

      if (!mediumUrl && !largeUrl) {
        return null;
      }

      const urlToStore =
        preferredSize === "large" ? largeUrl || mediumUrl : mediumUrl || largeUrl;

      const updatedCache = readImageCache();
      updatedCache[cleanQuery] = urlToStore;
      writeImageCache(updatedCache);

      return { medium: mediumUrl || largeUrl, large: largeUrl || mediumUrl };
    } catch {
      return null;
    } finally {
      _inFlightRequests.delete(cleanQuery);
    }
  })();

  _inFlightRequests.set(cleanQuery, requestPromise);

  const result = await requestPromise;
  if (!result) return null;
  return typeof result === "string"
    ? result
    : result[preferredSize] || result.medium || result.large || null;
}

/**
 * Renders a warm beige fallback placeholder containing the first letter of label.
 */
function renderFirstLetterFallback(containerEl, label, variant, insertBefore) {
  if (!containerEl) return;

  const existing = containerEl.querySelector(".category-card__fallback, .dish-card__fallback, .media-fallback-letter");
  if (existing) existing.remove();

  const span = document.createElement("span");
  const initial = (String(label || "").trim().charAt(0) || "M").toUpperCase();

  if (variant === "circle") {
    span.className = "category-card__fallback";
  } else if (variant === "dish") {
    span.className = "dish-card__fallback dish-card__fallback--letter";
  } else {
    span.className = "media-fallback-letter";
  }

  span.textContent = initial;
  span.setAttribute("aria-label", label || "Food image placeholder");

  if (insertBefore && insertBefore.parentNode === containerEl) {
    containerEl.insertBefore(span, insertBefore);
  } else {
    containerEl.appendChild(span);
  }
}

/**
 * Loads a photo using getPhoto(query, size) first (cached under "momsMagicImages"),
 * falls back to an existing local asset path if provided, and finally displays a
 * warm beige circle or card with the item's first letter if unavailable or offline.
 */
async function applyPhotoWithFallback(targetEl, query, fallbackLocalUrl, label, options) {
  if (!targetEl) return;

  const opts = options || {};
  const variant = opts.variant || "card";
  const size = opts.size || "medium";
  const insertBefore = opts.insertBefore || null;

  /* Support hero <video> poster loading */
  if (targetEl.tagName && targetEl.tagName.toLowerCase() === "video") {
    const url = await getPhoto(query, size);
    if (url) {
      targetEl.poster = url;
    } else if (fallbackLocalUrl) {
      targetEl.poster = fallbackLocalUrl;
    }
    return;
  }

  const isImg = targetEl.tagName && targetEl.tagName.toLowerCase() === "img";
  const containerEl = isImg ? targetEl.parentElement : targetEl;
  const altText = label || (isImg ? targetEl.getAttribute("alt") : "") || query || "Homemade meal";

  let imgEl = isImg ? targetEl : containerEl.querySelector("img");
  let resolvedUrl = await getPhoto(query, size);

  if (!resolvedUrl && fallbackLocalUrl) {
    resolvedUrl = fallbackLocalUrl;
  }

  if (!resolvedUrl) {
    if (imgEl) imgEl.remove();
    renderFirstLetterFallback(containerEl, altText, variant, insertBefore);
    return;
  }

  if (!imgEl) {
    imgEl = document.createElement("img");
    if (opts.imgClassName) {
      imgEl.className = opts.imgClassName;
    }
    if (insertBefore && insertBefore.parentNode === containerEl) {
      containerEl.insertBefore(imgEl, insertBefore);
    } else {
      containerEl.appendChild(imgEl);
    }
  }

  imgEl.alt = altText;
  imgEl.loading = "lazy";
  imgEl.style.objectFit = "cover";

  let didFail = false;
  imgEl.onload = function () {
    imgEl.style.display = "block";
    const fb = containerEl.querySelector(".category-card__fallback, .dish-card__fallback, .media-fallback-letter");
    if (fb) fb.remove();
  };

  imgEl.onerror = function () {
    if (didFail) return;
    didFail = true;
    imgEl.onerror = null;
    imgEl.remove();
    renderFirstLetterFallback(containerEl, altText, variant, insertBefore);
  };

  /* If the browser already tried and failed on the same URL before wiring onerror */
  if (imgEl.complete && imgEl.getAttribute("src") === resolvedUrl && imgEl.naturalWidth === 0) {
    imgEl.onerror();
    return;
  }

  if (imgEl.getAttribute("src") !== resolvedUrl) {
    imgEl.src = resolvedUrl;
  }
}

/**
 * Loads a Pexels photo into a container (or <video> poster), keeping a warm beige
 * first-letter fallback whenever the photo is unavailable or fails to load.
 */
async function loadPexelsImage(targetEl, query, label, options) {
  return applyPhotoWithFallback(targetEl, query, null, label, options);
}
