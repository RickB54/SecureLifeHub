// Pure TypeScript unified navigation resolver for ALL SecureLifeHub navigation surfaces:
// SLH Menu, Health Menu, Sidebar, Dashboard cards, Favorites bar, Search pages, Overview tiles,
// Visit Hub chips, Social Security shell, Calendar shortcuts, Settings previews, and Logo menu.

import { FAVORITABLE_PAGES, normalizeFavoriteId } from "./favoritable-pages"

export interface ResolvedNavResult {
  status: "ok" | "unresolved"
  id: string
  normalizedId: string
  href: string | null
  page: string | null
  query: Record<string, string>
  lockKey: string | null
  reason?: string
}

const STATIC_ROUTE_OVERRIDES: Record<string, { href: string; lockKey?: string | null }> = {
  dashboard: { href: "/?page=dashboard", lockKey: null },
  admin: { href: "/admin", lockKey: null },
  "admin-page": { href: "/admin", lockKey: null },
  settings: { href: "/?page=settings", lockKey: null },
  "user-settings": { href: "/?page=user-settings", lockKey: null },
  "personal-info": { href: "/?page=personal-info", lockKey: "passwords" },
  "secure-file-storage": { href: "/?page=secure-file-storage", lockKey: "passwords" },
  "slh-app-map": { href: "/?page=type-app-dev-journal&view=slh-apps", lockKey: "type-app-dev-journal" },
  memories: { href: "/memories", lockKey: null },
  paintings: { href: "/paintings", lockKey: null },
  "type-visit-hub-notes": { href: "/?page=type-health-records&tab=notes", lockKey: "type-health-records" },
  "health:notes": { href: "/?page=type-health-records&tab=notes", lockKey: "type-health-records" },
  notes: { href: "/?page=type-health-records&tab=notes", lockKey: "type-health-records" },
  "health:correspondence": { href: "/?page=type-health-records&tab=correspondence", lockKey: "type-health-records" },
  correspondence: { href: "/?page=type-health-records&tab=correspondence", lockKey: "type-health-records" },
  "type-correspondence": { href: "/?page=type-health-records&tab=correspondence", lockKey: "type-health-records" },
  "type-pillbox": { href: "/?page=type-health-records&tab=pillbox&door=today", lockKey: "type-health-records" },
  pillbox: { href: "/?page=type-health-records&tab=pillbox&door=today", lockKey: "type-health-records" },
  "pill-box": { href: "/?page=type-health-records&tab=pillbox&door=today", lockKey: "type-health-records" },
  "health-calendar": { href: "/calendar?section=health&from=Health%20Hub", lockKey: "calendar" },
  "visit-mode": { href: "/doctor-visit-hub?view=visit_mode", lockKey: "type-health-records" },
  "classic-visit-hub": { href: "/doctor-visit-hub?view=classic", lockKey: "type-health-records" },
  "type-doctor-visit-hub": { href: "/doctor-visit-hub?view=visit_mode", lockKey: "type-health-records" },
  "doctor-visit-hub": { href: "/doctor-visit-hub?view=visit_mode", lockKey: "type-health-records" },
  "type-health-insurance": { href: "/?page=type-medical", lockKey: "type-health-records" },
  "health-insurance": { href: "/?page=type-medical", lockKey: "type-health-records" },
  "health-diary": { href: "/?page=type-health-diary", lockKey: "type-health-records" },
  "energy-mood": { href: "/?page=type-energy-mood", lockKey: "type-health-records" },
  "health-portals": { href: "/?page=type-health-portals", lockKey: "type-health-records" },
  "type-social-security": { href: "/?page=type-social-security", lockKey: "type-social-security" },
  "social-security-app": { href: "/?page=type-social-security", lockKey: "type-social-security" },
  "type-contacts": { href: "/?page=contacts", lockKey: "contacts" },
  "type-knowledge": { href: "/?page=type-knowledge", lockKey: "type-knowledge" },
  "type-logins": { href: "/?page=type-logins", lockKey: "passwords" },
  "type-addresses": { href: "/?page=type-addresses", lockKey: "passwords" },
  "type-bank-accounts": { href: "/?page=type-bank-accounts", lockKey: "passwords" },
  "type-drivers-licenses": { href: "/?page=type-drivers-licenses", lockKey: "passwords" },
  "type-passports": { href: "/?page=type-passports", lockKey: "passwords" },
  "type-identity-cards": { href: "/?page=type-identity-cards", lockKey: "passwords" },
  "type-ssh-keys": { href: "/?page=type-ssh-keys", lockKey: "passwords" },
  "type-databases": { href: "/?page=type-databases", lockKey: "passwords" },
  "type-servers": { href: "/?page=type-servers", lockKey: "passwords" },
  "type-software-licenses": { href: "/?page=type-software-licenses", lockKey: "passwords" },
  deleted: { href: "/?page=trash", lockKey: "passwords" },
  "all-items": { href: "/?page=all-items", lockKey: "passwords" },
  all: { href: "/?page=all-items", lockKey: "passwords" },
}

const FAV_BY_ID = new Map(FAVORITABLE_PAGES.map((p) => [p.id, p]))

function parseHrefParts(href: string): { page: string | null; query: Record<string, string> } {
  try {
    const u = new URL(href, "http://local.slh")
    const query: Record<string, string> = {}
    u.searchParams.forEach((v, k) => {
      query[k] = v
    })
    const page = u.searchParams.get("page") || (u.pathname === "/" ? "dashboard" : u.pathname.replace(/^\//, ""))
    return { page, query }
  } catch {
    return { page: null, query: {} }
  }
}

export function resolveNavigationTarget(
  rawId: string,
  opts?: {
    securitySettings?: Record<string, { isLocked?: boolean }>
    unlockedModules?: string[]
  }
): ResolvedNavResult {
  const id = String(rawId || "").trim()
  if (!id) {
    return {
      status: "unresolved",
      id,
      normalizedId: "",
      href: null,
      page: null,
      query: {},
      lockKey: null,
      reason: "Empty navigation id",
    }
  }

  const normalizedId = normalizeFavoriteId(id)
  const override = STATIC_ROUTE_OVERRIDES[id] || STATIC_ROUTE_OVERRIDES[normalizedId]
  const fav = FAV_BY_ID.get(normalizedId) || FAV_BY_ID.get(id)

  const href = override?.href || fav?.href || null
  if (!href) {
    if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
      console.error(`[NavigationResolver] Unresolved navigation target: "${id}" (normalized: "${normalizedId}")`)
    }
    return {
      status: "unresolved",
      id,
      normalizedId,
      href: null,
      page: null,
      query: {},
      lockKey: null,
      reason: `No registered route for "${id}"`,
    }
  }

  const { page, query } = parseHrefParts(href)
  const lockKey = override?.lockKey !== undefined ? override.lockKey : fav?.parentId || fav?.id || page

  return {
    status: "ok",
    id,
    normalizedId,
    href,
    page,
    query,
    lockKey,
  }
}

export function isTargetModuleLocked(
  result: ResolvedNavResult,
  securitySettings?: Record<string, { isLocked?: boolean }>,
  unlockedModules?: string[]
): boolean {
  if (!result.lockKey || !securitySettings) return false
  if (unlockedModules?.includes(result.lockKey)) return false
  return Boolean(securitySettings[result.lockKey]?.isLocked)
}
