import { useEffect, useState } from "react"
import { supabase } from "./supabase"
import {
  getDefaultAppAccess,
  SLH_CONTROLLED_APPS,
  type AppAccessLevel,
} from "./app-access-control"

export type AppAccessGroup = "Health" | "Money" | "Home" | "Work" | "Personal"

export interface AppAccessItemDef {
  id: string
  label: string
  group: AppAccessGroup
  sensitive?: boolean
}

export const SENSITIVE_APP_IDS = new Set(["passwords", "type-health-records", "financial-cards"])

export const APP_ACCESS_GROUPS: readonly AppAccessGroup[] = [
  "Health",
  "Money",
  "Home",
  "Work",
  "Personal",
] as const

export const APP_ACCESS_CATALOG: AppAccessItemDef[] = [
  // Health
  { id: "type-health-records", label: "Health Hub", group: "Health", sensitive: true },
  { id: "type-gdft", label: "Gym Day Fit Tracker", group: "Health" },
  // Money
  { id: "financial-cards", label: "Financial Cards", group: "Money", sensitive: true },
  { id: "type-budget", label: "Budget Manager", group: "Money" },
  { id: "type-bills", label: "Bills", group: "Money" },
  { id: "type-subscriptions", label: "Subscriptions", group: "Money" },
  { id: "type-assets", label: "Assets", group: "Money" },
  { id: "type-social-security", label: "Social Security & Medicare", group: "Money" },
  // Home
  { id: "home-automation", label: "Home Automation", group: "Home" },
  { id: "type-vehicles", label: "Auto / Vehicles", group: "Home" },
  { id: "type-travel", label: "Travel", group: "Home" },
  // Work
  { id: "calendar", label: "Calendar", group: "Work" },
  { id: "todo", label: "To-Do", group: "Work" },
  { id: "type-goals", label: "Goals", group: "Work" },
  { id: "type-habits", label: "Habits", group: "Work" },
  { id: "type-business", label: "Business", group: "Work" },
  { id: "type-clients", label: "Clients", group: "Work" },
  { id: "secure-database", label: "Database", group: "Work" },
  { id: "type-app-dev-journal", label: "App Dev Journal", group: "Work" },
  { id: "type-ag-tracker", label: "AG Account Tracker", group: "Work" },
  // Personal
  { id: "passwords", label: "Vault", group: "Personal", sensitive: true },
  { id: "security-audit", label: "Security Audit", group: "Personal" },
  { id: "contacts", label: "Contacts", group: "Personal" },
  { id: "type-diary", label: "Diary", group: "Personal" },
  { id: "type-secure-notes", label: "Secure Notes", group: "Personal" },
  { id: "type-sticky-notes", label: "Sticky Notes", group: "Personal" },
  { id: "type-digital-life", label: "Digital Life", group: "Personal" },
  { id: "media", label: "Media", group: "Personal" },
  { id: "memories", label: "Memories", group: "Personal" },
  { id: "paintings", label: "Paintings", group: "Personal" },
]

export const USER_APP_ACCESS_CACHE_KEY = "slh_own_app_access_v1"
export const USER_APP_ACCESS_TTL_MS = 30 * 60 * 1000 // 30 minutes

export function isAppEnabledForUser(
  appId: string,
  disabledAppIds: readonly string[],
  isAdmin: boolean
): boolean {
  if (isAdmin) return true
  if (!disabledAppIds || disabledAppIds.length === 0) return true
  return !disabledAppIds.includes(appId)
}

export function computeDefaultDisabledApps(
  mode: "all" | "selected",
  allowedIds: readonly string[],
  allIds: readonly string[] = APP_ACCESS_CATALOG.map((a) => a.id)
): string[] {
  if (mode === "all") return []
  const allowedSet = new Set(allowedIds)
  return allIds.filter((id) => !allowedSet.has(id))
}

export function getEnabledAppCount(
  disabledAppIds: readonly string[],
  total: number = APP_ACCESS_CATALOG.length
): number {
  const disabledSet = new Set(disabledAppIds || [])
  return Math.max(0, total - disabledSet.size)
}

/**
 * Reads the signed-in user's own disabled app IDs ONCE per browser session (< 1 KB).
 * Cached in sessionStorage and re-read only after 30+ minutes away.
 * The admin account ignores this table and makes zero queries.
 */
