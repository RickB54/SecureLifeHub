import test from "node:test"
import assert from "node:assert/strict"

import {
  EGRESS_COLUMNS_BASE,
  EGRESS_COLUMNS_WITH_SNAPSHOT,
  EGRESS_HISTORY_LS_KEY,
  EGRESS_HISTORY_MAX_ENTRIES,
  appendEgressHistory,
  buildEgressResetPayload,
  buildEgressUpsertPayload,
  canParseEgressText,
  clearAllLocalEgressStorage,
  clearEgressHistory,
  deserializeCompactSnapshot,
  executeClearAllEgress,
  fetchRowWithSnapshotFallback,
  formatCycleRange,
  formatGbLimit,
  formatGbValue,
  formatIsoDateDisplay,
  formatPercentDisplay,
  loadEgressHistory,
  parseBillingPeriodFromLines,
  parseSupabaseUsageText,
  pickNewestUsageSnapshot,
  recordEgressSaveToHistory,
  serializeUsageSnapshot,
} from "../lib/egress-parser.ts"

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem(key, value) {
      map.set(key, String(value))
    },
    removeItem(key) {
      map.delete(key)
    },
  }
}

test("1. Usage-page markdown fixture parses all 6 metrics, billing period, ignores Cached Egress & noise", () => {
  const fixture = `
Organization is on the Free Plan
04 Dec 2026 - 04 Jan 2027
Your grace period ended on 04 Oct, 2026. Fair Use Policy applies now.
[Database Size](https://example.com/usage#dbSize)
[0.048 / 0.5 GB (10%)](https://example.com/usage#dbSize)
[Storage Size](https://example.com/usage#storageSize)
[0.039 / 1 GB (4%)](https://example.com/usage#storageSize)
[Realtime Concurrent Peak Connections](https://example.com/usage#realtimePeakConnections)
[2 / 200 (1%)](https://example.com/usage#realtimePeakConnections)
[Log Ingestion](https://example.com/usage#logIngestion)
[0.007 / 1 GB (<1%)](https://example.com/usage#logIngestion)
[Egress](https://example.com/usage#egress)
[0.003 / 5 GB (<1%)](https://example.com/usage#egress)
[Edge Function Invocations](https://example.com/usage#funcInvocations)
[8 / 500,000 (<1%)](https://example.com/usage#funcInvocations)
[Cached Egress](https://example.com/usage#cachedEgress)
[0 / 5 GB ](https://example.com/usage#cachedEgress)
[Monthly Active Users](https://example.com/usage#mau)
[0 / 50,000 MAU ](https://example.com/usage#mau)
Monthly Active Third-Party Users
0 / 50,000 MAU 
[Log Query](https://example.com/usage#logQuery)
[0 / 100 GB ](https://example.com/usage#logQuery)
[Monthly Active SSO Users](https://example.com/usage#mauSso)
[Unavailable in plan ](https://example.com/usage#mauSso)
Egress
`
  const res = parseSupabaseUsageText(fixture)
  assert.ok(res, "should parse Usage-page fixture")
  assert.equal(res.egress?.used, 0.003)
  assert.equal(res.egress?.limit, 5)
  assert.equal(res.egress?.unit, "GB")
  assert.equal(res.egress?.raw, "0.003 / 5 GB")

  // Database 0.048 / 0.5 GB converted to 48 / 500 MB
  assert.equal(res.databaseSize?.used, 48)
  assert.equal(res.databaseSize?.limit, 500)
  assert.equal(res.databaseSize?.unit, "MB")
  assert.equal(res.databaseSize?.raw, "48 / 500 MB")

  assert.equal(res.mau?.used, 0)
  assert.equal(res.mau?.limit, 50000)
  assert.equal(res.mau?.unit, "")

  assert.equal(res.fileStorage?.used, 0.039)
  assert.equal(res.fileStorage?.limit, 1)
  assert.equal(res.fileStorage?.unit, "GB")

  assert.equal(res.logIngestion?.used, 0.007)
  assert.equal(res.logIngestion?.limit, 1)
  assert.equal(res.logIngestion?.unit, "GB")
  assert.equal(res.logIngestion?.raw, "0.007 / 1 GB")

  assert.equal(res.logQuery?.used, 0)
  assert.equal(res.logQuery?.limit, 100)
  assert.equal(res.logQuery?.unit, "GB")

  assert.deepEqual(res.billingPeriod, { start: "2026-12-04", end: "2027-01-04" })
  assert.equal(res.billingPeriodError, null)
  assert.deepEqual(res.missingMetrics, [])
})

