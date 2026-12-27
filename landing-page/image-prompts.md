# Image Prompts — Mom's Magic Landing Page

This document lists every image slot on the landing page along with its section name, target file, recommended dimensions, aspect ratio, and AI image generation prompt.

All prompts follow the **Hearth & Table** photography style: warm natural morning sunlight, earthy terracotta/sage/cream palette, rustic wood and ceramicware, shallow depth of field, and no text or watermarks.

---

## Summary Table

| # | Slot | Section | Current File | Recommended Size | Aspect Ratio | Status |
|---|---|---|---|---|---|---|
| 1 | Hero Video Poster (Fallback) | Hero | `assets/hero-poster.jpg` | `1920 × 1080 px` | `16:9` | Frame extracted from `cover_video.mp4` (optional custom replacement) |
| 2 | Homemade Momos | Meals & Values (Gallery Card 1) | `assets/placeholder-momos.svg` | `800 × 534 px` (or `1200 × 800 px` Retina) | `3:2` | Placeholder — ready to replace |
| 3 | Homemade Rajma Chawal | Meals & Values (Gallery Card 2) | `assets/placeholder-rajma-chawal.svg` | `800 × 534 px` (or `1200 × 800 px` Retina) | `3:2` | Placeholder — ready to replace |
| 4 | Masala Dosa | Meals & Values (Gallery Card 3) | `assets/placeholder-masala-dosa.svg` | `800 × 534 px` (or `1200 × 800 px` Retina) | `3:2` | Placeholder — ready to replace |

> **Tip:** All 3 dish gallery cards are displayed at `height: 256px` (`16rem`) with `object-fit: cover` inside a 3-column grid on desktop (`~352 × 256 px` rendered, roughly `4:3` / `3:2`). Exporting at `1200 × 800 px` (JPG or WebP, `< 200 KB`) keeps them razor-sharp on Retina displays while loading quickly.

---

## Detailed Prompts

### 1. Hero Video Poster / Fallback Image
- **Section:** Hero (`<header class="hero">`)
- **File:** `assets/hero-poster.jpg`
- **Recommended Size:** `1920 × 1080 px` (`16:9`)
- **Note:** Currently populated with a crisp still frame extracted from `assets/cover_video.mp4` so the hero loads cleanly with zero delay. Use the prompt below only if you prefer a custom editorial fallback image.
- **Prompt:**
  > Overhead warm editorial photograph of an authentic Indian home-cooked thali meal with simmering yellow dal, fluffy phulka rotis, spiced sabzi, and steamed rice served in brass and ceramic bowls on a rustic dark wooden kitchen table. Soft golden morning sunlight streams across the table, creating an inviting, comforting atmosphere in a warm terracotta, espresso wood, and creamy linen color palette. Space in the center for white headline overlay, natural filmic grain, no text, no watermark.

---

### 2. Homemade Momos
- **Section:** Meals & Values — Gallery Card 1 (`#meals`)
- **File to Replace:** `assets/placeholder-momos.svg` (update `src` in `index.html` to e.g. `assets/momos.jpg`)
- **Recommended Size:** `800 × 534 px` (or `1200 × 800 px` for Retina), `3:2`
- **Prompt:**
  > Warm editorial food photograph of freshly steamed homemade vegetable momos nestled inside an open round bamboo steamer on a rustic wooden kitchen table, with a small terracotta bowl of vibrant spicy red tomato chutney beside it. Soft golden morning window light, gentle wisps of steam rising, creamy linen napkin, shallow depth of field, terracotta and warm ivory color palette, no text, no watermark.

---

### 3. Homemade Rajma Chawal
- **Section:** Meals & Values — Gallery Card 2 (`#meals`)
- **File to Replace:** `assets/placeholder-rajma-chawal.svg` (update `src` in `index.html` to e.g. `assets/rajma-chawal.jpg`)
- **Recommended Size:** `800 × 534 px` (or `1200 × 800 px` for Retina), `3:2`
- **Prompt:**
  > Overhead angled warm editorial food photograph of a comforting ceramic bowl of authentic homemade Indian rajma chawal — rich spiced red kidney bean curry paired with fluffy steamed basmati rice, garnished with fresh green coriander leaves — placed on a woven linen placemat beside a brass spoon and a clear glass of water. Soft sunlit home-kitchen ambiance, warm earthy tones, shallow depth of field, no text, no watermark.

---

### 4. Masala Dosa
- **Section:** Meals & Values — Gallery Card 3 (`#meals`)
- **File to Replace:** `assets/placeholder-masala-dosa.svg` (update `src` in `index.html` to e.g. `assets/masala-dosa.jpg`)
- **Recommended Size:** `800 × 534 px` (or `1200 × 800 px` for Retina), `3:2`
- **Prompt:**
  > Warm editorial food photograph of a home-cooked South Indian masala dosa with golden crispy edges rolled neatly on a rustic brass or ceramic plate, served alongside two small bowls of creamy white coconut chutney and steaming vegetable sambar garnished with curry leaves. Sunlit wooden dining table with soft morning shadows, lime wedge beside the plate, appetizing warm golden-brown tones, natural lifestyle food photography, no text, no watermark.
