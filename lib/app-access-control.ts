"use client"

import { supabase } from "@/lib/supabase"
import { isPrimaryOwnerEmail } from "@/lib/user-storage"

export type AppAccessLevel = "none" | "view" | "full"

export interface ControlledAppDef {
  id: string
  label: string
  category: string
}

export const SLH_CONTROLLED_APPS: ControlledAppDef[] = [
  { id: "passwords", label: "Password Vault", category: "Vault & Security" },
  { id: "type-gdft", label: "Gym Day Fit Tracker (GDFT)", category: "Health & Fitness" },
  { id: "type-health-records", label: "Health Hub", category: "Health & Fitness" },
  { id: "type-social-security", label: "Social Security & Medicare", category: "Finance & Benefits" },
  { id: "calendar", label: "Central Calendar", category: "Productivity" },
  { id: "type-app-dev-journal", label: "App Development Journal", category: "Developer Tools" },
  { id: "type-ag-tracker", label: "AG Account Tracker", category: "Developer Tools" },
  { id: "type-subscriptions", label: "Subscriptions & Paid Services", category: "Finance & Benefits" },
  { id: "type-financial-cards", label: "Financial Cards", category: "Finance & Benefits" },
  { id: "type-budget", label: "Budget", category: "Finance & Benefits" },
  { id: "type-goals", label: "Goals & Timeline", category: "Productivity" },
  { id: "type-tasks", label: "Tasks", category: "Productivity" },
  { id: "sticky-notes", label: "Sticky Notes", category: "Productivity" },
  { id: "type-secure-database", label: "Secure Databases", category: "Vault & Security" },
]

export interface UserAccessSnapshot {
  userId: string
  role: "admin" | "user"
  isAdmin: boolean
  permissions: Record<string, AppAccessLevel>
  tablesReady: boolean
}

export interface AdminUserSummary {
  id: string
  email: string
  username?: string | null
  role: "admin" | "user"
}

export interface AdminAccessOverview {
  users: AdminUserSummary[]
  permissionsByUser: Record<string, Record<string, AppAccessLevel>>
  tablesReady: boolean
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
 * Fetches the signed-in user's role and app permissions ONCE per sign-in and caches them.
 * Selects only the needed columns (minimal egress).
 */
export async function loadUserAccessControl(
  userId: string,
  email?: string | null,
  force = false
): Promise<UserAccessSnapshot> {
  if (!force && cachedUserSnapshot && cachedUserSnapshot.userId === userId) {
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
        // Safe pre-migration fallback only for primary owner so existing account never breaks
        if (isPrimaryOwnerEmail(email)) role = "admin"
      }
    } else if (roleRes.data?.role === "admin") {
      role = "admin"
    }

    if (!permRes.error && Array.isArray(permRes.data)) {
      for (const row of permRes.data as Array<{ app_id: string; access_level: string }>) {
        if (row.access_level === "view" || row.access_level === "full" || row.access_level === "none") {
          permissions[row.app_id] = row.access_level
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
    permissions,
    tablesReady,
  }
  cachedUserSnapshot = snap
  return snap
}

/**
 * Returns the effective access level for a given app ID.
 * - Admin always has "full".
 * - Non-admin defaults to "none" unless explicitly granted in user_app_permissions.
 */
export function resolveAppAccess(
  snapshot: UserAccessSnapshot | null,
  appId: string
): AppAccessLevel {
  if (!snapshot) return "none"
  if (snapshot.isAdmin) return "full"
  // Normalize aliases (e.g. type-logins -> passwords, social-security-app -> type-social-security)
  const normalizedId =
    appId === "type-logins" || appId === "all-items"
      ? "passwords"
      : appId === "social-security-app"
      ? "type-social-security"
      : appId === "gdft"
      ? "type-gdft"
      : appId
  return snapshot.permissions[normalizedId] || "none"
}

/**
 * Admin-only loader: fetched ONLY when Settings -> App Access Control is opened.
 * Uses small limit & narrow column projections, cached for the session.
 */
export async function loadAdminUsersAndPermissions(
  force = false,
  limit = 50
): Promise<AdminAccessOverview> {
  if (!force && cachedAdminOverview) {
    return cachedAdminOverview
  }

  try {
    const [profRes, roleRes, permRes] = await Promise.all([
      supabase.from("profiles").select("id, email, username").order("email", { ascending: true }).limit(limit),
      supabase.from("user_roles").select("user_id, role").limit(limit),
      supabase.from("user_app_permissions").select("user_id, app_id, access_level").limit(limit * 20),
    ])

    if (profRes.error || roleRes.error || permRes.error) {
      const msg =
        profRes.error?.message || roleRes.error?.message || permRes.error?.message || "Could not load access control data."
      const missing = msg.includes("does not exist") || msg.includes("schema cache")
      return {
        users: [],
        permissionsByUser: {},
        tablesReady: !missing,
        error: msg,
      }
    }

    const roleMap = new Map<string, "admin" | "user">()
    for (const r of (roleRes.data || []) as Array<{ user_id: string; role: string }>) {
      roleMap.set(r.user_id, r.role === "admin" ? "admin" : "user")
    }

    const users: AdminUserSummary[] = ((profRes.data || []) as Array<{ id: string; email?: string | null; username?: string | null }>).map(
      (p) => ({
        id: p.id,
        email: p.email || "(no email)",
        username: p.username || null,
        role: roleMap.get(p.id) || "user",
      })
    )

    const permissionsByUser: Record<string, Record<string, AppAccessLevel>> = {}
    for (const row of (permRes.data || []) as Array<{ user_id: string; app_id: string; access_level: string }>) {
      if (!permissionsByUser[row.user_id]) permissionsByUser[row.user_id] = {}
      if (row.access_level === "none" || row.access_level === "view" || row.access_level === "full") {
        permissionsByUser[row.user_id][row.app_id] = row.access_level
      }
    }

    cachedAdminOverview = {
      users,
      permissionsByUser,
      tablesReady: true,
      error: null,
    }
    return cachedAdminOverview
  } catch (err: any) {
    return {
      users: [],
      permissionsByUser: {},
      tablesReady: false,
      error: err?.message || "Failed to load App Access Control.",
    }
  }
}

export async function setUserAppPermission(
  targetUserId: string,
  appId: string,
  accessLevel: AppAccessLevel,
  grantedByUserId: string
): Promise<void> {
  const { error } = await supabase.from("user_app_permissions").upsert(
    {
      user_id: targetUserId,
      app_id: appId,
      access_level: accessLevel,
      granted_by: grantedByUserId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,app_id" }
  )
  if (error) {
    throw new Error(error.message || "Could not update app permission.")
  }

  // Update session cache immediately without re-querying
  if (cachedAdminOverview) {
    if (!cachedAdminOverview.permissionsByUser[targetUserId]) {
      cachedAdminOverview.permissionsByUser[targetUserId] = {}
    }
    cachedAdminOverview.permissionsByUser[targetUserId][appId] = accessLevel
  }
}
