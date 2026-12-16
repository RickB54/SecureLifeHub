/**
 * journalSync.ts
 *
 * Slender, low-egress Supabase synchronization layer for App Dev Journal.
 * Mirrors journal localStorage keys with gzip compression, metadata-first pulling,
 * content-hashed incremental upserts, offline queueing, and conflict reconciliation.
 */

import { supabase } from "@/lib/supabase"
import { gzipCompress, gzipDecompress, getContentHash, getByteLength } from "./compression"
import { getActiveStorageUserId, userScopedKey } from "@/lib/user-storage"
import {
  mergeJournalCollectionById,
  shouldRefetchJournalOnReturn,
} from "@/lib/journal-sync-helpers"
import {
  recordAreaSyncError,
  recordAreaSyncSuccess,
  updateAreaUnsyncedCount,
} from "@/lib/sync-status-store"

const COLLECTION_KEYS = new Set<string>(["projects", "ideas", "todos", "customFields", "journal-paid-services"])

function isEmptyJournalValue(val: string | null | undefined): boolean {
  if (val === null || val === undefined) return true
  const trimmed = val.trim()
  if (!trimmed || trimmed === "[]" || trimmed === "{}") return true
  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) return parsed.length === 0
    if (parsed && typeof parsed === "object") {
      if ("added" in parsed && "deleted" in parsed) {
        return Object.keys(parsed.added || {}).length === 0 && Object.keys(parsed.deleted || {}).length === 0
      }
      return Object.keys(parsed).length === 0
    }
  } catch {}
  return false
}

function getArrayCount(val: string | null | undefined): number {
  if (!val) return 0
  try {
    const parsed = JSON.parse(val)
    return Array.isArray(parsed) ? parsed.length : 0
  } catch {
    return 0
  }
}

function resolveScopedStorageKey(baseKey: string, userId?: string | null): string {
  const uid = userId || getActiveStorageUserId()
  return uid ? userScopedKey(uid, baseKey) : baseKey
}

function extractBaseSyncedKey(storageKey: string): string {
  const uid = getActiveStorageUserId()
  if (uid) {
    const prefix = `u:${uid}:`
    if (storageKey.startsWith(prefix)) {
      return storageKey.slice(prefix.length)
    }
  }
  return storageKey
}

export const SYNCED_KEYS = [
  "projects",
  "ideas",
  "todos",
  "customFields",
  "journal-shared-options",
  "journal-settings",
  "journal-paid-services",
  "journal-last-record",
  "journal-screenshot-nov-2026-imported",
  "journal-cover-corrections-v1",
  "journal-backup-2026-11-16",
] as const

export const EXCLUDED_PREFIXES = [
  "slh-ag-account-tracker",
  "slh-ag-tracker",
  "slh-journal-sync",
  "slh-journal-backup",
  "google_",
  "oauth_",
  "drive_",
  "sb-",
  "supabase.",
  "vault_",
]

export const MAX_COMPRESSED_BYTES = 4 * 1024 * 1024 // 4 MB limit

export type SyncState = "synced" | "syncing" | "offline" | "error"

export interface KeySyncMeta {
  hash: string
  updatedAt: string
  compressedSize: number
  recordCount?: number
  isTooLarge?: boolean
}

export interface JournalSyncMeta {
  lastSyncAt: string
  keys: Record<string, KeySyncMeta>
  unsyncedKeys?: string[]
  lastError?: string | null
}

export interface JournalSyncSnapshot {
  state: SyncState
  message: string
  unsyncedCount: number
  unsyncedKeys: string[]
  skippedReasons: Record<string, string>
  lastError: string | null
  lastSyncAt: string
}

const META_STORAGE_KEY = "slh-journal-sync-meta"

function loadSyncMeta(userId?: string | null): JournalSyncMeta {
  try {
    const raw = localStorage.getItem(resolveScopedStorageKey(META_STORAGE_KEY, userId))
    if (raw) return JSON.parse(raw)
  } catch {}
  return { lastSyncAt: "", keys: {} }
}

