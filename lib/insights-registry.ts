// Pure TypeScript Insights Registry covering ALL SecureLifeHub apps & cross-app metrics.
// Zero React/Supabase imports so unit tests run directly in Node.
// Secret values (passwords, card numbers, Wi-Fi codes, vault contents) are NEVER exposed.

export type InsightMetricType = "number" | "series" | "breakdown" | "list" | "status"
export type InsightPrivacyClass = "public" | "health" | "finance" | "secret"
export type InsightAppPrivacyPref = "values" | "counts" | "hidden"
export type InsightPalette = "default" | "colorblind" | "mono"

export interface InsightsRegistryMetric {
  id: string
  label: string
  type: InsightMetricType
  rangeSupport?: boolean
}

export interface InsightsRegistryApp {
  id: string
  name: string
  icon: string
  openHref: string
  privacyClass: InsightPrivacyClass
  adminOnly?: boolean
  metrics: InsightsRegistryMetric[]
}

export interface InsightSnapshot {
  appId: string
  asOf: string // ISO timestamp
  metrics: Record<string, { value?: number | string; series?: Array<{ name: string; value: number }>; rows?: Array<{ label: string; value: string; tone?: "ok" | "warn" | "danger" }> }>
}

export interface InsightsLayoutPreset {
  id: string
  name: string
  widgets: Array<{
    id: string
    title: string
    appId: string
    metricId: string
    style: "number" | "progress" | "list" | "table" | "bar" | "line" | "donut" | "badges" | "sparkline"
    range: "7d" | "30d" | "3m" | "1y" | "all"
    size: "small" | "wide" | "tall"
  }>
}

export interface InsightsGlobalPrefs {
  enabledByApp: Record<string, boolean>
  privacyByApp: Record<string, InsightAppPrivacyPref>
  defaultRange: "7d" | "30d" | "3m" | "1y" | "all"
  palette: InsightPalette
  animations: boolean
  density: "comfortable" | "compact"
  maxWidgets: number // up to 24
  showAsOf: boolean
  autoRefreshOnAppOpen: boolean
  presets: InsightsLayoutPreset[]
  defaultPresetId?: string
}

export const INSIGHTS_PREFS_LS_KEY = "slh_insights_global_prefs_v1"
export const INSIGHTS_PREFS_EVENT = "slh-insights-prefs-changed"
export const INSIGHTS_SNAPSHOT_PREFIX = "slh_insights_snap_v1_"
export const MAX_SNAPSHOT_BYTES = 5 * 1024 // 5 KB

export const PALETTE_COLORS: Record<InsightPalette, string[]> = {
  default: ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#06b6d4", "#f43f5e"],
  colorblind: ["#0072B2", "#E69F00", "#56B4E9", "#009E73", "#CC79A7", "#D55E00"],
  mono: ["#e2e8f0", "#cbd5e1", "#94a3b8", "#64748b", "#475569", "#334155"],
}

