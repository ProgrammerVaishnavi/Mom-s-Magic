/* ==========================================================================
   Mom's Magic — Kitchen Admin Panel Logic (assets/js/admin.js)
   - Protected by Supabase Auth + database-side public.is_admin() + RLS.
   - NO hardcoded frontend PIN and NO fake data — all reads/writes use Supabase.
   - Status changes reflect immediately in customer My Orders / My Tiffin Plan.
   - Zero raw HTML injection (every DB/user string uses textContent).
   ========================================================================== */

(function () {
  "use strict";

  const TAB_TITLES = {
    overview: "Overview",
    orders: "Orders",
    tiffin: "Tiffin Plans",
    menu: "Menu",
    "todays-menu": "Today's Menu",
    settings: "Settings"
  };

  const KANBAN_COLS = [
    { status: "pending", label: "New" },
    { status: "confirmed", label: "Confirmed" },
    { status: "preparing", label: "Cooking" },
    { status: "out_for_delivery", label: "Out for delivery" },
    { status: "delivered", label: "Delivered" }
  ];

  const ALL_ORDER_STATUSES = KANBAN_COLS.concat([{ status: "cancelled", label: "Cancelled" }]);

  const PAYMENT_STATUSES = [
    { value: "pending", label: "Pending (COD)" },
    { value: "paid", label: "Paid" },
    { value: "refunded", label: "Refunded" }
  ];

  const PLAN_STATUSES = [
    { value: "pending", label: "Pending" },
    { value: "active", label: "Active" },
    { value: "paused", label: "Paused" },
    { value: "cancelled", label: "Cancelled" },
    { value: "completed", label: "Completed" }
  ];

  const CUISINES = [
    "Punjabi", "Maharashtrian", "Rajasthani", "Bihari",
    "South Indian", "Gujarati", "Bengali", "North Indian Home", "Street Food"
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

  const SLOT_ORDER = ["breakfast", "brunch", "lunch", "dinner"];
  const SLOT_DEFAULTS = {
    breakfast: { title: "Breakfast", base_price: 80, default_roti_count: 2, image_key: "breakfast", image_query: "Indian breakfast thali" },
    brunch: { title: "Brunch", base_price: 100, default_roti_count: 0, image_key: "brunch", image_query: "Indian brunch dosa" },
    lunch: { title: "Lunch", base_price: 120, default_roti_count: 3, image_key: "lunch", image_query: "Indian lunch thali" },
    dinner: { title: "Dinner", base_price: 130, default_roti_count: 3, image_key: "dinner", image_query: "Indian dinner roti sabzi" }
  };

  const DAY_NAMES = { 0: "Sun", 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat" };
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  /* State */
  let client = null;
  let adminEmail = "";
  let allOrders = [];
  let allPlans = [];
  let allDishes = [];
  let currentMenuDate = "";
  let currentMenuRows = [];
  let todaySlotCount = 0;

  let activeTab = "overview";
  let searchQuery = "";
  let tiffinSubtab = "plans";
  let planStatusFilter = "all";
  let showCancelled = false;
  let draggedOrderId = null;
  let confirmCallback = null;
  let elapsedTimer = null;

  /* DOM refs */
  const gateShell = document.getElementById("admin-gate-shell");
  const gateSpinner = document.getElementById("admin-gate-spinner");
  const gateIcon = document.getElementById("admin-gate-icon");
  const gateTitle = document.getElementById("admin-gate-title");
  const gateText = document.getElementById("admin-gate-text");
  const gateActions = document.getElementById("admin-gate-actions");

  const appEl = document.getElementById("admin-app");
  const skeletonEl = document.getElementById("admin-skeleton");
  const pageTitleEl = document.getElementById("admin-page-title");
  const globalSearchEl = document.getElementById("global-search");
  const istDateEl = document.getElementById("admin-ist-date");
  const refreshBtn = document.getElementById("admin-refresh-btn");
  const avatarEl = document.getElementById("admin-avatar");
  const emailEl = document.getElementById("admin-email");
  const settingsEmailEl = document.getElementById("settings-email");
  const settingsRulesEl = document.getElementById("settings-rules-list");

  const navBadgeOrders = document.getElementById("nav-badge-orders");
  const navBadgePause = document.getElementById("nav-badge-pause");
  const navBadgeMenu = document.getElementById("nav-badge-menu");
  const navBadgeSlots = document.getElementById("nav-badge-slots");

  const kpiNewToday = document.getElementById("kpi-new-today");
  const kpiInProgress = document.getElementById("kpi-in-progress");
  const kpiActivePlans = document.getElementById("kpi-active-plans");
  const kpiPendingPauses = document.getElementById("kpi-pending-pauses");
  const attentionListEl = document.getElementById("attention-list");

  const kanbanBoardEl = document.getElementById("kanban-board");
  const toggleCancelledBtn = document.getElementById("toggle-cancelled-btn");
  const cancelledWrapEl = document.getElementById("cancelled-orders-wrap");
  const cancelledListEl = document.getElementById("cancelled-orders-list");

  const pauseTabCountEl = document.getElementById("pause-tab-count");
  const tiffinPlansView = document.getElementById("tiffin-plans-view");
  const tiffinPausesView = document.getElementById("tiffin-pauses-view");
  const tiffinTableBody = document.getElementById("tiffin-table-body");
  const tiffinMobileList = document.getElementById("tiffin-mobile-list");
  const pauseRequestsList = document.getElementById("pause-requests-list");

  const menuCountLabel = document.getElementById("menu-count-label");
  const menuDishesGrid = document.getElementById("menu-dishes-grid");
  const menuDateInput = document.getElementById("menu-date-input");
  const dailyMenuHint = document.getElementById("daily-menu-hint");
  const todaysMenuSlotsEl = document.getElementById("todays-menu-slots");

  const drawerBackdrop = document.getElementById("drawer-backdrop");
  const drawerEl = document.getElementById("order-drawer");
  const drawerTitle = document.getElementById("drawer-title");
  const drawerSubtitle = document.getElementById("drawer-subtitle");
  const drawerBody = document.getElementById("drawer-body");

  const dishModalBackdrop = document.getElementById("dish-modal-backdrop");
  const dishModalTitle = document.getElementById("dish-modal-title");
  const dishModalBody = document.getElementById("dish-modal-body");

  const confirmBackdrop = document.getElementById("confirm-backdrop");
  const confirmTitle = document.getElementById("confirm-title");
  const confirmMessage = document.getElementById("confirm-message");
  const confirmOkBtn = document.getElementById("confirm-ok-btn");
  const confirmCancelBtn = document.getElementById("confirm-cancel-btn");

  const toastEl = document.getElementById("toast");
  const toastTextEl = document.getElementById("toast-text");
  let toastTimer = null;

  /* ------------------------------------------------------------------------
     UTILITIES
     ------------------------------------------------------------------------ */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function showToast(msg, isError) {
    if (!toastEl || !toastTextEl) return;
    toastTextEl.textContent = msg;
    toastEl.classList.toggle("is-error", Boolean(isError));
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2800);
  }

  function openConfirm(title, message, okLabel, onConfirm) {
    confirmTitle.textContent = title;
    confirmMessage.textContent = message;
    confirmOkBtn.textContent = okLabel || "Confirm";
    confirmCallback = onConfirm;
    confirmBackdrop.hidden = false;
    confirmCancelBtn.focus();
  }

  function closeConfirm() {
    confirmBackdrop.hidden = true;
    confirmCallback = null;
  }

  function getTodayIST() {
    if (typeof MomsMagicMenuAPI !== "undefined") return MomsMagicMenuAPI.getTodayIST();
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date());
  }

  function isoDateIST(ts) {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(d);
  }

  function formatDisplayDateIST(isoDate) {
    if (!isoDate) return "";
    const parts = String(isoDate).split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-IN", {
      day: "numeric", month: "short", year: "numeric"
    });
  }

  function formatTimeIST(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit"
    });
  }

  function formatDateTimeIST(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit"
    });
  }

  function getElapsedMinutes(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 0;
    return Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  }

  function formatElapsed(iso) {
    const mins = getElapsedMinutes(iso);
    if (mins < 1) return "Just now";
    if (mins < 60) return mins + " min ago";
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + "h " + (mins % 60) + "m ago";
    return Math.floor(hrs / 24) + "d ago";
  }

  function formatINR(n) {
    return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
  }

  function statusLabel(status) {
    const found = ALL_ORDER_STATUSES.find(function (s) { return s.status === status; });
    return found ? found.label : String(status || "New");
  }

  function slugify(text) {
    return String(text || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  }

  function downloadFile(filename, content) {
    const blob = new Blob([content], { type: "text/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Downloaded " + filename);
  }

  function buildThumb(label, imageKey) {
    const wrap = el("div", "adm-dish-thumb");
    const letter = (String(label || "M").trim().charAt(0) || "M").toUpperCase();
    const imgPath = (typeof IMAGES === "object" && IMAGES && imageKey && IMAGES[imageKey]) ? IMAGES[imageKey] : null;

    if (!imgPath) {
      wrap.textContent = letter;
      return wrap;
    }

    const img = document.createElement("img");
    img.src = imgPath;
    img.alt = label;
    img.loading = "lazy";
    img.onerror = function () {
      img.onerror = null;
      img.remove();
      wrap.textContent = letter;
    };
    wrap.appendChild(img);
    return wrap;
  }

  function renderEmpty(container, title, text) {
    container.innerHTML = "";
    const box = el("div", "adm-empty");
    box.appendChild(el("strong", "", title));
    box.appendChild(document.createTextNode(text));
    container.appendChild(box);
  }

  function matchesSearch(haystackParts) {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return haystackParts.join(" ").toLowerCase().includes(q);
  }

  function formatCustomisations(cust) {
    if (!cust || typeof cust !== "object") return "";
    const parts = [];
    if (typeof cust.rotis === "number") parts.push(cust.rotis + " roti");
    if (cust.rice_id && cust.rice_id !== "none") parts.push("rice: " + cust.rice_id);
    if (cust.include_dal) parts.push("dal: " + (cust.dal_type_id || "plain"));
    if (cust.salad) parts.push("salad");
    if (cust.curd) parts.push("curd");
    if (Array.isArray(cust.addon_ids) && cust.addon_ids.length) parts.push("+" + cust.addon_ids.join(", "));
    return parts.join(", ");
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
     NAVIGATION & TAB SWITCHING
     ------------------------------------------------------------------------ */
  function switchTab(tab) {
    activeTab = tab;
    if (pageTitleEl) pageTitleEl.textContent = TAB_TITLES[tab] || "Admin";

    document.querySelectorAll("[data-tab]").forEach(function (btn) {
      const isAct = btn.getAttribute("data-tab") === tab;
      btn.classList.toggle("is-active", isAct);
      if (btn.getAttribute("role") === "tab") btn.setAttribute("aria-selected", String(isAct));
    });

    Object.keys(TAB_TITLES).forEach(function (id) {
      const sec = document.getElementById("panel-" + id);
      if (sec) sec.hidden = id !== tab;
    });
  }

  function setTiffinSubtab(sub) {
    tiffinSubtab = sub;
    document.querySelectorAll("[data-tiffin-subtab]").forEach(function (b) {
      const act = b.getAttribute("data-tiffin-subtab") === sub;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-selected", String(act));
    });
    tiffinPlansView.hidden = sub !== "plans";
    tiffinPausesView.hidden = sub !== "pauses";
  }

  /* ------------------------------------------------------------------------
     1. OVERVIEW & BADGES
     ------------------------------------------------------------------------ */
  function renderOverview() {
    const today = getTodayIST();
    const newToday = allOrders.filter(function (o) {
      return o.order_status === "pending" && isoDateIST(o.created_at) === today;
    }).length;
    const inProgress = allOrders.filter(function (o) {
      return ["confirmed", "preparing", "out_for_delivery"].includes(o.order_status);
    }).length;
    const activePlans = allPlans.filter(function (p) {
      return p.status === "pending" || p.status === "active";
    }).length;
    const pendingPauses = allPlans.filter(function (p) {
      return p.pause_status === "requested";
    });
    const pendingOrders = allOrders.filter(function (o) {
      return o.order_status === "pending";
    });

    kpiNewToday.textContent = String(newToday);
    kpiInProgress.textContent = String(inProgress);
    kpiActivePlans.textContent = String(activePlans);
    kpiPendingPauses.textContent = String(pendingPauses.length);

    if (navBadgeOrders) navBadgeOrders.textContent = String(pendingOrders.length);
    if (navBadgePause) navBadgePause.textContent = String(pendingPauses.length);
    if (navBadgeMenu) navBadgeMenu.textContent = String(allDishes.length);
    if (navBadgeSlots) navBadgeSlots.textContent = todaySlotCount + "/4";
    if (pauseTabCountEl) pauseTabCountEl.textContent = String(pendingPauses.length);

    attentionListEl.innerHTML = "";
    if (pendingOrders.length === 0 && pendingPauses.length === 0) {
      renderEmpty(
        attentionListEl,
        "Nothing needs attention right now",
        "New orders and pending pause or skip requests will appear here automatically."
      );
      return;
    }

    pendingOrders.forEach(function (order) {
      const row = el("div", "adm-attention-item");
      const info = el("div", "adm-attention-item__info");
      info.appendChild(el("strong", "", "New order " + (order.order_code || "") + " · " + (order.customer_name || "Customer") + " (" + formatINR(order.total_amount) + ")"));
      info.appendChild(el("span", "", formatElapsed(order.created_at) + " · " + (order.delivery_address || "")));
      const openBtn = el("button", "order-btn order-btn--primary order-btn--sm", "Open");
      openBtn.type = "button";
      openBtn.addEventListener("click", function () {
        switchTab("orders");
        openOrderDrawer(order);
      });
      row.appendChild(info);
      row.appendChild(openBtn);
      attentionListEl.appendChild(row);
    });

    pendingPauses.forEach(function (plan) {
      const row = el("div", "adm-attention-item");
      const info = el("div", "adm-attention-item__info");
      info.appendChild(el("strong", "", "Pause request · " + (plan.plan_code || "") + " (" + (plan.customer_name || plan.customer_email || "Customer") + ")"));
      info.appendChild(el("span", "", formatDisplayDateIST(plan.pause_from) + " to " + formatDisplayDateIST(plan.pause_to) + " · 9:00 PM IST cutoff applies"));
      const openBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Review");
      openBtn.type = "button";
      openBtn.addEventListener("click", function () {
        switchTab("tiffin");
        setTiffinSubtab("pauses");
      });
      row.appendChild(info);
      row.appendChild(openBtn);
      attentionListEl.appendChild(row);
    });
  }

  /* ------------------------------------------------------------------------
     2. ORDERS KANBAN BOARD + SIDE DRAWER
     ------------------------------------------------------------------------ */
  async function updateOrderStatus(order, nextStatus, nextPayment) {
    const patch = { order_status: nextStatus };
    if (nextPayment) patch.payment_status = nextPayment;

    const { error } = await client.from("orders").update(patch).eq("id", order.id);
    if (error) {
      showToast((error && error.message) || "Could not update order.", true);
      return false;
    }
    order.order_status = nextStatus;
    if (nextPayment) order.payment_status = nextPayment;
    renderOverview();
    renderKanban();
    showToast((order.order_code || "Order") + " moved to " + statusLabel(nextStatus));
    return true;
  }

  function requestOrderMove(order, nextStatus) {
    if (nextStatus === order.order_status) return;
    if (nextStatus === "cancelled") {
      openConfirm(
        "Cancel " + (order.order_code || "this order") + "?",
        "This marks the customer's order as Cancelled on their My Orders page.",
        "Cancel Order",
        async function () {
          closeConfirm();
          const ok = await updateOrderStatus(order, "cancelled");
          if (ok && !drawerEl.hidden) openOrderDrawer(order);
        }
      );
      return;
    }
    updateOrderStatus(order, nextStatus);
  }

  function buildOrderCard(order, allowDrag) {
    const mins = getElapsedMinutes(order.created_at);
    const isOverdue = ["pending", "confirmed", "preparing"].includes(order.order_status) && mins >= 20;

    const card = el("article", "adm-order-card" + (isOverdue ? " is-overdue" : ""));
    card.setAttribute("tabindex", "0");
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", "Open order " + (order.order_code || ""));

    if (allowDrag) {
      card.draggable = true;
      card.addEventListener("dragstart", function (e) {
        draggedOrderId = order.id;
        card.classList.add("is-dragging");
        if (e.dataTransfer) e.dataTransfer.setData("text/plain", order.id);
      });
      card.addEventListener("dragend", function () {
        draggedOrderId = null;
        card.classList.remove("is-dragging");
        document.querySelectorAll(".adm-kanban-col.is-drag-over").forEach(function (c) {
          c.classList.remove("is-drag-over");
        });
      });
    }

    const top = el("div", "adm-order-card__top");
    top.appendChild(el("span", "adm-order-card__code", order.order_code || "Order"));
    const elapsedEl = el("span", "adm-elapsed", formatElapsed(order.created_at));
    elapsedEl.setAttribute("data-elapsed-ts", order.created_at);
    top.appendChild(elapsedEl);
    card.appendChild(top);

    card.appendChild(el("div", "adm-order-card__customer", (order.customer_name || "Customer") + " · " + formatTimeIST(order.created_at)));
    card.appendChild(el("div", "adm-order-card__meta", (order.customer_phone || "") + (order.delivery_address ? " · " + order.delivery_address : "")));

    const itemLines = Array.isArray(order.order_items) && order.order_items.length
      ? order.order_items.map(function (it) {
          const c = formatCustomisations(it.customisations);
          return it.quantity + "× " + it.dish_name + (c ? " (" + c + ")" : "");
        }).join(" · ")
      : "No line items";
    card.appendChild(el("div", "adm-order-card__items", itemLines));

    const foot = el("div", "adm-order-card__foot");
    foot.appendChild(el("span", "adm-order-card__total", formatINR(order.total_amount)));
    foot.appendChild(el("span", "adm-order-card__pay", "COD · " + (order.payment_status || "pending")));
    card.appendChild(foot);

    // Accessible / mobile "Move to" dropdown
    const moveSel = el("select", "adm-select adm-move-select");
    moveSel.setAttribute("aria-label", "Move order " + (order.order_code || "") + " to status");
    ALL_ORDER_STATUSES.forEach(function (st) {
      const opt = document.createElement("option");
      opt.value = st.status;
      opt.textContent = "Move to: " + st.label;
      if (st.status === order.order_status) opt.selected = true;
      moveSel.appendChild(opt);
    });
    moveSel.addEventListener("click", function (e) { e.stopPropagation(); });
    moveSel.addEventListener("change", function (e) {
      e.stopPropagation();
      const target = moveSel.value;
      moveSel.value = order.order_status;
      requestOrderMove(order, target);
    });
    card.appendChild(moveSel);

    card.addEventListener("click", function () { openOrderDrawer(order); });
    card.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openOrderDrawer(order);
      }
    });

    return card;
  }

  function renderKanban() {
    const filteredOrders = allOrders.filter(function (o) {
      const itemsText = Array.isArray(o.order_items) ? o.order_items.map(function (i) { return i.dish_name; }).join(" ") : "";
      return matchesSearch([o.order_code, o.customer_name, o.customer_email, o.customer_phone, o.delivery_address, itemsText]);
    });

    kanbanBoardEl.innerHTML = "";
    KANBAN_COLS.forEach(function (colDef) {
      const colOrders = filteredOrders.filter(function (o) { return o.order_status === colDef.status; });
      const col = el("div", "adm-kanban-col");
      col.setAttribute("data-col-status", colDef.status);

      const head = el("div", "adm-kanban-col__head");
      head.appendChild(el("h2", "adm-kanban-col__title", colDef.label));
      head.appendChild(el("span", "adm-kanban-col__count", String(colOrders.length)));
      col.appendChild(head);

      col.addEventListener("dragover", function (e) {
        e.preventDefault();
        col.classList.add("is-drag-over");
      });
      col.addEventListener("dragleave", function () {
        col.classList.remove("is-drag-over");
      });
      col.addEventListener("drop", function (e) {
        e.preventDefault();
        col.classList.remove("is-drag-over");
        const id = draggedOrderId || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
        const order = allOrders.find(function (o) { return o.id === id; });
        if (order) requestOrderMove(order, colDef.status);
      });

      if (colOrders.length === 0) {
        const emptyText = colDef.status === "pending"
          ? "No new orders right now. New orders will appear here."
          : "No orders in " + colDef.label + ".";
        col.appendChild(el("div", "adm-kanban-col__empty", emptyText));
      } else {
        colOrders.forEach(function (ord) {
          col.appendChild(buildOrderCard(ord, true));
        });
      }

      kanbanBoardEl.appendChild(col);
    });

    // Cancelled orders section
    const cancelled = filteredOrders.filter(function (o) { return o.order_status === "cancelled"; });
    toggleCancelledBtn.textContent = (showCancelled ? "Hide" : "Show") + " Cancelled (" + cancelled.length + ")";
    toggleCancelledBtn.setAttribute("aria-expanded", String(showCancelled));
    cancelledWrapEl.hidden = !showCancelled;
    cancelledListEl.innerHTML = "";
    if (showCancelled) {
      if (cancelled.length === 0) {
        renderEmpty(cancelledListEl, "No cancelled orders", "Cancelled orders will appear here.");
      } else {
        cancelled.forEach(function (ord) {
          cancelledListEl.appendChild(buildOrderCard(ord, false));
        });
      }
    }
  }

  function openOrderDrawer(order) {
    drawerTitle.textContent = (order.order_code || "Order") + " — " + (order.customer_name || "Customer");
    drawerSubtitle.textContent = "Placed " + formatDateTimeIST(order.created_at) + " (" + formatElapsed(order.created_at) + ")";
    drawerBody.innerHTML = "";

    // Customer & Delivery block
    const infoBox = el("div", "adm-card-surface");
    infoBox.appendChild(el("p", "adm-label", "Customer & Delivery"));
    infoBox.appendChild(el("p", "adm-section-sub", (order.customer_email || "") + " · " + (order.customer_phone || "")));
    infoBox.appendChild(el("p", "adm-section-sub", order.delivery_address || ""));
    if (order.notes) infoBox.appendChild(el("p", "adm-cutoff-note", "Note: " + order.notes));
    drawerBody.appendChild(infoBox);

    // Items block
    const itemsBox = el("div", "adm-card-surface");
    itemsBox.appendChild(el("p", "adm-label", "Items Ordered"));
    const list = el("ul", "adm-rules-list");
    (order.order_items || []).forEach(function (it) {
      const cust = formatCustomisations(it.customisations);
      list.appendChild(el("li", "", it.quantity + "× " + it.dish_name + (cust ? " (" + cust + ")" : "") + " — " + formatINR(it.line_total_price)));
    });
    itemsBox.appendChild(list);
    itemsBox.appendChild(el("p", "adm-section-sub",
      "Subtotal " + formatINR(order.subtotal) +
      " · Delivery " + formatINR(order.delivery_fee) +
      (order.tip_amount ? " · Tip " + formatINR(order.tip_amount) : "") +
      " · Total " + formatINR(order.total_amount)
    ));
    drawerBody.appendChild(itemsBox);

    // Status Timeline
    const tlBox = el("div", "adm-card-surface");
    tlBox.appendChild(el("p", "adm-label", "Status History"));
    const tl = el("ul", "adm-timeline");
    const orderIdx = KANBAN_COLS.findIndex(function (c) { return c.status === order.order_status; });
    if (order.order_status === "cancelled") {
      tl.appendChild(el("li", "is-done", "Order placed · " + formatTimeIST(order.created_at)));
      const liC = el("li", "is-done");
      liC.appendChild(el("span", "adm-timeline-dot"));
      liC.appendChild(document.createTextNode("Cancelled"));
      tl.appendChild(liC);
    } else {
      KANBAN_COLS.forEach(function (col, idx) {
        const li = el("li", idx <= orderIdx ? "is-done" : "");
        li.appendChild(el("span", "adm-timeline-dot"));
        li.appendChild(document.createTextNode(col.label + (idx === 0 ? " · " + formatTimeIST(order.created_at) : "")));
        tl.appendChild(li);
      });
    }
    tlBox.appendChild(tl);
    drawerBody.appendChild(tlBox);

    // Controls
    const ctrlBox = el("div", "adm-card-surface");
    ctrlBox.appendChild(el("label", "adm-label", "Update Order Status"));
    const statusSel = el("select", "adm-select");
    ALL_ORDER_STATUSES.forEach(function (st) {
      const opt = document.createElement("option");
      opt.value = st.status;
      opt.textContent = st.label;
      if (st.status === order.order_status) opt.selected = true;
      statusSel.appendChild(opt);
    });
    ctrlBox.appendChild(statusSel);

    const payLabel = el("label", "adm-label", "Payment Status (Cash on Delivery)");
    payLabel.style.marginTop = "0.75rem";
    ctrlBox.appendChild(payLabel);
    const paySel = el("select", "adm-select");
    PAYMENT_STATUSES.forEach(function (ps) {
      const opt = document.createElement("option");
      opt.value = ps.value;
      opt.textContent = ps.label;
      if (ps.value === order.payment_status) opt.selected = true;
      paySel.appendChild(opt);
    });
    ctrlBox.appendChild(paySel);

    const btns = el("div", "adm-btn-row");
    const saveBtn = el("button", "order-btn order-btn--primary order-btn--sm", "Save Changes");
    saveBtn.type = "button";
    saveBtn.addEventListener("click", async function () {
      const targetStatus = statusSel.value;
      if (targetStatus === "cancelled" && order.order_status !== "cancelled") {
        requestOrderMove(order, "cancelled");
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      const ok = await updateOrderStatus(order, targetStatus, paySel.value);
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Changes";
      if (ok) openOrderDrawer(order);
    });
    btns.appendChild(saveBtn);

    if (order.order_status !== "cancelled") {
      const cancelBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Cancel Order");
      cancelBtn.type = "button";
      cancelBtn.style.color = "var(--adm-error)";
      cancelBtn.addEventListener("click", function () { requestOrderMove(order, "cancelled"); });
      btns.appendChild(cancelBtn);
    }

    ctrlBox.appendChild(btns);
    drawerBody.appendChild(ctrlBox);

    drawerBackdrop.hidden = false;
    drawerEl.hidden = false;
    document.getElementById("drawer-close-btn").focus();
  }

  function closeOrderDrawer() {
    drawerBackdrop.hidden = true;
    drawerEl.hidden = true;
  }

  /* ------------------------------------------------------------------------
     3. TIFFIN PLANS & PAUSE/SKIP REQUESTS
     ------------------------------------------------------------------------ */
  function mapPlanFilterStatus(status) {
    if (status === "completed" || status === "cancelled") return "ended";
    return status;
  }

  function renderTiffinSection() {
    const filtered = allPlans.filter(function (p) {
      const bucket = mapPlanFilterStatus(p.status);
      if (planStatusFilter !== "all" && bucket !== planStatusFilter) return false;
      return matchesSearch([p.plan_code, p.customer_name, p.customer_email, p.delivery_address]);
    });

    tiffinTableBody.innerHTML = "";
    tiffinMobileList.innerHTML = "";

    if (filtered.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      renderEmpty(td, "No tiffin plans found", "Customer tiffin plans will appear here once subscribed.");
      tr.appendChild(td);
      tiffinTableBody.appendChild(tr);
      renderEmpty(tiffinMobileList, "No tiffin plans found", "Customer tiffin plans will appear here once subscribed.");
    } else {
      filtered.forEach(function (plan) {
        const slotsText = Array.isArray(plan.slots)
          ? plan.slots.map(function (s) { return s.title || s.slot; }).join(", ")
          : "—";
        const daysText = Array.isArray(plan.weekdays) && plan.weekdays.length
          ? DAY_ORDER.filter(function (d) { return plan.weekdays.includes(d); }).map(function (d) { return DAY_NAMES[d]; }).join(", ")
          : "—";
        const statusSel = el("select", "adm-select");
        statusSel.setAttribute("aria-label", "Status for plan " + (plan.plan_code || ""));
        PLAN_STATUSES.forEach(function (ps) {
          const opt = document.createElement("option");
          opt.value = ps.value;
          opt.textContent = ps.label;
          if (ps.value === plan.status) opt.selected = true;
          statusSel.appendChild(opt);
        });
        statusSel.addEventListener("change", async function () {
          const { error } = await client.from("tiffin_subscriptions").update({ status: statusSel.value }).eq("id", plan.id);
          if (error) {
            showToast((error && error.message) || "Failed to update plan.", true);
            statusSel.value = plan.status;
            return;
          }
          plan.status = statusSel.value;
          renderOverview();
          renderTiffinSection();
          showToast((plan.plan_code || "Plan") + " updated to " + statusSel.value);
        });

        // Desktop table row
        const tr = document.createElement("tr");
        const tdCust = document.createElement("td");
        tdCust.appendChild(el("strong", "", plan.customer_name || "Customer"));
        tdCust.appendChild(el("div", "adm-dish-card__meta", (plan.customer_email || "") + " · " + (plan.plan_code || "")));
        const tdPlan = document.createElement("td");
        tdPlan.appendChild(el("span", "", (plan.plan_type || "") + " · " + formatINR(plan.total_price)));
        const tdSlots = el("td", "", slotsText);
        const tdDates = document.createElement("td");
        tdDates.appendChild(el("div", "", "Start: " + formatDisplayDateIST(plan.start_date)));
        tdDates.appendChild(el("div", "adm-dish-card__meta", daysText + " (" + plan.scheduled_days + "d)"));
        const tdAddr = document.createElement("td", "", plan.delivery_address || "");
        const tdStatus = document.createElement("td");
        tdStatus.appendChild(el("span", "adm-status adm-status--" + mapPlanFilterStatus(plan.status), statusSel.options[statusSel.selectedIndex].textContent));
        tdStatus.appendChild(document.createElement("br"));
        statusSel.style.marginTop = "0.4rem";
        tdStatus.appendChild(statusSel);
        tr.appendChild(tdCust); tr.appendChild(tdPlan); tr.appendChild(tdSlots);
        tr.appendChild(tdDates); tr.appendChild(tdAddr); tr.appendChild(tdStatus);
        tiffinTableBody.appendChild(tr);

        // Mobile card
        const card = el("article", "adm-card-surface");
        card.appendChild(el("strong", "", (plan.plan_code || "") + " — " + (plan.customer_name || plan.customer_email || "Customer")));
        card.appendChild(el("p", "adm-section-sub", (plan.plan_type || "") + " · " + slotsText + " · " + formatINR(plan.total_price)));
        card.appendChild(el("p", "adm-section-sub", "Starts " + formatDisplayDateIST(plan.start_date) + " · " + daysText));
        card.appendChild(el("p", "adm-section-sub", plan.delivery_address || ""));
        tiffinMobileList.appendChild(card);
      });
    }

    // Pause / Skip Requests tab
    const pauses = allPlans.filter(function (p) { return p.pause_from && p.pause_to; });
    pauseRequestsList.innerHTML = "";
    if (pauses.length === 0) {
      renderEmpty(pauseRequestsList, "No pause or skip requests", "Customer requests made before 9:00 PM IST the day before delivery will appear here.");
      return;
    }

    pauses.forEach(function (plan) {
      const card = el("article", "adm-card-surface");
      const head = el("div", "adm-section-head");
      const left = el("div");
      left.appendChild(el("h3", "adm-section-title", (plan.customer_name || plan.customer_email || "Customer")));
      left.appendChild(el("p", "adm-section-sub", (plan.plan_code || "") + " · " + formatDisplayDateIST(plan.pause_from) + " to " + formatDisplayDateIST(plan.pause_to)));
      head.appendChild(left);
      head.appendChild(el("span", "adm-status adm-status--" + (plan.pause_status || "requested"), plan.pause_status || "requested"));
      card.appendChild(head);

      card.appendChild(el("p", "adm-cutoff-note", "Cutoff rule: Pause or skip requests must be submitted before 9:00 PM (IST) the day before delivery."));

      if (plan.pause_status === "requested") {
        const btns = el("div", "adm-btn-row");
        const approveBtn = el("button", "order-btn order-btn--primary order-btn--sm", "Approve");
        approveBtn.type = "button";
        const declineBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Decline");
        declineBtn.type = "button";

        approveBtn.addEventListener("click", function () { handlePauseDecision(plan, "approved"); });
        declineBtn.addEventListener("click", function () { handlePauseDecision(plan, "rejected"); });
        btns.appendChild(approveBtn);
        btns.appendChild(declineBtn);
        card.appendChild(btns);
      }

      pauseRequestsList.appendChild(card);
    });
  }

  async function handlePauseDecision(plan, decision) {
    const patch = { pause_status: decision };
    if (decision === "approved") patch.status = "paused";
    const { error } = await client.from("tiffin_subscriptions").update(patch).eq("id", plan.id);
    if (error) {
      showToast((error && error.message) || "Could not update pause request.", true);
      return;
    }
    plan.pause_status = decision;
    if (decision === "approved") plan.status = "paused";
    renderOverview();
    renderTiffinSection();
    showToast("Pause request " + decision + ".");
  }

  /* ------------------------------------------------------------------------
     4. MENU MANAGEMENT + MODAL + EXPORT dishes.js
     ------------------------------------------------------------------------ */
  function renderMenuDishes() {
    const filtered = allDishes.filter(function (d) {
      return matchesSearch([d.name, d.cuisine, d.meal_type, d.id]);
    });

    if (menuCountLabel) menuCountLabel.textContent = filtered.length + (filtered.length === 1 ? " dish" : " dishes");
    menuDishesGrid.innerHTML = "";

    if (filtered.length === 0) {
      renderEmpty(menuDishesGrid, "No dishes found", "Try clearing your search or click + Add Dish.");
      return;
    }

    filtered.forEach(function (dish) {
      const card = el("article", "adm-dish-card");

      const top = el("div", "adm-dish-card__top");
      top.appendChild(buildThumb(dish.name, dish.id));
      const info = el("div", "adm-dish-card__info");
      info.appendChild(el("div", "adm-dish-card__name", dish.name));
      info.appendChild(el("div", "adm-dish-card__meta", dish.cuisine + " · " + dish.meal_type));
      top.appendChild(info);
      top.appendChild(el("span", "adm-dish-card__price", formatINR(dish.price)));
      card.appendChild(top);

      const tags = el("div", "adm-dish-card__tags");
      tags.appendChild(el("span", "adm-status " + (dish.diet_type === "veg" ? "adm-status--available" : "adm-status--soldout"), dish.diet_type === "veg" ? "Pure Veg" : "Non-Veg"));
      tags.appendChild(el("span", "adm-status " + (dish.available ? "adm-status--available" : "adm-status--soldout"), dish.available ? "Available" : "Sold out"));
      if (dish.featured) tags.appendChild(el("span", "adm-status adm-status--confirmed", "Featured"));
      card.appendChild(tags);

      const foot = el("div", "adm-dish-card__foot");
      const toggleBtn = el("button", "order-btn order-btn--outline order-btn--sm", dish.available ? "Mark Sold out" : "Mark Available");
      toggleBtn.type = "button";
      toggleBtn.addEventListener("click", async function () {
        toggleBtn.disabled = true;
        const next = !dish.available;
        const { error } = await client.from("dishes").update({ available: next }).eq("id", dish.id);
        if (error) {
          showToast((error && error.message) || "Could not update availability.", true);
          toggleBtn.disabled = false;
          return;
        }
        dish.available = next;
        renderMenuDishes();
        showToast(dish.name + (next ? " is now Available" : " marked Sold out"));
      });

      const rightBtns = el("div", "adm-btn-row");
      rightBtns.style.marginTop = "0";
      const editBtn = el("button", "order-btn order-btn--primary order-btn--sm", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", function () { openDishModal(dish); });
      rightBtns.appendChild(editBtn);

      foot.appendChild(toggleBtn);
      foot.appendChild(rightBtns);
      card.appendChild(foot);
      menuDishesGrid.appendChild(card);
    });
  }

  function openDishModal(existing) {
    const isEdit = Boolean(existing);
    dishModalTitle.textContent = isEdit ? "Edit Dish" : "Add New Dish";
    dishModalBody.innerHTML = "";

    const form = document.createElement("form");
    form.setAttribute("novalidate", "");
    const grid = el("div", "adm-form-grid");

    function addField(labelText, node, full) {
      const wrap = el("div", full ? "adm-form-full" : "");
      wrap.appendChild(el("label", "adm-label", labelText));
      wrap.appendChild(node);
      grid.appendChild(wrap);
      return node;
    }

    const nameIn = addField("Name *", Object.assign(el("input", "adm-input"), { type: "text", value: isEdit ? existing.name : "" }));
    const idIn = addField("ID (slug)", Object.assign(el("input", "adm-input"), { type: "text", value: isEdit ? existing.id : "", disabled: isEdit, placeholder: "auto from name" }));
    const priceIn = addField("Price (₹) *", Object.assign(el("input", "adm-input"), { type: "number", min: "0", value: isEdit ? String(existing.price) : "100" }));
    const dietSel = addField("Diet", el("select", "adm-select"));
    [["veg", "Pure Veg"], ["nonveg", "Non-Veg"]].forEach(function (pair) {
      const o = new Option(pair[1], pair[0]);
      if ((isEdit ? existing.diet_type : "veg") === pair[0]) o.selected = true;
      dietSel.appendChild(o);
    });
    const cuisineSel = addField("Cuisine", el("select", "adm-select"));
    CUISINES.forEach(function (c) {
      const o = new Option(c, c);
      if ((isEdit ? existing.cuisine : CUISINES[0]) === c) o.selected = true;
      cuisineSel.appendChild(o);
    });
    const mealSel = addField("Meal Type", el("select", "adm-select"));
    MEAL_TYPES.forEach(function (m) {
      const o = new Option(m, m);
      if ((isEdit ? existing.meal_type : MEAL_TYPES[0]) === m) o.selected = true;
      mealSel.appendChild(o);
    });
    const descIn = addField("Description", Object.assign(el("textarea", "adm-textarea"), { value: isEdit ? (existing.description || "") : "" }), true);
    const imgQIn = addField("Image query", Object.assign(el("input", "adm-input"), { type: "text", value: isEdit ? (existing.image_query || "") : "" }));
    const delivIn = addField("Delivery time label", Object.assign(el("input", "adm-input"), { type: "text", value: isEdit ? (existing.delivery_time || "Within 1 hour") : "Within 1 hour" }));

    const catsWrap = el("div", "adm-form-full");
    catsWrap.appendChild(el("span", "adm-label", "Categories"));
    const catsRow = el("div", "adm-btn-row");
    catsRow.style.marginTop = "0.25rem";
    const existingCats = isEdit && Array.isArray(existing.categories) ? existing.categories : ["lunch"];
    const catChecks = CATEGORIES.map(function (c) {
      const lbl = el("label", "adm-check");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = c.id;
      cb.checked = existingCats.includes(c.id);
      lbl.appendChild(cb);
      lbl.appendChild(el("span", "", c.label));
      catsRow.appendChild(lbl);
      return cb;
    });
    catsWrap.appendChild(catsRow);
    grid.appendChild(catsWrap);

    const flagsWrap = el("div", "adm-form-full");
    const flagsRow = el("div", "adm-btn-row");
    flagsRow.style.marginTop = "0";
    const availCb = document.createElement("input"); availCb.type = "checkbox"; availCb.checked = isEdit ? Boolean(existing.available) : true;
    const availLbl = el("label", "adm-check"); availLbl.appendChild(availCb); availLbl.appendChild(el("span", "", "Available"));
    const featCb = document.createElement("input"); featCb.type = "checkbox"; featCb.checked = isEdit ? Boolean(existing.featured) : false;
    const featLbl = el("label", "adm-check"); featLbl.appendChild(featCb); featLbl.appendChild(el("span", "", "Featured"));
    flagsRow.appendChild(availLbl); flagsRow.appendChild(featLbl);
    flagsWrap.appendChild(flagsRow);
    grid.appendChild(flagsWrap);

    form.appendChild(grid);
    const errEl = el("p", "adm-error"); errEl.hidden = true; errEl.style.marginTop = "0.75rem";
    form.appendChild(errEl);

    const actions = el("div", "adm-btn-row");
    const saveBtn = el("button", "order-btn order-btn--primary order-btn--sm", isEdit ? "Save Dish" : "Create Dish");
    saveBtn.type = "submit";
    actions.appendChild(saveBtn);

    if (isEdit) {
      const delBtn = el("button", "order-btn order-btn--outline order-btn--sm", "Delete Dish");
      delBtn.type = "button";
      delBtn.style.color = "var(--adm-error)";
      delBtn.addEventListener("click", function () {
        openConfirm("Delete " + existing.name + "?", "This removes the dish from the live customer menu.", "Delete", async function () {
          closeConfirm();
          const { error } = await client.from("dishes").delete().eq("id", existing.id);
          if (error) { showToast(error.message || "Delete failed", true); return; }
          allDishes = allDishes.filter(function (d) { return d.id !== existing.id; });
          closeDishModal();
          renderOverview();
          renderMenuDishes();
          showToast("Deleted " + existing.name);
        });
      });
      actions.appendChild(delBtn);
    }

    form.appendChild(actions);

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      errEl.hidden = true;
      const nameVal = nameIn.value.trim();
      const slugVal = isEdit ? existing.id : (slugify(idIn.value) || slugify(nameVal));
      const priceVal = Math.round(Number(priceIn.value));
      const chosenCats = catChecks.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });

      if (!nameVal) { errEl.textContent = "Dish name is required."; errEl.hidden = false; return; }
      if (!slugVal) { errEl.textContent = "Enter a simple dish ID slug."; errEl.hidden = false; return; }
      if (isNaN(priceVal) || priceVal < 0) { errEl.textContent = "Enter a valid non-negative price."; errEl.hidden = false; return; }
      if (chosenCats.length === 0) { errEl.textContent = "Select at least one category."; errEl.hidden = false; return; }

      const payload = {
        id: slugVal, name: nameVal, description: descIn.value.trim(), price: priceVal,
        diet_type: dietSel.value, cuisine: cuisineSel.value, meal_type: mealSel.value,
        categories: chosenCats, available: availCb.checked, featured: featCb.checked,
        delivery_time: delivIn.value.trim() || "Within 1 hour",
        image_query: imgQIn.value.trim() || nameVal, is_sample_data: false
      };

      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      const res = isEdit
        ? await client.from("dishes").update(payload).eq("id", existing.id).select().single()
        : await client.from("dishes").insert(payload).select().single();
      if (res.error) {
        errEl.textContent = res.error.message || "Could not save dish.";
        errEl.hidden = false;
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? "Save Dish" : "Create Dish";
        return;
      }
      await loadAllData(false);
      closeDishModal();
      showToast(isEdit ? "Dish updated" : "Dish added");
    });

    dishModalBody.appendChild(form);
    dishModalBackdrop.hidden = false;
    nameIn.focus();
  }

  function closeDishModal() {
    dishModalBackdrop.hidden = true;
  }

  function exportDishesJs() {
    const exported = allDishes.map(function (d) {
      return {
        id: d.id, name: d.name, description: d.description || "", price: d.price,
        category: (d.categories && d.categories[0]) || "lunch",
        categories: d.categories || ["lunch"],
        type: d.diet_type, dietType: d.diet_type,
        cuisine: d.cuisine, mealType: d.meal_type,
        available: Boolean(d.available),
        deliveryTime: d.delivery_time || "Within 1 hour",
        featured: Boolean(d.featured),
        imageQuery: d.image_query || d.name
      };
    });
    const out = "/* Exported from Mom's Magic Admin (" + new Date().toISOString() + ") */\nconst DISHES = " + JSON.stringify(exported, null, 2) + ";\n";
    downloadFile("dishes.js", out);
  }

  /* ------------------------------------------------------------------------
     5. TODAY'S MENU (Add/Remove Items + Live Customer Preview + Export)
     ------------------------------------------------------------------------ */
  function renderTodaysMenuEditor(dateStr, rows) {
    currentMenuDate = dateStr;
    currentMenuRows = rows || [];
    const bySlot = {};
    currentMenuRows.forEach(function (r) { bySlot[r.slot] = r; });

    const pubCount = currentMenuRows.filter(function (r) { return r.active; }).length;
    dailyMenuHint.textContent = pubCount > 0
      ? pubCount + " active slot(s) published for " + formatDisplayDateIST(dateStr) + "."
      : "No slots published yet for " + formatDisplayDateIST(dateStr) + ". Edit any slot below and click Publish Slot.";

    todaysMenuSlotsEl.innerHTML = "";

    SLOT_ORDER.forEach(function (slotKey) {
      const def = SLOT_DEFAULTS[slotKey];
      const existing = bySlot[slotKey] || null;
      const itemsState = existing && Array.isArray(existing.items) && existing.items.length
        ? existing.items.map(function (i) { return { name: i.name || "", quantity: i.quantity || "" }; })
        : [{ name: "", quantity: "" }];

      const wrap = el("article", "adm-slot-editor");
      const formCol = el("div");
      const previewCol = el("div", "adm-preview-card");

      const head = el("div", "adm-section-head");
      head.appendChild(el("h2", "adm-section-title", def.title));
      head.appendChild(el("span", "adm-status " + (existing && existing.active ? "adm-status--available" : "adm-status--ended"), existing ? (existing.active ? "Published" : "Hidden") : "Not set"));
      formCol.appendChild(head);

      const grid = el("div", "adm-form-grid");
      const titleIn = Object.assign(el("input", "adm-input"), { type: "text", value: existing ? existing.title : def.title });
      const priceIn = Object.assign(el("input", "adm-input"), { type: "number", min: "0", value: String(existing ? existing.base_price : def.base_price) });
      const rotiIn = Object.assign(el("input", "adm-input"), { type: "number", min: "0", max: "6", value: String(existing ? existing.default_roti_count : def.default_roti_count) });
      const imgQIn = Object.assign(el("input", "adm-input"), { type: "text", value: existing ? (existing.image_query || def.image_query) : def.image_query });

      [["Title", titleIn], ["Base Price (₹)", priceIn], ["Default Rotis (0–6)", rotiIn], ["Image Query", imgQIn]].forEach(function (pair) {
        const w = el("div");
        w.appendChild(el("label", "adm-label", pair[0]));
        w.appendChild(pair[1]);
        grid.appendChild(w);
      });

      const itemsWrap = el("div", "adm-form-full");
      itemsWrap.appendChild(el("span", "adm-label", "Items List"));
      const itemsListEl = el("div", "adm-items-editor");
      itemsWrap.appendChild(itemsListEl);

      const addItemBtn = el("button", "order-btn order-btn--outline order-btn--sm", "+ Add Item");
      addItemBtn.type = "button";
      addItemBtn.style.marginTop = "0.45rem";
      itemsWrap.appendChild(addItemBtn);
      grid.appendChild(itemsWrap);

      const activeLbl = el("label", "adm-check adm-form-full");
      const activeCb = document.createElement("input");
      activeCb.type = "checkbox";
      activeCb.checked = existing ? Boolean(existing.active) : true;
      activeLbl.appendChild(activeCb);
      activeLbl.appendChild(el("span", "", "Visible on customer Daily Tiffin page"));
      grid.appendChild(activeLbl);

      formCol.appendChild(grid);

      const saveBtn = el("button", "order-btn order-btn--primary order-btn--sm", existing ? "Update Slot" : "Publish Slot");
      saveBtn.type = "button";
      saveBtn.style.marginTop = "0.9rem";
      formCol.appendChild(saveBtn);

      // Live Preview Card builder
      previewCol.appendChild(el("div", "adm-preview-card__label", "Customer Preview"));
      const pBody = el("div", "adm-preview-card__body");
      previewCol.appendChild(pBody);

      function updatePreview() {
        pBody.innerHTML = "";
        const pTop = el("div", "adm-preview-card__top");
        pTop.appendChild(buildThumb(titleIn.value || def.title, (existing && existing.image_key) || def.image_key));
        const pMeta = el("div");
        pMeta.appendChild(el("div", "adm-dish-card__meta", "Today's meal · Home chef partner"));
        pMeta.appendChild(el("div", "adm-preview-card__title", titleIn.value.trim() || def.title));
        pMeta.appendChild(el("div", "adm-preview-card__price", formatINR(priceIn.value || 0)));
        pTop.appendChild(pMeta);
        pBody.appendChild(pTop);

        const chips = el("ul", "adm-preview-chips");
        const validItems = itemsState.filter(function (i) { return i.name.trim(); });
        if (validItems.length === 0) {
          chips.appendChild(el("li", "", "Add items to preview"));
        } else {
          validItems.forEach(function (i) {
            chips.appendChild(el("li", "", i.name.trim() + (i.quantity.trim() ? " (" + i.quantity.trim() + ")" : "")));
          });
        }
        pBody.appendChild(chips);
      }

      function renderItemRows() {
        itemsListEl.innerHTML = "";
        itemsState.forEach(function (item, idx) {
          const r = el("div", "adm-item-row");
          const nIn = Object.assign(el("input", "adm-input"), { type: "text", placeholder: "Item name (e.g. Aloo Paratha)", value: item.name });
          const qIn = Object.assign(el("input", "adm-input"), { type: "text", placeholder: "Qty (e.g. 2 pcs)", value: item.quantity });
          const rmBtn = el("button", "adm-icon-btn", "×");
          rmBtn.type = "button";
          rmBtn.setAttribute("aria-label", "Remove item");
          nIn.addEventListener("input", function () { item.name = nIn.value; updatePreview(); });
          qIn.addEventListener("input", function () { item.quantity = qIn.value; updatePreview(); });
          rmBtn.addEventListener("click", function () {
            itemsState.splice(idx, 1);
            if (itemsState.length === 0) itemsState.push({ name: "", quantity: "" });
            renderItemRows();
            updatePreview();
          });
          r.appendChild(nIn); r.appendChild(qIn); r.appendChild(rmBtn);
          itemsListEl.appendChild(r);
        });
      }

      addItemBtn.addEventListener("click", function () {
        itemsState.push({ name: "", quantity: "" });
        renderItemRows();
      });

      [titleIn, priceIn, rotiIn, imgQIn].forEach(function (inp) {
        inp.addEventListener("input", updatePreview);
      });

      saveBtn.addEventListener("click", async function () {
        const cleanItems = itemsState
          .map(function (i) { return { name: i.name.trim(), quantity: i.quantity.trim() || "1 serving" }; })
          .filter(function (i) { return i.name.length > 0; });
        const payload = {
          menu_date: dateStr,
          slot: slotKey,
          title: titleIn.value.trim() || def.title,
          partner_label: (existing && existing.partner_label) || "Home chef partner",
          base_price: Math.max(0, Math.round(Number(priceIn.value) || 0)),
          default_roti_count: Math.min(6, Math.max(0, Math.round(Number(rotiIn.value) || 0))),
          items: cleanItems,
          delivery_slots: (existing && existing.delivery_slots) || [],
          image_key: (existing && existing.image_key) || def.image_key,
          image_query: imgQIn.value.trim() || def.image_query,
          active: activeCb.checked,
          is_sample_data: false
        };
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
        const { error } = await client.from("daily_tiffin_menus").upsert(payload, { onConflict: "menu_date,slot" });
        if (error) {
          showToast(error.message || "Could not save slot.", true);
          saveBtn.disabled = false;
          saveBtn.textContent = existing ? "Update Slot" : "Publish Slot";
          return;
        }
        await loadMenuForDate(dateStr);
        showToast(def.title + " saved for " + formatDisplayDateIST(dateStr));
      });

      renderItemRows();
      updatePreview();
      wrap.appendChild(formCol);
      wrap.appendChild(previewCol);
      todaysMenuSlotsEl.appendChild(wrap);
    });
  }

  async function loadMenuForDate(dateStr) {
    const { data, error } = await client.from("daily_tiffin_menus").select("*").eq("menu_date", dateStr);
    if (error) {
      showToast(error.message || "Could not load menu.", true);
      return;
    }
    if (dateStr === getTodayIST()) {
      todaySlotCount = (data || []).filter(function (r) { return r.active; }).length;
      renderOverview();
    }
    renderTodaysMenuEditor(dateStr, data || []);
  }

  function exportTodaysMenuJs() {
    const slotsObj = {};
    currentMenuRows.forEach(function (r) {
      slotsObj[r.slot] = {
        id: r.slot, title: r.title, basePrice: r.base_price,
        defaultRotiCount: r.default_roti_count,
        imageKey: r.image_key || r.slot,
        imageQuery: r.image_query || r.title,
        deliverySlots: r.delivery_slots || [],
        items: r.items || []
      };
    });
    const out = "/* Exported from Mom's Magic Admin (" + new Date().toISOString() + ") */\nconst TODAYS_MENU = " +
      JSON.stringify({ date: formatDisplayDateIST(currentMenuDate), partnerLabel: "Home chef partner", slots: slotsObj }, null, 2) + ";\n";
    downloadFile("todays-menu.js", out);
  }

  /* ------------------------------------------------------------------------
     6. SETTINGS
     ------------------------------------------------------------------------ */
  function renderSettings() {
    if (settingsEmailEl) settingsEmailEl.textContent = adminEmail || "—";
    if (!settingsRulesEl) return;
    settingsRulesEl.innerHTML = "";
    const rules = (typeof DELIVERY_RULES === "object" && DELIVERY_RULES) ? DELIVERY_RULES : {
      city: "Lucknow", freeAbove: 199, fee: 30, tiffinDeliveryIncluded: true, cancelWindowMinutes: 10, tiffinPauseCutoffHourIST: 21
    };
    [
      "Service area: " + rules.city + " only",
      "Individual delivery fee: ₹" + rules.fee + " below ₹" + rules.freeAbove + ", free at ₹" + rules.freeAbove + "+",
      "Daily Tiffin delivery: " + (rules.tiffinDeliveryIncluded ? "Included in plan price" : "Charged separately"),
      "Individual order cancel window: " + (rules.cancelWindowMinutes || 10) + " minutes",
      "Daily Tiffin pause/skip cutoff: Before 9:00 PM IST the day before delivery"
    ].forEach(function (line) {
      settingsRulesEl.appendChild(el("li", "", line));
    });
  }

  /* ------------------------------------------------------------------------
     DATA LOADING
     ------------------------------------------------------------------------ */
  async function loadAllData(showSkel) {
    const today = getTodayIST();
    if (istDateEl) istDateEl.textContent = formatDisplayDateIST(today) + " (IST)";
    if (menuDateInput && !menuDateInput.value) menuDateInput.value = today;
    const chosenDate = (menuDateInput && menuDateInput.value) || today;

    if (showSkel && skeletonEl) skeletonEl.hidden = false;
    refreshBtn.classList.add("is-spinning");
    refreshBtn.disabled = true;

    try {
      const [ordersRes, plansRes, dishesRes, todayRes] = await Promise.all([
        client.from("orders").select("*, order_items ( dish_name, quantity, customisations, unit_total_price, line_total_price )").order("created_at", { ascending: false }).limit(150),
        client.from("tiffin_subscriptions").select("*").order("created_at", { ascending: false }).limit(150),
        client.from("dishes").select("*").order("name", { ascending: true }),
        client.from("daily_tiffin_menus").select("*").eq("menu_date", today)
      ]);
      if (ordersRes.error) throw ordersRes.error;
      if (plansRes.error) throw plansRes.error;
      if (dishesRes.error) throw dishesRes.error;
      if (todayRes.error) throw todayRes.error;

      allOrders = ordersRes.data || [];
      allPlans = plansRes.data || [];
      allDishes = dishesRes.data || [];
      todaySlotCount = (todayRes.data || []).filter(function (r) { return r.active; }).length;

      renderOverview();
      renderKanban();
      renderTiffinSection();
      renderMenuDishes();
      renderSettings();
      if (chosenDate === today) {
        renderTodaysMenuEditor(today, todayRes.data || []);
      } else {
        await loadMenuForDate(chosenDate);
      }
    } catch (err) {
      showToast((err && err.message) || "Failed to load kitchen data.", true);
    } finally {
      if (skeletonEl) skeletonEl.hidden = true;
      refreshBtn.classList.remove("is-spinning");
      refreshBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     EVENTS
     ------------------------------------------------------------------------ */
  document.querySelectorAll("[data-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () { switchTab(btn.getAttribute("data-tab")); });
  });

  document.querySelectorAll("[data-jump]").forEach(function (node) {
    node.addEventListener("click", function () {
      const target = node.getAttribute("data-jump");
      if (target === "tiffin-pause") {
        switchTab("tiffin");
        setTiffinSubtab("pauses");
      } else {
        switchTab(target);
      }
    });
  });

  document.querySelectorAll("[data-tiffin-subtab]").forEach(function (btn) {
    btn.addEventListener("click", function () { setTiffinSubtab(btn.getAttribute("data-tiffin-subtab")); });
  });

  document.querySelectorAll("[data-plan-status]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      planStatusFilter = btn.getAttribute("data-plan-status");
      document.querySelectorAll("[data-plan-status]").forEach(function (o) {
        o.classList.toggle("is-active", o === btn);
      });
      renderTiffinSection();
    });
  });

  if (globalSearchEl) {
    globalSearchEl.addEventListener("input", function () {
      searchQuery = globalSearchEl.value;
      renderKanban();
      renderTiffinSection();
      renderMenuDishes();
    });
  }

  if (toggleCancelledBtn) {
    toggleCancelledBtn.addEventListener("click", function () {
      showCancelled = !showCancelled;
      renderKanban();
    });
  }

  if (refreshBtn) refreshBtn.addEventListener("click", function () { loadAllData(false); });
  document.getElementById("add-dish-btn").addEventListener("click", function () { openDishModal(null); });
  document.getElementById("export-dishes-btn").addEventListener("click", exportDishesJs);
  document.getElementById("settings-export-dishes").addEventListener("click", exportDishesJs);
  document.getElementById("export-todays-menu-btn").addEventListener("click", exportTodaysMenuJs);
  document.getElementById("settings-export-menu").addEventListener("click", exportTodaysMenuJs);

  document.getElementById("load-menu-date-btn").addEventListener("click", function () {
    if (menuDateInput.value) loadMenuForDate(menuDateInput.value);
  });

  document.getElementById("copy-latest-menu-btn").addEventListener("click", async function () {
    const targetDate = menuDateInput.value || getTodayIST();
    const { data: latestRow } = await client.from("daily_tiffin_menus").select("menu_date").order("menu_date", { ascending: false }).limit(1).maybeSingle();
    if (!latestRow) { showToast("No previous menu found.", true); return; }
    const { data: srcRows } = await client.from("daily_tiffin_menus").select("*").eq("menu_date", latestRow.menu_date);
    const copies = (srcRows || []).map(function (r) {
      return {
        menu_date: targetDate, slot: r.slot, title: r.title, partner_label: r.partner_label || "Home chef partner",
        base_price: r.base_price, default_roti_count: r.default_roti_count,
        items: r.items || [], delivery_slots: r.delivery_slots || [],
        image_key: r.image_key, image_query: r.image_query || "", active: true, is_sample_data: false
      };
    });
    const { error } = await client.from("daily_tiffin_menus").upsert(copies, { onConflict: "menu_date,slot" });
    if (error) { showToast(error.message || "Copy failed.", true); return; }
    await loadMenuForDate(targetDate);
    showToast("Copied " + copies.length + " slot(s) from " + latestRow.menu_date);
  });

  // Lock / Sign out
  ["sidebar-lock-btn", "settings-lock-btn"].forEach(function (id) {
    const b = document.getElementById(id);
    if (b) b.addEventListener("click", function () { if (typeof logout === "function") logout(); });
  });

  // Drawer, Modal & Confirm close handlers
  document.getElementById("drawer-close-btn").addEventListener("click", closeOrderDrawer);
  drawerBackdrop.addEventListener("click", closeOrderDrawer);
  document.getElementById("dish-modal-close").addEventListener("click", closeDishModal);
  dishModalBackdrop.addEventListener("click", function (e) { if (e.target === dishModalBackdrop) closeDishModal(); });
  confirmCancelBtn.addEventListener("click", closeConfirm);
  confirmBackdrop.addEventListener("click", function (e) { if (e.target === confirmBackdrop) closeConfirm(); });
  confirmOkBtn.addEventListener("click", function () { if (typeof confirmCallback === "function") confirmCallback(); });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!confirmBackdrop.hidden) closeConfirm();
    else if (!dishModalBackdrop.hidden) closeDishModal();
    else if (!drawerEl.hidden) closeOrderDrawer();
  });

  /* ------------------------------------------------------------------------
     BOOT (strict Supabase Auth + public.is_admin() gate)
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
        text: "Sign in with your Mom's Magic admin account to open the kitchen panel.",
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
        text: "Your account (" + session.user.email + ") does not have admin permission in Supabase. Admin rights are enforced by Row Level Security.",
        actions: [
          { label: "Back to Store", href: "order.html", className: "order-btn order-btn--primary order-btn--sm" },
          { label: "Sign Out", className: "order-btn order-btn--outline order-btn--sm", onClick: function () { if (typeof logout === "function") logout(); } }
        ]
      });
      return;
    }

    adminEmail = session.user.email || "";
    gateShell.hidden = true;
    appEl.hidden = false;
    if (emailEl) emailEl.textContent = adminEmail;
    if (avatarEl && typeof getInitials === "function") {
      avatarEl.textContent = getInitials(
        (session.user.user_metadata && (session.user.user_metadata.name || session.user.user_metadata.full_name)) || adminEmail || "A"
      );
    }

    await loadAllData(true);

    // Refresh live elapsed labels every 30s without re-fetching DB
    elapsedTimer = setInterval(function () {
      document.querySelectorAll("[data-elapsed-ts]").forEach(function (node) {
        const ts = node.getAttribute("data-elapsed-ts");
        node.textContent = formatElapsed(ts);
      });
    }, 30000);
  }

  boot();
})();
