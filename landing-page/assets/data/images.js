// Add real photos with these exact file names to use them. Missing files automatically fall back to illustrations.

const IMAGES = {
  /* ---- Categories ---- */
  "breakfast": "assets/categories/breakfast.jpg",
  "brunch": "assets/categories/brunch.jpg",
  "lunch": "assets/categories/lunch.jpg",
  "salads": "assets/categories/salads.jpg",
  "salads-fruits": "assets/categories/salads.jpg",
  "fresh-fruits": "assets/categories/fresh-fruits.jpg",
  "evening-snacks": "assets/categories/evening-snacks.jpg",
  "dinner": "assets/categories/dinner.jpg",

  /* ---- Dishes (one key per dish id in assets/data/dishes.js) ---- */
  "aloo-paratha-curd": "assets/dishes/aloo-paratha.jpg",
  "sattu-paratha": "assets/dishes/sattu-paratha.jpg",
  "thepla": "assets/dishes/thepla.jpg",
  "dhokla": "assets/dishes/dhokla.jpg",
  "poha": "assets/dishes/poha.jpg",
  "idli-sambar": "assets/dishes/idli-sambar.jpg",
  "egg-bhurji-paratha": "assets/dishes/egg-bhurji-paratha.jpg",
  "masala-dosa": "assets/dishes/masala-dosa.jpg",
  "misal-pav": "assets/dishes/misal-pav.jpg",
  "dal-tadka-thali": "assets/dishes/dal-tadka-thali.jpg",
  "chole-bhature": "assets/dishes/chole-bhature.jpg",
  "rajma-chawal": "assets/dishes/rajma-chawal.jpg",
  "litti-chokha": "assets/dishes/litti-chokha.jpg",
  "aloo-posto-rice": "assets/dishes/aloo-posto-rice.jpg",
  "paneer-butter-masala-thali": "assets/dishes/paneer-butter-masala-thali.jpg",
  "chicken-curry-thali": "assets/dishes/chicken-curry-thali.jpg",
  "egg-curry-rice": "assets/dishes/egg-curry-rice.jpg",
  "roti-sabzi-thali": "assets/dishes/roti-sabzi-thali.jpg",
  "dal-baati-churma": "assets/dishes/dal-baati-churma.jpg",
  "ker-sangri": "assets/dishes/ker-sangri.jpg",
  "jeera-rice-dal": "assets/dishes/jeera-rice-dal.jpg",
  "chicken-biryani": "assets/dishes/chicken-biryani.jpg",
  "fish-curry-rice": "assets/dishes/fish-curry-rice.jpg",
  "cucumber-onion-salad": "assets/dishes/cucumber-onion-salad.jpg",
  "sprouts-chaat": "assets/dishes/sprouts-chaat.jpg",
  "seasonal-fruit-bowl": "assets/dishes/seasonal-fruit-bowl.jpg",
  "apple-banana-duo": "assets/dishes/apple-banana-duo.jpg",
  "fresh-papaya-chunks": "assets/dishes/fresh-papaya-chunks.jpg",
  "pomegranate-cup": "assets/dishes/pomegranate-cup.jpg",
  "samosa": "assets/dishes/samosa.jpg",
  "veg-momos": "assets/dishes/veg-momos.jpg",
  "chicken-momos": "assets/dishes/chicken-momos.jpg",
  "mishti-doi": "assets/dishes/mishti-doi.jpg",
  "namkeen-mixture-pack": "assets/dishes/namkeen-mixture-pack.jpg",
  "tea-biscuits-pack": "assets/dishes/tea-biscuits-pack.jpg",
  "homestyle-slice-cake": "assets/dishes/homestyle-slice-cake.jpg",
  "roasted-makhana": "assets/dishes/roasted-makhana.jpg",

  /* ---- Why Mom's Magic ---- */
  "made-with-love": "assets/why/made-with-love.jpg",
  "homemade-taste": "assets/why/homemade-taste.jpg",
  "comfort-of-home": "assets/why/comfort-of-home.jpg",
  "our-story": "assets/why/our-story.jpg",

  /* ---- Hero background video poster ---- */
  "hero": "assets/hero-poster.jpg"
};

/**
 * Safely loads an image from IMAGES[key] onto an <img> (or <video> poster).
 * Falls back once to getFallbackSVG(key, label) if the file is missing or fails.
 */
function loadImage(imgElement, key, label) {
  if (!imgElement) return;

  const fallbackLabel = label || imgElement.getAttribute("alt") || "";
  const path = typeof IMAGES === "object" && IMAGES !== null ? IMAGES[key] : "";

  function getFallback() {
    return typeof getFallbackSVG === "function"
      ? getFallbackSVG(key, fallbackLabel)
      : "";
  }

  /* Support <video> poster loading safely via an offscreen Image probe */
  if (imgElement.tagName && imgElement.tagName.toLowerCase() === "video") {
    if (!path) {
      imgElement.poster = getFallback();
      return;
    }

    const probe = new Image();
    let handled = false;

    probe.onload = function () {
      if (handled) return;
      handled = true;
      probe.onload = null;
      probe.onerror = null;
      imgElement.poster = path;
    };

    probe.onerror = function () {
      if (handled) return;
      handled = true;
      probe.onload = null;
      probe.onerror = null;
      imgElement.poster = getFallback();
    };

    probe.src = path;
    return;
  }

  /* Ensure alt text exists for <img> elements */
  if (label && !imgElement.getAttribute("alt")) {
    imgElement.alt = label;
  }

  /* One-shot onerror guard to prevent infinite fallback loops */
  let didFallback = false;
  imgElement.onerror = function () {
    if (didFallback) return;
    didFallback = true;
    imgElement.onerror = null;
    imgElement.src = getFallback();
  };

  if (!path) {
    imgElement.onerror();
    return;
  }

  imgElement.src = path;
}
