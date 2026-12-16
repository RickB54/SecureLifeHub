"use client"

import { supabase } from "@/lib/supabase"
import { userScopedKey } from "@/lib/user-storage"
import {
  getLocalDateStr,
  getLocalWeekKey,
  normalizePillShapeId,
  type DayOfWeek,
  type MedSyncSnapshotMap,
  type OtherPerson,
  type OtherPill,
  type OtherSlot,
  type PillBoxLayoutSnapshot,
  type PillBoxRowOrder,
  type PillBoxSlot,
  type PillBoxTimeSlot,
} from "./pillbox"
import {
  mergePillBoxSlotsIncremental,
  parseIsoMs,
  type LocalLegacyPillBoxData,
} from "./pillbox-sync"
import { recordAreaSyncError, recordAreaSyncSuccess } from "./sync-status-store"

const PILLBOX_SLOTS_COLS = "id, user_id, medication_id, day_of_week, time_slot, quantity, updated_at"
const PILLBOX_SETTINGS_COLS_V3 =
  "user_id, include_afternoon, row_order, show_interaction_warnings, med_snapshot, sync_view_prefs, last_subview, recent_med_ids, updated_at"
const PILLBOX_SETTINGS_COLS_V2 =
  "user_id, include_afternoon, row_order, show_interaction_warnings, med_snapshot, updated_at"
const PILLBOX_SETTINGS_COLS_V1 = "user_id, include_afternoon, updated_at"
const PILLBOX_LAYOUTS_COLS =
  "id, user_id, name, saved_date, include_afternoon, row_order, slots_json, created_at"
const OTHER_PEOPLE_COLS = "id, user_id, nickname, include_afternoon, created_at, updated_at"
const OTHER_PILLS_COLS =
  "id, user_id, person_id, name, strength, shape, primary_color, secondary_color, imprint, default_quantity, created_at, updated_at"
const OTHER_SLOTS_COLS = "id, user_id, person_id, other_pill_id, day_of_week, time_slot, quantity, updated_at"

export const MAX_OTHER_PEOPLE = 5

export interface MyPillBoxData {
  includeAfternoon: boolean
  rowOrder: PillBoxRowOrder
  showInteractionWarnings: boolean
  medSnapshot: MedSyncSnapshotMap
  syncViewPrefs?: boolean
  lastSubview?: "organizer" | "grid" | null
  recentMedIds?: string[]
  updatedAt?: string | null
  lastSyncedAt?: string | null
  slots: Array<PillBoxSlot & { updated_at?: string }>
  missingTable?: boolean
  missingV2Cols?: boolean
  error?: string
}

export interface OtherPeopleBundle {
  people: OtherPerson[]
  pills: OtherPill[]
  slots: OtherSlot[]
  missingTable?: boolean
  error?: string
}

// Session-scoped in-memory caches (never polled; cleared on user change)
let myCacheUserId: string | null = null
let myCache: MyPillBoxData | null = null
let layoutsCacheUserId: string | null = null
let layoutsCache: PillBoxLayoutSnapshot[] | null = null
let otherCacheUserId: string | null = null
let otherCache: OtherPeopleBundle | null = null

export function resetPillBoxCaches(): void {
  myCacheUserId = null
  myCache = null
  layoutsCacheUserId = null
  layoutsCache = null
  otherCacheUserId = null
  otherCache = null
}

if (typeof window !== "undefined") {
  window.addEventListener("slh-user-changed", () => {
    resetPillBoxCaches()
  })
}

function isMissingTableError(msg: string): boolean {
  return /does not exist|schema cache|pillbox_/i.test(msg)
}

function isMissingV2ColumnError(msg: string): boolean {
  return /row_order|show_interaction_warnings|med_snapshot/i.test(msg)
}

function isMissingV3ColumnError(msg: string): boolean {
  return /sync_view_prefs|last_subview|recent_med_ids/i.test(msg)
}

export function isOfflineNetworkError(msg: string): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true
  return /failed to fetch|network|offline|load failed|fetcherror/i.test(msg)
}

function normalizeSlotRow(row: any): PillBoxSlot & { updated_at?: string } {
  return {
    id: row?.id ? String(row.id) : undefined,
    medication_id: String(row?.medication_id || ""),
    day_of_week: Math.max(0, Math.min(6, Number(row?.day_of_week ?? 0))) as DayOfWeek,
    time_slot:
      row?.time_slot === "afternoon"
        ? "afternoon"
        : row?.time_slot === "night"
          ? "night"
          : "morning",
    quantity: String(row?.quantity || "1"),
    updated_at: row?.updated_at ? String(row.updated_at) : undefined,
  }
}

