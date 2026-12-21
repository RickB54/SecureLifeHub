"use client"

import { supabase } from "@/lib/supabase"
import { isPrimaryOwnerEmail } from "@/lib/user-storage"
import {
  CORE_TILE_IDS,
  DASHBOARD_TILE_LABELS,
  MERGED_APP_PARENT_MAP,
  MERGED_CHILDREN_BY_PARENT,
  QUICK_TOOL_TILE_IDS,
  type DashboardTileId,
  type VisibleDashboardTileId,
} from "@/lib/dashboard-settings"

export type AppAccessLevel = "none" | "view" | "full"

export type ControlledAppId = DashboardTileId | "google-calendar-connection" | "bank-import"

export interface ControlledAppDef {
  id: ControlledAppId
  label: string
  group: "Core Apps" | "Quick Tools" | "Integrations"
  defaultLevel: AppAccessLevel
  parentId?: VisibleDashboardTileId
}

/**
 * Single source of truth for default access when a user has no explicit row in user_app_permissions.
 * - 22 apps allowed by default (Full control of the user's own private data).
 * - 4 apps denied by default: Media, Social Security & Medicare, App Dev Journal, AG Account Tracker
 *   (and any future app not listed below also defaults to "none").
 */
export const DEFAULT_ALLOWED_APP_IDS = new Set<string>([
  // Native (17 of 18; Media is excluded)
  "passwords",
  "financial-cards",
  "type-subscriptions",
  "type-vehicles",
  "type-business",
  "type-clients",
  "type-digital-life",
  "type-diary",
  "type-goals",
  "type-habits",
  "type-travel",
  "type-secure-notes",
  "type-budget",
  "type-bills",
  "type-assets",
  "security-audit",
  "contacts",
  "todo",
  // External (5 of 8; Social Security, App Dev Journal, AG Account Tracker are excluded)
  "type-health-records",
  "calendar",
  "secure-database",
  "type-gdft",
  "type-sticky-notes",
])

export const DEFAULT_VIEW_ONLY_APP_IDS = new Set<string>([
  "paintings",
])

export function getDefaultAppAccess(appId: string): AppAccessLevel {
  const norm = normalizeControlledAppId(appId)
  if (DEFAULT_ALLOWED_APP_IDS.has(norm)) return "full"
  if (DEFAULT_VIEW_ONLY_APP_IDS.has(norm)) return "view"
  return "none"
}

function buildGroupedApps(
  parentIds: readonly VisibleDashboardTileId[],
  group: "Core Apps" | "Quick Tools"
): ControlledAppDef[] {
  const out: ControlledAppDef[] = []
  for (const id of parentIds) {
    out.push({
      id,
      label: id === "type-social-security" ? "Social Security & Medicare" : DASHBOARD_TILE_LABELS[id] || id,
      group,
      defaultLevel: getDefaultAppAccess(id),
    })
    const children = MERGED_CHILDREN_BY_PARENT[id] || []
    for (const childId of children) {
      out.push({
        id: childId,
        label: DASHBOARD_TILE_LABELS[childId] || childId,
        group,
        defaultLevel: getDefaultAppAccess(childId),
        parentId: id,
      })
    }
  }
  return out
}

/**
 * Built directly from the Dashboard tile registry (Core Apps + merged sub-apps, Quick Tools + merged sub-apps = 26 apps).
 * Any future app added to CORE_TILE_IDS or QUICK_TOOL_TILE_IDS appears here automatically
 * and defaults to "none" until explicitly added to DEFAULT_ALLOWED_APP_IDS or granted per user.
 */
export const SLH_CONTROLLED_APPS: ControlledAppDef[] = [
  ...buildGroupedApps(CORE_TILE_IDS, "Core Apps"),
  ...buildGroupedApps(QUICK_TOOL_TILE_IDS, "Quick Tools"),
  {
    id: "google-calendar-connection",
    label: "Google Calendar connection",
    group: "Integrations",
    defaultLevel: "none",
  },
  {
    id: "bank-import",
    label: "Bank import (Budget Manager)",
    group: "Integrations",
    defaultLevel: "none",
  },
]

const CONTROLLED_ID_SET = new Set<string>(SLH_CONTROLLED_APPS.map((a) => a.id))

/**
 * Maps any page/route alias to its canonical Dashboard app ID.
 * Returns null for non-controlled system routes (dashboard, settings, help, etc.).
 */