test("2. Other date-range formats (short/full month, no first year, US numeric, ISO, en/em dash, 'to')", () => {
  assert.deepEqual(
    parseBillingPeriodFromLines(["Dec 1, 2026 - Dec 31, 2026"]).billingPeriod,
    { start: "2026-12-01", end: "2026-12-31" }
  )
  assert.deepEqual(
    parseBillingPeriodFromLines(["Dec 1 - Dec 31, 2026"]).billingPeriod,
    { start: "2026-12-01", end: "2026-12-31" }
  )
  assert.deepEqual(
    parseBillingPeriodFromLines(["December 1, 2026 to January 1, 2027"]).billingPeriod,
    { start: "2026-12-01", end: "2027-01-01" }
  )
  assert.deepEqual(
    parseBillingPeriodFromLines(["12/01/2026 - 12/31/2026"]).billingPeriod,
    { start: "2026-12-01", end: "2026-12-31" }
  )
  assert.deepEqual(
    parseBillingPeriodFromLines(["2026-12-01 to 2026-12-31"]).billingPeriod,
    { start: "2026-12-01", end: "2026-12-31" }
  )
  assert.deepEqual(
    parseBillingPeriodFromLines(["04 Dec 2026 — 04 Jan 2027"]).billingPeriod,
    { start: "2026-12-04", end: "2027-01-04" }
  )
})

test("3. Cross-year date ranges (explicit years and inferred start year)", () => {
  assert.deepEqual(
    parseBillingPeriodFromLines(["Dec 4 – Jan 4, 2027"]).billingPeriod,
    { start: "2026-12-04", end: "2027-01-04" }
  )
  assert.deepEqual(
    parseBillingPeriodFromLines(["15 Dec 2026 to 15 Jan 2027"]).billingPeriod,
    { start: "2026-12-15", end: "2027-01-15" }
  )
})

test("4. No date range in text leaves billingPeriod null with no error so saved dates are kept", () => {
  const noRange = parseBillingPeriodFromLines([
    "Your grace period ended on 04 Oct, 2026. Fair Use Policy applies now.",
    "Free plan usage",
  ])
  assert.equal(noRange.billingPeriod, null)
  assert.equal(noRange.billingPeriodError, null)
})

test("5. End-before-start date range is rejected with a clear error message", () => {
  const invalid = parseBillingPeriodFromLines(["2026-12-31 to 2026-12-01"])
  assert.equal(invalid.billingPeriod, null)
  assert.ok(invalid.billingPeriodError && invalid.billingPeriodError.includes("end date must be after start date"))
})

