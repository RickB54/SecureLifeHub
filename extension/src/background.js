import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY, WEB_VAULT_URL } from "./config.js";
import { resolveAccess } from "./sections-registry.js";

const SESSION_AUTH_KEY = "slh_ext_supabase_session_v2";
const SESSION_META_KEY = "slh_ext_meta_v2";
const SESSION_VAULT_CACHE_KEY = "slh_ext_vault_cache_v1";
const SESSION_CARDS_CACHE_KEY = "slh_ext_cards_cache_v1";
const SESSION_LAST_HANDOFF_ERR_KEY = "slh_ext_last_handoff_err";
const SESSION_PENDING_SWITCH_KEY = "slh_ext_pending_web_switch";
const SETTINGS_LOCAL_KEY = "slh_ext_settings_v2";
const REMEMBERED_EMAIL_KEY = "slh_ext_remembered_email";
const REMEMBER_PREF_KEY = "slh_ext_remember_pref";
const CLEANUP_FLAG_KEY = "slh_ext_v2_cleaned";
const LOCK_ALARM_NAME = "slh_ext_autolock_check";

const DEFAULT_TAB_ORDER = ["vault", "cards", "sections"];
const VALID_LOCK_MINUTES = [0, 5, 15, 30, 60];
const VALID_STALE_MINUTES = [5, 15, 30, 60];

function userPrefsKey(userId) {
  return `u:${userId}:slh_ext_ui_prefs_v1`;
}

function sanitizeWebAppUrl(raw) {
  const s = String(raw || "").trim().replace(/\/+$/, "");
  if (!s) return WEB_VAULT_URL;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) {
      return `${u.protocol}//${u.host}`;
    }
  } catch {}
  return WEB_VAULT_URL;
}

function defaultUserPrefs() {
  return {
    tabOrder: [...DEFAULT_TAB_ORDER],
    defaultTab: "vault",
    sectionOrder: [],
    hiddenSections: [],
    recentVaultIds: [],
    webAppUrl: WEB_VAULT_URL,
    lockAfterMinutes: 30,
    lockOnComputerLock: true,
    syncStaleMinutes: 15,
    autoSignInFromWeb: true,
    lockOnWebSignOut: false,
  };
}

function sanitizeUserPrefs(raw) {
  const def = defaultUserPrefs();
  if (!raw || typeof raw !== "object") return def;
  const tabOrder = Array.isArray(raw.tabOrder)
    ? Array.from(new Set(raw.tabOrder.filter((t) => DEFAULT_TAB_ORDER.includes(t))))
    : [];
  for (const t of DEFAULT_TAB_ORDER) {
    if (!tabOrder.includes(t)) tabOrder.push(t);
  }
  const defaultTab = DEFAULT_TAB_ORDER.includes(raw.defaultTab) ? raw.defaultTab : tabOrder[0];
  const sectionOrder = Array.isArray(raw.sectionOrder)
    ? Array.from(new Set(raw.sectionOrder.filter((x) => typeof x === "string")))
    : [];
  const hiddenSections = Array.isArray(raw.hiddenSections)
    ? Array.from(new Set(raw.hiddenSections.filter((x) => typeof x === "string")))
    : [];
  const recentVaultIds = Array.isArray(raw.recentVaultIds)
    ? Array.from(new Set(raw.recentVaultIds.filter((x) => typeof x === "string"))).slice(0, 5)
    : [];
  const webAppUrl = sanitizeWebAppUrl(raw.webAppUrl);
  const rawLock = Number(raw.lockAfterMinutes);
  const lockAfterMinutes = VALID_LOCK_MINUTES.includes(rawLock) ? rawLock : 30;
  const lockOnComputerLock = raw.lockOnComputerLock !== false;
  const rawStale = Number(raw.syncStaleMinutes);
  const syncStaleMinutes = VALID_STALE_MINUTES.includes(rawStale) ? rawStale : 15;
  const autoSignInFromWeb = raw.autoSignInFromWeb !== false;
  const lockOnWebSignOut = raw.lockOnWebSignOut === true;
  return {
    tabOrder,
    defaultTab,
    sectionOrder,
    hiddenSections,
    recentVaultIds,
    webAppUrl,
    lockAfterMinutes,
    lockOnComputerLock,
    syncStaleMinutes,
    autoSignInFromWeb,
    lockOnWebSignOut,
  };
}

async function getRememberedLogin() {
  try {
    const res = await chrome.storage.local.get([REMEMBERED_EMAIL_KEY, REMEMBER_PREF_KEY]);
    return {
      rememberLogin: res[REMEMBER_PREF_KEY] !== false,
      rememberedEmail: typeof res[REMEMBERED_EMAIL_KEY] === "string" ? res[REMEMBERED_EMAIL_KEY] : "",
    };
  } catch {
    return { rememberLogin: true, rememberedEmail: "" };
  }
}

async function saveRememberedLogin(remember, email) {
  try {
    if (remember && email) {
      await chrome.storage.local.set({
        [REMEMBER_PREF_KEY]: true,
        [REMEMBERED_EMAIL_KEY]: String(email).trim().toLowerCase(),
      });
    } else {
      await chrome.storage.local.set({ [REMEMBER_PREF_KEY]: Boolean(remember) });
      await chrome.storage.local.remove([REMEMBERED_EMAIL_KEY]);
    }
  } catch {}
}

async function forgetRememberedLogin() {
  try {
    await chrome.storage.local.remove([REMEMBERED_EMAIL_KEY]);
  } catch {}
}

async function recordRecentVaultId(userId, itemId) {
  if (!userId || !itemId) return [];
  const cur = await getUserPrefs(userId);
  const nextIds = [itemId, ...cur.recentVaultIds.filter((x) => x !== itemId)].slice(0, 5);
  await saveUserPrefs(userId, { recentVaultIds: nextIds });
  return nextIds;
}

async function getUserPrefs(userId) {
  if (!userId) return defaultUserPrefs();
  try {
    const key = userPrefsKey(userId);
    const res = await chrome.storage.local.get([key]);
    return sanitizeUserPrefs(res[key]);
  } catch {
    return defaultUserPrefs();
  }
}

