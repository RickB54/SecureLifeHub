// Pure TypeScript Custom Insights Widgets catalog, defaults, and zero-query data selectors.
// NEVER exposes passwords, vault secrets, card numbers, Wi-Fi passwords, or home secrets.

import { readCachedHomeAutomationItems, getHomeMaintenanceDueItems } from "./home-automation"
import { readDashboardAppSummary } from "./external-app-settings"

export type InsightSourceId =
  | "meds"
  | "vitals"
  | "labs"
  | "appointments"
  | "budget"
  | "subscriptions"
  | "financial_cards"
  | "vehicles"
  | "todo"
  | "home"
  | "dev_journal"
  | "ag_tracker"
  | "contacts"
  | "diary"
  | "egress"

export type InsightDisplayStyle =
  | "number"
  | "progress"
  | "list"
  | "table"
  | "bar"
  | "line"
  | "donut"
  | "badges"

export type InsightTimeRange = "7d" | "30d" | "3m" | "1y" | "all"
export type InsightWidgetSize = "small" | "wide" | "tall"

export interface InsightWidgetConfig {
  id: string
  title: string
  source: InsightSourceId
  metric: string
  style: InsightDisplayStyle
  range: InsightTimeRange
  size: InsightWidgetSize
}

export interface InsightCatalogMetric {
  id: string
  label: string
  sensitive?: boolean // hidden when Hide Details is ON
  allowedStyles: InsightDisplayStyle[]
  defaultStyle: InsightDisplayStyle
}

export interface InsightCatalogSource {
  id: InsightSourceId
  label: string
  appHref: string
  sensitive?: boolean
  adminOnly?: boolean
  metrics: InsightCatalogMetric[]
}

export const MAX_INSIGHTS_WIDGETS = 12
export const INSIGHTS_LS_KEY = "slh_dashboard_insights_v1"
export const INSIGHTS_OPEN_LS_KEY = "slh_dashboard_insights_open_v1"

export const INSIGHTS_CATALOG: InsightCatalogSource[] = [
  {
    id: "meds",
    label: "Meds",
    appHref: "/?page=type-health-records&tab=meds",
    sensitive: true,
    metrics: [
      { id: "active_count", label: "Active meds", sensitive: true, allowedStyles: ["number", "list", "badges"], defaultStyle: "number" },
      { id: "low_stock", label: "Low stock / refills", sensitive: true, allowedStyles: ["number", "list", "badges"], defaultStyle: "list" },
    ],
  },
  {
    id: "vitals",
    label: "Vitals",
    appHref: "/?page=type-health-records&tab=vitals",
    sensitive: true,
    metrics: [
      { id: "latest_count", label: "Latest readings", sensitive: true, allowedStyles: ["number", "list", "table"], defaultStyle: "list" },
    ],
  },
  {
    id: "labs",
    label: "Lab Results",
    appHref: "/?page=type-health-records&tab=labs",
    sensitive: true,
    metrics: [
      { id: "reports_count", label: "Lab reports count", sensitive: true, allowedStyles: ["number"], defaultStyle: "number" },
    ],
  },
  {
    id: "appointments",
    label: "Appointments",
    appHref: "/?page=type-health-records&tab=appointments",
    sensitive: true,
    metrics: [
      { id: "upcoming_count", label: "Upcoming appointments", sensitive: true, allowedStyles: ["number", "list", "bar"], defaultStyle: "number" },
    ],
  },
  {
    id: "subscriptions",
    label: "Subscriptions",
    appHref: "/?page=type-subscriptions",
    sensitive: true,
    metrics: [
      { id: "monthly_total", label: "Monthly spend", sensitive: true, allowedStyles: ["number", "bar", "donut", "list"], defaultStyle: "number" },
      { id: "by_category", label: "Spend by category", sensitive: true, allowedStyles: ["donut", "bar", "table"], defaultStyle: "donut" },
    ],
  },
  {
    id: "financial_cards",
    label: "Financial Cards",
    appHref: "/?page=financial-cards",
    sensitive: true,
    metrics: [
      { id: "card_count", label: "Card count (no numbers)", sensitive: true, allowedStyles: ["number"], defaultStyle: "number" },
    ],
  },
  {
    id: "vehicles",
    label: "Auto / Vehicles",
    appHref: "/?page=type-vehicles",
    metrics: [
      { id: "vehicle_count", label: "Vehicles saved", allowedStyles: ["number", "list"], defaultStyle: "number" },
    ],
  },
  {
    id: "home",
    label: "Home Automation",
    appHref: "/?page=home-automation",
    metrics: [
      { id: "items_by_section", label: "Items by section", allowedStyles: ["donut", "bar", "number"], defaultStyle: "donut" },
      { id: "maintenance_due", label: "Maintenance & warranties due", allowedStyles: ["number", "list", "badges"], defaultStyle: "list" },
    ],
  },
  {
    id: "dev_journal",
    label: "App Dev Journal",
    appHref: "/?page=type-app-dev-journal",
    metrics: [
      { id: "project_count", label: "Tracked projects", allowedStyles: ["number", "badges"], defaultStyle: "number" },
    ],
  },
  {
    id: "ag_tracker",
    label: "AG Account Tracker",
    appHref: "/?page=type-ag-tracker",
    metrics: [
      { id: "account_count", label: "Tracked accounts", allowedStyles: ["number", "badges"], defaultStyle: "number" },
    ],
  },
  {
    id: "contacts",
    label: "Contacts",
    appHref: "/?page=contacts",
    metrics: [
      { id: "total_contacts", label: "Total contacts", allowedStyles: ["number"], defaultStyle: "number" },
    ],
  },
  {
    id: "diary",
    label: "Diary",
    appHref: "/?page=type-diary",
    metrics: [
      { id: "entry_count", label: "Diary entries", allowedStyles: ["number"], defaultStyle: "number" },
    ],
  },
  {
    id: "egress",
    label: "Supabase Egress",
    appHref: "/?page=settings",
    adminOnly: true,
    metrics: [
      { id: "usage_pct", label: "Egress usage %", allowedStyles: ["progress", "number"], defaultStyle: "progress" },
    ],
  },
]