test("6. Old 'Free plan usage' format regression (markdown & plain text) still parses all 6 metrics", () => {
  const sample = `
Projects
Free plan usage
Current billing cycle
[Egress](https://supabase.com/dashboard/org/exampleorg123/usage#egress)
[0.01 / 5 GB](https://supabase.com/dashboard/org/exampleorg123/usage#egress)
[Database size](https://supabase.com/dashboard/org/exampleorg123/usage#databaseSize)
[44 / 500 MB](https://supabase.com/dashboard/org/exampleorg123/usage#databaseSize)
[Monthly active users](https://supabase.com/dashboard/org/exampleorg123/usage#mau)
[0 / 50,000](https://supabase.com/dashboard/org/exampleorg123/usage#mau)
[File storage](https://supabase.com/dashboard/org/exampleorg123/usage#storageSize)
[0.00 / 1 GB](https://supabase.com/dashboard/org/exampleorg123/usage#storageSize)
[Log Ingestion](https://supabase.com/dashboard/org/exampleorg123/usage#logIngestion)
[0.00 / 1 GB](https://supabase.com/dashboard/org/exampleorg123/usage#logIngestion)
[Log Query](https://supabase.com/dashboard/org/exampleorg123/usage#logQuery)
[0 / 100 GB](https://supabase.com/dashboard/org/exampleorg123/usage#logQuery)
`
  const res = parseSupabaseUsageText(sample)
  assert.ok(res)
  assert.equal(res.egress?.used, 0.01)
  assert.equal(res.egress?.limit, 5)
  assert.equal(res.databaseSize?.used, 44)
  assert.equal(res.databaseSize?.limit, 500)
  assert.equal(res.databaseSize?.unit, "MB")
  assert.equal(res.mau?.used, 0)
  assert.equal(res.mau?.limit, 50000)
  assert.equal(res.fileStorage?.used, 0)
  assert.equal(res.logIngestion?.used, 0)
  assert.equal(res.logQuery?.used, 0)
  assert.equal(res.detectedUsageUrl, "https://supabase.com/dashboard/org/exampleorg123/usage#egress")
  assert.equal(res.billingPeriod, null)
  assert.deepEqual(res.missingMetrics, [])

  const plain = `
Egress
1.25 / 5 GB
Database size
120 / 500 MB
Monthly active users
12 / 50,000
File storage
0.15 / 1 GB
Log Ingestion
0.05 / 1 GB
Log Query
2 / 100 GB
`
  const resPlain = parseSupabaseUsageText(plain)
  assert.ok(resPlain)
  assert.equal(resPlain.egress?.used, 1.25)
  assert.equal(resPlain.databaseSize?.used, 120)
  assert.equal(resPlain.mau?.used, 12)
  assert.equal(resPlain.fileStorage?.used, 0.15)
  assert.equal(resPlain.logIngestion?.used, 0.05)
  assert.equal(resPlain.logQuery?.used, 2)
})

test("7. Small-value GB display (0.003 never 0.00), <0.1% formatting, and timezone-safe date formatting", () => {
  assert.equal(formatGbValue(0.003), "0.003")
  assert.equal(formatGbValue(0.004), "0.004")
  assert.equal(formatGbValue(0.01), "0.01")
  assert.equal(formatGbValue(2.1), "2.10")
  assert.equal(formatGbValue(0), "0")
  assert.equal(formatGbLimit(5), "5")
  assert.equal(formatPercentDisplay(0.003, 5), "<0.1%")
  assert.equal(formatPercentDisplay(0.01, 5), "0.2%")
  assert.equal(formatPercentDisplay(2.1, 5), "42%")
  assert.equal(formatPercentDisplay(0, 5), "0%")
  assert.equal(formatIsoDateDisplay("2026-12-04"), "12/04/2026")
  assert.equal(formatCycleRange("2026-12-04", "2027-01-04"), "12/04/2026 – 01/04/2027")
})

test("8. History helper: append and 50-entry cap with running total counter still increasing", () => {
  const mem = createMemoryStorage()
  for (let i = 1; i <= 55; i++) {
    const ts = new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString()
    appendEgressHistory(
      {
        timestamp: ts,
        source: i % 2 === 0 ? "Pasted text" : "Manual save",
        usedGb: Number((i * 0.001).toFixed(3)),
        planLimitGb: 5,
        percentDisplay: formatPercentDisplay(i * 0.001, 5),
        cycleStart: "2026-12-04",
        cycleEnd: "2027-01-04",
      },
      mem
    )
  }

  const after55 = loadEgressHistory(mem)
  assert.equal(after55.entries.length, EGRESS_HISTORY_MAX_ENTRIES)
  assert.equal(after55.totalUpdates, 55)
  assert.equal(after55.entries[0].usedGb, 0.055)
  assert.equal(after55.firstUpdatedAt, new Date(Date.UTC(2026, 11, 1, 0, 1)).toISOString())
})

