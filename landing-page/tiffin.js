/* ==========================================================================
   Mom's Magic — Daily Tiffin "Today's Meal" Logic (tiffin.js)
   Plain vanilla JavaScript — no frameworks.
   Reuses:
     - assets/js/auth.js            (navbar account state & email-keyed plans)
     - assets/data/images.js        (local slot photo fallback map IMAGES)
     - assets/js/images.js          (getPhoto Pexels helper & cache)
     - assets/data/todays-menu.js   (todaysMenu)
     - assets/data/tiffin-options.js (tiffinOptions)
   Saves tiffin plans to localStorage under "momsMagicTiffin".
   Never reads or modifies "momsMagicCart".
   ========================================================================== */

(function () {
  "use strict";

  const TIFFIN_KEY = "momsMagicTiffin";
  const SLOT_ORDER = ["breakfast", "brunch", "lunch", "dinner"];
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
     DATE & CURRENCY HELPERS
     ------------------------------------------------------------------------ */
  function toISODate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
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
  const todayISO = toISODate(new Date());
  const selectedSlots = new Set(["lunch"]);
  const slotCustom = {};
  SLOT_ORDER.forEach(function (slotId) {
    const slot = todaysMenu.slots[slotId];
    if (slot) slotCustom[slotId] = createDefaultSlotState(slot);
  });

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
  const demoAckCheckbox = document.getElementById("demo-ack");
  const demoErrorEl = document.getElementById("demo-error");
  const guestNoticeEl = document.getElementById("guest-tiffin-notice");
  const confirmBtn = document.getElementById("confirm-btn");
  const confirmationBox = document.getElementById("subscription-confirmation");
  const confirmationText = document.getElementById("subscription-confirmation-text");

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
    let url = null;
    if (typeof getPhoto === "function" && slot.imageQuery) {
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
  function renderSlotTabs() {
    slotTabsEl.innerHTML = "";

    SLOT_ORDER.forEach(function (slotId) {
      const slot = todaysMenu.slots[slotId];
      if (!slot) return;

      const label = document.createElement("label");
      label.className = "slot-tab" + (selectedSlots.has(slotId) ? " is-selected" : "");

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "slot-tab__checkbox";
      checkbox.checked = selectedSlots.has(slotId);
      checkbox.setAttribute("aria-label", "Include " + slot.title + " in your plan");
      checkbox.addEventListener("change", function () {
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
      price.textContent = formatINR(slot.basePrice) + " base";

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
        '<p class="no-slots-card__text">Check at least one slot above (Breakfast, Brunch, Lunch, or Dinner) to see today\'s meal and customise it.</p>';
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

      const priceBox = document.createElement("div");
      priceBox.className = "meal-slot-card__price-box";
      priceBox.innerHTML =
        '<span class="meal-slot-card__price-label">Base price</span>' +
        '<strong class="meal-slot-card__base-price">' + formatINR(slot.basePrice) + "</strong>";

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
      subRow.innerHTML =
        "<span>" + slot.title + " customised total</span>" +
        "<strong>" + formatINR(calculateSlotPrice(slotId)) + "</strong>";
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
      summaryPriceNote.textContent = "1 day · placeholder pricing";
    } else {
      summaryPriceNote.textContent =
        totals.scheduledDays +
        (totals.scheduledDays === 1 ? " day" : " days") +
        " × " +
        formatINR(totals.perDayTotal) +
        "/day · placeholder pricing";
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
     PLAN HISTORY (#my-plan backed by "momsMagicTiffin")
     ------------------------------------------------------------------------ */
  function renderPlanHistory(user) {
    if (!myPlanSection || !myPlanEmpty || !myPlanList) return;
    const isHashTarget = window.location.hash === "#my-plan";
    const plans =
      user && user.email && typeof getUserTiffinPlans === "function"
        ? getUserTiffinPlans(user.email)
        : [];

    if (!user && !isHashTarget) {
      myPlanSection.hidden = true;
      return;
    }

    myPlanSection.hidden = false;
    if (myPlanSubtitle) {
      myPlanSubtitle.textContent = user
        ? "Saved tiffin plans for " + user.email
        : "Log in to save your tiffin plan";
    }

    myPlanList.innerHTML = "";
    if (plans.length === 0) {
      myPlanEmpty.textContent = "No active tiffin plan";
      myPlanEmpty.hidden = false;
      myPlanList.hidden = true;
      return;
    }

    myPlanEmpty.hidden = true;
    myPlanList.hidden = false;

    plans.forEach(function (plan) {
      const card = document.createElement("div");
      card.className = "history-item";

      const top = document.createElement("div");
      top.className = "history-item__top";
      const dateEl = document.createElement("span");
      dateEl.className = "history-item__date";
      dateEl.textContent =
        formatDisplayDate((plan.createdAt || "").slice(0, 10)) +
        (plan.id ? " · " + plan.id : "");
      const totalEl = document.createElement("span");
      totalEl.className = "history-item__total";
      totalEl.textContent = formatINR(plan.total || 0);
      top.appendChild(dateEl);
      top.appendChild(totalEl);

      const itemsEl = document.createElement("p");
      itemsEl.className = "history-item__items";
      if (Array.isArray(plan.slots) && plan.slots.length > 0) {
        itemsEl.textContent = plan.slots
          .map(function (s) {
            return s.title + (s.summary ? " (" + s.summary + ")" : "");
          })
          .join(" · ");
      } else {
        itemsEl.textContent = (plan.meal || "Tiffin") + " (" + (plan.subscription || "Plan") + ")";
      }

      const metaEl = document.createElement("p");
      metaEl.className = "history-item__meta";
      const pauseNote =
        plan.pauseRequest && (plan.pauseRequest.from || plan.pauseRequest.to)
          ? " · Pause request: " + (plan.pauseRequest.from || "?") + " to " + (plan.pauseRequest.to || "?")
          : "";
      metaEl.textContent =
        (plan.planLabel || plan.subscription || "Plan") +
        " · Starts " +
        (plan.startDate || "") +
        pauseNote;

      card.appendChild(top);
      card.appendChild(itemsEl);
      card.appendChild(metaEl);
      myPlanList.appendChild(card);
    });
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
      confirmationBox.hidden = true;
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

  if (demoAckCheckbox) {
    demoAckCheckbox.addEventListener("change", function () {
      demoErrorEl.textContent = "";
    });
  }

  confirmBtn.addEventListener("click", function () {
    slotsErrorEl.textContent = "";
    dateErrorEl.textContent = "";
    daysErrorEl.textContent = "";
    addressErrorEl.textContent = "";
    pauseErrorEl.textContent = "";
    demoErrorEl.textContent = "";

    let valid = true;
    const totals = getTotals();

    if (totals.activeSlotIds.length === 0) {
      slotsErrorEl.textContent = "Please select at least one meal slot.";
      valid = false;
    }

    if (!planState.startDate || planState.startDate < todayISO) {
      dateErrorEl.textContent = "Start date cannot be in the past.";
      valid = false;
    }

    if (planState.planType !== "one-day" && planState.selectedDays.size === 0) {
      daysErrorEl.textContent = "Please select at least one delivery day.";
      valid = false;
    }

    const addressVal = addressInput ? addressInput.value.trim() : "";
    if (!addressVal) {
      addressErrorEl.textContent = "Please enter your delivery address.";
      valid = false;
    }

    if (planState.pauseFrom && planState.pauseTo && planState.pauseTo < planState.pauseFrom) {
      pauseErrorEl.textContent = "Pause end date cannot be before start date.";
      valid = false;
    } else if (
      (planState.pauseFrom || planState.pauseTo) &&
      typeof MomsMagicDelivery !== "undefined"
    ) {
      const checkDate = planState.pauseFrom || planState.pauseTo;
      if (!MomsMagicDelivery.canPauseTiffinDate(checkDate)) {
        pauseErrorEl.textContent = "Cutoff passed for this delivery.";
        valid = false;
      }
    }

    if (!demoAckCheckbox || !demoAckCheckbox.checked) {
      demoErrorEl.textContent = "Please confirm you understand this is a frontend demo.";
      valid = false;
    }

    if (!valid) return;

    const currentUser = loadUser();
    const planLabelObj = tiffinOptions.planTypes.find(function (p) { return p.id === planState.planType; });
    const pauseRequest =
      planState.pauseFrom || planState.pauseTo
        ? { from: planState.pauseFrom || "", to: planState.pauseTo || "" }
        : null;

    const record = {
      id: "MMT-" + Date.now().toString().slice(-6),
      menuDate: todaysMenu.date,
      planType: planState.planType,
      planLabel: planLabelObj ? planLabelObj.label : planState.planType,
      startDate: planState.startDate,
      selectedDays:
        planState.planType === "one-day"
          ? []
          : DAY_ORDER.filter(function (d) { return planState.selectedDays.has(d); }).map(function (d) { return DAY_NAMES[d]; }),
      scheduledDays: totals.scheduledDays,
      deliveryTime: planState.deliveryTime,
      address: addressVal,
      pauseRequest: pauseRequest,
      slots: totals.activeSlotIds.map(function (id) {
        const slot = todaysMenu.slots[id];
        return {
          id: id,
          title: slot.title,
          basePrice: slot.basePrice,
          totalPrice: calculateSlotPrice(id),
          customisation: Object.assign({}, slotCustom[id], { extras: slotCustom[id].extras.slice() }),
          summary: buildSlotSummaryText(id)
        };
      }),
      total: totals.grandTotal,
      createdAt: new Date().toISOString()
    };

    if (currentUser && currentUser.email && typeof saveUserTiffinPlan === "function") {
      saveUserTiffinPlan(currentUser.email, record);
      renderPlanHistory(currentUser);
    } else {
      // Guest fallback stored locally under "momsMagicTiffin" without overwriting logged-in accounts
      try {
        const raw = localStorage.getItem(TIFFIN_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        const map = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        if (!Array.isArray(map.guest)) map.guest = [];
        map.guest.unshift(record);
        localStorage.setItem(TIFFIN_KEY, JSON.stringify(map));
      } catch {
        // Ignore storage quota errors
      }
    }

    const slotNames = record.slots.map(function (s) { return s.title; }).join(", ");
    confirmationText.textContent =
      record.id +
      " — " +
      slotNames +
      " (" +
      record.planLabel +
      ", " +
      totals.scheduledDays +
      (totals.scheduledDays === 1 ? " day" : " days") +
      ") starting " +
      record.startDate +
      " · Total: " +
      formatINR(record.total) +
      ".";
    confirmationBox.hidden = false;
    showToast("Tiffin plan confirmed!");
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
        // Ensure at least one available slot is selected if default isn't present
        const activeAvailable = SLOT_ORDER.filter(function (id) { return Boolean(todaysMenu.slots[id]); });
        if (!activeAvailable.some(function (id) { return selectedSlots.has(id); }) && activeAvailable.length > 0) {
          selectedSlots.clear();
          selectedSlots.add(activeAvailable[0]);
        }
        if (confirmBtn) confirmBtn.disabled = false;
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

    todaysMenu = typeof TODAYS_MENU !== "undefined" ? TODAYS_MENU : todaysMenu;
    if (confirmBtn) confirmBtn.disabled = false;
    renderSlotTabs();
    renderMealCards();
    populateDeliveryTimes();
    updateSummary();
  }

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
