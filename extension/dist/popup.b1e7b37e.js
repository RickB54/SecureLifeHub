// Mirrors SLH Core Apps / Quick Tools layout, merged Menu apps, Social Security sub-sections,
// and the exact 22-allowed / 4-denied App Access Control defaults.
const $67407b348d2779f6$export$d687ba473ef630f5 = new Set([
    "passwords",
    "financial-cards",
    "type-subscriptions",
    "type-vehicles",
    "type-business",
    "type-clients",
    "type-digital-life",
    "type-diary",
    "type-goals",
    "type-habits",
    "type-tasks",
    "type-travel",
    "type-secure-notes",
    "type-budget",
    "type-bills",
    "type-assets",
    "security-audit",
    "type-health-records",
    "calendar",
    "secure-database",
    "type-gdft",
    "type-sticky-notes"
]);
const $67407b348d2779f6$export$1b63f14f14fe1e10 = [
    {
        id: "ss:dashboard",
        label: "Today Overview",
        group: "Today",
        sstab: "dashboard"
    },
    {
        id: "ss:benefit-summary",
        label: "Benefit Summary",
        group: "My Benefits",
        sstab: "benefit-summary"
    },
    {
        id: "ss:change-ledger",
        label: "Change Ledger",
        group: "My Benefits",
        sstab: "change-ledger"
    },
    {
        id: "ss:cola-tracker",
        label: "COLA Tracker",
        group: "My Benefits",
        sstab: "cola-tracker"
    },
    {
        id: "ss:deposit-log",
        label: "Deposit Log",
        group: "My Benefits",
        sstab: "deposit-log"
    },
    {
        id: "ss:key-figures",
        label: "Key Figures",
        group: "My Benefits",
        sstab: "key-figures"
    },
    {
        id: "ss:medicare-decision",
        label: "Medicare & Part B Refusal",
        group: "Medicare",
        sstab: "medicare-decision"
    },
    {
        id: "ss:documents",
        label: "Paperwork Vault",
        group: "Paperwork",
        sstab: "documents"
    },
    {
        id: "ss:forms",
        label: "Forms",
        group: "Paperwork",
        sstab: "forms"
    },
    {
        id: "ss:notices",
        label: "Notices",
        group: "Paperwork",
        sstab: "notices"
    },
    {
        id: "ss:correspondence",
        label: "Correspondence Log",
        group: "Contacts & Links",
        sstab: "correspondence"
    },
    {
        id: "ss:contacts",
        label: "Contacts",
        group: "Contacts & Links",
        sstab: "contacts"
    },
    {
        id: "ss:links",
        label: "Websites & Links",
        group: "Contacts & Links",
        sstab: "links"
    },
    {
        id: "ss:help-center",
        label: "Help Center",
        group: "Help",
        sstab: "help-center"
    },
    {
        id: "ss:info-cards",
        label: "Info Cards",
        group: "Help",
        sstab: "info-cards"
    },
    {
        id: "ss:tasks",
        label: "Tasks",
        group: "Tools",
        sstab: "tasks"
    },
    {
        id: "ss:notes",
        label: "Notes",
        group: "Tools",
        sstab: "notes"
    },
    {
        id: "ss:settings",
        label: "SS Settings",
        group: "Tools",
        sstab: "settings"
    }
];
const $67407b348d2779f6$export$82851847b2eea3c5 = [
    {
        id: "passwords",
        label: "Vault",
        icon: "\uD83D\uDD11",
        inExtensionTab: "vault",
        children: [
            {
                id: "financial-cards",
                label: "Financial Cards",
                icon: "\uD83D\uDCB3",
                inExtensionTab: "cards",
                isShortcut: true
            },
            {
                id: "security-audit",
                label: "Security Audit",
                icon: "\uD83D\uDEE1\uFE0F"
            }
        ]
    },
    {
        id: "type-budget",
        label: "Budget Manager",
        icon: "\uD83D\uDCCA",
        children: [
            {
                id: "type-bills",
                label: "Smart Bills",
                icon: "\uD83E\uDDFE"
            },
            {
                id: "type-assets",
                label: "Asset Ledger",
                icon: "\uD83C\uDFE6"
            }
        ]
    },
    {
        id: "type-health-records",
        label: "Health",
        icon: "\u2764\uFE0F",
        children: []
    },
    {
        id: "calendar",
        label: "Calendar",
        icon: "\uD83D\uDCC5",
        path: "/calendar",
        children: []
    },
    {
        id: "type-social-security",
        label: "Social Security & Medicare",
        icon: "\uD83C\uDFDB\uFE0F",
        children: $67407b348d2779f6$export$1b63f14f14fe1e10.map((s)=>({
                id: s.id,
                parentPermId: "type-social-security",
                label: s.label,
                group: s.group,
                sstab: s.sstab,
                icon: "\u2022"
            }))
    },
    {
        id: "type-business",
        label: "Business",
        icon: "\uD83D\uDCBC",
        children: [
            {
                id: "type-clients",
                label: "Clients",
                icon: "\uD83D\uDC65"
            }
        ]
    },
    {
        id: "type-tasks",
        label: "Task Architect",
        icon: "\u2705",
        children: []
    },
    {
        id: "type-goals",
        label: "Goals",
        icon: "\uD83C\uDFAF",
        children: [
            {
                id: "type-habits",
                label: "Habit Stack",
                icon: "\u26A1"
            }
        ]
    },
    {
        id: "secure-database",
        label: "Database",
        icon: "\uD83D\uDDC4\uFE0F",
        children: []
    },
    {
        id: "type-gdft",
        label: "Gym Day Fit Tracker",
        icon: "\uD83C\uDFCB\uFE0F",
        children: []
    },
    {
        id: "type-app-dev-journal",
        label: "App Dev Journal",
        icon: "\uD83D\uDCD8",
        children: []
    },
    {
        id: "type-ag-tracker",
        label: "AG Account Tracker",
        icon: "\uD83D\uDCC8",
        children: []
    },
    {
        id: "type-sticky-notes",
        label: "Sticky Notes",
        icon: "\uD83D\uDDD2\uFE0F",
        children: [
            {
                id: "type-secure-notes",
                label: "Secure Notes",
                icon: "\uD83D\uDCDD"
            }
        ]
    }
];
const $67407b348d2779f6$export$20d9a4459caa71a1 = [
    {
        id: "financial-cards",
        label: "Financial Cards",
        icon: "\uD83D\uDCB3",
        inExtensionTab: "cards",
        children: []
    },
    {
        id: "type-subscriptions",
        label: "Subscriptions",
        icon: "\u26A1",
        children: []
    },
    {
        id: "type-digital-life",
        label: "Social",
        icon: "\uD83C\uDF10",
        children: []
    },
    {
        id: "type-diary",
        label: "Diary",
        icon: "\uD83D\uDCD3",
        children: []
    },
    {
        id: "type-media",
        label: "Media",
        icon: "\uD83D\uDDBC\uFE0F",
        children: []
    },
    {
        id: "type-travel",
        label: "Travel",
        icon: "\u2708\uFE0F",
        children: [
            {
                id: "type-vehicles",
                label: "Vehicles",
                icon: "\uD83D\uDE97"
            }
        ]
    }
];
function $67407b348d2779f6$export$da760b8d7f3882bd(accessState, appId) {
    if (!accessState) return "none";
    if (accessState.mustChangePassword) return "none";
    if (accessState.isAdmin) return "full";
    if (accessState.permissions && appId in accessState.permissions) return accessState.permissions[appId];
    return $67407b348d2779f6$export$d687ba473ef630f5.has(appId) ? "full" : "none";
}
function $67407b348d2779f6$export$8a766086a5e0f044(baseUrl, item) {
    const cleanBase = String(baseUrl || "https://securelifehub.netlify.app").replace(/\/+$/, "");
    if (item.path) return `${cleanBase}${item.path}`;
    if (item.sstab) return `${cleanBase}/?page=type-social-security&sstab=${encodeURIComponent(item.sstab)}`;
    return `${cleanBase}/?page=${encodeURIComponent(item.id)}`;
}


