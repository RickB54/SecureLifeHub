"use client"

import { HEALTH_LABELS } from "./health-labels"

export const HEALTH_RETURN_TO_KEY = "slh_health_return_to_v1"

export const HEALTH_STANDALONE_PAGE_IDS = new Set<string>([
  "type-health-records",
  "type-health-issues",
  "type-condition-explorer",
  "type-lab-results",
  "type-medical-snapshot",
  "type-vitals",
  "type-medications",
  "type-pillbox",
  "type-health-ai",
  "type-doctors",
  "type-health-diary",
  "type-energy-mood",
  "type-health-portals",
  "type-health-insurance",
  "type-medical",
  "doctor-visit-hub",
  "type-doctor-visit-hub",
])

export function isHealthAppPage(page: string): boolean {
  if (!page) return false
  return HEALTH_STANDALONE_PAGE_IDS.has(page) || page.startsWith("type-visit-hub-")
}

export interface HealthRouteEntry {
  id: string
  label: string
  categoryId: "today" | "my-health" | "meds" | "care-team" | "visit-records" | "visit-hub" | "tools"
  href: string
  tabId?: string
  standalonePageId?: string
  visitSection?: string
  isVisitHub?: boolean
  isSettings?: boolean
  keywords: string[]
}

/**
 * Single canonical route map for all Health App pages (used by Global Menu, Health Slide-Out Menu,
 * Health Hub Nav, Search pages, Quick Links, and Health Hub Settings).
 */
