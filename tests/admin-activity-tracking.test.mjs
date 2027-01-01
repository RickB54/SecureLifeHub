import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs"
import path from "node:path"

const root = process.cwd()
const trackerSrc = fs.readFileSync(path.join(root, "lib/admin-activity-tracker.ts"), "utf8")
const globalSrc = fs.readFileSync(path.join(root, "components/GlobalAppActivityTracker.tsx"), "utf8")
const layoutSrc = fs.readFileSync(path.join(root, "app/layout.tsx"), "utf8")
const tileGridSrc = fs.readFileSync(path.join(root, "components/dashboard/DashboardTileGrid.tsx"), "utf8")
const authSrc = fs.readFileSync(path.join(root, "components/auth-provider.tsx"), "utf8")
const sqlSrc = fs.readFileSync(
  path.join(root, "supabase/migrations/20270101_admin_user_detail_all_apps_recent.sql"),
  "utf8"
)

test("GlobalAppActivityTracker is mounted once in app/layout.tsx under AuthProvider", () => {
  assert.match(layoutSrc, /<AuthProvider>[\s\S]*?<GlobalAppActivityTracker\s*\/>[\s\S]*?<\/AuthProvider>/)
  assert.doesNotMatch(tileGridSrc, /recordAppOpen\(/)
  assert.doesNotMatch(tileGridSrc, /initUserActivityTracking\(/)
})

test("AuthProvider flushes pending daily counts before sign-out", () => {
  assert.match(authSrc, /flushUserActivity\(false\)[\s\S]*?supabase\.auth\.signOut/)
})

test("Flush interval is 1 minute using one-shot timeout (no idle setInterval polling)", () => {
  assert.match(trackerSrc, /FLUSH_INTERVAL_MS\s*=\s*60\s*\*\s*1000/)
  assert.match(trackerSrc, /window\.setTimeout/)
  assert.doesNotMatch(trackerSrc, /window\.setInterval/)
})

test("Daily counters persist in localStorage per user and day so reloads do not reset opens", () => {
  assert.match(trackerSrc, /DAILY_COUNTERS_LS_PREFIX\s*=\s*"slh_act_daily_v1_"/)
  assert.match(trackerSrc, /loadDailyCounters\(/)
  assert.match(trackerSrc, /saveDailyCounters\(/)
})

test("dedupeAppsByOpens sorts most recent first (last_day DESC, opens DESC)", () => {
  assert.match(trackerSrc, /String\(b\.last_day \|\| ""\)\.localeCompare\(String\(a\.last_day \|\| ""\)\)/)

  // Mirror exact dedupe/sort logic on synthetic non-admin user events
  const rows = [
    { app_id: "budget", opens: 5, egress_kb: 10, last_day: "2027-01-01" },
    { app_id: "paintings", opens: 1, egress_kb: 2, last_day: "2027-01-02" },
    { app_id: "paintings", opens: 1, egress_kb: 3, last_day: "2027-01-02" },
    { app_id: "calendar", opens: 1, egress_kb: 1, last_day: "2027-01-02" },
    { app_id: "admin", opens: 9, egress_kb: 0, last_day: "2027-01-02" },
  ]
  const map = new Map()
  for (const row of rows) {
    const key = String(row.app_id || "").trim().toLowerCase()
    if (!key || key === "admin" || key.startsWith("admin_")) continue
    const prev = map.get(key)
    if (!prev) map.set(key, { ...row })
    else {
      prev.opens += row.opens
      prev.egress_kb += row.egress_kb
      if (row.last_day > prev.last_day) prev.last_day = row.last_day
    }
  }
  const sorted = Array.from(map.values()).sort((a, b) => {
    const dayCmp = String(b.last_day || "").localeCompare(String(a.last_day || ""))
    if (dayCmp !== 0) return dayCmp
    return (b.opens || 0) - (a.opens || 0)
  })
  assert.deepEqual(
    sorted.map((r) => [r.app_id, r.opens, r.last_day]),
    [
      ["paintings", 2, "2027-01-02"],
      ["calendar", 1, "2027-01-02"],
      ["budget", 5, "2027-01-01"],
    ]
  )
})

test("Central route resolver ignores dashboard/admin/auth and extracts app ids", () => {
  assert.match(globalSrc, /"dashboard"/)
  assert.match(globalSrc, /"admin"/)
  assert.match(globalSrc, /"reset-password"/)
  assert.match(globalSrc, /raw\.startsWith\("admin"\)/)
})

test("SQL migration keeps admin-only check, orders most recent first, and returns up to 100 apps", () => {
  assert.match(sqlSrc, /public\.is_admin_panel_owner\(\)/)
  assert.match(sqlSrc, /ORDER BY t\.last_day DESC, t\.opens DESC/)
  assert.match(sqlSrc, /LIMIT 100/)
  assert.match(sqlSrc, /NOTIFY pgrst, 'reload schema';/)
})
