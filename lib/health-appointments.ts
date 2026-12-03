"use client"

import { supabase } from "@/lib/supabase"
import { upsertSharedHealthRecord } from "@/lib/health-store"
import {
  invalidateSlhAppointmentsCache,
  getSortTimestamp,
  type SlhCalendarItem,
  type UnifiedCalendarEvent,
} from "@/lib/calendar-section-config"
import type { DoctorOption, FacilityOption } from "@/components/health-ui/health-field-helpers"

export const APPOINTMENT_STATUS_OPTIONS = [
  "Scheduled",
  "Confirmed",
  "Rescheduled",
  "Done",
  "Completed",
  "Cancelled",
  "No-show",
] as const

export type AppointmentStatus = (typeof APPOINTMENT_STATUS_OPTIONS)[number]

const APPT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/**
 * Splits YYYY-MM-DD (or YYYY-MM-DDTHH:mm) safely without timezone shift.
 */
export function isAppointmentDateInPast(dateStr?: string | null): boolean {
  if (!dateStr) return false
  const clean = String(dateStr).trim()
  const dayPart = clean.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayPart)) return false
  const now = new Date()
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  if (dayPart < todayIso) return true
  if (dayPart > todayIso) return false
  // Same day: check time if present
  if (clean.includes("T")) {
    const timePart = clean.split("T")[1]?.slice(0, 5) || ""
    const [hh, mm] = timePart.split(":").map(Number)
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      return hh * 60 + mm < now.getHours() * 60 + now.getMinutes()
    }
  }
  return false
}

export function formatAppointmentDateFriendly(dateStr?: string | null, dateApprox = false): string {
  if (!dateStr) return "No date"
  const clean = String(dateStr).trim()
  const dayPart = clean.slice(0, 10)
  const parts = dayPart.split("-").map(Number)
  if (parts.length === 3 && parts[0] && parts[1] >= 1 && parts[1] <= 12 && parts[2]) {
    if (dateApprox) {
      return `~${APPT_MONTHS[parts[1] - 1]} ${parts[0]}`
    }
    const base = `${APPT_MONTHS[parts[1] - 1]} ${parts[2]}, ${parts[0]}`
    if (clean.includes("T")) {
      const [hh, mm] = (clean.split("T")[1] || "").slice(0, 5).split(":").map(Number)
      if (Number.isFinite(hh) && Number.isFinite(mm)) {
        const ampm = hh >= 12 ? "PM" : "AM"
        const h12 = hh % 12 === 0 ? 12 : hh % 12
        return `${base} • ${h12}:${String(mm).padStart(2, "0")} ${ampm}`
      }
    }
    return base
  }
  return dateStr
}

export function getAppointmentStatus(item: any): string {
  const raw = item?.item_metadata?.status || item?.status
  return raw && String(raw).trim() ? String(raw).trim() : "Scheduled"
}

export function isAppointmentArchived(item: any): boolean {
  return Boolean(item?.item_metadata?.archived)
}

export function isAppointmentCancelled(itemOrStatus: any): boolean {
  const st = (typeof itemOrStatus === "string" ? itemOrStatus : getAppointmentStatus(itemOrStatus)).toLowerCase()
  return st === "cancelled" || st === "canceled"
}

export function isAppointmentDoneOrCancelled(itemOrStatus: any): boolean {
  const st = (typeof itemOrStatus === "string" ? itemOrStatus : getAppointmentStatus(itemOrStatus)).toLowerCase()
  return st === "done" || st === "completed" || st === "cancelled" || st === "canceled" || st === "no-show"
}

/**
 * Shared Upcoming selector used everywhere (Appointments, Overview, Visit Mode, Calendar, Dashboard):
 * Upcoming = Scheduled/Confirmed/Rescheduled (not Done/Completed/Cancelled/No-show)
 * AND date/time not past (all-day today counts) AND not archived.
 */
export function isAppointmentUpcoming(item: any): boolean {
  if (!item || isAppointmentArchived(item)) return false
  if (isAppointmentDoneOrCancelled(item)) return false
  const dateStr = item?.item_metadata?.date || item?.date
  if (!dateStr) return false
  return !isAppointmentDateInPast(dateStr)
}

