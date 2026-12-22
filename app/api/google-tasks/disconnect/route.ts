import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import { revokeToken } from "@/lib/google-calendar"

export async function POST(req: Request) {
  try {
    const { supabase, userId } = await getAuthenticatedSupabase(req)
    const { data: tokenRow } = await supabase
      .from("user_google_tasks_tokens")
      .select("access_token, refresh_token")
      .eq("user_id", userId)
      .maybeSingle()

    if (tokenRow) {
      const tokenToRevoke = tokenRow.refresh_token || tokenRow.access_token
      if (tokenToRevoke) {
        await revokeToken(tokenToRevoke)
      }
      await supabase.from("user_google_tasks_tokens").delete().eq("user_id", userId)
    }

    return NextResponse.json({ success: true, connected: false })
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to disconnect Google Tasks" },
      { status: error?.status || 500 }
    )
  }
}
