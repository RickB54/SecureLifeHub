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
  private listeners: Set<(state: SyncState, message: string) => void> = new Set()
  private pushTimeout: NodeJS.Timeout | null = null
  private pendingPushKeys: Set<string> = new Set()
  private offlineQueue: Set<string> = new Set()
  private lastActiveTimestamp: number = Date.now()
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

  public subscribe(listener: (state: SyncState, message: string) => void) {
    this.listeners.add(listener)
    listener(this.state, this.statusMessage)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private setState(state: SyncState, message: string) {
    this.state = state
    this.statusMessage = message
    const notify = () => {
      for (const listener of this.listeners) {
        listener(this.state, this.statusMessage)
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
    this.lastActiveTimestamp = Date.now()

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
      // Flush any debounced pushes immediately when tab is hidden
      if (this.pendingPushKeys.size > 0) {
        void this.flushPendingPushes()
      }
    } else if (document.visibilityState === "visible") {
      // If tab was away for more than 15 minutes, pull metadata
      const now = Date.now()
      if (now - this.lastActiveTimestamp > 15 * 60 * 1000) {
        void this.pullMetadataOnly()
      }
      this.lastActiveTimestamp = now
    }
  }

  private schedulePush(key: string) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.offlineQueue.add(key)
      this.setState("offline", "Offline (changes queued)")
      return
    }

    this.pendingPushKeys.add(key)
    this.setState("syncing", "Syncing…")

    if (this.pushTimeout) {
      clearTimeout(this.pushTimeout)
    }

    this.pushTimeout = setTimeout(() => {
      void this.flushPendingPushes()
    }, 3000)
  }

  public async flushPendingPushes() {
    if (this.pendingPushKeys.size === 0) return
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      for (const k of this.pendingPushKeys) this.offlineQueue.add(k)
      this.pendingPushKeys.clear()
      this.setState("offline", "Offline (changes queued)")
      return
    }

    const keysToPush = Array.from(this.pendingPushKeys)
    this.pendingPushKeys.clear()

    try {
      this.setState("syncing", "Syncing…")
      await this.pushKeys(keysToPush)
      this.setState("synced", "Synced")
    } catch (err: any) {
      console.warn("Journal sync push skipped (local storage mode active):", err?.message || err)
      this.setState("offline", "Local storage mode")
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
        continue
      }

      const localCount = COLLECTION_KEYS.has(key) ? getArrayCount(localVal) : undefined
      const prevCount = meta.keys[key]?.recordCount
      // Guard: never push a drastic drop to 0 records over non-empty previously synced data
      if (typeof prevCount === "number" && prevCount > 0 && localCount === 0) {
        continue
      }

      const hash = await getContentHash(localVal)
      if (meta.keys[key]?.hash === hash) {
        continue // Skip unchanged key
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
        console.warn(`Key ${key} is ${compressedSize} bytes (exceeds 4MB) - kept local only.`)
        continue
      }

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
      try {
        const { error } = await supabase
          .from("app_dev_journal_data")
          .upsert(recordsToUpsert, { onConflict: "user_id,key" })

        if (error) {
          this.setState("offline", "Local storage mode")
          return
        }
      } catch {
        this.setState("offline", "Local storage mode")
        return
      }
    }

    meta.lastSyncAt = nowIso
    saveSyncMeta(meta, user.id)
  }

  // Metadata-first pull: select key, updated_at only
  private async pullMetadataOnly(): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return false

    try {
      const meta = loadSyncMeta()
      const { data: remoteMeta, error } = await supabase
        .from("app_dev_journal_data")
        .select("key, updated_at")
        .eq("user_id", user.id)

      if (error || !remoteMeta) return false

      const keysToDownload: string[] = []
      for (const row of remoteMeta) {
        const localMeta = meta.keys[row.key]
        if (!localMeta || new Date(row.updated_at) > new Date(localMeta.updatedAt || 0)) {
          keysToDownload.push(row.key)
        }
      }

      if (keysToDownload.length > 0) {
        return await this.downloadAndApplyKeys(keysToDownload, user.id)
      }
      return false
    } catch (err) {
      console.warn("Pull metadata check failed:", err)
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
        console.warn("Journal sync reconcile timed out (8s) - proceeding with local data.")
        this.setState("offline", "Local storage mode")
        return
      }
      this.setState("synced", "Synced")
    } catch (err: any) {
      console.warn("Reconcile on open skipped (local storage mode active):", err?.message || err)
      this.setState("offline", "Local storage mode")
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
      this.setState("offline", "Local storage mode")
      return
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

    meta.lastSyncAt = new Date().toISOString()
    saveSyncMeta(meta, user.id)

    // Notify to remount Journal if remote changes applied
    if (needsRemount && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slh_remount_journal"))
    }
  }

  // Merge values for array and non-array keys
  private mergeValues(key: string, localStr: string, remoteStr: string): string {
    try {
      const localParsed = JSON.parse(localStr)
      const remoteParsed = JSON.parse(remoteStr)

      // If array: merge items by id
      if (Array.isArray(localParsed) && Array.isArray(remoteParsed)) {
        const itemMap = new Map<string, any>()
        for (const item of remoteParsed) {
          if (item && item.id) itemMap.set(String(item.id), item)
        }
        for (const item of localParsed) {
          if (!item || !item.id) continue
          const id = String(item.id)
          const remoteItem = itemMap.get(id)
          if (!remoteItem) {
            itemMap.set(id, item)
          } else {
            // Newer updatedAt / modifiedAt wins, otherwise local
            const localTime = new Date(item.modifiedAt || item.updatedAt || item.lastUpdated || 0).getTime()
            const remoteTime = new Date(remoteItem.modifiedAt || remoteItem.updatedAt || remoteItem.lastUpdated || 0).getTime()
            if (remoteTime > localTime) {
              itemMap.set(id, remoteItem)
            } else {
              itemMap.set(id, item)
            }
          }
        }
        return JSON.stringify(Array.from(itemMap.values()))
      }
    } catch {
      // JSON parse failed, non-array fallback
    }

    // Non-arrays prefer local
    return localStr
  }

  // Manual trigger
  public async syncNow(): Promise<void> {
    this.setState("syncing", "Syncing…")
    try {
      await this.flushPendingPushes()
      await this.performReconcile()
      this.setState("synced", "Synced")
    } catch (err) {
      console.error("Manual sync failed:", err)
      this.setState("error", "Sync error")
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