export const HEALTH_ROUTE_MAP: HealthRouteEntry[] = [
  // Today
  { id: "dashboard", label: "Overview", categoryId: "today", href: "/?page=type-health-records&tab=dashboard", tabId: "dashboard", keywords: ["home", "overview", "dashboard", "today"] },
  { id: "checkin", label: "Check-in", categoryId: "today", href: "/?page=type-health-records&tab=checkin", tabId: "checkin", keywords: ["check-in", "checkin", "daily"] },

  // My Health
  { id: "issues", label: "Health Issues", categoryId: "my-health", href: "/?page=type-health-records&tab=issues", tabId: "issues", keywords: ["issues", "symptoms", "workup", "cases"] },
  { id: "conditions", label: "Conditions", categoryId: "my-health", href: "/?page=type-health-records&tab=conditions", tabId: "conditions", keywords: ["conditions", "explorer", "diagnosis"] },
  { id: "records", label: "Medical History", categoryId: "my-health", href: "/?page=type-health-records&tab=records", tabId: "records", keywords: ["history", "records", "documents"] },
  { id: "vitals", label: "Vitals", categoryId: "my-health", href: "/?page=type-health-records&tab=vitals", tabId: "vitals", keywords: ["vitals", "bp", "blood pressure", "weight", "glucose"] },
  { id: "labs", label: "Lab Results", categoryId: "my-health", href: "/?page=type-health-records&tab=labs", tabId: "labs", keywords: ["labs", "bloodwork", "tests"] },
  { id: "calendar", label: "Timeline", categoryId: "my-health", href: "/?page=type-health-records&tab=calendar", tabId: "calendar", keywords: ["timeline", "history"] },
  { id: "health-diary", label: "Health Diary", categoryId: "my-health", href: "/?page=type-health-diary", standalonePageId: "type-health-diary", keywords: ["diary", "journal", "symptoms"] },
  { id: "energy-mood", label: "Energy & Mood", categoryId: "my-health", href: "/?page=type-energy-mood", standalonePageId: "type-energy-mood", keywords: ["energy", "mood", "fatigue"] },

  // Meds
  { id: "meds", label: "Meds", categoryId: "meds", href: "/?page=type-health-records&tab=meds", tabId: "meds", keywords: ["meds", "medications", "rx", "prescriptions", "refills"] },
  { id: "pillbox", label: HEALTH_LABELS.PILL_BOX, categoryId: "meds", href: "/?page=type-health-records&tab=pillbox", tabId: "pillbox", standalonePageId: "type-pillbox", keywords: ["pill box", "pillbox", "weekly", "organizer", "fill guide", "meds", "morning", "night"] },

  // Care Team
  { id: "doctors", label: "My Doctors", categoryId: "care-team", href: "/?page=type-health-records&tab=doctors", tabId: "doctors", keywords: ["doctors", "providers", "facilities", "specialists"] },
  { id: "appointments", label: "Appointments", categoryId: "care-team", href: "/?page=type-health-records&tab=appointments", tabId: "appointments", keywords: ["appointments", "visits", "schedule"] },
  { id: "correspondence", label: HEALTH_LABELS.CORRESPONDENCE, categoryId: "care-team", href: "/?page=type-health-records&tab=correspondence", tabId: "correspondence", keywords: ["correspondence", "calls", "follow-ups", "master log", "messages", "letters"] },
  { id: "referrals", label: "Referrals", categoryId: "care-team", href: "/?page=type-health-records&tab=referrals", tabId: "referrals", keywords: ["referrals", "specialists"] },
  { id: "letters", label: HEALTH_LABELS.LETTERS_FROM_DOCTORS, categoryId: "care-team", href: "/?page=type-health-records&tab=letters", tabId: "letters", keywords: ["letters", "letters from doctors", "mail", "records received"] },
  { id: "health-portals", label: "Health Portals", categoryId: "care-team", href: "/?page=type-health-portals", standalonePageId: "type-health-portals", keywords: ["portals", "mychart", "login"] },
  { id: "health-insurance", label: "Health Insurance", categoryId: "care-team", href: "/?page=type-medical", standalonePageId: "type-medical", keywords: ["insurance", "policy", "coverage"] },

  // Visit Records (standalone pages backed by the same Visit Hub data)
  { id: "notes", label: HEALTH_LABELS.MY_NOTES, categoryId: "visit-records", href: "/?page=type-health-records&tab=notes", tabId: "notes", keywords: ["notes", "my notes", "health notes", "visit notes", "letter to a doctor"] },
  { id: "questions", label: "Questions", categoryId: "visit-records", href: "/?page=type-health-records&tab=questions", tabId: "questions", keywords: ["questions", "ask doctor"] },
  { id: "summary", label: "Visit Summary", categoryId: "visit-records", href: "/?page=type-health-records&tab=summary", tabId: "summary", keywords: ["summary", "after visit"] },

  // Doctor Visit Hub
  { id: "visit-mode", label: "Visit Mode", categoryId: "visit-hub", href: "/doctor-visit-hub?view=visit_mode", isVisitHub: true, keywords: ["visit mode", "at the doctor", "before", "during", "after"] },
  { id: "classic-visit-hub", label: "Classic Visit Hub", categoryId: "visit-hub", href: "/doctor-visit-hub?view=classic", isVisitHub: true, keywords: ["classic", "doctor visit hub"] },
  { id: "snapshot", label: "Medical Snapshot", categoryId: "visit-hub", href: "/?page=type-health-records&tab=snapshot", tabId: "snapshot", keywords: ["snapshot", "profile", "emergency"] },

  // Tools
  { id: "ai", label: "Dr. AI", categoryId: "tools", href: "/?page=type-health-records&tab=ai", tabId: "ai", keywords: ["dr ai", "ai", "assistant"] },
  { id: "archived", label: "Archived Items", categoryId: "tools", href: "/?page=type-health-records&tab=archived", tabId: "archived", keywords: ["archived", "archive", "hidden", "declutter", "restore"] },
  { id: "health-calendar", label: "Calendar", categoryId: "tools", href: "/calendar?section=health&from=Health%20Hub", keywords: ["calendar", "google calendar", "schedule"] },
  { id: "health-settings", label: "Health Hub Settings", categoryId: "tools", href: "#settings", isSettings: true, keywords: ["settings", "display", "customize", "preferences"] },
]

export const HEALTH_MENU_CATEGORY_DEFS = [
  { id: "today", label: "Today" },
  { id: "my-health", label: "My Health" },
  { id: "meds", label: "Meds" },
  { id: "care-team", label: "Care Team" },
  { id: "visit-records", label: "Visit Records" },
  { id: "visit-hub", label: "Doctor Visit Hub", isGreen: true },
  { id: "tools", label: "Tools" },
] as const

export function getHealthPageLabel(activeId: string): string {
  const match = HEALTH_ROUTE_MAP.find(
    (r) => r.id === activeId || r.tabId === activeId || r.standalonePageId === activeId || r.visitSection === activeId
  )
  return match?.label || "Health Hub"
}

export function rememberSlhReturnPage(fromPage?: string | null) {
  if (typeof window === "undefined") return
  if (!fromPage || isHealthAppPage(fromPage)) return
  try {
    sessionStorage.setItem(HEALTH_RETURN_TO_KEY, fromPage)
  } catch {}
}

export function getSlhReturnUrl(): string {
  if (typeof window === "undefined") return "/?page=dashboard"
  try {
    const saved = sessionStorage.getItem(HEALTH_RETURN_TO_KEY)
    if (saved && !isHealthAppPage(saved)) {
      return `/?page=${encodeURIComponent(saved)}`
    }
  } catch {}
  return "/?page=dashboard"
}
