import {
  CORE_APPS_REGISTRY,
  QUICK_TOOLS_REGISTRY,
  buildWebAppUrl,
  resolveAccess,
} from "./sections-registry.js";

const manifest = chrome.runtime.getManifest();
const APP_VERSION = `v${manifest.version}`;

let authState = null; // { status, access, email, autoLockMinutes, settings, webVaultUrl }
let activeTab = "vault";
let currentPageHost = "";
let currentChromeTabId = null;

let vaultItems = null; // lazy-loaded when Vault tab opens
let cardsItems = null; // lazy-loaded when Cards tab opens
let clipboardClearTimer = null;
const revealTimers = new Map();

// DOM references
const viewSignin = document.getElementById("view-signin");
const viewLocked = document.getElementById("view-locked");
const viewMain = document.getElementById("view-main");

const signinVersion = document.getElementById("signin-version");
const headerVersion = document.getElementById("header-version");
const headerEmail = document.getElementById("header-email");
const lockedEmail = document.getElementById("locked-email");

const signinForm = document.getElementById("signin-form");
const signinEmail = document.getElementById("signin-email");
const signinPassword = document.getElementById("signin-password");
const signinTogglePw = document.getElementById("signin-toggle-pw");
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

const vaultSearch = document.getElementById("vault-search");
const vaultRefresh = document.getElementById("vault-refresh");
const vaultList = document.getElementById("vault-list");
const vaultDetail = document.getElementById("vault-detail");

const cardsSearch = document.getElementById("cards-search");
const cardsRefresh = document.getElementById("cards-refresh");
const cardsList = document.getElementById("cards-list");

signinVersion.textContent = APP_VERSION;
headerVersion.textContent = APP_VERSION;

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
  const last4 = digits.slice(-4);
  return `•••• •••• •••• ${last4}`;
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

async function init() {
  await detectActiveTab();
  const res = await sendBg({ type: "GET_AUTH_STATE" });
  authState = res;

  if (!res?.ok || res.status === "signed_out") {
    showView("signin");
    signinEmail.focus();
    return;
  }

  if (res.status === "must_change_password") {
    showView("signin");
    signinError.textContent = "You must create a new password in the SecureLifeHub web app before using the extension.";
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

  // Authenticated
  headerEmail.textContent = res.email || "";
  showView("main");
  switchTab("vault");
}

// --- SIGN IN ---
signinTogglePw.addEventListener("click", () => {
  const isPw = signinPassword.type === "password";
  signinPassword.type = isPw ? "text" : "password";
  signinTogglePw.textContent = isPw ? "Hide" : "Show";
});

signinOpenAppBtn.addEventListener("click", () => {
  sendBg({ type: "OPEN_WEB_APP", url: authState?.webVaultUrl });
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
  });

  signinSubmit.disabled = false;
  signinSubmit.textContent = "Sign In";
  signinPassword.value = ""; // never keep password in DOM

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
  showView("signin");
});