export function isAppointmentPast(item: any): boolean {
  if (!item || isAppointmentArchived(item)) return false
  if (isAppointmentDoneOrCancelled(item)) return true
  const dateStr = item?.item_metadata?.date || item?.date
  if (!dateStr) return true
  return isAppointmentDateInPast(dateStr)
}

export interface CreateHealthAppointmentInput {
  title: string
  date: string
  date_approx?: boolean
  status?: string
  reason?: string
  doctor?: string
  doctor_id?: string | null
  facility_id?: string | null
  facility_name?: string
  location?: string
  specialty?: string
  notes?: string
  google_event_id?: string | null
  google_calendar_id?: string | null
  linked_to_existing_google_event?: boolean
  existingMetadata?: Record<string, any>
}

export function buildHealthAppointmentPayload(input: CreateHealthAppointmentInput) {
  return {
    type: "note",
    title: input.title.trim(),
    category: "Health Records",
    item_metadata: {
      ...(input.existingMetadata || {}),
      is_health_record: true,
      type: "Appointment",
      date: input.date,
      date_approx: Boolean(input.date_approx),
      status: input.status || (isAppointmentDateInPast(input.date) ? "Completed" : "Scheduled"),
      reason: input.reason || input.title.trim(),
      doctor: input.doctor || "",
      doctor_id: input.doctor_id || null,
      facility_id: input.facility_id || null,
      facility_name: input.facility_name || "",
      location: input.location || "",
      specialty: input.specialty || "",
      notes: input.notes || "",
      ...(input.google_event_id
        ? {
            google_event_id: input.google_event_id,
            google_calendar_id: input.google_calendar_id || "primary",
            linked_to_existing_google_event: input.linked_to_existing_google_event ?? true,
          }
        : {}),
    },
  }
}

/**
 * Shared create-appointment function used by BOTH Schedule Appointment (Health Hub)
 * and Calendar Quick Add, so cards, PDFs, Visit Hub and Timeline share identical records.
 */
export async function createHealthAppointment(
  input: CreateHealthAppointmentInput,
  options: {
    userId?: string
    addItem?: (item: any) => Promise<any>
  }
): Promise<any> {
  const payload = buildHealthAppointmentPayload(input)
  let created: any = null

  if (options.addItem) {
    created = await options.addItem(payload)
  } else {
    if (!options.userId) throw new Error("You must be signed in to save an appointment.")
    const { data, error } = await supabase
      .from("vault_items")
      .insert({
        user_id: options.userId,
        ...payload,
      })
      .select()
      .single()

    if (error) throw new Error(error.message)
    created = data
  }

  if (!created) throw new Error("Failed to save appointment")
  upsertSharedHealthRecord(created)
  invalidateSlhAppointmentsCache()
  return created
}

/**
 * Format an ISO or date string into local YYYY-MM-DDTHH:mm for datetime-local inputs.
 */
export function toDateTimeLocalValue(raw?: string | null, allDay = false): string {
  if (!raw) return ""
  const s = String(raw).trim()
  if (allDay || /^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return `${s.slice(0, 10)}T09:00`
  }
  const d = new Date(s)
  if (isNaN(d.getTime())) return s.slice(0, 16)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function normalizeWords(text?: string | null): string[] {
  if (!text) return []
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["the", "and", "for", "with", "from", "appointment", "visit", "doctor"].includes(w))
}

function hasTextSimilarity(a?: string | null, b?: string | null): boolean {
  const aClean = (a || "").trim().toLowerCase()
  const bClean = (b || "").trim().toLowerCase()
  if (!aClean || !bClean) return false
  if (aClean.includes(bClean) || bClean.includes(aClean)) return true
  const wordsA = normalizeWords(aClean)
  const wordsB = new Set(normalizeWords(bClean))
  if (wordsA.length === 0 || wordsB.size === 0) return false
  let overlap = 0
  for (const w of wordsA) {
    if (wordsB.has(w)) overlap++
  }
  return overlap >= 2 || (overlap === 1 && Math.min(wordsA.length, wordsB.size) === 1)
}

