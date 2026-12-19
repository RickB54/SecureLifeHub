import assert from "node:assert/strict"
import {
  getDefaultComingUpSettings,
  sanitizeComingUpSettings,
  resolveComingUpWindow,
  filterComingUpWithAutoExpand,
} from "../lib/coming-up-settings.ts"

const fixedNow = new Date(2026, 11, 18) // Dec 18, 2026 (local)

// 1. Default is rolling 14 days
const def = getDefaultComingUpSettings()
assert.equal(def.mode, "rolling")
assert.equal(def.amount, 14)
assert.equal(def.unit, "days")
const win14 = resolveComingUpWindow(def, fixedNow)
assert.equal(win14.startKey, "2026-12-18")
assert.equal(win14.endKey, "2027-01-01")
console.log("PASS 1: Default rolling 14 days window (Dec 18 -> Jan 1)")

// 2. Legacy "this_week" migrates to rolling 14 days ONCE
const migrated = sanitizeComingUpSettings({ version: 1, mode: "this_week", maxItems: 8 })
assert.equal(migrated.mode, "rolling")
assert.equal(migrated.amount, 14)
assert.equal(migrated.maxItems, 8, "preserves other settings")
console.log("PASS 2: Legacy this_week migrated to rolling 14 days without wiping other settings")

// 3. Explicit "This week" (v2) limits to current week only when chosen
const thisWeek = sanitizeComingUpSettings({ version: 2, mode: "this_week" })
const winWeek = resolveComingUpWindow(thisWeek, fixedNow)
assert.equal(winWeek.label, "this week")
assert.equal(winWeek.endKey, "2026-12-19") // Sat Dec 19, 2026
console.log("PASS 3: Explicit This week limits to week end")

// 4. Item exactly at window edge is included; auto-expand finds 20+ day items
const items = [
  { id: "1", title: "Edge item", dateKey: "2027-01-01", daysUntil: 14, sourceType: "appointments" },
  { id: "2", title: "Jan 7 lab", dateKey: "2027-01-07", daysUntil: 20, sourceType: "appointments" },
  { id: "3", title: "Jan 17 visit", dateKey: "2027-01-17", daysUntil: 30, sourceType: "googleCalendar" },
]
const res = filterComingUpWithAutoExpand(items, { ...def, autoExpandMinItems: 0 }, fixedNow)
assert.equal(res.inWindow.length, 1, "includes item exactly 14 days out")
assert.equal(res.nextBeyondWindow?.id, "2", "names next item beyond window")
console.log("PASS 4: Window edge inclusion + nextBeyondWindow")

// 5. Auto-expand widens window to 30 days and returns label
const expRes = filterComingUpWithAutoExpand(items, { ...def, autoExpandMinItems: 3 }, fixedNow)
assert.equal(expRes.inWindow.length, 3)
assert.ok(expRes.autoExpandedLabel?.includes("30 days"))
console.log("PASS 5: Auto-expand widens to 30 days with label")

// 6. Source toggle filters out googleCalendar
const filteredSrc = filterComingUpWithAutoExpand(
  items,
  { ...def, amount: 2, unit: "months", autoExpandMinItems: 0, sources: { ...def.sources, googleCalendar: false } },
  fixedNow
)
assert.equal(filteredSrc.inWindow.length, 2)
console.log("PASS 6: Source toggles filter items cleanly")

// 7. Rolling window capped at 12 months
const capped = sanitizeComingUpSettings({ version: 2, mode: "rolling", amount: 99, unit: "months" })
assert.equal(capped.amount, 12)
assert.equal(capped.unit, "months")
console.log("PASS 7: Rolling window capped at 12 months")

console.log("\nALL COMING UP TESTS PASSED.")
