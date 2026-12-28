// Pure TypeScript helper for "Show on Meds page" medication visibility state.
// Zero React or Supabase imports so unit tests can run directly in Node.

export type MedVisibilityMap = Record<string, boolean>

export const MED_VISIBILITY_STORAGE_KEY = "slh_meds_visibility_v1"

export function getMedLocalTodayYmd(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function isMedArchivedForVisibility(med: any): boolean {
  if (!med) return false
  const meta = med.item_metadata || {}
  return Boolean(meta.archived || meta.isArchived || meta.status === "archived")
}

export function isMedEndedForVisibility(med: any, todayYmd?: string): boolean {
  if (!med) return false
  const meta = med.item_metadata || {}
  const rawEnd = String(meta.endDate || "").trim()
  if (!rawEnd) return false
  const endYmd = rawEnd.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endYmd)) return false
  return endYmd < (todayYmd || getMedLocalTodayYmd())
}

/**
 * Default visibility: active (not ended, not archived) saved meds default to true (shown).
 * Ended or archived meds default to false (hidden).
 */
export function getDefaultMedVisibility(med: any, todayYmd?: string): boolean {
  if (!med) return false
  if (isMedArchivedForVisibility(med)) return false
  if (isMedEndedForVisibility(med, todayYmd)) return false
  return true
}

/**
 * Effective visibility for a saved medication: uses explicit override if present in map,
 * otherwise computes the default.
 */
export function isMedShownOnMedsPage(
  med: any,
  visibilityMap: MedVisibilityMap | null | undefined,
  todayYmd?: string
): boolean {
  const id = String(med?.id || "")
  if (id && visibilityMap && Object.prototype.hasOwnProperty.call(visibilityMap, id)) {
    return Boolean(visibilityMap[id])
  }
  return getDefaultMedVisibility(med, todayYmd)
}

/**
 * Sets explicit visibility for one or more medication IDs.
 * Stores an explicit entry only when the value differs from the computed default;
 * if it matches the default, deletes the override key so the map stays tiny.
 */
export function applyVisibilityUpdates(
  currentMap: MedVisibilityMap,
  meds: any[],
  visible: boolean,
  todayYmd?: string
): MedVisibilityMap {
  const next: MedVisibilityMap = { ...(currentMap || {}) }
  for (const med of meds) {
    const id = String(med?.id || "")
    if (!id) continue
    const def = getDefaultMedVisibility(med, todayYmd)
    if (visible === def) {
      delete next[id]
    } else {
      next[id] = visible
    }
  }
  return next
}

/**
 * Counts visible vs total medications in a group.
 */
export function countVisibleMeds(
  meds: any[],
  visibilityMap: MedVisibilityMap | null | undefined,
  todayYmd?: string
): { shown: number; total: number; hidden: number } {
  const total = meds.length
  let shown = 0
  for (const m of meds) {
    if (isMedShownOnMedsPage(m, visibilityMap, todayYmd)) shown++
  }
  return { shown, total, hidden: total - shown }
}

/**
 * Serializes/deserializes the visibility map safely for storage/sync.
 */
export function sanitizeVisibilityMap(raw: unknown): MedVisibilityMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const out: MedVisibilityMap = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === "string" && k.trim() && typeof v === "boolean") {
      out[k] = v
    }
  }
  return out
}
