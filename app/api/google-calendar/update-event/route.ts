import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import { getValidAccessToken, invalidateUserCache } from "@/lib/google-calendar"
import { shouldBlockMedicationGoogleSync } from "@/lib/google-calendar-med-guard"

/**
 * Updates a linked Google Calendar event.
 * On 404 (event moved or deleted), searches fallbackCalendarIds for the same eventId.
 * If found in another calendar, patches it there and returns movedToCalendarId.
 * If not found anywhere, returns 404 { notFound: true } so UI can offer "Re-create in <calendar>".
 */
export async function PATCH(req: Request) {
  try {
    const { supabase, userId } = await getAuthenticatedSupabase(req)
    const body = await req.json()
    const {
      eventId,
      calendarId = "primary",
      fallbackCalendarIds = [],
      start,
      end,
      allDay = false,
      summary,
      location,
      description,
      includeMedicationReminders = false,
    } = body

    if (!eventId) {
      return NextResponse.json({ error: "eventId is required" }, { status: 400 })
    }

    if (shouldBlockMedicationGoogleSync(body, Boolean(includeMedicationReminders))) {
      return NextResponse.json(
        {
          error: "Medication reminders are excluded from Google Calendar by default.",
          blockedByMedGuard: true,
        },
        { status: 403 }
      )
    }

    const accessToken = await getValidAccessToken(supabase, userId)

    const patchPayload: any = {}
    if (summary !== undefined) patchPayload.summary = String(summary).trim() || "Doctor appointment"
    if (location !== undefined) patchPayload.location = location
    if (description !== undefined) patchPayload.description = description
    if (start) {
      if (allDay) {
        const startDay = String(start).slice(0, 10)
        const [y, m, d] = startDay.split("-").map(Number)
        const endDay = end ? String(end).slice(0, 10) : new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
        patchPayload.start = { date: startDay }
        patchPayload.end = { date: endDay }
      } else {
        const startDate = new Date(start)
        const endDate = end ? new Date(end) : new Date(startDate.getTime() + 60 * 60 * 1000)
        patchPayload.start = { dateTime: startDate.toISOString() }
        patchPayload.end = { dateTime: endDate.toISOString() }
      }
    }

    const tryPatch = async (targetCalId: string) => {
      return fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(targetCalId)}/events/${encodeURIComponent(eventId)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(patchPayload),
        }
      )
    }

    let res = await tryPatch(calendarId)
    let resolvedCalendarId = calendarId

    // On 404, search other selected calendars
    if (res.status === 404 && Array.isArray(fallbackCalendarIds) && fallbackCalendarIds.length > 0) {
      for (const altCalId of fallbackCalendarIds) {
        if (!altCalId || altCalId === calendarId) continue
        const altRes = await tryPatch(altCalId)
        if (altRes.ok) {
          res = altRes
          resolvedCalendarId = altCalId
          break
        }
      }
    }

    if (res.status === 404) {
      return NextResponse.json(
        {
          error: "Linked Google Calendar event was moved or deleted.",
          notFound: true,
        },
        { status: 404 }
      )
    }

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.error?.message || "Failed to update Google Calendar event" },
        { status: res.status }
      )
    }

    invalidateUserCache(userId)

    return NextResponse.json({
      success: true,
      calendarId: resolvedCalendarId,
      movedToCalendarId: resolvedCalendarId !== calendarId ? resolvedCalendarId : null,
      event: {
        id: data.id,
        summary: data.summary,
        start: data.start,
        end: data.end,
        htmlLink: data.htmlLink,
      },
    })
  } catch (error: any) {
    const isExpired = error.code === "TOKEN_EXPIRED"
    return NextResponse.json(
      { error: error.message || "Failed to update event", expired: isExpired },
      { status: isExpired ? 401 : 500 }
    )
  }
}
