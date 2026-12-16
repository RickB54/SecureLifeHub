// Pure cross-device sync, last-write-wins merge, visibility threshold,
// conflict detection, and one-time local-to-cloud migration helpers.
// Zero React or Supabase imports so unit tests run directly in Node.

import type { PillBoxRowOrder, PillBoxSlot } from "./pillbox"

export const VISIBILITY_REFETCH_THRESHOLD_MS = 60_000

export function shouldRefetchOnVisibilityChange(
  hiddenAtMs: number | null,
  nowMs: number = Date.now(),
  thresholdMs: number = VISIBILITY_REFETCH_THRESHOLD_MS
): boolean {
  if (hiddenAtMs === null || !Number.isFinite(hiddenAtMs)) return false
  return nowMs - hiddenAtMs > thresholdMs
}

export function parseIsoMs(iso?: string | null): number {
  if (!iso) return 0
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : 0
}

/**
 * Merges two arrays of records by key using last-write-wins on updated_at.
 * Cloud wins on ties (remoteMs >= localMs). Skips duplicates.
 */
export function mergeByKeyCloudWinsOnTie<T extends { updated_at?: string | null }>(
  localRows: T[],
  cloudRows: T[],
  getKey: (row: T) => string
): T[] {
  const map = new Map<string, T>()

  for (const row of localRows) {
    const k = getKey(row)
    if (!k) continue
    const existing = map.get(k)
    if (!existing || parseIsoMs(row.updated_at) > parseIsoMs(existing.updated_at)) {
      map.set(k, row)
    }
  }

  for (const row of cloudRows) {
    const k = getKey(row)
    if (!k) continue
    const existing = map.get(k)
    // Cloud wins on ties (>=)
    if (!existing || parseIsoMs(row.updated_at) >= parseIsoMs(existing.updated_at)) {
      map.set(k, row)
    }
  }

  return Array.from(map.values())
}

export function slotCompositeKey(s: {
  medication_id: string
  day_of_week: number
  time_slot: string
}): string {
  return `${s.medication_id}::${s.day_of_week}::${s.time_slot}`
}

export function mergePillBoxSlotsIncremental(
  existingSlots: Array<PillBoxSlot & { updated_at?: string }>,
  changedRemoteSlots: Array<PillBoxSlot & { updated_at?: string }>
): Array<PillBoxSlot & { updated_at?: string }> {
  if (!changedRemoteSlots.length) return existingSlots
  return mergeByKeyCloudWinsOnTie(existingSlots, changedRemoteSlots, slotCompositeKey)
}

export interface LocalLegacyPillBoxData {
  rowOrder?: PillBoxRowOrder | null
  lastSubview?: "organizer" | "grid" | null
  recentMedIds?: string[]
  localUpdatedAt?: string | null
  otherWeeklyTakenByPerson?: Record<string, Record<string, boolean>>
}

export interface CloudPillBoxSyncState {
  rowOrder: PillBoxRowOrder
  lastSubview?: "organizer" | "grid" | null
  recentMedIds?: string[]
  updatedAt?: string | null
  otherWeeklyTakenByPerson?: Record<string, Record<string, boolean>>
}

export interface LocalMigrationPlan {
  hasUploadableData: boolean
  summaryItems: string[]
  mergedRowOrder: PillBoxRowOrder
  mergedLastSubview: "organizer" | "grid" | null
  mergedRecentMedIds: string[]
  mergedOtherTakenByPerson: Record<string, Record<string, boolean>>
}

/**
 * Computes a safe one-time upload plan from legacy browser localStorage data
 * to Supabase cloud. Never overwrites newer cloud data (cloud wins on ties).
 */
export function buildLocalMigrationPlan(
  local: LocalLegacyPillBoxData,
  cloud: CloudPillBoxSyncState
): LocalMigrationPlan {
  const localMs = parseIsoMs(local.localUpdatedAt)
  const cloudMs = parseIsoMs(cloud.updatedAt)
  const localIsStrictlyNewer = localMs > cloudMs && cloudMs === 0 ? true : localMs > cloudMs

  const summaryItems: string[] = []

  // Row order: only adopt local if cloud has no timestamp yet or local is strictly newer and differs
  let mergedRowOrder: PillBoxRowOrder = cloud.rowOrder
  if (local.rowOrder && local.rowOrder !== cloud.rowOrder && (cloudMs === 0 || localIsStrictlyNewer)) {
    mergedRowOrder = local.rowOrder
    summaryItems.push(`Row order (${local.rowOrder === "night_first" ? "Night first" : "Morning first"})`)
  }

  // Last subview: adopt if cloud has none
  let mergedLastSubview: "organizer" | "grid" | null = cloud.lastSubview ?? null
  if (local.lastSubview && !cloud.lastSubview) {
    mergedLastSubview = local.lastSubview
    summaryItems.push(`Preferred view (${local.lastSubview})`)
  }

  // Recent med IDs: union without duplicates, keeping cloud order first
  const cloudRecent = Array.isArray(cloud.recentMedIds) ? cloud.recentMedIds : []
  const localRecent = Array.isArray(local.recentMedIds) ? local.recentMedIds : []
  const newRecent = localRecent.filter((id) => id && !cloudRecent.includes(id))
  const mergedRecentMedIds = [...cloudRecent, ...newRecent].slice(0, 12)
  if (newRecent.length > 0) {
    summaryItems.push(`${newRecent.length} recently used medication shortcut${newRecent.length === 1 ? "" : "s"}`)
  }

  // Another Person weekly taken maps: union true marks without overwriting existing cloud true marks
  const mergedOtherTakenByPerson: Record<string, Record<string, boolean>> = {
    ...(cloud.otherWeeklyTakenByPerson || {}),
  }
  let addedOtherMarks = 0
  for (const [personId, localMap] of Object.entries(local.otherWeeklyTakenByPerson || {})) {
    const cloudMap = mergedOtherTakenByPerson[personId] || {}
    const nextMap = { ...cloudMap }
    let personChanged = false
    for (const [slotKey, val] of Object.entries(localMap || {})) {
      if (val && !cloudMap[slotKey]) {
        nextMap[slotKey] = true
        addedOtherMarks += 1
        personChanged = true
      }
    }
    if (personChanged) {
      mergedOtherTakenByPerson[personId] = nextMap
    }
  }
  if (addedOtherMarks > 0) {
    summaryItems.push(`${addedOtherMarks} Another Person weekly check-off${addedOtherMarks === 1 ? "" : "s"}`)
  }

  return {
    hasUploadableData: summaryItems.length > 0,
    summaryItems,
    mergedRowOrder,
    mergedLastSubview,
    mergedRecentMedIds,
    mergedOtherTakenByPerson,
  }
}

export function detectRemoteChangeConflict(params: {
  lastSyncedAt?: string | null
  remoteUpdatedAt?: string | null
  isDirtyEditing: boolean
}): {
  remoteIsNewer: boolean
  needsUserPrompt: boolean
} {
  const lastMs = parseIsoMs(params.lastSyncedAt)
  const remoteMs = parseIsoMs(params.remoteUpdatedAt)
  const remoteIsNewer = lastMs > 0 && remoteMs > lastMs
  return {
    remoteIsNewer,
    needsUserPrompt: remoteIsNewer && params.isDirtyEditing,
  }
}

export function formatSyncClockTime(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const hh = d.getHours()
  const mm = d.getMinutes()
  const suffix = hh >= 12 ? "PM" : "AM"
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return `${h12}:${String(mm).padStart(2, "0")} ${suffix}`
}
