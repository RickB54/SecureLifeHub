import { NextResponse } from "next/server"
import { isTargetUserAdmin, verifyAdminCaller } from "@/lib/supabase-admin"

export async function POST(req: Request) {
  try {
    const { admin } = await verifyAdminCaller(req)
    const body = await req.json().catch(() => ({}))
    const userId = String(body?.userId || "").trim()
    const newTempPassword = String(body?.password || "")

    if (!userId) {
      return NextResponse.json({ error: "Missing userId." }, { status: 400 })
    }
    if (newTempPassword.length < 8) {
      return NextResponse.json({ error: "Temporary password must be at least 8 characters." }, { status: 400 })
    }

    const { data: targetData, error: getErr } = await admin.auth.admin.getUserById(userId)
    if (getErr || !targetData?.user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 })
    }

    if (await isTargetUserAdmin(admin, userId, targetData.user.email)) {
      return NextResponse.json(
        { error: "Admin passwords cannot be reset from this panel." },
        { status: 403 }
      )
    }

    const existingAppMeta = targetData.user.app_metadata || {}
    const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
      password: newTempPassword,
      app_metadata: {
        ...existingAppMeta,
        must_change_password: true,
      },
    })

    if (updErr) {
      return NextResponse.json({ error: updErr.message || "Could not reset password." }, { status: 400 })
    }

    return NextResponse.json({ ok: true, mustChangePassword: true })
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json({ error: err?.message || "Server error" }, { status })
  }
}
