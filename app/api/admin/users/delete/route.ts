import { NextResponse } from "next/server"
import { isTargetUserAdmin, verifyAdminCaller } from "@/lib/supabase-admin"

const USER_TABLES = [
  "vault_items",
  "folders",
  "exercises",
  "gyms",
  "workouts",
  "scheduled_workouts",
  "saved_workout_templates",
  "custom_plans",
  "body_measurements",
  "health_metrics",
  "ss_documents",
  "app_settings",
  "user_app_permissions",
  "user_roles",
]

export async function POST(req: Request) {
  try {
    const { adminUser, admin } = await verifyAdminCaller(req)
    const body = await req.json().catch(() => ({}))
    const userId = String(body?.userId || "").trim()
    const confirmEmail = String(body?.confirmEmail || "").trim().toLowerCase()

    if (!userId || !confirmEmail) {
      return NextResponse.json({ error: "User ID and typed email confirmation are required." }, { status: 400 })
    }

    if (userId === adminUser.id) {
      return NextResponse.json({ error: "You cannot delete your own admin account." }, { status: 403 })
    }

    const { data: targetData, error: getErr } = await admin.auth.admin.getUserById(userId)
    if (getErr || !targetData?.user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 })
    }

    const targetEmail = String(targetData.user.email || "").trim().toLowerCase()
    if (targetEmail !== confirmEmail) {
      return NextResponse.json({ error: "Typed email does not match the selected user." }, { status: 400 })
    }

    if (await isTargetUserAdmin(admin, userId, targetEmail)) {
      return NextResponse.json({ error: "Admin accounts cannot be deleted." }, { status: 403 })
    }

    // Count & delete user's rows across tables before deleting auth user
    const deletedCounts: Record<string, number> = {}
    for (const tbl of USER_TABLES) {
      try {
        const { count } = await admin
          .from(tbl)
          .select("user_id", { count: "exact", head: true })
          .eq("user_id", userId)
        if (typeof count === "number" && count > 0) {
          deletedCounts[tbl] = count
        }
        await admin.from(tbl).delete().eq("user_id", userId)
      } catch {
        // Table may not exist in all environments
      }
    }

    // Delete profile row & auth user (cascades any remaining FK-linked rows)
    try {
      await admin.from("profiles").delete().eq("id", userId)
    } catch {}

    const { error: delErr } = await admin.auth.admin.deleteUser(userId)
    if (delErr) {
      return NextResponse.json({ error: delErr.message || "Could not delete auth account." }, { status: 400 })
    }

    return NextResponse.json({ ok: true, deletedEmail: targetEmail, deletedCounts })
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json({ error: err?.message || "Server error" }, { status })
  }
}
