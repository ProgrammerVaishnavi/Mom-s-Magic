/* ==========================================================================
   Mom's Magic — Digital Billing & Receipt Generator (assets/js/receipt-bill.js)
   - Reuses existing Supabase RLS-protected historical records (zero migrations).
   - Never trusts browser totals; renders server-calculated historical amounts.
   - Zero dynamic innerHTML (100% createElement + textContent).
   - Zero external PDF dependencies (built-in pure-JS A4 PDF 1.4 writer).
   - Works identically across order.html, explore.html, tiffin.html, admin.html.
   ========================================================================== */

(function (global) {
  "use strict";

  const BRAND_NAME = "Mom's Magic";
  const BRAND_TAGLINE = "Homestyle Indian meals & daily tiffins · Freshly cooked in Lucknow";

  const PLAN_LABELS = {
    "one-day": "One Day Plan",
    "weekly": "Weekly Plan",
    "monthly": "Monthly Plan"
  };

  const ORDER_STATUS_LABELS = {
    pending: "Pending",
    confirmed: "Confirmed",
    preparing: "Preparing",
    out_for_delivery: "Out for Delivery",
    delivered: "Delivered",
    cancelled: "Cancelled"
  };

  const PLAN_STATUS_LABELS = {
    pending: "Pending",
    active: "Active",
    paused: "Paused",
    cancelled: "Cancelled",
    completed: "Completed"
  };

  const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  let currentModel = null;
  let modalRoot = null;
  let backdropEl = null;
  let toolbarTitleEl = null;
  let contentEl = null;
  let downloadBtnEl = null;
  let printBtnEl = null;
  let keyBound = false;

  function formatINR(val) {
    const n = Number(val) || 0;
    const sign = n < 0 ? "-" : "";
    return sign + "₹" + Math.abs(Math.round(n)).toLocaleString("en-IN");
  }

  function formatPdfINR(val) {
    const n = Number(val) || 0;
    const sign = n < 0 ? "-" : "";
    return sign + "Rs. " + Math.abs(Math.round(n)).toLocaleString("en-IN");
  }

  function formatISTDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    try {
      return d.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true
      }) + " IST";
    } catch {
      return d.toISOString();
    }
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return "—";
    const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(dateStr);
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    try {
      return d.toLocaleDateString("en-IN", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        year: "numeric"
      });
    } catch {
      return dateStr;
    }
  }

  function humanizeId(id) {
    return String(id || "")
      .replace(/^thali-|^tiffin-/, "")
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, function (c) { return c.toUpperCase(); })
      .trim();
  }

  function formatCustomisations(cust) {
    if (!cust || typeof cust !== "object") return "";
    const parts = [];
    if (cust.rotis != null && cust.rotis !== "") {
      parts.push("Rotis: " + cust.rotis);
    }
    if (cust.rice_id && cust.rice_id !== "none") {
      parts.push("Rice: " + humanizeId(cust.rice_id));
    }
    if (cust.include_dal === true) {
      parts.push("Dal" + (cust.dal_type_id ? ": " + humanizeId(cust.dal_type_id) : ""));
    } else if (cust.include_dal === false) {
      parts.push("No Dal");
    }
    if (cust.sabzi_id && cust.sabzi_id !== "none") {
      parts.push("Sabzi: " + humanizeId(cust.sabzi_id));
    }
    if (cust.salad === true) parts.push("Salad");
    if (cust.curd === true) parts.push("Curd");
    if (Array.isArray(cust.addon_ids) && cust.addon_ids.length > 0) {
      parts.push("Add-ons: " + cust.addon_ids.map(humanizeId).join(", "));
    }
    return parts.join(" · ");
  }

  function computePaymentBadge(paymentMethod, paymentStatus, isDemo, orderStatus) {
    const pm = String(paymentMethod || "cod").toLowerCase();
    const ps = String(paymentStatus || "pending").toLowerCase();
    const os = String(orderStatus || "pending").toLowerCase();

    if (os === "cancelled") {
      if (ps === "refunded") {
        return { docLabel: "CANCELLED · REFUNDED", tone: "info", payLabel: "Refunded", payChip: "info" };
      }
      if (ps === "paid") {
        return { docLabel: isDemo ? "CANCELLED (DEMO PAID)" : "CANCELLED (PAID)", tone: "danger", payLabel: isDemo ? "Verified (Demo)" : "Paid", payChip: "warn" };
      }
      return { docLabel: "CANCELLED — NOT PAID", tone: "danger", payLabel: "Cancelled / Unpaid", payChip: "danger" };
    }

    if (ps === "refunded") {
      return { docLabel: "REFUNDED RECEIPT", tone: "info", payLabel: "Refunded", payChip: "info" };
    }
    if (ps === "rejected") {
      return { docLabel: "PAYMENT REJECTED", tone: "danger", payLabel: "Rejected — Unpaid", payChip: "danger" };
    }
    if (ps === "paid") {
      if (isDemo) {
        return { docLabel: "DEMO RECEIPT (VERIFIED)", tone: "paid", payLabel: "Verified (Demo)", payChip: "paid" };
      }
      return {
        docLabel: pm === "cod" ? "PAID RECEIPT — COD COLLECTED" : "PAID RECEIPT",
        tone: "paid",
        payLabel: pm === "cod" ? "Collected (Paid)" : "Verified Paid",
        payChip: "paid"
      };
    }
    if (ps === "awaiting_verification") {
      return {
        docLabel: isDemo ? "DEMO BILL — AWAITING VERIFICATION" : "BILL — AWAITING VERIFICATION",
        tone: "payable",
        payLabel: "Awaiting Verification",
        payChip: "warn"
      };
    }
    // pending / unpaid
    return {
      docLabel: pm === "cod" ? "BILL — AMOUNT PAYABLE" : "BILL — PAYMENT PENDING",
      tone: "payable",
      payLabel: pm === "cod" ? "COD Pending (Unpaid)" : "Payment Pending",
      payChip: "warn"
    };
  }

  function getClient() {
    return typeof global.getSupabaseClient === "function" ? global.getSupabaseClient() : null;
  }

  function isMissingColError(err) {
    if (!err) return false;
    const code = String(err.code || "");
    const msg = String(err.message || "");
    return code === "42703" || code === "PGRST204" || /column .* does not exist/i.test(msg) || /schema cache/i.test(msg);
  }

  async function fetchOrderById(orderId) {
    const client = getClient();
    if (!client) throw new Error("Database service is unavailable right now.");
    const { data: sd } = await client.auth.getSession();
    if (!sd || !sd.session || !sd.session.user) {
      throw new Error("Please log in to view this bill.");
    }

    let res = await client
      .from("orders")
      .select(
        "id, order_code, customer_name, customer_email, customer_phone, delivery_address, notes, subtotal, tip_amount, delivery_fee, total_amount, payment_method, payment_status, upi_reference, is_demo_payment, payment_verified_at, payment_verification_note, order_status, cancel_reason, created_at, order_items ( dish_id, dish_name, quantity, unit_base_price, customisations, unit_total_price, line_total_price )"
      )
      .eq("id", orderId)
      .maybeSingle();

    if (res.error && isMissingColError(res.error)) {
      res = await client
        .from("orders")
        .select(
          "id, order_code, customer_name, customer_phone, delivery_address, subtotal, tip_amount, delivery_fee, total_amount, payment_method, payment_status, order_status, created_at, order_items ( dish_name, quantity, customisations, unit_total_price, line_total_price )"
        )
        .eq("id", orderId)
        .maybeSingle();
    }

    if (res.error) throw res.error;
    if (!res.data) throw new Error("Bill not found or you do not have access to view it.");
    return res.data;
  }

  const SAFE_TIFFIN_BILL_COLS = [
    "id", "plan_code", "customer_name", "customer_email", "delivery_address",
    "delivery_time", "menu_date", "plan_type", "start_date", "weekdays", "slots",
    "per_day_price", "scheduled_days", "total_price",
    "pause_from", "pause_to", "pause_status",
    "extended_days", "extended_end_date", "delivered_days", "amount_collected",
    "settlement_amount", "balance_due", "settled_at",
    "payment_method", "payment_status", "upi_reference", "is_demo_payment",
    "payment_verified_at", "payment_verification_note",
    "status", "created_at"
  ].join(", ");

  async function fetchTiffinById(planId) {
    const client = getClient();
    if (!client) throw new Error("Database service is unavailable right now.");
    const { data: sd } = await client.auth.getSession();
    if (!sd || !sd.session || !sd.session.user) {
      throw new Error("Please log in to view this subscription bill.");
    }

    let res = await client
      .from("tiffin_subscriptions")
      .select(SAFE_TIFFIN_BILL_COLS)
      .eq("id", planId)
      .maybeSingle();

    if (res.error && isMissingColError(res.error)) {
      res = await client
        .from("tiffin_subscriptions")
        .select(
          "id, plan_code, customer_name, customer_email, delivery_address, delivery_time, menu_date, plan_type, start_date, weekdays, slots, per_day_price, scheduled_days, total_price, pause_from, pause_to, pause_status, payment_method, payment_status, status, created_at"
        )
        .eq("id", planId)
        .maybeSingle();
    }

    if (res.error) throw res.error;
    if (!res.data) throw new Error("Subscription bill not found or you do not have access to view it.");
    return res.data;
  }

  /* ------------------------------------------------------------------------
     NORMALIZED BILL MODELS (pure functions, zero side effects)
     ------------------------------------------------------------------------ */
  function buildOrderBillModel(order) {
    const pm = String(order.payment_method || "cod").toLowerCase();
    const ps = String(order.payment_status || "pending").toLowerCase();
    const os = String(order.order_status || "pending").toLowerCase();
    const isDemo = Boolean(order.is_demo_payment);
    const badge = computePaymentBadge(pm, ps, isDemo, os);

    const items = (Array.isArray(order.order_items) ? order.order_items : []).map(function (it) {
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unit = Number(it.unit_total_price != null ? it.unit_total_price : it.unit_base_price) || 0;
      const line = Number(it.line_total_price != null ? it.line_total_price : unit * qty) || 0;
      return {
        name: String(it.dish_name || "Dish"),
        detail: formatCustomisations(it.customisations),
        qty: qty,
        unitPrice: unit,
        lineTotal: line
      };
    });

    const subtotal = Number(order.subtotal) || 0;
    const deliveryFee = Number(order.delivery_fee) || 0;
    const tip = Number(order.tip_amount) || 0;
    const grandTotal = order.total_amount != null ? Number(order.total_amount) : (subtotal + deliveryFee + tip);

    const totals = [
      { label: "Items Subtotal", value: subtotal, formatted: formatINR(subtotal), pdfVal: formatPdfINR(subtotal) },
      { label: "Delivery Charges", value: deliveryFee, formatted: deliveryFee === 0 ? "Free" : formatINR(deliveryFee), pdfVal: deliveryFee === 0 ? "Free" : formatPdfINR(deliveryFee) }
    ];
    if (tip > 0) {
      totals.push({ label: "Delivery Partner Tip", value: tip, formatted: formatINR(tip), pdfVal: formatPdfINR(tip) });
    }
    const grandLabel = ps === "paid" ? "Total Paid" : os === "cancelled" ? "Order Total" : "Grand Total (Payable)";

    const notes = [];
    if (order.notes) notes.push("Customer note: " + order.notes);
    if (order.cancel_reason) notes.push("Cancellation reason: " + order.cancel_reason);
    if (order.payment_verification_note) {
      notes.push((ps === "refunded" ? "Refund note: " : "Payment note: ") + order.payment_verification_note);
    }

    const code = order.order_code || ("MM-" + String(order.id || "").slice(0, 8).toUpperCase());
    return {
      kind: "order",
      title: "Food Order Bill",
      code: code,
      fileName: "MomsMagic-Bill-" + code.replace(/[^A-Za-z0-9_-]/g, "") + ".pdf",
      dateTimeIST: formatISTDateTime(order.created_at),
      docLabel: badge.docLabel,
      docTone: badge.tone,
      isDemo: isDemo,
      isCancelled: os === "cancelled",
      customerName: order.customer_name || "Valued Customer",
      customerContact: order.customer_phone || order.customer_email || "",
      deliveryAddress: order.delivery_address || "—",
      paymentMethodLabel: pm === "upi" ? (isDemo ? "UPI / QR (Demo)" : "Manual UPI / QR") : "Cash on Delivery",
      paymentStatusLabel: badge.payLabel,
      paymentChipTone: badge.payChip,
      orderStatusLabel: ORDER_STATUS_LABELS[os] || os,
      orderChipTone: os === "delivered" ? "paid" : os === "cancelled" ? "danger" : "info",
      upiReference: order.upi_reference || "",
      sectionTitle: "Itemised Order Details",
      columns: ["Item & Customisations", "Qty", "Unit Price", "Amount"],
      rows: items,
      metaRows: [],
      totals: totals,
      grandLabel: grandLabel,
      grandTotal: grandTotal,
      grandFormatted: formatINR(grandTotal),
      grandPdfVal: formatPdfINR(grandTotal),
      notes: notes,
      footerThanks: ps === "paid"
        ? "Thank you for dining with Mom's Magic!"
        : "Thank you for ordering from Mom's Magic!",
      footerSub: "Server-verified historical bill · No additional taxes or hidden charges applied."
    };
  }

  function buildTiffinBillModel(plan) {
    const pm = String(plan.payment_method || "cod").toLowerCase();
    const ps = String(plan.payment_status || "pending").toLowerCase();
    const st = String(plan.status || "pending").toLowerCase();
    const isDemo = Boolean(plan.is_demo_payment);
    const badge = computePaymentBadge(pm, ps, isDemo, st);

    const planTypeKey = String(plan.plan_type || "one-day").toLowerCase();
    const planLabel = PLAN_LABELS[planTypeKey] || planTypeKey;
    const schedDays = Number(plan.scheduled_days) || 1;
    const extDays = Number(plan.extended_days) || 0;
    const delivDays = Number(plan.delivered_days) || 0;
    const perDay = Number(plan.per_day_price) || 0;
    const totalPrice = Number(plan.total_price) || (perDay * schedDays);
    const collected = Number(plan.amount_collected) || 0;
    const settlement = plan.settlement_amount != null ? Number(plan.settlement_amount) : null;
    const balance = plan.balance_due != null ? Number(plan.balance_due) : (settlement != null ? settlement - collected : null);

    const wkDays = Array.isArray(plan.weekdays) && plan.weekdays.length > 0
      ? plan.weekdays.map(function (n) { return WEEKDAY_NAMES[Number(n)] || ""; }).filter(Boolean).join(", ")
      : "—";

    const rows = (Array.isArray(plan.slots) ? plan.slots : []).map(function (s) {
      const custParts = [];
      if (s.roti_count != null && Number(s.roti_count) > 0) {
        custParts.push(s.roti_count + " " + humanizeId(s.roti_type || "roti"));
      }
      if (s.spice_level) custParts.push(humanizeId(s.spice_level) + " spice");
      if (s.salad) custParts.push("Fresh salad");
      if (s.achar_id && s.achar_id !== "none") custParts.push(humanizeId(s.achar_id) + " achar");
      if (Array.isArray(s.extra_ids) && s.extra_ids.length > 0) {
        custParts.push("Extras: " + s.extra_ids.map(humanizeId).join(", "));
      }
      const slotPrice = Number(s.slot_total) || 0;
      return {
        name: s.title || humanizeId(s.slot || "Meal Slot"),
        detail: custParts.join(" · "),
        qty: schedDays,
        unitPrice: slotPrice,
        lineTotal: slotPrice * schedDays
      };
    });

    const pauseSummary = plan.pause_from && plan.pause_to
      ? formatShortDate(plan.pause_from) + " to " + formatShortDate(plan.pause_to) +
        " (" + humanizeId(plan.pause_status || "requested") + ")" +
        (extDays > 0 ? " · +" + extDays + " extended day(s), Rs. 0 extra" : "")
      : "None";

    const metaRows = [
      ["Plan Type", planLabel],
      ["Duration", schedDays + (schedDays === 1 ? " scheduled day" : " scheduled days") + (extDays > 0 ? " (+" + extDays + " pause ext.)" : "")],
      ["Start Date", formatShortDate(plan.start_date) + (plan.extended_end_date ? " · Ends " + formatShortDate(plan.extended_end_date) : "")],
      ["Service Days", wkDays],
      ["Delivery Window", plan.delivery_time || "To be confirmed"],
      ["Delivered Days", delivDays + " / " + schedDays],
      ["Approved Pauses", pauseSummary]
    ];

    const totals = [
      { label: "Agreed Rate / Day", value: perDay, formatted: formatINR(perDay), pdfVal: formatPdfINR(perDay) },
      { label: "Scheduled Days", value: schedDays, formatted: schedDays + (schedDays === 1 ? " day" : " days"), pdfVal: schedDays + (schedDays === 1 ? " day" : " days") },
      { label: "Delivery Charges", value: 0, formatted: "Included", pdfVal: "Included" },
      { label: "Plan Total Value", value: totalPrice, formatted: formatINR(totalPrice), pdfVal: formatPdfINR(totalPrice) }
    ];
    if (collected > 0) {
      totals.push({ label: "Amount Collected", value: collected, formatted: formatINR(collected), pdfVal: formatPdfINR(collected) });
    }
    if (settlement != null) {
      totals.push({ label: "Final Settlement (" + delivDays + "d)", value: settlement, formatted: formatINR(settlement), pdfVal: formatPdfINR(settlement) });
    }

    let grandLabel = ps === "paid" ? "Total Paid" : "Total Plan Amount";
    let grandVal = totalPrice;
    if (balance != null) {
      if (balance < 0) {
        grandLabel = "Credit / Refund Owed";
        grandVal = Math.abs(balance);
      } else if (balance > 0) {
        grandLabel = "Balance Due";
        grandVal = balance;
      } else {
        grandLabel = "Balance Due (Settled)";
        grandVal = 0;
      }
    }

    const notes = [];
    if (plan.payment_verification_note) {
      notes.push((ps === "refunded" ? "Refund note: " : "Payment note: ") + plan.payment_verification_note);
    }
    if (extDays > 0) {
      notes.push("Approved pause extended your plan end date by " + extDays + " service day(s) with zero additional charge.");
    }

    const code = plan.plan_code || ("TF-" + String(plan.id || "").slice(0, 8).toUpperCase());
    return {
      kind: "tiffin",
      title: "Daily Tiffin Subscription Bill",
      code: code,
      fileName: "MomsMagic-Tiffin-Bill-" + code.replace(/[^A-Za-z0-9_-]/g, "") + ".pdf",
      dateTimeIST: formatISTDateTime(plan.created_at),
      docLabel: badge.docLabel,
      docTone: badge.tone,
      isDemo: isDemo,
      isCancelled: st === "cancelled",
      customerName: plan.customer_name || "Subscriber",
      customerContact: plan.customer_email || "",
      deliveryAddress: plan.delivery_address || "—",
      paymentMethodLabel: pm === "upi" ? (isDemo ? "UPI / QR (Demo)" : "Manual UPI / QR") : "Cash on Delivery",
      paymentStatusLabel: badge.payLabel,
      paymentChipTone: badge.payChip,
      orderStatusLabel: PLAN_STATUS_LABELS[st] || st,
      orderChipTone: st === "active" || st === "completed" ? "paid" : st === "cancelled" ? "danger" : "info",
      upiReference: plan.upi_reference || "",
      sectionTitle: "Meal Selections & Pricing (Per Day × " + schedDays + "d)",
      columns: ["Meal Slot & Customisation", "Days", "Per Day", "Subtotal"],
      rows: rows,
      metaRows: metaRows,
      totals: totals,
      grandLabel: grandLabel,
      grandTotal: grandVal,
      grandFormatted: formatINR(grandVal),
      grandPdfVal: formatPdfINR(grandVal),
      notes: notes,
      footerThanks: "Thank you for subscribing to Mom's Magic Daily Tiffin!",
      footerSub: "Server-verified subscription bill · Delivery included in Lucknow · Zero extra taxes or fees."
    };
  }

  /* ------------------------------------------------------------------------
     DOM BILL RENDERER (100% XSS-safe via createElement + textContent)
     ------------------------------------------------------------------------ */
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderBillDOM(model) {
    const sheet = el("article", "mm-bill-sheet");
    sheet.id = "mm-bill-sheet";
    sheet.appendChild(el("div", "mm-bill-accent-bar"));

    if (model.isCancelled) {
      sheet.appendChild(el("div", "mm-bill-watermark", "CANCELLED"));
    }

    const inner = el("div", "mm-bill-inner");

    // Header
    const header = el("div", "mm-bill-header");
    const brand = el("div", "mm-bill-brand");
    const logo = el("span", "mm-bill-logo", "M");
    logo.setAttribute("aria-hidden", "true");
    const brandText = el("div");
    brandText.appendChild(el("h3", "mm-bill-brand__name", BRAND_NAME));
    brandText.appendChild(el("p", "mm-bill-brand__tag", BRAND_TAGLINE));
    brand.appendChild(logo);
    brand.appendChild(brandText);

    const docMeta = el("div", "mm-bill-docmeta");
    const toneCls =
      model.docTone === "paid" ? "mm-bill-doc-label--paid"
        : model.docTone === "danger" ? "mm-bill-doc-label--danger"
          : model.docTone === "info" ? "mm-bill-doc-label--info"
            : "mm-bill-doc-label--payable";
    docMeta.appendChild(el("span", "mm-bill-doc-label " + toneCls, model.docLabel));
    docMeta.appendChild(el("p", "mm-bill-doc-id", (model.kind === "tiffin" ? "Plan ID: " : "Order ID: ") + model.code));
    docMeta.appendChild(el("p", "mm-bill-doc-date", model.dateTimeIST));

    header.appendChild(brand);
    header.appendChild(docMeta);
    inner.appendChild(header);

    // Demo / Cancelled Banner
    if (model.isDemo) {
      inner.appendChild(el("div", "mm-bill-banner mm-bill-banner--demo",
        "DEMO PAYMENT MODE — This is a demonstration transaction. No real money was transferred."));
    }
    if (model.isCancelled) {
      inner.appendChild(el("div", "mm-bill-banner mm-bill-banner--danger",
        "This " + (model.kind === "tiffin" ? "subscription" : "order") + " has been cancelled. Payment status: " + model.paymentStatusLabel + "."));
    }

    // Customer & Status Metadata Grid
    const metaGrid = el("div", "mm-bill-meta-grid");
    const custBlock = el("div");
    custBlock.appendChild(el("p", "mm-bill-meta-block__title", "Billed To"));
    custBlock.appendChild(el("p", "mm-bill-meta-block__main", model.customerName));
    if (model.customerContact) custBlock.appendChild(el("p", "mm-bill-meta-block__text", model.customerContact));
    custBlock.appendChild(el("p", "mm-bill-meta-block__text", model.deliveryAddress));

    const payBlock = el("div");
    payBlock.appendChild(el("p", "mm-bill-meta-block__title", "Payment & Status"));
    payBlock.appendChild(el("p", "mm-bill-meta-block__main", model.paymentMethodLabel));
    if (model.upiReference) {
      payBlock.appendChild(el("p", "mm-bill-meta-block__text", "Ref / UTR: " + model.upiReference));
    }
    const chips = el("div", "mm-bill-status-chips");
    chips.appendChild(el("span", "mm-bill-chip mm-bill-chip--" + model.paymentChipTone, "Payment: " + model.paymentStatusLabel));
    chips.appendChild(el("span", "mm-bill-chip mm-bill-chip--" + model.orderChipTone,
      (model.kind === "tiffin" ? "Plan: " : "Order: ") + model.orderStatusLabel));
    payBlock.appendChild(chips);

    metaGrid.appendChild(custBlock);
    metaGrid.appendChild(payBlock);
    inner.appendChild(metaGrid);

    // Extra Subscription Schedule Grid (Daily Tiffin only)
    if (model.metaRows && model.metaRows.length > 0) {
      const subTitle = el("h4", "mm-bill-section-title", "Subscription Summary");
      inner.appendChild(subTitle);
      const subGrid = el("div", "mm-bill-meta-grid");
      model.metaRows.forEach(function (pair) {
        const box = el("div");
        box.appendChild(el("p", "mm-bill-meta-block__title", pair[0]));
        box.appendChild(el("p", "mm-bill-meta-block__text", pair[1]));
        subGrid.appendChild(box);
      });
      inner.appendChild(subGrid);
    }

    // Itemised Table
    inner.appendChild(el("h4", "mm-bill-section-title", model.sectionTitle));
    const tableWrap = el("div", "mm-bill-table-wrap");
    const table = el("table", "mm-bill-table");
    const thead = el("thead");
    const hRow = el("tr");
    model.columns.forEach(function (colLabel, idx) {
      const th = el("th", idx === 1 ? "ctr" : idx >= 2 ? "num" : "", colLabel);
      hRow.appendChild(th);
    });
    thead.appendChild(hRow);
    table.appendChild(thead);

    const tbody = el("tbody");
    if (model.rows.length === 0) {
      const tr = el("tr");
      const td = el("td", "", "No item details available for this record.");
      td.colSpan = 4;
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      model.rows.forEach(function (row) {
        const tr = el("tr");
        const cName = el("td");
        cName.appendChild(el("div", "mm-bill-item-name", row.name));
        if (row.detail) cName.appendChild(el("div", "mm-bill-item-sub", row.detail));
        tr.appendChild(cName);
        tr.appendChild(el("td", "ctr", String(row.qty)));
        tr.appendChild(el("td", "num", formatINR(row.unitPrice)));
        tr.appendChild(el("td", "num", formatINR(row.lineTotal)));
        tbody.appendChild(tr);
      });
    }
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    inner.appendChild(tableWrap);

    // Totals Card
    const totalsWrap = el("div", "mm-bill-totals-wrap");
    const totalsCard = el("div", "mm-bill-totals");
    model.totals.forEach(function (t) {
      const r = el("div", "mm-bill-total-row");
      r.appendChild(el("span", "", t.label));
      r.appendChild(el("strong", "", t.formatted));
      totalsCard.appendChild(r);
    });
    totalsCard.appendChild(el("hr", "mm-bill-total-divider"));
    const grand = el("div", "mm-bill-total-row mm-bill-total-row--grand");
    grand.appendChild(el("span", "", model.grandLabel));
    grand.appendChild(el("strong", "", model.grandFormatted));
    totalsCard.appendChild(grand);
    totalsWrap.appendChild(totalsCard);
    inner.appendChild(totalsWrap);

    // Notes
    if (model.notes && model.notes.length > 0) {
      const nBox = el("div", "mm-bill-notes");
      model.notes.forEach(function (txt) {
        nBox.appendChild(el("div", "", txt));
      });
      inner.appendChild(nBox);
    }

    // Footer
    const footer = el("div", "mm-bill-footer");
    footer.appendChild(el("p", "mm-bill-footer__thanks", model.footerThanks));
    footer.appendChild(el("p", "mm-bill-footer__sub", model.footerSub));
    inner.appendChild(footer);

    sheet.appendChild(inner);
    return sheet;
  }

  /* ------------------------------------------------------------------------
     ZERO-DEPENDENCY PURE-JS PDF 1.4 A4 WRITER (no CDN, no CSP changes!)
     ------------------------------------------------------------------------ */
  function pdfAscii(str) {
    return String(str == null ? "" : str)
      .replace(/₹/g, "Rs. ")
      .replace(/[•·]/g, "-")
      .replace(/[–—]/g, "-")
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/×/g, "x")
      .replace(/[^\x20-\x7E]/g, " ");
  }

  function pdfEsc(str) {
    return pdfAscii(str).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }

  function wrapText(text, maxChars) {
    const clean = pdfAscii(text).trim();
    if (!clean) return [];
    const words = clean.split(/\s+/);
    const lines = [];
    let cur = "";
    words.forEach(function (w) {
      if (!cur) {
        cur = w;
      } else if ((cur + " " + w).length <= maxChars) {
        cur += " " + w;
      } else {
        lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function rgb(hex) {
    const h = hex.replace("#", "");
    return [
      (parseInt(h.slice(0, 2), 16) / 255).toFixed(3),
      (parseInt(h.slice(2, 4), 16) / 255).toFixed(3),
      (parseInt(h.slice(4, 6), 16) / 255).toFixed(3)
    ].join(" ");
  }

  function generateBillPdfBytes(model) {
    const PW = 595.28, PH = 841.89; // A4 portrait (pt)
    const ML = 38, MR = 38, CW = PW - ML - MR;
    const pages = [];
    let ops = [];

    function pushPage() {
      ops = [];
      pages.push(ops);
      // Warm page background
      ops.push(rgb("#FAF5EB") + " rg 0 0 " + PW + " " + PH + " re f");
      // Main card border (#FFFDF8)
      ops.push(rgb("#FFFDF8") + " rg " + (ML - 10) + " 34 " + (CW + 20) + " " + (PH - 68) + " re f");
      ops.push(rgb("#D8CFC3") + " RG 0.8 w " + (ML - 10) + " 34 " + (CW + 20) + " " + (PH - 68) + " re S");
      // Top terracotta accent bar
      ops.push(rgb("#A04420") + " rg " + (ML - 10) + " " + (PH - 41) + " " + (CW + 20) + " 7 re f");
    }

    function rectFill(x, yTop, w, h, fillHex, strokeHex) {
      const y = PH - yTop - h;
      ops.push(rgb(fillHex) + " rg " + x.toFixed(2) + " " + y.toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re f");
      if (strokeHex) {
        ops.push(rgb(strokeHex) + " RG 0.6 w " + x.toFixed(2) + " " + y.toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re S");
      }
    }

    function drawText(str, x, yTop, size, font, colorHex, align) {
      const safe = pdfEsc(str);
      const textW = pdfAscii(str).length * size * 0.52;
      let tx = x;
      if (align === "right") tx = x - textW;
      else if (align === "center") tx = x - textW / 2;
      const y = PH - yTop;
      ops.push("BT /" + (font || "F1") + " " + size + " Tf " + rgb(colorHex || "#292524") + " rg 1 0 0 1 " + tx.toFixed(2) + " " + y.toFixed(2) + " Tm (" + safe + ") Tj ET");
    }

    function lineH(x1, x2, yTop, colorHex, width) {
      const y = PH - yTop;
      ops.push(rgb(colorHex || "#E8B56D") + " RG " + (width || 1) + " w " + x1.toFixed(2) + " " + y.toFixed(2) + " m " + x2.toFixed(2) + " " + y.toFixed(2) + " l S");
    }

    function ensureSpace(yTop, needed) {
      if (yTop + needed > PH - 60) {
        pushPage();
        return 62;
      }
      return yTop;
    }

    pushPage();
    let y = 66;

    // Header: logo mark + name + tagline
    rectFill(ML, y - 6, 34, 34, "#A04420");
    drawText("M", ML + 17, y + 18, 18, "F2", "#FFFDF8", "center");
    drawText(BRAND_NAME, ML + 44, y + 11, 18, "F2", "#3F2C24", "left");
    drawText(BRAND_TAGLINE, ML + 44, y + 25, 8.5, "F1", "#6B5A50", "left");

    // Right doc badge + ID + IST date
    drawText(model.docLabel, PW - MR, y + 4, 8.5, "F2", model.docTone === "paid" ? "#1F5132" : model.docTone === "danger" ? "#8B1E1E" : "#A04420", "right");
    drawText((model.kind === "tiffin" ? "Plan ID: " : "Order ID: ") + model.code, PW - MR, y + 19, 11.5, "F2", "#3F2C24", "right");
    drawText(model.dateTimeIST, PW - MR, y + 32, 8, "F1", "#6B5A50", "right");

    y += 44;
    lineH(ML, PW - MR, y, "#E8B56D", 1.8);
    y += 14;

    if (model.isDemo) {
      rectFill(ML, y, CW, 24, "#FEF3DC", "#E8B56D");
      drawText("DEMO PAYMENT MODE - Demonstration transaction. No real money was transferred.", ML + 10, y + 15.5, 8.5, "F2", "#7A4704", "left");
      y += 34;
    }
    if (model.isCancelled) {
      rectFill(ML, y, CW, 22, "#FDE8E8", "#D9A3A3");
      drawText("CANCELLED - Payment status: " + model.paymentStatusLabel, ML + 10, y + 14.5, 8.5, "F2", "#8B1E1E", "left");
      y += 32;
    }

    // Customer + Payment info box
    const addrLines = wrapText(model.deliveryAddress, 46);
    const boxH = Math.max(66, 42 + addrLines.length * 11);
    rectFill(ML, y, CW, boxH, "#FAF5EB", "#E5DBD0");
    const colR = ML + CW * 0.54;
    drawText("BILLED TO", ML + 12, y + 15, 7.5, "F2", "#A04420", "left");
    drawText(model.customerName, ML + 12, y + 29, 10, "F2", "#3F2C24", "left");
    let ay = y + 41;
    if (model.customerContact) {
      drawText(model.customerContact, ML + 12, ay, 8.5, "F1", "#4B433F", "left");
      ay += 11;
    }
    addrLines.slice(0, 4).forEach(function (ln) {
      drawText(ln, ML + 12, ay, 8.3, "F1", "#4B433F", "left");
      ay += 11;
    });

    drawText("PAYMENT & STATUS", colR, y + 15, 7.5, "F2", "#A04420", "left");
    drawText(model.paymentMethodLabel, colR, y + 29, 9.5, "F2", "#3F2C24", "left");
    let py = y + 41;
    drawText("Payment Status: " + model.paymentStatusLabel, colR, py, 8.5, "F1", "#292524", "left");
    py += 11;
    drawText((model.kind === "tiffin" ? "Plan Status: " : "Order Status: ") + model.orderStatusLabel, colR, py, 8.5, "F1", "#292524", "left");
    if (model.upiReference) {
      py += 11;
      drawText("Ref/UTR: " + model.upiReference, colR, py, 8.2, "F1", "#4B433F", "left");
    }

    y += boxH + 16;

    // Optional subscription metadata summary
    if (model.metaRows && model.metaRows.length > 0) {
      y = ensureSpace(y, 90);
      drawText("SUBSCRIPTION SUMMARY", ML, y, 8.5, "F2", "#A04420", "left");
      y += 8;
      const mBoxH = Math.ceil(model.metaRows.length / 2) * 26 + 10;
      rectFill(ML, y, CW, mBoxH, "#FAF5EB", "#E5DBD0");
      model.metaRows.forEach(function (pair, i) {
        const cx = i % 2 === 0 ? ML + 12 : colR;
        const ry = y + 14 + Math.floor(i / 2) * 26;
        drawText(pair[0].toUpperCase(), cx, ry, 6.8, "F2", "#A04420", "left");
        drawText(wrapText(pair[1], 40)[0] || "", cx, ry + 11, 8.2, "F1", "#292524", "left");
      });
      y += mBoxH + 16;
    }

    // Itemised table
    y = ensureSpace(y, 60);
    drawText(model.sectionTitle.toUpperCase(), ML, y, 8.5, "F2", "#A04420", "left");
    y += 8;
    const drawTableHeader = function () {
      rectFill(ML, y, CW, 22, "#3F2C24");
      drawText(model.columns[0], ML + 10, y + 14, 8, "F2", "#FAF5EB", "left");
      drawText(model.columns[1], ML + CW * 0.62, y + 14, 8, "F2", "#FAF5EB", "center");
      drawText(model.columns[2], ML + CW * 0.80, y + 14, 8, "F2", "#FAF5EB", "right");
      drawText(model.columns[3], PW - MR - 10, y + 14, 8, "F2", "#FAF5EB", "right");
      y += 22;
    };
    drawTableHeader();

    model.rows.forEach(function (row, idx) {
      const detailLines = row.detail ? wrapText(row.detail, 54) : [];
      const rowH = Math.max(24, 16 + detailLines.length * 10 + 6);
      if (y + rowH > PH - 68) {
        pushPage();
        y = 64;
        drawTableHeader();
      }
      if (idx % 2 === 1) rectFill(ML, y, CW, rowH, "#FAF5EB");
      drawText(row.name, ML + 10, y + 14, 9, "F2", "#3F2C24", "left");
      detailLines.forEach(function (ln, li) {
        drawText(ln, ML + 10, y + 25 + li * 10, 7.6, "F1", "#6B5A50", "left");
      });
      drawText(String(row.qty), ML + CW * 0.62, y + 14, 9, "F1", "#292524", "center");
      drawText(formatPdfINR(row.unitPrice), ML + CW * 0.80, y + 14, 9, "F1", "#292524", "right");
      drawText(formatPdfINR(row.lineTotal), PW - MR - 10, y + 14, 9, "F2", "#3F2C24", "right");
      lineH(ML, PW - MR, y + rowH, "#E5DBD0", 0.5);
      y += rowH;
    });

    y += 16;

    // Totals box
    const tBoxW = 228;
    const tBoxX = PW - MR - tBoxW;
    const tBoxH = model.totals.length * 17 + 36;
    y = ensureSpace(y, tBoxH + 55);
    rectFill(tBoxX, y, tBoxW, tBoxH, "#FAF5EB", "#E5DBD0");
    let ty = y + 16;
    model.totals.forEach(function (t) {
      drawText(t.label, tBoxX + 12, ty, 8.8, "F1", "#4B433F", "left");
      drawText(t.pdfVal, tBoxX + tBoxW - 12, ty, 8.8, "F2", "#3F2C24", "right");
      ty += 17;
    });
    lineH(tBoxX + 12, tBoxX + tBoxW - 12, ty - 7, "#E8B56D", 1.2);
    drawText(model.grandLabel, tBoxX + 12, ty + 9, 10.2, "F2", "#3F2C24", "left");
    drawText(model.grandPdfVal, tBoxX + tBoxW - 12, ty + 9, 11, "F2", "#A04420", "right");
    y += tBoxH + 16;

    // Notes
    if (model.notes && model.notes.length > 0) {
      const noteLines = [];
      model.notes.forEach(function (n) {
        wrapText(n, 88).forEach(function (ln) { noteLines.push(ln); });
      });
      const nH = noteLines.length * 11 + 14;
      y = ensureSpace(y, nH + 45);
      rectFill(ML, y, CW, nH, "#FBF1DE", "#E8B56D");
      noteLines.forEach(function (ln, idx) {
        drawText(ln, ML + 10, y + 14 + idx * 11, 8, "F1", "#4B433F", "left");
      });
      y += nH + 16;
    }

    // Footer thank you
    y = Math.max(y, PH - 82);
    lineH(ML, PW - MR, y, "#D8CFC3", 0.7);
    drawText(model.footerThanks, PW / 2, y + 16, 10.5, "F2", "#A04420", "center");
    drawText(model.footerSub, PW / 2, y + 29, 7.6, "F1", "#6B5A50", "center");

    // Assemble PDF 1.4 objects
    const objects = [];
    const addObj = function (body) {
      objects.push(body);
      return objects.length;
    };

    const font1 = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const font2 = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    const pagesId = objects.length + 1;
    addObj(""); // placeholder for /Pages
    const pageIds = [];

    pages.forEach(function (streamOps) {
      const content = streamOps.join("\n");
      const contentId = addObj("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
      const pageId = addObj(
        "<< /Type /Page /Parent " + pagesId + " 0 R /MediaBox [0 0 " + PW + " " + PH + "] " +
        "/Resources << /Font << /F1 " + font1 + " 0 R /F2 " + font2 + " 0 R >> >> " +
        "/Contents " + contentId + " 0 R >>"
      );
      pageIds.push(pageId + " 0 R");
    });

    objects[pagesId - 1] = "<< /Type /Pages /Kids [" + pageIds.join(" ") + "] /Count " + pageIds.length + " >>";
    const catalogId = addObj("<< /Type /Catalog /Pages " + pagesId + " 0 R >>");

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach(function (objBody, idx) {
      offsets.push(pdf.length);
      pdf += (idx + 1) + " 0 obj\n" + objBody + "\nendobj\n";
    });
    const xrefPos = pdf.length;
    pdf += "xref\n0 " + (objects.length + 1) + "\n";
    pdf += "0000000000 65535 f \n";
    for (let i = 1; i < offsets.length; i++) {
      pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    }
    pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root " + catalogId + " 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF";

    const bytes = new Uint8Array(pdf.length);
    for (let j = 0; j < pdf.length; j++) bytes[j] = pdf.charCodeAt(j) & 0xff;
    return bytes;
  }

  function triggerDownload(model) {
    if (!model) return;
    const bytes = generateBillPdfBytes(model);
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = model.fileName || "MomsMagic-Bill.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ------------------------------------------------------------------------
     MODAL SHELL & PUBLIC API
     ------------------------------------------------------------------------ */
  function ensureModalMounted() {
    if (modalRoot && document.body.contains(modalRoot)) return;
    modalRoot = document.getElementById("mm-bill-modal-root");
    if (!modalRoot) {
      modalRoot = document.createElement("div");
      modalRoot.id = "mm-bill-modal-root";
      document.body.appendChild(modalRoot);
    }
    modalRoot.innerHTML = "";

    backdropEl = el("div", "mm-bill-backdrop");
    backdropEl.hidden = true;
    backdropEl.setAttribute("role", "dialog");
    backdropEl.setAttribute("aria-modal", "true");
    backdropEl.setAttribute("aria-label", "Digital Bill and Receipt");

    const dialog = el("div", "mm-bill-dialog");
    const toolbar = el("div", "mm-bill-toolbar");
    toolbarTitleEl = el("h2", "mm-bill-toolbar__title", "Digital Bill");

    const actions = el("div", "mm-bill-toolbar__actions");
    downloadBtnEl = el("button", "mm-bill-btn mm-bill-btn--primary", "Download PDF");
    downloadBtnEl.type = "button";
    downloadBtnEl.id = "mm-bill-download-btn";
    downloadBtnEl.addEventListener("click", function () {
      if (currentModel) triggerDownload(currentModel);
    });

    printBtnEl = el("button", "mm-bill-btn", "Print Bill");
    printBtnEl.type = "button";
    printBtnEl.id = "mm-bill-print-btn";
    printBtnEl.addEventListener("click", function () {
      if (currentModel) global.print();
    });

    const closeBtn = el("button", "mm-bill-btn mm-bill-btn--close", "×");
    closeBtn.type = "button";
    closeBtn.id = "mm-bill-close-btn";
    closeBtn.setAttribute("aria-label", "Close bill");
    closeBtn.addEventListener("click", closeBill);

    actions.appendChild(downloadBtnEl);
    actions.appendChild(printBtnEl);
    actions.appendChild(closeBtn);
    toolbar.appendChild(toolbarTitleEl);
    toolbar.appendChild(actions);

    const scroll = el("div", "mm-bill-scroll");
    contentEl = el("div");
    contentEl.id = "mm-bill-content";
    scroll.appendChild(contentEl);

    dialog.appendChild(toolbar);
    dialog.appendChild(scroll);
    backdropEl.appendChild(dialog);
    modalRoot.appendChild(backdropEl);

    backdropEl.addEventListener("click", function (ev) {
      if (ev.target === backdropEl) closeBill();
    });

    if (!keyBound) {
      keyBound = true;
      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape" && backdropEl && !backdropEl.hidden) closeBill();
      });
    }
  }

  function closeBill() {
    if (!backdropEl) return;
    backdropEl.hidden = true;
    document.body.classList.remove("mm-bill-open");
    currentModel = null;
  }

  function showLoading(titleText) {
    ensureModalMounted();
    currentModel = null;
    toolbarTitleEl.textContent = titleText || "Digital Bill";
    downloadBtnEl.disabled = true;
    printBtnEl.disabled = true;
    contentEl.innerHTML = "";
    contentEl.appendChild(el("div", "mm-bill-loading", "Loading your server-verified bill..."));
    backdropEl.hidden = false;
    document.body.classList.add("mm-bill-open");
  }

  function showError(msg) {
    ensureModalMounted();
    currentModel = null;
    downloadBtnEl.disabled = true;
    printBtnEl.disabled = true;
    contentEl.innerHTML = "";
    contentEl.appendChild(el("div", "mm-bill-error", msg || "Could not load bill. Please try again."));
  }

  function showModel(model) {
    ensureModalMounted();
    currentModel = model;
    toolbarTitleEl.textContent = model.title + " · " + model.code;
    downloadBtnEl.disabled = false;
    printBtnEl.disabled = false;
    contentEl.innerHTML = "";
    contentEl.appendChild(renderBillDOM(model));
    backdropEl.hidden = false;
    document.body.classList.add("mm-bill-open");
  }

  async function resolveOrderModel(orderOrId) {
    if (typeof orderOrId === "string") {
      return buildOrderBillModel(await fetchOrderById(orderOrId));
    }
    if (orderOrId && typeof orderOrId === "object") {
      // If full order_items exist, render immediately; otherwise hydrate securely from Supabase
      if (Array.isArray(orderOrId.order_items) && orderOrId.order_items.length > 0 && orderOrId.customer_name) {
        return buildOrderBillModel(orderOrId);
      }
      if (orderOrId.id) {
        try {
          return buildOrderBillModel(await fetchOrderById(orderOrId.id));
        } catch (err) {
          if (Array.isArray(orderOrId.order_items)) return buildOrderBillModel(orderOrId);
          throw err;
        }
      }
      return buildOrderBillModel(orderOrId);
    }
    throw new Error("Order details are missing.");
  }

  async function resolveTiffinModel(planOrId) {
    if (typeof planOrId === "string") {
      return buildTiffinBillModel(await fetchTiffinById(planOrId));
    }
    if (planOrId && typeof planOrId === "object") {
      if (Array.isArray(planOrId.slots) && planOrId.slots.length > 0 && planOrId.customer_name) {
        return buildTiffinBillModel(planOrId);
      }
      if (planOrId.id) {
        try {
          return buildTiffinBillModel(await fetchTiffinById(planOrId.id));
        } catch (err) {
          if (Array.isArray(planOrId.slots)) return buildTiffinBillModel(planOrId);
          throw err;
        }
      }
      return buildTiffinBillModel(planOrId);
    }
    throw new Error("Subscription details are missing.");
  }

  async function openOrderBill(orderOrId) {
    showLoading("Food Order Bill");
    try {
      const model = await resolveOrderModel(orderOrId);
      showModel(model);
      return model;
    } catch (err) {
      showError((err && err.message) || "Could not load this bill.");
      return null;
    }
  }

  async function openTiffinBill(planOrId) {
    showLoading("Daily Tiffin Bill");
    try {
      const model = await resolveTiffinModel(planOrId);
      showModel(model);
      return model;
    } catch (err) {
      showError((err && err.message) || "Could not load this subscription bill.");
      return null;
    }
  }

  async function downloadOrderPdf(orderOrId) {
    const model = await resolveOrderModel(orderOrId);
    triggerDownload(model);
    return model;
  }

  async function downloadTiffinPdf(planOrId) {
    const model = await resolveTiffinModel(planOrId);
    triggerDownload(model);
    return model;
  }

  async function printOrderBill(orderOrId) {
    const model = await openOrderBill(orderOrId);
    if (model) setTimeout(function () { global.print(); }, 180);
  }

  async function printTiffinBill(planOrId) {
    const model = await openTiffinBill(planOrId);
    if (model) setTimeout(function () { global.print(); }, 180);
  }

  global.MomsMagicBill = {
    openOrderBill: openOrderBill,
    openTiffinBill: openTiffinBill,
    downloadOrderPdf: downloadOrderPdf,
    downloadTiffinPdf: downloadTiffinPdf,
    printOrderBill: printOrderBill,
    printTiffinBill: printTiffinBill,
    closeBill: closeBill,
    buildOrderBillModel: buildOrderBillModel,
    buildTiffinBillModel: buildTiffinBillModel,
    generateBillPdfBytes: generateBillPdfBytes,
    formatCustomisations: formatCustomisations
  };
})(window);