const $e3ba92ab3b2980d6$var$manifest = chrome.runtime.getManifest();
const $e3ba92ab3b2980d6$var$APP_VERSION = `v${$e3ba92ab3b2980d6$var$manifest.version}`;
let $e3ba92ab3b2980d6$var$authState = null; // { status, access, email, autoLockMinutes, settings, webVaultUrl }
let $e3ba92ab3b2980d6$var$activeTab = "vault";
let $e3ba92ab3b2980d6$var$currentPageHost = "";
let $e3ba92ab3b2980d6$var$currentChromeTabId = null;
let $e3ba92ab3b2980d6$var$vaultItems = null; // lazy-loaded when Vault tab opens
let $e3ba92ab3b2980d6$var$cardsItems = null; // lazy-loaded when Cards tab opens
let $e3ba92ab3b2980d6$var$clipboardClearTimer = null;
const $e3ba92ab3b2980d6$var$revealTimers = new Map();
// DOM references
const $e3ba92ab3b2980d6$var$viewSignin = document.getElementById("view-signin");
const $e3ba92ab3b2980d6$var$viewLocked = document.getElementById("view-locked");
const $e3ba92ab3b2980d6$var$viewMain = document.getElementById("view-main");
const $e3ba92ab3b2980d6$var$signinVersion = document.getElementById("signin-version");
const $e3ba92ab3b2980d6$var$headerVersion = document.getElementById("header-version");
const $e3ba92ab3b2980d6$var$headerEmail = document.getElementById("header-email");
const $e3ba92ab3b2980d6$var$lockedEmail = document.getElementById("locked-email");
const $e3ba92ab3b2980d6$var$signinForm = document.getElementById("signin-form");
const $e3ba92ab3b2980d6$var$signinEmail = document.getElementById("signin-email");
const $e3ba92ab3b2980d6$var$signinPassword = document.getElementById("signin-password");
const $e3ba92ab3b2980d6$var$signinTogglePw = document.getElementById("signin-toggle-pw");
const $e3ba92ab3b2980d6$var$signinError = document.getElementById("signin-error");
const $e3ba92ab3b2980d6$var$signinOpenAppBtn = document.getElementById("signin-open-app-btn");
const $e3ba92ab3b2980d6$var$signinSubmit = document.getElementById("signin-submit");
const $e3ba92ab3b2980d6$var$unlockForm = document.getElementById("unlock-form");
const $e3ba92ab3b2980d6$var$unlockPassword = document.getElementById("unlock-password");
const $e3ba92ab3b2980d6$var$unlockError = document.getElementById("unlock-error");
const $e3ba92ab3b2980d6$var$unlockSubmit = document.getElementById("unlock-submit");
const $e3ba92ab3b2980d6$var$unlockSignoutBtn = document.getElementById("unlock-signout-btn");
const $e3ba92ab3b2980d6$var$toastBar = document.getElementById("toast-bar");
const $e3ba92ab3b2980d6$var$panelVault = document.getElementById("panel-vault");
const $e3ba92ab3b2980d6$var$panelCards = document.getElementById("panel-cards");
const $e3ba92ab3b2980d6$var$panelSections = document.getElementById("panel-sections");
const $e3ba92ab3b2980d6$var$panelSettings = document.getElementById("panel-settings");
const $e3ba92ab3b2980d6$var$settingsBody = document.getElementById("settings-body");
const $e3ba92ab3b2980d6$var$vaultSearch = document.getElementById("vault-search");
const $e3ba92ab3b2980d6$var$vaultRefresh = document.getElementById("vault-refresh");
const $e3ba92ab3b2980d6$var$vaultList = document.getElementById("vault-list");
const $e3ba92ab3b2980d6$var$vaultDetail = document.getElementById("vault-detail");
const $e3ba92ab3b2980d6$var$cardsSearch = document.getElementById("cards-search");
const $e3ba92ab3b2980d6$var$cardsRefresh = document.getElementById("cards-refresh");
const $e3ba92ab3b2980d6$var$cardsList = document.getElementById("cards-list");
$e3ba92ab3b2980d6$var$signinVersion.textContent = $e3ba92ab3b2980d6$var$APP_VERSION;
$e3ba92ab3b2980d6$var$headerVersion.textContent = $e3ba92ab3b2980d6$var$APP_VERSION;
function $e3ba92ab3b2980d6$var$sendBg(message) {
    return new Promise((resolve)=>{
        chrome.runtime.sendMessage(message, (resp)=>{
            if (chrome.runtime.lastError) resolve({
                ok: false,
                error: chrome.runtime.lastError.message
            });
            else resolve(resp || {
                ok: false,
                error: "No response"
            });
        });
    });
}
let $e3ba92ab3b2980d6$var$toastTimer = null;
function $e3ba92ab3b2980d6$var$showToast(msg, isError = false) {
    $e3ba92ab3b2980d6$var$toastBar.textContent = msg;
    $e3ba92ab3b2980d6$var$toastBar.style.background = isError ? "#9f1239" : "#065f46";
    $e3ba92ab3b2980d6$var$toastBar.style.color = isError ? "#ffe4e6" : "#d1fae5";
    $e3ba92ab3b2980d6$var$toastBar.classList.remove("hidden");
    if ($e3ba92ab3b2980d6$var$toastTimer) clearTimeout($e3ba92ab3b2980d6$var$toastTimer);
    $e3ba92ab3b2980d6$var$toastTimer = setTimeout(()=>$e3ba92ab3b2980d6$var$toastBar.classList.add("hidden"), 2600);
}
async function $e3ba92ab3b2980d6$var$copySensitive(value, label = "Copied") {
    try {
        await navigator.clipboard.writeText(value);
        $e3ba92ab3b2980d6$var$showToast(`${label} \u{2014} clipboard clears in 30s`);
        if ($e3ba92ab3b2980d6$var$clipboardClearTimer) clearTimeout($e3ba92ab3b2980d6$var$clipboardClearTimer);
        $e3ba92ab3b2980d6$var$clipboardClearTimer = setTimeout(async ()=>{
            try {
                const cur = await navigator.clipboard.readText().catch(()=>null);
                if (cur === null || cur === value) await navigator.clipboard.writeText("");
            } catch  {}
        }, 30000);
    } catch  {
        $e3ba92ab3b2980d6$var$showToast("Could not copy to clipboard", true);
    }
}
async function $e3ba92ab3b2980d6$var$copyPlain(value, label = "Copied") {
    try {
        await navigator.clipboard.writeText(value);
        $e3ba92ab3b2980d6$var$showToast(label);
    } catch  {
        $e3ba92ab3b2980d6$var$showToast("Could not copy to clipboard", true);
    }
}
function $e3ba92ab3b2980d6$var$escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function $e3ba92ab3b2980d6$var$normalizeHost(raw) {
    if (!raw) return "";
    return String(raw).toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].split("?")[0].split(":")[0];
}
function $e3ba92ab3b2980d6$var$maskCardNumber(raw) {
    const digits = String(raw || "").replace(/\s+/g, "");
    if (!digits) return "\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022";
    const last4 = digits.slice(-4);
    return `\u{2022}\u{2022}\u{2022}\u{2022} \u{2022}\u{2022}\u{2022}\u{2022} \u{2022}\u{2022}\u{2022}\u{2022} ${last4}`;
}
function $e3ba92ab3b2980d6$var$showView(name) {
    $e3ba92ab3b2980d6$var$viewSignin.classList.add("hidden");
    $e3ba92ab3b2980d6$var$viewLocked.classList.add("hidden");
    $e3ba92ab3b2980d6$var$viewMain.classList.add("hidden");
    if (name === "signin") $e3ba92ab3b2980d6$var$viewSignin.classList.remove("hidden");
    else if (name === "locked") $e3ba92ab3b2980d6$var$viewLocked.classList.remove("hidden");
    else if (name === "main") $e3ba92ab3b2980d6$var$viewMain.classList.remove("hidden");
}
async function $e3ba92ab3b2980d6$var$detectActiveTab() {
    try {
        const [tab] = await chrome.tabs.query({
            active: true,
            currentWindow: true
        });
        if (tab?.id) $e3ba92ab3b2980d6$var$currentChromeTabId = tab.id;
        if (tab?.url && /^https?:\/\//i.test(tab.url)) $e3ba92ab3b2980d6$var$currentPageHost = $e3ba92ab3b2980d6$var$normalizeHost(new URL(tab.url).hostname);
        else $e3ba92ab3b2980d6$var$currentPageHost = "";
    } catch  {
        $e3ba92ab3b2980d6$var$currentPageHost = "";
    }
}
async function $e3ba92ab3b2980d6$var$init() {
    await $e3ba92ab3b2980d6$var$detectActiveTab();
    const res = await $e3ba92ab3b2980d6$var$sendBg({
        type: "GET_AUTH_STATE"
    });
    $e3ba92ab3b2980d6$var$authState = res;
    if (!res?.ok || res.status === "signed_out") {
        $e3ba92ab3b2980d6$var$showView("signin");
        $e3ba92ab3b2980d6$var$signinEmail.focus();
        return;
    }
    if (res.status === "must_change_password") {
        $e3ba92ab3b2980d6$var$showView("signin");
        $e3ba92ab3b2980d6$var$signinError.textContent = "You must create a new password in the SecureLifeHub web app before using the extension.";
        $e3ba92ab3b2980d6$var$signinError.classList.remove("hidden");
        $e3ba92ab3b2980d6$var$signinOpenAppBtn.classList.remove("hidden");
        return;
    }
    if (res.status === "locked") {
        $e3ba92ab3b2980d6$var$lockedEmail.textContent = res.email || "";
        $e3ba92ab3b2980d6$var$unlockPassword.value = "";
        $e3ba92ab3b2980d6$var$unlockError.classList.add("hidden");
        $e3ba92ab3b2980d6$var$showView("locked");
        $e3ba92ab3b2980d6$var$unlockPassword.focus();
        return;
    }
    // Authenticated
    $e3ba92ab3b2980d6$var$headerEmail.textContent = res.email || "";
    $e3ba92ab3b2980d6$var$showView("main");
    $e3ba92ab3b2980d6$var$switchTab("vault");
}
// --- SIGN IN ---
$e3ba92ab3b2980d6$var$signinTogglePw.addEventListener("click", ()=>{
    const isPw = $e3ba92ab3b2980d6$var$signinPassword.type === "password";
    $e3ba92ab3b2980d6$var$signinPassword.type = isPw ? "text" : "password";
    $e3ba92ab3b2980d6$var$signinTogglePw.textContent = isPw ? "Hide" : "Show";
});
$e3ba92ab3b2980d6$var$signinOpenAppBtn.addEventListener("click", ()=>{
    $e3ba92ab3b2980d6$var$sendBg({
        type: "OPEN_WEB_APP",
        url: $e3ba92ab3b2980d6$var$authState?.webVaultUrl
    });
});
$e3ba92ab3b2980d6$var$signinForm.addEventListener("submit", async (e)=>{
    e.preventDefault();
    $e3ba92ab3b2980d6$var$signinError.classList.add("hidden");
    $e3ba92ab3b2980d6$var$signinOpenAppBtn.classList.add("hidden");
    $e3ba92ab3b2980d6$var$signinSubmit.disabled = true;
    $e3ba92ab3b2980d6$var$signinSubmit.textContent = "Signing in...";
    const resp = await $e3ba92ab3b2980d6$var$sendBg({
        type: "SIGN_IN",
        email: $e3ba92ab3b2980d6$var$signinEmail.value,
        password: $e3ba92ab3b2980d6$var$signinPassword.value
    });
    $e3ba92ab3b2980d6$var$signinSubmit.disabled = false;
    $e3ba92ab3b2980d6$var$signinSubmit.textContent = "Sign In";
    $e3ba92ab3b2980d6$var$signinPassword.value = ""; // never keep password in DOM
    if (!resp?.ok) {
        $e3ba92ab3b2980d6$var$signinError.textContent = resp?.error || "Sign-in failed.";
        $e3ba92ab3b2980d6$var$signinError.classList.remove("hidden");
        if (resp?.code === "must_change_password") $e3ba92ab3b2980d6$var$signinOpenAppBtn.classList.remove("hidden");
        return;
    }
    $e3ba92ab3b2980d6$var$vaultItems = null;
    $e3ba92ab3b2980d6$var$cardsItems = null;
    await $e3ba92ab3b2980d6$var$init();
});
// --- UNLOCK ---
$e3ba92ab3b2980d6$var$unlockForm.addEventListener("submit", async (e)=>{
    e.preventDefault();
    $e3ba92ab3b2980d6$var$unlockError.classList.add("hidden");
    $e3ba92ab3b2980d6$var$unlockSubmit.disabled = true;
    $e3ba92ab3b2980d6$var$unlockSubmit.textContent = "Unlocking...";
    const resp = await $e3ba92ab3b2980d6$var$sendBg({
        type: "UNLOCK",
        password: $e3ba92ab3b2980d6$var$unlockPassword.value
    });
    $e3ba92ab3b2980d6$var$unlockSubmit.disabled = false;
    $e3ba92ab3b2980d6$var$unlockSubmit.textContent = "Unlock";
    $e3ba92ab3b2980d6$var$unlockPassword.value = "";
    if (!resp?.ok) {
        $e3ba92ab3b2980d6$var$unlockError.textContent = resp?.error || "Incorrect password.";
        $e3ba92ab3b2980d6$var$unlockError.classList.remove("hidden");
        return;
    }
    $e3ba92ab3b2980d6$var$vaultItems = null;
    $e3ba92ab3b2980d6$var$cardsItems = null;
    await $e3ba92ab3b2980d6$var$init();
});
$e3ba92ab3b2980d6$var$unlockSignoutBtn.addEventListener("click", async ()=>{
    await $e3ba92ab3b2980d6$var$sendBg({
        type: "SIGN_OUT"
    });
    $e3ba92ab3b2980d6$var$vaultItems = null;
    $e3ba92ab3b2980d6$var$cardsItems = null;
    $e3ba92ab3b2980d6$var$showView("signin");
});
// --- HEADER ACTIONS ---
document.getElementById("btn-open-app").addEventListener("click", ()=>{
    $e3ba92ab3b2980d6$var$sendBg({
        type: "OPEN_WEB_APP",
        url: $e3ba92ab3b2980d6$var$authState?.webVaultUrl
    });
});
document.getElementById("btn-lock").addEventListener("click", async ()=>{
    await $e3ba92ab3b2980d6$var$sendBg({
        type: "LOCK"
    });
    $e3ba92ab3b2980d6$var$vaultItems = null;
    $e3ba92ab3b2980d6$var$cardsItems = null;
    await $e3ba92ab3b2980d6$var$init();
});
document.getElementById("btn-settings").addEventListener("click", ()=>{
    $e3ba92ab3b2980d6$var$renderSettings();
    $e3ba92ab3b2980d6$var$panelSettings.classList.remove("hidden");
});
document.getElementById("settings-close").addEventListener("click", ()=>{
    $e3ba92ab3b2980d6$var$panelSettings.classList.add("hidden");
});
// --- TABS ---
document.querySelectorAll("nav button[data-tab]").forEach((btn)=>{
    btn.addEventListener("click", ()=>$e3ba92ab3b2980d6$var$switchTab(btn.dataset.tab));
});
function $e3ba92ab3b2980d6$var$switchTab(tab) {
    $e3ba92ab3b2980d6$var$activeTab = tab;
    $e3ba92ab3b2980d6$var$panelSettings.classList.add("hidden");
    $e3ba92ab3b2980d6$var$panelVault.classList.add("hidden");
    $e3ba92ab3b2980d6$var$panelCards.classList.add("hidden");
    $e3ba92ab3b2980d6$var$panelSections.classList.add("hidden");
    document.querySelectorAll("nav button[data-tab]").forEach((btn)=>{
        const isAct = btn.dataset.tab === tab;
        btn.style.color = isAct ? "#60a5fa" : "#94a3b8";
        btn.style.borderBottomColor = isAct ? "#3b82f6" : "transparent";
    });
    if (tab === "vault") {
        $e3ba92ab3b2980d6$var$panelVault.classList.remove("hidden");
        $e3ba92ab3b2980d6$var$loadVaultTab(false);
    } else if (tab === "cards") {
        $e3ba92ab3b2980d6$var$panelCards.classList.remove("hidden");
        $e3ba92ab3b2980d6$var$loadCardsTab(false);
    } else {
        $e3ba92ab3b2980d6$var$panelSections.classList.remove("hidden");
        $e3ba92ab3b2980d6$var$renderSectionsTab();
    }
}
// --- VAULT TAB ---
$e3ba92ab3b2980d6$var$vaultSearch.addEventListener("input", ()=>$e3ba92ab3b2980d6$var$renderVaultList());
$e3ba92ab3b2980d6$var$vaultRefresh.addEventListener("click", ()=>$e3ba92ab3b2980d6$var$loadVaultTab(true));
async function $e3ba92ab3b2980d6$var$loadVaultTab(force = false) {
    $e3ba92ab3b2980d6$var$vaultDetail.classList.add("hidden");
    $e3ba92ab3b2980d6$var$vaultList.classList.remove("hidden");
    if ((0, $67407b348d2779f6$export$da760b8d7f3882bd)($e3ba92ab3b2980d6$var$authState?.access, "passwords") === "none") {
        $e3ba92ab3b2980d6$var$vaultList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">
      <div style="font-size:24px;margin-bottom:8px;">\u{1F512}</div>
      <div style="font-weight:700;color:#e2e8f0;">No access to Password Vault</div>
      <p style="margin:6px 0 0;">Contact your administrator if you need Vault access.</p>
    </div>`;
        return;
    }
    if (!force && Array.isArray($e3ba92ab3b2980d6$var$vaultItems)) {
        $e3ba92ab3b2980d6$var$renderVaultList();
        return;
    }
    $e3ba92ab3b2980d6$var$vaultList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">Loading vault index...</div>`;
    const resp = await $e3ba92ab3b2980d6$var$sendBg({
        type: "GET_VAULT_INDEX",
        force: force
    });
    if (!resp?.ok) {
        if (resp?.status === "locked" || resp?.status === "signed_out") {
            await $e3ba92ab3b2980d6$var$init();
            return;
        }
        $e3ba92ab3b2980d6$var$vaultList.innerHTML = `<div style="padding:20px;color:#fda4af;font-size:12px;">Could not load Vault: ${$e3ba92ab3b2980d6$var$escapeHtml(resp?.error || "Error")}</div>`;
        return;
    }
    $e3ba92ab3b2980d6$var$vaultItems = resp.items || [];
    $e3ba92ab3b2980d6$var$renderVaultList();
}
function $e3ba92ab3b2980d6$var$renderVaultList() {
    if (!Array.isArray($e3ba92ab3b2980d6$var$vaultItems)) return;
    const q = $e3ba92ab3b2980d6$var$vaultSearch.value.trim().toLowerCase();
    const filtered = $e3ba92ab3b2980d6$var$vaultItems.filter((item)=>{
        if (!q) return true;
        return String(item.title || "").toLowerCase().includes(q) || String(item.username || "").toLowerCase().includes(q) || String(item.website || "").toLowerCase().includes(q);
    });
    if (filtered.length === 0) {
        $e3ba92ab3b2980d6$var$vaultList.innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:12px;">
      ${q ? "No matching logins." : "Your Password Vault is empty."}
    </div>`;
        return;
    }
    // Split into Matching this site (when no search query) + All Logins
    const matching = !q && $e3ba92ab3b2980d6$var$currentPageHost ? filtered.filter((item)=>{
        const stored = $e3ba92ab3b2980d6$var$normalizeHost(item.website);
        return stored && ($e3ba92ab3b2980d6$var$currentPageHost === stored || $e3ba92ab3b2980d6$var$currentPageHost.endsWith("." + stored));
    }) : [];
    const matchingIds = new Set(matching.map((m)=>m.id));
    const others = filtered.filter((i)=>!matchingIds.has(i.id));
    $e3ba92ab3b2980d6$var$vaultList.innerHTML = "";
    const appendGroup = (title, list)=>{
        if (list.length === 0) return;
        const hdr = document.createElement("div");
        hdr.style.cssText = "font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;padding:6px 4px 4px;";
        hdr.textContent = `${title} (${list.length})`;
        $e3ba92ab3b2980d6$var$vaultList.appendChild(hdr);
        for (const item of list.slice(0, 120)){
            const row = document.createElement("button");
            row.type = "button";
            row.style.cssText = "width:100%;text-align:left;padding:9px 10px;margin-bottom:5px;border-radius:10px;border:1px solid #1e293b;background:#0f172a;color:#f1f5f9;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;";
            row.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div style="font-size:12px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${$e3ba92ab3b2980d6$var$escapeHtml(item.title || "Untitled")}</div>
          <div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${$e3ba92ab3b2980d6$var$escapeHtml(item.username || item.website || "")}</div>
        </div>
        <span style="font-size:11px;color:#64748b;flex-shrink:0;">\u{203A}</span>
      `;
            row.addEventListener("click", ()=>$e3ba92ab3b2980d6$var$openVaultDetail(item));
            $e3ba92ab3b2980d6$var$vaultList.appendChild(row);
        }
        if (list.length > 120) {
            const note = document.createElement("div");
            note.style.cssText = "font-size:11px;color:#64748b;text-align:center;padding:6px;";
            note.textContent = `Showing first 120 of ${list.length} \u{2014} use Search to narrow results.`;
            $e3ba92ab3b2980d6$var$vaultList.appendChild(note);
        }
    };
    if (matching.length > 0) appendGroup(`Matching ${$e3ba92ab3b2980d6$var$currentPageHost}`, matching);
    appendGroup(matching.length > 0 ? "All Logins" : "Vault Logins", others);
}
async function $e3ba92ab3b2980d6$var$openVaultDetail(summary) {
    $e3ba92ab3b2980d6$var$vaultList.classList.add("hidden");
    $e3ba92ab3b2980d6$var$vaultDetail.classList.remove("hidden");
    $e3ba92ab3b2980d6$var$vaultDetail.innerHTML = `<div style="padding:20px;text-align:center;color:#94a3b8;font-size:12px;">Loading credentials...</div>`;
    const resp = await $e3ba92ab3b2980d6$var$sendBg({
        type: "GET_LOGIN_SECRET",
        id: summary.id
    });
    if (!resp?.ok || !resp.item) {
        $e3ba92ab3b2980d6$var$vaultDetail.innerHTML = `<div style="padding:12px;color:#fda4af;font-size:12px;">Could not load item. <button id="vd-back-err" style="margin-left:8px;color:#93c5fd;background:none;border:none;cursor:pointer;font-weight:700;">\u{2190} Back</button></div>`;
        document.getElementById("vd-back-err")?.addEventListener("click", ()=>{
            $e3ba92ab3b2980d6$var$vaultDetail.classList.add("hidden");
            $e3ba92ab3b2980d6$var$vaultList.classList.remove("hidden");
        });
        return;
    }
    const item = resp.item;
    let revealed = false;
    $e3ba92ab3b2980d6$var$vaultDetail.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:8px;">
      <button type="button" id="vd-back" style="padding:5px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:11px;font-weight:700;cursor:pointer;">\u{2190} Back</button>
      <div style="display:flex;gap:6px;">
        <button type="button" id="vd-fill" style="padding:6px 10px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-size:11px;font-weight:800;cursor:pointer;">Fill on Page</button>
        ${item.website ? `<button type="button" id="vd-launch" style="padding:6px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;">Open \u{2197}</button>` : ""}
      </div>
    </div>

    <h3 style="margin:0 0 12px;font-size:15px;font-weight:800;color:#fff;word-break:break-word;">${$e3ba92ab3b2980d6$var$escapeHtml(item.title || "Untitled")}</h3>

    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Username / Email</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-size:13px;color:#f1f5f9;word-break:break-all;">${$e3ba92ab3b2980d6$var$escapeHtml(item.username || "\u2014")}</span>
          ${item.username ? `<button type="button" id="vd-copy-user" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;">Copy</button>` : ""}
        </div>
      </div>

      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Password</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span id="vd-pw-text" style="font-size:13px;font-family:monospace;color:#f1f5f9;word-break:break-all;">\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}</span>
          <div style="display:flex;gap:4px;flex-shrink:0;">
            ${item.password ? `<button type="button" id="vd-reveal-pw" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;">Reveal</button>` : ""}
            ${item.password ? `<button type="button" id="vd-copy-pw" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#93c5fd;font-size:11px;font-weight:700;cursor:pointer;">Copy</button>` : ""}
          </div>
        </div>
      </div>

      ${item.website ? `
      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Website</div>
        <div style="font-size:12px;color:#93c5fd;word-break:break-all;">${$e3ba92ab3b2980d6$var$escapeHtml(item.website)}</div>
      </div>` : ""}

      ${item.notes ? `
      <div style="padding:10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Notes</div>
        <div style="font-size:12px;color:#cbd5e1;white-space:pre-wrap;word-break:break-word;">${$e3ba92ab3b2980d6$var$escapeHtml(item.notes)}</div>
      </div>` : ""}
    </div>
  `;
    document.getElementById("vd-back").addEventListener("click", ()=>{
        $e3ba92ab3b2980d6$var$vaultDetail.classList.add("hidden");
        $e3ba92ab3b2980d6$var$vaultList.classList.remove("hidden");
    });
    document.getElementById("vd-copy-user")?.addEventListener("click", ()=>{
        $e3ba92ab3b2980d6$var$copyPlain(item.username, "Username copied");
    });
    document.getElementById("vd-copy-pw")?.addEventListener("click", ()=>{
        $e3ba92ab3b2980d6$var$copySensitive(item.password, "Password copied");
    });
    document.getElementById("vd-reveal-pw")?.addEventListener("click", ()=>{
        const span = document.getElementById("vd-pw-text");
        const btn = document.getElementById("vd-reveal-pw");
        revealed = !revealed;
        span.textContent = revealed ? item.password : "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
        btn.textContent = revealed ? "Hide" : "Reveal";
        if ($e3ba92ab3b2980d6$var$revealTimers.has("vd-pw")) clearTimeout($e3ba92ab3b2980d6$var$revealTimers.get("vd-pw"));
        if (revealed) $e3ba92ab3b2980d6$var$revealTimers.set("vd-pw", setTimeout(()=>{
            revealed = false;
            if (span) span.textContent = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
            if (btn) btn.textContent = "Reveal";
        }, 15000));
    });
    document.getElementById("vd-launch")?.addEventListener("click", ()=>{
        const url = /^https?:\/\//i.test(item.website) ? item.website : `https://${item.website}`;
        $e3ba92ab3b2980d6$var$sendBg({
            type: "OPEN_WEB_APP",
            url: url
        });
    });
    document.getElementById("vd-fill")?.addEventListener("click", async ()=>{
        if (!$e3ba92ab3b2980d6$var$currentChromeTabId) {
            $e3ba92ab3b2980d6$var$showToast("No active web page to fill", true);
            return;
        }
        chrome.tabs.sendMessage($e3ba92ab3b2980d6$var$currentChromeTabId, {
            action: "SLH_FILL_CREDENTIALS",
            username: item.username || "",
            password: item.password || ""
        }, (resp)=>{
            if (chrome.runtime.lastError || !resp?.ok) $e3ba92ab3b2980d6$var$showToast("No login form found on this page", true);
            else $e3ba92ab3b2980d6$var$showToast("Filled login fields (not submitted)");
        });
    });
}
// --- CARDS TAB ---
$e3ba92ab3b2980d6$var$cardsSearch.addEventListener("input", ()=>$e3ba92ab3b2980d6$var$renderCardsList());
$e3ba92ab3b2980d6$var$cardsRefresh.addEventListener("click", ()=>$e3ba92ab3b2980d6$var$loadCardsTab(true));
async function $e3ba92ab3b2980d6$var$loadCardsTab(force = false) {
    if ((0, $67407b348d2779f6$export$da760b8d7f3882bd)($e3ba92ab3b2980d6$var$authState?.access, "financial-cards") === "none") {
        $e3ba92ab3b2980d6$var$cardsList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">
      <div style="font-size:24px;margin-bottom:8px;">\u{1F512}</div>
      <div style="font-weight:700;color:#e2e8f0;">No access to Financial Cards</div>
      <p style="margin:6px 0 0;">Contact your administrator if you need access.</p>
    </div>`;
        return;
    }
    if (!force && Array.isArray($e3ba92ab3b2980d6$var$cardsItems)) {
        $e3ba92ab3b2980d6$var$renderCardsList();
        return;
    }
    $e3ba92ab3b2980d6$var$cardsList.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:12px;">Loading cards...</div>`;
    const resp = await $e3ba92ab3b2980d6$var$sendBg({
        type: "GET_CARDS",
        force: force
    });
    if (!resp?.ok) {
        if (resp?.status === "locked" || resp?.status === "signed_out") {
            await $e3ba92ab3b2980d6$var$init();
            return;
        }
        $e3ba92ab3b2980d6$var$cardsList.innerHTML = `<div style="padding:20px;color:#fda4af;font-size:12px;">Could not load Cards: ${$e3ba92ab3b2980d6$var$escapeHtml(resp?.error || "Error")}</div>`;
        return;
    }
    $e3ba92ab3b2980d6$var$cardsItems = resp.items || [];
    $e3ba92ab3b2980d6$var$renderCardsList();
}
function $e3ba92ab3b2980d6$var$renderCardsList() {
    if (!Array.isArray($e3ba92ab3b2980d6$var$cardsItems)) return;
    const q = $e3ba92ab3b2980d6$var$cardsSearch.value.trim().toLowerCase();
    const list = $e3ba92ab3b2980d6$var$cardsItems.filter((c)=>{
        if (!q) return true;
        const m = c.item_metadata || {};
        return String(c.title || "").toLowerCase().includes(q) || String(m.bank || m.issuer || "").toLowerCase().includes(q) || String(m.cardNumber || "").slice(-4).includes(q);
    });
    if (list.length === 0) {
        $e3ba92ab3b2980d6$var$cardsList.innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;font-size:12px;">
      ${q ? "No matching cards." : "No Financial Cards saved."}
    </div>`;
        return;
    }
    $e3ba92ab3b2980d6$var$cardsList.innerHTML = "";
    for (const card of list){
        const m = card.item_metadata || {};
        const num = m.cardNumber || m.number || "";
        const cvv = m.cvv || m.securityCode || "";
        const exp = m.expiry || m.expiration || "";
        const holder = m.name || m.cardholder || "";
        const el = document.createElement("div");
        el.style.cssText = "padding:12px;margin-bottom:8px;border-radius:12px;border:1px solid #1e293b;background:#0f172a;display:flex;flex-direction:column;gap:8px;";
        let numRevealed = false;
        let cvvRevealed = false;
        el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="font-size:13px;font-weight:800;color:#fff;word-break:break-word;">\u{1F4B3} ${$e3ba92ab3b2980d6$var$escapeHtml(card.title || "Card")}</div>
        ${exp ? `<span style="font-size:11px;color:#94a3b8;font-family:monospace;flex-shrink:0;">Exp ${$e3ba92ab3b2980d6$var$escapeHtml(exp)}</span>` : ""}
      </div>
      ${holder ? `<div style="font-size:11px;color:#94a3b8;">${$e3ba92ab3b2980d6$var$escapeHtml(holder)}</div>` : ""}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 9px;border-radius:8px;background:#020617;border:1px solid #1e293b;">
        <span class="card-num-val" style="font-size:12px;font-family:monospace;color:#e2e8f0;letter-spacing:0.05em;">${$e3ba92ab3b2980d6$var$escapeHtml($e3ba92ab3b2980d6$var$maskCardNumber(num))}</span>
        <div style="display:flex;gap:4px;">
          ${num ? `<button type="button" class="card-num-reveal" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;cursor:pointer;">Reveal</button>` : ""}
          ${num ? `<button type="button" class="card-num-copy" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#34d399;font-size:10px;font-weight:700;cursor:pointer;">Copy</button>` : ""}
        </div>
      </div>
      ${cvv ? `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 9px;border-radius:8px;background:#020617;border:1px solid #1e293b;">
        <span style="font-size:11px;color:#94a3b8;">CVV: <strong class="card-cvv-val" style="color:#e2e8f0;font-family:monospace;">\u{2022}\u{2022}\u{2022}</strong></span>
        <div style="display:flex;gap:4px;">
          <button type="button" class="card-cvv-reveal" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;cursor:pointer;">Reveal</button>
          <button type="button" class="card-cvv-copy" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#34d399;font-size:10px;font-weight:700;cursor:pointer;">Copy</button>
        </div>
      </div>` : ""}
    `;
        const numSpan = el.querySelector(".card-num-val");
        const numRevBtn = el.querySelector(".card-num-reveal");
        const numCopyBtn = el.querySelector(".card-num-copy");
        if (numRevBtn) numRevBtn.addEventListener("click", ()=>{
            numRevealed = !numRevealed;
            numSpan.textContent = numRevealed ? num : $e3ba92ab3b2980d6$var$maskCardNumber(num);
            numRevBtn.textContent = numRevealed ? "Hide" : "Reveal";
            if (numRevealed) setTimeout(()=>{
                numRevealed = false;
                numSpan.textContent = $e3ba92ab3b2980d6$var$maskCardNumber(num);
                numRevBtn.textContent = "Reveal";
            }, 15000);
        });
        if (numCopyBtn) numCopyBtn.addEventListener("click", ()=>$e3ba92ab3b2980d6$var$copySensitive(num, "Card number copied"));
        const cvvSpan = el.querySelector(".card-cvv-val");
        const cvvRevBtn = el.querySelector(".card-cvv-reveal");
        const cvvCopyBtn = el.querySelector(".card-cvv-copy");
        if (cvvRevBtn) cvvRevBtn.addEventListener("click", ()=>{
            cvvRevealed = !cvvRevealed;
            cvvSpan.textContent = cvvRevealed ? cvv : "\u2022\u2022\u2022";
            cvvRevBtn.textContent = cvvRevealed ? "Hide" : "Reveal";
            if (cvvRevealed) setTimeout(()=>{
                cvvRevealed = false;
                cvvSpan.textContent = "\u2022\u2022\u2022";
                cvvRevBtn.textContent = "Reveal";
            }, 15000);
        });
        if (cvvCopyBtn) cvvCopyBtn.addEventListener("click", ()=>$e3ba92ab3b2980d6$var$copySensitive(cvv, "CVV copied"));
        $e3ba92ab3b2980d6$var$cardsList.appendChild(el);
    }
}
// --- SECTIONS TAB (Core Apps + Quick Tools + Merged & Social Security sub-sections) ---
function $e3ba92ab3b2980d6$var$renderSectionsTab() {
    const access = $e3ba92ab3b2980d6$var$authState?.access;
    const baseUrl = $e3ba92ab3b2980d6$var$authState?.webVaultUrl;
    $e3ba92ab3b2980d6$var$panelSections.innerHTML = "";
    const canUse = (id)=>(0, $67407b348d2779f6$export$da760b8d7f3882bd)(access, id) !== "none";
    const renderGroup = (title, apps)=>{
        const visibleApps = apps.filter((app)=>{
            if (canUse(app.id)) return true;
            return (app.children || []).some((ch)=>canUse(ch.parentPermId || ch.id));
        });
        if (visibleApps.length === 0) return;
        const section = document.createElement("div");
        section.style.marginBottom = "14px";
        const hdr = document.createElement("div");
        hdr.style.cssText = "font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;padding:4px 2px 6px;";
        hdr.textContent = `${title} (${visibleApps.length})`;
        section.appendChild(hdr);
        for (const app of visibleApps){
            const parentAllowed = canUse(app.id);
            const accessibleChildren = (app.children || []).filter((ch)=>canUse(ch.parentPermId || ch.id));
            const card = document.createElement("div");
            card.style.cssText = "margin-bottom:6px;border-radius:10px;border:1px solid #1e293b;background:#0f172a;overflow:hidden;";
            const row = document.createElement("div");
            row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;";
            const openBtn = document.createElement("button");
            openBtn.type = "button";
            openBtn.style.cssText = "flex:1;min-width:0;text-align:left;background:none;border:none;color:#f1f5f9;font-size:12px;font-weight:700;display:flex;align-items:center;gap:8px;cursor:pointer;padding:0;";
            openBtn.innerHTML = `<span>${app.icon}</span><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${$e3ba92ab3b2980d6$var$escapeHtml(app.label)}</span>`;
            openBtn.addEventListener("click", ()=>{
                if (!parentAllowed) return;
                if (app.inExtensionTab) $e3ba92ab3b2980d6$var$switchTab(app.inExtensionTab);
                else $e3ba92ab3b2980d6$var$sendBg({
                    type: "OPEN_WEB_APP",
                    url: (0, $67407b348d2779f6$export$8a766086a5e0f044)(baseUrl, app)
                });
            });
            const rightControls = document.createElement("div");
            rightControls.style.cssText = "display:flex;align-items:center;gap:4px;flex-shrink:0;";
            let subContainer = null;
            if (accessibleChildren.length > 0) {
                const menuBtn = document.createElement("button");
                menuBtn.type = "button";
                menuBtn.textContent = `Menu (${accessibleChildren.length}) \u{25BE}`;
                menuBtn.style.cssText = "padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;cursor:pointer;";
                subContainer = document.createElement("div");
                subContainer.className = "hidden";
                subContainer.style.cssText = "border-top:1px solid #1e293b;background:#020617;padding:6px 8px;display:flex;flex-direction:column;gap:3px;";
                let lastGroup = null;
                for (const ch of accessibleChildren){
                    if (ch.group && ch.group !== lastGroup) {
                        lastGroup = ch.group;
                        const gLbl = document.createElement("div");
                        gLbl.style.cssText = "font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;padding:4px 4px 1px;";
                        gLbl.textContent = ch.group;
                        subContainer.appendChild(gLbl);
                    }
                    const chBtn = document.createElement("button");
                    chBtn.type = "button";
                    chBtn.style.cssText = "width:100%;text-align:left;padding:6px 8px;border-radius:7px;border:none;background:transparent;color:#cbd5e1;font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:space-between;cursor:pointer;";
                    chBtn.innerHTML = `<span>${ch.icon || "\u2022"} ${$e3ba92ab3b2980d6$var$escapeHtml(ch.label)}</span><span style="color:#64748b;font-size:10px;">${ch.inExtensionTab ? "Tab" : "\u2197"}</span>`;
                    chBtn.addEventListener("mouseenter", ()=>chBtn.style.background = "#1e293b");
                    chBtn.addEventListener("mouseleave", ()=>chBtn.style.background = "transparent");
                    chBtn.addEventListener("click", ()=>{
                        if (ch.inExtensionTab) $e3ba92ab3b2980d6$var$switchTab(ch.inExtensionTab);
                        else $e3ba92ab3b2980d6$var$sendBg({
                            type: "OPEN_WEB_APP",
                            url: (0, $67407b348d2779f6$export$8a766086a5e0f044)(baseUrl, ch)
                        });
                    });
                    subContainer.appendChild(chBtn);
                }
                menuBtn.addEventListener("click", ()=>{
                    const opening = subContainer.classList.contains("hidden");
                    subContainer.classList.toggle("hidden");
                    menuBtn.textContent = `Menu (${accessibleChildren.length}) ${opening ? "\u25B4" : "\u25BE"}`;
                });
                rightControls.appendChild(menuBtn);
            }
            if (parentAllowed) {
                const extBtn = document.createElement("button");
                extBtn.type = "button";
                extBtn.title = `Open ${app.label} in Web App`;
                extBtn.textContent = "\u2197";
                extBtn.style.cssText = "padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#93c5fd;font-size:11px;font-weight:700;cursor:pointer;";
                extBtn.addEventListener("click", ()=>{
                    $e3ba92ab3b2980d6$var$sendBg({
                        type: "OPEN_WEB_APP",
                        url: (0, $67407b348d2779f6$export$8a766086a5e0f044)(baseUrl, app)
                    });
                });
                rightControls.appendChild(extBtn);
            }
            row.appendChild(openBtn);
            row.appendChild(rightControls);
            card.appendChild(row);
            if (subContainer) card.appendChild(subContainer);
            section.appendChild(card);
        }
        $e3ba92ab3b2980d6$var$panelSections.appendChild(section);
    };
    renderGroup("Core Apps", (0, $67407b348d2779f6$export$82851847b2eea3c5));
    renderGroup("Quick Tools", (0, $67407b348d2779f6$export$20d9a4459caa71a1));
}
// --- SETTINGS PANEL ---
async function $e3ba92ab3b2980d6$var$renderSettings() {
    const { settings: settings } = await $e3ba92ab3b2980d6$var$sendBg({
        type: "GET_SETTINGS"
    });
    const autofillOn = settings?.autofillEnabled !== false;
    const ignored = Array.isArray(settings?.ignoredHosts) ? settings.ignoredHosts : [];
    const isCurrentIgnored = $e3ba92ab3b2980d6$var$currentPageHost && ignored.includes($e3ba92ab3b2980d6$var$currentPageHost);
    $e3ba92ab3b2980d6$var$settingsBody.innerHTML = `
    <div style="padding:12px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <div>
        <div style="font-size:12px;font-weight:800;color:#fff;">Autofill Field Icon</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Show SLH icon inside login fields (fills only when clicked, never auto-submits).</div>
      </div>
      <input type="checkbox" id="set-autofill-toggle" ${autofillOn ? "checked" : ""} style="width:18px;height:18px;accent-color:#3b82f6;cursor:pointer;flex-shrink:0;" />
    </div>

    ${$e3ba92ab3b2980d6$var$currentPageHost ? `
    <div style="padding:12px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <div style="min-width:0;">
        <div style="font-size:12px;font-weight:800;color:#fff;">Current site</div>
        <div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${$e3ba92ab3b2980d6$var$escapeHtml($e3ba92ab3b2980d6$var$currentPageHost)}</div>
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
      <div><strong style="color:#e2e8f0;">Version:</strong> ${$e3ba92ab3b2980d6$var$APP_VERSION}</div>
      <div><strong style="color:#e2e8f0;">Auto-Lock:</strong> ${$e3ba92ab3b2980d6$var$authState?.autoLockMinutes > 0 ? `${$e3ba92ab3b2980d6$var$authState.autoLockMinutes} min (from SLH Settings)` : "Disabled"}</div>
      <div><strong style="color:#e2e8f0;">Storage:</strong> Session-only (clears on browser close)</div>
    </div>

    <button type="button" id="set-signout"
      style="width:100%;padding:10px;border-radius:10px;border:1px solid rgba(244,63,94,0.4);background:rgba(244,63,94,0.14);color:#fecdd3;font-size:12px;font-weight:800;cursor:pointer;">
      Sign Out
    </button>
  `;
    document.getElementById("set-autofill-toggle").addEventListener("change", async (e)=>{
        await $e3ba92ab3b2980d6$var$sendBg({
            type: "UPDATE_SETTINGS",
            patch: {
                autofillEnabled: e.target.checked
            }
        });
        $e3ba92ab3b2980d6$var$showToast(e.target.checked ? "Autofill enabled" : "Autofill paused");
    });
    document.getElementById("set-toggle-site")?.addEventListener("click", async ()=>{
        await $e3ba92ab3b2980d6$var$sendBg({
            type: isCurrentIgnored ? "UNIGNORE_HOST" : "IGNORE_HOST",
            hostname: $e3ba92ab3b2980d6$var$currentPageHost
        });
        $e3ba92ab3b2980d6$var$showToast(isCurrentIgnored ? `Re-enabled on ${$e3ba92ab3b2980d6$var$currentPageHost}` : `Hidden on ${$e3ba92ab3b2980d6$var$currentPageHost}`);
        $e3ba92ab3b2980d6$var$renderSettings();
    });
    const ignoredListEl = document.getElementById("set-ignored-list");
    for (const host of ignored){
        const row = document.createElement("div");
        row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:7px;background:#020617;font-size:11px;";
        row.innerHTML = `<span style="color:#cbd5e1;">${$e3ba92ab3b2980d6$var$escapeHtml(host)}</span><button type="button" style="background:none;border:none;color:#93c5fd;font-size:11px;font-weight:700;cursor:pointer;">Remove</button>`;
        row.querySelector("button").addEventListener("click", async ()=>{
            await $e3ba92ab3b2980d6$var$sendBg({
                type: "UNIGNORE_HOST",
                hostname: host
            });
            $e3ba92ab3b2980d6$var$renderSettings();
        });
        ignoredListEl.appendChild(row);
    }
    document.getElementById("set-signout").addEventListener("click", async ()=>{
        await $e3ba92ab3b2980d6$var$sendBg({
            type: "SIGN_OUT"
        });
        $e3ba92ab3b2980d6$var$vaultItems = null;
        $e3ba92ab3b2980d6$var$cardsItems = null;
        $e3ba92ab3b2980d6$var$panelSettings.classList.add("hidden");
        $e3ba92ab3b2980d6$var$showView("signin");
    });
}
$e3ba92ab3b2980d6$var$init();


