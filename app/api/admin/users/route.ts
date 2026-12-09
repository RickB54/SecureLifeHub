import { NextResponse } from "next/server"
import { verifyAdminCaller } from "@/lib/supabase-admin"

export async function GET(req: Request) {
  try {
    const { admin } = await verifyAdminCaller(req)
    const { data: listData, error: listError } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 50,
    })
    if (listError) {
      return NextResponse.json({ error: "Could not load users." }, { status: 500 })
    }

    const [roleRes, permRes] = await Promise.all([
      admin.from("user_roles").select("user_id, role").limit(200),
      admin.from("user_app_permissions").select("user_id, app_id, access_level").limit(2000),
    ])

    const roleMap = new Map<string, "admin" | "user">()
    for (const r of (roleRes.data || []) as Array<{ user_id: string; role: string }>) {
      roleMap.set(r.user_id, r.role === "admin" ? "admin" : "user")
    }

    const permissionsByUser: Record<string, Record<string, string>> = {}
    for (const p of (permRes.data || []) as Array<{ user_id: string; app_id: string; access_level: string }>) {
      if (!permissionsByUser[p.user_id]) permissionsByUser[p.user_id] = {}
      permissionsByUser[p.user_id][p.app_id] = p.access_level
    }

    const now = Date.now()
    const users = (listData?.users || [])
      .map((u) => {
        const bannedUntil = (u as any).banned_until ? new Date((u as any).banned_until).getTime() : 0
        return {
          id: u.id,
          email: u.email || "(no email)",
          role: roleMap.get(u.id) || "user",
          mustChangePassword: Boolean(u.app_metadata?.must_change_password),
          disabled: bannedUntil > now,
          createdAt: u.created_at,
        }
      })
      .sort((a, b) => a.email.localeCompare(b.email))

    return NextResponse.json({ users, permissionsByUser })
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json({ error: err?.message || "Server error" }, { status })
  }
}

export async function POST(req: Request) {
  try {
    const { admin } = await verifyAdminCaller(req)
    const body = await req.json().catch(() => ({}))
    const email = String(body?.email || "").trim().toLowerCase()
    const tempPassword = String(body?.password || "")

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 })
    }
    if (tempPassword.length < 8) {
      return NextResponse.json({ error: "Temporary password must be at least 8 characters." }, { status: 400 })
    }

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      app_metadata: {
        must_change_password: true,
      },
    })

    if (error || !data?.user) {
      return NextResponse.json(
        { error: error?.message || "Could not create user account." },
        { status: 400 }
      )
    }

    // Ensure profile & default user role row exist (non-blocking if trigger already ran)
    await admin
      .from("profiles")
      .upsert({ id: data.user.id, email, updated_at: new Date().toISOString() }, { onConflict: "id" })
      .then(() => {})

    return NextResponse.json({
      user: {
        id: data.user.id,
        email: data.user.email || email,
        role: "user",
        mustChangePassword: true,
        disabled: false,
        createdAt: data.user.created_at,
      },
    })
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json({ error: err?.message || "Server error" }, { status })
  }
}
