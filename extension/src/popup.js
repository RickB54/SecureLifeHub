import {
  CORE_APPS_REGISTRY,
  QUICK_TOOLS_REGISTRY,
  resolveAccess,
} from "./sections-registry.js";

const manifest = chrome.runtime.getManifest();
const APP_VERSION = `v${manifest.version}`;
const ALPHABET = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")];
const TAB_LABELS = { vault: "Vault", cards: "Cards", sections: "Sections" };

let authState = null; // { status, access, email, autoLockMinutes, settings, userPrefs, webVaultUrl }
let activeTab = "vault";
let currentPageHost = "";
let currentChromeTabId = null;

let vaultItems = null; // lazy-loaded when Vault tab opens
let cardsItems = null; // lazy-loaded when Cards tab opens (lightweight index only)
let clipboardClearTimer = null;
const revealTimers = new Map();

// DOM references
const viewSignin = document.getElementById("view-signin");
const viewLocked = document.getElementById("view-locked");
const viewMain = document.getElementById("view-main");

const signinVersion = document.getElementById("signin-version");
const headerVersion = document.getElementById("header-version");
const headerEmail = document.getElementById("header-email");
const headerWebStatus = document.getElementById("header-web-status");
const headerModeBadge = document.getElementById("header-mode-badge");
const pendingSwitchBar = document.getElementById("pending-switch-bar");
const pendingSwitchMsg = document.getElementById("pending-switch-msg");
const handoffErrorBar = document.getElementById("handoff-error-bar");
const handoffErrorMsg = document.getElementById("handoff-error-msg");
const lockedEmail = document.getElementById("locked-email");
const mainTabsNav = document.getElementById("main-tabs-nav");

const signinForm = document.getElementById("signin-form");
const signinEmail = document.getElementById("signin-email");
const signinPassword = document.getElementById("signin-password");
const signinTogglePw = document.getElementById("signin-toggle-pw");
const signinRemember = document.getElementById("signin-remember");
const signinForgetBtn = document.getElementById("signin-forget-btn");
const signinError = document.getElementById("signin-error");
const signinOpenAppBtn = document.getElementById("signin-open-app-btn");
const signinSubmit = document.getElementById("signin-submit");

const unlockForm = document.getElementById("unlock-form");
const unlockPassword = document.getElementById("unlock-password");
const unlockError = document.getElementById("unlock-error");
const unlockSubmit = document.getElementById("unlock-submit");
const unlockSignoutBtn = document.getElementById("unlock-signout-btn");

const toastBar = document.getElementById("toast-bar");

const panelVault = document.getElementById("panel-vault");
const panelCards = document.getElementById("panel-cards");
const panelSections = document.getElementById("panel-sections");
const panelSettings = document.getElementById("panel-settings");
const settingsBody = document.getElementById("settings-body");

const vaultSearchBar = document.getElementById("vault-search-bar");
const vaultSearch = document.getElementById("vault-search");
const vaultRefresh = document.getElementById("vault-refresh");
const vaultListWrap = document.getElementById("vault-list-wrap");
const vaultList = document.getElementById("vault-list");
const vaultAzStrip = document.getElementById("vault-az-strip");
const vaultDetail = document.getElementById("vault-detail");

const cardsSearchBar = document.getElementById("cards-search-bar");
const cardsSearch = document.getElementById("cards-search");
const cardsRefresh = document.getElementById("cards-refresh");
const cardsListWrap = document.getElementById("cards-list-wrap");
const cardsList = document.getElementById("cards-list");
const cardsAzStrip = document.getElementById("cards-az-strip");
const cardDetail = document.getElementById("card-detail");

signinVersion.textContent = APP_VERSION;
headerVersion.textContent = APP_VERSION;

// --- INSTANT QUICK TOOLTIPS ([data-tip]) ---
const tooltipEl = document.getElementById("slh-tooltip");
let tipHideTimer = null;

function showQuickTip(target) {
  const text = target?.getAttribute?.("data-tip");
  if (!text || !tooltipEl) return;
  if (tipHideTimer) clearTimeout(tipHideTimer);
  tooltipEl.textContent = text;
  tooltipEl.classList.add("show");
  const rect = target.getBoundingClientRect();
  const tw = tooltipEl.offsetWidth || 200;
  const th = tooltipEl.offsetHeight || 36;
  let left = rect.left + rect.width / 2 - tw / 2;
  left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
  let top = rect.bottom + 6;
  if (top + th > window.innerHeight - 8) {
    top = Math.max(8, rect.top - th - 6);
  }
  tooltipEl.style.left = `${Math.round(left)}px`;
  tooltipEl.style.top = `${Math.round(top)}px`;
}

function hideQuickTip() {
  if (!tooltipEl) return;
  tooltipEl.classList.remove("show");
}

document.addEventListener("pointerover", (e) => {
  const target = e.target?.closest?.("[data-tip]");
  if (target) showQuickTip(target);
});
document.addEventListener("pointerout", (e) => {
  const target = e.target?.closest?.("[data-tip]");
  if (target) hideQuickTip();
});
document.addEventListener("focusin", (e) => {
  const target = e.target?.closest?.("[data-tip]");
  if (target) showQuickTip(target);
});
document.addEventListener("focusout", hideQuickTip);
document.addEventListener("click", (e) => {
  const badge = e.target?.closest?.(".tip-badge[data-tip]");
  if (badge) {
    e.stopPropagation();
    showQuickTip(badge);
    if (tipHideTimer) clearTimeout(tipHideTimer);
    tipHideTimer = setTimeout(hideQuickTip, 4000);
  } else {
    hideQuickTip();
  }
});

async function openWebAppPath(path) {
  const resp = await sendBg({ type: "OPEN_WEB_APP", path });
  if (resp?.handoffError) {
    renderHandoffError({ message: resp.handoffError });
    showToast(`Auto sign-in failed: ${resp.handoffError}`, true);
  } else {
    renderHandoffError(null);
  }
}

function renderHandoffError(errObj) {
  if (!handoffErrorBar || !handoffErrorMsg) return;
  if (errObj?.message) {
    handoffErrorMsg.innerHTML = `<strong>Auto sign-in failed:</strong> ${escapeHtml(errObj.message)}`;
    handoffErrorBar.classList.remove("hidden");
  } else {
    handoffErrorBar.classList.add("hidden");
  }
}

function renderPendingWebSwitch(pending) {
  if (!pendingSwitchBar || !pendingSwitchMsg) return;
  if (pending?.email) {
    pendingSwitchMsg.innerHTML = `Website signed in as <strong>${escapeHtml(pending.email)}</strong>. Switch extension from <strong>${escapeHtml(pending.currentEmail || "current account")}</strong>?`;
    pendingSwitchBar.classList.remove("hidden");
  } else {
    pendingSwitchBar.classList.add("hidden");
  }
}

function formatSyncTimeAgo(ts) {
  if (!ts) return "Not synced yet";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 45) return "Just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  return `${hr} hr ago`;
}

function parseWebsitesList(raw) {
  if (!raw) return [];
  return String(raw)
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function toFullSiteUrl(raw) {
  const s = String(raw || "").trim();
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

async function refreshWebStatusBadge() {
  if (!headerWebStatus) return;
  const st = await sendBg({ type: "GET_WEB_APP_STATUS" });
  if (st?.open && st.signedIn === true) {
    headerWebStatus.textContent = "Web: Signed in";
    headerWebStatus.style.background = "rgba(16,185,129,0.16)";
    headerWebStatus.style.color = "#6ee7b7";
    headerWebStatus.style.borderColor = "rgba(16,185,129,0.4)";
    headerWebStatus.setAttribute("data-tip", `Website tab (${st.origin}) is signed in${st.email ? ` as ${st.email}` : ""}.`);
  } else if (st?.open && st.signedIn === false) {
    headerWebStatus.textContent = "Web: Signed out";
    headerWebStatus.style.background = "rgba(245,158,11,0.16)";
    headerWebStatus.style.color = "#fcd34d";
    headerWebStatus.style.borderColor = "rgba(245,158,11,0.4)";
    headerWebStatus.setAttribute("data-tip", `Website tab (${st.origin}) is open but not signed in.`);
  } else {
    headerWebStatus.textContent = "Web: Closed";
    headerWebStatus.style.background = "rgba(148,163,184,0.14)";
    headerWebStatus.style.color = "#94a3b8";
    headerWebStatus.style.borderColor = "rgba(148,163,184,0.3)";
    headerWebStatus.setAttribute("data-tip", "No open SecureLifeHub website tab detected. Click App ↗ to open signed in.");
  }
}

document.getElementById("signin-guide-btn")?.addEventListener("click", () => {
  sendBg({ type: "OPEN_OFFLINE_GUIDE" });
});
document.getElementById("locked-guide-btn")?.addEventListener("click", () => {
  sendBg({ type: "OPEN_OFFLINE_GUIDE" });
});
document.getElementById("handoff-error-dismiss")?.addEventListener("click", async () => {
  await sendBg({ type: "CLEAR_HANDOFF_ERROR" });
  renderHandoffError(null);
});
document.getElementById("pending-switch-accept")?.addEventListener("click", async () => {
  const r = await sendBg({ type: "CONFIRM_PENDING_WEB_SWITCH" });
  renderPendingWebSwitch(null);
  if (r?.ok) {
    vaultItems = null;
    cardsItems = null;
    await init();
    showToast("Switched extension account");
  } else {
    showToast(r?.error || "Could not switch account", true);
  }
});
document.getElementById("pending-switch-dismiss")?.addEventListener("click", async () => {
  await sendBg({ type: "DISMISS_PENDING_WEB_SWITCH" });
  renderPendingWebSwitch(null);
});

function sendBg(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (resp) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(resp || { ok: false, error: "No response" });
      }
    });
  });
}