test("9. History helper: corrupt JSON recovery and clear resets list and total counter", () => {
  const mem = createMemoryStorage()
  mem.setItem(EGRESS_HISTORY_LS_KEY, "{not valid json!!!")
  const recovered = loadEgressHistory(mem)
  assert.deepEqual(recovered, { entries: [], totalUpdates: 0, firstUpdatedAt: null })

  appendEgressHistory(
    {
      timestamp: "2026-12-15T12:00:00.000Z",
      source: "Manual save",
      usedGb: 0.01,
      planLimitGb: 5,
      percentDisplay: "0.2%",
      cycleStart: "2026-12-04",
      cycleEnd: "2027-01-04",
    },
    mem
  )
  assert.equal(loadEgressHistory(mem).totalUpdates, 1)

  const cleared = clearEgressHistory(mem)
  assert.deepEqual(cleared, { entries: [], totalUpdates: 0, firstUpdatedAt: null })
  assert.deepEqual(loadEgressHistory(mem), { entries: [], totalUpdates: 0, firstUpdatedAt: null })
})

test("10. History helper: failed saves record nothing via real recordEgressSaveToHistory()", () => {
  const mem = createMemoryStorage()
  const entry = {
    timestamp: "2026-12-15T12:05:00.000Z",
    source: "Manual save",
    usedGb: 0.003,
    planLimitGb: 5,
    percentDisplay: "<0.1%",
    cycleStart: "2026-12-04",
    cycleEnd: "2027-01-04",
  }

  // Failed save with error -> must record nothing
  const failedWithError = recordEgressSaveToHistory({ row: null, error: "Network error" }, entry, mem)
  assert.equal(failedWithError.recorded, false)
  assert.equal(failedWithError.store.totalUpdates, 0)
  assert.equal(failedWithError.store.entries.length, 0)

  // Failed save with null row -> must record nothing
  const failedNullRow = recordEgressSaveToHistory({ row: null }, entry, mem)
  assert.equal(failedNullRow.recorded, false)
  assert.equal(loadEgressHistory(mem).totalUpdates, 0)

  // Successful save -> records exactly 1 entry
  const succeeded = recordEgressSaveToHistory({ row: { updated_at: entry.timestamp } }, entry, mem)
  assert.equal(succeeded.recorded, true)
  assert.equal(succeeded.store.totalUpdates, 1)
  assert.equal(succeeded.store.entries.length, 1)
  assert.equal(succeeded.store.entries[0].usedGb, 0.003)
})

test("11. canParseEgressText helper: empty, whitespace, normal, markdown links, very long text, and busy=true", () => {
  assert.equal(canParseEgressText("", false), false)
  assert.equal(canParseEgressText("   \n\t  ", false), false)
  assert.equal(canParseEgressText(null, false), false)
  assert.equal(canParseEgressText(undefined, false), false)
  assert.equal(canParseEgressText("Egress\n0.01 / 5 GB", false), true)
  assert.equal(canParseEgressText("[Egress](https://example.com/usage#egress)\n[0.003 / 5 GB (<1%)](https://example.com/usage#egress)", false), true)
  assert.equal(canParseEgressText("a".repeat(100000), false), true)
  assert.equal(canParseEgressText("Egress\n0.01 / 5 GB", true), false)
})

test("12. Snapshot serialization round-trip preserves all 6 metrics, units, and savedAt timestamp", () => {
  const parsed = parseSupabaseUsageText(`
Egress
0.003 / 5 GB
Database size
48 / 500 MB
Monthly active users
0 / 50,000
File storage
0.039 / 1 GB
Log Ingestion
0.007 / 1 GB
Log Query
0 / 100 GB
`)
  assert.ok(parsed)
  parsed.capturedAt = "2026-12-15T20:00:00.000Z"

  const compact = serializeUsageSnapshot(parsed, "Pasted text")
  assert.equal(compact.savedAt, "2026-12-15T20:00:00.000Z")
  assert.equal(compact.source, "Pasted text")
  assert.equal(compact.metrics.length, 6)

  const roundTripped = deserializeCompactSnapshot(JSON.parse(JSON.stringify(compact)))
  assert.ok(roundTripped)
  assert.equal(roundTripped.capturedAt, "2026-12-15T20:00:00.000Z")
  assert.equal(roundTripped.egress?.used, 0.003)
  assert.equal(roundTripped.egress?.raw, "0.003 / 5 GB")
  assert.equal(roundTripped.databaseSize?.used, 48)
  assert.equal(roundTripped.databaseSize?.raw, "48 / 500 MB")
  assert.equal(roundTripped.mau?.limit, 50000)
  assert.equal(roundTripped.fileStorage?.used, 0.039)
  assert.equal(roundTripped.logIngestion?.used, 0.007)
  assert.equal(roundTripped.logQuery?.limit, 100)
})

