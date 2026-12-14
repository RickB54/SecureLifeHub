"use client"

import { supabase } from "@/lib/supabase"
import { userScopedKey } from "@/lib/user-storage"

export interface MedDayNote {
  id: string
  user_id: string
  note_date: string // YYYY-MM-DD (string-split, never UTC-shifted)
  title: string
  text: string
  medication_ids: string[]
  private: boolean
  created_at?: string
  updated_at?: string
}

const MED_DAY_NOTES_COLS =
  "id, user_id, note_date, title, text, medication_ids, private, created_at, updated_at"

let cachedNotes: MedDayNote[] | null = null
let cachedNotesUserId: string | null = null
let inFlightNotesFetch: Promise<MedDayNote[]> | null = null

export function resetMedDayNotesCache(): void {
  cachedNotes = null
  cachedNotesUserId = null
  inFlightNotesFetch = null
}

if (typeof window !== "undefined") {
  window.addEventListener("slh-user-changed", () => {
    resetMedDayNotesCache()
  })
}

function normalizeNoteRow(row: any): MedDayNote {
  const rawDate = String(row?.note_date || "").trim()
  const datePart = rawDate.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || rawDate.slice(0, 10)
  return {
    id: String(row?.id || ""),
    user_id: String(row?.user_id || ""),
    note_date: datePart,
    title: String(row?.title || ""),
    text: String(row?.text || ""),
    medication_ids: Array.isArray(row?.medication_ids)
      ? row.medication_ids.map((x: any) => String(x)).filter(Boolean)
      : [],
    private: Boolean(row?.private),
    created_at: row?.created_at ? String(row.created_at) : undefined,
    updated_at: row?.updated_at ? String(row.updated_at) : undefined,
  }
}

