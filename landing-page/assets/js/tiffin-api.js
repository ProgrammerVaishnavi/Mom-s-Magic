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
    const uid = await getAuthenticatedUserId(client);
    if (!uid) {
      throw new Error("Please log in to start a Daily Tiffin plan.");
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
      payment_method: input.paymentMethod === "upi" ? "upi" : "cod",
      upi_reference: input.paymentMethod === "upi" && input.upiReference
        ? String(input.upiReference).trim()
        : "",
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
   * Projects only customer-appropriate subscription fields (strips internal keys
   * like idempotency_key & pause_processed_at while staying compatible with pre-008 DBs).
   */
  function mapCustomerPlan(row) {
    if (!row || typeof row !== "object") return null;
    const out = {
      id: row.id,
      plan_code: row.plan_code,
      customer_name: row.customer_name || "",
      customer_email: row.customer_email || "",
      delivery_address: row.delivery_address,
      delivery_time: row.delivery_time,
      menu_date: row.menu_date,
      plan_type: row.plan_type,
      start_date: row.start_date,
      weekdays: row.weekdays,
      slots: row.slots,
      per_day_price: row.per_day_price,
      scheduled_days: row.scheduled_days,
      total_price: row.total_price,
      pause_from: row.pause_from,
      pause_to: row.pause_to,
      pause_status: row.pause_status,
      payment_method: row.payment_method,
      payment_status: row.payment_status,
      status: row.status,
      created_at: row.created_at
    };
    if (row.extended_days !== undefined) out.extended_days = row.extended_days;
    if (row.extended_end_date !== undefined) out.extended_end_date = row.extended_end_date;
    if (row.delivered_days !== undefined) out.delivered_days = row.delivered_days;
    if (row.amount_collected !== undefined) out.amount_collected = row.amount_collected;
    if (row.settlement_amount !== undefined) out.settlement_amount = row.settlement_amount;
    if (row.balance_due !== undefined) out.balance_due = row.balance_due;
    if (row.settled_at !== undefined) out.settled_at = row.settled_at;
    if (row.upi_reference !== undefined) out.upi_reference = row.upi_reference;
    if (row.is_demo_payment !== undefined) out.is_demo_payment = row.is_demo_payment;
    if (row.payment_verified_at !== undefined) out.payment_verified_at = row.payment_verified_at;
    if (row.payment_verification_note !== undefined) out.payment_verification_note = row.payment_verification_note;
    return out;
  }

  // Explicit safe column lists (NEVER expose idempotency_key, pause_processed_at, or payment_verified_by).
  // Falls back cleanly to 008 / BASE list on pre-012 / pre-008 databases (42703 / PGRST204).
  const SAFE_SUB_COLUMNS_012 = [
    "id", "plan_code", "customer_name", "customer_email", "delivery_address", "delivery_time", "menu_date",
    "plan_type", "start_date", "weekdays", "slots",
    "per_day_price", "scheduled_days", "total_price",
    "pause_from", "pause_to", "pause_status",
    "extended_days", "extended_end_date", "delivered_days", "amount_collected",
    "settlement_amount", "balance_due", "settled_at",
    "payment_method", "payment_status", "upi_reference", "is_demo_payment",
    "payment_verified_at", "payment_verification_note",
    "status", "created_at"
  ].join(", ");

  const SAFE_SUB_COLUMNS_008 = [
    "id", "plan_code", "customer_name", "customer_email", "delivery_address", "delivery_time", "menu_date",
    "plan_type", "start_date", "weekdays", "slots",
    "per_day_price", "scheduled_days", "total_price",
    "pause_from", "pause_to", "pause_status",
    "extended_days", "extended_end_date", "delivered_days", "amount_collected",
    "settlement_amount", "balance_due", "settled_at",
    "payment_method", "payment_status", "status", "created_at"
  ].join(", ");

  const SAFE_SUB_COLUMNS_BASE = [
    "id", "plan_code", "customer_name", "customer_email", "delivery_address", "delivery_time", "menu_date",
    "plan_type", "start_date", "weekdays", "slots",
    "per_day_price", "scheduled_days", "total_price",
    "pause_from", "pause_to", "pause_status",
    "payment_method", "payment_status", "status", "created_at"
  ].join(", ");

  function isMissingColError(err) {
    if (!err) return false;
    const code = String(err.code || "");
    const msg = String(err.message || "");
    return code === "42703" || code === "PGRST204" || /column .* does not exist/i.test(msg) || /schema cache/i.test(msg);
  }

  /**
   * Lists the authenticated customer's tiffin subscriptions from Supabase (RLS-protected).
   * Uses explicit safe columns (compatible with 009 column-level restrictions, 012, and pre-008 DBs).
   */
  async function listMyTiffinPlans() {
    const client = getClient();
    if (!client) return [];
    const uid = await getAuthenticatedUserId(client);
    if (!uid) return [];

    let { data, error } = await client
      .from("tiffin_subscriptions")
      .select(SAFE_SUB_COLUMNS_012)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error && isMissingColError(error)) {
      const retry008 = await client
        .from("tiffin_subscriptions")
        .select(SAFE_SUB_COLUMNS_008)
        .order("created_at", { ascending: false })
        .limit(30);
      data = retry008.data;
      error = retry008.error;
    }

    if (error && isMissingColError(error)) {
      const retry = await client
        .from("tiffin_subscriptions")
        .select(SAFE_SUB_COLUMNS_BASE)
        .order("created_at", { ascending: false })
        .limit(30);
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;
    return (data || []).map(mapCustomerPlan).filter(Boolean);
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

  /**
   * Submits or updates a customer's UPI transaction reference on an unpaid UPI plan.
   */
  async function submitPaymentReference(subscriptionId, upiReference) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const uid = await getAuthenticatedUserId(client);
    if (!uid) throw new Error("Please log in to submit a payment reference.");
    const { data, error } = await client.rpc("submit_payment_reference", {
      p_kind: "tiffin",
      p_record_id: subscriptionId,
      p_upi_reference: String(upiReference || "").trim()
    });
    if (error) throw error;
    return data;
  }

  global.MomsMagicTiffinAPI = {
    generateIdempotencyKey: generateIdempotencyKey,
    formatPlanStatusLabel: formatPlanStatusLabel,
    formatPauseStatusLabel: formatPauseStatusLabel,
    createTiffinSubscription: createTiffinSubscription,
    submitPaymentReference: submitPaymentReference,
    listMyTiffinPlans: listMyTiffinPlans,
    requestPause: requestPause,
    cancelTiffinPlan: cancelTiffinPlan
  };
})(window);
