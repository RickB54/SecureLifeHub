"use client"

import type { GoogleCalendarEventItem, GoogleCalendarItem } from "./google-calendar"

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
  { key: "tasks", label: "Tasks", pageName: "Task Architect", description: "Task deadlines & focus blocks" },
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
const SHARED_CACHE_KEY = "slh_calendar_events_cache_v1"

export type SectionCalendarMapping = Partial<Record<CalendarSectionKey, string[]>>

export function loadSectionCalendarMapping(): SectionCalendarMapping {
  if (typeof window === "undefined") return {}
  try {
    const raw = localStorage.getItem(SECTION_MAPPING_KEY)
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
    localStorage.setItem(SECTION_MAPPING_KEY, JSON.stringify(mapping))
  } catch {
    // ignore storage errors
  }
}

export function isLikelyBusinessCalendar(cal: Pick<GoogleCalendarItem, "summary" | "primary">): boolean {
  if (cal.primary) return false
  return /\b(business|work|client|clients|company|office|corp|llc|enterprise)\b/i.test(cal.summary || "")
}

/**
 * Resolves which Google Calendar IDs should be preselected for a section.
 * - Uses explicitly mapped calendars if set.
 * - Otherwise defaults to Primary calendar.
 * - Never includes business calendars unless explicitly mapped to that section.
 */
export function resolveCalendarsForSection(
  section: CalendarSectionKey | null,
  calendars: GoogleCalendarItem[],
  mapping: SectionCalendarMapping
): string[] {
  if (calendars.length === 0) return []
  const primary = calendars.find((c) => c.primary)
  const fallbackId = primary ? [primary.id] : calendars.filter((c) => !isLikelyBusinessCalendar(c)).slice(0, 1).map((c) => c.id)

  if (!section) {
    return fallbackId
  }

  const mapped = mapping[section]
  if (Array.isArray(mapped) && mapped.length > 0) {
    const validIds = mapped.filter((id) => calendars.some((c) => c.id === id))
    if (validIds.length > 0) return validIds
  }

  // Without a mapping, use Primary (never include unmapped business calendars)
  return fallbackId
}

export interface SharedCalendarCache {
  events: GoogleCalendarEventItem[]
  calendars: GoogleCalendarItem[]
  cachedAt: number
}

let memoryCalendarCache: SharedCalendarCache | null = null

export function getSharedCalendarCache(): SharedCalendarCache | null {
  if (memoryCalendarCache) return memoryCalendarCache
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(SHARED_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && Array.isArray(parsed.events)) {
      memoryCalendarCache = parsed
      return parsed
    }
  } catch {
    // ignore
  }
  return null
}

export function setSharedCalendarCache(cache: SharedCalendarCache): void {
  memoryCalendarCache = cache
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(SHARED_CACHE_KEY, JSON.stringify(cache))
  } catch {
    // ignore
  }
}

export function clearSharedCalendarCache(): void {
  memoryCalendarCache = null
  if (typeof window === "undefined") return
  try {
    sessionStorage.removeItem(SHARED_CACHE_KEY)
  } catch {
    // ignore
  }
}

/**
 * Extracts lightweight SLH dated items for a given section (or all sections)
 * from already-loaded records (ZERO extra Supabase queries).
 */
export interface SlhCalendarItem {
  id: string
  title: string
  date: string
  section: CalendarSectionKey
  subtitle?: string
}

export function extractSlhItemsForSection(records: any[], section: CalendarSectionKey | null): SlhCalendarItem[] {
  const out: SlhCalendarItem[] = []
  for (const r of records || []) {
    const meta = r.item_metadata || {}
    const cat = String(r.category || "").toLowerCase()
    const type = String(r.type || "").toLowerCase()

    let itemSection: CalendarSectionKey | null = null
    let dateStr: string | null = null
    let subtitle = ""

    if (meta.type === "Appointment" || type === "appointment" || cat === "appointments") {
      itemSection = "health"
      dateStr = meta.date || null
      subtitle = meta.doctor || "Appointment"
    } else if (cat === "medications" || type === "medication") {
      itemSection = "health"
      dateStr = meta.refillDate || meta.nextDose || null
      subtitle = meta.refillDate ? "Med refill" : "Medication"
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
    if (section && itemSection !== section) continue

    const parsed = new Date(dateStr)
    if (isNaN(parsed.getTime())) continue

    out.push({
      id: r.id,
      title: r.title || "Untitled",
      date: dateStr,
      section: itemSection,
      subtitle,
    })
  }

  return out.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
}
