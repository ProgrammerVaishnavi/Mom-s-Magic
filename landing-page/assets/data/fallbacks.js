/* ==========================================================================
   Mom's Magic — Generated Inline SVG Fallbacks
   Returns compact (< 2 KB) inline SVG data URIs using the site palette:
   cream #FBF6EE, beige #F3E9DA, terracotta #B5573A, brown #5C3D2E
   ========================================================================== */

(function (global) {
  "use strict";

  var CIRCLE_KEYS = {
    breakfast: true,
    brunch: true,
    lunch: true,
    salads: true,
    "fresh-fruits": true,
    "evening-snacks": true,
    dinner: true
  };

  var WIDE_KEYS = {
    "made-with-love": true,
    "homemade-taste": true,
    "comfort-of-home": true,
    hero: true
  };

  function escapeXml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* Simple, clean food shapes drawn around center (0,0) */
  var SHAPES = {
    /* ---- Categories (circles) ---- */
    breakfast:
      '<circle cx="-10" cy="6" r="34" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="3"/>' +
      '<circle cx="-10" cy="6" r="24" fill="#F3E9DA" stroke="#B5573A" stroke-width="2" stroke-dasharray="6 4"/>' +
      '<circle cx="-10" cy="6" r="8" fill="#B5573A"/>' +
      '<rect x="26" y="-8" width="24" height="28" rx="6" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M50 0h5a5 5 0 0 1 0 10h-5" fill="none" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M34 -16c0-6 4-6 4-12M42 -16c0-6 4-6 4-12" fill="none" stroke="#B5573A" stroke-width="2" stroke-linecap="round"/>',

    brunch:
      '<circle cx="0" cy="4" r="46" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M-36 10Q0 -32 36 10Z" fill="#B5573A" opacity="0.9"/>' +
      '<path d="M-28 8Q0 -18 28 8" fill="none" stroke="#FBF6EE" stroke-width="2" opacity="0.6"/>' +
      '<circle cx="-14" cy="24" r="9" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="14" cy="24" r="9" fill="#B5573A" stroke="#5C3D2E" stroke-width="2"/>',

    lunch:
      '<circle cx="0" cy="2" r="48" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="3"/>' +
      '<circle cx="-16" cy="-14" r="13" fill="#B5573A" opacity="0.88" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="16" cy="-14" r="13" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="0" cy="-2" r="6" fill="#B5573A"/>' +
      '<circle cx="-12" cy="18" r="16" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="20" cy="16" r="11" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="20" cy="16" r="5" fill="#B5573A" opacity="0.7"/>',

    salads:
      '<path d="M-42 2h84a42 36 0 0 1-84 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="3"/>' +
      '<circle cx="-18" cy="-4" r="12" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="2" cy="-10" r="13" fill="#B5573A" opacity="0.85" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="20" cy="-4" r="11" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<path d="M-30 -2q12-20 26-8M2 -14q16-16 28 2" fill="none" stroke="#5C3D2E" stroke-width="2.5" stroke-linecap="round"/>',

    "fresh-fruits":
      '<path d="M-42 4h84a42 36 0 0 1-84 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="3"/>' +
      '<circle cx="-16" cy="-4" r="14" fill="#B5573A" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="14" cy="-6" r="15" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="0" cy="-18" r="10" fill="#B5573A" opacity="0.75" stroke="#5C3D2E" stroke-width="2"/>' +
      '<path d="M0 -28q8-12 16-6" fill="none" stroke="#5C3D2E" stroke-width="2.5" stroke-linecap="round"/>' +
      '<circle cx="-4" cy="-2" r="5" fill="#5C3D2E" opacity="0.3"/>',

    "evening-snacks":
      '<ellipse cx="0" cy="18" rx="48" ry="14" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<polygon points="-32,16 -8,-24 14,16" fill="#B5573A" stroke="#5C3D2E" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<line x1="-18" y1="6" x2="-4" y2="10" stroke="#FBF6EE" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="24" cy="10" r="10" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="24" cy="10" r="4" fill="#B5573A"/>',

    dinner:
      '<path d="M-40 2h80a40 34 0 0 1-80 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="3"/>' +
      '<rect x="-18" y="34" width="36" height="5" rx="2.5" fill="#5C3D2E"/>' +
      '<path d="M-24 2q24-16 48 0" fill="#B5573A" opacity="0.85"/>' +
      '<path d="M-12 -12c0-8 5-8 5-16M4 -12c0-8 5-8 5-16M20 -10c0-7 4-7 4-14" fill="none" stroke="#B5573A" stroke-width="2.5" stroke-linecap="round"/>',

    /* ---- Dishes (cards) ---- */
    "aloo-paratha-curd":
      '<circle cx="-18" cy="4" r="36" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-18" cy="4" r="28" fill="#B5573A" opacity="0.85" stroke="#5C3D2E" stroke-width="1.8"/>' +
      '<path d="M-36 -6l12 8M-8 -12l-6 14M-28 18l16-6" stroke="#5C3D2E" stroke-width="1.8" stroke-linecap="round" opacity="0.5"/>' +
      '<rect x="-24" y="-2" width="12" height="12" rx="2" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="1.5"/>' +
      '<circle cx="38" cy="12" r="16" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="38" cy="12" r="10" fill="#F3E9DA"/>',

    poha:
      '<ellipse cx="0" cy="6" rx="48" ry="28" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<ellipse cx="0" cy="4" rx="38" ry="19" fill="#F3E9DA" stroke="#B5573A" stroke-width="1.5"/>' +
      '<circle cx="-18" cy="2" r="3" fill="#B5573A"/>' +
      '<circle cx="-4" cy="-4" r="3" fill="#5C3D2E"/>' +
      '<circle cx="10" cy="6" r="3" fill="#B5573A"/>' +
      '<circle cx="20" cy="-2" r="3" fill="#5C3D2E"/>' +
      '<circle cx="-8" cy="12" r="3" fill="#B5573A"/>' +
      '<circle cx="4" cy="10" r="2.5" fill="#5C3D2E"/>' +
      '<path d="M24 -12a10 10 0 0 1 12 12z" fill="#B5573A" stroke="#5C3D2E" stroke-width="1.5"/>',

    "idli-sambar":
      '<ellipse cx="-16" cy="10" rx="38" ry="24" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-28" cy="8" r="13" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-4" cy="8" r="13" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-16" cy="-4" r="13" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="38" cy="10" r="16" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="38" cy="10" r="11" fill="#B5573A"/>',

    "masala-dosa":
      '<ellipse cx="0" cy="10" rx="58" ry="22" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<polygon points="-48,8 46,-16 42,14 -44,18" fill="#B5573A" stroke="#5C3D2E" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<line x1="-24" y1="6" x2="26" y2="-4" stroke="#FBF6EE" stroke-width="1.8" opacity="0.55"/>' +
      '<circle cx="-26" cy="24" r="9" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="0" cy="24" r="9" fill="#B5573A" stroke="#5C3D2E" stroke-width="2"/>',

    "dal-tadka-thali":
      '<circle cx="0" cy="2" r="44" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-16" cy="-10" r="14" fill="#B5573A" stroke="#5C3D2E" stroke-width="2"/>' +
      '<path d="M-21 -12l10 4M-15 -16l-3 9" stroke="#FBF6EE" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="16" cy="-10" r="13" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-10" cy="18" r="14" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="18" cy="16" r="11" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>',

    "rajma-chawal":
      '<path d="M-40 0h80a40 32 0 0 1-80 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M-36 0a36 18 0 0 1 36-18v18z" fill="#B5573A"/>' +
      '<path d="M0 0v-18a36 18 0 0 1 36 18z" fill="#F3E9DA"/>' +
      '<ellipse cx="-16" cy="-7" rx="4" ry="2.5" fill="#5C3D2E"/>' +
      '<ellipse cx="-8" cy="-11" rx="4" ry="2.5" fill="#5C3D2E"/>' +
      '<path d="M-12 -24c0-6 4-6 4-12M6 -24c0-6 4-6 4-12" fill="none" stroke="#B5573A" stroke-width="2" stroke-linecap="round"/>',

    "paneer-butter-masala-thali":
      '<circle cx="0" cy="2" r="44" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-14" cy="-8" r="16" fill="#B5573A" stroke="#5C3D2E" stroke-width="2"/>' +
      '<rect x="-21" y="-15" width="6" height="6" rx="1" fill="#FBF6EE"/>' +
      '<rect x="-12" y="-7" width="6" height="6" rx="1" fill="#FBF6EE"/>' +
      '<circle cx="19" cy="-8" r="12" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="0" cy="20" r="15" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>',

    "roti-sabzi-thali":
      '<circle cx="0" cy="2" r="44" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-14" cy="10" r="18" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-8" cy="4" r="17" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="1.8"/>' +
      '<circle cx="18" cy="-10" r="13" fill="#B5573A" opacity="0.88" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-14" cy="-18" r="10" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>',

    "jeera-rice-dal":
      '<path d="M-46 6h44a22 22 0 0 1-44 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M-42 6q18-24 36 0z" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="1.8"/>' +
      '<path d="M-30 -2l3 2M-20 -6l3 2M-15 1l3 1" stroke="#5C3D2E" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M4 6h42a21 22 0 0 1-42 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<ellipse cx="25" cy="6" rx="18" ry="6" fill="#B5573A"/>',

    "cucumber-onion-salad":
      '<ellipse cx="0" cy="4" rx="50" ry="28" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-18" cy="2" r="15" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="4" cy="-4" r="14" fill="none" stroke="#B5573A" stroke-width="3"/>' +
      '<circle cx="4" cy="-4" r="8" fill="none" stroke="#B5573A" stroke-width="2"/>' +
      '<circle cx="22" cy="8" r="13" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>',

    "sprouts-chaat":
      '<path d="M-40 2h80a40 32 0 0 1-80 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M-24 0c2-12 10-12 10-2M-6 0c0-14 8-14 10-2M12 0c2-10 10-10 10 0" fill="none" stroke="#5C3D2E" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle cx="-14" cy="-6" r="4" fill="#B5573A"/>' +
      '<circle cx="6" cy="-10" r="4" fill="#B5573A"/>' +
      '<circle cx="18" cy="-4" r="3.5" fill="#B5573A"/>',

    "seasonal-fruit-bowl":
      '<path d="M-40 4h80a40 32 0 0 1-80 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-16" cy="-4" r="13" fill="#B5573A" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="14" cy="-6" r="14" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="0" cy="-18" r="10" fill="#B5573A" opacity="0.8" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-26" cy="-12" r="5" fill="#5C3D2E" opacity="0.65"/>' +
      '<circle cx="-19" cy="-18" r="5" fill="#5C3D2E" opacity="0.65"/>' +
      '<path d="M12 -20q10-12 18-4" fill="none" stroke="#5C3D2E" stroke-width="2.2" stroke-linecap="round"/>',

    samosa:
      '<ellipse cx="0" cy="20" rx="50" ry="12" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.2"/>' +
      '<polygon points="-38,18 -14,-22 10,18" fill="#B5573A" stroke="#5C3D2E" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<polygon points="-8,18 14,-16 36,18" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<circle cx="38" cy="14" r="8" fill="#B5573A" stroke="#5C3D2E" stroke-width="1.8"/>',

    "veg-momos":
      '<circle cx="-8" cy="2" r="36" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="3"/>' +
      '<circle cx="-8" cy="2" r="29" fill="#F3E9DA" stroke="#B5573A" stroke-width="1.5" stroke-dasharray="5 3"/>' +
      '<circle cx="-19" cy="-8" r="9" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="3" cy="-8" r="9" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-22" cy="10" r="9" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="-4" cy="14" r="9" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="10" cy="6" r="8" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2"/>' +
      '<circle cx="40" cy="16" r="13" fill="#B5573A" stroke="#5C3D2E" stroke-width="2"/>',

    /* ---- Why / Story / Hero (wide cards) ---- */
    "made-with-love":
      '<path d="M-36 10h72a36 28 0 0 1-72 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M0 -8l-14-14a10 10 0 0 1 14-14a10 10 0 0 1 14 14z" fill="#B5573A" stroke="#5C3D2E" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M-24 2q24-10 48 0" stroke="#B5573A" stroke-width="2.5" fill="none" stroke-linecap="round"/>',

    "homemade-taste":
      '<path d="M-36 4h72a36 30 0 0 1-72 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M-42 4h8M34 4h8" stroke="#5C3D2E" stroke-width="3" stroke-linecap="round"/>' +
      '<line x1="10" y1="2" x2="36" y2="-28" stroke="#5C3D2E" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M-16 -10c0-8 5-8 5-16M0 -10c0-8 5-8 5-16" fill="none" stroke="#B5573A" stroke-width="2.2" stroke-linecap="round"/>',

    "comfort-of-home":
      '<path d="M-42 -4L0 -34l42 30" fill="none" stroke="#B5573A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M-28 8h56a28 22 0 0 1-56 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<path d="M-10 -4c0-5 3-5 3-10M6 -4c0-5 3-5 3-10" fill="none" stroke="#5C3D2E" stroke-width="2" stroke-linecap="round"/>',

    hero:
      '<circle cx="-54" cy="0" r="32" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-54" cy="0" r="18" fill="#B5573A" opacity="0.88"/>' +
      '<circle cx="0" cy="-2" r="42" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="-12" cy="-12" r="12" fill="#B5573A"/>' +
      '<circle cx="14" cy="-8" r="11" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="1.8"/>' +
      '<circle cx="2" cy="14" r="13" fill="#F3E9DA" stroke="#5C3D2E" stroke-width="1.8"/>' +
      '<circle cx="56" cy="2" r="26" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
      '<circle cx="56" cy="2" r="14" fill="#B5573A" opacity="0.72"/>'
  };

  var DEFAULT_SHAPE =
    '<path d="M-36 6h72a36 28 0 0 1-72 0z" fill="#FBF6EE" stroke="#5C3D2E" stroke-width="2.5"/>' +
    '<path d="M-12 -8c0-6 4-6 4-12M6 -8c0-6 4-6 4-12" fill="none" stroke="#B5573A" stroke-width="2.2" stroke-linecap="round"/>';

  function getFallbackSVG(key, label) {
    var safeKey = String(key || "");
    var isCircle = Boolean(CIRCLE_KEYS[safeKey]);
    var isWide = Boolean(WIDE_KEYS[safeKey]);
    var shape = SHAPES[safeKey] || DEFAULT_SHAPE;
    var safeLabel = escapeXml(label || safeKey.replace(/-/g, " "));
    var svg;

    if (isCircle) {
      svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">' +
        '<rect width="200" height="200" fill="#F3E9DA"/>' +
        '<circle cx="100" cy="100" r="88" fill="#FBF6EE" stroke="#B5573A" stroke-width="2" stroke-opacity="0.35"/>' +
        '<g transform="translate(100 100)">' + shape + '</g>' +
        '</svg>';
    } else {
      var w = isWide ? 320 : 300;
      var h = 200;
      var cx = w / 2;
      svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' +
        '<rect width="' + w + '" height="' + h + '" fill="#F3E9DA"/>' +
        '<rect x="12" y="12" width="' + (w - 24) + '" height="' + (h - 24) + '" rx="14" fill="#FBF6EE" stroke="#B5573A" stroke-width="1.5" stroke-opacity="0.3"/>' +
        '<g transform="translate(' + cx + ' 88)">' + shape + '</g>' +
        '<text x="' + cx + '" y="168" text-anchor="middle" font-family="Georgia,serif" font-size="13" font-weight="600" fill="#5C3D2E">' +
        safeLabel +
        '</text>' +
        '</svg>';
    }

    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  global.getFallbackSVG = getFallbackSVG;
})(window);
