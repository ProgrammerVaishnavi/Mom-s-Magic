/* ==========================================================================
   Mom's Magic — Daily Tiffin "Today's Meal" Logic (tiffin.js)
   Plain vanilla JavaScript — no frameworks.
   Reuses:
     - assets/js/auth.js            (navbar account state & session)
     - assets/js/menu-api.js        (today's tiffin menu & IST date helpers)
     - assets/js/tiffin-api.js      (Supabase RPCs: create, list, pause, cancel)
     - assets/data/delivery.js      (Lucknow & 9 PM IST pause cutoff helper)
     - assets/data/images.js        (local slot photo fallback map IMAGES)
     - assets/js/images.js          (getPhoto Pexels helper & cache)
     - assets/data/todays-menu.js   (fallback schema)
     - assets/data/tiffin-options.js (fallback option schema)
   Never reads or modifies "momsMagicCart".
   ========================================================================== */

(function () {
  "use strict";

  const SLOT_ORDER = ["breakfast", "brunch", "lunch", "evening-snacks", "salads-fruits", "dinner"];
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const DAY_NAMES = {
    0: "Sun",
    1: "Mon",
    2: "Tue",
    3: "Wed",
    4: "Thu",
    5: "Fri",
    6: "Sat"
  };

  let todaysMenu = { isoDate: "", date: "", partnerLabel: "Home chef partner", slots: {} };
  let tiffinOptions = typeof TIFFIN_OPTIONS !== "undefined" ? TIFFIN_OPTIONS : {
    rotiTypes: [],
    rotiCount: { min: 0, max: 6, pricePerExtra: 10 },
    spiceLevels: [],
    salad: { price: 15 },
    achar: [],
    extras: [],
    planTypes: [
      { id: "one-day", label: "One day", days: 1, showDays: false },
      { id: "weekly", label: "Weekly", days: 7, showDays: true },
      { id: "monthly", label: "Monthly", days: 30, showDays: true }
    ]
  };

  /* ------------------------------------------------------------------------
     DATE & CURRENCY HELPERS (India time: Asia/Kolkata)
     ------------------------------------------------------------------------ */
  function getTodayIST() {
    if (typeof MomsMagicMenuAPI !== "undefined" && typeof MomsMagicMenuAPI.getTodayIST === "function") {
      return MomsMagicMenuAPI.getTodayIST();
    }
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
  }

  function formatINR(amount) {
    return "₹" + Math.round(amount).toLocaleString("en-IN");
  }

  function formatDisplayDate(iso) {
    if (!iso) return "";
    const parts = iso.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return iso;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function formatTimestampIST(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  function countScheduledDaysInRange(startStr, planType, selectedDayNums) {
    if (planType === "one-day") return 1;
    const totalWindow = planType === "monthly" ? 30 : 7;
    const parts = (startStr || "").split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN) || selectedDayNums.length === 0) {
      return 0;
    }
    const cursor = new Date(parts[0], parts[1] - 1, parts[2]);
    let count = 0;
    for (let i = 0; i < totalWindow; i += 1) {
      if (selectedDayNums.includes(cursor.getDay())) {
        count += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return count;
  }

  function createDefaultSlotState(slot) {
    return {
      rotiType: tiffinOptions.rotiTypes[0].id,
      rotiCount: slot.defaultRotiCount,
      spice: "medium",
      salad: false,
      achar: "none",
      extras: []
    };
  }

  /* ------------------------------------------------------------------------
     STATE (each slot stores its own independent customisation)
     ------------------------------------------------------------------------ */
  const todayISO = getTodayIST();
  const selectedSlots = new Set(["lunch"]);
  const slotCustom = {};
  SLOT_ORDER.forEach(function (slotId) {
    const slot = todaysMenu.slots[slotId];
    if (slot) slotCustom[slotId] = createDefaultSlotState(slot);
  });

  let currentIdempotencyKey =
    typeof MomsMagicTiffinAPI !== "undefined"
      ? MomsMagicTiffinAPI.generateIdempotencyKey()
      : "tiffin-" + Date.now().toString(36);

  function resetIdempotencyKey() {
    currentIdempotencyKey =
      typeof MomsMagicTiffinAPI !== "undefined"
        ? MomsMagicTiffinAPI.generateIdempotencyKey()
        : "tiffin-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  const planState = {
    planType: "one-day",
    startDate: todayISO,
    selectedDays: new Set([1, 2, 3, 4, 5, 6]), // Mon–Sat default for Weekly/Monthly
    deliveryTime: "",
    pauseFrom: "",
    pauseTo: ""
  };

  /* ------------------------------------------------------------------------
     DOM REFERENCES
     ------------------------------------------------------------------------ */
  const menuToggle = document.getElementById("tiffin-menu-toggle");
  const menuLinks = document.getElementById("tiffin-menu-links");
  const locationInput = document.getElementById("tiffin-location-input");
  const searchInput = document.getElementById("tiffin-search-input");

  const todaysDateLine = document.getElementById("todays-date-line");
  const partnerLabelEl = document.getElementById("partner-label");
  const slotTabsEl = document.getElementById("slot-tabs");
  const slotsErrorEl = document.getElementById("slots-error");
  const mealCardsEl = document.getElementById("meal-cards-container");

  const summaryWrap = document.getElementById("tiffin-summary-wrap");
  const summaryBackdrop = document.getElementById("summary-sheet-backdrop");
  const summaryCloseBtn = document.getElementById("summary-sheet-close");
  const mobileSummaryOpenBtn = document.getElementById("mobile-summary-open-btn");
  const mobileSummaryCount = document.getElementById("mobile-summary-count");
  const mobileSummaryTotal = document.getElementById("mobile-summary-total");

  const summarySlotsEl = document.getElementById("summary-slots");
  const planTypePills = document.getElementById("plan-type-pills");
  const startDateInput = document.getElementById("start-date");
  const dateErrorEl = document.getElementById("date-error");
  const daysSection = document.getElementById("days-section");
  const daysChecklist = document.getElementById("days-checklist");
  const daysErrorEl = document.getElementById("days-error");
  const addressInput = document.getElementById("delivery-address");
  const addressErrorEl = document.getElementById("address-error");
  const deliveryTimeSelect = document.getElementById("delivery-time");
  const pauseFromInput = document.getElementById("pause-from");
  const pauseToInput = document.getElementById("pause-to");
  const pauseErrorEl = document.getElementById("pause-error");
  const summaryPriceNote = document.getElementById("summary-price-note");
  const summaryTotalEl = document.getElementById("summary-total");
  const submitErrorEl = document.getElementById("submit-error");
  const guestNoticeEl = document.getElementById("guest-tiffin-notice");
  const confirmBtn = document.getElementById("confirm-btn");
  const confirmationBox = document.getElementById("subscription-confirmation");
  const confirmationText = document.getElementById("subscription-confirmation-text");
  const confirmationNote = document.getElementById("subscription-confirmation-note");
  const tiffinPaySection = document.getElementById("tiffin-payment-section");
  const tiffinDemoPill = document.getElementById("tiffin-demo-pill");
  const tiffinUpiOpt = document.getElementById("tiffin-upi-opt");
  const tiffinUpiTitle = document.getElementById("tiffin-upi-title");
  const tiffinUpiSub = document.getElementById("tiffin-upi-sub");
  const tiffinUpiPanel = document.getElementById("tiffin-upi-panel");
  const tiffinUpiError = document.getElementById("tiffin-upi-error");
  let tiffinPayMethod = "cod";
  let tiffinUpiRef = "";
  let tiffinUpiPanelCtrl = null;

  const myPlanSection = document.getElementById("my-plan");
  const myPlanSubtitle = document.getElementById("my-plan-subtitle");
  const myPlanEmpty = document.getElementById("my-plan-empty");
  const myPlanList = document.getElementById("my-plan-list");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2500);
  }

  function loadUser() {
    return typeof getCurrentUser === "function" ? getCurrentUser() : null;
  }

  /* ------------------------------------------------------------------------
     PRICING & SUMMARY CALCULATIONS
     ------------------------------------------------------------------------ */
  function calculateSlotPrice(slotId) {
    const slot = todaysMenu.slots[slotId];
    const st = slotCustom[slotId];
    if (!slot || !st) return 0;

    let price = slot.basePrice;

    const rotiExtra = Math.max(0, st.rotiCount - slot.defaultRotiCount);
    price += rotiExtra * tiffinOptions.rotiCount.pricePerExtra;

    if (st.salad) {
      price += tiffinOptions.salad.price;
    }

    const acharOpt = tiffinOptions.achar.find(function (a) { return a.id === st.achar; });
    if (acharOpt) price += acharOpt.price;

    st.extras.forEach(function (extraId) {
      const ext = tiffinOptions.extras.find(function (e) { return e.id === extraId; });
      if (ext) price += ext.price;
    });

    return price;
  }

  function buildSlotSummaryText(slotId) {
    const slot = todaysMenu.slots[slotId];
    const st = slotCustom[slotId];
    const parts = [];

    const rotiTypeObj = tiffinOptions.rotiTypes.find(function (r) { return r.id === st.rotiType; });
    if (st.rotiCount > 0 || slot.defaultRotiCount > 0) {
      parts.push(st.rotiCount + " " + (rotiTypeObj ? rotiTypeObj.label : "Roti"));
    }

    const spiceObj = tiffinOptions.spiceLevels.find(function (s) { return s.id === st.spice; });
    if (spiceObj) parts.push(spiceObj.label + " spice");

    if (st.salad) parts.push("Salad");

    if (st.achar && st.achar !== "none") {
      const acharObj = tiffinOptions.achar.find(function (a) { return a.id === st.achar; });
      if (acharObj) parts.push(acharObj.label + " achar");
    }

    if (st.extras.length > 0) {
      const extNames = st.extras
        .map(function (id) {
          const found = tiffinOptions.extras.find(function (e) { return e.id === id; });
          return found ? found.label : "";
        })
        .filter(Boolean);
      if (extNames.length) parts.push("Extras: " + extNames.join(", "));
    }

    return parts.join(" · ");
  }

  function getTotals() {
    const activeSlotIds = SLOT_ORDER.filter(function (id) {
      return selectedSlots.has(id) && Boolean(todaysMenu.slots[id]);
    });
    const perDayTotal = activeSlotIds.reduce(function (sum, id) {
      return sum + calculateSlotPrice(id);
    }, 0);
    const dayNums = DAY_ORDER.filter(function (d) { return planState.selectedDays.has(d); });
    const scheduledDays = countScheduledDaysInRange(planState.startDate, planState.planType, dayNums);
    return {
      activeSlotIds: activeSlotIds,
      perDayTotal: perDayTotal,
      scheduledDays: scheduledDays,
      grandTotal: perDayTotal * scheduledDays
    };
  }

  /* ------------------------------------------------------------------------
     PHOTO LOADER (reuses images.js / assets/data/images.js + beige circle fallback)
     ------------------------------------------------------------------------ */
  function renderCircleFallback(mediaEl, label) {
    if (mediaEl.querySelector(".slot-circle-fallback")) return;
    const circle = document.createElement("span");
    circle.className = "slot-circle-fallback";
    circle.textContent = (String(label || "M").trim().charAt(0) || "M").toUpperCase();
    circle.setAttribute("aria-label", label + " photo placeholder");
    mediaEl.appendChild(circle);
  }

  async function attachSlotPhoto(mediaEl, slot) {
    let url = slot.imageUrl || null;
    if (!url && typeof getPhoto === "function" && slot.imageQuery) {
      url = await getPhoto(slot.imageQuery, "medium");
    }
    if (!url && typeof IMAGES === "object" && IMAGES !== null && IMAGES[slot.imageKey]) {
      url = IMAGES[slot.imageKey];
    }
    if (!url) {
      renderCircleFallback(mediaEl, slot.title);
      return;
    }
    const img = document.createElement("img");
    img.alt = slot.title + " — Today's meal";
    img.loading = "lazy";
    img.style.objectFit = "cover";
    let failed = false;
    img.onerror = function () {
      if (failed) return;
      failed = true;
      img.onerror = null;
      img.remove();
      renderCircleFallback(mediaEl, slot.title);
    };
    img.src = url;
    mediaEl.appendChild(img);
  }

  /* ------------------------------------------------------------------------
     RENDER: SLOT TABS, MEAL CARDS, DELIVERY SLOTS, SUMMARY
     ------------------------------------------------------------------------ */
  function isSlotClosed(slot) {
    if (!slot || typeof MomsMagicDelivery === "undefined" || typeof MomsMagicDelivery.isSlotClosedForDate !== "function") {
      return false;
    }
    const windows = Array.isArray(slot.deliverySlots) && slot.deliverySlots.length
      ? slot.deliverySlots
      : (typeof MomsMagicDelivery.getDefaultDeliveryWindows === "function" ? MomsMagicDelivery.getDefaultDeliveryWindows(slot.id) : []);
    return MomsMagicDelivery.isSlotClosedForDate(planState.startDate, windows);
  }

  function renderSlotTabs() {
    slotTabsEl.innerHTML = "";

    SLOT_ORDER.forEach(function (slotId) {
      const slot = todaysMenu.slots[slotId];
      if (!slot) return;
      const isSoldOut = slot.availablePortions !== null && slot.availablePortions <= 0;
      const isClosed = !isSoldOut && isSlotClosed(slot);
      const isDisabled = isSoldOut || isClosed;
      if (isDisabled && selectedSlots.has(slotId)) {
        selectedSlots.delete(slotId);
      }

      const label = document.createElement("label");
      label.className = "slot-tab" + (selectedSlots.has(slotId) ? " is-selected" : "") + (isDisabled ? " is-sold-out" : "");

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "slot-tab__checkbox";
      checkbox.checked = !isDisabled && selectedSlots.has(slotId);
      checkbox.disabled = isDisabled;
      checkbox.setAttribute("aria-label", "Include " + slot.title + " in your plan" + (isSoldOut ? " (sold out)" : isClosed ? " (ordering closed — 2-hour cutoff passed)" : ""));
      checkbox.addEventListener("change", function () {
        if (isDisabled) return;
        if (checkbox.checked) {
          selectedSlots.add(slotId);
        } else {
          selectedSlots.delete(slotId);
        }
        slotsErrorEl.textContent = "";
        confirmationBox.hidden = true;
        renderSlotTabs();
        renderMealCards();
        populateDeliveryTimes();
        updateSummary();
      });

      const textWrap = document.createElement("span");
      textWrap.className = "slot-tab__text";

      const title = document.createElement("span");
      title.className = "slot-tab__title";
      title.textContent = slot.title;

      const price = document.createElement("span");
      price.className = "slot-tab__price";
      price.textContent = isSoldOut
        ? "Sold out"
        : isClosed
          ? "Ordering closed (2 hr cutoff)"
          : formatINR(slot.basePrice) + " base" + (slot.availablePortions != null ? " · " + slot.availablePortions + " left" : "");

      textWrap.appendChild(title);
      textWrap.appendChild(price);

      label.appendChild(checkbox);
      label.appendChild(textWrap);
      slotTabsEl.appendChild(label);
    });
  }

  function renderMealCards() {
    mealCardsEl.innerHTML = "";
    const activeIds = SLOT_ORDER.filter(function (id) { return selectedSlots.has(id); });

    if (activeIds.length === 0) {
      const empty = document.createElement("div");
      empty.className = "no-slots-card";
      empty.innerHTML =
        '<p class="no-slots-card__title">No meal slots selected</p>' +
        '<p class="no-slots-card__text">Check at least one available slot above to see today\'s meal and customise it.</p>';
      mealCardsEl.appendChild(empty);
      return;
    }

    activeIds.forEach(function (slotId) {
      const slot = todaysMenu.slots[slotId];
      const st = slotCustom[slotId];

      const card = document.createElement("article");
      card.className = "meal-slot-card";
      card.setAttribute("data-slot-card", slotId);

      /* Top: photo + meal overview */
      const top = document.createElement("div");
      top.className = "meal-slot-card__top";

      const media = document.createElement("div");
      media.className = "meal-slot-card__media";
      attachSlotPhoto(media, slot);

      const info = document.createElement("div");
      info.className = "meal-slot-card__info";

      const head = document.createElement("div");
      head.className = "meal-slot-card__head";

      const titleGroup = document.createElement("div");
      const eyebrow = document.createElement("span");
      eyebrow.className = "meal-slot-card__eyebrow";
      eyebrow.textContent = "Today's meal";
      const h2 = document.createElement("h2");
      h2.className = "meal-slot-card__title";
      h2.textContent = slot.title;
      const partner = document.createElement("p");
      partner.className = "meal-slot-card__partner";
      partner.textContent = todaysMenu.partnerLabel || "Home chef partner";
      titleGroup.appendChild(eyebrow);
      titleGroup.appendChild(h2);
      titleGroup.appendChild(partner);
      if (slot.description) {
        const desc = document.createElement("p");
        desc.className = "meal-slot-card__partner";
        desc.textContent = slot.description;
        titleGroup.appendChild(desc);
      }

      const priceBox = document.createElement("div");
      priceBox.className = "meal-slot-card__price-box";
      const priceLabel = document.createElement("span");
      priceLabel.className = "meal-slot-card__price-label";
      priceLabel.textContent = "Base price";
      const basePriceEl = document.createElement("strong");
      basePriceEl.className = "meal-slot-card__base-price";
      basePriceEl.textContent = formatINR(slot.basePrice);
      priceBox.appendChild(priceLabel);
      priceBox.appendChild(basePriceEl);

      head.appendChild(titleGroup);
      head.appendChild(priceBox);

      const itemsList = document.createElement("ul");
      itemsList.className = "meal-items-list";
      slot.items.forEach(function (it) {
        const li = document.createElement("li");
        li.className = "meal-item-chip";
        const nameSpan = document.createElement("span");
        nameSpan.textContent = it.name;
        const qtySpan = document.createElement("span");
        qtySpan.className = "meal-item-chip__qty";
        qtySpan.textContent = "(" + it.quantity + ")";
        li.appendChild(nameSpan);
        li.appendChild(qtySpan);
        itemsList.appendChild(li);
      });

      info.appendChild(head);
      info.appendChild(itemsList);

      top.appendChild(media);
      top.appendChild(info);

      /* Bottom: independent customisation panel */
      const panel = document.createElement("div");
      panel.className = "meal-custom-panel";

      const pHead = document.createElement("div");
      pHead.className = "meal-custom-panel__header";
      const pTitle = document.createElement("h3");
      pTitle.className = "meal-custom-panel__title";
      pTitle.textContent = "Customise " + slot.title;
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "reset-slot-btn";
      resetBtn.textContent = "Reset to today's meal";
      resetBtn.addEventListener("click", function () {
        slotCustom[slotId] = createDefaultSlotState(slot);
        confirmationBox.hidden = true;
        renderMealCards();
        updateSummary();
        showToast(slot.title + " reset to today's meal");
      });
      pHead.appendChild(pTitle);
      pHead.appendChild(resetBtn);
      panel.appendChild(pHead);

      const grid = document.createElement("div");
      grid.className = "custom-grid";

      /* 1. Roti / Chapati type + count stepper */
      const rotiBlock = document.createElement("div");
      rotiBlock.className = "custom-block";
      const rotiLabel = document.createElement("span");
      rotiLabel.className = "tiffin-label";
      rotiLabel.textContent = "Roti / Chapati";
      rotiBlock.appendChild(rotiLabel);

      const rotiRow = document.createElement("div");
      rotiRow.className = "roti-controls";

      const rotiTypesWrap = document.createElement("div");
      rotiTypesWrap.className = "segmented-pills";
      tiffinOptions.rotiTypes.forEach(function (opt) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "seg-btn" + (st.rotiType === opt.id ? " is-selected" : "");
        b.textContent = opt.label;
        b.setAttribute("aria-pressed", String(st.rotiType === opt.id));
        b.addEventListener("click", function () {
          st.rotiType = opt.id;
          confirmationBox.hidden = true;
          renderMealCards();
          updateSummary();
        });
        rotiTypesWrap.appendChild(b);
      });

      const stepper = document.createElement("div");
      stepper.className = "slot-stepper";
      stepper.setAttribute("role", "group");
      stepper.setAttribute("aria-label", slot.title + " roti count");

      const dec = document.createElement("button");
      dec.type = "button";
      dec.className = "slot-stepper__btn";
      dec.textContent = "−";
      dec.disabled = st.rotiCount <= tiffinOptions.rotiCount.min;
      dec.setAttribute("aria-label", "Decrease roti count for " + slot.title);
      dec.addEventListener("click", function () {
        if (st.rotiCount > tiffinOptions.rotiCount.min) {
          st.rotiCount -= 1;
          confirmationBox.hidden = true;
          renderMealCards();
          updateSummary();
        }
      });

      const countEl = document.createElement("span");
      countEl.className = "slot-stepper__value";
      countEl.textContent = String(st.rotiCount);

      const inc = document.createElement("button");
      inc.type = "button";
      inc.className = "slot-stepper__btn";
      inc.textContent = "+";
      inc.disabled = st.rotiCount >= tiffinOptions.rotiCount.max;
      inc.setAttribute("aria-label", "Increase roti count for " + slot.title);
      inc.addEventListener("click", function () {
        if (st.rotiCount < tiffinOptions.rotiCount.max) {
          st.rotiCount += 1;
          confirmationBox.hidden = true;
          renderMealCards();
          updateSummary();
        }
      });

      stepper.appendChild(dec);
      stepper.appendChild(countEl);
      stepper.appendChild(inc);
      rotiRow.appendChild(rotiTypesWrap);
      rotiRow.appendChild(stepper);
      rotiBlock.appendChild(rotiRow);

      const rotiHint = document.createElement("span");
      rotiHint.className = "roti-hint";
      rotiHint.textContent =
        "Default " +
        slot.defaultRotiCount +
        " included (+" +
        formatINR(tiffinOptions.rotiCount.pricePerExtra) +
        " each extra, placeholder)";
      rotiBlock.appendChild(rotiHint);
      grid.appendChild(rotiBlock);

      /* 2. Spice level segmented control */
      const spiceBlock = document.createElement("div");
      spiceBlock.className = "custom-block";
      const spiceLabel = document.createElement("span");
      spiceLabel.className = "tiffin-label";
      spiceLabel.textContent = "Spice Level";
      const spiceWrap = document.createElement("div");
      spiceWrap.className = "segmented-pills";
      spiceWrap.setAttribute("role", "group");
      spiceWrap.setAttribute("aria-label", slot.title + " spice level");

      tiffinOptions.spiceLevels.forEach(function (opt) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "seg-btn" + (st.spice === opt.id ? " is-selected" : "");
        b.textContent = opt.label;
        b.setAttribute("aria-pressed", String(st.spice === opt.id));
        b.addEventListener("click", function () {
          st.spice = opt.id;
          confirmationBox.hidden = true;
          renderMealCards();
          updateSummary();
        });
        spiceWrap.appendChild(b);
      });

      spiceBlock.appendChild(spiceLabel);
      spiceBlock.appendChild(spiceWrap);
      grid.appendChild(spiceBlock);

      /* 3. Salad toggle */
      const saladBlock = document.createElement("div");
      saladBlock.className = "custom-block";
      const saladLabel = document.createElement("span");
      saladLabel.className = "tiffin-label";
      saladLabel.textContent = "Salad (+" + formatINR(tiffinOptions.salad.price) + ")";
      const saladWrap = document.createElement("div");
      saladWrap.className = "segmented-pills";
      [
        { val: true, label: "Yes" },
        { val: false, label: "No" }
      ].forEach(function (opt) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "seg-btn" + (st.salad === opt.val ? " is-selected" : "");
        b.textContent = opt.label;
        b.setAttribute("aria-pressed", String(st.salad === opt.val));
        b.addEventListener("click", function () {
          st.salad = opt.val;
          confirmationBox.hidden = true;
          renderMealCards();
          updateSummary();
        });
        saladWrap.appendChild(b);
      });
      saladBlock.appendChild(saladLabel);
      saladBlock.appendChild(saladWrap);
      grid.appendChild(saladBlock);

      /* 4. Achar (pickle) radio choice */
      const acharBlock = document.createElement("div");
      acharBlock.className = "custom-block";
      const acharLabel = document.createElement("span");
      acharLabel.className = "tiffin-label";
      acharLabel.textContent = "Achar (Pickle)";
      const acharWrap = document.createElement("div");
      acharWrap.className = "choice-grid";
      tiffinOptions.achar.forEach(function (opt) {
        const lbl = document.createElement("label");
        lbl.className = "choice-chip";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "achar-" + slotId;
        radio.value = opt.id;
        radio.checked = st.achar === opt.id;
        radio.addEventListener("change", function () {
          st.achar = opt.id;
          confirmationBox.hidden = true;
          renderMealCards();
          updateSummary();
        });
        const nameSpan = document.createElement("span");
        nameSpan.textContent = opt.label;
        lbl.appendChild(radio);
        lbl.appendChild(nameSpan);
        if (opt.price > 0) {
          const pSpan = document.createElement("span");
          pSpan.className = "choice-chip__price";
          pSpan.textContent = "+" + formatINR(opt.price);
          lbl.appendChild(pSpan);
        }
        acharWrap.appendChild(lbl);
      });
      acharBlock.appendChild(acharLabel);
      acharBlock.appendChild(acharWrap);
      grid.appendChild(acharBlock);

      panel.appendChild(grid);

      /* 5. Extra items checkboxes */
      const extrasBlock = document.createElement("div");
      extrasBlock.className = "custom-block";
      const extrasLabel = document.createElement("span");
      extrasLabel.className = "tiffin-label";
      extrasLabel.textContent = "Extra Items (placeholder prices)";
      const extrasWrap = document.createElement("div");
      extrasWrap.className = "choice-grid";
      tiffinOptions.extras.forEach(function (opt) {
        const lbl = document.createElement("label");
        lbl.className = "choice-chip";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = opt.id;
        cb.checked = st.extras.includes(opt.id);
        cb.addEventListener("change", function () {
          if (cb.checked) {
            if (!st.extras.includes(opt.id)) st.extras.push(opt.id);
          } else {
            st.extras = st.extras.filter(function (id) { return id !== opt.id; });
          }
          confirmationBox.hidden = true;
          renderMealCards();
          updateSummary();
        });
        const nameSpan = document.createElement("span");
        nameSpan.textContent = opt.label;
        const pSpan = document.createElement("span");
        pSpan.className = "choice-chip__price";
        pSpan.textContent = "+" + formatINR(opt.price);
        lbl.appendChild(cb);
        lbl.appendChild(nameSpan);
        lbl.appendChild(pSpan);
        extrasWrap.appendChild(lbl);
      });
      extrasBlock.appendChild(extrasLabel);
      extrasBlock.appendChild(extrasWrap);
      panel.appendChild(extrasBlock);

      /* Per-slot customised total */
      const subRow = document.createElement("div");
      subRow.className = "slot-subtotal-row";
      const subLabel = document.createElement("span");
      subLabel.textContent = slot.title + " customised total";
      const subVal = document.createElement("strong");
      subVal.textContent = formatINR(calculateSlotPrice(slotId));
      subRow.appendChild(subLabel);
      subRow.appendChild(subVal);
      panel.appendChild(subRow);

      card.appendChild(top);
      card.appendChild(panel);
      mealCardsEl.appendChild(card);
    });
  }

  function populateDeliveryTimes() {
    if (!deliveryTimeSelect) return;
    const prev = deliveryTimeSelect.value;
    deliveryTimeSelect.innerHTML = "";
    const activeIds = SLOT_ORDER.filter(function (id) { return selectedSlots.has(id); });
    const slotsToShow = [];

    if (activeIds.length === 1) {
      const slot = todaysMenu.slots[activeIds[0]];
      if (slot && Array.isArray(slot.deliverySlots)) {
        slot.deliverySlots.forEach(function (s) { slotsToShow.push(s); });
      }
    } else if (activeIds.length > 1) {
      slotsToShow.push("Per-slot standard windows (to be confirmed)");
      activeIds.forEach(function (id) {
        const slot = todaysMenu.slots[id];
        if (slot && slot.deliverySlots && slot.deliverySlots[0]) {
          slotsToShow.push(slot.title + ": " + slot.deliverySlots[0]);
        }
      });
    } else {
      slotsToShow.push("Available slots (to be confirmed)");
    }

    slotsToShow.forEach(function (text) {
      const opt = document.createElement("option");
      opt.value = text;
      opt.textContent = text;
      deliveryTimeSelect.appendChild(opt);
    });

    planState.deliveryTime = slotsToShow.includes(prev) ? prev : slotsToShow[0];
    deliveryTimeSelect.value = planState.deliveryTime;
  }

  function updateSummary() {
    const totals = getTotals();
    summarySlotsEl.innerHTML = "";

    if (totals.activeSlotIds.length === 0) {
      const p = document.createElement("p");
      p.className = "summary-empty-slots";
      p.textContent = "Select at least one meal slot above.";
      summarySlotsEl.appendChild(p);
    } else {
      totals.activeSlotIds.forEach(function (id) {
        const slot = todaysMenu.slots[id];
        const item = document.createElement("div");
        item.className = "summary-slot-item";

        const top = document.createElement("div");
        top.className = "summary-slot-item__top";
        const name = document.createElement("span");
        name.className = "summary-slot-item__name";
        name.textContent = slot.title;
        const price = document.createElement("span");
        price.className = "summary-slot-item__price";
        price.textContent = formatINR(calculateSlotPrice(id));
        top.appendChild(name);
        top.appendChild(price);

        const details = document.createElement("p");
        details.className = "summary-slot-item__details";
        details.textContent = buildSlotSummaryText(id);

        item.appendChild(top);
        item.appendChild(details);
        summarySlotsEl.appendChild(item);
      });
    }

    summaryTotalEl.textContent = formatINR(totals.grandTotal);
    if (planState.planType === "one-day") {
      summaryPriceNote.textContent = "1 day · Delivery included · server-verified";
    } else {
      summaryPriceNote.textContent =
        totals.scheduledDays +
        (totals.scheduledDays === 1 ? " day" : " days") +
        " × " +
        formatINR(totals.perDayTotal) +
        "/day · Delivery included";
    }

    if (mobileSummaryCount) {
      mobileSummaryCount.textContent =
        totals.activeSlotIds.length + (totals.activeSlotIds.length === 1 ? " slot" : " slots");
    }
    if (mobileSummaryTotal) {
      mobileSummaryTotal.textContent = formatINR(totals.grandTotal);
    }
  }

  /* ------------------------------------------------------------------------
     PLAN HISTORY (#my-plan backed by Supabase public.tiffin_subscriptions)
     ------------------------------------------------------------------------ */
  function formatSavedSlotSummary(s) {
    const parts = [];
    if (typeof s.roti_count === "number" && s.roti_type) {
      parts.push(s.roti_count + " " + s.roti_type);
    }
    if (s.spice_level) {
      parts.push(s.spice_level + " spice");
    }
    if (s.salad) parts.push("Salad");
    if (s.achar_id && s.achar_id !== "none") {
      parts.push(s.achar_id + " achar");
    }
    if (Array.isArray(s.extra_ids) && s.extra_ids.length > 0) {
      parts.push("Extras: " + s.extra_ids.join(", "));
    }
    return (s.title || s.slot || "Meal") + (parts.length ? " (" + parts.join(" · ") + ")" : "");
  }

  function renderPlanHistoryList(plans, user) {
    myPlanList.innerHTML = "";
    if (!plans || plans.length === 0) {
      myPlanEmpty.textContent = "No active tiffin plan";
      myPlanEmpty.hidden = false;
      myPlanList.hidden = true;
      return;
    }

    myPlanEmpty.hidden = true;
    myPlanList.hidden = false;

    const PLAN_LABELS = {
      "one-day": "One day",
      weekly: "Weekly",
      monthly: "Monthly"
    };

    plans.forEach(function (plan) {
      const card = document.createElement("div");
      card.className = "history-item";

      const top = document.createElement("div");
      top.className = "history-item__top";
      const dateEl = document.createElement("span");
      dateEl.className = "history-item__date";
      dateEl.textContent =
        (plan.plan_code ? plan.plan_code + " · " : "") +
        formatTimestampIST(plan.created_at);
      const totalEl = document.createElement("span");
      totalEl.className = "history-item__total";
      totalEl.textContent = formatINR(plan.total_price || 0);
      top.appendChild(dateEl);
      top.appendChild(totalEl);

      const statusRow = document.createElement("div");
      statusRow.className = "history-item__status-row";
      const statusKey = String(plan.status || "pending").toLowerCase();
      const statusBadge = document.createElement("span");
      statusBadge.className = "history-item__status history-item__status--" + statusKey;
      statusBadge.textContent =
        typeof MomsMagicTiffinAPI !== "undefined"
          ? MomsMagicTiffinAPI.formatPlanStatusLabel(statusKey)
          : statusKey;
      const payNote = document.createElement("span");
      payNote.className = "history-item__payment";
      payNote.textContent = "Cash on Delivery · Delivery included";
      statusRow.appendChild(statusBadge);
      statusRow.appendChild(payNote);

      const itemsEl = document.createElement("p");
      itemsEl.className = "history-item__items";
      if (Array.isArray(plan.slots) && plan.slots.length > 0) {
        itemsEl.textContent = plan.slots.map(formatSavedSlotSummary).join(" · ");
      } else {
        itemsEl.textContent = "Daily Tiffin plan";
      }

      const daysText =
        plan.plan_type === "one-day"
          ? "1 day"
          : (plan.scheduled_days || 1) +
            " days × " +
            formatINR(plan.per_day_price || 0) +
            "/day" +
            (Array.isArray(plan.weekdays) && plan.weekdays.length
              ? " (" +
                DAY_ORDER.filter(function (d) { return plan.weekdays.includes(d); })
                  .map(function (d) { return DAY_NAMES[d]; })
                  .join(", ") +
                ")"
              : "");

      const metaEl = document.createElement("p");
      metaEl.className = "history-item__meta";
      metaEl.textContent =
        (PLAN_LABELS[plan.plan_type] || plan.plan_type || "Plan") +
        " · Starts " +
        formatDisplayDate(plan.start_date) +
        " · " +
        daysText +
        (plan.delivery_time ? " · " + plan.delivery_time : "");

      const addrEl = document.createElement("p");
      addrEl.className = "history-item__meta";
      addrEl.textContent = "Delivery address: " + (plan.delivery_address || "");

      card.appendChild(top);
      card.appendChild(statusRow);
      card.appendChild(itemsEl);
      card.appendChild(metaEl);
      card.appendChild(addrEl);

      // Payment method / status badge + inline UTR reference submission for UPI plans
      const tPayMethod = String(plan.payment_method || "cod").toLowerCase();
      const tPayStatus = String(plan.payment_status || "pending").toLowerCase();
      const tIsDemo = Boolean(plan.is_demo_payment);
      const tPayHelper = typeof MomsMagicPayment !== "undefined" ? MomsMagicPayment : null;
      const tPayRow = document.createElement("div");
      tPayRow.className = "mm-pay-badge-row";
      tPayRow.style.marginTop = "0.45rem";
      const tMethodB = document.createElement("span");
      tMethodB.className = "mm-pay-badge";
      tMethodB.textContent = tPayHelper
        ? tPayHelper.formatPaymentMethodLabel(tPayMethod, tIsDemo)
        : (tPayMethod === "upi" ? "UPI" : "Cash on Delivery");
      const tStatusB = document.createElement("span");
      tStatusB.className =
        "mm-pay-badge " +
        (tPayStatus === "paid"
          ? "mm-pay-badge--paid"
          : tPayStatus === "awaiting_verification"
            ? "mm-pay-badge--await"
            : tPayStatus === "rejected"
              ? "mm-pay-badge--danger"
              : "");
      tStatusB.textContent = tPayHelper
        ? tPayHelper.formatPaymentStatusLabel(tPayStatus, tPayMethod)
        : tPayStatus;
      tPayRow.appendChild(tMethodB);
      tPayRow.appendChild(tStatusB);
      if (tIsDemo) {
        const dTag = document.createElement("span");
        dTag.className = "mm-demo-pill";
        dTag.textContent = "DEMO";
        tPayRow.appendChild(dTag);
      }
      card.appendChild(tPayRow);

      if (plan.upi_reference) {
        const rMeta = document.createElement("p");
        rMeta.className = "history-item__meta";
        rMeta.textContent = "UPI Reference: " + plan.upi_reference;
        card.appendChild(rMeta);
      }
      if (plan.payment_verification_note && (tPayStatus === "rejected" || tPayStatus === "refunded")) {
        const vMeta = document.createElement("p");
        vMeta.className = "history-item__meta";
        vMeta.textContent = (tPayStatus === "refunded" ? "Refund note: " : "Verification note: ") + plan.payment_verification_note;
        card.appendChild(vMeta);
      }
      if (
        tPayMethod === "upi" &&
        statusKey !== "cancelled" &&
        statusKey !== "completed" &&
        (tPayStatus === "pending" || tPayStatus === "rejected" || tPayStatus === "awaiting_verification")
      ) {
        const uBox = document.createElement("div");
        uBox.className = "mm-utr-submit-box";
        const uLbl = document.createElement("span");
        uLbl.className = "history-item__meta";
        uLbl.textContent = tIsDemo
          ? "Submit Demo Transaction Reference (no real money):"
          : "Submit UPI / UTR Reference for verification:";
        const uRow = document.createElement("div");
        uRow.className = "mm-utr-submit-row";
        const uIn = document.createElement("input");
        uIn.type = "text";
        uIn.className = "tiffin-input";
        uIn.maxLength = 40;
        uIn.placeholder = tIsDemo ? "e.g., DEMO-123456" : "e.g., 436512345678";
        uIn.value = plan.upi_reference || "";
        const uBtn = document.createElement("button");
        uBtn.type = "button";
        uBtn.className = "order-btn order-btn--primary order-btn--sm";
        uBtn.textContent = "Submit Ref";
        const uErr = document.createElement("p");
        uErr.className = "tiffin-inline-error";
        uErr.setAttribute("role", "alert");

        uBtn.addEventListener("click", async function () {
          uErr.textContent = "";
          const rv = uIn.value.trim();
          if (!rv || (tPayHelper && !tPayHelper.isValidUpiRef(rv))) {
            uErr.textContent = "Enter a valid reference (6–40 letters, digits, ., _, or -).";
            return;
          }
          uBtn.disabled = true;
          uBtn.textContent = "Submitting...";
          try {
            await MomsMagicTiffinAPI.submitPaymentReference(plan.id, rv);
            showToast("Payment reference submitted for verification.");
            await renderPlanHistory(user);
          } catch (err) {
            uErr.textContent = (err && err.message) || "Could not submit reference.";
            uBtn.disabled = false;
            uBtn.textContent = "Submit Ref";
          }
        });
        uRow.appendChild(uIn);
        if (tIsDemo && tPayHelper) {
          const gBtn = document.createElement("button");
          gBtn.type = "button";
          gBtn.className = "mm-upi-gen-btn";
          gBtn.textContent = "Generate Demo Ref";
          gBtn.addEventListener("click", function () {
            uIn.value = tPayHelper.generateDemoUpiRef("TDEMO");
            uErr.textContent = "";
          });
          uRow.appendChild(gBtn);
        }
        uRow.appendChild(uBtn);
        uBox.appendChild(uLbl);
        uBox.appendChild(uRow);
        uBox.appendChild(uErr);
        card.appendChild(uBox);
      }

      if (plan.pause_from && plan.pause_to) {
        const pauseNote = document.createElement("p");
        pauseNote.className = "history-item__pause-note";
        const pauseLbl =
          typeof MomsMagicTiffinAPI !== "undefined"
            ? MomsMagicTiffinAPI.formatPauseStatusLabel(plan.pause_status)
            : plan.pause_status || "";
        const extText =
          Number(plan.extended_days) > 0
            ? " · Extended +" + plan.extended_days + " day(s)" + (plan.extended_end_date ? " (ends " + formatDisplayDate(plan.extended_end_date) + ")" : "") + " at ₹0 extra"
            : "";
        pauseNote.textContent =
          "Pause / skip: " +
          formatDisplayDate(plan.pause_from) +
          " to " +
          formatDisplayDate(plan.pause_to) +
          (pauseLbl ? " (" + pauseLbl + ")" : "") +
          extText;
        card.appendChild(pauseNote);
      }

      if (plan.settlement_amount != null) {
        const settleNote = document.createElement("p");
        settleNote.className = "history-item__meta";
        const collected = Number(plan.amount_collected) || 0;
        const bal = plan.balance_due != null ? Number(plan.balance_due) : (Number(plan.settlement_amount) - collected);
        const balText = bal < 0
          ? "Credit owed: " + formatINR(Math.abs(bal))
          : bal > 0
            ? "Balance due: " + formatINR(bal)
            : "Settled (₹0 balance)";
        settleNote.textContent =
          "COD settlement: " + formatINR(plan.settlement_amount) +
          " (" + (Number(plan.delivered_days) || 0) + " delivered day(s) × " + formatINR(plan.per_day_price || 0) + ")" +
          " · Collected: " + formatINR(collected) +
          " · " + balText;
        card.appendChild(settleNote);
      }

      const billWrap = document.createElement("div");
      billWrap.className = "history-item__actions";
      billWrap.style.marginBottom = statusKey !== "cancelled" && statusKey !== "completed" ? "0.45rem" : "0";
      const viewBillBtn = document.createElement("button");
      viewBillBtn.type = "button";
      viewBillBtn.className = "order-btn order-btn--soft order-btn--sm";
      viewBillBtn.textContent = "View Bill";
      viewBillBtn.addEventListener("click", function () {
        if (typeof MomsMagicBill !== "undefined") {
          MomsMagicBill.openTiffinBill(plan);
        } else {
          showToast("Digital bill is loading. Please try again.");
        }
      });
      billWrap.appendChild(viewBillBtn);
      card.appendChild(billWrap);

      if (statusKey !== "cancelled" && statusKey !== "completed") {
        const pauseState = String(plan.pause_status || "none").toLowerCase();
        const pauseLocked = pauseState === "requested" || pauseState === "approved";

        const actionsRow = document.createElement("div");
        actionsRow.className = "history-item__actions";

        const pauseToggleBtn = document.createElement("button");
        pauseToggleBtn.type = "button";
        pauseToggleBtn.className = "order-btn order-btn--outline order-btn--sm";
        pauseToggleBtn.disabled = pauseLocked;
        pauseToggleBtn.textContent =
          pauseState === "requested"
            ? "Pause pending review"
            : pauseState === "approved"
              ? "Pause approved"
              : "Pause / Skip";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "order-btn order-btn--outline order-btn--sm history-cancel-btn";
        cancelBtn.textContent = "Cancel plan";

        actionsRow.appendChild(pauseToggleBtn);
        actionsRow.appendChild(cancelBtn);
        card.appendChild(actionsRow);

        const pauseForm = document.createElement("div");
        pauseForm.className = "history-pause-form";
        pauseForm.hidden = true;

        const grid = document.createElement("div");
        grid.className = "history-pause-form__grid";

        const fromWrap = document.createElement("div");
        const fromLabel = document.createElement("label");
        fromLabel.className = "pause-sublabel";
        fromLabel.textContent = "Pause from";
        const fromInput = document.createElement("input");
        fromInput.type = "date";
        fromInput.className = "tiffin-input";
        fromInput.min = getTodayIST();
        fromInput.value = plan.pause_from || "";
        fromWrap.appendChild(fromLabel);
        fromWrap.appendChild(fromInput);

        const toWrap = document.createElement("div");
        const toLabel = document.createElement("label");
        toLabel.className = "pause-sublabel";
        toLabel.textContent = "Pause to";
        const toInput = document.createElement("input");
        toInput.type = "date";
        toInput.className = "tiffin-input";
        toInput.min = getTodayIST();
        toInput.value = plan.pause_to || "";
        toWrap.appendChild(toLabel);
        toWrap.appendChild(toInput);

        grid.appendChild(fromWrap);
        grid.appendChild(toWrap);

        const cutoffHint = document.createElement("p");
        cutoffHint.className = "summary-hint";
        cutoffHint.textContent = "Requests must be submitted before 9:00 PM (IST) the day before delivery.";

        const pauseErr = document.createElement("p");
        pauseErr.className = "tiffin-inline-error";
        pauseErr.setAttribute("role", "alert");

        const btnRow = document.createElement("div");
        btnRow.className = "history-pause-form__buttons";
        const submitPauseBtn = document.createElement("button");
        submitPauseBtn.type = "button";
        submitPauseBtn.className = "order-btn order-btn--primary order-btn--sm";
        submitPauseBtn.textContent = "Save pause request";
        const closePauseBtn = document.createElement("button");
        closePauseBtn.type = "button";
        closePauseBtn.className = "order-btn order-btn--outline order-btn--sm";
        closePauseBtn.textContent = "Close";
        btnRow.appendChild(submitPauseBtn);
        btnRow.appendChild(closePauseBtn);

        pauseForm.appendChild(grid);
        pauseForm.appendChild(cutoffHint);
        pauseForm.appendChild(pauseErr);
        pauseForm.appendChild(btnRow);
        card.appendChild(pauseForm);

        pauseToggleBtn.addEventListener("click", function () {
          pauseErr.textContent = "";
          pauseForm.hidden = !pauseForm.hidden;
        });

        closePauseBtn.addEventListener("click", function () {
          pauseForm.hidden = true;
          pauseErr.textContent = "";
        });

        submitPauseBtn.addEventListener("click", async function () {
          pauseErr.textContent = "";
          const pFrom = fromInput.value;
          const pTo = toInput.value;
          if (!pFrom || !pTo) {
            pauseErr.textContent = "Please select both pause start and end dates.";
            return;
          }
          if (pTo < pFrom) {
            pauseErr.textContent = "Pause end date cannot be before start date.";
            return;
          }
          if (typeof MomsMagicDelivery !== "undefined" && !MomsMagicDelivery.canPauseTiffinDate(pFrom)) {
            pauseErr.textContent = "Cutoff passed for this delivery.";
            return;
          }
          submitPauseBtn.disabled = true;
          submitPauseBtn.textContent = "Saving...";
          try {
            await MomsMagicTiffinAPI.requestPause(plan.id, pFrom, pTo);
            showToast("Pause request saved!");
            await renderPlanHistory(user);
          } catch (err) {
            pauseErr.textContent = (err && err.message) || "Could not save pause request.";
            submitPauseBtn.disabled = false;
            submitPauseBtn.textContent = "Save pause request";
          }
        });

        cancelBtn.addEventListener("click", async function () {
          const codeLabel = plan.plan_code || "this tiffin plan";
          if (!window.confirm("Cancel " + codeLabel + "?")) return;
          cancelBtn.disabled = true;
          cancelBtn.textContent = "Cancelling...";
          try {
            const res = await MomsMagicTiffinAPI.cancelTiffinPlan(plan.id);
            let msg = "Tiffin plan cancelled.";
            if (res && res.settlement_amount != null) {
              const bal = Number(res.balance_due) || 0;
              const balMsg = bal < 0
                ? "Credit owed: " + formatINR(Math.abs(bal))
                : "Balance due: " + formatINR(bal);
              msg = "Plan cancelled. Settlement: " + formatINR(res.settlement_amount) + " (" + balMsg + ").";
            }
            showToast(msg);
            await renderPlanHistory(user);
          } catch (err) {
            showToast((err && err.message) || "Could not cancel plan.");
            cancelBtn.disabled = false;
            cancelBtn.textContent = "Cancel plan";
          }
        });
      }

      myPlanList.appendChild(card);
    });
  }

  async function renderPlanHistory(user) {
    if (!myPlanSection || !myPlanEmpty || !myPlanList) return;
    const isHashTarget = window.location.hash === "#my-plan";

    if (!user && !isHashTarget) {
      myPlanSection.hidden = true;
      return;
    }

    myPlanSection.hidden = false;
    if (!user) {
      if (myPlanSubtitle) {
        myPlanSubtitle.textContent = "Log in to view, pause/skip, or cancel your Daily Tiffin plans";
      }
      myPlanList.hidden = true;
      myPlanList.innerHTML = "";
      myPlanEmpty.textContent = "Log in to see your saved tiffin plans.";
      myPlanEmpty.hidden = false;
      return;
    }

    if (myPlanSubtitle) {
      myPlanSubtitle.textContent = "Saved Daily Tiffin plans for " + (user.email || "your account");
    }

    if (typeof MomsMagicTiffinAPI === "undefined") {
      myPlanList.hidden = true;
      myPlanEmpty.textContent = "Tiffin plan history is not configured yet.";
      myPlanEmpty.hidden = false;
      return;
    }

    myPlanEmpty.hidden = true;
    myPlanList.hidden = false;
    if (typeof MomsMagicMenuAPI !== "undefined") {
      MomsMagicMenuAPI.renderStatusCard(myPlanList, {
        state: "loading",
        title: "Loading your tiffin plans..."
      });
    } else {
      myPlanList.textContent = "Loading your tiffin plans...";
    }

    try {
      const plans = await MomsMagicTiffinAPI.listMyTiffinPlans();
      renderPlanHistoryList(plans, user);
    } catch (err) {
      const msg = (err && err.message) || "Could not load your tiffin plans. Please try again.";
      if (typeof MomsMagicMenuAPI !== "undefined") {
        MomsMagicMenuAPI.renderStatusCard(myPlanList, {
          state: "error",
          title: "Could not load My Tiffin Plan",
          message: msg,
          onRetry: function () { renderPlanHistory(user); }
        });
      } else {
        myPlanList.hidden = true;
        myPlanEmpty.textContent = msg;
        myPlanEmpty.hidden = false;
      }
    }
  }

  /* ------------------------------------------------------------------------
     MOBILE BOTTOM SHEET CONTROLS
     ------------------------------------------------------------------------ */
  function openSummarySheet() {
    if (!summaryWrap) return;
    summaryWrap.classList.add("is-open");
    if (summaryBackdrop) summaryBackdrop.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeSummarySheet() {
    if (!summaryWrap) return;
    summaryWrap.classList.remove("is-open");
    if (summaryBackdrop) summaryBackdrop.hidden = true;
    document.body.style.overflow = "";
  }

  /* ------------------------------------------------------------------------
     EVENT LISTENERS
     ------------------------------------------------------------------------ */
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

  if (locationInput) {
    locationInput.addEventListener("change", function () {
      if (locationInput.value.trim() && addressInput && !addressInput.value.trim()) {
        addressInput.value = locationInput.value.trim();
        addressErrorEl.textContent = "";
      }
    });
  }

  if (searchInput) {
    searchInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && searchInput.value.trim()) {
        window.location.href = "explore.html";
      }
    });
  }

  if (mobileSummaryOpenBtn) mobileSummaryOpenBtn.addEventListener("click", openSummarySheet);
  if (summaryCloseBtn) summaryCloseBtn.addEventListener("click", closeSummarySheet);
  if (summaryBackdrop) summaryBackdrop.addEventListener("click", closeSummarySheet);

  if (planTypePills) {
    planTypePills.querySelectorAll("[data-plan]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        planState.planType = btn.getAttribute("data-plan") || "one-day";
        planTypePills.querySelectorAll("[data-plan]").forEach(function (other) {
          const active = other === btn;
          other.classList.toggle("is-selected", active);
          other.setAttribute("aria-checked", String(active));
        });
        if (daysSection) {
          daysSection.hidden = planState.planType === "one-day";
        }
        daysErrorEl.textContent = "";
        confirmationBox.hidden = true;
        updateSummary();
      });
    });
  }

  if (startDateInput) {
    startDateInput.min = todayISO;
    startDateInput.value = todayISO;
    startDateInput.addEventListener("change", function () {
      planState.startDate = startDateInput.value;
      dateErrorEl.textContent = "";
      slotsErrorEl.textContent = "";
      confirmationBox.hidden = true;
      renderSlotTabs();
      renderMealCards();
      populateDeliveryTimes();
      updateSummary();
    });
  }

  if (daysChecklist) {
    daysChecklist.querySelectorAll("input[type='checkbox']").forEach(function (cb) {
      cb.addEventListener("change", function () {
        const dayNum = Number(cb.value);
        if (cb.checked) {
          planState.selectedDays.add(dayNum);
        } else {
          planState.selectedDays.delete(dayNum);
        }
        daysErrorEl.textContent = "";
        confirmationBox.hidden = true;
        updateSummary();
      });
    });
  }

  if (deliveryTimeSelect) {
    deliveryTimeSelect.addEventListener("change", function () {
      planState.deliveryTime = deliveryTimeSelect.value;
    });
  }

  if (addressInput) {
    addressInput.addEventListener("input", function () {
      addressErrorEl.textContent = "";
    });
  }

  if (pauseFromInput) {
    pauseFromInput.min = todayISO;
    pauseFromInput.addEventListener("change", function () {
      planState.pauseFrom = pauseFromInput.value;
      pauseErrorEl.textContent = "";
    });
  }

  if (pauseToInput) {
    pauseToInput.min = todayISO;
    pauseToInput.addEventListener("change", function () {
      planState.pauseTo = pauseToInput.value;
      pauseErrorEl.textContent = "";
    });
  }

  confirmBtn.addEventListener("click", async function () {
    slotsErrorEl.textContent = "";
    dateErrorEl.textContent = "";
    daysErrorEl.textContent = "";
    addressErrorEl.textContent = "";
    pauseErrorEl.textContent = "";
    if (submitErrorEl) submitErrorEl.textContent = "";

    if (!loadUser()) {
      window.location.href = "login.html?next=tiffin.html";
      return;
    }

    let valid = true;
    const totals = getTotals();

    if (totals.activeSlotIds.length === 0) {
      slotsErrorEl.textContent = "Please select at least one meal slot.";
      valid = false;
    }

    const currentTodayIST = getTodayIST();
    if (!planState.startDate || planState.startDate < currentTodayIST) {
      dateErrorEl.textContent = "Start date cannot be in the past (India time).";
      valid = false;
    } else if (totals.activeSlotIds.length > 0 && typeof MomsMagicDelivery !== "undefined" && typeof MomsMagicDelivery.isSlotClosedForDate === "function") {
      const closedNames = totals.activeSlotIds
        .map(function (id) { return todaysMenu.slots[id]; })
        .filter(function (s) { return s && isSlotClosed(s); })
        .map(function (s) { return s.title; });
      if (closedNames.length > 0) {
        slotsErrorEl.textContent = "Ordering is closed for " + closedNames.join(", ") + " on this date (2-hour cutoff before delivery window). Pick a future start date instead.";
        valid = false;
      }
    }

    if (planState.planType !== "one-day" && planState.selectedDays.size === 0) {
      daysErrorEl.textContent = "Please select at least one delivery day.";
      valid = false;
    }

    const addressVal = addressInput ? addressInput.value.trim() : "";
    const tiffinAddrOutside = Boolean(selectedTiffinAddress && selectedTiffinAddress.inLucknow === false);
    const tiffinAddrConfirmedLucknow = Boolean(selectedTiffinAddress && selectedTiffinAddress.inLucknow === true);
    if (!addressVal) {
      addressErrorEl.textContent = "Please select or add a delivery address.";
      valid = false;
    } else if (tiffinAddrOutside) {
      addressErrorEl.textContent = "We currently deliver only in Lucknow. Please select a Lucknow address.";
      valid = false;
    } else if (!tiffinAddrConfirmedLucknow && typeof MomsMagicLocation !== "undefined" && MomsMagicLocation.isDeliveryBlocked()) {
      addressErrorEl.textContent = MomsMagicLocation.getDeliveryBlockMessage();
      valid = false;
    }

    if ((planState.pauseFrom && !planState.pauseTo) || (!planState.pauseFrom && planState.pauseTo)) {
      pauseErrorEl.textContent = "Please choose both pause start and end dates.";
      valid = false;
    } else if (planState.pauseFrom && planState.pauseTo && planState.pauseTo < planState.pauseFrom) {
      pauseErrorEl.textContent = "Pause end date cannot be before start date.";
      valid = false;
    } else if (
      planState.pauseFrom &&
      typeof MomsMagicDelivery !== "undefined" &&
      !MomsMagicDelivery.canPauseTiffinDate(planState.pauseFrom)
    ) {
      pauseErrorEl.textContent = "Cutoff passed for this delivery.";
      valid = false;
    }

    if (tiffinUpiError) tiffinUpiError.textContent = "";
    if (tiffinPayMethod === "upi" && tiffinUpiRef && typeof MomsMagicPayment !== "undefined" && !MomsMagicPayment.isValidUpiRef(tiffinUpiRef)) {
      if (tiffinUpiError) tiffinUpiError.textContent = "Enter a valid UPI reference (6–40 chars) or leave blank to submit later.";
      valid = false;
    }

    if (!valid) return;

    if (typeof MomsMagicTiffinAPI === "undefined") {
      if (submitErrorEl) {
        submitErrorEl.textContent = "Tiffin subscription service is not configured yet.";
      }
      return;
    }

    const currentUser = loadUser();
    const planLabelObj = tiffinOptions.planTypes.find(function (p) { return p.id === planState.planType; });
    const selectedWeekdayNums =
      planState.planType === "one-day"
        ? [1, 2, 3, 4, 5, 6]
        : DAY_ORDER.filter(function (d) { return planState.selectedDays.has(d); });

    const btnLabelSpan = confirmBtn.querySelector("span");
    confirmBtn.disabled = true;
    if (btnLabelSpan) btnLabelSpan.textContent = "Saving plan...";

    try {
      const serverPlan = await MomsMagicTiffinAPI.createTiffinSubscription({
        idempotencyKey: currentIdempotencyKey,
        customerName: currentUser && currentUser.name ? currentUser.name : "",
        customerEmail: currentUser && currentUser.email ? currentUser.email : "",
        deliveryAddress: addressVal,
        deliveryTime: planState.deliveryTime,
        menuDate: todaysMenu.isoDate || currentTodayIST,
        planType: planState.planType,
        startDate: planState.startDate,
        weekdays: selectedWeekdayNums,
        pauseFrom: planState.pauseFrom || "",
        pauseTo: planState.pauseTo || "",
        paymentMethod: tiffinPayMethod,
        upiReference: tiffinPayMethod === "upi" ? tiffinUpiRef : "",
        slots: totals.activeSlotIds.map(function (id) {
          const st = slotCustom[id];
          return {
            slot: id,
            rotiType: st.rotiType,
            rotiCount: st.rotiCount,
            spiceLevel: st.spice,
            salad: st.salad,
            acharId: st.achar,
            extraIds: st.extras.slice()
          };
        })
      });

      resetIdempotencyKey();
      const slotNames = totals.activeSlotIds
        .map(function (id) { return todaysMenu.slots[id] ? todaysMenu.slots[id].title : id; })
        .join(", ");
      const serverDays = Number(serverPlan.scheduled_days) || totals.scheduledDays;
      const serverTotal = Number(serverPlan.total_price) || 0;
      const serverCode = serverPlan.plan_code || "";
      const pMethodUsed = serverPlan.payment_method || tiffinPayMethod || "cod";
      const pDemoUsed = Boolean(serverPlan.is_demo_payment);
      const pHelper = typeof MomsMagicPayment !== "undefined" ? MomsMagicPayment : null;
      const pMethodLabel = pHelper
        ? pHelper.formatPaymentMethodLabel(pMethodUsed, pDemoUsed)
        : (pMethodUsed === "upi" ? "UPI" : "Cash on Delivery");
      const pStatusLabel = pHelper
        ? pHelper.formatPaymentStatusLabel(serverPlan.payment_status, pMethodUsed)
        : (serverPlan.payment_status || "pending");

      tiffinPayMethod = "cod";
      tiffinUpiRef = "";
      if (tiffinUpiPanelCtrl) tiffinUpiPanelCtrl.setRef("");
      syncTiffinPaymentUI();

      confirmationText.textContent =
        (serverCode ? "Plan ID: " + serverCode + " — " : "") +
        slotNames +
        " (" +
        (planLabelObj ? planLabelObj.label : planState.planType) +
        ", " +
        serverDays +
        (serverDays === 1 ? " day" : " days") +
        ") starting " +
        planState.startDate +
        " · Total: " +
        formatINR(serverTotal) +
        " · " + pMethodLabel + " (" + pStatusLabel + ")" +
        (serverPlan.upi_reference ? " · Ref: " + serverPlan.upi_reference : "") +
        " · Status: " +
        MomsMagicTiffinAPI.formatPlanStatusLabel(serverPlan.status) +
        ".";
      if (confirmationNote) {
        confirmationNote.textContent =
          pMethodUsed === "upi"
            ? (pDemoUsed
              ? "DEMO PAYMENT MODE — No real money was transferred. Admin will verify your demo reference."
              : "Manual UPI — Our team will verify your transaction reference shortly.")
            : "Cash on Delivery — final plan total verified on our server.";
      }
      confirmationBox.hidden = false;
      const confBillBtn = document.getElementById("tiffin-confirm-view-bill-btn");
      if (confBillBtn) {
        confBillBtn.hidden = false;
        confBillBtn.onclick = function () {
          if (typeof MomsMagicBill !== "undefined") {
            MomsMagicBill.openTiffinBill(serverPlan);
          } else {
            showToast("Digital bill is loading. Please try again.");
          }
        };
      }
      showToast("Tiffin plan saved!");

      if (currentUser) {
        await renderPlanHistory(currentUser);
      }
    } catch (err) {
      if (submitErrorEl) {
        submitErrorEl.textContent =
          (err && err.message) || "Could not save your tiffin plan. Please try again.";
      }
    } finally {
      confirmBtn.disabled = false;
      if (btnLabelSpan) btnLabelSpan.textContent = "Confirm Subscription";
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    if (summaryWrap && summaryWrap.classList.contains("is-open")) {
      closeSummarySheet();
    }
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
          containerSelector: ".order-nav__actions"
        })
      : loadUser();

  if (guestNoticeEl) {
    guestNoticeEl.hidden = Boolean(activeUser);
  }
  async function loadTiffinMenuFromDatabase() {
    if (typeof MomsMagicMenuAPI !== "undefined") {
      MomsMagicMenuAPI.renderStatusCard(mealCardsEl, {
        state: "loading",
        title: "Loading today's tiffin menu...",
        message: "Fetching today's meal slots from the kitchen."
      });
      if (slotTabsEl) slotTabsEl.innerHTML = "";
      if (confirmBtn) confirmBtn.disabled = true;

      try {
        const result = await MomsMagicMenuAPI.loadTodaysTiffinMenu();
        todaysMenu = result.menu;
        tiffinOptions = result.tiffinOptions || tiffinOptions;

        if (todaysDateLine && todaysMenu.date) {
          todaysDateLine.textContent = "Today's menu, " + todaysMenu.date;
        }
        if (partnerLabelEl && todaysMenu.partnerLabel) {
          partnerLabelEl.textContent = todaysMenu.partnerLabel;
        }

        if (result.slotCount === 0) {
          MomsMagicMenuAPI.renderStatusCard(mealCardsEl, {
            state: "empty",
            title: "Today's tiffin menu isn't published yet",
            message: "No meal slots are listed for " + todaysMenu.date + ". Please check back shortly.",
            onRetry: loadTiffinMenuFromDatabase
          });
          updateSummary();
          return;
        }

        // Reset customisations so default roti counts match the live menu
        Object.keys(slotCustom).forEach(function (k) { delete slotCustom[k]; });
        SLOT_ORDER.forEach(function (slotId) {
          if (todaysMenu.slots[slotId]) {
            slotCustom[slotId] = createDefaultSlotState(todaysMenu.slots[slotId]);
          }
        });
        // Ensure at least one published & in-stock slot is selected if default isn't present
        const activeAvailable = SLOT_ORDER.filter(function (id) {
          const s = todaysMenu.slots[id];
          return Boolean(s) && (s.availablePortions === null || s.availablePortions > 0);
        });
        if (!activeAvailable.some(function (id) { return selectedSlots.has(id); }) && activeAvailable.length > 0) {
          selectedSlots.clear();
          selectedSlots.add(activeAvailable[0]);
        }
        if (confirmBtn) confirmBtn.disabled = activeAvailable.length === 0;
        renderSlotTabs();
        renderMealCards();
        populateDeliveryTimes();
        updateSummary();
      } catch (err) {
        const detail = err && err.code === "42501"
          ? "Database read access isn't enabled yet. Run supabase/migrations/003_grants.sql in Supabase SQL Editor, then click Retry."
          : "Please check your internet connection and try again.";
        MomsMagicMenuAPI.renderStatusCard(mealCardsEl, {
          state: "error",
          title: "Could not load today's tiffin menu",
          message: detail,
          onRetry: loadTiffinMenuFromDatabase
        });
        updateSummary();
      }
      return;
    }

    // Never fall back to stale local sample menu when DB loader is unavailable
    if (confirmBtn) confirmBtn.disabled = true;
    const msgEl = document.createElement("p");
    msgEl.className = "no-slots-card__text";
    msgEl.textContent = "Tiffin menu service is unavailable right now. Please refresh the page.";
    if (mealCardsEl) {
      mealCardsEl.innerHTML = "";
      mealCardsEl.appendChild(msgEl);
    }
    updateSummary();
  }

  /* Shared regular food cart drawer (kept strictly separate from tiffin subscription pricing) */
  const tiffinFoodCart =
    typeof MomsMagicCheckout !== "undefined" && typeof MomsMagicCheckout.mountStandalone === "function"
      ? MomsMagicCheckout.mountStandalone({
          pageName: "tiffin.html",
          openBtns: [
            document.getElementById("cart-open-btn"),
            document.getElementById("cart-open-btn-mobile")
          ].filter(Boolean),
          getUser: loadUser,
          formatINR: formatINR,
          showToast: showToast
        })
      : null;

  /* Shared saved-address card & map editor integration for tiffin subscription */
  const tiffinAddrPickerBtn = document.getElementById("tiffin-open-addr-picker");
  const tiffinSelectedAddrEl = document.getElementById("tiffin-selected-addr");
  let selectedTiffinAddress = null;
  let tiffinCachedAddresses = [];

  function renderTiffinSelectedAddress() {
    if (addressInput) {
      addressInput.value = selectedTiffinAddress ? (selectedTiffinAddress.address || "") : "";
    }
    if (tiffinAddrPickerBtn) {
      tiffinAddrPickerBtn.textContent = selectedTiffinAddress ? "Change Address" : "Add / Choose Address";
    }
    if (!tiffinSelectedAddrEl) return;
    tiffinSelectedAddrEl.innerHTML = "";

    if (!selectedTiffinAddress) {
      const empty = document.createElement("p");
      empty.className = "mm-selected-addr-empty";
      empty.textContent =
        tiffinCachedAddresses.length > 0
          ? "Choose a saved delivery address to continue."
          : "No delivery address selected yet. Choose a saved address or add one on the map.";
      tiffinSelectedAddrEl.appendChild(empty);
      return;
    }

    const card = document.createElement("div");
    card.className = "mm-selected-addr-card";

    const iconWrap = document.createElement("span");
    iconWrap.className = "mm-selected-addr-card__icon";
    if (typeof MomsMagicCheckout !== "undefined" && typeof MomsMagicCheckout.buildAddressIcon === "function") {
      iconWrap.appendChild(MomsMagicCheckout.buildAddressIcon(selectedTiffinAddress.label || "Home"));
    }

    const info = document.createElement("div");
    info.className = "mm-selected-addr-card__info";

    const top = document.createElement("div");
    top.className = "mm-selected-addr-card__top";

    const labelEl = document.createElement("span");
    labelEl.className = "mm-selected-addr-card__label";
    labelEl.textContent = selectedTiffinAddress.label || "Home";
    top.appendChild(labelEl);

    if (selectedTiffinAddress.inLucknow === true) {
      const badge = document.createElement("span");
      badge.className = "mm-addr-badge mm-addr-badge--in";
      badge.textContent = "Lucknow";
      top.appendChild(badge);
    } else if (selectedTiffinAddress.inLucknow === false) {
      const badge = document.createElement("span");
      badge.className = "mm-addr-badge mm-addr-badge--out";
      badge.textContent = "Outside Lucknow";
      top.appendChild(badge);
    }

    const textEl = document.createElement("p");
    textEl.className = "mm-selected-addr-card__text";
    textEl.textContent = selectedTiffinAddress.address || "";

    info.appendChild(top);
    info.appendChild(textEl);

    if (selectedTiffinAddress.name || selectedTiffinAddress.phone) {
      const contactEl = document.createElement("p");
      contactEl.className = "mm-selected-addr-card__contact";
      contactEl.textContent = [selectedTiffinAddress.name, selectedTiffinAddress.phone].filter(Boolean).join(" · ");
      info.appendChild(contactEl);
    }

    card.appendChild(iconWrap);
    card.appendChild(info);
    tiffinSelectedAddrEl.appendChild(card);
  }

  function applyTiffinAddress(addr, syncSharedCart) {
    selectedTiffinAddress = addr || null;
    if (addressErrorEl && addr) addressErrorEl.textContent = "";
    renderTiffinSelectedAddress();
    if (syncSharedCart !== false && tiffinFoodCart && typeof tiffinFoodCart.setSelectedAddress === "function") {
      tiffinFoodCart.setSelectedAddress(addr || null);
    }
  }

  async function refreshTiffinAddresses() {
    const user = loadUser();
    if (!user || typeof MomsMagicOrdersAPI === "undefined") {
      tiffinCachedAddresses = [];
      selectedTiffinAddress = null;
      renderTiffinSelectedAddress();
      return;
    }
    try {
      const list = await MomsMagicOrdersAPI.listAddresses();
      tiffinCachedAddresses = Array.isArray(list) ? list : [];
      let preferredId = null;
      try {
        const draftRaw = localStorage.getItem("momsMagicCheckoutDraft");
        const draft = draftRaw ? JSON.parse(draftRaw) : null;
        if (draft && (!draft.userId || draft.userId === user.id) && draft.selectedAddressId) {
          preferredId = draft.selectedAddressId;
        }
      } catch {}
      const match = preferredId
        ? tiffinCachedAddresses.find(function (a) { return a.id === preferredId; })
        : null;
      if (match) {
        applyTiffinAddress(match, false);
      } else if (tiffinCachedAddresses.length > 0) {
        applyTiffinAddress(tiffinCachedAddresses[0], false);
      } else {
        selectedTiffinAddress = null;
        renderTiffinSelectedAddress();
      }
    } catch {
      renderTiffinSelectedAddress();
    }
  }

  if (tiffinAddrPickerBtn) {
    tiffinAddrPickerBtn.addEventListener("click", function () {
      const user = loadUser();
      if (!user) {
        window.location.href = "login.html?next=tiffin.html";
        return;
      }
      if (typeof MomsMagicAddressManager !== "undefined") {
        MomsMagicAddressManager.openSavedPicker({
          selectedId: selectedTiffinAddress ? selectedTiffinAddress.id : null,
          onSelect: function (addr) {
            if (!addr) return;
            const idx = tiffinCachedAddresses.findIndex(function (a) { return a.id === addr.id; });
            if (idx >= 0) tiffinCachedAddresses[idx] = addr;
            else tiffinCachedAddresses.unshift(addr);
            applyTiffinAddress(addr, true);
          },
          onChange: function (list) {
            tiffinCachedAddresses = Array.isArray(list) ? list : [];
            if (!selectedTiffinAddress && tiffinCachedAddresses.length > 0) {
              applyTiffinAddress(tiffinCachedAddresses[0], true);
            } else if (selectedTiffinAddress) {
              const match = tiffinCachedAddresses.find(function (a) { return a.id === selectedTiffinAddress.id; });
              applyTiffinAddress(match || tiffinCachedAddresses[0] || null, true);
            } else {
              renderTiffinSelectedAddress();
            }
          }
        });
      }
    });
  }

  window.addEventListener("momsMagicAuthChanged", function () {
    refreshTiffinAddresses();
  });

  window.addEventListener("storage", function (e) {
    if (e.key === "momsMagicCheckoutDraft") {
      refreshTiffinAddresses();
    }
  });

  function syncTiffinPaymentUI() {
    const payHelper = typeof MomsMagicPayment !== "undefined" ? MomsMagicPayment : null;
    const isDemo = Boolean(payHelper && payHelper.isDemoMode());
    const upiEnabled = Boolean(payHelper && payHelper.CONFIG && payHelper.CONFIG.upiEnabled);

    if (tiffinUpiOpt) tiffinUpiOpt.hidden = !upiEnabled;
    if (tiffinDemoPill) tiffinDemoPill.hidden = !(isDemo && upiEnabled);
    if (tiffinUpiTitle) tiffinUpiTitle.textContent = isDemo ? "UPI / QR (Demo)" : "Manual UPI / QR";
    if (tiffinUpiSub) tiffinUpiSub.textContent = isDemo ? "Simulated · No charge" : "Pay & submit UTR ref";

    if (tiffinPaySection) {
      tiffinPaySection.querySelectorAll("[data-tiffin-pay]").forEach(function (btn) {
        const active = btn.getAttribute("data-tiffin-pay") === tiffinPayMethod;
        btn.classList.toggle("is-selected", active);
        btn.setAttribute("aria-checked", String(active));
      });
    }
    if (tiffinUpiPanel) {
      const show = tiffinPayMethod === "upi" && upiEnabled && Boolean(payHelper);
      tiffinUpiPanel.hidden = !show;
      if (show && !tiffinUpiPanelCtrl) {
        tiffinUpiPanelCtrl = payHelper.renderUpiPanel(tiffinUpiPanel, {
          initialRef: tiffinUpiRef,
          demoPrefix: "TDEMO",
          onRefChange: function (val) {
            tiffinUpiRef = val;
            if (tiffinUpiError) tiffinUpiError.textContent = "";
          }
        });
      }
    }
  }

  if (tiffinPaySection) {
    tiffinPaySection.querySelectorAll("[data-tiffin-pay]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        tiffinPayMethod = btn.getAttribute("data-tiffin-pay") === "upi" ? "upi" : "cod";
        if (tiffinUpiError) tiffinUpiError.textContent = "";
        syncTiffinPaymentUI();
      });
    });
  }

  syncTiffinPaymentUI();
  renderTiffinSelectedAddress();
  refreshTiffinAddresses();
  renderPlanHistory(activeUser);
  loadTiffinMenuFromDatabase();

  window.addEventListener("hashchange", function () {
    renderPlanHistory(loadUser());
  });

  if (window.location.hash === "#my-plan" && myPlanSection && !myPlanSection.hidden) {
    setTimeout(function () {
      myPlanSection.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }
})();
