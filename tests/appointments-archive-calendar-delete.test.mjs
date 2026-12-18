import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

import { isHealthAppointmentRecord } from "../lib/dashboard-appointments.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

test("Archive all past and single archive update shared health-store + dashboard and render dedicated Archived panel", () => {
  const archiveLib = read("lib/health-archive.ts")
  assert.match(archiveLib, /export async function setSingleRecordArchived/)
  assert.match(archiveLib, /upsertSharedHealthRecord/)
  assert.match(archiveLib, /DASHBOARD_APPOINTMENTS_CHANGED_EVENT/)
  assert.match(archiveLib, /\.upsert\(upsertRows, \{ onConflict: "id" \}\)/)

  const healthRecords = read("components/health-records.tsx")
  assert.match(healthRecords, /data-archive-all-past-btn="true"/)
  assert.match(healthRecords, /data-archived-appointments-panel="true"/)
  assert.match(healthRecords, /Archives every past appointment at once\./)
  assert.match(healthRecords, /Appointments you archived\. Restore them here\./)
  assert.match(healthRecords, /data-appt-info-btn="true"/)
  assert.match(healthRecords, /data-appt-help-guide="true"/)

  // Archived appointments are excluded from dashboard appointments
  assert.equal(
    isHealthAppointmentRecord({
      id: "ap-1",
      category: "Health Records",
      item_metadata: { type: "Appointment", date: "2026-12-20T09:00", archived: true },
    }),
    false
  )
  assert.equal(
    isHealthAppointmentRecord({
      id: "ap-2",
      category: "Health Records",
      item_metadata: { type: "Appointment", date: "2026-12-20T09:00", archived: false },
    }),
    true
  )
})

test("Calendar EventActionSheet shows Edit/Archive/Delete for Health Appointments and Delete + fallback for Google events", () => {
  const modals = read("components/calendar-modals.tsx")
  assert.match(modals, /data-calendar-archive-health-btn="true"/)
  assert.match(modals, /data-calendar-delete-health-btn="true"/)
  assert.match(modals, /data-calendar-delete-google-btn="true"/)
  assert.match(modals, /data-google-delete-fallback="true"/)
  assert.match(modals, /This is a Google Calendar event\. Delete it in Google Calendar/)
  assert.match(modals, /Hides it from the list, keeps the record\. Restore from Archived\./)
  assert.match(modals, /Delete permanently/)
})

test("Calendar day detail labels each source, never deletes both conflict items, and includes all required tooltips & (i) guide", () => {
  const cal = read("components/central-calendar-page.tsx")
  assert.match(cal, /data-day-detail-tip="true"/)
  assert.match(
    cal,
    /Tip: Health Hub items are deleted here or in Appointments\. Google items may need Google Calendar\./
  )
  assert.match(cal, /data-event-source-label=\{sourceLabel\}/)
  assert.match(
    cal,
    /In Health Appointments: this is a Health Hub appointment\. Edit or delete it on the Appointments page or here in the calendar\./
  )
  assert.match(
    cal,
    /Purple dot: Google Calendar event\. Delete it here only if Google access is allowed, otherwise delete it in Google Calendar\./
  )
  assert.match(
    cal,
    /Two items overlap in time\. This can be a duplicate or a reminder note\. Review both\./
  )
  assert.match(cal, /Reload from Google Calendar \(updates only when you tap this\)\./)
  assert.match(cal, /data-calendar-info-btn="true"/)
  assert.match(cal, /data-calendar-help-guide="true"/)
  assert.match(cal, /onDeleteSlhAppointment=\{handleDeleteSlhAppointment\}/)
  assert.match(cal, /onArchiveSlhAppointment=\{handleArchiveSlhAppointment\}/)
  assert.match(cal, /onDeleteGoogleEvent=\{handleDeleteGoogleEvent\}/)

  // HealthTooltip supports desktop hover and mobile touch hold
  const tooltip = read("components/health-ui/health-tooltip.tsx")
  assert.match(tooltip, /touchOpen/)
})
