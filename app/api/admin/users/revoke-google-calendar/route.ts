import { NextResponse } from "next/server"
import { getSupabaseAdmin, verifyAdminCaller } from "@/lib/supabase-admin"
import { invalidateUserCache } from "@/lib/google-calendar"

/**
 * POST /api/admin/users/revoke-google-calendar
 * Admin-verified route: immediately deletes a user's stored Google Calendar OAuth token
 * and clears their server-side Google Calendar cache when permission is revoked.
 */
export async function POST(req: Request) {
  try {
    await verifyAdminCaller(req)
    const body = await req.json().catch(() => ({}))
    const userId = String(body?.userId || "").trim()
    if (!userId) {
      return NextResponse.json({ error: "Target userId is required." }, { status: 400 })
    }

    const admin = getSupabaseAdmin()
    const { error } = await admin.from("user_google_tokens").delete().eq("user_id", userId)
    invalidateUserCache(userId)

    if (error && !error.message?.includes("does not exist")) {
      return NextResponse.json({ error: error.message || "Failed to revoke Google token." }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json(
      { error: err?.message || "Failed to revoke Google Calendar token." },
      { status }
    )
  }
}