export const INSIGHTS_REGISTRY: InsightsRegistryApp[] = [
  {
    id: "vault",
    name: "Vault",
    icon: "key",
    openHref: "/?page=passwords",
    privacyClass: "secret",
    metrics: [
      { id: "count_by_category", label: "Items by category (counts only)", type: "breakdown" },
      { id: "starred_count", label: "Starred items", type: "number" },
      { id: "recent_added", label: "Added in range", type: "number", rangeSupport: true },
    ],
  },
  {
    id: "budget",
    name: "Budget Manager",
    icon: "wallet",
    openHref: "/?page=type-budget",
    privacyClass: "finance",
    metrics: [
      { id: "spend_by_category", label: "Spend by category", type: "breakdown", rangeSupport: true },
      { id: "income_vs_expense", label: "Income vs expenses", type: "series", rangeSupport: true },
      { id: "biggest_category", label: "Biggest category", type: "status" },
      { id: "remaining_budget", label: "Remaining budget", type: "number" },
    ],
  },
  {
    id: "health_meds",
    name: "Meds",
    icon: "pill",
    openHref: "/?page=type-health-records&tab=meds",
    privacyClass: "health",
    metrics: [
      { id: "active_meds", label: "Active meds", type: "number" },
      { id: "doses_week", label: "Doses taken this week", type: "number", rangeSupport: true },
      { id: "adherence_30d", label: "Adherence % (30d)", type: "number", rangeSupport: true },
      { id: "low_stock", label: "Low stock / refills", type: "list" },
    ],
  },
  {
    id: "health_vitals",
    name: "Vitals",
    icon: "activity",
    openHref: "/?page=type-health-records&tab=vitals",
    privacyClass: "health",
    metrics: [
      { id: "bp_trend", label: "Blood pressure trend", type: "series", rangeSupport: true },
      { id: "weight_trend", label: "Weight trend", type: "series", rangeSupport: true },
      { id: "latest_readings", label: "Latest readings", type: "list" },
    ],
  },
  {
    id: "health_labs",
    name: "Lab Results",
    icon: "flask",
    openHref: "/?page=type-health-records&tab=labs",
    privacyClass: "health",
    metrics: [
      { id: "flagged_count", label: "Flagged results", type: "number" },
      { id: "reports_count", label: "Total lab reports", type: "number" },
      { id: "latest_report_date", label: "Latest report date", type: "status" },
    ],
  },
  {
    id: "health_appointments",
    name: "Appointments",
    icon: "calendar",
    openHref: "/?page=type-health-records&tab=appointments",
    privacyClass: "health",
    metrics: [
      { id: "upcoming_count", label: "Upcoming appointments", type: "number" },
      { id: "next_appointment", label: "Next appointment", type: "status" },
      { id: "by_month", label: "Visits by month", type: "series", rangeSupport: true },
    ],
  },
  {
    id: "calendar",
    name: "Calendar",
    icon: "calendar",
    openHref: "/calendar",
    privacyClass: "public",
    metrics: [
      { id: "events_week", label: "Events this week", type: "number" },
      { id: "events_30d", label: "Events next 30 days", type: "number" },
      { id: "events_per_week", label: "Events per week", type: "series", rangeSupport: true },
    ],
  },
  {
    id: "social_security",
    name: "Social Security",
    icon: "shield",
    openHref: "/?page=type-social-security",
    privacyClass: "finance",
    metrics: [
      { id: "open_notices", label: "Open notices (count)", type: "number" },
      { id: "open_tasks", label: "Open tasks (count)", type: "number" },
      { id: "next_deadline", label: "Next deadline", type: "status" },
    ],
  },
  {
    id: "dev_journal",
    name: "App Dev Journal",
    icon: "book",
    openHref: "/?page=type-app-dev-journal",
    privacyClass: "public",
    metrics: [
      { id: "projects_total", label: "Total projects", type: "number" },
      { id: "by_platform", label: "Projects by platform", type: "breakdown" },
      { id: "slh_flagged", label: "SLH-flagged apps", type: "number" },
    ],
  },
  {
    id: "ag_tracker",
    name: "AG Account Tracker",
    icon: "activity",
    openHref: "/?page=type-ag-tracker",
    privacyClass: "public",
    metrics: [
      { id: "accounts_total", label: "Tracked accounts", type: "number" },
      { id: "used_today", label: "Accounts used today", type: "number" },
      { id: "status_counts", label: "Status breakdown", type: "breakdown" },
    ],
  },
  {
    id: "sticky_notes",
    name: "Sticky Notes",
    icon: "sticky",
    openHref: "/?page=type-sticky-notes",
    privacyClass: "public",
    metrics: [
      { id: "total_notes", label: "Total stickies", type: "number" },
      { id: "pinned_notes", label: "Pinned stickies", type: "number" },
      { id: "by_source", label: "By source app", type: "breakdown" },
    ],
  },
  {
    id: "goals",
    name: "Goals",
    icon: "target",
    openHref: "/?page=type-goals",
    privacyClass: "public",
    metrics: [
      { id: "active_goals", label: "Active goals", type: "number" },
      { id: "avg_progress", label: "Average progress %", type: "number" },
      { id: "completed_month", label: "Completed this month", type: "number" },
    ],
  },
  {
    id: "gdft",
    name: "Gym Day Fit Tracker",
    icon: "dumbbell",
    openHref: "/?page=type-gdft",
    privacyClass: "health",
    metrics: [
      { id: "workouts_week", label: "Workouts this week", type: "number", rangeSupport: true },
      { id: "streak", label: "Current streak", type: "number" },
      { id: "volume_trend", label: "Total volume trend", type: "series", rangeSupport: true },
      { id: "body_part_split", label: "Body-part split", type: "breakdown" },
    ],
  },
  {
    id: "secure_database",
    name: "Database",
    icon: "database",
    openHref: "/?page=secure-database",
    privacyClass: "public",
    metrics: [
      { id: "tables_count", label: "Tables count", type: "number" },
      { id: "records_total", label: "User records total", type: "number" },
      { id: "by_table", label: "Records per table", type: "breakdown" },
    ],
  },
  {
    id: "financial_cards",
    name: "Financial Cards",
    icon: "credit-card",
    openHref: "/?page=financial-cards",
    privacyClass: "finance",
    metrics: [
      { id: "card_count", label: "Saved cards (no numbers)", type: "number" },
      { id: "expiring_soon", label: "Expiring soon", type: "number" },
      { id: "by_network", label: "By network", type: "breakdown" },
    ],
  },
  {
    id: "subscriptions",
    name: "Subscriptions",
    icon: "credit-card",
    openHref: "/?page=type-subscriptions",
    privacyClass: "finance",
    metrics: [
      { id: "monthly_total", label: "Monthly spend", type: "number" },
      { id: "yearly_total", label: "Yearly total", type: "number" },
      { id: "by_category", label: "By category", type: "breakdown" },
      { id: "renewals_due", label: "Renewals due soon", type: "list" },
    ],
  },
  {
    id: "social",
    name: "Social / Digital Life",
    icon: "globe",
    openHref: "/?page=type-digital-life",
    privacyClass: "public",
    metrics: [
      { id: "accounts_count", label: "Accounts count", type: "number" },
      { id: "by_platform", label: "By platform", type: "breakdown" },
      { id: "audit_status", label: "Security audit status", type: "status" },
    ],
  },
  {
    id: "diary",
    name: "Diary",
    icon: "book",
    openHref: "/?page=type-diary",
    privacyClass: "public",
    metrics: [
      { id: "entries_count", label: "Total entries", type: "number" },
      { id: "entries_per_week", label: "Entries per week", type: "series", rangeSupport: true },
      { id: "streak", label: "Writing streak", type: "number" },
    ],
  },
  {
    id: "media",
    name: "Media",
    icon: "image",
    openHref: "/?page=type-media",
    privacyClass: "public",
    metrics: [
      { id: "total_media", label: "Total items (counts only)", type: "number" },
      { id: "photos_count", label: "Photos count", type: "number" },
      { id: "videos_count", label: "Videos count", type: "number" },
    ],
  },
  {
    id: "travel",
    name: "Travel",
    icon: "plane",
    openHref: "/?page=type-travel",
    privacyClass: "public",
    metrics: [
      { id: "upcoming_trips", label: "Upcoming trips", type: "number" },
      { id: "days_until_next", label: "Days until next trip", type: "number" },
      { id: "total_trips", label: "Total trips saved", type: "number" },
    ],
  },
  {
    id: "vehicles",
    name: "Auto / Vehicles",
    icon: "car",
    openHref: "/?page=type-vehicles",
    privacyClass: "public",
    metrics: [
      { id: "vehicles_count", label: "Vehicles saved", type: "number" },
      { id: "maintenance_due", label: "Maintenance due", type: "list" },
      { id: "reg_due", label: "Registration due", type: "status" },
    ],
  },
  {
    id: "contacts",
    name: "Contacts",
    icon: "users",
    openHref: "/?page=contacts",
    privacyClass: "public",
    metrics: [
      { id: "total_contacts", label: "Total contacts", type: "number" },
      { id: "by_category", label: "By category", type: "breakdown" },
      { id: "birthdays_upcoming", label: "Birthdays coming up", type: "list" },
    ],
  },
  {
    id: "todo",
    name: "To-Do",
    icon: "check-square",
    openHref: "/?page=todo",
    privacyClass: "public",
    metrics: [
      { id: "open_vs_done", label: "Open vs done", type: "breakdown" },
      { id: "overdue_count", label: "Overdue tasks", type: "number" },
      { id: "due_this_week", label: "Due this week", type: "number" },
    ],
  },
  {
    id: "home_automation",
    name: "Home Automation",
    icon: "home",
    openHref: "/?page=home-automation",
    privacyClass: "public",
    metrics: [
      { id: "devices_count", label: "Devices count", type: "number" },
      { id: "maintenance_due", label: "Maintenance due", type: "list" },
      { id: "items_by_section", label: "Items by section", type: "breakdown" },
    ],
  },
  {
    id: "memories",
    name: "Memories",
    icon: "film",
    openHref: "/memories",
    privacyClass: "public",
    adminOnly: true,
    metrics: [
      { id: "total_items", label: "Memories saved", type: "number" },
      { id: "collections_count", label: "Albums & playlists", type: "number" },
    ],
  },
  {
    id: "paintings",
    name: "Paintings",
    icon: "palette",
    openHref: "/paintings",
    privacyClass: "public",
    metrics: [
      { id: "total_items", label: "Paintings saved", type: "number" },
      { id: "collections_count", label: "Playlists & collections", type: "number" },
    ],
  },
  {
    id: "cross_app",
    name: "Cross-App",
    icon: "layers",
    openHref: "/?page=dashboard",
    privacyClass: "public",
    metrics: [
      { id: "due_today", label: "Due today (all apps)", type: "number" },
      { id: "upcoming_costs", label: "Upcoming costs", type: "number" },
      { id: "needs_attention", label: "Needs attention", type: "list" },
    ],
  },
]

