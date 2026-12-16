// Lightweight per-area sync status tracker (Dev Journal, Meds, Pill Box).
// Client-only localStorage cache + window event; zero Supabase egress.
// Never stores sensitive data, emails, medication names, or secrets.

import { getActiveStorageUserId, userScopedKey } from "./user-storage"

export type SyncStatusArea = "dev-journal" | "meds" | "pillbox"

export interface AreaSyncRecord {
  lastSuccessAt: string | null
  lastError: string | null
  lastErrorAt: string | null
  unsyncedCount: number
}

export type SyncStatusMap = Record<SyncStatusArea, AreaSyncRecord>

const STORAGE_KEY = "slh_area_sync_status_v1"
export const SYNC_STATUS_CHANGED_EVENT = "slh-sync-status-changed"

const EMPTY_RECORD: AreaSyncRecord = {
  lastSuccessAt: null,
  lastError: null,
  lastErrorAt: null,
  unsyncedCount: 0,
}

export function createEmptySyncStatusMap(): SyncStatusMap {
  return {
    "dev-journal": { ...EMPTY_RECORD },
    meds: { ...EMPTY_RECORD },
    pillbox: { ...EMPTY_RECORD },
  }
}

function resolveKey(userId?: string | null): string {
  const uid = userId || getActiveStorageUserId()
  return uid ? userScopedKey(STORAGE_KEY, uid) : STORAGE_KEY
}

export function readSyncStatusMap(userId?: string | null): SyncStatusMap {
  const base = createEmptySyncStatusMap()
  if (typeof window === "undefined") return base
  try {
    const raw = window.localStorage.getItem(resolveKey(userId))
    if (!raw) return base
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return base
    for (const area of ["dev-journal", "meds", "pillbox"] as SyncStatusArea[]) {
      const rec = parsed[area]
      if (rec && typeof rec === "object") {
        base[area] = {
          lastSuccessAt: typeof rec.lastSuccessAt === "string" ? rec.lastSuccessAt : null,
          lastError: typeof rec.lastError === "string" ? rec.lastError : null,
          lastErrorAt: typeof rec.lastErrorAt === "string" ? rec.lastErrorAt : null,
          unsyncedCount: Number.isFinite(Number(rec.unsyncedCount)) ? Math.max(0, Number(rec.unsyncedCount)) : 0,
        }
      }
    }
    return base
  } catch {
    return base
  }
}

function writeSyncStatusMap(next: SyncStatusMap, userId?: string | null): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(resolveKey(userId), JSON.stringify(next))
    window.dispatchEvent(new CustomEvent(SYNC_STATUS_CHANGED_EVENT))
  } catch {
    // Ignore storage errors
  }
}

export function recordAreaSyncSuccess(
  area: SyncStatusArea,
  options?: { userId?: string | null; syncedAt?: string; unsyncedCount?: number }
): void {
  if (typeof window === "undefined") return
  const map = readSyncStatusMap(options?.userId)
  map[area] = {
    lastSuccessAt: options?.syncedAt || new Date().toISOString(),
    lastError: null,
    lastErrorAt: null,
    unsyncedCount: options?.unsyncedCount ?? 0,
  }
  writeSyncStatusMap(map, options?.userId)
}

export function recordAreaSyncError(
  area: SyncStatusArea,
  errorMessage: string,
  options?: { userId?: string | null; unsyncedCount?: number }
): void {
  if (typeof window === "undefined") return
  const map = readSyncStatusMap(options?.userId)
  const cleanMsg = String(errorMessage || "Sync failed").slice(0, 220)
  map[area] = {
    ...map[area],
    lastError: cleanMsg,
    lastErrorAt: new Date().toISOString(),
    unsyncedCount: options?.unsyncedCount ?? map[area].unsyncedCount,
  }
  writeSyncStatusMap(map, options?.userId)
}

export function updateAreaUnsyncedCount(
  area: SyncStatusArea,
  unsyncedCount: number,
  userId?: string | null
): void {
  if (typeof window === "undefined") return
  const map = readSyncStatusMap(userId)
  map[area] = {
    ...map[area],
    unsyncedCount: Math.max(0, unsyncedCount),
  }
  writeSyncStatusMap(map, userId)
}