/**
 * Smart check before adding a Google event to Health Appointments:
 * Finds an existing unlinked SLH appointment within 2 hours OR with a similar title or location.
 */
export function findMatchingSlhAppointment(
  ev: UnifiedCalendarEvent,
  slhAppointments: SlhCalendarItem[]
): SlhCalendarItem | null {
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000
  let best: { item: SlhCalendarItem; score: number } | null = null

  for (const appt of slhAppointments) {
    // Skip appointments already linked to a different Google event
    if (appt.google_event_id && appt.google_event_id !== ev.googleEvent?.id) continue

    const apptTs = getSortTimestamp(appt.date, !!appt.allDay)
    const timeDiff = Math.abs(apptTs - ev.startTs)
    const within2Hours = !ev.allDay && !appt.allDay && timeDiff <= TWO_HOURS_MS
    const sameDay = appt.date.slice(0, 10) === ev.dateKey
    const titleSimilar = hasTextSimilarity(ev.title, appt.title)
    const locSimilar = Boolean(ev.location && appt.location && hasTextSimilarity(ev.location, appt.location))

    if (!within2Hours && !titleSimilar && !locSimilar) continue

    let score = 0
    if (within2Hours) score += 50
    if (sameDay) score += 20
    if (titleSimilar) score += 40
    if (locSimilar) score += 25
    // Prefer closer in time
    score -= Math.min(20, timeDiff / (24 * 60 * 60 * 1000))

    if (!best || score > best.score) {
      best = { item: appt, score }
    }
  }

  return best?.item || null
}

/**
 * Sort SLH appointments soonest-to-the-event first for the Link dropdown.
 */
export function sortAppointmentsByProximity(
  slhAppointments: SlhCalendarItem[],
  eventStartTs: number
): SlhCalendarItem[] {
  return [...slhAppointments].sort((a, b) => {
    const diffA = Math.abs(getSortTimestamp(a.date, !!a.allDay) - eventStartTs)
    const diffB = Math.abs(getSortTimestamp(b.date, !!b.allDay) - eventStartTs)
    return diffA - diffB
  })
}

/**
 * Suggest a Doctor (from My Doctors) and Facility (from Medical Facilities)
 * by matching names in event title, location, and description.
 */
export function suggestDoctorAndFacility(
  ev: { title?: string; location?: string; description?: string },
  doctors: DoctorOption[],
  facilities: FacilityOption[]
): { doctor: DoctorOption | null; facility: FacilityOption | null } {
  const haystack = `${ev.title || ""} ${ev.location || ""} ${ev.description || ""}`.toLowerCase()
  const locText = `${ev.location || ""} ${ev.title || ""}`.toLowerCase()

  let matchedDoctor: DoctorOption | null = null
  for (const doc of doctors) {
    const cleanName = (doc.name || "")
      .toLowerCase()
      .replace(/\b(dr\.?|m\.?d\.?|d\.?o\.?|n\.?p\.?|p\.?a\.?|ph\.?d\.?)\b/g, "")
      .replace(/[^a-z\s]/g, " ")
      .trim()
    if (!cleanName) continue
    const parts = cleanName.split(/\s+/).filter((p) => p.length >= 3)
    const lastName = parts[parts.length - 1]
    if (haystack.includes(cleanName) || (lastName && lastName.length >= 4 && haystack.includes(lastName))) {
      matchedDoctor = doc
      break
    }
  }

  let matchedFacility: FacilityOption | null = null
  for (const fac of facilities) {
    const name = (fac.name || "").toLowerCase().trim()
    const addr = (fac.address || "").toLowerCase().trim()
    if (name && name.length >= 3 && (locText.includes(name) || haystack.includes(name))) {
      matchedFacility = fac
      break
    }
    if (addr && addr.length >= 6 && locText.includes(addr.slice(0, 12))) {
      matchedFacility = fac
      break
    }
  }

  return { doctor: matchedDoctor, facility: matchedFacility }
}
