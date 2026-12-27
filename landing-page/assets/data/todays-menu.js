/* ==========================================================================
   Mom's Magic — Daily Tiffin "Today's Meal" Data (assets/data/todays-menu.js)
   NOTE: All names, items, dates, and prices below are placeholders.
   The home chef or restaurant partner updates this file each day.
   ========================================================================== */

(function (global) {
  "use strict";

  const TODAYS_MENU = {
    date: "27 December 2026",
    partnerLabel: "Home chef partner",
    slots: {
      breakfast: {
        id: "breakfast",
        title: "Breakfast",
        basePrice: 75,
        defaultRotiCount: 2,
        imageKey: "breakfast",
        imageQuery: "Indian breakfast thali",
        deliverySlots: [
          "7:30 AM – 8:30 AM (to be confirmed)",
          "8:30 AM – 9:30 AM (to be confirmed)",
          "9:30 AM – 10:15 AM (to be confirmed)"
        ],
        items: [
          { name: "Aloo Paratha", quantity: "2 pcs" },
          { name: "Fresh Curd", quantity: "1 cup" },
          { name: "Homestyle Pickle", quantity: "1 serving" }
        ]
      },
      brunch: {
        id: "brunch",
        title: "Brunch",
        basePrice: 95,
        defaultRotiCount: 0,
        imageKey: "brunch",
        imageQuery: "Indian brunch dosa",
        deliverySlots: [
          "10:30 AM – 11:15 AM (to be confirmed)",
          "11:15 AM – 12:00 PM (to be confirmed)"
        ],
        items: [
          { name: "Masala Dosa", quantity: "1 large" },
          { name: "Vegetable Sambar", quantity: "1 bowl" },
          { name: "Coconut Chutney", quantity: "1 cup" }
        ]
      },
      lunch: {
        id: "lunch",
        title: "Lunch",
        basePrice: 120,
        defaultRotiCount: 3,
        imageKey: "lunch",
        imageQuery: "Indian lunch thali",
        deliverySlots: [
          "12:30 PM – 1:15 PM (to be confirmed)",
          "1:15 PM – 2:00 PM (to be confirmed)",
          "2:00 PM – 2:45 PM (to be confirmed)"
        ],
        items: [
          { name: "Roti", quantity: "3 pcs" },
          { name: "Dal Tadka", quantity: "1 bowl" },
          { name: "Seasonal Sabzi", quantity: "1 bowl" },
          { name: "Steamed Rice", quantity: "1 portion" },
          { name: "Fresh Salad", quantity: "1 small plate" }
        ]
      },
      dinner: {
        id: "dinner",
        title: "Dinner",
        basePrice: 130,
        defaultRotiCount: 3,
        imageKey: "dinner",
        imageQuery: "Indian dinner roti sabzi",
        deliverySlots: [
          "7:30 PM – 8:15 PM (to be confirmed)",
          "8:15 PM – 9:00 PM (to be confirmed)",
          "9:00 PM – 9:45 PM (to be confirmed)"
        ],
        items: [
          { name: "Roti", quantity: "3 pcs" },
          { name: "Paneer Sabzi", quantity: "1 bowl" },
          { name: "Homestyle Dal", quantity: "1 bowl" },
          { name: "Steamed Rice", quantity: "1 portion" }
        ]
      }
    }
  };

  global.TODAYS_MENU = TODAYS_MENU;
})(window);