export async function fetchMyPillBox(
  userId?: string | null,
  force = false,
  sinceIso?: string | null
): Promise<MyPillBoxData> {
  if (!userId) {
    resetPillBoxCaches()
    return {
      includeAfternoon: false,
      rowOrder: "morning_first",
      showInteractionWarnings: false,
      medSnapshot: {},
      syncViewPrefs: false,
      lastSubview: null,
      recentMedIds: [],
      updatedAt: null,
      lastSyncedAt: null,
      slots: [],
    }
  }
  if (myCacheUserId && myCacheUserId !== userId) {
    myCache = null
    myCacheUserId = null
  }
  if (!force && myCache && myCacheUserId === userId) {
    return myCache
  }

  try {
    const useIncremental = Boolean(sinceIso && myCache && myCacheUserId === userId)
    let slotsQuery = supabase
      .from("pillbox_slots")
      .select(PILLBOX_SLOTS_COLS)
      .eq("user_id", userId)
      .order("day_of_week", { ascending: true })
    if (useIncremental && sinceIso) {
      slotsQuery = slotsQuery.gt("updated_at", sinceIso)
    }

    const [settingsRes, slotsRes] = await Promise.all([
      supabase.from("pillbox_settings").select(PILLBOX_SETTINGS_COLS_V3).eq("user_id", userId).maybeSingle(),
      slotsQuery,
    ])

    let settingsData: any = settingsRes.data
    let settingsErr = settingsRes.error
    let missingV2Cols = false

    // Graceful fallback if v3 sync columns haven't been migrated yet
    if (settingsErr && isMissingV3ColumnError(String(settingsErr.message || ""))) {
      const v2Res = await supabase
        .from("pillbox_settings")
        .select(PILLBOX_SETTINGS_COLS_V2)
        .eq("user_id", userId)
        .maybeSingle()
      settingsData = v2Res.data
      settingsErr = v2Res.error
    }

    // Graceful fallback if v2 columns haven't been migrated yet
    if (settingsErr && isMissingV2ColumnError(String(settingsErr.message || ""))) {
      missingV2Cols = true
      const fallback = await supabase
        .from("pillbox_settings")
        .select(PILLBOX_SETTINGS_COLS_V1)
        .eq("user_id", userId)
        .maybeSingle()
      settingsData = fallback.data
      settingsErr = fallback.error
    }

    const err = settingsErr || slotsRes.error
    if (err) {
      const msg = String(err.message || "Failed to load pill box")
      recordAreaSyncError("pillbox", msg, { userId })
      return {
        includeAfternoon: false,
        rowOrder: "morning_first",
        showInteractionWarnings: false,
        medSnapshot: {},
        slots: [],
        missingTable: isMissingTableError(msg),
        error: msg,
      }
    }

    const fetchedSlots = Array.isArray(slotsRes.data) ? slotsRes.data.map(normalizeSlotRow) : []
    const mergedSlots =
      useIncremental && myCache
        ? mergePillBoxSlotsIncremental(myCache.slots, fetchedSlots)
        : fetchedSlots

    let maxUpdatedMs = parseIsoMs(settingsData?.updated_at)
    for (const s of mergedSlots) {
      const ms = parseIsoMs(s.updated_at)
      if (ms > maxUpdatedMs) maxUpdatedMs = ms
    }
    const maxUpdatedIso = maxUpdatedMs > 0 ? new Date(maxUpdatedMs).toISOString() : settingsData?.updated_at || null
    const nowIso = new Date().toISOString()

    const localRowOrder = loadLocalRowOrder(userId)
    const result: MyPillBoxData = {
      includeAfternoon: Boolean(settingsData?.include_afternoon),
      rowOrder:
        settingsData?.row_order === "night_first"
          ? "night_first"
          : settingsData?.row_order === "morning_first"
            ? "morning_first"
            : localRowOrder,
      showInteractionWarnings: Boolean(settingsData?.show_interaction_warnings),
      medSnapshot:
        settingsData?.med_snapshot && typeof settingsData.med_snapshot === "object"
          ? (settingsData.med_snapshot as MedSyncSnapshotMap)
          : {},
      syncViewPrefs: Boolean(settingsData?.sync_view_prefs),
      lastSubview:
        settingsData?.last_subview === "grid"
          ? "grid"
          : settingsData?.last_subview === "organizer"
            ? "organizer"
            : null,
      recentMedIds: Array.isArray(settingsData?.recent_med_ids)
        ? settingsData.recent_med_ids.map(String)
        : [],
      updatedAt: maxUpdatedIso,
      lastSyncedAt: nowIso,
      slots: mergedSlots,
      missingV2Cols,
    }
    myCacheUserId = userId
    myCache = result
    recordAreaSyncSuccess("pillbox", { userId, syncedAt: nowIso })
    return result
  } catch (e: any) {
    const msg = String(e?.message || "Failed to load pill box")
    return {
      includeAfternoon: false,
      rowOrder: "morning_first",
      showInteractionWarnings: false,
      medSnapshot: {},
      slots: [],
      missingTable: isMissingTableError(msg),
      error: msg,
    }
  }
}

