/* ==========================================================================
   Mom's Magic — Universal Single-Page Cart & Checkout Drawer Component
   Single source of truth for order.html, explore.html, and tiffin.html.
   Exact layout order:
     - My Cart header with back/close controls
     - Realistic preparation/delivery info (no fake ETA or extra fees)
     - Product cards with rounded food images, customisations, prices, qty
     - Bill Details (₹30 below ₹199, Free >= ₹199, optional tip default ₹0)
     - Optional Delivery Partner Tip
     - Compact editable Recipient Contact (auto-filled from selected address)
     - Cash on Delivery & Policy card
     - Sticky bottom dock: Selected Delivery Address + Change + Place COD Order
   Keeps cart items ("momsMagicCart") and user-scoped draft
   ("momsMagicCheckoutDraft") synced across all 3 pages and open tabs.
   ========================================================================== */

(function (global) {
  "use strict";

  const DRAFT_KEY = "momsMagicCheckoutDraft";

  function syncScrollLock() {
    const cartDrawer = document.getElementById("cart-drawer");
    const customise = document.getElementById("customise-backdrop");
    const mapEd = document.getElementById("mm-map-backdrop");
    const picker = document.getElementById("mm-picker-backdrop");
    const locked = Boolean(
      (cartDrawer && cartDrawer.classList.contains("is-open")) ||
      (customise && !customise.hidden) ||
      (mapEd && !mapEd.hidden) ||
      (picker && !picker.hidden)
    );
    document.documentElement.classList.toggle("mm-scroll-locked", locked);
    document.body.classList.toggle("mm-scroll-locked", locked);
    document.body.style.overflow = locked ? "hidden" : "";
  }

  function isAnyAddressModalOpen() {
    const mapEd = document.getElementById("mm-map-backdrop");
    const picker = document.getElementById("mm-picker-backdrop");
    return Boolean((mapEd && !mapEd.hidden) || (picker && !picker.hidden));
  }

  function buildAddressIcon(label) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(svgNS, "path");
    if (label === "Hostel") {
      p.setAttribute("d", "M3 21V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14M3 14h18M7 9h2M15 9h2M7 17v4M17 17v4");
    } else if (label === "PG") {
      p.setAttribute("d", "M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8M2 16h20M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3");
    } else if (label === "Work") {
      p.setAttribute("d", "M3 7h18v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm5 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18");
    } else if (label === "Other") {
      p.setAttribute("d", "M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0ZM12 10m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0");
    } else {
      p.setAttribute("d", "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z");
    }
    svg.appendChild(p);
    return svg;
  }

  function buildDrawerMarkup(pageName) {
    const historyHref = pageName === "order.html" ? "#my-orders" : "order.html#my-orders";
    return (
      '<div class="drawer-backdrop" id="cart-backdrop" hidden></div>' +
      '<aside class="cart-drawer cart-drawer--unified" id="cart-drawer" aria-label="My Cart and Checkout" aria-hidden="true">' +
        /* Header: My Cart with back & close controls */
        '<div class="cart-drawer__header">' +
          '<div class="cart-drawer__title-group">' +
            '<button type="button" class="cart-back-btn" id="cart-back-btn" aria-label="Back to menu">' +
              '<svg class="icon icon--md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M19 12H5" /><path d="m12 19-7-7 7-7" />' +
              '</svg>' +
            '</button>' +
            '<h2 class="cart-drawer__title" id="cart-drawer-title">My Cart</h2>' +
          '</div>' +
          '<button type="button" class="cart-close-btn" id="cart-close-btn" aria-label="Close cart">' +
            '<svg class="icon icon--md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<path d="M18 6 6 18" /><path d="m6 6 12 12" />' +
            '</svg>' +
          '</button>' +
        '</div>' +

        /* Scrollable Central Body */
        '<div class="cart-drawer__body" id="cart-body">' +
          '<div class="cart-single-view" id="cart-single-view">' +
            /* 1. Realistic Preparation / Delivery Info */
            '<div class="cart-card cart-shipment" id="cart-shipment">' +
              '<span class="cart-shipment__icon" aria-hidden="true">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                  '<circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15.5 14" />' +
                '</svg>' +
              '</span>' +
              '<div>' +
                '<p class="cart-shipment__title">Freshly cooked home meals</p>' +
                '<p class="cart-shipment__subtitle" id="cart-shipment-count">0 items · Prepared fresh on order in Lucknow</p>' +
              '</div>' +
            '</div>' +

            /* 2. Product Cards */
            '<div class="cart-card cart-items-card" id="cart-items-card">' +
              '<div class="cart-items" id="cart-items"></div>' +
            '</div>' +

            /* 3. Bill Details */
            '<div class="cart-card cart-bill" id="cart-bill">' +
              '<h3 class="checkout-card__title">Bill details</h3>' +
              '<div class="cart-bill__row"><span>Items total</span><span class="cart-bill__value" id="bill-items-total">₹0</span></div>' +
              '<div class="cart-bill__row"><span id="bill-delivery-label">Delivery charge</span><span class="cart-bill__value" id="bill-delivery-value">₹30</span></div>' +
              '<div class="cart-bill__row" id="bill-tip-row" hidden><span>Delivery partner tip</span><span class="cart-bill__value" id="bill-tip-value">₹0</span></div>' +
              '<div class="cart-bill__divider" aria-hidden="true"></div>' +
              '<div class="cart-bill__row cart-bill__row--total"><span>Grand total</span><strong id="bill-grand-total">₹0</strong></div>' +
              '<p class="checkout-bill-note">Free delivery on orders of ₹199 or more. No handling or small-cart charges.</p>' +
            '</div>' +

            /* 4. Optional Delivery Partner Tip */
            '<div class="cart-card checkout-tip-card">' +
              '<div class="checkout-card__head">' +
                '<h3 class="checkout-card__title">Tip your delivery partner</h3>' +
                '<span class="checkout-tip-card__hint">Optional</span>' +
              '</div>' +
              '<p class="checkout-tip-sub">100% of your tip goes directly to your delivery partner.</p>' +
              '<div class="tip-pills" id="tip-pills" role="group" aria-label="Select delivery partner tip">' +
                '<button type="button" class="tip-pill" data-tip="20" aria-pressed="false">₹20</button>' +
                '<button type="button" class="tip-pill" data-tip="30" aria-pressed="false">₹30</button>' +
                '<button type="button" class="tip-pill" data-tip="50" aria-pressed="false">₹50</button>' +
                '<button type="button" class="tip-pill" data-tip="custom" aria-pressed="false">Custom</button>' +
              '</div>' +
              '<div class="tip-custom-wrap" id="tip-custom-wrap" hidden>' +
                '<span class="tip-custom-prefix" aria-hidden="true">₹</span>' +
                '<input type="number" id="tip-custom-input" class="tip-custom-input" min="0" max="500" step="1" placeholder="Enter tip amount" aria-label="Custom tip amount in rupees" />' +
                '<button type="button" class="tip-custom-apply" id="tip-custom-apply">Apply</button>' +
              '</div>' +
            '</div>' +

            /* 5. Recipient Contact Details (auto-filled from address, editable) */
            '<div class="cart-card" id="checkout-contact-card">' +
              '<div class="checkout-card__head">' +
                '<h3 class="checkout-card__title">Recipient details</h3>' +
                '<button type="button" class="checkout-card__link-btn" id="checkout-contact-toggle" aria-expanded="false">Edit</button>' +
              '</div>' +
              '<p class="checkout-contact-summary" id="checkout-contact-summary">Select a delivery address or tap Edit to add recipient details.</p>' +
              '<div class="checkout-contact-fields" id="checkout-contact-fields" hidden>' +
                '<div class="checkout-contact-grid">' +
                  '<div class="order-field">' +
                    '<label class="order-label" for="checkout-name">Full Name</label>' +
                    '<input class="order-input" id="checkout-name" name="name" type="text" autocomplete="name" placeholder="Recipient name" required />' +
                    '<p class="order-error" id="checkout-name-error" role="alert"></p>' +
                  '</div>' +
                  '<div class="order-field">' +
                    '<label class="order-label" for="checkout-phone">Mobile Number</label>' +
                    '<input class="order-input" id="checkout-phone" name="phone" type="tel" autocomplete="tel" placeholder="10-digit mobile" required />' +
                    '<p class="order-error" id="checkout-phone-error" role="alert"></p>' +
                  '</div>' +
                  '<div class="order-field checkout-contact-grid__full">' +
                    '<label class="order-label" for="checkout-email">Email (optional)</label>' +
                    '<input class="order-input" id="checkout-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" />' +
                    '<p class="order-error" id="checkout-email-error" role="alert"></p>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +

            /* 6. Payment Method (COD + Manual Demo UPI) & Policy Card */
            '<div class="cart-card checkout-pay-card" id="checkout-payment-card">' +
              '<div class="checkout-card__head">' +
                '<h3 class="checkout-card__title">Payment method</h3>' +
                '<span class="mm-demo-pill" id="checkout-demo-pill" hidden>DEMO</span>' +
              '</div>' +
              '<div class="mm-pay-options" role="radiogroup" aria-label="Choose payment method">' +
                '<button type="button" class="mm-pay-opt is-selected" data-pay-method="cod" role="radio" aria-checked="true">' +
                  '<span class="mm-pay-opt__title">Cash on Delivery</span>' +
                  '<span class="mm-pay-opt__sub">Pay when meal arrives</span>' +
                '</button>' +
                '<button type="button" class="mm-pay-opt" data-pay-method="upi" role="radio" aria-checked="false" id="checkout-upi-opt">' +
                  '<span class="mm-pay-opt__title" id="checkout-upi-title">UPI / QR (Demo)</span>' +
                  '<span class="mm-pay-opt__sub" id="checkout-upi-sub">Simulated · No real charge</span>' +
                '</button>' +
              '</div>' +
              '<div id="checkout-upi-panel" hidden></div>' +
              '<p class="order-error" id="checkout-upi-error" role="alert"></p>' +
              '<p class="checkout-policy-inline">Cancel within 10 minutes in My Orders (before preparation). Server-verified total. <a href="policy.html">Read policy</a>.</p>' +
            '</div>' +

            '<p class="order-error checkout-submit-error" id="checkout-submit-error" role="alert"></p>' +
          '</div>' +

          /* Empty Cart State */
          '<div class="cart-empty" id="cart-empty" hidden>' +
            '<p class="cart-empty__title">Your cart is empty</p>' +
            '<p class="cart-empty__text">Add a homemade dish or customise a thali to get started.</p>' +
          '</div>' +

          /* Order Confirmation State */
          '<div class="order-confirmation" id="order-confirmation" hidden role="status" aria-live="polite">' +
            '<div class="order-confirmation__icon" aria-hidden="true">' +
              '<svg class="icon icon--lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>' +
            '</div>' +
            '<h3 class="order-confirmation__title">Order Placed!</h3>' +
            '<p class="order-confirmation__code" id="order-confirmation-code"></p>' +
            '<p class="order-confirmation__text" id="order-confirmation-text"></p>' +
            '<div class="order-confirmation__meta" id="order-confirmation-meta"></div>' +
            '<p class="checkout-note" id="order-confirmation-note">Payment method: Cash on Delivery.</p>' +
            '<div class="order-confirmation__actions" style="display:flex;flex-wrap:wrap;gap:0.5rem;justify-content:center;width:100%;margin-top:0.35rem;">' +
              '<button type="button" class="order-btn order-btn--outline order-btn--sm" id="order-confirm-view-bill-btn">View Bill</button>' +
              '<a class="order-btn order-btn--primary order-btn--sm" href="' + historyHref + '" id="order-confirm-history-link">Track Order in My Orders</a>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* Sticky Bottom Dock: Selected Delivery Address + Final Place COD Order Bar */
        '<div class="cart-drawer__footer cart-drawer__footer--dock" id="cart-footer-checkout">' +
          '<div class="sticky-addr-row" id="sticky-addr-row">' +
            '<span class="sticky-addr-row__icon" id="sticky-addr-icon" aria-hidden="true"></span>' +
            '<div class="sticky-addr-row__info" id="checkout-selected-addr"></div>' +
            '<button type="button" class="checkout-addr-btn" id="checkout-addr-btn">Add Address</button>' +
          '</div>' +
          '<p class="order-error" id="checkout-address-error" role="alert"></p>' +
          '<p class="checkout-ready-hint" id="checkout-ready-hint" hidden></p>' +
          '<button type="button" class="place-order-bar" id="checkout-submit-btn">' +
            '<span class="place-order-bar__total">' +
              '<strong id="cart-subtotal">₹0</strong>' +
              '<span class="place-order-bar__label">TOTAL</span>' +
            '</span>' +
            '<span class="place-order-bar__cta">' +
              '<span id="checkout-submit-label">Place COD Order</span>' +
              '<svg class="icon icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>' +
            '</span>' +
          '</button>' +
        '</div>' +

        /* Confirmation Footer */
        '<div class="cart-drawer__footer cart-drawer__footer--dock" id="cart-footer-done" hidden>' +
          '<button type="button" class="cart-stage-cta" id="cart-done-btn">Done</button>' +
        '</div>' +
      '</aside>'
    );
  }

  function ensureDrawerMounted(pageName) {
    const existing = document.getElementById("cart-drawer");
    if (existing) return existing;
    const root = document.getElementById("mm-cart-drawer-root");
    const wrapper = document.createElement("div");
    wrapper.innerHTML = buildDrawerMarkup(pageName);
    if (root) {
      root.innerHTML = "";
      while (wrapper.firstChild) root.appendChild(wrapper.firstChild);
    } else {
      while (wrapper.firstChild) document.body.appendChild(wrapper.firstChild);
    }
    return document.getElementById("cart-drawer");
  }

  function createController(opts) {
    const pageName = opts.pageName || "order.html";
    const getCart = opts.getCart;
    const clearCart = opts.clearCart;
    const saveCart = opts.saveCart;
    const reloadCart = opts.reloadCart || function () {};
    const renderCartItems = opts.renderCartItems;
    const getUser = opts.getUser;
    const formatINR = opts.formatINR;
    const showToast = opts.showToast || function () {};
    const onOrderPlaced = opts.onOrderPlaced || function () {};

    ensureDrawerMounted(pageName);

    let viewMode = "cart"; // "cart" (single-page checkout) | "done"
    let tipAmount = 0;
    let selectedAddress = null;
    let draftAddressId = null;
    let cachedAddresses = [];
    let addressesLoaded = false;
    let addressLoadFailed = false;
    let isLoadingAddresses = false;
    let isPlacingOrder = false;
    let pendingIdempotencyKey = null;
    let contactExpanded = false;
    let paymentMethod = "cod";
    let upiRef = "";
    let upiPanelCtrl = null;

    const drawer = document.getElementById("cart-drawer");
    const backdrop = document.getElementById("cart-backdrop");
    const bodyEl = document.getElementById("cart-body");
    const titleEl = document.getElementById("cart-drawer-title");
    const backBtn = document.getElementById("cart-back-btn");
    const closeBtn = document.getElementById("cart-close-btn");

    const singleViewEl = document.getElementById("cart-single-view");
    const cartItemsContainerEl = document.getElementById("cart-items");
    const shipmentCountEl = document.getElementById("cart-shipment-count");
    const cartEmptyEl = document.getElementById("cart-empty");

    const billItemsEl = document.getElementById("bill-items-total");
    const billDeliveryLabelEl = document.getElementById("bill-delivery-label");
    const billDeliveryValueEl = document.getElementById("bill-delivery-value");
    const billTipRowEl = document.getElementById("bill-tip-row");
    const billTipValueEl = document.getElementById("bill-tip-value");
    const billGrandTotalEl = document.getElementById("bill-grand-total");

    const tipPillsEl = document.getElementById("tip-pills");
    const tipCustomWrap = document.getElementById("tip-custom-wrap");
    const tipCustomInput = document.getElementById("tip-custom-input");
    const tipCustomApply = document.getElementById("tip-custom-apply");

    const contactCardEl = document.getElementById("checkout-contact-card");
    const contactToggleBtn = document.getElementById("checkout-contact-toggle");
    const contactSummaryEl = document.getElementById("checkout-contact-summary");
    const contactFieldsEl = document.getElementById("checkout-contact-fields");
    const nameInput = document.getElementById("checkout-name");
    const phoneInput = document.getElementById("checkout-phone");
    const emailInput = document.getElementById("checkout-email");
    const nameErrorEl = document.getElementById("checkout-name-error");
    const phoneErrorEl = document.getElementById("checkout-phone-error");
    const emailErrorEl = document.getElementById("checkout-email-error");

    const submitErrorEl = document.getElementById("checkout-submit-error");
    const demoPillEl = document.getElementById("checkout-demo-pill");
    const payCardEl = document.getElementById("checkout-payment-card");
    const upiOptBtn = document.getElementById("checkout-upi-opt");
    const upiTitleEl = document.getElementById("checkout-upi-title");
    const upiSubEl = document.getElementById("checkout-upi-sub");
    const upiPanelEl = document.getElementById("checkout-upi-panel");
    const upiErrorEl = document.getElementById("checkout-upi-error");
    const confirmCodeEl = document.getElementById("order-confirmation-code");
    const confirmMetaEl = document.getElementById("order-confirmation-meta");
    const confirmNoteEl = document.getElementById("order-confirmation-note");

    const stickyAddrRow = document.getElementById("sticky-addr-row");
    const stickyAddrIconEl = document.getElementById("sticky-addr-icon");
    const addrPreviewEl = document.getElementById("checkout-selected-addr");
    const addrBtn = document.getElementById("checkout-addr-btn");
    const addrErrorEl = document.getElementById("checkout-address-error");

    const footerCheckoutEl = document.getElementById("cart-footer-checkout");
    const readyHintEl = document.getElementById("checkout-ready-hint");
    const placeOrderBtn = document.getElementById("checkout-submit-btn");
    const totalBadgeEl = document.getElementById("cart-subtotal");
    const placeOrderLabelEl = document.getElementById("checkout-submit-label");

    const confirmEl = document.getElementById("order-confirmation");
    const confirmTextEl = document.getElementById("order-confirmation-text");
    const confirmHistoryLink = document.getElementById("order-confirm-history-link");
    const confirmViewBillBtn = document.getElementById("order-confirm-view-bill-btn");
    let lastPlacedOrder = null;
    const footerDoneEl = document.getElementById("cart-footer-done");
    const doneBtn = document.getElementById("cart-done-btn");

    const countBadges = document.querySelectorAll("[data-cart-count]");

    function readDraft() {
      try {
        const raw = global.localStorage.getItem(DRAFT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        const user = getUser();
        if (user && parsed.userId && parsed.userId !== user.id) {
          global.localStorage.removeItem(DRAFT_KEY);
          return null;
        }
        return parsed;
      } catch {
        return null;
      }
    }

    function saveDraft() {
      try {
        const user = getUser();
        global.localStorage.setItem(DRAFT_KEY, JSON.stringify({
          userId: user ? user.id || "" : "",
          selectedAddressId: (selectedAddress && selectedAddress.id) || draftAddressId || null,
          tipAmount: Math.max(0, Number(tipAmount) || 0),
          paymentMethod: paymentMethod === "upi" ? "upi" : "cod",
          contact: {
            name: nameInput ? nameInput.value : "",
            phone: phoneInput ? phoneInput.value : "",
            email: emailInput ? emailInput.value : ""
          }
        }));
      } catch {}
    }

    function clearDraft() {
      draftAddressId = null;
      try { global.localStorage.removeItem(DRAFT_KEY); } catch {}
    }

    function hydrateDraftIntoUI() {
      const draft = readDraft();
      if (!draft) return;
      tipAmount = Math.max(0, Math.min(500, Math.round(Number(draft.tipAmount) || 0)));
      if (draft.paymentMethod === "upi" || draft.paymentMethod === "cod") {
        paymentMethod = draft.paymentMethod;
      }
      if (draft.selectedAddressId) {
        draftAddressId = draft.selectedAddressId;
        const found = cachedAddresses.find(function (a) { return a.id === draft.selectedAddressId; });
        if (found) selectedAddress = found;
      }
      if (draft.contact && typeof draft.contact === "object") {
        if (nameInput && typeof draft.contact.name === "string") nameInput.value = draft.contact.name;
        if (phoneInput && typeof draft.contact.phone === "string") phoneInput.value = draft.contact.phone;
        if (emailInput && typeof draft.contact.email === "string") emailInput.value = draft.contact.email;
      }
      syncTipPills();
      syncContactDisplay();
    }

    function getTotals() {
      const cart = getCart();
      const subtotal = cart.reduce(function (sum, item) {
        return sum + Number(item.unitPrice || 0) * Number(item.qty || 0);
      }, 0);
      const deliveryFee =
        typeof MomsMagicDelivery !== "undefined"
          ? MomsMagicDelivery.getDeliveryFee(subtotal)
          : (subtotal >= 199 ? 0 : 30);
      const tip = Math.max(0, Number(tipAmount) || 0);
      return {
        subtotal: subtotal,
        deliveryFee: deliveryFee,
        tip: tip,
        grandTotal: subtotal + deliveryFee + tip
      };
    }

    function applyContactFromAddress(addr, overwrite) {
      if (!addr) return;
      if (nameInput && addr.name && (overwrite || !nameInput.value.trim())) {
        nameInput.value = addr.name;
      }
      if (phoneInput && addr.phone && (overwrite || !phoneInput.value.trim())) {
        phoneInput.value = addr.phone;
      }
      const user = getUser();
      if (emailInput && user && user.email && !emailInput.value.trim()) {
        emailInput.value = user.email;
      }
      saveDraft();
      syncContactDisplay();
    }

    function applyContactFromUser() {
      const user = getUser();
      if (!user) return;
      if (nameInput && user.name && !nameInput.value.trim()) {
        nameInput.value = user.name;
      }
      if (emailInput && user.email && !emailInput.value.trim()) {
        emailInput.value = user.email;
      }
      if (phoneInput && !phoneInput.value.trim() && user.provider === "phone" && user.email) {
        phoneInput.value = user.email.split("@")[0].replace(/\D/g, "");
      }
      syncContactDisplay();
    }

    function setContactExpanded(expanded) {
      contactExpanded = Boolean(expanded);
      if (contactFieldsEl) contactFieldsEl.hidden = !contactExpanded;
      if (contactSummaryEl) contactSummaryEl.hidden = contactExpanded;
      if (contactToggleBtn) {
        contactToggleBtn.textContent = contactExpanded ? "Done" : "Edit";
        contactToggleBtn.setAttribute("aria-expanded", String(contactExpanded));
      }
    }

    function syncContactDisplay() {
      const nameVal = nameInput ? nameInput.value.trim() : "";
      const phoneVal = phoneInput ? phoneInput.value.trim() : "";
      if (contactSummaryEl) {
        if (nameVal && phoneVal) {
          contactSummaryEl.textContent = nameVal + " · " + phoneVal;
        } else if (nameVal) {
          contactSummaryEl.textContent = nameVal + " (add mobile number)";
        } else {
          contactSummaryEl.textContent = "Select a delivery address or tap Edit to add recipient details.";
        }
      }
    }

    function renderSelectedAddress() {
      if (stickyAddrIconEl) {
        stickyAddrIconEl.innerHTML = "";
        stickyAddrIconEl.appendChild(buildAddressIcon(selectedAddress ? selectedAddress.label || "Home" : "Home"));
      }
      if (!addrPreviewEl) return;
      addrPreviewEl.innerHTML = "";

      const user = getUser();
      if (stickyAddrRow) stickyAddrRow.hidden = !user;

      if (addrBtn) {
        addrBtn.disabled = isLoadingAddresses || isPlacingOrder;
        addrBtn.textContent = selectedAddress ? "Change" : "Add Address";
      }

      const top = document.createElement("div");
      top.className = "sticky-addr-row__top";
      const title = document.createElement("p");
      title.className = "sticky-addr-row__title";
      const text = document.createElement("p");
      text.className = "sticky-addr-row__text";

      if (isLoadingAddresses && !selectedAddress) {
        title.textContent = "Loading delivery address...";
        text.textContent = "Checking your saved addresses";
      } else if (addressLoadFailed && !selectedAddress) {
        title.textContent = "Could not load addresses";
        text.textContent = "Tap Add Address to retry or add one";
      } else if (!selectedAddress) {
        title.textContent = cachedAddresses.length > 0 ? "Select delivery address" : "Add delivery address";
        text.textContent = cachedAddresses.length > 0 ? "Choose a saved Lucknow address" : "Use map or manual entry";
      } else {
        title.textContent = "Delivering to " + (selectedAddress.label || "Home");
        top.appendChild(title);
        if (selectedAddress.inLucknow === true) {
          const b = document.createElement("span");
          b.className = "mm-addr-badge mm-addr-badge--in";
          b.textContent = "Lucknow";
          top.appendChild(b);
        } else if (selectedAddress.inLucknow === false) {
          const b = document.createElement("span");
          b.className = "mm-addr-badge mm-addr-badge--out";
          b.textContent = "Outside Lucknow";
          top.appendChild(b);
        }
        text.textContent = selectedAddress.address || "";
        addrPreviewEl.appendChild(top);
        addrPreviewEl.appendChild(text);
        return;
      }

      top.appendChild(title);
      addrPreviewEl.appendChild(top);
      addrPreviewEl.appendChild(text);
    }

    function getValidationState(showFieldErrors) {
      const cart = getCart();
      const user = getUser();
      const nameVal = nameInput ? nameInput.value.trim() : "";
      const phoneRaw = phoneInput ? phoneInput.value.trim() : "";
      const phoneDigits = phoneRaw.replace(/\D/g, "");
      const emailVal = emailInput ? emailInput.value.trim() : "";
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

      const headerLocBlocked =
        typeof MomsMagicLocation !== "undefined" && MomsMagicLocation.isDeliveryBlocked();
      const addrConfirmedLucknow = Boolean(selectedAddress && selectedAddress.inLucknow === true);
      const addrOutsideLucknow = Boolean(selectedAddress && selectedAddress.inLucknow === false);
      const locationBlocked = Boolean(!addrConfirmedLucknow && headerLocBlocked);

      const validAddress = Boolean(selectedAddress && selectedAddress.address && selectedAddress.address.trim());
      const validName = Boolean(nameVal);
      const validPhone = phoneDigits.length >= 7 && phoneDigits.length <= 15;
      const validEmail = !emailVal || emailPattern.test(emailVal);

      if (showFieldErrors) {
        if (addrErrorEl) {
          addrErrorEl.textContent = !validAddress
            ? "Please select or add a delivery address."
            : locationBlocked
              ? MomsMagicLocation.getDeliveryBlockMessage()
              : addrOutsideLucknow
                ? "We currently deliver only in Lucknow."
                : "";
        }
        if (nameErrorEl) nameErrorEl.textContent = validName ? "" : "Please enter recipient name.";
        if (phoneErrorEl) phoneErrorEl.textContent = validPhone ? "" : "Enter a valid mobile number (7–15 digits).";
        if (emailErrorEl) emailErrorEl.textContent = validEmail ? "" : "Enter a valid email address.";
      } else {
        if (addrErrorEl && validAddress && !locationBlocked && !addrOutsideLucknow) addrErrorEl.textContent = "";
        if (addrErrorEl && addrOutsideLucknow) addrErrorEl.textContent = "We currently deliver only in Lucknow.";
        if (addrErrorEl && locationBlocked) addrErrorEl.textContent = MomsMagicLocation.getDeliveryBlockMessage();
        if (nameErrorEl && validName) nameErrorEl.textContent = "";
        if (phoneErrorEl && validPhone) phoneErrorEl.textContent = "";
        if (emailErrorEl && validEmail) emailErrorEl.textContent = "";
      }

      let hint = "";
      if (!user) hint = ""; // Guest CTA says "Login to Place Order"
      else if (cart.length === 0) hint = "Your cart is empty.";
      else if (!validAddress) hint = "Add or choose a delivery address to place your order.";
      else if (locationBlocked) hint = MomsMagicLocation.getDeliveryBlockMessage();
      else if (addrOutsideLucknow) hint = "Selected address is outside Lucknow delivery zone.";
      else if (!validName) hint = "Tap Edit under Recipient details to enter a name.";
      else if (!validPhone) hint = "Tap Edit under Recipient details to enter a valid mobile number.";
      else if (!validEmail) hint = "Enter a valid email address under Recipient details.";

      return {
        ok: Boolean(user && cart.length > 0 && validAddress && !locationBlocked && !addrOutsideLucknow && validName && validPhone && validEmail),
        guestOnly: Boolean(!user && cart.length > 0),
        hint: hint,
        nameVal: nameVal,
        phoneRaw: phoneRaw,
        emailVal: emailVal
      };
    }

    function syncTipPills() {
      if (!tipPillsEl) return;
      const presetMatched = tipAmount === 20 || tipAmount === 30 || tipAmount === 50;
      const customVisible = tipCustomWrap && !tipCustomWrap.hidden;
      tipPillsEl.querySelectorAll("[data-tip]").forEach(function (btn) {
        const val = btn.getAttribute("data-tip");
        const active =
          val === "custom"
            ? customVisible || (tipAmount > 0 && !presetMatched)
            : Number(val) === tipAmount;
        btn.classList.toggle("is-selected", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    }

    function updateTotalsAndButtons() {
      const user = getUser();
      const totals = getTotals();
      const isFree = totals.deliveryFee === 0;

      if (billItemsEl) billItemsEl.textContent = formatINR(totals.subtotal);
      if (billDeliveryLabelEl) billDeliveryLabelEl.textContent = "Delivery charge";
      if (billDeliveryValueEl) {
        billDeliveryValueEl.textContent = isFree ? "Free" : formatINR(totals.deliveryFee);
        billDeliveryValueEl.classList.toggle("cart-bill__value--free", isFree);
      }
      if (billTipRowEl && billTipValueEl) {
        billTipRowEl.hidden = totals.tip <= 0;
        billTipValueEl.textContent = formatINR(totals.tip);
      }
      if (billGrandTotalEl) billGrandTotalEl.textContent = formatINR(totals.grandTotal);
      if (totalBadgeEl) totalBadgeEl.textContent = formatINR(totals.grandTotal);

      if (contactCardEl) contactCardEl.hidden = !user;

      if (placeOrderBtn && placeOrderLabelEl) {
        const payHelper = typeof MomsMagicPayment !== "undefined" ? MomsMagicPayment : null;
        const isDemoUpi = Boolean(payHelper && payHelper.isDemoMode());
        if (!user) {
          placeOrderBtn.disabled = getCart().length === 0;
          placeOrderLabelEl.textContent = "Login to Place Order";
          if (readyHintEl) readyHintEl.hidden = true;
        } else if (isPlacingOrder) {
          placeOrderBtn.disabled = true;
          placeOrderLabelEl.textContent = "Placing Order...";
          if (readyHintEl) readyHintEl.hidden = true;
        } else {
          const check = getValidationState(false);
          placeOrderBtn.disabled = !check.ok;
          placeOrderLabelEl.textContent =
            paymentMethod === "upi"
              ? (isDemoUpi ? "Place Demo UPI Order" : "Place UPI Order")
              : "Place COD Order";
          if (readyHintEl) {
            readyHintEl.textContent = check.hint;
            readyHintEl.hidden = !check.hint;
          }
        }
      }

      [nameInput, phoneInput, emailInput].forEach(function (inp) {
        if (inp) inp.disabled = isPlacingOrder;
      });
      if (addrBtn) addrBtn.disabled = isPlacingOrder || isLoadingAddresses;
      syncContactDisplay();
    }

    async function refreshAddresses(preferredId) {
      const user = getUser();
      if (!user || typeof MomsMagicOrdersAPI === "undefined") {
        cachedAddresses = [];
        selectedAddress = null;
        addressesLoaded = false;
        addressLoadFailed = false;
        renderSelectedAddress();
        updateTotalsAndButtons();
        return [];
      }
      isLoadingAddresses = true;
      addressLoadFailed = false;
      renderSelectedAddress();
      try {
        const list = await MomsMagicOrdersAPI.listAddresses();
        cachedAddresses = Array.isArray(list) ? list : [];
        addressesLoaded = true;
        const targetId = preferredId || (selectedAddress && selectedAddress.id) || draftAddressId || null;
        const matched = targetId
          ? cachedAddresses.find(function (a) { return a.id === targetId; })
          : null;
        if (matched) {
          selectedAddress = matched;
          draftAddressId = matched.id;
          applyContactFromAddress(matched, false);
        } else if (cachedAddresses.length > 0 && !selectedAddress) {
          selectedAddress = cachedAddresses[0];
          draftAddressId = selectedAddress.id;
          applyContactFromAddress(selectedAddress, false);
        } else if (selectedAddress && !cachedAddresses.some(function (a) { return a.id === selectedAddress.id; })) {
          selectedAddress = cachedAddresses[0] || null;
          draftAddressId = selectedAddress ? selectedAddress.id : null;
          if (selectedAddress) applyContactFromAddress(selectedAddress, false);
        }
        saveDraft();
      } catch {
        addressLoadFailed = true;
      } finally {
        isLoadingAddresses = false;
        renderSelectedAddress();
        updateTotalsAndButtons();
      }
      return cachedAddresses;
    }

    function openAddressPicker() {
      if (!getUser()) {
        saveCart();
        saveDraft();
        window.location.href = "login.html?next=" + encodeURIComponent(pageName);
        return;
      }
      if (typeof MomsMagicAddressManager === "undefined") {
        showToast("Address selector is loading. Please try again.");
        return;
      }
      MomsMagicAddressManager.openSavedPicker({
        selectedId: (selectedAddress && selectedAddress.id) || draftAddressId || null,
        onSelect: function (addr) {
          if (!addr) return;
          selectedAddress = addr;
          draftAddressId = addr.id;
          addressLoadFailed = false;
          const idx = cachedAddresses.findIndex(function (a) { return a.id === addr.id; });
          if (idx >= 0) cachedAddresses[idx] = addr;
          else cachedAddresses.unshift(addr);
          applyContactFromAddress(addr, true);
          if (addrErrorEl) addrErrorEl.textContent = "";
          if (submitErrorEl) submitErrorEl.textContent = "";
          renderSelectedAddress();
          updateTotalsAndButtons();
        },
        onChange: function (list) {
          cachedAddresses = Array.isArray(list) ? list : [];
          addressLoadFailed = false;
          if (!selectedAddress && cachedAddresses.length > 0) {
            selectedAddress = cachedAddresses[0];
            draftAddressId = selectedAddress.id;
            applyContactFromAddress(selectedAddress, false);
          } else if (selectedAddress) {
            const match = cachedAddresses.find(function (a) { return a.id === selectedAddress.id; });
            selectedAddress = match || cachedAddresses[0] || null;
            draftAddressId = selectedAddress ? selectedAddress.id : null;
            if (selectedAddress) applyContactFromAddress(selectedAddress, false);
          }
          saveDraft();
          renderSelectedAddress();
          updateTotalsAndButtons();
        }
      });
    }

    function render() {
      const cart = getCart();
      const totalCount = cart.reduce(function (sum, item) {
        return sum + Number(item.qty || 0);
      }, 0);

      countBadges.forEach(function (badge) {
        badge.textContent = String(totalCount);
      });
      if (shipmentCountEl) {
        shipmentCountEl.textContent =
          totalCount + (totalCount === 1 ? " item" : " items") + " · Prepared fresh on order in Lucknow";
      }

      if (viewMode === "done") {
        if (titleEl) titleEl.textContent = "Order Placed";
        if (singleViewEl) singleViewEl.hidden = true;
        if (cartEmptyEl) cartEmptyEl.hidden = true;
        if (confirmEl) confirmEl.hidden = false;
        if (footerCheckoutEl) footerCheckoutEl.hidden = true;
        if (footerDoneEl) footerDoneEl.hidden = false;
        return;
      }

      if (confirmEl) confirmEl.hidden = true;
      if (footerDoneEl) footerDoneEl.hidden = true;

      if (cart.length === 0) {
        if (titleEl) titleEl.textContent = "My Cart";
        if (singleViewEl) singleViewEl.hidden = true;
        if (cartEmptyEl) cartEmptyEl.hidden = false;
        if (footerCheckoutEl) footerCheckoutEl.hidden = true;
        return;
      }

      if (titleEl) titleEl.textContent = "My Cart";
      if (cartEmptyEl) cartEmptyEl.hidden = true;
      if (singleViewEl) singleViewEl.hidden = false;
      if (footerCheckoutEl) footerCheckoutEl.hidden = false;

      renderCartItems(cartItemsContainerEl);
      syncTipPills();
      renderSelectedAddress();
      updateTotalsAndButtons();
    }

    async function handlePlaceOrder() {
      if (isPlacingOrder) return;
      if (submitErrorEl) submitErrorEl.textContent = "";

      const user = getUser();
      if (!user) {
        saveCart();
        saveDraft();
        window.location.href = "login.html?next=" + encodeURIComponent(pageName);
        return;
      }

      const check = getValidationState(true);
      if (!check.ok) {
        if (!selectedAddress) {
          openAddressPicker();
        } else if (!check.nameVal || (check.phoneRaw.replace(/\D/g, "").length < 7)) {
          setContactExpanded(true);
        }
        updateTotalsAndButtons();
        return;
      }

      if (upiErrorEl) upiErrorEl.textContent = "";
      if (paymentMethod === "upi" && upiRef && typeof MomsMagicPayment !== "undefined" && !MomsMagicPayment.isValidUpiRef(upiRef)) {
        if (upiErrorEl) upiErrorEl.textContent = "Enter a valid UPI reference (6–40 letters, digits, ., _, or -) or leave blank to submit later.";
        return;
      }

      if (!pendingIdempotencyKey && typeof MomsMagicOrdersAPI !== "undefined") {
        pendingIdempotencyKey = MomsMagicOrdersAPI.generateIdempotencyKey();
      }

      isPlacingOrder = true;
      updateTotalsAndButtons();

      try {
        const result = await MomsMagicOrdersAPI.placeOrder({
          idempotencyKey: pendingIdempotencyKey,
          customerName: check.nameVal,
          customerEmail: check.emailVal || user.email || "",
          customerPhone: check.phoneRaw,
          deliveryAddress: (selectedAddress.label ? selectedAddress.label + ": " : "") + selectedAddress.address,
          tipAmount: getTotals().tip,
          paymentMethod: paymentMethod,
          upiReference: paymentMethod === "upi" ? upiRef : "",
          cartItems: getCart()
        });

        const payMethodUsed = result.payment_method || paymentMethod || "cod";
        const isDemoUsed = Boolean(result.is_demo_payment);
        const payHelper = typeof MomsMagicPayment !== "undefined" ? MomsMagicPayment : null;
        const payMethodLabel = payHelper
          ? payHelper.formatPaymentMethodLabel(payMethodUsed, isDemoUsed)
          : (payMethodUsed === "upi" ? "UPI" : "Cash on Delivery");
        const payStatusLabel = payHelper
          ? payHelper.formatPaymentStatusLabel(result.payment_status, payMethodUsed)
          : (result.payment_status || "pending");

        pendingIdempotencyKey = null;
        tipAmount = 0;
        paymentMethod = "cod";
        upiRef = "";
        if (upiPanelCtrl) upiPanelCtrl.setRef("");
        syncPaymentUI();
        if (tipCustomWrap) tipCustomWrap.hidden = true;
        if (tipCustomInput) tipCustomInput.value = "";
        setContactExpanded(false);
        syncTipPills();
        clearDraft();
        clearCart();

        if (confirmCodeEl) {
          confirmCodeEl.textContent = "Order ID: " + (result.order_code || "Confirmed");
        }
        if (confirmTextEl) {
          confirmTextEl.textContent =
            "Thank you, " +
            check.nameVal +
            "! Your order for " +
            formatINR(result.total_amount) +
            " has been placed (" +
            MomsMagicOrdersAPI.formatStatusLabel(result.order_status) +
            ").";
        }
        if (confirmMetaEl) {
          confirmMetaEl.innerHTML = "";
          const rows = [
            ["Payment Method", payMethodLabel],
            ["Payment Status", payStatusLabel]
          ];
          if (result.upi_reference) rows.push(["Reference", result.upi_reference]);
          rows.push(["Order Total", formatINR(result.total_amount)]);
          rows.forEach(function (pair) {
            const row = document.createElement("div");
            row.className = "order-confirmation__row";
            const k = document.createElement("span");
            k.textContent = pair[0];
            const v = document.createElement("strong");
            v.textContent = pair[1];
            row.appendChild(k);
            row.appendChild(v);
            confirmMetaEl.appendChild(row);
          });
        }
        if (confirmNoteEl) {
          confirmNoteEl.textContent =
            payMethodUsed === "upi"
              ? (isDemoUsed
                ? "DEMO PAYMENT MODE — No real money was transferred. Admin will verify your demo reference."
                : "Manual UPI — Our team will verify your transaction reference shortly.")
              : "Cash on Delivery — Pay when your meal arrives.";
        }
        lastPlacedOrder = result;
        viewMode = "done";
        render();
        onOrderPlaced(result, user);
      } catch (err) {
        if (submitErrorEl) {
          submitErrorEl.textContent =
            (err && err.message) || "Could not place order. Please try again.";
        }
      } finally {
        isPlacingOrder = false;
        updateTotalsAndButtons();
      }
    }

    function openDrawer() {
      if (!drawer || !backdrop) return;
      backdrop.hidden = false;
      drawer.classList.add("is-open");
      drawer.setAttribute("aria-hidden", "false");
      if (opts.openBtns) {
        opts.openBtns.forEach(function (b) { b.setAttribute("aria-expanded", "true"); });
      }
      if (viewMode === "done" && getCart().length > 0) viewMode = "cart";
      if (bodyEl) bodyEl.scrollTop = 0;
      applyContactFromUser();
      if (getUser() && !addressesLoaded && !isLoadingAddresses) refreshAddresses();
      syncScrollLock();
      render();
    }

    function closeDrawer() {
      if (!drawer || !backdrop) return;
      backdrop.hidden = true;
      drawer.classList.remove("is-open");
      drawer.setAttribute("aria-hidden", "true");
      if (opts.openBtns) {
        opts.openBtns.forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
      }
      if (viewMode === "done") viewMode = "cart";
      syncScrollLock();
    }

    function resetIdempotencyKey() {
      pendingIdempotencyKey = null;
    }

    function syncPaymentUI() {
      const payHelper = typeof MomsMagicPayment !== "undefined" ? MomsMagicPayment : null;
      const isDemo = Boolean(payHelper && payHelper.isDemoMode());
      const upiEnabled = Boolean(payHelper && payHelper.CONFIG && payHelper.CONFIG.upiEnabled);

      if (upiOptBtn) upiOptBtn.hidden = !upiEnabled;
      if (demoPillEl) demoPillEl.hidden = !(isDemo && upiEnabled);
      if (upiTitleEl) upiTitleEl.textContent = isDemo ? "UPI / QR (Demo)" : "Manual UPI / QR";
      if (upiSubEl) upiSubEl.textContent = isDemo ? "Simulated · No real charge" : "Pay & submit UTR ref";

      if (payCardEl) {
        payCardEl.querySelectorAll("[data-pay-method]").forEach(function (btn) {
          const active = btn.getAttribute("data-pay-method") === paymentMethod;
          btn.classList.toggle("is-selected", active);
          btn.setAttribute("aria-checked", String(active));
        });
      }
      if (upiPanelEl) {
        const show = paymentMethod === "upi" && upiEnabled && Boolean(payHelper);
        upiPanelEl.hidden = !show;
        if (show && !upiPanelCtrl) {
          upiPanelCtrl = payHelper.renderUpiPanel(upiPanelEl, {
            initialRef: upiRef,
            demoPrefix: "DEMO",
            onRefChange: function (val) {
              upiRef = val;
              if (upiErrorEl) upiErrorEl.textContent = "";
            }
          });
        }
      }
    }

    if (payCardEl) {
      payCardEl.querySelectorAll("[data-pay-method]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          paymentMethod = btn.getAttribute("data-pay-method") === "upi" ? "upi" : "cod";
          if (upiErrorEl) upiErrorEl.textContent = "";
          saveDraft();
          syncPaymentUI();
          updateTotalsAndButtons();
        });
      });
    }

    hydrateDraftIntoUI();
    syncPaymentUI();

    if (backBtn) backBtn.addEventListener("click", closeDrawer);
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    if (doneBtn) doneBtn.addEventListener("click", closeDrawer);
    if (backdrop) backdrop.addEventListener("click", closeDrawer);
    if (confirmViewBillBtn) {
      confirmViewBillBtn.addEventListener("click", function () {
        if (!lastPlacedOrder || typeof MomsMagicBill === "undefined") {
          showToast("Digital bill is loading. Please try again.");
          return;
        }
        MomsMagicBill.openOrderBill(lastPlacedOrder);
      });
    }
    if (confirmHistoryLink && pageName === "order.html") {
      confirmHistoryLink.addEventListener("click", closeDrawer);
    }
    if (addrBtn) addrBtn.addEventListener("click", openAddressPicker);
    if (placeOrderBtn) placeOrderBtn.addEventListener("click", handlePlaceOrder);
    if (contactToggleBtn) {
      contactToggleBtn.addEventListener("click", function () {
        setContactExpanded(!contactExpanded);
      });
    }

    [nameInput, phoneInput, emailInput].forEach(function (inp) {
      if (!inp) return;
      inp.addEventListener("input", function () {
        saveDraft();
        updateTotalsAndButtons();
      });
      inp.addEventListener("blur", function () {
        saveDraft();
        updateTotalsAndButtons();
      });
    });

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
          saveDraft();
          syncTipPills();
          updateTotalsAndButtons();
        });
      });
    }

    if (tipCustomApply && tipCustomInput) {
      tipCustomApply.addEventListener("click", function () {
        const val = Math.max(0, Math.min(500, Math.round(Number(tipCustomInput.value) || 0)));
        tipAmount = val;
        tipCustomInput.value = val > 0 ? String(val) : "";
        if (val === 0 && tipCustomWrap) tipCustomWrap.hidden = true;
        saveDraft();
        syncTipPills();
        updateTotalsAndButtons();
      });
    }

    global.addEventListener("momsMagicAuthChanged", function () {
      addressesLoaded = false;
      const user = getUser();
      if (!user) {
        selectedAddress = null;
        draftAddressId = null;
        tipAmount = 0;
        setContactExpanded(false);
        if (nameInput) nameInput.value = "";
        if (phoneInput) phoneInput.value = "";
        if (emailInput) emailInput.value = "";
      } else {
        hydrateDraftIntoUI();
        applyContactFromUser();
      }
      refreshAddresses();
      updateTotalsAndButtons();
    });

    global.addEventListener("momsMagicLocationChange", function () {
      updateTotalsAndButtons();
    });

    global.addEventListener("storage", function (e) {
      if (e.key === "momsMagicCart") {
        reloadCart();
        render();
      } else if (e.key === DRAFT_KEY) {
        hydrateDraftIntoUI();
        renderSelectedAddress();
        updateTotalsAndButtons();
      }
    });

    return {
      openDrawer: openDrawer,
      closeDrawer: closeDrawer,
      render: render,
      setStage: function (next) {
        viewMode = next === "done" ? "done" : "cart";
        render();
      },
      refreshAddresses: refreshAddresses,
      resetIdempotencyKey: resetIdempotencyKey,
      isOpen: function () {
        return Boolean(drawer && drawer.classList.contains("is-open"));
      },
      getStage: function () {
        return viewMode;
      },
      getSelectedAddress: function () {
        return selectedAddress;
      },
      setSelectedAddress: function (addr) {
        selectedAddress = addr || null;
        draftAddressId = addr ? addr.id : null;
        if (addr) applyContactFromAddress(addr, false);
        saveDraft();
        renderSelectedAddress();
        updateTotalsAndButtons();
      }
    };
  }

  function resolveStandaloneThumb(item) {
    if (!item) return "";
    if (item.image && typeof item.image === "string") return item.image;
    if (item.dishId && typeof global.IMAGES === "object" && global.IMAGES !== null && global.IMAGES[item.dishId]) {
      return global.IMAGES[item.dishId];
    }
    return "";
  }

  function mountStandalone(opts) {
    const cfg = opts || {};
    const pageName = cfg.pageName || "tiffin.html";
    const CART_KEY = "momsMagicCart";
    const formatINR = cfg.formatINR || function (n) { return "₹" + Number(n || 0).toFixed(0); };
    const showToast = cfg.showToast || function () {};
    const getUser = cfg.getUser || function () {
      return typeof global.getCurrentUser === "function" ? global.getCurrentUser() : null;
    };

    let cart = load();
    function load() {
      try {
        const raw = global.localStorage.getItem(CART_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    function save() {
      try { global.localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
    }

    let ctrl = null;
    function updateQty(key, delta) {
      const it = cart.find(function (e) { return e.key === key; });
      if (!it) return;
      it.qty += delta;
      if (it.qty <= 0) cart = cart.filter(function (e) { return e.key !== key; });
      if (ctrl) ctrl.resetIdempotencyKey();
      save();
      if (ctrl) ctrl.render();
    }
    function removeItem(key) {
      cart = cart.filter(function (e) { return e.key !== key; });
      if (ctrl) ctrl.resetIdempotencyKey();
      save();
      if (ctrl) ctrl.render();
    }

    function renderItems(containerEl) {
      if (!containerEl) return;
      containerEl.innerHTML = "";
      cart.forEach(function (item) {
        const card = document.createElement("div");
        card.className = "cart-item";

        const thumb = document.createElement("div");
        thumb.className = "cart-item__thumb";
        const thumbPath = resolveStandaloneThumb(item);
        const addLetter = function () {
          const ltr = document.createElement("span");
          ltr.className = "cart-item__thumb-letter";
          ltr.textContent = (String(item.name || "M").trim().charAt(0) || "M").toUpperCase();
          thumb.appendChild(ltr);
        };
        if (thumbPath) {
          const img = document.createElement("img");
          img.src = thumbPath;
          img.alt = item.name;
          img.loading = "lazy";
          img.onerror = function () {
            img.onerror = null;
            img.remove();
            addLetter();
          };
          thumb.appendChild(img);
        } else {
          addLetter();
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
        dec.addEventListener("click", function () { updateQty(item.key, -1); });

        const qty = document.createElement("span");
        qty.className = "stepper__value";
        qty.textContent = String(item.qty);

        const inc = document.createElement("button");
        inc.type = "button";
        inc.className = "stepper__btn";
        inc.textContent = "+";
        inc.setAttribute("aria-label", "Increase quantity of " + item.name);
        inc.addEventListener("click", function () { updateQty(item.key, 1); });

        stepper.appendChild(dec);
        stepper.appendChild(qty);
        stepper.appendChild(inc);

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "cart-item__remove";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", function () { removeItem(item.key); });

        bottom.appendChild(stepper);
        bottom.appendChild(removeBtn);
        info.appendChild(bottom);

        card.appendChild(thumb);
        card.appendChild(info);
        containerEl.appendChild(card);
      });
    }

    const openBtns = Array.isArray(cfg.openBtns)
      ? cfg.openBtns.filter(Boolean)
      : [document.getElementById("cart-open-btn"), document.getElementById("cart-open-btn-mobile")].filter(Boolean);

    ctrl = createController({
      pageName: pageName,
      openBtns: openBtns,
      getCart: function () { return cart; },
      reloadCart: function () { cart = load(); },
      clearCart: function () { cart = []; save(); },
      saveCart: save,
      renderCartItems: renderItems,
      getUser: getUser,
      formatINR: formatINR,
      showToast: showToast,
      onOrderPlaced: cfg.onOrderPlaced || function () {}
    });

    openBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        cart = load();
        ctrl.openDrawer();
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (isAnyAddressModalOpen()) return;
      if (ctrl && ctrl.isOpen()) ctrl.closeDrawer();
    });

    ctrl.render();
    return ctrl;
  }

  global.MomsMagicCheckout = {
    create: createController,
    mountStandalone: mountStandalone,
    syncScrollLock: syncScrollLock,
    isAnyAddressModalOpen: isAnyAddressModalOpen,
    buildAddressIcon: buildAddressIcon,
    DRAFT_KEY: DRAFT_KEY
  };
})(window);
