"use client"

import { supabase } from "@/lib/supabase"
import { recordSyncStatus } from "@/lib/sync-status-registry"
import {
  LOCAL_CALENDAR_COLOR,
  type LocalCalendarEvent,
  type LocalCalendarEventInput,
  readCachedLocalCalendarEvents,
  writeCachedLocalCalendarEvents,
} from "./local-calendar-helpers"

const LOCAL_EVENT_COLUMNS =
  "id, user_id, title, start_at, end_at, all_day, location, description, reminder_minutes, color, recurrence, created_at, updated_at"

let memoryLocalCache: { userId: string; rangeKey: string; events: LocalCalendarEvent[] } | null = null

export function clearLocalCalendarMemoryCache(): void {
  memoryLocalCache = null
}

function generateLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === "x" ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/**
 * Loads user's Local Calendar events for the visible range + next 60 days (explicit columns, no polling).
 * Cached in memory & localStorage so Dashboard Today / Coming up reuse it with zero extra queries.
 */
export async function fetchLocalCalendarEvents(
  userId: string,
  timeMinDateKey: string,
  timeMaxDateKey: string,
  forceRefresh = false
): Promise<{ events: LocalCalendarEvent[]; error?: string }> {
  if (!userId) return { events: [] }
  const rangeKey = `${timeMinDateKey}_${timeMaxDateKey}`
  if (!forceRefresh && memoryLocalCache && memoryLocalCache.userId === userId && memoryLocalCache.rangeKey === rangeKey) {
    return { events: memoryLocalCache.events }
  }

  try {
    // Compare start_at as ISO/YYYY-MM-DD prefix strings
    const maxBound = `${timeMaxDateKey}T23:59:59Z`
    const { data, error } = await supabase
      .from("calendar_local_events")
      .select(LOCAL_EVENT_COLUMNS)
      .eq("user_id", userId)
      .gte("start_at", timeMinDateKey)
      .lte("start_at", maxBound)
      .order("start_at", { ascending: true })
      .limit(500)

    if (error) {
      recordSyncStatus("calendar", { ok: false, error: error.message, table: "calendar_local_events" })
      const cached = readCachedLocalCalendarEvents(userId)
      return { events: cached, error: error.message }
    }

    const rows = (data || []) as LocalCalendarEvent[]
    recordSyncStatus("calendar", { ok: true, table: "calendar_local_events" })
    memoryLocalCache = { userId, rangeKey, events: rows }
    writeCachedLocalCalendarEvents(userId, rows)
    return { events: rows }
  } catch (err: any) {
    const cached = readCachedLocalCalendarEvents(userId)
    return { events: cached, error: err?.message || "Failed to load Local Calendar events." }
  }
}

/**
 * Inserts one Local Calendar event using minimal egress (no .select() readback).
 */
export async function createLocalCalendarEvent(
  userId: string,
  input: LocalCalendarEventInput
): Promise<{ ok: boolean; event?: LocalCalendarEvent; error?: string }> {
  if (!userId) return { ok: false, error: "You must be signed in to save a Local Calendar event." }

  const nowIso = new Date().toISOString()
  const row: LocalCalendarEvent = {
    id: generateLocalId(),
    user_id: userId,
    title: String(input.title || "New Event").trim() || "New Event",
    start_at: input.all_day ? String(input.start_at).slice(0, 10) : String(input.start_at),
    end_at: input.end_at
      ? input.all_day
        ? String(input.end_at).slice(0, 10)
        : String(input.end_at)
      : null,
    all_day: Boolean(input.all_day),
    location: input.location?.trim() || null,
    description: input.description?.trim() || null,
    reminder_minutes:
      typeof input.reminder_minutes === "number" && Number.isFinite(input.reminder_minutes)
        ? input.reminder_minutes
        : null,
    color: input.color || LOCAL_CALENDAR_COLOR,
    recurrence: input.recurrence || null,
    created_at: nowIso,
    updated_at: nowIso,
  }

  try {
    // Minimal egress: no .select() after insert
    const { error } = await supabase.from("calendar_local_events").insert(row)
    if (error) {
      recordSyncStatus("calendar", { ok: false, error: error.message, table: "calendar_local_events" })
      return { ok: false, error: error.message || "Failed to save Local Calendar event." }
    }
    recordSyncStatus("calendar", { ok: true, table: "calendar_local_events" })
    const existing = readCachedLocalCalendarEvents(userId)
    const next = [...existing.filter((e) => e.id !== row.id), row].sort((a, b) =>
      a.start_at.localeCompare(b.start_at)
    )
    writeCachedLocalCalendarEvents(userId, next)
    if (memoryLocalCache && memoryLocalCache.userId === userId) {
      memoryLocalCache = { ...memoryLocalCache, events: next }
    }
    return { ok: true, event: row }
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed to save Local Calendar event." }
  }
}

