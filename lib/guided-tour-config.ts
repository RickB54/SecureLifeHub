import {
  CORE_TILE_IDS,
  DASHBOARD_TILE_LABELS,
  QUICK_TOOL_TILE_IDS,
} from "@/lib/dashboard-settings"
import { getModuleDescription } from "@/lib/module-descriptions"

export interface TourStep {
  title: string
  body: string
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
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(GUIDED_TOUR_OPEN_EVENT, { detail: { mode, appId } }))
}

export const FEATURED_TOUR_APPS: TourAppDef[] = [
  {
    id: "type-health-records",
    label: "Health Hub",
    shortLabel: "Health",
    steps: [
      { title: "Health Hub top bar", body: "Use the top bar to switch between Overview, Meds, Visit Records, and Health Tools." },
      { title: "Meds & Pill Box", body: "Open the Meds tab to manage prescriptions and launch the weekly Pill Box view." },
      { title: "Appointments & Notes", body: "Use Visit Records to jump straight to Appointments, Doctor Visit Hub, or My Notes." },
      { title: "Vitals & Lab Results", body: "Switch to the Vitals or Lab Results tabs whenever you want to log or review readings." },
      { title: "Back & Help buttons", body: "Tap the top Back arrow to return to the Dashboard, or the ? icon for page help." },
    ],
  },
  {
    id: "passwords",
    label: "Vault",
    shortLabel: "Vault",
    steps: [
      { title: "Folders & categories", body: "Use the left list or category filter to narrow down your saved logins and items." },
      { title: "Search bar", body: "Type in the top search bar to jump to any account by name or website." },
      { title: "Add button", body: "Tap the + Add button in the header whenever you want to store a new login or note." },
      { title: "Reveal & copy icons", body: "Use the eye icon to reveal sensitive fields and the copy icon for quick pasting." },
      { title: "Lock & Security Audit", body: "Use the Lock button in the header when stepping away, or open Security Audit to check strength." },
    ],
  },
  {
    id: "type-budget",
    label: "Budget Manager",
    shortLabel: "Budget Manager",
    steps: [
      { title: "Budget tabs", body: "Use the tabs across the top to move between Overview, Transactions, and Categories." },
      { title: "Month selector", body: "Switch months with the arrows at the top to navigate between current and past budgets." },
      { title: "Add transaction button", body: "Tap + Add to open the entry form whenever you want to record income or expenses." },
      { title: "Filters & Back", body: "Use the category and search filters to find items, or tap Back to return to the Dashboard." },
    ],
  },
  {
    id: "todo",
    label: "To-Do",
    shortLabel: "To-Do",
    steps: [
      { title: "Quick-add bar", body: "Use the input at the top to add a new task quickly without opening a separate screen." },
      { title: "Status & filter tabs", body: "Switch between open, completed, and priority filters right under the header." },
      { title: "Task actions", body: "Tap a task row to edit details, set a due date, or check it off as done." },
      { title: "Back to Dashboard", body: "Use the header Back arrow or the left-edge menu tab to switch to another app." },
    ],
  },
  {
    id: "calendar",
    label: "Calendar",
    shortLabel: "Calendar",
    steps: [
      { title: "View switcher", body: "Switch between Month, Week, Year, and Upcoming using the buttons above the grid." },
      { title: "Date navigation", body: "Use Today and the left/right arrows to jump between dates quickly." },
      { title: "Filters & search", body: "Use the search box and Filters button to show only the calendars or categories you want." },
      { title: "Add Event & Refresh", body: "Tap + Add Event to open the event form, or Refresh to update your schedule." },
      { title: "Settings & Print", body: "Use the Settings button to adjust calendar options, or Print / PDF to export a view." },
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
  if (custom) return { title: custom.label, steps: custom.steps }

  const label = DASHBOARD_TILE_LABELS[appId as keyof typeof DASHBOARD_TILE_LABELS] || appId
  const desc = getModuleDescription(appId)
  return {
    title: label,
    steps: [
      { title: `Welcome to ${label}`, body: desc || `This is the ${label} section of Secure Life Hub.` },
      { title: "Header & navigation", body: `Use the top toolbar and tabs inside ${label} to switch views and search your items.` },
      { title: "Getting back", body: "Tap the Back arrow in the header or pull open the blue left-edge menu tab to return to the Dashboard." },
    ],
  }
}

export function getDashboardTourSteps(): TourStep[] {
  const coreAndQuickIds = Array.from(new Set([...CORE_TILE_IDS, ...QUICK_TOOL_TILE_IDS]))
  const appSteps: TourStep[] = coreAndQuickIds.map((id) => {
    const label = DASHBOARD_TILE_LABELS[id] || id
    const desc = getModuleDescription(id) || `Opens ${label}.`
    return {
      title: label,
      body: desc,
    }
  })

  return [
    {
      title: "Welcome to Secure Life Hub",
      body: "This quick tour shows how to get around your Dashboard in under a minute.",
    },
    {
      title: "Favorites bar",
      body: "Your pinned Favorites icons stay at the top so you can jump straight to your most-used pages.",
    },
    {
      title: "Slide-out menu",
      body: "Tap the blue tab on the left edge (or swipe from the left on phone) to open the full app menu.",
    },
    {
      title: "Core Apps",
      body: "Core Apps holds your main daily hubs, each with a quick Menu dropdown and an Open Hub button.",
    },
    {
      title: "Quick Tools",
      body: "Quick Tools sits below Core Apps with everyday companion utilities you can reorder in Settings.",
    },
    ...appSteps,
  ]
}