async function saveUserPrefs(userId, patch) {
  if (!userId) return defaultUserPrefs();
  const cur = await getUserPrefs(userId);
  const next = sanitizeUserPrefs({ ...cur, ...patch });
  await chrome.storage.local.set({ [userPrefsKey(userId)]: next });
  return next;
}

async function resetUserPrefs(userId) {
  if (!userId) return defaultUserPrefs();
  const def = defaultUserPrefs();
  await chrome.storage.local.set({ [userPrefsKey(userId)]: def });
  return def;
}

// Custom storage adapter backed strictly by chrome.storage.session (cleared on browser close).
// Never writes auth tokens or credentials to chrome.storage.local.
const chromeSessionStorage = {
  async getItem(key) {
    try {
      const res = await chrome.storage.session.get([key]);
      return typeof res[key] === "string" ? res[key] : null;
    } catch {
      return null;
    }
  },
  async setItem(key, value) {
    try {
      await chrome.storage.session.set({ [key]: value });
    } catch {}
  },
  async removeItem(key) {
    try {
      await chrome.storage.session.remove([key]);
    } catch {}
  },
};

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: chromeSessionStorage,
    storageKey: SESSION_AUTH_KEY,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Strict in-memory caches ONLY (never written to persistent storage, wiped on lock/signout)
let accessCache = null; // { userId, email, isAdmin, mustChangePassword, permissions, autoLockMinutes }
let vaultIndexCache = null; // { userId, fetchedAt, items }
let cardsCache = null; // { userId, fetchedAt, items }
const domainTabCache = new Map(); // `${userId}:${host}` -> { fetchedAt, items }

const DEFAULT_SETTINGS = {
  autofillEnabled: true,
  ignoredHosts: [],
};

function clearInMemoryCaches() {
  accessCache = null;
  vaultIndexCache = null;
  cardsCache = null;
  domainTabCache.clear();
}

async function clearSessionDataCaches() {
  clearInMemoryCaches();
  try {
    await chrome.storage.session.remove([
      SESSION_VAULT_CACHE_KEY,
      SESSION_CARDS_CACHE_KEY,
      SESSION_PENDING_SWITCH_KEY,
      SESSION_LAST_HANDOFF_ERR_KEY,
    ]);
  } catch {}
}

async function getConfiguredOrigin(userId) {
  const prefs = await getUserPrefs(userId);
  try {
    return new URL(sanitizeWebAppUrl(prefs.webAppUrl || WEB_VAULT_URL)).origin;
  } catch {
    return new URL(WEB_VAULT_URL).origin;
  }
}

function getTabOrigin(sender) {
  const raw = sender?.tab?.url || sender?.url || "";
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
}

// One-time cleanup on install/update/startup: wipe legacy insecure plaintext caches from chrome.storage.local
async function cleanupLegacyLocalStorage() {
  try {
    const check = await chrome.storage.local.get([CLEANUP_FLAG_KEY]);
    if (check[CLEANUP_FLAG_KEY]) return;
    await chrome.storage.local.remove([
      "vaultItems",
      "sync_session",
      "user",
      "autoFillEnabled",
      "lastSelectedItemId",
      "recentItemsIds",
    ]);
    await chrome.storage.local.set({ [CLEANUP_FLAG_KEY]: true });
  } catch {}
}

chrome.runtime.onInstalled.addListener(() => {
  cleanupLegacyLocalStorage();
  chrome.alarms.create(LOCK_ALARM_NAME, { periodInMinutes: 1 });
});

chrome.runtime.onStartup.addListener(() => {
  cleanupLegacyLocalStorage();
  chrome.alarms.create(LOCK_ALARM_NAME, { periodInMinutes: 1 });
});

cleanupLegacyLocalStorage();

