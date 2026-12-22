import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import { fetchGoogleTaskLists, getValidGoogleTasksAccessToken } from "@/lib/google-tasks-server"

export async function GET(req: Request) {
  try {
    const { supabase, userId } = await getAuthenticatedSupabase(req)
    const url = new URL(req.url)
    const includeLists = url.searchParams.get("lists") === "1"

    const { data: row, error } = await supabase
      .from("user_google_tasks_tokens")
      .select("expires_at, refresh_token")
      .eq("user_id", userId)
      .maybeSingle()

    if (error || !row) {
      return NextResponse.json({ connected: false, expired: false, lists: [] })
    }

    const isExpired = row.expires_at <= Date.now() && !row.refresh_token
    if (isExpired) {
      return NextResponse.json({ connected: true, expired: true, lists: [] })
    }

    if (!includeLists) {
      return NextResponse.json({ connected: true, expired: false })
    }

    const accessToken = await getValidGoogleTasksAccessToken(supabase, userId)
    const lists = await fetchGoogleTaskLists(accessToken)
    return NextResponse.json({ connected: true, expired: false, lists })
  } catch (error: any) {
    const expired = error?.code === "TOKEN_EXPIRED"
    return NextResponse.json(
      {
        connected: expired,
        expired,
        lists: [],
        error: error?.message || "Could not check Google Tasks status",
      },
      { status: expired ? 200 : error?.status || 500 }
    )
  }
}
