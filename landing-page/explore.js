/* ==========================================================================
   Mom's Magic — Explore Menu Logic (explore.js)
   Plain vanilla JavaScript — no frameworks.
   Reuses:
     - assets/js/auth.js    (navbar account state & email-keyed orders)
     - assets/data/dishes.js (CATEGORIES, menuDishes, thaliOptions)
     - assets/data/images.js (local dish image fallback map IMAGES)
     - assets/js/images.js   (getPhoto Pexels helper & cache)
   Shares cart state with order.html under localStorage key "momsMagicCart".
   ========================================================================== */

(function () {
  "use strict";

  const CART_KEY = "momsMagicCart";

  /* ------------------------------------------------------------------------
     STATE
     ------------------------------------------------------------------------ */
  const filters = {
    search: "",
    category: "all",
    vegOnly: false,
    nonVegOnly: false,
    availableOnly: false,
    budget: "",
    selectedCuisines: new Set(),
    selectedMealStyles: new Set(),
    sort: "recommended"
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

  /* ------------------------------------------------------------------------
     DOM REFERENCES
     ------------------------------------------------------------------------ */
  const categoryTabsEl = document.getElementById("category-tabs");
  const featuredSectionEl = document.getElementById("featured-section");
  const featuredRowEl = document.getElementById("featured-row");
  const exploreGridEl = document.getElementById("explore-grid");
  const emptyStateEl = document.getElementById("empty-state");
  const resultsCountEl = document.getElementById("results-count");
  const activeFilterLabelEl = document.getElementById("active-filter-label");

  const searchInput = document.getElementById("search-input");
  const menuToggle = document.getElementById("explore-menu-toggle");
  const menuLinks = document.getElementById("explore-menu-links");

  const filtersMobileToggle = document.getElementById("filters-mobile-toggle");
  const filterPanel = document.getElementById("filter-panel");
  const vegBtn = document.getElementById("filter-veg");
  const nonVegBtn = document.getElementById("filter-nonveg");
  const availableBtn = document.getElementById("filter-available");
  const budgetSelect = document.getElementById("filter-budget");
  const mealTypeBtn = document.getElementById("filter-meal-type-btn");
  const sortSelect = document.getElementById("filter-sort");
  const clearFiltersBtn = document.getElementById("clear-filters-btn");
  const emptyClearBtn = document.getElementById("empty-clear-btn");

  /* Customise modal */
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

  /* Cart drawer */
  const guestOrderNotice = document.getElementById("guest-order-notice");
  const cartOpenBtns = [
    document.getElementById("cart-open-btn"),
    document.getElementById("cart-open-btn-mobile")
  ].filter(Boolean);
  const cartCloseBtn = document.getElementById("cart-close-btn");
  const cartBackdrop = document.getElementById("cart-backdrop");
  const cartDrawer = document.getElementById("cart-drawer");
  const cartItemsEl = document.getElementById("cart-items");
  const cartEmptyEl = document.getElementById("cart-empty");
  const cartFooterEl = document.getElementById("cart-footer");
  const cartSubtotalEl = document.getElementById("cart-subtotal");
  const cartCountBadges = document.querySelectorAll("[data-cart-count]");
  const checkoutToggleBtn = document.getElementById("checkout-toggle-btn");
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
      // Ignore storage quota errors
    }
  }

  function loadUser() {
    return typeof getCurrentUser === "function" ? getCurrentUser() : null;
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
    if (categoryId === "all") return "All";
    const found = CATEGORIES.find(function (cat) {
      return cat.id === categoryId;
    });
    return found ? found.label : categoryId;
  }

  /**
   * Renders a beige circle fallback with the dish's first letter.
   */
  function showCircleFallback(mediaEl, dishName) {
    const existing = mediaEl.querySelector(".explore-circle-fallback");
    if (existing) return;
    const circle = document.createElement("span");
    circle.className = "explore-circle-fallback";
    circle.textContent = (String(dishName || "").trim().charAt(0) || "M").toUpperCase();
    circle.setAttribute("aria-label", dishName || "Dish photo placeholder");
    const badge = mediaEl.querySelector(".availability-badge");
    if (badge) {
      mediaEl.insertBefore(circle, badge);
    } else {
      mediaEl.appendChild(circle);
    }
  }

  /**
   * Loads dish photo via assets/js/images.js (getPhoto from Pexels if configured),
   * falls back to local assets/data/images.js (IMAGES[dish.id]) when no Pexels key
   * is set, and finally to a beige circle with the first letter if unavailable.
   */
  async function attachDishPhoto(mediaEl, dish) {
    const img = document.createElement("img");
    img.alt = dish.name;
    img.loading = "lazy";
    img.style.objectFit = "cover";

    let resolvedUrl = dish.imagePath || null;
    if (!resolvedUrl && typeof getPhoto === "function" && dish.imageQuery) {
      resolvedUrl = await getPhoto(dish.imageQuery, "medium");
    }

    if (!resolvedUrl && typeof IMAGES === "object" && IMAGES !== null && IMAGES[dish.id]) {
      resolvedUrl = IMAGES[dish.id];
    }

    if (!resolvedUrl) {
      showCircleFallback(mediaEl, dish.name);
      return;
    }

    let didFallback = false;
    img.onerror = function () {
      if (didFallback) return;
      didFallback = true;
      img.onerror = null;
      img.remove();
      showCircleFallback(mediaEl, dish.name);
    };

    img.src = resolvedUrl;
    const badge = mediaEl.querySelector(".availability-badge");
    if (badge) {
      mediaEl.insertBefore(img, badge);
    } else {
      mediaEl.appendChild(img);
    }
  }

  /* ------------------------------------------------------------------------
     DISH CARD BUILDER (same card anatomy as order.html)
     ------------------------------------------------------------------------ */
  function buildDishCard(dish) {
    const card = document.createElement("article");
    card.className = "dish-card";

    const media = document.createElement("div");
    media.className = "dish-card__media";

    const badge = document.createElement("span");
    badge.className =
      "availability-badge " +
      (dish.available ? "availability-badge--in" : "availability-badge--out");
    badge.textContent = dish.available ? "Available" : "Sold out";
    media.appendChild(badge);

    attachDishPhoto(media, dish);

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
    return card;
  }

  /* ------------------------------------------------------------------------
     CATEGORY TABS & FEATURED STRIP
     ------------------------------------------------------------------------ */
  function renderCategoryTabs() {
    categoryTabsEl.innerHTML = "";

    const tabItems = [{ id: "all", label: "All" }].concat(
      CATEGORIES.map(function (c) {
        return { id: c.id, label: c.label };
      })
    );

    tabItems.forEach(function (tab) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = filters.category === tab.id;
      btn.className = "explore-tab" + (isActive ? " is-active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("data-category", tab.id);
      btn.setAttribute("aria-selected", String(isActive));
      btn.textContent = tab.label;

      btn.addEventListener("click", function () {
        filters.category = tab.id;
        updateTabActiveStates();
        renderDishes();
      });

      categoryTabsEl.appendChild(btn);
    });
  }

  function updateTabActiveStates() {
    categoryTabsEl.querySelectorAll(".explore-tab").forEach(function (btn) {
      const isMatch = btn.getAttribute("data-category") === filters.category;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-selected", String(isMatch));
    });
  }

  function renderFeaturedStrip() {
    const picks = menuDishes.filter(function (dish) {
      return dish.featured === true;
    }).slice(0, 4);

    if (picks.length === 0) {
      featuredSectionEl.hidden = true;
      return;
    }

    featuredSectionEl.hidden = false;
    featuredRowEl.innerHTML = "";
    picks.forEach(function (dish) {
      featuredRowEl.appendChild(buildDishCard(dish));
    });
  }

  /* ------------------------------------------------------------------------
     FILTERING, SORTING & GRID RENDERING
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

  function dishMatchesCategory(dish, categoryId) {
    if (!categoryId || categoryId === "all") return true;
    if (Array.isArray(dish.categories)) {
      return dish.categories.includes(categoryId);
    }
    return dish.category === categoryId;
  }

  function updateFeaturedVisibility() {
    if (!featuredSectionEl) return;
    const isBrowsingAll =
      (!filters.category || filters.category === "all") &&
      !filters.search.trim();
    const hasFeatured = menuDishes.some(function (dish) {
      return dish.featured === true;
    });
    featuredSectionEl.hidden = !hasFeatured || !isBrowsingAll;
  }

  function getFilteredAndSortedDishes() {
    const query = filters.search.trim().toLowerCase();

    const filtered = menuDishes.filter(function (dish) {
      if (!dishMatchesCategory(dish, filters.category)) {
        return false;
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

    if (filters.sort === "price-asc") {
      filtered.sort(function (a, b) {
        return a.price - b.price;
      });
    } else if (filters.sort === "price-desc") {
      filtered.sort(function (a, b) {
        return b.price - a.price;
      });
    } else if (filters.sort === "name-asc") {
      filtered.sort(function (a, b) {
        return a.name.localeCompare(b.name);
      });
    }

    return filtered;
  }

  function updateResultSummary(count) {
    resultsCountEl.textContent =
      "Showing " + count + (count === 1 ? " dish" : " dishes");

    const parts = [];
    if (filters.category && filters.category !== "all") {
      parts.push(getCategoryLabel(filters.category));
    }
    if (filters.vegOnly) parts.push("Pure Veg");
    if (filters.nonVegOnly) parts.push("Non-Veg");
    if (filters.availableOnly) parts.push("Available now");
    if (filters.budget) parts.push(budgetSelect.options[budgetSelect.selectedIndex].text);
    filters.selectedCuisines.forEach(function (c) { parts.push(c); });
    filters.selectedMealStyles.forEach(function (m) { parts.push(m); });
    if (filters.search.trim()) parts.push('"' + filters.search.trim() + '"');

    activeFilterLabelEl.textContent = parts.length ? parts.join(" · ") : "All categories";
  }

  function syncUrl() {
    if (typeof MomsMagicMealFilter !== "undefined") {
      MomsMagicMealFilter.writeFilterQuery(filters);
    }
  }

  function renderDishes() {
    syncUrl();
    updateFeaturedVisibility();
    const list = getFilteredAndSortedDishes();
    exploreGridEl.innerHTML = "";
    updateResultSummary(list.length);

    if (list.length === 0) {
      emptyStateEl.hidden = false;
      return;
    }

    emptyStateEl.hidden = true;
    list.forEach(function (dish) {
      exploreGridEl.appendChild(buildDishCard(dish));
    });
  }

  function clearAllFilters() {
    filters.search = "";
    filters.category = "all";
    filters.vegOnly = false;
    filters.nonVegOnly = false;
    filters.availableOnly = false;
    filters.budget = "";
    filters.selectedCuisines.clear();
    filters.selectedMealStyles.clear();
    filters.sort = "recommended";

    searchInput.value = "";
    vegBtn.setAttribute("aria-pressed", "false");
    if (nonVegBtn) nonVegBtn.setAttribute("aria-pressed", "false");
    availableBtn.setAttribute("aria-pressed", "false");
    budgetSelect.value = "";
    if (mealTypeDropdown) {
      mealTypeDropdown.syncCheckboxes();
      mealTypeDropdown.close();
    }
    sortSelect.value = "recommended";

    updateTabActiveStates();
    renderDishes();
  }

  /* ------------------------------------------------------------------------
     CUSTOMISE YOUR THALI MODAL (same logic as order.js)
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
    rotiCountEl.textContent = String(customState.rotis);
    rotiDecBtn.disabled = customState.rotis <= thaliOptions.rotis.min;
    rotiIncBtn.disabled = customState.rotis >= thaliOptions.rotis.max;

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

    dalToggleEl.querySelectorAll("[data-dal-include]").forEach(function (btn) {
      const isYes = btn.getAttribute("data-dal-include") === "yes";
      btn.classList.toggle("is-selected", customState.dalIncluded === isYes);
    });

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

    sabziOptionsEl.innerHTML = "";
    thaliOptions.sabzi.forEach(function (opt) {
      const label = document.createElement("label");
      label.className = "option-row";

      const left = document.createElement("span");
      left.className = "option-row__left";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "explore-sabzi-choice";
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

    saladToggleEl.querySelectorAll("[data-salad]").forEach(function (btn) {
      const isYes = btn.getAttribute("data-salad") === "yes";
      btn.classList.toggle("is-selected", customState.salad === isYes);
    });

    curdToggleEl.querySelectorAll("[data-curd]").forEach(function (btn) {
      const isYes = btn.getAttribute("data-curd") === "yes";
      btn.classList.toggle("is-selected", customState.curd === isYes);
    });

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
    const parts = ["Rotis: " + customState.rotis];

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
     CART DRAWER & CHECKOUT (shared "momsMagicCart" key with order.html)
     ------------------------------------------------------------------------ */
  let isPlacingOrder = false;
  let pendingIdempotencyKey = null;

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

  function renderCart() {
    const totalCount = cart.reduce(function (sum, item) {
      return sum + item.qty;
    }, 0);
    const subtotal = cart.reduce(function (sum, item) {
      return sum + item.unitPrice * item.qty;
    }, 0);

    cartCountBadges.forEach(function (badge) {
      badge.textContent = String(totalCount);
    });

    const deliveryFee =
      typeof MomsMagicDelivery !== "undefined"
        ? MomsMagicDelivery.getDeliveryFee(subtotal)
        : 0;
    const isFree = deliveryFee === 0;
    const grandTotal = subtotal + deliveryFee;
    const deliveryLabel = isFree ? "Delivery: Free" : "Delivery fee: " + formatINR(deliveryFee);

    cartSubtotalEl.textContent = formatINR(grandTotal);
    const ci = document.getElementById("checkout-items-total");
    const cdl = document.getElementById("checkout-delivery-label");
    const cdv = document.getElementById("checkout-delivery-value");
    const cgt = document.getElementById("checkout-grand-total");
    if (ci) ci.textContent = formatINR(subtotal);
    if (cdl) cdl.textContent = deliveryLabel;
    if (cdv) cdv.textContent = isFree ? "Free" : formatINR(deliveryFee);
    if (cgt) cgt.textContent = formatINR(grandTotal);
    cartItemsEl.innerHTML = "";

    const isConfirmVisible = !orderConfirmation.hidden;

    if (cart.length === 0) {
      cartEmptyEl.hidden = isConfirmVisible;
      cartFooterEl.hidden = true;
      checkoutForm.hidden = true;
      return;
    }

    orderConfirmation.hidden = true;
    cartEmptyEl.hidden = true;
    cartFooterEl.hidden = false;

    cart.forEach(function (item) {
      const card = document.createElement("div");
      card.className = "cart-item";

      /* Dish thumbnail (matches order.html cart drawer design) */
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

      const info = document.createElement("div");
      info.className = "cart-item__info";

      const top = document.createElement("div");
      top.className = "cart-item__top";

      const name = document.createElement("div");
      name.className = "cart-item__name";
      name.textContent = item.name;

      const price = document.createElement("div");
      price.className = "cart-item__price";
      price.textContent = formatINR(item.unitPrice * item.qty);

      top.appendChild(name);
      top.appendChild(price);
      info.appendChild(top);

      if (item.summary) {
        const summary = document.createElement("p");
        summary.className = "cart-item__summary";
        summary.textContent = item.summary;
        info.appendChild(summary);
      }

      const bottom = document.createElement("div");
      bottom.className = "cart-item__bottom";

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

      bottom.appendChild(stepper);
      bottom.appendChild(removeBtn);
      info.appendChild(bottom);

      card.appendChild(thumb);
      card.appendChild(info);

      cartItemsEl.appendChild(card);
    });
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
  }

  /* ------------------------------------------------------------------------
     EVENT LISTENERS
     ------------------------------------------------------------------------ */
  searchInput.addEventListener("input", function () {
    filters.search = searchInput.value;
    renderDishes();
  });

  if (filtersMobileToggle && filterPanel) {
    filtersMobileToggle.addEventListener("click", function () {
      const isOpen = filtersMobileToggle.getAttribute("aria-expanded") === "true";
      filtersMobileToggle.setAttribute("aria-expanded", String(!isOpen));
      filterPanel.classList.toggle("is-open", !isOpen);
    });
  }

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

  sortSelect.addEventListener("change", function () {
    filters.sort = sortSelect.value;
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
  cartCloseBtn.addEventListener("click", closeCartDrawer);
  cartBackdrop.addEventListener("click", closeCartDrawer);

  checkoutToggleBtn.addEventListener("click", function () {
    if (cart.length === 0) return;
    if (!loadUser()) {
      saveCart();
      window.location.href = "login.html?next=explore.html";
      return;
    }
    checkoutForm.hidden = false;
    orderConfirmation.hidden = true;
    prefillCheckoutFromUser();
    checkoutForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  checkoutForm.addEventListener("submit", function (event) {
    event.preventDefault();

    checkoutNameError.textContent = "";
    checkoutEmailError.textContent = "";
    checkoutPhoneError.textContent = "";
    checkoutAddressError.textContent = "";

    const nameVal = checkoutName.value.trim();
    const emailVal = checkoutEmail.value.trim();
    const phoneDigits = checkoutPhone.value.replace(/\D/g, "");
    const addressVal = checkoutAddress.value.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    let valid = true;
    if (!nameVal) {
      checkoutNameError.textContent = "Please enter your name.";
      valid = false;
    }
    if (emailVal && !emailPattern.test(emailVal)) {
      checkoutEmailError.textContent = "Please enter a valid email address.";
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

    if (!valid || isPlacingOrder) return;

    const currentUser = loadUser();
    if (!currentUser) {
      saveCart();
      window.location.href = "login.html?next=explore.html";
      return;
    }
    const submitBtn = document.getElementById("checkout-submit-btn");
    const submitError = document.getElementById("checkout-submit-error");
    if (submitError) submitError.textContent = "";

    if (!pendingIdempotencyKey && typeof MomsMagicOrdersAPI !== "undefined") {
      pendingIdempotencyKey = MomsMagicOrdersAPI.generateIdempotencyKey();
    }

    isPlacingOrder = true;
    const origLabel = submitBtn ? submitBtn.textContent : "";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Placing order...";
    }

    (async function () {
      try {
        const result = await MomsMagicOrdersAPI.placeOrder({
          idempotencyKey: pendingIdempotencyKey,
          customerName: nameVal,
          customerEmail: emailVal || (currentUser ? currentUser.email : ""),
          customerPhone: checkoutPhone.value.trim(),
          deliveryAddress: addressVal,
          tipAmount: 0,
          cartItems: cart
        });

        pendingIdempotencyKey = null;
        cart = [];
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
    })();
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

  /* Keep cart count in sync if another tab updates momsMagicCart */
  window.addEventListener("storage", function (event) {
    if (event.key === CART_KEY) {
      cart = loadCart();
      renderCart();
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

  if (guestOrderNotice) {
    guestOrderNotice.hidden = Boolean(activeUser);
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
      filters.category = initial.category || "all";
      filters.sort = initial.sort || "recommended";
      filters.search = initial.search;
      filters.selectedCuisines.clear();
      filters.selectedMealStyles.clear();
      initial.selectedCuisines.forEach(function (c) { filters.selectedCuisines.add(c); });
      initial.selectedMealStyles.forEach(function (m) { filters.selectedMealStyles.add(m); });

      vegBtn.setAttribute("aria-pressed", String(filters.vegOnly));
      if (nonVegBtn) nonVegBtn.setAttribute("aria-pressed", String(filters.nonVegOnly));
      availableBtn.setAttribute("aria-pressed", String(filters.availableOnly));
      budgetSelect.value = filters.budget;
      sortSelect.value = filters.sort;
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
    renderCategoryTabs();
    renderFeaturedStrip();
    renderDishes();
  }

  async function loadMenuFromDatabase() {
    emptyStateEl.hidden = true;
    if (featuredSectionEl) featuredSectionEl.hidden = true;
    if (resultsCountEl) resultsCountEl.textContent = "Loading...";

    if (typeof MomsMagicMenuAPI !== "undefined") {
      MomsMagicMenuAPI.renderStatusCard(exploreGridEl, {
        state: "loading",
        title: "Loading menu...",
        message: "Fetching homemade dishes from Supabase."
      });

      try {
        const result = await MomsMagicMenuAPI.loadCatalog();
        if (!result.dishes || result.dishes.length === 0) {
          menuDishes = [];
          if (resultsCountEl) resultsCountEl.textContent = "Showing 0 dishes";
          MomsMagicMenuAPI.renderStatusCard(exploreGridEl, {
            state: "empty",
            title: "No dishes available right now",
            message: "Our kitchen menu is currently empty. Please check back soon.",
            onRetry: loadMenuFromDatabase
          });
          return;
        }
        applyCatalogToUI(result.dishes, result.thaliOptions);
        renderCart();
      } catch (err) {
        if (resultsCountEl) resultsCountEl.textContent = "Showing 0 dishes";
        const detail = err && err.code === "42501"
          ? "Database read access isn't enabled yet. Run supabase/migrations/003_grants.sql in Supabase SQL Editor, then click Retry."
          : "Please check your internet connection and try again.";
        MomsMagicMenuAPI.renderStatusCard(exploreGridEl, {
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
    emptyStateEl.hidden = true;
    if (exploreGridEl) {
      exploreGridEl.textContent = "Menu service is unavailable right now. Please refresh the page.";
    }
  }

  const exploreAddrPickerBtn = document.getElementById("explore-open-addr-picker");
  if (exploreAddrPickerBtn) {
    exploreAddrPickerBtn.addEventListener("click", function () {
      const user = loadUser();
      if (!user) {
        saveCart();
        window.location.href = "login.html?next=explore.html";
        return;
      }
      if (typeof MomsMagicAddressManager !== "undefined") {
        MomsMagicAddressManager.openSavedPicker({
          onSelect: function (addr) {
            if (checkoutAddress) checkoutAddress.value = addr.address || "";
            if (checkoutName && addr.name) checkoutName.value = addr.name;
            if (checkoutPhone && addr.phone) checkoutPhone.value = addr.phone;
            if (checkoutAddressError) checkoutAddressError.textContent = "";
          }
        });
      }
    });
  }

  renderCategoryTabs();
  renderCart();
  loadMenuFromDatabase();
})();