test("13. Newest-wins between Supabase snapshot and local snapshot", () => {
  const older = { capturedAt: "2026-12-15T10:00:00.000Z", egress: { label: "Egress", used: 0.01, limit: 5, unit: "GB", raw: "0.01 / 5 GB" } }
  const newer = { capturedAt: "2026-12-15T18:00:00.000Z", egress: { label: "Egress", used: 0.05, limit: 5, unit: "GB", raw: "0.05 / 5 GB" } }

  // Remote newer than local -> remote wins
  assert.equal(pickNewestUsageSnapshot(newer, older)?.egress?.used, 0.05)
  // Local newer than remote -> local wins
  assert.equal(pickNewestUsageSnapshot(older, newer)?.egress?.used, 0.05)
  // Device that never pasted (local null) -> remote wins
  assert.equal(pickNewestUsageSnapshot(older, null)?.egress?.used, 0.01)
  // No remote snapshot -> local wins
  assert.equal(pickNewestUsageSnapshot(null, newer)?.egress?.used, 0.05)
  // Neither exists -> null
  assert.equal(pickNewestUsageSnapshot(null, null), null)
})

test("14. Missing snapshot column triggers exactly one fallback retry and never retries again this session", async () => {
  const state = { snapshotColumnMissing: false }
  const queriedColumns = []

  const mockQuery = async (columns) => {
    queriedColumns.push(columns)
    if (columns.includes("snapshot")) {
      return { data: null, error: { code: "42703", message: 'column egress_monitor.snapshot does not exist' } }
    }
    return { data: { id: "1", used_gb: 0.01 }, error: null }
  }

  // First session read: tries with snapshot -> 42703 -> exactly 1 retry without snapshot
  const first = await fetchRowWithSnapshotFallback(mockQuery, state)
  assert.equal(first.usedFallback, true)
  assert.equal(first.error, null)
  assert.equal(state.snapshotColumnMissing, true)
  assert.deepEqual(queriedColumns, [EGRESS_COLUMNS_WITH_SNAPSHOT, EGRESS_COLUMNS_BASE])

  // Subsequent read in same session: goes straight to base columns, never retries snapshot again
  const second = await fetchRowWithSnapshotFallback(mockQuery, state)
  assert.equal(second.usedFallback, false)
  assert.equal(second.error, null)
  assert.deepEqual(queriedColumns, [EGRESS_COLUMNS_WITH_SNAPSHOT, EGRESS_COLUMNS_BASE, EGRESS_COLUMNS_BASE])
})

test("15. Manual save keeps existing snapshot unchanged (never nulls it) and omits snapshot when column missing", () => {
  const existingSnapshot = {
    savedAt: "2026-12-15T18:00:00.000Z",
    source: "Pasted text",
    metrics: [{ key: "egress", used: 0.003, limit: 5, unit: "GB" }],
  }

  // Manual save (snapshot omitted / undefined) keeps existingSnapshot
  const manualPayload = buildEgressUpsertPayload({
    userId: "user-1",
    plan_limit_gb: 5,
    used_gb: 0.02,
    cycle_start: "2026-12-04",
    cycle_end: "2027-01-04",
    usage_url: "https://supabase.com/dashboard/org/example/usage#egress",
    est_used_mb: 1.5,
    existingSnapshot,
    snapshotColumnMissing: false,
  })
  assert.deepEqual(manualPayload.snapshot, existingSnapshot)

  // When snapshot column is missing, snapshot key is omitted completely
  const missingColPayload = buildEgressUpsertPayload({
    userId: "user-1",
    plan_limit_gb: 5,
    used_gb: 0.02,
    cycle_start: "2026-12-04",
    cycle_end: "2027-01-04",
    usage_url: null,
    est_used_mb: 0,
    existingSnapshot,
    snapshotColumnMissing: true,
  })
  assert.equal("snapshot" in missingColPayload, false)
})

