/* ==========================================================================
   Mom's Magic — Supabase Orders & Addresses Helper (assets/js/orders-api.js)
   - Addresses are saved per user in public.addresses (RLS-protected).
   - Orders are placed ONLY via the server-side Postgres RPC `place_order`,
     which validates availability, quantity, and calculates all prices/totals.
   - Double-click duplicates are prevented via a per-attempt idempotency key.
   - Payment method for v1: Cash on Delivery (COD).
   ========================================================================== */

(function (global) {
  "use strict";

  const STATUS_LABELS = {
    pending: "Pending",
    confirmed: "Confirmed",
    preparing: "Preparing",
    out_for_delivery: "Out for delivery",
    delivered: "Delivered",
    cancelled: "Cancelled"
  };

  function generateIdempotencyKey() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return global.crypto.randomUUID();
    }
    return "idem-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function formatStatusLabel(status) {
    const key = String(status || "pending").toLowerCase();
    return STATUS_LABELS[key] || "Pending";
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
   * Lists the logged-in customer's saved addresses from public.addresses.
   */
  async function listAddresses() {
    const client = getClient();
    if (!client) return [];
    const uid = await getAuthenticatedUserId(client);
    if (!uid) return [];

    const { data, error } = await client
      .from("addresses")
      .select("id, label, recipient_name, phone, full_address, area, is_default, created_at")
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) throw error;
    return (data || []).map(function (row) {
      return {
        id: row.id,
        label: row.label || "Home",
        name: row.recipient_name || "",
        phone: row.phone || "",
        address: row.full_address || "",
        area: row.area || "",
        isDefault: Boolean(row.is_default)
      };
    });
  }

  /**
   * Inserts or updates one address owned by the logged-in customer.
   */
  async function saveAddress(addr) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const uid = await getAuthenticatedUserId(client);
    if (!uid) throw new Error("Please log in to save a delivery address.");

    const payload = {
      user_id: uid,
      label: ["Home", "Hostel", "PG", "Other"].includes(addr.label) ? addr.label : "Home",
      recipient_name: String(addr.name || "").trim(),
      phone: String(addr.phone || "").trim(),
      full_address: String(addr.address || "").trim(),
      area: addr.area ? String(addr.area).trim() : null
    };

    const isUuid = typeof addr.id === "string" && /^[0-9a-f-]{36}$/i.test(addr.id);
    const res = isUuid
      ? await client
          .from("addresses")
          .update({
            label: payload.label,
            recipient_name: payload.recipient_name,
            phone: payload.phone,
            full_address: payload.full_address,
            area: payload.area
          })
          .eq("id", addr.id)
          .select("id, label, recipient_name, phone, full_address, area, is_default")
          .single()
      : await client
          .from("addresses")
          .insert(payload)
          .select("id, label, recipient_name, phone, full_address, area, is_default")
          .single();

    if (res.error) throw res.error;
    const row = res.data;
    return {
      id: row.id,
      label: row.label,
      name: row.recipient_name,
      phone: row.phone,
      address: row.full_address,
      area: row.area || "",
      isDefault: Boolean(row.is_default)
    };
  }

  /**
   * Maps cart entries to minimal server-validated payloads (no trusted prices!).
   */
  function buildServerOrderItems(cartItems) {
    return (cartItems || []).map(function (item) {
      return {
        dish_id: item.dishId,
        quantity: Number(item.qty) || 1,
        customisations:
          item.customisations && typeof item.customisations === "object"
            ? item.customisations
            : {}
      };
    });
  }

  /**
   * Calls the server-side `place_order` RPC (prices/totals calculated in Postgres).
   */
  async function placeOrder(orderInput) {
    const client = getClient();
    if (!client) {
      throw new Error("Ordering service is not configured yet.");
    }
    const uid = await getAuthenticatedUserId(client);
    if (!uid) {
      throw new Error("Please log in to place your order.");
    }

    const payload = {
      idempotency_key: orderInput.idempotencyKey || generateIdempotencyKey(),
      customer_name: String(orderInput.customerName || "").trim(),
      customer_email: String(orderInput.customerEmail || "").trim().toLowerCase(),
      customer_phone: String(orderInput.customerPhone || "").trim(),
      delivery_address: String(orderInput.deliveryAddress || "").trim(),
      tip_amount: Math.max(0, Math.round(Number(orderInput.tipAmount) || 0)),
      notes: orderInput.notes ? String(orderInput.notes).trim() : "",
      items: buildServerOrderItems(orderInput.cartItems)
    };

    const { data, error } = await client.rpc("place_order", { p_payload: payload });
    if (error) {
      throw error;
    }
    return data;
  }

  /**
   * Fetches the authenticated customer's orders + items from Supabase (RLS-protected).
   */
  async function listMyOrders() {
    const client = getClient();
    if (!client) return [];
    const uid = await getAuthenticatedUserId(client);
    if (!uid) return [];

    const { data, error } = await client
      .from("orders")
      .select(
        "id, order_code, subtotal, tip_amount, delivery_fee, total_amount, payment_method, payment_status, order_status, delivery_address, created_at, order_items ( dish_name, quantity, unit_total_price, line_total_price )"
      )
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw error;
    return data || [];
  }

  /**
   * Cancels an authenticated customer's own order (server enforces 10-minute window).
   */
  async function cancelOrder(orderId) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const { data, error } = await client.rpc("cancel_order", { p_order_id: orderId });
    if (error) throw error;
    return data;
  }

  global.MomsMagicOrdersAPI = {
    generateIdempotencyKey: generateIdempotencyKey,
    formatStatusLabel: formatStatusLabel,
    listAddresses: listAddresses,
    saveAddress: saveAddress,
    placeOrder: placeOrder,
    cancelOrder: cancelOrder,
    listMyOrders: listMyOrders
  };
})(window);
