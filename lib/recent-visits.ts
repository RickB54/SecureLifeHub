"use client"

export const RECENT_VISITS_LS_KEY = "slh_recent_page_visits_v1"
export const RECENT_VISITS_EVENT = "slh-recent-visits-changed"

export interface RecentPageVisit {
  id: string
  pageId: string
  label: string
  url: string
  visitedAt: number
  isSensitive?: boolean
}

const PAGE_LABELS: Record<string, string> = {
  passwords: "Vault",
  "type-health-records": "Health Hub",
  "type-medications": "Medications",
  "type-vitals": "Vitals",
  "type-health-issues": "Health Issues",
  "type-condition-explorer": "Condition Explorer",
  "type-health-ai": "Dr. AI",
  "doctor-visit-hub": "Doctor Visit Hub",
  "type-subscriptions": "Subscriptions",
  "type-budget": "Budget",
  "financial-cards": "Financial Cards",
  "type-financial-cards": "Financial Cards",
  "type-social-security": "Social Security",
  "type-app-dev-journal": "App Dev Journal",
  "type-ag-tracker": "AG Tracker",
  "type-gdft": "Gym Day Fit Tracker",
  "secure-database": "Secure Database",
  calendar: "Calendar",
  "type-sticky-notes": "Sticky Notes",
  "type-secure-notes": "Secure Notes",
  "type-tasks": "ToDo",
  todo: "ToDo",
  contacts: "Contacts",
  "home-automation": "Home Automation",
  memories: "Memories",
  paintings: "Paintings",
  "type-goals": "Goals",
  "type-habits": "Habit Stack",
  "type-vehicles": "Auto",
  "type-bills": "Smart Bills",
  "type-assets": "Asset Ledger",
  "type-diary": "Diary",
  "type-travel": "Travel",
  "type-business": "Business",
  "type-clients": "Clients",
  "security-audit": "Security Audit",
  settings: "Settings",
  "user-settings": "Account Settings",
  trash: "Deleted Items",
}

const SENSITIVE_PAGES = new Set([
  "passwords",
  "financial-cards",
  "type-financial-cards",
  "type-health-records",
  "type-social-security",
  "security-audit",
])

export function getFriendlyPageLabel(pageId: string, url?: string): string {
  const base =
    PAGE_LABELS[pageId] ||
    pageId
      .replace(/^type-/, "")
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())

  if (url) {
    try {
      const parsed = new URL(url, "http://localhost")
      const tab = parsed.searchParams.get("sstab") || parsed.searchParams.get("tab")
      if (tab && tab !== "dashboard") {
        const prettyTab = tab.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
        return `${base} · ${prettyTab}`
      }
    } catch {}
  }
  return base
}

export function recordPageVisit(pageId: string, customLabel?: string, url?: string) {
  if (typeof window === "undefined") return
  if (!pageId || pageId === "dashboard") return

  const resolvedUrl = url || `/?page=${encodeURIComponent(pageId)}`
  const label = customLabel || getFriendlyPageLabel(pageId, resolvedUrl)
  const now = Date.now()

  try {
    const raw = localStorage.getItem(RECENT_VISITS_LS_KEY)
    const list: RecentPageVisit[] = raw ? JSON.parse(raw) : []
    const safeList = Array.isArray(list) ? list : []

    // Avoid accidental double-logging from React StrictMode / instant re-renders within 2s
    const latest = safeList[0]
    if (latest && latest.url === resolvedUrl && now - latest.visitedAt < 2000) {
      return
    }

    const entry: RecentPageVisit = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      pageId,
      label,
      url: resolvedUrl,
      visitedAt: now,
      isSensitive: SENSITIVE_PAGES.has(pageId),
    }

    const next = [entry, ...safeList].slice(0, 50)
    localStorage.setItem(RECENT_VISITS_LS_KEY, JSON.stringify(next))
    window.dispatchEvent(new Event(RECENT_VISITS_EVENT))
  } catch {
    // ignore storage errors
  }
}

export function readRecentPageVisits(limit = 10, clearedAt = 0): RecentPageVisit[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(RECENT_VISITS_LS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((v: any) => v && typeof v.visitedAt === "number" && v.visitedAt > clearedAt)
      .slice(0, limit)
  } catch {
    return []
  }
}