// --- HEADER ACTIONS ---
document.getElementById("btn-open-app").addEventListener("click", () => {
  sendBg({ type: "OPEN_WEB_APP", url: authState?.webVaultUrl });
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

// --- TABS ---
document.querySelectorAll("nav button[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

function switchTab(tab) {
  activeTab = tab;
  panelSettings.classList.add("hidden");
  panelVault.classList.add("hidden");
  panelCards.classList.add("hidden");
  panelSections.classList.add("hidden");

  document.querySelectorAll("nav button[data-tab]").forEach((btn) => {
    const isAct = btn.dataset.tab === tab;
    btn.style.color = isAct ? "#60a5fa" : "#94a3b8";
    btn.style.borderBottomColor = isAct ? "#3b82f6" : "transparent";
  });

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

// --- VAULT TAB ---
vaultSearch.addEventListener("input", () => renderVaultList());
vaultRefresh.addEventListener("click", () => loadVaultTab(true));

async function loadVaultTab(force = false) {
  vaultDetail.classList.add("hidden");
  vaultList.classList.remove("hidden");

  if (resolveAccess(authState?.access, "passwords") === "none") {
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

  const filtered = vaultItems.filter((item) => {
    if (!q) return true;
    return (
      String(item.title || "").toLowerCase().includes(q) ||
      String(item.username || "").toLowerCase().includes(q) ||
      String(item.website || "").toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    vaultList.innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:12px;">
      ${q ? "No matching logins." : "Your Password Vault is empty."}
    </div>`;
    return;
  }

  // Split into Matching this site (when no search query) + All Logins
  const matching = !q && currentPageHost
    ? filtered.filter((item) => {
        const stored = normalizeHost(item.website);
        return stored && (currentPageHost === stored || currentPageHost.endsWith("." + stored));
      })
    : [];
  const matchingIds = new Set(matching.map((m) => m.id));
  const others = filtered.filter((i) => !matchingIds.has(i.id));

  vaultList.innerHTML = "";

  const appendGroup = (title, list) => {
    if (list.length === 0) return;
    const hdr = document.createElement("div");
    hdr.style.cssText = "font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;padding:6px 4px 4px;";
    hdr.textContent = `${title} (${list.length})`;
    vaultList.appendChild(hdr);

    for (const item of list.slice(0, 120)) {
      const row = document.createElement("button");
      row.type = "button";
      row.style.cssText =
        "width:100%;text-align:left;padding:9px 10px;margin-bottom:5px;border-radius:10px;border:1px solid #1e293b;background:#0f172a;color:#f1f5f9;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;";
      row.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div style="font-size:12px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.title || "Untitled")}</div>
          <div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.username || item.website || "")}</div>
        </div>
        <span style="font-size:11px;color:#64748b;flex-shrink:0;">›</span>
      `;
      row.addEventListener("click", () => openVaultDetail(item));
      vaultList.appendChild(row);
    }
    if (list.length > 120) {
      const note = document.createElement("div");
      note.style.cssText = "font-size:11px;color:#64748b;text-align:center;padding:6px;";
      note.textContent = `Showing first 120 of ${list.length} — use Search to narrow results.`;
      vaultList.appendChild(note);
    }
  };

  if (matching.length > 0) appendGroup(`Matching ${currentPageHost}`, matching);
  appendGroup(matching.length > 0 ? "All Logins" : "Vault Logins", others);
}

async function openVaultDetail(summary) {
  vaultList.classList.add("hidden");
  vaultDetail.classList.remove("hidden");
  vaultDetail.innerHTML = `<div style="padding:20px;text-align:center;color:#94a3b8;font-size:12px;">Loading credentials...</div>`;

  const resp = await sendBg({ type: "GET_LOGIN_SECRET", id: summary.id });
  if (!resp?.ok || !resp.item) {
    vaultDetail.innerHTML = `<div style="padding:12px;color:#fda4af;font-size:12px;">Could not load item. <button id="vd-back-err" style="margin-left:8px;color:#93c5fd;background:none;border:none;cursor:pointer;font-weight:700;">← Back</button></div>`;
    document.getElementById("vd-back-err")?.addEventListener("click", () => {
      vaultDetail.classList.add("hidden");
      vaultList.classList.remove("hidden");
    });
    return;
  }

  const item = resp.item;
  let revealed = false;

  vaultDetail.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:8px;">
      <button type="button" id="vd-back" style="padding:5px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:11px;font-weight:700;cursor:pointer;">← Back</button>
      <div style="display:flex;gap:6px;">
        <button type="button" id="vd-fill" style="padding:6px 10px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-size:11px;font-weight:800;cursor:pointer;">Fill on Page</button>
        ${item.website ? `<button type="button" id="vd-launch" style="padding:6px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;">Open ↗</button>` : ""}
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
    vaultList.classList.remove("hidden");
  });

  document.getElementById("vd-copy-user")?.addEventListener("click", () => {
    copyPlain(item.username, "Username copied");
  });

  document.getElementById("vd-copy-pw")?.addEventListener("click", () => {
    copySensitive(item.password, "Password copied");
  });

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
    const url = /^https?:\/\//i.test(item.website) ? item.website : `https://${item.website}`;
    sendBg({ type: "OPEN_WEB_APP", url });
  });

  document.getElementById("vd-fill")?.addEventListener("click", async () => {
    if (!currentChromeTabId) {
      showToast("No active web page to fill", true);
      return;
    }
    chrome.tabs.sendMessage(
      currentChromeTabId,
      { action: "SLH_FILL_CREDENTIALS", username: item.username || "", password: item.password || "" },
      (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) {
          showToast("No login form found on this page", true);
        } else {
          showToast("Filled login fields (not submitted)");
        }
      }
    );
  });
}

// --- CARDS TAB ---
cardsSearch.addEventListener("input", () => renderCardsList());
cardsRefresh.addEventListener("click", () => loadCardsTab(true));

async function loadCardsTab(force = false) {
  if (resolveAccess(authState?.access, "financial-cards") === "none") {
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
  const list = cardsItems.filter((c) => {
    if (!q) return true;
    const m = c.item_metadata || {};
    return (
      String(c.title || "").toLowerCase().includes(q) ||
      String(m.bank || m.issuer || "").toLowerCase().includes(q) ||
      String(m.cardNumber || "").slice(-4).includes(q)
    );
  });

  if (list.length === 0) {
    cardsList.innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:12px;">
      ${q ? "No matching cards." : "No Financial Cards saved."}
    </div>`;
    return;
  }

  cardsList.innerHTML = "";
  for (const card of list) {
    const m = card.item_metadata || {};
    const num = m.cardNumber || m.number || "";
    const cvv = m.cvv || m.securityCode || "";
    const exp = m.expiry || m.expiration || "";
    const holder = m.name || m.cardholder || "";

    const el = document.createElement("div");
    el.style.cssText =
      "padding:12px;margin-bottom:8px;border-radius:12px;border:1px solid #1e293b;background:#0f172a;display:flex;flex-direction:column;gap:8px;";

    let numRevealed = false;
    let cvvRevealed = false;

    el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="font-size:13px;font-weight:800;color:#fff;word-break:break-word;">💳 ${escapeHtml(card.title || "Card")}</div>
        ${exp ? `<span style="font-size:11px;color:#94a3b8;font-family:monospace;flex-shrink:0;">Exp ${escapeHtml(exp)}</span>` : ""}
      </div>
      ${holder ? `<div style="font-size:11px;color:#94a3b8;">${escapeHtml(holder)}</div>` : ""}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 9px;border-radius:8px;background:#020617;border:1px solid #1e293b;">
        <span class="card-num-val" style="font-size:12px;font-family:monospace;color:#e2e8f0;letter-spacing:0.05em;">${escapeHtml(maskCardNumber(num))}</span>
        <div style="display:flex;gap:4px;">
          ${num ? `<button type="button" class="card-num-reveal" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;cursor:pointer;">Reveal</button>` : ""}
          ${num ? `<button type="button" class="card-num-copy" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#34d399;font-size:10px;font-weight:700;cursor:pointer;">Copy</button>` : ""}
        </div>
      </div>
      ${cvv ? `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 9px;border-radius:8px;background:#020617;border:1px solid #1e293b;">
        <span style="font-size:11px;color:#94a3b8;">CVV: <strong class="card-cvv-val" style="color:#e2e8f0;font-family:monospace;">•••</strong></span>
        <div style="display:flex;gap:4px;">
          <button type="button" class="card-cvv-reveal" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;cursor:pointer;">Reveal</button>
          <button type="button" class="card-cvv-copy" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#34d399;font-size:10px;font-weight:700;cursor:pointer;">Copy</button>
        </div>
      </div>` : ""}
    `;

    const numSpan = el.querySelector(".card-num-val");
    const numRevBtn = el.querySelector(".card-num-reveal");
    const numCopyBtn = el.querySelector(".card-num-copy");
    if (numRevBtn) {
      numRevBtn.addEventListener("click", () => {
        numRevealed = !numRevealed;
        numSpan.textContent = numRevealed ? num : maskCardNumber(num);
        numRevBtn.textContent = numRevealed ? "Hide" : "Reveal";
        if (numRevealed) {
          setTimeout(() => {
            numRevealed = false;
            numSpan.textContent = maskCardNumber(num);
            numRevBtn.textContent = "Reveal";
          }, 15000);
        }
      });
    }
    if (numCopyBtn) {
      numCopyBtn.addEventListener("click", () => copySensitive(num, "Card number copied"));
    }

    const cvvSpan = el.querySelector(".card-cvv-val");
    const cvvRevBtn = el.querySelector(".card-cvv-reveal");
    const cvvCopyBtn = el.querySelector(".card-cvv-copy");
    if (cvvRevBtn) {
      cvvRevBtn.addEventListener("click", () => {
        cvvRevealed = !cvvRevealed;
        cvvSpan.textContent = cvvRevealed ? cvv : "•••";
        cvvRevBtn.textContent = cvvRevealed ? "Hide" : "Reveal";
        if (cvvRevealed) {
          setTimeout(() => {
            cvvRevealed = false;
            cvvSpan.textContent = "•••";
            cvvRevBtn.textContent = "Reveal";
          }, 15000);
        }
      });
    }
    if (cvvCopyBtn) {
      cvvCopyBtn.addEventListener("click", () => copySensitive(cvv, "CVV copied"));
    }

    cardsList.appendChild(el);
  }
}

// --- SECTIONS TAB (Core Apps + Quick Tools + Merged & Social Security sub-sections) ---
function renderSectionsTab() {
  const access = authState?.access;
  const baseUrl = authState?.webVaultUrl;
  panelSections.innerHTML = "";

  const canUse = (id) => resolveAccess(access, id) !== "none";

  const renderGroup = (title, apps) => {
    const visibleApps = apps.filter((app) => {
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
          sendBg({ type: "OPEN_WEB_APP", url: buildWebAppUrl(baseUrl, app) });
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
              sendBg({ type: "OPEN_WEB_APP", url: buildWebAppUrl(baseUrl, ch) });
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
          sendBg({ type: "OPEN_WEB_APP", url: buildWebAppUrl(baseUrl, app) });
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

  renderGroup("Core Apps", CORE_APPS_REGISTRY);
  renderGroup("Quick Tools", QUICK_TOOLS_REGISTRY);
}

// --- SETTINGS PANEL ---
async function renderSettings() {
  const { settings } = await sendBg({ type: "GET_SETTINGS" });
  const autofillOn = settings?.autofillEnabled !== false;
  const ignored = Array.isArray(settings?.ignoredHosts) ? settings.ignoredHosts : [];
  const isCurrentIgnored = currentPageHost && ignored.includes(currentPageHost);

  settingsBody.innerHTML = `
    <div style="padding:12px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <div>
        <div style="font-size:12px;font-weight:800;color:#fff;">Autofill Field Icon</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Show SLH icon inside login fields (fills only when clicked, never auto-submits).</div>
      </div>
      <input type="checkbox" id="set-autofill-toggle" ${autofillOn ? "checked" : ""} style="width:18px;height:18px;accent-color:#3b82f6;cursor:pointer;flex-shrink:0;" />
    </div>

    ${currentPageHost ? `
    <div style="padding:12px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <div style="min-width:0;">
        <div style="font-size:12px;font-weight:800;color:#fff;">Current site</div>
        <div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(currentPageHost)}</div>
      </div>
      <button type="button" id="set-toggle-site"
        style="padding:6px 10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:${isCurrentIgnored ? "#34d399" : "#fda4af"};font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;">
        ${isCurrentIgnored ? "Re-enable on this site" : "Never show on this site"}
      </button>
    </div>` : ""}

    <div style="padding:12px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;">
      <div style="font-size:12px;font-weight:800;color:#fff;margin-bottom:6px;">Ignored Sites (${ignored.length})</div>
      <div id="set-ignored-list" style="display:flex;flex-direction:column;gap:5px;">
        ${ignored.length === 0 ? `<div style="font-size:11px;color:#64748b;">No ignored sites.</div>` : ""}
      </div>
    </div>

    <div style="padding:12px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;font-size:11px;color:#94a3b8;line-height:1.5;">
      <div><strong style="color:#e2e8f0;">Version:</strong> ${APP_VERSION}</div>
      <div><strong style="color:#e2e8f0;">Auto-Lock:</strong> ${authState?.autoLockMinutes > 0 ? `${authState.autoLockMinutes} min (from SLH Settings)` : "Disabled"}</div>
      <div><strong style="color:#e2e8f0;">Storage:</strong> Session-only (clears on browser close)</div>
    </div>

    <button type="button" id="set-signout"
      style="width:100%;padding:10px;border-radius:10px;border:1px solid rgba(244,63,94,0.4);background:rgba(244,63,94,0.14);color:#fecdd3;font-size:12px;font-weight:800;cursor:pointer;">
      Sign Out
    </button>
  `;

  document.getElementById("set-autofill-toggle").addEventListener("change", async (e) => {
    await sendBg({ type: "UPDATE_SETTINGS", patch: { autofillEnabled: e.target.checked } });
    showToast(e.target.checked ? "Autofill enabled" : "Autofill paused");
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

  document.getElementById("set-signout").addEventListener("click", async () => {
    await sendBg({ type: "SIGN_OUT" });
    vaultItems = null;
    cardsItems = null;
    panelSettings.classList.add("hidden");
    showView("signin");
  });
}

init();