export async function saveMyPillBoxSettings(
  userId: string,
  updates: {
    includeAfternoon?: boolean
    rowOrder?: PillBoxRowOrder
    showInteractionWarnings?: boolean
    medSnapshot?: MedSyncSnapshotMap
    syncViewPrefs?: boolean
    lastSubview?: "organizer" | "grid" | null
    recentMedIds?: string[]
  }
): Promise<{ ok: boolean; queuedOffline?: boolean; updatedAt?: string; error?: string }> {
  const nowIso = new Date().toISOString()
  try {
    if (updates.rowOrder) saveLocalRowOrder(userId, updates.rowOrder)

    const current = myCache && myCacheUserId === userId ? myCache : null
    const payloadV3: any = {
      user_id: userId,
      include_afternoon: updates.includeAfternoon ?? current?.includeAfternoon ?? false,
      row_order: updates.rowOrder ?? current?.rowOrder ?? "morning_first",
      show_interaction_warnings:
        updates.showInteractionWarnings ?? current?.showInteractionWarnings ?? false,
      med_snapshot: updates.medSnapshot ?? current?.medSnapshot ?? {},
      sync_view_prefs: updates.syncViewPrefs ?? current?.syncViewPrefs ?? false,
      last_subview:
        updates.lastSubview !== undefined ? updates.lastSubview : (current?.lastSubview ?? null),
      recent_med_ids: updates.recentMedIds ?? current?.recentMedIds ?? [],
      updated_at: nowIso,
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      enqueueOfflinePillBoxSave(userId, { kind: "settings", updates, queuedAt: nowIso })
      return { ok: false, queuedOffline: true, error: "Saved on this device; will sync when online" }
    }

    let { error } = await supabase
      .from("pillbox_settings")
      .upsert(payloadV3, { onConflict: "user_id" })

    if (error && isMissingV3ColumnError(String(error.message || ""))) {
      const { sync_view_prefs: _a, last_subview: _b, recent_med_ids: _c, ...payloadV2 } = payloadV3
      const v2 = await supabase
        .from("pillbox_settings")
        .upsert(payloadV2, { onConflict: "user_id" })
      error = v2.error
    }

    if (error && isMissingV2ColumnError(String(error.message || ""))) {
      const fb = await supabase
        .from("pillbox_settings")
        .upsert(
          {
            user_id: userId,
            include_afternoon: payloadV3.include_afternoon,
            updated_at: payloadV3.updated_at,
          },
          { onConflict: "user_id" }
        )
      error = fb.error
    }

    if (error) {
      if (isOfflineNetworkError(String(error.message || ""))) {
        enqueueOfflinePillBoxSave(userId, { kind: "settings", updates, queuedAt: nowIso })
        recordAreaSyncError("pillbox", "Saved on this device; will sync when online", { userId, unsyncedCount: loadOfflinePillBoxQueue(userId).length })
        return { ok: false, queuedOffline: true, error: "Saved on this device; will sync when online" }
      }
      recordAreaSyncError("pillbox", error.message, { userId })
      return { ok: false, error: error.message }
    }

    if (myCache && myCacheUserId === userId) {
      myCache = {
        ...myCache,
        includeAfternoon: payloadV3.include_afternoon,
        rowOrder: payloadV3.row_order,
        showInteractionWarnings: payloadV3.show_interaction_warnings,
        medSnapshot: payloadV3.med_snapshot,
        syncViewPrefs: payloadV3.sync_view_prefs,
        lastSubview: payloadV3.last_subview,
        recentMedIds: payloadV3.recent_med_ids,
        updatedAt: nowIso,
        lastSyncedAt: nowIso,
      }
    }
    recordAreaSyncSuccess("pillbox", { userId, syncedAt: nowIso })
    return { ok: true, updatedAt: nowIso }
  } catch (e: any) {
    const msg = String(e?.message || "Failed to save setting")
    if (isOfflineNetworkError(msg)) {
      enqueueOfflinePillBoxSave(userId, { kind: "settings", updates, queuedAt: nowIso })
      return { ok: false, queuedOffline: true, error: "Saved on this device; will sync when online" }
    }
    return { ok: false, error: msg }
  }
}

/**
 * Saves the full weekly pillbox layout + settings + med snapshot in minimal batched writes.
 */
export async function saveMyPillBoxLayout(
  userId: string,
  nextSlots: PillBoxSlot[],
  options: {
    includeAfternoon: boolean
    rowOrder?: PillBoxRowOrder
    showInteractionWarnings?: boolean
    medSnapshot?: MedSyncSnapshotMap
  }
): Promise<{ ok: boolean; slots: PillBoxSlot[]; error?: string }> {
  try {
    const currentSlots = myCache && myCacheUserId === userId ? myCache.slots : []
    const keyOf = (s: { medication_id: string; day_of_week: number; time_slot: string }) =>
      `${s.medication_id}::${s.day_of_week}::${s.time_slot}`

    const nextMap = new Map<string, PillBoxSlot>()
    for (const s of nextSlots) {
      if (!s.medication_id) continue
      nextMap.set(keyOf(s), {
        medication_id: s.medication_id,
        day_of_week: s.day_of_week,
        time_slot: s.time_slot,
        quantity: String(s.quantity || "1").trim() || "1",
      })
    }

    const prevMap = new Map<string, PillBoxSlot>()
    for (const s of currentSlots) prevMap.set(keyOf(s), s)

    const toDeleteIds: string[] = []
    for (const [k, prev] of prevMap.entries()) {
      if (!nextMap.has(k) && prev.id) toDeleteIds.push(prev.id)
    }

    const nowIso = new Date().toISOString()
    const toUpsert: Array<{
      user_id: string
      medication_id: string
      day_of_week: number
      time_slot: PillBoxTimeSlot
      quantity: string
      updated_at: string
    }> = []

    for (const [k, next] of nextMap.entries()) {
      const prev = prevMap.get(k)
      if (!prev || prev.quantity !== next.quantity) {
        toUpsert.push({
          user_id: userId,
          medication_id: next.medication_id,
          day_of_week: next.day_of_week,
          time_slot: next.time_slot,
          quantity: next.quantity,
          updated_at: nowIso,
        })
      }
    }

    const [settingsRes, deleteRes, upsertRes] = await Promise.all([
      saveMyPillBoxSettings(userId, options),
      toDeleteIds.length > 0
        ? supabase.from("pillbox_slots").delete().eq("user_id", userId).in("id", toDeleteIds)
        : Promise.resolve({ error: null }),
      toUpsert.length > 0
        ? supabase
            .from("pillbox_slots")
            .upsert(toUpsert, { onConflict: "user_id,medication_id,day_of_week,time_slot" })
            .select(PILLBOX_SLOTS_COLS)
        : Promise.resolve({ data: [], error: null }),
    ])

    const errMsg = (!settingsRes.ok ? settingsRes.error : null) || deleteRes.error?.message || upsertRes.error?.message
    if (errMsg) return { ok: false, slots: currentSlots, error: errMsg }

    const upsertedMap = new Map<string, PillBoxSlot>()
    if (Array.isArray(upsertRes.data)) {
      for (const row of upsertRes.data) {
        const norm = normalizeSlotRow(row)
        upsertedMap.set(keyOf(norm), norm)
      }
    }

    const merged: PillBoxSlot[] = []
    for (const [k, next] of nextMap.entries()) {
      merged.push(upsertedMap.get(k) || prevMap.get(k) || next)
    }

    myCacheUserId = userId
    myCache = {
      includeAfternoon: options.includeAfternoon,
      rowOrder: options.rowOrder ?? myCache?.rowOrder ?? "morning_first",
      showInteractionWarnings:
        options.showInteractionWarnings ?? myCache?.showInteractionWarnings ?? false,
      medSnapshot: options.medSnapshot ?? myCache?.medSnapshot ?? {},
      slots: merged,
    }
    return { ok: true, slots: merged }
  } catch (e: any) {
    return {
      ok: false,
      slots: myCache?.slots || [],
      error: e?.message || "Failed to save pill box layout",
    }
  }
}

