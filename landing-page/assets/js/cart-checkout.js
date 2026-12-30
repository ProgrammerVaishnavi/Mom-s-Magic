/* ==========================================================================
   Mom's Magic — Shared Two-Stage Cart & Checkout Drawer Controller
   Reused identically by order.html and explore.html.
   - Stage 1 ("cart"): Your Cart (items, qty, remove, subtotal, Proceed to Checkout)
   - Stage 2 ("checkout"): Back, Selected Delivery Address (map/saved picker),
     compact Recipient Contact, optional Tip pills, single Bill Summary,
     Cash on Delivery, and Place Order (disabled until valid).
   - Stage 3 ("done"): Order confirmation with link to My Orders.
   - Preserves server-side pricing, auth-required checkout, idempotency,
     duplicate-submit guards, and cart contents across Back / address edits.
   ========================================================================== */

(function (global) {
  "use strict";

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

  function createController(opts) {
    const pageName = opts.pageName || "order.html";
    const getCart = opts.getCart;
    const clearCart = opts.clearCart;
    const saveCart = opts.saveCart;
    const renderCartItems = opts.renderCartItems;
    const getUser = opts.getUser;
    const formatINR = opts.formatINR;
    const showToast = opts.showToast || function () {};
    const onOrderPlaced = opts.onOrderPlaced || function () {};

    let stage = "cart"; // "cart" | "checkout" | "done"
    let tipAmount = 0;
    let selectedAddress = null;
    let cachedAddresses = [];
    let addressesLoaded = false;
    let isLoadingAddresses = false;
    let isPlacingOrder = false;
    let pendingIdempotencyKey = null;

    /* DOM references (identical across order.html and explore.html) */
    const drawer = document.getElementById("cart-drawer");
    const backdrop = document.getElementById("cart-backdrop");
    const bodyEl = document.getElementById("cart-body");
    const titleEl = document.getElementById("cart-drawer-title");
    const backBtn = document.getElementById("cart-back-btn");
    const closeBtn = document.getElementById("cart-close-btn");

    /* Stage 1 elements */
    const cartStageEl = document.getElementById("cart-stage");
    const shipmentCountEl = document.getElementById("cart-shipment-count");
    const cartEmptyEl = document.getElementById("cart-empty");
    const footerCartEl = document.getElementById("cart-footer-cart");
    const cartSubtotalEl = document.getElementById("cart-subtotal");
    const guestNoticeEl = document.getElementById("guest-order-notice");
    const proceedBtn = document.getElementById("checkout-toggle-btn");
    const proceedTextEl = document.getElementById("cart-proceed-text");

    /* Stage 2 elements */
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

    /* Stage 3 (confirmation) */
    const confirmEl = document.getElementById("order-confirmation");
    const confirmTextEl = document.getElementById("order-confirmation-text");
    const footerDoneEl = document.getElementById("cart-footer-done");
    const doneBtn = document.getElementById("cart-done-btn");

    const countBadges = document.querySelectorAll("[data-cart-count]");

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
        addrBtn.textContent = selectedAddress ? "Change Address" : "Add / Choose Address";
      }

      if (isLoadingAddresses && !selectedAddress) {
        const loading = document.createElement("p");
        loading.className = "checkout-addr-empty";
        loading.textContent = "Loading saved addresses...";
        addrPreviewEl.appendChild(loading);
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
      const locationBlocked =
        typeof MomsMagicLocation !== "undefined" && MomsMagicLocation.isDeliveryBlocked();
      const addrOutsideLucknow = Boolean(selectedAddress && selectedAddress.inLucknow === false);

      let validAddress = Boolean(selectedAddress && selectedAddress.address && selectedAddress.address.trim());
      let validName = Boolean(nameVal);
      let validPhone = phoneDigits.length >= 7 && phoneDigits.length <= 15;
      let validEmail = !emailVal || emailPattern.test(emailVal);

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

    function updateTotalsAndButtons() {
      const user = getUser();
      const totals = getTotals();
      const isFree = totals.deliveryFee === 0;
      const deliveryLabel = isFree ? "Delivery fee" : "Delivery fee";

      if (cartSubtotalEl) cartSubtotalEl.textContent = formatINR(totals.subtotal);
      if (guestNoticeEl) guestNoticeEl.hidden = Boolean(user);
      if (proceedTextEl) {
        proceedTextEl.textContent = user ? "Proceed to Checkout" : "Login to Proceed";
      }

      if (billItemsEl) billItemsEl.textContent = formatINR(totals.subtotal);
      if (billDeliveryLabelEl) billDeliveryLabelEl.textContent = deliveryLabel;
      if (billDeliveryValueEl) {
        billDeliveryValueEl.textContent = isFree ? "Free" : formatINR(totals.deliveryFee);
        billDeliveryValueEl.classList.toggle("cart-bill__value--free", isFree);
      }
      if (billTipRowEl && billTipValueEl) {
        billTipRowEl.hidden = totals.tip <= 0;
        billTipValueEl.textContent = formatINR(totals.tip);
      }
      if (billGrandTotalEl) billGrandTotalEl.textContent = formatINR(totals.grandTotal);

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
        renderSelectedAddress();
        updateTotalsAndButtons();
        return [];
      }
      isLoadingAddresses = true;
      renderSelectedAddress();
      try {
        const list = await MomsMagicOrdersAPI.listAddresses();
        cachedAddresses = Array.isArray(list) ? list : [];
        addressesLoaded = true;
        const targetId = preferredId || (selectedAddress && selectedAddress.id) || null;
        const matched = targetId
          ? cachedAddresses.find(function (a) { return a.id === targetId; })
          : null;
        if (matched) {
          selectedAddress = matched;
        } else if (cachedAddresses.length > 0 && !selectedAddress) {
          selectedAddress = cachedAddresses[0];
          applyContactFromAddress(selectedAddress, false);
        } else if (selectedAddress && !cachedAddresses.some(function (a) { return a.id === selectedAddress.id; })) {
          selectedAddress = cachedAddresses[0] || null;
        }
      } catch {
        // Keep whatever already selected; allow opening picker/retry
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
        window.location.href = "login.html?next=" + encodeURIComponent(pageName);
        return;
      }
      if (typeof MomsMagicAddressManager === "undefined") {
        showToast("Address selector is loading. Please try again.");
        return;
      }
      MomsMagicAddressManager.openSavedPicker({
        selectedId: selectedAddress ? selectedAddress.id : null,
        onSelect: function (addr) {
          if (!addr) return;
          selectedAddress = addr;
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
          if (selectedAddress) {
            const match = cachedAddresses.find(function (a) { return a.id === selectedAddress.id; });
            selectedAddress = match || cachedAddresses[0] || null;
            renderSelectedAddress();
            updateTotalsAndButtons();
          }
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
      renderCartItems();
      updateTotalsAndButtons();
    }

    async function handlePlaceOrder() {
      if (isPlacingOrder) return;
      if (submitErrorEl) submitErrorEl.textContent = "";

      const user = getUser();
      if (!user) {
        saveCart();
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
        opts.openBtns.forEach(function (b) {
          b.setAttribute("aria-expanded", "true");
        });
      }
      if (stage === "done" && getCart().length > 0) {
        stage = "cart";
      }
      syncScrollLock();
      render();
    }

    function closeDrawer() {
      if (!drawer || !backdrop) return;
      backdrop.hidden = true;
      drawer.classList.remove("is-open");
      drawer.setAttribute("aria-hidden", "true");
      if (opts.openBtns) {
        opts.openBtns.forEach(function (b) {
          b.setAttribute("aria-expanded", "false");
        });
      }
      if (stage === "done") stage = "cart";
      syncScrollLock();
    }

    function resetIdempotencyKey() {
      pendingIdempotencyKey = null;
    }

    /* Bind UI events */
    if (backBtn) {
      backBtn.addEventListener("click", function () {
        if (isPlacingOrder) return;
        setStage("cart");
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", closeDrawer);
    }
    if (doneBtn) {
      doneBtn.addEventListener("click", closeDrawer);
    }
    if (backdrop) {
      backdrop.addEventListener("click", closeDrawer);
    }
    if (proceedBtn) {
      proceedBtn.addEventListener("click", function () {
        if (getCart().length === 0) return;
        if (!getUser()) {
          saveCart();
          window.location.href = "login.html?next=" + encodeURIComponent(pageName);
          return;
        }
        setStage("checkout");
      });
    }
    if (addrBtn) {
      addrBtn.addEventListener("click", openAddressPicker);
    }
    if (placeOrderBtn) {
      placeOrderBtn.addEventListener("click", handlePlaceOrder);
    }
    if (checkoutStageEl) {
      checkoutStageEl.addEventListener("submit", function (e) {
        e.preventDefault();
        handlePlaceOrder();
      });
    }

    [nameInput, phoneInput, emailInput].forEach(function (inp) {
      if (!inp) return;
      inp.addEventListener("input", function () {
        updateTotalsAndButtons();
      });
      inp.addEventListener("blur", function () {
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
        syncTipPills();
        updateTotalsAndButtons();
      });
    }

    global.addEventListener("momsMagicAuthChanged", function () {
      addressesLoaded = false;
      refreshAddresses();
      updateTotalsAndButtons();
    });

    global.addEventListener("momsMagicLocationChanged", function () {
      updateTotalsAndButtons();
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
      }
    };
  }

  global.MomsMagicCheckout = {
    create: createController,
    syncScrollLock: syncScrollLock,
    isAnyAddressModalOpen: isAnyAddressModalOpen
  };
})(window);
