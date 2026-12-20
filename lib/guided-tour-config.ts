import {
  CORE_TILE_IDS,
  DASHBOARD_TILE_LABELS,
  QUICK_TOOL_TILE_IDS,
} from "@/lib/dashboard-settings"
import { getModuleDescription } from "@/lib/module-descriptions"
import { supabase } from "@/lib/supabase"

export interface TourStep {
  title: string
  body: string
  /** Optional CSS selector for spotlight highlighting on Dashboard tour. */
  selector?: string
  /** Optional fallback selector if primary isn't mounted. */
  fallbackSelector?: string
  /** When true, tooltip tells the user "Tap this" and advances when they click the element. */
  tapToAdvance?: boolean
}

export interface TourAppDef {
  id: string
  label: string
  shortLabel: string
  steps: TourStep[]
}

export const GUIDED_TOUR_OPEN_EVENT = "slh-guided-tour-open"

const TOUR_DONE_PREFIX = "slh_guided_tour_done_v1_"
const TOUR_ENABLED_PREFIX = "slh_guided_tour_first_signin_v1_"
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

export function isTourCompleted(userId?: string | null): boolean {
  if (!userId || typeof window === "undefined") return true
  try {
    return localStorage.getItem(TOUR_DONE_PREFIX + userId) === "1"
  } catch {
    return true
  }
}

export function markTourCompleted(userId?: string | null): void {
  if (!userId || typeof window === "undefined") return
  try {
    localStorage.setItem(TOUR_DONE_PREFIX + userId, "1")
  } catch {}
}

/**
 * Saves tour_seen ONCE: localStorage immediately + single auth metadata write (never on every load).
 */
export function markTourSeenOnce(userId?: string | null, remoteAlreadySeen = false): void {
  try {
    if (!userId) return
    markTourCompleted(userId)
    if (!remoteAlreadySeen) {
      Promise.resolve()
        .then(() => supabase.auth.updateUser({ data: { tour_seen: true } }))
        .catch(() => {})
    }
  } catch {}
}

export function isBrandNewAccount(createdAtIso?: string | null, nowMs: number = Date.now()): boolean {
  try {
    if (!createdAtIso) return false
    const createdMs = Date.parse(createdAtIso)
    if (!Number.isFinite(createdMs)) return false
    return nowMs - createdMs <= SEVEN_DAYS_MS
  } catch {
    return false
  }
}

export function isShowTourOnFirstSignIn(userId?: string | null): boolean {
  if (!userId || typeof window === "undefined") return true
  try {
    const val = localStorage.getItem(TOUR_ENABLED_PREFIX + userId)
    return val === null ? true : val === "1"
  } catch {
    return true
  }
}

export function setShowTourOnFirstSignIn(userId: string | null | undefined, enabled: boolean): void {
  if (!userId || typeof window === "undefined") return
  try {
    localStorage.setItem(TOUR_ENABLED_PREFIX + userId, enabled ? "1" : "0")
  } catch {}
}

export function triggerGuidedTour(mode: "dashboard" | "app", appId?: string): void {
  try {
    if (typeof window === "undefined") return
    window.dispatchEvent(new CustomEvent(GUIDED_TOUR_OPEN_EVENT, { detail: { mode, appId } }))
  } catch {}
}