export const STARTER_PRESETS: InsightsLayoutPreset[] = [
  {
    id: "preset-morning",
    name: "Morning check-in",
    widgets: [
      { id: "pm-1", title: "Due Today", appId: "cross_app", metricId: "due_today", style: "number", range: "7d", size: "small" },
      { id: "pm-2", title: "Overdue To-Dos", appId: "todo", metricId: "overdue_count", style: "number", range: "30d", size: "small" },
      { id: "pm-3", title: "Home Care Due", appId: "home_automation", metricId: "maintenance_due", style: "list", range: "30d", size: "small" },
      { id: "pm-4", title: "Upcoming Appointments", appId: "health_appointments", metricId: "upcoming_count", style: "number", range: "30d", size: "small" },
    ],
  },
  {
    id: "preset-money",
    name: "Money",
    widgets: [
      { id: "py-1", title: "Monthly Subscriptions", appId: "subscriptions", metricId: "monthly_total", style: "number", range: "30d", size: "small" },
      { id: "py-2", title: "Subscriptions by Category", appId: "subscriptions", metricId: "by_category", style: "donut", range: "30d", size: "small" },
      { id: "py-3", title: "Budget Breakdown", appId: "budget", metricId: "spend_by_category", style: "bar", range: "30d", size: "small" },
      { id: "py-4", title: "Cards Saved", appId: "financial_cards", metricId: "card_count", style: "number", range: "all", size: "small" },
    ],
  },
  {
    id: "preset-health",
    name: "Health overview",
    widgets: [
      { id: "ph-1", title: "Active Meds", appId: "health_meds", metricId: "active_meds", style: "number", range: "all", size: "small" },
      { id: "ph-2", title: "Flagged Labs", appId: "health_labs", metricId: "flagged_count", style: "number", range: "all", size: "small" },
      { id: "ph-3", title: "Latest Vitals", appId: "health_vitals", metricId: "latest_readings", style: "list", range: "30d", size: "small" },
      { id: "ph-4", title: "Workouts This Week", appId: "gdft", metricId: "workouts_week", style: "number", range: "7d", size: "small" },
    ],
  },
]

