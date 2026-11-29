"use client"

import { supabase } from "@/lib/supabase"

const GOALS_VAULT_COLUMNS =
  "id, user_id, type, title, category, notes, item_metadata, created_at, updated_at"

const GOALS_VAULT_FILTER =
  'category.in.("Goals","Executive","Tasks"),type.in.(goal,habit-stack,architect-task)'

type Listener = (records: any[]) => void

let cachedPlanningRecords: any[] | null = null
let cachedPlanningUserId: string | null = null
let inFlightPlanningFetch: Promise<any[]> | null = null
const detailCache = new Map<string, any>()
const listeners = new Set<Listener>()

function notifyListeners() {
  if (!cachedPlanningRecords) return
  const snapshot = cachedPlanningRecords
  listeners.forEach((fn) => {
    try {
      fn(snapshot)
    } catch {
      // ignore subscriber errors
    }
  })
}

export function subscribePlanningStore(listener: Listener): () => void {
  listeners.add(listener)
  if (cachedPlanningRecords) {
    listener(cachedPlanningRecords)
  }
  return () => {
    listeners.delete(listener)
  }
}

export function getCachedPlanningRecords(): any[] | null {
  return cachedPlanningRecords
}

/**
 * Single shared, deduplicated fetch for Goals & Timeline, Habit Stack Builder,
 * and Task Architect. Loads item_metadata so steps, progress, habits and tasks
 * survive refresh without full-vault egress.
 */
export async function loadSharedPlanningRecords(userId?: string | null, force = false): Promise<any[]> {
  if (!force && cachedPlanningRecords && (!userId || cachedPlanningUserId === userId)) {
    return cachedPlanningRecords
  }
  if (inFlightPlanningFetch && !force) {
    return inFlightPlanningFetch
  }

  inFlightPlanningFetch = (async () => {
    try {
      let query = supabase
        .from("vault_items")
        .select(GOALS_VAULT_COLUMNS)
        .or(GOALS_VAULT_FILTER)
        .order("created_at", { ascending: false })

      if (userId) {
        query = query.eq("user_id", userId)
      }

      const { data, error } = await query
      if (error) {
        console.warn("[goals-store] fetch error:", error.message)
        return cachedPlanningRecords || []
      }

      const rows = (data || []).map((r: any) => ({
        ...r,
        updatedAt: r.updated_at,
        createdAt: r.created_at,
        _detailsLoaded: true,
      }))

      for (const row of rows) {
        detailCache.set(row.id, row)
      }

      cachedPlanningRecords = rows
      cachedPlanningUserId = userId || null
      notifyListeners()
      return rows
    } catch (err) {
      console.warn("[goals-store] unexpected error:", err)
      return cachedPlanningRecords || []
    } finally {
      inFlightPlanningFetch = null
    }
  })()

  return inFlightPlanningFetch
}

/**
 * On-demand full-detail fetcher for Edit Goal / Edit Task modals.
 * Cached in memory so reopening the modal requires zero extra egress.
 */
export async function fetchPlanningItemDetails(id: string, force = false): Promise<any | null> {
  if (!id) return null
  if (!force && detailCache.has(id)) {
    return detailCache.get(id)
  }
  const { data, error } = await supabase
    .from("vault_items")
    .select("*")
    .eq("id", id)
    .single()

  if (error) {
    throw new Error(error.message || "Failed to load item details")
  }
  if (!data) return null

  const hydrated = {
    ...data,
    updatedAt: data.updated_at,
    createdAt: data.created_at,
    _detailsLoaded: true,
  }
  detailCache.set(id, hydrated)
  upsertSharedPlanningRecord(hydrated)
  return hydrated
}

export function upsertSharedPlanningRecord(record: any) {
  if (!record?.id) return
  const normalized = {
    ...record,
    updatedAt: record.updated_at || record.updatedAt || new Date().toISOString(),
    createdAt: record.created_at || record.createdAt || new Date().toISOString(),
    _detailsLoaded: true,
  }
  detailCache.set(normalized.id, normalized)
  const current = cachedPlanningRecords || []
  const exists = current.some((r) => r.id === normalized.id)
  cachedPlanningRecords = exists
    ? current.map((r) =>
        r.id === normalized.id
          ? {
              ...r,
              ...normalized,
              item_metadata: normalized.item_metadata
                ? { ...(r.item_metadata || {}), ...normalized.item_metadata }
                : r.item_metadata,
            }
          : r
      )
    : [normalized, ...current]
  notifyListeners()
}

export function removeSharedPlanningRecord(id: string) {
  if (!id) return
  detailCache.delete(id)
  if (!cachedPlanningRecords) return
  cachedPlanningRecords = cachedPlanningRecords.filter((r) => r.id !== id)
  notifyListeners()
}

/**
 * Helper to check if a record is a real Habit Stack (survives type->"note" sanitization).
 */
export function isHabitStackRecord(r: any): boolean {
  if (!r) return false
  return Boolean(
    r.type === "habit-stack" ||
      r.item_metadata?.custom_type === "habit-stack" ||
      r.item_metadata?.is_habit_stack
  )
}

/**
 * Helper to check if a record is a real Task Architect item (survives type->"note" sanitization).
 */
export function isTaskArchitectRecord(r: any): boolean {
  if (!r) return false
  return Boolean(
    r.type === "architect-task" ||
      r.item_metadata?.custom_type === "architect-task" ||
      r.item_metadata?.is_architect_task
  )
}

/**
 * Helper to check if a record is a Goal (excluding Habit Stacks & Tasks).
 */
export function isGoalRecord(r: any): boolean {
  if (!r) return false
  if (isHabitStackRecord(r) || isTaskArchitectRecord(r)) return false
  return Boolean(r.item_metadata?.is_goal || r.category === "Goals")
}
