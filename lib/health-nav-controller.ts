"use client"

export type HealthHubPageId =
  | "dashboard"
  | "issues"
  | "conditions"
  | "records"
  | "meds"
  | "pillbox"
  | "vitals"
  | "labs"
  | "calendar"
  | "appointments"
  | "ai"
  | "checkin"
  | "doctors"
  | "correspondence"
  | "letters"
  | "referrals"
  | "notes"
  | "questions"
  | "summary"
  | "snapshot"
  | "archived"

export const ALL_HEALTH_HUB_PAGE_IDS: readonly HealthHubPageId[] = [
  "dashboard",
  "checkin",
  "issues",
  "conditions",
  "records",
  "vitals",
  "labs",
  "calendar",
  "snapshot",
  "meds",
  "pillbox",
  "doctors",
  "appointments",
  "correspondence",
  "referrals",
  "letters",
  "notes",
  "questions",
  "summary",
  "ai",
  "archived",
] as const

const HEALTH_PAGE_ALIASES: Record<string, HealthHubPageId> = {
  dashboard: "dashboard",
  overview: "dashboard",
  home: "dashboard",
  checkin: "checkin",
  "check-in": "checkin",
  issues: "issues",
  "health-issues": "issues",
  "type-health-issues": "issues",
  conditions: "conditions",
  "condition-explorer": "conditions",
  "type-condition-explorer": "conditions",
  records: "records",
  history: "records",
  "medical-history": "records",
  medical_history: "records",
  vitals: "vitals",
  "type-vitals": "vitals",
  labs: "labs",
  "lab-results": "labs",
  lab_results: "labs",
  "type-lab-results": "labs",
  calendar: "calendar",
  timeline: "calendar",
  meds: "meds",
  medications: "meds",
  "type-medications": "meds",
  pillbox: "pillbox",
  "pill-box": "pillbox",
  "weekly-pill-box": "pillbox",
  "type-pillbox": "pillbox",
  doctors: "doctors",
  "my-doctors": "doctors",
  "type-doctors": "doctors",
  appointments: "appointments",
  appts: "appointments",
  correspondence: "correspondence",
  "type-correspondence": "correspondence",
  "master-log": "correspondence",
  referrals: "referrals",
  "type-visit-hub-referrals": "referrals",
  letters: "letters",
  "letters-from-doctors": "letters",
  "type-visit-hub-letters": "letters",
  notes: "notes",
  "my-notes": "notes",
  "health-notes": "notes",
  "type-visit-hub-notes": "notes",
  questions: "questions",
  "type-visit-hub-questions": "questions",
  summary: "summary",
  "visit-summary": "summary",
  "type-visit-hub-summary": "summary",
  snapshot: "snapshot",
  "medical-snapshot": "snapshot",
  "type-medical-snapshot": "snapshot",
  ai: "ai",
  "dr-ai": "ai",
  dr_ai: "ai",
  "type-health-ai": "ai",
  archived: "archived",
  "archived-items": "archived",
}

export function normalizeHealthPageId(raw?: string | null): HealthHubPageId | null {
  if (!raw) return null
  const key = raw.trim().toLowerCase()
  return HEALTH_PAGE_ALIASES[key] || null
}

export interface SearchParamsLike {
  get(name: string): string | null
}

/**
 * Returns true if the URL explicitly targets a Health Hub page or deep-linked item.
 */
export function hasExplicitHealthUrlParam(params?: SearchParamsLike | null): boolean {
  if (!params) return false
  return Boolean(
    params.get("tab") ||
      params.get("section") ||
      params.get("correspondence") ||
      params.get("doctor") ||
      params.get("view") ||
      params.get("issue") ||
      params.get("condition")
  )
}

/**
 * ONE SOURCE OF TRUTH: derives the active Health Hub page deterministically from URL search params.
 * Legacy ?correspondence=master maps to "correspondence" (keeping old links working).
 */
export function resolveHealthPageFromSearchParams(
  params?: SearchParamsLike | null,
  fallbackInitialTab?: string | null
): HealthHubPageId {
  if (params) {
    // Legacy alias: ?tab=doctors&correspondence=master -> Correspondence Hub
    if (params.get("correspondence") === "master") {
      return "correspondence"
    }
    const fromTab = normalizeHealthPageId(params.get("tab"))
    if (fromTab) return fromTab

    const fromSection = normalizeHealthPageId(params.get("section"))
    if (fromSection) return fromSection
  }

  const fromFallback = normalizeHealthPageId(fallbackInitialTab)
  if (fromFallback) return fromFallback

  return "dashboard"
}