export function getDefaultStarterWidgets(): InsightWidgetConfig[] {
  return [
    { id: "w-home-due", title: "Home Care Due", source: "home", metric: "maintenance_due", style: "list", range: "30d", size: "small" },
    { id: "w-subs-cat", title: "Subscriptions by Category", source: "subscriptions", metric: "by_category", style: "donut", range: "30d", size: "small" },
    { id: "w-journal", title: "Dev Journal Projects", source: "dev_journal", metric: "project_count", style: "number", range: "all", size: "small" },
    { id: "w-home-sections", title: "Home Items Breakdown", source: "home", metric: "items_by_section", style: "bar", range: "all", size: "small" },
  ]
}

export function loadInsightWidgets(): InsightWidgetConfig[] {
  if (typeof window === "undefined") return getDefaultStarterWidgets()
  try {
    const raw = localStorage.getItem(INSIGHTS_LS_KEY)
    if (!raw) return getDefaultStarterWidgets()
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return getDefaultStarterWidgets()
    return parsed.slice(0, MAX_INSIGHTS_WIDGETS)
  } catch {
    return getDefaultStarterWidgets()
  }
}

export function saveInsightWidgets(widgets: InsightWidgetConfig[]): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(INSIGHTS_LS_KEY, JSON.stringify(widgets.slice(0, MAX_INSIGHTS_WIDGETS)))
  } catch {}
}

export interface ComputedInsightData {
  hidden?: boolean
  bigNumber?: string | number
  subtitle?: string
  progressPct?: number
  series?: Array<{ name: string; value: number }>
  rows?: Array<{ label: string; value: string; tone?: "ok" | "warn" | "danger" }>
}

/**
 * Pure selector computing widget data strictly from already-loaded/cached client data.
 * Zero network calls, zero secrets ever returned.
 */
