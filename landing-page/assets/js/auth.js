/* ==========================================================================
   Mom's Magic — Shared Account & Navbar Auth Helper (assets/js/auth.js)
   Frontend-only demo: real accounts need a backend and secure sessions.

   localStorage keys:
     - "momsMagicUser"   -> { name, email, picture, provider, loggedInAt }
     - "momsMagicOrders" -> { [email]: [order, ...] }
     - "momsMagicTiffin" -> { [email]: [plan, ...] }
   ========================================================================== */

(function (global) {
  "use strict";

  const USER_KEY = "momsMagicUser";
  const ORDERS_KEY = "momsMagicOrders";
  const TIFFIN_KEY = "momsMagicTiffin";

  /**
   * Returns the saved user object from localStorage, or null if not logged in.
   */
  function getCurrentUser() {
    try {
      const raw = global.localStorage.getItem(USER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.email) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Saves the user object to localStorage under "momsMagicUser".
   * Expected shape: { name, email, picture, provider, loggedInAt }.
   */
  function saveUser(user) {
    if (!user || typeof user !== "object") return null;
    const normalized = {
      name: (user.name || "").trim(),
      email: (user.email || "").trim().toLowerCase(),
      picture: user.picture || null,
      provider: user.provider || "email",
      loggedInAt: user.loggedInAt || new Date().toISOString()
    };
    try {
      global.localStorage.setItem(USER_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
    return normalized;
  }

  /**
   * Removes "momsMagicUser" and redirects to index.html.
   */
  function logout() {
    try {
      global.localStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage errors
    }
    global.location.href = "index.html";
  }

  /**
   * Returns up to two uppercase initials from a name.
   * Example: "Vaishnavi Gupta" -> "VG". Falls back to "M" if no name.
   */
  function getInitials(name) {
    if (!name || typeof name !== "string") return "M";
    const parts = name
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "M";
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  /**
   * Returns the user's first name (or a friendly fallback derived from email).
   */
  function getFirstName(user) {
    if (!user) return "";
    const name = (user.name || "").trim();
    if (name) return name.split(/\s+/)[0];
    if (user.email) {
      const prefix = user.email.split("@")[0].replace(/[._-]+/g, " ").trim();
      if (prefix) {
        const first = prefix.split(/\s+/)[0];
        return first.charAt(0).toUpperCase() + first.slice(1);
      }
    }
    return "Friend";
  }

  /**
   * Derives a readable display name from an email address (used for demo email login).
   */
  function deriveNameFromEmail(email) {
    if (!email || typeof email !== "string") return "";
    const localPart = email.split("@")[0] || "";
    const words = localPart
      .replace(/[._-]+/g, " ")
      .replace(/\d+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return localPart;
    return words
      .map(function (w) {
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join(" ");
  }

  /**
   * Reads a per-email dictionary stored in localStorage.
   */
  function readHistoryMap(storageKey) {
    try {
      const raw = global.localStorage.getItem(storageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
      return {};
    } catch {
      return {};
    }
  }

  function getHistoryForEmail(storageKey, email) {
    if (!email) return [];
    const map = readHistoryMap(storageKey);
    const key = email.trim().toLowerCase();
    return Array.isArray(map[key]) ? map[key] : [];
  }

  function appendHistoryForEmail(storageKey, email, record) {
    if (!email || !record) return;
    const map = readHistoryMap(storageKey);
    const key = email.trim().toLowerCase();
    if (!Array.isArray(map[key])) {
      map[key] = [];
    }
    map[key].unshift(record);
    try {
      global.localStorage.setItem(storageKey, JSON.stringify(map));
    } catch {
      // Ignore storage quota errors
    }
  }

  function getUserOrders(email) {
    return getHistoryForEmail(ORDERS_KEY, email);
  }

  function saveUserOrder(email, order) {
    appendHistoryForEmail(ORDERS_KEY, email, order);
  }

  function getUserTiffinPlans(email) {
    return getHistoryForEmail(TIFFIN_KEY, email);
  }

  function saveUserTiffinPlan(email, plan) {
    appendHistoryForEmail(TIFFIN_KEY, email, plan);
  }

  /**
   * Builds the reusable profile button + dropdown DOM structure.
   */
  function createProfileWidget(user, options) {
    const opts = options || {};
    const displayName = (user.name || "").trim() || deriveNameFromEmail(user.email) || "Member";
    const firstName = getFirstName(user);
    const initials = getInitials(displayName);

    const wrapper = document.createElement("div");
    wrapper.className = "nav-profile" + (opts.variant === "hero-nav" ? " nav-profile--on-dark" : "");
    wrapper.setAttribute("data-auth-profile", "");

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "nav-profile__trigger";
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", "Account menu for " + displayName);

    const avatar = document.createElement("span");
    avatar.className = "nav-profile__avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = initials;

    const nameEl = document.createElement("span");
    nameEl.className = "nav-profile__name";
    nameEl.textContent = firstName;

    const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chevron.setAttribute("class", "nav-profile__chevron");
    chevron.setAttribute("viewBox", "0 0 24 24");
    chevron.setAttribute("fill", "none");
    chevron.setAttribute("stroke", "currentColor");
    chevron.setAttribute("stroke-width", "2.2");
    chevron.setAttribute("stroke-linecap", "round");
    chevron.setAttribute("stroke-linejoin", "round");
    chevron.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "m6 9 6 6 6-6");
    chevron.appendChild(path);

    trigger.appendChild(avatar);
    trigger.appendChild(nameEl);
    trigger.appendChild(chevron);

    const dropdown = document.createElement("div");
    dropdown.className = "nav-profile__dropdown";
    dropdown.setAttribute("role", "menu");
    dropdown.hidden = true;

    const header = document.createElement("div");
    header.className = "nav-profile__header";

    const fullNameEl = document.createElement("div");
    fullNameEl.className = "nav-profile__full-name";
    fullNameEl.textContent = displayName;

    const emailEl = document.createElement("div");
    emailEl.className = "nav-profile__email";
    emailEl.textContent = user.email || "";

    header.appendChild(fullNameEl);
    header.appendChild(emailEl);

    const menuList = document.createElement("div");
    menuList.className = "nav-profile__menu";

    const ordersLink = document.createElement("a");
    ordersLink.className = "nav-profile__item";
    ordersLink.href = "order.html#my-orders";
    ordersLink.setAttribute("role", "menuitem");
    ordersLink.textContent = "My Orders";

    const tiffinLink = document.createElement("a");
    tiffinLink.className = "nav-profile__item";
    tiffinLink.href = "tiffin.html#my-plan";
    tiffinLink.setAttribute("role", "menuitem");
    tiffinLink.textContent = "My Tiffin Plan";

    const divider = document.createElement("div");
    divider.className = "nav-profile__divider";
    divider.setAttribute("aria-hidden", "true");

    const logoutBtn = document.createElement("button");
    logoutBtn.type = "button";
    logoutBtn.className = "nav-profile__item nav-profile__item--logout";
    logoutBtn.setAttribute("role", "menuitem");
    logoutBtn.textContent = "Logout";

    menuList.appendChild(ordersLink);
    menuList.appendChild(tiffinLink);
    menuList.appendChild(divider);
    menuList.appendChild(logoutBtn);

    dropdown.appendChild(header);
    dropdown.appendChild(menuList);

    wrapper.appendChild(trigger);
    wrapper.appendChild(dropdown);

    function setOpen(open) {
      trigger.setAttribute("aria-expanded", String(open));
      dropdown.hidden = !open;
      wrapper.classList.toggle("is-open", open);
    }

    trigger.addEventListener("click", function (event) {
      event.stopPropagation();
      const isOpen = trigger.getAttribute("aria-expanded") === "true";
      closeAllDropdowns(wrapper);
      setOpen(!isOpen);
    });

    ordersLink.addEventListener("click", function () {
      setOpen(false);
    });

    tiffinLink.addEventListener("click", function () {
      setOpen(false);
    });

    logoutBtn.addEventListener("click", function () {
      setOpen(false);
      logout();
    });

    return { wrapper: wrapper, setOpen: setOpen };
  }

  function closeAllDropdowns(exceptWrapper) {
    document.querySelectorAll("[data-auth-profile].is-open").forEach(function (el) {
      if (exceptWrapper && el === exceptWrapper) return;
      el.classList.remove("is-open");
      const btn = el.querySelector(".nav-profile__trigger");
      const menu = el.querySelector(".nav-profile__dropdown");
      if (btn) btn.setAttribute("aria-expanded", "false");
      if (menu) menu.hidden = true;
    });
  }

  let globalListenersBound = false;
  function bindGlobalDropdownListeners() {
    if (globalListenersBound) return;
    globalListenersBound = true;

    document.addEventListener("click", function (event) {
      document.querySelectorAll("[data-auth-profile].is-open").forEach(function (el) {
        if (!el.contains(event.target)) {
          el.classList.remove("is-open");
          const btn = el.querySelector(".nav-profile__trigger");
          const menu = el.querySelector(".nav-profile__dropdown");
          if (btn) btn.setAttribute("aria-expanded", "false");
          if (menu) menu.hidden = true;
        }
      });
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeAllDropdowns();
      }
    });
  }

  /**
   * Initializes navbar account state on order.html, tiffin.html, and index.html.
   *
   * Supported options:
   * - authButtonsSelector: selector(s) for Login/Sign Up elements to hide when logged in
   * - containerSelector: where to insert the profile widget when logged in
   * - insertAsListItem: wrap in <li class="site-nav__auth-item site-nav__auth-item--first">
   * - variant: "hero-nav" for dark overlay nav styling on index.html
   */
  function initAuthNav(options) {
    const opts = options || {};
    const user = getCurrentUser();
    const authButtons = opts.authButtonsSelector
      ? document.querySelectorAll(opts.authButtonsSelector)
      : [];

    // Remove any previously injected profile widget
    document.querySelectorAll("[data-auth-profile-host]").forEach(function (el) {
      el.remove();
    });

    if (!user) {
      authButtons.forEach(function (el) {
        el.hidden = false;
      });
      return null;
    }

    // Hide Login / Sign Up buttons
    authButtons.forEach(function (el) {
      el.hidden = true;
    });

    const container = opts.containerSelector
      ? document.querySelector(opts.containerSelector)
      : null;

    if (container) {
      const widget = createProfileWidget(user, { variant: opts.variant });
      let host = widget.wrapper;

      if (opts.insertAsListItem) {
        const li = document.createElement("li");
        li.className = "site-nav__auth-item site-nav__auth-item--first site-nav__profile-item";
        li.setAttribute("data-auth-profile-host", "");
        li.appendChild(widget.wrapper);
        host = li;
      } else {
        widget.wrapper.setAttribute("data-auth-profile-host", "");
      }

      if (opts.prepend && container.firstChild) {
        container.insertBefore(host, container.firstChild);
      } else if (opts.beforeSelector) {
        const refEl = container.querySelector(opts.beforeSelector);
        container.insertBefore(host, refEl || null);
      } else {
        container.appendChild(host);
      }
    }

    bindGlobalDropdownListeners();
    return user;
  }

  // Export functions globally so all plain-script pages can share them
  global.getCurrentUser = getCurrentUser;
  global.saveUser = saveUser;
  global.logout = logout;
  global.getInitials = getInitials;
  global.getFirstName = getFirstName;
  global.deriveNameFromEmail = deriveNameFromEmail;
  global.getUserOrders = getUserOrders;
  global.saveUserOrder = saveUserOrder;
  global.getUserTiffinPlans = getUserTiffinPlans;
  global.saveUserTiffinPlan = saveUserTiffinPlan;
  global.initAuthNav = initAuthNav;

  global.MomsMagicAuth = {
    USER_KEY: USER_KEY,
    ORDERS_KEY: ORDERS_KEY,
    TIFFIN_KEY: TIFFIN_KEY,
    getCurrentUser: getCurrentUser,
    saveUser: saveUser,
    logout: logout,
    getInitials: getInitials,
    getFirstName: getFirstName,
    deriveNameFromEmail: deriveNameFromEmail,
    getUserOrders: getUserOrders,
    saveUserOrder: saveUserOrder,
    getUserTiffinPlans: getUserTiffinPlans,
    saveUserTiffinPlan: saveUserTiffinPlan,
    initAuthNav: initAuthNav
  };
})(window);