export function normalizeControlledAppId(pageId: string): string {
  const map: Record<string, string> = {
    "type-logins": "passwords",
    "all-items": "passwords",
    "type-financial-cards": "financial-cards",
    "type-payment-cards": "financial-cards",
    subscriptions: "type-subscriptions",
    vehicles: "type-vehicles",
    "type-vehicle-docs": "type-vehicles",
    "type-maintenance": "type-vehicles",
    business: "type-business",
    clients: "type-clients",
    "digital-life": "type-digital-life",
    "type-social": "type-digital-life",
    "type-social-audit": "type-digital-life",
    diary: "type-diary",
    goals: "type-goals",
    habits: "type-habits",
    tasks: "todo",
    "type-tasks": "todo",
    media: "type-media",
    travel: "type-travel",
    "secure-notes": "type-secure-notes",
    budget: "type-budget",
    bills: "type-bills",
    assets: "type-assets",
    "social-security-app": "type-social-security",
    "type-secure-database": "secure-database",
    gdft: "type-gdft",
    "sticky-notes": "type-sticky-notes",
    // Health Hub sub-pages inherit Health ("type-health-records")
    "type-health-issues": "type-health-records",
    "type-condition-explorer": "type-health-records",
    "type-lab-results": "type-health-records",
    "type-health-ai": "type-health-records",
    "type-medications": "type-health-records",
    "type-vitals": "type-health-records",
    "type-health-diary": "type-health-records",
    "type-health-portals": "type-health-records",
    "type-doctors": "type-health-records",
    "type-medical": "type-health-records",
    "type-health-insurance": "type-health-records",
    "type-energy-mood": "type-health-records",
    "type-medical-snapshot": "type-health-records",
    "doctor-visit-hub": "type-health-records",
    "type-doctor-visit-hub": "type-health-records",
    "type-visit-hub-notes": "type-health-records",
    "type-visit-hub-letters": "type-health-records",
    "type-visit-hub-referrals": "type-health-records",
    "type-visit-hub-questions": "type-health-records",
    "type-visit-hub-summary": "type-health-records",
  }
  return map[pageId] || pageId
}

export function getControlledAppIdForPage(pageId: string): string | null {
  const norm = normalizeControlledAppId(pageId)
  return CONTROLLED_ID_SET.has(norm) ? norm : null
}

export interface UserAccessSnapshot {
  userId: string
  role: "admin" | "user"
  isAdmin: boolean
  mustChangePassword: boolean
  permissions: Record<string, AppAccessLevel>
  tablesReady: boolean
}

export interface AdminUserSummary {
  id: string
  email: string
  role: "admin" | "user"
  mustChangePassword: boolean
  disabled: boolean
  createdAt?: string
}

export interface AdminAccessOverview {
  users: AdminUserSummary[]
  permissionsByUser: Record<string, Record<string, AppAccessLevel>>
  tablesReady: boolean
  adminApiAvailable: boolean
  error: string | null
}

// Session-scoped caches (reset immediately on user switch / sign-out — zero polling)
let cachedUserSnapshot: UserAccessSnapshot | null = null
let cachedAdminOverview: AdminAccessOverview | null = null

export function resetAccessControlCache(): void {
  cachedUserSnapshot = null
  cachedAdminOverview = null
}

/**
 * Fetches the signed-in user's role and explicit app permission overrides ONCE per sign-in.
 */
export async function loadUserAccessControl(
  userId: string,
  email?: string | null,
  mustChangePassword = false,
  force = false
): Promise<UserAccessSnapshot> {
  if (
    !force &&
    cachedUserSnapshot &&
    cachedUserSnapshot.userId === userId &&
    cachedUserSnapshot.mustChangePassword === mustChangePassword
  ) {
    return cachedUserSnapshot
  }

  let role: "admin" | "user" = "user"
  let tablesReady = true
  const permissions: Record<string, AppAccessLevel> = {}

  try {
    const [roleRes, permRes] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
      supabase.from("user_app_permissions").select("app_id, access_level").eq("user_id", userId),
    ])

    if (roleRes.error) {
      const msg = roleRes.error.message || ""
      if (msg.includes("user_roles") && (msg.includes("does not exist") || msg.includes("schema cache"))) {
        tablesReady = false
        if (isPrimaryOwnerEmail(email)) role = "admin"
      }
    } else if (roleRes.data?.role === "admin") {
      role = "admin"
    }

    if (!permRes.error && Array.isArray(permRes.data)) {
      for (const row of permRes.data as Array<{ app_id: string; access_level: string }>) {
        if (row.access_level === "view" || row.access_level === "full" || row.access_level === "none") {
          permissions[normalizeControlledAppId(row.app_id)] = row.access_level
        }
      }
    } else if (permRes.error) {
      const msg = permRes.error.message || ""
      if (msg.includes("user_app_permissions") && (msg.includes("does not exist") || msg.includes("schema cache"))) {
        tablesReady = false
      }
    }
  } catch {
    tablesReady = false
    if (isPrimaryOwnerEmail(email)) role = "admin"
  }

  const snap: UserAccessSnapshot = {
    userId,
    role,
    isAdmin: role === "admin",
    mustChangePassword,
    permissions,
    tablesReady,
  }
  cachedUserSnapshot = snap
  return snap
}