const FORBIDDEN_SECRET_KEYS = /password|passwd|secret|token|cardnumber|cvv|pin|wifi/i

export function stripSecretKeys(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(stripSecretKeys)
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(obj)) {
      if (FORBIDDEN_SECRET_KEYS.test(k)) continue
      out[k] = stripSecretKeys(v)
    }
    return out
  }
  return obj
}

export function writeInsightSnapshot(appId: string, metrics: InsightSnapshot["metrics"]): boolean {
  if (typeof window === "undefined") return false
  try {
    const clean: InsightSnapshot = {
      appId,
      asOf: new Date().toISOString(),
      metrics: stripSecretKeys(metrics) as InsightSnapshot["metrics"],
    }
    const serialized = JSON.stringify(clean)
    if (new TextEncoder().encode(serialized).length > MAX_SNAPSHOT_BYTES) {
      return false
    }
    localStorage.setItem(`${INSIGHTS_SNAPSHOT_PREFIX}${appId}`, serialized)
    return true
  } catch {
    return false
  }
}

export function readInsightSnapshot(appId: string): InsightSnapshot | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(`${INSIGHTS_SNAPSHOT_PREFIX}${appId}`)
    if (!raw) return null
    return JSON.parse(raw) as InsightSnapshot
  } catch {
    return null
  }
}

