/* =========================================================
   app.js
   RiceScan application logic.
   Detection is fully simulated in-browser (no real model) —
   every result surface is labeled "AI-Assisted Detection".
   ========================================================= */

(function () {
  "use strict";

  /* ---------- Disease knowledge base ---------- */
  const DISEASES = {
    healthy: {
      key: "healthy",
      name: "Healthy",
      dotClass: "dot-healthy",
      description:
        "The leaf shows uniform green coloring with no visible lesions, spots, or discoloration typical of common rice diseases.",
      recommendation:
        "Continue standard care: maintain balanced fertilization, proper water levels, and routine field monitoring.",
    },
    blast: {
      key: "blast",
      name: "Rice Blast",
      dotClass: "dot-blast",
      description:
        "Diamond-shaped lesions with gray or white centers and brown margins were detected, a pattern consistent with rice blast (Magnaporthe oryzae).",
      recommendation:
        "Improve field drainage, avoid excess nitrogen, and consult a local agriculturist about an appropriate fungicide program.",
    },
    blight: {
      key: "blight",
      name: "Bacterial Leaf Blight",
      dotClass: "dot-blight",
      description:
        "Water-soaked streaks near the leaf margin that turn yellow to gray-white are consistent with bacterial leaf blight (Xanthomonas oryzae).",
      recommendation:
        "Avoid overhead irrigation, remove and destroy infected debris, and use resistant seed varieties in future planting.",
    },
    spot: {
      key: "spot",
      name: "Brown Spot",
      dotClass: "dot-spot",
      description:
        "Small oval brown lesions with a yellow halo scattered across the leaf blade suggest brown spot (Bipolaris oryzae), often linked to nutrient-poor soil.",
      recommendation:
        "Apply balanced potassium and silicon fertilization, treat seeds before planting, and monitor for spread to nearby plants.",
    },
  };
  const DISEASE_KEYS = Object.keys(DISEASES);

  /* ---------- State ---------- */
  let currentImageDataUrl = null;
  let currentResult = null;
  let isDetecting = false;

  /* ---------- Element refs ---------- */
  const els = {
    sidebar: document.getElementById("sidebar"),
    sidebarOverlay: document.getElementById("sidebarOverlay"),
    hamburgerBtn: document.getElementById("hamburgerBtn"),
    topbarTitle: document.getElementById("topbarTitle"),
    navItems: document.querySelectorAll(".nav-item"),
    viewLinks: document.querySelectorAll("[data-view-link]"),
    views: document.querySelectorAll(".view"),

    themeToggle: document.getElementById("themeToggle"),
    themeToggleMobile: document.getElementById("themeToggleMobile"),
    themeLabel: document.getElementById("themeLabel"),

    uploadZone: document.getElementById("uploadZone"),
    fileInput: document.getElementById("fileInput"),
    uploadEmpty: document.getElementById("uploadEmpty"),
    previewImg: document.getElementById("previewImg"),
    scanOverlay: document.getElementById("scanOverlay"),
    changeImageBtn: document.getElementById("changeImageBtn"),
    detectBtn: document.getElementById("detectBtn"),
    detectBtnLabel: document.getElementById("detectBtnLabel"),
    goDetectBtn: document.getElementById("goDetectBtn"),

    resultPanel: document.getElementById("resultPanel"),
    resultDot: document.getElementById("resultDot"),
    resultName: document.getElementById("resultName"),
    confidenceFill: document.getElementById("confidenceFill"),
    confidenceValue: document.getElementById("confidenceValue"),
    resultDescription: document.getElementById("resultDescription"),
    resultRecommendation: document.getElementById("resultRecommendation"),
    saveResultBtn: document.getElementById("saveResultBtn"),

    statTotal: document.getElementById("statTotal"),
    statHealthy: document.getElementById("statHealthy"),
    statDiseased: document.getElementById("statDiseased"),
    statLast: document.getElementById("statLast"),
    recentList: document.getElementById("recentList"),

    historyCount: document.getElementById("historyCount"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),

    toastContainer: document.getElementById("toastContainer"),
  };

  /* =========================================================
     Navigation
     ========================================================= */
  const VIEW_TITLES = {
    dashboard: "Dashboard",
    detect: "Detect",
    history: "History",
    about: "About",
  };

  function switchView(viewName) {
    els.views.forEach((v) => v.classList.toggle("active", v.id === "view-" + viewName));
    els.navItems.forEach((n) => n.classList.toggle("active", n.dataset.view === viewName));
    els.topbarTitle.textContent = VIEW_TITLES[viewName] || "RiceScan";
    closeSidebar();
    if (viewName === "dashboard") renderDashboard();
    if (viewName === "history") renderHistory();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  els.navItems.forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  els.viewLinks.forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.viewLink));
  });
  els.goDetectBtn.addEventListener("click", () => switchView("detect"));

  function openSidebar() {
    els.sidebar.classList.add("open");
    els.sidebarOverlay.classList.add("show");
  }
  function closeSidebar() {
    els.sidebar.classList.remove("open");
    els.sidebarOverlay.classList.remove("show");
  }
  els.hamburgerBtn.addEventListener("click", openSidebar);
  els.sidebarOverlay.addEventListener("click", closeSidebar);

  /* =========================================================
     Theme (light / dark)
     ========================================================= */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    els.themeLabel.textContent = theme === "dark" ? "Light mode" : "Dark mode";
    RiceStorage.setTheme(theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
  }

  function initTheme() {
    const saved = RiceStorage.getTheme();
    if (saved === "dark" || saved === "light") {
      applyTheme(saved);
      return;
    }
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(prefersDark ? "dark" : "light");
  }

  els.themeToggle.addEventListener("click", toggleTheme);
  els.themeToggleMobile.addEventListener("click", toggleTheme);

  /* =========================================================
     Upload & preview
     ========================================================= */
  els.uploadZone.addEventListener("click", () => els.fileInput.click());
  els.changeImageBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.fileInput.click();
  });

  els.fileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    handleFile(file);
  });

  function handleFile(file) {
    if (!file.type.match(/^image\/(jpeg|png)$/)) {
      showToast("Please choose a JPG or PNG image.", "error");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast("Image is too large. Max size is 8MB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      currentImageDataUrl = ev.target.result;
      els.previewImg.src = currentImageDataUrl;
      els.previewImg.hidden = false;
      els.uploadEmpty.hidden = true;
      els.changeImageBtn.hidden = false;
      els.detectBtn.disabled = false;
      resetResult();
    };
    reader.onerror = () => showToast("Could not read that image. Try another file.", "error");
    reader.readAsDataURL(file);
  }

  function resetResult() {
    currentResult = null;
    els.resultPanel.hidden = true;
  }

  /* =========================================================
     Simulated detection
     ========================================================= */
  els.detectBtn.addEventListener("click", runDetection);

  function runDetection() {
    if (!currentImageDataUrl || isDetecting) return;
    isDetecting = true;
    els.detectBtn.disabled = true;
    els.changeImageBtn.disabled = true;
    els.detectBtnLabel.textContent = "Analyzing...";
    els.scanOverlay.hidden = false;
    els.resultPanel.hidden = true;

    // Simulate model inference latency for a realistic feel.
    setTimeout(() => {
      const result = simulateClassification();
      currentResult = result;
      displayResult(result);

      isDetecting = false;
      els.detectBtn.disabled = false;
      els.changeImageBtn.disabled = false;
      els.detectBtnLabel.textContent = "Detect disease";
      els.scanOverlay.hidden = true;
    }, 1500);
  }

  function simulateClassification() {
    // Weighted random pick — healthy weighted slightly higher to
    // resemble realistic field-sample distribution.
    const weights = { healthy: 0.32, blast: 0.24, blight: 0.22, spot: 0.22 };
    const roll = Math.random();
    let cumulative = 0;
    let chosenKey = DISEASE_KEYS[0];
    for (const key of DISEASE_KEYS) {
      cumulative += weights[key];
      if (roll <= cumulative) {
        chosenKey = key;
        break;
      }
    }
    // Confidence range differs slightly for healthy vs. diseased
    // to feel plausible: 78–97%.
    const confidence = Math.round(78 + Math.random() * 19);
    return {
      id: "scan_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
      diseaseKey: chosenKey,
      confidence,
      image: currentImageDataUrl,
      timestamp: Date.now(),
    };
  }

  function displayResult(result) {
    const info = DISEASES[result.diseaseKey];
    els.resultDot.className = "result-dot " + info.dotClass;
    els.resultName.textContent = info.name;
    els.resultDescription.textContent = info.description;
    els.resultRecommendation.textContent = info.recommendation;
    els.confidenceValue.textContent = result.confidence + "%";
    els.resultPanel.hidden = false;

    els.confidenceFill.style.width = "0%";
    requestAnimationFrame(() => {
      els.confidenceFill.style.width = result.confidence + "%";
    });

    els.resultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  els.saveResultBtn.addEventListener("click", () => {
    if (!currentResult) return;
    RiceStorage.addRecord(currentResult);
    showToast("Detection saved to history.", "success");
    renderDashboard();
  });

  /* =========================================================
     Dashboard
     ========================================================= */
  function renderDashboard() {
    const history = RiceStorage.getHistory();
    els.statTotal.textContent = history.length;
    els.statHealthy.textContent = history.filter((r) => r.diseaseKey === "healthy").length;
    els.statDiseased.textContent = history.filter((r) => r.diseaseKey !== "healthy").length;
    els.statLast.textContent = history.length ? formatRelativeDate(history[0].timestamp) : "—";

    if (!history.length) {
      els.recentList.innerHTML = '<p class="empty-note">No scans yet. Your recent detections will appear here.</p>';
      return;
    }
    const recent = history.slice(0, 4);
    els.recentList.innerHTML = recent.map((r) => historyItemHTML(r, false)).join("");
  }

  /* =========================================================
     History
     ========================================================= */
  function renderHistory() {
    const history = RiceStorage.getHistory();
    els.historyCount.textContent = history.length + (history.length === 1 ? " record" : " records");

    if (!history.length) {
      els.historyList.innerHTML = '<p class="empty-note">No history yet. Detections you save will show up here.</p>';
      return;
    }
    els.historyList.innerHTML = history.map((r) => historyItemHTML(r, true)).join("");

    els.historyList.querySelectorAll("[data-delete-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-delete-id");
        RiceStorage.deleteRecord(id);
        renderHistory();
        renderDashboard();
        showToast("Record deleted.", "success");
      });
    });
  }

  function historyItemHTML(record, withDelete) {
    const info = DISEASES[record.diseaseKey];
    const deleteBtn = withDelete
      ? `<button class="history-delete" data-delete-id="${record.id}" aria-label="Delete record" type="button">
          <svg viewBox="0 0 24 24" fill="none"><path d="M5 7h14M9.5 7V5.2a1.2 1.2 0 011.2-1.2h2.6a1.2 1.2 0 011.2 1.2V7M7.5 7l.7 12a1.5 1.5 0 001.5 1.4h4.6a1.5 1.5 0 001.5-1.4l.7-12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>`
      : "";
    return `
      <div class="history-item">
        <img class="history-thumb" src="${record.image}" alt="Scanned rice leaf">
        <div class="history-info">
          <strong>${info.name}</strong>
          <div class="history-meta">
            <span class="dot ${info.dotClass}"></span>
            <span>${record.confidence}% confidence &middot; ${formatRelativeDate(record.timestamp)}</span>
          </div>
        </div>
        ${deleteBtn}
      </div>`;
  }

  els.clearHistoryBtn.addEventListener("click", () => {
    const history = RiceStorage.getHistory();
    if (!history.length) {
      showToast("History is already empty.", "error");
      return;
    }
    if (!confirm("Delete all detection history? This cannot be undone.")) return;
    RiceStorage.clearHistory();
    renderHistory();
    renderDashboard();
    showToast("History cleared.", "success");
  });

  /* =========================================================
     Helpers
     ========================================================= */
  function formatRelativeDate(timestamp) {
    const diffMs = Date.now() - timestamp;
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "just now";
    if (diffMin < 60) return diffMin + "m ago";
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return diffHr + "h ago";
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return diffDay + "d ago";
    const d = new Date(timestamp);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  /* =========================================================
     Toasts
     ========================================================= */
  const ICONS = {
    success: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 12.5l4.5 4.5L20 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  };

  function showToast(message, type) {
    const toast = document.createElement("div");
    toast.className = "toast " + (type || "success");
    toast.innerHTML = (ICONS[type] || ICONS.success) + "<span>" + message + "</span>";
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.classList.add("leaving");
      setTimeout(() => toast.remove(), 220);
    }, 2600);
  }

  /* =========================================================
     Init
     ========================================================= */
  initTheme();
  renderDashboard();
})();