async function getExtSettings() {
  try {
    const res = await chrome.storage.local.get([SETTINGS_LOCAL_KEY]);
    const raw = res[SETTINGS_LOCAL_KEY] || {};
    return {
      autofillEnabled: raw.autofillEnabled !== false,
      ignoredHosts: Array.isArray(raw.ignoredHosts) ? raw.ignoredHosts : [],
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function saveExtSettings(partial) {
  const cur = await getExtSettings();
  const next = {
    autofillEnabled:
      partial.autofillEnabled !== undefined ? Boolean(partial.autofillEnabled) : cur.autofillEnabled,
    ignoredHosts: Array.isArray(partial.ignoredHosts) ? partial.ignoredHosts : cur.ignoredHosts,
  };
  await chrome.storage.local.set({ [SETTINGS_LOCAL_KEY]: next });
  return next;
}

async function getSessionMeta() {
  try {
    const res = await chrome.storage.session.get([SESSION_META_KEY]);
    return res[SESSION_META_KEY] || { isLocked: false, lastActivityAt: Date.now(), email: null, userId: null };
  } catch {
    return { isLocked: false, lastActivityAt: Date.now(), email: null, userId: null };
  }
}

async function setSessionMeta(patch) {
  const cur = await getSessionMeta();
  const next = { ...cur, ...patch };
  try {
    await chrome.storage.session.set({ [SESSION_META_KEY]: next });
  } catch {}
  return next;
}

async function touchActivity() {
  const meta = await getSessionMeta();
  if (!meta.isLocked) {
    await setSessionMeta({ lastActivityAt: Date.now() });
  }
}

function queryIdleState(seconds) {
  return new Promise((resolve) => {
    try {
      if (!chrome.idle?.queryState) {
        resolve("active");
        return;
      }
      chrome.idle.queryState(Math.max(15, seconds), (state) => {
        if (chrome.runtime.lastError) resolve("active");
        else resolve(state || "active");
      });
    } catch {
      resolve("active");
    }
  });
}

// Lock ONLY when: (a) browser closes (chrome.storage.session clears), (b) computer locks (if enabled),
// (c) chosen idle time passes while actually idle, or (d) user clicks Lock.
// A service-worker restart NEVER locks the extension.
async function checkAutoLock() {
  const meta = await getSessionMeta();
  if (meta.isLocked || !meta.email || !meta.userId) return;
  const prefs = await getUserPrefs(meta.userId);
  const timeoutMins = Number(prefs.lockAfterMinutes);
  if (!timeoutMins || timeoutMins <= 0) return; // "Never while browser is open"

  const idleState = await queryIdleState(timeoutMins * 60);
  if (idleState === "active") {
    // User is actively using Chrome — keep unlocked and refresh lastActivityAt
    await setSessionMeta({ lastActivityAt: Date.now() });
    return;
  }
  if (idleState === "locked" && prefs.lockOnComputerLock) {
    clearInMemoryCaches();
    await setSessionMeta({ isLocked: true });
    return;
  }
  const elapsedMs = Date.now() - (meta.lastActivityAt || Date.now());
  if (idleState === "idle" && elapsedMs >= timeoutMins * 60 * 1000) {
    clearInMemoryCaches();
    await setSessionMeta({ isLocked: true });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LOCK_ALARM_NAME) {
    checkAutoLock();
  }
});

// Lock immediately when the computer locks (if "Lock when my computer locks" is ON)
if (chrome.idle?.onStateChanged) {
  chrome.idle.onStateChanged.addListener(async (newState) => {
    if (newState === "locked") {
      const meta = await getSessionMeta();
      if (!meta.isLocked && meta.userId) {
        const prefs = await getUserPrefs(meta.userId);
        if (prefs.lockOnComputerLock) {
          clearInMemoryCaches();
          await setSessionMeta({ isLocked: true });
        }
      }
    }
  });
}

// Load user role & app permissions ONCE per session (extension uses its own Lock settings, not web app's Auto-Lock)
async function loadUserAccessState(sessionUser, force = false) {
  if (!sessionUser?.id) return null;
  if (!force && accessCache && accessCache.userId === sessionUser.id) {
    return accessCache;
  }

  const mustChangePassword = Boolean(sessionUser.app_metadata?.must_change_password);
  const email = (sessionUser.email || "").toLowerCase();

  let isAdmin = false;
  const permissions = {};

  if (!mustChangePassword) {
    try {
      const [roleRes, permsRes] = await Promise.all([
        supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", sessionUser.id)
          .maybeSingle(),
        supabase
          .from("user_app_permissions")
          .select("app_id, access_level")
          .eq("user_id", sessionUser.id),
      ]);

      if (!roleRes.error && roleRes.data?.role === "admin") {
        isAdmin = true;
      }
      if (!permsRes.error && Array.isArray(permsRes.data)) {
        for (const row of permsRes.data) {
          if (row.app_id && row.access_level) {
            permissions[row.app_id] = row.access_level;
          }
        }
      }
    } catch {}
  }

  accessCache = {
    userId: sessionUser.id,
    email,
    isAdmin,
    mustChangePassword,
    permissions,
  };

  await setSessionMeta({ email, userId: sessionUser.id });
  return accessCache;
}

async function getValidSession() {
  await checkAutoLock();
  const meta = await getSessionMeta();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.user) {
    return { status: "signed_out", session: null, meta };
  }
  const session = data.session;
  // Proactively refresh if expiring within 60s
  if (session.expires_at && session.expires_at * 1000 - Date.now() < 60000) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error || !refreshed.data?.session) {
      return { status: "signed_out", session: null, meta };
    }
  }
  const access = await loadUserAccessState(session.user);
  if (access?.mustChangePassword) {
    return { status: "must_change_password", session, access, meta };
  }
  if (meta.isLocked) {
    return { status: "locked", session, access, meta };
  }
  return { status: "authenticated", session, access, meta };
}

