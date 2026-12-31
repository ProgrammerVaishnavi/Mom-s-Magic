/* ==========================================================================
   Mom's Magic — Supabase Menu & Tiffin Data Loader (assets/js/menu-api.js)
   Loads dishes, add-ons, and today's daily tiffin menu from Supabase Postgres
   using ONLY the public client from assets/js/auth.js (RLS-protected).
   All UI status messages use textContent (never raw HTML from DB/errors).
   ========================================================================== */

(function (global) {
  "use strict";

  function getTodayIST() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
  }

  function formatDisplayDateIST(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
    const parts = isoDate.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  function mapDishRow(row, invRow) {
    const cats = Array.isArray(row.categories) && row.categories.length
      ? row.categories.filter(Boolean)
      : ["lunch"];
    const diet = row.diet_type === "nonveg" ? "nonveg" : "veg";
    const isArchived = Boolean(row.is_archived);
    const allowCustomisation = row.allow_customisation !== false;
    const baseAvailable = Boolean(row.available) && !isArchived;

    let dailyInventory = null;
    let remainingQty = null;
    let canOrder = baseAvailable;
    let stockState = baseAvailable ? "available" : "unavailable";
    let stockLabel = baseAvailable ? "Available" : "Unavailable";

    if (invRow && invRow.status === "published") {
      const prepared = Math.max(0, Number(invRow.prepared_qty) || 0);
      const reserved = Math.max(0, Number(invRow.reserved_qty) || 0);
      const remaining = Math.max(0, prepared - reserved);
      dailyInventory = {
        menuDate: invRow.menu_date,
        preparedQty: prepared,
        reservedQty: reserved,
        remainingQty: remaining,
        status: invRow.status
      };
      remainingQty = remaining;
      if (!baseAvailable) {
        canOrder = false;
        stockState = "unavailable";
        stockLabel = "Unavailable";
      } else if (remaining <= 0) {
        canOrder = false;
        stockState = "soldout";
        stockLabel = "Sold Out";
      } else if (remaining === 1) {
        canOrder = true;
        stockState = "low";
        stockLabel = "Only 1 left";
      } else if (remaining === 2) {
        canOrder = true;
        stockState = "low";
        stockLabel = "Only 2 left";
      } else {
        canOrder = true;
        stockState = "available";
        stockLabel = "Available";
      }
    }

    return {
      id: row.id,
      name: row.name,
      description: row.description || "",
      price: Number(row.price) || 0,
      category: cats[0],
      categories: cats,
      type: diet,
      dietType: diet,
      cuisine: row.cuisine || "North Indian Home",
      mealType: row.meal_type || "Individual meal",
      available: canOrder,
      catalogAvailable: baseAvailable,
      canOrder: canOrder,
      isArchived: isArchived,
      allowCustomisation: allowCustomisation,
      dailyInventory: dailyInventory,
      remainingQty: remainingQty,
      stockState: stockState,
      stockLabel: stockLabel,
      deliveryTime: row.delivery_time || "Within 1 hour",
      featured: Boolean(row.featured),
      imageQuery: row.image_query || row.name || "",
      imagePath: row.image_path || null,
      prepTime: row.prep_time || "",
      servingSize: row.serving_size || "",
      isSampleData: Boolean(row.is_sample_data)
    };
  }

  function stripPrefix(id, prefix) {
    const s = String(id || "");
    return s.startsWith(prefix) ? s.slice(prefix.length) : s;
  }

  function buildThaliOptions(addonRows) {
    const base = {
      rotis: { min: 0, max: 6, defaultQty: 2, pricePerExtra: 10 },
      rice: [],
      dal: { includedPrice: 0, types: [] },
      sabzi: [],
      salad: { price: 0 },
      curd: { price: 0 },
      addons: []
    };

    const rows = (addonRows || []).filter(function (r) {
      return r.scope === "thali" && r.available !== false;
    });
    if (rows.length === 0) return base;

    const sorted = rows.slice().sort(function (a, b) {
      return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
    });

    const rotiExtraRow = sorted.find(function (r) { return r.id === "thali-roti-extra"; });
    const riceRows = sorted.filter(function (r) { return r.group_name === "rice"; });
    const dalRows = sorted.filter(function (r) { return r.group_name === "dal_type"; });
    const sabziRows = sorted.filter(function (r) { return r.group_name === "sabzi"; });
    const saladRow = sorted.find(function (r) { return r.id === "thali-salad"; });
    const curdRow = sorted.find(function (r) { return r.id === "thali-curd"; });
    const addonItems = sorted.filter(function (r) { return r.group_name === "addon"; });

    return {
      rotis: {
        min: 0,
        max: 6,
        defaultQty: 2,
        pricePerExtra: rotiExtraRow ? Number(rotiExtraRow.price) || 0 : base.rotis.pricePerExtra
      },
      rice: riceRows.length
        ? riceRows.map(function (r) {
            return { id: stripPrefix(r.id, "thali-rice-"), label: r.label, price: Number(r.price) || 0 };
          })
        : base.rice,
      dal: {
        includedPrice: 0,
        types: dalRows.length
          ? dalRows.map(function (r) {
              return { id: stripPrefix(r.id, "thali-dal-"), label: r.label, price: Number(r.price) || 0 };
            })
          : base.dal.types
      },
      sabzi: sabziRows.length
        ? sabziRows.map(function (r) {
            return { id: stripPrefix(r.id, "thali-"), label: r.label, price: Number(r.price) || 0 };
          })
        : base.sabzi,
      salad: { price: saladRow ? Number(saladRow.price) || 0 : base.salad.price },
      curd: { price: curdRow ? Number(curdRow.price) || 0 : base.curd.price },
      addons: addonItems.length
        ? addonItems.map(function (r) {
            return { id: stripPrefix(r.id, "thali-addon-"), label: r.label, price: Number(r.price) || 0 };
          })
        : base.addons
    };
  }

  function buildTiffinOptions(addonRows) {
    const base = {
      rotiTypes: [],
      rotiCount: { min: 0, max: 6, pricePerExtra: 10 },
      spiceLevels: [],
      salad: { price: 0 },
      achar: [],
      extras: [],
      planTypes: [
        { id: "one-day", label: "One day", days: 1, showDays: false },
        { id: "weekly", label: "Weekly", days: 7, showDays: true },
        { id: "monthly", label: "Monthly", days: 30, showDays: true }
      ]
    };

    const rows = (addonRows || []).filter(function (r) {
      return r.scope === "tiffin" && r.available !== false;
    });
    if (rows.length === 0) return base;

    const sorted = rows.slice().sort(function (a, b) {
      return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
    });

    const rotiTypeRows = sorted.filter(function (r) { return r.group_name === "roti_type"; });
    const rotiExtraRow = sorted.find(function (r) { return r.id === "tiffin-roti-extra"; });
    const spiceRows = sorted.filter(function (r) { return r.group_name === "spice_level"; });
    const saladRow = sorted.find(function (r) { return r.id === "tiffin-salad"; });
    const acharRows = sorted.filter(function (r) { return r.group_name === "achar"; });
    const extraRows = sorted.filter(function (r) { return r.group_name === "extra"; });

    return {
      rotiTypes: rotiTypeRows.length
        ? rotiTypeRows.map(function (r) {
            return { id: stripPrefix(r.id, "tiffin-roti-type-"), label: r.label, price: Number(r.price) || 0 };
          })
        : base.rotiTypes,
      rotiCount: {
        min: 0,
        max: 6,
        pricePerExtra: rotiExtraRow ? Number(rotiExtraRow.price) || 0 : base.rotiCount.pricePerExtra
      },
      spiceLevels: spiceRows.length
        ? spiceRows.map(function (r) {
            return { id: stripPrefix(r.id, "tiffin-spice-"), label: r.label, price: Number(r.price) || 0 };
          })
        : base.spiceLevels,
      salad: { price: saladRow ? Number(saladRow.price) || 0 : base.salad.price },
      achar: acharRows.length
        ? acharRows.map(function (r) {
            return { id: stripPrefix(r.id, "tiffin-achar-"), label: r.label, price: Number(r.price) || 0 };
          })
        : base.achar,
      extras: extraRows.length
        ? extraRows.map(function (r) {
            return { id: stripPrefix(r.id, "tiffin-extra-"), label: r.label, price: Number(r.price) || 0 };
          })
        : base.extras,
      planTypes: base.planTypes
    };
  }

  function mapTiffinMenuRows(menuRows, menuDateISO) {
    const slots = {};
    let partnerLabel = "Home chef partner";

    (menuRows || []).forEach(function (row) {
      // Never expose draft or unavailable menus even if active=true before RLS fix
      if (row.status && row.status !== "published") return;
      if (row.partner_label) partnerLabel = row.partner_label;
      slots[row.slot] = {
        id: row.slot,
        title: row.title || row.slot,
        basePrice: Number(row.base_price) || 0,
        defaultRotiCount: Number(row.default_roti_count) || 0,
        imageKey: row.image_key || (row.slot === "salads-fruits" ? "salads" : row.slot),
        imageUrl: row.image_url || null,
        imageQuery: row.image_query || row.title || row.slot,
        description: row.description || "",
        availablePortions: row.available_portions != null ? Number(row.available_portions) : null,
        status: row.status || (row.active ? "published" : "unavailable"),
        deliverySlots: Array.isArray(row.delivery_slots) ? row.delivery_slots : [],
        items: Array.isArray(row.items) ? row.items : [],
        isSampleData: Boolean(row.is_sample_data)
      };
    });

    return {
      isoDate: menuDateISO,
      date: formatDisplayDateIST(menuDateISO),
      partnerLabel: partnerLabel,
      slots: slots
    };
  }

  /**
   * Loads dishes + thali/tiffin add-ons from Supabase.
   */
  async function loadCatalog() {
    const client = typeof global.getSupabaseClient === "function" ? global.getSupabaseClient() : null;
    if (!client) {
      throw new Error("Menu service is not configured yet.");
    }

    const todayIST = getTodayIST();
    const [dishesRes, addonsRes, invRes] = await Promise.all([
      client.from("dishes").select("*").order("name", { ascending: true }),
      client.from("addons").select("*").eq("available", true).order("sort_order", { ascending: true }),
      client
        .from("daily_dish_inventory")
        .select("menu_date, dish_id, prepared_qty, reserved_qty, status")
        .eq("menu_date", todayIST)
        .eq("status", "published")
    ]);

    if (dishesRes.error) {
      throw dishesRes.error;
    }
    if (addonsRes.error) {
      throw addonsRes.error;
    }

    // Build lookup for today's published daily inventory (gracefully empty pre-013)
    const invMap = {};
    if (invRes && !invRes.error && Array.isArray(invRes.data)) {
      invRes.data.forEach(function (row) {
        invMap[row.dish_id] = row;
      });
    }

    const dishes = (dishesRes.data || [])
      .filter(function (row) { return !row.is_archived; })
      .map(function (row) { return mapDishRow(row, invMap[row.id] || null); });
    const addonRows = addonsRes.data || [];

    return {
      dishes: dishes,
      addonRows: addonRows,
      thaliOptions: buildThaliOptions(addonRows),
      tiffinOptions: buildTiffinOptions(addonRows)
    };
  }

  /**
   * Loads today's active daily tiffin menu (India time) + tiffin options from Supabase.
   */
  async function loadTodaysTiffinMenu(dateOverride) {
    const client = typeof global.getSupabaseClient === "function" ? global.getSupabaseClient() : null;
    if (!client) {
      throw new Error("Tiffin menu service is not configured yet.");
    }

    const targetDate = dateOverride && /^\d{4}-\d{2}-\d{2}$/.test(dateOverride)
      ? dateOverride
      : getTodayIST();

    const [menuRes, addonsRes] = await Promise.all([
      client
        .from("daily_tiffin_menus")
        .select("*")
        .eq("menu_date", targetDate)
        .eq("active", true),
      client
        .from("addons")
        .select("*")
        .eq("scope", "tiffin")
        .eq("available", true)
        .order("sort_order", { ascending: true })
    ]);

    if (menuRes.error) {
      throw menuRes.error;
    }
    if (addonsRes.error) {
      throw addonsRes.error;
    }

    const menuRows = menuRes.data || [];
    const menu = mapTiffinMenuRows(menuRows, targetDate);
    const tiffinOptions = buildTiffinOptions(addonsRes.data || []);

    return {
      menu: menu,
      slotCount: Object.keys(menu.slots).length,
      tiffinOptions: tiffinOptions
    };
  }

  /**
   * Renders a clean cream loading / empty / error card (zero raw HTML injection).
   */
  function renderStatusCard(containerEl, opts) {
    if (!containerEl) return;
    const state = (opts && opts.state) || "loading";
    const title = (opts && opts.title) || (state === "loading" ? "Loading menu..." : "Unable to load menu");
    const message = (opts && opts.message) || "";
    const onRetry = opts && typeof opts.onRetry === "function" ? opts.onRetry : null;

    containerEl.innerHTML = "";
    const card = document.createElement("div");
    card.className = "db-status-card db-status-card--" + state;
    card.setAttribute("role", state === "error" ? "alert" : "status");
    card.setAttribute("aria-live", "polite");

    if (state === "loading") {
      const spinner = document.createElement("span");
      spinner.className = "db-status-card__spinner";
      spinner.setAttribute("aria-hidden", "true");
      card.appendChild(spinner);
    }

    const titleEl = document.createElement("p");
    titleEl.className = "db-status-card__title";
    titleEl.textContent = title;
    card.appendChild(titleEl);

    if (message) {
      const msgEl = document.createElement("p");
      msgEl.className = "db-status-card__text";
      msgEl.textContent = message;
      card.appendChild(msgEl);
    }

    if (onRetry) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "order-btn order-btn--primary order-btn--sm";
      retryBtn.textContent = "Retry";
      retryBtn.addEventListener("click", onRetry);
      card.appendChild(retryBtn);
    }

    containerEl.appendChild(card);
  }

  global.MomsMagicMenuAPI = {
    getTodayIST: getTodayIST,
    formatDisplayDateIST: formatDisplayDateIST,
    loadCatalog: loadCatalog,
    loadTodaysTiffinMenu: loadTodaysTiffinMenu,
    renderStatusCard: renderStatusCard
  };
})(window);