/**
 * Resolves effective access for any app ID:
 * 1. If mustChangePassword is true -> ALWAYS "none" until password is changed.
 * 2. If Admin -> ALWAYS "full".
 * 3. If an explicit override row exists in user_app_permissions -> use it.
 *    If this app is a merged child without its own override, inherit its parent's override if present.
 *    If this app is a parent without an override and a legacy user had an override on its merged child, inherit cleanly.
 * 4. Otherwise -> use the single-place default map.
 */
export function resolveAppAccess(
  snapshot: UserAccessSnapshot | null,
  appId: string
): AppAccessLevel {
  if (!snapshot) return "none"
  if (snapshot.mustChangePassword) return "none"
  if (snapshot.isAdmin) return "full"
  const norm = normalizeControlledAppId(appId)
  if (norm in snapshot.permissions) {
    return snapshot.permissions[norm]
  }
  const mergedParent = MERGED_APP_PARENT_MAP[norm as DashboardTileId]
  if (mergedParent && mergedParent in snapshot.permissions) {
    return snapshot.permissions[mergedParent]
  }
  const mergedChildren = MERGED_CHILDREN_BY_PARENT[norm as VisibleDashboardTileId]
  if (mergedChildren) {
    for (const cid of mergedChildren) {
      if (cid in snapshot.permissions) {
        return snapshot.permissions[cid]
      }
    }
  }
  return getDefaultAppAccess(norm)
}

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  if (!token) throw new Error("You must be signed in.")
  return token
}

/**
 * Admin-only loader: fetched ONLY when Settings -> App Access Control is opened.
 * Tries the admin-verified server API route first (which also returns mustChangePassword & disabled status),
 * and falls back cleanly to the get_admin_user_list RPC if SUPABASE_SERVICE_ROLE_KEY is not yet configured.
 */
