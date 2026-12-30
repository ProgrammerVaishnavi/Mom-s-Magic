/* ==========================================================================
   Mom's Magic — Shared Reusable Cart & Checkout Drawer Component
   Single source of truth for BOTH order.html and explore.html:
   - Mounts identical drawer DOM into #mm-cart-drawer-root (or document.body).
   - Stage 1 ("cart"): Your Cart (items, qty, remove, subtotal, Proceed).
   - Stage 2 ("checkout"): Back, Selected Delivery Address (map/saved picker),
     compact Recipient Contact, optional Tip pills, single Bill Summary,
     Cash on Delivery, and Place Order (disabled until valid).
   - Stage 3 ("done"): Order confirmation with View My Orders link.
   - Syncs cart items ("momsMagicCart") AND checkout draft
     ("momsMagicCheckoutDraft": selectedAddressId, tipAmount, contact)
     across order.html, explore.html, and open browser tabs (scoped per user).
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
    } else if (label === "Other") {
      p.setAttribute("d", "M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0ZM12 10m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0");
    } else {
      p.setAttribute("d", "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z");
    }
    svg.appendChild(p);
    return svg;
  }

  function buildDrawerMarkup(pageName) {
    const loginHref = "login.html?next=" + encodeURIComponent(pageName);
    const historyHref = pageName === "order.html" ? "#my-orders" : "order.html#my-orders";
    return (
      '<div class="drawer-backdrop" id="cart-backdrop" hidden></div>' +
      '<aside class="cart-drawer cart-drawer--unified" id="cart-drawer" aria-label="Shopping cart and checkout" aria-hidden="true">' +
        '<div class="cart-drawer__header">' +
          '<div class="cart-drawer__title-group">' +
            '<button type="button" class="cart-back-btn" id="cart-back-btn" aria-label="Back to cart" hidden>' +
              '<svg class="icon icon--md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M19 12H5" /><path d="m12 19-7-7 7-7" />' +
              '</svg>' +
            '</button>' +
            '<h2 class="cart-drawer__title" id="cart-drawer-title">Your Cart</h2>' +
          '</div>' +
          '<button type="button" class="cart-close-btn" id="cart-close-btn" aria-label="Close cart">' +
            '<svg class="icon icon--md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<path d="M18 6 6 18" /><path d="m6 6 12 12" />' +
            '</svg>' +
          '</button>' +
        '</div>' +

        '<div class="cart-drawer__body" id="cart-body">' +
          '<div class="cart-stage" id="cart-stage">' +
            '<div class="cart-card cart-shipment" id="cart-shipment">' +
              '<span class="cart-shipment__icon" aria-hidden="true">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                  '<circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15.5 14" />' +
                '</svg>' +
              '</span>' +
              '<div>' +
                '<p class="cart-shipment__title">Freshly cooked home meals</p>' +
                '<p class="cart-shipment__subtitle" id="cart-shipment-count">0 fresh meals in your cart</p>' +
              '</div>' +
            '</div>' +
            '<div class="cart-card cart-items-card" id="cart-items-card">' +
              '<div class="cart-items" id="cart-items"></div>' +
            '</div>' +
          '</div>' +

          '<div class="cart-empty" id="cart-empty" hidden>' +
            '<p class="cart-empty__title">Your cart is empty</p>' +
            '<p class="cart-empty__text">Add a homemade dish or customise a thali to get started.</p>' +
          '</div>' +

          '<form class="checkout-stage" id="checkout-stage" hidden novalidate>' +
            '<div class="cart-card checkout-card">' +
              '<div class="checkout-card__head">' +
                '<h3 class="checkout-card__title">Delivery Address</h3>' +
                '<button type="button" class="checkout-addr-btn" id="checkout-addr-btn">Add / Choose Address</button>' +
              '</div>' +
              '<div id="checkout-selected-addr"></div>' +
              '<p class="order-error" id="checkout-address-error" role="alert"></p>' +
            '</div>' +

            '<div class="cart-card checkout-card">' +
              '<div class="checkout-card__head">' +
                '<h3 class="checkout-card__title">Recipient Contact</h3>' +
              '</div>' +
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

            '<div class="cart-card checkout-card checkout-tip-card">' +
              '<div class="checkout-card__head">' +
                '<h3 class="checkout-card__title">Delivery Partner Tip</h3>' +
                '<span class="checkout-tip-card__hint">Optional</span>' +
              '</div>' +
              '<div class="tip-pills" id="tip-pills" role="group" aria-label="Select delivery partner tip">' +
                '<button type="button" class="tip-pill" data-tip="20" aria-pressed="false">₹20</button>' +
                '<button type="button" class="tip-pill" data-tip="30" aria-pressed="false">₹30</button>' +
                '<button type="button" class="tip-pill" data-tip="50" aria-pressed="false">₹50</button>' +
                '<button type="button" class="tip-pill" data-tip="custom" aria-pressed="false">Custom</button>' +
              '</div>' +
              '<div class="tip-custom-wrap" id="tip-custom-wrap" hidden>' +
                '<span class="tip-custom-prefix" aria-hidden="true">₹</span>' +
                '<input type="number" id="tip-custom-input" class="tip-custom-input" min="0" max="500" step="1" placeholder="Enter tip" aria-label="Custom tip amount in rupees" />' +
                '<button type="button" class="tip-custom-apply" id="tip-custom-apply">Apply</button>' +
              '</div>' +
            '</div>' +

            '<div class="cart-card checkout-card cart-bill">' +
              '<h3 class="checkout-card__title">Bill Summary</h3>' +
              '<div class="cart-bill__row"><span>Items total</span><span class="cart-bill__value" id="bill-items-total">₹0</span></div>' +
              '<div class="cart-bill__row"><span id="bill-delivery-label">Delivery fee</span><span class="cart-bill__value" id="bill-delivery-value">₹30</span></div>' +
              '<div class="cart-bill__row" id="bill-tip-row" hidden><span>Delivery partner tip</span><span class="cart-bill__value" id="bill-tip-value">₹0</span></div>' +
              '<div class="cart-bill__divider" aria-hidden="true"></div>' +
              '<div class="cart-bill__row cart-bill__row--total"><span>Total payable</span><strong id="bill-grand-total">₹0</strong></div>' +
              '<p class="checkout-bill-note">Free delivery on orders of ₹199 or more. Currently delivering only in Lucknow.</p>' +
            '</div>' +

            '<div class="cart-card checkout-card checkout-payment-card">' +
              '<div class="checkout-payment-row">' +
                '<div>' +
                  '<p class="checkout-payment-title">Cash on Delivery</p>' +
                  '<p class="checkout-payment-sub">Pay when your meal arrives. Server-verified total.</p>' +
                '</div>' +
                '<span class="checkout-payment-badge">COD</span>' +
              '</div>' +
              '<p class="checkout-policy-inline">Cancel within 10 minutes in My Orders. <a href="policy.html">Read policy</a>.</p>' +
            '</div>' +

            '<p class="order-error checkout-submit-error" id="checkout-submit-error" role="alert"></p>' +
          '</form>' +

          '<div class="order-confirmation" id="order-confirmation" hidden role="status" aria-live="polite">' +
            '<div class="order-confirmation__icon" aria-hidden="true">' +
              '<svg class="icon icon--lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>' +
            '</div>' +
            '<h3 class="order-confirmation__title">Order Placed!</h3>' +
            '<p class="order-confirmation__text" id="order-confirmation-text"></p>' +
            '<p class="checkout-note">Payment method: Cash on Delivery.</p>' +
            '<a class="order-btn order-btn--soft order-btn--sm" href="' + historyHref + '" id="order-confirm-history-link">View My Orders</a>' +
          '</div>' +
        '</div>' +

        '<div class="cart-drawer__footer cart-drawer__footer--stage" id="cart-footer-cart">' +
          '<div class="cart-subtotal"><span>Subtotal</span><strong id="cart-subtotal">₹0</strong></div>' +
          '<p class="guest-notice" id="guest-order-notice" hidden><a href="' + loginHref + '">Log in</a> to proceed to checkout and save your orders.</p>' +
          '<button type="button" class="cart-stage-cta" id="checkout-toggle-btn"><span id="cart-proceed-text">Proceed to Checkout</span></button>' +
        '</div>' +

        '<div class="cart-drawer__footer cart-drawer__footer--stage" id="cart-footer-checkout" hidden>' +
          '<p class="checkout-ready-hint" id="checkout-ready-hint" hidden></p>' +
          '<button type="button" class="cart-stage-cta" id="checkout-submit-btn" disabled><span id="checkout-submit-label">Place Order</span></button>' +
        '</div>' +

        '<div class="cart-drawer__footer cart-drawer__footer--stage" id="cart-footer-done" hidden>' +
          '<button type="button" class="cart-stage-cta" id="cart-done-btn">Done</button>' +
        '</div>' +
      '</aside>'
    );
  }

  function ensureDrawerMounted(pageName) {
    let existing = document.getElementById("cart-drawer");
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

    let stage = "cart"; // "cart" | "checkout" | "done"
    let tipAmount = 0;
    let selectedAddress = null;
    let draftAddressId = null;
    let cachedAddresses = [];
    let addressesLoaded = false;
    let addressLoadFailed = false;
    let isLoadingAddresses = false;
    let isPlacingOrder = false;
    let pendingIdempotencyKey = null;

    /* DOM references (mounted identically on order.html and explore.html) */
    const drawer = document.getElementById("cart-drawer");
    const backdrop = document.getElementById("cart-backdrop");
    const bodyEl = document.getElementById("cart-body");
    const titleEl = document.getElementById("cart-drawer-title");
    const backBtn = document.getElementById("cart-back-btn");
    const closeBtn = document.getElementById("cart-close-btn");

    const cartStageEl = document.getElementById("cart-stage");
    const cartItemsContainerEl = document.getElementById("cart-items");
    const shipmentCountEl = document.getElementById("cart-shipment-count");
    const cartEmptyEl = document.getElementById("cart-empty");
    const footerCartEl = document.getElementById("cart-footer-cart");
    const cartSubtotalEl = document.getElementById("cart-subtotal");
    const guestNoticeEl = document.getElementById("guest-order-notice");
    const proceedBtn = document.getElementById("checkout-toggle-btn");
    const proceedTextEl = document.getElementById("cart-proceed-text");

    const checkoutStageEl = document.getElementById("checkout-stage");
    const addrBtn = document.getElementById("checkout-addr-btn");
    const addrPreviewEl = document.getElementById("checkout-selected-addr");
    const addrErrorEl = document.getElementById("checkout-address-error");

    const nameInput = document.getElementById("checkout-name");
    const phoneInput = document.getElementById("checkout-phone");
    const emailInput = document.getElementById("checkout-email");
    const nameErrorEl = document.getElementById("checkout-name-error");
    const phoneErrorEl = document.getElementById("checkout-phone-error");
    const emailErrorEl = document.getElementById("checkout-email-error");

    const tipPillsEl = document.getElementById("tip-pills");
    const tipCustomWrap = document.getElementById("tip-custom-wrap");
    const tipCustomInput = document.getElementById("tip-custom-input");
    const tipCustomApply = document.getElementById("tip-custom-apply");

    const billItemsEl = document.getElementById("bill-items-total");
    const billDeliveryLabelEl = document.getElementById("bill-delivery-label");
    const billDeliveryValueEl = document.getElementById("bill-delivery-value");
    const billTipRowEl = document.getElementById("bill-tip-row");
    const billTipValueEl = document.getElementById("bill-tip-value");
    const billGrandTotalEl = document.getElementById("bill-grand-total");

    const submitErrorEl = document.getElementById("checkout-submit-error");
    const footerCheckoutEl = document.getElementById("cart-footer-checkout");
    const readyHintEl = document.getElementById("checkout-ready-hint");
    const placeOrderBtn = document.getElementById("checkout-submit-btn");
    const placeOrderLabelEl = document.getElementById("checkout-submit-label");

    const confirmEl = document.getElementById("order-confirmation");
    const confirmTextEl = document.getElementById("order-confirmation-text");
    const confirmHistoryLink = document.getElementById("order-confirm-history-link");
    const footerDoneEl = document.getElementById("cart-footer-done");
    const doneBtn = document.getElementById("cart-done-btn");

    const countBadges = document.querySelectorAll("[data-cart-count]");

    /* ------------------------------------------------------------------
       Cross-page & cross-tab checkout draft sync (user-scoped, cleared on logout/order)
       ------------------------------------------------------------------ */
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
        const payload = {
          userId: user ? user.id || "" : "",
          selectedAddressId: (selectedAddress && selectedAddress.id) || draftAddressId || null,
          tipAmount: Math.max(0, Number(tipAmount) || 0),
          contact: {
            name: nameInput ? nameInput.value : "",
            phone: phoneInput ? phoneInput.value : "",
            email: emailInput ? emailInput.value : ""
          }
        };
        global.localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      } catch {
        // Ignore storage quota errors
      }
    }

    function clearDraft() {
      draftAddressId = null;
      try {
        global.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // Ignore
      }
    }

    function hydrateDraftIntoUI() {
      const draft = readDraft();
      if (!draft) return;
      tipAmount = Math.max(0, Math.min(500, Math.round(Number(draft.tipAmount) || 0)));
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
    }

    function getTotals() {
      const cart = getCart();
      const subtotal = cart.reduce(function (sum, item) {
        return sum + Number(item.unitPrice || 0) * Number(item.qty || 0);
      }, 0);
      const deliveryFee =
        typeof MomsMagicDelivery !== "undefined"
          ? MomsMagicDelivery.getDeliveryFee(subtotal)
          : 0;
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
    }

    function renderSelectedAddress() {
      if (!addrPreviewEl) return;
      addrPreviewEl.innerHTML = "";

      if (addrBtn) {
        addrBtn.disabled = isLoadingAddresses || isPlacingOrder;
        addrBtn.textContent = selectedAddress ? "Change Address" : "Add / Choose Address";
      }

      if (isLoadingAddresses && !selectedAddress) {
        const loading = document.createElement("p");
        loading.className = "checkout-addr-empty";
        loading.textContent = "Loading saved addresses...";
        addrPreviewEl.appendChild(loading);
        return;
      }

      if (addressLoadFailed && !selectedAddress) {
        const err = document.createElement("p");
        err.className = "checkout-addr-empty checkout-addr-empty--error";
        err.textContent = "Could not load saved addresses. Tap Add / Choose Address to retry or add one.";
        addrPreviewEl.appendChild(err);
        return;
      }

      if (!selectedAddress) {
        const empty = document.createElement("p");
        empty.className = "checkout-addr-empty";
        empty.textContent =
          cachedAddresses.length > 0
            ? "Choose a saved delivery address to continue."
            : "No saved address yet. Add one with the map or manual entry.";
        addrPreviewEl.appendChild(empty);
        return;
      }

      const card = document.createElement("div");
      card.className = "checkout-addr-preview";

      const iconWrap = document.createElement("span");
      iconWrap.className = "checkout-addr-preview__icon";
      iconWrap.appendChild(buildAddressIcon(selectedAddress.label || "Home"));

      const info = document.createElement("div");
      info.className = "checkout-addr-preview__info";

      const top = document.createElement("div");
      top.className = "checkout-addr-preview__top";

      const labelEl = document.createElement("span");
      labelEl.className = "checkout-addr-preview__label";
      labelEl.textContent = selectedAddress.label || "Home";
      top.appendChild(labelEl);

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

      const textEl = document.createElement("p");
      textEl.className = "checkout-addr-preview__text";
      textEl.textContent = selectedAddress.address || "";

      info.appendChild(top);
      info.appendChild(textEl);

      if (selectedAddress.instructions) {
        const noteEl = document.createElement("p");
        noteEl.className = "checkout-addr-preview__note";
        noteEl.textContent = "Note: " + selectedAddress.instructions;
        info.appendChild(noteEl);
      }

      card.appendChild(iconWrap);
      card.appendChild(info);
      addrPreviewEl.appendChild(card);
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
      if (!user) hint = "Please log in to place your order.";
      else if (cart.length === 0) hint = "Your cart is empty.";
      else if (!validAddress) hint = "Select a delivery address to place your order.";
      else if (locationBlocked) hint = MomsMagicLocation.getDeliveryBlockMessage();
      else if (addrOutsideLucknow) hint = "Selected address is outside Lucknow delivery zone.";
      else if (!validName) hint = "Enter recipient name to continue.";
      else if (!validPhone) hint = "Enter a valid mobile number to continue.";
      else if (!validEmail) hint = "Enter a valid email address to continue.";

      return {
        ok: Boolean(user && cart.length > 0 && validAddress && !locationBlocked && !addrOutsideLucknow && validName && validPhone && validEmail),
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

    function setFormDisabled(disabled) {
      [nameInput, phoneInput, emailInput].forEach(function (inp) {
        if (inp) inp.disabled = disabled;
      });
      if (addrBtn) addrBtn.disabled = disabled || isLoadingAddresses;
      if (backBtn) backBtn.disabled = disabled;
    }

    function updateTotalsAndButtons() {
      const user = getUser();
      const totals = getTotals();
      const isFree = totals.deliveryFee === 0;

      if (cartSubtotalEl) cartSubtotalEl.textContent = formatINR(totals.subtotal);
      if (guestNoticeEl) guestNoticeEl.hidden = Boolean(user);
      if (proceedTextEl) {
        proceedTextEl.textContent = user ? "Proceed to Checkout" : "Login to Proceed";
      }

      if (billItemsEl) billItemsEl.textContent = formatINR(totals.subtotal);
      if (billDeliveryLabelEl) billDeliveryLabelEl.textContent = "Delivery fee";
      if (billDeliveryValueEl) {
        billDeliveryValueEl.textContent = isFree ? "Free" : formatINR(totals.deliveryFee);
        billDeliveryValueEl.classList.toggle("cart-bill__value--free", isFree);
      }
      if (billTipRowEl && billTipValueEl) {
        billTipRowEl.hidden = totals.tip <= 0;
        billTipValueEl.textContent = formatINR(totals.tip);
      }
      if (billGrandTotalEl) billGrandTotalEl.textContent = formatINR(totals.grandTotal);

      setFormDisabled(isPlacingOrder);

      if (placeOrderBtn && placeOrderLabelEl) {
        if (isPlacingOrder) {
          placeOrderBtn.disabled = true;
          placeOrderLabelEl.textContent = "Placing Order...";
          if (readyHintEl) readyHintEl.hidden = true;
        } else {
          const check = getValidationState(false);
          placeOrderBtn.disabled = !check.ok;
          placeOrderLabelEl.textContent = "Place Order · " + formatINR(totals.grandTotal);
          if (readyHintEl) {
            readyHintEl.textContent = check.hint;
            readyHintEl.hidden = !check.hint;
          }
        }
      }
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
        } else if (cachedAddresses.length > 0 && !selectedAddress) {
          selectedAddress = cachedAddresses[0];
          draftAddressId = selectedAddress.id;
          applyContactFromAddress(selectedAddress, false);
        } else if (selectedAddress && !cachedAddresses.some(function (a) { return a.id === selectedAddress.id; })) {
          selectedAddress = cachedAddresses[0] || null;
          draftAddressId = selectedAddress ? selectedAddress.id : null;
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
          }
          saveDraft();
          renderSelectedAddress();
          updateTotalsAndButtons();
        }
      });
    }

    function clearFormErrors() {
      if (addrErrorEl) addrErrorEl.textContent = "";
      if (nameErrorEl) nameErrorEl.textContent = "";
      if (phoneErrorEl) phoneErrorEl.textContent = "";
      if (emailErrorEl) emailErrorEl.textContent = "";
      if (submitErrorEl) submitErrorEl.textContent = "";
    }

    function setStage(nextStage) {
      stage = nextStage;
      if (bodyEl) bodyEl.scrollTop = 0;
      if (stage === "checkout") {
        clearFormErrors();
        applyContactFromUser();
        if (selectedAddress) applyContactFromAddress(selectedAddress, false);
        if (!addressesLoaded && !isLoadingAddresses) refreshAddresses();
      }
      render();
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
          totalCount + (totalCount === 1 ? " fresh meal in your cart" : " fresh meals in your cart");
      }

      if (stage === "done") {
        if (titleEl) titleEl.textContent = "Order Placed";
        if (backBtn) backBtn.hidden = true;
        if (cartStageEl) cartStageEl.hidden = true;
        if (checkoutStageEl) checkoutStageEl.hidden = true;
        if (cartEmptyEl) cartEmptyEl.hidden = true;
        if (confirmEl) confirmEl.hidden = false;
        if (footerCartEl) footerCartEl.hidden = true;
        if (footerCheckoutEl) footerCheckoutEl.hidden = true;
        if (footerDoneEl) footerDoneEl.hidden = false;
        return;
      }

      if (confirmEl) confirmEl.hidden = true;
      if (footerDoneEl) footerDoneEl.hidden = true;

      if (cart.length === 0) {
        stage = "cart";
        if (titleEl) titleEl.textContent = "Your Cart";
        if (backBtn) backBtn.hidden = true;
        if (cartStageEl) cartStageEl.hidden = true;
        if (checkoutStageEl) checkoutStageEl.hidden = true;
        if (cartEmptyEl) cartEmptyEl.hidden = false;
        if (footerCartEl) footerCartEl.hidden = true;
        if (footerCheckoutEl) footerCheckoutEl.hidden = true;
        return;
      }

      if (cartEmptyEl) cartEmptyEl.hidden = true;

      if (stage === "checkout" && getUser()) {
        if (titleEl) titleEl.textContent = "Checkout";
        if (backBtn) backBtn.hidden = false;
        if (cartStageEl) cartStageEl.hidden = true;
        if (checkoutStageEl) checkoutStageEl.hidden = false;
        if (footerCartEl) footerCartEl.hidden = true;
        if (footerCheckoutEl) footerCheckoutEl.hidden = false;
        syncTipPills();
        renderSelectedAddress();
        updateTotalsAndButtons();
        return;
      }

      stage = "cart";
      if (titleEl) titleEl.textContent = "Your Cart";
      if (backBtn) backBtn.hidden = true;
      if (cartStageEl) cartStageEl.hidden = false;
      if (checkoutStageEl) checkoutStageEl.hidden = true;
      if (footerCartEl) footerCartEl.hidden = false;
      if (footerCheckoutEl) footerCheckoutEl.hidden = true;
      renderCartItems(cartItemsContainerEl);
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
        updateTotalsAndButtons();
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
          cartItems: getCart()
        });

        pendingIdempotencyKey = null;
        tipAmount = 0;
        if (tipCustomWrap) tipCustomWrap.hidden = true;
        if (tipCustomInput) tipCustomInput.value = "";
        syncTipPills();
        clearDraft();
        clearCart();

        if (confirmTextEl) {
          confirmTextEl.textContent =
            "Thank you, " +
            check.nameVal +
            "! Order " +
            result.order_code +
            " (" +
            formatINR(result.total_amount) +
            ", Cash on Delivery · Status: " +
            MomsMagicOrdersAPI.formatStatusLabel(result.order_status) +
            ") has been placed and added to My Orders.";
        }
        setStage("done");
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
      if (stage === "done" && getCart().length > 0) stage = "cart";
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
      if (stage === "done") stage = "cart";
      syncScrollLock();
    }

    function resetIdempotencyKey() {
      pendingIdempotencyKey = null;
    }

    /* Hydrate persisted checkout draft on page load */
    hydrateDraftIntoUI();

    /* Bind UI events */
    if (backBtn) {
      backBtn.addEventListener("click", function () {
        if (isPlacingOrder) return;
        setStage("cart");
      });
    }
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    if (doneBtn) doneBtn.addEventListener("click", closeDrawer);
    if (backdrop) backdrop.addEventListener("click", closeDrawer);
    if (confirmHistoryLink && pageName === "order.html") {
      confirmHistoryLink.addEventListener("click", function () {
        closeDrawer();
      });
    }
    if (proceedBtn) {
      proceedBtn.addEventListener("click", function () {
        if (getCart().length === 0) return;
        if (!getUser()) {
          saveCart();
          saveDraft();
          window.location.href = "login.html?next=" + encodeURIComponent(pageName);
          return;
        }
        setStage("checkout");
      });
    }
    if (addrBtn) addrBtn.addEventListener("click", openAddressPicker);
    if (placeOrderBtn) placeOrderBtn.addEventListener("click", handlePlaceOrder);
    if (checkoutStageEl) {
      checkoutStageEl.addEventListener("submit", function (e) {
        e.preventDefault();
        handlePlaceOrder();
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
        if (nameInput) nameInput.value = "";
        if (phoneInput) phoneInput.value = "";
        if (emailInput) emailInput.value = "";
      } else {
        hydrateDraftIntoUI();
      }
      refreshAddresses();
      updateTotalsAndButtons();
    });

    global.addEventListener("momsMagicLocationChange", function () {
      updateTotalsAndButtons();
    });

    /* Sync cart items & checkout draft live across open tabs */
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
      setStage: setStage,
      refreshAddresses: refreshAddresses,
      resetIdempotencyKey: resetIdempotencyKey,
      isOpen: function () {
        return Boolean(drawer && drawer.classList.contains("is-open"));
      },
      getStage: function () {
        return stage;
      },
      getSelectedAddress: function () {
        return selectedAddress;
      },
      setSelectedAddress: function (addr) {
        selectedAddress = addr || null;
        draftAddressId = addr ? addr.id : null;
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
