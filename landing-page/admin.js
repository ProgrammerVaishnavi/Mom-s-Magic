/* ==========================================================================
   Mom's Magic — Modern Kitchen Admin Dashboard Logic (admin.js)
   - Protected by Supabase Auth + database-side public.is_admin() + RLS.
   - NEVER trusts localStorage roles or hides buttons as the only guard.
   - Uses textContent / createElement everywhere (zero raw HTML with DB data).
   ========================================================================== */

(function () {
  "use strict";

  const TAB_META = {
    orders: {
      title: "Orders",
      subtitle: "Track incoming Cash on Delivery orders and update fulfillment status."
    },
    "tiffin-plans": {
      title: "Tiffin Plans",
      subtitle: "Manage active subscriptions, weekday schedules, and pause/skip requests."
    },
    dishes: {
      title: "Dishes",
      subtitle: "Update dish prices inline, toggle availability, or add new menu items."
    },
    "daily-menu": {
      title: "Daily Tiffin Menu",
      subtitle: "Publish or copy the 4 daily meal slots for any date (India time)."
    }
  };

  const ORDER_STATUSES = [
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "preparing", label: "Preparing" },
    { value: "out_for_delivery", label: "Out for delivery" },
    { value: "delivered", label: "Delivered" },
    { value: "cancelled", label: "Cancelled" }
  ];

  const PLAN_STATUSES = [
    { value: "pending", label: "Pending" },
    { value: "active", label: "Active" },
    { value: "paused", label: "Paused" },
    { value: "cancelled", label: "Cancelled" },
    { value: "completed", label: "Completed" }
  ];

  const PAUSE_STATUSES = [
    { value: "none", label: "None" },
    { value: "requested", label: "Requested" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" }
  ];

  const PAYMENT_STATUSES = [
    { value: "pending", label: "Pending" },
    { value: "paid", label: "Paid" },
    { value: "refunded", label: "Refunded" }
  ];

  const CUISINES = [
    "Punjabi",
    "Maharashtrian",
    "Rajasthani",
    "Bihari",
    "South Indian",
    "Gujarati",
    "Bengali",
    "North Indian Home",
    "Street Food"
  ];

  const MEAL_TYPES = ["Individual meal", "Snack", "Fruit", "Salad"];

  const CATEGORIES = [
    { id: "breakfast", label: "Breakfast" },
    { id: "brunch", label: "Brunch" },
    { id: "lunch", label: "Lunch" },
    { id: "salads", label: "Salads" },
    { id: "fresh-fruits", label: "Fresh Fruits" },
    { id: "evening-snacks", label: "Evening Snacks" },
    { id: "dinner", label: "Dinner" }
  ];

  const SLOT_DEFAULTS = {
    breakfast: { title: "Breakfast", base_price: 80, default_roti_count: 2, image_key: "breakfast", image_query: "Indian breakfast thali" },
    brunch: { title: "Brunch", base_price: 100, default_roti_count: 0, image_key: "brunch", image_query: "Indian brunch dosa" },
    lunch: { title: "Lunch", base_price: 120, default_roti_count: 3, image_key: "lunch", image_query: "Indian lunch thali" },
    dinner: { title: "Dinner", base_price: 130, default_roti_count: 3, image_key: "dinner", image_query: "Indian dinner roti sabzi" }
  };

  const SLOT_ORDER = ["breakfast", "brunch", "lunch", "dinner"];
  const DAY_NAMES = { 0: "Sun", 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat" };
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  /* State */
  let client = null;
  let allOrders = [];
  let allPlans = [];
  let allDishes = [];
  let ordersStatusFilter = "all";
  let plansStatusFilter = "all";
  let dishesSearchTerm = "";
  let dishViewMode = "table";
  let todayMenuSlotCount = 0;

  /* Gate DOM refs */
  const gateShell = document.getElementById("admin-gate-shell");
  const gateSpinner = document.getElementById("admin-gate-spinner");
  const gateIcon = document.getElementById("admin-gate-icon");
  const gateTitle = document.getElementById("admin-gate-title");
  const gateText = document.getElementById("admin-gate-text");
  const gateActions = document.getElementById("admin-gate-actions");

  /* App DOM refs */
  const appEl = document.getElementById("admin-app");
  const sidebar = document.getElementById("admin-sidebar");
  const sidebarBackdrop = document.getElementById("admin-sidebar-backdrop");
  const menuBtn = document.getElementById("admin-menu-btn");
  const sidebarCloseBtn = document.getElementById("admin-sidebar-close");
  const pageTitleEl = document.getElementById("admin-page-title");
  const subtitleEl = document.getElementById("admin-subtitle");
  const istDatePill = document.getElementById("admin-ist-date");
  const refreshBtn = document.getElementById("admin-refresh-btn");
  const signoutBtn = document.getElementById("admin-signout-btn");
  const avatarEl = document.getElementById("admin-avatar");
  const emailEl = document.getElementById("admin-email");

  /* Sidebar badge & KPI refs */
  const navCountOrders = document.getElementById("nav-count-orders");
  const navCountPlans = document.getElementById("nav-count-plans");
  const navCountDishes = document.getElementById("nav-count-dishes");
  const navCountMenu = document.getElementById("nav-count-menu");

  const statPendingOrders = document.getElementById("stat-pending-orders");
  const statOrdersCaption = document.getElementById("stat-orders-caption");
  const statOpenPlans = document.getElementById("stat-open-plans");
  const statPlansCaption = document.getElementById("stat-plans-caption");
  const statDishes = document.getElementById("stat-dishes");
  const statDishesCaption = document.getElementById("stat-dishes-caption");
  const barDishes = document.getElementById("bar-dishes");
  const statTodaySlots = document.getElementById("stat-today-slots");
  const statSlotsCaption = document.getElementById("stat-slots-caption");
  const barSlots = document.getElementById("bar-slots");

  /* Lists & toolbars */
  const ordersListEl = document.getElementById("orders-list");
  const ordersVisibleCount = document.getElementById("orders-visible-count");
  const plansListEl = document.getElementById("plans-list");
  const plansVisibleCount = document.getElementById("plans-visible-count");
  const dishesTableWrap = document.getElementById("dishes-table-wrap");
  const dishesTableBody = document.getElementById("dishes-table-body");
  const dishesListEl = document.getElementById("dishes-list");
  const dishEditorEl = document.getElementById("dish-editor-container");
  const dishesSearchEl = document.getElementById("dishes-search");
  const addDishBtn = document.getElementById("add-dish-btn");

  const menuDateInput = document.getElementById("menu-date-input");
  const loadMenuDateBtn = document.getElementById("load-menu-date-btn");
  const copyPrevMenuBtn = document.getElementById("copy-prev-menu-btn");
  const dailyMenuHint = document.getElementById("daily-menu-hint");
  const dailyMenuSlotsEl = document.getElementById("daily-menu-slots");

  const toastEl = document.getElementById("toast");
  const toastTextEl = document.getElementById("toast-text");
  let toastTimer = null;

  /* ------------------------------------------------------------------------
     HELPERS
     ------------------------------------------------------------------------ */
  function showToast(msg, isError) {
    if (!toastEl || !toastTextEl) return;
    toastTextEl.textContent = msg;
    toastEl.classList.toggle("is-error", Boolean(isError));
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2800);
  }

  function flashSaved(btn, targetEl, labelAfter) {
    if (btn) {
      btn.classList.add("admin-btn-saved");
      btn.textContent = "Saved ✓";
      setTimeout(function () {
        btn.classList.remove("admin-btn-saved");
        btn.textContent = labelAfter || "Save";
        btn.disabled = false;
      }, 1150);
    }
    if (targetEl) {
      targetEl.classList.add("is-flash-saved");
      setTimeout(function () {
        targetEl.classList.remove("is-flash-saved");
      }, 1250);
    }
  }

  function getTodayIST() {
    if (typeof MomsMagicMenuAPI !== "undefined") return MomsMagicMenuAPI.getTodayIST();
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
  }

  function formatDisplayDateIST(isoDate) {
    if (typeof MomsMagicMenuAPI !== "undefined" && MomsMagicMenuAPI.formatDisplayDateIST) {
      return MomsMagicMenuAPI.formatDisplayDateIST(isoDate);
    }
    return isoDate;
  }

  function formatINR(n) {
    return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
  }

  function formatTimestampIST(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function slugify(text) {
    return String(text || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function buildSelect(options, selectedValue, ariaLabel) {
    const sel = document.createElement("select");
    sel.className = "admin-select";
    if (ariaLabel) sel.setAttribute("aria-label", ariaLabel);
    options.forEach(function (opt) {
      const o = document.createElement("option");
      o.value = opt.value;
      o.textContent = opt.label;
      if (String(opt.value) === String(selectedValue)) o.selected = true;
      sel.appendChild(o);
    });
    return sel;
  }

  function renderEmptyState(container, title, text) {
    container.innerHTML = "";
    const card = el("div", "db-status-card");
    card.appendChild(el("p", "db-status-card__title", title));
    if (text) card.appendChild(el("p", "db-status-card__text", text));
    container.appendChild(card);
  }

  function renderGate(opts) {
    gateShell.hidden = false;
    appEl.hidden = true;
    gateSpinner.hidden = !opts.loading;
    if (gateIcon) gateIcon.hidden = Boolean(opts.loading);
    gateTitle.textContent = opts.title;
    gateText.textContent = opts.text;
    gateActions.innerHTML = "";
    if (opts.actions && opts.actions.length) {
      gateActions.hidden = false;
      opts.actions.forEach(function (act) {
        const node = act.href ? document.createElement("a") : document.createElement("button");
        node.className = act.className || "order-btn order-btn--primary order-btn--sm";
        node.textContent = act.label;
        if (act.href) {
          node.href = act.href;
        } else {
          node.type = "button";
          node.addEventListener("click", act.onClick);
        }
        gateActions.appendChild(node);
      });
    } else {
      gateActions.hidden = true;
    }
  }

  /* ------------------------------------------------------------------------
     SIDEBAR & TAB SWITCHING
     ------------------------------------------------------------------------ */
  function openSidebar() {
    if (!sidebar) return;
    sidebar.classList.add("is-open");
    if (sidebarBackdrop) sidebarBackdrop.hidden = false;
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
  }

  function closeSidebar() {
    if (!sidebar) return;
    sidebar.classList.remove("is-open");
    if (sidebarBackdrop) sidebarBackdrop.hidden = true;
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
  }

  function switchTab(tab) {
    const meta = TAB_META[tab] || TAB_META.orders;
    if (pageTitleEl) pageTitleEl.textContent = meta.title;
    if (subtitleEl) subtitleEl.textContent = meta.subtitle;

    document.querySelectorAll("[data-tab]").forEach(function (btn) {
      const active = btn.getAttribute("data-tab") === tab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    ["orders", "tiffin-plans", "dishes", "daily-menu"].forEach(function (id) {
      const panel = document.getElementById("panel-" + id);
      if (panel) panel.hidden = id !== tab;
    });

    closeSidebar();
  }

  /* ------------------------------------------------------------------------
     KPI & SIDEBAR COUNTS
     ------------------------------------------------------------------------ */
  function updateStats() {
    const pendingOrd = allOrders.filter(function (o) {
      return o.order_status === "pending" || o.order_status === "confirmed";
    }).length;
    const openPlans = allPlans.filter(function (p) {
      return p.status === "pending" || p.status === "active";
    }).length;
    const totalDishes = allDishes.length;
    const availDishes = allDishes.filter(function (d) { return d.available; }).length;
    const dishPct = totalDishes > 0 ? Math.round((availDishes / totalDishes) * 100) : 0;
    const slotPct = Math.round((todayMenuSlotCount / 4) * 100);

    statPendingOrders.textContent = String(pendingOrd);
    statOrdersCaption.textContent = pendingOrd > 0
      ? pendingOrd + " awaiting kitchen action"
      : allOrders.length + " total orders · all caught up";

    statOpenPlans.textContent = String(openPlans);
    statPlansCaption.textContent = openPlans > 0
      ? openPlans + " pending or active"
      : "No open plans right now";

    statDishes.textContent = availDishes + " / " + totalDishes;
    statDishesCaption.textContent = (totalDishes - availDishes) + " sold out · " + dishPct + "% live";
    if (barDishes) barDishes.style.width = dishPct + "%";

    statTodaySlots.textContent = todayMenuSlotCount + " / 4";
    statSlotsCaption.textContent = todayMenuSlotCount === 4
      ? "All 4 slots published"
      : (4 - todayMenuSlotCount) + " slot(s) left to publish";
    if (barSlots) barSlots.style.width = slotPct + "%";

    if (navCountOrders) navCountOrders.textContent = String(pendingOrd || allOrders.length);
    if (navCountPlans) navCountPlans.textContent = String(openPlans || allPlans.length);
    if (navCountDishes) navCountDishes.textContent = String(totalDishes);
    if (navCountMenu) navCountMenu.textContent = todayMenuSlotCount + "/4";
  }

  /* ------------------------------------------------------------------------
     TAB 1: ORDERS
     ------------------------------------------------------------------------ */
  function renderOrders() {
    const filtered = ordersStatusFilter === "all"
      ? allOrders
      : allOrders.filter(function (o) { return o.order_status === ordersStatusFilter; });

    if (ordersVisibleCount) {
      ordersVisibleCount.textContent = filtered.length + (filtered.length === 1 ? " order" : " orders");
    }

    if (filtered.length === 0) {
      renderEmptyState(ordersListEl, "No orders match this filter", "Switch to 'All' or press Refresh to check for new orders.");
      return;
    }

    ordersListEl.innerHTML = "";
    filtered.forEach(function (order) {
      const card = el("article", "admin-card");

      const head = el("div", "admin-card__head");
      const titleWrap = el("div");
      titleWrap.appendChild(el("h2", "admin-card__title", (order.order_code || order.id) + " — " + (order.customer_name || "Customer")));
      titleWrap.appendChild(el("p", "admin-card__meta",
        formatTimestampIST(order.created_at) +
        " · " + (order.customer_email || "") +
        " · " + (order.customer_phone || "")
      ));

      const statusKey = String(order.order_status || "pending");
      const rightWrap = el("div", "admin-toolbar__group");
      rightWrap.appendChild(el("span", "admin-status-badge admin-status-badge--" + statusKey,
        MomsMagicOrdersAPI.formatStatusLabel(statusKey)
      ));
      rightWrap.appendChild(el("span", "admin-card__price", formatINR(order.total_amount)));
      head.appendChild(titleWrap);
      head.appendChild(rightWrap);
      card.appendChild(head);

      const itemsSummary = Array.isArray(order.order_items) && order.order_items.length
        ? order.order_items.map(function (it) {
            return it.quantity + "× " + it.dish_name + " (" + formatINR(it.line_total_price) + ")";
          }).join(" · ")
        : "No line items";
      card.appendChild(el("div", "admin-card__items", itemsSummary));

      card.appendChild(el("p", "admin-card__meta",
        "Address: " + (order.delivery_address || "") +
        " · Subtotal " + formatINR(order.subtotal) +
        " · Delivery " + formatINR(order.delivery_fee) +
        (order.tip_amount ? " · Tip " + formatINR(order.tip_amount) : "") +
        (order.notes ? " · Notes: " + order.notes : "")
      ));

      const controls = el("div", "admin-card__controls");

      const statusWrap = el("div", "admin-control-field");
      statusWrap.appendChild(el("label", "admin-label", "Order Status"));
      const statusSel = buildSelect(ORDER_STATUSES, order.order_status, "Order status for " + order.order_code);
      statusWrap.appendChild(statusSel);

      const payWrap = el("div", "admin-control-field");
      payWrap.appendChild(el("label", "admin-label", "Payment (COD)"));
      const paySel = buildSelect(PAYMENT_STATUSES, order.payment_status, "Payment status for " + order.order_code);
      payWrap.appendChild(paySel);

      const saveBtn = el("button", "order-btn order-btn--primary order-btn--sm", "Update Order");
      saveBtn.type = "button";
      const errEl = el("p", "admin-error");
      errEl.hidden = true;

      saveBtn.addEventListener("click", async function () {
        errEl.hidden = true;
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
        try {
          const { error } = await client
            .from("orders")
            .update({ order_status: statusSel.value, payment_status: paySel.value })
            .eq("id", order.id);
          if (error) throw error;
          order.order_status = statusSel.value;
          order.payment_status = paySel.value;
          updateStats();
          flashSaved(saveBtn, card, "Update Order");
          showToast("Updated " + (order.order_code || "order"));
          setTimeout(renderOrders, 650);
        } catch (err) {
          errEl.textContent = (err && err.message) || "Failed to update order.";
          errEl.hidden = false;
          saveBtn.disabled = false;
          saveBtn.textContent = "Update Order";
          showToast("Could not update order", true);
        }
      });

      controls.appendChild(statusWrap);
      controls.appendChild(payWrap);
      controls.appendChild(saveBtn);
      card.appendChild(controls);
      card.appendChild(errEl);
      ordersListEl.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     TAB 2: TIFFIN PLANS
     ------------------------------------------------------------------------ */
  function renderPlans() {
    const filtered = plansStatusFilter === "all"
      ? allPlans
      : allPlans.filter(function (p) { return p.status === plansStatusFilter; });

    if (plansVisibleCount) {
      plansVisibleCount.textContent = filtered.length + (filtered.length === 1 ? " plan" : " plans");
    }

    if (filtered.length === 0) {
      renderEmptyState(plansListEl, "No tiffin plans match this filter", "Switch to 'All' or press Refresh.");
      return;
    }

    plansListEl.innerHTML = "";
    filtered.forEach(function (plan) {
      const card = el("article", "admin-card");

      const head = el("div", "admin-card__head");
      const titleWrap = el("div");
      titleWrap.appendChild(el("h2", "admin-card__title", (plan.plan_code || plan.id) + " — " + (plan.customer_name || plan.customer_email || "Customer")));
      titleWrap.appendChild(el("p", "admin-card__meta",
        formatTimestampIST(plan.created_at) +
        (plan.customer_email ? " · " + plan.customer_email : "") +
        " · " + (plan.plan_type || "") +
        " · Starts " + (plan.start_date || "")
      ));

      const sKey = String(plan.status || "pending");
      const rightWrap = el("div", "admin-toolbar__group");
      rightWrap.appendChild(el("span", "admin-status-badge admin-status-badge--" + sKey,
        MomsMagicTiffinAPI.formatPlanStatusLabel(sKey)
      ));
      rightWrap.appendChild(el("span", "admin-card__price", formatINR(plan.total_price)));
      head.appendChild(titleWrap);
      head.appendChild(rightWrap);
      card.appendChild(head);

      const slotsSummary = Array.isArray(plan.slots) && plan.slots.length
        ? plan.slots.map(function (s) {
            const extras = Array.isArray(s.extra_ids) && s.extra_ids.length ? " + " + s.extra_ids.join(", ") : "";
            return (s.title || s.slot) + " (" + s.roti_count + " " + s.roti_type + ", " + s.spice_level + (s.salad ? ", salad" : "") + (s.achar_id && s.achar_id !== "none" ? ", " + s.achar_id + " achar" : "") + extras + ")";
          }).join(" · ")
        : "No slots";
      card.appendChild(el("div", "admin-card__items", slotsSummary));

      const daysLabel = Array.isArray(plan.weekdays) && plan.weekdays.length
        ? DAY_ORDER.filter(function (d) { return plan.weekdays.includes(d); }).map(function (d) { return DAY_NAMES[d]; }).join(", ")
        : "—";
      card.appendChild(el("p", "admin-card__meta",
        "Days: " + daysLabel + " (" + plan.scheduled_days + " scheduled × " + formatINR(plan.per_day_price) + "/day)" +
        " · Delivery: " + (plan.delivery_time || "—") +
        " · Address: " + (plan.delivery_address || "")
      ));

      if (plan.pause_from && plan.pause_to) {
        const pauseBadge = el("p", "admin-card__meta");
        pauseBadge.style.marginTop = "0.45rem";
        pauseBadge.appendChild(el("span", "admin-status-badge admin-status-badge--paused",
          "Pause: " + plan.pause_from + " → " + plan.pause_to + " (" + (plan.pause_status || "none") + ")"
        ));
        card.appendChild(pauseBadge);
      }

      const controls = el("div", "admin-card__controls");

      const statusWrap = el("div", "admin-control-field");
      statusWrap.appendChild(el("label", "admin-label", "Plan Status"));
      const statusSel = buildSelect(PLAN_STATUSES, plan.status, "Plan status");
      statusWrap.appendChild(statusSel);

      const pauseWrap = el("div", "admin-control-field");
      pauseWrap.appendChild(el("label", "admin-label", "Pause Status"));
      const pauseSel = buildSelect(PAUSE_STATUSES, plan.pause_status || "none", "Pause status");
      pauseWrap.appendChild(pauseSel);

      const payWrap = el("div", "admin-control-field");
      payWrap.appendChild(el("label", "admin-label", "Payment (COD)"));
      const paySel = buildSelect(PAYMENT_STATUSES, plan.payment_status, "Payment status");
      payWrap.appendChild(paySel);

      const saveBtn = el("button", "order-btn order-btn--primary order-btn--sm", "Update Plan");
      saveBtn.type = "button";
      const errEl = el("p", "admin-error");
      errEl.hidden = true;

      saveBtn.addEventListener("click", async function () {
        errEl.hidden = true;
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
        try {
          const { error } = await client
            .from("tiffin_subscriptions")
            .update({
              status: statusSel.value,
              pause_status: pauseSel.value,
              payment_status: paySel.value
            })
            .eq("id", plan.id);
          if (error) throw error;
          plan.status = statusSel.value;
          plan.pause_status = pauseSel.value;
          plan.payment_status = paySel.value;
          updateStats();
          flashSaved(saveBtn, card, "Update Plan");
          showToast("Updated " + (plan.plan_code || "tiffin plan"));
          setTimeout(renderPlans, 650);
        } catch (err) {
          errEl.textContent = (err && err.message) || "Failed to update plan.";
          errEl.hidden = false;
          saveBtn.disabled = false;
          saveBtn.textContent = "Update Plan";
          showToast("Could not update plan", true);
        }
      });

      controls.appendChild(statusWrap);
      controls.appendChild(pauseWrap);
      controls.appendChild(payWrap);
      controls.appendChild(saveBtn);
      card.appendChild(controls);
      card.appendChild(errEl);
      plansListEl.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     TAB 3: DISHES (Table + Card Grid views, inline Quick Price, full CRUD)
     ------------------------------------------------------------------------ */
  function openDishEditor(existing) {
    const isEdit = Boolean(existing);
    dishEditorEl.hidden = false;
    dishEditorEl.innerHTML = "";

    const form = el("form", "admin-form-card");
    form.setAttribute("novalidate", "");
    form.appendChild(el("h2", "admin-card__title", isEdit ? "Edit Dish: " + existing.name : "Add New Dish"));

    const grid = el("div", "admin-form-grid");

    function addField(labelText, inputEl, fullWidth) {
      const wrap = el("div", fullWidth ? "admin-form-grid__full" : "");
      wrap.appendChild(el("label", "admin-label", labelText));
      wrap.appendChild(inputEl);
      grid.appendChild(wrap);
      return inputEl;
    }

    const nameIn = addField("Dish Name *", Object.assign(el("input", "admin-input"), { type: "text", required: true, value: isEdit ? existing.name : "" }));
    const idIn = addField("Dish ID (slug)", Object.assign(el("input", "admin-input"), { type: "text", value: isEdit ? existing.id : "", disabled: isEdit, placeholder: "auto-generated if blank" }));
    const priceIn = addField("Price (₹) *", Object.assign(el("input", "admin-input"), { type: "number", min: "0", step: "1", required: true, value: isEdit ? String(existing.price) : "100" }));

    const dietSel = addField("Diet Type", buildSelect([
      { value: "veg", label: "Pure Veg" },
      { value: "nonveg", label: "Non-Veg" }
    ], isEdit ? existing.diet_type : "veg"));

    const cuisineSel = addField("Cuisine", buildSelect(CUISINES.map(function (c) { return { value: c, label: c }; }), isEdit ? existing.cuisine : CUISINES[0]));
    const mealSel = addField("Meal Type", buildSelect(MEAL_TYPES.map(function (m) { return { value: m, label: m }; }), isEdit ? existing.meal_type : MEAL_TYPES[0]));
    const descIn = addField("Description", Object.assign(el("textarea", "admin-textarea"), { value: isEdit ? (existing.description || "") : "" }), true);
    const imgQueryIn = addField("Image Query", Object.assign(el("input", "admin-input"), { type: "text", value: isEdit ? (existing.image_query || "") : "" }));
    const delivTimeIn = addField("Delivery Time Label", Object.assign(el("input", "admin-input"), { type: "text", value: isEdit ? (existing.delivery_time || "Within 1 hour") : "Within 1 hour" }));

    const catsWrap = el("div", "admin-form-grid__full");
    catsWrap.appendChild(el("span", "admin-label", "Categories"));
    const catsRow = el("div", "admin-checkbox-row");
    const existingCats = isEdit && Array.isArray(existing.categories) ? existing.categories : ["lunch"];
    const catCheckboxes = [];
    CATEGORIES.forEach(function (cat) {
      const lbl = el("label", "admin-check");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = cat.id;
      cb.checked = existingCats.includes(cat.id);
      lbl.appendChild(cb);
      lbl.appendChild(el("span", "", cat.label));
      catsRow.appendChild(lbl);
      catCheckboxes.push(cb);
    });
    catsWrap.appendChild(catsRow);
    grid.appendChild(catsWrap);

    const flagsWrap = el("div", "admin-form-grid__full");
    const flagsRow = el("div", "admin-checkbox-row");
    const availCb = document.createElement("input");
    availCb.type = "checkbox";
    availCb.checked = isEdit ? Boolean(existing.available) : true;
    const availLbl = el("label", "admin-check");
    availLbl.appendChild(availCb);
    availLbl.appendChild(el("span", "", "Available now"));

    const featCb = document.createElement("input");
    featCb.type = "checkbox";
    featCb.checked = isEdit ? Boolean(existing.featured) : false;
    const featLbl = el("label", "admin-check");
    featLbl.appendChild(featCb);
    featLbl.appendChild(el("span", "", "Featured (Chef's Picks)"));

    flagsRow.appendChild(availLbl);
    flagsRow.appendChild(featLbl);
    flagsWrap.appendChild(flagsRow);
    grid.appendChild(flagsWrap);

    form.appendChild(grid);

    const errEl = el("p", "admin-error");
    errEl.hidden = true;
    form.appendChild(errEl);

    const actions = el("div", "admin-form-actions");
    const submitBtn = el("button", "order-btn order-btn--primary order-btn--sm", isEdit ? "Save Changes" : "Create Dish");
    submitBtn.type = "submit";
    const cancelBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Cancel");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", function () {
      dishEditorEl.hidden = true;
      dishEditorEl.innerHTML = "";
    });
    actions.appendChild(submitBtn);
    actions.appendChild(cancelBtn);
    form.appendChild(actions);

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      errEl.hidden = true;
      const nameVal = nameIn.value.trim();
      const priceVal = Math.round(Number(priceIn.value));
      const slugVal = isEdit ? existing.id : (slugify(idIn.value) || slugify(nameVal));
      const chosenCats = catCheckboxes.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });

      if (!nameVal) {
        errEl.textContent = "Dish name is required.";
        errEl.hidden = false;
        return;
      }
      if (!slugVal) {
        errEl.textContent = "Dish ID could not be generated. Enter a simple slug.";
        errEl.hidden = false;
        return;
      }
      if (isNaN(priceVal) || priceVal < 0) {
        errEl.textContent = "Enter a valid non-negative price.";
        errEl.hidden = false;
        return;
      }
      if (chosenCats.length === 0) {
        errEl.textContent = "Pick at least one category.";
        errEl.hidden = false;
        return;
      }

      const payload = {
        id: slugVal,
        name: nameVal,
        description: descIn.value.trim(),
        price: priceVal,
        diet_type: dietSel.value,
        cuisine: cuisineSel.value,
        meal_type: mealSel.value,
        categories: chosenCats,
        available: availCb.checked,
        featured: featCb.checked,
        delivery_time: delivTimeIn.value.trim() || "Within 1 hour",
        image_query: imgQueryIn.value.trim() || nameVal,
        is_sample_data: false
      };

      submitBtn.disabled = true;
      submitBtn.textContent = "Saving...";
      try {
        const res = isEdit
          ? await client.from("dishes").update(payload).eq("id", existing.id).select().single()
          : await client.from("dishes").insert(payload).select().single();
        if (res.error) throw res.error;
        await loadAllData();
        dishEditorEl.hidden = true;
        dishEditorEl.innerHTML = "";
        showToast(isEdit ? "Dish updated!" : "Dish created!");
      } catch (err) {
        errEl.textContent = (err && err.message) || "Failed to save dish.";
        errEl.hidden = false;
        submitBtn.disabled = false;
        submitBtn.textContent = isEdit ? "Save Changes" : "Create Dish";
        showToast("Could not save dish", true);
      }
    });

    dishEditorEl.appendChild(form);
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function makeQuickPriceControl(dish, rowOrCard) {
    const wrap = el("div", "admin-quick-price");
    wrap.appendChild(el("span", "admin-quick-price__prefix", "₹"));
    const input = el("input", "admin-input admin-quick-price__input");
    input.type = "number";
    input.min = "0";
    input.step = "1";
    input.value = String(dish.price);
    input.setAttribute("aria-label", "Price for " + dish.name);

    const savePriceBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Save");
    savePriceBtn.type = "button";
    savePriceBtn.hidden = true;

    input.addEventListener("input", function () {
      const changed = Math.round(Number(input.value)) !== Number(dish.price);
      savePriceBtn.hidden = !changed;
    });

    savePriceBtn.addEventListener("click", async function () {
      const nextPrice = Math.round(Number(input.value));
      if (isNaN(nextPrice) || nextPrice < 0) {
        showToast("Enter a valid price", true);
        return;
      }
      savePriceBtn.disabled = true;
      savePriceBtn.textContent = "...";
      try {
        const { error } = await client.from("dishes").update({ price: nextPrice }).eq("id", dish.id);
        if (error) throw error;
        dish.price = nextPrice;
        input.value = String(nextPrice);
        flashSaved(savePriceBtn, rowOrCard, "Save");
        setTimeout(function () { savePriceBtn.hidden = true; }, 1200);
        showToast(dish.name + " price updated to " + formatINR(nextPrice));
      } catch (err) {
        showToast((err && err.message) || "Price update failed", true);
        savePriceBtn.disabled = false;
        savePriceBtn.textContent = "Save";
      }
    });

    wrap.appendChild(input);
    wrap.appendChild(savePriceBtn);
    return wrap;
  }

  function renderDishes() {
    const q = dishesSearchTerm.trim().toLowerCase();
    const filtered = !q
      ? allDishes
      : allDishes.filter(function (d) {
          return (
            String(d.name || "").toLowerCase().includes(q) ||
            String(d.cuisine || "").toLowerCase().includes(q) ||
            String(d.id || "").toLowerCase().includes(q)
          );
        });

    const isTable = dishViewMode === "table";
    if (dishesTableWrap) dishesTableWrap.hidden = !isTable || filtered.length === 0;
    if (dishesListEl) dishesListEl.hidden = isTable || filtered.length === 0;

    if (filtered.length === 0) {
      if (dishesListEl) {
        dishesListEl.hidden = false;
        renderEmptyState(dishesListEl, "No dishes match your search", "Clear the search box or click + Add New Dish.");
      }
      if (dishesTableBody) dishesTableBody.innerHTML = "";
      return;
    }

    if (isTable && dishesTableBody) {
      dishesTableBody.innerHTML = "";
      filtered.forEach(function (dish) {
        const tr = document.createElement("tr");

        const tdDish = document.createElement("td");
        tdDish.appendChild(el("div", "admin-dish-cell__name", dish.name));
        tdDish.appendChild(el("div", "admin-dish-cell__sub", dish.cuisine + " · " + dish.meal_type));

        const tdTags = document.createElement("td");
        const tagWrap = el("div", "admin-dish-badges");
        tagWrap.appendChild(el("span", "admin-pill-tag " + (dish.diet_type === "veg" ? "admin-pill-tag--veg" : "admin-pill-tag--nonveg"), dish.diet_type === "veg" ? "Pure Veg" : "Non-Veg"));
        if (dish.featured) tagWrap.appendChild(el("span", "admin-pill-tag admin-pill-tag--featured", "Featured"));
        tdTags.appendChild(tagWrap);

        const tdPrice = document.createElement("td");
        tdPrice.appendChild(makeQuickPriceControl(dish, tr));

        const tdStatus = document.createElement("td");
        tdStatus.appendChild(el("span", "admin-status-badge " + (dish.available ? "admin-status-badge--available" : "admin-status-badge--soldout"), dish.available ? "Available" : "Sold out"));

        const tdAct = document.createElement("td");
        tdAct.className = "admin-table__actions-col";
        const actWrap = el("div", "admin-row-actions");

        const toggleBtn = el("button", "order-btn order-btn--outline order-btn--sm", dish.available ? "Sold Out" : "Available");
        toggleBtn.type = "button";
        toggleBtn.addEventListener("click", async function () {
          toggleBtn.disabled = true;
          try {
            const next = !dish.available;
            const { error } = await client.from("dishes").update({ available: next }).eq("id", dish.id);
            if (error) throw error;
            dish.available = next;
            updateStats();
            renderDishes();
            showToast(dish.name + (next ? " marked Available" : " marked Sold out"));
          } catch (err) {
            showToast((err && err.message) || "Could not update availability.", true);
            toggleBtn.disabled = false;
          }
        });

        const editBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Edit");
        editBtn.type = "button";
        editBtn.addEventListener("click", function () { openDishEditor(dish); });

        const delBtn = el("button", "order-btn order-btn--outline order-btn--sm admin-btn-danger", "Delete");
        delBtn.type = "button";
        delBtn.addEventListener("click", async function () {
          if (!window.confirm("Delete \"" + dish.name + "\" from the menu?")) return;
          delBtn.disabled = true;
          try {
            const { error } = await client.from("dishes").delete().eq("id", dish.id);
            if (error) throw error;
            allDishes = allDishes.filter(function (d) { return d.id !== dish.id; });
            updateStats();
            renderDishes();
            showToast("Deleted " + dish.name);
          } catch (err) {
            showToast((err && err.message) || "Could not delete dish.", true);
            delBtn.disabled = false;
          }
        });

        actWrap.appendChild(toggleBtn);
        actWrap.appendChild(editBtn);
        actWrap.appendChild(delBtn);
        tdAct.appendChild(actWrap);

        tr.appendChild(tdDish);
        tr.appendChild(tdTags);
        tr.appendChild(tdPrice);
        tr.appendChild(tdStatus);
        tr.appendChild(tdAct);
        dishesTableBody.appendChild(tr);
      });
      return;
    }

    /* Card Grid View */
    dishesListEl.innerHTML = "";
    filtered.forEach(function (dish) {
      const card = el("article", "admin-card admin-dish-card");

      const head = el("div", "admin-card__head");
      const titleWrap = el("div");
      titleWrap.appendChild(el("h3", "admin-card__title", dish.name));
      titleWrap.appendChild(el("p", "admin-card__meta", dish.cuisine + " · " + dish.meal_type));
      head.appendChild(titleWrap);
      head.appendChild(el("span", "admin-status-badge " + (dish.available ? "admin-status-badge--available" : "admin-status-badge--soldout"), dish.available ? "Available" : "Sold out"));
      card.appendChild(head);

      const badges = el("div", "admin-dish-badges");
      badges.appendChild(el("span", "admin-pill-tag " + (dish.diet_type === "veg" ? "admin-pill-tag--veg" : "admin-pill-tag--nonveg"), dish.diet_type === "veg" ? "Pure Veg" : "Non-Veg"));
      if (dish.featured) badges.appendChild(el("span", "admin-pill-tag admin-pill-tag--featured", "Featured"));
      card.appendChild(badges);

      card.appendChild(makeQuickPriceControl(dish, card));

      const controls = el("div", "admin-card__controls");

      const toggleAvailBtn = el("button", "order-btn order-btn--outline order-btn--sm", dish.available ? "Mark Sold Out" : "Mark Available");
      toggleAvailBtn.type = "button";
      toggleAvailBtn.addEventListener("click", async function () {
        toggleAvailBtn.disabled = true;
        try {
          const next = !dish.available;
          const { error } = await client.from("dishes").update({ available: next }).eq("id", dish.id);
          if (error) throw error;
          dish.available = next;
          updateStats();
          renderDishes();
          showToast(dish.name + (next ? " marked Available" : " marked Sold out"));
        } catch (err) {
          showToast((err && err.message) || "Could not update availability.", true);
          toggleAvailBtn.disabled = false;
        }
      });

      const editBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", function () { openDishEditor(dish); });

      const delBtn = el("button", "order-btn order-btn--outline order-btn--sm admin-btn-danger", "Delete");
      delBtn.type = "button";
      delBtn.addEventListener("click", async function () {
        if (!window.confirm("Delete \"" + dish.name + "\" from the menu?")) return;
        delBtn.disabled = true;
        try {
          const { error } = await client.from("dishes").delete().eq("id", dish.id);
          if (error) throw error;
          allDishes = allDishes.filter(function (d) { return d.id !== dish.id; });
          updateStats();
          renderDishes();
          showToast("Deleted " + dish.name);
        } catch (err) {
          showToast((err && err.message) || "Could not delete dish.", true);
          delBtn.disabled = false;
        }
      });

      controls.appendChild(toggleAvailBtn);
      controls.appendChild(editBtn);
      controls.appendChild(delBtn);
      card.appendChild(controls);
      dishesListEl.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     TAB 4: DAILY TIFFIN MENU PUBLISHER
     ------------------------------------------------------------------------ */
  function formatItemsTextarea(items) {
    if (!Array.isArray(items) || items.length === 0) return "";
    return items.map(function (it) {
      return (it.name || "") + (it.quantity ? " | " + it.quantity : "");
    }).join("\n");
  }

  function parseItemsTextarea(text) {
    return String(text || "")
      .split("\n")
      .map(function (line) { return line.trim(); })
      .filter(Boolean)
      .map(function (line) {
        const parts = line.split("|");
        return {
          name: (parts[0] || "").trim(),
          quantity: (parts.slice(1).join("|") || "").trim() || "1 serving"
        };
      })
      .filter(function (it) { return it.name.length > 0; });
  }

  function renderDailyMenuEditor(dateStr, rows) {
    const bySlot = {};
    (rows || []).forEach(function (r) { bySlot[r.slot] = r; });

    const publishedCount = (rows || []).filter(function (r) { return r.active; }).length;
    dailyMenuHint.textContent = publishedCount > 0
      ? publishedCount + " active slot(s) published for " + formatDisplayDateIST(dateStr) + "."
      : "No slots published yet for " + formatDisplayDateIST(dateStr) + ". Use 'Copy Latest Menu to This Date' or fill the slots below.";

    dailyMenuSlotsEl.innerHTML = "";

    SLOT_ORDER.forEach(function (slotKey) {
      const def = SLOT_DEFAULTS[slotKey];
      const existing = bySlot[slotKey] || null;

      const card = el("article", "admin-card");
      const head = el("div", "admin-card__head");
      head.appendChild(el("h3", "admin-card__title", def.title));
      const statusCls = existing && existing.active ? "admin-status-badge--available" : (existing ? "admin-status-badge--soldout" : "admin-status-badge--completed");
      head.appendChild(el("span", "admin-status-badge " + statusCls, existing ? (existing.active ? "Published" : "Hidden") : "Not set"));
      card.appendChild(head);

      const grid = el("div", "admin-form-grid");
      const titleIn = Object.assign(el("input", "admin-input"), { type: "text", value: existing ? existing.title : def.title });
      const partnerIn = Object.assign(el("input", "admin-input"), { type: "text", value: existing ? (existing.partner_label || "Home chef partner") : "Home chef partner" });
      const priceIn = Object.assign(el("input", "admin-input"), { type: "number", min: "0", value: String(existing ? existing.base_price : def.base_price) });
      const rotiIn = Object.assign(el("input", "admin-input"), { type: "number", min: "0", max: "6", value: String(existing ? existing.default_roti_count : def.default_roti_count) });

      const itemsIn = Object.assign(el("textarea", "admin-textarea"), {
        placeholder: "Aloo Paratha | 2 pcs\nCurd | 1 bowl",
        value: existing ? formatItemsTextarea(existing.items) : ""
      });

      const slotsIn = Object.assign(el("textarea", "admin-textarea"), {
        placeholder: "12:30 PM – 1:30 PM (to be confirmed)",
        value: existing && Array.isArray(existing.delivery_slots) ? existing.delivery_slots.join("\n") : ""
      });

      function addF(labelTxt, node, full) {
        const w = el("div", full ? "admin-form-grid__full" : "");
        w.appendChild(el("label", "admin-label", labelTxt));
        w.appendChild(node);
        grid.appendChild(w);
      }

      addF("Slot Title", titleIn, false);
      addF("Partner Label", partnerIn, false);
      addF("Base Price (₹)", priceIn, false);
      addF("Default Rotis (0–6)", rotiIn, false);
      addF("Items (one per line: Name | Quantity)", itemsIn, true);
      addF("Delivery Windows (one per line)", slotsIn, true);

      const activeLbl = el("label", "admin-check admin-form-grid__full");
      const activeCb = document.createElement("input");
      activeCb.type = "checkbox";
      activeCb.checked = existing ? Boolean(existing.active) : true;
      activeLbl.appendChild(activeCb);
      activeLbl.appendChild(el("span", "", "Active (visible on Daily Tiffin page)"));
      grid.appendChild(activeLbl);

      card.appendChild(grid);

      const errEl = el("p", "admin-error");
      errEl.hidden = true;
      const saveLabel = existing ? "Update Slot" : "Publish Slot";
      const saveBtn = el("button", "order-btn order-btn--primary order-btn--sm", saveLabel);
      saveBtn.type = "button";
      const actions = el("div", "admin-form-actions");
      actions.appendChild(saveBtn);

      saveBtn.addEventListener("click", async function () {
        errEl.hidden = true;
        const payload = {
          menu_date: dateStr,
          slot: slotKey,
          title: titleIn.value.trim() || def.title,
          partner_label: partnerIn.value.trim() || "Home chef partner",
          base_price: Math.max(0, Math.round(Number(priceIn.value) || 0)),
          default_roti_count: Math.min(6, Math.max(0, Math.round(Number(rotiIn.value) || 0))),
          items: parseItemsTextarea(itemsIn.value),
          delivery_slots: slotsIn.value.split("\n").map(function (l) { return l.trim(); }).filter(Boolean),
          image_key: (existing && existing.image_key) || def.image_key,
          image_query: (existing && existing.image_query) || def.image_query,
          active: activeCb.checked,
          is_sample_data: false
        };

        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
        try {
          const { error } = await client
            .from("daily_tiffin_menus")
            .upsert(payload, { onConflict: "menu_date,slot" });
          if (error) throw error;
          flashSaved(saveBtn, card, "Update Slot");
          showToast(def.title + " saved for " + formatDisplayDateIST(dateStr));
          setTimeout(function () { loadDailyMenuForDate(dateStr); }, 650);
        } catch (err) {
          errEl.textContent = (err && err.message) || "Failed to save slot.";
          errEl.hidden = false;
          saveBtn.disabled = false;
          saveBtn.textContent = saveLabel;
          showToast("Could not save slot", true);
        }
      });

      card.appendChild(actions);
      card.appendChild(errEl);
      dailyMenuSlotsEl.appendChild(card);
    });
  }

  async function loadDailyMenuForDate(dateStr) {
    dailyMenuHint.textContent = "Loading menu for " + formatDisplayDateIST(dateStr) + "...";
    try {
      const { data, error } = await client
        .from("daily_tiffin_menus")
        .select("*")
        .eq("menu_date", dateStr);
      if (error) throw error;
      if (dateStr === getTodayIST()) {
        todayMenuSlotCount = (data || []).filter(function (r) { return r.active; }).length;
        updateStats();
      }
      renderDailyMenuEditor(dateStr, data || []);
    } catch (err) {
      dailyMenuHint.textContent = (err && err.message) || "Could not load daily menu.";
    }
  }

  /* ------------------------------------------------------------------------
     LOAD ALL DATA (called ONLY after is_admin() === true)
     ------------------------------------------------------------------------ */
  async function loadAllData() {
    const today = getTodayIST();
    if (istDatePill) istDatePill.textContent = formatDisplayDateIST(today) + " (IST)";
    if (menuDateInput && !menuDateInput.value) menuDateInput.value = today;
    const selectedMenuDate = (menuDateInput && menuDateInput.value) || today;

    refreshBtn.disabled = true;
    refreshBtn.classList.add("is-loading");
    try {
      const [ordersRes, plansRes, dishesRes, todayMenuRes] = await Promise.all([
        client.from("orders").select("*, order_items ( dish_name, quantity, unit_total_price, line_total_price )").order("created_at", { ascending: false }).limit(100),
        client.from("tiffin_subscriptions").select("*").order("created_at", { ascending: false }).limit(100),
        client.from("dishes").select("*").order("name", { ascending: true }),
        client.from("daily_tiffin_menus").select("*").eq("menu_date", today)
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (plansRes.error) throw plansRes.error;
      if (dishesRes.error) throw dishesRes.error;
      if (todayMenuRes.error) throw todayMenuRes.error;

      allOrders = ordersRes.data || [];
      allPlans = plansRes.data || [];
      allDishes = dishesRes.data || [];
      todayMenuSlotCount = (todayMenuRes.data || []).filter(function (r) { return r.active; }).length;

      updateStats();
      renderOrders();
      renderPlans();
      renderDishes();

      if (selectedMenuDate === today) {
        renderDailyMenuEditor(today, todayMenuRes.data || []);
      } else {
        await loadDailyMenuForDate(selectedMenuDate);
      }
    } catch (err) {
      showToast((err && err.message) || "Error loading admin data.", true);
    } finally {
      refreshBtn.disabled = false;
      refreshBtn.classList.remove("is-loading");
    }
  }

  /* ------------------------------------------------------------------------
     EVENT LISTENERS
     ------------------------------------------------------------------------ */
  document.querySelectorAll("[data-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      switchTab(btn.getAttribute("data-tab"));
    });
  });

  document.querySelectorAll("[data-jump]").forEach(function (card) {
    card.addEventListener("click", function () {
      switchTab(card.getAttribute("data-jump"));
    });
  });

  document.querySelectorAll("[data-dish-view]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      dishViewMode = btn.getAttribute("data-dish-view") || "table";
      document.querySelectorAll("[data-dish-view]").forEach(function (o) {
        const active = o === btn;
        o.classList.toggle("is-active", active);
        o.setAttribute("aria-pressed", String(active));
      });
      renderDishes();
    });
  });

  if (menuBtn) menuBtn.addEventListener("click", openSidebar);
  if (sidebarCloseBtn) sidebarCloseBtn.addEventListener("click", closeSidebar);
  if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", closeSidebar);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && sidebar && sidebar.classList.contains("is-open")) {
      closeSidebar();
    }
  });

  if (signoutBtn) {
    signoutBtn.addEventListener("click", function () {
      if (typeof logout === "function") logout();
    });
  }

  document.querySelectorAll("#orders-filter-pills [data-status]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      ordersStatusFilter = btn.getAttribute("data-status");
      document.querySelectorAll("#orders-filter-pills [data-status]").forEach(function (o) {
        o.classList.toggle("is-active", o === btn);
      });
      renderOrders();
    });
  });

  document.querySelectorAll("#plans-filter-pills [data-status]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      plansStatusFilter = btn.getAttribute("data-status");
      document.querySelectorAll("#plans-filter-pills [data-status]").forEach(function (o) {
        o.classList.toggle("is-active", o === btn);
      });
      renderPlans();
    });
  });

  if (dishesSearchEl) {
    dishesSearchEl.addEventListener("input", function () {
      dishesSearchTerm = dishesSearchEl.value;
      renderDishes();
    });
  }

  if (addDishBtn) {
    addDishBtn.addEventListener("click", function () { openDishEditor(null); });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", loadAllData);
  }

  if (loadMenuDateBtn) {
    loadMenuDateBtn.addEventListener("click", function () {
      if (menuDateInput.value) loadDailyMenuForDate(menuDateInput.value);
    });
  }

  if (copyPrevMenuBtn) {
    copyPrevMenuBtn.addEventListener("click", async function () {
      const targetDate = (menuDateInput && menuDateInput.value) || getTodayIST();
      copyPrevMenuBtn.disabled = true;
      copyPrevMenuBtn.textContent = "Copying...";
      try {
        const { data: latestRow, error: lErr } = await client
          .from("daily_tiffin_menus")
          .select("menu_date")
          .order("menu_date", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (lErr) throw lErr;
        if (!latestRow || !latestRow.menu_date) {
          showToast("No previous menu found to copy.", true);
          return;
        }
        const { data: srcRows, error: sErr } = await client
          .from("daily_tiffin_menus")
          .select("*")
          .eq("menu_date", latestRow.menu_date);
        if (sErr) throw sErr;

        const copies = (srcRows || []).map(function (r) {
          return {
            menu_date: targetDate,
            slot: r.slot,
            title: r.title,
            partner_label: r.partner_label || "Home chef partner",
            base_price: r.base_price,
            default_roti_count: r.default_roti_count,
            items: r.items || [],
            delivery_slots: r.delivery_slots || [],
            image_key: r.image_key,
            image_query: r.image_query || "",
            active: true,
            is_sample_data: false
          };
        });
        if (copies.length === 0) {
          showToast("No slots found to copy.", true);
          return;
        }
        const { error: upErr } = await client
          .from("daily_tiffin_menus")
          .upsert(copies, { onConflict: "menu_date,slot" });
        if (upErr) throw upErr;
        await loadDailyMenuForDate(targetDate);
        showToast("Copied " + copies.length + " slot(s) from " + latestRow.menu_date);
      } catch (err) {
        showToast((err && err.message) || "Could not copy previous menu.", true);
      } finally {
        copyPrevMenuBtn.disabled = false;
        copyPrevMenuBtn.textContent = "Copy Latest Menu to This Date";
      }
    });
  }

  /* ------------------------------------------------------------------------
     INITIALIZE WITH SERVER-SIDE ADMIN ROLE CHECK
     ------------------------------------------------------------------------ */
  async function boot() {
    client = typeof getSupabaseClient === "function" ? getSupabaseClient() : null;
    if (!client) {
      renderGate({
        loading: false,
        title: "Database not configured",
        text: "Supabase connection details are missing from assets/js/api-config.js.",
        actions: [{ label: "Back to Store", href: "order.html", className: "order-btn order-btn--outline order-btn--sm" }]
      });
      return;
    }

    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    const session = !sessionErr && sessionData ? sessionData.session : null;

    if (!session || !session.user) {
      renderGate({
        loading: false,
        title: "Admin sign-in required",
        text: "Please sign in with your Mom's Magic admin account to open the kitchen dashboard.",
        actions: [
          { label: "Sign In", href: "login.html?next=admin.html", className: "order-btn order-btn--primary order-btn--sm" },
          { label: "Back to Store", href: "order.html", className: "order-btn order-btn--outline order-btn--sm" }
        ]
      });
      return;
    }

    const { data: isAdmin, error: roleErr } = await client.rpc("is_admin");
    if (roleErr || isAdmin !== true) {
      renderGate({
        loading: false,
        title: "Access denied",
        text: "Your account (" + session.user.email + ") does not have admin permission in Supabase. Admin access is enforced by Row Level Security.",
        actions: [
          { label: "Back to Store", href: "order.html", className: "order-btn order-btn--primary order-btn--sm" },
          {
            label: "Sign Out",
            className: "order-btn order-btn--outline order-btn--sm",
            onClick: function () {
              if (typeof logout === "function") logout();
            }
          }
        ]
      });
      return;
    }

    gateShell.hidden = true;
    appEl.hidden = false;
    if (emailEl) emailEl.textContent = session.user.email || "";
    if (avatarEl && typeof getInitials === "function") {
      avatarEl.textContent = getInitials(
        (session.user.user_metadata && (session.user.user_metadata.name || session.user.user_metadata.full_name)) ||
        session.user.email ||
        "A"
      );
    }
    await loadAllData();
  }

  boot();
})();
