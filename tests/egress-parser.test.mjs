import test from "node:test"
import assert from "node:assert/strict"

import {
  EGRESS_HISTORY_LS_KEY,
  EGRESS_HISTORY_MAX_ENTRIES,
  appendEgressHistory,
  canParseEgressText,
  clearEgressHistory,
  formatCycleRange,
  formatGbLimit,
  formatGbValue,
  formatIsoDateDisplay,
  formatPercentDisplay,
  loadEgressHistory,
  parseBillingPeriodFromLines,
  parseSupabaseUsageText,
  recordEgressSaveToHistory,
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