function normalizeHost(raw) {
  if (!raw) return "";
  let s = String(raw).toLowerCase().trim();
  s = s.replace(/^https?:\/\//, "");
  s = s.replace(/^www\./, "");
  s = s.split("/")[0].split("?")[0].split("#")[0].split(":")[0];
  return s;
}

function getRegistrableDomain(hostname) {
  const clean = normalizeHost(hostname);
  if (!clean) return "";
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  // Handle common 2-part public suffixes like co.uk, com.au
  const lastTwo = parts.slice(-2).join(".");
  if (/^(co|com|org|net|gov|edu)\.(uk|au|nz|jp|br|in|za)$/.test(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

function extractWebsites(rawWebsite) {
  if (!rawWebsite) return [];
  return String(rawWebsite)
    .split(/[\s,;]+/)
    .map((s) => normalizeHost(s))
    .filter(Boolean);
}

function hostMatchesStoredWebsite(currentHost, storedWebsite) {
  const host = normalizeHost(currentHost);
  if (!host || !storedWebsite) return false;
  const hostReg = getRegistrableDomain(host);
  const candidates = extractWebsites(storedWebsite);
  for (const stored of candidates) {
    if (host === stored || host.endsWith("." + stored) || stored.endsWith("." + host)) {
      return true;
    }
    const storedReg = getRegistrableDomain(stored);
    if (hostReg && storedReg && hostReg === storedReg) {
      return true;
    }
  }
  return false;
}

function isVaultLoginRow(r) {
  if (!r) return false;
  if (r.type !== "password" && r.type !== "login") return false;
  if (r.is_archived) return false;
  const cat = String(r.category || "").toLowerCase();
  if (cat === "medications" || cat === "health records") return false;
  if (String(r.title || "").startsWith("[SYSTEM]")) return false;
  return true;
}

async function handleSignIn({ email, password, rememberLogin }) {
  if (!navigator.onLine) {
    return { ok: false, code: "offline", error: "You appear to be offline. Check your connection and try again." };
  }
  try {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: String(password || ""),
    });
    if (error || !data?.session?.user) {
      const msg = error?.message || "Invalid email or password.";
      return { ok: false, code: "invalid_credentials", error: msg };
    }
    await clearSessionDataCaches();
    const access = await loadUserAccessState(data.session.user, true);
    if (access.mustChangePassword) {
      await supabase.auth.signOut();
      await chrome.storage.session.clear();
      return {
        ok: false,
        code: "must_change_password",
        error: "You must set a new password in the SecureLifeHub web app before using the extension.",
      };
    }
    if (rememberLogin !== undefined) {
      await saveRememberedLogin(Boolean(rememberLogin), cleanEmail);
    }
    await setSessionMeta({
      isLocked: false,
      lastActivityAt: Date.now(),
      email: access.email,
      userId: access.userId,
    });
    return { ok: true, access };
  } catch {
    return { ok: false, code: "network", error: "Network error while signing in. Please try again." };
  }
}

async function handleUnlock({ password }) {
  const meta = await getSessionMeta();
  if (!meta.email) {
    return { ok: false, code: "signed_out", error: "Session expired. Please sign in again." };
  }
  return handleSignIn({ email: meta.email, password });
}

async function handleLock() {
  await clearSessionDataCaches();
  await setSessionMeta({ isLocked: true });
  return { ok: true };
}

async function handleSignOut() {
  await clearSessionDataCaches();
  try {
    await supabase.auth.signOut();
  } catch {}
  try {
    await chrome.storage.session.clear();
  } catch {}
  return { ok: true };
}

// --- SESSION-CACHED LIGHT VAULT LIST + INCREMENTAL DELTA SYNC (ZERO BACKGROUND POLLING) ---
// Stores ONLY light fields (id, title, username, website, folder_id, is_favorite, updated_at) in chrome.storage.session.
// NEVER stores passwords, notes, or secrets. Cleared on lock, sign-out, and browser close.
function toLightVaultItem(r) {
  return {
    id: r.id,
    title: r.title || "Untitled",
    username: r.username || "",
    website: r.website || "",
    folder_id: r.folder_id || null,
    is_favorite: Boolean(r.is_favorite),
    updated_at: r.updated_at || null,
  };
}

function computeMaxUpdatedAt(items, fallback = null) {
  let maxIso = fallback;
  let maxMs = fallback ? Date.parse(fallback) || 0 : 0;
  for (const item of items) {
    if (!item?.updated_at) continue;
    const ms = Date.parse(item.updated_at) || 0;
    if (ms > maxMs) {
      maxMs = ms;
      maxIso = item.updated_at;
    }
  }
  return maxIso;
}

async function readSessionCache(key, userId) {
  try {
    const res = await chrome.storage.session.get([key]);
    const c = res[key];
    if (c && c.userId === userId && Array.isArray(c.items)) {
      return c;
    }
  } catch {}
  return null;
}

async function writeSessionCache(key, payload) {
  try {
    await chrome.storage.session.set({ [key]: payload });
  } catch {}
}

async function syncVaultCache(state, { force = false } = {}) {
  const userId = state.access.userId;
  const prefs = await getUserPrefs(userId);
  const staleMs = (prefs.syncStaleMinutes || 15) * 60 * 1000;
  const cached = await readSessionCache(SESSION_VAULT_CACHE_KEY, userId);

  if (cached && !force && Date.now() - cached.lastSyncedAt < staleMs) {
    return {
      ok: true,
      items: cached.items,
      lastSyncedAt: cached.lastSyncedAt,
      fromCache: true,
    };
  }

  // Incremental delta sync if we already have a cached baseline with updated_at
  if (cached && cached.lastMaxUpdatedAt) {
    try {
      const [deltaRes, idRes] = await Promise.all([
        supabase
          .from("vault_items")
          .select("id, title, username, website, folder_id, type, category, is_favorite, is_archived, updated_at")
          .eq("user_id", userId)
          .in("type", ["password", "login"])
          .gt("updated_at", cached.lastMaxUpdatedAt),
        supabase
          .from("vault_items")
          .select("id")
          .eq("user_id", userId)
          .in("type", ["password", "login"])
          .eq("is_archived", false),
      ]);

      if (deltaRes.error) return { ok: false, error: deltaRes.error.message };

      const byId = new Map(cached.items.map((item) => [item.id, item]));
      const changed = deltaRes.data || [];
      for (const row of changed) {
        if (isVaultLoginRow(row)) {
          byId.set(row.id, toLightVaultItem(row));
        } else {
          byId.delete(row.id);
        }
      }

      // Prune hard-deleted or newly archived rows using the tiny ID-only list
      if (!idRes.error && Array.isArray(idRes.data)) {
        const liveIds = new Set(idRes.data.map((r) => r.id));
        for (const id of Array.from(byId.keys())) {
          if (!liveIds.has(id)) byId.delete(id);
        }
      }

      const merged = Array.from(byId.values()).sort((a, b) =>
        String(a.title || "").localeCompare(String(b.title || ""))
      );
      const nextPayload = {
        userId,
        lastSyncedAt: Date.now(),
        lastMaxUpdatedAt: computeMaxUpdatedAt(merged, cached.lastMaxUpdatedAt),
        items: merged,
      };
      await writeSessionCache(SESSION_VAULT_CACHE_KEY, nextPayload);
      return {
        ok: true,
        items: merged,
        lastSyncedAt: nextPayload.lastSyncedAt,
        fromCache: false,
        deltaCount: changed.length,
      };
    } catch {
      // Offline fallback: return cached items if available
      return {
        ok: true,
        items: cached.items,
        lastSyncedAt: cached.lastSyncedAt,
        fromCache: true,
        offlineFallback: true,
      };
    }
  }

  // Initial full light-list load (once after unlock)
  try {
    const { data, error } = await supabase
      .from("vault_items")
      .select("id, title, username, website, folder_id, type, category, is_favorite, is_archived, updated_at")
      .eq("user_id", userId)
      .in("type", ["password", "login"])
      .order("title", { ascending: true });

    if (error) return { ok: false, error: error.message };

    const items = (data || []).filter(isVaultLoginRow).map(toLightVaultItem);
    const nextPayload = {
      userId,
      lastSyncedAt: Date.now(),
      lastMaxUpdatedAt: computeMaxUpdatedAt(items, new Date().toISOString()),
      items,
    };
    await writeSessionCache(SESSION_VAULT_CACHE_KEY, nextPayload);
    return {
      ok: true,
      items,
      lastSyncedAt: nextPayload.lastSyncedAt,
      fromCache: false,
    };
  } catch {
    return { ok: false, status: "offline", error: "Offline" };
  }
}

// Local domain matching against the session-cached light list (ZERO Supabase queries per page/click!)
async function handleGetSiteLogins({ hostname }) {
  const state = await getValidSession();
  if (state.status !== "authenticated") {
    return { ok: false, status: state.status };
  }
  if (resolveAccess(state.access, "passwords") === "none") {
    return { ok: false, status: "no_access" };
  }
  await touchActivity();

  const cleanHost = normalizeHost(hostname);
  const regDomain = getRegistrableDomain(cleanHost);
  if (!regDomain) return { ok: true, items: [] };

  const synced = await syncVaultCache(state, { force: false });
  if (!synced.ok) return synced;

  const matches = (synced.items || [])
    .filter((r) => hostMatchesStoredWebsite(cleanHost, r.website))
    .sort((a, b) => {
      const aExact = extractWebsites(a.website).includes(cleanHost) ? 1 : 0;
      const bExact = extractWebsites(b.website).includes(cleanHost) ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return (b.is_favorite ? 1 : 0) - (a.is_favorite ? 1 : 0);
    })
    .map((r) => ({
      id: r.id,
      title: r.title || "Untitled",
      username: r.username || "",
      website: r.website || "",
      is_favorite: Boolean(r.is_favorite),
    }));

  return { ok: true, items: matches };
}

// Fetch password ONLY for the single clicked login item (never cached persistently)
async function handleGetLoginSecret({ id }) {
  const state = await getValidSession();
  if (state.status !== "authenticated") {
    return { ok: false, status: state.status };
  }
  if (resolveAccess(state.access, "passwords") === "none") {
    return { ok: false, status: "no_access" };
  }
  await touchActivity();

  const { data, error } = await supabase
    .from("vault_items")
    .select("id, title, username, password, website, notes")
    .eq("user_id", state.access.userId)
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: error?.message || "Record not found" };
  }
  // Track the 5 most recently used Vault logins per user (IDs only, zero secrets)
  const recentVaultIds = await recordRecentVaultId(state.access.userId, data.id);
  return { ok: true, item: data, recentVaultIds };
}

