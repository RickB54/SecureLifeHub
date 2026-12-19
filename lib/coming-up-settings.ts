// Pure TypeScript customizable "Coming up" settings, migration, and window resolver.
// Zero React/Supabase imports so unit tests run directly in Node.

export type ComingUpMode = "rolling" | "this_week" | "this_month"
export type ComingUpUnit = "days" | "weeks" | "months"
export type ComingUpMaxItems = 3 | 5 | 8 | 10 | "all"
export type ComingUpGroupBy = "none" | "day" | "type"
export type ComingUpSortBy = "soonest" | "type_then_date"

export interface ComingUpSources {
  appointments: boolean
  googleCalendar: boolean
  todos: boolean
  subscriptions: boolean
  vehicles: boolean
  home: boolean
  labFollowUps: boolean
  birthdaysOther: boolean
}

export interface ComingUpSettings {
  version: number
  mode: ComingUpMode
  amount: number
  unit: ComingUpUnit
  sources: ComingUpSources
  maxItems: ComingUpMaxItems
  groupBy: ComingUpGroupBy
  sortBy: ComingUpSortBy
  showRelativeDays: boolean
  density: "compact" | "detailed"
  includeToday: boolean
  includeAllDay: boolean
  autoExpandMinItems: number
  highlight48h: boolean
  pinAppointments: boolean
}

export const COMING_UP_SETTINGS_LS_KEY = "slh_coming_up_settings_v2"
export const COMING_UP_SETTINGS_EVENT = "slh-coming-up-settings-changed"
export const COMING_UP_MAX_DAYS = 365

export function getDefaultComingUpSettings(): ComingUpSettings {
  return {
    version: 2,
    mode: "rolling",
    amount: 14,
    unit: "days",
    sources: {
      appointments: true,
      googleCalendar: true,
      todos: true,
      subscriptions: true,
      vehicles: true,
      home: true,
      labFollowUps: true,
      birthdaysOther: true,
    },
    maxItems: 5,
    groupBy: "none",
    sortBy: "soonest",
    showRelativeDays: true,
    density: "compact",
    includeToday: false,
    includeAllDay: true,
    autoExpandMinItems: 3,
    highlight48h: true,
    pinAppointments: false,
  }
}

/**
 * Safely sanitizes stored settings and migrates legacy "this_week" / old window values
 * to the rolling 14-day default ONCE (when version < 2).
 */
export function sanitizeComingUpSettings(raw: unknown): ComingUpSettings {
  const def = getDefaultComingUpSettings()
  if (!raw || typeof raw !== "object") return def
  const r = raw as Record<string, any>
  const isLegacy = Number(r.version || 0) < 2

  let mode: ComingUpMode = def.mode
  let amount = def.amount
  let unit: ComingUpUnit = def.unit

  if (isLegacy) {
    // One-time migration: old "this_week" / "current_week" becomes rolling 14 days
    if (r.mode === "this_week" || r.window === "this_week" || r.window === "week") {
      mode = "rolling"
      amount = 14
      unit = "days"
    }
  } else {
    if (r.mode === "this_week" || r.mode === "this_month" || r.mode === "rolling") {
      mode = r.mode
    }
    if (typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount >= 1) {
      amount = Math.round(r.amount)
    }
    if (r.unit === "days" || r.unit === "weeks" || r.unit === "months") {
      unit = r.unit
    }
  }

  // Cap rolling range at 12 months (365 days)
  const rawDays = unit === "days" ? amount : unit === "weeks" ? amount * 7 : amount * 30
  if (rawDays > COMING_UP_MAX_DAYS) {
    amount = 12
    unit = "months"
  }

  const rs = r.sources && typeof r.sources === "object" ? r.sources : {}
  const maxItems: ComingUpMaxItems =
    r.maxItems === 3 || r.maxItems === 5 || r.maxItems === 8 || r.maxItems === 10 || r.maxItems === "all"
      ? r.maxItems
      : def.maxItems

  return {
    version: 2,
    mode,
    amount,
    unit,
    sources: {
      appointments: rs.appointments !== false,
      googleCalendar: rs.googleCalendar !== false,
      todos: rs.todos !== false,
      subscriptions: rs.subscriptions !== false,
      vehicles: rs.vehicles !== false,
      home: rs.home !== false,
      labFollowUps: rs.labFollowUps !== false,
      birthdaysOther: rs.birthdaysOther !== false,
    },
    maxItems,
    groupBy: r.groupBy === "day" || r.groupBy === "type" ? r.groupBy : "none",
    sortBy: r.sortBy === "type_then_date" ? "type_then_date" : "soonest",
    showRelativeDays: r.showRelativeDays !== false,
    density: r.density === "detailed" ? "detailed" : "compact",
    includeToday: Boolean(r.includeToday),
    includeAllDay: r.includeAllDay !== false,
    autoExpandMinItems:
      typeof r.autoExpandMinItems === "number" && r.autoExpandMinItems >= 0
        ? Math.min(10, Math.round(r.autoExpandMinItems))
        : def.autoExpandMinItems,
    highlight48h: r.highlight48h !== false,
    pinAppointments: Boolean(r.pinAppointments),
  }
}

export function loadComingUpSettings(): ComingUpSettings {
  if (typeof window === "undefined") return getDefaultComingUpSettings()
  try {
    const raw = localStorage.getItem(COMING_UP_SETTINGS_LS_KEY)
    if (!raw) return getDefaultComingUpSettings()
    return sanitizeComingUpSettings(JSON.parse(raw))
  } catch {
    return getDefaultComingUpSettings()
  }
}

