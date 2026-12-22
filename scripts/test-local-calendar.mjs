import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = process.cwd()

const helpersMod = await import(
  pathToFileURL(path.join(root, "lib", "local-calendar-helpers.ts")).href
)
const dashApptMod = await import(
  pathToFileURL(path.join(root, "lib", "dashboard-appointments.ts")).href
)
const medGuardMod = await import(
  pathToFileURL(path.join(root, "lib", "google-calendar-med-guard.ts")).href
)

const {
  GOOGLE_NOT_CONNECTED_ERROR,
  verifyGoogleCreateResponse,
  verifyGoogleMutationResponse,
  resolveAddEventDestination,
  readCachedLocalCalendarEvents,
  writeCachedLocalCalendarEvents,
  formatLocalEventTitleForPrivacy,
} = helpersMod

const { mergeDashboardUpcomingAppointments } = dashApptMod
const { shouldBlockMedicationGoogleSync } = medGuardMod

let passed = 0
function test(name, fn) {
  fn()
  console.log(`PASS: ${name}`)
  passed += 1
}

test("1. User with no Google connection, expired token, 403, 429, network error, or missing event.id never gets false success", () => {
  // No Google connection
  const noConn = verifyGoogleCreateResponse({
    isConnected: false,
    isExpired: false,
    hasSessionToken: true,
    status: 200,
    ok: true,
    data: { event: { id: "fake" } },
  })
  assert.equal(noConn.ok, false)
  assert.equal(noConn.error, GOOGLE_NOT_CONNECTED_ERROR)

  // Expired token
  const exp = verifyGoogleCreateResponse({
    isConnected: true,
    isExpired: true,
    hasSessionToken: true,
  })
  assert.equal(exp.ok, false)
  assert.equal(exp.expired, true)
  assert.equal(exp.error, GOOGLE_NOT_CONNECTED_ERROR)

  // 403 / 429 / network error
  const f403 = verifyGoogleCreateResponse({
    isConnected: true,
    isExpired: false,
    hasSessionToken: true,
    status: 403,
    ok: false,
    data: { error: "Forbidden" },
  })
  assert.equal(f403.ok, false)

  const f429 = verifyGoogleCreateResponse({
    isConnected: true,
    isExpired: false,
    hasSessionToken: true,
    status: 429,
    ok: false,
    data: { error: "Rate Limit Exceeded" },
  })
  assert.equal(f429.ok, false)

  const netErr = verifyGoogleCreateResponse({
    isConnected: true,
    isExpired: false,
    hasSessionToken: true,
    networkError: "Failed to fetch",
  })
  assert.equal(netErr.ok, false)

  // 200 OK but missing confirmed event.id
  const missingId = verifyGoogleCreateResponse({
    isConnected: true,
    isExpired: false,
    hasSessionToken: true,
    status: 200,
    ok: true,
    data: { success: true },
  })
  assert.equal(missingId.ok, false)

  // Valid confirmed response
  const ok = verifyGoogleCreateResponse({
    isConnected: true,
    isExpired: false,
    hasSessionToken: true,
    status: 200,
    ok: true,
    data: { event: { id: "gcal_evt_123" } },
  })
  assert.equal(ok.ok, true)
  assert.equal(ok.eventId, "gcal_evt_123")

  // Mutation verification rejects 401/expired
  const mutExp = verifyGoogleMutationResponse({
    isConnected: true,
    isExpired: false,
    hasSessionToken: true,
    status: 401,
    ok: false,
    data: { expired: true },
  })
  assert.equal(mutExp.ok, false)
  assert.equal(mutExp.expired, true)
})

test("2. Destination rules: unconnected defaults to Local; connected defaults to Google with Admin overrides", () => {
  const unconn = resolveAddEventDestination({
    isConnected: false,
    isExpired: false,
    adminDefaultDestination: "auto",
    allowLocalCalendar: true,
  })
  assert.equal(unconn.destination, "local")
  assert.equal(unconn.googleEnabled, false)
  assert.equal(unconn.localEnabled, true)

  const connAuto = resolveAddEventDestination({
    isConnected: true,
    isExpired: false,
    adminDefaultDestination: "auto",
    allowLocalCalendar: true,
  })
  assert.equal(connAuto.destination, "google")
  assert.equal(connAuto.googleEnabled, true)
  assert.equal(connAuto.localEnabled, true)

  const connAlwaysLocal = resolveAddEventDestination({
    isConnected: true,
    isExpired: false,
    adminDefaultDestination: "always_local",
    allowLocalCalendar: true,
  })
  assert.equal(connAlwaysLocal.destination, "local")

  const forcedLocal = resolveAddEventDestination({
    isConnected: true,
    isExpired: false,
    adminDefaultDestination: "always_google",
    allowLocalCalendar: true,
    forcedDestination: "local",
  })
  assert.equal(forcedLocal.destination, "local")
})