export interface HealthNavParams {
  doctor?: string | null
  view?: string | null
  issue?: string | null
  condition?: string | null
  corrId?: string | null
  openNewNote?: string | null
  openNewLetter?: string | null
}

/**
 * Builds the canonical URL for any Health Hub page + optional deep-link params.
 */
export function buildHealthPageUrl(id: string, params?: HealthNavParams): string {
  const canonical = normalizeHealthPageId(id)
  if (!canonical) {
    // Standalone routes outside HealthRecords (e.g. type-health-diary, /calendar, /doctor-visit-hub)
    if (id.startsWith("/")) return id
    return `/?page=${encodeURIComponent(id)}`
  }

  const qs = new URLSearchParams()
  qs.set("page", "type-health-records")
  qs.set("tab", canonical)
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        qs.set(k, String(v))
      }
    }
  }
  return `/?${qs.toString()}`
}

export interface RouterLike {
  push: (href: string, options?: { scroll?: boolean }) => void
  replace: (href: string, options?: { scroll?: boolean }) => void
}

/**
 * Single deterministic navigation function for all Health Hub links, pills, menus, and buttons.
 * Uses router.push for user navigation and router.replace only for automatic redirects.
 * Clicking the same page + params twice is a clean no-op.
 */
export function navigateToHealthPage(
  router: RouterLike,
  id: string,
  params?: HealthNavParams,
  options?: {
    replace?: boolean
    currentSearchParams?: SearchParamsLike | null
  }
): string {
  const targetUrl = buildHealthPageUrl(id, params)
  const canonical = normalizeHealthPageId(id)

  // Idempotent guard: clicking the exact same pill + params does nothing harmful
  if (canonical && options?.currentSearchParams && !options.replace) {
    const curPage = resolveHealthPageFromSearchParams(options.currentSearchParams)
    const isLegacyCorr = options.currentSearchParams.get("correspondence") === "master"
    const paramKeys: (keyof HealthNavParams)[] = [
      "doctor",
      "view",
      "issue",
      "condition",
      "corrId",
      "openNewNote",
      "openNewLetter",
    ]
    const sameParams = paramKeys.every((k) => {
      const want = params?.[k] ? String(params[k]) : ""
      const cur = options.currentSearchParams?.get(k) || ""
      return want === cur
    })
    if (curPage === canonical && sameParams && !isLegacyCorr && options.currentSearchParams.get("tab") === canonical) {
      return targetUrl
    }
  }

  if (options?.replace) {
    router.replace(targetUrl, { scroll: false })
  } else {
    router.push(targetUrl, { scroll: false })
  }
  return targetUrl
}

/**
 * Deterministic category pill target selector:
 * picks the last-used visible page in that category (when behavior === "last_used"),
 * else the first visible page in that category.
 */
export function resolveCategoryTargetPage(
  categoryId: string,
  visibleItemIds: readonly string[],
  behavior: "last_used" | "first" = "last_used",
  lastUsedByCategory?: Record<string, string> | null
): string | null {
  if (visibleItemIds.length === 0) return null
  if (behavior === "last_used" && lastUsedByCategory) {
    const lastId = lastUsedByCategory[categoryId]
    if (lastId && visibleItemIds.includes(lastId)) {
      return lastId
    }
  }
  return visibleItemIds[0]
}

/**
 * First-load Startup / Remember State resolver:
 * Applies ONLY ONCE on first load when NO URL parameter is present; never overrides explicit URLs,
 * Back/Forward, PIN unlock, or later settings changes.
 */
export function resolveFirstLoadDefault(
  searchParams: SearchParamsLike | null | undefined,
  startupLandingPage: string | null | undefined,
  lastUsedPage: string | null | undefined,
  alreadyApplied: boolean,
  explicitInitialTab?: string | null
): HealthHubPageId | null {
  if (alreadyApplied) return null
  if (hasExplicitHealthUrlParam(searchParams)) return null
  const normalizedInitial = normalizeHealthPageId(explicitInitialTab)
  if (normalizedInitial && normalizedInitial !== "dashboard") return null

  const pref = (startupLandingPage || "").trim()
  if (!pref || pref === "dashboard") return null

  if (pref === "last") {
    const last = normalizeHealthPageId(lastUsedPage)
    return last && last !== "dashboard" ? last : null
  }
  const target = normalizeHealthPageId(pref)
  return target && target !== "dashboard" ? target : null
}
