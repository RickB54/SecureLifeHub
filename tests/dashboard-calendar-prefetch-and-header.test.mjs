import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

import {
  CALENDAR_CACHE_REFRESH_MS,
  CALENDAR_FETCH_TIMEOUT_MS,
  clearDashboardCalendarCache,
  getDashboardCalendarState,
  prefetchDashboardCalendarEvents,
  resetDashboardCalendarMemoryState,
  subscribeDashboardCalendarState,
  writeDashboardCalendarCache,
} from "../lib/dashboard-calendar-cache.ts"
import { mergeDashboardUpcomingAppointments } from "../lib/dashboard-appointments.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

test("Cached Google event shows synchronously on first paint and respects 5-minute freshness window", async () => {
  const uid = "synth-user-cached-1"
  resetDashboardCalendarMemoryState()
  clearDashboardCalendarCache(uid)

  const nowMs = Date.now()
  writeDashboardCalendarCache(
    uid,
    [
      {
        id: "g-today-1",
        summary: "Synthetic Lab Visit",
        start: { dateTime: "2026-12-17T08:10:00" },
      },
    ],
    nowMs
  )

  // First paint read is synchronous and immediate
  const initial = getDashboardCalendarState(uid)
  assert.equal(initial.hasCache, true)
  assert.equal(initial.loading, false)
  assert.equal(initial.events.length, 1)
  assert.equal(initial.events[0].summary, "Synthetic Lab Visit")

  // Fresh cache (<5 min) does NOT trigger network call
  let fetchCalls = 0
  await prefetchDashboardCalendarEvents(uid, "synth-token", {
    nowMs: nowMs + CALENDAR_CACHE_REFRESH_MS - 10_000,
    fetchImpl: async () => {
      fetchCalls += 1
      return new Response(JSON.stringify({ events: [] }), { status: 200 })
    },
  })
  assert.equal(fetchCalls, 0)

  // Stale cache (>=5 min) refreshes in background and updates when changed
  const refreshed = await prefetchDashboardCalendarEvents(uid, "synth-token", {
    nowMs: nowMs + CALENDAR_CACHE_REFRESH_MS + 1_000,
    fetchImpl: async () => {
      fetchCalls += 1
      return new Response(
        JSON.stringify({
          events: [
            {
              id: "g-today-1",
              summary: "Synthetic Lab Visit",
              start: { dateTime: "2026-12-17T08:10:00" },
            },
            {
              id: "g-today-2",
              summary: "Synthetic Eye Exam",
              start: { dateTime: "2026-12-17T12:45:00" },
            },
          ],
        }),
        { status: 200 }
      )
    },
  })
  assert.equal(fetchCalls, 1)
  assert.equal(refreshed.events.length, 2)
})

test("With no cache: transitions to loading state then item; timeout/failure shows retry message", async () => {
  assert.equal(CALENDAR_FETCH_TIMEOUT_MS, 8_000)
  const uid = "synth-user-nocache-2"
  resetDashboardCalendarMemoryState()
  clearDashboardCalendarCache(uid)

  const seenStates = []
  const unsub = subscribeDashboardCalendarState((s) => seenStates.push({ loading: s.loading, count: s.events.length, error: s.error }))

  const loaded = await prefetchDashboardCalendarEvents(uid, "synth-token", {
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          events: [{ id: "g-fresh-1", summary: "Morning Checkup", start: { dateTime: "2026-12-17T09:00:00" } }],
        }),
        { status: 200 }
      ),
  })
  unsub()

  assert.equal(seenStates[0].loading, true)
  assert.equal(loaded.loading, false)
  assert.equal(loaded.error, null)
  assert.equal(loaded.events.length, 1)

  // Now test timeout / error on a fresh uncached user
  const uidErr = "synth-user-err-3"
  resetDashboardCalendarMemoryState()
  clearDashboardCalendarCache(uidErr)

  const failed = await prefetchDashboardCalendarEvents(uidErr, "synth-token", {
    timeoutMs: 25,
    fetchImpl: async (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("Aborted")))
      }),
  })
  assert.equal(failed.loading, false)
  assert.equal(failed.error, "Calendar unavailable. Tap to retry")
})

test("Two appointments today (one Health Hub, one Google Calendar) both appear on Today", () => {
  const now = new Date(2026, 11, 17, 7, 0, 0) // Thu Dec 17, 2026
  const healthRecords = [
    {
      id: "hh-today-1",
      title: "Dr. Kirk",
      category: "Health Records",
      item_metadata: { type: "Appointment", date: "2026-12-17T10:00", status: "Scheduled" },
    },
  ]
  const googleEvents = [
    {
      id: "g-today-1",
      summary: "Synthetic Lab Visit",
      start: { dateTime: "2026-12-17T08:10:00" },
    },
  ]

  const { todayAppointments } = mergeDashboardUpcomingAppointments(healthRecords, googleEvents, 14, now)
  assert.equal(todayAppointments.length, 2)
  assert.equal(todayAppointments[0].source, "google")
  assert.equal(todayAppointments[1].source, "health")
})

test("Phone header keeps Dashboard icon-only under 768px, compact timer, and truncating user menu", () => {
  const header = read("components/header.tsx")
  assert.match(header, /data-header-dashboard-btn="true"/)
  assert.match(header, /aria-label="Dashboard"/)
  assert.match(header, /h-9 w-9 min-h-\[36px\] min-w-\[36px\] md:w-auto/)
  assert.match(header, /<span className="hidden md:inline">Dashboard<\/span>/)
  assert.match(header, /data-header-session-timer="true"/)
  assert.match(header, /<Clock className="hidden md:block h-3 w-3 shrink-0" \/>/)
  assert.match(header, /flex-nowrap/)
  assert.match(header, /max-w-\[46px\] min-\[390px\]:max-w-\[66px\] min-\[412px\]:max-w-\[82px\]/)

  const grid = read("components/dashboard/DashboardTileGrid.tsx")
  assert.match(grid, /Loading calendar\.\.\./)
  assert.match(grid, /data-calendar-error="today"/)
  assert.match(grid, /data-calendar-error="coming-up"/)
})
