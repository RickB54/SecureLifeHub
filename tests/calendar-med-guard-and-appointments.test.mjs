import test from "node:test"
import assert from "node:assert/strict"

import {
  findTrackedMedicationGoogleEvents,
  isMedicationCalendarEvent,
  shouldBlockMedicationGoogleSync,
} from "../lib/google-calendar-med-guard.ts"
import {
  extractAppointmentLocalDateKey,
  getUpcomingDashboardAppointments,
} from "../lib/dashboard-appointments.ts"

test("Google Calendar med guard blocks med reminders, doses, refills, and Pill Box when toggle is OFF", () => {
  assert.equal(
    shouldBlockMedicationGoogleSync({ summary: "Taken: ExampleMed 10mg" }, false),
    true
  )
  assert.equal(
    shouldBlockMedicationGoogleSync({ summary: "ExampleMed (Refill)", category: "Medications" }, false),
    true
  )
  assert.equal(
    shouldBlockMedicationGoogleSync({ id: "pillbox-wed-night", summary: "Night pills" }, false),
    true
  )
  assert.equal(
    shouldBlockMedicationGoogleSync({ summary: "Medication reminder", isMedication: true }),
    true
  )

  // Appointments are NEVER blocked
  assert.equal(
    shouldBlockMedicationGoogleSync({ summary: "Doctor appointment", isMedical: true }, false),
    false
  )
  assert.equal(isMedicationCalendarEvent({ summary: "Dentist Checkup" }), false)

  // Explicit opt-in allows med reminder sync
  assert.equal(
    shouldBlockMedicationGoogleSync({ summary: "Medication reminder", isMedication: true }, true),
    false
  )

  // Tracked med Google event IDs detection
  const tracked = findTrackedMedicationGoogleEvents([
    { id: "m1", title: "Med A", category: "Medications", item_metadata: { google_event_id: "g-123" } },
    { id: "m2", title: "Med B", category: "Medications", item_metadata: {} },
    { id: "a1", title: "Appt 1", category: "Health Records", item_metadata: { type: "Appointment", google_event_id: "g-999" } },
  ])
  assert.equal(tracked.length, 1)
  assert.equal(tracked[0].googleEventId, "g-123")
})

test("Two appointments tomorrow (including evening time) and today appointment show with local date and status filter", () => {
  const now = new Date(2026, 11, 16, 19, 45, 0) // 2026-12-16 7:45 PM local
  const records = [
    {
      id: "ap-today",
      title: "Lab Draw",
      category: "Health Records",
      item_metadata: { type: "Appointment", date: "2026-12-16T20:15", status: "Scheduled" },
    },
    {
      id: "ap-tmrw-1",
      title: "Cardiology Follow-up",
      category: "Health Records",
      item_metadata: { type: "Appointment", date: "2026-12-17T09:30", status: "Confirmed" },
    },
    {
      id: "ap-tmrw-2",
      title: "Physical Therapy",
      category: "Appointments",
      item_metadata: { isAppointment: true, date: "2026-12-17T20:30", status: "Scheduled" },
    },
    {
      id: "ap-cancelled",
      title: "Cancelled Visit",
      category: "Health Records",
      item_metadata: { type: "Appointment", date: "2026-12-17T14:00", status: "Cancelled" },
    },
    {
      id: "ap-completed",
      title: "Completed Visit",
      category: "Health Records",
      item_metadata: { type: "Appointment", date: "2026-12-17T11:00", status: "Completed" },
    },
  ]

  // Evening local date never shifts to next day
  assert.equal(extractAppointmentLocalDateKey("2026-12-17T20:30"), "2026-12-17")

  const { todayAppointments, upcomingAppointments } = getUpcomingDashboardAppointments(records, 14, now)
  assert.equal(todayAppointments.length, 1)
  assert.equal(todayAppointments[0].title, "Lab Draw")
  assert.equal(todayAppointments[0].friendlyDate, "Today")

  assert.equal(upcomingAppointments.length, 3)
  const tomorrowAppts = upcomingAppointments.filter((a) => a.isTomorrow)
  assert.equal(tomorrowAppts.length, 2)
  assert.equal(tomorrowAppts[0].title, "Cardiology Follow-up")
  assert.equal(tomorrowAppts[0].friendlyDate, "Tomorrow")
  assert.equal(tomorrowAppts[0].timeLabel, "9:30 AM")
  assert.equal(tomorrowAppts[1].title, "Physical Therapy")
  assert.equal(tomorrowAppts[1].friendlyDate, "Tomorrow")
  assert.equal(tomorrowAppts[1].timeLabel, "8:30 PM")
})
