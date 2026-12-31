/* ==========================================================================
   Mom's Magic — v1.1 Location Autocomplete, Geolocation & Lucknow Filter
   Uses the backend /api/location/* proxy (keeps GEOAPIFY_API_KEY private).
   Never stores or sends any API key in frontend code.
   Persists selected location in localStorage["momsMagicLocation"].
   ========================================================================== */

(function (global) {
  "use strict";

  const STORAGE_KEY = "momsMagicLocation";
  const DEBOUNCE_MS = 300;
  const MIN_QUERY_LEN = 2;
  const LOCAL_API_BASE = "http://localhost:3000";

  function isLocalHost() {
    const h = (global.location && global.location.hostname) || "";
    return h === "localhost" || h === "127.0.0.1";
  }

  function getApiBases() {
    const bases = [];
    if (global.MOMS_MAGIC_LOCATION_API_BASE) {
      bases.push(String(global.MOMS_MAGIC_LOCATION_API_BASE).replace(/\/+$/, ""));
    }
    if (isLocalHost()) {
      bases.push(LOCAL_API_BASE);
    }
    const configured =
      global.MOMS_MAGIC_CONFIG && global.MOMS_MAGIC_CONFIG.API_BASE_URL
        ? String(global.MOMS_MAGIC_CONFIG.API_BASE_URL).replace(/\/+$/, "")
        : "";
    if (configured && !bases.includes(configured)) {
      bases.push(configured);
    }
    return bases;
  }

  function loadSavedLocation() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.label) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveLocation(loc) {
    try {
      if (!loc) {
        global.localStorage.removeItem(STORAGE_KEY);
      } else {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(loc));
      }
    } catch {
      // Ignore storage quota errors
    }
    try {
      global.dispatchEvent(
        new CustomEvent("momsMagicLocationChange", { detail: loc || null })
      );
    } catch {
      // Ignore older browser CustomEvent failures
    }
  }

  function isDeliveryBlocked() {
    const loc = loadSavedLocation();
    return Boolean(loc && loc.inLucknow === false);
  }

  function getDeliveryBlockMessage() {
    return "Sorry, we currently deliver only in Lucknow. Please choose a Lucknow delivery location.";
  }

  function formatShortLabel(loc) {
    if (!loc) return "";
    if (loc.area && loc.city && !loc.area.toLowerCase().includes(loc.city.toLowerCase())) {
      return loc.area + ", " + loc.city;
    }
    return loc.area || loc.label || loc.city || "";
  }

  async function fetchLocationEndpoint(pathAndQuery, signal) {
    const bases = getApiBases();
    let lastError = null;
    let lastNotConfigured = null;

    for (let i = 0; i < bases.length; i++) {
      const url = bases[i] + pathAndQuery;
      try {
        const res = await fetch(url, { signal: signal });
        let data = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        if (res.status === 503 && data && data.configured === false) {
          lastNotConfigured = data;
          continue;
        }
        if (res.status === 404 && bases.length > 1 && i === 0) {
          // Local backend might be older or missing route; try next base
          continue;
        }
        return { ok: res.ok, status: res.status, data: data };
      } catch (err) {
        if (err && err.name === "AbortError") throw err;
        lastError = err;
      }
    }

    if (lastNotConfigured) {
      return { ok: false, status: 503, data: lastNotConfigured };
    }
    throw lastError || new Error("Location service unavailable.");
  }

  function initWidget(input) {
    if (!input || input.dataset.locEnhanced === "1") return;
    input.dataset.locEnhanced = "1";

    const container = input.closest(".order-nav__location");
    if (!container) return;

    const noteId = input.getAttribute("aria-describedby");
    const noteEl = noteId ? document.getElementById(noteId) : container.querySelector("p");
    const defaultNoteText = noteEl ? noteEl.textContent : "Currently delivering only in Lucknow.";

    /* ARIA combobox attributes */
    const listboxId = (input.id || "location-input") + "-listbox";
    input.setAttribute("role", "combobox");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", listboxId);

    /* Action buttons (Clear + Use current location) */
    const actions = document.createElement("div");
    actions.className = "loc-actions";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "loc-action-btn loc-action-btn--clear";
    clearBtn.setAttribute("aria-label", "Clear location");
    clearBtn.title = "Clear location";
    clearBtn.textContent = "×";
    clearBtn.hidden = !input.value.trim();

    const gpsBtn = document.createElement("button");
    gpsBtn.type = "button";
    gpsBtn.className = "loc-action-btn";
    gpsBtn.setAttribute("aria-label", "Use current location");
    gpsBtn.title = "Use current location";
    gpsBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="4"></circle>' +
      '<path d="M12 2v3"></path><path d="M12 19v3"></path>' +
      '<path d="M2 12h3"></path><path d="M19 12h3"></path>' +
      "</svg>";

    actions.appendChild(clearBtn);
    actions.appendChild(gpsBtn);
    container.appendChild(actions);

    /* Dropdown container */
    const dropdown = document.createElement("div");
    dropdown.className = "loc-dropdown";
    dropdown.id = listboxId;
    dropdown.setAttribute("role", "listbox");
    dropdown.setAttribute("aria-label", "Location suggestions");
    dropdown.hidden = true;
    container.appendChild(dropdown);

    let debounceTimer = null;
    let activeAbort = null;
    let suggestions = [];
    let activeIndex = -1;

    function syncHasValue() {
      const hasVal = Boolean(input.value.trim());
      container.classList.toggle("has-value", hasVal);
      clearBtn.hidden = !hasVal;
    }

    function setNote(text, tone) {
      if (!noteEl) return;
      noteEl.textContent = text;
      noteEl.classList.remove("loc-status--ok", "loc-status--warn", "loc-status--info");
      if (tone === "ok") noteEl.classList.add("loc-status--ok");
      else if (tone === "warn") noteEl.classList.add("loc-status--warn");
      else noteEl.classList.add("loc-status--info");
    }

    function prefillAddressFields(loc) {
      if (!loc || loc.inLucknow !== true) return;
      const addrText = loc.label || formatShortLabel(loc);
      ["checkout-address", "delivery-address"].forEach(function (id) {
        const el = document.getElementById(id);
        if (el && !el.value.trim()) {
          el.value = addrText;
        }
      });
    }

    function applyLocationState(loc, skipInputUpdate) {
      if (!loc) {
        if (!skipInputUpdate) input.value = "";
        setNote(defaultNoteText, "info");
        syncHasValue();
        return;
      }

      if (!skipInputUpdate) {
        input.value = formatShortLabel(loc);
      }
      input.title = loc.label || input.value;
      syncHasValue();

      if (loc.inLucknow) {
        setNote("Lucknow area · " + (loc.area || "confirm at checkout"), "ok");
        if (noteEl) {
          noteEl.title = "Approximate Lucknow match — final delivery serviceability is confirmed at checkout.";
        }
        prefillAddressFields(loc);
      } else {
        setNote("Sorry, we currently deliver only in Lucknow.", "warn");
        if (noteEl) noteEl.title = "";
      }
    }

    function openDropdown() {
      dropdown.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    function closeDropdown() {
      dropdown.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      activeIndex = -1;
    }

    function renderMessage(message, isError) {
      dropdown.innerHTML = "";
      const p = document.createElement("p");
      p.className = "loc-dropdown__msg" + (isError ? " loc-dropdown__msg--error" : "");
      p.textContent = message;
      dropdown.appendChild(p);
      openDropdown();
    }

    function selectSuggestion(item, source) {
      const record = {
        label: item.label || "",
        area: item.area || "",
        city: item.city || "",
        state: item.state || "",
        postcode: item.postcode || "",
        lat: item.lat,
        lon: item.lon,
        countryCode: item.countryCode || "in",
        inLucknow: Boolean(item.inLucknow),
        source: source || "autocomplete",
        updatedAt: new Date().toISOString()
      };
      saveLocation(record);
      applyLocationState(record, false);
      closeDropdown();
    }

    function updateActiveOption() {
      const options = dropdown.querySelectorAll(".loc-option");
      options.forEach(function (el, idx) {
        const isActive = idx === activeIndex;
        el.classList.toggle("is-active", isActive);
        el.setAttribute("aria-selected", String(isActive));
        if (isActive) {
          input.setAttribute("aria-activedescendant", el.id);
          el.scrollIntoView({ block: "nearest" });
        }
      });
    }

    function renderSuggestions(items) {
      suggestions = items;
      activeIndex = -1;
      dropdown.innerHTML = "";

      if (!items.length) {
        renderMessage("No matching places found. Try another area or landmark.", false);
        return;
      }

      const list = document.createElement("ul");
      list.className = "loc-dropdown__list";

      items.forEach(function (item, idx) {
        const li = document.createElement("li");
        const opt = document.createElement("button");
        opt.type = "button";
        opt.className = "loc-option";
        opt.id = listboxId + "-opt-" + idx;
        opt.setAttribute("role", "option");
        opt.setAttribute("aria-selected", "false");

        const top = document.createElement("div");
        top.className = "loc-option__top";

        const title = document.createElement("span");
        title.className = "loc-option__title";
        title.textContent = item.title || item.area || item.city || item.label;

        const badge = document.createElement("span");
        badge.className =
          "loc-option__badge " +
          (item.inLucknow ? "loc-option__badge--in" : "loc-option__badge--out");
        badge.textContent = item.inLucknow ? "Lucknow area" : "Outside Lucknow";

        top.appendChild(title);
        top.appendChild(badge);

        const sub = document.createElement("span");
        sub.className = "loc-option__sub";
        sub.textContent = item.label;

        opt.appendChild(top);
        opt.appendChild(sub);

        opt.addEventListener("mousedown", function (e) {
          e.preventDefault();
          selectSuggestion(item, "autocomplete");
        });

        li.appendChild(opt);
        list.appendChild(li);
      });

      dropdown.appendChild(list);
      const disclaimer = document.createElement("p");
      disclaimer.className = "loc-dropdown__note";
      disclaimer.textContent = "Approximate area matches — final delivery availability is confirmed at checkout.";
      dropdown.appendChild(disclaimer);
      openDropdown();
    }

    async function runAutocomplete(query) {
      if (activeAbort) {
        activeAbort.abort();
      }
      activeAbort = new AbortController();
      renderMessage("Searching locations...", false);

      try {
        const result = await fetchLocationEndpoint(
          "/api/location/autocomplete?text=" + encodeURIComponent(query),
          activeAbort.signal
        );

        if (!result.ok) {
          if (result.status === 503) {
            renderMessage("Location search isn't configured yet. You can still type your Lucknow area manually.", false);
            return;
          }
          renderMessage(
            (result.data && result.data.error) || "Could not load suggestions. Type your area manually.",
            true
          );
          return;
        }

        renderSuggestions(
          Array.isArray(result.data && result.data.suggestions)
            ? result.data.suggestions
            : []
        );
      } catch (err) {
        if (err && err.name === "AbortError") return;
        renderMessage("Location search unavailable right now. Type your Lucknow area manually.", false);
      }
    }

    /* Events */
    input.addEventListener("input", function () {
      syncHasValue();
      const query = input.value.trim();
      clearTimeout(debounceTimer);

      if (!query) {
        saveLocation(null);
        setNote(defaultNoteText, "info");
        closeDropdown();
        return;
      }

      if (query.length < MIN_QUERY_LEN) {
        closeDropdown();
        return;
      }

      debounceTimer = setTimeout(function () {
        runAutocomplete(query);
      }, DEBOUNCE_MS);
    });

    input.addEventListener("keydown", function (e) {
      if (dropdown.hidden || !suggestions.length) {
        if (e.key === "Escape") closeDropdown();
        return;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        activeIndex = (activeIndex + 1) % suggestions.length;
        updateActiveOption();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        activeIndex = (activeIndex - 1 + suggestions.length) % suggestions.length;
        updateActiveOption();
      } else if (e.key === "Enter" && activeIndex >= 0 && suggestions[activeIndex]) {
        e.preventDefault();
        selectSuggestion(suggestions[activeIndex], "autocomplete");
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeDropdown();
      }
    });

    clearBtn.addEventListener("click", function () {
      clearTimeout(debounceTimer);
      if (activeAbort) activeAbort.abort();
      input.value = "";
      input.title = "";
      saveLocation(null);
      setNote(defaultNoteText, "info");
      closeDropdown();
      syncHasValue();
      input.focus();
    });

    gpsBtn.addEventListener("click", function () {
      if (!navigator.geolocation) {
        setNote("Location detection isn't supported in this browser.", "warn");
        return;
      }
      if (!global.isSecureContext && !isLocalHost()) {
        setNote("Location detection requires HTTPS.", "warn");
        return;
      }

      gpsBtn.disabled = true;
      gpsBtn.classList.add("is-loading");
      setNote("Detecting your current location...", "info");
      closeDropdown();

      navigator.geolocation.getCurrentPosition(
        async function (pos) {
          try {
            const lat = pos.coords.latitude;
            const lon = pos.coords.longitude;
            const result = await fetchLocationEndpoint(
              "/api/location/reverse?lat=" +
                encodeURIComponent(lat) +
                "&lon=" +
                encodeURIComponent(lon)
            );

            if (!result.ok || !result.data || !result.data.location) {
              setNote(
                (result.data && result.data.error) ||
                  "Could not detect address. Please enter your Lucknow area manually.",
                "warn"
              );
              return;
            }

            selectSuggestion(result.data.location, "geolocation");
          } catch {
            setNote("Could not reach location service. Type your Lucknow area manually.", "warn");
          } finally {
            gpsBtn.disabled = false;
            gpsBtn.classList.remove("is-loading");
          }
        },
        function (err) {
          gpsBtn.disabled = false;
          gpsBtn.classList.remove("is-loading");
          if (err && err.code === 1) {
            setNote("Location permission denied. Type your Lucknow area manually.", "warn");
          } else if (err && err.code === 3) {
            setNote("Location request timed out. Please try again or type manually.", "warn");
          } else {
            setNote("Could not detect location. Please type your Lucknow area manually.", "warn");
          }
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }
      );
    });

    document.addEventListener("click", function (e) {
      if (!container.contains(e.target)) {
        closeDropdown();
      }
    });

    global.addEventListener("storage", function (e) {
      if (e.key === STORAGE_KEY) {
        applyLocationState(loadSavedLocation(), false);
      }
    });

    /* Restore persisted location on initial load */
    const saved = loadSavedLocation();
    if (saved) {
      applyLocationState(saved, false);
    } else {
      syncHasValue();
    }
  }

  function initDeliveryBanners() {
    const targets = [
      document.getElementById("checkout-form"),
      document.getElementById("address-view"),
      document.getElementById("tiffin-summary-wrap")
    ].filter(Boolean);

    const banners = targets.map(function (target) {
      const existing = target.querySelector(".loc-delivery-banner");
      if (existing) return existing;
      const b = document.createElement("div");
      b.className = "loc-delivery-banner";
      b.setAttribute("role", "alert");
      b.textContent = getDeliveryBlockMessage();
      b.hidden = true;
      target.insertBefore(b, target.firstChild);
      return b;
    });

    function syncBanners(loc) {
      const blocked = Boolean(loc && loc.inLucknow === false);
      banners.forEach(function (b) {
        b.hidden = !blocked;
      });
    }

    syncBanners(loadSavedLocation());
    global.addEventListener("momsMagicLocationChange", function (e) {
      syncBanners(e.detail || null);
    });
  }

  function boot() {
    const inputs = [
      document.getElementById("location-input"),
      document.getElementById("tiffin-location-input")
    ].filter(Boolean);
    inputs.forEach(initWidget);
    initDeliveryBanners();
  }

  global.MomsMagicLocation = {
    STORAGE_KEY: STORAGE_KEY,
    getSavedLocation: loadSavedLocation,
    saveLocation: saveLocation,
    isDeliveryBlocked: isDeliveryBlocked,
    getDeliveryBlockMessage: getDeliveryBlockMessage
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
