import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import { getValidAccessToken, invalidateUserCache } from "@/lib/google-calendar"
import { isMedicationCalendarEvent, shouldBlockMedicationGoogleSync } from "@/lib/google-calendar-med-guard"

export async function POST(req: Request) {
  try {
    const { supabase, userId } = await getAuthenticatedSupabase(req)
    const body = await req.json()
    const {
      start,
      end,
      allDay = false,
      calendarId = "primary",
      summary,
      location,
      description,
      reminders,
      isMedical = false,
      includeDetails = false,
      includeMedicationReminders = false,
    } = body

    if (!start) {
      return NextResponse.json({ error: "Start time is required" }, { status: 400 })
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

    // For medical events without includeDetails checked, keep strictly generic title
    const safeSummary =
      isMedical && !includeDetails
        ? "Doctor appointment"
        : (summary && String(summary).trim()) || "Doctor appointment"

    let eventStart: { date?: string; dateTime?: string }
    let eventEnd: { date?: string; dateTime?: string }

    if (allDay) {
      // All-day events use YYYY-MM-DD directly with zero timezone shift
      const startDay = String(start).slice(0, 10)
      let endDay = end ? String(end).slice(0, 10) : startDay
      if (endDay <= startDay) {
        const [y, m, d] = startDay.split("-").map(Number)
        const next = new Date(Date.UTC(y, m - 1, d + 1))
        endDay = next.toISOString().slice(0, 10)
      }
      eventStart = { date: startDay }
      eventEnd = { date: endDay }
    } else {
      const startDate = new Date(start)
      const endDate = end ? new Date(end) : new Date(startDate.getTime() + 60 * 60 * 1000)
      eventStart = { dateTime: startDate.toISOString() }
      eventEnd = { dateTime: endDate.toISOString() }
    }

    const eventPayload: any = {
      summary: safeSummary,
      start: eventStart,
      end: eventEnd,
    }

    if (!isMedical || includeDetails) {
      if (location && String(location).trim()) eventPayload.location = String(location).trim()
      if (description && String(description).trim()) eventPayload.description = String(description).trim()
    }

    // Tag app-created medication events so "Remove medication events" can always identify them safely
    if (includeMedicationReminders && isMedicationCalendarEvent(body)) {
      eventPayload.extendedProperties = {
        private: {
          slhApp: "securelifehub",
          slhMedEvent: "true",
        },
      }
    }

    if (Array.isArray(reminders) && reminders.length > 0) {
      eventPayload.reminders = {
        useDefault: false,
        overrides: reminders
          .map((m: any) => parseInt(String(m), 10))
          .filter((n: number) => Number.isFinite(n) && n >= 0)
          .map((minutes: number) => ({ method: "popup", minutes })),
      }
    }

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(eventPayload),
      }
    )

    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json(
        { error: data.error?.message || "Failed to create Google Calendar event" },
        { status: res.status }
      )
    }

    // Invalidate cached events so new event shows on next fetch
    invalidateUserCache(userId)

    return NextResponse.json({
      success: true,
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
      { error: error.message || "Failed to create event", expired: isExpired },
      { status: isExpired ? 401 : 500 }
    )
  }
}
