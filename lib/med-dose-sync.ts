// Pure medication dose cross-device sync & offline retry helpers
// (no React/Supabase imports, unit-testable in Node).

export const DOSE_VISIBILITY_REFETCH_MS = 10_000
export const MED_DOSE_SYNCED_EVENT = "slh-med-dose-synced"
const PENDING_DOSE_QUEUE_PREFIX = "slh_med_dose_pending_v1_"

export interface PendingDoseWrite {
  medId: string
  item_metadata: any
  updated_at: string
  action: "take" | "skip" | "undo"
}

export interface RemoteMedDoseRow {
  id: string
  item_metadata?: any
  updated_at?: string | null
}

/**
 * Returns true if the tab/app was hidden for at least 10 seconds
 * (shortened from 60s for dose records only).
 */
export function shouldRefetchDosesOnVisibility(
  hiddenAtMs: number | null,
  nowMs: number = Date.now(),
  thresholdMs: number = DOSE_VISIBILITY_REFETCH_MS
): boolean {
  if (!hiddenAtMs || !Number.isFinite(hiddenAtMs)) return false
  return nowMs - hiddenAtMs >= thresholdMs
}

/**
 * Start of today in local time, returned as an ISO string for Supabase `updated_at >= ...`.
 */
export function getStartOfTodayLocalIso(now: Date = new Date()): string {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
  return start.toISOString()
}

function parseTs(iso?: string | null): number {
  if (!iso) return 0
  const ms = Date.parse(String(iso))
  return Number.isFinite(ms) ? ms : 0
}

function getRecordUpdatedTs(rec: any): number {
  return Math.max(
    parseTs(rec?.updated_at),
    parseTs(rec?.item_metadata?.doseUpdatedAt),
    parseTs(rec?.item_metadata?.lastModified)
  )
}

function doseSignature(meta: any): string {
  const taken = Array.isArray(meta?.takenLog) ? meta.takenLog : []
  const skipped = Array.isArray(meta?.skippedLog) ? meta.skippedLog : []
  const lastTaken = String(meta?.lastTaken || "")
  const lastTakenEntry = taken.length > 0 ? JSON.stringify(taken[taken.length - 1]) : ""
  const lastSkippedEntry = skipped.length > 0 ? JSON.stringify(skipped[skipped.length - 1]) : ""
  return `${taken.length}|${skipped.length}|${lastTaken}|${lastTakenEntry}|${lastSkippedEntry}`
}

/**
 * Merges a single remote medication row into a local medication record.
 * Never overwrites a newer local record with an older remote record (compares updated_at).
 */
export function mergeRemoteMedDoseRow(
  localMed: any | undefined,
  remoteRow: RemoteMedDoseRow
): { shouldApply: boolean; doseChanged: boolean; merged: any } {
  const remoteTs = getRecordUpdatedTs(remoteRow)
  if (!localMed) {
    return {
      shouldApply: true,
      doseChanged: true,
      merged: {
        id: remoteRow.id,
        item_metadata: remoteRow.item_metadata || {},
        updated_at: remoteRow.updated_at || new Date().toISOString(),
      },
    }
  }

  const localTs = getRecordUpdatedTs(localMed)
  // Never overwrite a newer local record with an older remote record
  if (localTs > 0 && remoteTs > 0 && remoteTs < localTs) {
    return { shouldApply: false, doseChanged: false, merged: localMed }
  }

  const localSig = doseSignature(localMed.item_metadata)
  const remoteSig = doseSignature(remoteRow.item_metadata)
  const doseChanged = localSig !== remoteSig

  // If timestamps are equal and dose state is identical, no-op
  if (!doseChanged && remoteTs <= localTs) {
    return { shouldApply: false, doseChanged: false, merged: localMed }
  }

  // If localTs === remoteTs and doseChanged, cloud wins ties only when remoteTs > 0
  if (localTs > 0 && remoteTs === 0) {
    return { shouldApply: false, doseChanged: false, merged: localMed }
  }

  return {
    shouldApply: true,
    doseChanged,
    merged: {
      ...localMed,
      item_metadata: {
        ...(localMed.item_metadata || {}),
        ...(remoteRow.item_metadata || {}),
      },
      updated_at: remoteRow.updated_at || localMed.updated_at,
    },
  }
}