let toastTimer = null;
function showToast(msg, isError = false) {
  toastBar.textContent = msg;
  toastBar.style.background = isError ? "#9f1239" : "#065f46";
  toastBar.style.color = isError ? "#ffe4e6" : "#d1fae5";
  toastBar.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBar.classList.add("hidden"), 2600);
}

async function copySensitive(value, label = "Copied") {
  try {
    await navigator.clipboard.writeText(value);
    showToast(`${label} — clipboard clears in 30s`);
    if (clipboardClearTimer) clearTimeout(clipboardClearTimer);
    clipboardClearTimer = setTimeout(async () => {
      try {
        const cur = await navigator.clipboard.readText().catch(() => null);
        if (cur === null || cur === value) {
          await navigator.clipboard.writeText("");
        }
      } catch {}
    }, 30000);
  } catch {
    showToast("Could not copy to clipboard", true);
  }
}

async function copyPlain(value, label = "Copied") {
  try {
    await navigator.clipboard.writeText(value);
    showToast(label);
  } catch {
    showToast("Could not copy to clipboard", true);
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeHost(raw) {
  if (!raw) return "";
  return String(raw)
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]
    .split("?")[0]
    .split(":")[0];
}

function maskCardNumber(raw) {
  const digits = String(raw || "").replace(/\s+/g, "");
  if (!digits) return "•••• •••• •••• ••••";
  return `•••• •••• •••• ${digits.slice(-4)}`;
}

function getLetterKey(title) {
  const first = String(title || "").trim().charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

function isCardExpired(expiryRaw) {
  if (!expiryRaw) return false;
  const m = String(expiryRaw).trim().match(/^(\d{1,2})\s*[/\-]\s*(\d{2,4})$/);
  if (!m) return false;
  const month = parseInt(m[1], 10);
  let year = parseInt(m[2], 10);
  if (month < 1 || month > 12) return false;
  if (year < 100) year += 2000;
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  return year < curYear || (year === curYear && month < curMonth);
}

function buildSectionPath(item) {
  if (item.path) return item.path;
  if (item.sstab) return `/?page=type-social-security&sstab=${encodeURIComponent(item.sstab)}`;
  return `/?page=${encodeURIComponent(item.id)}`;
}

const PROD_WEB_APP_URL = "https://securelifehub.netlify.app";
const LOCAL_WEB_APP_URL = "http://localhost:3005";

function normalizeWebUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "").toLowerCase();
}

function classifyWebAppUrl(url) {
  const norm = normalizeWebUrl(url);
  if (norm === PROD_WEB_APP_URL) {
    return {
      mode: "production",
      label: "Production (Netlify)",
      badge: "Production",
      bg: "rgba(16,185,129,0.18)",
      color: "#6ee7b7",
      border: "rgba(16,185,129,0.45)",
    };
  }
  if (norm === LOCAL_WEB_APP_URL || norm === "http://127.0.0.1:3005") {
    return {
      mode: "local",
      label: "Local Dev (localhost:3005)",
      badge: "Local",
      bg: "rgba(245,158,11,0.18)",
      color: "#fcd34d",
      border: "rgba(245,158,11,0.45)",
    };
  }
  return {
    mode: "custom",
    label: "Custom address",
    badge: "Custom",
    bg: "rgba(148,163,184,0.18)",
    color: "#cbd5e1",
    border: "rgba(148,163,184,0.4)",
  };
}

function updateHeaderModeBadge(url) {
  if (!headerModeBadge) return;
  const info = classifyWebAppUrl(url);
  headerModeBadge.textContent = info.badge;
  headerModeBadge.style.background = info.bg;
  headerModeBadge.style.color = info.color;
  headerModeBadge.style.borderColor = info.border;
  headerModeBadge.setAttribute(
    "data-tip",
    `Currently using: ${info.label}. Click ⚙️ Settings to switch between Production and Local Dev.`
  );
}

function getUserPrefs() {
  return (
    authState?.userPrefs || {
      tabOrder: ["vault", "cards", "sections"],
      defaultTab: "vault",
      sectionOrder: [],
      hiddenSections: [],
      webAppUrl: authState?.webVaultUrl || PROD_WEB_APP_URL,
      lockAfterMinutes: 30,
      lockOnComputerLock: true,
    }
  );
}

function showView(name) {
  viewSignin.classList.add("hidden");
  viewLocked.classList.add("hidden");
  viewMain.classList.add("hidden");
  if (name === "signin") viewSignin.classList.remove("hidden");
  else if (name === "locked") viewLocked.classList.remove("hidden");
  else if (name === "main") viewMain.classList.remove("hidden");
}

async function detectActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) currentChromeTabId = tab.id;
    if (tab?.url && /^https?:\/\//i.test(tab.url)) {
      currentPageHost = normalizeHost(new URL(tab.url).hostname);
    } else {
      currentPageHost = "";
    }
  } catch {
    currentPageHost = "";
  }
}

// --- REUSABLE A-Z STRIP CONTROLLER (Tap + Drag + Scroll Highlight) ---
function setupAzStrip(stripEl, listEl, availableLetters) {
  if (!stripEl || !listEl) return;
  if (availableLetters.size === 0) {
    stripEl.classList.add("hidden");
    return;
  }
  stripEl.classList.remove("hidden");
  stripEl.innerHTML = "";

  const letterEls = new Map();
  let currentActive = null;

  const setActive = (letter) => {
    if (currentActive === letter) return;
    currentActive = letter;
    for (const [l, el] of letterEls.entries()) {
      el.classList.toggle("active", l === letter);
    }
  };

  const jumpToLetter = (letter) => {
    if (!availableLetters.has(letter)) return;
    const anchor = listEl.querySelector(`[data-letter-anchor="${CSS.escape(letter)}"]`);
    if (anchor) {
      anchor.scrollIntoView({ block: "start", behavior: "auto" });
      setActive(letter);
    }
  };

  for (const letter of ALPHABET) {
    const el = document.createElement("div");
    const hasItems = availableLetters.has(letter);
    el.className = `az-letter${hasItems ? "" : " dim"}`;
    el.textContent = letter;
    el.dataset.letter = letter;
    stripEl.appendChild(el);
    letterEls.set(letter, el);
  }

  const pickAtPoint = (clientY) => {
    const rect = stripEl.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
    const idx = Math.floor(ratio * ALPHABET.length);
    const letter = ALPHABET[idx];
    if (letter) jumpToLetter(letter);
  };

  let dragging = false;
  stripEl.onpointerdown = (e) => {
    dragging = true;
    try { stripEl.setPointerCapture(e.pointerId); } catch {}
    pickAtPoint(e.clientY);
  };
  stripEl.onpointermove = (e) => {
    if (!dragging) return;
    pickAtPoint(e.clientY);
  };
  stripEl.onpointerup = () => { dragging = false; };
  stripEl.onpointercancel = () => { dragging = false; };

  // Highlight active letter on scroll
  listEl.onscroll = () => {
    const anchors = Array.from(listEl.querySelectorAll("[data-letter-anchor]"));
    if (anchors.length === 0) return;
    const listTop = listEl.getBoundingClientRect().top;
    let active = anchors[0].dataset.letterAnchor;
    for (const a of anchors) {
      if (a.getBoundingClientRect().top - listTop <= 18) {
        active = a.dataset.letterAnchor;
      } else {
        break;
      }
    }
    if (active) setActive(active);
  };

  const firstAvailable = ALPHABET.find((l) => availableLetters.has(l));
  if (firstAvailable) setActive(firstAvailable);
}

// --- DYNAMIC TABS NAV ---
const TAB_TIPS = {
  vault: "Browse & search saved passwords (Top 5 Recent + A–Z strip)",
  cards: "Checkout-ready Financial Cards with expiry & 30s clipboard clear",
  sections: "Jump straight into any Core App, Quick Tool, or Social Security section",
};

function renderTabsNav() {
  const prefs = getUserPrefs();
  mainTabsNav.innerHTML = "";
  for (const tabId of prefs.tabOrder) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.tab = tabId;
    btn.setAttribute("data-tip", TAB_TIPS[tabId] || "");
    btn.textContent = TAB_LABELS[tabId] || tabId;
    const isAct = tabId === activeTab;
    btn.style.cssText = `flex:1;padding:9px 6px;border:none;border-bottom:2px solid ${
      isAct ? "#3b82f6" : "transparent"
    };background:transparent;color:${
      isAct ? "#60a5fa" : "#94a3b8"
    };font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;cursor:pointer;`;
    btn.addEventListener("click", () => switchTab(tabId));
    mainTabsNav.appendChild(btn);
  }
}

function applyRememberedLogin(res) {
  const remembered = res?.rememberedEmail || "";
  const rememberPref = res?.rememberPref !== false;
  if (signinRemember) signinRemember.checked = rememberPref;
  if (remembered && rememberPref) {
    if (!signinEmail.value) signinEmail.value = remembered;
    signinForgetBtn?.classList.remove("hidden");
  } else {
    signinForgetBtn?.classList.add("hidden");
  }
}

