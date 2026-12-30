/* ==========================================================================
   Mom's Magic — Delivery Fee, Service Area & Cancellation Rules
   NOTE: Placeholder values. Confirm and update these before launch.
   Specific Lucknow neighbourhoods are NOT listed yet — add approved areas here:
     // neighbourhoods: ["Add approved Lucknow area 1", "Add approved Lucknow area 2"]
   ========================================================================== */

(function (global) {
  "use strict";

  const DELIVERY_RULES = {
    city: "Lucknow",
    freeAbove: 199,
    fee: 30,
    tiffinDeliveryIncluded: true,
    cancelWindowMinutes: 10,
    sameDayCutoffHours: 2, // 2 hours before selected meal delivery window starts (IST)
    tiffinPauseCutoffHourIST: 21 // 9:00 PM IST the day before delivery
  };

  // Approved default delivery windows (Asia/Kolkata / IST)
  const DEFAULT_DELIVERY_WINDOWS = {
    "breakfast": ["7:00 AM - 9:00 AM"],
    "brunch": ["10:00 AM - 11:30 AM"],
    "lunch": ["12:00 PM - 2:00 PM"],
    "salads-fruits": ["3:00 PM - 4:00 PM"],
    "evening-snacks": ["4:00 PM - 6:00 PM"],
    "dinner": ["7:00 PM - 9:00 PM"]
  };

  function getTodayIST(nowDate) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(nowDate ? new Date(nowDate) : new Date());
  }

  function getNowMinutesIST(nowDate) {
    const d = nowDate ? new Date(nowDate) : new Date();
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(d);
    const h = Number((parts.find(function (p) { return p.type === "hour"; }) || {}).value || 0) % 24;
    const m = Number((parts.find(function (p) { return p.type === "minute"; }) || {}).value || 0);
    return h * 60 + m;
  }

  function toMinutes12h(hourStr, minStr, ampmStr) {
    let h = Number(hourStr);
    const m = Number(minStr || 0);
    if (Number.isNaN(h) || Number.isNaN(m) || h < 1 || h > 12 || m < 0 || m > 59) return null;
    const ap = String(ampmStr || "").toUpperCase();
    if (ap === "AM") {
      if (h === 12) h = 0;
    } else if (ap === "PM") {
      if (h !== 12) h += 12;
    } else {
      return null;
    }
    return h * 60 + m;
  }

  /**
   * Parses a delivery window like "12:00 PM - 2:00 PM" or "7:30 AM – 8:30 AM (to be confirmed)".
   * Returns { startMinutes, endMinutes } or null if invalid / start >= end.
   */
  function parseDeliveryWindow(windowStr) {
    const s = String(windowStr || "").replace(/\([^)]*\)/g, "").trim();
    const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i);
    if (!m) return null;
    const startMinutes = toMinutes12h(m[1], m[2] || "0", m[3]);
    const endMinutes = toMinutes12h(m[4], m[5] || "0", m[6]);
    if (startMinutes === null || endMinutes === null || startMinutes >= endMinutes) return null;
    return { startMinutes: startMinutes, endMinutes: endMinutes };
  }

  function isValidDeliveryWindow(windowStr) {
    return parseDeliveryWindow(windowStr) !== null;
  }

  function getDefaultDeliveryWindows(slotId) {
    const list = DEFAULT_DELIVERY_WINDOWS[String(slotId || "")];
    return Array.isArray(list) ? list.slice() : [];
  }

  /**
   * Approved same-day rule: allow same-day orders until 2 hours before the
   * selected meal delivery window starts (IST). Advance dates always open.
   * Past dates always closed.
   */
  function isSameDaySlotClosed(deliveryDateISO, windowStr, nowDate) {
    if (!deliveryDateISO || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDateISO)) return false;
    const today = getTodayIST(nowDate);
    if (deliveryDateISO < today) return true;
    if (deliveryDateISO > today) return false;
    const parsed = parseDeliveryWindow(windowStr);
    if (!parsed) return false;
    const cutoffMinutes = parsed.startMinutes - DELIVERY_RULES.sameDayCutoffHours * 60;
    return getNowMinutesIST(nowDate) >= cutoffMinutes;
  }

  /**
   * Returns true if ALL windows in a slot are closed for the given delivery date.
   */
  function isSlotClosedForDate(deliveryDateISO, windows, nowDate) {
    const list = Array.isArray(windows) ? windows.filter(Boolean) : [];
    if (list.length === 0) return false;
    const today = getTodayIST(nowDate);
    if (deliveryDateISO && deliveryDateISO < today) return true;
    if (deliveryDateISO && deliveryDateISO > today) return false;
    const parseable = list.filter(isValidDeliveryWindow);
    if (parseable.length === 0) return false;
    return parseable.every(function (w) { return isSameDaySlotClosed(deliveryDateISO, w, nowDate); });
  }

  function getDeliveryFee(subtotal) {
    const amount = Number(subtotal) || 0;
    if (amount <= 0) return 0;
    return amount >= DELIVERY_RULES.freeAbove ? 0 : DELIVERY_RULES.fee;
  }

  function getDeliveryFeeLabel(subtotal) {
    return getDeliveryFee(subtotal) === 0
      ? "Delivery: Free"
      : "Delivery fee: ₹" + DELIVERY_RULES.fee;
  }

  function canCancelOrder(createdAt, nowDate) {
    if (!createdAt) return false;
    const createdMs = new Date(createdAt).getTime();
    if (Number.isNaN(createdMs)) return false;
    const nowMs = (nowDate ? new Date(nowDate) : new Date()).getTime();
    const diffMs = nowMs - createdMs;
    const windowMs = DELIVERY_RULES.cancelWindowMinutes * 60 * 1000;
    return diffMs >= 0 && diffMs <= windowMs;
  }

  function getCancelMinutesLeft(createdAt, nowDate) {
    if (!canCancelOrder(createdAt, nowDate)) return 0;
    const createdMs = new Date(createdAt).getTime();
    const nowMs = (nowDate ? new Date(nowDate) : new Date()).getTime();
    const windowMs = DELIVERY_RULES.cancelWindowMinutes * 60 * 1000;
    return Math.max(0, Math.ceil((windowMs - (nowMs - createdMs)) / 60000));
  }

  function canPauseTiffinDate(deliveryDateISO, nowDate) {
    if (!deliveryDateISO || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDateISO)) return false;
    const parts = deliveryDateISO.split("-").map(Number);
    const cutoffUtcMs =
      Date.UTC(parts[0], parts[1] - 1, parts[2] - 1, DELIVERY_RULES.tiffinPauseCutoffHourIST, 0, 0, 0) -
      (5 * 60 + 30) * 60 * 1000;
    const nowMs = (nowDate ? new Date(nowDate) : new Date()).getTime();
    return nowMs < cutoffUtcMs;
  }

  global.DELIVERY_RULES = DELIVERY_RULES;
  global.DEFAULT_DELIVERY_WINDOWS = DEFAULT_DELIVERY_WINDOWS;
  global.MomsMagicDelivery = {
    DELIVERY_RULES: DELIVERY_RULES,
    DEFAULT_DELIVERY_WINDOWS: DEFAULT_DELIVERY_WINDOWS,
    getTodayIST: getTodayIST,
    getNowMinutesIST: getNowMinutesIST,
    parseDeliveryWindow: parseDeliveryWindow,
    isValidDeliveryWindow: isValidDeliveryWindow,
    getDefaultDeliveryWindows: getDefaultDeliveryWindows,
    isSameDaySlotClosed: isSameDaySlotClosed,
    isSlotClosedForDate: isSlotClosedForDate,
    getDeliveryFee: getDeliveryFee,
    getDeliveryFeeLabel: getDeliveryFeeLabel,
    canCancelOrder: canCancelOrder,
    getCancelMinutesLeft: getCancelMinutesLeft,
    canPauseTiffinDate: canPauseTiffinDate
  };
})(window);
