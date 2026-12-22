// Pure TypeScript helpers for Google Tasks incremental consent, two-way sync planning,
// date-only due preservation, and medication exclusion.
// Zero React/Supabase imports so unit tests run directly in Node.

export const GOOGLE_TASKS_SCOPE = "https://www.googleapis.com/auth/tasks"
export const AUTO_SYNC_COOLDOWN_MS = 10 * 60 * 1000 // 10 minutes
export const GOOGLE_TASKS_SETTINGS_LS_PREFIX = "slh_google_tasks_sync_settings_v1"

export type GoogleTasksSyncDirection = "two_way" | "google_to_slh" | "slh_to_google"

export interface GoogleTasksSyncSettings {
  autoSyncOnOpen: boolean
  includeCompletedDays: number // 0 = none, 30 = last 30 days (default), -1 = all
  direction: GoogleTasksSyncDirection
  /** Maps SLH list_id (or "__inbox__") -> Google task list id ("__auto__" = create matching list) */
  listMappings: Record<string, string>
  /** Which SLH list ids are enabled for sync (empty = all lists) */
  syncedListIds: string[]
  lastSyncedAt: string | null
  firstSyncCompleted: boolean
  limitsNoteDismissed: boolean
}

export const DEFAULT_GOOGLE_TASKS_SETTINGS: GoogleTasksSyncSettings = {
  autoSyncOnOpen: true,
  includeCompletedDays: 30,
  direction: "two_way",
  listMappings: {},
  syncedListIds: [],
  lastSyncedAt: null,
  firstSyncCompleted: false,
  limitsNoteDismissed: false,
}

export interface SyncableSlhTask {
  id: string
  list_id: string | null
  title: string
  notes?: string | null
  status: "open" | "completed"
  due_date?: string | null
  due_time?: string | null
  subtasks?: Array<{ id: string; title: string; done: boolean }>
  updated_at: string
  deleted_at?: string | null
  google_task_id?: string | null
  google_task_list_id?: string | null
  google_synced_at?: string | null
  category?: string | null
  source_app?: string | null
}

export interface SyncableGoogleTask {
  id: string
  title: string
  notes?: string
  status: "needsAction" | "completed"
  due?: string // RFC 3339 date-only timestamp e.g. 2026-12-25T00:00:00.000Z
  updated?: string // RFC 3339
  deleted?: boolean
  parent?: string
}

/**
 * Medication and Pill Box items must NEVER be synced to Google Tasks.
 */
export function isMedicationOrPillboxTask(task: {
  title?: string | null
  notes?: string | null
  category?: string | null
  source_app?: string | null
}): boolean {
  const cat = String(task.category || "").toLowerCase()
  const src = String(task.source_app || "").toLowerCase()
  if (cat.includes("med") || cat.includes("pill") || src.includes("med") || src.includes("pillbox")) {
    return true
  }
  const combined = `${task.title || ""} ${task.notes || ""}`.toLowerCase()
  return (
    /^taken:\s*/i.test(String(task.title || "").trim()) ||
    /\bpill\s*box\b|\bpillbox\b|\brefill due\b|\bmedication reminder\b|\bnext dose\b/i.test(combined)
  )
}

/**
 * Converts a local YYYY-MM-DD due date into Google Tasks RFC 3339 date-only string.
 */
export function toGoogleTasksDue(dueDateYmd?: string | null): string | undefined {
  const clean = String(dueDateYmd || "").trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return undefined
  return `${clean}T00:00:00.000Z`
}

/**
 * Extracts YYYY-MM-DD from Google Tasks RFC 3339 due string and preserves existing SLH due_time
 * whenever the date is unchanged (because Google Tasks due field is date-only).
 */
export function mergeGoogleDuePreservingSlhTime(
  googleDueIso?: string | null,
  existingSlhDueDate?: string | null,
  existingSlhDueTime?: string | null
): { due_date: string | null; due_time: string | null } {
  if (!googleDueIso) {
    return { due_date: null, due_time: null }
  }
  const googleDate = String(googleDueIso).trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(googleDate)) {
    return { due_date: existingSlhDueDate || null, due_time: existingSlhDueTime || null }
  }
  const sameDay = Boolean(existingSlhDueDate && existingSlhDueDate.slice(0, 10) === googleDate)
  return {
    due_date: googleDate,
    due_time: sameDay ? existingSlhDueTime || null : existingSlhDueTime || null,
  }
}