/**
 * Quick batched upsert for "Add to Pill Box" button on a medication card or detail screen.
 */
export async function addMedicationSlotsToPillBox(
  userId: string,
  medicationId: string,
  days: DayOfWeek[],
  timeSlots: PillBoxTimeSlot[],
  quantity: string
): Promise<{ ok: boolean; addedCount: number; error?: string }> {
  if (!userId || !medicationId || days.length === 0 || timeSlots.length === 0) {
    return { ok: false, addedCount: 0, error: "Select at least one day and time slot." }
  }
  const nowIso = new Date().toISOString()
  const cleanQty = String(quantity || "1").trim() || "1"
  const rows: any[] = []
  for (const day of days) {
    for (const slot of timeSlots) {
      rows.push({
        user_id: userId,
        medication_id: medicationId,
        day_of_week: day,
        time_slot: slot,
        quantity: cleanQty,
        updated_at: nowIso,
      })
    }
  }

  const { data, error } = await supabase
    .from("pillbox_slots")
    .upsert(rows, { onConflict: "user_id,medication_id,day_of_week,time_slot" })
    .select(PILLBOX_SLOTS_COLS)

  if (error) return { ok: false, addedCount: 0, error: error.message }

  if (myCache && myCacheUserId === userId && Array.isArray(data)) {
    const keyOf = (s: { medication_id: string; day_of_week: number; time_slot: string }) =>
      `${s.medication_id}::${s.day_of_week}::${s.time_slot}`
    const map = new Map(myCache.slots.map((s) => [keyOf(s), s]))
    for (const r of data) {
      const norm = normalizeSlotRow(r)
      map.set(keyOf(norm), norm)
    }
    myCache = { ...myCache, slots: Array.from(map.values()) }
  }
  return { ok: true, addedCount: rows.length }
}

export async function removeMedicationsFromPillBox(
  userId: string,
  medicationIds: string[]
): Promise<{ ok: boolean; removedCount: number; error?: string }> {
  const uniqueIds = Array.from(new Set(medicationIds.filter(Boolean)))
  if (!userId || uniqueIds.length === 0) return { ok: true, removedCount: 0 }

  try {
    const { data, error } = await supabase
      .from("pillbox_slots")
      .delete()
      .eq("user_id", userId)
      .in("medication_id", uniqueIds)
      .select("id")

    if (error) {
      if (isMissingTableError(String(error.message || ""))) {
        return { ok: true, removedCount: 0 }
      }
      return { ok: false, removedCount: 0, error: error.message }
    }

    const removedCount = Array.isArray(data) ? data.length : 0
    if (myCache && myCacheUserId === userId) {
      const idSet = new Set(uniqueIds)
      myCache = {
        ...myCache,
        slots: myCache.slots.filter((s) => !idSet.has(s.medication_id)),
      }
    }
    return { ok: true, removedCount }
  } catch (e: any) {
    return { ok: false, removedCount: 0, error: e?.message || "Failed to remove medication from pill box" }
  }
}

// ============================================================================
// LAYOUT SNAPSHOTS (pillbox_layouts)
// ============================================================================

export async function fetchPillBoxLayouts(
  userId?: string | null,
  force = false
): Promise<{ layouts: PillBoxLayoutSnapshot[]; missingTable?: boolean; error?: string }> {
  if (!userId) return { layouts: [] }
  if (layoutsCacheUserId && layoutsCacheUserId !== userId) {
    layoutsCache = null
    layoutsCacheUserId = null
  }
  if (!force && layoutsCache && layoutsCacheUserId === userId) {
    return { layouts: layoutsCache }
  }

  const { data, error } = await supabase
    .from("pillbox_layouts")
    .select(PILLBOX_LAYOUTS_COLS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50)

  if (error) {
    const msg = String(error.message || "")
    return { layouts: [], missingTable: isMissingTableError(msg), error: msg }
  }

  const list: PillBoxLayoutSnapshot[] = (data || []).map((row: any) => ({
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name || "Saved layout"),
    saved_date: String(row.saved_date || getLocalDateStr()).slice(0, 10),
    include_afternoon: Boolean(row.include_afternoon),
    row_order: row.row_order === "night_first" ? "night_first" : "morning_first",
    slots_json: Array.isArray(row.slots_json) ? row.slots_json.map(normalizeSlotRow) : [],
    created_at: row.created_at,
  }))

  layoutsCacheUserId = userId
  layoutsCache = list
  return { layouts: list }
}