export async function loadAdminUsersAndPermissions(
  force = false,
  limit = 50
): Promise<AdminAccessOverview> {
  if (!force && cachedAdminOverview) {
    return cachedAdminOverview
  }

  // 1. Try server-verified Admin API route (provides full status incl. mustChangePassword & disabled)
  try {
    const token = await getAccessToken()
    const res = await fetch("/api/admin/users", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.ok) {
      const json = await res.json()
      const permsByUser: Record<string, Record<string, AppAccessLevel>> = {}
      for (const [uid, map] of Object.entries((json.permissionsByUser || {}) as Record<string, Record<string, string>>)) {
        permsByUser[uid] = {}
        for (const [appId, lvl] of Object.entries(map)) {
          if (lvl === "none" || lvl === "view" || lvl === "full") {
            permsByUser[uid][normalizeControlledAppId(appId)] = lvl
          }
        }
      }
      cachedAdminOverview = {
        users: json.users || [],
        permissionsByUser: permsByUser,
        tablesReady: true,
        adminApiAvailable: true,
        error: null,
      }
      return cachedAdminOverview
    }
  } catch {
    // Fall through to RPC fallback
  }

  // 2. Fallback to RPC + user_app_permissions (when SUPABASE_SERVICE_ROLE_KEY is not yet set)
  try {
    const rpcRes = await supabase.rpc("get_admin_user_list", { p_limit: limit })
    let users: AdminUserSummary[] = []
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      users = (rpcRes.data as any[]).map((u) => ({
        id: u.id,
        email: u.email || "(no email)",
        role: u.role === "admin" ? "admin" : "user",
        mustChangePassword: Boolean(u.must_change_password),
        disabled: Boolean(u.disabled),
      }))
    } else {
      const [profRes, roleRes] = await Promise.all([
        supabase.from("profiles").select("id, email").order("email", { ascending: true }).limit(limit),
        supabase.from("user_roles").select("user_id, role").limit(limit),
      ])
      if (profRes.error || roleRes.error) {
        return {
          users: [],
          permissionsByUser: {},
          tablesReady: false,
          adminApiAvailable: false,
          error: "Database setup required: run the App Access Control SQL migration in Supabase SQL Editor, then click Refresh.",
        }
      }
      const roleMap = new Map<string, "admin" | "user">()
      for (const r of (roleRes.data || []) as Array<{ user_id: string; role: string }>) {
        roleMap.set(r.user_id, r.role === "admin" ? "admin" : "user")
      }
      users = ((profRes.data || []) as Array<{ id: string; email?: string | null }>).map((p) => ({
        id: p.id,
        email: p.email || "(no email)",
        role: roleMap.get(p.id) || "user",
        mustChangePassword: false,
        disabled: false,
      }))
    }

    const permRes = await supabase
      .from("user_app_permissions")
      .select("user_id, app_id, access_level")
      .limit(limit * 30)

    if (permRes.error) {
      return {
        users,
        permissionsByUser: {},
        tablesReady: false,
        adminApiAvailable: false,
        error: "Database setup required: run the App Access Control SQL migration in Supabase SQL Editor, then click Refresh.",
      }
    }

    const permissionsByUser: Record<string, Record<string, AppAccessLevel>> = {}
    for (const row of (permRes.data || []) as Array<{ user_id: string; app_id: string; access_level: string }>) {
      if (!permissionsByUser[row.user_id]) permissionsByUser[row.user_id] = {}
      if (row.access_level === "none" || row.access_level === "view" || row.access_level === "full") {
        permissionsByUser[row.user_id][normalizeControlledAppId(row.app_id)] = row.access_level
      }
    }

    cachedAdminOverview = {
      users,
      permissionsByUser,
      tablesReady: true,
      adminApiAvailable: false,
      error: null,
    }
    return cachedAdminOverview
  } catch {
    return {
      users: [],
      permissionsByUser: {},
      tablesReady: false,
      adminApiAvailable: false,
      error: "Could not load App Access Control. Run the SQL migration in Supabase SQL Editor, then click Refresh.",
    }
  }
}

export async function setUserAppPermission(
  targetUserId: string,
  appId: string,
  accessLevel: AppAccessLevel,
  grantedByUserId: string
): Promise<void> {
  const normId = normalizeControlledAppId(appId)
  const { error } = await supabase.from("user_app_permissions").upsert(
    {
      user_id: targetUserId,
      app_id: normId,
      access_level: accessLevel,
      granted_by: grantedByUserId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,app_id" }
  )
  if (error) {
    throw new Error(error.message || "Could not update app permission.")
  }

  if (cachedAdminOverview) {
    if (!cachedAdminOverview.permissionsByUser[targetUserId]) {
      cachedAdminOverview.permissionsByUser[targetUserId] = {}
    }
    cachedAdminOverview.permissionsByUser[targetUserId][normId] = accessLevel
  }

  // When admin revokes Google Calendar connection, immediately delete that user's stored Google token
  if (normId === "google-calendar-connection" && accessLevel === "none") {
    try {
      const token = await getAccessToken()
      await fetch("/api/admin/users/revoke-google-calendar", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId: targetUserId }),
      })
    } catch {
      // Non-fatal if service role key is not yet configured; server routes still block access via RLS/permission check
    }
  }
}

export async function adminCreateUser(email: string, password: string): Promise<AdminUserSummary> {
  const token = await getAccessToken()
  const res = await fetch("/api/admin/users", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ email, password }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || "Could not create user.")
  cachedAdminOverview = null
  return json.user as AdminUserSummary
}

export async function adminResetUserPassword(userId: string, password: string): Promise<void> {
  const token = await getAccessToken()
  const res = await fetch("/api/admin/users/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ userId, password }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || "Could not reset password.")
  cachedAdminOverview = null
}

export async function adminToggleUserDisabled(userId: string, disable: boolean): Promise<void> {
  const token = await getAccessToken()
  const res = await fetch("/api/admin/users/toggle-disable", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ userId, disable }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || "Could not update account status.")
  cachedAdminOverview = null
}

export async function adminDeleteUser(
  userId: string,
  confirmEmail: string
): Promise<{ deletedEmail: string; deletedCounts: Record<string, number> }> {
  const token = await getAccessToken()
  const res = await fetch("/api/admin/users/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ userId, confirmEmail }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || "Could not delete user.")
  cachedAdminOverview = null
  return { deletedEmail: json.deletedEmail, deletedCounts: json.deletedCounts || {} }
}
