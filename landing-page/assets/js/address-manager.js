/* ==========================================================================
   Mom's Magic — Reusable Map-Based Structured Address Manager
   - Leaflet.js interactive map with private backend Geoapify tile proxy
     (keeps GEOAPIFY_API_KEY strictly on the server; zero browser key leaks).
   - Structured fields for Home, Hostel, PG, Work, and Other.
   - Explicit GPS action only (never auto-prompts for location permission).
   - Graceful manual fallback if map tiles / Leaflet CDN are unavailable.
   - Backward-compatible with pre-011 & post-011 public.addresses schema.
   ========================================================================== */

(function (global) {
  "use strict";

  const LUCKNOW_CENTER = [26.8467, 80.9462];
  const LOCAL_API_BASE = "http://localhost:3000";
  const LEAFLET_CSS = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
  const LEAFLET_JS = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";

  const CATEGORY_FIELDS = {
    Home: [
      { key: "flatNo", label: "Flat / House number", placeholder: "e.g., B-204 or 14/2", required: true },
      { key: "buildingName", label: "Building name", placeholder: "e.g., Shanti Apartments", required: true },
      { key: "floor", label: "Floor (optional)", placeholder: "e.g., 2nd floor", required: false }
    ],
    Hostel: [
      { key: "hostelName", label: "Hostel name", placeholder: "e.g., Boys Hostel Block B", required: true },
      { key: "college", label: "College / University (optional)", placeholder: "e.g., Campus name", required: false },
      { key: "roomNo", label: "Room number", placeholder: "e.g., 312", required: true },
      { key: "floor", label: "Floor (optional)", placeholder: "e.g., 3rd floor", required: false }
    ],
    PG: [
      { key: "pgName", label: "PG accommodation name", placeholder: "e.g., Sunshine Residency PG", required: true },
      { key: "roomNo", label: "Room number", placeholder: "e.g., 104", required: true },
      { key: "floor", label: "Floor (optional)", placeholder: "e.g., 1st floor", required: false }
    ],
    Work: [
      { key: "officeNo", label: "Office / Flat / Room number", placeholder: "e.g., Suite 402", required: true },
      { key: "buildingName", label: "Building / Company name", placeholder: "e.g., Cyber Heights", required: true },
      { key: "floor", label: "Floor (optional)", placeholder: "e.g., 4th floor", required: false }
    ],
    Other: [
      { key: "buildingName", label: "Building / Location name", placeholder: "e.g., Library / Studio", required: true },
      { key: "floor", label: "Floor (optional)", placeholder: "e.g., Ground floor", required: false },
      { key: "addressDetails", label: "House / Flat / Room / Details", placeholder: "e.g., Wing, gate, or desk info", required: true, full: true }
    ]
  };

  function isLocalHost() {
    const h = (global.location && global.location.hostname) || "";
    return h === "localhost" || h === "127.0.0.1";
  }

  function getApiBases() {
    const bases = [];
    if (global.MOMS_MAGIC_LOCATION_API_BASE) {
      bases.push(String(global.MOMS_MAGIC_LOCATION_API_BASE).replace(/\/+$/, ""));
    }
    if (isLocalHost()) bases.push(LOCAL_API_BASE);
    const cfg =
      global.MOMS_MAGIC_CONFIG && global.MOMS_MAGIC_CONFIG.API_BASE_URL
        ? String(global.MOMS_MAGIC_CONFIG.API_BASE_URL).replace(/\/+$/, "")
        : "";
    if (cfg && !bases.includes(cfg)) bases.push(cfg);
    return bases;
  }

  async function apiFetchJson(pathAndQuery, signal) {
    const bases = getApiBases();
    let lastErr = null;
    for (let i = 0; i < bases.length; i++) {
      try {
        const res = await fetch(bases[i] + pathAndQuery, { signal: signal });
        let data = null;
        try { data = await res.json(); } catch {}
        if (res.status === 503 && data && data.configured === false) {
          lastErr = { status: 503, data: data };
          continue;
        }
        return { ok: res.ok, status: res.status, data: data, base: bases[i] };
      } catch (err) {
        if (err && err.name === "AbortError") throw err;
        lastErr = err;
      }
    }
    if (lastErr && lastErr.status === 503) {
      return { ok: false, status: 503, data: lastErr.data };
    }
    throw lastErr || new Error("Location service unavailable.");
  }

  function getCategoryIconSvg(label) {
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

  let leafletLoadPromise = null;
  function loadLeaflet() {
    if (global.L && typeof global.L.map === "function") {
      return Promise.resolve(global.L);
    }
    if (leafletLoadPromise) return leafletLoadPromise;
    leafletLoadPromise = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[href="' + LEAFLET_CSS + '"]')) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = LEAFLET_CSS;
        document.head.appendChild(link);
      }
      const script = document.createElement("script");
      script.src = LEAFLET_JS;
      script.async = true;
      script.onload = function () {
        if (global.L) resolve(global.L);
        else reject(new Error("Leaflet failed to initialize"));
      };
      script.onerror = function () {
        reject(new Error("Could not load map library"));
      };
      document.head.appendChild(script);
    });
    return leafletLoadPromise;
  }

  function formatStructuredAddress(label, details, common) {
    const parts = [];
    const fmtFloor = function (v) {
      const s = String(v || "").trim();
      return s ? (/^floor\b/i.test(s) ? s : "Floor " + s) : "";
    };
    if (label === "Home") {
      if (details.flatNo) parts.push(/^flat\b/i.test(details.flatNo) ? details.flatNo : "Flat " + details.flatNo);
      if (details.buildingName) parts.push(details.buildingName);
      if (details.floor) parts.push(fmtFloor(details.floor));
    } else if (label === "Hostel") {
      if (details.hostelName) parts.push(details.hostelName);
      if (details.roomNo) parts.push(/^room\b/i.test(details.roomNo) ? details.roomNo : "Room " + details.roomNo);
      if (details.floor) parts.push(fmtFloor(details.floor));
      if (details.college) parts.push(details.college);
    } else if (label === "PG") {
      if (details.pgName) parts.push(details.pgName);
      if (details.roomNo) parts.push(/^room\b/i.test(details.roomNo) ? details.roomNo : "Room " + details.roomNo);
      if (details.floor) parts.push(fmtFloor(details.floor));
    } else if (label === "Work") {
      if (details.officeNo) parts.push(details.officeNo);
      if (details.buildingName) parts.push(details.buildingName);
      if (details.floor) parts.push(fmtFloor(details.floor));
    } else {
      if (details.buildingName) parts.push(details.buildingName);
      if (details.floor) parts.push(fmtFloor(details.floor));
      if (details.addressDetails) parts.push(details.addressDetails);
    }
    if (common.area) parts.push(common.area);
    if (common.landmark) {
      parts.push(/^near\b/i.test(common.landmark) ? common.landmark : "Near " + common.landmark);
    }
    const cityPin = [common.city, common.pincode].filter(Boolean).join(" - ");
    if (cityPin) parts.push(cityPin);
    if (common.instructions) parts.push("Note: " + common.instructions);
    return parts.join(", ");
  }

  /* ------------------------------------------------------------------------
     1. SAVED ADDRESS LIST RENDERER (reused on order, explore & tiffin)
     ------------------------------------------------------------------------ */
  function renderSavedAddressesPanel(container, options) {
    if (!container) return;
    const opts = options || {};
    const addresses = Array.isArray(opts.addresses) ? opts.addresses : [];
    const selectedId = opts.selectedId || null;
    const onSelect = opts.onSelect || function () {};
    const onAdd = opts.onAdd || function () {};
    const onEdit = opts.onEdit || function () {};
    const onDelete = opts.onDelete || function () {};

    container.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "mm-addr-panel";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "mm-addr-add-btn";
    addBtn.textContent = "+ Add a new address";
    addBtn.addEventListener("click", onAdd);
    wrap.appendChild(addBtn);

    if (addresses.length === 0) {
      const empty = document.createElement("p");
      empty.className = "mm-addr-empty";
      empty.textContent = "No saved addresses yet — add one above to continue.";
      wrap.appendChild(empty);
      container.appendChild(wrap);
      return;
    }

    const list = document.createElement("div");
    list.className = "mm-addr-list";

    addresses.forEach(function (addr) {
      const isSelected = addr.id === selectedId;
      const card = document.createElement("div");
      card.className = "mm-addr-card" + (isSelected ? " is-selected" : "");
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", String(isSelected));
      card.tabIndex = 0;

      const iconBox = document.createElement("span");
      iconBox.className = "mm-addr-card__icon";
      iconBox.appendChild(getCategoryIconSvg(addr.label));

      const body = document.createElement("div");
      body.className = "mm-addr-card__body";

      const top = document.createElement("div");
      top.className = "mm-addr-card__top";

      const lbl = document.createElement("span");
      lbl.className = "mm-addr-card__label";
      lbl.textContent = addr.label || "Home";
      top.appendChild(lbl);

      if (addr.inLucknow === true) {
        const b = document.createElement("span");
        b.className = "mm-addr-badge mm-addr-badge--in";
        b.textContent = "Lucknow area";
        b.title = "Approximate Lucknow match — final eligibility confirmed at checkout.";
        top.appendChild(b);
      } else if (addr.inLucknow === false) {
        const b = document.createElement("span");
        b.className = "mm-addr-badge mm-addr-badge--out";
        b.textContent = "Outside Lucknow";
        top.appendChild(b);
      }

      if (isSelected) {
        const tag = document.createElement("span");
        tag.className = "mm-addr-card__selected-tag";
        tag.textContent = "✓ Selected";
        top.appendChild(tag);
      }

      const text = document.createElement("p");
      text.className = "mm-addr-card__text";
      text.textContent = addr.address || "";

      const contact = document.createElement("p");
      contact.className = "mm-addr-card__contact";
      contact.textContent = [addr.name, addr.phone].filter(Boolean).join(" · ");

      const actions = document.createElement("div");
      actions.className = "mm-addr-card__actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "mm-addr-action-btn";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        onEdit(addr);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mm-addr-action-btn mm-addr-action-btn--danger";
      delBtn.textContent = "Delete";

      const confirmWrap = document.createElement("span");
      confirmWrap.className = "mm-addr-confirm-row";
      confirmWrap.hidden = true;
      const confirmLabel = document.createElement("span");
      confirmLabel.textContent = "Delete?";
      const yesBtn = document.createElement("button");
      yesBtn.type = "button";
      yesBtn.className = "mm-addr-action-btn mm-addr-action-btn--danger";
      yesBtn.textContent = "Confirm";
      const noBtn = document.createElement("button");
      noBtn.type = "button";
      noBtn.className = "mm-addr-action-btn";
      noBtn.textContent = "Cancel";
      confirmWrap.appendChild(confirmLabel);
      confirmWrap.appendChild(yesBtn);
      confirmWrap.appendChild(noBtn);

      delBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        delBtn.hidden = true;
        confirmWrap.hidden = false;
      });
      noBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        confirmWrap.hidden = true;
        delBtn.hidden = false;
      });
      yesBtn.addEventListener("click", async function (e) {
        e.stopPropagation();
        yesBtn.disabled = true;
        yesBtn.textContent = "Deleting...";
        try {
          await onDelete(addr);
        } catch {
          yesBtn.disabled = false;
          yesBtn.textContent = "Confirm";
        }
      });

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      actions.appendChild(confirmWrap);

      body.appendChild(top);
      body.appendChild(text);
      if (contact.textContent) body.appendChild(contact);
      body.appendChild(actions);

      card.appendChild(iconBox);
      card.appendChild(body);

      card.addEventListener("click", function () {
        onSelect(addr);
      });
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(addr);
        }
      });

      list.appendChild(card);
    });

    wrap.appendChild(list);
    container.appendChild(wrap);
  }

  /* ------------------------------------------------------------------------
     2. DEDICATED INTERACTIVE MAP ADDRESS EDITOR MODAL
     ------------------------------------------------------------------------ */
  let editorState = null;

  function ensureEditorDOM() {
    let backdrop = document.getElementById("mm-map-backdrop");
    if (backdrop) return backdrop;

    backdrop = document.createElement("div");
    backdrop.id = "mm-map-backdrop";
    backdrop.className = "mm-map-backdrop";
    backdrop.hidden = true;

    backdrop.innerHTML =
      '<div class="mm-map-modal" role="dialog" aria-modal="true" aria-labelledby="mm-map-title">' +
        '<div class="mm-map-modal__header">' +
          '<div>' +
            '<span class="mm-map-modal__eyebrow">Delivery Location</span>' +
            '<h2 class="mm-map-modal__title" id="mm-map-title">Add Delivery Address</h2>' +
          '</div>' +
          '<button type="button" class="icon-close-btn" id="mm-map-close-btn" aria-label="Close address editor">×</button>' +
        '</div>' +
        '<div class="mm-map-modal__body">' +
          '<div class="mm-map-pane">' +
            '<div class="mm-map-search-wrap">' +
              '<div class="mm-map-search-row">' +
                '<input type="search" id="mm-map-search" class="mm-map-search-input" placeholder="Search hostel, college, street or area..." autocomplete="off" aria-label="Search location" />' +
                '<button type="button" id="mm-map-gps-btn" class="mm-map-gps-btn">Use Current Location</button>' +
              '</div>' +
              '<div class="mm-map-suggestions" id="mm-map-suggestions" hidden role="listbox"></div>' +
            '</div>' +
            '<div class="mm-map-canvas-wrap">' +
              '<div class="mm-map-canvas" id="mm-map-canvas"></div>' +
              '<div class="mm-map-fallback" id="mm-map-fallback" hidden>' +
                '<strong>Map unavailable right now</strong>' +
                '<span>You can still enter your complete Lucknow address manually in the form.</span>' +
              '</div>' +
            '</div>' +
            '<div class="mm-map-locality" id="mm-map-locality">' +
              '<span id="mm-map-locality-text">Drag the pin or search to select an approximate locality.</span>' +
              '<span class="mm-map-locality__status" id="mm-map-locality-status"></span>' +
            '</div>' +
            '<p class="mm-map-attribution">Map data © <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a> | © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></p>' +
          '</div>' +
          '<form class="mm-form-pane" id="mm-addr-editor-form" novalidate>' +
            '<div class="mm-cat-pills" id="mm-cat-pills" role="group" aria-label="Address category"></div>' +
            '<div class="mm-form-grid" id="mm-cat-fields"></div>' +
            '<div class="mm-form-grid">' +
              '<div class="mm-form-field">' +
                '<label class="mm-form-label" for="mm-f-area">Area / Locality *</label>' +
                '<input class="mm-form-input" id="mm-f-area" type="text" placeholder="e.g., Gomti Nagar" required />' +
                '<span class="mm-form-error" id="mm-e-area" role="alert"></span>' +
              '</div>' +
              '<div class="mm-form-field">' +
                '<label class="mm-form-label" for="mm-f-city">City *</label>' +
                '<input class="mm-form-input" id="mm-f-city" type="text" placeholder="Lucknow" value="Lucknow" required />' +
                '<span class="mm-form-error" id="mm-e-city" role="alert"></span>' +
              '</div>' +
              '<div class="mm-form-field">' +
                '<label class="mm-form-label" for="mm-f-pin">PIN code *</label>' +
                '<input class="mm-form-input" id="mm-f-pin" type="text" inputmode="numeric" maxlength="6" placeholder="e.g., 226010" required />' +
                '<span class="mm-form-error" id="mm-e-pin" role="alert"></span>' +
              '</div>' +
              '<div class="mm-form-field">' +
                '<label class="mm-form-label" for="mm-f-landmark">Nearby landmark (optional)</label>' +
                '<input class="mm-form-input" id="mm-f-landmark" type="text" placeholder="e.g., Near metro station" />' +
                '<span class="mm-form-error"></span>' +
              '</div>' +
              '<div class="mm-form-field mm-form-field--full">' +
                '<label class="mm-form-label" for="mm-f-instr">Delivery instructions (optional)</label>' +
                '<input class="mm-form-input" id="mm-f-instr" type="text" placeholder="e.g., Call at gate, leave with guard" />' +
              '</div>' +
              '<div class="mm-form-field">' +
                '<label class="mm-form-label" for="mm-f-name">Recipient full name *</label>' +
                '<input class="mm-form-input" id="mm-f-name" type="text" placeholder="Full name" required />' +
                '<span class="mm-form-error" id="mm-e-name" role="alert"></span>' +
              '</div>' +
              '<div class="mm-form-field">' +
                '<label class="mm-form-label" for="mm-f-phone">Mobile number *</label>' +
                '<input class="mm-form-input" id="mm-f-phone" type="tel" inputmode="tel" placeholder="10-digit mobile number" required />' +
                '<span class="mm-form-error" id="mm-e-phone" role="alert"></span>' +
              '</div>' +
            '</div>' +
            '<span class="mm-form-error" id="mm-e-submit" role="alert"></span>' +
          '</form>' +
        '</div>' +
        '<div class="mm-map-modal__footer">' +
          '<button type="button" class="order-btn order-btn--soft" id="mm-map-cancel-btn">Cancel</button>' +
          '<button type="submit" form="mm-addr-editor-form" class="order-btn order-btn--primary" id="mm-map-save-btn">Save Address</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(backdrop);
    return backdrop;
  }

  function restoreBodyScroll() {
    if (global.MomsMagicCheckout && typeof global.MomsMagicCheckout.syncScrollLock === "function") {
      global.MomsMagicCheckout.syncScrollLock();
      return;
    }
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
    document.body.style.overflow = locked ? "hidden" : "";
  }

  function closeEditor() {
    const backdrop = document.getElementById("mm-map-backdrop");
    if (backdrop) backdrop.hidden = true;
    restoreBodyScroll();
    if (editorState && editorState.revTimer) clearTimeout(editorState.revTimer);
    if (editorState && editorState.searchTimer) clearTimeout(editorState.searchTimer);
  }

  async function openEditor(options) {
    const opts = options || {};
    const editing = opts.address || null;
    const onSaved = opts.onSaved || function () {};
    const backdrop = ensureEditorDOM();

    const titleEl = document.getElementById("mm-map-title");
    const closeBtn = document.getElementById("mm-map-close-btn");
    const cancelBtn = document.getElementById("mm-map-cancel-btn");
    const saveBtn = document.getElementById("mm-map-save-btn");
    const formEl = document.getElementById("mm-addr-editor-form");
    const catPillsEl = document.getElementById("mm-cat-pills");
    const catFieldsEl = document.getElementById("mm-cat-fields");
    const searchInput = document.getElementById("mm-map-search");
    const suggestionsEl = document.getElementById("mm-map-suggestions");
    const gpsBtn = document.getElementById("mm-map-gps-btn");
    const fallbackEl = document.getElementById("mm-map-fallback");
    const localityTextEl = document.getElementById("mm-map-locality-text");
    const localityStatusEl = document.getElementById("mm-map-locality-status");

    const fArea = document.getElementById("mm-f-area");
    const fCity = document.getElementById("mm-f-city");
    const fPin = document.getElementById("mm-f-pin");
    const fLandmark = document.getElementById("mm-f-landmark");
    const fInstr = document.getElementById("mm-f-instr");
    const fName = document.getElementById("mm-f-name");
    const fPhone = document.getElementById("mm-f-phone");
    const eSubmit = document.getElementById("mm-e-submit");

    const currentUser = typeof global.getCurrentUser === "function" ? global.getCurrentUser() : null;

    editorState = editorState || { map: null, marker: null, revCache: new Map() };
    editorState.editingId = editing ? editing.id : null;
    editorState.label = editing && CATEGORY_FIELDS[editing.label] ? editing.label : "Home";
    editorState.details = editing && editing.details ? Object.assign({}, editing.details) : {};
    editorState.lat = editing && Number.isFinite(editing.lat) ? editing.lat : LUCKNOW_CENTER[0];
    editorState.lon = editing && Number.isFinite(editing.lon) ? editing.lon : LUCKNOW_CENTER[1];
    editorState.inLucknow = editing && typeof editing.inLucknow === "boolean" ? editing.inLucknow : null;
    editorState.onSaved = onSaved;

    titleEl.textContent = editing ? "Edit Delivery Address" : "Add Delivery Address";
    fArea.value = editing ? editing.area || "" : "";
    fCity.value = editing ? editing.city || "Lucknow" : "Lucknow";
    fPin.value = editing ? editing.pincode || "" : "";
    fLandmark.value = editing ? editing.landmark || "" : "";
    fInstr.value = editing ? editing.instructions || "" : "";
    fName.value = editing ? editing.name || "" : (currentUser && currentUser.name) || "";
    fPhone.value = editing ? editing.phone || "" : "";
    searchInput.value = "";
    suggestionsEl.hidden = true;
    eSubmit.textContent = "";
    ["mm-e-area", "mm-e-city", "mm-e-pin", "mm-e-name", "mm-e-phone"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.textContent = "";
    });

    function updateLocalityDisplay(text, inLucknow) {
      localityTextEl.textContent = text || "Drag the pin or search to select an approximate locality.";
      localityStatusEl.className = "mm-map-locality__status";
      if (inLucknow === true) {
        localityStatusEl.classList.add("mm-map-locality__status--ok");
        localityStatusEl.textContent = "Approximate match in Lucknow — final serviceability confirmed at checkout.";
      } else if (inLucknow === false) {
        localityStatusEl.classList.add("mm-map-locality__status--warn");
        localityStatusEl.textContent = "Outside Lucknow — we currently deliver only in Lucknow.";
      } else {
        localityStatusEl.textContent = "";
      }
    }

    function applyGeoResult(loc) {
      if (!loc) return;
      editorState.lat = Number.isFinite(loc.lat) ? loc.lat : editorState.lat;
      editorState.lon = Number.isFinite(loc.lon) ? loc.lon : editorState.lon;
      editorState.inLucknow = typeof loc.inLucknow === "boolean" ? loc.inLucknow : null;
      if (loc.area) fArea.value = loc.area;
      if (loc.city) fCity.value = loc.city;
      if (loc.postcode && /^\d{6}$/.test(String(loc.postcode).replace(/\s+/g, ""))) {
        fPin.value = String(loc.postcode).replace(/\s+/g, "");
      }
      updateLocalityDisplay(loc.label || loc.area, editorState.inLucknow);
      if (editorState.map && editorState.marker) {
        editorState.marker.setLatLng([editorState.lat, editorState.lon]);
        editorState.map.setView([editorState.lat, editorState.lon], 15);
      }
    }

    function renderCategoryFields() {
      catPillsEl.innerHTML = "";
      Object.keys(CATEGORY_FIELDS).forEach(function (cat) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "mm-cat-pill" + (editorState.label === cat ? " is-selected" : "");
        btn.appendChild(getCategoryIconSvg(cat));
        const span = document.createElement("span");
        span.textContent = cat;
        btn.appendChild(span);
        btn.addEventListener("click", function () {
          editorState.label = cat;
          renderCategoryFields();
        });
        catPillsEl.appendChild(btn);
      });

      catFieldsEl.innerHTML = "";
      (CATEGORY_FIELDS[editorState.label] || []).forEach(function (field) {
        const wrap = document.createElement("div");
        wrap.className = "mm-form-field" + (field.full ? " mm-form-field--full" : "");
        const lbl = document.createElement("label");
        lbl.className = "mm-form-label";
        lbl.setAttribute("for", "mm-dyn-" + field.key);
        lbl.textContent = field.label + (field.required ? " *" : "");
        const inp = document.createElement("input");
        inp.type = "text";
        inp.id = "mm-dyn-" + field.key;
        inp.className = "mm-form-input";
        inp.placeholder = field.placeholder;
        inp.value = editorState.details[field.key] || "";
        inp.addEventListener("input", function () {
          editorState.details[field.key] = inp.value;
        });
        const err = document.createElement("span");
        err.className = "mm-form-error";
        err.id = "mm-e-dyn-" + field.key;
        err.setAttribute("role", "alert");

        wrap.appendChild(lbl);
        wrap.appendChild(inp);
        wrap.appendChild(err);
        catFieldsEl.appendChild(wrap);
      });
    }

    function debouncedReverse(lat, lon) {
      if (editorState.revTimer) clearTimeout(editorState.revTimer);
      editorState.revTimer = setTimeout(async function () {
        const key = lat.toFixed(4) + "," + lon.toFixed(4);
        if (editorState.revCache.has(key)) {
          applyGeoResult(editorState.revCache.get(key));
          return;
        }
        updateLocalityDisplay("Finding locality...", null);
        try {
          const r = await apiFetchJson(
            "/api/location/reverse?lat=" + encodeURIComponent(lat) + "&lon=" + encodeURIComponent(lon)
          );
          if (r.ok && r.data && r.data.location) {
            editorState.revCache.set(key, r.data.location);
            applyGeoResult(r.data.location);
          } else {
            updateLocalityDisplay("Could not fetch locality — fill area/city manually.", null);
          }
        } catch {
          updateLocalityDisplay("Location lookup unavailable — fill area/city manually.", null);
        }
      }, 700);
    }

    renderCategoryFields();
    updateLocalityDisplay(editing ? editing.address : "", editorState.inLucknow);

    backdrop.hidden = false;
    document.body.style.overflow = "hidden";

    /* Bind one-time events cleanly */
    closeBtn.onclick = closeEditor;
    cancelBtn.onclick = closeEditor;
    backdrop.onclick = function (e) {
      if (e.target === backdrop) closeEditor();
    };

    searchInput.oninput = function () {
      const q = searchInput.value.trim();
      clearTimeout(editorState.searchTimer);
      if (editorState.searchAbort) {
        try { editorState.searchAbort.abort(); } catch {}
        editorState.searchAbort = null;
      }
      if (q.length < 2) {
        suggestionsEl.hidden = true;
        return;
      }
      const reqId = (editorState.searchSeq || 0) + 1;
      editorState.searchSeq = reqId;
      editorState.searchTimer = setTimeout(async function () {
        const controller = new AbortController();
        editorState.searchAbort = controller;
        suggestionsEl.innerHTML = "";
        const msg = document.createElement("p");
        msg.className = "loc-dropdown__msg";
        msg.textContent = "Searching...";
        suggestionsEl.appendChild(msg);
        suggestionsEl.hidden = false;
        try {
          const r = await apiFetchJson(
            "/api/location/autocomplete?text=" + encodeURIComponent(q),
            controller.signal
          );
          if (editorState.searchSeq !== reqId) return;
          suggestionsEl.innerHTML = "";
          const items = (r.ok && r.data && Array.isArray(r.data.suggestions)) ? r.data.suggestions : [];
          if (!items.length) {
            const empty = document.createElement("p");
            empty.className = "loc-dropdown__msg";
            empty.textContent = r.status === 503
              ? "Search unavailable — enter address manually on the right."
              : "No matching places found.";
            suggestionsEl.appendChild(empty);
            return;
          }
          items.forEach(function (item) {
            const opt = document.createElement("button");
            opt.type = "button";
            opt.className = "loc-option";
            const top = document.createElement("div");
            top.className = "loc-option__top";
            const t = document.createElement("span");
            t.className = "loc-option__title";
            t.textContent = item.title || item.area || item.city || item.label;
            const b = document.createElement("span");
            b.className = "loc-option__badge " + (item.inLucknow ? "loc-option__badge--in" : "loc-option__badge--out");
            b.textContent = item.inLucknow ? "Lucknow area" : "Outside Lucknow";
            top.appendChild(t);
            top.appendChild(b);
            const sub = document.createElement("span");
            sub.className = "loc-option__sub";
            sub.textContent = item.label;
            opt.appendChild(top);
            opt.appendChild(sub);
            opt.addEventListener("mousedown", function (ev) {
              ev.preventDefault();
              searchInput.value = item.title || item.area || item.label;
              suggestionsEl.hidden = true;
              applyGeoResult(item);
            });
            suggestionsEl.appendChild(opt);
          });
        } catch (err) {
          if (err && err.name === "AbortError") return;
          if (editorState.searchSeq !== reqId) return;
          suggestionsEl.innerHTML = "";
          const errMsg = document.createElement("p");
          errMsg.className = "loc-dropdown__msg loc-dropdown__msg--error";
          errMsg.textContent = "Search unavailable — enter address manually.";
          suggestionsEl.appendChild(errMsg);
        }
      }, 350);
    };

    gpsBtn.onclick = function () {
      if (!navigator.geolocation) {
        updateLocalityDisplay("Geolocation not supported in this browser.", null);
        return;
      }
      gpsBtn.disabled = true;
      gpsBtn.textContent = "Locating...";
      navigator.geolocation.getCurrentPosition(
        async function (pos) {
          try {
            const lat = pos.coords.latitude;
            const lon = pos.coords.longitude;
            editorState.lat = lat;
            editorState.lon = lon;
            if (editorState.map && editorState.marker) {
              editorState.marker.setLatLng([lat, lon]);
              editorState.map.setView([lat, lon], 16);
            }
            const r = await apiFetchJson(
              "/api/location/reverse?lat=" + encodeURIComponent(lat) + "&lon=" + encodeURIComponent(lon)
            );
            if (r.ok && r.data && r.data.location) {
              applyGeoResult(r.data.location);
            } else {
              updateLocalityDisplay("Could not resolve address — please enter details manually.", null);
            }
          } catch {
            updateLocalityDisplay("Location service unavailable — enter manually.", null);
          } finally {
            gpsBtn.disabled = false;
            gpsBtn.textContent = "Use Current Location";
          }
        },
        function (err) {
          gpsBtn.disabled = false;
          gpsBtn.textContent = "Use Current Location";
          updateLocalityDisplay(
            err && err.code === 1
              ? "Location permission denied — search or drag the pin manually."
              : "Could not detect current location — search or enter manually.",
            null
          );
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }
      );
    };

    formEl.onsubmit = async function (e) {
      e.preventDefault();
      eSubmit.textContent = "";
      let valid = true;

      const cleanDetails = {};
      (CATEGORY_FIELDS[editorState.label] || []).forEach(function (field) {
        const inp = document.getElementById("mm-dyn-" + field.key);
        const err = document.getElementById("mm-e-dyn-" + field.key);
        const val = inp ? inp.value.trim() : "";
        cleanDetails[field.key] = val;
        if (err) err.textContent = "";
        if (field.required && !val) {
          if (err) err.textContent = field.label + " is required.";
          valid = false;
        }
      });

      const common = {
        area: fArea.value.trim(),
        city: fCity.value.trim(),
        pincode: fPin.value.replace(/\D/g, "").trim(),
        landmark: fLandmark.value.trim(),
        instructions: fInstr.value.trim(),
        name: fName.value.trim(),
        phone: fPhone.value.trim()
      };

      const checkField = function (errId, ok, msg) {
        const el = document.getElementById(errId);
        if (el) el.textContent = ok ? "" : msg;
        if (!ok) valid = false;
      };
      checkField("mm-e-area", Boolean(common.area), "Area / Locality is required.");
      checkField("mm-e-city", Boolean(common.city), "City is required.");
      checkField("mm-e-pin", /^\d{6}$/.test(common.pincode), "Enter a valid 6-digit PIN code.");
      checkField("mm-e-name", Boolean(common.name), "Recipient name is required.");
      const phoneDigits = common.phone.replace(/\D/g, "");
      checkField("mm-e-phone", phoneDigits.length >= 7 && phoneDigits.length <= 15, "Enter a valid mobile number.");

      if (!valid) return;

      const formatted = formatStructuredAddress(editorState.label, cleanDetails, common);
      const cityLower = common.city.toLowerCase();
      const cityOrPinLucknow = /\blucknow\b/.test(cityLower) || /^226\d{3}$/.test(common.pincode);
      let resolvedInLucknow = editorState.inLucknow;
      if (!cityOrPinLucknow && cityLower) {
        resolvedInLucknow = false;
      } else if (resolvedInLucknow === null && cityOrPinLucknow) {
        resolvedInLucknow = true;
      }

      const payload = {
        id: editorState.editingId || undefined,
        label: editorState.label,
        name: common.name,
        phone: common.phone,
        area: common.area,
        city: common.city,
        pincode: common.pincode,
        landmark: common.landmark,
        instructions: common.instructions,
        details: cleanDetails,
        address: formatted,
        lat: editorState.lat,
        lon: editorState.lon,
        inLucknow: resolvedInLucknow
      };

      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      try {
        const saved = await global.MomsMagicOrdersAPI.saveAddress(payload);
        closeEditor();
        onSaved(saved);
      } catch (err) {
        eSubmit.textContent = (err && err.message) || "Could not save address. Please try again.";
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Address";
      }
    };

    /* Initialize Leaflet Map with private backend tile proxy */
    try {
      const L = await loadLeaflet();
      fallbackEl.hidden = true;
      const bases = getApiBases();
      const tileBase = bases[0] || "";
      if (!editorState.map) {
        const map = L.map("mm-map-canvas", { zoomControl: true }).setView(
          [editorState.lat, editorState.lon],
          14
        );
        const tileLayer = L.tileLayer(tileBase + "/api/location/tile/{z}/{x}/{y}.png", {
          maxZoom: 19,
          minZoom: 10,
          attribution: "© Geoapify | © OpenStreetMap contributors"
        });
        let tileErrors = 0;
        tileLayer.on("tileerror", function () {
          tileErrors++;
          if (tileErrors >= 6) {
            fallbackEl.hidden = false;
          }
        });
        tileLayer.addTo(map);
        const marker = L.marker([editorState.lat, editorState.lon], { draggable: true }).addTo(map);
        marker.on("dragend", function () {
          const ll = marker.getLatLng();
          editorState.lat = ll.lat;
          editorState.lon = ll.lng;
          debouncedReverse(ll.lat, ll.lng);
        });
        map.on("click", function (ev) {
          marker.setLatLng(ev.latlng);
          editorState.lat = ev.latlng.lat;
          editorState.lon = ev.latlng.lng;
          debouncedReverse(ev.latlng.lat, ev.latlng.lng);
        });
        editorState.map = map;
        editorState.marker = marker;
      } else {
        editorState.marker.setLatLng([editorState.lat, editorState.lon]);
        editorState.map.setView([editorState.lat, editorState.lon], 14);
      }
      setTimeout(function () {
        if (editorState.map) editorState.map.invalidateSize();
      }, 150);
    } catch {
      fallbackEl.hidden = false;
    }
  }

  /* ------------------------------------------------------------------------
     3. SAVED ADDRESS PICKER MODAL (for explore.html & tiffin.html)
     ------------------------------------------------------------------------ */
  async function openSavedPicker(options) {
    const opts = options || {};
    const onSelect = opts.onSelect || function () {};
    const onChange = opts.onChange || function () {};
    let backdrop = document.getElementById("mm-picker-backdrop");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "mm-picker-backdrop";
      backdrop.className = "mm-map-backdrop";
      backdrop.hidden = true;
      backdrop.innerHTML =
        '<div class="mm-map-modal mm-picker-modal" role="dialog" aria-modal="true" aria-labelledby="mm-picker-title">' +
          '<div class="mm-map-modal__header">' +
            '<div>' +
              '<span class="mm-map-modal__eyebrow">Delivery Address</span>' +
              '<h2 class="mm-map-modal__title" id="mm-picker-title">Choose Saved Address</h2>' +
            '</div>' +
            '<button type="button" class="icon-close-btn" id="mm-picker-close-btn" aria-label="Close address picker">×</button>' +
          '</div>' +
          '<div class="mm-picker-modal__body" id="mm-picker-body"></div>' +
        '</div>';
      document.body.appendChild(backdrop);
    }

    const body = document.getElementById("mm-picker-body");
    const closeBtn = document.getElementById("mm-picker-close-btn");
    const close = function () {
      backdrop.hidden = true;
      restoreBodyScroll();
    };
    closeBtn.onclick = close;
    backdrop.onclick = function (e) {
      if (e.target === backdrop) close();
    };

    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    body.textContent = "Loading saved addresses...";

    let currentSelectedId = opts.selectedId || null;

    async function refresh(selectedId, statusMessage) {
      if (selectedId !== undefined) currentSelectedId = selectedId;
      try {
        const list = await global.MomsMagicOrdersAPI.listAddresses();
        onChange(list);
        if (currentSelectedId && !list.some(function (a) { return a.id === currentSelectedId; })) {
          currentSelectedId = list.length > 0 ? list[0].id : null;
        }
        renderSavedAddressesPanel(body, {
          addresses: list,
          selectedId: currentSelectedId,
          onSelect: function (addr) {
            currentSelectedId = addr.id;
            onSelect(addr);
            close();
          },
          onAdd: function () {
            openEditor({
              onSaved: function (saved) {
                currentSelectedId = saved.id;
                onSelect(saved);
                close();
              }
            });
          },
          onEdit: function (addr) {
            openEditor({
              address: addr,
              onSaved: function (saved) {
                currentSelectedId = saved.id;
                onSelect(saved);
                close();
              }
            });
          },
          onDelete: async function (addr) {
            try {
              await global.MomsMagicOrdersAPI.deleteAddress(addr.id);
              const nextId = currentSelectedId === addr.id ? null : currentSelectedId;
              await refresh(nextId);
            } catch (err) {
              const errEl = document.createElement("p");
              errEl.className = "mm-form-error";
              errEl.setAttribute("role", "alert");
              errEl.textContent = (err && err.message) || "Could not delete address. Please try again.";
              body.insertBefore(errEl, body.firstChild);
              throw err;
            }
          }
        });
        if (statusMessage) {
          const note = document.createElement("p");
          note.className = "mm-form-error";
          note.textContent = statusMessage;
          body.insertBefore(note, body.firstChild);
        }
      } catch {
        body.textContent = "Could not load saved addresses right now.";
      }
    }

    refresh(currentSelectedId);
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      const ed = document.getElementById("mm-map-backdrop");
      const pk = document.getElementById("mm-picker-backdrop");
      if (ed && !ed.hidden) closeEditor();
      else if (pk && !pk.hidden) {
        pk.hidden = true;
        restoreBodyScroll();
      }
    }
  });

  global.MomsMagicAddressManager = {
    renderSavedAddressesPanel: renderSavedAddressesPanel,
    openEditor: openEditor,
    openSavedPicker: openSavedPicker,
    formatStructuredAddress: formatStructuredAddress,
    closeEditor: closeEditor
  };
})(window);
