/* ==========================================================================
   Mom's Magic — Premium Kitchen Admin Dashboard (assets/js/admin.js v4)
   - Protected by Supabase Auth + public.is_admin() + Postgres RLS.
   - Real DB values ONLY (zero hardcoded stats, reviews, or mock orders).
   - Real device photo uploads via Supabase Storage bucket `menu-images`.
   - Zero raw HTML interpolation (textContent + createElementNS everywhere).
   ========================================================================== */

(function () {
  "use strict";

  const TAB_TITLES = {
    overview: "Overview",
    orders: "Orders",
    tiffin: "Daily Tiffin",
    menu: "Dish Catalogue",
    inventory: "Daily Menu & Inventory",
    "todays-menu": "Daily Tiffin Menu",
    payments: "Payments",
    settings: "Settings"
  };

  const KANBAN_COLS = [
    { status: "pending", label: "New Orders" },
    { status: "confirmed", label: "Confirmed" },
    { status: "preparing", label: "Preparing" },
    { status: "out_for_delivery", label: "Out for Delivery" },
    { status: "delivered", label: "Delivered" }
  ];
  const ALL_ORDER_STATUSES = KANBAN_COLS.concat([{ status: "cancelled", label: "Cancelled" }]);

  const DISH_CATEGORIES = [
    { id: "breakfast", label: "Breakfast" },
    { id: "brunch", label: "Brunch" },
    { id: "lunch", label: "Lunch" },
    { id: "salads", label: "Salads" },
    { id: "fresh-fruits", label: "Fresh Fruits" },
    { id: "evening-snacks", label: "Evening Snacks" },
    { id: "dinner", label: "Dinner" }
  ];

  const CUISINES = [
    "Punjabi", "Maharashtrian", "Rajasthani", "Bihari",
    "South Indian", "Gujarati", "Bengali", "North Indian Home", "Street Food"
  ];
  const MEAL_TYPES = ["Individual meal", "Snack", "Fruit", "Salad", "Beverage", "Extra"];

  const DAILY_SLOTS = [
    { id: "breakfast", label: "Breakfast", price: 80, rotis: 2, imgKey: "breakfast" },
    { id: "brunch", label: "Brunch", price: 100, rotis: 0, imgKey: "brunch" },
    { id: "lunch", label: "Lunch", price: 120, rotis: 3, imgKey: "lunch" },
    { id: "evening-snacks", label: "Evening Snacks", price: 60, rotis: 0, imgKey: "evening-snacks", needs006: true },
    { id: "salads-fruits", label: "Salads & Fruits", price: 70, rotis: 0, imgKey: "salads", needs006: true },
    { id: "dinner", label: "Dinner", price: 130, rotis: 3, imgKey: "dinner" }
  ];

  const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const STORAGE_BUCKET = "menu-images";
  const DAY_NAMES = { 0: "Sun", 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat" };
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  /* State */
  let client = null;
  let adminEmail = "";
  let adminName = "Admin";
  let hasMigration006 = false;
  let hasMigration013 = false;
  let hasStorageBucket = false;

  let allOrders = [];
  let allPlans = [];
  let allDishes = [];
  let allMenuRows = []; // All fetched daily_tiffin_menus for calendar dots + lookup
  let invRows = []; // Selected IST date rows from daily_dish_inventory
  let selectedInvDate = "";
  let invCatFilter = "all";
  let invStatusFilter = "all";
  let invStockFilter = "all";
  let showArchivedDishes = false;
  let payFilterStatus = "all";
  let payFilterMethod = "all";

  let searchQuery = "";
  let orderDateFilter = "all";
  let orderStatusFilter = "all";
  let orderPaymentFilter = "all";
  let showCancelled = false;
  let draggedOrderId = null;

  let tiffinView = "all";
  let tiffinStatusFilter = "all";
  let menuCatFilter = "all";

  let selectedMenuDate = "";
  let calYear = 2026;
  let calMonth = 11; // 0-indexed

  let confirmFn = null;
  let toastTimer = null;

  /* Helpers */
  const $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function svgEl(tag, attrs) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function formatINR(n) { return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN"); }
  function slugify(t) { return String(t || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60); }
  function getTodayIST() {
    if (typeof MomsMagicMenuAPI !== "undefined") return MomsMagicMenuAPI.getTodayIST();
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  function isoDateIST(ts) {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  }
  function addDaysISO(iso, delta) {
    const p = iso.split("-").map(Number);
    const d = new Date(p[0], p[1] - 1, p[2] + delta);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function fmtDate(iso) {
    if (!iso) return "—";
    const p = String(iso).split("-").map(Number);
    if (p.length !== 3 || p.some(isNaN)) return iso;
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  function fmtShortDay(iso) {
    const p = iso.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }
  function fmtDateTimeIST(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  }
  function elapsed(iso) {
    const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 1) return "Just now";
    if (m < 60) return m + " min ago";
    return Math.floor(m / 60) + "h " + (m % 60) + "m ago";
  }
  function orderStatusLabel(s) {
    const f = ALL_ORDER_STATUSES.find(function (x) { return x.status === s; });
    return f ? f.label : String(s || "New");
  }
  function statusBadgeClass(s) {
    if (["delivered", "active", "available", "published", "paid", "approved"].includes(s)) return "adm-badge--sage";
    if (["pending", "draft", "requested", "awaiting_verification"].includes(s)) return "adm-badge--amber";
    if (["preparing", "out_for_delivery", "paused"].includes(s)) return "adm-badge--blue";
    if (["confirmed"].includes(s)) return "adm-badge--soft";
    if (["cancelled", "soldout", "rejected", "unavailable"].includes(s)) return "adm-badge--danger";
    return "";
  }
  function payMethodShort(rec) {
    if (String(rec.payment_method || "cod").toLowerCase() === "upi") {
      return rec.is_demo_payment ? "DEMO UPI" : "UPI";
    }
    return "COD";
  }
  function payStatusShort(s) {
    if (s === "awaiting_verification") return "awaiting verify";
    if (s === "refunded") return "refunded";
    if (s === "rejected") return "rejected";
    if (s === "paid") return "verified paid";
    return s || "pending";
  }
  function matchesQ(parts) {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return parts.join(" ").toLowerCase().includes(q);
  }
  function showToast(msg, isErr) {
    $("toast-text").textContent = msg;
    $("toast").classList.toggle("is-error", Boolean(isErr));
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $("toast").hidden = true; }, 3000);
  }
  function openConfirm(opts) {
    $("confirm-title").textContent = opts.title;
    $("confirm-msg").textContent = opts.message;
    $("confirm-ok-btn").textContent = opts.okLabel || "Confirm";
    $("confirm-reason-wrap").hidden = !opts.askReason;
    if ($("confirm-reason-label")) {
      $("confirm-reason-label").textContent = opts.reasonLabel || "Cancellation / Rejection Reason";
    }
    $("confirm-reason-input").value = "";
    if ($("confirm-refund-wrap")) {
      $("confirm-refund-wrap").hidden = !opts.askRefundConfirm;
      if ($("confirm-refund-chk")) $("confirm-refund-chk").checked = false;
    }
    if ($("confirm-qty-wrap")) {
      $("confirm-qty-wrap").hidden = !opts.askQty;
      const qIn = $("confirm-qty-input");
      if (qIn) {
        qIn.value = String(opts.defaultQty != null ? opts.defaultQty : 10);
        qIn.oninput = opts.onQtyChange ? function () { opts.onQtyChange(qIn.value); } : null;
      }
    }
    if ($("confirm-preview-wrap")) {
      $("confirm-preview-wrap").hidden = !opts.showPreview;
      $("confirm-preview-wrap").innerHTML = "";
      if (opts.onQtyChange && $("confirm-qty-input")) {
        opts.onQtyChange($("confirm-qty-input").value);
      }
    }
    confirmFn = opts.onConfirm;
    $("confirm-backdrop").hidden = false;
    if (opts.askReason) $("confirm-reason-input").focus();
    else if (opts.askQty && $("confirm-qty-input")) $("confirm-qty-input").focus();
    else $("confirm-cancel-btn").focus();
  }
  function closeConfirm() { $("confirm-backdrop").hidden = true; confirmFn = null; }

  function renderEmpty(container, title, sub) {
    container.innerHTML = "";
    const box = el("div", "adm-empty");
    box.appendChild(el("strong", "", title));
    box.appendChild(document.createTextNode(sub));
    container.appendChild(box);
  }

  function buildImgOrFallback(src, fallbackLabel, fallbackClass) {
    const img = document.createElement("img");
    img.alt = fallbackLabel;
    img.loading = "lazy";
    img.src = src;
    img.onerror = function () {
      const parent = img.parentNode;
      if (!parent) return;
      img.remove();
      parent.appendChild(el("span", fallbackClass || "adm-food-card__letter", (String(fallbackLabel || "M").trim().charAt(0) || "M").toUpperCase()));
    };
    return img;
  }

  function getDishPhotoUrl(dish) {
    if (dish.image_path) return dish.image_path;
    if (typeof IMAGES === "object" && IMAGES && IMAGES[dish.id]) return IMAGES[dish.id];
    return "";
  }

  function isPausedOnDate(plan, dateISO) {
    return plan.pause_status === "approved" && plan.pause_from && plan.pause_to && dateISO >= plan.pause_from && dateISO <= plan.pause_to;
  }

  /* ------------------------------------------------------------------------
     SUPABASE STORAGE IMAGE UPLOADER (JPG / PNG / WebP, max 5 MB)
     ------------------------------------------------------------------------ */
  function validateImageFile(file) {
    if (!file) return "No file selected.";
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return "Please upload a JPG, PNG, or WebP image.";
    if (file.size > MAX_IMAGE_BYTES) return "Image must be 5 MB or smaller.";
    return null;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  /**
   * Client-side canvas compression for large mobile/camera photographs.
   * Caps largest dimension at 1200px and outputs JPEG/WebP <= ~0.82 quality.
   */
  async function compressImageFile(file) {
    if (!file || file.size <= 350 * 1024) return file;
    return new Promise(function (resolve) {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(objUrl);
        const maxDim = 1200;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) { resolve(file); return; }
        ctx.drawImage(img, 0, 0, w, h);
        const outType = file.type === "image/webp" ? "image/webp" : "image/jpeg";
        canvas.toBlob(function (blob) {
          if (!blob || blob.size >= file.size) { resolve(file); return; }
          const ext = outType === "image/webp" ? ".webp" : ".jpg";
          const cleanName = String(file.name || "dish").replace(/\.[^.]+$/, "") + ext;
          resolve(new File([blob], cleanName, { type: outType, lastModified: Date.now() }));
        }, outType, 0.82);
      };
      img.onerror = function () {
        URL.revokeObjectURL(objUrl);
        resolve(file);
      };
      img.src = objUrl;
    });
  }

  async function uploadImageFile(file, folder, onProgress) {
    if (onProgress) onProgress(25, "Validating & compressing photo...");
    const errMsg = validateImageFile(file);
    if (errMsg) throw new Error(errMsg);
    const optimized = await compressImageFile(file);
    if (onProgress) onProgress(60, "Uploading (" + formatBytes(optimized.size) + ")...");

    const ext = optimized.type === "image/png" ? "png" : optimized.type === "image/webp" ? "webp" : "jpg";
    const safePath = folder + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;

    const { error } = await client.storage.from(STORAGE_BUCKET).upload(safePath, optimized, {
      cacheControl: "3600",
      contentType: optimized.type,
      upsert: false
    });
    if (error) {
      if (/bucket.*not found/i.test(error.message || "")) {
        throw new Error("Storage bucket 'menu-images' is missing. Run supabase/migrations/006_admin_dashboard_upgrades.sql in Supabase SQL Editor.");
      }
      throw error;
    }
    if (onProgress) onProgress(100, "Upload complete!");
    const { data } = client.storage.from(STORAGE_BUCKET).getPublicUrl(safePath);
    return data.publicUrl;
  }

  function createImageUploader(initialUrl, onChange) {
    const box = el("div", "adm-uploader");
    let previewUrl = initialUrl || "";
    let selectedFile = null;
    let removed = false;
    let sizeNote = "";
    let progPct = 0;
    let progText = "";

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/jpeg,image/png,image/webp";
    fileInput.hidden = true;

    // Mobile rear camera capture (falls back cleanly to file picker on laptops/desktops)
    const camInput = document.createElement("input");
    camInput.type = "file";
    camInput.accept = "image/*";
    camInput.setAttribute("capture", "environment");
    camInput.hidden = true;

    const errLine = el("p", "adm-error");
    errLine.hidden = true;

    function render() {
      box.innerHTML = "";
      if (previewUrl) {
        const img = document.createElement("img");
        img.className = "adm-uploader__preview";
        img.src = previewUrl;
        img.alt = "Uploaded food preview";
        box.appendChild(img);
      } else {
        box.appendChild(el("p", "adm-uploader__hint", "JPEG, PNG, or WebP · Max 5 MB · Auto-compressed before upload"));
      }
      if (sizeNote) box.appendChild(el("p", "adm-uploader__hint", sizeNote));

      if (progPct > 0) {
        const pWrap = el("div", "adm-upload-progress");
        const pBar = el("div", "adm-upload-progress__bar");
        pBar.style.width = progPct + "%";
        pWrap.appendChild(pBar);
        box.appendChild(pWrap);
        if (progText) box.appendChild(el("p", "adm-uploader__hint", progText));
      }

      const row = el("div", "adm-btn-row");
      const camBtn = document.createElement("button");
      camBtn.type = "button";
      camBtn.className = "adm-btn adm-btn--primary adm-btn--sm";
      camBtn.textContent = "Take Photo";
      camBtn.addEventListener("click", function () { camInput.click(); });

      const pickBtn = el("button", "adm-btn adm-btn--outline adm-btn--sm", previewUrl ? "Replace Photo" : "Upload from Gallery / PC");
      pickBtn.type = "button";
      pickBtn.addEventListener("click", function () { fileInput.click(); });
      row.appendChild(camBtn);
      row.appendChild(pickBtn);

      if (previewUrl) {
        const rmBtn = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Remove Photo");
        rmBtn.type = "button";
        rmBtn.addEventListener("click", function () {
          previewUrl = "";
          selectedFile = null;
          removed = true;
          sizeNote = "";
          progPct = 0;
          progText = "";
          fileInput.value = "";
          camInput.value = "";
          render();
          if (onChange) onChange(getState());
        });
        row.appendChild(rmBtn);
      }
      box.appendChild(row);
      box.appendChild(fileInput);
      box.appendChild(camInput);
      box.appendChild(errLine);
    }

    function getState() {
      return { file: selectedFile, previewUrl: previewUrl, removed: removed };
    }

    function setProgress(pct, txt) {
      progPct = Math.max(0, Math.min(100, Number(pct) || 0));
      progText = txt || "";
      render();
    }

    async function handleChosenFile(f, inputEl) {
      errLine.hidden = true;
      if (!f) return;
      const msg = validateImageFile(f);
      if (msg) {
        errLine.textContent = msg;
        errLine.hidden = false;
        inputEl.value = "";
        return;
      }
      const origSize = f.size;
      const opt = await compressImageFile(f);
      selectedFile = opt;
      removed = false;
      previewUrl = URL.createObjectURL(opt);
      sizeNote = opt.size < origSize
        ? "Ready: " + formatBytes(origSize) + " → " + formatBytes(opt.size) + " (compressed)"
        : "Ready: " + formatBytes(opt.size);
      progPct = 0;
      progText = "";
      render();
      if (onChange) onChange(getState());
    }

    fileInput.addEventListener("change", function () { handleChosenFile(fileInput.files && fileInput.files[0], fileInput); });
    camInput.addEventListener("change", function () { handleChosenFile(camInput.files && camInput.files[0], camInput); });

    render();
    return { el: box, getState: getState, setProgress: setProgress };
  }

  /* ------------------------------------------------------------------------
     CHARTS (Real DB values — crisp inline SVG via createElementNS)
     ------------------------------------------------------------------------ */
  function renderBarChart(container, points, color) {
    container.innerHTML = "";
    const maxVal = Math.max.apply(null, points.map(function (p) { return p.value; }).concat([1]));
    const total = points.reduce(function (s, p) { return s + p.value; }, 0);
    if (total === 0) {
      renderEmpty(container, "No orders in the last 7 days", "Real order volume bars will appear automatically.");
      return;
    }

    const svg = svgEl("svg", { viewBox: "0 0 420 180", role: "img", "aria-label": "Orders bar chart" });
    const chartH = 128;
    const baseY = 148;
    points.forEach(function (pt, idx) {
      const x = 18 + idx * 57;
      const h = Math.max(4, Math.round((pt.value / maxVal) * chartH));
      const y = baseY - h;
      svg.appendChild(svgEl("rect", { x: x, y: y, width: 34, height: h, rx: 6, fill: pt.value > 0 ? color : "#ebe4da" }));
      if (pt.value > 0) {
        const valT = svgEl("text", { x: x + 17, y: y - 6, "text-anchor": "middle", "font-size": 10, "font-weight": 700, fill: "#231f1d" });
        valT.textContent = String(pt.value);
        svg.appendChild(valT);
      }
      const lbl = svgEl("text", { x: x + 17, y: 168, "text-anchor": "middle", "font-size": 10, fill: "#6e645e" });
      lbl.textContent = pt.label;
      svg.appendChild(lbl);
    });
    container.appendChild(svg);
  }

  function renderAreaChart(container, points, strokeColor) {
    container.innerHTML = "";
    const maxVal = Math.max.apply(null, points.map(function (p) { return p.value; }).concat([1]));
    const total = points.reduce(function (s, p) { return s + p.value; }, 0);
    if (total === 0) {
      renderEmpty(container, "No revenue recorded yet", "Revenue trend updates from non-cancelled Supabase orders.");
      return;
    }

    const svg = svgEl("svg", { viewBox: "0 0 420 180", role: "img", "aria-label": "Revenue trend chart" });
    const baseY = 148;
    const chartH = 120;
    const coords = points.map(function (pt, idx) {
      return {
        x: 30 + idx * 60,
        y: baseY - Math.round((pt.value / maxVal) * chartH),
        label: pt.label,
        value: pt.value
      };
    });

    const lineD = coords.map(function (c, i) { return (i === 0 ? "M" : "L") + c.x + " " + c.y; }).join(" ");
    const areaD = lineD + " L" + coords[coords.length - 1].x + " " + baseY + " L" + coords[0].x + " " + baseY + " Z";
    svg.appendChild(svgEl("path", { d: areaD, fill: "rgba(61,107,74,0.14)" }));
    svg.appendChild(svgEl("path", { d: lineD, fill: "none", stroke: strokeColor, "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" }));

    coords.forEach(function (c) {
      svg.appendChild(svgEl("circle", { cx: c.x, cy: c.y, r: 4, fill: "#fff", stroke: strokeColor, "stroke-width": 2.2 }));
      const lbl = svgEl("text", { x: c.x, y: 168, "text-anchor": "middle", "font-size": 10, fill: "#6e645e" });
      lbl.textContent = c.label;
      svg.appendChild(lbl);
    });
    container.appendChild(svg);
  }

  const ORDER_TRANSITIONS = {
    pending: ["confirmed", "preparing", "cancelled"],
    confirmed: ["preparing", "out_for_delivery", "cancelled"],
    preparing: ["out_for_delivery", "delivered", "cancelled"],
    out_for_delivery: ["delivered"],
    delivered: [],
    cancelled: []
  };

  /* ------------------------------------------------------------------------
     1. OVERVIEW & NOTIFICATIONS
     ------------------------------------------------------------------------ */
  function renderOverviewAndNotifs() {
    const today = getTodayIST();
    const todayOrders = allOrders.filter(function (o) { return isoDateIST(o.created_at) === today; });
    const pending = allOrders.filter(function (o) { return o.order_status === "pending"; });
    const confirmed = allOrders.filter(function (o) { return o.order_status === "confirmed"; });
    const preparing = allOrders.filter(function (o) { return o.order_status === "preparing"; });
    const delivered = allOrders.filter(function (o) { return o.order_status === "delivered"; });
    const cancelled = allOrders.filter(function (o) { return o.order_status === "cancelled"; });
    // Show ONLY verified, NON-DEMO collected payments as actual revenue!
    const todayCollectedOrderReal = todayOrders
      .filter(function (o) { return o.payment_status === "paid" && !o.is_demo_payment && o.order_status !== "cancelled"; })
      .reduce(function (s, o) { return s + (Number(o.total_amount) || 0); }, 0);
    const todayDemoOrderPaid = todayOrders
      .filter(function (o) { return o.payment_status === "paid" && Boolean(o.is_demo_payment) && o.order_status !== "cancelled"; })
      .reduce(function (s, o) { return s + (Number(o.total_amount) || 0); }, 0);
    const todayPendingOrderAmt = todayOrders
      .filter(function (o) { return (o.payment_status === "pending" || o.payment_status === "awaiting_verification") && !o.is_demo_payment && o.order_status !== "cancelled"; })
      .reduce(function (s, o) { return s + (Number(o.total_amount) || 0); }, 0);
    const awaitingVerifyOrders = allOrders.filter(function (o) { return o.payment_status === "awaiting_verification" && o.order_status !== "cancelled"; });
    const awaitingVerifyPlans = allPlans.filter(function (p) { return p.payment_status === "awaiting_verification" && p.status !== "cancelled"; });
    const tiffinCollectedTotal = allPlans
      .filter(function (p) { return !p.is_demo_payment; })
      .reduce(function (s, p) { return s + (Number(p.amount_collected) || 0); }, 0);
    const activeTiffin = allPlans.filter(function (p) { return p.status === "active" || p.status === "pending"; });
    const pendingPauses = allPlans.filter(function (p) { return p.pause_status === "requested"; });
    const todaySlots = allMenuRows.filter(function (r) { return r.menu_date === today && r.active && (!r.status || r.status === "published"); });

    $("kpi-total-today").textContent = String(todayOrders.length);
    $("kpi-pending").textContent = String(pending.length);
    $("kpi-confirmed").textContent = String(confirmed.length);
    $("kpi-preparing").textContent = String(preparing.length);
    $("kpi-delivered").textContent = String(delivered.length);
    if ($("kpi-cancelled-sub")) $("kpi-cancelled-sub").textContent = "Cancelled: " + cancelled.length;
    $("kpi-revenue").textContent = formatINR(todayCollectedOrderReal);
    if ($("kpi-revenue-sub")) {
      $("kpi-revenue-sub").textContent =
        "Pending: " + formatINR(todayPendingOrderAmt) +
        (todayDemoOrderPaid > 0 ? " · Demo excluded: " + formatINR(todayDemoOrderPaid) : "") +
        (tiffinCollectedTotal > 0 ? " · Tiffin collected: " + formatINR(tiffinCollectedTotal) : "");
    }
    $("kpi-active-tiffin").textContent = String(activeTiffin.length);

    $("nav-badge-orders").textContent = String(pending.length + awaitingVerifyOrders.length);
    $("nav-badge-tiffin").textContent = String(pendingPauses.length + awaitingVerifyPlans.length);
    $("nav-badge-menu").textContent = String(allDishes.filter(function (d) { return !d.is_archived; }).length);
    if ($("nav-badge-inventory")) $("nav-badge-inventory").textContent = String(invRows.length);
    if ($("nav-badge-payments")) $("nav-badge-payments").textContent = String(awaitingVerifyOrders.length + awaitingVerifyPlans.length);
    $("nav-badge-today").textContent = todaySlots.length + "/6";
    $("pause-count-badge").textContent = String(pendingPauses.length);

    // Low-stock & sold-out dish alerts (published rows for selected IST date)
    const dishNameMap = {};
    allDishes.forEach(function (d) { dishNameMap[d.id] = d.name || d.id; });
    const stockAlerts = invRows
      .filter(function (r) {
        if (r.status !== "published") return false;
        const rem = Math.max(0, (Number(r.prepared_qty) || 0) - (Number(r.reserved_qty) || 0));
        return rem <= 2;
      })
      .map(function (r) {
        const rem = Math.max(0, (Number(r.prepared_qty) || 0) - (Number(r.reserved_qty) || 0));
        return { dish_id: r.dish_id, name: dishNameMap[r.dish_id] || r.dish_id, rem: rem };
      });

    // Notifications popover
    const totalAlerts = pending.length + pendingPauses.length + awaitingVerifyOrders.length + awaitingVerifyPlans.length + stockAlerts.length;
    $("notif-dot").hidden = totalAlerts === 0;
    $("notif-count-label").textContent = totalAlerts + " alert" + (totalAlerts === 1 ? "" : "s");
    const notifList = $("notif-list");
    notifList.innerHTML = "";
    if (totalAlerts === 0) {
      notifList.appendChild(el("p", "adm-card__sub", "All caught up! No pending orders, payments, pauses, or low-stock alerts."));
    } else {
      stockAlerts.slice(0, 6).forEach(function (a) {
        const label = a.rem === 0
          ? "Sold Out · " + a.name
          : "Low Stock (" + a.rem + " left) · " + a.name;
        const b = el("button", "adm-popover__item", label);
        b.type = "button";
        b.addEventListener("click", function () {
          $("notif-popover").hidden = true;
          invStockFilter = a.rem === 0 ? "soldout" : "low";
          if ($("inv-stock-filter")) $("inv-stock-filter").value = invStockFilter;
          switchTab("inventory");
          renderInventory();
        });
        notifList.appendChild(b);
      });
      awaitingVerifyOrders.slice(0, 6).forEach(function (o) {
        const b = el("button", "adm-popover__item", "Verify " + payMethodShort(o) + " · " + o.order_code + " (" + (o.upi_reference || "no ref") + ")");
        b.type = "button";
        b.addEventListener("click", function () { $("notif-popover").hidden = true; switchTab("orders"); openOrderDrawer(o); });
        notifList.appendChild(b);
      });
      awaitingVerifyPlans.slice(0, 6).forEach(function (p) {
        const b = el("button", "adm-popover__item", "Verify " + payMethodShort(p) + " · " + p.plan_code + " (" + (p.upi_reference || "no ref") + ")");
        b.type = "button";
        b.addEventListener("click", function () { $("notif-popover").hidden = true; switchTab("tiffin"); openTiffinDrawer(p); });
        notifList.appendChild(b);
      });
      pending.slice(0, 6).forEach(function (o) {
        const b = el("button", "adm-popover__item", "New Order " + o.order_code + " · " + formatINR(o.total_amount));
        b.type = "button";
        b.addEventListener("click", function () { $("notif-popover").hidden = true; switchTab("orders"); openOrderDrawer(o); });
        notifList.appendChild(b);
      });
      pendingPauses.slice(0, 6).forEach(function (p) {
        const b = el("button", "adm-popover__item", "Pause Request · " + (p.plan_code || p.customer_name));
        b.type = "button";
        b.addEventListener("click", function () { $("notif-popover").hidden = true; switchTab("tiffin"); setTiffinView("pauses"); });
        notifList.appendChild(b);
      });
    }

    // 7-day charts (real DB values: verified NON-DEMO paid orders ONLY)
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(addDaysISO(today, -i));
    const ordPts = days.map(function (d) {
      return { label: fmtShortDay(d).split(" ")[0], value: allOrders.filter(function (o) { return isoDateIST(o.created_at) === d; }).length };
    });
    const revPts = days.map(function (d) {
      return { label: fmtShortDay(d).split(" ")[0], value: allOrders.filter(function (o) { return isoDateIST(o.created_at) === d && o.payment_status === "paid" && !o.is_demo_payment && o.order_status !== "cancelled"; }).reduce(function (s, o) { return s + (Number(o.total_amount) || 0); }, 0) };
    });
    $("chart-orders-total").textContent = ordPts.reduce(function (s, p) { return s + p.value; }, 0) + " total";
    $("chart-revenue-total").textContent = formatINR(revPts.reduce(function (s, p) { return s + p.value; }, 0));
    renderBarChart($("chart-orders"), ordPts, "#a85e4c");
    renderAreaChart($("chart-revenue"), revPts, "#3d6b4a");

    // Recent Orders Table
    const recentBody = $("recent-orders-body");
    recentBody.innerHTML = "";
    if (allOrders.length === 0) {
      const tr = el("tr"); const td = el("td"); td.colSpan = 5;
      renderEmpty(td, "No orders yet", "Customer orders placed on order.html or explore.html will appear here.");
      tr.appendChild(td); recentBody.appendChild(tr);
    } else {
      allOrders.slice(0, 6).forEach(function (o) {
        const tr = el("tr");
        tr.appendChild(el("td", "", o.order_code || "—"));
        tr.appendChild(el("td", "", o.customer_name || "Customer"));
        const cnt = (o.order_items || []).reduce(function (s, i) { return s + (Number(i.quantity) || 0); }, 0);
        tr.appendChild(el("td", "", cnt + " item" + (cnt === 1 ? "" : "s")));
        tr.appendChild(el("td", "", formatINR(o.total_amount)));
        const tdS = el("td");
        tdS.appendChild(el("span", "adm-badge " + statusBadgeClass(o.order_status), orderStatusLabel(o.order_status)));
        tr.appendChild(tdS);
        tr.addEventListener("click", function () { openOrderDrawer(o); });
        recentBody.appendChild(tr);
      });
    }

    // Popular Dishes
    const counts = {};
    allOrders.forEach(function (o) {
      if (o.order_status === "cancelled") return;
      (o.order_items || []).forEach(function (it) {
        counts[it.dish_name] = (counts[it.dish_name] || 0) + (Number(it.quantity) || 0);
      });
    });
    const topDishes = Object.keys(counts).map(function (k) { return { name: k, qty: counts[k] }; }).sort(function (a, b) { return b.qty - a.qty; }).slice(0, 5);
    const popEl = $("popular-dishes-list");
    popEl.innerHTML = "";
    if (topDishes.length === 0) renderEmpty(popEl, "No sales data yet", "Popular dishes appear after orders come in.");
    else topDishes.forEach(function (d) {
      const r = el("div", "adm-compact-row");
      r.appendChild(el("strong", "", d.name));
      r.appendChild(el("span", "adm-badge adm-badge--soft", d.qty + " sold"));
      popEl.appendChild(r);
    });

    // Today's Meal Availability
    const availEl = $("today-availability-list");
    availEl.innerHTML = "";
    if (todaySlots.length === 0) renderEmpty(availEl, "No meals published for today", "Open Today's Menu to publish Breakfast, Lunch, or Dinner.");
    else todaySlots.forEach(function (slot) {
      const r = el("div", "adm-compact-row");
      const meta = el("div");
      meta.appendChild(el("strong", "", slot.title));
      meta.appendChild(el("span", "", formatINR(slot.base_price) + (slot.available_portions != null ? " · " + slot.available_portions + " left" : "")));
      r.appendChild(meta);
      r.appendChild(el("span", "adm-badge adm-badge--sage", "Published"));
      availEl.appendChild(r);
    });

    // Upcoming Tiffin Deliveries (active today, not paused/skipped)
    const upEl = $("upcoming-tiffin-list");
    upEl.innerHTML = "";
    const todayDow = new Date(today + "T12:00:00+05:30").getDay();
    const upcoming = activeTiffin.filter(function (p) {
      if (p.start_date > today) return false;
      if (isPausedOnDate(p, today)) return false;
      if (p.plan_type !== "one-day" && Array.isArray(p.weekdays) && !p.weekdays.includes(todayDow)) return false;
      return true;
    });
    if (upcoming.length === 0) renderEmpty(upEl, "No tiffin deliveries due today", "Active subscriptions scheduled for today appear here.");
    else upcoming.slice(0, 6).forEach(function (p) {
      const r = el("div", "adm-compact-row");
      const m = el("div");
      m.appendChild(el("strong", "", (p.customer_name || p.customer_email || "Customer") + " · " + p.plan_code));
      m.appendChild(el("span", "", (p.slots || []).map(function (s) { return s.title || s.slot; }).join(", ") + " · " + (p.delivery_time || "Time TBC")));
      r.appendChild(m);
      r.appendChild(el("span", "adm-badge " + statusBadgeClass(p.status), p.status));
      upEl.appendChild(r);
    });
  }

  /* ------------------------------------------------------------------------
     2. ORDERS KANBAN & DETAIL DRAWER
     ------------------------------------------------------------------------ */
  async function saveOrderUpdate(order, patch) {
    if (patch.order_status) {
      const from = String(order.order_status || "pending");
      const to = String(patch.order_status);
      if (from === to) {
        showToast("Order is already " + orderStatusLabel(to) + ".", true);
        return false;
      }
      const allowed = ORDER_TRANSITIONS[from] || [];
      if (!allowed.includes(to)) {
        showToast("Invalid status transition: " + orderStatusLabel(from) + " → " + orderStatusLabel(to) + ".", true);
        return false;
      }
    }
    const { error } = await client.from("orders").update(patch).eq("id", order.id);
    if (error) { showToast(error.message || "Update failed", true); return false; }
    Object.assign(order, patch);
    renderOverviewAndNotifs();
    renderOrdersKanban();
    showToast((order.order_code || "Order") + " updated to " + orderStatusLabel(order.order_status));
    return true;
  }

  function confirmRejectOrder(order) {
    openConfirm({
      title: "Reject / Cancel " + (order.order_code || "order") + "?",
      message: "This immediately updates the customer's My Orders page to Cancelled.",
      okLabel: "Cancel Order",
      askReason: true,
      onConfirm: async function () {
        const reason = $("confirm-reason-input").value.trim();
        closeConfirm();
        const patch = { order_status: "cancelled" };
        if (hasMigration006 && reason) patch.cancel_reason = reason;
        const ok = await saveOrderUpdate(order, patch);
        if (ok && !$("detail-drawer").hidden) openOrderDrawer(order);
      }
    });
  }

  function buildOrderCard(o, draggable) {
    const mins = Math.floor((Date.now() - new Date(o.created_at).getTime()) / 60000);
    const overdue = ["pending", "confirmed", "preparing"].includes(o.order_status) && mins >= 20;
    const card = el("article", "adm-ocard" + (overdue ? " is-overdue" : ""));
    card.draggable = draggable;
    if (draggable) {
      card.addEventListener("dragstart", function (e) { draggedOrderId = o.id; if (e.dataTransfer) e.dataTransfer.setData("text/plain", o.id); });
      card.addEventListener("dragend", function () { draggedOrderId = null; document.querySelectorAll(".adm-kcol").forEach(function (c) { c.classList.remove("is-drag-over"); }); });
    }
    const top = el("div", "adm-ocard__top");
    top.appendChild(el("span", "", o.order_code || "Order"));
    top.appendChild(el("span", "adm-ocard__time", elapsed(o.created_at)));
    card.appendChild(top);
    card.appendChild(el("div", "adm-ocard__cust", o.customer_name || "Customer"));
    const itemsTxt = (o.order_items || []).map(function (i) { return i.quantity + "× " + i.dish_name; }).join(", ") || "No items";
    card.appendChild(el("div", "adm-ocard__items", itemsTxt));
    card.appendChild(el("div", "adm-card__sub", (o.delivery_address || "").slice(0, 60)));
    const foot = el("div", "adm-ocard__foot");
    foot.appendChild(el("span", "adm-ocard__price", formatINR(o.total_amount)));
    foot.appendChild(el("span", "adm-badge " + statusBadgeClass(o.payment_status), payMethodShort(o) + " · " + payStatusShort(o.payment_status)));
    card.appendChild(foot);
    card.addEventListener("click", function () { openOrderDrawer(o); });
    return card;
  }

  function renderOrdersKanban() {
    const today = getTodayIST();
    const weekAgo = addDaysISO(today, -6);
    const filtered = allOrders.filter(function (o) {
      const oDate = isoDateIST(o.created_at);
      if (orderDateFilter === "today" && oDate !== today) return false;
      if (orderDateFilter === "7d" && oDate < weekAgo) return false;
      if (orderStatusFilter !== "all" && o.order_status !== orderStatusFilter) return false;
      if (orderPaymentFilter !== "all" && o.payment_status !== orderPaymentFilter) return false;
      return matchesQ([o.order_code, o.customer_name, o.customer_email, o.customer_phone, o.delivery_address, (o.order_items || []).map(function (i) { return i.dish_name; }).join(" ")]);
    });

    const board = $("kanban-board");
    board.innerHTML = "";
    KANBAN_COLS.forEach(function (colDef) {
      const items = filtered.filter(function (o) { return o.order_status === colDef.status; });
      const col = el("div", "adm-kcol");
      const head = el("div", "adm-kcol__head");
      head.appendChild(el("span", "adm-kcol__title", colDef.label));
      head.appendChild(el("span", "adm-kcol__count", String(items.length)));
      col.appendChild(head);

      col.addEventListener("dragover", function (e) { e.preventDefault(); col.classList.add("is-drag-over"); });
      col.addEventListener("dragleave", function () { col.classList.remove("is-drag-over"); });
      col.addEventListener("drop", function (e) {
        e.preventDefault(); col.classList.remove("is-drag-over");
        const id = draggedOrderId || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
        const ord = allOrders.find(function (x) { return x.id === id; });
        if (ord && ord.order_status !== colDef.status) saveOrderUpdate(ord, { order_status: colDef.status });
      });

      if (items.length === 0) col.appendChild(el("div", "adm-empty", "No orders here."));
      else items.forEach(function (o) { col.appendChild(buildOrderCard(o, true)); });
      board.appendChild(col);
    });

    const cancelled = filtered.filter(function (o) { return o.order_status === "cancelled"; });
    $("toggle-cancelled-btn").textContent = (showCancelled ? "Hide" : "Show") + " Cancelled (" + cancelled.length + ")";
    $("cancelled-section").hidden = !showCancelled;
    const cg = $("cancelled-grid"); cg.innerHTML = "";
    if (showCancelled) {
      if (cancelled.length === 0) renderEmpty(cg, "No cancelled orders", "Rejected or cancelled orders appear here.");
      else cancelled.forEach(function (o) { cg.appendChild(buildOrderCard(o, false)); });
    }
  }

  function openOrderDrawer(o) {
    $("drawer-title").textContent = (o.order_code || "Order") + " — " + (o.customer_name || "Customer");
    $("drawer-sub").textContent = "Placed " + fmtDateTimeIST(o.created_at) + " (" + elapsed(o.created_at) + ")";
    const body = $("drawer-body"); body.innerHTML = "";

    const cust = el("div", "adm-card");
    cust.appendChild(el("p", "adm-label", "Customer & Delivery"));
    cust.appendChild(el("p", "adm-card__sub", (o.customer_email || "") + " · " + (o.customer_phone || "")));
    cust.appendChild(el("p", "adm-card__sub", o.delivery_address || ""));
    if (o.notes) cust.appendChild(el("p", "adm-card__sub", "Notes: " + o.notes));
    if (o.cancel_reason) cust.appendChild(el("p", "adm-error", "Cancel reason: " + o.cancel_reason));
    body.appendChild(cust);

    const itemsBox = el("div", "adm-card");
    itemsBox.appendChild(el("p", "adm-label", "Order Items"));
    const ul = el("ul", "adm-list-bullets");
    (o.order_items || []).forEach(function (it) {
      ul.appendChild(el("li", "", it.quantity + "× " + it.dish_name + " — " + formatINR(it.line_total_price)));
    });
    itemsBox.appendChild(ul);
    itemsBox.appendChild(el("p", "adm-card__sub", "Subtotal " + formatINR(o.subtotal) + " · Delivery " + formatINR(o.delivery_fee) + (o.tip_amount ? " · Tip " + formatINR(o.tip_amount) : "") + " · Total " + formatINR(o.total_amount)));
    const billBtnRow = el("div", "adm-btn-row");
    billBtnRow.style.marginTop = "0.7rem";
    const viewBillB = el("button", "adm-btn adm-btn--primary adm-btn--sm", "View Bill");
    viewBillB.type = "button";
    viewBillB.addEventListener("click", function () {
      if (typeof MomsMagicBill !== "undefined") MomsMagicBill.openOrderBill(o);
      else showToast("Bill module not loaded.", true);
    });
    const dlBillB = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Download PDF");
    dlBillB.type = "button";
    dlBillB.addEventListener("click", function () {
      if (typeof MomsMagicBill !== "undefined") MomsMagicBill.downloadOrderPdf(o).catch(function (e) { showToast(e.message || "PDF failed", true); });
    });
    const prBillB = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Print Bill");
    prBillB.type = "button";
    prBillB.addEventListener("click", function () {
      if (typeof MomsMagicBill !== "undefined") MomsMagicBill.printOrderBill(o);
    });
    billBtnRow.appendChild(viewBillB);
    billBtnRow.appendChild(dlBillB);
    billBtnRow.appendChild(prBillB);
    itemsBox.appendChild(billBtnRow);
    body.appendChild(itemsBox);

    const actBox = el("div", "adm-card");
    actBox.appendChild(el("p", "adm-label", "Quick Actions"));
    const btns = el("div", "adm-btn-row");
    const allowedNext = ORDER_TRANSITIONS[o.order_status] || [];
    [
      ["confirmed", "Accept / Confirm", "adm-btn--primary"],
      ["preparing", "Start Preparing", "adm-btn--outline"],
      ["out_for_delivery", "Out for Delivery", "adm-btn--outline"],
      ["delivered", "Mark Delivered", "adm-btn--sage"]
    ].forEach(function (pair) {
      if (!allowedNext.includes(pair[0])) return;
      const b = el("button", "adm-btn adm-btn--sm " + pair[2], pair[1]);
      b.type = "button";
      b.addEventListener("click", async function () {
        const ok = await saveOrderUpdate(o, { order_status: pair[0] });
        if (ok) openOrderDrawer(o);
      });
      btns.appendChild(b);
    });
    if (o.order_status !== "cancelled" && o.order_status !== "delivered") {
      const rej = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Reject / Cancel");
      rej.type = "button";
      rej.addEventListener("click", function () { confirmRejectOrder(o); });
      btns.appendChild(rej);
    }
    actBox.appendChild(btns);

    const payBox = el("div", "adm-card");
    payBox.appendChild(el("p", "adm-label", "Payment Verification (" + payMethodShort(o) + ")"));
    payBox.appendChild(el("span", "adm-badge " + statusBadgeClass(o.payment_status), payMethodShort(o) + " · " + payStatusShort(o.payment_status)));
    if (o.is_demo_payment) {
      payBox.appendChild(el("p", "adm-card__sub", "DEMO PAYMENT — Excluded from real revenue totals. No real money transferred."));
    }
    if (o.upi_reference) {
      payBox.appendChild(el("p", "adm-card__sub", "UPI Reference: " + o.upi_reference));
    }
    if (o.payment_verified_at) {
      payBox.appendChild(el("p", "adm-card__sub", "Last verified: " + fmtDateTimeIST(o.payment_verified_at)));
    }
    if (o.payment_verification_note) {
      payBox.appendChild(el("p", "adm-card__sub", "Note: " + o.payment_verification_note));
    }

    const payBtns = el("div", "adm-btn-row");
    payBtns.style.marginTop = "0.7rem";
    const runVerifyOrder = async function (nextStatus, note, refundConfirmed) {
      const { data, error } = await client.rpc("verify_order_payment", {
        p_order_id: o.id,
        p_status: nextStatus,
        p_note: note || null,
        p_refund_confirmed: Boolean(refundConfirmed)
      });
      if (error) {
        const msg = /PGRST202|could not find the function/i.test(error.message || "")
          ? "Apply migration 012 to enable payment verification RPCs."
          : (error.message || "Payment update failed.");
        showToast(msg, true);
        return false;
      }
      Object.assign(o, data);
      renderOverviewAndNotifs();
      renderOrdersKanban();
      openOrderDrawer(o);
      showToast((o.order_code || "Order") + " payment marked " + payStatusShort(nextStatus));
      return true;
    };

    if (o.order_status !== "cancelled" && ["pending", "awaiting_verification", "rejected"].includes(o.payment_status)) {
      const verBtn = el("button", "adm-btn adm-btn--sage adm-btn--sm", o.is_demo_payment ? "Verify Demo Paid" : "Verify Paid");
      verBtn.type = "button";
      verBtn.addEventListener("click", function () { runVerifyOrder("paid", o.is_demo_payment ? "Verified demo payment" : "Verified by admin", false); });
      payBtns.appendChild(verBtn);
    }
    if (o.payment_method === "upi" && ["pending", "awaiting_verification"].includes(o.payment_status)) {
      const rejPayBtn = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Reject Payment");
      rejPayBtn.type = "button";
      rejPayBtn.addEventListener("click", function () {
        openConfirm({
          title: "Reject payment for " + (o.order_code || "order") + "?",
          message: "Customer will see your note and can resubmit a corrected UPI reference.",
          okLabel: "Reject Payment",
          askReason: true,
          reasonLabel: "Rejection Reason (required)",
          onConfirm: async function () {
            const note = $("confirm-reason-input").value.trim();
            if (note.length < 3) { showToast("Please enter a brief rejection reason.", true); return; }
            closeConfirm();
            await runVerifyOrder("rejected", note, false);
          }
        });
      });
      payBtns.appendChild(rejPayBtn);
    }
    if (o.payment_status === "paid") {
      const refBtn = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Mark Refunded");
      refBtn.type = "button";
      refBtn.addEventListener("click", function () {
        openConfirm({
          title: "Confirm Refund for " + (o.order_code || "order") + "?",
          message: "Only mark as refunded after an actual refund has been sent.",
          okLabel: "Confirm Refund",
          askReason: true,
          reasonLabel: "Refund Reference / Note (required)",
          askRefundConfirm: true,
          onConfirm: async function () {
            const note = $("confirm-reason-input").value.trim();
            const confirmed = Boolean($("confirm-refund-chk") && $("confirm-refund-chk").checked);
            if (!confirmed || note.length < 3) {
              showToast("Check the confirmation box and enter the refund reference/note.", true);
              return;
            }
            closeConfirm();
            await runVerifyOrder("refunded", note, true);
          }
        });
      });
      payBtns.appendChild(refBtn);
    }
    payBox.appendChild(payBtns);
    body.appendChild(actBox);
    body.appendChild(payBox);

    $("drawer-backdrop").hidden = false;
    $("detail-drawer").hidden = false;
  }

  /* ------------------------------------------------------------------------
     3. TIFFIN SUBSCRIPTIONS & DETAIL DRAWER
     ------------------------------------------------------------------------ */
  function renderTiffin() {
    const filtered = allPlans.filter(function (p) {
      if (tiffinStatusFilter !== "all" && p.status !== tiffinStatusFilter) return false;
      return matchesQ([p.plan_code, p.customer_name, p.customer_email, p.delivery_address]);
    });

    const tb = $("tiffin-table-body"); tb.innerHTML = "";
    const mc = $("tiffin-mobile-cards"); mc.innerHTML = "";

    if (filtered.length === 0) {
      const tr = el("tr"); const td = el("td"); td.colSpan = 6;
      renderEmpty(td, "No tiffin subscriptions match", "Subscriptions appear here when customers book Daily Tiffin.");
      tr.appendChild(td); tb.appendChild(tr);
      renderEmpty(mc, "No tiffin subscriptions match", "Try switching status filters.");
    } else {
      filtered.forEach(function (p) {
        const slots = (p.slots || []).map(function (s) { return s.title || s.slot; }).join(", ");
        const days = Array.isArray(p.weekdays) ? DAY_ORDER.filter(function (d) { return p.weekdays.includes(d); }).map(function (d) { return DAY_NAMES[d]; }).join(", ") : "—";
        const tr = el("tr");
        const c1 = el("td"); c1.appendChild(el("strong", "", p.customer_name || "Customer")); c1.appendChild(el("div", "adm-card__sub", (p.plan_code || "")));
        const c2 = el("td"); c2.appendChild(el("strong", "", p.plan_type || "")); c2.appendChild(el("div", "adm-card__sub", slots));
        const c3 = el("td"); c3.appendChild(el("div", "", fmtDate(p.start_date))); c3.appendChild(el("div", "adm-card__sub", days + " (" + p.scheduled_days + "d)"));
        const c4 = el("td"); c4.appendChild(el("div", "", p.delivery_time || "TBC")); c4.appendChild(el("div", "adm-card__sub", (p.delivery_address || "").slice(0, 40)));
        const c5 = el("td"); c5.appendChild(el("strong", "", formatINR(p.total_price))); c5.appendChild(el("div", "adm-card__sub", payMethodShort(p) + " · " + payStatusShort(p.payment_status)));
        const c6 = el("td"); c6.appendChild(el("span", "adm-badge " + statusBadgeClass(p.status), p.status));
        tr.appendChild(c1); tr.appendChild(c2); tr.appendChild(c3); tr.appendChild(c4); tr.appendChild(c5); tr.appendChild(c6);
        tr.addEventListener("click", function () { openTiffinDrawer(p); });
        tb.appendChild(tr);

        const card = el("article", "adm-card");
        card.appendChild(el("strong", "", (p.plan_code || "") + " — " + (p.customer_name || "Customer")));
        card.appendChild(el("p", "adm-card__sub", p.plan_type + " · " + slots + " · " + formatINR(p.total_price)));
        card.appendChild(el("p", "adm-card__sub", "Starts " + fmtDate(p.start_date) + " · " + days));
        const b = el("button", "adm-btn adm-btn--outline adm-btn--sm", "View Details");
        b.type = "button"; b.style.marginTop = "0.6rem";
        b.addEventListener("click", function () { openTiffinDrawer(p); });
        card.appendChild(b); mc.appendChild(card);
      });
    }

    const pg = $("tiffin-pauses-grid"); pg.innerHTML = "";
    const pauses = allPlans.filter(function (p) { return p.pause_from && p.pause_to; });
    if (pauses.length === 0) renderEmpty(pg, "No pause or skip requests", "Requests submitted before 9:00 PM IST the day before appear here.");
    else pauses.forEach(function (p) {
      const card = el("article", "adm-card");
      const h = el("div", "adm-card__head");
      const l = el("div");
      l.appendChild(el("h3", "adm-card__title", p.customer_name || p.customer_email || "Customer"));
      l.appendChild(el("p", "adm-card__sub", (p.plan_code || "") + " · " + fmtDate(p.pause_from) + " → " + fmtDate(p.pause_to)));
      h.appendChild(l); h.appendChild(el("span", "adm-badge " + statusBadgeClass(p.pause_status), p.pause_status));
      card.appendChild(h);
      card.appendChild(el("p", "adm-card__sub", "Cutoff rule: Request must be made before 9:00 PM IST the day before delivery."));
      if (p.pause_status === "requested") {
        const br = el("div", "adm-btn-row"); br.style.marginTop = "0.75rem";
        const ap = el("button", "adm-btn adm-btn--sage adm-btn--sm", "Approve"); ap.type = "button";
        const dn = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Decline"); dn.type = "button";
        ap.addEventListener("click", function () { decidePause(p, "approved"); });
        dn.addEventListener("click", function () { decidePause(p, "rejected"); });
        br.appendChild(ap); br.appendChild(dn); card.appendChild(br);
      }
      pg.appendChild(card);
    });
  }

  async function decidePause(p, decision) {
    if (decision === "approved") {
      // Use server-side RPC from migration 008 so skipped service days extend end date atomically once
      const { data, error } = await client.rpc("approve_tiffin_pause", { p_subscription_id: p.id });
      if (error) {
        const msg = /PGRST202|could not find the function/i.test(error.message || "")
          ? "Apply migration 008 to enable atomic pause approval and end-date extension."
          : (error.message || "Could not approve pause request.");
        showToast(msg, true);
        return;
      }
      p.pause_status = (data && data.pause_status) || "approved";
      if (data && data.extended_days != null) p.extended_days = data.extended_days;
      if (data && data.extended_end_date) p.extended_end_date = data.extended_end_date;
      renderOverviewAndNotifs(); renderTiffin();
      showToast(
        "Pause approved" +
        (data && data.skipped_service_days != null
          ? " — extended by " + data.skipped_service_days + " day(s) to " + fmtDate(data.extended_end_date)
          : "")
      );
      return;
    }

    const { error } = await client
      .from("tiffin_subscriptions")
      .update({ pause_status: "rejected" })
      .eq("id", p.id)
      .eq("pause_status", "requested");
    if (error) { showToast(error.message || "Update failed", true); return; }
    p.pause_status = "rejected";
    renderOverviewAndNotifs(); renderTiffin();
    showToast("Pause request declined");
  }

  function openTiffinDrawer(p) {
    $("drawer-title").textContent = (p.plan_code || "Plan") + " — " + (p.customer_name || "Customer");
    $("drawer-sub").textContent = (p.customer_email || "") + " · " + (p.plan_type || "");
    const body = $("drawer-body"); body.innerHTML = "";

    const info = el("div", "adm-card");
    const infoHead = el("div", "adm-card__head");
    infoHead.appendChild(el("p", "adm-label", "Schedule & Delivery"));
    infoHead.appendChild(el("span", "adm-badge " + statusBadgeClass(p.status), String(p.status || "pending").charAt(0).toUpperCase() + String(p.status || "pending").slice(1)));
    info.appendChild(infoHead);
    info.appendChild(el("p", "adm-card__sub", "Start: " + fmtDate(p.start_date) + " · " + p.scheduled_days + " scheduled day(s)"));
    if (p.extended_days > 0 || p.extended_end_date) {
      info.appendChild(el("p", "adm-card__sub", "Pause extension: +" + (p.extended_days || 0) + " service day(s)" + (p.extended_end_date ? " (ends " + fmtDate(p.extended_end_date) + ")" : "") + " — no extra charge"));
    }
    info.appendChild(el("p", "adm-card__sub", "Time: " + (p.delivery_time || "TBC") + " · Address: " + (p.delivery_address || "")));
    body.appendChild(info);

    const meals = el("div", "adm-card");
    meals.appendChild(el("p", "adm-label", "Customised Meal Slots"));
    const ul = el("ul", "adm-list-bullets");
    (p.slots || []).forEach(function (s) {
      ul.appendChild(el("li", "", (s.title || s.slot) + " (" + s.roti_count + " " + s.roti_type + ", " + s.spice_level + (s.salad ? ", salad" : "") + (s.achar_id && s.achar_id !== "none" ? ", " + s.achar_id + " achar" : "") + ") — " + formatINR(s.slot_total)));
    });
    meals.appendChild(ul);
    meals.appendChild(el("p", "adm-card__sub", "Agreed per day: " + formatINR(p.per_day_price) + " · Plan total: " + formatINR(p.total_price) + " (" + payMethodShort(p) + " · " + payStatusShort(p.payment_status) + ")"));
    if (p.upi_reference) {
      meals.appendChild(el("p", "adm-card__sub", "UPI Reference: " + p.upi_reference));
    }
    if (p.is_demo_payment) {
      meals.appendChild(el("p", "adm-card__sub", "DEMO PAYMENT — Excluded from real revenue totals."));
    }
    if (p.payment_verification_note) {
      meals.appendChild(el("p", "adm-card__sub", "Verification note: " + p.payment_verification_note));
    }
    const tPayBtns = el("div", "adm-btn-row");
    tPayBtns.style.marginTop = "0.6rem";
    const runVerifyTiffin = async function (nextStatus, note, refundConfirmed) {
      const { data, error } = await client.rpc("verify_tiffin_payment", {
        p_subscription_id: p.id,
        p_status: nextStatus,
        p_note: note || null,
        p_refund_confirmed: Boolean(refundConfirmed)
      });
      if (error) {
        const msg = /PGRST202|could not find the function/i.test(error.message || "")
          ? "Apply migration 012 to enable payment verification RPCs."
          : (error.message || "Payment update failed.");
        showToast(msg, true);
        return false;
      }
      Object.assign(p, data);
      renderOverviewAndNotifs();
      renderTiffin();
      openTiffinDrawer(p);
      showToast((p.plan_code || "Plan") + " payment marked " + payStatusShort(nextStatus));
      return true;
    };
    if (p.status !== "cancelled" && ["pending", "awaiting_verification", "rejected"].includes(p.payment_status)) {
      const tvb = el("button", "adm-btn adm-btn--sage adm-btn--sm", p.is_demo_payment ? "Verify Demo Paid" : "Verify Paid");
      tvb.type = "button";
      tvb.addEventListener("click", function () { runVerifyTiffin("paid", p.is_demo_payment ? "Verified demo payment" : "Verified by admin", false); });
      tPayBtns.appendChild(tvb);
    }
    if (p.payment_method === "upi" && ["pending", "awaiting_verification"].includes(p.payment_status)) {
      const trb = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Reject Payment");
      trb.type = "button";
      trb.addEventListener("click", function () {
        openConfirm({
          title: "Reject payment for " + (p.plan_code || "plan") + "?",
          message: "Customer will see your note and can resubmit a corrected UPI reference.",
          okLabel: "Reject Payment",
          askReason: true,
          reasonLabel: "Rejection Reason (required)",
          onConfirm: async function () {
            const note = $("confirm-reason-input").value.trim();
            if (note.length < 3) { showToast("Please enter a brief rejection reason.", true); return; }
            closeConfirm();
            await runVerifyTiffin("rejected", note, false);
          }
        });
      });
      tPayBtns.appendChild(trb);
    }
    if (p.payment_status === "paid") {
      const tref = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Mark Refunded");
      tref.type = "button";
      tref.addEventListener("click", function () {
        openConfirm({
          title: "Confirm Refund for " + (p.plan_code || "plan") + "?",
          message: "Only mark as refunded after an actual refund has been sent.",
          okLabel: "Confirm Refund",
          askReason: true,
          reasonLabel: "Refund Reference / Note (required)",
          askRefundConfirm: true,
          onConfirm: async function () {
            const note = $("confirm-reason-input").value.trim();
            const confirmed = Boolean($("confirm-refund-chk") && $("confirm-refund-chk").checked);
            if (!confirmed || note.length < 3) { showToast("Check the confirmation box and enter the refund reference/note.", true); return; }
            closeConfirm();
            await runVerifyTiffin("refunded", note, true);
          }
        });
      });
      tPayBtns.appendChild(tref);
    }
    if (tPayBtns.children.length > 0) meals.appendChild(tPayBtns);
    const tBillRow = el("div", "adm-btn-row");
    tBillRow.style.marginTop = "0.65rem";
    const tViewBill = el("button", "adm-btn adm-btn--primary adm-btn--sm", "View Bill");
    tViewBill.type = "button";
    tViewBill.addEventListener("click", function () {
      if (typeof MomsMagicBill !== "undefined") MomsMagicBill.openTiffinBill(p);
    });
    const tDlBill = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Download PDF");
    tDlBill.type = "button";
    tDlBill.addEventListener("click", function () {
      if (typeof MomsMagicBill !== "undefined") MomsMagicBill.downloadTiffinPdf(p).catch(function (e) { showToast(e.message || "PDF failed", true); });
    });
    const tPrBill = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Print Bill");
    tPrBill.type = "button";
    tPrBill.addEventListener("click", function () {
      if (typeof MomsMagicBill !== "undefined") MomsMagicBill.printTiffinBill(p);
    });
    tBillRow.appendChild(tViewBill);
    tBillRow.appendChild(tDlBill);
    tBillRow.appendChild(tPrBill);
    meals.appendChild(tBillRow);
    body.appendChild(meals);

    // COD Delivery Progress & Settlement (uses migration 008 server-side RPC)
    const isSettled = Boolean(p.settled_at) || p.status === "cancelled" || p.status === "completed";
    const codCard = el("div", "adm-card");
    codCard.appendChild(el("p", "adm-label", "COD Delivery & Settlement"));
    const deliveredNow = Number(p.delivered_days) || 0;
    const collectedNow = Number(p.amount_collected) || 0;
    const liveExpected = (Number(p.per_day_price) || 0) * deliveredNow;
    const settlementVal = p.settlement_amount != null ? Number(p.settlement_amount) : liveExpected;
    const balanceVal = p.balance_due != null ? Number(p.balance_due) : (settlementVal - collectedNow);
    const balLabel = balanceVal < 0
      ? "Credit / refund owed: " + formatINR(Math.abs(balanceVal))
      : balanceVal > 0
        ? "Balance due: " + formatINR(balanceVal)
        : "Settled (₹0 balance)";
    codCard.appendChild(el("p", "adm-card__sub",
      "Delivered: " + deliveredNow + " / " + (p.scheduled_days || 1) + " day(s) · Collected: " + formatINR(collectedNow) +
      " · " + (p.settlement_amount != null ? "Final settlement: " : "Accrued to date: ") + formatINR(settlementVal)
    ));
    const balBadge = el("span", "adm-badge " + (balanceVal < 0 ? "adm-badge--blue" : balanceVal > 0 ? "adm-badge--amber" : "adm-badge--sage"), balLabel);
    codCard.appendChild(balBadge);

    if (!isSettled) {
      const codGrid = el("div", "adm-form-grid"); codGrid.style.marginTop = "0.75rem";
      const dWrap = el("div"); dWrap.appendChild(el("label", "adm-label", "Delivered Days"));
      const dIn = Object.assign(el("input", "adm-input"), { type: "number", min: "0", max: String(p.scheduled_days || 1), value: String(deliveredNow) });
      dWrap.appendChild(dIn);
      const cWrap = el("div"); cWrap.appendChild(el("label", "adm-label", "Collected COD (₹)"));
      const cIn = Object.assign(el("input", "adm-input"), { type: "number", min: "0", value: String(collectedNow) });
      cWrap.appendChild(cIn);
      codGrid.appendChild(dWrap); codGrid.appendChild(cWrap);
      codCard.appendChild(codGrid);

      const codSave = el("button", "adm-btn adm-btn--sage adm-btn--sm", "Save Progress & COD");
      codSave.type = "button"; codSave.style.marginTop = "0.7rem";
      codSave.addEventListener("click", async function () {
        const dVal = Math.round(Number(dIn.value));
        const cVal = Math.round(Number(cIn.value));
        if (isNaN(dVal) || dVal < 0 || dVal > (Number(p.scheduled_days) || 1)) {
          showToast("Delivered days must be between 0 and " + (p.scheduled_days || 1) + ".", true); return;
        }
        if (isNaN(cVal) || cVal < 0) {
          showToast("Collected amount must be 0 or more.", true); return;
        }
        codSave.disabled = true; codSave.textContent = "Saving...";
        const { data, error } = await client.rpc("record_tiffin_delivery_progress", {
          p_subscription_id: p.id,
          p_delivered_days: dVal,
          p_amount_collected: cVal
        });
        codSave.disabled = false; codSave.textContent = "Save Progress & COD";
        if (error) {
          const msg = /PGRST202|could not find the function/i.test(error.message || "")
            ? "Apply migration 008 to enable delivery progress & COD tracking."
            : (error.message || "Could not save progress.");
          showToast(msg, true); return;
        }
        p.delivered_days = data.delivered_days;
        p.amount_collected = data.amount_collected;
        renderTiffin();
        openTiffinDrawer(p);
        showToast("COD progress saved");
      });
      codCard.appendChild(codSave);
    } else {
      codCard.appendChild(el("p", "adm-card__sub", "Locked — plan is " + p.status + (p.settled_at ? " and settled." : ".")));
    }
    body.appendChild(codCard);

    if (p.pause_status === "requested") {
      const pCard = el("div", "adm-card");
      pCard.appendChild(el("p", "adm-label", "Pending Pause Request"));
      pCard.appendChild(el("p", "adm-card__sub", fmtDate(p.pause_from) + " → " + fmtDate(p.pause_to) + " (approved skipped days extend end date at ₹0 extra)"));
      const pRow = el("div", "adm-btn-row"); pRow.style.marginTop = "0.6rem";
      const pAp = el("button", "adm-btn adm-btn--sage adm-btn--sm", "Approve Pause"); pAp.type = "button";
      const pDn = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Decline"); pDn.type = "button";
      pAp.addEventListener("click", async function () { await decidePause(p, "approved"); openTiffinDrawer(p); });
      pDn.addEventListener("click", async function () { await decidePause(p, "rejected"); openTiffinDrawer(p); });
      pRow.appendChild(pAp); pRow.appendChild(pDn); pCard.appendChild(pRow);
      body.appendChild(pCard);
    }

    const ctrl = el("div", "adm-card");
    ctrl.appendChild(el("label", "adm-label", "Update Subscription Status"));
    const sel = el("select", "adm-select");
    sel.disabled = isSettled;
    ["pending", "active", "paused", "completed", "cancelled"].forEach(function (st) {
      const o = new Option(st === "completed" ? "Expired / Completed" : st.charAt(0).toUpperCase() + st.slice(1), st);
      if (p.status === st) o.selected = true;
      sel.appendChild(o);
    });
    ctrl.appendChild(sel);
    const saveB = el("button", "adm-btn adm-btn--primary adm-btn--sm", "Save Status");
    saveB.type = "button"; saveB.style.marginTop = "0.7rem"; saveB.disabled = isSettled;
    saveB.addEventListener("click", async function () {
      if (isSettled) return;
      if (sel.value === p.status) { showToast("Status is already " + p.status + ".", true); return; }
      const { error } = await client.from("tiffin_subscriptions").update({ status: sel.value }).eq("id", p.id);
      if (error) { showToast(error.message || "Update failed", true); return; }
      p.status = sel.value; renderOverviewAndNotifs(); renderTiffin();
      openTiffinDrawer(p);
      showToast("Plan status updated");
    });
    ctrl.appendChild(saveB);
    body.appendChild(ctrl);

    $("drawer-backdrop").hidden = false;
    $("detail-drawer").hidden = false;
  }

  /* ------------------------------------------------------------------------
     4. MENU MANAGEMENT (LARGE FOOD CARDS + REAL PHOTO UPLOAD)
     ------------------------------------------------------------------------ */
  function renderMenuGrid() {
    const filtered = allDishes.filter(function (d) {
      if (!showArchivedDishes && d.is_archived) return false;
      if (menuCatFilter !== "all") {
        const cats = Array.isArray(d.categories) ? d.categories : [];
        if (!cats.includes(menuCatFilter)) return false;
      }
      return matchesQ([d.name, d.description, d.cuisine, d.meal_type, d.id, d.serving_size, d.prep_time]);
    });
    $("menu-count-note").textContent = filtered.length + " dish" + (filtered.length === 1 ? "" : "es") +
      (showArchivedDishes ? " (including archived)" : "");
    const grid = $("menu-grid"); grid.innerHTML = "";
    if (filtered.length === 0) {
      renderEmpty(grid, "No dishes found", "Switch categories or click + Add New Dish.");
      return;
    }
    filtered.forEach(function (d) {
      const card = el("article", "adm-food-card");
      const media = el("div", "adm-food-card__media");
      const url = getDishPhotoUrl(d);
      if (url) media.appendChild(buildImgOrFallback(url, d.name));
      else media.appendChild(el("span", "adm-food-card__letter", (d.name || "M").charAt(0).toUpperCase()));
      const avText = d.is_archived ? "Archived" : (d.available ? "Active" : "Inactive");
      const avCls = d.is_archived ? "adm-badge--amber" : (d.available ? "adm-badge--sage" : "adm-badge--danger");
      const av = el("span", "adm-badge adm-food-card__avail " + avCls, avText);
      const dt = el("span", "adm-badge adm-food-card__diet " + (d.diet_type === "veg" ? "adm-badge--sage" : "adm-badge--danger"), d.diet_type === "veg" ? "Veg" : "Non-Veg");
      media.appendChild(av); media.appendChild(dt);
      card.appendChild(media);

      const body = el("div", "adm-food-card__body");
      const top = el("div", "adm-food-card__top");
      top.appendChild(el("h3", "adm-food-card__name", d.name));
      top.appendChild(el("span", "adm-food-card__price", formatINR(d.price)));
      body.appendChild(top);
      body.appendChild(el("p", "adm-food-card__desc", d.description || (d.cuisine + " · " + d.meal_type)));
      const meta = el("div", "adm-btn-row");
      meta.appendChild(el("span", "adm-badge", (d.categories || []).join(", ") || "lunch"));
      if (d.prep_time) meta.appendChild(el("span", "adm-badge", d.prep_time));
      if (d.serving_size) meta.appendChild(el("span", "adm-badge", d.serving_size));
      if (d.allow_customisation === false) meta.appendChild(el("span", "adm-badge", "No add-ons"));
      body.appendChild(meta);

      const foot = el("div", "adm-food-card__foot");
      const tog = el("button", "adm-btn adm-btn--outline adm-btn--sm", d.available ? "Deactivate" : "Activate");
      tog.type = "button";
      tog.disabled = Boolean(d.is_archived);
      tog.addEventListener("click", async function () {
        const next = !d.available;
        const { error } = await client.from("dishes").update({ available: next }).eq("id", d.id);
        if (error) { showToast(error.message || "Update failed", true); return; }
        d.available = next; renderMenuGrid();
        showToast(d.name + (next ? " activated" : " deactivated"));
      });
      const rBtns = el("div", "adm-btn-row");
      const dupB = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Duplicate"); dupB.type = "button";
      dupB.addEventListener("click", function () { openDishModal(d, true); });
      const editB = el("button", "adm-btn adm-btn--primary adm-btn--sm", "Edit"); editB.type = "button";
      editB.addEventListener("click", function () { openDishModal(d, false); });
      const archB = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", d.is_archived ? "Restore" : "Archive"); archB.type = "button";
      archB.addEventListener("click", function () {
        if (!hasMigration013) {
          showToast("Apply migration 013 to enable safe dish archiving.", true);
          return;
        }
        const nextArch = !d.is_archived;
        openConfirm({
          title: (nextArch ? "Archive " : "Restore ") + d.name + "?",
          message: nextArch
            ? "Archiving hides this dish from customers and new daily menus while keeping all historical orders intact."
            : "Restoring makes this dish visible in the catalogue again.",
          okLabel: nextArch ? "Archive Dish" : "Restore Dish",
          onConfirm: async function () {
            closeConfirm();
            const patch = nextArch ? { is_archived: true, available: false } : { is_archived: false };
            const { error } = await client.from("dishes").update(patch).eq("id", d.id);
            if (error) { showToast(error.message || "Action failed", true); return; }
            Object.assign(d, patch);
            renderOverviewAndNotifs(); renderMenuGrid(); renderInventory();
            showToast(d.name + (nextArch ? " archived safely" : " restored"));
          }
        });
      });
      rBtns.appendChild(dupB); rBtns.appendChild(editB); rBtns.appendChild(archB);
      foot.appendChild(tog); foot.appendChild(rBtns);
      body.appendChild(foot); card.appendChild(body); grid.appendChild(card);
    });
  }

  function openDishModal(existing, asDuplicate) {
    const isDup = Boolean(existing && asDuplicate);
    const isEdit = Boolean(existing && !asDuplicate);
    $("dish-modal-title").textContent = isDup ? "Duplicate Dish" : (isEdit ? "Edit Dish" : "Add New Dish");
    const body = $("dish-modal-body"); body.innerHTML = "";
    const form = document.createElement("form"); form.setAttribute("novalidate", "");
    const uploader = createImageUploader(existing ? getDishPhotoUrl(existing) : "");

    const g = el("div", "adm-form-grid");
    function field(lbl, node, full) {
      const w = el("div", full ? "adm-span-full" : "");
      w.appendChild(el("label", "adm-label", lbl)); w.appendChild(node); g.appendChild(w); return node;
    }
    const nameIn = field("Dish Name *", Object.assign(el("input", "adm-input"), { type: "text", value: existing ? (isDup ? existing.name + " (Copy)" : existing.name) : "" }));
    const priceIn = field("Selling Price (₹) *", Object.assign(el("input", "adm-input"), { type: "number", min: "0", value: existing ? String(existing.price) : "100" }));
    const dietSel = field("Food Type", el("select", "adm-select"));
    [["veg", "Pure Veg"], ["nonveg", "Non-Veg"]].forEach(function (p) { const o = new Option(p[1], p[0]); if ((existing ? existing.diet_type : "veg") === p[0]) o.selected = true; dietSel.appendChild(o); });
    const cuisineSel = field("Cuisine", el("select", "adm-select"));
    CUISINES.forEach(function (c) { const o = new Option(c, c); if ((existing ? existing.cuisine : CUISINES[0]) === c) o.selected = true; cuisineSel.appendChild(o); });
    const mealTypeSel = field("Meal Type", el("select", "adm-select"));
    MEAL_TYPES.forEach(function (m) { const o = new Option(m, m); if ((existing ? existing.meal_type : MEAL_TYPES[0]) === m) o.selected = true; mealTypeSel.appendChild(o); });
    const deliveryIn = field("Delivery Time", Object.assign(el("input", "adm-input"), { type: "text", placeholder: "e.g. Within 30 min", value: existing ? (existing.delivery_time || "Within 1 hour") : "Within 1 hour" }));
    const prepIn = field("Preparation Time", Object.assign(el("input", "adm-input"), { type: "text", placeholder: "e.g. 25 mins", value: existing ? (existing.prep_time || "") : "" }));
    const serveIn = field("Serving Size", Object.assign(el("input", "adm-input"), { type: "text", placeholder: "e.g. 12 momos per plate", value: existing ? (existing.serving_size || "") : "" }));
    const descIn = field("Description", Object.assign(el("textarea", "adm-textarea"), { value: existing ? (existing.description || "") : "" }), true);
    field("Product Photograph (Camera / Upload)", uploader.el, true);

    const catWrap = el("div", "adm-span-full");
    catWrap.appendChild(el("span", "adm-label", "Categories"));
    const catRow = el("div", "adm-btn-row");
    const chosenExisting = existing && Array.isArray(existing.categories) ? existing.categories : ["lunch"];
    const catChecks = DISH_CATEGORIES.map(function (c) {
      const lbl = el("label", "adm-check");
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.value = c.id; cb.checked = chosenExisting.includes(c.id);
      lbl.appendChild(cb); lbl.appendChild(el("span", "", c.label)); catRow.appendChild(lbl); return cb;
    });
    catWrap.appendChild(catRow); g.appendChild(catWrap);

    const flagRow = el("div", "adm-btn-row adm-span-full");
    const availCb = document.createElement("input"); availCb.type = "checkbox"; availCb.checked = existing ? Boolean(existing.available) : true;
    const availL = el("label", "adm-check"); availL.appendChild(availCb); availL.appendChild(el("span", "", "Active / Available"));
    const featCb = document.createElement("input"); featCb.type = "checkbox"; featCb.checked = existing ? Boolean(existing.featured) : false;
    const featL = el("label", "adm-check"); featL.appendChild(featCb); featL.appendChild(el("span", "", "Featured"));
    const custCb = document.createElement("input"); custCb.type = "checkbox"; custCb.checked = existing ? (existing.allow_customisation !== false) : true;
    const custL = el("label", "adm-check"); custL.appendChild(custCb); custL.appendChild(el("span", "", "Allow customisations & add-ons"));
    flagRow.appendChild(availL); flagRow.appendChild(featL); flagRow.appendChild(custL); g.appendChild(flagRow);
    form.appendChild(g);

    const errBox = el("p", "adm-error"); errBox.hidden = true; errBox.style.marginTop = "0.7rem";
    form.appendChild(errBox);

    const actions = el("div", "adm-btn-row adm-btn-row--end"); actions.style.marginTop = "1rem";
    const saveB = el("button", "adm-btn adm-btn--primary", isEdit ? "Save Changes" : (isDup ? "Create Duplicate" : "Add Dish"));
    saveB.type = "submit"; actions.appendChild(saveB); form.appendChild(actions);

    form.addEventListener("submit", async function (e) {
      e.preventDefault(); errBox.hidden = true;
      const nameVal = nameIn.value.trim();
      const priceVal = Math.round(Number(priceIn.value));
      const cats = catChecks.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
      if (!nameVal) { errBox.textContent = "Dish name is required."; errBox.hidden = false; return; }
      if (isNaN(priceVal) || priceVal < 0) { errBox.textContent = "Enter a valid price."; errBox.hidden = false; return; }
      if (cats.length === 0) { errBox.textContent = "Pick at least one category."; errBox.hidden = false; return; }

      saveB.disabled = true; saveB.textContent = "Saving...";
      try {
        const upState = uploader.getState();
        let finalImgPath = existing ? (existing.image_path || null) : null;
        if (upState.removed) finalImgPath = null;
        if (upState.file) {
          saveB.textContent = "Uploading photo...";
          finalImgPath = await uploadImageFile(upState.file, "dishes", uploader.setProgress);
        }

        const baseSlug = slugify(nameVal) || "dish";
        const newId = allDishes.some(function (x) { return x.id === baseSlug; })
          ? baseSlug + "-" + Date.now().toString(36).slice(-4)
          : baseSlug;

        const payload = {
          id: isEdit ? existing.id : newId,
          name: nameVal, description: descIn.value.trim(), price: priceVal,
          diet_type: dietSel.value, cuisine: cuisineSel.value,
          meal_type: mealTypeSel.value || MEAL_TYPES[0],
          delivery_time: deliveryIn.value.trim() || "Within 1 hour",
          categories: cats, available: availCb.checked, featured: featCb.checked,
          image_path: finalImgPath, is_sample_data: false
        };
        if (hasMigration006) {
          payload.prep_time = prepIn.value.trim() || null;
          payload.serving_size = serveIn.value.trim() || null;
        }
        if (hasMigration013) {
          payload.allow_customisation = custCb.checked;
        }
        const res = isEdit
          ? await client.from("dishes").update(payload).eq("id", existing.id).select().single()
          : await client.from("dishes").insert(payload).select().single();
        if (res.error) throw res.error;
        await loadAllData(false);
        $("dish-modal-backdrop").hidden = true;
        showToast(isEdit ? "Dish updated" : (isDup ? "Dish duplicated" : "Dish added"));
      } catch (err) {
        errBox.textContent = err.message || "Could not save dish.";
        errBox.hidden = false; saveB.disabled = false; saveB.textContent = isEdit ? "Save Changes" : (isDup ? "Create Duplicate" : "Add Dish");
      }
    });

    body.appendChild(form);
    $("dish-modal-backdrop").hidden = false;
    nameIn.focus();
  }

  /* ------------------------------------------------------------------------
     4B. DAILY MENU & INVENTORY (DATE-BASED SELLABLE PORTIONS, IST)
     ------------------------------------------------------------------------ */
  async function loadInventoryForDate(dateISO) {
    if (!hasMigration013 || !dateISO) {
      invRows = [];
      renderInventory();
      return;
    }
    const { data, error } = await client
      .from("daily_dish_inventory")
      .select("id, menu_date, dish_id, prepared_qty, reserved_qty, status, notes, updated_at")
      .eq("menu_date", dateISO)
      .order("dish_id", { ascending: true });
    if (error) {
      showToast(error.message || "Could not load daily inventory.", true);
      invRows = [];
    } else {
      invRows = data || [];
    }
    renderInventory();
    renderOverviewAndNotifs();
  }

  function populateInvAddDishSelect() {
    const sel = $("inv-add-dish-select");
    if (!sel) return;
    sel.innerHTML = "";
    const existingIds = new Set(invRows.map(function (r) { return r.dish_id; }));
    const availableDishes = allDishes.filter(function (d) { return !d.is_archived && !existingIds.has(d.id); });
    if (availableDishes.length === 0) {
      sel.appendChild(new Option("All active catalogue dishes are already added", ""));
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    availableDishes.forEach(function (d) {
      sel.appendChild(new Option(d.name + " (" + formatINR(d.price) + (d.serving_size ? " · " + d.serving_size : "") + ")", d.id));
    });
  }

  async function saveInvRow(dishId, preparedQty, status, notes) {
    const { data, error } = await client.rpc("adjust_daily_dish_stock", {
      p_menu_date: selectedInvDate,
      p_dish_id: dishId,
      p_prepared_qty: Math.round(Number(preparedQty)),
      p_status: status || null,
      p_notes: notes !== undefined ? notes : null
    });
    if (error) {
      showToast(error.message || "Could not update stock.", true);
      return false;
    }
    await loadInventoryForDate(selectedInvDate);
    return true;
  }

  function renderInventory() {
    const tb = $("inv-table-body");
    const mc = $("inv-mobile-cards");
    if (!tb || !mc) return;
    populateInvAddDishSelect();

    if ($("inv-date-input") && selectedInvDate) $("inv-date-input").value = selectedInvDate;

    const dishMap = {};
    allDishes.forEach(function (d) { dishMap[d.id] = d; });

    // Real stats across ALL rows for selected date
    let activeCount = 0, totalPrep = 0, totalRes = 0, lowCount = 0, soldOutCount = 0;
    const alertItems = [];
    invRows.forEach(function (r) {
      const rem = Math.max(0, (Number(r.prepared_qty) || 0) - (Number(r.reserved_qty) || 0));
      totalPrep += Number(r.prepared_qty) || 0;
      totalRes += Number(r.reserved_qty) || 0;
      if (r.status === "published") {
        activeCount++;
        const dName = (dishMap[r.dish_id] && dishMap[r.dish_id].name) || r.dish_id;
        if (rem === 0) {
          soldOutCount++;
          alertItems.push(dName + " (Sold Out)");
        } else if (rem <= 2) {
          lowCount++;
          alertItems.push(dName + " (" + rem + " left)");
        }
      }
    });
    const alertBanner = $("inv-alert-banner");
    if (alertBanner) {
      alertBanner.innerHTML = "";
      if (alertItems.length === 0) {
        alertBanner.hidden = true;
      } else {
        alertBanner.hidden = false;
        const msgSpan = el("span", "", "Stock alert (" + fmtDate(selectedInvDate) + "): " + alertItems.join(" · "));
        const viewLowBtn = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Filter Alerts");
        viewLowBtn.type = "button";
        viewLowBtn.addEventListener("click", function () {
          invStockFilter = soldOutCount > 0 && lowCount === 0 ? "soldout" : "low";
          if ($("inv-stock-filter")) $("inv-stock-filter").value = invStockFilter;
          renderInventory();
        });
        alertBanner.appendChild(msgSpan);
        alertBanner.appendChild(viewLowBtn);
      }
    }
    $("inv-kpi-active").textContent = String(activeCount);
    $("inv-kpi-prepared").textContent = String(totalPrep);
    $("inv-kpi-reserved").textContent = String(totalRes);
    $("inv-kpi-remaining").textContent = String(Math.max(0, totalPrep - totalRes));
    $("inv-kpi-low").textContent = String(lowCount);
    $("inv-kpi-soldout").textContent = String(soldOutCount);

    tb.innerHTML = "";
    mc.innerHTML = "";

    if (!hasMigration013) {
      const tr = el("tr"); const td = el("td"); td.colSpan = 8;
      renderEmpty(td, "Migration 013 required", "Apply supabase/proposals/013_daily_dish_inventory_proposal.sql in Supabase SQL Editor to activate Daily Menu & Inventory.");
      tr.appendChild(td); tb.appendChild(tr);
      renderEmpty(mc, "Migration 013 required", "Apply migration 013 in Supabase SQL Editor.");
      return;
    }

    const filtered = invRows.filter(function (r) {
      const d = dishMap[r.dish_id] || { name: r.dish_id, categories: [] };
      const rem = Math.max(0, (Number(r.prepared_qty) || 0) - (Number(r.reserved_qty) || 0));
      if (invCatFilter !== "all" && !(d.categories || []).includes(invCatFilter)) return false;
      if (invStatusFilter !== "all" && r.status !== invStatusFilter) return false;
      if (invStockFilter === "available" && rem <= 2) return false;
      if (invStockFilter === "low" && (rem === 0 || rem > 2)) return false;
      if (invStockFilter === "soldout" && rem > 0) return false;
      return matchesQ([d.name, r.dish_id, (d.categories || []).join(" ")]);
    });

    if (filtered.length === 0) {
      const tr = el("tr"); const td = el("td"); td.colSpan = 8;
      renderEmpty(td, "No dishes in menu for " + fmtDate(selectedInvDate), "Add a dish above or click Copy Previous Day.");
      tr.appendChild(td); tb.appendChild(tr);
      renderEmpty(mc, "No dishes in menu for " + fmtDate(selectedInvDate), "Add a dish above or click Copy Previous Day.");
      return;
    }

    filtered.forEach(function (r) {
      const d = dishMap[r.dish_id] || { id: r.dish_id, name: r.dish_id, price: 0, categories: [], serving_size: "" };
      const prep = Number(r.prepared_qty) || 0;
      const resv = Number(r.reserved_qty) || 0;
      const rem = Math.max(0, prep - resv);
      const pct = prep > 0 ? Math.round((rem / prep) * 100) : 0;
      const barCls = rem === 0 ? "adm-stock-bar__fill--out" : rem <= 2 ? "adm-stock-bar__fill--low" : "";
      const stCls = r.status === "published" ? (rem === 0 ? "adm-stock-badge--out" : rem <= 2 ? "adm-stock-badge--low" : "adm-badge--sage") : statusBadgeClass(r.status);
      const stText = r.status === "published" ? (rem === 0 ? "Sold Out" : rem <= 2 ? "Only " + rem + " left" : "Published") : r.status;

      // Desktop table row
      const tr = el("tr");
      const cDish = el("td");
      const dCell = el("div", "adm-inv-dish-cell");
      const thumb = el("span", "adm-inv-thumb");
      const pUrl = getDishPhotoUrl(d);
      if (pUrl) thumb.appendChild(buildImgOrFallback(pUrl, d.name));
      else thumb.textContent = (d.name || "M").charAt(0).toUpperCase();
      dCell.appendChild(thumb);
      const nameWrap = el("div");
      nameWrap.appendChild(el("strong", "", d.name));
      if (d.serving_size) nameWrap.appendChild(el("div", "adm-card__sub", d.serving_size));
      dCell.appendChild(nameWrap);
      cDish.appendChild(dCell);

      const cCat = el("td", "", (d.categories || []).join(", ") || "—");
      const cPrice = el("td");
      cPrice.appendChild(el("strong", "", formatINR(d.price)));
      const cPrep = el("td", "", String(prep));
      const cRes = el("td", "", String(resv));
      const cRem = el("td");
      cRem.appendChild(el("strong", "", String(rem)));
      const bar = el("div", "adm-stock-bar");
      const fill = el("div", "adm-stock-bar__fill " + barCls);
      fill.style.width = pct + "%";
      bar.appendChild(fill);
      cRem.appendChild(bar);

      const cStat = el("td");
      cStat.appendChild(el("span", "adm-badge " + stCls, stText));

      const cAct = el("td");
      const ctrl = el("div", "adm-inv-inline-ctrl");
      const qIn = Object.assign(el("input", "adm-input adm-inv-qty-input"), { type: "number", min: String(resv), value: String(prep) });
      const saveQ = el("button", "adm-btn adm-btn--primary adm-btn--sm", "Save"); saveQ.type = "button";
      saveQ.addEventListener("click", async function () {
        const nextVal = Math.round(Number(qIn.value));
        if (isNaN(nextVal) || nextVal < resv) { showToast("Cannot set below reserved (" + resv + ").", true); return; }
        const ok = await saveInvRow(r.dish_id, nextVal, r.status);
        if (ok) showToast(d.name + " stock set to " + nextVal);
      });
      const plus5 = el("button", "adm-btn adm-btn--outline adm-btn--sm", "+5"); plus5.type = "button";
      plus5.addEventListener("click", async function () {
        const ok = await saveInvRow(r.dish_id, prep + 5, r.status);
        if (ok) showToast(d.name + " increased to " + (prep + 5));
      });
      const togPub = el("button", "adm-btn adm-btn--outline adm-btn--sm", r.status === "published" ? "Unavailable" : "Publish");
      togPub.type = "button";
      togPub.addEventListener("click", async function () {
        const nextSt = r.status === "published" ? "unavailable" : "published";
        const ok = await saveInvRow(r.dish_id, prep, nextSt);
        if (ok) showToast(d.name + " marked " + nextSt);
      });
      ctrl.appendChild(qIn); ctrl.appendChild(saveQ); ctrl.appendChild(plus5); ctrl.appendChild(togPub);
      cAct.appendChild(ctrl);

      tr.appendChild(cDish); tr.appendChild(cCat); tr.appendChild(cPrice);
      tr.appendChild(cPrep); tr.appendChild(cRes); tr.appendChild(cRem); tr.appendChild(cStat); tr.appendChild(cAct);
      tb.appendChild(tr);

      // Mobile card
      const mCard = el("article", "adm-card");
      const mTop = el("div", "adm-inv-dish-cell");
      const mThumb = el("span", "adm-inv-thumb");
      if (pUrl) mThumb.appendChild(buildImgOrFallback(pUrl, d.name));
      else mThumb.textContent = (d.name || "M").charAt(0).toUpperCase();
      mTop.appendChild(mThumb);
      const mInfo = el("div");
      mInfo.appendChild(el("strong", "", d.name + " · " + formatINR(d.price)));
      mInfo.appendChild(el("div", "adm-card__sub", "Prepared: " + prep + " · Ordered: " + resv + " · Left: " + rem));
      mTop.appendChild(mInfo);
      mCard.appendChild(mTop);
      const mBar = el("div", "adm-stock-bar"); mBar.style.margin = "0.5rem 0";
      const mFill = el("div", "adm-stock-bar__fill " + barCls); mFill.style.width = pct + "%";
      mBar.appendChild(mFill);
      mCard.appendChild(mBar);
      const mFoot = el("div", "adm-inv-inline-ctrl");
      mFoot.appendChild(el("span", "adm-badge " + stCls, stText));
      const mPlus = el("button", "adm-btn adm-btn--outline adm-btn--sm", "+5 Stock"); mPlus.type = "button";
      mPlus.addEventListener("click", async function () { await saveInvRow(r.dish_id, prep + 5, r.status); });
      const mTog = el("button", "adm-btn adm-btn--primary adm-btn--sm", r.status === "published" ? "Mark Unavailable" : "Publish"); mTog.type = "button";
      mTog.addEventListener("click", async function () { await saveInvRow(r.dish_id, prep, r.status === "published" ? "unavailable" : "published"); });
      mFoot.appendChild(mPlus); mFoot.appendChild(mTog);
      mCard.appendChild(mFoot);
      mc.appendChild(mCard);
    });
  }

  /* ------------------------------------------------------------------------
     5B. DEDICATED PAYMENTS VERIFICATION QUEUE
     ------------------------------------------------------------------------ */
  function renderPayments() {
    const tb = $("payments-table-body");
    if (!tb) return;
    tb.innerHTML = "";
    const unified = [];
    allOrders.forEach(function (o) {
      unified.push({ kind: "order", ref: o.order_code, cust: o.customer_name || o.customer_email, amt: o.total_amount, method: o.payment_method || "cod", status: o.payment_status || "pending", utr: o.upi_reference || "", isDemo: Boolean(o.is_demo_payment), rec: o });
    });
    allPlans.forEach(function (p) {
      unified.push({ kind: "tiffin", ref: p.plan_code, cust: p.customer_name || p.customer_email, amt: p.total_price, method: p.payment_method || "cod", status: p.payment_status || "pending", utr: p.upi_reference || "", isDemo: Boolean(p.is_demo_payment), rec: p });
    });

    const filtered = unified.filter(function (row) {
      if (payFilterStatus !== "all" && row.status !== payFilterStatus) return false;
      if (payFilterMethod !== "all" && row.method !== payFilterMethod) return false;
      return matchesQ([row.ref, row.cust, row.utr, row.method, row.status]);
    });

    const realPaidSum = unified.filter(function (x) { return x.status === "paid" && !x.isDemo; }).reduce(function (s, x) { return s + (Number(x.amt) || 0); }, 0);
    const demoSum = unified.filter(function (x) { return x.isDemo; }).reduce(function (s, x) { return s + (Number(x.amt) || 0); }, 0);
    if ($("pay-summary-note")) {
      $("pay-summary-note").textContent = "Verified real paid: " + formatINR(realPaidSum) + (demoSum > 0 ? " · Demo transactions excluded: " + formatINR(demoSum) : "");
    }

    if (filtered.length === 0) {
      const tr = el("tr"); const td = el("td"); td.colSpan = 7;
      renderEmpty(td, "No payment records match", "Adjust status or method filters above.");
      tr.appendChild(td); tb.appendChild(tr);
      return;
    }

    filtered.forEach(function (row) {
      const tr = el("tr");
      tr.appendChild(el("td", "", row.ref || "—"));
      const c2 = el("td");
      c2.appendChild(el("strong", "", row.cust || "Customer"));
      c2.appendChild(el("div", "adm-card__sub", row.kind === "order" ? "Food Order" : "Daily Tiffin"));
      tr.appendChild(c2);
      tr.appendChild(el("td", "", formatINR(row.amt)));
      tr.appendChild(el("td", "", payMethodShort(row.rec)));
      tr.appendChild(el("td", "", row.utr || "—"));
      const c6 = el("td"); c6.appendChild(el("span", "adm-badge " + statusBadgeClass(row.status), payStatusShort(row.status)));
      tr.appendChild(c6);
      const c7 = el("td");
      const openBtn = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Review");
      openBtn.type = "button";
      openBtn.addEventListener("click", function () {
        if (row.kind === "order") openOrderDrawer(row.rec);
        else openTiffinDrawer(row.rec);
      });
      c7.appendChild(openBtn);
      tr.appendChild(c7);
      tb.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------------
     5. TODAY'S MENU (CALENDAR + 6 SLOTS + UPLOAD + DRAFT/PUBLISH + PREVIEW)
     ------------------------------------------------------------------------ */
  function renderCalendar() {
    const label = new Date(calYear, calMonth, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    $("cal-month-label").textContent = label;
    const grid = $("cal-grid"); grid.innerHTML = "";
    const firstDow = new Date(calYear, calMonth, 1).getDay();
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const today = getTodayIST();

    for (let b = 0; b < firstDow; b++) grid.appendChild(el("div", ""));
    for (let d = 1; d <= totalDays; d++) {
      const iso = calYear + "-" + String(calMonth + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      const btn = el("button", "adm-cal-day", String(d));
      btn.type = "button";
      if (iso === today) btn.classList.add("is-today");
      if (iso === selectedMenuDate) btn.classList.add("is-selected");
      const rows = allMenuRows.filter(function (r) { return r.menu_date === iso; });
      if (rows.length > 0) {
        const hasPub = rows.some(function (r) { return r.active; });
        btn.appendChild(el("span", "adm-cal-day__dot" + (hasPub ? "" : " adm-cal-day__dot--draft")));
      }
      btn.addEventListener("click", function () {
        selectedMenuDate = iso;
        $("daily-date-input").value = iso;
        renderCalendar(); renderDailySlots();
      });
      grid.appendChild(btn);
    }
  }

  function renderDailySlots() {
    $("daily-selected-title").textContent = "Menu for " + fmtDate(selectedMenuDate);
    $("daily-date-input").value = selectedMenuDate;
    const dateRows = allMenuRows.filter(function (r) { return r.menu_date === selectedMenuDate; });
    const bySlot = {}; dateRows.forEach(function (r) { bySlot[r.slot] = r; });

    const container = $("daily-slots-container"); container.innerHTML = "";
    DAILY_SLOTS.forEach(function (slotDef) {
      const ex = bySlot[slotDef.id] || null;
      const status = ex ? (ex.status || (ex.active ? "published" : "unavailable")) : "draft";
      const itemsState = ex && Array.isArray(ex.items) && ex.items.length
        ? ex.items.map(function (i) { return { name: i.name || "", quantity: i.quantity || "" }; })
        : [{ name: "", quantity: "" }];

      const card = el("article", "adm-card adm-slot-card");
      const left = el("div");
      const preview = el("div", "adm-slot-preview");

      const head = el("div", "adm-card__head");
      head.appendChild(el("h3", "adm-card__title", slotDef.label));
      head.appendChild(el("span", "adm-badge " + statusBadgeClass(status), status.charAt(0).toUpperCase() + status.slice(1)));
      left.appendChild(head);

      if (slotDef.needs006 && !hasMigration006) {
        left.appendChild(el("p", "adm-card__sub", "Run migration 006_admin_dashboard_upgrades.sql in Supabase to enable saving this extra meal section."));
      }

      const g = el("div", "adm-form-grid");
      const titleIn = Object.assign(el("input", "adm-input"), { type: "text", value: ex ? ex.title : slotDef.label });
      const priceIn = Object.assign(el("input", "adm-input"), { type: "number", min: "0", value: String(ex ? ex.base_price : slotDef.price) });
      const portionsIn = Object.assign(el("input", "adm-input"), { type: "number", min: "0", placeholder: "Unlimited", value: ex && ex.available_portions != null ? String(ex.available_portions) : "" });
      const descIn = Object.assign(el("input", "adm-input"), { type: "text", placeholder: "Short description", value: ex ? (ex.description || "") : "" });

      [["Meal Title", titleIn], ["Base Price (₹)", priceIn], ["Available Portions", portionsIn], ["Description", descIn]].forEach(function (pair) {
        const w = el("div"); w.appendChild(el("label", "adm-label", pair[0])); w.appendChild(pair[1]); g.appendChild(w);
      });

      const initImg = (ex && ex.image_url) || (typeof IMAGES === "object" && IMAGES && IMAGES[slotDef.imgKey]) || "";
      const uploader = createImageUploader(initImg, updatePreview);
      const upWrap = el("div", "adm-span-full"); upWrap.appendChild(el("label", "adm-label", "Meal Photograph")); upWrap.appendChild(uploader.el); g.appendChild(upWrap);

      // Quick helper: reuse a Dish Catalogue item name (does NOT link inventory tables!)
      const catPickWrap = el("div", "adm-span-full");
      const catPickRow = el("div", "adm-inv-inline-ctrl");
      const catPickSel = el("select", "adm-select adm-w-auto");
      catPickSel.appendChild(new Option("Quick-fill item from Dish Catalogue...", ""));
      allDishes.filter(function (d) { return !d.is_archived; }).forEach(function (d) {
        catPickSel.appendChild(new Option(d.name + (d.serving_size ? " (" + d.serving_size + ")" : ""), d.id));
      });
      const catPickBtn = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Add Item"); catPickBtn.type = "button";
      catPickBtn.addEventListener("click", function () {
        const chosen = allDishes.find(function (d) { return d.id === catPickSel.value; });
        if (!chosen) return;
        items.push({ name: chosen.name, quantity: chosen.serving_size || "1 portion" });
        renderItems(); updatePreview();
      });
      catPickRow.appendChild(catPickSel); catPickRow.appendChild(catPickBtn);
      catPickWrap.appendChild(catPickRow);
      g.appendChild(catPickWrap);

      const itemsWrap = el("div", "adm-span-full");
      itemsWrap.appendChild(el("label", "adm-label", "Food Items & Serving Size"));
      const itemsBox = el("div"); itemsWrap.appendChild(itemsBox);
      const addItemB = el("button", "adm-btn adm-btn--outline adm-btn--sm", "+ Add Item"); addItemB.type = "button";
      itemsWrap.appendChild(addItemB); g.appendChild(itemsWrap);
      const windowsWrap = el("div", "adm-span-full");
      windowsWrap.appendChild(el("label", "adm-label", "Delivery Time Windows (IST, one per line; edits do not change confirmed orders)"));
      const defaultWindows = (typeof MomsMagicDelivery !== "undefined" && typeof MomsMagicDelivery.getDefaultDeliveryWindows === "function")
        ? MomsMagicDelivery.getDefaultDeliveryWindows(slotDef.id)
        : [];
      const windowsIn = Object.assign(el("textarea", "adm-textarea"), {
        rows: 2,
        placeholder: defaultWindows[0] || "e.g. 12:00 PM - 2:00 PM",
        value: ex && Array.isArray(ex.delivery_slots) && ex.delivery_slots.length
          ? ex.delivery_slots.join("\n")
          : defaultWindows.join("\n")
      });
      windowsWrap.appendChild(windowsIn);
      g.appendChild(windowsWrap);
      left.appendChild(g);

      const btnRow = el("div", "adm-btn-row"); btnRow.style.marginTop = "0.9rem";
      const draftB = el("button", "adm-btn adm-btn--outline adm-btn--sm", "Save as Draft"); draftB.type = "button";
      const unavailB = el("button", "adm-btn adm-btn--outline adm-btn--sm adm-btn--danger", "Mark Unavailable"); unavailB.type = "button";
      const pubB = el("button", "adm-btn adm-btn--primary adm-btn--sm", "Publish Menu"); pubB.type = "button";
      btnRow.appendChild(draftB); btnRow.appendChild(unavailB); btnRow.appendChild(pubB); left.appendChild(btnRow);

      // Preview
      preview.appendChild(el("div", "adm-slot-preview__cap", "Live Customer Preview"));
      const pImg = el("div", "adm-slot-preview__img");
      const pBody = el("div", "adm-slot-preview__body");
      preview.appendChild(pImg); preview.appendChild(pBody);

      function updatePreview() {
        pImg.innerHTML = "";
        const st = uploader.getState();
        if (st.previewUrl) pImg.appendChild(buildImgOrFallback(st.previewUrl, titleIn.value || slotDef.label));
        else pImg.appendChild(el("span", "adm-food-card__letter", (titleIn.value || slotDef.label).charAt(0).toUpperCase()));
        pBody.innerHTML = "";
        pBody.appendChild(el("strong", "", (titleIn.value.trim() || slotDef.label) + " · " + formatINR(priceIn.value || 0)));
        if (descIn.value.trim()) pBody.appendChild(el("p", "adm-card__sub", descIn.value.trim()));
        const chips = el("div", "adm-btn-row");
        itemsState.filter(function (i) { return i.name.trim(); }).forEach(function (i) {
          chips.appendChild(el("span", "adm-badge", i.name.trim() + (i.quantity.trim() ? " (" + i.quantity.trim() + ")" : "")));
        });
        pBody.appendChild(chips);
      }

      function renderItemInputs() {
        itemsBox.innerHTML = "";
        itemsState.forEach(function (it, idx) {
          const r = el("div", "adm-item-row");
          const n = Object.assign(el("input", "adm-input"), { type: "text", placeholder: "Item name", value: it.name });
          const q = Object.assign(el("input", "adm-input"), { type: "text", placeholder: "Qty / size", value: it.quantity });
          const rm = el("button", "adm-icon-btn adm-icon-btn--sm", "×"); rm.type = "button"; rm.setAttribute("aria-label", "Remove item");
          n.addEventListener("input", function () { it.name = n.value; updatePreview(); });
          q.addEventListener("input", function () { it.quantity = q.value; updatePreview(); });
          rm.addEventListener("click", function () { itemsState.splice(idx, 1); if (!itemsState.length) itemsState.push({ name: "", quantity: "" }); renderItemInputs(); updatePreview(); });
          r.appendChild(n); r.appendChild(q); r.appendChild(rm); itemsBox.appendChild(r);
        });
      }

      async function saveSlot(targetStatus) {
        const cleanItems = itemsState.map(function (i) { return { name: i.name.trim(), quantity: i.quantity.trim() || "1 serving" }; }).filter(function (i) { return i.name; });
        const cleanWindows = windowsIn.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (targetStatus === "published" && cleanItems.length === 0) {
          showToast("Add at least one food item before publishing " + slotDef.label + ".", true);
          return;
        }
        if (targetStatus === "published" && cleanWindows.length === 0) {
          showToast("Add at least one delivery time window before publishing " + slotDef.label + ".", true);
          return;
        }
        if (cleanWindows.length > 0 && typeof MomsMagicDelivery !== "undefined" && typeof MomsMagicDelivery.isValidDeliveryWindow === "function") {
          const invalidWin = cleanWindows.find(function (w) { return !MomsMagicDelivery.isValidDeliveryWindow(w); });
          if (invalidWin) {
            showToast("Invalid delivery window \"" + invalidWin + "\". Use format like 12:00 PM - 2:00 PM.", true);
            return;
          }
        }
        const targetBtn = targetStatus === "published" ? pubB : draftB;
        targetBtn.disabled = true; targetBtn.textContent = "Saving...";
        try {
          const up = uploader.getState();
          let imgUrl = ex ? (ex.image_url || null) : null;
          if (up.removed) imgUrl = null;
          if (up.file) imgUrl = await uploadImageFile(up.file, "daily-menu");

          const payload = {
            menu_date: selectedMenuDate,
            slot: slotDef.id,
            title: titleIn.value.trim() || slotDef.label,
            partner_label: (ex && ex.partner_label) || "Home chef partner",
            base_price: Math.max(0, Math.round(Number(priceIn.value) || 0)),
            default_roti_count: ex ? ex.default_roti_count : slotDef.rotis,
            items: cleanItems,
            delivery_slots: cleanWindows,
            image_key: (ex && ex.image_key) || slotDef.imgKey,
            image_query: (ex && ex.image_query) || slotDef.label,
            active: targetStatus === "published",
            is_sample_data: false
          };
          if (hasMigration006) {
            payload.description = descIn.value.trim();
            payload.image_url = imgUrl;
            payload.available_portions = portionsIn.value !== "" ? Math.max(0, Math.round(Number(portionsIn.value))) : null;
            payload.status = targetStatus;
          }
          const { error } = await client.from("daily_tiffin_menus").upsert(payload, { onConflict: "menu_date,slot" });
          if (error) throw error;
          await loadAllData(false);
          showToast(slotDef.label + " saved as " + targetStatus + " for " + fmtDate(selectedMenuDate));
        } catch (err) {
          showToast(err.message || "Could not save menu slot.", true);
        } finally {
          targetBtn.disabled = false; targetBtn.textContent = targetStatus === "published" ? "Publish Menu" : "Save as Draft";
        }
      }

      addItemB.addEventListener("click", function () { itemsState.push({ name: "", quantity: "" }); renderItemInputs(); });
      [titleIn, priceIn, descIn].forEach(function (inp) { inp.addEventListener("input", updatePreview); });
      draftB.addEventListener("click", function () { saveSlot("draft"); });
      unavailB.addEventListener("click", function () { saveSlot("unavailable"); });
      pubB.addEventListener("click", function () { saveSlot("published"); });

      renderItemInputs(); updatePreview();
      card.appendChild(left); card.appendChild(preview); container.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     6. SETTINGS & DATA LOAD
     ------------------------------------------------------------------------ */
  function renderSettings() {
    $("set-email").textContent = adminEmail || "—";
    const r = (typeof DELIVERY_RULES === "object" && DELIVERY_RULES) ? DELIVERY_RULES : { city: "Lucknow", freeAbove: 199, fee: 30, tiffinDeliveryIncluded: true, cancelWindowMinutes: 10 };
    $("set-city").textContent = r.city;
    if ($("set-payment-mode")) {
      const pCfg = (typeof PAYMENT_CONFIG === "object" && PAYMENT_CONFIG) ? PAYMENT_CONFIG : null;
      const isDemo = !pCfg || pCfg.demoMode || !String(pCfg.upiId || "").trim();
      $("set-payment-mode").textContent = isDemo
        ? "COD + DEMO UPI (non-payable preview; configure in assets/data/payment-config.js)"
        : "COD + Manual UPI (" + pCfg.upiId + ")";
    }
    const ul = $("set-delivery-rules"); ul.innerHTML = "";
    [
      "Delivery city: " + r.city + " only",
      "Individual order fee: ₹" + r.fee + " below ₹" + r.freeAbove + " (free at ₹" + r.freeAbove + "+)",
      "Daily Tiffin delivery: " + (r.tiffinDeliveryIncluded ? "Included in plan price" : "Charged separately"),
      "Individual order cancel window: " + (r.cancelWindowMinutes || 10) + " minutes",
      "Daily Tiffin pause/skip cutoff: Before 9:00 PM IST the day before"
    ].forEach(function (line) { ul.appendChild(el("li", "", line)); });

    $("set-storage-status").textContent = hasStorageBucket
      ? "Device photo uploads enabled via Supabase Storage bucket 'menu-images'."
      : "Device photo uploads need migration 006_admin_dashboard_upgrades.sql (creates 'menu-images' bucket).";
  }

  async function detectCapabilities() {
    const colProbe = await client.from("dishes").select("prep_time, serving_size").limit(1);
    hasMigration006 = !colProbe.error;
    const invProbe = await client.from("daily_dish_inventory").select("id").limit(1);
    hasMigration013 = !invProbe.error;
    // storage.from(...).list() returns 200 [] even when missing, and storage.buckets RLS
    // can make getBucket() return 404 NoSuchBucket even to authenticated admins on hosted Supabase.
    // Try getBucket() first; if it errors, probe the public object endpoint (NoSuchKey = bucket exists).
    hasStorageBucket = false;
    if (client.storage && typeof client.storage.getBucket === "function") {
      const bucketProbe = await client.storage.getBucket(STORAGE_BUCKET);
      if (bucketProbe && !bucketProbe.error && bucketProbe.data) {
        hasStorageBucket = true;
      }
    }
    if (!hasStorageBucket && window.MOMS_MAGIC_CONFIG && window.MOMS_MAGIC_CONFIG.SUPABASE_URL) {
      try {
        const probeUrl = window.MOMS_MAGIC_CONFIG.SUPABASE_URL.replace(/\/+$/, "") +
          "/storage/v1/object/public/" + encodeURIComponent(STORAGE_BUCKET) + "/__cap_probe__";
        const resp = await fetch(probeUrl);
        if (resp.ok) {
          hasStorageBucket = true;
        } else {
          const bodyText = await resp.text();
          hasStorageBucket = /NoSuchKey|Object not found/i.test(bodyText);
        }
      } catch (e) {
        hasStorageBucket = false;
      }
    }
    $("migration-banner").hidden = hasMigration006 && hasStorageBucket;
  }

  const ADMIN_SUB_COLUMNS_012 = [
    "id", "plan_code", "user_id", "customer_name", "customer_email", "delivery_address",
    "delivery_time", "menu_date", "plan_type", "start_date", "weekdays", "slots",
    "per_day_price", "scheduled_days", "total_price",
    "pause_from", "pause_to", "pause_status",
    "extended_days", "extended_end_date", "delivered_days", "amount_collected",
    "settlement_amount", "balance_due", "settled_at",
    "payment_method", "payment_status", "upi_reference", "is_demo_payment",
    "payment_verified_at", "payment_verification_note",
    "status", "created_at", "updated_at"
  ].join(", ");

  const ADMIN_SUB_COLUMNS_008 = [
    "id", "plan_code", "user_id", "customer_name", "customer_email", "delivery_address",
    "delivery_time", "menu_date", "plan_type", "start_date", "weekdays", "slots",
    "per_day_price", "scheduled_days", "total_price",
    "pause_from", "pause_to", "pause_status",
    "extended_days", "extended_end_date", "delivered_days", "amount_collected",
    "settlement_amount", "balance_due", "settled_at",
    "payment_method", "payment_status", "status", "created_at", "updated_at"
  ].join(", ");

  const ADMIN_SUB_COLUMNS_BASE = [
    "id", "plan_code", "user_id", "customer_name", "customer_email", "delivery_address",
    "delivery_time", "menu_date", "plan_type", "start_date", "weekdays", "slots",
    "per_day_price", "scheduled_days", "total_price",
    "pause_from", "pause_to", "pause_status",
    "payment_method", "payment_status", "status", "created_at", "updated_at"
  ].join(", ");

  async function fetchAdminPlans() {
    let res = await client
      .from("tiffin_subscriptions")
      .select(ADMIN_SUB_COLUMNS_012)
      .order("created_at", { ascending: false })
      .limit(200);
    if (res.error && (res.error.code === "42703" || res.error.code === "PGRST204" || /column .* does not exist/i.test(res.error.message || ""))) {
      res = await client
        .from("tiffin_subscriptions")
        .select(ADMIN_SUB_COLUMNS_008)
        .order("created_at", { ascending: false })
        .limit(200);
    }
    if (res.error && (res.error.code === "42703" || res.error.code === "PGRST204" || /column .* does not exist/i.test(res.error.message || ""))) {
      res = await client
        .from("tiffin_subscriptions")
        .select(ADMIN_SUB_COLUMNS_BASE)
        .order("created_at", { ascending: false })
        .limit(200);
    }
    return res;
  }

  async function loadAllData(showSkel) {
    const today = getTodayIST();
    if (!selectedMenuDate) selectedMenuDate = today;
    if (!selectedInvDate) selectedInvDate = today;
    $("topbar-date").textContent = fmtDate(today) + " (IST)";
    if (showSkel) $("admin-skeleton").hidden = false;
    $("refresh-btn").classList.add("is-spinning");

    try {
      const [oRes, pRes, dRes, mRes] = await Promise.all([
        client.from("orders").select("*, order_items ( dish_name, quantity, unit_base_price, customisations, unit_total_price, line_total_price )").order("created_at", { ascending: false }).limit(200),
        fetchAdminPlans(),
        client.from("dishes").select("*").order("name", { ascending: true }),
        client.from("daily_tiffin_menus").select("*").order("menu_date", { ascending: false }).limit(200)
      ]);
      if (oRes.error) throw oRes.error;
      if (pRes.error) throw pRes.error;
      if (dRes.error) throw dRes.error;
      if (mRes.error) throw mRes.error;

      allOrders = oRes.data || [];
      allPlans = pRes.data || [];
      allDishes = dRes.data || [];
      allMenuRows = mRes.data || [];

      if (hasMigration013) await loadInventoryForDate(selectedInvDate);
      renderOverviewAndNotifs();
      renderOrdersKanban();
      renderTiffin();
      renderMenuGrid();
      renderInventory();
      renderPayments();
      renderCalendar();
      renderDailySlots();
      renderSettings();
    } catch (err) {
      showToast(err.message || "Failed to load data.", true);
    } finally {
      $("admin-skeleton").hidden = true;
      $("refresh-btn").classList.remove("is-spinning");
    }
  }

  /* ------------------------------------------------------------------------
     NAVIGATION & EVENTS
     ------------------------------------------------------------------------ */
  function switchTab(tab) {
    $("page-title").textContent = TAB_TITLES[tab] || "Overview";
    document.querySelectorAll("[data-tab]").forEach(function (b) {
      const act = b.getAttribute("data-tab") === tab;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-selected", String(act));
    });
    Object.keys(TAB_TITLES).forEach(function (id) {
      $("panel-" + id).hidden = id !== tab;
    });
    $("admin-sidebar").classList.remove("is-open");
    $("sidebar-backdrop").hidden = true;
  }
  function setTiffinView(v) {
    tiffinView = v;
    document.querySelectorAll("[data-tiffin-view]").forEach(function (b) {
      const act = b.getAttribute("data-tiffin-view") === v;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-selected", String(act));
    });
    $("tiffin-all-view").hidden = v !== "all";
    $("tiffin-pauses-view").hidden = v !== "pauses";
  }

  document.querySelectorAll("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { switchTab(b.getAttribute("data-tab")); }); });
  document.querySelectorAll("[data-jump]").forEach(function (b) { b.addEventListener("click", function () { $("profile-popover").hidden = true; switchTab(b.getAttribute("data-jump")); }); });
  document.querySelectorAll("[data-tiffin-view]").forEach(function (b) { b.addEventListener("click", function () { setTiffinView(b.getAttribute("data-tiffin-view")); }); });
  document.querySelectorAll("[data-tstatus]").forEach(function (b) {
    b.addEventListener("click", function () {
      tiffinStatusFilter = b.getAttribute("data-tstatus");
      document.querySelectorAll("[data-tstatus]").forEach(function (x) { x.classList.toggle("is-active", x === b); });
      renderTiffin();
    });
  });
  document.querySelectorAll("[data-mcat]").forEach(function (b) {
    b.addEventListener("click", function () {
      menuCatFilter = b.getAttribute("data-mcat");
      document.querySelectorAll("[data-mcat]").forEach(function (x) { x.classList.toggle("is-active", x === b); });
      renderMenuGrid();
    });
  });

  $("sidebar-collapse-btn").addEventListener("click", function () { $("admin-app").classList.toggle("is-collapsed"); });
  $("mobile-menu-btn").addEventListener("click", function () { $("admin-sidebar").classList.add("is-open"); $("sidebar-backdrop").hidden = false; });
  $("sidebar-close-btn").addEventListener("click", function () { $("admin-sidebar").classList.remove("is-open"); $("sidebar-backdrop").hidden = true; });
  $("sidebar-backdrop").addEventListener("click", function () { $("admin-sidebar").classList.remove("is-open"); $("sidebar-backdrop").hidden = true; });

  $("notif-btn").addEventListener("click", function (e) { e.stopPropagation(); $("profile-popover").hidden = true; $("notif-popover").hidden = !$("notif-popover").hidden; });
  $("profile-menu-btn").addEventListener("click", function (e) { e.stopPropagation(); $("notif-popover").hidden = true; $("profile-popover").hidden = !$("profile-popover").hidden; });
  document.addEventListener("click", function () { $("notif-popover").hidden = true; $("profile-popover").hidden = true; });
  $("notif-popover").addEventListener("click", function (e) { e.stopPropagation(); });
  $("profile-popover").addEventListener("click", function (e) { e.stopPropagation(); });

  $("global-search").addEventListener("input", function () {
    searchQuery = $("global-search").value;
    renderOrdersKanban(); renderTiffin(); renderMenuGrid(); renderInventory(); renderPayments();
  });
  if ($("menu-show-archived")) $("menu-show-archived").addEventListener("change", function () { showArchivedDishes = this.checked; renderMenuGrid(); });
  if ($("inv-date-input")) $("inv-date-input").addEventListener("change", function () { if (this.value) { selectedInvDate = this.value; loadInventoryForDate(selectedInvDate); } });
  if ($("inv-cat-filter")) $("inv-cat-filter").addEventListener("change", function () { invCatFilter = this.value; renderInventory(); });
  if ($("inv-status-filter")) $("inv-status-filter").addEventListener("change", function () { invStatusFilter = this.value; renderInventory(); });
  if ($("inv-stock-filter")) $("inv-stock-filter").addEventListener("change", function () { invStockFilter = this.value; renderInventory(); });
  if ($("inv-add-btn")) $("inv-add-btn").addEventListener("click", async function () {
    const dishId = $("inv-add-dish-select") ? $("inv-add-dish-select").value : "";
    const qty = Math.round(Number($("inv-add-qty-input") ? $("inv-add-qty-input").value : 0));
    const st = $("inv-add-status-select") ? $("inv-add-status-select").value : "draft";
    if (!hasMigration013) { showToast("Apply migration 013 first.", true); return; }
    if (!dishId) { showToast("Select a dish to add.", true); return; }
    if (isNaN(qty) || qty < 0) { showToast("Enter a valid prepared quantity.", true); return; }
    const ok = await saveInvRow(dishId, qty, st);
    if (ok) showToast("Added dish to " + fmtDate(selectedInvDate));
  });
  if ($("inv-reset-stock-btn")) $("inv-reset-stock-btn").addEventListener("click", function () {
    if (!hasMigration013) { showToast("Apply migration 013 first.", true); return; }
    if (invRows.length === 0) { showToast("No dishes configured for " + fmtDate(selectedInvDate) + "."); return; }
    const dishNameById = {};
    allDishes.forEach(function (d) { dishNameById[d.id] = d.name || d.id; });
    const renderPreview = function (rawVal) {
      const box = $("confirm-preview-wrap");
      if (!box) return;
      box.innerHTML = "";
      const target = Math.max(0, Math.round(Number(rawVal) || 0));
      let willChange = 0;
      invRows.forEach(function (row) {
        const prep = Number(row.prepared_qty) || 0;
        const resv = Number(row.reserved_qty) || 0;
        const nextQty = Math.max(prep, resv, target);
        const delta = nextQty - prep;
        if (delta > 0 || row.status === "unavailable") willChange++;
        const line = el("div", "", "");
        line.style.display = "flex";
        line.style.justifyContent = "space-between";
        line.style.gap = "0.5rem";
        line.style.padding = "0.2rem 0";
        line.style.borderBottom = "1px solid rgba(63,44,36,0.08)";
        const left = el("span", "", (dishNameById[row.dish_id] || row.dish_id) + " (resv: " + resv + ")");
        const right = el("strong", "",
          delta > 0
            ? (prep + " → " + nextQty + " (+" + delta + ")")
            : (prep + " (no change)")
        );
        right.style.color = delta > 0 ? "#1f5132" : "#6b5a50";
        line.appendChild(left);
        line.appendChild(right);
        box.appendChild(line);
      });
      const foot = el("p", "adm-card__sub", willChange === 0
        ? "All dishes already meet or exceed " + target + " prepared portions."
        : willChange + " dish(es) will be replenished / re-published. Historical orders are untouched.");
      foot.style.marginTop = "0.45rem";
      box.appendChild(foot);
    };
    openConfirm({
      title: "Replenish / Reset Stock — " + fmtDate(selectedInvDate) + " (IST)",
      message: "Enter the minimum prepared quantity per dish. Existing stock higher than this value is preserved, never reduced.",
      okLabel: "Apply Replenishment",
      askQty: true,
      defaultQty: 10,
      showPreview: true,
      onQtyChange: renderPreview,
      onConfirm: async function () {
        const target = Math.max(0, Math.round(Number($("confirm-qty-input") ? $("confirm-qty-input").value : 0)));
        if (isNaN(target) || target < 0) { showToast("Enter a valid non-negative quantity.", true); return; }
        closeConfirm();
        let updated = 0;
        for (let i = 0; i < invRows.length; i++) {
          const row = invRows[i];
          const prep = Number(row.prepared_qty) || 0;
          const resv = Number(row.reserved_qty) || 0;
          const nextQty = Math.max(prep, resv, target);
          const nextSt = row.status === "unavailable" ? "published" : row.status;
          if (nextQty === prep && nextSt === row.status) continue;
          const ok = await saveInvRow(row.dish_id, nextQty, nextSt);
          if (ok) updated++;
        }
        showToast(updated > 0
          ? ("Replenished " + updated + " dish(es) for " + fmtDate(selectedInvDate) + " (IST).")
          : "No stock changes needed — all dishes already met the target.");
      }
    });
  });
  if ($("inv-copy-prev-btn")) $("inv-copy-prev-btn").addEventListener("click", async function () {
    if (!hasMigration013) { showToast("Apply migration 013 first.", true); return; }
    const { data, error } = await client.rpc("copy_previous_dish_menu", { p_target_date: selectedInvDate, p_source_date: null });
    if (error) { showToast(error.message || "Copy failed", true); return; }
    await loadInventoryForDate(selectedInvDate);
    showToast(data && data.copied > 0 ? ("Copied " + data.copied + " dish(es) from " + fmtDate(data.source_date) + " as Draft") : "No new dishes to copy.");
  });
  if ($("inv-publish-all-btn")) $("inv-publish-all-btn").addEventListener("click", async function () {
    if (!hasMigration013 || invRows.length === 0) return;
    const targets = invRows.filter(function (r) { return r.status !== "published"; });
    if (targets.length === 0) { showToast("All dishes for this date are already published."); return; }
    for (let i = 0; i < targets.length; i++) {
      await saveInvRow(targets[i].dish_id, targets[i].prepared_qty, "published");
    }
    showToast("Published " + targets.length + " dish(es) for " + fmtDate(selectedInvDate));
  });
  if ($("inv-save-draft-btn")) $("inv-save-draft-btn").addEventListener("click", async function () {
    if (!hasMigration013 || invRows.length === 0) return;
    const targets = invRows.filter(function (r) { return r.status === "published" && (Number(r.reserved_qty) || 0) === 0; });
    for (let i = 0; i < targets.length; i++) {
      await saveInvRow(targets[i].dish_id, targets[i].prepared_qty, "draft");
    }
    showToast("Saved unreserved dishes as Draft.");
  });
  if ($("pay-filter-status")) $("pay-filter-status").addEventListener("change", function () { payFilterStatus = this.value; renderPayments(); });
  if ($("pay-filter-method")) $("pay-filter-method").addEventListener("change", function () { payFilterMethod = this.value; renderPayments(); });
  $("order-date-filter").addEventListener("change", function () { orderDateFilter = this.value; renderOrdersKanban(); });
  $("order-status-filter").addEventListener("change", function () { orderStatusFilter = this.value; renderOrdersKanban(); });
  $("order-payment-filter").addEventListener("change", function () { orderPaymentFilter = this.value; renderOrdersKanban(); });
  $("toggle-cancelled-btn").addEventListener("click", function () { showCancelled = !showCancelled; renderOrdersKanban(); });
  $("refresh-btn").addEventListener("click", function () { loadAllData(false); });
  $("add-dish-btn").addEventListener("click", function () { openDishModal(null); });

  $("cal-prev-btn").addEventListener("click", function () { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar(); });
  $("cal-next-btn").addEventListener("click", function () { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(); });
  $("daily-date-input").addEventListener("change", function () {
    if (!this.value) return;
    selectedMenuDate = this.value;
    const p = this.value.split("-").map(Number); calYear = p[0]; calMonth = p[1] - 1;
    renderCalendar(); renderDailySlots();
  });
  $("copy-latest-btn").addEventListener("click", async function () {
    if (allMenuRows.length === 0) { showToast("No previous menu to copy.", true); return; }
    const latestDate = allMenuRows[0].menu_date;
    const copies = allMenuRows.filter(function (r) { return r.menu_date === latestDate; }).map(function (r) {
      const row = {
        menu_date: selectedMenuDate, slot: r.slot, title: r.title, partner_label: r.partner_label || "Home chef partner",
        base_price: r.base_price, default_roti_count: r.default_roti_count,
        items: r.items || [], delivery_slots: r.delivery_slots || [],
        image_key: r.image_key, image_query: r.image_query || "",
        active: false, is_sample_data: false
      };
      if (hasMigration006) {
        row.description = r.description || "";
        row.image_url = r.image_url || null;
        row.available_portions = r.available_portions != null ? r.available_portions : null;
        row.status = "draft";
      }
      return row;
    });
    const { error } = await client.from("daily_tiffin_menus").upsert(copies, { onConflict: "menu_date,slot" });
    if (error) { showToast(error.message || "Copy failed", true); return; }
    await loadAllData(false);
    showToast("Copied " + copies.length + " slot(s) from " + fmtDate(latestDate) + " as Draft");
  });

  ["sidebar-logout-btn", "topbar-logout-btn", "settings-logout-btn"].forEach(function (id) {
    $(id).addEventListener("click", function () { if (typeof logout === "function") logout(); });
  });

  $("drawer-close-btn").addEventListener("click", function () { $("drawer-backdrop").hidden = true; $("detail-drawer").hidden = true; });
  $("drawer-backdrop").addEventListener("click", function () { $("drawer-backdrop").hidden = true; $("detail-drawer").hidden = true; });
  $("dish-modal-close").addEventListener("click", function () { $("dish-modal-backdrop").hidden = true; });
  $("dish-modal-backdrop").addEventListener("click", function (e) { if (e.target === $("dish-modal-backdrop")) $("dish-modal-backdrop").hidden = true; });
  $("confirm-cancel-btn").addEventListener("click", closeConfirm);
  $("confirm-ok-btn").addEventListener("click", function () { if (confirmFn) confirmFn(); });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!$("confirm-backdrop").hidden) closeConfirm();
    else if (!$("dish-modal-backdrop").hidden) $("dish-modal-backdrop").hidden = true;
    else if (!$("detail-drawer").hidden) { $("drawer-backdrop").hidden = true; $("detail-drawer").hidden = true; }
    else { $("notif-popover").hidden = true; $("profile-popover").hidden = true; }
  });

  /* Boot */
  async function boot() {
    client = typeof getSupabaseClient === "function" ? getSupabaseClient() : null;
    if (!client) {
      $("admin-gate-spinner").hidden = true; $("admin-gate-icon").hidden = false;
      $("admin-gate-title").textContent = "Database not configured";
      $("admin-gate-text").textContent = "Missing Supabase config in assets/js/api-config.js.";
      return;
    }
    const { data: sd } = await client.auth.getSession();
    const session = sd && sd.session;
    if (!session || !session.user) {
      $("admin-gate-spinner").hidden = true; $("admin-gate-icon").hidden = false;
      $("admin-gate-title").textContent = "Admin sign-in required";
      $("admin-gate-text").textContent = "Sign in with your Mom's Magic admin account, or sign up first with your admin email and approve it in Supabase.";
      $("admin-gate-actions").hidden = false;
      $("admin-gate-actions").appendChild(Object.assign(el("a", "adm-btn adm-btn--primary", "Admin Sign In"), { href: "login.html?next=admin.html" }));
      $("admin-gate-actions").appendChild(Object.assign(el("a", "adm-btn adm-btn--outline", "Admin Sign Up"), { href: "signup.html?next=admin.html" }));
      $("admin-gate-actions").appendChild(Object.assign(el("a", "adm-btn adm-btn--ghost", "Back to Store"), { href: "order.html" }));
      return;
    }
    const { data: isAdmin, error: roleErr } = await client.rpc("is_admin");
    if (roleErr || isAdmin !== true) {
      $("admin-gate-spinner").hidden = true; $("admin-gate-icon").hidden = false;
      $("admin-gate-title").textContent = "Access denied";
      $("admin-gate-text").textContent = "Your account (" + session.user.email + ") does not have admin permission yet. If you just signed up with your admin email, promote it once in Supabase SQL Editor (set role = 'admin').";
      $("admin-gate-actions").hidden = false;
      $("admin-gate-actions").appendChild(Object.assign(el("a", "adm-btn adm-btn--primary", "Back to Store"), { href: "order.html" }));
      const lo = el("button", "adm-btn adm-btn--outline", "Logout"); lo.type = "button";
      lo.addEventListener("click", function () { if (typeof logout === "function") logout(); });
      $("admin-gate-actions").appendChild(lo);
      return;
    }

    adminEmail = session.user.email || "";
    adminName = (session.user.user_metadata && (session.user.user_metadata.name || session.user.user_metadata.full_name)) || adminEmail.split("@")[0] || "Admin";
    const initials = typeof getInitials === "function" ? getInitials(adminName) : "A";
    $("sidebar-avatar").textContent = initials;
    $("topbar-avatar").textContent = initials;
    $("sidebar-name").textContent = adminName;
    $("profile-pop-name").textContent = adminName;
    $("profile-pop-email").textContent = adminEmail;

    const today = getTodayIST();
    selectedMenuDate = today;
    const parts = today.split("-").map(Number);
    calYear = parts[0]; calMonth = parts[1] - 1;

    $("admin-gate-shell").hidden = true;
    $("admin-app").hidden = false;

    // Immediately lock the admin UI if the session expires or user logs out elsewhere
    client.auth.onAuthStateChange(function (event, nextSession) {
      if (event === "SIGNED_OUT" || !nextSession || !nextSession.user) {
        $("admin-app").hidden = true;
        $("admin-gate-shell").hidden = false;
        $("admin-gate-spinner").hidden = true;
        $("admin-gate-icon").hidden = false;
        $("admin-gate-title").textContent = "Session ended";
        $("admin-gate-text").textContent = "Your admin session has expired or signed out. Please sign in again.";
        $("admin-gate-actions").innerHTML = "";
        $("admin-gate-actions").hidden = false;
        $("admin-gate-actions").appendChild(Object.assign(el("a", "adm-btn adm-btn--primary", "Admin Sign In"), { href: "login.html?next=admin.html" }));
        $("admin-gate-actions").appendChild(Object.assign(el("a", "adm-btn adm-btn--outline", "Back to Store"), { href: "order.html" }));
      }
    });

    // Optional read-only MFA status check (does not block access before MFA is enrolled)
    try {
      if (client.auth.mfa && typeof client.auth.mfa.getAuthenticatorAssuranceLevel === "function") {
        const { data: aal } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && $("set-storage-status")) {
          const mfaLine = el("li", "", aal.currentLevel === "aal2"
            ? "Admin MFA: Enabled and verified for this session (AAL2)."
            : "Admin MFA: Not active for this session (recommended before launch — see PHASE_1_SECURITY_REPORT.md).");
          const rulesUl = $("set-storage-status").parentNode;
          if (rulesUl && !document.getElementById("set-mfa-status")) {
            mfaLine.id = "set-mfa-status";
            rulesUl.appendChild(mfaLine);
          }
        }
      }
    } catch {
      // Ignore optional MFA status check errors
    }

    await detectCapabilities();
    await loadAllData(true);
  }

  boot();
})();
