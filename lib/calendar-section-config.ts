"use client"

import { supabase } from "@/lib/supabase"
import { loadSharedHealthRecords } from "@/lib/health-store"
import {
  getActiveLocalItem,
  setActiveLocalItem,
  getActiveSessionItem,
  setActiveSessionItem,
  removeActiveSessionItem,
  getActiveStorageUserId,
} from "@/lib/user-storage"
import {
  extractCorrespondenceEntries,
  isCorrespondenceRecord,
  isEntryOpenFollowUp,
} from "./correspondence-utils"
import type { GoogleCalendarEventItem, GoogleCalendarItem } from "./google-calendar"
import {
  DEFAULT_GCAL_GUIDE_CONFIG,
  type GoogleCalendarGuideConfig,
} from "./google-calendar-guide"
import {
  LOCAL_CALENDAR_COLOR,
  LOCAL_CALENDAR_NAME,
  type AdminDefaultCalendarDestination,
  type LocalCalendarEvent,
} from "./local-calendar-helpers"

export type CalendarSectionKey =
  | "health"
  | "vehicles"
  | "business"
  | "bills"
  | "budget"
  | "goals"
  | "tasks"
  | "subscriptions"
  | "travel"
  | "fitness"

export interface CalendarSectionDef {
  key: CalendarSectionKey
  label: string
  pageName: string
  description: string
}

export const CALENDAR_SECTIONS: CalendarSectionDef[] = [
  { key: "health", label: "Health", pageName: "Health Hub", description: "Appointments, medications, labs & insurance" },
  { key: "fitness", label: "Fitness", pageName: "Gym Day Fit Tracker", description: "Workouts & training schedule" },
  { key: "vehicles", label: "Vehicles", pageName: "Vehicles", description: "Registrations, inspections & maintenance" },
  { key: "bills", label: "Bills", pageName: "Smart Bill Tracker", description: "Bill due dates & payment cards" },
  { key: "budget", label: "Budget", pageName: "Budget Manager", description: "Paydays & budget check-ins" },
  { key: "goals", label: "Goals", pageName: "Goals & Timeline", description: "Milestones, goals & habits" },
  { key: "tasks", label: "Tasks", pageName: "ToDo", description: "Task deadlines & due dates" },
  { key: "subscriptions", label: "Subscriptions", pageName: "Subscription Manager", description: "Renewal dates & billing cycles" },
  { key: "business", label: "Business", pageName: "Business Hub", description: "Client meetings & project deadlines" },
  { key: "travel", label: "Travel", pageName: "Travel Hub", description: "Flights, hotels & trip itineraries" },
]

export const CALENDAR_SECTION_MAP: Record<CalendarSectionKey, CalendarSectionDef> = Object.fromEntries(
  CALENDAR_SECTIONS.map((s) => [s.key, s])
) as Record<CalendarSectionKey, CalendarSectionDef>

export function isValidCalendarSection(val?: string | null): val is CalendarSectionKey {
  if (!val) return false
  return val in CALENDAR_SECTION_MAP
}

const SECTION_MAPPING_KEY = "slh_calendar_section_mapping_v1"
const FULL_SETTINGS_KEY = "slh_calendar_full_settings_v1"
const SHARED_CACHE_KEY = "slh_calendar_events_cache_v1"
const CACHE_TTL_MS = 10 * 60 * 1000 // 10 minutes

export type SectionCalendarMapping = Partial<Record<CalendarSectionKey, string[]>>

export interface CalendarAppSettings {
  sectionMapping: SectionCalendarMapping
  selectedCalendarIds: string[]
  defaultNewEventCalendarId: string
  weekStartsOn: 0 | 1
  upcomingDays: 30 | 60 | 90
  defaultReminders: number[]
  /** Default OFF for all users: medications, doses, refills & pill box items never export to Google Calendar unless explicitly enabled. */
  includeMedicationReminders?: boolean
  /** Default OFF for all users: hide medications, doses & refills from the in-app Calendar page unless explicitly enabled. */
  showMedicationsOnCalendar?: boolean
  /** Admin-configurable Google Calendar setup guide mode, app name, and contact line. */
  googleGuideConfig?: GoogleCalendarGuideConfig
  /** Admin setting: default destination when creating events ("auto" | "always_local" | "always_google"). */
  defaultDestination?: AdminDefaultCalendarDestination
  /** Admin setting: allow users to create and use Local Calendar events (default ON). */
  allowLocalCalendar?: boolean
  /** Admin setting: allow users to connect and sync Google Tasks from To-Do (default ON). */
  allowGoogleTasks?: boolean
}

