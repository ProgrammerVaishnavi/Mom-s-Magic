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
    tiffinPauseCutoffHourIST: 21 // 9:00 PM IST the day before delivery
  };

  /**
   * Calculates delivery fee for an individual food order subtotal (in INR).
   * Returns 0 if subtotal >= freeAbove, otherwise fee.
   */
  function getDeliveryFee(subtotal) {
    const amount = Number(subtotal) || 0;
    if (amount <= 0) return 0;
    return amount >= DELIVERY_RULES.freeAbove ? 0 : DELIVERY_RULES.fee;
  }

  /**
   * Returns formatted delivery fee label per brief.
   */
  function getDeliveryFeeLabel(subtotal) {
    return getDeliveryFee(subtotal) === 0
      ? "Delivery: Free"
      : "Delivery fee: ₹" + DELIVERY_RULES.fee;
  }

  /**
   * Returns true if an individual order placed at createdAt is still within the
   * 10-minute cancellation window relative to nowDate (defaults to current time).
   */
  function canCancelOrder(createdAt, nowDate) {
    if (!createdAt) return false;
    const createdMs = new Date(createdAt).getTime();
    if (Number.isNaN(createdMs)) return false;
    const nowMs = (nowDate ? new Date(nowDate) : new Date()).getTime();
    const diffMs = nowMs - createdMs;
    const windowMs = DELIVERY_RULES.cancelWindowMinutes * 60 * 1000;
    return diffMs >= 0 && diffMs <= windowMs;
  }

  /**
   * Returns remaining whole minutes (rounded up) inside the cancel window.
   */
  function getCancelMinutesLeft(createdAt, nowDate) {
    if (!canCancelOrder(createdAt, nowDate)) return 0;
    const createdMs = new Date(createdAt).getTime();
    const nowMs = (nowDate ? new Date(nowDate) : new Date()).getTime();
    const windowMs = DELIVERY_RULES.cancelWindowMinutes * 60 * 1000;
    return Math.max(0, Math.ceil((windowMs - (nowMs - createdMs)) / 60000));
  }

  /**
   * Checks whether a tiffin pause/skip request for deliveryDateISO ("YYYY-MM-DD")
   * is allowed. Allowed ONLY strictly before 9:00 PM IST (Asia/Kolkata, UTC+05:30)
   * on the day BEFORE that delivery date.
   */
  function canPauseTiffinDate(deliveryDateISO, nowDate) {
    if (!deliveryDateISO || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDateISO)) return false;
    const parts = deliveryDateISO.split("-").map(Number);
    // Day before at 21:00:00 IST == UTC+05:30 -> subtract 5h30m to get exact UTC epoch
    const cutoffUtcMs =
      Date.UTC(parts[0], parts[1] - 1, parts[2] - 1, DELIVERY_RULES.tiffinPauseCutoffHourIST, 0, 0, 0) -
      (5 * 60 + 30) * 60 * 1000;
    const nowMs = (nowDate ? new Date(nowDate) : new Date()).getTime();
    return nowMs < cutoffUtcMs;
  }

  global.DELIVERY_RULES = DELIVERY_RULES;
  global.MomsMagicDelivery = {
    DELIVERY_RULES: DELIVERY_RULES,
    getDeliveryFee: getDeliveryFee,
    getDeliveryFeeLabel: getDeliveryFeeLabel,
    canCancelOrder: canCancelOrder,
    getCancelMinutesLeft: getCancelMinutesLeft,
    canPauseTiffinDate: canPauseTiffinDate
  };
})(window);