export async function fetchOwnUserAppAccessOnce(
  userId: string,
  isAdmin: boolean,
  force = false
): Promise<string[]> {
  if (isAdmin || !userId || typeof window === "undefined") return []
  const now = Date.now()
  if (!force) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(USER_APP_ACCESS_CACHE_KEY) || "null")
      if (
        cached &&
        cached.userId === userId &&
        Array.isArray(cached.disabledAppIds) &&
        typeof cached.fetchedAt === "number" &&
        now - cached.fetchedAt < USER_APP_ACCESS_TTL_MS
      ) {
        return cached.disabledAppIds as string[]
      }
    } catch {}
  }

  try {
    const { data, error } = await supabase
      .from("user_app_access")
      .select("app_id,enabled")
      .eq("user_id", userId)

    if (error || !data) return []
    const disabledAppIds = (data as { app_id: string; enabled: boolean }[])
      .filter((r) => r.enabled === false)
      .map((r) => r.app_id)
    try {
      sessionStorage.setItem(
        USER_APP_ACCESS_CACHE_KEY,
        JSON.stringify({ userId, disabledAppIds, fetchedAt: now })
      )
    } catch {}
    return disabledAppIds
  } catch {
    return []
  }
}

/**
 * Admin batched write: saves all app access toggles for a user in ONE upsert (return=minimal, no .select()).
 */
export async function saveUserAppAccessBatch(
  userId: string,
  disabledAppIds: readonly string[],
  allIds: readonly string[] = APP_ACCESS_CATALOG.map((a) => a.id)
): Promise<boolean> {
  const disabledSet = new Set(disabledAppIds)
  const nowIso = new Date().toISOString()
  const rows = allIds.map((app_id) => ({
    user_id: userId,
    app_id,
    enabled: !disabledSet.has(app_id),
    updated_at: nowIso,
  }))
  const { error } = await supabase
    .from("user_app_access")
    .upsert(rows, { onConflict: "user_id,app_id" })
  return !error
}

/**
 * Shared hook returning ONE helper isEnabled(appId) fed by the user's cached access list.
 * Read once per session; admin always returns true.
 */
export function useUserAppAccess(userId?: string | null, isAdmin = false) {
  const [disabledAppIds, setDisabledAppIds] = useState<string[]>([])
  const [loaded, setLoaded] = useState(isAdmin)

  useEffect(() => {
    if (isAdmin) {
      setDisabledAppIds([])
      setLoaded(true)
      return
    }
    if (!userId) {
      setLoaded(false)
      return
    }
    let active = true
    void fetchOwnUserAppAccessOnce(userId, false).then((list) => {
      if (!active) return
      setDisabledAppIds(list)
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [userId, isAdmin])

  const isEnabled = (appId: string): boolean => {
    if (isAdmin) return true
    if (!loaded) return false // hide restricted apps while loading (no flash)
    return isAppEnabledForUser(appId, disabledAppIds, false)
  }

  return { disabledAppIds, loaded, isEnabled }
}

export interface UserAppAccessEntry {
  id: string
  label: string
  level: AppAccessLevel
}

export interface UserAppAccessSummary {
  isAdmin: boolean
  full: UserAppAccessEntry[]
  view: UserAppAccessEntry[]
  none: UserAppAccessEntry[]
  totalAllowed: number
  viewCount: number
  totalApps: number
}

/**
 * ONE shared helper returning effective access levels (Full control / View only / No access)
 * from the real enforced source of truth (SLH_CONTROLLED_APPS + DEFAULT_ALLOWED_APP_IDS + explicit overrides).
 * Zero network requests; works from data already loaded by App Access Control or Check now.
 */
export function getUserAppAccess(
  userId: string,
  opts: {
    isAdmin?: boolean
    overrides?: Record<string, AppAccessLevel>
    disabledAppIds?: readonly string[]
  } = {}
): UserAppAccessSummary {
  const isAdmin = Boolean(opts.isAdmin)
  const full: UserAppAccessEntry[] = []
  const view: UserAppAccessEntry[] = []
  const none: UserAppAccessEntry[] = []
  const disabledSet = new Set(opts.disabledAppIds || [])

  for (const app of SLH_CONTROLLED_APPS) {
    let level: AppAccessLevel
    if (isAdmin) {
      level = "full"
    } else if (opts.overrides && app.id in opts.overrides) {
      level = opts.overrides[app.id]
    } else if (disabledSet.has(app.id)) {
      level = "none"
    } else {
      level = getDefaultAppAccess(app.id)
    }
    const entry: UserAppAccessEntry = { id: app.id, label: app.label, level }
    if (level === "full") full.push(entry)
    else if (level === "view") view.push(entry)
    else none.push(entry)
  }

  return {
    isAdmin,
    full,
    view,
    none,
    totalAllowed: full.length + view.length,
    viewCount: view.length,
    totalApps: SLH_CONTROLLED_APPS.length,
  }
}