export async function createPillBoxLayoutSnapshot(
  userId: string,
  payload: {
    name: string
    saved_date?: string
    include_afternoon: boolean
    row_order: PillBoxRowOrder
    slots: PillBoxSlot[]
  }
): Promise<{ layout?: PillBoxLayoutSnapshot; error?: string }> {
  const cleanName = payload.name.trim().slice(0, 80)
  if (!cleanName) return { error: "Please enter a name for this layout." }
  const cleanSlots = payload.slots.map((s) => ({
    medication_id: s.medication_id,
    day_of_week: s.day_of_week,
    time_slot: s.time_slot,
    quantity: s.quantity,
  }))
  const { data, error } = await supabase
    .from("pillbox_layouts")
    .insert({
      user_id: userId,
      name: cleanName,
      saved_date: payload.saved_date || getLocalDateStr(),
      include_afternoon: payload.include_afternoon,
      row_order: payload.row_order,
      slots_json: cleanSlots,
    })
    .select(PILLBOX_LAYOUTS_COLS)
    .single()

  if (error || !data) return { error: error?.message || "Failed to save layout snapshot" }
  const layout: PillBoxLayoutSnapshot = {
    id: String(data.id),
    user_id: String(data.user_id),
    name: String(data.name),
    saved_date: String(data.saved_date).slice(0, 10),
    include_afternoon: Boolean(data.include_afternoon),
    row_order: data.row_order === "night_first" ? "night_first" : "morning_first",
    slots_json: Array.isArray(data.slots_json) ? data.slots_json.map(normalizeSlotRow) : [],
    created_at: data.created_at,
  }
  if (layoutsCache && layoutsCacheUserId === userId) {
    layoutsCache = [layout, ...layoutsCache]
  }
  return { layout }
}

export async function deletePillBoxLayoutSnapshot(
  userId: string,
  layoutId: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("pillbox_layouts")
    .delete()
    .eq("user_id", userId)
    .eq("id", layoutId)
  if (error) return { ok: false, error: error.message }
  if (layoutsCache && layoutsCacheUserId === userId) {
    layoutsCache = layoutsCache.filter((l) => l.id !== layoutId)
  }
  return { ok: true }
}

// ============================================================================
// ISOLATED "ANOTHER PERSON" PILL BOX API
// ============================================================================

export async function fetchOtherPeopleBundle(
  userId?: string | null,
  force = false
): Promise<OtherPeopleBundle> {
  if (!userId) {
    otherCache = null
    otherCacheUserId = null
    return { people: [], pills: [], slots: [] }
  }
  if (otherCacheUserId && otherCacheUserId !== userId) {
    otherCache = null
    otherCacheUserId = null
  }
  if (!force && otherCache && otherCacheUserId === userId) {
    return otherCache
  }

  try {
    const [peopleRes, pillsRes, slotsRes] = await Promise.all([
      supabase
        .from("pillbox_other_people")
        .select(OTHER_PEOPLE_COLS)
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
      supabase
        .from("pillbox_other_pills")
        .select(OTHER_PILLS_COLS)
        .eq("user_id", userId)
        .order("name", { ascending: true }),
      supabase
        .from("pillbox_other_slots")
        .select(OTHER_SLOTS_COLS)
        .eq("user_id", userId)
        .order("day_of_week", { ascending: true }),
    ])

    const err = peopleRes.error || pillsRes.error || slotsRes.error
    if (err) {
      const msg = String(err.message || "Failed to load separate pill box")
      return {
        people: [],
        pills: [],
        slots: [],
        missingTable: isMissingTableError(msg),
        error: msg,
      }
    }

    const bundle: OtherPeopleBundle = {
      people: (peopleRes.data || []).map((p: any) => ({
        id: String(p.id),
        user_id: String(p.user_id),
        nickname: String(p.nickname || ""),
        include_afternoon: Boolean(p.include_afternoon),
        created_at: p.created_at,
        updated_at: p.updated_at,
      })),
      pills: (pillsRes.data || []).map((p: any) => ({
        id: String(p.id),
        user_id: String(p.user_id),
        person_id: String(p.person_id),
        name: String(p.name || ""),
        strength: String(p.strength || ""),
        shape: normalizePillShapeId(p.shape),
        primary_color: String(p.primary_color || "#FFFFFF"),
        secondary_color: p.secondary_color ? String(p.secondary_color) : null,
        imprint: p.imprint ? String(p.imprint) : null,
        default_quantity: String(p.default_quantity || "1"),
        created_at: p.created_at,
        updated_at: p.updated_at,
      })),
      slots: (slotsRes.data || []).map((s: any) => ({
        id: s.id ? String(s.id) : undefined,
        person_id: String(s.person_id),
        other_pill_id: String(s.other_pill_id),
        day_of_week: Math.max(0, Math.min(6, Number(s.day_of_week ?? 0))) as DayOfWeek,
        time_slot:
          s.time_slot === "afternoon"
            ? "afternoon"
            : s.time_slot === "night"
              ? "night"
              : "morning",
        quantity: String(s.quantity || "1"),
      })),
    }

    otherCacheUserId = userId
    otherCache = bundle
    return bundle
  } catch (e: any) {
    const msg = String(e?.message || "Failed to load separate pill box")
    return {
      people: [],
      pills: [],
      slots: [],
      missingTable: isMissingTableError(msg),
      error: msg,
    }
  }
}