export async function fetchMedDayNotes(userId?: string | null, force = false): Promise<{
  notes: MedDayNote[]
  missingTable?: boolean
  error?: string
}> {
  if (!userId) {
    resetMedDayNotesCache()
    return { notes: [] }
  }
  if (cachedNotesUserId && cachedNotesUserId !== userId) {
    resetMedDayNotesCache()
  }
  if (!force && cachedNotes !== null && cachedNotesUserId === userId) {
    return { notes: cachedNotes }
  }
  if (inFlightNotesFetch && !force) {
    const res = await inFlightNotesFetch
    return { notes: res }
  }

  let missingTable = false
  let errMsg: string | undefined

  inFlightNotesFetch = (async () => {
    try {
      const { data, error } = await supabase
        .from("med_day_notes")
        .select(MED_DAY_NOTES_COLS)
        .eq("user_id", userId)
        .order("note_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(400)

      if (error) {
        const msg = String(error.message || "")
        if (/does not exist|schema cache|med_day_notes/i.test(msg)) {
          missingTable = true
        }
        errMsg = msg
        return cachedNotes && cachedNotesUserId === userId ? cachedNotes : []
      }
      const list = Array.isArray(data) ? data.map(normalizeNoteRow) : []
      cachedNotes = list
      cachedNotesUserId = userId
      return list
    } catch (e: any) {
      errMsg = e?.message || "Failed to load day notes"
      return []
    } finally {
      inFlightNotesFetch = null
    }
  })()

  const notes = await inFlightNotesFetch
  return { notes, missingTable, error: errMsg }
}

export async function createMedDayNote(
  userId: string,
  payload: {
    note_date: string
    title: string
    text: string
    medication_ids: string[]
    private: boolean
  }
): Promise<{ note: MedDayNote | null; error?: string }> {
  const dateOnly = payload.note_date.trim().slice(0, 10)
  const { data, error } = await supabase
    .from("med_day_notes")
    .insert({
      user_id: userId,
      note_date: dateOnly,
      title: payload.title.trim(),
      text: payload.text.trim(),
      medication_ids: payload.medication_ids,
      private: Boolean(payload.private),
    })
    .select(MED_DAY_NOTES_COLS)
    .single()

  if (error || !data) {
    return { note: null, error: error?.message || "Failed to save day note" }
  }
  const normalized = normalizeNoteRow(data)
  if (cachedNotesUserId === userId && cachedNotes) {
    cachedNotes = [normalized, ...cachedNotes.filter((n) => n.id !== normalized.id)]
  }
  return { note: normalized }
}

export async function updateMedDayNote(
  userId: string,
  noteId: string,
  payload: {
    note_date: string
    title: string
    text: string
    medication_ids: string[]
    private: boolean
  }
): Promise<{ note: MedDayNote | null; error?: string }> {
  const dateOnly = payload.note_date.trim().slice(0, 10)
  const { data, error } = await supabase
    .from("med_day_notes")
    .update({
      note_date: dateOnly,
      title: payload.title.trim(),
      text: payload.text.trim(),
      medication_ids: payload.medication_ids,
      private: Boolean(payload.private),
      updated_at: new Date().toISOString(),
    })
    .eq("id", noteId)
    .eq("user_id", userId)
    .select(MED_DAY_NOTES_COLS)
    .single()

  if (error || !data) {
    return { note: null, error: error?.message || "Failed to update day note" }
  }
  const normalized = normalizeNoteRow(data)
  if (cachedNotesUserId === userId && cachedNotes) {
    cachedNotes = cachedNotes.map((n) => (n.id === noteId ? normalized : n))
  }
  return { note: normalized }
}

export async function deleteMedDayNote(
  userId: string,
  noteId: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("med_day_notes")
    .delete()
    .eq("id", noteId)
    .eq("user_id", userId)

  if (error) {
    return { ok: false, error: error.message }
  }
  if (cachedNotesUserId === userId && cachedNotes) {
    cachedNotes = cachedNotes.filter((n) => n.id !== noteId)
  }
  return { ok: true }
}

// ============================================================================
// STRING-SPLIT LOCAL DATE HELPERS (NO TIMEZONE SHIFT)
// ============================================================================

export function toLocalDateKeyStr(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function extractDateOnlyStr(raw?: string | null): string {
  if (!raw) return ""
  const s = String(raw).trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : ""
}

export function isMedEndedAsOf(meta: any, refDateStr = toLocalDateKeyStr(new Date())): boolean {
  const endStr = extractDateOnlyStr(meta?.endDate)
  return Boolean(endStr && endStr < refDateStr)
}

export function doesMedOverlapDateRange(meta: any, rangeStartStr: string, rangeEndStr: string): boolean {
  const startStr = extractDateOnlyStr(meta?.startDate)
  const endStr = extractDateOnlyStr(meta?.endDate)
  if (startStr && startStr > rangeEndStr) return false
  if (endStr && endStr < rangeStartStr) return false
  return true
}

// ============================================================================
// PER-USER LOCAL PREFERENCES (READ IN useEffect)
// ============================================================================

export interface ReviewedInteractionPair {
  pairKey: string
  reviewedAt: string // YYYY-MM-DD
  note: string
}

export function loadPeriodPanelCollapsed(userId?: string | null): boolean {
  if (typeof window === "undefined") return false
  try {
    return localStorage.getItem(userScopedKey(userId, "meds_period_panel_collapsed_v1")) === "true"
  } catch {
    return false
  }
}

export function savePeriodPanelCollapsed(userId: string | null | undefined, collapsed: boolean): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(userScopedKey(userId, "meds_period_panel_collapsed_v1"), collapsed ? "true" : "false")
  } catch {}
}

export function loadWarnBeforeTakingPref(userId?: string | null): boolean {
  if (typeof window === "undefined") return true
  try {
    const val = localStorage.getItem(userScopedKey(userId, "meds_warn_before_taking_v1"))
    return val === null ? true : val !== "false"
  } catch {
    return true
  }
}

export function saveWarnBeforeTakingPref(userId: string | null | undefined, enabled: boolean): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(userScopedKey(userId, "meds_warn_before_taking_v1"), enabled ? "true" : "false")
  } catch {}
}

export function loadReviewedInteractionPairs(
  userId?: string | null
): Record<string, ReviewedInteractionPair> {
  if (typeof window === "undefined") return {}
  try {
    const raw = localStorage.getItem(userScopedKey(userId, "meds_reviewed_pairs_v1"))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

export function saveReviewedInteractionPairs(
  userId: string | null | undefined,
  map: Record<string, ReviewedInteractionPair>
): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(userScopedKey(userId, "meds_reviewed_pairs_v1"), JSON.stringify(map))
  } catch {}
}

export function firstWordsPreview(text?: string | null, maxWords = 10): string {
  const clean = String(text || "").trim().replace(/\s+/g, " ")
  if (!clean) return ""
  const words = clean.split(" ")
  if (words.length <= maxWords) return clean
  return `${words.slice(0, maxWords).join(" ")}…`
}