export function computeInsightWidgetData(
  widget: InsightWidgetConfig,
  records: any[],
  hideAllDetails: boolean
): ComputedInsightData {
  const src = INSIGHTS_CATALOG.find((s) => s.id === widget.source)
  if (!src) return { rows: [] }
  if (hideAllDetails && src.sensitive) {
    return { hidden: true, bigNumber: "Hidden", subtitle: "Details hidden" }
  }

  const all = Array.isArray(records) ? records : []

  if (widget.source === "home") {
    const items = readCachedHomeAutomationItems()
    if (widget.metric === "maintenance_due") {
      const due = getHomeMaintenanceDueItems(items, widget.range === "7d" ? 7 : 30)
      return {
        bigNumber: due.length,
        subtitle: "Within selected range",
        rows: due.slice(0, 6).map((d) => ({
          label: d.title,
          value: d.daysUntil < 0 ? `${Math.abs(d.daysUntil)}d overdue` : d.daysUntil === 0 ? "Today" : `in ${d.daysUntil}d`,
          tone: d.daysUntil < 0 ? "danger" : d.daysUntil <= 14 ? "warn" : "ok",
        })),
      }
    }
    const counts = new Map<string, number>()
    for (const it of items) {
      const k = it.kind === "device" ? "Devices" : it.kind === "scene" ? "Scenes" : it.kind === "maintenance" ? "Care" : "Home Info"
      counts.set(k, (counts.get(k) || 0) + 1)
    }
    const series = Array.from(counts.entries()).map(([name, value]) => ({ name, value }))
    return { bigNumber: items.length, subtitle: "Total home items", series }
  }

  if (widget.source === "subscriptions") {
    const subs = all.filter((r) => r.category === "Subscriptions" || r.type === "subscription")
    const byCat = new Map<string, number>()
    let totalMonthly = 0
    for (const s of subs) {
      const m = s.item_metadata || {}
      if (String(m.status || "Active").toLowerCase() === "cancelled") continue
      const cost = parseFloat(String(m.cost || "0")) || 0
      const cycle = String(m.billing_cycle || "Monthly").toLowerCase()
      const mo = cycle.includes("year") ? cost / 12 : cycle.includes("quarter") ? cost / 3 : cost
      totalMonthly += mo
      const cat = String(m.sub_category || "Other")
      byCat.set(cat, Math.round(((byCat.get(cat) || 0) + mo) * 100) / 100)
    }
    const series = Array.from(byCat.entries()).map(([name, value]) => ({ name, value }))
    return {
      bigNumber: `$${totalMonthly.toFixed(2)}`,
      subtitle: `${subs.length} subscription(s)`,
      series,
      rows: series.slice(0, 6).map((x) => ({ label: x.name, value: `$${x.value.toFixed(2)}/mo`, tone: "ok" })),
    }
  }

  if (widget.source === "financial_cards") {
    const cards = all.filter((r) => r.category === "Payment Cards" || r.type === "payment-card" || r.type === "credit-card")
    return { bigNumber: cards.length, subtitle: "Saved cards (numbers hidden)" }
  }

  if (widget.source === "meds") {
    const meds = all.filter((r) => r.category === "Medications" || r.type === "medication")
    return {
      bigNumber: meds.length,
      subtitle: "Saved medications",
      rows: meds.slice(0, 6).map((m) => ({ label: m.title || "Medication", value: String(m.item_metadata?.dosage || "—"), tone: "ok" })),
    }
  }

  if (widget.source === "vitals") {
    const vitals = all.filter((r) => r.category === "Vitals" || r.type === "vital")
    return {
      bigNumber: vitals.length,
      subtitle: "Logged readings",
      rows: vitals.slice(0, 6).map((v) => ({ label: v.title || "Vital", value: String(v.item_metadata?.value || "—"), tone: "ok" })),
    }
  }

  if (widget.source === "appointments") {
    const appts = all.filter((r) => r.category === "Appointments" || r.type === "appointment")
    return {
      bigNumber: appts.length,
      subtitle: "Loaded appointments",
      rows: appts.slice(0, 6).map((a) => ({ label: a.title || "Appointment", value: String(a.item_metadata?.date || "").slice(0, 10), tone: "ok" })),
    }
  }

  if (widget.source === "vehicles") {
    const veh = all.filter((r) => r.category === "Vehicles" || r.type === "vehicle")
    return {
      bigNumber: veh.length,
      subtitle: "Vehicles saved",
      rows: veh.slice(0, 6).map((v) => ({ label: v.title || "Vehicle", value: String(v.item_metadata?.year || ""), tone: "ok" })),
    }
  }

  if (widget.source === "dev_journal") {
    const sum = readDashboardAppSummary("type-app-dev-journal")
    return { bigNumber: sum?.count ?? 0, subtitle: "Tracked projects (cached)" }
  }

  if (widget.source === "ag_tracker") {
    const sum = readDashboardAppSummary("type-ag-tracker")
    return { bigNumber: sum?.count ?? 0, subtitle: "Tracked accounts (cached)" }
  }

  if (widget.source === "diary") {
    const entries = all.filter((r) => r.category === "Diary" || r.type === "diary")
    return { bigNumber: entries.length, subtitle: "Diary entries" }
  }

  if (widget.source === "egress") {
    return { bigNumber: "Admin", subtitle: "Open Settings > Egress", progressPct: 0 }
  }

  return { bigNumber: 0, subtitle: "Open app to load" }
}
