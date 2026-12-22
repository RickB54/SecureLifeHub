import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import { exchangeCodeForTokens } from "@/lib/google-calendar"
import { getGoogleTasksRedirectUri } from "@/lib/google-tasks-server"

export async function POST(req: Request) {
  try {
    const { supabase, userId } = await getAuthenticatedSupabase(req)
    const body = await req.json().catch(() => ({}))
    const code = String(body?.code || "").trim()
    if (!code) {
      return NextResponse.json({ error: "Missing OAuth authorization code" }, { status: 400 })
    }

    const url = new URL(req.url)
    const redirectUri = getGoogleTasksRedirectUri(url.origin)
    const tokens = await exchangeCodeForTokens(code, redirectUri)
    const expiresAt = Date.now() + tokens.expires_in * 1000

    const { error: dbError } = await supabase.from("user_google_tasks_tokens").upsert(
      {
        user_id: userId,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: expiresAt,
        scope: tokens.scope,
        token_type: tokens.token_type,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )

    if (dbError) {
      return NextResponse.json(
        { error: `Failed to store Google Tasks connection: ${dbError.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true, connected: true })
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to connect Google Tasks" },
      { status: error?.status || 500 }
    )
  }
}
