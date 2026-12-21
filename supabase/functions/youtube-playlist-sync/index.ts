// Supabase Edge Function: youtube-playlist-sync
// Admin-only YouTube Data API v3 playlist sync.
// Verifies caller JWT email === rberube54@gmail.com AND email_confirmed_at IS NOT NULL.
// Reads YOUTUBE_API_KEY from Supabase Edge Function Secrets (never exposed to browser or logs).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const ADMIN_EMAIL = "rberube54@gmail.com"
const MAX_PAGES = 40 // Up to 2,000 videos per playlist

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  })
}

function extractPlaylistId(raw: string): string | null {
  const trimmed = String(raw || "").trim()
  if (!trimmed) return null
  if (/^(PL|UU|LL|FL|OL|RD)[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) return trimmed
  try {
    const u = new URL(trimmed)
    const list = u.searchParams.get("list")
    if (list && /^[a-zA-Z0-9_-]{10,120}$/.test(list)) return list
  } catch {}
  return null
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || ""
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || ""
  const ytKey = Deno.env.get("YOUTUBE_API_KEY") || ""

  if (!supabaseUrl || !anonKey) {
    return json({ error: "Supabase server configuration missing" }, 500)
  }

  // Strict admin verification: JWT email === rberube54@gmail.com AND confirmed
  const authHeader = req.headers.get("Authorization") || ""
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: userData, error: userErr } = await callerClient.auth.getUser()
  const caller = userData?.user
  if (
    userErr ||
    !caller ||
    String(caller.email || "").toLowerCase() !== ADMIN_EMAIL ||
    !caller.email_confirmed_at
  ) {
    return json({ error: "Forbidden: admin access required" }, 403)
  }

  if (!ytKey) {
    return json(
      {
        error:
          "YOUTUBE_API_KEY secret is not set in Supabase Edge Functions. Add YOUTUBE_API_KEY in Supabase Dashboard > Edge Functions > Secrets.",
      },
      503
    )
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return json({ error: "Invalid JSON body" }, 400)
  }

  const playlistId = extractPlaylistId(body?.playlistInput || body?.playlistId || "")
  if (!playlistId) {
    return json({ error: "Provide a valid YouTube playlist URL or playlist ID." }, 400)
  }

  const videos: Array<{
    id: string
    title: string
    thumbnail_id: string
    published_at: string | null
    position: number
  }> = []
  const seen = new Set<string>()

  let pageToken = ""
  let pages = 0

  try {
    do {
      pages++
      const qs = new URLSearchParams({
        part: "snippet,status",
        maxResults: "50",
        playlistId,
        key: ytKey,
      })
      if (pageToken) qs.set("pageToken", pageToken)

      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?${qs.toString()}`
      )
      if (!res.ok) {
        const status = res.status
        return json(
          {
            error:
              status === 404
                ? "YouTube playlist not found or is private."
                : status === 403
                  ? "YouTube API rejected the request (check quota or YOUTUBE_API_KEY permissions)."
                  : `YouTube API returned HTTP ${status}.`,
          },
          status >= 400 && status < 500 ? status : 502
        )
      }

      const data = await res.json()
      const rawItems = Array.isArray(data?.items) ? data.items : []
      for (const item of rawItems) {
        const privacy = item?.status?.privacyStatus
        if (privacy && privacy !== "public" && privacy !== "unlisted") continue
        const videoId = String(item?.snippet?.resourceId?.videoId || "").trim()
        if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) continue
        if (seen.has(videoId)) continue

        const title = String(item?.snippet?.title || "").trim()
        if (title === "Deleted video" || title === "Private video") continue

        seen.add(videoId)
        const publishedRaw = String(
          item?.contentDetails?.videoPublishedAt || item?.snippet?.publishedAt || ""
        )
        const publishedAt = /^\d{4}-\d{2}-\d{2}/.test(publishedRaw)
          ? publishedRaw.slice(0, 10)
          : null

        videos.push({
          id: videoId,
          title: title || `YouTube ${videoId}`,
          thumbnail_id: videoId,
          published_at: publishedAt,
          position: typeof item?.snippet?.position === "number" ? item.snippet.position : videos.length,
        })
      }

      pageToken = typeof data?.nextPageToken === "string" ? data.nextPageToken : ""
    } while (pageToken && pages < MAX_PAGES)
  } catch {
    return json({ error: "Failed to contact YouTube Data API." }, 502)
  }

  return json({
    playlistId,
    total: videos.length,
    pagesFetched: pages,
    syncedAt: new Date().toISOString(),
    videos,
  })
})