/** 5 preinstalled app walkthroughs, capped at 4 steps each. */
export const FEATURED_TOUR_APPS: TourAppDef[] = [
  {
    id: "type-health-records",
    label: "Health Hub",
    shortLabel: "Health",
    steps: [
      { title: "Health Hub top bar", body: "Use the top bar to switch between Overview, Meds, Visit Records, and Health Tools." },
      { title: "Meds & Pill Box", body: "Open Meds to manage prescriptions and launch the weekly Pill Box view." },
      { title: "Visit Records & Vitals", body: "Jump straight to Appointments, My Notes, Vitals, or Lab Results from the tabs." },
      { title: "Back & Help", body: "Tap the Back arrow to return to the Dashboard, or ? for page help." },
    ],
  },
  {
    id: "passwords",
    label: "Vault",
    shortLabel: "Vault",
    steps: [
      { title: "Folders & search", body: "Use the folders list and top search bar to locate any saved item quickly." },
      { title: "Add button", body: "Tap + Add in the header whenever you want to store a new login or note." },
      { title: "Reveal & copy", body: "Use the eye icon to reveal fields and the copy icon for quick pasting." },
      { title: "Lock & audit", body: "Use Lock when stepping away, or open Security Audit to check strength." },
    ],
  },
  {
    id: "type-budget",
    label: "Budget Manager",
    shortLabel: "Budget Manager",
    steps: [
      { title: "Budget tabs", body: "Use the tabs across the top to move between Overview, Transactions, and Categories." },
      { title: "Month selector", body: "Use the top arrows to switch between current and past months." },
      { title: "Add transaction", body: "Tap + Add to open the entry form for income or expenses." },
      { title: "Filters & Back", body: "Use the filters to narrow items, or tap Back to return to the Dashboard." },
    ],
  },
  {
    id: "todo",
    label: "To-Do",
    shortLabel: "To-Do",
    steps: [
      { title: "Quick-add bar", body: "Use the top input to add a new task without opening a separate screen." },
      { title: "Status & filters", body: "Switch between open, completed, and priority filters under the header." },
      { title: "Task actions", body: "Tap a task row to edit details, set a due date, or check it off." },
      { title: "Back to Dashboard", body: "Use the Back arrow or left-edge menu tab to switch to another app." },
    ],
  },
  {
    id: "calendar",
    label: "Calendar",
    shortLabel: "Calendar",
    steps: [
      { title: "View switcher", body: "Switch between Month, Week, Year, and Upcoming above the grid." },
      { title: "Date navigation", body: "Use Today and the arrows to jump between dates quickly." },
      { title: "Filters & search", body: "Use search and Filters to show only the calendars or categories you want." },
      { title: "Add Event & Refresh", body: "Tap + Add Event to schedule something, or Refresh to update." },
    ],
  },
]

export function getAllTourAppOptions(): Array<{ id: string; label: string }> {
  const seen = new Set<string>()
  const out: Array<{ id: string; label: string }> = []
  for (const id of [...CORE_TILE_IDS, ...QUICK_TOOL_TILE_IDS]) {
    if (seen.has(id)) continue
    seen.add(id)
    out.push({ id, label: DASHBOARD_TILE_LABELS[id] || id })
  }
  return out.sort((a, b) => a.label.localeCompare(b.label))
}

export function getAppTourSteps(appId: string): { title: string; steps: TourStep[] } {
  const custom = FEATURED_TOUR_APPS.find((a) => a.id === appId)
  if (custom) return { title: custom.label, steps: custom.steps.slice(0, 4) }

  const label = DASHBOARD_TILE_LABELS[appId as keyof typeof DASHBOARD_TILE_LABELS] || appId
  const desc = getModuleDescription(appId)
  return {
    title: label,
    steps: [
      { title: `Welcome to ${label}`, body: desc || `This is the ${label} section of Secure Life Hub.` },
      { title: "Header & navigation", body: `Use the top toolbar and tabs inside ${label} to switch views and search.` },
      { title: "Getting back", body: "Tap Back or the blue left-edge menu tab to return to the Dashboard." },
    ],
  }
}

/** 6-step interactive spotlight Dashboard tour (real elements, no per-app cards). */
export function getDashboardTourSteps(): TourStep[] {
  return [
    {
      title: "Favorites bar",
      body: "Your pinned icons stay here at the top so you can jump straight to your most-used pages.",
      selector: '[data-favorites-scroll="true"]',
    },
    {
      title: "Slide-out menu",
      body: "Tap this blue tab on the left edge to open the full menu.",
      selector: '[aria-label="Open side panel"]',
      tapToAdvance: true,
    },
    {
      title: "Core Apps",
      body: "Your main daily hubs live here, each with a Menu dropdown and Open Hub button.",
      selector: '[data-tour-section="core-apps"]',
    },
    {
      title: "Quick Tools",
      body: "Everyday companion utilities sit below Core Apps and can be reordered anytime.",
      selector: '[data-tour-section="quick-tools"]',
    },
    {
      title: "Open Hub",
      body: "Tap Open Hub on any card to jump straight into that app.",
      selector: '[data-tour-open-hub="true"]',
    },
    {
      title: "Settings & Help",
      body: "Use Settings to customize your dashboard, or ? anytime for help.",
      selector: '[aria-label="Dashboard Settings"]',
      fallbackSelector: '[aria-label="Help"]',
    },
  ]
}
