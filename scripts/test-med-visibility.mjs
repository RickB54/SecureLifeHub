import assert from "node:assert/strict"
import {
  applyVisibilityUpdates,
  countVisibleMeds,
  getDefaultMedVisibility,
  isMedShownOnMedsPage,
  sanitizeVisibilityMap,
} from "../lib/med-visibility.ts"

const today = "2026-12-28"

const activeMed = { id: "m1", title: "Med A", item_metadata: {} }
const endedMed = { id: "m2", title: "Med B", item_metadata: { endDate: "2026-12-01" } }
const archivedMed = { id: "m3", title: "Med C", item_metadata: { archived: true } }
const newActiveMed = { id: "m4", title: "Med D", item_metadata: {} }
const meds = [activeMed, endedMed, archivedMed, newActiveMed]

// 1. Defaults: active shown, ended & archived hidden
assert.equal(getDefaultMedVisibility(activeMed, today), true)
assert.equal(getDefaultMedVisibility(endedMed, today), false)
assert.equal(getDefaultMedVisibility(archivedMed, today), false)
assert.equal(getDefaultMedVisibility(newActiveMed, today), true)

const initialCounts = countVisibleMeds(meds, {}, today)
assert.deepEqual(initialCounts, { shown: 2, total: 4, hidden: 2 })

// 2. Store explicit override only when different from default
let map = applyVisibilityUpdates({}, [activeMed], false, today)
assert.deepEqual(map, { m1: false })
assert.equal(isMedShownOnMedsPage(activeMed, map, today), false)

// Restoring to default deletes key so map stays tiny
map = applyVisibilityUpdates(map, [activeMed], true, today)
assert.deepEqual(map, {})

// 3. Bulk select all / clear per group
map = applyVisibilityUpdates({}, meds, true, today)
assert.deepEqual(map, { m2: true, m3: true })
assert.equal(countVisibleMeds(meds, map, today).shown, 4)

map = applyVisibilityUpdates(map, meds, false, today)
assert.deepEqual(map, { m1: false, m4: false })
assert.equal(countVisibleMeds(meds, map, today).shown, 0)

// 4. Storage / cross-device sanitization round-trip
const roundTripped = sanitizeVisibilityMap(JSON.parse(JSON.stringify({ m1: false, bad: "yes", m2: true })))
assert.deepEqual(roundTripped, { m1: false, m2: true })

console.log("All 4 medication visibility tests passed.")