/**
 * Updates one Local Calendar event with minimal egress (no .select()).
 */
export async function updateLocalCalendarEvent(
  userId: string,
  eventId: string,
  patch: Partial<LocalCalendarEventInput>
): Promise<{ ok: boolean; error?: string }> {
  if (!userId || !eventId) return { ok: false, error: "Missing user or event id." }
  const updatedAt = new Date().toISOString()
  const payload: Record<string, any> = { updated_at: updatedAt }
  if (patch.title !== undefined) payload.title = String(patch.title).trim() || "New Event"
  if (patch.all_day !== undefined) payload.all_day = Boolean(patch.all_day)
  if (patch.start_at !== undefined) {
    payload.start_at = patch.all_day ? String(patch.start_at).slice(0, 10) : String(patch.start_at)
  }
  if (patch.end_at !== undefined) {
    payload.end_at = patch.end_at
      ? patch.all_day
        ? String(patch.end_at).slice(0, 10)
        : String(patch.end_at)
      : null
  }
  if (patch.location !== undefined) payload.location = patch.location?.trim() || null
  if (patch.description !== undefined) payload.description = patch.description?.trim() || null
  if (patch.reminder_minutes !== undefined) payload.reminder_minutes = patch.reminder_minutes
  if (patch.color !== undefined) payload.color = patch.color || LOCAL_CALENDAR_COLOR
  if (patch.recurrence !== undefined) payload.recurrence = patch.recurrence || null

  try {
    const { error } = await supabase
      .from("calendar_local_events")
      .update(payload)
      .eq("id", eventId)
      .eq("user_id", userId)

    if (error) {
      recordSyncStatus("calendar", { ok: false, error: error.message, table: "calendar_local_events" })
      return { ok: false, error: error.message || "Failed to update Local Calendar event." }
    }
    recordSyncStatus("calendar", { ok: true, table: "calendar_local_events" })
    const existing = readCachedLocalCalendarEvents(userId)
    const next = existing.map((e) => (e.id === eventId ? { ...e, ...payload } : e))
    writeCachedLocalCalendarEvents(userId, next)
    if (memoryLocalCache && memoryLocalCache.userId === userId) {
      memoryLocalCache = { ...memoryLocalCache, events: next }
    }
    return { ok: true }
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed to update Local Calendar event." }
  }
}

/**
 * Deletes one Local Calendar event with minimal egress.
 */
export async function deleteLocalCalendarEvent(
  userId: string,
  eventId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!userId || !eventId) return { ok: false, error: "Missing user or event id." }
  try {
    const { error } = await supabase
      .from("calendar_local_events")
      .delete()
      .eq("id", eventId)
      .eq("user_id", userId)
    if (error) {
      return { ok: false, error: error.message || "Failed to delete Local Calendar event." }
    }
    const existing = readCachedLocalCalendarEvents(userId)
    const next = existing.filter((e) => e.id !== eventId)
    writeCachedLocalCalendarEvents(userId, next)
    if (memoryLocalCache && memoryLocalCache.userId === userId) {
      memoryLocalCache = { ...memoryLocalCache, events: next }
    }
    return { ok: true }
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed to delete Local Calendar event." }
  }
}
