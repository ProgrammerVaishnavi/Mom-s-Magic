/* ==========================================================================
   Mom's Magic — Shared Meal Type Multi-Select & URL Filter Helper
   Used by order.html and explore.html (plain vanilla JS, no frameworks).
   ========================================================================== */

(function (global) {
  "use strict";

  const MEAL_SLUG_MAP = {
    "Individual meal": "individual",
    "Snack": "snack",
    "Fruit": "fruit",
    "Salad": "salad"
  };

  function slugifyTag(value) {
    if (MEAL_SLUG_MAP[value]) return MEAL_SLUG_MAP[value];
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function normalizeBudgetParam(raw) {
    const val = String(raw || "").trim().toLowerCase();
    if (val === "under100" || val === "under-100") return "under-100";
    if (val === "100-200") return "100-200";
    if (val === "above200" || val === "above-200") return "above-200";
    return "";
  }

  function budgetToQueryValue(val) {
    if (val === "under-100") return "under100";
    if (val === "100-200") return "100-200";
    if (val === "above-200") return "above200";
    return "";
  }

  function getAvailableOptions(dishes) {
    const cuisineCounts = new Map();
    const mealCounts = new Map();

    (dishes || []).forEach(function (dish) {
      if (dish.cuisine) {
        cuisineCounts.set(dish.cuisine, (cuisineCounts.get(dish.cuisine) || 0) + 1);
      }
      if (dish.mealType) {
        mealCounts.set(dish.mealType, (mealCounts.get(dish.mealType) || 0) + 1);
      }
    });

    const cuisineOrder = typeof CUISINE_OPTIONS !== "undefined" ? CUISINE_OPTIONS : Array.from(cuisineCounts.keys());
    const mealOrder = typeof MEAL_STYLE_OPTIONS !== "undefined" ? MEAL_STYLE_OPTIONS : Array.from(mealCounts.keys());

    return {
      cuisines: cuisineOrder.filter(function (c) { return (cuisineCounts.get(c) || 0) > 0; }),
      mealStyles: mealOrder.filter(function (m) { return (mealCounts.get(m) || 0) > 0; })
    };
  }

  /**
   * Options inside the same group combine with OR.
   * Between the two groups (cuisine vs meal), combine with AND.
   */
  function matchesMealTypeFilters(dish, selectedCuisines, selectedMealStyles) {
    const hasCuisine = selectedCuisines && selectedCuisines.size > 0;
    const hasMeal = selectedMealStyles && selectedMealStyles.size > 0;

    if (hasCuisine && !selectedCuisines.has(dish.cuisine)) {
      return false;
    }
    if (hasMeal && !selectedMealStyles.has(dish.mealType)) {
      return false;
    }
    return true;
  }

  function readFilterQuery(dishes) {
    const params = new URLSearchParams(global.location.search);
    const available = getAvailableOptions(dishes);
    const cuisineBySlug = new Map();
    const mealBySlug = new Map();

    available.cuisines.forEach(function (c) { cuisineBySlug.set(slugifyTag(c), c); });
    available.mealStyles.forEach(function (m) { mealBySlug.set(slugifyTag(m), m); });

    const selectedCuisines = new Set();
    const selectedMealStyles = new Set();
    const rawMeal = params.get("meal");
    if (rawMeal) {
      rawMeal
        .split(",")
        .map(function (s) { return s.trim().toLowerCase(); })
        .filter(Boolean)
        .forEach(function (slug) {
          if (cuisineBySlug.has(slug)) selectedCuisines.add(cuisineBySlug.get(slug));
          else if (mealBySlug.has(slug)) selectedMealStyles.add(mealBySlug.get(slug));
        });
    }

    return {
      vegOnly: params.get("veg") === "1",
      nonVegOnly: params.get("nonveg") === "1",
      availableOnly: params.get("available") === "1",
      budget: normalizeBudgetParam(params.get("budget")),
      selectedCuisines: selectedCuisines,
      selectedMealStyles: selectedMealStyles,
      category: params.get("category") || "",
      sort: params.get("sort") || "",
      search: params.get("q") || ""
    };
  }

  function writeFilterQuery(state) {
    const params = new URLSearchParams();
    if (state.vegOnly) params.set("veg", "1");
    if (state.nonVegOnly) params.set("nonveg", "1");
    if (state.availableOnly) params.set("available", "1");
    const budgetParam = budgetToQueryValue(state.budget);
    if (budgetParam) params.set("budget", budgetParam);

    const mealSlugs = [];
    if (state.selectedCuisines) {
      state.selectedCuisines.forEach(function (c) { mealSlugs.push(slugifyTag(c)); });
    }
    if (state.selectedMealStyles) {
      state.selectedMealStyles.forEach(function (m) { mealSlugs.push(slugifyTag(m)); });
    }
    if (mealSlugs.length > 0) params.set("meal", mealSlugs.join(","));

    if (state.category && state.category !== "all") params.set("category", state.category);
    if (state.sort && state.sort !== "recommended") params.set("sort", state.sort);
    if (state.search && state.search.trim()) params.set("q", state.search.trim());

    const qs = params.toString();
    const newUrl = global.location.pathname + (qs ? "?" + qs : "") + global.location.hash;
    try {
      global.history.replaceState(null, "", newUrl);
    } catch {
      // Ignore replaceState restrictions on special origins
    }
  }

  /**
   * Builds and wires a multi-select Meal Type dropdown anchored under triggerBtn.
   * Appends the floating card to document.body so horizontal-scrolling bars never clip it.
   */
  function createMealTypeDropdown(config) {
    const triggerBtn = config.triggerBtn;
    const dishes = config.dishes || [];
    const selectedCuisines = config.selectedCuisines;
    const selectedMealStyles = config.selectedMealStyles;
    const onChange = config.onChange || function () {};

    if (!triggerBtn) return { syncLabel: function () {}, syncCheckboxes: function () {}, close: function () {} };

    document.querySelectorAll(".meal-type-dropdown").forEach(function (el) { el.remove(); });
    const available = getAvailableOptions(dishes);
    const panel = document.createElement("div");
    panel.className = "meal-type-dropdown";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Select cuisines and meal types");
    panel.hidden = true;

    /* Top action links: Select all / Clear */
    const actions = document.createElement("div");
    actions.className = "meal-type-dropdown__actions";

    const selectAllBtn = document.createElement("button");
    selectAllBtn.type = "button";
    selectAllBtn.className = "meal-type-dropdown__action";
    selectAllBtn.textContent = "Select all";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "meal-type-dropdown__action meal-type-dropdown__action--clear";
    clearBtn.textContent = "Clear";

    actions.appendChild(selectAllBtn);
    actions.appendChild(clearBtn);
    panel.appendChild(actions);

    const checkboxMap = [];

    function renderGroup(headingText, items, targetSet) {
      if (!items.length) return;
      const group = document.createElement("div");
      group.className = "meal-type-group";

      const heading = document.createElement("div");
      heading.className = "meal-type-group__heading";
      heading.textContent = headingText;
      group.appendChild(heading);

      const list = document.createElement("div");
      list.className = "meal-type-group__list";

      items.forEach(function (labelText) {
        const lbl = document.createElement("label");
        lbl.className = "meal-type-option";

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = labelText;
        cb.checked = targetSet.has(labelText);
        cb.addEventListener("change", function () {
          if (cb.checked) targetSet.add(labelText);
          else targetSet.delete(labelText);
          syncLabel();
          onChange();
        });

        const span = document.createElement("span");
        span.textContent = labelText;

        lbl.appendChild(cb);
        lbl.appendChild(span);
        list.appendChild(lbl);
        checkboxMap.push({ cb: cb, value: labelText, set: targetSet });
      });

      group.appendChild(list);
      panel.appendChild(group);
    }

    renderGroup("By cuisine", available.cuisines, selectedCuisines);
    renderGroup("By meal", available.mealStyles, selectedMealStyles);

    document.body.appendChild(panel);

    function syncLabel() {
      const total = selectedCuisines.size + selectedMealStyles.size;
      const labelSpan = triggerBtn.querySelector("[data-meal-type-label]") || triggerBtn;
      labelSpan.textContent = total > 0 ? "Meal Type: " + total + " selected" : "Meal Type: All";
      triggerBtn.classList.toggle("is-active", total > 0);
    }

    function syncCheckboxes() {
      checkboxMap.forEach(function (entry) {
        entry.cb.checked = entry.set.has(entry.value);
      });
      syncLabel();
    }

    function positionPanel() {
      if (panel.hidden) return;
      const rect = triggerBtn.getBoundingClientRect();
      const vw = global.innerWidth;
      const vh = global.innerHeight;
      const panelWidth = Math.min(290, vw - 24);
      panel.style.width = panelWidth + "px";

      let left = rect.left;
      if (left + panelWidth > vw - 12) {
        left = vw - panelWidth - 12;
      }
      if (left < 12) left = 12;

      const spaceBelow = vh - rect.bottom - 16;
      const top = Math.min(rect.bottom + 8, vh - 120);
      panel.style.left = left + "px";
      panel.style.top = Math.max(12, top) + "px";
      panel.style.maxHeight = Math.max(180, Math.min(400, spaceBelow)) + "px";
    }

    function open() {
      panel.hidden = false;
      triggerBtn.setAttribute("aria-expanded", "true");
      positionPanel();
    }

    function close() {
      panel.hidden = true;
      triggerBtn.setAttribute("aria-expanded", "false");
    }

    triggerBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      if (panel.hidden) open();
      else close();
    });

    selectAllBtn.addEventListener("click", function () {
      available.cuisines.forEach(function (c) { selectedCuisines.add(c); });
      available.mealStyles.forEach(function (m) { selectedMealStyles.add(m); });
      syncCheckboxes();
      onChange();
    });

    clearBtn.addEventListener("click", function () {
      selectedCuisines.clear();
      selectedMealStyles.clear();
      syncCheckboxes();
      onChange();
    });

    document.addEventListener("click", function (event) {
      if (!panel.hidden && !panel.contains(event.target) && !triggerBtn.contains(event.target)) {
        close();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !panel.hidden) {
        close();
        triggerBtn.focus();
      }
    });

    global.addEventListener("resize", positionPanel);
    global.addEventListener("scroll", positionPanel, { passive: true });

    syncCheckboxes();

    return {
      syncLabel: syncLabel,
      syncCheckboxes: syncCheckboxes,
      close: close
    };
  }

  global.MomsMagicMealFilter = {
    slugifyTag: slugifyTag,
    getAvailableOptions: getAvailableOptions,
    matchesMealTypeFilters: matchesMealTypeFilters,
    readFilterQuery: readFilterQuery,
    writeFilterQuery: writeFilterQuery,
    createMealTypeDropdown: createMealTypeDropdown
  };
})(window);
