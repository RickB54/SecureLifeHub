// Pure guard preventing medication/dose/refill/pillbox events from syncing to Google Calendar
// (no React/Supabase imports, unit-testable in Node).

export interface CalendarEventLike {
  summary?: string | null
  title?: string | null
  description?: string | null
  category?: string | null
  sourceType?: string | null
  calendarNameOverride?: string | null
  isMedication?: boolean
  id?: string | null
  includeMedicationReminders?: boolean
}

const MED_ID_PREFIXES = ["med-taken-", "med-refill-", "med-dose-", "pillbox-"]
const MED_TEXT_PATTERNS = [
  /^taken:\s/i,
  /\(refill\)\s*$/i,
  /\bmed\s*refill\b/i,
  /\bmedication\s*(dose|reminder|refill)\b/i,
  /\bpill\s*box\b/i,
  /\bdose\s*reminder\b/i,
]

export function isMedicationCalendarEvent(payload?: CalendarEventLike | null): boolean {
  if (!payload || typeof payload !== "object") return false
  if (payload.isMedication === true) return true

  const cat = String(payload.category || "").toLowerCase().trim()
  if (cat === "medications" || cat === "medication") return true

  const src = String(payload.sourceType || "").toLowerCase().trim()
  if (src === "medication" || src === "med" || src === "pillbox" || src === "dose" || src === "refill") {
    return true
  }

  const calOverride = String(payload.calendarNameOverride || "").toLowerCase().trim()
  if (calOverride === "medications") return true

  const id = String(payload.id || "").toLowerCase().trim()
  if (MED_ID_PREFIXES.some((p) => id.startsWith(p))) return true

  const text = `${String(payload.summary || payload.title || "").trim()} ${String(payload.description || "").trim()}`.trim()
  if (text && MED_TEXT_PATTERNS.some((re) => re.test(text))) {
    return true
  }

  return false
}

/**
 * Sync-layer guard: returns true if this event MUST be blocked from Google Calendar.
 * Default includeMedicationReminders is ALWAYS false.
 */
export function shouldBlockMedicationGoogleSync(
  payload?: CalendarEventLike | null,
  includeMedicationReminders: boolean = false
): boolean {
  if (includeMedicationReminders === true) return false
  return isMedicationCalendarEvent(payload)
}

export interface TrackedMedGoogleEvent {
  recordId: string
  title: string
  googleEventId: string
  googleCalendarId: string
}

/**
 * Finds any medication records that have tracked Google Calendar event IDs in item_metadata.
 */
export function findTrackedMedicationGoogleEvents(records: any[]): TrackedMedGoogleEvent[] {
  const out: TrackedMedGoogleEvent[] = []
  for (const r of records || []) {
    if (!r) continue
    const meta = r.item_metadata || {}
    const cat = String(r.category || "").toLowerCase()
    const type = String(r.type || "").toLowerCase()
    const isMed =
      cat === "medications" ||
      type === "medication" ||
      Boolean(meta.isMedication) ||
      Boolean(meta.is_medication)
    if (!isMed) continue

    const eventId = String(meta.google_event_id || meta.googleEventId || "").trim()
    if (!eventId) continue
    const calendarId = String(meta.google_calendar_id || meta.googleCalendarId || "primary").trim() || "primary"
    out.push({
      recordId: String(r.id),
      title: String(r.title || "Medication"),
      googleEventId: eventId,
      googleCalendarId: calendarId,
    })
  }
  return out
}

export interface RemovableMedGoogleEvent {
  eventId: string
  calendarId: string
  title: string
  recordId?: string
}

/**
 * Finds Google Calendar medication events created by SLH:
 * 1. Any medication record with a tracked google_event_id in item_metadata.
 * 2. Any Google Calendar event carrying SLH app markers (extendedProperties.private.slhMedEvent
 *    or slhApp === "securelifehub" or "SecureLifeHub" marker in description) that is a med event.
 * Never matches non-app Google Calendar events.
 */
export function findAppCreatedMedGoogleEvents(
  googleEvents: any[],
  healthRecords: any[]
): RemovableMedGoogleEvent[] {
  const byEventId = new Map<string, RemovableMedGoogleEvent>()

  for (const t of findTrackedMedicationGoogleEvents(healthRecords)) {
    byEventId.set(t.googleEventId, {
      eventId: t.googleEventId,
      calendarId: t.googleCalendarId,
      title: t.title,
      recordId: t.recordId,
    })
  }

  for (const ev of googleEvents || []) {
    if (!ev?.id) continue
    const priv = ev.extendedProperties?.private || {}
    const hasSlhMarker =
      priv.slhMedEvent === "true" ||
      priv.slhApp === "securelifehub" ||
      String(ev.description || "").toLowerCase().includes("securelifehub")

    if (!hasSlhMarker) continue
    if (priv.slhMedEvent === "true" || isMedicationCalendarEvent({ summary: ev.summary, description: ev.description })) {
      if (!byEventId.has(String(ev.id))) {
        byEventId.set(String(ev.id), {
          eventId: String(ev.id),
          calendarId: String(ev.calendarId || "primary"),
          title: String(ev.summary || "Medication event"),
        })
      }
    }
  }

  return Array.from(byEventId.values())
}