async function init() {
  await detectActiveTab();
  const res = await sendBg({ type: "GET_AUTH_STATE" });
  authState = res;

  if (!res?.ok || res.status === "signed_out") {
    showView("signin");
    applyRememberedLogin(res);
    if (signinEmail.value) {
      signinPassword.focus();
    } else {
      signinEmail.focus();
    }
    return;
  }

  if (res.status === "must_change_password") {
    showView("signin");
    applyRememberedLogin(res);
    signinError.textContent =
      "You must create a new password in the SecureLifeHub web app before using the extension.";
    signinError.classList.remove("hidden");
    signinOpenAppBtn.classList.remove("hidden");
    return;
  }

  if (res.status === "locked") {
    lockedEmail.textContent = res.email || "";
    unlockPassword.value = "";
    unlockError.classList.add("hidden");
    showView("locked");
    unlockPassword.focus();
    return;
  }

  headerEmail.textContent = res.email || "";
  const prefs = getUserPrefs();
  updateHeaderModeBadge(prefs.webAppUrl || res.webVaultUrl);
  renderHandoffError(res.lastHandoffError || null);
  renderPendingWebSwitch(res.pendingWebSwitch || null);
  showView("main");
  refreshWebStatusBadge();
  activeTab = prefs.defaultTab || prefs.tabOrder[0] || "vault";
  renderTabsNav();
  switchTab(activeTab);
}

// --- SIGN IN ---
signinTogglePw.addEventListener("click", () => {
  const isPw = signinPassword.type === "password";
  signinPassword.type = isPw ? "text" : "password";
  signinTogglePw.textContent = isPw ? "Hide" : "Show";
});

signinRemember?.addEventListener("change", async () => {
  const checked = signinRemember.checked;
  await sendBg({ type: "SET_REMEMBER_PREF", remember: checked });
  if (!checked) {
    signinForgetBtn?.classList.add("hidden");
  }
});

signinForgetBtn?.addEventListener("click", async () => {
  await sendBg({ type: "FORGET_REMEMBERED_LOGIN" });
  signinEmail.value = "";
  signinPassword.value = "";
  signinForgetBtn.classList.add("hidden");
  signinEmail.focus();
});

signinOpenAppBtn.addEventListener("click", () => {
  sendBg({ type: "OPEN_WEB_APP", path: "/" });
});

signinForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  signinError.classList.add("hidden");
  signinOpenAppBtn.classList.add("hidden");
  signinSubmit.disabled = true;
  signinSubmit.textContent = "Signing in...";

  const resp = await sendBg({
    type: "SIGN_IN",
    email: signinEmail.value,
    password: signinPassword.value,
    rememberLogin: signinRemember ? signinRemember.checked : true,
  });

  signinSubmit.disabled = false;
  signinSubmit.textContent = "Sign In";
  signinPassword.value = "";

  if (!resp?.ok) {
    signinError.textContent = resp?.error || "Sign-in failed.";
    signinError.classList.remove("hidden");
    if (resp?.code === "must_change_password") {
      signinOpenAppBtn.classList.remove("hidden");
    }
    return;
  }

  vaultItems = null;
  cardsItems = null;
  await init();
});

// --- UNLOCK ---
unlockForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  unlockError.classList.add("hidden");
  unlockSubmit.disabled = true;
  unlockSubmit.textContent = "Unlocking...";

  const resp = await sendBg({
    type: "UNLOCK",
    password: unlockPassword.value,
  });

  unlockSubmit.disabled = false;
  unlockSubmit.textContent = "Unlock";
  unlockPassword.value = "";

  if (!resp?.ok) {
    unlockError.textContent = resp?.error || "Incorrect password.";
    unlockError.classList.remove("hidden");
    return;
  }

  vaultItems = null;
  cardsItems = null;
  await init();
});

unlockSignoutBtn.addEventListener("click", async () => {
  await sendBg({ type: "SIGN_OUT" });
  vaultItems = null;
  cardsItems = null;
  await init();
});

// --- HEADER ACTIONS ---
document.getElementById("btn-open-app").addEventListener("click", () => {
  openWebAppPath("/");
});

document.getElementById("btn-lock").addEventListener("click", async () => {
  await sendBg({ type: "LOCK" });
  vaultItems = null;
  cardsItems = null;
  await init();
});

document.getElementById("btn-settings").addEventListener("click", () => {
  renderSettings();
  panelSettings.classList.remove("hidden");
});

document.getElementById("settings-close").addEventListener("click", () => {
  panelSettings.classList.add("hidden");
});

// --- TAB SWITCH ---
function switchTab(tab) {
  activeTab = tab;
  panelSettings.classList.add("hidden");
  panelVault.classList.add("hidden");
  panelCards.classList.add("hidden");
  panelSections.classList.add("hidden");
  renderTabsNav();

  if (tab === "vault") {
    panelVault.classList.remove("hidden");
    loadVaultTab(false);
  } else if (tab === "cards") {
    panelCards.classList.remove("hidden");
    loadCardsTab(false);
  } else {
    panelSections.classList.remove("hidden");
    renderSectionsTab();
  }
}

// --- VAULT TAB (with A-Z Strip) ---
vaultSearch.addEventListener("input", () => renderVaultList());
vaultRefresh.addEventListener("click", () => loadVaultTab(true));