/**
 * Determines whether auto-sync on To-Do page open should fire (max once per 10 minutes per device).
 */
export function shouldAutoSyncOnOpen(
  lastSyncedAtIso: string | null | undefined,
  autoSyncOnOpen: boolean,
  nowMs: number = Date.now()
): boolean {
  if (!autoSyncOnOpen) return false
  if (!lastSyncedAtIso) return true
  const prev = new Date(lastSyncedAtIso).getTime()
  if (Number.isNaN(prev)) return true
  return nowMs - prev >= AUTO_SYNC_COOLDOWN_MS
}

export interface SyncPlanResult {
  toCreateInGoogle: SyncableSlhTask[]
  toUpdateInGoogle: Array<{ slh: SyncableSlhTask; googleId: string }>
  toDeleteInGoogle: Array<{ slhId: string; googleId: string; title: string }>
  toCreateInSlh: SyncableGoogleTask[]
  toUpdateInSlh: Array<{ slh: SyncableSlhTask; google: SyncableGoogleTask }>
  toDeleteInSlh: Array<{ slhId: string; title: string }>
  conflicts: number
  needsDeleteConfirmation: boolean
}

/**
 * Pure two-way / one-way sync planner.
 * - Excludes medication/pillbox items from ever reaching Google.
 * - Newest update wins on conflicts.
 * - On first sync (firstSyncCompleted === false), deletions are flagged for confirmation unless confirmDeletes === true.
 */