function saveSyncMeta(meta: JournalSyncMeta, userId?: string | null) {
  try {
    localStorage.setItem(resolveScopedStorageKey(META_STORAGE_KEY, userId), JSON.stringify(meta))
  } catch {}
}

class JournalSyncService {
  private state: SyncState = "synced"
  private statusMessage: string = "Synced"
  private lastError: string | null = null
  private skippedReasons: Record<string, string> = {}
  private listeners: Set<(state: SyncState, message: string, snapshot?: JournalSyncSnapshot) => void> = new Set()
  private pushTimeout: NodeJS.Timeout | null = null
  private pendingPushKeys: Set<string> = new Set()
  private offlineQueue: Set<string> = new Set()
  private hiddenAtTimestamp: number | null = null
  private isMounted: boolean = false
  private originalSetItem: typeof localStorage.setItem | null = null
  private originalRemoveItem: typeof localStorage.removeItem | null = null

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline)
      window.addEventListener("offline", this.handleOffline)
      document.addEventListener("visibilitychange", this.handleVisibilityChange)
    }
  }

  private getUnsyncedKeysList(): string[] {
    const meta = loadSyncMeta()
    const persisted = Array.isArray(meta.unsyncedKeys) ? meta.unsyncedKeys : []
    return Array.from(
      new Set<string>([
        ...persisted,
        ...Array.from(this.pendingPushKeys),
        ...Array.from(this.offlineQueue),
      ])
    )
  }

  private getUnsyncedCount(): number {
    return this.getUnsyncedKeysList().length
  }

  private persistUnsyncedKeys(keys: Iterable<string>, errMsg: string | null, userId?: string | null) {
    const meta = loadSyncMeta(userId)
    const unique = Array.from(new Set(keys))
    meta.unsyncedKeys = unique
    meta.lastError = errMsg
    saveSyncMeta(meta, userId)
    updateAreaUnsyncedCount("dev-journal", unique.length, userId)
  }

  public getSnapshot(): JournalSyncSnapshot {
    const meta = loadSyncMeta()
    const unsyncedKeys = this.getUnsyncedKeysList()
    return {
      state: this.state,
      message: this.statusMessage,
      unsyncedCount: unsyncedKeys.length,
      unsyncedKeys,
      skippedReasons: { ...this.skippedReasons },
      lastError: this.lastError ?? meta.lastError ?? null,
      lastSyncAt: meta.lastSyncAt || "",
    }
  }

  public subscribe(listener: (state: SyncState, message: string, snapshot?: JournalSyncSnapshot) => void) {
    this.listeners.add(listener)
    listener(this.state, this.statusMessage, this.getSnapshot())
    return () => {
      this.listeners.delete(listener)
    }
  }

  private setState(state: SyncState, message: string, errorDetail?: string | null) {
    this.state = state
    this.statusMessage = message
    if (errorDetail !== undefined) {
      this.lastError = errorDetail
    } else if (state === "synced") {
      this.lastError = null
    }
    const snap = this.getSnapshot()
    const notify = () => {
      for (const listener of this.listeners) {
        listener(this.state, this.statusMessage, snap)
      }
    }
    if (typeof queueMicrotask === "function") {
      queueMicrotask(notify)
    } else {
      setTimeout(notify, 0)
    }
  }

  public getState() {
    return { state: this.state, message: this.statusMessage }
  }

  // Intercept localStorage setItem and removeItem while Journal is mounted
  public mount() {
    if (this.isMounted || typeof window === "undefined") return
    this.isMounted = true
    this.hiddenAtTimestamp = null

    this.originalSetItem = localStorage.setItem.bind(localStorage)
    this.originalRemoveItem = localStorage.removeItem.bind(localStorage)

    localStorage.setItem = (key: string, value: string) => {
      this.originalSetItem!(key, value)
      const baseKey = extractBaseSyncedKey(key)
      if (this.isSyncedKey(baseKey)) {
        // Guard: never queue an empty collection overwrite automatically
        if (COLLECTION_KEYS.has(baseKey) && isEmptyJournalValue(value)) {
          return
        }
        this.schedulePush(baseKey)
      }
    }

    localStorage.removeItem = (key: string) => {
      this.originalRemoveItem!(key)
      // Never auto-push deletions of localStorage keys to cloud
    }
  }

  public unmount() {
    if (!this.isMounted || typeof window === "undefined") return
    this.isMounted = false

    if (this.originalSetItem) localStorage.setItem = this.originalSetItem
    if (this.originalRemoveItem) localStorage.removeItem = this.originalRemoveItem

    if (this.pushTimeout) {
      clearTimeout(this.pushTimeout)
      this.pushTimeout = null
    }

    // Flush any pending updates
    if (this.pendingPushKeys.size > 0) {
      void this.flushPendingPushes()
    }
  }

  private isSyncedKey(key: string): boolean {
    const lower = key.toLowerCase()
    // Security check: never sync any key whose name contains pin, password, token, or secret
    if (
      lower.includes("pin") ||
      lower.includes("password") ||
      lower.includes("token") ||
      lower.includes("secret")
    ) {
      return false
    }
    if (EXCLUDED_PREFIXES.some((prefix) => key.startsWith(prefix))) return false
    return (SYNCED_KEYS as readonly string[]).includes(key)
  }

  private handleOnline = () => {
    if (this.offlineQueue.size > 0) {
      for (const key of this.offlineQueue) {
        this.pendingPushKeys.add(key)
      }
      this.offlineQueue.clear()
      void this.flushPendingPushes()
    } else {
      this.setState("synced", "Online – synced")
    }
  }

  private handleOffline = () => {
    this.setState("offline", "Offline")
  }

  private handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      this.hiddenAtTimestamp = Date.now()
      // Flush any pending pushes immediately when tab is hidden
      if (this.pendingPushKeys.size > 0) {
        void this.flushPendingPushes()
      }
    } else if (document.visibilityState === "visible") {
      // Refetch incrementally ONLY when returning after 60+ seconds (no polling)
      const now = Date.now()
      if (shouldRefetchJournalOnReturn(this.hiddenAtTimestamp, now)) {
        void this.pullMetadataOnly()
      }
      this.hiddenAtTimestamp = null
    }
  }

  private schedulePush(key: string) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.offlineQueue.add(key)
      this.persistUnsyncedKeys([...this.offlineQueue, ...this.pendingPushKeys], "Offline — waiting to sync")
      this.setState("offline", "Offline (changes queued)")
      return
    }

    this.pendingPushKeys.add(key)
    this.persistUnsyncedKeys([...this.offlineQueue, ...this.pendingPushKeys], null)
    this.setState("syncing", "Syncing…")

    if (this.pushTimeout) {
      clearTimeout(this.pushTimeout)
    }

    // Push promptly to Supabase (400ms batch window)
    this.pushTimeout = setTimeout(() => {
      void this.flushPendingPushes()
    }, 400)
  }

  public async flushPendingPushes() {
    const meta = loadSyncMeta()
    const persistedUnsynced = Array.isArray(meta.unsyncedKeys) ? meta.unsyncedKeys : []
    const keysToPush = Array.from(new Set([...persistedUnsynced, ...this.pendingPushKeys]))
    if (keysToPush.length === 0) return

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      for (const k of keysToPush) this.offlineQueue.add(k)
      this.pendingPushKeys.clear()
      this.persistUnsyncedKeys(this.offlineQueue, "Offline — waiting to sync")
      this.setState("offline", "Offline (changes queued)")
      return
    }

    this.pendingPushKeys.clear()

    try {
      this.setState("syncing", "Syncing…")
      await this.pushKeys(keysToPush)
      this.persistUnsyncedKeys([], null)
      recordAreaSyncSuccess("dev-journal", { unsyncedCount: 0 })
      this.setState("synced", "Synced", null)
    } catch (err: any) {
      const msg = String(err?.message || "Failed to save Dev Journal to Supabase")
      for (const k of keysToPush) this.pendingPushKeys.add(k)
      this.persistUnsyncedKeys(this.pendingPushKeys, msg)
      recordAreaSyncError("dev-journal", msg, { unsyncedCount: this.pendingPushKeys.size })
      this.setState("error", msg, msg)
    }
  }

  // Batch upload changed keys (with empty-overwrite protection)
  private async pushKeys(keys: string[]) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return
    }

    const meta = loadSyncMeta(user.id)
    const recordsToUpsert: { user_id: string; key: string; value: string; updated_at: string }[] = []
    const nowIso = new Date().toISOString()

    for (const key of keys) {
      const scopedKey = resolveScopedStorageKey(key, user.id)
      const localVal = localStorage.getItem(scopedKey)
      if (localVal === null) continue

      // HARD GUARD: never push empty collection data over cloud data
      if (COLLECTION_KEYS.has(key) && isEmptyJournalValue(localVal)) {
        this.skippedReasons[key] = "Empty local list (protected from overwriting cloud data)"
        continue
      }

      const localCount = COLLECTION_KEYS.has(key) ? getArrayCount(localVal) : undefined
      const prevCount = meta.keys[key]?.recordCount
      // Guard: never push a drastic drop to 0 records over non-empty previously synced data
      if (typeof prevCount === "number" && prevCount > 0 && localCount === 0) {
        this.skippedReasons[key] = "Local list is empty while cloud has saved records"
        continue
      }

      const hash = await getContentHash(localVal)
      if (meta.keys[key]?.hash === hash) {
        delete this.skippedReasons[key]
        continue // Already matches cloud — stale unsynced flag will clear
      }

      const compressedVal = await gzipCompress(localVal)
      const compressedSize = getByteLength(compressedVal)

      if (compressedSize > MAX_COMPRESSED_BYTES) {
        meta.keys[key] = {
          hash,
          updatedAt: nowIso,
          compressedSize,
          recordCount: localCount,
          isTooLarge: true,
        }
        this.skippedReasons[key] = `Exceeds 4 MB cloud limit (${(compressedSize / (1024 * 1024)).toFixed(1)} MB)`
        continue
      }

      delete this.skippedReasons[key]

      recordsToUpsert.push({
        user_id: user.id,
        key,
        value: compressedVal,
        updated_at: nowIso,
      })

      meta.keys[key] = {
        hash,
        updatedAt: nowIso,
        compressedSize,
        recordCount: localCount,
        isTooLarge: false,
      }
    }

    if (recordsToUpsert.length > 0) {
      const { error } = await supabase
        .from("app_dev_journal_data")
        .upsert(recordsToUpsert, { onConflict: "user_id,key" })

      if (error) {
        throw new Error(error.message || "Could not save Dev Journal changes to Supabase")
      }
    }

    meta.lastSyncAt = nowIso
    meta.unsyncedKeys = []
    meta.lastError = null
    saveSyncMeta(meta, user.id)
  }

  // Metadata-first incremental pull: select key, updated_at only (rows changed since lastSyncAt)
  private async pullMetadataOnly(): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return false

    try {
      const meta = loadSyncMeta(user.id)
      let query = supabase
        .from("app_dev_journal_data")
        .select("key, updated_at")
        .eq("user_id", user.id)
      if (meta.lastSyncAt) {
        query = query.gt("updated_at", meta.lastSyncAt)
      }
      const { data: remoteMeta, error } = await query

      if (error) {
        recordAreaSyncError("dev-journal", error.message, { userId: user.id, unsyncedCount: this.getUnsyncedCount() })
        this.setState("error", error.message, error.message)
        return false
      }
      if (!remoteMeta) return false

      const keysToDownload: string[] = []
      for (const row of remoteMeta) {
        const localMeta = meta.keys[row.key]
        if (!localMeta || new Date(row.updated_at) > new Date(localMeta.updatedAt || 0)) {
          keysToDownload.push(row.key)
        }
      }

      if (keysToDownload.length > 0) {
        const changed = await this.downloadAndApplyKeys(keysToDownload, user.id)
        recordAreaSyncSuccess("dev-journal", { userId: user.id, unsyncedCount: this.getUnsyncedCount() })
        if (changed && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("slh_remount_journal"))
        }
        return changed
      }
      meta.lastSyncAt = new Date().toISOString()
      saveSyncMeta(meta, user.id)
      recordAreaSyncSuccess("dev-journal", { userId: user.id, unsyncedCount: this.getUnsyncedCount() })
      return false
    } catch (err: any) {
      const msg = String(err?.message || "Pull metadata check failed")
      recordAreaSyncError("dev-journal", msg, { userId: user.id, unsyncedCount: this.getUnsyncedCount() })
      this.setState("error", msg, msg)
      return false
    }
  }

  // Download and apply specific keys (user-scoped, never overwrites non-empty local with empty remote)
  private async downloadAndApplyKeys(keys: string[], userId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("app_dev_journal_data")
      .select("key, value, updated_at")
      .eq("user_id", userId)
      .in("key", keys)

    if (error || !data) return false

    const meta = loadSyncMeta(userId)
    let hasAppliedChange = false

    for (const row of data) {
      if (!row.value) continue
      const decompressedVal = await gzipDecompress(row.value)
      const scopedKey = resolveScopedStorageKey(row.key, userId)
      const localVal = localStorage.getItem(scopedKey)

      // Never overwrite non-empty local data with empty cloud data
      if (COLLECTION_KEYS.has(row.key) && isEmptyJournalValue(decompressedVal) && !isEmptyJournalValue(localVal)) {
        continue
      }

      if (localVal !== decompressedVal) {
        if (!isEmptyJournalValue(localVal)) {
          localStorage.setItem(`slh-journal-backup:${userId}:${row.key}`, localVal!)
        }
        const finalToWrite =
          !isEmptyJournalValue(localVal) && !isEmptyJournalValue(decompressedVal)
            ? this.mergeValues(row.key, localVal!, decompressedVal)
            : decompressedVal
        localStorage.setItem(scopedKey, finalToWrite)
        hasAppliedChange = true
      }

      const appliedVal = localStorage.getItem(scopedKey) || decompressedVal
      const hash = await getContentHash(appliedVal)
      meta.keys[row.key] = {
        hash,
        updatedAt: row.updated_at,
        compressedSize: getByteLength(row.value),
        recordCount: COLLECTION_KEYS.has(row.key) ? getArrayCount(appliedVal) : undefined,
      }
    }

    meta.lastSyncAt = new Date().toISOString()
    saveSyncMeta(meta, userId)

    return hasAppliedChange
  }

  // Initial reconcile on journal open with 8s timeout
  public async reconcileOnOpen(): Promise<void> {
    this.setState("syncing", "Syncing…")

    const reconcilePromise = this.performReconcile()
    const timeoutPromise = new Promise<{ timedOut: boolean }>((resolve) =>
      setTimeout(() => resolve({ timedOut: true }), 8000)
    )

    try {
      const res = await Promise.race([reconcilePromise, timeoutPromise])
      if (res && typeof res === "object" && "timedOut" in res && res.timedOut) {
        const msg = "Sync timed out (8s) — tap Retry"
        recordAreaSyncError("dev-journal", msg, { unsyncedCount: this.getUnsyncedCount() })
        this.setState("error", msg, msg)
        return
      }
      recordAreaSyncSuccess("dev-journal", { unsyncedCount: this.getUnsyncedCount() })
      this.setState("synced", "Synced", null)
    } catch (err: any) {
      const msg = String(err?.message || "Dev Journal sync failed")
      recordAreaSyncError("dev-journal", msg, { unsyncedCount: this.getUnsyncedCount() })
      this.setState("error", msg, msg)
    }
  }

  private async performReconcile(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      this.setState("synced", "Local only (guest)")
      return
    }

    // 1. Pull remote metadata (key, updated_at)
    const { data: remoteMetaRows, error: metaError } = await supabase
      .from("app_dev_journal_data")
      .select("key, updated_at")
      .eq("user_id", user.id)

    if (metaError) {
      throw new Error(metaError.message || "Failed to load Dev Journal cloud metadata")
    }

    const remoteMap = new Map<string, string>()
    if (remoteMetaRows) {
      for (const r of remoteMetaRows) {
        remoteMap.set(r.key, r.updated_at)
      }
    }

    const meta = loadSyncMeta(user.id)
    const keysToDownload: string[] = []
    const keysToPush: string[] = []
    let needsRemount = false

    for (const key of SYNCED_KEYS) {
      const scopedKey = resolveScopedStorageKey(key, user.id)
      const localVal = localStorage.getItem(scopedKey)
      const hasLocal = !isEmptyJournalValue(localVal)
      const remoteUpdatedAt = remoteMap.get(key)
      const hasRemote = Boolean(remoteUpdatedAt)
      const localMeta = meta.keys[key]

      if (!hasRemote && hasLocal) {
        keysToPush.push(key)
      } else if (hasRemote && !hasLocal) {
        keysToDownload.push(key)
      } else if (hasRemote && hasLocal) {
        const localHash = await getContentHash(localVal!)
        const localChanged = !localMeta || localMeta.hash !== localHash
        const remoteChanged = !localMeta || new Date(remoteUpdatedAt!) > new Date(localMeta.updatedAt || 0)

        if (remoteChanged) {
          // Download & safely compare/merge without discarding either side
          keysToDownload.push(key)
        } else if (localChanged) {
          keysToPush.push(key)
        }
      }
    }

    // Download needed keys & safely reconcile
    if (keysToDownload.length > 0) {
      const { data: remoteValues, error: downloadErr } = await supabase
        .from("app_dev_journal_data")
        .select("key, value, updated_at")
        .eq("user_id", user.id)
        .in("key", keysToDownload)

      if (!downloadErr && remoteValues) {
        for (const row of remoteValues) {
          if (!row.value) continue
          const decompressedRemote = await gzipDecompress(row.value)
          const scopedKey = resolveScopedStorageKey(row.key, user.id)
          const localVal = localStorage.getItem(scopedKey)
          const localEmpty = isEmptyJournalValue(localVal)
          const remoteEmpty = isEmptyJournalValue(decompressedRemote)

          if (localEmpty && !remoteEmpty) {
            // Local empty, cloud has data -> restore from cloud
            localStorage.setItem(scopedKey, decompressedRemote)
            needsRemount = true
          } else if (!localEmpty && remoteEmpty) {
            // Local has data, cloud was empty -> restore cloud from local!
            keysToPush.push(row.key)
          } else if (!localEmpty && !remoteEmpty && localVal !== decompressedRemote) {
            // Both have data & differ -> merge (or keep larger), backup the other side
            const localCount = getArrayCount(localVal)
            const remoteCount = getArrayCount(decompressedRemote)
            const merged = this.mergeValues(row.key, localVal!, decompressedRemote)
            const mergedCount = getArrayCount(merged)
            const chosen =
              COLLECTION_KEYS.has(row.key) && mergedCount < Math.max(localCount, remoteCount)
                ? localCount >= remoteCount
                  ? localVal!
                  : decompressedRemote
                : merged
            localStorage.setItem(`slh-journal-backup:${user.id}:${row.key}`, localVal!)
            localStorage.setItem(scopedKey, chosen)
            needsRemount = true
            keysToPush.push(row.key)
          }

          const finalVal = localStorage.getItem(scopedKey) || ""
          meta.keys[row.key] = {
            hash: await getContentHash(finalVal),
            updatedAt: row.updated_at,
            compressedSize: getByteLength(row.value),
            recordCount: COLLECTION_KEYS.has(row.key) ? getArrayCount(finalVal) : undefined,
          }
        }
      }
    }

    // Push local/merged keys
    if (keysToPush.length > 0) {
      await this.pushKeys(Array.from(new Set(keysToPush)))
    }

    // Clear stale unsynced keys once cloud has same/newer data
    this.pendingPushKeys.clear()
    this.offlineQueue.clear()
    meta.unsyncedKeys = []
    meta.lastError = null
    meta.lastSyncAt = new Date().toISOString()
    saveSyncMeta(meta, user.id)
    updateAreaUnsyncedCount("dev-journal", 0, user.id)

    // Notify to remount Journal if remote changes applied
    if (needsRemount && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slh_remount_journal"))
    }
  }

  // Merge values for array and non-array keys (cloud wins on ties)
  private mergeValues(_key: string, localStr: string, remoteStr: string): string {
    try {
      const localParsed = JSON.parse(localStr)
      const remoteParsed = JSON.parse(remoteStr)

      if (Array.isArray(localParsed) && Array.isArray(remoteParsed)) {
        return JSON.stringify(mergeJournalCollectionById(localParsed, remoteParsed))
      }
    } catch {
      // JSON parse failed, non-array fallback
    }

    // Non-arrays: cloud wins on ties
    return remoteStr || localStr
  }

  // Explicit "Upload this browser's saved data" flow (merges by id + updated_at, skips duplicates)
  public async uploadBrowserSavedData(): Promise<{ ok: boolean; uploadedCount: number; error?: string }> {
    this.setState("syncing", "Uploading browser data…")
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        const msg = "Sign in to upload this browser's Dev Journal data"
        this.setState("error", msg, msg)
        return { ok: false, uploadedCount: 0, error: msg }
      }
      // Run full reconcile which merges local + cloud by id & updated_at (cloud wins ties) and pushes merged keys
      await this.performReconcile()
      const keysWithData = SYNCED_KEYS.filter((k) => {
        const v = localStorage.getItem(resolveScopedStorageKey(k, user.id))
        return !isEmptyJournalValue(v)
      })
      if (keysWithData.length > 0) {
        await this.pushKeys([...keysWithData])
      }
      this.persistUnsyncedKeys([], null, user.id)
      recordAreaSyncSuccess("dev-journal", { userId: user.id, unsyncedCount: 0 })
      this.setState("synced", "Synced", null)
      return { ok: true, uploadedCount: keysWithData.length }
    } catch (err: any) {
      const msg = String(err?.message || "Upload failed")
      recordAreaSyncError("dev-journal", msg, { unsyncedCount: this.getUnsyncedCount() })
      this.setState("error", msg, msg)
      return { ok: false, uploadedCount: 0, error: msg }
    }
  }

  // Manual trigger (Refresh / Retry)
  public async syncNow(): Promise<void> {
    this.setState("syncing", "Syncing…")
    try {
      await this.flushPendingPushes()
      await this.performReconcile()
      recordAreaSyncSuccess("dev-journal", { unsyncedCount: this.getUnsyncedCount() })
      this.setState("synced", "Synced", null)
    } catch (err: any) {
      const msg = String(err?.message || "Sync failed")
      recordAreaSyncError("dev-journal", msg, { unsyncedCount: this.getUnsyncedCount() })
      this.setState("error", msg, msg)
    }
  }

  // Get report data for summary
  public async getSyncReport(): Promise<{
    syncedKeys: string[]
    excludedKeys: string[]
    keySizes: Record<string, { uncompressed: number; compressed: number; isTooLarge: boolean }>
  }> {
    const meta = loadSyncMeta()
    const keySizes: Record<string, { uncompressed: number; compressed: number; isTooLarge: boolean }> = {}

    for (const key of SYNCED_KEYS) {
      const val = typeof window !== "undefined" ? localStorage.getItem(resolveScopedStorageKey(key)) || "" : ""
      const uncompressed = getByteLength(val)
      const compressedVal = await gzipCompress(val)
      const compressed = getByteLength(compressedVal)
      keySizes[key] = {
        uncompressed,
        compressed,
        isTooLarge: compressed > MAX_COMPRESSED_BYTES,
      }
    }

    return {
      syncedKeys: [...SYNCED_KEYS],
      excludedKeys: [
        "slh-ag-account-tracker-v1",
        "slh-journal-sync-meta",
        "slh-journal-backup-*",
        "Google OAuth / tokens / credentials",
        "SLH Vault items & Supabase auth storage",
      ],
      keySizes,
    }
  }
}

export const journalSync = new JournalSyncService()
