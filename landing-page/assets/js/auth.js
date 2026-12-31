/* ==========================================================================
   Mom's Magic — Shared Supabase Auth & Navbar Profile Helper (assets/js/auth.js)
   Uses ONLY the public Supabase URL & publishable (anon) key from api-config.js.
   NEVER put a service_role key or Google client secret in landing-page/.

   localStorage keys:
     - "momsMagicUser"   -> cached profile view synced from Supabase session
     - "momsMagicCart"   -> shopping cart (preserved across login/logout)
     - Orders, addresses & tiffin plans live in Supabase (RLS-protected)
   sessionStorage key:
     - "momsMagicSessionOnly" -> set when "Keep me signed in" is unchecked
   ========================================================================== */

(function (global) {
  "use strict";

  const USER_KEY = "momsMagicUser";
  const ORDERS_KEY = "momsMagicOrders";
  const TIFFIN_KEY = "momsMagicTiffin";
  const SESSION_ONLY_KEY = "momsMagicSessionOnly";

  const ALLOWED_RETURN_PAGES = new Set([
    "index.html",
    "order.html",
    "explore.html",
    "tiffin.html",
    "admin.html",
    "login.html",
    "reset-password.html"
  ]);

  let _supabaseClient = null;
  let _lastAuthNavOptions = null;
  let _authListenerBound = false;

  /**
   * Returns a safe same-origin relative page target (strictly blocks open redirects,
   * backslashes, protocol-relative URLs, control characters, and path traversal).
   */
  function getSafeReturnUrl(rawNext, fallbackPage) {
    const fallback = fallbackPage || "index.html";
    if (!rawNext || typeof rawNext !== "string") return fallback;
    const trimmed = rawNext.trim();
    if (
      !trimmed ||
      trimmed.includes("\\") ||
      trimmed.includes("..") ||
      /[\u0000-\u001f\u007f]/.test(trimmed) ||
      /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ||
      trimmed.startsWith("//")
    ) {
      return fallback;
    }
    const stripped = trimmed.replace(/^\/+/, "");
    const filePart = stripped.split("?")[0].split("#")[0];
    if (!ALLOWED_RETURN_PAGES.has(filePart)) return fallback;

    try {
      const probe = new URL(stripped, global.location.origin + "/");
      if (probe.origin !== global.location.origin) return fallback;
    } catch {
      return fallback;
    }
    return stripped;
  }

  /**
   * Maps raw Supabase / OAuth error strings into clear, user-friendly messages.
   */
  function formatAuthError(err, fallback) {
    const raw = (err && (err.message || err.error_description || err.error_code)) ? String(err.message || err.error_description || err.error_code) : "";
    const low = raw.toLowerCase();
    if (low.includes("otp_expired") || low.includes("email link is invalid or has expired") || (low.includes("expired") && (low.includes("link") || low.includes("otp") || low.includes("token")))) {
      return "Your password reset link has expired. Request a new password reset link.";
    }
    if (low.includes("invalid login credentials")) return "Incorrect email or password. Please try again.";
    if (low.includes("email not confirmed")) return "Please verify your email address before logging in.";
    if (low.includes("already registered") || low.includes("user already exists")) return "An account with this email already exists. Try logging in instead.";
    if (low.includes("rate limit") || low.includes("too many requests") || low.includes("over_email_send_rate_limit")) return "Too many attempts right now. Please wait a minute and try again.";
    if (low.includes("access_denied")) return "Sign-in was cancelled before completion.";
    if (low.includes("weak password") || low.includes("password should be")) return "Please choose a stronger password (at least 8 characters).";
    if (low.includes("same password") || low.includes("different from the old")) return "Please choose a new password different from your current password.";
    if (low.includes("redirect") && low.includes("not allowed")) return "Redirect URL is not allowed in authentication settings. Please contact support.";
    return raw || fallback || "Authentication failed. Please try again.";
  }

  /**
   * Reads OAuth / recovery error details returned in query string or URL hash (read-only).
   */
  function getAuthErrorDetailsFromUrl() {
    try {
      const qParams = new URLSearchParams(global.location.search || "");
      const hParams = new URLSearchParams((global.location.hash || "").replace(/^#/, ""));
      const error = qParams.get("error") || hParams.get("error") || "";
      const errorCode = qParams.get("error_code") || hParams.get("error_code") || "";
      const errorDescription = qParams.get("error_description") || hParams.get("error_description") || "";
      if (!error && !errorCode && !errorDescription) return null;
      const isExpired =
        /otp_expired/i.test(errorCode) ||
        /expired|invalid/i.test(errorDescription) ||
        (error === "access_denied" && /otp/i.test(errorCode));
      return {
        error: error,
        errorCode: errorCode,
        errorDescription: errorDescription,
        isExpired: isExpired,
        message: isExpired
          ? "Your password reset link has expired. Request a new password reset link."
          : formatAuthError({ message: errorDescription || errorCode || error }, "Could not complete sign-in.")
      };
    } catch {
      return null;
    }
  }

  function getOAuthErrorFromUrl() {
    const details = getAuthErrorDetailsFromUrl();
    return details ? details.message : null;
  }

  function getAbsoluteRedirectUrl(relativePage) {
    const safePage = getSafeReturnUrl(relativePage, "index.html");
    const baseHref = global.location.href.replace(/[^/]*([?#].*)?$/, "");
    try {
      const resolved = new URL(safePage, baseHref);
      if (resolved.origin !== global.location.origin) {
        return global.location.origin + "/index.html";
      }
      return resolved.href;
    } catch {
      return global.location.origin + "/index.html";
    }
  }

  /**
   * Storage adapter honoring the login "Keep me signed in" checkbox.
   * Uses localStorage by default, or sessionStorage when remember=false.
   */
  const authStorage = {
    getItem: function (key) {
      try {
        const sVal = global.sessionStorage.getItem(key);
        if (sVal !== null) return sVal;
        return global.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem: function (key, value) {
      try {
        if (global.sessionStorage.getItem(SESSION_ONLY_KEY) === "1") {
          global.sessionStorage.setItem(key, value);
          global.localStorage.removeItem(key);
        } else {
          global.localStorage.setItem(key, value);
          global.sessionStorage.removeItem(key);
        }
      } catch {
        // Ignore storage quota errors in restricted browsing modes
      }
    },
    removeItem: function (key) {
      try {
        global.localStorage.removeItem(key);
        global.sessionStorage.removeItem(key);
      } catch {
        // Ignore storage errors
      }
    }
  };

  /**
   * Creates or returns the shared Supabase client using public config only.
   */
  function getSupabaseClient() {
    if (_supabaseClient) return _supabaseClient;

    const cfg = global.MOMS_MAGIC_CONFIG || {};
    const url = (cfg.SUPABASE_URL || "").trim();
    const anonKey = (cfg.SUPABASE_ANON_KEY || "").trim();

    if (
      !url ||
      !anonKey ||
      !global.supabase ||
      typeof global.supabase.createClient !== "function"
    ) {
      return null;
    }

    _supabaseClient = global.supabase.createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: authStorage
      }
    });

    return _supabaseClient;
  }

  /**
   * Converts a Supabase Auth user object into the cached display profile.
   */
  function normalizeSupabaseUser(sbUser, profileRow) {
    if (!sbUser || !sbUser.email) return null;
    const meta = sbUser.user_metadata || {};
    const appMeta = sbUser.app_metadata || {};
    const provider =
      appMeta.provider ||
      (Array.isArray(appMeta.providers) && appMeta.providers[0]) ||
      "email";

    const name =
      (profileRow && profileRow.name) ||
      meta.name ||
      meta.full_name ||
      deriveNameFromEmail(sbUser.email) ||
      "";

    const phone =
      (profileRow && profileRow.phone) ||
      meta.phone ||
      sbUser.phone ||
      "";

    return {
      id: sbUser.id,
      name: String(name).trim(),
      email: String(sbUser.email).trim().toLowerCase(),
      phone: String(phone).trim(),
      picture: (profileRow && profileRow.avatar_url) || meta.avatar_url || meta.picture || null,
      provider: provider,
      role: (profileRow && profileRow.role) || "customer",
      isAdmin: Boolean(profileRow && profileRow.is_admin === true),
      loggedInAt: sbUser.last_sign_in_at || new Date().toISOString()
    };
  }

  /**
   * Returns the cached authenticated user profile, or null if signed out.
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
   * Caches the authenticated user profile locally for fast synchronous UI reads.
   */
  function saveUser(user) {
    if (!user || typeof user !== "object") return null;
    const normalized = {
      id: user.id || null,
      name: (user.name || "").trim(),
      email: (user.email || "").trim().toLowerCase(),
      phone: (user.phone || "").trim(),
      picture: user.picture || null,
      provider: user.provider || "email",
      role: user.role || "customer",
      isAdmin: Boolean(user.isAdmin === true),
      loggedInAt: user.loggedInAt || new Date().toISOString()
    };
    try {
      global.localStorage.setItem(USER_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
    return normalized;
  }

  function clearCachedUser() {
    try {
      global.localStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function clearCheckoutDraft() {
    try {
      global.localStorage.removeItem("momsMagicCheckoutDraft");
    } catch {
      // Ignore storage errors
    }
  }

  /**
   * Fetches the authenticated user's profile row from public.profiles (RLS-protected).
   */
  async function fetchOwnProfile(client, userId) {
    if (!client || !userId) return null;
    try {
      const [{ data, error }, adminRes] = await Promise.all([
        client
          .from("profiles")
          .select("name, phone, avatar_url, role")
          .eq("id", userId)
          .maybeSingle(),
        client.rpc("is_admin").then(function (r) { return r; }).catch(function () { return { data: false, error: true }; })
      ]);
      const isAdminVerified = Boolean(adminRes && !adminRes.error && adminRes.data === true);
      if (error) return isAdminVerified ? { role: "admin", is_admin: true } : null;
      return Object.assign({}, data || {}, { is_admin: isAdminVerified });
    } catch {
      return null;
    }
  }

  /**
   * Re-syncs the cached profile with Supabase Auth's real session.
   * Clears stale local cache if no valid Supabase session exists.
   */
  async function syncAuthSession() {
    const client = getSupabaseClient();
    if (!client) return getCurrentUser();

    try {
      const { data, error } = await client.auth.getSession();
      if (error) return null;
      const session = data && data.session ? data.session : null;

      if (!session || !session.user) {
        if (getCurrentUser()) {
          clearCachedUser();
          clearCheckoutDraft();
          if (_lastAuthNavOptions) renderAuthNavDOM(null, _lastAuthNavOptions);
          dispatchAuthEvent(null);
        }
        return null;
      }

      const profileRow = await fetchOwnProfile(client, session.user.id);
      const userObj = saveUser(normalizeSupabaseUser(session.user, profileRow));

      if (_lastAuthNavOptions) {
        renderAuthNavDOM(userObj, _lastAuthNavOptions);
      }
      dispatchAuthEvent(userObj);
      return userObj;
    } catch {
      return null;
    }
  }

  function dispatchAuthEvent(user) {
    try {
      global.dispatchEvent(
        new CustomEvent("momsMagicAuthChanged", { detail: { user: user } })
      );
    } catch {
      // Ignore CustomEvent issues in legacy browsers
    }
  }

  function bindSupabaseAuthListener() {
    if (_authListenerBound) return;
    const client = getSupabaseClient();
    if (!client) return;
    _authListenerBound = true;

    client.auth.onAuthStateChange(function (event, session) {
      if (event === "PASSWORD_RECOVERY") {
        global.__momsMagicRecoveryActive = true;
        try {
          global.dispatchEvent(new CustomEvent("momsMagicPasswordRecovery", { detail: { session: session || null } }));
        } catch {
          // Ignore
        }
        return;
      }

      if (!session || !session.user) {
        clearCachedUser();
        if (_lastAuthNavOptions) renderAuthNavDOM(null, _lastAuthNavOptions);
        dispatchAuthEvent(null);
        return;
      }

      const quickUser = saveUser(normalizeSupabaseUser(session.user, null));
      if (_lastAuthNavOptions) renderAuthNavDOM(quickUser, _lastAuthNavOptions);
      dispatchAuthEvent(quickUser);

      // Enrich asynchronously with DB profile row (name, phone, role)
      fetchOwnProfile(client, session.user.id).then(function (profileRow) {
        if (!profileRow) return;
        const enriched = saveUser(normalizeSupabaseUser(session.user, profileRow));
        if (_lastAuthNavOptions) renderAuthNavDOM(enriched, _lastAuthNavOptions);
        dispatchAuthEvent(enriched);
      });
    });
  }

  /* ------------------------------------------------------------------------
     SUPABASE AUTH ACTIONS
     ------------------------------------------------------------------------ */

  async function signUpWithEmail(details) {
    const client = getSupabaseClient();
    if (!client) {
      return { error: new Error("Authentication service is not configured yet.") };
    }

    const name = (details.name || "").trim();
    const email = (details.email || "").trim().toLowerCase();
    const phone = (details.phone || "").trim();
    const password = details.password || "";
    const redirectTo = getAbsoluteRedirectUrl(details.next || "index.html");

    const { data, error } = await client.auth.signUp({
      email: email,
      password: password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          name: name,
          full_name: name,
          phone: phone
        }
      }
    });

    if (error) {
      return { error: error };
    }

    const hasSession = Boolean(data && data.session && data.session.user);
    if (hasSession) {
      const saved = saveUser(normalizeSupabaseUser(data.session.user, null));
      return {
        user: saved,
        session: data.session,
        needsEmailVerification: false,
        error: null
      };
    }

    // With email-enumeration protection enabled, Supabase returns an empty identities array
    // when the email is already registered (no duplicate email sent, no error thrown).
    const maybeExisting = Boolean(
      data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0
    );

    return {
      user: null,
      session: null,
      needsEmailVerification: true,
      maybeExistingAccount: maybeExisting,
      error: null
    };
  }

  async function signInWithEmail(email, password, options) {
    const client = getSupabaseClient();
    if (!client) {
      return { error: new Error("Authentication service is not configured yet.") };
    }

    const remember = !(options && options.remember === false);
    try {
      if (remember) {
        global.sessionStorage.removeItem(SESSION_ONLY_KEY);
      } else {
        global.sessionStorage.setItem(SESSION_ONLY_KEY, "1");
      }
    } catch {
      // Ignore storage restrictions
    }

    const { data, error } = await client.auth.signInWithPassword({
      email: (email || "").trim().toLowerCase(),
      password: password || ""
    });

    if (error) {
      return { error: error };
    }

    const profileRow = data && data.user ? await fetchOwnProfile(client, data.user.id) : null;
    const saved = data && data.user ? saveUser(normalizeSupabaseUser(data.user, profileRow)) : null;

    return { user: saved, session: data ? data.session : null, error: null };
  }

  async function resendVerificationEmail(email, nextPage) {
    const client = getSupabaseClient();
    if (!client) {
      return { error: new Error("Authentication service is not configured yet.") };
    }
    const { error } = await client.auth.resend({
      type: "signup",
      email: (email || "").trim().toLowerCase(),
      options: {
        emailRedirectTo: getAbsoluteRedirectUrl(nextPage || "index.html")
      }
    });
    return { error: error || null };
  }

  async function signInWithGoogle(nextPage) {
    const client = getSupabaseClient();
    if (!client) {
      return { error: new Error("Authentication service is not configured yet.") };
    }

    const redirectTarget = getAbsoluteRedirectUrl(nextPage || "index.html");
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: redirectTarget
      }
    });
    return { error: error || null };
  }

  async function sendPasswordReset(email) {
    const client = getSupabaseClient();
    if (!client) {
      return { error: new Error("Authentication service is not configured yet.") };
    }

    const { error } = await client.auth.resetPasswordForEmail(
      (email || "").trim().toLowerCase(),
      {
        redirectTo: getAbsoluteRedirectUrl("reset-password.html")
      }
    );
    return { error: error || null };
  }

  async function verifyRecoveryTokenHash(tokenHash) {
    const client = getSupabaseClient();
    if (!client) {
      return { error: new Error("Authentication service is not configured yet.") };
    }
    const cleanHash = String(tokenHash || "").trim();
    if (!cleanHash) {
      return { error: new Error("Your password reset link has expired. Request a new password reset link.") };
    }
    const { data, error } = await client.auth.verifyOtp({
      token_hash: cleanHash,
      type: "recovery"
    });
    if (!error && data && data.session) {
      global.__momsMagicRecoveryActive = true;
    }
    return { data: data, error: error || null };
  }

  async function updatePassword(newPassword) {
    const client = getSupabaseClient();
    if (!client) {
      return { error: new Error("Authentication service is not configured yet.") };
    }

    const { data, error } = await client.auth.updateUser({
      password: newPassword
    });
    return { data: data, error: error || null };
  }

  /**
   * Signs out of Supabase Auth, clears cached user profile (keeps cart!), and redirects.
   */
  async function logout() {
    const client = getSupabaseClient();
    try {
      if (client) {
        await client.auth.signOut();
      }
    } catch {
      // Clear local profile even if network signOut fails
    }
    try {
      global.sessionStorage.removeItem(SESSION_ONLY_KEY);
    } catch {
      // Ignore storage errors
    }
    clearCachedUser();
    clearCheckoutDraft();
    global.location.href = "index.html";
  }

  /**
   * Checks whether a valid Supabase session is currently active (e.g. for password reset).
   */
  async function hasActiveSession() {
    const client = getSupabaseClient();
    if (!client) return false;
    try {
      const { data, error } = await client.auth.getSession();
      if (error) return false;
      return Boolean(data && data.session && data.session.user);
    } catch {
      return false;
    }
  }

  /* ------------------------------------------------------------------------
     DISPLAY & HISTORY HELPERS
     ------------------------------------------------------------------------ */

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

  /* ------------------------------------------------------------------------
     NAVBAR PROFILE WIDGET (escapes all user text via textContent)
     ------------------------------------------------------------------------ */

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
    if (user && user.isAdmin === true) {
      const adminLink = document.createElement("a");
      adminLink.className = "nav-profile__item";
      adminLink.href = "admin.html";
      adminLink.setAttribute("role", "menuitem");
      adminLink.textContent = "Admin Dashboard";
      menuList.appendChild(adminLink);
      adminLink.addEventListener("click", function () { setOpen(false); });
    }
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

    ordersLink.addEventListener("click", function () { setOpen(false); });
    tiffinLink.addEventListener("click", function () { setOpen(false); });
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

  function renderAuthNavDOM(user, opts) {
    const authButtons = opts.authButtonsSelector
      ? document.querySelectorAll(opts.authButtonsSelector)
      : [];

    document.querySelectorAll("[data-auth-profile-host]").forEach(function (el) {
      el.remove();
    });

    if (!user) {
      authButtons.forEach(function (el) {
        el.hidden = false;
      });
      return null;
    }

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
    updateAuthAwareFooter(user);
    return user;
  }

  function updateAuthAwareFooter(user) {
    document.querySelectorAll("footer .order-footer__links").forEach(function (list) {
      // Remove any previously injected auth items
      list.querySelectorAll("[data-auth-footer-item]").forEach(function (el) {
        el.remove();
      });

      const loginLinks = list.querySelectorAll('a[href="login.html"], a[href="signup.html"]');
      if (user) {
        loginLinks.forEach(function (a) {
          const li = a.closest("li");
          if (li) li.hidden = true;
        });

        [
          { text: "My Orders", href: "order.html#my-orders" },
          { text: "My Tiffin Plan", href: "tiffin.html#my-plan" }
        ].forEach(function (item) {
          const li = document.createElement("li");
          li.setAttribute("data-auth-footer-item", "1");
          const a = document.createElement("a");
          a.href = item.href;
          a.textContent = item.text;
          li.appendChild(a);
          list.appendChild(li);
        });

        const outLi = document.createElement("li");
        outLi.setAttribute("data-auth-footer-item", "1");
        const outBtn = document.createElement("button");
        outBtn.type = "button";
        outBtn.className = "order-footer__logout-btn";
        outBtn.textContent = "Log out";
        outBtn.addEventListener("click", function () {
          logout();
        });
        outLi.appendChild(outBtn);
        list.appendChild(outLi);
      } else {
        loginLinks.forEach(function (a) {
          const li = a.closest("li");
          if (li) li.hidden = false;
        });
      }
    });
  }

  function initAuthNav(options) {
    const opts = options || {};
    _lastAuthNavOptions = opts;
    const user = renderAuthNavDOM(getCurrentUser(), opts);
    bindSupabaseAuthListener();
    syncAuthSession();
    return user;
  }

  // Export globals
  global.getSupabaseClient = getSupabaseClient;
  global.syncAuthSession = syncAuthSession;
  global.getSafeReturnUrl = getSafeReturnUrl;
  global.formatAuthError = formatAuthError;
  global.getOAuthErrorFromUrl = getOAuthErrorFromUrl;
  global.getAuthErrorDetailsFromUrl = getAuthErrorDetailsFromUrl;
  global.verifyRecoveryTokenHash = verifyRecoveryTokenHash;
  global.signUpWithEmail = signUpWithEmail;
  global.signInWithEmail = signInWithEmail;
  global.resendVerificationEmail = resendVerificationEmail;
  global.signInWithGoogle = signInWithGoogle;
  global.sendPasswordReset = sendPasswordReset;
  global.updatePassword = updatePassword;
  global.hasActiveSession = hasActiveSession;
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
    getSupabaseClient: getSupabaseClient,
    syncAuthSession: syncAuthSession,
    getSafeReturnUrl: getSafeReturnUrl,
    formatAuthError: formatAuthError,
    getOAuthErrorFromUrl: getOAuthErrorFromUrl,
    getAuthErrorDetailsFromUrl: getAuthErrorDetailsFromUrl,
    verifyRecoveryTokenHash: verifyRecoveryTokenHash,
    signUpWithEmail: signUpWithEmail,
    signInWithEmail: signInWithEmail,
    resendVerificationEmail: resendVerificationEmail,
    signInWithGoogle: signInWithGoogle,
    sendPasswordReset: sendPasswordReset,
    updatePassword: updatePassword,
    hasActiveSession: hasActiveSession,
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

  // Auto-sync session on pages that don't call initAuthNav (e.g. login/signup)
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindSupabaseAuthListener);
  } else {
    bindSupabaseAuthListener();
  }
})(window);