export function saveComingUpSettings(next: ComingUpSettings): void {
  if (typeof window === "undefined") return
  try {
    const clean = sanitizeComingUpSettings(next)
    localStorage.setItem(COMING_UP_SETTINGS_LS_KEY, JSON.stringify(clean))
    window.dispatchEvent(new CustomEvent(COMING_UP_SETTINGS_EVENT, { detail: clean }))
  } catch {}
}

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export function formatLongPreviewDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number)
  if (!y || !m || !d) return ymd
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

export interface ResolvedComingUpWindow {
  startKey: string
  endKey: string
  windowDays: number
  label: string
  endDateFormatted: string
}

export function resolveComingUpWindow(
  settings: ComingUpSettings,
  now: Date = new Date(),
  overrideDays?: number
): ResolvedComingUpWindow {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startKey = toYmd(today)
  let end = new Date(today.getTime())
  let label = ""

  if (typeof overrideDays === "number" && overrideDays > 0) {
    const capped = Math.min(COMING_UP_MAX_DAYS, overrideDays)
    end.setDate(end.getDate() + capped)
    label = `next ${capped} days`
  } else if (settings.mode === "this_week") {
    const dayOfWeek = today.getDay() // 0 = Sun
    end.setDate(end.getDate() + (6 - dayOfWeek))
    label = "this week"
  } else if (settings.mode === "this_month") {
    end = new Date(today.getFullYear(), today.getMonth() + 1, 0)
    label = "this month"
  } else {
    const amt = Math.max(1, settings.amount)
    if (settings.unit === "days") {
      const capped = Math.min(COMING_UP_MAX_DAYS, amt)
      end.setDate(end.getDate() + capped)
      label = `next ${capped} day${capped === 1 ? "" : "s"}`
    } else if (settings.unit === "weeks") {
      const capped = Math.min(52, amt)
      end.setDate(end.getDate() + capped * 7)
      label = `next ${capped} week${capped === 1 ? "" : "s"}`
    } else {
      const capped = Math.min(12, amt)
      end.setMonth(end.getMonth() + capped)
      label = `next ${capped} month${capped === 1 ? "" : "s"}`
    }
  }

  const endKey = toYmd(end)
  const windowDays = Math.max(0, Math.round((end.getTime() - today.getTime()) / 86400000))
  return {
    startKey,
    endKey,
    windowDays,
    label,
    endDateFormatted: formatLongPreviewDate(endKey),
  }
}

export interface GenericComingUpItem {
  id: string
  dateKey: string
  isToday?: boolean
  isAllDay?: boolean
  sourceType?: keyof ComingUpSources
  title: string
  daysUntil: number
}

const EXPAND_LADDER_DAYS = [14, 30, 90, 180, 365]

export function filterComingUpWithAutoExpand<T extends GenericComingUpItem>(
  allItems: T[],
  settings: ComingUpSettings,
  now: Date = new Date()
): {
  window: ResolvedComingUpWindow
  inWindow: T[]
  nextBeyondWindow: T | null
  autoExpandedLabel: string | null
} {
  const baseWin = resolveComingUpWindow(settings, now)
  const eligible = allItems.filter((it) => {
    if (!it.dateKey) return false
    if (it.sourceType && settings.sources[it.sourceType] === false) return false
    if (!settings.includeToday && it.isToday) return false
    if (!settings.includeAllDay && it.isAllDay) return false
    return it.dateKey >= baseWin.startKey
  })

  const matchFor = (endKey: string) => eligible.filter((it) => it.dateKey <= endKey)

  let chosenWin = baseWin
  let inWindow = matchFor(baseWin.endKey)
  let autoExpandedLabel: string | null = null

  if (
    settings.autoExpandMinItems > 0 &&
    inWindow.length < settings.autoExpandMinItems &&
    settings.mode === "rolling"
  ) {
    for (const stepDays of EXPAND_LADDER_DAYS) {
      if (stepDays <= baseWin.windowDays) continue
      const candidateWin = resolveComingUpWindow(settings, now, stepDays)
      const candidateMatches = matchFor(candidateWin.endKey)
      if (candidateMatches.length > inWindow.length) {
        chosenWin = candidateWin
        inWindow = candidateMatches
        autoExpandedLabel = `Showing ${candidateWin.label}`
        if (inWindow.length >= settings.autoExpandMinItems) break
      }
    }
  }

  const beyond = eligible
    .filter((it) => it.dateKey > chosenWin.endKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))

  return {
    window: chosenWin,
    inWindow,
    nextBeyondWindow: beyond[0] || null,
    autoExpandedLabel,
  }
}

export const COMING_UP_PRESETS: Array<{ label: string; mode: ComingUpMode; amount: number; unit: ComingUpUnit }> = [
  { label: "3 days", mode: "rolling", amount: 3, unit: "days" },
  { label: "7 days", mode: "rolling", amount: 7, unit: "days" },
  { label: "2 weeks", mode: "rolling", amount: 14, unit: "days" },
  { label: "1 month", mode: "rolling", amount: 1, unit: "months" },
  { label: "3 months", mode: "rolling", amount: 3, unit: "months" },
  { label: "6 months", mode: "rolling", amount: 6, unit: "months" },
  { label: "This week", mode: "this_week", amount: 7, unit: "days" },
  { label: "This month", mode: "this_month", amount: 30, unit: "days" },
]
