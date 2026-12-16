// Pure Dev Journal sync merge & visibility helpers.
// Zero React or Supabase imports so unit tests run directly in Node.

export const JOURNAL_VISIBILITY_REFETCH_MS = 60_000

export function shouldRefetchJournalOnReturn(
  hiddenAtMs: number | null,
  nowMs: number = Date.now(),
  thresholdMs: number = JOURNAL_VISIBILITY_REFETCH_MS
): boolean {
  if (hiddenAtMs === null || !Number.isFinite(hiddenAtMs)) return false
  return nowMs - hiddenAtMs >= thresholdMs
}

export function extractJournalItemTimeMs(item: any): number {
  if (!item || typeof item !== "object") return 0
  const raw =
    item.updated_at ||
    item.updatedAt ||
    item.modifiedAt ||
    item.lastUpdated ||
    item.createdAt ||
    item.created_at ||
    ""
  if (!raw) return 0
  const ms = Date.parse(String(raw))
  return Number.isFinite(ms) ? ms : 0
}

/**
 * Merges two Dev Journal item arrays by id and updated_at.
 * - Cloud wins on ties (remoteTime >= localTime).
 * - Newer local item wins only when localTime > remoteTime.
 * - Skips duplicates.
 */
export function mergeJournalCollectionById<T extends Record<string, any>>(
  localItems: T[],
  remoteItems: T[]
): T[] {
  const byId = new Map<string, T>()
  const extras: T[] = []

  for (const item of localItems) {
    if (!item || typeof item !== "object") continue
    if (item.id === undefined || item.id === null || String(item.id).trim() === "") {
      extras.push(item)
      continue
    }
    const id = String(item.id)
    const prev = byId.get(id)
    if (!prev || extractJournalItemTimeMs(item) > extractJournalItemTimeMs(prev)) {
      byId.set(id, item)
    }
  }

  for (const item of remoteItems) {
    if (!item || typeof item !== "object") continue
    if (item.id === undefined || item.id === null || String(item.id).trim() === "") {
      continue
    }
    const id = String(item.id)
    const prev = byId.get(id)
    // Cloud wins on ties (>=)
    if (!prev || extractJournalItemTimeMs(item) >= extractJournalItemTimeMs(prev)) {
      byId.set(id, item)
    }
  }

  return [...Array.from(byId.values()), ...extras]
}