export const DEFAULT_CALENDAR_SETTINGS: CalendarAppSettings = {
  sectionMapping: {},
  selectedCalendarIds: [],
  defaultNewEventCalendarId: "primary",
  weekStartsOn: 0,
  upcomingDays: 60,
  defaultReminders: [30],
  includeMedicationReminders: false,
  showMedicationsOnCalendar: false,
  googleGuideConfig: DEFAULT_GCAL_GUIDE_CONFIG,
  defaultDestination: "auto",
  allowLocalCalendar: true,
  allowGoogleTasks: true,
}

export function loadSectionCalendarMapping(): SectionCalendarMapping {
  if (typeof window === "undefined") return {}
  try {
    const fullRaw = getActiveLocalItem(FULL_SETTINGS_KEY)
    if (fullRaw) {
      const parsed = JSON.parse(fullRaw)
      if (parsed?.sectionMapping && typeof parsed.sectionMapping === "object") {
        return parsed.sectionMapping
      }
    }
    const raw = getActiveLocalItem(SECTION_MAPPING_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

export function saveSectionCalendarMapping(mapping: SectionCalendarMapping): void {
  if (typeof window === "undefined") return
  try {
    setActiveLocalItem(SECTION_MAPPING_KEY, JSON.stringify(mapping))
  } catch {
    // ignore
  }
}

export function loadLocalCalendarSettings(): CalendarAppSettings {
  if (typeof window === "undefined") return { ...DEFAULT_CALENDAR_SETTINGS }
  try {
    const raw = getActiveLocalItem(FULL_SETTINGS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        ...DEFAULT_CALENDAR_SETTINGS,
        ...parsed,
        sectionMapping: parsed?.sectionMapping || loadSectionCalendarMapping(),
      }
    }
  } catch {
    // ignore
  }
  return {
    ...DEFAULT_CALENDAR_SETTINGS,
    sectionMapping: loadSectionCalendarMapping(),
  }
}

export function saveLocalCalendarSettings(settings: CalendarAppSettings): void {
  if (typeof window === "undefined") return
  try {
    setActiveLocalItem(FULL_SETTINGS_KEY, JSON.stringify(settings))
    setActiveLocalItem(SECTION_MAPPING_KEY, JSON.stringify(settings.sectionMapping || {}))
  } catch {
    // ignore
  }
}

// Per-session in-memory settings cache (loaded ONCE from app_settings)
let cachedRemoteSettings: { userId: string; settings: CalendarAppSettings } | null = null

export async function loadCalendarSettingsFromDb(userId?: string): Promise<CalendarAppSettings> {
  const local = loadLocalCalendarSettings()
  if (!userId) return local
  if (cachedRemoteSettings && cachedRemoteSettings.userId === userId) {
    return cachedRemoteSettings.settings
  }
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("calendar_settings")
      .eq("user_id", userId)
      .maybeSingle()

    if (!error && data?.calendar_settings && typeof data.calendar_settings === "object") {
      const merged: CalendarAppSettings = {
        ...DEFAULT_CALENDAR_SETTINGS,
        ...local,
        ...(data.calendar_settings as Partial<CalendarAppSettings>),
      }
      cachedRemoteSettings = { userId, settings: merged }
      saveLocalCalendarSettings(merged)
      return merged
    }
  } catch {
    // Table may not exist yet; fall back cleanly to localStorage
  }
  cachedRemoteSettings = { userId, settings: local }
  return local
}

export async function saveCalendarSettingsToDb(
  userId: string | undefined,
  settings: CalendarAppSettings
): Promise<void> {
  saveLocalCalendarSettings(settings)
  if (!userId) return
  cachedRemoteSettings = { userId, settings }
  try {
    await supabase.from("app_settings").upsert(
      {
        user_id: userId,
        calendar_settings: settings,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
  } catch {
    // Graceful fallback if migration not yet run
  }
}

export function isLikelyBusinessCalendar(cal: Pick<GoogleCalendarItem, "summary" | "primary">): boolean {
  if (cal.primary) return false
  return /\b(business|work|client|clients|company|office|corp|llc|enterprise)\b/i.test(cal.summary || "")
}

export function isHolidayOrSportsCalendar(cal: Pick<GoogleCalendarItem, "id" | "summary" | "primary">): boolean {
  if (cal.primary) return false
  const id = (cal.id || "").toLowerCase()
  const name = (cal.summary || "").toLowerCase()
  if (id.includes("#holiday@group.v.calendar.google.com") || id.includes("#sports@group.v.calendar.google.com")) {
    return true
  }
  return /\b(holidays?|nfl|nba|mlb|nhl|ncaa|mls|sports?|soccer|football|baseball|basketball|hockey|patriots|celtics|bruins|red sox)\b/i.test(
    name
  )
}

export function isWritableCalendar(cal: GoogleCalendarItem): boolean {
  if (cal.primary) return true
  const role = (cal.accessRole || "").toLowerCase()
  return role === "owner" || role === "writer"
}

/**
 * Resolves which Google Calendar IDs should be preselected for a section (or default view).
 * - Uses explicitly mapped calendars for a section if set.
 * - Otherwise defaults to Primary (or user's saved selection when no section is active).
 * - Holiday/sports calendars default OFF.
 * - Never includes business calendars in a section unless explicitly mapped.
 */
export function resolveCalendarsForSection(
  section: CalendarSectionKey | null,
  calendars: GoogleCalendarItem[],
  mapping: SectionCalendarMapping,
  savedSelectedIds?: string[]
): string[] {
  if (calendars.length === 0) return []
  const primary = calendars.find((c) => c.primary)
  const fallbackPrimary = primary
    ? [primary.id]
    : calendars
        .filter((c) => !isLikelyBusinessCalendar(c) && !isHolidayOrSportsCalendar(c))
        .slice(0, 1)
        .map((c) => c.id)

  if (!section) {
    if (Array.isArray(savedSelectedIds) && savedSelectedIds.length > 0) {
      const valid = savedSelectedIds.filter((id) => calendars.some((c) => c.id === id))
      if (valid.length > 0) return valid
    }
    return fallbackPrimary
  }

  const mapped = mapping[section]
  if (Array.isArray(mapped) && mapped.length > 0) {
    const validIds = mapped.filter((id) => calendars.some((c) => c.id === id))
    if (validIds.length > 0) return validIds
  }

  return fallbackPrimary
}

// ==============================================================================
// SHARED 10-MINUTE CALENDAR CACHE (shared across Calendar page & Dashboard)
// ==============================================================================

export interface SharedCalendarCache {
  userId?: string
  events: GoogleCalendarEventItem[]
  calendars: GoogleCalendarItem[]
  cachedAt: number
  rangeKey?: string
}

let memoryCalendarCache: SharedCalendarCache | null = null

export function getSharedCalendarCache(userId?: string | null): SharedCalendarCache | null {
  const effectiveUid = userId || getActiveStorageUserId()
  if (!effectiveUid) return null
  if (
    memoryCalendarCache &&
    memoryCalendarCache.userId === effectiveUid &&
    Date.now() - memoryCalendarCache.cachedAt < CACHE_TTL_MS
  ) {
    return memoryCalendarCache
  }
  if (typeof window === "undefined") return null
  try {
    const raw = getActiveSessionItem(SHARED_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (
      parsed &&
      parsed.userId === effectiveUid &&
      Array.isArray(parsed.events) &&
      Date.now() - (parsed.cachedAt || 0) < CACHE_TTL_MS
    ) {
      memoryCalendarCache = parsed
      return parsed
    }
  } catch {
    // ignore
  }
  return null
}

export function setSharedCalendarCache(cache: SharedCalendarCache): void {
  const effectiveUid = cache.userId || getActiveStorageUserId()
  if (!effectiveUid) return
  const tagged: SharedCalendarCache = { ...cache, userId: effectiveUid }
  memoryCalendarCache = tagged
  if (typeof window === "undefined") return
  try {
    setActiveSessionItem(SHARED_CACHE_KEY, JSON.stringify(tagged))
  } catch {
    // ignore
  }
}

export function clearSharedCalendarCache(): void {
  memoryCalendarCache = null
  cachedRemoteSettings = null
  cachedSlhAppointments = null
  if (typeof window === "undefined") return
  try {
    removeActiveSessionItem(SHARED_CACHE_KEY)
    sessionStorage.removeItem(SHARED_CACHE_KEY)
  } catch {
    // ignore
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("slh-user-changed", () => {
    clearSharedCalendarCache()
  })
}

// ==============================================================================
// REGISTERABLE CALENDAR SOURCE ADAPTERS + SLH APPOINTMENTS
// ==============================================================================

export interface SlhCalendarItem {
  id: string
  title: string
  date: string // ISO datetime or YYYY-MM-DD
  allDay?: boolean
  section: CalendarSectionKey
  subtitle?: string
  doctor?: string
  facility?: string
  location?: string
  notes?: string
  google_event_id?: string | null
  google_calendar_id?: string | null
  isAppointment?: boolean
  isTodo?: boolean
  todoItem?: any
  todoPriority?: string
  todoListName?: string
  isCorrespondence?: boolean
  isCorrespondenceFollowUp?: boolean
  correspondenceId?: string
  colorOverride?: string
  calendarNameOverride?: string
  rawRecord?: any
}

export type CalendarSourceAdapter = (records: any[]) => SlhCalendarItem[]

const registeredSources = new Map<string, CalendarSourceAdapter>()

export function registerCalendarSource(sourceId: string, adapter: CalendarSourceAdapter): void {
  registeredSources.set(sourceId, adapter)
}

export function getRegisteredCalendarSources(): Array<{ id: string; adapter: CalendarSourceAdapter }> {
  return Array.from(registeredSources.entries()).map(([id, adapter]) => ({ id, adapter }))
}

// One small cached query for SLH appointments when Calendar loads standalone without records
let cachedSlhAppointments: { userId: string; rows: any[] } | null = null

export function invalidateSlhAppointmentsCache(): void {
  cachedSlhAppointments = null
}

export async function fetchSlhAppointmentsLightweight(userId?: string): Promise<any[]> {
  if (!userId) return []
  if (cachedSlhAppointments && cachedSlhAppointments.userId === userId) {
    return cachedSlhAppointments.rows
  }
  try {
    // Reuse the shared deduplicated Health Hub store (properly quoted PostgREST filter,
    // loads Appointments + My Doctors + Medical Facilities in one cached query).
    const allHealth = await loadSharedHealthRecords(userId)
    if (Array.isArray(allHealth) && allHealth.length > 0) {
      cachedSlhAppointments = { userId, rows: allHealth }
      return allHealth
    }

    // Fallback direct query with properly quoted category names if shared store returned empty
    const { data, error } = await supabase
      .from("vault_items")
      .select("id, title, type, category, item_metadata")
      .eq("user_id", userId)
      .or('category.in.("Appointments","Health Records","Doctors","My Doctors","Medical Facilities"),type.in.(appointment,health-record,doctor,doctor-record,facility-record)')
      .limit(300)

    if (!error && Array.isArray(data)) {
      cachedSlhAppointments = { userId, rows: data }
      return data
    }
  } catch {
    // ignore
  }
  return []
}

export function extractSlhItemsForSection(
  records: any[],
  section: CalendarSectionKey | null,
  options?: { showMedicationsOnCalendar?: boolean }
): SlhCalendarItem[] {
  const out: SlhCalendarItem[] = []
  const seenIds = new Set<string>()

  const pushItem = (item: SlhCalendarItem) => {
    if (seenIds.has(item.id)) return
    if (section && item.section !== section) return
    seenIds.add(item.id)
    out.push(item)
  }

  for (const r of records || []) {
    const meta = r.item_metadata || {}
    const cat = String(r.category || "").toLowerCase()
    const type = String(r.type || "").toLowerCase()

    // Correspondence Log entries (contact date + optional open follow-up date; never synced to Google Calendar)
    if (isCorrespondenceRecord(r)) {
      const entry = extractCorrespondenceEntries([r])[0]
      if (!entry) continue
      if (entry.date) {
        const contactDate = entry.time ? `${entry.date}T${entry.time}` : entry.date
        pushItem({
          id: `corr-${entry.id}`,
          title: `${entry.method}: ${entry.subject || entry.providerName || "Contact"}`,
          date: contactDate,
          allDay: !entry.time,
          section: "health",
          subtitle: entry.providerName || "Correspondence",
          doctor: entry.providerType === "doctor" ? entry.providerName : "",
          facility: entry.providerType === "facility" ? entry.providerName : "",
          notes: entry.summary || entry.outcome || "",
          google_event_id: null,
          google_calendar_id: null,
          isAppointment: false,
          isCorrespondence: true,
          isCorrespondenceFollowUp: false,
          correspondenceId: entry.id,
          colorOverride: "#06b6d4",
          calendarNameOverride: "Correspondence",
          rawRecord: r,
        })
      }
      if (isEntryOpenFollowUp(entry) && entry.followUpDate) {
        pushItem({
          id: `corr-fu-${entry.id}`,
          title: `Follow-up: ${entry.subject || entry.providerName || "Contact"}`,
          date: entry.followUpDate,
          allDay: true,
          section: "health",
          subtitle: entry.providerName
            ? `${entry.providerName} (${entry.followUpOwedBy === "them" ? "Waiting on them" : "My follow-up"})`
            : "Follow-up",
          doctor: entry.providerType === "doctor" ? entry.providerName : "",
          facility: entry.providerType === "facility" ? entry.providerName : "",
          notes: entry.summary || entry.outcome || "",
          google_event_id: null,
          google_calendar_id: null,
          isAppointment: false,
          isCorrespondence: true,
          isCorrespondenceFollowUp: true,
          correspondenceId: entry.id,
          colorOverride: "#f59e0b",
          calendarNameOverride: "Correspondence Follow-Up",
          rawRecord: r,
        })
      }
      continue
    }

    let itemSection: CalendarSectionKey | null = null
    let dateStr: string | null = null
    let subtitle = ""
    let isAppointment = false

    if (
      meta.type === "Appointment" ||
      String(meta.type || "").toLowerCase() === "appointment" ||
      type === "appointment" ||
      cat === "appointments" ||
      meta.is_appointment ||
      ((cat === "health records" || meta.is_health_record) &&
        meta.date &&
        String(r.title || "").toLowerCase().includes("appointment"))
    ) {
      itemSection = "health"
      dateStr = meta.date || null
      subtitle = meta.doctor || "Appointment"
      isAppointment = true
    } else if (cat === "medications" || type === "medication") {
      if (!options?.showMedicationsOnCalendar) continue
      if (meta.is_archived || meta.archived || meta.is_preview) continue
      const medTitle = r.title || "Medication"
      const medDoctor = meta.prescribedBy || ""
      const medFacility = meta.facility_name || ""
      const medNotes = meta.notes || meta.rxInstructions || ""

      // 1. Logged taken doses (especially important for As-needed meds that have no reminders/nextDose)
      const takenLog = Array.isArray(meta.takenLog) ? meta.takenLog : []
      takenLog.forEach((entry: any, idx: number) => {
        const rawTs = typeof entry === "string" ? entry : entry?.timestamp
        if (!rawTs) return
        const s = String(rawTs).trim()
        const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s)
        if (!isDateOnly && isNaN(new Date(s).getTime())) return
        const entryDosage = String(entry?.dosage || meta.dosage || "").trim()
        pushItem({
          id: `med-taken-${r.id}-${idx}`,
          title: `Taken: ${medTitle}${entryDosage ? ` ${entryDosage}` : ""}`,
          date: s,
          allDay: isDateOnly,
          section: "health",
          subtitle: meta.frequency || "Medication dose",
          doctor: medDoctor,
          facility: medFacility,
          location: medFacility,
          notes: medNotes,
          google_event_id: null,
          google_calendar_id: null,
          isAppointment: false,
          colorOverride: "#10b981",
          calendarNameOverride: "Medications",
          rawRecord: r,
        })
      })

      // 2. Upcoming scheduled dose (if any)
      if (meta.nextDose) {
        const s = String(meta.nextDose).trim()
        const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s)
        if (isDateOnly || !isNaN(new Date(s).getTime())) {
          pushItem({
            id: r.id,
            title: medTitle,
            date: s,
            allDay: isDateOnly,
            section: "health",
            subtitle: [meta.dosage, meta.frequency].filter(Boolean).join(" • ") || "Medication",
            doctor: medDoctor,
            facility: medFacility,
            location: medFacility,
            notes: medNotes,
            google_event_id: null,
            google_calendar_id: null,
            isAppointment: false,
            colorOverride: "#a855f7",
            calendarNameOverride: "Medications",
            rawRecord: r,
          })
        }
      }

      // 3. Refill reminder date (if any)
      if (meta.refillDate) {
        const s = String(meta.refillDate).trim()
        const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s)
        if (isDateOnly || !isNaN(new Date(s).getTime())) {
          pushItem({
            id: meta.nextDose ? `med-refill-${r.id}` : r.id,
            title: `${medTitle} (Refill)`,
            date: s,
            allDay: true,
            section: "health",
            subtitle: "Med refill",
            doctor: medDoctor,
            facility: medFacility,
            location: medFacility,
            notes: medNotes,
            google_event_id: null,
            google_calendar_id: null,
            isAppointment: false,
            colorOverride: "#f59e0b",
            calendarNameOverride: "Medications",
            rawRecord: r,
          })
        }
      }
      continue
    } else if (cat === "vehicles" || type === "vehicle" || type === "maintenance" || type === "vehicle-doc") {
      itemSection = "vehicles"
      dateStr = meta.nextServiceDate || meta.expirationDate || meta.renewalDate || meta.date || null
      subtitle = meta.serviceType || "Vehicle"
    } else if (cat === "bills" || type === "bill" || meta.is_bill) {
      itemSection = "bills"
      dateStr = meta.dueDate || meta.nextDueDate || meta.date || null
      subtitle = meta.amount ? `$${meta.amount}` : "Bill"
    } else if (cat === "budget" || meta.is_budget) {
      itemSection = "budget"
      dateStr = meta.date || null
      subtitle = meta.amount ? `$${meta.amount}` : "Budget"
    } else if (cat === "goals" || type === "goal" || meta.is_goal) {
      itemSection = "goals"
      dateStr = meta.targetDate || meta.deadline || meta.date || null
      subtitle = "Goal"
    } else if (type === "architect-task" || cat === "tasks") {
      itemSection = "tasks"
      dateStr = meta.dueDate || meta.deadline || meta.date || null
      subtitle = meta.completed ? "Completed" : "Task"
    } else if (cat === "subscriptions" || type === "subscription") {
      itemSection = "subscriptions"
      dateStr = meta.nextBillingDate || meta.renewalDate || meta.billingDate || null
      subtitle = meta.cost ? `$${meta.cost}` : "Subscription"
    } else if (cat === "business" || type === "business" || type === "client") {
      itemSection = "business"
      dateStr = meta.deadline || meta.followUpDate || meta.date || null
      subtitle = "Business"
    } else if (cat === "travel" || type === "travel") {
      itemSection = "travel"
      dateStr = meta.startDate || meta.departureDate || meta.date || null
      subtitle = meta.destination || "Travel"
    } else if (cat === "fitness" || type === "workout") {
      itemSection = "fitness"
      dateStr = meta.date || null
      subtitle = "Fitness"
    }

    if (!itemSection || !dateStr) continue
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())
    if (!isDateOnly && isNaN(new Date(dateStr).getTime())) continue

    pushItem({
      id: r.id,
      title: r.title || "Untitled",
      date: String(dateStr).trim(),
      allDay: isDateOnly,
      section: itemSection,
      subtitle,
      doctor: meta.doctor || "",
      facility: meta.facility_name || "",
      location: meta.location || meta.facility_name || "",
      notes: meta.notes || r.notes || "",
      google_event_id: meta.google_event_id || meta.googleEventId || null,
      google_calendar_id: meta.google_calendar_id || meta.googleCalendarId || null,
      isAppointment,
      rawRecord: r,
    })
  }

  // Merge any dynamically registered adapters
  for (const { adapter } of getRegisteredCalendarSources()) {
    try {
      for (const item of adapter(records || [])) {
        pushItem(item)
      }
    } catch {
      // ignore adapter error
    }
  }

  return out.sort((a, b) => getSortTimestamp(a.date, !!a.allDay) - getSortTimestamp(b.date, !!b.allDay))
}

// ==============================================================================
// TIMEZONE-SAFE DATE & UNIFIED MERGED CALENDAR EVENT HELPERS
// ==============================================================================

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/**
 * All-day events strictly return YYYY-MM-DD with NO timezone shift.
 */
export function getDateKeyFromIso(raw?: string | null, isAllDay = false): string {
  if (!raw) return ""
  const s = String(raw).trim()
  if (isAllDay || /^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s.slice(0, 10)
  }
  const d = new Date(s)
  if (isNaN(d.getTime())) return s.slice(0, 10)
  return toLocalDateKey(d)
}

function parseLocalOrIsoDate(raw: string): Date {
  const s = raw.trim()
  const localMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (localMatch) {
    return new Date(
      Number(localMatch[1]),
      Number(localMatch[2]) - 1,
      Number(localMatch[3]),
      Number(localMatch[4]),
      Number(localMatch[5]),
      Number(localMatch[6] || 0),
      0
    )
  }
  return new Date(s)
}

export function getSortTimestamp(raw?: string | null, isAllDay = false): number {
  if (!raw) return 0
  const s = String(raw).trim()
  if (isAllDay || /^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split("-").map(Number)
    return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0).getTime()
  }
  const t = parseLocalOrIsoDate(s).getTime()
  return isNaN(t) ? 0 : t
}

