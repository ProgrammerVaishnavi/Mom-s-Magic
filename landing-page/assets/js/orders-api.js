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

  // Explicit column lists: tries proposal 011 columns first, falls back cleanly
  // to base v1.0 columns on Postgres 42703 or PostgREST PGRST204 (schema cache).
  const ADDRESS_COLS_BASE = "id, label, recipient_name, phone, full_address, area, is_default, created_at";
  const ADDRESS_COLS_EXTENDED =
    ADDRESS_COLS_BASE + ", details, city, pincode, landmark, delivery_instructions, latitude, longitude, in_lucknow";
  const ALLOWED_LABELS_EXTENDED = ["Home", "Hostel", "PG", "Work", "Other"];
  const ALLOWED_LABELS_BASE = ["Home", "Hostel", "PG", "Other"];

  function parseCoord(val) {
    if (val === null || val === undefined || val === "") return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }

  function mapAddressRow(row) {
    return {
      id: row.id,
      label: row.label || "Home",
      name: row.recipient_name || "",
      phone: row.phone || "",
      address: row.full_address || "",
      area: row.area || "",
      city: row.city || "",
      pincode: row.pincode || "",
      landmark: row.landmark || "",
      instructions: row.delivery_instructions || "",
      details: row.details && typeof row.details === "object" ? row.details : {},
      lat: parseCoord(row.latitude),
      lon: parseCoord(row.longitude),
      inLucknow: typeof row.in_lucknow === "boolean" ? row.in_lucknow : null,
      isDefault: Boolean(row.is_default)
    };
  }

  function isUndefinedColumnError(err) {
    if (!err) return false;
    const code = String(err.code || "");
    const msg = String(err.message || "");
    return (
      code === "42703" ||
      code === "PGRST204" ||
      /column .* does not exist/i.test(msg) ||
      /could not find the ['"].+['"] column of ['"].+['"] in the schema cache/i.test(msg)
    );
  }

  /**
   * Lists the logged-in customer's saved addresses from public.addresses.
   */
  async function listAddresses() {
    const client = getClient();
    if (!client) return [];
    const uid = await getAuthenticatedUserId(client);
    if (!uid) return [];

    let res = await client
      .from("addresses")
      .select(ADDRESS_COLS_EXTENDED)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false });

    if (res.error && isUndefinedColumnError(res.error)) {
      res = await client
        .from("addresses")
        .select(ADDRESS_COLS_BASE)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });
    }

    if (res.error) throw res.error;
    return (res.data || []).map(mapAddressRow);
  }

  /**
   * Inserts or updates one address owned by the logged-in customer.
   * Backward-compatible with both pre-011 and post-011 schemas (42703 & PGRST204).
   */
  async function saveAddress(addr) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const uid = await getAuthenticatedUserId(client);
    if (!uid) throw new Error("Please log in to save a delivery address.");

    const rawLabel = String(addr.label || "Home").trim();
    const extLabel = ALLOWED_LABELS_EXTENDED.includes(rawLabel) ? rawLabel : "Home";
    const baseLabel = ALLOWED_LABELS_BASE.includes(extLabel) ? extLabel : "Other";
    const fullText = String(addr.address || "").trim();
    const baseFullText =
      extLabel === "Work" && baseLabel === "Other" && !/^work\s*:/i.test(fullText)
        ? "Work: " + fullText
        : fullText;

    const basePayload = {
      label: baseLabel,
      recipient_name: String(addr.name || "").trim(),
      phone: String(addr.phone || "").trim(),
      full_address: baseFullText,
      area: addr.area ? String(addr.area).trim() : null
    };

    const pincodeClean = addr.pincode ? String(addr.pincode).replace(/\D/g, "").trim() : "";
    const extendedPayload = {
      label: extLabel,
      recipient_name: basePayload.recipient_name,
      phone: basePayload.phone,
      full_address: fullText,
      area: basePayload.area,
      details: addr.details && typeof addr.details === "object" ? addr.details : {},
      city: addr.city ? String(addr.city).trim() : "Lucknow",
      pincode: /^\d{6}$/.test(pincodeClean) ? pincodeClean : null,
      landmark: addr.landmark ? String(addr.landmark).trim() : null,
      delivery_instructions: addr.instructions ? String(addr.instructions).trim() : null,
      latitude: parseCoord(addr.lat),
      longitude: parseCoord(addr.lon),
      in_lucknow: typeof addr.inLucknow === "boolean" ? addr.inLucknow : null
    };

    const isUuid = typeof addr.id === "string" && /^[0-9a-f-]{36}$/i.test(addr.id);

    let res = isUuid
      ? await client.from("addresses").update(extendedPayload).eq("id", addr.id).select(ADDRESS_COLS_EXTENDED).single()
      : await client.from("addresses").insert(Object.assign({ user_id: uid }, extendedPayload)).select(ADDRESS_COLS_EXTENDED).single();

    if (res.error && isUndefinedColumnError(res.error)) {
      res = isUuid
        ? await client.from("addresses").update(basePayload).eq("id", addr.id).select(ADDRESS_COLS_BASE).single()
        : await client.from("addresses").insert(Object.assign({ user_id: uid }, basePayload)).select(ADDRESS_COLS_BASE).single();
    }

    if (res.error) throw res.error;
    return mapAddressRow(res.data);
  }

  /**
   * Deletes one saved address owned by the logged-in customer (RLS-enforced).
   * Does NOT affect existing order or tiffin subscription snapshots.
   */
  async function deleteAddress(addressId) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const uid = await getAuthenticatedUserId(client);
    if (!uid) throw new Error("Please log in to delete a delivery address.");
    if (!addressId || typeof addressId !== "string") throw new Error("Invalid address ID.");

    const { error } = await client
      .from("addresses")
      .delete()
      .eq("id", addressId);

    if (error) throw error;
    return { deleted: true, id: addressId };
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
      payment_method: orderInput.paymentMethod === "upi" ? "upi" : "cod",
      upi_reference: orderInput.paymentMethod === "upi" && orderInput.upiReference
        ? String(orderInput.upiReference).trim()
        : "",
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
   * Throws structured errors when client is unavailable or session is missing/expired,
   * so the UI NEVER confuses an API/session failure with an empty order history.
   */
  async function listMyOrders() {
    const client = getClient();
    if (!client) {
      const err = new Error("Order service is temporarily unavailable.");
      err.code = "CLIENT_UNAVAILABLE";
      throw err;
    }
    const uid = await getAuthenticatedUserId(client);
    if (!uid) {
      const err = new Error("Please log in to view your orders.");
      err.code = "UNAUTHENTICATED";
      throw err;
    }

    let res = await client
      .from("orders")
      .select(
        "id, order_code, customer_name, customer_email, customer_phone, notes, subtotal, tip_amount, delivery_fee, total_amount, payment_method, payment_status, upi_reference, is_demo_payment, payment_verified_at, payment_verification_note, order_status, delivery_address, cancel_reason, created_at, order_items ( dish_id, dish_name, quantity, unit_base_price, customisations, unit_total_price, line_total_price )"
      )
      .order("created_at", { ascending: false })
      .limit(30);

    // Fallback if 012/006 columns aren't applied yet
    if (res.error && isUndefinedColumnError(res.error)) {
      res = await client
        .from("orders")
        .select(
          "id, order_code, customer_name, customer_phone, subtotal, tip_amount, delivery_fee, total_amount, payment_method, payment_status, order_status, delivery_address, created_at, order_items ( dish_id, dish_name, quantity, customisations, unit_total_price, line_total_price )"
        )
        .order("created_at", { ascending: false })
        .limit(30);
    }

    // Fallback if dish_id column isn't exposed on older schemas
    if (res.error && isUndefinedColumnError(res.error)) {
      res = await client
        .from("orders")
        .select(
          "id, order_code, subtotal, tip_amount, delivery_fee, total_amount, payment_method, payment_status, order_status, delivery_address, created_at, order_items ( dish_name, quantity, unit_total_price, line_total_price )"
        )
        .order("created_at", { ascending: false })
        .limit(30);
    }

    if (res.error) throw res.error;
    return res.data || [];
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

  /**
   * Submits or updates a customer's UPI transaction reference on an unpaid UPI order.
   * Server validates format, cross-table uniqueness, ownership, and forces demo mode.
   */
  async function submitPaymentReference(orderId, upiReference) {
    const client = getClient();
    if (!client) throw new Error("Database is not configured yet.");
    const uid = await getAuthenticatedUserId(client);
    if (!uid) throw new Error("Please log in to submit a payment reference.");
    const { data, error } = await client.rpc("submit_payment_reference", {
      p_kind: "order",
      p_record_id: orderId,
      p_upi_reference: String(upiReference || "").trim()
    });
    if (error) throw error;
    return data;
  }

  global.MomsMagicOrdersAPI = {
    generateIdempotencyKey: generateIdempotencyKey,
    formatStatusLabel: formatStatusLabel,
    listAddresses: listAddresses,
    saveAddress: saveAddress,
    deleteAddress: deleteAddress,
    placeOrder: placeOrder,
    submitPaymentReference: submitPaymentReference,
    cancelOrder: cancelOrder,
    listMyOrders: listMyOrders
  };
})(window);
