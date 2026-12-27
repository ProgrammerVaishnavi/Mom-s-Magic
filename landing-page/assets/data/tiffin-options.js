/* ==========================================================================
   Mom's Magic — Daily Tiffin Customisation Options (assets/data/tiffin-options.js)
   NOTE: All options and extra prices below are placeholders.
   Adjust them to match your real kitchen pricing before launching.
   ========================================================================== */

(function (global) {
  "use strict";

  const TIFFIN_OPTIONS = {
    rotiTypes: [
      { id: "roti", label: "Roti", price: 0 },
      { id: "chapati", label: "Chapati", price: 0 },
      { id: "phulka", label: "Phulka", price: 0 }
    ],
    rotiCount: {
      min: 0,
      max: 6,
      pricePerExtra: 10 // Placeholder ₹ per roti above the slot's default count
    },
    spiceLevels: [
      { id: "mild", label: "Mild", price: 0 },
      { id: "medium", label: "Medium", price: 0 },
      { id: "spicy", label: "Spicy", price: 0 }
    ],
    salad: {
      price: 15 // Placeholder extra price when Salad is toggled Yes
    },
    achar: [
      { id: "none", label: "None", price: 0 },
      { id: "mango", label: "Mango", price: 10 },
      { id: "lemon", label: "Lemon", price: 10 },
      { id: "mixed-veg", label: "Mixed Veg", price: 12 }
    ],
    extras: [
      { id: "extra-dal", label: "Extra Dal", price: 30 },
      { id: "curd", label: "Curd", price: 20 },
      { id: "papad", label: "Papad", price: 10 },
      { id: "sweet", label: "Sweet", price: 35 }
    ],
    planTypes: [
      { id: "one-day", label: "One day", days: 1, showDays: false },
      { id: "weekly", label: "Weekly", days: 7, showDays: true },
      { id: "monthly", label: "Monthly", days: 30, showDays: true }
    ]
  };

  global.TIFFIN_OPTIONS = TIFFIN_OPTIONS;
})(window);
