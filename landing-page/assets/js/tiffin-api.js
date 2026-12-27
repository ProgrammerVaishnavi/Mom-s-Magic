/* ==========================================================================
   Mom's Magic — Supabase Daily Tiffin API Helper (assets/js/tiffin-api.js)
   - Creates tiffin subscriptions ONLY via `create_tiffin_subscription` RPC,
     which validates dates (Asia/Kolkata), slots, customisations, weekdays,
     and calculates per-day & total price on the database server.
   - Manages own plans via RLS-protected SELECT + `request_tiffin_pause` and
     `cancel_tiffin_subscription` RPCs.
   - Payment method for v1: Cash on Delivery (delivery included in Lucknow).
   ========================================================================== */

(function (global) {
  "use strict";

  const PLAN_STATUS_LABELS = {
    pending: "Pending",
    active: "Active",
    paused: "Paused",
    cancelled: "Cancelled",
    completed: "Completed"
  };

  const PAUSE_STATUS_LABELS = {
    none: "",
    requested: "Requested",
    approved: "Approved",
    rejected: "Rejected"
  };

  function generateIdempotencyKey() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return global.crypto.randomUUID();
    }
    return "tiffin-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function formatPlanStatusLabel(status) {
    const key = String(status || "pending").toLowerCase();
    return PLAN_STATUS_LABELS[key] || "Pending";
  }

  function formatPauseStatusLabel(status) {
    const key = String(status || "none").toLowerCase();
    return PAUSE_STATUS_LABELS[key] || "";
  }

  function getClient() {
    return typeof global.getSupabaseClient === "function" ? global.getSupabaseClient() : null;
  }

  async function getAuthenticatedUserId(client) {
    const { data, error } = await client.auth.getSession();
    if (error || !data || !data.session || !data.session.user) return null;
    return data.session.user.id;
  }

  /**
   * Submits a Daily Tiffin subscription via the server-side RPC.
   * All pricing is computed in Postgres — never send trusted totals.
   */
  async function createTiffinSubscription(input) {
    const client = getClient();
    if (!client) {
      throw new Error("Tiffin subscription service is not configured yet.");
    }

    const payload = {
      idempotency_key: input.idempotencyKey || generateIdempotencyKey(),
      customer_name: String(input.customerName || "").trim(),
      customer_email: String(input.customerEmail || "").trim().toLowerCase(),
      delivery_address: String(input.deliveryAddress || "").trim(),
      delivery_time: String(input.deliveryTime || "").trim(),
      menu_date: String(input.menuDate || "").trim(),
      plan_type: input.planType || "one-day",
      start_date: String(input.startDate || "").trim(),
      weekdays: Array.isArray(input.weekdays) ? input.weekdays : [1, 2, 3, 4, 5, 6],
      pause_from: input.pauseFrom ? String(input.pauseFrom).trim() : "",
      pause_to: input.pauseTo ? String(input.pauseTo).trim() : "",
      slots: (input.slots || []).map(function (s) {
        return {
          slot: s.slot,
          roti_type: s.rotiType || "roti",
          roti_count: Number(s.rotiCount) || 0,
          spice_level: s.spiceLevel || "medium",
          salad: Boolean(s.salad),
          achar_id: s.acharId || "none",
          extra_ids: Array.isArray(s.extraIds) ? s.extraIds : []
        };
      })
    };

    const { data, error } = await client.rpc("create_tiffin_subscription", { p_payload: payload });
    if (error) {
      throw error;
    }
    return data;
  }

  /**
   * Lists the authenticated customer's tiffin subscriptions from Supabase (RLS-protected).
   */
  async function listMyTiffinPlans() {
    const client = getClient();
    if (!client) return [];
    const uid = await getAuthenticatedUserId(client);
    if (!uid) return [];

    const { data, error } = await client
      .from("tiffin_subscriptions")
      .select(
        "id, plan_code, delivery_address, delivery_time, menu_date, plan_type, start_date, weekdays, slots, per_day_price, scheduled_days, total_price, pause_from, pause_to, pause_status, payment_method, payment_status, status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw error;
    return data || [];
  }

  /**
   * Requests a pause/skip date range on an owned subscription.
   * Server enforces the 9:00 PM IST day-before cutoff.
   */
  async function requestPause(subscriptionId, pauseFrom, pauseTo) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const { data, error } = await client.rpc("request_tiffin_pause", {
      p_subscription_id: subscriptionId,
      p_pause_from: pauseFrom,
      p_pause_to: pauseTo
    });
    if (error) throw error;
    return data;
  }

  /**
   * Cancels an owned tiffin subscription.
   */
  async function cancelTiffinPlan(subscriptionId) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const { data, error } = await client.rpc("cancel_tiffin_subscription", {
      p_subscription_id: subscriptionId
    });
    if (error) throw error;
    return data;
  }

  global.MomsMagicTiffinAPI = {
    generateIdempotencyKey: generateIdempotencyKey,
    formatPlanStatusLabel: formatPlanStatusLabel,
    formatPauseStatusLabel: formatPauseStatusLabel,
    createTiffinSubscription: createTiffinSubscription,
    listMyTiffinPlans: listMyTiffinPlans,
    requestPause: requestPause,
    cancelTiffinPlan: cancelTiffinPlan
  };
})(window);