async function loadVaultTab(force = false) {
  vaultDetail.classList.add("hidden");
  vaultSearchBar.classList.remove("hidden");
  vaultListWrap.classList.remove("hidden");

  if (resolveAccess(authState?.access, "passwords") === "none") {
    vaultAzStrip.classList.add("hidden");
    vaultList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">
      <div style="font-size:24px;margin-bottom:8px;">🔒</div>
      <div style="font-weight:700;color:#e2e8f0;">No access to Password Vault</div>
      <p style="margin:6px 0 0;">Contact your administrator if you need Vault access.</p>
    </div>`;
    return;
  }

  if (!force && Array.isArray(vaultItems)) {
    renderVaultList();
    return;
  }

  vaultAzStrip.classList.add("hidden");
  vaultList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">Loading vault index...</div>`;
  const resp = await sendBg({ type: "GET_VAULT_INDEX", force });
  if (!resp?.ok) {
    if (resp?.status === "locked" || resp?.status === "signed_out") {
      await init();
      return;
    }
    vaultList.innerHTML = `<div style="padding:20px;color:#fda4af;font-size:12px;">Could not load Vault: ${escapeHtml(resp?.error || "Error")}</div>`;
    return;
  }

  vaultItems = resp.items || [];
  renderVaultList();
}

function renderVaultList() {
  if (!Array.isArray(vaultItems)) return;
  const q = vaultSearch.value.trim().toLowerCase();

  const filtered = vaultItems
    .filter((item) => {
      if (!q) return true;
      return (
        String(item.title || "").toLowerCase().includes(q) ||
        String(item.username || "").toLowerCase().includes(q) ||
        String(item.website || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));

  if (filtered.length === 0) {
    vaultAzStrip.classList.add("hidden");
    vaultList.innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:12px;">
      ${q ? "No matching logins." : "Your Password Vault is empty."}
    </div>`;
    return;
  }

  const matching =
    !q && currentPageHost
      ? filtered.filter((item) => {
          const stored = normalizeHost(item.website);
          return stored && (currentPageHost === stored || currentPageHost.endsWith("." + stored));
        })
      : [];
  const matchingIds = new Set(matching.map((m) => m.id));
  const others = filtered.filter((i) => !matchingIds.has(i.id));

  vaultList.innerHTML = "";

  const createRow = (item) => {
    const row = document.createElement("button");
    row.type = "button";
    row.style.cssText =
      "width:100%;text-align:left;padding:8px 10px;margin-bottom:5px;border-radius:10px;border:1px solid #1e293b;background:#0f172a;color:#f1f5f9;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;";
    row.innerHTML = `
      <div style="min-width:0;flex:1;">
        <div style="font-size:12px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.title || "Untitled")}</div>
        <div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.username || item.website || "")}</div>
      </div>
      <span style="font-size:11px;color:#64748b;flex-shrink:0;">›</span>
    `;
    row.addEventListener("click", () => openVaultDetail(item));
    return row;
  };

  if (matching.length > 0) {
    const hdr = document.createElement("div");
    hdr.style.cssText =
      "font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#34d399;padding:4px 4px 4px;";
    hdr.textContent = `Matching ${currentPageHost} (${matching.length})`;
    vaultList.appendChild(hdr);
    for (const item of matching) vaultList.appendChild(createRow(item));
  }

  // Top 5 Most Recently Used Passwords (shown above A-Z list when not searching)
  if (!q) {
    const recentIds = Array.isArray(getUserPrefs().recentVaultIds) ? getUserPrefs().recentVaultIds : [];
    const byId = new Map(filtered.map((item) => [item.id, item]));
    const recentList = recentIds
      .map((id) => byId.get(id))
      .filter((item) => item && !matchingIds.has(item.id))
      .slice(0, 5);

    if (recentList.length > 0) {
      const recHdr = document.createElement("div");
      recHdr.style.cssText =
        "display:flex;align-items:center;justify-content:space-between;padding:6px 4px 4px;";
      recHdr.innerHTML = `
        <span style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#fbbf24;">Recent (${recentList.length})</span>
        <button type="button" id="vault-clear-recents" data-tip="Clear recent passwords list (does not delete any passwords)" style="background:none;border:none;color:#64748b;font-size:10px;font-weight:700;cursor:pointer;">Clear</button>
      `;
      recHdr.querySelector("#vault-clear-recents").addEventListener("click", async () => {
        const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { recentVaultIds: [] } });
        if (r?.ok && authState) authState.userPrefs = r.userPrefs;
        renderVaultList();
      });
      vaultList.appendChild(recHdr);
      for (const item of recentList) vaultList.appendChild(createRow(item));
    }
  }

  // Full A-Z list below Recents so the A-Z strip jumps cleanly to every letter
  const availableLetters = new Set();
  let lastLetter = null;
  for (const item of others) {
    const letter = getLetterKey(item.title);
    availableLetters.add(letter);
    if (letter !== lastLetter) {
      lastLetter = letter;
      const anchor = document.createElement("div");
      anchor.dataset.letterAnchor = letter;
      anchor.style.cssText =
        "font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;padding:6px 4px 3px;";
      anchor.textContent = letter === "#" ? "# Numbers & Symbols" : letter;
      vaultList.appendChild(anchor);
    }
    vaultList.appendChild(createRow(item));
  }

  setupAzStrip(vaultAzStrip, vaultList, availableLetters);
}

async function openVaultDetail(summary) {
  vaultSearchBar.classList.add("hidden");
  vaultListWrap.classList.add("hidden");
  vaultDetail.classList.remove("hidden");
  vaultDetail.innerHTML = `<div style="padding:20px;text-align:center;color:#94a3b8;font-size:12px;">Loading credentials...</div>`;

  const resp = await sendBg({ type: "GET_LOGIN_SECRET", id: summary.id });
  if (resp?.ok && Array.isArray(resp.recentVaultIds) && authState?.userPrefs) {
    authState.userPrefs = { ...authState.userPrefs, recentVaultIds: resp.recentVaultIds };
  }
  if (!resp?.ok || !resp.item) {
    vaultDetail.innerHTML = `<div style="padding:12px;color:#fda4af;font-size:12px;">Could not load item. <button id="vd-back-err" style="margin-left:8px;color:#93c5fd;background:none;border:none;cursor:pointer;font-weight:700;">← Back</button></div>`;
    document.getElementById("vd-back-err")?.addEventListener("click", () => {
      vaultDetail.classList.add("hidden");
      vaultSearchBar.classList.remove("hidden");
      vaultListWrap.classList.remove("hidden");
    });
    return;
  }

  const item = resp.item;
  const websites = parseWebsitesList(item.website);
  let revealed = false;

  vaultDetail.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:8px;">
      <button type="button" id="vd-back" style="padding:5px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:11px;font-weight:700;cursor:pointer;">← Back</button>
      <div style="display:flex;gap:4px;position:relative;">
        <button type="button" id="vd-fill" style="padding:6px 10px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-size:11px;font-weight:800;cursor:pointer;">Fill on Page</button>
        ${websites.length > 0 ? `<button type="button" id="vd-launch" data-tip="Open ${escapeHtml(websites[0])}" style="padding:6px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;">Open ↗</button>` : ""}
        ${websites.length > 1 ? `<button type="button" id="vd-launch-menu-btn" data-tip="Choose which saved website address to open" style="padding:6px 7px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#93c5fd;font-size:11px;font-weight:800;cursor:pointer;">▾</button>` : ""}
        ${websites.length > 1 ? `
        <div id="vd-launch-menu" class="hidden" style="position:absolute;right:0;top:34px;z-index:30;min-width:190px;max-width:260px;padding:5px;border-radius:10px;background:#020617;border:1px solid #334155;box-shadow:0 10px 24px rgba(0,0,0,0.65);display:flex;flex-direction:column;gap:3px;">
          ${websites
            .map(
              (site, idx) =>
                `<button type="button" class="vd-launch-opt" data-url="${escapeHtml(site)}" style="text-align:left;padding:6px 8px;border-radius:7px;border:none;background:transparent;color:#e2e8f0;font-size:11px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${idx === 0 ? "★ " : ""}${escapeHtml(site)}</button>`
            )
            .join("")}
        </div>` : ""}
      </div>
    </div>

    <h3 style="margin:0 0 12px;font-size:15px;font-weight:800;color:#fff;word-break:break-word;">${escapeHtml(item.title || "Untitled")}</h3>

    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Username / Email</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-size:13px;color:#f1f5f9;word-break:break-all;">${escapeHtml(item.username || "—")}</span>
          ${item.username ? `<button type="button" id="vd-copy-user" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;">Copy</button>` : ""}
        </div>
      </div>

      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Password</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span id="vd-pw-text" style="font-size:13px;font-family:monospace;color:#f1f5f9;word-break:break-all;">••••••••••••</span>
          <div style="display:flex;gap:4px;flex-shrink:0;">
            ${item.password ? `<button type="button" id="vd-reveal-pw" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;">Reveal</button>` : ""}
            ${item.password ? `<button type="button" id="vd-copy-pw" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#93c5fd;font-size:11px;font-weight:700;cursor:pointer;">Copy</button>` : ""}
          </div>
        </div>
      </div>

      ${item.website ? `
      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Website</div>
        <div style="font-size:12px;color:#93c5fd;word-break:break-all;">${escapeHtml(item.website)}</div>
      </div>` : ""}

      ${item.notes ? `
      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Notes</div>
        <div style="font-size:12px;color:#cbd5e1;white-space:pre-wrap;word-break:break-word;">${escapeHtml(item.notes)}</div>
      </div>` : ""}
    </div>
  `;

  document.getElementById("vd-back").addEventListener("click", () => {
    vaultDetail.classList.add("hidden");
    vaultSearchBar.classList.remove("hidden");
    vaultListWrap.classList.remove("hidden");
    renderVaultList();
  });

  document.getElementById("vd-copy-user")?.addEventListener("click", () => copyPlain(item.username, "Username copied"));
  document.getElementById("vd-copy-pw")?.addEventListener("click", () => copySensitive(item.password, "Password copied"));

  document.getElementById("vd-reveal-pw")?.addEventListener("click", () => {
    const span = document.getElementById("vd-pw-text");
    const btn = document.getElementById("vd-reveal-pw");
    revealed = !revealed;
    span.textContent = revealed ? item.password : "••••••••••••";
    btn.textContent = revealed ? "Hide" : "Reveal";
    if (revealTimers.has("vd-pw")) clearTimeout(revealTimers.get("vd-pw"));
    if (revealed) {
      revealTimers.set(
        "vd-pw",
        setTimeout(() => {
          revealed = false;
          if (span) span.textContent = "••••••••••••";
          if (btn) btn.textContent = "Reveal";
        }, 15000)
      );
    }
  });

  document.getElementById("vd-launch")?.addEventListener("click", () => {
    if (websites.length === 0) return;
    sendBg({ type: "OPEN_WEB_APP", url: toFullSiteUrl(websites[0]) });
  });

  document.getElementById("vd-launch-menu-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("vd-launch-menu")?.classList.toggle("hidden");
  });

  vaultDetail.querySelectorAll(".vd-launch-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-url");
      if (target) sendBg({ type: "OPEN_WEB_APP", url: toFullSiteUrl(target) });
      document.getElementById("vd-launch-menu")?.classList.add("hidden");
    });
  });

  document.getElementById("vd-fill")?.addEventListener("click", () => {
    if (!currentChromeTabId) {
      showToast("No active web page to fill", true);
      return;
    }
    chrome.tabs.sendMessage(
      currentChromeTabId,
      { action: "SLH_FILL_CREDENTIALS", username: item.username || "", password: item.password || "" },
      (r) => {
        if (chrome.runtime.lastError || !r?.ok) {
          showToast("No login form found on this page", true);
        } else {
          showToast("Filled login fields (not submitted)");
        }
      }
    );
  });
}

// --- CARDS TAB (Light list with Expiry + Expired badge, A-Z strip when long, Checkout-Order lazy detail) ---
cardsSearch.addEventListener("input", () => renderCardsList());
cardsRefresh.addEventListener("click", () => loadCardsTab(true));

async function loadCardsTab(force = false) {
  cardDetail.classList.add("hidden");
  cardsSearchBar.classList.remove("hidden");
  cardsListWrap.classList.remove("hidden");

  if (resolveAccess(authState?.access, "financial-cards") === "none") {
    cardsAzStrip.classList.add("hidden");
    cardsList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">
      <div style="font-size:24px;margin-bottom:8px;">🔒</div>
      <div style="font-weight:700;color:#e2e8f0;">No access to Financial Cards</div>
      <p style="margin:6px 0 0;">Contact your administrator if you need access.</p>
    </div>`;
    return;
  }

  if (!force && Array.isArray(cardsItems)) {
    renderCardsList();
    return;
  }

  cardsAzStrip.classList.add("hidden");
  cardsList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">Loading cards...</div>`;
  const resp = await sendBg({ type: "GET_CARDS", force });
  if (!resp?.ok) {
    if (resp?.status === "locked" || resp?.status === "signed_out") {
      await init();
      return;
    }
    cardsList.innerHTML = `<div style="padding:20px;color:#fda4af;font-size:12px;">Could not load Cards: ${escapeHtml(resp?.error || "Error")}</div>`;
    return;
  }
  cardsItems = resp.items || [];
  renderCardsList();
}

function renderCardsList() {
  if (!Array.isArray(cardsItems)) return;
  const q = cardsSearch.value.trim().toLowerCase();
  const list = cardsItems
    .filter((c) => {
      if (!q) return true;
      return (
        String(c.title || "").toLowerCase().includes(q) ||
        String(c.cardType || "").toLowerCase().includes(q) ||
        String(c.expiry || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));

  if (list.length === 0) {
    cardsAzStrip.classList.add("hidden");
    cardsList.innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:12px;">
      ${q ? "No matching cards." : "No Financial Cards saved."}
    </div>`;
    return;
  }

  const showAz = list.length >= 8;
  const availableLetters = new Set();
  let lastLetter = null;
  cardsList.innerHTML = "";

  for (const card of list) {
    const letter = getLetterKey(card.title);
    availableLetters.add(letter);
    if (showAz && letter !== lastLetter) {
      lastLetter = letter;
      const anchor = document.createElement("div");
      anchor.dataset.letterAnchor = letter;
      anchor.style.cssText =
        "font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#34d399;padding:6px 4px 3px;";
      anchor.textContent = letter === "#" ? "# Numbers & Symbols" : letter;
      cardsList.appendChild(anchor);
    }

    const expired = isCardExpired(card.expiry);
    const typeLabel = card.cardType
      ? card.cardType.charAt(0).toUpperCase() + card.cardType.slice(1)
      : "";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.style.cssText = `width:100%;text-align:left;padding:10px;margin-bottom:6px;border-radius:11px;border:1px solid ${
      expired ? "rgba(244,63,94,0.45)" : "#1e293b"
    };background:#0f172a;color:#f1f5f9;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;`;

    btn.innerHTML = `
      <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1;">
        <span style="width:28px;height:28px;border-radius:8px;background:${escapeHtml(card.cardColor || "#1e3a8a")};border:1px solid rgba(255,255,255,0.18);display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">💳</span>
        <div style="min-width:0;flex:1;">
          <div style="font-size:12px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(card.title)}</div>
          <div style="display:flex;align-items:center;gap:6px;margin-top:2px;flex-wrap:wrap;">
            ${typeLabel ? `<span style="font-size:10px;font-weight:700;color:#93c5fd;background:rgba(59,130,246,0.14);padding:1px 5px;border-radius:4px;">${escapeHtml(typeLabel)}</span>` : ""}
            ${card.expiry ? `<span style="font-size:11px;font-family:monospace;color:${expired ? "#fda4af" : "#94a3b8"};">Exp ${escapeHtml(card.expiry)}</span>` : `<span style="font-size:10px;color:#64748b;">No expiry</span>`}
            ${expired ? `<span style="font-size:9px;font-weight:900;color:#fecdd3;background:rgba(244,63,94,0.28);border:1px solid rgba(244,63,94,0.5);padding:1px 5px;border-radius:4px;text-transform:uppercase;">Expired</span>` : ""}
          </div>
        </div>
      </div>
      <span style="font-size:12px;color:#64748b;flex-shrink:0;">›</span>
    `;
    btn.addEventListener("click", () => openCardDetail(card));
    cardsList.appendChild(btn);
  }

  if (showAz) {
    setupAzStrip(cardsAzStrip, cardsList, availableLetters);
  } else {
    cardsAzStrip.classList.add("hidden");
  }
}

async function openCardDetail(summary) {
  cardsSearchBar.classList.add("hidden");
  cardsListWrap.classList.add("hidden");
  cardDetail.classList.remove("hidden");
  cardDetail.innerHTML = `<div style="padding:20px;text-align:center;color:#94a3b8;font-size:12px;">Loading card details...</div>`;

  const resp = await sendBg({ type: "GET_CARD_DETAIL", id: summary.id });
  if (!resp?.ok || !resp.item) {
    cardDetail.innerHTML = `<div style="padding:12px;color:#fda4af;font-size:12px;">Could not load card. <button id="cd-back-err" style="margin-left:8px;color:#93c5fd;background:none;border:none;cursor:pointer;font-weight:700;">← Back</button></div>`;
    document.getElementById("cd-back-err")?.addEventListener("click", () => {
      cardDetail.classList.add("hidden");
      cardsSearchBar.classList.remove("hidden");
      cardsListWrap.classList.remove("hidden");
    });
    return;
  }

  const card = resp.item;
  const m = card.item_metadata || {};
  const cardType = m.cardType || summary.cardType || "";
  const holder = m.name || m.cardholder || m.holderName || "";
  const num = m.cardNumber || m.number || "";
  const expiry = m.expiry || m.expiryDate || m.expiration || summary.expiry || "";
  const cvv = m.cvv || m.securityCode || "";
  const expired = isCardExpired(expiry);

  // Extract Billing ZIP / Address from metadata or custom_fields
  const customFields = Array.isArray(m.custom_fields) ? m.custom_fields : [];
  let billingZipOrAddr = m.billingZip || m.zip || m.billingAddress || m.billing_zip || m.billing_address || "";
  const extraCustomFields = [];
  for (const cf of customFields) {
    const lbl = String(cf?.label || "").toLowerCase();
    if (!billingZipOrAddr && (lbl.includes("zip") || lbl.includes("postal") || lbl.includes("billing"))) {
      billingZipOrAddr = cf.value || "";
    } else if (cf?.label && cf?.value) {
      extraCustomFields.push(cf);
    }
  }

  const typeLabel = cardType ? cardType.charAt(0).toUpperCase() + cardType.slice(1) + " Card" : "Payment Card";

  cardDetail.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;gap:8px;">
      <button type="button" id="cd-back" style="padding:5px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:11px;font-weight:700;cursor:pointer;">← Back</button>
      <span style="font-size:10px;font-weight:800;text-transform:uppercase;color:#34d399;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.35);padding:3px 8px;border-radius:999px;">${escapeHtml(typeLabel)}</span>
    </div>

    <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
      <span style="width:12px;height:12px;border-radius:999px;background:${escapeHtml(m.cardColor || summary.cardColor || "#1e3a8a")};border:1px solid rgba(255,255,255,0.3);flex-shrink:0;"></span>
      <h3 style="margin:0;font-size:15px;font-weight:800;color:#fff;word-break:break-word;">${escapeHtml(card.title || "Card")}</h3>
      ${expired ? `<span style="font-size:9px;font-weight:900;color:#fecdd3;background:rgba(244,63,94,0.28);border:1px solid rgba(244,63,94,0.5);padding:2px 6px;border-radius:5px;text-transform:uppercase;flex-shrink:0;">Expired</span>` : ""}
    </div>

    <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">Checkout Order (Clipboard clears in 30s)</div>

    <div id="cd-fields" style="display:flex;flex-direction:column;gap:8px;"></div>
  `;

  document.getElementById("cd-back").addEventListener("click", () => {
    cardDetail.classList.add("hidden");
    cardsSearchBar.classList.remove("hidden");
    cardsListWrap.classList.remove("hidden");
  });

  const fieldsContainer = document.getElementById("cd-fields");

  const addFieldRow = ({ label, value, maskedValue, sensitive = false, badge = "" }) => {
    const row = document.createElement("div");
    row.style.cssText =
      "padding:9px 10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;";
    let revealed = false;
    row.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:3px;">
        <span style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">${escapeHtml(label)}</span>
        ${badge}
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span class="cd-val" style="font-size:13px;font-family:${sensitive ? "monospace" : "inherit"};color:${value ? "#f1f5f9" : "#475569"};word-break:break-all;">${escapeHtml(value ? (sensitive ? maskedValue : value) : "—")}</span>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          ${sensitive && value ? `<button type="button" class="cd-reveal" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;">Reveal</button>` : ""}
          ${value ? `<button type="button" class="cd-copy" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#34d399;font-size:11px;font-weight:700;cursor:pointer;">Copy</button>` : ""}
        </div>
      </div>
    `;
    const valSpan = row.querySelector(".cd-val");
    const revBtn = row.querySelector(".cd-reveal");
    const copyBtn = row.querySelector(".cd-copy");
    if (revBtn) {
      revBtn.addEventListener("click", () => {
        revealed = !revealed;
        valSpan.textContent = revealed ? value : maskedValue;
        revBtn.textContent = revealed ? "Hide" : "Reveal";
        const key = `cd-${label}`;
        if (revealTimers.has(key)) clearTimeout(revealTimers.get(key));
        if (revealed) {
          revealTimers.set(
            key,
            setTimeout(() => {
              revealed = false;
              valSpan.textContent = maskedValue;
              revBtn.textContent = "Reveal";
            }, 15000)
          );
        }
      });
    }
    if (copyBtn) {
      copyBtn.addEventListener("click", () => copySensitive(value, `${label} copied`));
    }
    fieldsContainer.appendChild(row);
  };

  // Checkout order: 1. Name on Card, 2. Card Number, 3. Expiry Date, 4. Security Code (CVV), 5. Billing ZIP / Address
  addFieldRow({ label: "Name on Card", value: holder });
  addFieldRow({ label: "Card Number", value: num, maskedValue: maskCardNumber(num), sensitive: true });
  addFieldRow({
    label: "Expiry Date",
    value: expiry,
    badge: expired
      ? `<span style="font-size:9px;font-weight:900;color:#fecdd3;background:rgba(244,63,94,0.28);padding:1px 5px;border-radius:4px;">EXPIRED</span>`
      : "",
  });
  addFieldRow({ label: "Security Code (CVV)", value: cvv, maskedValue: "•••", sensitive: true });
  if (billingZipOrAddr) {
    addFieldRow({ label: "Billing ZIP / Address", value: billingZipOrAddr });
  }
  for (const cf of extraCustomFields) {
    addFieldRow({ label: cf.label, value: cf.value });
  }
}

// --- SECTIONS TAB (Respects per-user order & hidden sections + Core Apps / Quick Tools + Handoff) ---
function getOrderedSectionsForUser() {
  const prefs = getUserPrefs();
  const all = [
    ...CORE_APPS_REGISTRY.map((a) => ({ ...a, groupName: "Core Apps" })),
    ...QUICK_TOOLS_REGISTRY.map((a) => ({ ...a, groupName: "Quick Tools" })),
  ];
  const orderIndex = new Map();
  prefs.sectionOrder.forEach((id, idx) => orderIndex.set(id, idx));

  const sortGroup = (items) =>
    [...items].sort((a, b) => {
      const ia = orderIndex.has(a.id) ? orderIndex.get(a.id) : 9999;
      const ib = orderIndex.has(b.id) ? orderIndex.get(b.id) : 9999;
      return ia - ib;
    });

  return {
    core: sortGroup(all.filter((a) => a.groupName === "Core Apps")),
    quick: sortGroup(all.filter((a) => a.groupName === "Quick Tools")),
    hiddenSet: new Set(prefs.hiddenSections || []),
  };
}

function renderSectionsTab() {
  const access = authState?.access;
  panelSections.innerHTML = "";
  const canUse = (id) => resolveAccess(access, id) !== "none";
  const { core, quick, hiddenSet } = getOrderedSectionsForUser();

  const renderGroup = (title, apps) => {
    const visibleApps = apps.filter((app) => {
      if (hiddenSet.has(app.id)) return false;
      if (canUse(app.id)) return true;
      return (app.children || []).some((ch) => canUse(ch.parentPermId || ch.id));
    });
    if (visibleApps.length === 0) return;

    const section = document.createElement("div");
    section.style.marginBottom = "14px";

    const hdr = document.createElement("div");
    hdr.style.cssText =
      "font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;padding:4px 2px 6px;";
    hdr.textContent = `${title} (${visibleApps.length})`;
    section.appendChild(hdr);

    for (const app of visibleApps) {
      const parentAllowed = canUse(app.id);
      const accessibleChildren = (app.children || []).filter((ch) =>
        canUse(ch.parentPermId || ch.id)
      );

      const card = document.createElement("div");
      card.style.cssText =
        "margin-bottom:6px;border-radius:10px;border:1px solid #1e293b;background:#0f172a;overflow:hidden;";

      const row = document.createElement("div");
      row.style.cssText =
        "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.style.cssText =
        "flex:1;min-width:0;text-align:left;background:none;border:none;color:#f1f5f9;font-size:12px;font-weight:700;display:flex;align-items:center;gap:8px;cursor:pointer;padding:0;";
      openBtn.innerHTML = `<span>${app.icon}</span><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(app.label)}</span>`;
      openBtn.addEventListener("click", () => {
        if (!parentAllowed) return;
        if (app.inExtensionTab) {
          switchTab(app.inExtensionTab);
        } else {
          openWebAppPath(buildSectionPath(app));
        }
      });

      const rightControls = document.createElement("div");
      rightControls.style.cssText = "display:flex;align-items:center;gap:4px;flex-shrink:0;";

      let subContainer = null;
      if (accessibleChildren.length > 0) {
        const menuBtn = document.createElement("button");
        menuBtn.type = "button";
        menuBtn.textContent = `Menu (${accessibleChildren.length}) ▾`;
        menuBtn.style.cssText =
          "padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;cursor:pointer;";
        subContainer = document.createElement("div");
        subContainer.className = "hidden";
        subContainer.style.cssText =
          "border-top:1px solid #1e293b;background:#020617;padding:6px 8px;display:flex;flex-direction:column;gap:3px;";

        let lastGroup = null;
        for (const ch of accessibleChildren) {
          if (ch.group && ch.group !== lastGroup) {
            lastGroup = ch.group;
            const gLbl = document.createElement("div");
            gLbl.style.cssText =
              "font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;padding:4px 4px 1px;";
            gLbl.textContent = ch.group;
            subContainer.appendChild(gLbl);
          }
          const chBtn = document.createElement("button");
          chBtn.type = "button";
          chBtn.style.cssText =
            "width:100%;text-align:left;padding:6px 8px;border-radius:7px;border:none;background:transparent;color:#cbd5e1;font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:space-between;cursor:pointer;";
          chBtn.innerHTML = `<span>${ch.icon || "•"} ${escapeHtml(ch.label)}</span><span style="color:#64748b;font-size:10px;">${ch.inExtensionTab ? "Tab" : "↗"}</span>`;
          chBtn.addEventListener("mouseenter", () => (chBtn.style.background = "#1e293b"));
          chBtn.addEventListener("mouseleave", () => (chBtn.style.background = "transparent"));
          chBtn.addEventListener("click", () => {
            if (ch.inExtensionTab) {
              switchTab(ch.inExtensionTab);
            } else {
              openWebAppPath(buildSectionPath(ch));
            }
          });
          subContainer.appendChild(chBtn);
        }

        menuBtn.addEventListener("click", () => {
          const opening = subContainer.classList.contains("hidden");
          subContainer.classList.toggle("hidden");
          menuBtn.textContent = `Menu (${accessibleChildren.length}) ${opening ? "▴" : "▾"}`;
        });
        rightControls.appendChild(menuBtn);
      }

      if (parentAllowed) {
        const extBtn = document.createElement("button");
        extBtn.type = "button";
        extBtn.title = `Open ${app.label} in Web App`;
        extBtn.textContent = "↗";
        extBtn.style.cssText =
          "padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#93c5fd;font-size:11px;font-weight:700;cursor:pointer;";
        extBtn.addEventListener("click", () => {
          openWebAppPath(buildSectionPath(app));
        });
        rightControls.appendChild(extBtn);
      }

      row.appendChild(openBtn);
      row.appendChild(rightControls);
      card.appendChild(row);
      if (subContainer) card.appendChild(subContainer);
      section.appendChild(card);
    }

    panelSections.appendChild(section);
  };

  renderGroup("Core Apps", core);
  renderGroup("Quick Tools", quick);

  if (panelSections.children.length === 0) {
    panelSections.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">
      All sections are hidden. Open ⚙️ Settings to show them again.
    </div>`;
  }
}

// --- SETTINGS PANEL (Autofill + Web App URL + Tab Reorder/Default + Sections Reorder/Hide + Reset) ---
async function renderSettings() {
  const [{ settings }, { userPrefs }, syncStatus] = await Promise.all([
    sendBg({ type: "GET_SETTINGS" }),
    sendBg({ type: "GET_USER_PREFS" }),
    sendBg({ type: "GET_SYNC_STATUS" }),
  ]);
  if (authState && userPrefs) {
    authState.userPrefs = userPrefs;
    authState.webVaultUrl = userPrefs.webAppUrl;
  }

  const prefs = getUserPrefs();
  const autofillOn = settings?.autofillEnabled !== false;
  const ignored = Array.isArray(settings?.ignoredHosts) ? settings.ignoredHosts : [];
  const isCurrentIgnored = currentPageHost && ignored.includes(currentPageHost);
  const lockAfter = typeof prefs.lockAfterMinutes === "number" ? prefs.lockAfterMinutes : 30;
  const lockOnComp = prefs.lockOnComputerLock !== false;
  const syncStale = typeof prefs.syncStaleMinutes === "number" ? prefs.syncStaleMinutes : 15;
  const autoSignInFromWeb = prefs.autoSignInFromWeb !== false;
  const lockOnWebSignOut = prefs.lockOnWebSignOut === true;
  const syncLine = `Last synced: ${formatSyncTimeAgo(syncStatus?.lastSyncedAt)} · ${syncStatus?.vaultCount || 0} items`;
  const urlInfo = classifyWebAppUrl(prefs.webAppUrl);
  const isProdActive = urlInfo.mode === "production";
  const isLocalActive = urlInfo.mode === "local";

  const activeBtnStyle =
    "padding:5px 9px;border-radius:7px;border:1px solid #10b981;background:rgba(16,185,129,0.22);color:#6ee7b7;font-size:10px;font-weight:800;cursor:pointer;";
  const neutralBtnStyle =
    "padding:5px 9px;border-radius:7px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;cursor:pointer;";

  const { core, quick, hiddenSet } = getOrderedSectionsForUser();
  const allOrderedSections = [...core, ...quick];

  settingsBody.innerHTML = `
    <!-- Lock & Idle Security -->
    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;flex-direction:column;gap:9px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;align-items:center;gap:6px;">
          <span style="font-size:12px;font-weight:800;color:#fff;">Lock &amp; Idle Security</span>
          <span class="tip-badge" tabindex="0" data-tip="Controls when this extension locks. Chrome background restarts never lock you. Always locks when Chrome closes.">?</span>
        </div>
        <span style="font-size:10px;font-weight:800;color:#6ee7b7;">● Unlocked</span>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <label for="set-lock-after" style="font-size:11px;color:#cbd5e1;font-weight:600;">Lock after idle</label>
        <select id="set-lock-after" style="padding:5px 8px;border-radius:7px;border:1px solid #334155;background:#020617;color:#fff;font-size:11px;">
          <option value="0" ${lockAfter === 0 ? "selected" : ""}>Never while browser is open</option>
          <option value="5" ${lockAfter === 5 ? "selected" : ""}>5 minutes</option>
          <option value="15" ${lockAfter === 15 ? "selected" : ""}>15 minutes</option>
          <option value="30" ${lockAfter === 30 ? "selected" : ""}>30 minutes (Default)</option>
          <option value="60" ${lockAfter === 60 ? "selected" : ""}>60 minutes</option>
        </select>
      </div>
      <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;">
        <span style="font-size:11px;color:#cbd5e1;font-weight:600;">Lock when my computer locks</span>
        <input type="checkbox" id="set-lock-computer" ${lockOnComp ? "checked" : ""} style="width:16px;height:16px;accent-color:#3b82f6;cursor:pointer;flex-shrink:0;" />
      </label>
      <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;padding-top:6px;border-top:1px solid #1e293b;">
        <span style="font-size:11px;color:#cbd5e1;font-weight:600;">Sign in automatically from website</span>
        <input type="checkbox" id="set-auto-signin-web" ${autoSignInFromWeb ? "checked" : ""} style="width:16px;height:16px;accent-color:#3b82f6;cursor:pointer;flex-shrink:0;" />
      </label>
      <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;">
        <span style="font-size:11px;color:#cbd5e1;font-weight:600;">Also lock when I sign out of website</span>
        <input type="checkbox" id="set-lock-web-signout" ${lockOnWebSignOut ? "checked" : ""} style="width:16px;height:16px;accent-color:#3b82f6;cursor:pointer;flex-shrink:0;" />
      </label>
    </div>

    <!-- Session Cache & Delta Sync -->
    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="min-width:0;">
          <div style="font-size:12px;font-weight:800;color:#fff;">Vault Cache &amp; Sync</div>
          <div id="set-sync-line" style="font-size:11px;color:#94a3b8;margin-top:2px;">${escapeHtml(syncLine)}</div>
        </div>
        <button type="button" id="set-sync-now" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(59,130,246,0.45);background:rgba(37,99,235,0.2);color:#93c5fd;font-size:11px;font-weight:800;cursor:pointer;flex-shrink:0;">Sync now</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <label for="set-sync-stale" style="font-size:11px;color:#cbd5e1;font-weight:600;">Refresh cache after</label>
        <select id="set-sync-stale" style="padding:4px 8px;border-radius:7px;border:1px solid #334155;background:#020617;color:#fff;font-size:11px;">
          <option value="5" ${syncStale === 5 ? "selected" : ""}>5 minutes</option>
          <option value="15" ${syncStale === 15 ? "selected" : ""}>15 minutes (Default)</option>
          <option value="30" ${syncStale === 30 ? "selected" : ""}>30 minutes</option>
          <option value="60" ${syncStale === 60 ? "selected" : ""}>60 minutes</option>
        </select>
      </div>
    </div>

    <!-- Autofill -->
    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <div>
        <div style="font-size:12px;font-weight:800;color:#fff;">Autofill Field Icon</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Click-only fill inside login fields (never auto-submits).</div>
      </div>
      <input type="checkbox" id="set-autofill-toggle" ${autofillOn ? "checked" : ""} style="width:18px;height:18px;accent-color:#3b82f6;cursor:pointer;flex-shrink:0;" />
    </div>

    <!-- Web App Address -->
    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
        <span style="font-size:12px;font-weight:800;color:#fff;">Web App Address</span>
        <span class="tip-badge" tabindex="0" data-tip="Chooses which SLH web app opens when you click App or a section. Production is for everyday use; Local Dev is only when running localhost:3005.">?</span>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" id="set-preset-prod" style="${isProdActive ? activeBtnStyle : neutralBtnStyle}">${isProdActive ? "✓ " : ""}Production (Netlify)</button>
        <button type="button" id="set-preset-local" style="${isLocalActive ? activeBtnStyle : neutralBtnStyle}">${isLocalActive ? "✓ " : ""}Local Dev (localhost:3005)</button>
      </div>
      <div id="set-url-status" style="font-size:11px;color:#cbd5e1;display:flex;align-items:center;gap:6px;">
        <span style="color:#94a3b8;">Currently using:</span>
        <strong style="color:${urlInfo.color};">${escapeHtml(urlInfo.label)}</strong>
      </div>
      <div style="display:flex;gap:6px;">
        <input id="set-webapp-url" type="url" value="${escapeHtml(prefs.webAppUrl)}" placeholder="https://securelifehub.netlify.app"
          style="flex:1;padding:7px 9px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;font-size:11px;outline:none;" />
        <button type="button" id="set-save-url"
          style="padding:6px 10px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-size:11px;font-weight:700;cursor:pointer;">Save</button>
      </div>
    </div>

    <!-- Tabs Order & Default Tab -->
    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span style="font-size:12px;font-weight:800;color:#fff;">Tabs Order &amp; Opening Tab</span>
        <select id="set-default-tab" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#020617;color:#fff;font-size:11px;">
          ${prefs.tabOrder
            .map((t) => `<option value="${t}" ${prefs.defaultTab === t ? "selected" : ""}>Open ${TAB_LABELS[t]} first</option>`)
            .join("")}
        </select>
      </div>
      <div id="set-tabs-list" style="display:flex;flex-direction:column;gap:5px;"></div>
    </div>

    <!-- Sections Order & Visibility -->
    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <span style="font-size:12px;font-weight:800;color:#fff;">Sections Order &amp; Visibility</span>
        <button type="button" id="set-reset-layout"
          style="padding:4px 8px;border-radius:6px;border:1px solid rgba(251,191,36,0.4);background:rgba(251,191,36,0.12);color:#fde68a;font-size:10px;font-weight:700;cursor:pointer;">Reset to Default</button>
      </div>
      <div id="set-sections-list" style="display:flex;flex-direction:column;gap:4px;max-height:200px;overflow-y:auto;"></div>
    </div>

    ${currentPageHost ? `
    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <div style="min-width:0;">
        <div style="font-size:12px;font-weight:800;color:#fff;">Current site</div>
        <div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(currentPageHost)}</div>
      </div>
      <button type="button" id="set-toggle-site"
        style="padding:6px 10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:${isCurrentIgnored ? "#34d399" : "#fda4af"};font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;">
        ${isCurrentIgnored ? "Re-enable" : "Never show here"}
      </button>
    </div>` : ""}

    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;">
      <div style="font-size:12px;font-weight:800;color:#fff;margin-bottom:6px;">Ignored Sites (${ignored.length})</div>
      <div id="set-ignored-list" style="display:flex;flex-direction:column;gap:5px;">
        ${ignored.length === 0 ? `<div style="font-size:11px;color:#64748b;">No ignored sites.</div>` : ""}
      </div>
    </div>

    <div style="padding:11px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;font-size:11px;color:#94a3b8;line-height:1.5;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
        <div><strong style="color:#e2e8f0;">Version:</strong> ${APP_VERSION}</div>
        <button type="button" id="set-install-help-btn" title="Step-by-step install and update instructions"
          style="padding:3px 8px;border-radius:999px;border:1px solid rgba(96,165,250,0.45);background:rgba(59,130,246,0.16);color:#93c5fd;font-size:10px;font-weight:800;cursor:pointer;">? Install &amp; Update Help</button>
      </div>
      <div><strong style="color:#e2e8f0;">Auto-Lock:</strong> ${lockAfter > 0 ? `${lockAfter} min idle` : "Never while browser is open"}${lockOnComp ? " • locks on computer lock" : ""}</div>
      <div><strong style="color:#e2e8f0;">Storage:</strong> Session &amp; lock state in chrome.storage.session only; non-secret prefs per user</div>
      <div id="set-install-help-box" class="hidden" style="margin-top:8px;padding:9px;border-radius:9px;background:#020617;border:1px solid #334155;color:#cbd5e1;font-size:11px;line-height:1.5;">
        <div style="font-weight:800;color:#93c5fd;margin-bottom:4px;">Quick Summary (Install &amp; Update)</div>
        <ol style="margin:0 0 8px 16px;padding:0;">
          <li>Unzip <strong>SLH-Extension-v${escapeHtml(manifest.version)}.zip</strong> to a permanent folder.</li>
          <li>Open <strong>chrome://extensions</strong>, turn ON <strong>Developer mode</strong>, click <strong>Load unpacked</strong>, and pick the folder (or replace files &amp; click <strong>Reload ↻</strong> to update).</li>
          <li>Pin SecureLifeHub and sign in with your SLH email &amp; login password.</li>
        </ol>
        <div style="font-weight:800;color:#fcd34d;margin-bottom:3px;">Production vs Local Dev</div>
        <p style="margin:0 0 8px;">Use <strong>Production (Netlify)</strong> for everyday browsing. Use <strong>Local Dev (localhost:3005)</strong> only while running <code>npm run dev</code> on this PC. Both share your same Supabase database.</p>
        <button type="button" id="set-open-full-guide"
          style="width:100%;padding:7px 10px;border-radius:8px;border:1px solid rgba(96,165,250,0.45);background:rgba(37,99,235,0.22);color:#bfdbfe;font-size:11px;font-weight:800;cursor:pointer;">
          📖 Open Full Guide (Offline &amp; Printable)
        </button>
      </div>
    </div>

    <button type="button" id="set-signout"
      style="width:100%;padding:10px;border-radius:10px;border:1px solid rgba(244,63,94,0.4);background:rgba(244,63,94,0.14);color:#fecdd3;font-size:12px;font-weight:800;cursor:pointer;">
      Sign Out
    </button>
  `;

  // Populate Tabs Reorder rows
  const tabsListEl = document.getElementById("set-tabs-list");
  prefs.tabOrder.forEach((tabId, idx) => {
    const row = document.createElement("div");
    row.style.cssText =
      "display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:8px;background:#020617;border:1px solid #1e293b;font-size:11px;";
    row.innerHTML = `
      <span style="font-weight:700;color:#e2e8f0;">${TAB_LABELS[tabId]}</span>
      <div style="display:flex;gap:4px;">
        <button type="button" class="mv-up" ${idx === 0 ? "disabled" : ""} style="padding:2px 7px;border-radius:5px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;cursor:pointer;opacity:${idx === 0 ? "0.35" : "1"};">↑</button>
        <button type="button" class="mv-dn" ${idx === prefs.tabOrder.length - 1 ? "disabled" : ""} style="padding:2px 7px;border-radius:5px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;cursor:pointer;opacity:${idx === prefs.tabOrder.length - 1 ? "0.35" : "1"};">↓</button>
      </div>
    `;
    const moveTab = async (dir) => {
      const next = [...prefs.tabOrder];
      const t = idx + dir;
      if (t < 0 || t >= next.length) return;
      [next[idx], next[t]] = [next[t], next[idx]];
      const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { tabOrder: next } });
      if (r?.ok) authState.userPrefs = r.userPrefs;
      renderTabsNav();
      renderSettings();
    };
    row.querySelector(".mv-up").addEventListener("click", () => moveTab(-1));
    row.querySelector(".mv-dn").addEventListener("click", () => moveTab(1));
    tabsListEl.appendChild(row);
  });

  // Populate Sections Reorder & Hide rows
  const sectionsListEl = document.getElementById("set-sections-list");
  const currentIds = allOrderedSections.map((s) => s.id);
  allOrderedSections.forEach((sec, idx) => {
    const isHidden = hiddenSet.has(sec.id);
    const row = document.createElement("div");
    row.style.cssText =
      "display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:8px;background:#020617;border:1px solid #1e293b;font-size:11px;";
    row.innerHTML = `
      <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${isHidden ? "#64748b" : "#e2e8f0"};text-decoration:${isHidden ? "line-through" : "none"};">
        ${sec.icon} ${escapeHtml(sec.label)}
      </span>
      <div style="display:flex;gap:3px;flex-shrink:0;">
        <button type="button" class="sec-up" ${idx === 0 ? "disabled" : ""} style="padding:2px 6px;border-radius:5px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;cursor:pointer;opacity:${idx === 0 ? "0.35" : "1"};">↑</button>
        <button type="button" class="sec-dn" ${idx === allOrderedSections.length - 1 ? "disabled" : ""} style="padding:2px 6px;border-radius:5px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;cursor:pointer;opacity:${idx === allOrderedSections.length - 1 ? "0.35" : "1"};">↓</button>
        <button type="button" class="sec-eye" title="${isHidden ? "Show" : "Hide"}" style="padding:2px 6px;border-radius:5px;border:1px solid #334155;background:#1e293b;color:${isHidden ? "#fbbf24" : "#94a3b8"};cursor:pointer;">${isHidden ? "Show" : "Hide"}</button>
      </div>
    `;
    const moveSec = async (dir) => {
      const next = [...currentIds];
      const t = idx + dir;
      if (t < 0 || t >= next.length) return;
      [next[idx], next[t]] = [next[t], next[idx]];
      const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { sectionOrder: next } });
      if (r?.ok) authState.userPrefs = r.userPrefs;
      if (activeTab === "sections") renderSectionsTab();
      renderSettings();
    };
    row.querySelector(".sec-up").addEventListener("click", () => moveSec(-1));
    row.querySelector(".sec-dn").addEventListener("click", () => moveSec(1));
    row.querySelector(".sec-eye").addEventListener("click", async () => {
      const nextHidden = isHidden
        ? prefs.hiddenSections.filter((x) => x !== sec.id)
        : [...prefs.hiddenSections, sec.id];
      const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { hiddenSections: nextHidden } });
      if (r?.ok) authState.userPrefs = r.userPrefs;
      if (activeTab === "sections") renderSectionsTab();
      renderSettings();
    });
    sectionsListEl.appendChild(row);
  });

  // Wire settings handlers
  document.getElementById("set-lock-after")?.addEventListener("change", async (e) => {
    const mins = Number(e.target.value);
    const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { lockAfterMinutes: mins } });
    if (r?.ok) {
      authState.userPrefs = r.userPrefs;
      showToast(mins === 0 ? "Auto-lock set to Never while browser is open" : `Auto-lock set to ${mins} minutes`);
      renderSettings();
    }
  });

  document.getElementById("set-lock-computer")?.addEventListener("change", async (e) => {
    const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { lockOnComputerLock: e.target.checked } });
    if (r?.ok) {
      authState.userPrefs = r.userPrefs;
      showToast(e.target.checked ? "Will lock when your computer locks" : "Computer-lock trigger turned off");
      renderSettings();
    }
  });

  document.getElementById("set-auto-signin-web")?.addEventListener("change", async (e) => {
    const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { autoSignInFromWeb: e.target.checked } });
    if (r?.ok) {
      authState.userPrefs = r.userPrefs;
      showToast(e.target.checked ? "Auto sign-in from website enabled" : "Auto sign-in from website turned off");
    }
  });

  document.getElementById("set-lock-web-signout")?.addEventListener("change", async (e) => {
    const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { lockOnWebSignOut: e.target.checked } });
    if (r?.ok) {
      authState.userPrefs = r.userPrefs;
      showToast(e.target.checked ? "Will lock when you sign out of website" : "Website sign-out won't lock extension");
    }
  });

  document.getElementById("set-sync-stale")?.addEventListener("change", async (e) => {
    const mins = Number(e.target.value);
    const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { syncStaleMinutes: mins } });
    if (r?.ok) {
      authState.userPrefs = r.userPrefs;
      showToast(`Cache refresh window set to ${mins} min`);
    }
  });

  document.getElementById("set-sync-now")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Syncing...";
    const r = await sendBg({ type: "SYNC_NOW" });
    btn.disabled = false;
    btn.textContent = "Sync now";
    if (r?.ok) {
      vaultItems = null;
      cardsItems = null;
      showToast(`Synced ${r.vaultCount} items${typeof r.deltaCount === "number" ? ` (${r.deltaCount} updated)` : ""}`);
      renderSettings();
    } else {
      showToast(r?.error || "Sync failed", true);
    }
  });

  document.getElementById("set-autofill-toggle").addEventListener("change", async (e) => {
    await sendBg({ type: "UPDATE_SETTINGS", patch: { autofillEnabled: e.target.checked } });
    showToast(e.target.checked ? "Autofill enabled" : "Autofill paused");
  });

  const saveUrl = async (val) => {
    const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { webAppUrl: val } });
    if (r?.ok) {
      authState.userPrefs = r.userPrefs;
      authState.webVaultUrl = r.userPrefs.webAppUrl;
      updateHeaderModeBadge(r.userPrefs.webAppUrl);
      const info = classifyWebAppUrl(r.userPrefs.webAppUrl);
      showToast(`Web App set to ${info.label}`);
      renderSettings();
    }
  };
  document.getElementById("set-save-url").addEventListener("click", () => {
    saveUrl(document.getElementById("set-webapp-url").value);
  });
  document.getElementById("set-preset-prod").addEventListener("click", () => saveUrl(PROD_WEB_APP_URL));
  document.getElementById("set-preset-local").addEventListener("click", () => saveUrl(LOCAL_WEB_APP_URL));

  document.getElementById("set-default-tab").addEventListener("change", async (e) => {
    const r = await sendBg({ type: "SAVE_USER_PREFS", patch: { defaultTab: e.target.value } });
    if (r?.ok) authState.userPrefs = r.userPrefs;
    showToast(`Opening tab set to ${TAB_LABELS[e.target.value]}`);
  });

  document.getElementById("set-reset-layout").addEventListener("click", async () => {
    const r = await sendBg({ type: "RESET_USER_PREFS" });
    if (r?.ok) {
      authState.userPrefs = r.userPrefs;
      authState.webVaultUrl = r.userPrefs.webAppUrl;
      updateHeaderModeBadge(r.userPrefs.webAppUrl);
      renderTabsNav();
      if (activeTab === "sections") renderSectionsTab();
      showToast("Extension layout reset to defaults");
      renderSettings();
    }
  });

  document.getElementById("set-toggle-site")?.addEventListener("click", async () => {
    await sendBg({
      type: isCurrentIgnored ? "UNIGNORE_HOST" : "IGNORE_HOST",
      hostname: currentPageHost,
    });
    showToast(isCurrentIgnored ? `Re-enabled on ${currentPageHost}` : `Hidden on ${currentPageHost}`);
    renderSettings();
  });

  const ignoredListEl = document.getElementById("set-ignored-list");
  for (const host of ignored) {
    const row = document.createElement("div");
    row.style.cssText =
      "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:7px;background:#020617;font-size:11px;";
    row.innerHTML = `<span style="color:#cbd5e1;">${escapeHtml(host)}</span><button type="button" style="background:none;border:none;color:#93c5fd;font-size:11px;font-weight:700;cursor:pointer;">Remove</button>`;
    row.querySelector("button").addEventListener("click", async () => {
      await sendBg({ type: "UNIGNORE_HOST", hostname: host });
      renderSettings();
    });
    ignoredListEl.appendChild(row);
  }

  document.getElementById("set-install-help-btn")?.addEventListener("click", () => {
    document.getElementById("set-install-help-box")?.classList.toggle("hidden");
  });

  document.getElementById("set-open-full-guide")?.addEventListener("click", () => {
    sendBg({ type: "OPEN_OFFLINE_GUIDE" });
  });

  document.getElementById("set-signout").addEventListener("click", async () => {
    await sendBg({ type: "SIGN_OUT" });
    vaultItems = null;
    cardsItems = null;
    panelSettings.classList.add("hidden");
    await init();
  });
}

init();