test("16. Clear-all removes local snapshot, screenshot, history, and total counter", () => {
  const mem = createMemoryStorage()
  const SNAP_KEY = "slh_egress_usage_snapshot_v1"
  const SHOT_KEY = "slh_egress_usage_screenshot_v1"

  mem.setItem(SNAP_KEY, JSON.stringify({ capturedAt: "2026-12-15T18:00:00.000Z" }))
  mem.setItem(SHOT_KEY, JSON.stringify({ dataUrl: "data:image/jpeg;base64,abc", capturedAt: "2026-12-15T18:00:00.000Z", sizeKb: 12 }))
  appendEgressHistory(
    {
      timestamp: "2026-12-15T18:00:00.000Z",
      source: "Pasted text",
      usedGb: 0.003,
      planLimitGb: 5,
      percentDisplay: "<0.1%",
      cycleStart: "2026-12-04",
      cycleEnd: "2027-01-04",
    },
    mem
  )
  assert.equal(loadEgressHistory(mem).totalUpdates, 1)

  const cleared = clearAllLocalEgressStorage({ snapshotKey: SNAP_KEY, screenshotKey: SHOT_KEY }, mem)
  assert.equal(mem.getItem(SNAP_KEY), null)
  assert.equal(mem.getItem(SHOT_KEY), null)
  assert.equal(mem.getItem(EGRESS_HISTORY_LS_KEY), null)
  assert.deepEqual(cleared, { entries: [], totalUpdates: 0, firstUpdatedAt: null })
  assert.equal(loadEgressHistory(mem).totalUpdates, 0)
})

test("17. Clear-all with checkbox checked builds reset payload keeping plan limit, cycle dates, and link", () => {
  const payload = buildEgressResetPayload({
    userId: "user-1",
    plan_limit_gb: 5,
    cycle_start: "2026-12-04",
    cycle_end: "2027-01-04",
    usage_url: "https://supabase.com/dashboard/org/example",
    snapshotColumnMissing: false,
    updated_at: "2026-12-15T21:00:00.000Z",
  })
  assert.equal(payload.used_gb, 0)
  assert.equal(payload.est_used_mb, 0)
  assert.equal(payload.snapshot, null)
  assert.equal(payload.plan_limit_gb, 5)
  assert.equal(payload.cycle_start, "2026-12-04")
  assert.equal(payload.cycle_end, "2027-01-04")
  assert.equal(payload.usage_url, "https://supabase.com/dashboard/org/example")

  // If snapshot column is missing, omit snapshot from reset payload
  const payloadNoSnap = buildEgressResetPayload({
    userId: "user-1",
    plan_limit_gb: 5,
    cycle_start: "2026-12-04",
    cycle_end: "2027-01-04",
    usage_url: "https://supabase.com/dashboard/org/example",
    snapshotColumnMissing: true,
  })
  assert.equal("snapshot" in payloadNoSnap, false)
  assert.equal(payloadNoSnap.used_gb, 0)
  assert.equal(payloadNoSnap.est_used_mb, 0)
})

test("18. Clear-all with checkbox unchecked clears local storage and makes zero Supabase calls via executeClearAllEgress()", async () => {
  const mem = createMemoryStorage()
  let supabaseCalls = 0

  mem.setItem("slh_egress_usage_snapshot_v1", '{"capturedAt":"2026-12-15T18:00:00.000Z"}')
  const outcome = await executeClearAllEgress({
    alsoResetSupabase: false,
    clearLocal: () =>
      clearAllLocalEgressStorage(
        { snapshotKey: "slh_egress_usage_snapshot_v1", screenshotKey: "slh_egress_usage_screenshot_v1" },
        mem
      ),
    resetRemote: async () => {
      supabaseCalls++
      return { ok: true }
    },
  })

  assert.equal(outcome.remoteCalled, false)
  assert.equal(supabaseCalls, 0)
  assert.equal(mem.getItem("slh_egress_usage_snapshot_v1"), null)
})
