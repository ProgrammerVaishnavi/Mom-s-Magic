/* ==========================================================================
   Mom's Magic — Ordering Page Logic (order.js)
   Plain vanilla JavaScript — no frameworks.
   Data stored in localStorage / Supabase:
     - "momsMagicCart" (cart items array in browser)
     - Addresses, orders & totals saved in Supabase via RLS + place_order RPC
   ========================================================================== */

(function () {
  "use strict";

  const CART_KEY = "momsMagicCart";
  const USER_KEY = "momsMagicUser";
  const ORDERS_KEY = "momsMagicOrders";
  const ADDRESSES_KEY = "momsMagicAddresses";

  /* ------------------------------------------------------------------------
     STATE
     ------------------------------------------------------------------------ */
  const filters = {
    search: "",
    category: "",
    vegOnly: false,
    nonVegOnly: false,
    availableOnly: false,
    budget: "",
    selectedCuisines: new Set(),
    selectedMealStyles: new Set()
  };

  let mealTypeDropdown = null;
  let menuDishes = [];
  let thaliOptions = typeof THALI_OPTIONS !== "undefined" ? THALI_OPTIONS : {
    rotis: { min: 0, max: 6, defaultQty: 2, pricePerExtra: 10 },
    rice: [],
    dal: { includedPrice: 0, types: [] },
    sabzi: [],
    salad: { price: 15 },
    curd: { price: 20 },
    addons: []
  };

  let cart = loadCart();
  let activeDish = null;
  let customState = null;
  let toastTimer = null;
  let tipAmount = 0;
  let drawerStep = "cart"; // "cart" | "address"
  let selectedAddressId = null;
  let editingAddressId = null;
  let selectedAddressLabel = "Home";
  let cachedAddresses = [];
  let isPlacingOrder = false;
  let isSavingAddress = false;
  let pendingIdempotencyKey = null;

  /* ------------------------------------------------------------------------
     DOM REFERENCES
     ------------------------------------------------------------------------ */
  const categoriesRow = document.getElementById("categories-row");
  const dishGrid = document.getElementById("dish-grid");
  const emptyState = document.getElementById("empty-state");
  const resultsCount = document.getElementById("results-count");
  const activeFilterLabel = document.getElementById("active-filter-label");

  const searchInput = document.getElementById("search-input");
  const locationInput = document.getElementById("location-input");
  const vegBtn = document.getElementById("filter-veg");
  const nonVegBtn = document.getElementById("filter-nonveg");
  const availableBtn = document.getElementById("filter-available");
  const budgetSelect = document.getElementById("filter-budget");
  const mealTypeBtn = document.getElementById("filter-meal-type-btn");
  const clearFiltersBtn = document.getElementById("clear-filters-btn");
  const emptyClearBtn = document.getElementById("empty-clear-btn");

  const menuToggle = document.getElementById("order-menu-toggle");
  const menuLinks = document.getElementById("order-menu-links");

  /* Modal elements */
  const customiseBackdrop = document.getElementById("customise-backdrop");
  const customiseTitle = document.getElementById("customise-title");
  const customiseCloseBtn = document.getElementById("customise-close-btn");
  const rotiDecBtn = document.getElementById("roti-dec");
  const rotiIncBtn = document.getElementById("roti-inc");
  const rotiCountEl = document.getElementById("roti-count");
  const rotiHintEl = document.getElementById("roti-hint");
  const riceOptionsEl = document.getElementById("rice-options");
  const dalToggleEl = document.getElementById("dal-toggle");
  const dalTypeOptionsEl = document.getElementById("dal-type-options");
  const sabziOptionsEl = document.getElementById("sabzi-options");
  const saladToggleEl = document.getElementById("salad-toggle");
  const curdToggleEl = document.getElementById("curd-toggle");
  const saladPriceHint = document.getElementById("salad-price-hint");
  const curdPriceHint = document.getElementById("curd-price-hint");
  const addonsOptionsEl = document.getElementById("addons-options");
  const customiseTotalEl = document.getElementById("customise-total");
  const customiseAddBtn = document.getElementById("customise-add-btn");

  /* Cart drawer elements */
  const orderGreetingEl = document.getElementById("order-greeting");
  const guestOrderNotice = document.getElementById("guest-order-notice");
  const myOrdersSection = document.getElementById("my-orders");
  const myOrdersEmpty = document.getElementById("my-orders-empty");
  const myOrdersList = document.getElementById("my-orders-list");
  const myOrdersSubtitle = document.getElementById("my-orders-subtitle");

  const cartOpenBtns = [
    document.getElementById("cart-open-btn"),
    document.getElementById("cart-open-btn-mobile")
  ].filter(Boolean);
  const cartCloseBtn = document.getElementById("cart-close-btn");
  const cartBackdrop = document.getElementById("cart-backdrop");
  const cartDrawer = document.getElementById("cart-drawer");
  const cartDrawerTitle = document.getElementById("cart-drawer-title");
  const cartItemsEl = document.getElementById("cart-items");
  const cartItemsCard = document.getElementById("cart-items-card");
  const cartShipmentCard = document.getElementById("cart-shipment");
  const cartShipmentCount = document.getElementById("cart-shipment-count");
  const cartBillCard = document.getElementById("cart-bill");
  const billItemsTotal = document.getElementById("bill-items-total");
  const billDeliveryLabel = document.getElementById("bill-delivery-label");
  const billDeliveryValue = document.getElementById("bill-delivery-value");
  const checkoutItemsTotal = document.getElementById("checkout-items-total");
  const checkoutDeliveryLabel = document.getElementById("checkout-delivery-label");
  const checkoutDeliveryValue = document.getElementById("checkout-delivery-value");
  const checkoutGrandTotal = document.getElementById("checkout-grand-total");
  const billTipRow = document.getElementById("bill-tip-row");
  const billTipValue = document.getElementById("bill-tip-value");
  const billGrandTotal = document.getElementById("bill-grand-total");
  const cartTipCard = document.getElementById("cart-tip-card");
  const tipPillsEl = document.getElementById("tip-pills");
  const tipCustomWrap = document.getElementById("tip-custom-wrap");
  const tipCustomInput = document.getElementById("tip-custom-input");
  const tipCustomApply = document.getElementById("tip-custom-apply");
  const cartPolicyCard = document.getElementById("cart-policy");
  const cartProceedText = document.getElementById("cart-proceed-text");
  const cartEmptyEl = document.getElementById("cart-empty");
  const cartFooterEl = document.getElementById("cart-footer");
  const cartSubtotalEl = document.getElementById("cart-subtotal");
  const cartCountBadges = document.querySelectorAll("[data-cart-count]");
  const checkoutToggleBtn = document.getElementById("checkout-toggle-btn");

  /* Select delivery address view elements (logged-in Step 2) */
  const addressViewEl = document.getElementById("address-view");
  const addAddressToggleBtn = document.getElementById("add-address-toggle-btn");
  const addressForm = document.getElementById("address-form");
  const addressFormTitle = document.getElementById("address-form-title");
  const addressLabelPills = document.getElementById("address-label-pills");
  const addrNameInput = document.getElementById("addr-name");
  const addrPhoneInput = document.getElementById("addr-phone");
  const addrTextInput = document.getElementById("addr-text");
  const addrNameError = document.getElementById("addr-name-error");
  const addrPhoneError = document.getElementById("addr-phone-error");
  const addrTextError = document.getElementById("addr-text-error");
  const addrCancelBtn = document.getElementById("addr-cancel-btn");
  const savedAddressesEmpty = document.getElementById("saved-addresses-empty");
  const savedAddressesList = document.getElementById("saved-addresses-list");
  const checkoutForm = document.getElementById("checkout-form");
  const checkoutName = document.getElementById("checkout-name");
  const checkoutEmail = document.getElementById("checkout-email");
  const checkoutPhone = document.getElementById("checkout-phone");
  const checkoutAddress = document.getElementById("checkout-address");
  const checkoutNameError = document.getElementById("checkout-name-error");
  const checkoutEmailError = document.getElementById("checkout-email-error");
  const checkoutPhoneError = document.getElementById("checkout-phone-error");
  const checkoutAddressError = document.getElementById("checkout-address-error");
  const orderConfirmation = document.getElementById("order-confirmation");
  const orderConfirmationText = document.getElementById("order-confirmation-text");

  const toastEl = document.getElementById("toast");

  /* ------------------------------------------------------------------------
     HELPERS
     ------------------------------------------------------------------------ */
  function formatINR(amount) {
    return "₹" + Number(amount).toFixed(0);
  }

  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }

  function loadUser() {
    if (typeof getCurrentUser === "function") {
      return getCurrentUser();
    }
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function formatOrderDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  function updateGreetingAndGuestUI(user) {
    if (orderGreetingEl) {
      if (user) {
        const first = typeof getFirstName === "function" ? getFirstName(user) : (user.name || "").split(/\s+/)[0];
        orderGreetingEl.textContent = "Hi, " + first + ". Here's what's cooking today.";
        orderGreetingEl.hidden = false;
      } else {
        orderGreetingEl.textContent = "";
        orderGreetingEl.hidden = true;
      }
    }

    if (guestOrderNotice) {
      guestOrderNotice.hidden = Boolean(user);
    }
  }

  function renderHistoryStateCard(opts) {
    if (!myOrdersEmpty) return;
    myOrdersEmpty.innerHTML = "";
    myOrdersEmpty.className = "order-hist-state";
    if (opts.variant) myOrdersEmpty.classList.add("order-hist-state--" + opts.variant);

    if (opts.icon === "bag") {
      const iconWrap = document.createElement("div");
      iconWrap.className = "order-hist-state__icon";
      iconWrap.setAttribute("aria-hidden", "true");
      iconWrap.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />' +
        '<path d="M3 6h18" />' +
        '<path d="M16 10a4 4 0 0 1-8 0" />' +
        "</svg>";
      myOrdersEmpty.appendChild(iconWrap);
    }

    const titleEl = document.createElement("p");
    titleEl.className = "order-hist-state__title";
    titleEl.textContent = opts.title || "";
    myOrdersEmpty.appendChild(titleEl);

    if (opts.message) {
      const msgEl = document.createElement("p");
      msgEl.className = "order-hist-state__text";
      msgEl.textContent = opts.message;
      myOrdersEmpty.appendChild(msgEl);
    }

    if (opts.actionLabel && opts.actionHref) {
      const a = document.createElement("a");
      a.className = "order-btn order-btn--primary order-btn--sm";
      a.href = opts.actionHref;
      a.textContent = opts.actionLabel;
      myOrdersEmpty.appendChild(a);
    } else if (opts.actionLabel && typeof opts.onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "order-btn order-btn--primary order-btn--sm";
      btn.textContent = opts.actionLabel;
      btn.addEventListener("click", opts.onAction);
      myOrdersEmpty.appendChild(btn);
    }

    myOrdersEmpty.hidden = false;
  }

  function resolveOrderItemImage(item) {
    if (!item) return "";
    const dishId = item.dish_id ? String(item.dish_id) : "";
    if (dishId && Array.isArray(menuDishes) && menuDishes.length > 0) {
      const match = menuDishes.find(function (d) { return d.id === dishId; });
      if (match && match.imagePath) return match.imagePath;
    }
    if (dishId && typeof IMAGES === "object" && IMAGES !== null && IMAGES[dishId]) {
      return IMAGES[dishId];
    }
    const nameKey = String(item.dish_name || "").toLowerCase().trim();
    if (nameKey && Array.isArray(menuDishes) && menuDishes.length > 0) {
      const byName = menuDishes.find(function (d) {
        return String(d.name || "").toLowerCase().trim() === nameKey;
      });
      if (byName && byName.imagePath) return byName.imagePath;
    }
    return "";
  }

  async function renderOrderHistory(user) {
    if (!myOrdersSection || !myOrdersEmpty || !myOrdersList) return;
    const isHashTarget = window.location.hash === "#my-orders";
    const refreshBtn = document.getElementById("my-orders-refresh-btn");

    if (!user && !isHashTarget) {
      myOrdersSection.hidden = true;
      return;
    }

    myOrdersSection.hidden = false;

    if (!user) {
      if (myOrdersSubtitle) myOrdersSubtitle.textContent = "Sign in to track your homemade orders";
      if (refreshBtn) refreshBtn.hidden = true;
      myOrdersList.hidden = true;
      renderHistoryStateCard({
        icon: "bag",
        title: "Log in to view your orders",
        message: "Sign in to see your order history, delivery details, and cancellation options.",
        actionLabel: "Login",
        actionHref: "login.html?next=order.html%23my-orders"
      });
      return;
    }

    if (myOrdersSubtitle) {
      const first = typeof getFirstName === "function" ? getFirstName(user) : "";
      myOrdersSubtitle.textContent = first
        ? "Recent orders for " + first
        : "Your recent homemade orders";
    }
    if (refreshBtn) {
      refreshBtn.hidden = false;
      refreshBtn.onclick = function () {
        renderOrderHistory(loadUser() || user);
      };
    }

    myOrdersList.hidden = true;
    myOrdersList.innerHTML = "";
    renderHistoryStateCard({
      variant: "loading",
      title: "Loading your orders...",
      message: "Fetching your latest order history securely."
    });

    let orders = [];
    try {
      if (typeof MomsMagicOrdersAPI === "undefined") {
        const err = new Error("Order service unavailable.");
        err.code = "CLIENT_UNAVAILABLE";
        throw err;
      }
      orders = await MomsMagicOrdersAPI.listMyOrders();
    } catch (err) {
      myOrdersList.hidden = true;
      if (err && err.code === "UNAUTHENTICATED") {
        renderHistoryStateCard({
          icon: "bag",
          title: "Session expired — please log in again",
          message: "Log in to securely access your order history.",
          actionLabel: "Login",
          actionHref: "login.html?next=order.html%23my-orders"
        });
      } else {
        renderHistoryStateCard({
          variant: "error",
          title: "Could not load your orders",
          message: "There was a problem reaching the server. Please try again.",
          actionLabel: "Retry",
          onAction: function () {
            renderOrderHistory(loadUser() || user);
          }
        });
      }
      return;
    }

    if (!Array.isArray(orders) || orders.length === 0) {
      myOrdersList.hidden = true;
      renderHistoryStateCard({
        icon: "bag",
        title: "No orders yet",
        message: "When you place an order, you'll be able to track its status and details right here.",
        actionLabel: "Explore Menu",
        actionHref: "explore.html"
      });
      return;
    }

    myOrdersEmpty.hidden = true;
    myOrdersList.hidden = false;

    orders.forEach(function (order) {
      const card = document.createElement("article");
      card.className = "order-hist-card";

      /* Header row: Order ID + Date | Status badge */
      const head = document.createElement("div");
      head.className = "order-hist-card__head";

      const idGroup = document.createElement("div");
      const codeEl = document.createElement("p");
      codeEl.className = "order-hist-card__code";
      codeEl.textContent = order.order_code || ("Order #" + String(order.id || "").slice(0, 8));
      const dateEl = document.createElement("p");
      dateEl.className = "order-hist-card__date";
      dateEl.textContent = formatOrderDate(order.created_at);
      idGroup.appendChild(codeEl);
      idGroup.appendChild(dateEl);

      const statusKey = String(order.order_status || "pending").toLowerCase();
      const statusBadge = document.createElement("span");
      statusBadge.className = "history-item__status history-item__status--" + statusKey;
      statusBadge.textContent =
        typeof MomsMagicOrdersAPI !== "undefined"
          ? MomsMagicOrdersAPI.formatStatusLabel(statusKey)
          : statusKey;

      head.appendChild(idGroup);
      head.appendChild(statusBadge);

      /* Ordered food items list with thumbnails */
      const itemsWrap = document.createElement("div");
      itemsWrap.className = "order-hist-items";
      const items = Array.isArray(order.order_items) ? order.order_items : [];
      items.forEach(function (it) {
        const row = document.createElement("div");
        row.className = "order-hist-item-row";

        const thumbWrap = document.createElement("span");
        thumbWrap.className = "order-hist-thumb";
        const imgSrc = resolveOrderItemImage(it);
        if (imgSrc) {
          const img = document.createElement("img");
          img.src = imgSrc;
          img.alt = it.dish_name || "Dish";
          img.loading = "lazy";
          img.addEventListener("error", function () {
            thumbWrap.innerHTML = "";
            thumbWrap.textContent = String(it.dish_name || "M").charAt(0).toUpperCase();
          });
          thumbWrap.appendChild(img);
        } else {
          thumbWrap.textContent = String(it.dish_name || "M").charAt(0).toUpperCase();
        }

        const label = document.createElement("span");
        label.className = "order-hist-item-row__name";
        label.textContent = (it.quantity || 1) + "× " + (it.dish_name || "Dish");

        const linePrice = document.createElement("span");
        linePrice.className = "order-hist-item-row__price";
        const amt = it.line_total_price !== undefined
          ? it.line_total_price
          : (it.unit_total_price || 0) * (it.quantity || 1);
        linePrice.textContent = amt > 0 ? formatINR(amt) : "";

        row.appendChild(thumbWrap);
        row.appendChild(label);
        if (linePrice.textContent) row.appendChild(linePrice);
        itemsWrap.appendChild(row);
      });

      /* Address & payment summary */
      const metaBlock = document.createElement("div");
      metaBlock.className = "order-hist-card__meta";

      if (order.delivery_address) {
        const addrEl = document.createElement("p");
        addrEl.className = "order-hist-card__addr";
        addrEl.textContent = "Delivery: " + order.delivery_address;
        metaBlock.appendChild(addrEl);
      }

      const totalsRow = document.createElement("div");
      totalsRow.className = "order-hist-card__totals";
      const payEl = document.createElement("span");
      payEl.className = "history-item__payment";
      payEl.textContent = "Cash on Delivery · " + (order.payment_status === "paid" ? "Paid" : "Pay on delivery");
      const totalEl = document.createElement("strong");
      totalEl.className = "history-item__total";
      totalEl.textContent = formatINR(order.total_amount || order.subtotal || 0);
      totalsRow.appendChild(payEl);
      totalsRow.appendChild(totalEl);
      metaBlock.appendChild(totalsRow);

      /* Expandable Details panel */
      const detailsPanel = document.createElement("div");
      detailsPanel.className = "order-hist-details";
      detailsPanel.hidden = true;
      const breakdownRows = [
        ["Items subtotal", formatINR(order.subtotal || 0)],
        ["Delivery fee", (order.delivery_fee || 0) === 0 ? "Free" : formatINR(order.delivery_fee)]
      ];
      if ((order.tip_amount || 0) > 0) {
        breakdownRows.push(["Tip", formatINR(order.tip_amount)]);
      }
      breakdownRows.push(["Total payable", formatINR(order.total_amount || order.subtotal || 0)]);
      breakdownRows.forEach(function (pair) {
        const r = document.createElement("div");
        r.className = "order-hist-details__row";
        const k = document.createElement("span");
        k.textContent = pair[0];
        const v = document.createElement("strong");
        v.textContent = pair[1];
        r.appendChild(k);
        r.appendChild(v);
        detailsPanel.appendChild(r);
      });

      /* Footer actions: View Details + Cancel Order when eligible */
      const actionsRow = document.createElement("div");
      actionsRow.className = "order-hist-card__actions";

      const detailsBtn = document.createElement("button");
      detailsBtn.type = "button";
      detailsBtn.className = "order-btn order-btn--soft order-btn--sm";
      detailsBtn.setAttribute("aria-expanded", "false");
      detailsBtn.textContent = "View Details";
      detailsBtn.addEventListener("click", function () {
        const isOpen = !detailsPanel.hidden;
        detailsPanel.hidden = isOpen;
        detailsBtn.setAttribute("aria-expanded", String(!isOpen));
        detailsBtn.textContent = isOpen ? "View Details" : "Hide Details";
      });
      actionsRow.appendChild(detailsBtn);

      const canUseCancelRule = typeof MomsMagicDelivery !== "undefined";
      const withinWindow = canUseCancelRule && MomsMagicDelivery.canCancelOrder(order.created_at);
      if (statusKey === "pending" || statusKey === "confirmed") {
        if (withinWindow) {
          const cancelBtn = document.createElement("button");
          cancelBtn.type = "button";
          cancelBtn.className = "order-btn order-btn--outline order-btn--sm order-hist-cancel-btn";
          cancelBtn.textContent = "Cancel Order";
          cancelBtn.addEventListener("click", async function () {
            cancelBtn.disabled = true;
            cancelBtn.textContent = "Cancelling...";
            try {
              await MomsMagicOrdersAPI.cancelOrder(order.id);
              showToast("Order cancelled.");
              renderOrderHistory(user);
            } catch (err) {
              showToast((err && err.message) || "Cancellation window closed.");
              renderOrderHistory(user);
            }
          });
          actionsRow.appendChild(cancelBtn);
        } else {
          const closedEl = document.createElement("span");
          closedEl.className = "history-item__payment";
          closedEl.textContent = "Cancellation window closed.";
          actionsRow.appendChild(closedEl);
        }
      }

      card.appendChild(head);
      card.appendChild(itemsWrap);
      card.appendChild(metaBlock);
      card.appendChild(detailsPanel);
      card.appendChild(actionsRow);
      myOrdersList.appendChild(card);
    });
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2400);
  }

  function getCategoryLabel(categoryId) {
    const found = CATEGORIES.find(function (cat) {
      return cat.id === categoryId;
    });
    return found ? found.label : categoryId;
  }

  /* ------------------------------------------------------------------------
     SECTION 2: CATEGORIES
     ------------------------------------------------------------------------ */
  function renderCategories() {
    categoriesRow.innerHTML = "";

    CATEGORIES.forEach(function (cat) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "category-card" + (filters.category === cat.id ? " is-active" : "");
      btn.setAttribute("role", "listitem");
      btn.setAttribute("data-category", cat.id);
      btn.setAttribute("aria-pressed", String(filters.category === cat.id));

      const circle = document.createElement("span");
      circle.className = "category-card__circle";

      const catQuery =
        cat.imageQuery ||
        (typeof IMAGE_QUERIES === "object" && IMAGE_QUERIES !== null ? IMAGE_QUERIES[cat.id] : "") ||
        cat.label;
      const localCatPath =
        typeof IMAGES === "object" && IMAGES !== null && IMAGES[cat.id] ? IMAGES[cat.id] : "";

      if (typeof applyPhotoWithFallback === "function") {
        applyPhotoWithFallback(circle, catQuery, localCatPath, cat.label, {
          variant: "circle",
          size: "medium"
        });
      } else {
        const img = document.createElement("img");
        img.alt = cat.label;
        img.loading = "lazy";
        img.style.objectFit = "cover";
        loadImage(img, cat.id, cat.label);
        circle.appendChild(img);
      }

      const label = document.createElement("span");
      label.className = "category-card__label";
      label.textContent = cat.label;

      btn.appendChild(circle);
      btn.appendChild(label);

      btn.addEventListener("click", function () {
        filters.category = filters.category === cat.id ? "" : cat.id;
        updateCategoryActiveStates();
        renderDishes();
        const menuSection = document.getElementById("menu");
        if (menuSection) {
          menuSection.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });

      categoriesRow.appendChild(btn);
    });
  }

  function updateCategoryActiveStates() {
    categoriesRow.querySelectorAll(".category-card").forEach(function (card) {
      const isMatch = card.getAttribute("data-category") === filters.category;
      card.classList.toggle("is-active", isMatch);
      card.setAttribute("aria-pressed", String(isMatch));
    });
  }

  /* ------------------------------------------------------------------------
     SECTION 3 & 4: FILTERS & DISH RENDERING
     ------------------------------------------------------------------------ */
  function setupNonVegToggleVisibility() {
    const hasNonVeg = menuDishes.some(function (dish) {
      return dish.type === "nonveg";
    });
    if (nonVegBtn) {
      nonVegBtn.hidden = !hasNonVeg;
    }
  }

  function matchesBudget(price, budgetValue) {
    if (!budgetValue) return true;
    if (budgetValue === "under-100") return price < 100;
    if (budgetValue === "100-200") return price >= 100 && price <= 200;
    if (budgetValue === "above-200") return price > 200;
    return true;
  }

  function getFilteredDishes() {
    const query = filters.search.trim().toLowerCase();

    return menuDishes.filter(function (dish) {
      if (filters.category) {
        const matchesCat = Array.isArray(dish.categories)
          ? dish.categories.includes(filters.category)
          : dish.category === filters.category;
        if (!matchesCat) return false;
      }
      if (filters.vegOnly && dish.type !== "veg") return false;
      if (filters.nonVegOnly && dish.type !== "nonveg") return false;
      if (filters.availableOnly && !dish.available) return false;
      if (!matchesBudget(dish.price, filters.budget)) return false;
      if (
        typeof MomsMagicMealFilter !== "undefined" &&
        !MomsMagicMealFilter.matchesMealTypeFilters(
          dish,
          filters.selectedCuisines,
          filters.selectedMealStyles
        )
      ) {
        return false;
      }

      if (query) {
        const haystack = (
          dish.name +
          " " +
          dish.description +
          " " +
          getCategoryLabel(dish.category) +
          " " +
          (dish.cuisine || "") +
          " " +
          dish.mealType
        ).toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }

  function updateFilterSummary(count) {
    resultsCount.textContent = "Showing " + count + (count === 1 ? " dish" : " dishes");

    const parts = [];
    if (filters.category) parts.push(getCategoryLabel(filters.category));
    if (filters.vegOnly) parts.push("Pure Veg");
    if (filters.nonVegOnly) parts.push("Non-Veg");
    if (filters.availableOnly) parts.push("Available now");
    if (filters.budget) parts.push(budgetSelect.options[budgetSelect.selectedIndex].text);
    filters.selectedCuisines.forEach(function (c) { parts.push(c); });
    filters.selectedMealStyles.forEach(function (m) { parts.push(m); });
    if (filters.search.trim()) parts.push('"' + filters.search.trim() + '"');

    activeFilterLabel.textContent = parts.length
      ? "Filtered by: " + parts.join(" · ")
      : "Showing all dishes";
  }

  function syncUrl() {
    if (typeof MomsMagicMealFilter !== "undefined") {
      MomsMagicMealFilter.writeFilterQuery(filters);
    }
  }

  function renderDishes() {
    syncUrl();
    const list = getFilteredDishes();
    dishGrid.innerHTML = "";
    updateFilterSummary(list.length);

    if (list.length === 0) {
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;

    list.forEach(function (dish) {
      const card = document.createElement("article");
      card.className = "dish-card";

      /* Media */
      const media = document.createElement("div");
      media.className = "dish-card__media";

      const badge = document.createElement("span");
      badge.className =
        "availability-badge " +
        (dish.available ? "availability-badge--in" : "availability-badge--out");
      badge.textContent = dish.available ? "Available" : "Sold out";
      media.appendChild(badge);

      const dishQuery = dish.imagePath
        ? ""
        : dish.imageQuery ||
          (typeof IMAGE_QUERIES === "object" && IMAGE_QUERIES !== null ? IMAGE_QUERIES[dish.id] : "") ||
          dish.name;
      const localDishPath =
        dish.imagePath ||
        (typeof IMAGES === "object" && IMAGES !== null && IMAGES[dish.id] ? IMAGES[dish.id] : "");

      if (typeof applyPhotoWithFallback === "function") {
        applyPhotoWithFallback(media, dishQuery, localDishPath, dish.name, {
          variant: "dish",
          size: "medium",
          insertBefore: badge
        });
      } else {
        const img = document.createElement("img");
        img.alt = dish.name;
        img.loading = "lazy";
        img.style.objectFit = "cover";
        loadImage(img, dish.id, dish.name);
        media.insertBefore(img, badge);
      }

      /* Body */
      const body = document.createElement("div");
      body.className = "dish-card__body";

      const meta = document.createElement("div");
      meta.className = "dish-card__meta";

      const dietLabel = document.createElement("span");
      dietLabel.className = "diet-label";
      const dot = document.createElement("span");
      dot.className =
        "diet-dot " + (dish.type === "nonveg" ? "diet-dot--nonveg" : "diet-dot--veg");
      const dietText = document.createElement("span");
      dietText.textContent = dish.type === "nonveg" ? "Non-Veg" : "Veg";
      dietLabel.appendChild(dot);
      dietLabel.appendChild(dietText);

      const delivery = document.createElement("span");
      delivery.className = "dish-card__delivery";
      delivery.textContent = dish.deliveryTime;

      meta.appendChild(dietLabel);
      meta.appendChild(delivery);

      const top = document.createElement("div");
      top.className = "dish-card__top";

      const title = document.createElement("h3");
      title.className = "dish-card__title";
      title.textContent = dish.name;

      const price = document.createElement("span");
      price.className = "dish-card__price";
      price.textContent = formatINR(dish.price);

      top.appendChild(title);
      top.appendChild(price);

      const desc = document.createElement("p");
      desc.className = "dish-card__desc";
      desc.textContent = dish.description;

      /* Actions */
      const actions = document.createElement("div");
      actions.className = "dish-card__actions";

      const customiseBtn = document.createElement("button");
      customiseBtn.type = "button";
      customiseBtn.className = "order-btn order-btn--soft order-btn--sm";
      customiseBtn.textContent = "Customise";
      customiseBtn.addEventListener("click", function () {
        openCustomiseModal(dish);
      });

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "order-btn order-btn--primary order-btn--sm";
      addBtn.textContent = dish.available ? "Add to Cart" : "Sold out";
      addBtn.disabled = !dish.available;
      addBtn.addEventListener("click", function () {
        addToCart({
          key: dish.id,
          dishId: dish.id,
          name: dish.name,
          unitPrice: dish.price,
          image: dish.imagePath || (typeof IMAGES === "object" && IMAGES !== null && IMAGES[dish.id] ? IMAGES[dish.id] : ""),
          summary: ""
        });
        showToast(dish.name + " added to cart");
      });

      actions.appendChild(customiseBtn);
      actions.appendChild(addBtn);

      body.appendChild(meta);
      body.appendChild(top);
      body.appendChild(desc);
      body.appendChild(actions);

      card.appendChild(media);
      card.appendChild(body);
      dishGrid.appendChild(card);
    });
  }

  function clearAllFilters() {
    filters.search = "";
    filters.category = "";
    filters.vegOnly = false;
    filters.nonVegOnly = false;
    filters.availableOnly = false;
    filters.budget = "";
    filters.selectedCuisines.clear();
    filters.selectedMealStyles.clear();

    searchInput.value = "";
    vegBtn.setAttribute("aria-pressed", "false");
    if (nonVegBtn) nonVegBtn.setAttribute("aria-pressed", "false");
    availableBtn.setAttribute("aria-pressed", "false");
    budgetSelect.value = "";
    if (mealTypeDropdown) {
      mealTypeDropdown.syncCheckboxes();
      mealTypeDropdown.close();
    }

    updateCategoryActiveStates();
    renderDishes();
  }

  /* ------------------------------------------------------------------------
     SECTION 6: CUSTOMISE YOUR THALI MODAL
     ------------------------------------------------------------------------ */
  function openCustomiseModal(dish) {
    activeDish = dish;
    customState = {
      rotis: thaliOptions.rotis.defaultQty,
      riceId: thaliOptions.rice[0].id,
      dalIncluded: true,
      dalTypeId: thaliOptions.dal.types[0].id,
      sabziId: thaliOptions.sabzi[0].id,
      salad: false,
      curd: false,
      addonIds: []
    };

    customiseTitle.textContent = dish.name;
    rotiHintEl.textContent =
      "Default " +
      thaliOptions.rotis.defaultQty +
      " included (+" +
      formatINR(thaliOptions.rotis.pricePerExtra) +
      " each extra)";
    saladPriceHint.textContent = "+" + formatINR(thaliOptions.salad.price);
    curdPriceHint.textContent = "+" + formatINR(thaliOptions.curd.price);

    customiseAddBtn.disabled = !dish.available;
    customiseAddBtn.textContent = dish.available ? "Add to Cart" : "Sold out";

    renderCustomiseOptions();
    updateCustomisePrice();

    customiseBackdrop.hidden = false;
    document.body.style.overflow = "hidden";
    customiseCloseBtn.focus();
  }

  function closeCustomiseModal() {
    customiseBackdrop.hidden = true;
    activeDish = null;
    customState = null;
    if (!cartDrawer.classList.contains("is-open")) {
      document.body.style.overflow = "";
    }
  }

  function renderCustomiseOptions() {
    /* Rotis */
    rotiCountEl.textContent = String(customState.rotis);
    rotiDecBtn.disabled = customState.rotis <= thaliOptions.rotis.min;
    rotiIncBtn.disabled = customState.rotis >= thaliOptions.rotis.max;

    /* Rice pills */
    riceOptionsEl.innerHTML = "";
    thaliOptions.rice.forEach(function (opt) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill-btn" + (customState.riceId === opt.id ? " is-selected" : "");
      btn.textContent = opt.price > 0 ? opt.label + " (+" + formatINR(opt.price) + ")" : opt.label;
      btn.addEventListener("click", function () {
        customState.riceId = opt.id;
        renderCustomiseOptions();
        updateCustomisePrice();
      });
      riceOptionsEl.appendChild(btn);
    });

    /* Dal Yes/No toggle */
    dalToggleEl.querySelectorAll("[data-dal-include]").forEach(function (btn) {
      const isYes = btn.getAttribute("data-dal-include") === "yes";
      btn.classList.toggle("is-selected", customState.dalIncluded === isYes);
    });

    /* Dal type options */
    dalTypeOptionsEl.innerHTML = "";
    dalTypeOptionsEl.hidden = !customState.dalIncluded;
    if (customState.dalIncluded) {
      thaliOptions.dal.types.forEach(function (opt) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pill-btn" + (customState.dalTypeId === opt.id ? " is-selected" : "");
        btn.textContent =
          opt.price > 0 ? opt.label + " (+" + formatINR(opt.price) + ")" : opt.label;
        btn.addEventListener("click", function () {
          customState.dalTypeId = opt.id;
          renderCustomiseOptions();
          updateCustomisePrice();
        });
        dalTypeOptionsEl.appendChild(btn);
      });
    }

    /* Sabzi radio list */
    sabziOptionsEl.innerHTML = "";
    thaliOptions.sabzi.forEach(function (opt) {
      const label = document.createElement("label");
      label.className = "option-row";

      const left = document.createElement("span");
      left.className = "option-row__left";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "sabzi-choice";
      radio.value = opt.id;
      radio.checked = customState.sabziId === opt.id;
      radio.addEventListener("change", function () {
        customState.sabziId = opt.id;
        updateCustomisePrice();
      });
      const text = document.createElement("span");
      text.textContent = opt.label;
      left.appendChild(radio);
      left.appendChild(text);

      const price = document.createElement("span");
      price.className = "option-row__price";
      price.textContent = opt.price > 0 ? "+" + formatINR(opt.price) : "Included";

      label.appendChild(left);
      label.appendChild(price);
      sabziOptionsEl.appendChild(label);
    });

    /* Salad & Curd toggles */
    saladToggleEl.querySelectorAll("[data-salad]").forEach(function (btn) {
      const isYes = btn.getAttribute("data-salad") === "yes";
      btn.classList.toggle("is-selected", customState.salad === isYes);
    });

    curdToggleEl.querySelectorAll("[data-curd]").forEach(function (btn) {
      const isYes = btn.getAttribute("data-curd") === "yes";
      btn.classList.toggle("is-selected", customState.curd === isYes);
    });

    /* Add-ons checkboxes */
    addonsOptionsEl.innerHTML = "";
    thaliOptions.addons.forEach(function (addon) {
      const label = document.createElement("label");
      label.className = "option-row";

      const left = document.createElement("span");
      left.className = "option-row__left";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = addon.id;
      checkbox.checked = customState.addonIds.includes(addon.id);
      checkbox.addEventListener("change", function () {
        if (checkbox.checked) {
          if (!customState.addonIds.includes(addon.id)) customState.addonIds.push(addon.id);
        } else {
          customState.addonIds = customState.addonIds.filter(function (id) {
            return id !== addon.id;
          });
        }
        updateCustomisePrice();
      });
      const text = document.createElement("span");
      text.textContent = addon.label;
      left.appendChild(checkbox);
      left.appendChild(text);

      const price = document.createElement("span");
      price.className = "option-row__price";
      price.textContent = "+" + formatINR(addon.price);

      label.appendChild(left);
      label.appendChild(price);
      addonsOptionsEl.appendChild(label);
    });
  }

  function calculateCustomTotal() {
    if (!activeDish || !customState) return 0;

    let total = activeDish.price;

    const extraRotis = Math.max(0, customState.rotis - thaliOptions.rotis.defaultQty);
    total += extraRotis * thaliOptions.rotis.pricePerExtra;

    const riceOpt = thaliOptions.rice.find(function (r) {
      return r.id === customState.riceId;
    });
    if (riceOpt) total += riceOpt.price;

    if (customState.dalIncluded) {
      total += thaliOptions.dal.includedPrice;
      const dalType = thaliOptions.dal.types.find(function (d) {
        return d.id === customState.dalTypeId;
      });
      if (dalType) total += dalType.price;
    }

    const sabziOpt = thaliOptions.sabzi.find(function (s) {
      return s.id === customState.sabziId;
    });
    if (sabziOpt) total += sabziOpt.price;

    if (customState.salad) total += thaliOptions.salad.price;
    if (customState.curd) total += thaliOptions.curd.price;

    customState.addonIds.forEach(function (id) {
      const addon = thaliOptions.addons.find(function (a) {
        return a.id === id;
      });
      if (addon) total += addon.price;
    });

    return total;
  }

  function buildCustomSummary() {
    const parts = [];
    parts.push("Rotis: " + customState.rotis);

    const riceOpt = thaliOptions.rice.find(function (r) {
      return r.id === customState.riceId;
    });
    if (riceOpt) parts.push("Rice: " + riceOpt.label);

    if (customState.dalIncluded) {
      const dalType = thaliOptions.dal.types.find(function (d) {
        return d.id === customState.dalTypeId;
      });
      parts.push("Dal: " + (dalType ? dalType.label : "Yes"));
    } else {
      parts.push("Dal: No");
    }

    const sabziOpt = thaliOptions.sabzi.find(function (s) {
      return s.id === customState.sabziId;
    });
    if (sabziOpt) parts.push("Sabzi: " + sabziOpt.label);

    if (customState.salad) parts.push("Salad");
    if (customState.curd) parts.push("Curd");

    if (customState.addonIds.length) {
      const addonNames = customState.addonIds
        .map(function (id) {
          const addon = thaliOptions.addons.find(function (a) {
            return a.id === id;
          });
          return addon ? addon.label : "";
        })
        .filter(Boolean);
      if (addonNames.length) parts.push("Extras: " + addonNames.join(", "));
    }

    return parts.join(" · ");
  }

  function updateCustomisePrice() {
    customiseTotalEl.textContent = formatINR(calculateCustomTotal());
  }

  /* ------------------------------------------------------------------------
     CART DRAWER & CHECKOUT
     ------------------------------------------------------------------------ */
  function resolveCartThumbPath(item) {
    if (!item) return "";
    if (Array.isArray(menuDishes) && menuDishes.length > 0 && item.dishId) {
      const matchedDish = menuDishes.find(function (d) { return d.id === item.dishId; });
      if (matchedDish && matchedDish.imagePath) return matchedDish.imagePath;
    }
    if (item.image && typeof item.image === "string") return item.image;
    if (item.dishId && typeof IMAGES === "object" && IMAGES !== null && IMAGES[item.dishId]) {
      return IMAGES[item.dishId];
    }
    const cleanName = String(item.name || "").replace(/\s*\(Custom\)\s*$/i, "").toLowerCase().trim();
    if (cleanName && Array.isArray(menuDishes) && menuDishes.length > 0) {
      const byName = menuDishes.find(function (d) {
        return String(d.name || "").toLowerCase().trim() === cleanName;
      });
      if (byName && byName.imagePath) return byName.imagePath;
    }
    return "";
  }

  function addToCart(entry) {
    const existing = cart.find(function (item) {
      return item.key === entry.key;
    });
    const resolvedImage = entry.image || resolveCartThumbPath(entry);

    if (existing) {
      existing.qty += 1;
      if (!existing.image && resolvedImage) existing.image = resolvedImage;
    } else {
      cart.push({
        key: entry.key,
        dishId: entry.dishId,
        name: entry.name,
        unitPrice: entry.unitPrice,
        image: resolvedImage || "",
        summary: entry.summary || "",
        customisations: entry.customisations || {},
        qty: 1
      });
    }

    pendingIdempotencyKey = null;
    saveCart();
    renderCart();
  }

  function updateCartQty(key, delta) {
    const item = cart.find(function (entry) {
      return entry.key === key;
    });
    if (!item) return;

    item.qty += delta;
    if (item.qty <= 0) {
      cart = cart.filter(function (entry) {
        return entry.key !== key;
      });
    }

    saveCart();
    renderCart();
  }

  function removeFromCart(key) {
    cart = cart.filter(function (entry) {
      return entry.key !== key;
    });
    saveCart();
    renderCart();
  }

  function getAddressMap() {
    try {
      const raw = localStorage.getItem(ADDRESSES_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function getUserAddresses() {
    return cachedAddresses.slice();
  }

  function saveUserAddresses(_email, list) {
    cachedAddresses = Array.isArray(list) ? list.slice() : [];
  }

  async function refreshAddressesFromDatabase() {
    const user = loadUser();
    if (!user || typeof MomsMagicOrdersAPI === "undefined") {
      cachedAddresses = [];
      return [];
    }
    try {
      cachedAddresses = await MomsMagicOrdersAPI.listAddresses();
    } catch {
      cachedAddresses = [];
      if (savedAddressesEmpty) {
        savedAddressesEmpty.textContent = "Could not load saved addresses. Please add one above.";
        savedAddressesEmpty.hidden = false;
      }
    }
    renderSavedAddresses();
    updateProceedBar();
    return cachedAddresses;
  }

  function getCartTotals() {
    const subtotal = cart.reduce(function (sum, item) {
      return sum + item.unitPrice * item.qty;
    }, 0);
    const deliveryFee =
      typeof MomsMagicDelivery !== "undefined"
        ? MomsMagicDelivery.getDeliveryFee(subtotal)
        : 0;
    const activeTip = loadUser() ? Math.max(0, Number(tipAmount) || 0) : 0;
    return {
      subtotal: subtotal,
      deliveryFee: deliveryFee,
      tip: activeTip,
      grandTotal: subtotal + deliveryFee + activeTip
    };
  }

  function setDrawerStep(step) {
    drawerStep = step === "address" ? "address" : "cart";
    renderCart();
  }

  function syncTipPills() {
    if (!tipPillsEl) return;
    const presetMatched = tipAmount === 20 || tipAmount === 30 || tipAmount === 50;
    const customVisible = tipCustomWrap && !tipCustomWrap.hidden;
    tipPillsEl.querySelectorAll("[data-tip]").forEach(function (btn) {
      const val = btn.getAttribute("data-tip");
      let active = false;
      if (val === "custom") {
        active = customVisible || (tipAmount > 0 && !presetMatched);
      } else {
        active = Number(val) === tipAmount;
      }
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function syncAddressLabelPills() {
    if (!addressLabelPills) return;
    addressLabelPills.querySelectorAll("[data-addr-label]").forEach(function (btn) {
      btn.classList.toggle("is-selected", btn.getAttribute("data-addr-label") === selectedAddressLabel);
    });
  }

  function openAddressForm(addressToEdit) {
    if (typeof MomsMagicAddressManager !== "undefined") {
      MomsMagicAddressManager.openEditor({
        address: addressToEdit || null,
        onSaved: function (saved) {
          if (!saved || !saved.id) return;
          const idx = cachedAddresses.findIndex(function (a) { return a.id === saved.id; });
          if (idx >= 0) cachedAddresses[idx] = saved;
          else cachedAddresses.unshift(saved);
          selectedAddressId = saved.id;
          renderSavedAddresses();
          updateProceedBar();
          showToast(addressToEdit ? "Address updated" : "Address saved");
        }
      });
      return;
    }
    if (!addressForm) return;
    const user = loadUser();
    if (addrNameError) addrNameError.textContent = "";
    if (addrPhoneError) addrPhoneError.textContent = "";
    if (addrTextError) addrTextError.textContent = "";

    if (addressToEdit) {
      editingAddressId = addressToEdit.id;
      selectedAddressLabel = addressToEdit.label || "Home";
      if (addressFormTitle) addressFormTitle.textContent = "Edit delivery address";
      if (addrNameInput) addrNameInput.value = addressToEdit.name || "";
      if (addrPhoneInput) addrPhoneInput.value = addressToEdit.phone || "";
      if (addrTextInput) addrTextInput.value = addressToEdit.address || "";
    } else {
      editingAddressId = null;
      selectedAddressLabel = "Home";
      if (addressFormTitle) addressFormTitle.textContent = "New delivery address";
      if (addrNameInput) addrNameInput.value = user && user.name ? user.name : "";
      const phonePrefill =
        user && user.provider === "phone" && user.email
          ? user.email.split("@")[0].replace(/\D/g, "")
          : "";
      if (addrPhoneInput) addrPhoneInput.value = phonePrefill;
      if (addrTextInput) addrTextInput.value = "";
    }

    syncAddressLabelPills();
    addressForm.hidden = false;
    if (addAddressToggleBtn) addAddressToggleBtn.setAttribute("aria-expanded", "true");
    if (addrTextInput) addrTextInput.focus();
  }

  function closeAddressForm() {
    if (!addressForm) return;
    addressForm.hidden = true;
    editingAddressId = null;
    if (addAddressToggleBtn) addAddressToggleBtn.setAttribute("aria-expanded", "false");
  }

  function renderSavedAddresses() {
    if (!savedAddressesList || !savedAddressesEmpty) return;
    const user = loadUser();
    const list = user && user.email ? getUserAddresses(user.email) : [];

    if (typeof MomsMagicAddressManager !== "undefined") {
      savedAddressesEmpty.hidden = true;
      if (addAddressToggleBtn) addAddressToggleBtn.hidden = true;
      if (list.length === 0) {
        selectedAddressId = null;
      } else if (!selectedAddressId || !list.some(function (a) { return a.id === selectedAddressId; })) {
        selectedAddressId = list[0].id;
      }
      MomsMagicAddressManager.renderSavedAddressesPanel(savedAddressesList, {
        addresses: list,
        selectedId: selectedAddressId,
        onSelect: function (addr) {
          selectedAddressId = addr.id;
          renderSavedAddresses();
          updateProceedBar();
        },
        onAdd: function () {
          openAddressForm(null);
        },
        onEdit: function (addr) {
          openAddressForm(addr);
        },
        onDelete: async function (addr) {
          try {
            await MomsMagicOrdersAPI.deleteAddress(addr.id);
            cachedAddresses = cachedAddresses.filter(function (a) { return a.id !== addr.id; });
            if (selectedAddressId === addr.id) selectedAddressId = null;
            renderSavedAddresses();
            updateProceedBar();
            showToast("Address deleted");
          } catch (err) {
            showToast((err && err.message) || "Could not delete address");
          }
        }
      });
      return;
    }

    savedAddressesList.innerHTML = "";
    if (list.length === 0) {
      selectedAddressId = null;
      savedAddressesEmpty.hidden = false;
      return;
    }

    if (!selectedAddressId || !list.some(function (a) { return a.id === selectedAddressId; })) {
      selectedAddressId = list[0].id;
    }
    savedAddressesEmpty.hidden = true;

    list.forEach(function (addr) {
      const card = document.createElement("div");
      card.className = "saved-addr-card" + (addr.id === selectedAddressId ? " is-selected" : "");
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");

      const iconWrap = document.createElement("span");
      iconWrap.className = "saved-addr-card__icon";
      iconWrap.setAttribute("aria-hidden", "true");
      iconWrap.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />' +
        '<path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />' +
        "</svg>";

      const body = document.createElement("div");
      body.className = "saved-addr-card__body";

      const labelEl = document.createElement("div");
      labelEl.className = "saved-addr-card__label";
      labelEl.textContent = addr.label || "Home";

      const textEl = document.createElement("p");
      textEl.className = "saved-addr-card__text";
      textEl.textContent =
        addr.address + (addr.name ? " · " + addr.name : "") + (addr.phone ? " · " + addr.phone : "");

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "saved-addr-card__edit";
      editBtn.setAttribute("aria-label", "Edit " + (addr.label || "saved") + " address");
      editBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />' +
        "</svg>";
      editBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        openAddressForm(addr);
      });

      body.appendChild(labelEl);
      body.appendChild(textEl);
      body.appendChild(editBtn);

      card.appendChild(iconWrap);
      card.appendChild(body);

      function selectThis() {
        selectedAddressId = addr.id;
        renderSavedAddresses();
        updateProceedBar();
      }
      card.addEventListener("click", selectThis);
      card.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectThis();
        }
      });

      savedAddressesList.appendChild(card);
    });
  }

  function updateProceedBar() {
    const user = loadUser();
    const totals = getCartTotals();
    const isFreeDelivery = totals.deliveryFee === 0;
    const deliveryLabel = isFreeDelivery
      ? "Delivery: Free"
      : "Delivery fee: " + formatINR(totals.deliveryFee);

    cartSubtotalEl.textContent = formatINR(totals.grandTotal);
    if (billItemsTotal) billItemsTotal.textContent = formatINR(totals.subtotal);
    if (billDeliveryLabel) billDeliveryLabel.textContent = deliveryLabel;
    if (billDeliveryValue) {
      billDeliveryValue.textContent = isFreeDelivery ? "Free" : formatINR(totals.deliveryFee);
      billDeliveryValue.classList.toggle("cart-bill__value--free", isFreeDelivery);
    }
    if (checkoutItemsTotal) checkoutItemsTotal.textContent = formatINR(totals.subtotal);
    if (checkoutDeliveryLabel) checkoutDeliveryLabel.textContent = deliveryLabel;
    if (checkoutDeliveryValue) checkoutDeliveryValue.textContent = isFreeDelivery ? "Free" : formatINR(totals.deliveryFee);
    if (checkoutGrandTotal) checkoutGrandTotal.textContent = formatINR(totals.grandTotal);
    if (billTipRow && billTipValue) {
      billTipRow.hidden = totals.tip <= 0;
      billTipValue.textContent = formatINR(totals.tip);
    }
    if (billGrandTotal) billGrandTotal.textContent = formatINR(totals.grandTotal);

    if (!checkoutToggleBtn || !cartProceedText) return;
    if (!user) {
      cartProceedText.textContent = "Login to Proceed";
      checkoutToggleBtn.disabled = false;
    } else if (drawerStep === "address") {
      cartProceedText.textContent = "Place Order";
      checkoutToggleBtn.disabled = !selectedAddressId;
    } else {
      cartProceedText.textContent = "Proceed";
      checkoutToggleBtn.disabled = false;
    }
  }

  async function placeOrderFromSavedAddress() {
    if (isPlacingOrder) return;
    if (typeof MomsMagicLocation !== "undefined" && MomsMagicLocation.isDeliveryBlocked()) {
      showToast(MomsMagicLocation.getDeliveryBlockMessage());
      if (locationInput) locationInput.focus();
      return;
    }
    const currentUser = loadUser();
    if (!currentUser || !currentUser.email || cart.length === 0) return;
    const addresses = getUserAddresses(currentUser.email);
    const chosen = addresses.find(function (a) {
      return a.id === selectedAddressId;
    });
    if (!chosen) {
      showToast("Please select or add a delivery address");
      openAddressForm(null);
      return;
    }

    if (!pendingIdempotencyKey && typeof MomsMagicOrdersAPI !== "undefined") {
      pendingIdempotencyKey = MomsMagicOrdersAPI.generateIdempotencyKey();
    }

    isPlacingOrder = true;
    checkoutToggleBtn.disabled = true;
    if (cartProceedText) cartProceedText.textContent = "Placing order...";

    try {
      const result = await MomsMagicOrdersAPI.placeOrder({
        idempotencyKey: pendingIdempotencyKey,
        customerName: chosen.name || currentUser.name || "",
        customerEmail: currentUser.email,
        customerPhone: chosen.phone || "",
        deliveryAddress: (chosen.label ? chosen.label + ": " : "") + chosen.address,
        tipAmount: getCartTotals().tip,
        cartItems: cart
      });

      pendingIdempotencyKey = null;
      cart = [];
      tipAmount = 0;
      drawerStep = "cart";
      if (tipCustomWrap) tipCustomWrap.hidden = true;
      if (tipCustomInput) tipCustomInput.value = "";
      syncTipPills();
      saveCart();
      closeAddressForm();

      orderConfirmationText.textContent =
        "Thank you, " +
        (chosen.name || currentUser.name || "Friend") +
        "! Order " +
        result.order_code +
        " (" +
        formatINR(result.total_amount) +
        ", Cash on Delivery · Status: " +
        MomsMagicOrdersAPI.formatStatusLabel(result.order_status) +
        ") has been placed and added to My Orders.";
      orderConfirmation.hidden = false;
      renderCart();
      renderOrderHistory(currentUser);
    } catch (err) {
      showToast((err && err.message) || "Could not place order. Please try again.");
    } finally {
      isPlacingOrder = false;
      checkoutToggleBtn.disabled = false;
      updateProceedBar();
    }
  }

  function renderCart() {
    const totalCount = cart.reduce(function (sum, item) {
      return sum + item.qty;
    }, 0);
    const user = loadUser();

    cartCountBadges.forEach(function (badge) {
      badge.textContent = String(totalCount);
    });

    if (cartShipmentCount) {
      cartShipmentCount.textContent =
        "Shipment of " + totalCount + (totalCount === 1 ? " item" : " items");
    }

    const isConfirmVisible = !orderConfirmation.hidden;

    if (cart.length === 0) {
      drawerStep = "cart";
      if (cartDrawerTitle) cartDrawerTitle.textContent = "My Cart";
      cartEmptyEl.hidden = isConfirmVisible;
      if (cartShipmentCard) cartShipmentCard.hidden = true;
      if (cartItemsCard) cartItemsCard.hidden = true;
      if (cartBillCard) cartBillCard.hidden = true;
      if (cartTipCard) cartTipCard.hidden = true;
      if (cartPolicyCard) cartPolicyCard.hidden = true;
      if (addressViewEl) addressViewEl.hidden = true;
      cartFooterEl.hidden = true;
      checkoutForm.hidden = true;
      return;
    }

    orderConfirmation.hidden = true;
    cartEmptyEl.hidden = true;
    cartFooterEl.hidden = false;

    if (user && drawerStep === "address") {
      if (cartDrawerTitle) cartDrawerTitle.textContent = "Select delivery address";
      if (cartShipmentCard) cartShipmentCard.hidden = true;
      if (cartItemsCard) cartItemsCard.hidden = true;
      if (cartBillCard) cartBillCard.hidden = true;
      if (cartTipCard) cartTipCard.hidden = true;
      if (cartPolicyCard) cartPolicyCard.hidden = true;
      checkoutForm.hidden = true;
      if (addressViewEl) addressViewEl.hidden = false;
      renderSavedAddresses();
      updateProceedBar();
      return;
    }

    if (cartDrawerTitle) cartDrawerTitle.textContent = "My Cart";
    if (addressViewEl) addressViewEl.hidden = true;
    if (cartShipmentCard) cartShipmentCard.hidden = false;
    if (cartItemsCard) cartItemsCard.hidden = false;
    if (cartBillCard) cartBillCard.hidden = false;
    if (cartTipCard) cartTipCard.hidden = !user;
    if (cartPolicyCard) cartPolicyCard.hidden = false;
    syncTipPills();
    updateProceedBar();

    cartItemsEl.innerHTML = "";

    cart.forEach(function (item) {
      const card = document.createElement("div");
      card.className = "cart-item";

      /* Dish thumbnail (persisted image -> live DB imagePath -> IMAGES map -> initial fallback) */
      const thumb = document.createElement("div");
      thumb.className = "cart-item__thumb";
      const thumbPath = resolveCartThumbPath(item);

      if (thumbPath) {
        const img = document.createElement("img");
        img.src = thumbPath;
        img.alt = item.name;
        img.loading = "lazy";
        img.onerror = function () {
          img.onerror = null;
          img.remove();
          const letter = document.createElement("span");
          letter.className = "cart-item__thumb-letter";
          letter.textContent = (String(item.name || "M").trim().charAt(0) || "M").toUpperCase();
          thumb.appendChild(letter);
        };
        thumb.appendChild(img);
      } else {
        const letter = document.createElement("span");
        letter.className = "cart-item__thumb-letter";
        letter.textContent = (String(item.name || "M").trim().charAt(0) || "M").toUpperCase();
        thumb.appendChild(letter);
      }

      /* Item info beside thumbnail */
      const info = document.createElement("div");
      info.className = "cart-item__info";

      const topRow = document.createElement("div");
      topRow.className = "cart-item__top";

      const name = document.createElement("div");
      name.className = "cart-item__name";
      name.textContent = item.name;

      const price = document.createElement("div");
      price.className = "cart-item__price";
      price.textContent = formatINR(item.unitPrice * item.qty);

      topRow.appendChild(name);
      topRow.appendChild(price);
      info.appendChild(topRow);

      if (item.summary) {
        const summary = document.createElement("p");
        summary.className = "cart-item__summary";
        summary.textContent = item.summary;
        info.appendChild(summary);
      }

      /* Bottom controls row: quantity stepper + Remove */
      const controls = document.createElement("div");
      controls.className = "cart-item__bottom";

      const stepper = document.createElement("div");
      stepper.className = "stepper";

      const dec = document.createElement("button");
      dec.type = "button";
      dec.className = "stepper__btn";
      dec.textContent = "−";
      dec.setAttribute("aria-label", "Decrease quantity of " + item.name);
      dec.addEventListener("click", function () {
        updateCartQty(item.key, -1);
      });

      const qty = document.createElement("span");
      qty.className = "stepper__value";
      qty.textContent = String(item.qty);

      const inc = document.createElement("button");
      inc.type = "button";
      inc.className = "stepper__btn";
      inc.textContent = "+";
      inc.setAttribute("aria-label", "Increase quantity of " + item.name);
      inc.addEventListener("click", function () {
        updateCartQty(item.key, 1);
      });

      stepper.appendChild(dec);
      stepper.appendChild(qty);
      stepper.appendChild(inc);

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "cart-item__remove";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", function () {
        removeFromCart(item.key);
      });

      controls.appendChild(stepper);
      controls.appendChild(removeBtn);
      info.appendChild(controls);

      card.appendChild(thumb);
      card.appendChild(info);

      cartItemsEl.appendChild(card);
    });
  }

  function showCheckoutForm() {
    checkoutForm.hidden = false;
    orderConfirmation.hidden = true;
    prefillCheckoutFromUser();
    checkoutForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function openCartDrawer() {
    cartBackdrop.hidden = false;
    cartDrawer.classList.add("is-open");
    cartDrawer.setAttribute("aria-hidden", "false");
    cartOpenBtns.forEach(function (btn) {
      btn.setAttribute("aria-expanded", "true");
    });
    document.body.style.overflow = "hidden";
    renderCart();
  }

  function closeCartDrawer() {
    cartBackdrop.hidden = true;
    cartDrawer.classList.remove("is-open");
    cartDrawer.setAttribute("aria-hidden", "true");
    cartOpenBtns.forEach(function (btn) {
      btn.setAttribute("aria-expanded", "false");
    });
    if (customiseBackdrop.hidden) {
      document.body.style.overflow = "";
    }
  }

  function prefillCheckoutFromUser() {
    const user = loadUser();
    if (user) {
      if (user.name && !checkoutName.value) {
        checkoutName.value = user.name;
      }
      if (checkoutEmail && user.email && !checkoutEmail.value) {
        checkoutEmail.value = user.email;
      }
    }
    // Leave phone and delivery address empty for the user to fill in.
  }

  /* ------------------------------------------------------------------------
     EVENT LISTENERS
     ------------------------------------------------------------------------ */
  searchInput.addEventListener("input", function () {
    filters.search = searchInput.value;
    renderDishes();
  });

  vegBtn.addEventListener("click", function () {
    filters.vegOnly = !filters.vegOnly;
    if (filters.vegOnly) {
      filters.nonVegOnly = false;
      if (nonVegBtn) nonVegBtn.setAttribute("aria-pressed", "false");
    }
    vegBtn.setAttribute("aria-pressed", String(filters.vegOnly));
    renderDishes();
  });

  if (nonVegBtn) {
    nonVegBtn.addEventListener("click", function () {
      filters.nonVegOnly = !filters.nonVegOnly;
      if (filters.nonVegOnly) {
        filters.vegOnly = false;
        vegBtn.setAttribute("aria-pressed", "false");
      }
      nonVegBtn.setAttribute("aria-pressed", String(filters.nonVegOnly));
      renderDishes();
    });
  }

  availableBtn.addEventListener("click", function () {
    filters.availableOnly = !filters.availableOnly;
    availableBtn.setAttribute("aria-pressed", String(filters.availableOnly));
    renderDishes();
  });

  budgetSelect.addEventListener("change", function () {
    filters.budget = budgetSelect.value;
    renderDishes();
  });

  clearFiltersBtn.addEventListener("click", clearAllFilters);
  emptyClearBtn.addEventListener("click", clearAllFilters);

  /* Mobile Hamburger Menu */
  if (menuToggle && menuLinks) {
    menuToggle.addEventListener("click", function () {
      const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
      menuToggle.setAttribute("aria-expanded", String(!isOpen));
      menuLinks.classList.toggle("is-open", !isOpen);
    });

    menuLinks.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        menuToggle.setAttribute("aria-expanded", "false");
        menuLinks.classList.remove("is-open");
      });
    });

    document.addEventListener("click", function (event) {
      if (
        menuLinks.classList.contains("is-open") &&
        !menuLinks.contains(event.target) &&
        !menuToggle.contains(event.target)
      ) {
        menuToggle.setAttribute("aria-expanded", "false");
        menuLinks.classList.remove("is-open");
      }
    });
  }

  /* Customise Modal Controls */
  customiseCloseBtn.addEventListener("click", closeCustomiseModal);
  customiseBackdrop.addEventListener("click", function (event) {
    if (event.target === customiseBackdrop) closeCustomiseModal();
  });

  rotiDecBtn.addEventListener("click", function () {
    if (customState && customState.rotis > thaliOptions.rotis.min) {
      customState.rotis -= 1;
      renderCustomiseOptions();
      updateCustomisePrice();
    }
  });

  rotiIncBtn.addEventListener("click", function () {
    if (customState && customState.rotis < thaliOptions.rotis.max) {
      customState.rotis += 1;
      renderCustomiseOptions();
      updateCustomisePrice();
    }
  });

  dalToggleEl.querySelectorAll("[data-dal-include]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (!customState) return;
      customState.dalIncluded = btn.getAttribute("data-dal-include") === "yes";
      renderCustomiseOptions();
      updateCustomisePrice();
    });
  });

  saladToggleEl.querySelectorAll("[data-salad]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (!customState) return;
      customState.salad = btn.getAttribute("data-salad") === "yes";
      renderCustomiseOptions();
      updateCustomisePrice();
    });
  });

  curdToggleEl.querySelectorAll("[data-curd]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (!customState) return;
      customState.curd = btn.getAttribute("data-curd") === "yes";
      renderCustomiseOptions();
      updateCustomisePrice();
    });
  });

  customiseAddBtn.addEventListener("click", function () {
    if (!activeDish || !customState || !activeDish.available) return;

    const summary = buildCustomSummary();
    const unitPrice = calculateCustomTotal();
    const customKey = activeDish.id + "::" + summary;

    addToCart({
      key: customKey,
      dishId: activeDish.id,
      name: activeDish.name + " (Custom)",
      unitPrice: unitPrice,
      image: activeDish.imagePath || (typeof IMAGES === "object" && IMAGES !== null && IMAGES[activeDish.id] ? IMAGES[activeDish.id] : ""),
      summary: summary,
      customisations: {
        rotis: customState.rotis,
        rice_id: customState.riceId,
        include_dal: customState.dalIncluded,
        dal_type_id: customState.dalTypeId,
        sabzi_id: customState.sabziId,
        salad: customState.salad,
        curd: customState.curd,
        addon_ids: customState.addonIds.slice()
      }
    });

    showToast("Customised " + activeDish.name + " added to cart");
    closeCustomiseModal();
  });

  /* Cart Drawer Controls */
  cartOpenBtns.forEach(function (btn) {
    btn.addEventListener("click", openCartDrawer);
  });
  cartCloseBtn.addEventListener("click", function () {
    if (drawerStep === "address" && loadUser()) {
      closeAddressForm();
      setDrawerStep("cart");
      return;
    }
    closeCartDrawer();
  });
  cartBackdrop.addEventListener("click", closeCartDrawer);

  /* Delivery Partner Tip Pills */
  if (tipPillsEl) {
    tipPillsEl.querySelectorAll("[data-tip]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const val = btn.getAttribute("data-tip");
        if (val === "custom") {
          if (tipCustomWrap) {
            tipCustomWrap.hidden = !tipCustomWrap.hidden;
            if (!tipCustomWrap.hidden && tipCustomInput) {
              tipCustomInput.value = tipAmount > 0 ? String(tipAmount) : "";
              tipCustomInput.focus();
            }
          }
          syncTipPills();
          return;
        }
        const num = Number(val);
        tipAmount = tipAmount === num ? 0 : num;
        if (tipCustomWrap) tipCustomWrap.hidden = true;
        syncTipPills();
        updateProceedBar();
      });
    });
  }

  if (tipCustomApply && tipCustomInput) {
    tipCustomApply.addEventListener("click", function () {
      const val = Math.max(0, Math.min(500, Math.round(Number(tipCustomInput.value) || 0)));
      tipAmount = val;
      tipCustomInput.value = val > 0 ? String(val) : "";
      if (val === 0 && tipCustomWrap) tipCustomWrap.hidden = true;
      syncTipPills();
      updateProceedBar();
    });
  }

  /* Select Delivery Address Form Controls */
  if (addAddressToggleBtn) {
    addAddressToggleBtn.addEventListener("click", function () {
      if (addressForm && !addressForm.hidden) {
        closeAddressForm();
      } else {
        openAddressForm(null);
      }
    });
  }

  if (addrCancelBtn) {
    addrCancelBtn.addEventListener("click", closeAddressForm);
  }

  if (addressLabelPills) {
    addressLabelPills.querySelectorAll("[data-addr-label]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectedAddressLabel = btn.getAttribute("data-addr-label") || "Home";
        syncAddressLabelPills();
      });
    });
  }

  if (addressForm) {
    addressForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (isSavingAddress) return;
      const user = loadUser();
      if (!user || !user.email) return;

      if (addrNameError) addrNameError.textContent = "";
      if (addrPhoneError) addrPhoneError.textContent = "";
      if (addrTextError) addrTextError.textContent = "";

      const nameVal = addrNameInput ? addrNameInput.value.trim() : "";
      const phoneRaw = addrPhoneInput ? addrPhoneInput.value.trim() : "";
      const phoneDigits = phoneRaw.replace(/\D/g, "");
      const textVal = addrTextInput ? addrTextInput.value.trim() : "";

      let valid = true;
      if (!nameVal) {
        if (addrNameError) addrNameError.textContent = "Please enter a name.";
        valid = false;
      }
      if (phoneDigits.length < 7 || phoneDigits.length > 15) {
        if (addrPhoneError) addrPhoneError.textContent = "Please enter a valid phone number.";
        valid = false;
      }
      if (!textVal) {
        if (addrTextError) addrTextError.textContent = "Please enter your delivery address.";
        valid = false;
      }
      if (!valid) return;

      const saveBtn = addressForm.querySelector('button[type="submit"]');
      isSavingAddress = true;
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
      }

      try {
        const saved = await MomsMagicOrdersAPI.saveAddress({
          id: editingAddressId,
          label: selectedAddressLabel,
          name: nameVal,
          phone: phoneRaw,
          address: textVal
        });

        const list = cachedAddresses.slice();
        const idx = list.findIndex(function (a) { return a.id === saved.id; });
        if (idx >= 0) {
          list[idx] = saved;
        } else {
          list.unshift(saved);
        }
        cachedAddresses = list;
        selectedAddressId = saved.id;

        closeAddressForm();
        renderSavedAddresses();
        updateProceedBar();
        showToast("Address saved!");
      } catch (err) {
        if (addrTextError) {
          addrTextError.textContent = (err && err.message) || "Could not save address. Please try again.";
        }
      } finally {
        isSavingAddress = false;
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save Address";
        }
      }
    });
  }

  checkoutToggleBtn.addEventListener("click", function () {
    if (cart.length === 0) return;
    const user = loadUser();
    if (!user) {
      saveCart();
      window.location.href = "login.html?next=order.html";
      return;
    }
    if (drawerStep === "address") {
      placeOrderFromSavedAddress();
      return;
    }
    setDrawerStep("address");
  });

  /* Checkout Submission (Cash on Delivery via server-side place_order RPC) */
  checkoutForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (isPlacingOrder) return;

    checkoutNameError.textContent = "";
    if (checkoutEmailError) checkoutEmailError.textContent = "";
    checkoutPhoneError.textContent = "";
    checkoutAddressError.textContent = "";
    const submitError = document.getElementById("checkout-submit-error");
    const submitBtn = document.getElementById("checkout-submit-btn");
    if (submitError) submitError.textContent = "";

    const nameVal = checkoutName.value.trim();
    const emailVal = checkoutEmail ? checkoutEmail.value.trim() : "";
    const phoneDigits = checkoutPhone.value.replace(/\D/g, "");
    const addressVal = checkoutAddress.value.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    let valid = true;
    if (!nameVal) {
      checkoutNameError.textContent = "Please enter your name.";
      valid = false;
    }
    if (!emailVal || !emailPattern.test(emailVal)) {
      if (checkoutEmailError) checkoutEmailError.textContent = "Please enter a valid email address.";
      valid = false;
    }
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      checkoutPhoneError.textContent = "Please enter a valid phone number.";
      valid = false;
    }
    if (!addressVal) {
      checkoutAddressError.textContent = "Please enter your delivery address.";
      valid = false;
    } else if (typeof MomsMagicLocation !== "undefined" && MomsMagicLocation.isDeliveryBlocked()) {
      checkoutAddressError.textContent = MomsMagicLocation.getDeliveryBlockMessage();
      valid = false;
    }

    if (!valid) return;

    const currentUser = loadUser();
    if (!currentUser) {
      saveCart();
      window.location.href = "login.html?next=order.html";
      return;
    }
    if (!pendingIdempotencyKey && typeof MomsMagicOrdersAPI !== "undefined") {
      pendingIdempotencyKey = MomsMagicOrdersAPI.generateIdempotencyKey();
    }

    isPlacingOrder = true;
    const origLabel = submitBtn ? submitBtn.textContent : "";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Placing order...";
    }

    try {
      const result = await MomsMagicOrdersAPI.placeOrder({
        idempotencyKey: pendingIdempotencyKey,
        customerName: nameVal,
        customerEmail: emailVal,
        customerPhone: checkoutPhone.value.trim(),
        deliveryAddress: addressVal,
        tipAmount: getCartTotals().tip,
        cartItems: cart
      });

      pendingIdempotencyKey = null;
      cart = [];
      tipAmount = 0;
      saveCart();
      checkoutForm.reset();
      checkoutForm.hidden = true;
      orderConfirmationText.textContent =
        "Thank you, " +
        nameVal +
        "! Order " +
        result.order_code +
        " (" +
        formatINR(result.total_amount) +
        ", Cash on Delivery · Status: " +
        MomsMagicOrdersAPI.formatStatusLabel(result.order_status) +
        ") has been placed" +
        (currentUser ? " and added to My Orders." : ".");
      orderConfirmation.hidden = false;
      renderCart();
      if (currentUser) renderOrderHistory(currentUser);
    } catch (err) {
      if (submitError) {
        submitError.textContent =
          (err && err.message) || "Could not place order. Please try again.";
      }
    } finally {
      isPlacingOrder = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = origLabel || "Place Order (Cash on Delivery)";
      }
    }
  });

  /* Escape key closes overlays */
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    if (!customiseBackdrop.hidden) closeCustomiseModal();
    if (cartDrawer.classList.contains("is-open")) closeCartDrawer();
    if (menuToggle && menuLinks && menuLinks.classList.contains("is-open")) {
      menuToggle.setAttribute("aria-expanded", "false");
      menuLinks.classList.remove("is-open");
    }
  });

  /* ------------------------------------------------------------------------
     INITIALIZE
     ------------------------------------------------------------------------ */
  const activeUser =
    typeof initAuthNav === "function"
      ? initAuthNav({
          authButtonsSelector: ".order-nav__actions .order-btn",
          containerSelector: ".order-nav__actions",
          beforeSelector: ".cart-trigger--desktop"
        })
      : loadUser();

  updateGreetingAndGuestUI(activeUser);
  renderOrderHistory(activeUser);
  refreshAddressesFromDatabase();

  window.addEventListener("momsMagicAuthChanged", function (event) {
    const nextUser = event && event.detail ? event.detail.user : loadUser();
    updateGreetingAndGuestUI(nextUser);
    renderOrderHistory(nextUser);
    refreshAddressesFromDatabase();
  });

  window.addEventListener("hashchange", function () {
    renderOrderHistory(loadUser());
  });

  if (window.location.hash === "#my-orders" && myOrdersSection && !myOrdersSection.hidden) {
    setTimeout(function () {
      myOrdersSection.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }

  function applyCatalogToUI(dishes, options) {
    menuDishes = dishes;
    thaliOptions = options || thaliOptions;

    if (typeof MomsMagicMealFilter !== "undefined") {
      const initial = MomsMagicMealFilter.readFilterQuery(menuDishes);
      filters.vegOnly = initial.vegOnly;
      filters.nonVegOnly = initial.nonVegOnly;
      filters.availableOnly = initial.availableOnly;
      filters.budget = initial.budget;
      filters.category = initial.category;
      filters.search = initial.search;
      filters.selectedCuisines.clear();
      filters.selectedMealStyles.clear();
      initial.selectedCuisines.forEach(function (c) { filters.selectedCuisines.add(c); });
      initial.selectedMealStyles.forEach(function (m) { filters.selectedMealStyles.add(m); });

      vegBtn.setAttribute("aria-pressed", String(filters.vegOnly));
      if (nonVegBtn) nonVegBtn.setAttribute("aria-pressed", String(filters.nonVegOnly));
      availableBtn.setAttribute("aria-pressed", String(filters.availableOnly));
      budgetSelect.value = filters.budget;
      if (filters.search) searchInput.value = filters.search;

      mealTypeDropdown = MomsMagicMealFilter.createMealTypeDropdown({
        triggerBtn: mealTypeBtn,
        dishes: menuDishes,
        selectedCuisines: filters.selectedCuisines,
        selectedMealStyles: filters.selectedMealStyles,
        onChange: renderDishes
      });
    }

    setupNonVegToggleVisibility();
    renderCategories();
    renderDishes();
  }

  async function loadMenuFromDatabase() {
    emptyState.hidden = true;
    if (resultsCount) resultsCount.textContent = "";
    if (typeof MomsMagicMenuAPI !== "undefined") {
      MomsMagicMenuAPI.renderStatusCard(dishGrid, {
        state: "loading",
        title: "Loading today's menu...",
        message: "Fetching fresh homemade dishes from the kitchen."
      });

      try {
        const result = await MomsMagicMenuAPI.loadCatalog();
        if (!result.dishes || result.dishes.length === 0) {
          menuDishes = [];
          MomsMagicMenuAPI.renderStatusCard(dishGrid, {
            state: "empty",
            title: "No dishes available right now",
            message: "Our kitchen menu is currently empty. Please check back soon.",
            onRetry: loadMenuFromDatabase
          });
          return;
        }
        applyCatalogToUI(result.dishes, result.thaliOptions);
        renderCart();
        const curUser = loadUser();
        if (curUser) renderOrderHistory(curUser);
      } catch (err) {
        const detail = err && err.code === "42501"
          ? "Database read access isn't enabled yet. Run supabase/migrations/003_grants.sql in Supabase SQL Editor, then click Retry."
          : "Please check your internet connection and try again.";
        MomsMagicMenuAPI.renderStatusCard(dishGrid, {
          state: "error",
          title: "Could not load menu from database",
          message: detail,
          onRetry: loadMenuFromDatabase
        });
      }
      return;
    }

    // Never fall back to legacy sample dishes when DB loader is unavailable
    menuDishes = [];
    emptyState.hidden = true;
    if (dishGrid) {
      dishGrid.textContent = "Menu service is unavailable right now. Please refresh the page.";
    }
  }

  function setupEditorialPhotos() {
    if (typeof applyPhotoWithFallback !== "function") return;
    document.querySelectorAll("img[data-photo-key]").forEach(function (img) {
      const key = img.getAttribute("data-photo-key");
      const query =
        (typeof IMAGE_QUERIES === "object" && IMAGE_QUERIES !== null && IMAGE_QUERIES[key]) ||
        img.getAttribute("data-photo-label") ||
        img.alt;
      const fallbackLocal =
        (typeof IMAGES === "object" && IMAGES !== null && IMAGES[key]) ||
        img.getAttribute("src") ||
        "";
      const label = img.getAttribute("data-photo-label") || img.alt;
      applyPhotoWithFallback(img, query, fallbackLocal, label, {
        variant: "card",
        size: "medium"
      });
    });
  }

  setupEditorialPhotos();
  renderCategories();
  renderCart();
  loadMenuFromDatabase();
})();
