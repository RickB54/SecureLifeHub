import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import { getGoogleTasksAuthUrl, getGoogleTasksRedirectUri } from "@/lib/google-tasks-server"

export async function GET(req: Request) {
  try {
    const { userId } = await getAuthenticatedSupabase(req)
    const url = new URL(req.url)
    const redirectUri = getGoogleTasksRedirectUri(url.origin)

    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return NextResponse.json(
        {
          error: "Google OAuth credentials are not configured.",
          needsConfig: true,
          redirectUri,
        },
        { status: 400 }
      )
    }

    const authUrl = getGoogleTasksAuthUrl(redirectUri, userId)
    return NextResponse.json({ url: authUrl, redirectUri })
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to generate Google Tasks OAuth URL" },
      { status: error?.status || 401 }
    )
  }
}