export async function createOtherPerson(
  userId: string,
  nickname: string
): Promise<{ person?: OtherPerson; error?: string }> {
  const clean = nickname.trim().slice(0, 40)
  if (!clean) return { error: "Please enter a nickname." }
  if (otherCache && otherCacheUserId === userId && otherCache.people.length >= MAX_OTHER_PEOPLE) {
    return { error: `You can create up to ${MAX_OTHER_PEOPLE} separate pill boxes.` }
  }
  const { data, error } = await supabase
    .from("pillbox_other_people")
    .insert({ user_id: userId, nickname: clean, include_afternoon: false })
    .select(OTHER_PEOPLE_COLS)
    .single()

  if (error || !data) return { error: error?.message || "Failed to add person" }
  const person: OtherPerson = {
    id: String(data.id),
    user_id: String(data.user_id),
    nickname: String(data.nickname),
    include_afternoon: Boolean(data.include_afternoon),
    created_at: data.created_at,
    updated_at: data.updated_at,
  }
  if (otherCache && otherCacheUserId === userId) {
    otherCache = { ...otherCache, people: [...otherCache.people, person] }
  }
  return { person }
}

export async function updateOtherPersonSettings(
  userId: string,
  personId: string,
  updates: { nickname?: string; include_afternoon?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const payload: any = { updated_at: new Date().toISOString() }
  if (updates.nickname !== undefined) payload.nickname = updates.nickname.trim().slice(0, 40)
  if (updates.include_afternoon !== undefined) payload.include_afternoon = updates.include_afternoon

  const { error } = await supabase
    .from("pillbox_other_people")
    .update(payload)
    .eq("user_id", userId)
    .eq("id", personId)

  if (error) return { ok: false, error: error.message }
  if (otherCache && otherCacheUserId === userId) {
    otherCache = {
      ...otherCache,
      people: otherCache.people.map((p) => (p.id === personId ? { ...p, ...payload } : p)),
    }
  }
  return { ok: true }
}

export async function clearOtherPersonData(
  userId: string,
  personId: string
): Promise<{ ok: boolean; error?: string }> {
  const [slotsRes, pillsRes] = await Promise.all([
    supabase.from("pillbox_other_slots").delete().eq("user_id", userId).eq("person_id", personId),
    supabase.from("pillbox_other_pills").delete().eq("user_id", userId).eq("person_id", personId),
  ])
  const err = slotsRes.error || pillsRes.error
  if (err) return { ok: false, error: err.message }
  if (otherCache && otherCacheUserId === userId) {
    otherCache = {
      ...otherCache,
      pills: otherCache.pills.filter((p) => p.person_id !== personId),
      slots: otherCache.slots.filter((s) => s.person_id !== personId),
    }
  }
  return { ok: true }
}

export async function deleteOtherPerson(
  userId: string,
  personId: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("pillbox_other_people")
    .delete()
    .eq("user_id", userId)
    .eq("id", personId)
  if (error) return { ok: false, error: error.message }
  if (otherCache && otherCacheUserId === userId) {
    otherCache = {
      ...otherCache,
      people: otherCache.people.filter((p) => p.id !== personId),
      pills: otherCache.pills.filter((p) => p.person_id !== personId),
      slots: otherCache.slots.filter((s) => s.person_id !== personId),
    }
  }
  return { ok: true }
}

export async function saveOtherPill(
  userId: string,
  personId: string,
  payload: {
    id?: string
    name: string
    strength: string
    shape: string
    primary_color: string
    secondary_color: string | null
    imprint: string | null
    default_quantity: string
  }
): Promise<{ pill?: OtherPill; error?: string }> {
  const cleanName = payload.name.trim().slice(0, 120)
  if (!cleanName) return { error: "Pill name is required." }

  const rowPayload = {
    user_id: userId,
    person_id: personId,
    name: cleanName,
    strength: payload.strength.trim().slice(0, 60),
    shape: normalizePillShapeId(payload.shape),
    primary_color: payload.primary_color || "#FFFFFF",
    secondary_color: payload.secondary_color || null,
    imprint: payload.imprint ? payload.imprint.trim().slice(0, 80) : null,
    default_quantity: String(payload.default_quantity || "1").trim() || "1",
    updated_at: new Date().toISOString(),
  }

  const query = payload.id
    ? supabase
        .from("pillbox_other_pills")
        .update(rowPayload)
        .eq("user_id", userId)
        .eq("id", payload.id)
        .select(OTHER_PILLS_COLS)
        .single()
    : supabase.from("pillbox_other_pills").insert(rowPayload).select(OTHER_PILLS_COLS).single()

  const { data, error } = await query
  if (error || !data) return { error: error?.message || "Failed to save pill" }

  const pill: OtherPill = {
    id: String(data.id),
    user_id: String(data.user_id),
    person_id: String(data.person_id),
    name: String(data.name),
    strength: String(data.strength || ""),
    shape: normalizePillShapeId(data.shape),
    primary_color: String(data.primary_color || "#FFFFFF"),
    secondary_color: data.secondary_color ? String(data.secondary_color) : null,
    imprint: data.imprint ? String(data.imprint) : null,
    default_quantity: String(data.default_quantity || "1"),
    created_at: data.created_at,
    updated_at: data.updated_at,
  }

  if (otherCache && otherCacheUserId === userId) {
    const exists = otherCache.pills.some((p) => p.id === pill.id)
    otherCache = {
      ...otherCache,
      pills: exists
        ? otherCache.pills.map((p) => (p.id === pill.id ? pill : p))
        : [...otherCache.pills, pill],
    }
  }
  return { pill }
}

export async function deleteOtherPill(
  userId: string,
  pillId: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("pillbox_other_pills")
    .delete()
    .eq("user_id", userId)
    .eq("id", pillId)
  if (error) return { ok: false, error: error.message }
  if (otherCache && otherCacheUserId === userId) {
    otherCache = {
      ...otherCache,
      pills: otherCache.pills.filter((p) => p.id !== pillId),
      slots: otherCache.slots.filter((s) => s.other_pill_id !== pillId),
    }
  }
  return { ok: true }
}

export async function saveOtherPersonSlots(
  userId: string,
  personId: string,
  nextSlots: OtherSlot[]
): Promise<{ ok: boolean; slots: OtherSlot[]; error?: string }> {
  try {
    const prevSlots =
      otherCache && otherCacheUserId === userId
        ? otherCache.slots.filter((s) => s.person_id === personId)
        : []

    const keyOf = (s: { other_pill_id: string; day_of_week: number; time_slot: string }) =>
      `${s.other_pill_id}::${s.day_of_week}::${s.time_slot}`

    const nextMap = new Map<string, OtherSlot>()
    for (const s of nextSlots) {
      if (!s.other_pill_id) continue
      nextMap.set(keyOf(s), {
        person_id: personId,
        other_pill_id: s.other_pill_id,
        day_of_week: s.day_of_week,
        time_slot: s.time_slot,
        quantity: String(s.quantity || "1").trim() || "1",
      })
    }

    const prevMap = new Map<string, OtherSlot>()
    for (const s of prevSlots) prevMap.set(keyOf(s), s)

    const toDeleteIds: string[] = []
    for (const [k, prev] of prevMap.entries()) {
      if (!nextMap.has(k) && prev.id) toDeleteIds.push(prev.id)
    }

    const nowIso = new Date().toISOString()
    const toUpsert: any[] = []
    for (const [k, next] of nextMap.entries()) {
      const prev = prevMap.get(k)
      if (!prev || prev.quantity !== next.quantity) {
        toUpsert.push({
          user_id: userId,
          person_id: personId,
          other_pill_id: next.other_pill_id,
          day_of_week: next.day_of_week,
          time_slot: next.time_slot,
          quantity: next.quantity,
          updated_at: nowIso,
        })
      }
    }

    const [delRes, upRes] = await Promise.all([
      toDeleteIds.length > 0
        ? supabase.from("pillbox_other_slots").delete().eq("user_id", userId).in("id", toDeleteIds)
        : Promise.resolve({ error: null }),
      toUpsert.length > 0
        ? supabase
            .from("pillbox_other_slots")
            .upsert(toUpsert, { onConflict: "person_id,other_pill_id,day_of_week,time_slot" })
            .select(OTHER_SLOTS_COLS)
        : Promise.resolve({ data: [], error: null }),
    ])

    const err = delRes.error || upRes.error
    if (err) return { ok: false, slots: prevSlots, error: err.message }

    const upMap = new Map<string, OtherSlot>()
    if (Array.isArray(upRes.data)) {
      for (const row of upRes.data) {
        const norm: OtherSlot = {
          id: String(row.id),
          person_id: String(row.person_id),
          other_pill_id: String(row.other_pill_id),
          day_of_week: Number(row.day_of_week) as DayOfWeek,
          time_slot: row.time_slot as PillBoxTimeSlot,
          quantity: String(row.quantity || "1"),
        }
        upMap.set(keyOf(norm), norm)
      }
    }

    const mergedPersonSlots: OtherSlot[] = []
    for (const [k, next] of nextMap.entries()) {
      mergedPersonSlots.push(upMap.get(k) || prevMap.get(k) || next)
    }

    if (otherCache && otherCacheUserId === userId) {
      otherCache = {
        ...otherCache,
        slots: [
          ...otherCache.slots.filter((s) => s.person_id !== personId),
          ...mergedPersonSlots,
        ],
      }
    }

    return { ok: true, slots: mergedPersonSlots }
  } catch (e: any) {
    return { ok: false, slots: [], error: e?.message || "Failed to save separate pill box" }
  }
}

// ============================================================================
// LOCAL PREFS: Weekly "Taken" checkboxes, recently-used med IDs, row order fallback
// ============================================================================

export function loadWeeklyTakenMap(userId: string | undefined, scopeKey: string): Record<string, boolean> {
  if (typeof window === "undefined" || !userId) return {}
  try {
    const weekKey = getLocalWeekKey()
    const storageKey = userScopedKey(`slh_pillbox_taken_${scopeKey}_${weekKey}`, userId)
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

export function saveWeeklyTakenMap(
  userId: string | undefined,
  scopeKey: string,
  map: Record<string, boolean>
): void {
  if (typeof window === "undefined" || !userId) return
  try {
    const weekKey = getLocalWeekKey()
    const storageKey = userScopedKey(`slh_pillbox_taken_${scopeKey}_${weekKey}`, userId)
    window.localStorage.setItem(storageKey, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRecentlyUsedPillBoxMeds(userId?: string | null): string[] {
  if (typeof window === "undefined" || !userId) return []
  try {
    const raw = window.localStorage.getItem(userScopedKey("slh_pillbox_recent_meds", userId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

export function recordRecentlyUsedPillBoxMed(userId: string | undefined | null, medId: string): string[] {
  if (typeof window === "undefined" || !userId || !medId) return []
  const prev = loadRecentlyUsedPillBoxMeds(userId)
  const next = [medId, ...prev.filter((id) => id !== medId)].slice(0, 12)
  try {
    window.localStorage.setItem(userScopedKey("slh_pillbox_recent_meds", userId), JSON.stringify(next))
  } catch {
    // Ignore
  }
  return next
}

function loadLocalRowOrder(userId: string): PillBoxRowOrder {
  if (typeof window === "undefined") return "morning_first"
  try {
    const raw = window.localStorage.getItem(userScopedKey("slh_pillbox_row_order", userId))
    return raw === "night_first" ? "night_first" : "morning_first"
  } catch {
    return "morning_first"
  }
}

function saveLocalRowOrder(userId: string, order: PillBoxRowOrder): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(userScopedKey("slh_pillbox_row_order", userId), order)
  } catch {
    // Ignore
  }
}

// ============================================================================
// OFFLINE QUEUE & ONE-TIME LOCAL-TO-CLOUD MIGRATION
// ============================================================================

export type OfflinePillBoxAction =
  | { kind: "settings"; updates: Record<string, any>; queuedAt: string }
  | { kind: "layout"; slots: PillBoxSlot[]; options: Record<string, any>; queuedAt: string }

function offlineQueueKey(userId: string): string {
  return userScopedKey("slh_pillbox_offline_queue_v1", userId)
}

export function loadOfflinePillBoxQueue(userId?: string | null): OfflinePillBoxAction[] {
  if (typeof window === "undefined" || !userId) return []
  try {
    const raw = window.localStorage.getItem(offlineQueueKey(userId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function enqueueOfflinePillBoxSave(userId: string, action: OfflinePillBoxAction): void {
  if (typeof window === "undefined" || !userId) return
  try {
    const prev = loadOfflinePillBoxQueue(userId)
    // Keep only the latest action of each kind to avoid redundant writes on reconnect
    const filtered = prev.filter((a) => a.kind !== action.kind)
    filtered.push(action)
    window.localStorage.setItem(offlineQueueKey(userId), JSON.stringify(filtered))
  } catch {
    // Ignore storage errors
  }
}

export function clearOfflinePillBoxQueue(userId: string): void {
  if (typeof window === "undefined" || !userId) return
  try {
    window.localStorage.removeItem(offlineQueueKey(userId))
  } catch {
    // Ignore
  }
}

export async function flushOfflinePillBoxQueue(
  userId: string
): Promise<{ flushed: number; failed: number; error?: string }> {
  const queue = loadOfflinePillBoxQueue(userId)
  if (queue.length === 0) return { flushed: 0, failed: 0 }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { flushed: 0, failed: queue.length, error: "Still offline" }
  }
  let flushed = 0
  const remaining: OfflinePillBoxAction[] = []
  let lastErr: string | undefined
  for (const item of queue) {
    if (item.kind === "settings") {
      const res = await saveMyPillBoxSettings(userId, item.updates)
      if (res.ok) flushed += 1
      else {
        remaining.push(item)
        lastErr = res.error
      }
    } else if (item.kind === "layout") {
      const res = await saveMyPillBoxLayout(userId, item.slots, item.options as any)
      if (res.ok) flushed += 1
      else {
        remaining.push(item)
        lastErr = res.error
      }
    }
  }
  if (remaining.length === 0) {
    clearOfflinePillBoxQueue(userId)
  } else if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(offlineQueueKey(userId), JSON.stringify(remaining))
    } catch {
      // Ignore
    }
  }
  return { flushed, failed: remaining.length, error: lastErr }
}

const MIGRATED_FLAG_PREFIX = "slh_pillbox_local_migrated_v1"

export function isLocalPillBoxMigrated(userId?: string | null): boolean {
  if (typeof window === "undefined" || !userId) return true
  try {
    return window.localStorage.getItem(userScopedKey(MIGRATED_FLAG_PREFIX, userId)) === "1"
  } catch {
    return true
  }
}

export function markLocalPillBoxMigrated(userId: string): void {
  if (typeof window === "undefined" || !userId) return
  try {
    window.localStorage.setItem(userScopedKey(MIGRATED_FLAG_PREFIX, userId), "1")
  } catch {
    // Ignore
  }
}

export function readLegacyLocalPillBoxData(userId?: string | null): LocalLegacyPillBoxData {
  if (typeof window === "undefined" || !userId) return {}
  try {
    const rawRowOrder = window.localStorage.getItem(userScopedKey("slh_pillbox_row_order", userId))
    const rowOrder: PillBoxRowOrder | null =
      rawRowOrder === "night_first"
        ? "night_first"
        : rawRowOrder === "morning_first"
          ? "morning_first"
          : null

    const rawSub = window.localStorage.getItem("slh_pillbox_last_subview_v1")
    const lastSubview = rawSub === "grid" ? "grid" : rawSub === "organizer" ? "organizer" : null

    const recentMedIds = loadRecentlyUsedPillBoxMeds(userId)

    return {
      rowOrder,
      lastSubview,
      recentMedIds,
      localUpdatedAt: null,
    }
  } catch {
    return {}
  }
}

export function clearLegacyLocalPillBoxKeys(userId: string): void {
  if (typeof window === "undefined" || !userId) return
  try {
    window.localStorage.removeItem(userScopedKey("slh_pillbox_row_order", userId))
    window.localStorage.removeItem(userScopedKey("slh_pillbox_recent_meds", userId))
  } catch {
    // Ignore
  }
}