// Session-cached Vault tab index (light projection — NO passwords or notes!)
async function handleGetVaultIndex({ force = false } = {}) {
  const state = await getValidSession();
  if (state.status !== "authenticated") {
    return { ok: false, status: state.status };
  }
  if (resolveAccess(state.access, "passwords") === "none") {
    return { ok: false, status: "no_access" };
  }
  await touchActivity();
  return syncVaultCache(state, { force });
}

function toLightCardItem(c) {
  return {
    id: c.id,
    title: c.title || "Untitled Card",
    category: c.category || "",
    is_favorite: Boolean(c.is_favorite),
    cardType: c.cardType || "",
    expiry: c.expiry || c.expiryDate || c.expiration || "",
    cardColor: c.cardColor || "#1e3a8a",
    updated_at: c.updated_at || null,
  };
}

// Session-cached Financial Cards list + delta sync (light fields ONLY — NO cardNumber or cvv!)
async function syncCardsCache(state, { force = false } = {}) {
  const userId = state.access.userId;
  const prefs = await getUserPrefs(userId);
  const staleMs = (prefs.syncStaleMinutes || 15) * 60 * 1000;
  const cached = await readSessionCache(SESSION_CARDS_CACHE_KEY, userId);

  if (cached && !force && Date.now() - cached.lastSyncedAt < staleMs) {
    return {
      ok: true,
      items: cached.items,
      lastSyncedAt: cached.lastSyncedAt,
      fromCache: true,
    };
  }

  const cardSelect =
    "id, title, category, is_favorite, is_archived, updated_at, cardType:item_metadata->>cardType, expiry:item_metadata->>expiry, expiryDate:item_metadata->>expiryDate, expiration:item_metadata->>expiration, cardColor:item_metadata->>cardColor";

  if (cached && cached.lastMaxUpdatedAt) {
    try {
      const [deltaRes, idRes] = await Promise.all([
        supabase
          .from("vault_items")
          .select(cardSelect)
          .eq("user_id", userId)
          .eq("type", "financial-card")
          .gt("updated_at", cached.lastMaxUpdatedAt),
        supabase
          .from("vault_items")
          .select("id")
          .eq("user_id", userId)
          .eq("type", "financial-card")
          .eq("is_archived", false),
      ]);

      if (deltaRes.error) return { ok: false, error: deltaRes.error.message };

      const byId = new Map(cached.items.map((c) => [c.id, c]));
      for (const row of deltaRes.data || []) {
        if (!row.is_archived) byId.set(row.id, toLightCardItem(row));
        else byId.delete(row.id);
      }
      if (!idRes.error && Array.isArray(idRes.data)) {
        const liveIds = new Set(idRes.data.map((r) => r.id));
        for (const id of Array.from(byId.keys())) {
          if (!liveIds.has(id)) byId.delete(id);
        }
      }
      const merged = Array.from(byId.values()).sort((a, b) =>
        String(a.title || "").localeCompare(String(b.title || ""))
      );
      const nextPayload = {
        userId,
        lastSyncedAt: Date.now(),
        lastMaxUpdatedAt: computeMaxUpdatedAt(merged, cached.lastMaxUpdatedAt),
        items: merged,
      };
      await writeSessionCache(SESSION_CARDS_CACHE_KEY, nextPayload);
      return { ok: true, items: merged, lastSyncedAt: nextPayload.lastSyncedAt, fromCache: false };
    } catch {
      return { ok: true, items: cached.items, lastSyncedAt: cached.lastSyncedAt, fromCache: true, offlineFallback: true };
    }
  }

  try {
    const { data, error } = await supabase
      .from("vault_items")
      .select(cardSelect)
      .eq("user_id", userId)
      .eq("type", "financial-card")
      .order("title", { ascending: true });

    if (error) return { ok: false, error: error.message };

    const items = (data || []).filter((c) => !c.is_archived).map(toLightCardItem);
    const nextPayload = {
      userId,
      lastSyncedAt: Date.now(),
      lastMaxUpdatedAt: computeMaxUpdatedAt(items, new Date().toISOString()),
      items,
    };
    await writeSessionCache(SESSION_CARDS_CACHE_KEY, nextPayload);
    return { ok: true, items, lastSyncedAt: nextPayload.lastSyncedAt, fromCache: false };
  } catch {
    return { ok: false, status: "offline", error: "Offline" };
  }
}