test("3. Local events appear in Today and Coming up labeled Local, honor Hide Details, and isolate per user", () => {
  const now = new Date(2026, 11, 22, 9, 0, 0) // Dec 22, 2026 local
  const syntheticLocalEvents = [
    {
      id: "loc-1",
      user_id: "synth-user-1",
      title: "Synthetic Dentist Visit",
      start_at: "2026-12-22",
      end_at: "2026-12-22",
      all_day: true,
      location: null,
      description: null,
      reminder_minutes: 30,
      color: "#14b8a6",
      recurrence: null,
      created_at: "2026-12-22T00:00:00Z",
      updated_at: "2026-12-22T00:00:00Z",
    },
    {
      id: "loc-2",
      user_id: "synth-user-1",
      title: "Synthetic Car Inspection",
      start_at: "2026-12-25T14:00:00",
      end_at: "2026-12-25T15:00:00",
      all_day: false,
      location: null,
      description: null,
      reminder_minutes: 30,
      color: "#14b8a6",
      recurrence: null,
      created_at: "2026-12-22T00:00:00Z",
      updated_at: "2026-12-22T00:00:00Z",
    },
  ]

  // Visible mode
  const resVisible = mergeDashboardUpcomingAppointments([], [], 14, now, syntheticLocalEvents, false)
  assert.equal(resVisible.todayAppointments.length, 1)
  assert.equal(resVisible.todayAppointments[0].source, "local")
  assert.equal(resVisible.todayAppointments[0].status, "Local")
  assert.equal(resVisible.todayAppointments[0].title, "Synthetic Dentist Visit")
  assert.equal(resVisible.upcomingAppointments.length, 2)

  // Hide Details mode
  const resHidden = mergeDashboardUpcomingAppointments([], [], 14, now, syntheticLocalEvents, true)
  assert.equal(resHidden.todayAppointments[0].title, "Local event")
  assert.equal(formatLocalEventTitleForPrivacy("Private Title", true), "Local event")

  // Cache isolation per synthetic user
  const map = new Map()
  const mockStore = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  }
  writeCachedLocalCalendarEvents("synth-user-1", syntheticLocalEvents, mockStore)
  assert.equal(readCachedLocalCalendarEvents("synth-user-1", mockStore).length, 2)
  assert.equal(readCachedLocalCalendarEvents("synth-user-2", mockStore).length, 0)
})

test("4. RLS migration, UI recovery buttons, move/copy confirm, backup inclusion, and med exclusion guard", () => {
  const migSql = fs.readFileSync(
    path.join(root, "supabase", "migrations", "20261224_calendar_local_events.sql"),
    "utf8"
  )
  assert.ok(migSql.includes("CREATE TABLE IF NOT EXISTS public.calendar_local_events"))
  assert.ok(migSql.includes("ENABLE ROW LEVEL SECURITY"))
  assert.ok(migSql.includes("auth.uid() = user_id"))
  assert.ok(migSql.includes("NOTIFY pgrst, 'reload schema'"))

  const modalsSrc = fs.readFileSync(
    path.join(root, "components", "calendar-modals.tsx"),
    "utf8"
  )
  assert.ok(modalsSrc.includes("Connect Google Calendar"))
  assert.ok(modalsSrc.includes("Save to Local Calendar"))
  assert.ok(modalsSrc.includes("Copy to Google Calendar"))
  assert.ok(modalsSrc.includes("Move to Local Calendar"))
  assert.ok(modalsSrc.includes("Allow users to use Local Calendar"))

  const calSrc = fs.readFileSync(
    path.join(root, "components", "central-calendar-page.tsx"),
    "utf8"
  )
  assert.ok(calSrc.includes('data-local-calendar-btn="true"'))
  assert.ok(calSrc.includes("handleMoveGoogleToLocal"))
  assert.ok(calSrc.includes("handleCopyLocalToGoogle"))

  const backupSrc = fs.readFileSync(path.join(root, "lib", "app-backup-engine.ts"), "utf8")
  assert.ok(backupSrc.includes('"calendar_local_events"'))

  // Medication exclusion still blocks medications from Google Calendar
  assert.equal(
    shouldBlockMedicationGoogleSync({ summary: "Taken: Aspirin 81mg" }, false),
    true
  )
})

console.log(`\nAll ${passed} Local Calendar & verified Google tests passed.`)
