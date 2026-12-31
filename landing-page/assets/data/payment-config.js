/* ==========================================================================
   Mom's Magic — Payment Configuration (assets/data/payment-config.js)
   - Zero secrets! Safe for static browser hosting.
   - `demoMode` MUST stay true until the owner configures a real UPI ID AND
     flips `public.is_demo_payment_mode()` to false in Supabase.
   - The backend ENFORCES demo mode independently of this file.
   ========================================================================== */

(function (global) {
  "use strict";

  const PAYMENT_CONFIG = {
    demoMode: true,
    upiEnabled: true,
    upiId: "",
    payeeName: "Mom's Magic",
    upiQrImagePath: "",
    demoUpiId: "demo.momsmagic@upi",
    instructions:
      "In Demo Mode, no real money is transferred. Enter or generate a Demo Reference (6–40 letters/digits) so our admin can verify your demo payment."
  };

  function isValidUpiRef(ref) {
    return /^[A-Za-z0-9._-]{6,40}$/.test(String(ref || "").trim());
  }

  function generateDemoUpiRef(prefix) {
    const tag = String(prefix || "DEMO").replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 6) || "DEMO";
    const stamp = Date.now().toString(36).toUpperCase().slice(-5);
    const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4).padEnd(4, "X");
    return tag + "-" + stamp + rand;
  }

  function formatPaymentMethodLabel(method, isDemo) {
    const m = String(method || "cod").toLowerCase();
    if (m === "upi") {
      return isDemo ? "DEMO UPI" : "Manual UPI";
    }
    return "Cash on Delivery";
  }

  function formatPaymentStatusLabel(status, method) {
    const s = String(status || "pending").toLowerCase();
    if (s === "awaiting_verification") return "Awaiting Verification";
    if (s === "paid") return "Verified Paid";
    if (s === "rejected") return "Payment Rejected";
    if (s === "refunded") return "Refund Confirmed";
    return String(method || "cod").toLowerCase() === "upi" ? "Pending UPI Ref" : "Pay on Delivery";
  }

  function getActiveUpiId() {
    if (PAYMENT_CONFIG.demoMode || !String(PAYMENT_CONFIG.upiId || "").trim()) {
      return PAYMENT_CONFIG.demoUpiId;
    }
    return String(PAYMENT_CONFIG.upiId).trim();
  }

  /**
   * Builds a clearly labeled, non-scannable / non-payable SVG preview QR for
   * Demo Mode (zero external network calls, zero third-party leaks).
   */
  function createNonPayableDemoQrSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 180 180");
    svg.setAttribute("width", "152");
    svg.setAttribute("height", "152");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Non-payable Demo QR code placeholder — do not scan or send real money");
    svg.classList.add("mm-demo-qr");

    const bg = document.createElementNS(ns, "rect");
    bg.setAttribute("width", "180");
    bg.setAttribute("height", "180");
    bg.setAttribute("rx", "12");
    bg.setAttribute("fill", "#fffdf9");
    bg.setAttribute("stroke", "#b5573a");
    bg.setAttribute("stroke-width", "3");
    bg.setAttribute("stroke-dasharray", "8 5");
    svg.appendChild(bg);

    // Decorative non-QR grid pattern (intentionally NOT a valid QR code!)
    const cells = [
      [18,18,36,36],[126,18,36,36],[18,126,36,36],
      [66,22,12,12],[86,22,12,12],[104,34,12,12],
      [26,68,14,14],[52,66,12,12],[132,68,14,14],
      [22,94,16,12],[140,94,16,12],[68,136,12,12],
      [92,128,14,14],[118,142,12,12],[140,130,16,16]
    ];
    cells.forEach(function (c) {
      const r = document.createElementNS(ns, "rect");
      r.setAttribute("x", String(c[0]));
      r.setAttribute("y", String(c[1]));
      r.setAttribute("width", String(c[2]));
      r.setAttribute("height", String(c[3]));
      r.setAttribute("rx", "3");
      r.setAttribute("fill", "#e8d9c8");
      svg.appendChild(r);
    });

    const pill = document.createElementNS(ns, "rect");
    pill.setAttribute("x", "22");
    pill.setAttribute("y", "66");
    pill.setAttribute("width", "136");
    pill.setAttribute("height", "48");
    pill.setAttribute("rx", "10");
    pill.setAttribute("fill", "#b5573a");
    svg.appendChild(pill);

    const t1 = document.createElementNS(ns, "text");
    t1.setAttribute("x", "90");
    t1.setAttribute("y", "87");
    t1.setAttribute("text-anchor", "middle");
    t1.setAttribute("fill", "#ffffff");
    t1.setAttribute("font-size", "13");
    t1.setAttribute("font-weight", "800");
    t1.setAttribute("font-family", "Plus Jakarta Sans, sans-serif");
    t1.textContent = "DEMO MODE";
    svg.appendChild(t1);

    const t2 = document.createElementNS(ns, "text");
    t2.setAttribute("x", "90");
    t2.setAttribute("y", "104");
    t2.setAttribute("text-anchor", "middle");
    t2.setAttribute("fill", "#fff4eb");
    t2.setAttribute("font-size", "10");
    t2.setAttribute("font-weight", "700");
    t2.setAttribute("font-family", "Plus Jakarta Sans, sans-serif");
    t2.textContent = "DO NOT PAY";
    svg.appendChild(t2);

    return svg;
  }

  /**
   * Builds a safe UPI payment UI block (for checkout drawer & tiffin summary).
   */
  function renderUpiPanel(container, opts) {
    if (!container) return null;
    const cfg = opts || {};
    const onRefChange = cfg.onRefChange || function () {};
    const initialRef = cfg.initialRef || "";
    const isDemo = PAYMENT_CONFIG.demoMode || !String(PAYMENT_CONFIG.upiId || "").trim();
    const upiId = getActiveUpiId();

    container.innerHTML = "";
    const box = document.createElement("div");
    box.className = "mm-upi-panel" + (isDemo ? " mm-upi-panel--demo" : "");

    const banner = document.createElement("p");
    banner.className = isDemo ? "mm-upi-banner mm-upi-banner--demo" : "mm-upi-banner";
    banner.textContent = isDemo
      ? "DEMO PAYMENT MODE — No real money is transferred. Non-payable preview QR."
      : "Manual UPI — Pay to the UPI ID below and submit your transaction reference.";
    box.appendChild(banner);

    const qrWrap = document.createElement("div");
    qrWrap.className = "mm-upi-qr-wrap";
    if (isDemo || !PAYMENT_CONFIG.upiQrImagePath) {
      qrWrap.appendChild(createNonPayableDemoQrSvg());
    } else {
      const img = document.createElement("img");
      img.src = PAYMENT_CONFIG.upiQrImagePath;
      img.alt = "Mom's Magic UPI QR code";
      img.className = "mm-upi-qr-img";
      qrWrap.appendChild(img);
    }

    const meta = document.createElement("div");
    meta.className = "mm-upi-meta";

    const idRow = document.createElement("div");
    idRow.className = "mm-upi-id-row";
    const idLabel = document.createElement("span");
    idLabel.className = "mm-upi-id-label";
    idLabel.textContent = isDemo ? "Demo UPI ID:" : "UPI ID:";
    const idVal = document.createElement("code");
    idVal.className = "mm-upi-id-code";
    idVal.textContent = upiId;
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "mm-upi-copy-btn";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText(upiId);
        copyBtn.textContent = "Copied!";
        setTimeout(function () { copyBtn.textContent = "Copy"; }, 1800);
      } catch {
        copyBtn.textContent = "Copy manually";
      }
    });
    idRow.appendChild(idLabel);
    idRow.appendChild(idVal);
    idRow.appendChild(copyBtn);
    meta.appendChild(idRow);

    const note = document.createElement("p");
    note.className = "mm-upi-note";
    note.textContent = PAYMENT_CONFIG.instructions;
    meta.appendChild(note);

    qrWrap.appendChild(meta);
    box.appendChild(qrWrap);

    const refGroup = document.createElement("div");
    refGroup.className = "mm-upi-ref-group";
    const refLbl = document.createElement("label");
    refLbl.className = "order-label";
    refLbl.textContent = isDemo ? "Demo Transaction Reference (optional now)" : "UPI Transaction / UTR Reference (optional now)";
    const refRow = document.createElement("div");
    refRow.className = "mm-upi-ref-row";
    const refInput = document.createElement("input");
    refInput.type = "text";
    refInput.className = "order-input mm-upi-ref-input";
    refInput.maxLength = 40;
    refInput.placeholder = isDemo ? "e.g., DEMO-123456" : "e.g., 436512345678";
    refInput.value = initialRef;
    refInput.setAttribute("aria-label", refLbl.textContent);
    refInput.addEventListener("input", function () {
      onRefChange(refInput.value.trim());
    });
    refRow.appendChild(refInput);

    if (isDemo) {
      const genBtn = document.createElement("button");
      genBtn.type = "button";
      genBtn.className = "mm-upi-gen-btn";
      genBtn.textContent = "Generate Demo Ref";
      genBtn.addEventListener("click", function () {
        const ref = generateDemoUpiRef(cfg.demoPrefix || "DEMO");
        refInput.value = ref;
        onRefChange(ref);
      });
      refRow.appendChild(genBtn);
    }

    const refHint = document.createElement("p");
    refHint.className = "mm-upi-ref-hint";
    refHint.textContent = "You can submit or update this reference anytime in My Orders / My Tiffin Plan before admin verification.";

    refGroup.appendChild(refLbl);
    refGroup.appendChild(refRow);
    refGroup.appendChild(refHint);
    box.appendChild(refGroup);

    container.appendChild(box);
    return {
      getRef: function () { return refInput.value.trim(); },
      setRef: function (v) { refInput.value = String(v || ""); }
    };
  }

  global.PAYMENT_CONFIG = PAYMENT_CONFIG;
  global.MomsMagicPayment = {
    CONFIG: PAYMENT_CONFIG,
    isDemoMode: function () { return Boolean(PAYMENT_CONFIG.demoMode || !String(PAYMENT_CONFIG.upiId || "").trim()); },
    isValidUpiRef: isValidUpiRef,
    generateDemoUpiRef: generateDemoUpiRef,
    formatPaymentMethodLabel: formatPaymentMethodLabel,
    formatPaymentStatusLabel: formatPaymentStatusLabel,
    getActiveUpiId: getActiveUpiId,
    createNonPayableDemoQrSvg: createNonPayableDemoQrSvg,
    renderUpiPanel: renderUpiPanel
  };
})(window);