/**
 * Merges a batch of remote medication dose rows against local medication records.
 */
export function mergeRemoteMedDoseRows(
  localMeds: any[],
  remoteRows: RemoteMedDoseRow[]
): {
  updatedRecords: any[]
  changedCount: number
  maxUpdatedAt: string | null
} {
  const byId = new Map<string, any>()
  for (const m of localMeds || []) {
    if (m?.id) byId.set(String(m.id), m)
  }

  const updatedRecords: any[] = []
  let changedCount = 0
  let maxTs = 0
  let maxUpdatedAt: string | null = null

  for (const row of remoteRows || []) {
    if (!row?.id) continue
    const rTs = parseTs(row.updated_at)
    if (rTs > maxTs && row.updated_at) {
      maxTs = rTs
      maxUpdatedAt = row.updated_at
    }
    const local = byId.get(String(row.id))
    const res = mergeRemoteMedDoseRow(local, row)
    if (res.shouldApply) {
      updatedRecords.push(res.merged)
      if (res.doseChanged) changedCount += 1
    }
  }

  return { updatedRecords, changedCount, maxUpdatedAt }
}

// ---------- Pending failed/offline dose write queue ----------

const memoryPendingStore = new Map<string, PendingDoseWrite[]>()

function queueKey(userId: string): string {
  return `${PENDING_DOSE_QUEUE_PREFIX}${userId}`
}

export function loadPendingDoseWrites(userId?: string | null): PendingDoseWrite[] {
  if (!userId) return []
  const key = queueKey(userId)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(key)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return memoryPendingStore.get(key) || []
}

function savePendingDoseWrites(userId: string, items: PendingDoseWrite[]): void {
  const key = queueKey(userId)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      if (items.length === 0) {
        window.localStorage.removeItem(key)
      } else {
        window.localStorage.setItem(key, JSON.stringify(items))
      }
      return
    } catch {
      // fall through to memory store
    }
  }
  if (items.length === 0) {
    memoryPendingStore.delete(key)
  } else {
    memoryPendingStore.set(key, items)
  }
}

/**
 * Enqueue (or replace latest state for the same medId) a failed/offline dose write.
 */
export function enqueuePendingDoseWrite(
  userId: string | null | undefined,
  entry: PendingDoseWrite
): PendingDoseWrite[] {
  if (!userId || !entry?.medId) return []
  const existing = loadPendingDoseWrites(userId).filter((e) => e.medId !== entry.medId)
  const next = [...existing, entry]
  savePendingDoseWrites(userId, next)
  return next
}

export function removePendingDoseWrite(
  userId: string | null | undefined,
  medId: string
): PendingDoseWrite[] {
  if (!userId || !medId) return []
  const next = loadPendingDoseWrites(userId).filter((e) => e.medId !== medId)
  savePendingDoseWrites(userId, next)
  return next
}

/**
 * Attempts to flush all queued dose writes using `persistFn`.
 * Keeps failed entries queued for future retry; removes succeeded entries.
 */
export async function flushPendingDoseWrites(
  userId: string | null | undefined,
  persistFn: (entry: PendingDoseWrite) => Promise<boolean>
): Promise<{ flushed: number; remaining: number; flushedEntries: PendingDoseWrite[] }> {
  if (!userId) return { flushed: 0, remaining: 0, flushedEntries: [] }
  const queued = loadPendingDoseWrites(userId)
  if (queued.length === 0) return { flushed: 0, remaining: 0, flushedEntries: [] }

  const stillPending: PendingDoseWrite[] = []
  const flushedEntries: PendingDoseWrite[] = []

  for (const entry of queued) {
    try {
      const ok = await persistFn(entry)
      if (ok) {
        flushedEntries.push(entry)
      } else {
        stillPending.push(entry)
      }
    } catch {
      stillPending.push(entry)
    }
  }

  savePendingDoseWrites(userId, stillPending)
  return {
    flushed: flushedEntries.length,
    remaining: stillPending.length,
    flushedEntries,
  }
}