async function handleGetCards({ force = false } = {}) {
  const state = await getValidSession();
  if (state.status !== "authenticated") {
    return { ok: false, status: state.status };
  }
  if (resolveAccess(state.access, "financial-cards") === "none") {
    return { ok: false, status: "no_access" };
  }
  await touchActivity();
  return syncCardsCache(state, { force });
}

// Fetch full Financial Card details ONLY for the single clicked card (never cached persistently)
async function handleGetCardDetail({ id }) {
  const state = await getValidSession();
  if (state.status !== "authenticated") {
    return { ok: false, status: state.status };
  }
  if (resolveAccess(state.access, "financial-cards") === "none") {
    return { ok: false, status: "no_access" };
  }
  await touchActivity();

  const { data, error } = await supabase
    .from("vault_items")
    .select("id, title, category, notes, item_metadata")
    .eq("user_id", state.access.userId)
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: error?.message || "Card not found" };
  }
  return { ok: true, item: data };
}

// Safe one-time handoff to SLH Web App (calls POST /api/auth/extension-handoff with access token)
async function handleOpenWebApp({ path: rawPath, url: rawUrl } = {}) {
  const state = await getValidSession();
  const userId = state.access?.userId || null;
  const prefs = await getUserPrefs(userId);
  const baseUrl = sanitizeWebAppUrl(prefs.webAppUrl || WEB_VAULT_URL);

  // External non-SLH URL (e.g. launching a saved website from Vault): open directly with no handoff
  if (rawUrl && !rawUrl.startsWith(baseUrl) && !rawUrl.startsWith(WEB_VAULT_URL) && !rawUrl.startsWith("http://localhost:3005")) {
    await chrome.tabs.create({ url: rawUrl });
    return { ok: true };
  }

  let nextPath = "/";
  if (rawPath && typeof rawPath === "string" && rawPath.startsWith("/")) {
    nextPath = rawPath;
  } else if (rawUrl && typeof rawUrl === "string") {
    try {
      const u = new URL(rawUrl);
      nextPath = `${u.pathname}${u.search}` || "/";
    } catch {}
  }

  // If locked, require unlocking inside the extension first (never bypass lock via web app)
  if (state.status === "locked") {
    return { ok: false, status: "locked", error: "Unlock the extension first." };
  }

  // If authenticated, request a single-use short-lived sign-in link from the web app server
  let handoffError = null;
  if (state.status === "authenticated" && state.session?.access_token) {
    try {
      const resp = await fetch(`${baseUrl}/api/auth/extension-handoff`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.session.access_token}`,
        },
        body: JSON.stringify({ next: nextPath }),
      });
      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        if (json?.ok && typeof json.handoffUrl === "string") {
          try { await chrome.storage.session.remove([SESSION_LAST_HANDOFF_ERR_KEY]); } catch {}
          await chrome.tabs.create({ url: json.handoffUrl });
          return { ok: true, handoff: true };
        }
        handoffError = "Server returned an unexpected handoff response.";
      } else {
        const errJson = await resp.json().catch(() => ({}));
        const reason = errJson?.error || resp.statusText || "Request failed";
        handoffError = `HTTP ${resp.status}: ${reason}`;
      }
    } catch (e) {
      handoffError = e?.message || "Could not reach web app server";
    }
  }

  if (handoffError) {
    try {
      await chrome.storage.session.set({
        [SESSION_LAST_HANDOFF_ERR_KEY]: { message: handoffError, baseUrl, at: Date.now() },
      });
    } catch {}
  }

  // Fallback: open the target SLH page directly
  await chrome.tabs.create({ url: `${baseUrl}${nextPath}` });
  return { ok: true, handoff: false, handoffError };
}

// Local vault search against the session-cached light list (ZERO Supabase queries!)
async function handleSearchVaultLogins({ query }) {
  const state = await getValidSession();
  if (state.status !== "authenticated") {
    return { ok: false, status: state.status };
  }
  if (resolveAccess(state.access, "passwords") === "none") {
    return { ok: false, status: "no_access" };
  }
  await touchActivity();

  const q = String(query || "").trim().toLowerCase();
  if (!q) return { ok: true, items: [] };

  const synced = await syncVaultCache(state, { force: false });
  if (!synced.ok) return synced;

  const items = (synced.items || [])
    .filter(
      (r) =>
        String(r.title || "").toLowerCase().includes(q) ||
        String(r.username || "").toLowerCase().includes(q) ||
        String(r.website || "").toLowerCase().includes(q)
    )
    .slice(0, 15)
    .map((r) => ({
      id: r.id,
      title: r.title || "Untitled",
      username: r.username || "",
      website: r.website || "",
    }));
  return { ok: true, items };
}

// Website -> Extension automatic sign-in via single-use OTP token (exact origin verified!)
async function completeWebToExtVerify({ tokenHash, email }) {
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: String(tokenHash || ""),
    type: "magiclink",
  });
  if (error || !data?.session?.user) {
    return { ok: false, error: error?.message || "One-time sign-in token expired." };
  }
  await clearSessionDataCaches();
  const access = await loadUserAccessState(data.session.user, true);
  if (access.mustChangePassword) {
    await supabase.auth.signOut();
    await chrome.storage.session.clear();
    return { ok: false, code: "must_change_password", error: "Must change password in web app first." };
  }
  const rem = await getRememberedLogin();
  if (rem.rememberLogin && (access.email || email)) {
    await saveRememberedLogin(true, access.email || email);
  }
  await setSessionMeta({
    isLocked: false,
    lastActivityAt: Date.now(),
    email: access.email || email || "",
    userId: access.userId,
  });
  return { ok: true, status: "signed_in", email: access.email };
}

async function handleWebToExtSignIn({ tokenHash, uid, email }, sender) {
  const tabOrigin = getTabOrigin(sender);
  const st = await getValidSession();
  const activeUserId = st.access?.userId || st.meta?.userId || null;
  const expectedOrigin = await getConfiguredOrigin(activeUserId);

  if (!tabOrigin || tabOrigin !== expectedOrigin) {
    return { ok: false, error: "Origin mismatch" };
  }

  const prefs = await getUserPrefs(activeUserId || uid);
  if (prefs.autoSignInFromWeb === false) {
    return { ok: true, status: "disabled_by_user" };
  }

  // Already signed in as the exact same user
  if (st.status === "authenticated" && st.access?.userId === uid) {
    return { ok: true, status: "already_signed_in" };
  }

  // Signed in (or locked) as a DIFFERENT user — require explicit confirmation before switching!
  if ((st.status === "authenticated" || st.status === "locked") && activeUserId && activeUserId !== uid) {
    await chrome.storage.session.set({
      [SESSION_PENDING_SWITCH_KEY]: {
        tokenHash: String(tokenHash || ""),
        uid: String(uid || ""),
        email: String(email || ""),
        currentEmail: st.meta?.email || st.access?.email || "",
        receivedAt: Date.now(),
      },
    });
    return { ok: true, status: "confirm_switch" };
  }

  return completeWebToExtVerify({ tokenHash, email });
}

async function handleGetWebAppStatus(userId) {
  const expectedOrigin = await getConfiguredOrigin(userId);
  try {
    const tabs = await chrome.tabs.query({ url: `${expectedOrigin}/*` });
    if (!tabs || tabs.length === 0) {
      return { open: false, signedIn: false, email: null, origin: expectedOrigin };
    }
    const tab = tabs.find((t) => t.active) || tabs[0];
    const resp = await new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 900);
      chrome.tabs.sendMessage(tab.id, { action: "SLH_QUERY_WEB_AUTH_STATUS" }, (r) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (chrome.runtime.lastError) resolve(null);
        else resolve(r || null);
      });
    });
    if (resp && typeof resp.signedIn === "boolean") {
      return { open: true, signedIn: resp.signedIn, email: resp.email || null, origin: expectedOrigin };
    }
    return { open: true, signedIn: null, email: null, origin: expectedOrigin };
  } catch {
    return { open: false, signedIn: false, email: null, origin: expectedOrigin };
  }
}

async function handleGetSyncStatus() {
  const st = await getValidSession();
  if (st.status !== "authenticated") {
    return { ok: true, lastSyncedAt: null, vaultCount: 0, cardsCount: 0 };
  }
  const vCache = await readSessionCache(SESSION_VAULT_CACHE_KEY, st.access.userId);
  const cCache = await readSessionCache(SESSION_CARDS_CACHE_KEY, st.access.userId);
  return {
    ok: true,
    lastSyncedAt: vCache?.lastSyncedAt || cCache?.lastSyncedAt || null,
    vaultCount: vCache?.items?.length || 0,
    cardsCount: cCache?.items?.length || 0,
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message?.type) {
        case "GET_AUTH_STATE": {
          const st = await getValidSession();
          const settings = await getExtSettings();
          const userId = st.access?.userId || st.meta?.userId || null;
          const userPrefs = await getUserPrefs(userId);
          const rem = await getRememberedLogin();
          const sesExtra = await chrome.storage.session
            .get([SESSION_LAST_HANDOFF_ERR_KEY, SESSION_PENDING_SWITCH_KEY])
            .catch(() => ({}));
          const syncStatus = await handleGetSyncStatus();
          sendResponse({
            ok: true,
            status: st.status,
            access: st.access || null,
            email: st.meta?.email || st.access?.email || null,
            settings,
            userPrefs,
            rememberLogin: rem.rememberLogin,
            rememberedEmail: rem.rememberedEmail,
            webVaultUrl: userPrefs.webAppUrl || WEB_VAULT_URL,
            lastHandoffError: sesExtra[SESSION_LAST_HANDOFF_ERR_KEY] || null,
            pendingWebSwitch: sesExtra[SESSION_PENDING_SWITCH_KEY] || null,
            syncStatus,
          });
          return;
        }
        case "IS_CONFIGURED_WEB_APP_ORIGIN": {
          const tabOrigin = getTabOrigin(sender);
          const st = await getValidSession();
          const userId = st.access?.userId || st.meta?.userId || null;
          const expectedOrigin = await getConfiguredOrigin(userId);
          const prefs = await getUserPrefs(userId);
          const match = Boolean(tabOrigin && tabOrigin === expectedOrigin);
          sendResponse({
            ok: true,
            match,
            status: st.status,
            currentUserId: userId,
            autoSignInFromWeb: prefs.autoSignInFromWeb !== false,
          });
          return;
        }
        case "WEB_TO_EXT_SIGN_IN": {
          sendResponse(await handleWebToExtSignIn(message, sender));
          return;
        }
        case "CONFIRM_PENDING_WEB_SWITCH": {
          const res = await chrome.storage.session.get([SESSION_PENDING_SWITCH_KEY]).catch(() => ({}));
          const pending = res[SESSION_PENDING_SWITCH_KEY];
          await chrome.storage.session.remove([SESSION_PENDING_SWITCH_KEY]).catch(() => {});
          if (!pending?.tokenHash) {
            sendResponse({ ok: false, error: "Pending switch expired." });
            return;
          }
          try { await supabase.auth.signOut(); } catch {}
          sendResponse(await completeWebToExtVerify({ tokenHash: pending.tokenHash, email: pending.email }));
          return;
        }
        case "DISMISS_PENDING_WEB_SWITCH": {
          await chrome.storage.session.remove([SESSION_PENDING_SWITCH_KEY]).catch(() => {});
          sendResponse({ ok: true });
          return;
        }
        case "WEB_SIGNED_OUT_LOCK": {
          const tabOrigin = getTabOrigin(sender);
          const st = await getValidSession();
          const userId = st.access?.userId || st.meta?.userId || null;
          const expectedOrigin = await getConfiguredOrigin(userId);
          if (!tabOrigin || tabOrigin !== expectedOrigin) {
            sendResponse({ ok: false, error: "Origin mismatch" });
            return;
          }
          if (st.status === "authenticated") {
            await handleLock();
          }
          sendResponse({ ok: true });
          return;
        }
        case "WEB_EXT_PREFS_UPDATE": {
          const tabOrigin = getTabOrigin(sender);
          const st = await getValidSession();
          const userId = st.access?.userId || st.meta?.userId || null;
          const expectedOrigin = await getConfiguredOrigin(userId);
          if (tabOrigin && tabOrigin === expectedOrigin && userId) {
            await saveUserPrefs(userId, {
              autoSignInFromWeb: message.autoSignInFromWeb !== false,
              lockOnWebSignOut: message.lockOnWebSignOut === true,
            });
          }
          sendResponse({ ok: true });
          return;
        }
        case "GET_WEB_APP_STATUS": {
          const st = await getValidSession();
          const userId = st.access?.userId || st.meta?.userId || null;
          sendResponse({ ok: true, ...(await handleGetWebAppStatus(userId)) });
          return;
        }
        case "GET_SYNC_STATUS": {
          sendResponse(await handleGetSyncStatus());
          return;
        }
        case "SYNC_NOW": {
          const st = await getValidSession();
          if (st.status !== "authenticated") {
            sendResponse({ ok: false, status: st.status });
            return;
          }
          const v = await syncVaultCache(st, { force: true });
          const c = resolveAccess(st.access, "financial-cards") !== "none"
            ? await syncCardsCache(st, { force: true })
            : { ok: true, items: [] };
          sendResponse({
            ok: Boolean(v.ok),
            error: v.error || c.error || null,
            lastSyncedAt: v.lastSyncedAt || Date.now(),
            vaultCount: v.items?.length || 0,
            cardsCount: c.items?.length || 0,
            deltaCount: v.deltaCount,
          });
          return;
        }
        case "CLEAR_HANDOFF_ERROR": {
          await chrome.storage.session.remove([SESSION_LAST_HANDOFF_ERR_KEY]).catch(() => {});
          sendResponse({ ok: true });
          return;
        }
        case "OPEN_OFFLINE_GUIDE": {
          await chrome.tabs.create({ url: chrome.runtime.getURL("guide.html") });
          sendResponse({ ok: true });
          return;
        }
        case "FORGET_REMEMBERED_LOGIN": {
          await forgetRememberedLogin();
          sendResponse({ ok: true });
          return;
        }
        case "SET_REMEMBER_PREF": {
          await saveRememberedLogin(Boolean(message.remember), message.remember ? message.email : "");
          sendResponse({ ok: true });
          return;
        }
        case "OPEN_UNLOCK_WINDOW": {
          const tabId = sender?.tab?.id || message.tabId || "";
          const windowId = sender?.tab?.windowId || message.windowId || "";
          const url = chrome.runtime.getURL(`unlock.html?tabId=${encodeURIComponent(tabId)}&windowId=${encodeURIComponent(windowId)}`);
          await chrome.windows.create({
            url,
            type: "popup",
            width: 390,
            height: 430,
            focused: true,
          });
          sendResponse({ ok: true });
          return;
        }
        case "SEARCH_VAULT_LOGINS":
          sendResponse(await handleSearchVaultLogins(message));
          return;
        case "GET_USER_PREFS": {
          const st = await getValidSession();
          sendResponse({ ok: true, userPrefs: await getUserPrefs(st.access?.userId || null) });
          return;
        }
        case "SAVE_USER_PREFS": {
          const st = await getValidSession();
          if (!st.access?.userId) {
            sendResponse({ ok: false, error: "Not signed in" });
            return;
          }
          const next = await saveUserPrefs(st.access.userId, message.patch || {});
          sendResponse({ ok: true, userPrefs: next });
          return;
        }
        case "RESET_USER_PREFS": {
          const st = await getValidSession();
          if (!st.access?.userId) {
            sendResponse({ ok: false, error: "Not signed in" });
            return;
          }
          const def = await resetUserPrefs(st.access.userId);
          sendResponse({ ok: true, userPrefs: def });
          return;
        }
        case "SIGN_IN":
          sendResponse(await handleSignIn(message));
          return;
        case "UNLOCK":
          sendResponse(await handleUnlock(message));
          return;
        case "LOCK":
          sendResponse(await handleLock());
          return;
        case "SIGN_OUT":
          sendResponse(await handleSignOut());
          return;
        case "GET_SETTINGS":
          sendResponse({ ok: true, settings: await getExtSettings() });
          return;
        case "UPDATE_SETTINGS":
          sendResponse({ ok: true, settings: await saveExtSettings(message.patch || {}) });
          return;
        case "IGNORE_HOST": {
          const host = normalizeHost(message.hostname);
          const cur = await getExtSettings();
          const set = new Set(cur.ignoredHosts);
          if (host) set.add(host);
          const next = await saveExtSettings({ ignoredHosts: Array.from(set) });
          sendResponse({ ok: true, settings: next });
          return;
        }
        case "UNIGNORE_HOST": {
          const host = normalizeHost(message.hostname);
          const cur = await getExtSettings();
          const next = await saveExtSettings({
            ignoredHosts: cur.ignoredHosts.filter((h) => h !== host),
          });
          sendResponse({ ok: true, settings: next });
          return;
        }
        case "GET_SITE_LOGINS":
          sendResponse(await handleGetSiteLogins(message));
          return;
        case "GET_LOGIN_SECRET":
          sendResponse(await handleGetLoginSecret(message));
          return;
        case "GET_VAULT_INDEX":
          sendResponse(await handleGetVaultIndex(message));
          return;
        case "GET_CARDS":
          sendResponse(await handleGetCards(message));
          return;
        case "GET_CARD_DETAIL":
          sendResponse(await handleGetCardDetail(message));
          return;
        case "OPEN_WEB_APP": {
          sendResponse(await handleOpenWebApp(message));
          return;
        }
        default:
          sendResponse({ ok: false, error: "Unknown message type" });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || "Unexpected extension error" });
    }
  })();
  return true; // keep channel open for async response
});
