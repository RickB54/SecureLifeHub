import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { verifySignedInCaller } from "@/lib/supabase-admin"

export async function POST(req: Request) {
  try {
    const { user, admin } = await verifySignedInCaller(req)
    const body = await req.json().catch(() => ({}))
    const currentPassword = String(body?.currentPassword || "")
    const newPassword = String(body?.newPassword || "")

    if (!currentPassword) {
      return NextResponse.json({ error: "Enter your temporary password." }, { status: 400 })
    }
    if (newPassword.length < 8) {
      return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 })
    }
    if (newPassword === currentPassword) {
      return NextResponse.json(
        { error: "New password must be different from your temporary password." },
        { status: 400 }
      )
    }

    // Verify temporary password against Supabase Auth before clearing flag
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
    const verifyClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { error: signInErr } = await verifyClient.auth.signInWithPassword({
      email: user.email || "",
      password: currentPassword,
    })
    if (signInErr) {
      return NextResponse.json({ error: "Temporary password is incorrect." }, { status: 400 })
    }

    const existingAppMeta = user.app_metadata || {}
    const { error: updErr } = await admin.auth.admin.updateUserById(user.id, {
      password: newPassword,
      app_metadata: {
        ...existingAppMeta,
        must_change_password: false,
      },
    })

    if (updErr) {
      return NextResponse.json({ error: updErr.message || "Could not update password." }, { status: 400 })
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json({ error: err?.message || "Server error" }, { status })
  }
}