export function formatShortTime(raw?: string | null, isAllDay = false): string {
  if (isAllDay || !raw || /^\d{4}-\d{2}-\d{2}$/.test(String(raw).trim())) return "All day"
  const d = parseLocalOrIsoDate(String(raw))
  if (isNaN(d.getTime())) return ""
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
}

export interface UnifiedCalendarEvent {
  uid: string
  title: string
  dateKey: string // YYYY-MM-DD (local or exact all-day)
  startRaw: string
  endRaw?: string
  startTs: number
  endTs: number
  allDay: boolean
  location?: string
  description?: string
  calendarName: string
  calendarColor: string
  source: "google" | "slh" | "linked" | "local"
  googleEvent?: GoogleCalendarEventItem
  slhItem?: SlhCalendarItem
  localEvent?: LocalCalendarEvent
  isAppointment: boolean
  timeDiffers: boolean
  hasConflict: boolean
}

/**
 * Merges Google Calendar events, SLH items, and Local Calendar events:
 * - Linked items (matching google_event_id) appear ONCE as source="linked".
 * - Local Calendar events appear as source="local" with a distinct color and "Local" badge.
 * - Detects time drift between Google and SLH (> 2 minutes difference).
 * - Flags overlapping timed events with hasConflict=true.
 */
export function mergeCalendarEvents(
  googleEvents: GoogleCalendarEventItem[],
  slhItems: SlhCalendarItem[],
  localEvents: LocalCalendarEvent[] = []
): UnifiedCalendarEvent[] {
  const slhByGoogleId = new Map<string, SlhCalendarItem>()
  for (const s of slhItems) {
    if (s.google_event_id) {
      slhByGoogleId.set(s.google_event_id, s)
    }
  }

  const unified: UnifiedCalendarEvent[] = []
  const consumedSlhIds = new Set<string>()

  for (const g of googleEvents) {
    const allDay = !g.start?.dateTime && !!g.start?.date
    const startRaw = g.start?.dateTime || g.start?.date || ""
    const endRaw = g.end?.dateTime || g.end?.date || ""
    const dateKey = getDateKeyFromIso(startRaw, allDay)
    const startTs = getSortTimestamp(startRaw, allDay)
    const endTs = endRaw ? getSortTimestamp(endRaw, allDay) : startTs + 60 * 60 * 1000

    const linkedSlh = slhByGoogleId.get(g.id)
    if (linkedSlh) {
      consumedSlhIds.add(linkedSlh.id)
      const slhTs = getSortTimestamp(linkedSlh.date, !!linkedSlh.allDay)
      const timeDiffers = !allDay && !linkedSlh.allDay && Math.abs(startTs - slhTs) > 2 * 60 * 1000

      unified.push({
        uid: `linked-${g.id}`,
        title: linkedSlh.title || g.summary,
        dateKey,
        startRaw,
        endRaw,
        startTs,
        endTs,
        allDay,
        location: linkedSlh.location || g.location,
        description: linkedSlh.notes || g.description,
        calendarName: g.calendarName || "Google Calendar",
        calendarColor: g.calendarColor || "#10b981",
        source: "linked",
        googleEvent: g,
        slhItem: linkedSlh,
        isAppointment: !!linkedSlh.isAppointment,
        timeDiffers,
        hasConflict: false,
      })
    } else {
      unified.push({
        uid: `g-${g.calendarId}-${g.id}`,
        title: g.summary || "(No Title)",
        dateKey,
        startRaw,
        endRaw,
        startTs,
        endTs,
        allDay,
        location: g.location,
        description: g.description,
        calendarName: g.calendarName || "Google Calendar",
        calendarColor: g.calendarColor || "#3b82f6",
        source: "google",
        googleEvent: g,
        isAppointment: false,
        timeDiffers: false,
        hasConflict: false,
      })
    }
  }

  // Remaining unlinked SLH items
  for (const s of slhItems) {
    if (consumedSlhIds.has(s.id)) continue
    const allDay = !!s.allDay
    const dateKey = getDateKeyFromIso(s.date, allDay)
    const startTs = getSortTimestamp(s.date, allDay)
    const endTs = startTs + 60 * 60 * 1000

    unified.push({
      uid: `slh-${s.id}`,
      title: s.title,
      dateKey,
      startRaw: s.date,
      startTs,
      endTs,
      allDay,
      location: s.location,
      description: s.notes,
      calendarName:
        s.calendarNameOverride ||
        (s.isAppointment ? "SLH Health" : `SLH ${CALENDAR_SECTION_MAP[s.section]?.label || s.section}`),
      calendarColor: s.colorOverride || (s.isAppointment ? "#10b981" : "#06b6d4"),
      source: "slh",
      slhItem: s,
      isAppointment: !!s.isAppointment,
      timeDiffers: false,
      hasConflict: false,
    })
  }

  // Local Calendar events (private per user, never connected to Google)
  for (const loc of localEvents || []) {
    if (!loc || !loc.id || !loc.start_at) continue
    const allDay = Boolean(loc.all_day)
    const startRaw = allDay ? String(loc.start_at).slice(0, 10) : String(loc.start_at)
    const endRaw = loc.end_at
      ? allDay
        ? String(loc.end_at).slice(0, 10)
        : String(loc.end_at)
      : undefined
    const dateKey = getDateKeyFromIso(startRaw, allDay)
    const startTs = getSortTimestamp(startRaw, allDay)
    const endTs = endRaw ? getSortTimestamp(endRaw, allDay) : startTs + 60 * 60 * 1000

    unified.push({
      uid: `local-${loc.id}`,
      title: loc.title || "(No Title)",
      dateKey,
      startRaw,
      endRaw,
      startTs,
      endTs,
      allDay,
      location: loc.location || undefined,
      description: loc.description || undefined,
      calendarName: LOCAL_CALENDAR_NAME,
      calendarColor: loc.color || LOCAL_CALENDAR_COLOR,
      source: "local",
      localEvent: loc,
      isAppointment: false,
      timeDiffers: false,
      hasConflict: false,
    })
  }

  // Sort: all-day first on same day, then by startTs
  unified.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey)
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1
    return a.startTs - b.startTs
  })

  // Detect overlapping REAL timed events on the same day (Google Calendar events & Health Appointments only;
  // never correspondence markers, follow-ups, or all-day events)
  const byDay = new Map<string, UnifiedCalendarEvent[]>()
  for (const ev of unified) {
    if (ev.allDay) continue
    if (ev.slhItem?.isCorrespondence) continue
    if (!ev.googleEvent && !ev.isAppointment) continue
    const arr = byDay.get(ev.dateKey) || []
    arr.push(ev)
    byDay.set(ev.dateKey, arr)
  }
  for (const dayList of byDay.values()) {
    for (let i = 0; i < dayList.length; i++) {
      for (let j = i + 1; j < dayList.length; j++) {
        if (dayList[i].startTs < dayList[j].endTs && dayList[j].startTs < dayList[i].endTs) {
          dayList[i].hasConflict = true
          dayList[j].hasConflict = true
        }
      }
    }
  }

  return unified
}
