import test from "node:test"
import assert from "node:assert/strict"

import {
  findAppCreatedMedGoogleEvents,
  findTrackedMedicationGoogleEvents,
  isMedicationCalendarEvent,
  shouldBlockMedicationGoogleSync,
} from "../lib/google-calendar-med-guard.ts"
import {
  abbreviateDashboardTitle,
  extractAppointmentLocalDateKey,
  getUpcomingDashboardAppointments,
  mergeDashboardUpcomingAppointments,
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

test("findAppCreatedMedGoogleEvents finds SLH-marked med events and ignores non-SLH events", () => {
  const googleEvents = [
    {
      id: "g-slh-ext",
      summary: "Evening Med Reminder",
      extendedProperties: { private: { slhApp: "securelifehub", slhMedEvent: "true" } },
    },
    {
      id: "g-slh-desc",
      summary: "Taken: ExampleMed 5mg",
      description: "Logged from SecureLifeHub",
    },
    {
      id: "g-other-med",
      summary: "User manual med note",
      description: "Created by user directly in Google Calendar",
    },
    {
      id: "g-appt",
      summary: "Annual Eye Exam",
      description: "Created via SecureLifeHub",
    },
  ]
  const found = findAppCreatedMedGoogleEvents(googleEvents, [
    { id: "m1", title: "Tracked Med", category: "Medications", item_metadata: { google_event_id: "g-tracked" } },
  ])
  const ids = found.map((e) => e.eventId).sort()
  assert.deepEqual(ids, ["g-slh-desc", "g-slh-ext", "g-tracked"])
})

test("abbreviateDashboardTitle drops Dr./middle initials/credentials and truncates cleanly", () => {
  assert.equal(abbreviateDashboardTitle("Dr. Kirk", 22), "Kirk")
  assert.equal(abbreviateDashboardTitle("Dr Thomas P. Sampleton M.D.", 22), "Thomas Sampleton")
  const long = abbreviateDashboardTitle("Very Long Specialty Diagnostic Center Appointment", 22)
  assert.ok(long.length <= 22)
  assert.ok(long.endsWith("…"))
})

test("mergeDashboardUpcomingAppointments merges Health Hub + Google Calendar tomorrow, deduplicates, and excludes meds", () => {
  const now = new Date(2026, 11, 16, 10, 0, 0) // Wed Dec 16, 2026
  const healthRecords = [
    {
      id: "hh-1",
      title: "Dr. Kirk",
      category: "Health Records",
      item_metadata: {
        type: "Appointment",
        date: "2026-12-17T09:00",
        status: "Scheduled",
        google_event_id: "g-dup",
      },
    },
  ]
  const googleEvents = [
    // Duplicate of hh-1 by google_event_id
    {
      id: "g-dup",
      summary: "Dr. Kirk",
      start: { dateTime: "2026-12-17T09:00:00" },
    },
    // Separate Google Calendar appointment tomorrow
    {
      id: "g-eye",
      summary: "Annual Eye Exam",
      start: { dateTime: "2026-12-17T12:45:00" },
    },
    // Google Calendar med event (must be excluded)
    {
      id: "g-med",
      summary: "Taken: ExampleMed 10mg",
      start: { dateTime: "2026-12-17T08:00:00" },
    },
    // Cancelled Google Calendar event (must be excluded)
    {
      id: "g-cancel",
      summary: "Cancelled: Dentist",
      start: { dateTime: "2026-12-17T15:00:00" },
    },
  ]

  const { upcomingAppointments } = mergeDashboardUpcomingAppointments(healthRecords, googleEvents, 14, now)
  assert.equal(upcomingAppointments.length, 2)
  assert.equal(upcomingAppointments[0].shortTitle, "Kirk")
  assert.equal(upcomingAppointments[0].source, "health")
  assert.equal(upcomingAppointments[0].compactLine, "Thu 12/17 9:00a Kirk")
  assert.equal(upcomingAppointments[1].shortTitle, "Annual Eye Exam")
  assert.equal(upcomingAppointments[1].source, "google")
  assert.equal(upcomingAppointments[1].compactLine, "Thu 12/17 12:45p Annual Eye Exam")
})