export function formatAsOfRelative(asOfIso?: string): string {
  if (!asOfIso) return "no snapshot"
  const ms = Date.now() - new Date(asOfIso).getTime()
  if (Number.isNaN(ms) || ms < 0) return "just now"
  const min = Math.floor(ms / 60_000)
  if (min < 1) return "just now"
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const d = Math.floor(hr / 24)
  return `${d}d ago`
}

export function isSnapshotStale(asOfIso?: string): boolean {
  if (!asOfIso) return false
  return Date.now() - new Date(asOfIso).getTime() > 7 * 86_400_000
}

export function getDefaultInsightsPrefs(): InsightsGlobalPrefs {
  const enabledByApp: Record<string, boolean> = {}
  const privacyByApp: Record<string, InsightAppPrivacyPref> = {}
  for (const app of INSIGHTS_REGISTRY) {
    enabledByApp[app.id] = true
    privacyByApp[app.id] = app.privacyClass === "secret" ? "counts" : "values"
  }
  return {
    enabledByApp,
    privacyByApp,
    defaultRange: "30d",
    palette: "default",
    animations: true,
    density: "comfortable",
    maxWidgets: 12,
    showAsOf: true,
    autoRefreshOnAppOpen: true,
    presets: STARTER_PRESETS,
  }
}

export function loadInsightsPrefs(): InsightsGlobalPrefs {
  const def = getDefaultInsightsPrefs()
  if (typeof window === "undefined") return def
  try {
    const raw = localStorage.getItem(INSIGHTS_PREFS_LS_KEY)
    if (!raw) return def
    const parsed = JSON.parse(raw) as Partial<InsightsGlobalPrefs>
    return {
      ...def,
      ...parsed,
      enabledByApp: { ...def.enabledByApp, ...(parsed.enabledByApp || {}) },
      privacyByApp: { ...def.privacyByApp, ...(parsed.privacyByApp || {}) },
      maxWidgets: Math.min(24, Math.max(1, Number(parsed.maxWidgets || def.maxWidgets))),
      presets: Array.isArray(parsed.presets) && parsed.presets.length > 0 ? parsed.presets : def.presets,
    }
  } catch {
    return def
  }
}

export function saveInsightsPrefs(next: InsightsGlobalPrefs): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(INSIGHTS_PREFS_LS_KEY, JSON.stringify(next))
    window.dispatchEvent(new CustomEvent(INSIGHTS_PREFS_EVENT, { detail: next }))
  } catch {}
}

export function exportInsightsLayoutJson(widgets: InsightsLayoutPreset["widgets"]): string {
  return JSON.stringify({ app: "SecureLifeHub", kind: "insights_layout", version: 1, widgets }, null, 2)
}

export function importInsightsLayoutJson(raw: string): InsightsLayoutPreset["widgets"] | null {
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.kind !== "insights_layout" || !Array.isArray(parsed.widgets)) return null
    return parsed.widgets.slice(0, 24)
  } catch {
    return null
  }
}
