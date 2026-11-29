import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import { getValidAccessToken, invalidateUserCache } from "@/lib/google-calendar"

/**
 * Deletes a linked Google Calendar event (only called when user explicitly opts in).
 * On 404, optionally checks fallbackCalendarIds before succeeding silently.
 */
export async function DELETE(req: Request) {
  try {
    const { supabase, userId } = await getAuthenticatedSupabase(req)
    const body = await req.json().catch(() => ({}))
    const {
      eventId,
      calendarId = "primary",
      fallbackCalendarIds = [],
    } = body as {
      eventId?: string
      calendarId?: string
      fallbackCalendarIds?: string[]
    }

    if (!eventId) {
      return NextResponse.json({ error: "eventId is required" }, { status: 400 })
    }

    const accessToken = await getValidAccessToken(supabase, userId)

    const tryDelete = async (targetCalId: string) => {
      return fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(targetCalId)}/events/${encodeURIComponent(eventId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      )
    }

    let res = await tryDelete(calendarId)
    if (res.status === 404 && Array.isArray(fallbackCalendarIds) && fallbackCalendarIds.length > 0) {
      for (const altCalId of fallbackCalendarIds) {
        if (!altCalId || altCalId === calendarId) continue
        const altRes = await tryDelete(altCalId)
        if (altRes.ok || altRes.status === 204 || altRes.status === 410) {
          res = altRes
          break
        }
      }
    }

    // 204 No Content, 404 Not Found, or 410 Gone all mean the event is no longer in Google
    if (res.ok || res.status === 204 || res.status === 404 || res.status === 410) {
      invalidateUserCache(userId)
      return NextResponse.json({
        success: true,
        alreadyGone: res.status === 404 || res.status === 410,
      })
    }

    const data = await res.json().catch(() => ({}))
    return NextResponse.json(
      { error: data?.error?.message || "Failed to delete Google Calendar event" },
      { status: res.status }
    )
  } catch (error: any) {
    const isExpired = error.code === "TOKEN_EXPIRED"
    return NextResponse.json(
      { error: error.message || "Failed to delete Google Calendar event", expired: isExpired },
      { status: isExpired ? 401 : 500 }
    )
  }
}
