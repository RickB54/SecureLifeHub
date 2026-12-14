"use client"

import { supabase } from "@/lib/supabase"
import { userScopedKey } from "@/lib/user-storage"
import {
  getLocalWeekKey,
  normalizePillShapeId,
  type DayOfWeek,
  type OtherPerson,
  type OtherPill,
  type OtherSlot,
  type PillBoxSlot,
  type PillBoxTimeSlot,
} from "./pillbox"

const PILLBOX_SLOTS_COLS = "id, user_id, medication_id, day_of_week, time_slot, quantity"
const PILLBOX_SETTINGS_COLS = "user_id, include_afternoon, updated_at"
const OTHER_PEOPLE_COLS = "id, user_id, nickname, include_afternoon, created_at, updated_at"
const OTHER_PILLS_COLS =
  "id, user_id, person_id, name, strength, shape, primary_color, secondary_color, imprint, default_quantity, created_at, updated_at"
const OTHER_SLOTS_COLS = "id, user_id, person_id, other_pill_id, day_of_week, time_slot, quantity"

export const MAX_OTHER_PEOPLE = 5

export interface MyPillBoxData {
  includeAfternoon: boolean
  slots: PillBoxSlot[]
  missingTable?: boolean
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
let otherCacheUserId: string | null = null
let otherCache: OtherPeopleBundle | null = null

export function resetPillBoxCaches(): void {
  myCacheUserId = null
  myCache = null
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

function normalizeSlotRow(row: any): PillBoxSlot {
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
  }
}

export async function fetchMyPillBox(userId?: string | null, force = false): Promise<MyPillBoxData> {
  if (!userId) {
    resetPillBoxCaches()
    return { includeAfternoon: false, slots: [] }
  }
  if (myCacheUserId && myCacheUserId !== userId) {
    myCache = null
    myCacheUserId = null
  }
  if (!force && myCache && myCacheUserId === userId) {
    return myCache
  }

  try {
    const [settingsRes, slotsRes] = await Promise.all([
      supabase.from("pillbox_settings").select(PILLBOX_SETTINGS_COLS).eq("user_id", userId).maybeSingle(),
      supabase
        .from("pillbox_slots")
        .select(PILLBOX_SLOTS_COLS)
        .eq("user_id", userId)
        .order("day_of_week", { ascending: true }),
    ])

    const err = settingsRes.error || slotsRes.error
    if (err) {
      const msg = String(err.message || "Failed to load pill box")
      return {
        includeAfternoon: false,
        slots: [],
        missingTable: isMissingTableError(msg),
        error: msg,
      }
    }

    const result: MyPillBoxData = {
      includeAfternoon: Boolean(settingsRes.data?.include_afternoon),
      slots: Array.isArray(slotsRes.data) ? slotsRes.data.map(normalizeSlotRow) : [],
    }
    myCacheUserId = userId
    myCache = result
    return result
  } catch (e: any) {
    const msg = String(e?.message || "Failed to load pill box")
    return {
      includeAfternoon: false,
      slots: [],
      missingTable: isMissingTableError(msg),
      error: msg,
    }
  }
}

export async function saveMyPillBoxSettings(
  userId: string,
  includeAfternoon: boolean
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from("pillbox_settings")
      .upsert(
        {
          user_id: userId,
          include_afternoon: includeAfternoon,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
    if (error) return { ok: false, error: error.message }
    if (myCache && myCacheUserId === userId) {
      myCache = { ...myCache, includeAfternoon }
    }
    return { ok: true }
  } catch (e: any) {
    return { ok: false, error: e?.message || "Failed to save setting" }
  }
}

/**
 * Saves the full weekly pillbox layout for the user in minimal batched writes:
 * deletes removed slots and upserts added/modified slots.
 */
export async function saveMyPillBoxLayout(
  userId: string,
  nextSlots: PillBoxSlot[],
  includeAfternoon: boolean
): Promise<{ ok: boolean; slots: PillBoxSlot[]; error?: string }> {
  try {
    const currentSlots = myCache && myCacheUserId === userId ? myCache.slots : []
    const keyOf = (s: { medication_id: string; day_of_week: number; time_slot: string }) =>
      `${s.medication_id}::${s.day_of_week}::${s.time_slot}`

    // Deduplicate incoming slots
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
    for (const s of currentSlots) {
      prevMap.set(keyOf(s), s)
    }

    const toDeleteIds: string[] = []
    for (const [k, prev] of prevMap.entries()) {
      if (!nextMap.has(k) && prev.id) {
        toDeleteIds.push(prev.id)
      }
    }

    const toUpsert: Array<{
      user_id: string
      medication_id: string
      day_of_week: number
      time_slot: PillBoxTimeSlot
      quantity: string
      updated_at: string
    }> = []
    const nowIso = new Date().toISOString()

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

    // Settings upsert
    const settingsPromise = supabase.from("pillbox_settings").upsert(
      { user_id: userId, include_afternoon: includeAfternoon, updated_at: nowIso },
      { onConflict: "user_id" }
    )

    // Delete removed slots (batched)
    const deletePromise =
      toDeleteIds.length > 0
        ? supabase.from("pillbox_slots").delete().eq("user_id", userId).in("id", toDeleteIds)
        : Promise.resolve({ error: null })

    // Upsert added/updated slots (single batched write)
    const upsertPromise =
      toUpsert.length > 0
        ? supabase
            .from("pillbox_slots")
            .upsert(toUpsert, { onConflict: "user_id,medication_id,day_of_week,time_slot" })
            .select(PILLBOX_SLOTS_COLS)
        : Promise.resolve({ data: [], error: null })

    const [settingsRes, deleteRes, upsertRes] = await Promise.all([
      settingsPromise,
      deletePromise,
      upsertPromise,
    ])

    const err = settingsRes.error || deleteRes.error || upsertRes.error
    if (err) {
      return { ok: false, slots: currentSlots, error: err.message }
    }

    // Merge updated IDs into cache without re-fetching
    const upsertedMap = new Map<string, PillBoxSlot>()
    if (Array.isArray(upsertRes.data)) {
      for (const row of upsertRes.data) {
        const norm = normalizeSlotRow(row)
        upsertedMap.set(keyOf(norm), norm)
      }
    }

    const merged: PillBoxSlot[] = []
    for (const [k, next] of nextMap.entries()) {
      const fromUpsert = upsertedMap.get(k)
      const fromPrev = prevMap.get(k)
      merged.push(fromUpsert || fromPrev || next)
    }

    myCacheUserId = userId
    myCache = { includeAfternoon, slots: merged }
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
 * Removes all pillbox_slots for one or more deactivated/deleted medication IDs.
 * Returns how many slots were removed.
 */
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
      // Ignore quietly if pillbox table hasn't been created yet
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
// ISOLATED "ANOTHER PERSON" PILL BOX API
// Uses ONLY pillbox_other_people, pillbox_other_pills, pillbox_other_slots.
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
// LOCAL WEEKLY "TAKEN" CHECKBOXES (Separate from adherence logs, resets weekly)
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
