// Shared local-only Sync Status registry (zero network requests, zero polling).

export const SYNC_STATUS_STORAGE_KEY = "slh_sync_status_registry_v1"
export const SYNC_STATUS_SELECTED_KEY = "slh_sync_status_selected_apps_v1"
export const SYNC_STATUS_UPDATED_EVENT = "slh-sync-status-updated"

export const DEFAULT_SYNC_STATUS_APPS = [
  "type-app-dev-journal",
  "type-medications",
  "type-pillbox",
] as const

export interface SyncStatusEntry {
  appId: string
  ok: boolean
  lastSuccessAt: string | null
  lastAttemptAt: string
  lastError: string | null
  table: string | null
}

/**
 * Records an app's latest sync result strictly in localStorage (no network, try/catch safe).
 */
export function recordSyncStatus(
  appId: string,
  info: { ok: boolean; at?: string; error?: string | null; table?: string | null }
): void {
  try {
    if (!appId || typeof window === "undefined") return
    const at = info.at || new Date().toISOString()
    const all = loadAllSyncStatuses()
    const prev = all[appId]
    all[appId] = {
      appId,
      ok: Boolean(info.ok),
      lastSuccessAt: info.ok ? at : prev?.lastSuccessAt || null,
      lastAttemptAt: at,
      lastError: info.ok ? null : info.error ? String(info.error) : "Sync failed",
      table: info.table ?? prev?.table ?? null,
    }
    localStorage.setItem(SYNC_STATUS_STORAGE_KEY, JSON.stringify(all))
    window.dispatchEvent(new CustomEvent(SYNC_STATUS_UPDATED_EVENT, { detail: all }))
  } catch {}
}

export function loadAllSyncStatuses(): Record<string, SyncStatusEntry> {
  try {
    if (typeof window === "undefined") return {}
    const raw = JSON.parse(localStorage.getItem(SYNC_STATUS_STORAGE_KEY) || "{}")
    return raw && typeof raw === "object" ? (raw as Record<string, SyncStatusEntry>) : {}
  } catch {
    return {}
  }
}

export function loadSyncStatus(appId: string): SyncStatusEntry | null {
  const all = loadAllSyncStatuses()
  return all[appId] || null
}

export function loadSyncStatusSelectedApps(): string[] {
  try {
    if (typeof window === "undefined") return [...DEFAULT_SYNC_STATUS_APPS]
    const raw = JSON.parse(localStorage.getItem(SYNC_STATUS_SELECTED_KEY) || "null")
    if (Array.isArray(raw)) return raw.map(String)
  } catch {}
  return [...DEFAULT_SYNC_STATUS_APPS]
}

export function saveSyncStatusSelectedApps(appIds: string[]): void {
  try {
    if (typeof window === "undefined") return
    localStorage.setItem(SYNC_STATUS_SELECTED_KEY, JSON.stringify(Array.from(new Set(appIds))))
  } catch {}
}