export function planGoogleTasksSync(params: {
  slhTasks: SyncableSlhTask[]
  googleTasks: SyncableGoogleTask[]
  direction: GoogleTasksSyncDirection
  firstSyncCompleted: boolean
  confirmDeletes?: boolean
  includeCompletedDays?: number
  nowMs?: number
}): SyncPlanResult {
  const {
    slhTasks,
    googleTasks,
    direction,
    firstSyncCompleted,
    confirmDeletes = false,
    includeCompletedDays = 30,
    nowMs = Date.now(),
  } = params

  const toCreateInGoogle: SyncableSlhTask[] = []
  const toUpdateInGoogle: Array<{ slh: SyncableSlhTask; googleId: string }> = []
  const toDeleteInGoogle: Array<{ slhId: string; googleId: string; title: string }> = []
  const toCreateInSlh: SyncableGoogleTask[] = []
  const toUpdateInSlh: Array<{ slh: SyncableSlhTask; google: SyncableGoogleTask }> = []
  const toDeleteInSlh: Array<{ slhId: string; title: string }> = []
  let conflicts = 0

  const allowPush = direction === "two_way" || direction === "slh_to_google"
  const allowPull = direction === "two_way" || direction === "google_to_slh"

  const googleById = new Map<string, SyncableGoogleTask>()
  for (const gt of googleTasks) {
    if (gt?.id && !gt.parent) {
      googleById.set(gt.id, gt)
    }
  }

  const matchedGoogleIds = new Set<string>()
  const cutoffMs =
    includeCompletedDays > 0 ? nowMs - includeCompletedDays * 24 * 60 * 60 * 1000 : 0

  for (const st of slhTasks) {
    if (isMedicationOrPillboxTask(st)) continue

    if (st.google_task_id) {
      const gt = googleById.get(st.google_task_id)
      if (gt) {
        matchedGoogleIds.add(gt.id)
        // Both exist — check deletion or newest-wins conflict
        if (st.deleted_at) {
          if (allowPush) {
            toDeleteInGoogle.push({ slhId: st.id, googleId: gt.id, title: st.title })
          }
          continue
        }
        if (gt.deleted) {
          if (allowPull) {
            toDeleteInSlh.push({ slhId: st.id, title: st.title })
          }
          continue
        }
        const slhTs = new Date(st.updated_at || 0).getTime()
        const gTs = new Date(gt.updated || 0).getTime()
        const syncedTs = st.google_synced_at ? new Date(st.google_synced_at).getTime() : 0
        const slhChanged = slhTs > syncedTs + 1500
        const gChanged = gTs > syncedTs + 1500

        if (slhChanged && gChanged) {
          conflicts += 1
          if (slhTs >= gTs && allowPush) {
            toUpdateInGoogle.push({ slh: st, googleId: gt.id })
          } else if (allowPull) {
            toUpdateInSlh.push({ slh: st, google: gt })
          }
        } else if (slhChanged && allowPush) {
          toUpdateInGoogle.push({ slh: st, googleId: gt.id })
        } else if (gChanged && allowPull) {
          toUpdateInSlh.push({ slh: st, google: gt })
        }
      } else if (!st.deleted_at && allowPull && st.google_synced_at) {
        // Was previously synced, now missing from Google -> deleted in Google
        toDeleteInSlh.push({ slhId: st.id, title: st.title })
      } else if (!st.deleted_at && allowPush && !st.google_synced_at) {
        toCreateInGoogle.push(st)
      }
    } else if (!st.deleted_at && allowPush) {
      // Never synced yet
      if (st.status === "completed" && includeCompletedDays === 0) continue
      if (st.status === "completed" && cutoffMs > 0 && new Date(st.updated_at).getTime() < cutoffMs) {
        continue
      }
      toCreateInGoogle.push(st)
    }
  }

  // Unmatched Google tasks -> create in SLH
  if (allowPull) {
    for (const gt of googleTasks) {
      if (!gt?.id || gt.deleted || gt.parent) continue
      if (matchedGoogleIds.has(gt.id)) continue
      if (!String(gt.title || "").trim()) continue
      if (gt.status === "completed") {
        if (includeCompletedDays === 0) continue
        if (cutoffMs > 0 && gt.updated && new Date(gt.updated).getTime() < cutoffMs) continue
      }
      toCreateInSlh.push(gt)
    }
  }

  const hasDeletes = toDeleteInGoogle.length > 0 || toDeleteInSlh.length > 0
  const needsDeleteConfirmation = !firstSyncCompleted && hasDeletes && !confirmDeletes

  return {
    toCreateInGoogle,
    toUpdateInGoogle,
    toDeleteInGoogle,
    toCreateInSlh,
    toUpdateInSlh,
    toDeleteInSlh,
    conflicts,
    needsDeleteConfirmation,
  }
}

export function loadGoogleTasksSettings(
  userId?: string | null,
  storage?: Pick<Storage, "getItem"> | null
): GoogleTasksSyncSettings {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store || !userId) return { ...DEFAULT_GOOGLE_TASKS_SETTINGS }
  try {
    const raw = store.getItem(`${GOOGLE_TASKS_SETTINGS_LS_PREFIX}_${userId}`)
    if (!raw) return { ...DEFAULT_GOOGLE_TASKS_SETTINGS }
    const parsed = JSON.parse(raw)
    return {
      ...DEFAULT_GOOGLE_TASKS_SETTINGS,
      ...parsed,
      listMappings: parsed?.listMappings && typeof parsed.listMappings === "object" ? parsed.listMappings : {},
      syncedListIds: Array.isArray(parsed?.syncedListIds) ? parsed.syncedListIds : [],
    }
  } catch {
    return { ...DEFAULT_GOOGLE_TASKS_SETTINGS }
  }
}

export function saveGoogleTasksSettings(
  userId: string | null | undefined,
  settings: GoogleTasksSyncSettings,
  storage?: Pick<Storage, "setItem"> | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store || !userId) return
  try {
    store.setItem(`${GOOGLE_TASKS_SETTINGS_LS_PREFIX}_${userId}`, JSON.stringify(settings))
  } catch {
    // ignore
  }
}

export function formatSyncSummaryLine(summary: {
  added: number
  updated: number
  deleted: number
  conflicts: number
}): string {
  return `Added ${summary.added}, updated ${summary.updated}, deleted ${summary.deleted}, conflicts ${summary.conflicts}`
}
