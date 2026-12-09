import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js"

export const PRIMARY_ADMIN_EMAIL = "rberube54@gmail.com"

export function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error(
      "Server configuration missing: add SUPABASE_SERVICE_ROLE_KEY to .env.local and your hosting environment."
    )
  }
  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization")
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null
  return authHeader.slice(7).trim() || null
}

/**
 * Verifies the caller's Supabase JWT on the server.
 */
export async function verifySignedInCaller(req: Request): Promise<{
  user: User
  admin: SupabaseClient
}> {
  const token = extractBearerToken(req)
  if (!token) {
    throw Object.assign(new Error("Authentication required."), { status: 401 })
  }
  const admin = getSupabaseAdmin()
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data?.user) {
    throw Object.assign(new Error("Invalid or expired session."), { status: 401 })
  }
  return { user: data.user, admin }
}

/**
 * Verifies the caller's JWT AND confirms role === 'admin' in public.user_roles on the server.
 * Never trusts any client-supplied flag.
 */
export async function verifyAdminCaller(req: Request): Promise<{
  adminUser: User
  admin: SupabaseClient
}> {
  const { user, admin } = await verifySignedInCaller(req)
  const { data: roleRow, error: roleError } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle()

  if (roleError || roleRow?.role !== "admin") {
    throw Object.assign(new Error("Forbidden: Admin role required."), { status: 403 })
  }

  return { adminUser: user, admin }
}

export async function isTargetUserAdmin(admin: SupabaseClient, userId: string, email?: string | null): Promise<boolean> {
  if (String(email || "").trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) return true
  const { data } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle()
  return data?.role === "admin"
}
