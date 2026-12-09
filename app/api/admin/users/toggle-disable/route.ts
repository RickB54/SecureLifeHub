import { NextResponse } from "next/server"
import { isTargetUserAdmin, verifyAdminCaller } from "@/lib/supabase-admin"

export async function POST(req: Request) {
  try {
    const { admin } = await verifyAdminCaller(req)
    const body = await req.json().catch(() => ({}))
    const userId = String(body?.userId || "").trim()
    const disable = Boolean(body?.disable)

    if (!userId) {
      return NextResponse.json({ error: "Missing userId." }, { status: 400 })
    }

    const { data: targetData, error: getErr } = await admin.auth.admin.getUserById(userId)
    if (getErr || !targetData?.user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 })
    }

    if (await isTargetUserAdmin(admin, userId, targetData.user.email)) {
      return NextResponse.json(
        { error: "Admin accounts cannot be disabled." },
        { status: 403 }
      )
    }

    const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: disable ? "876000h" : "none",
    })

    if (updErr) {
      return NextResponse.json({ error: updErr.message || "Could not update user status." }, { status: 400 })
    }

    return NextResponse.json({ ok: true, disabled: disable })
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json({ error: err?.message || "Server error" }, { status })
  }
}
