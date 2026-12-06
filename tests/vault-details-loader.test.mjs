import assert from "node:assert/strict"
import test from "node:test"

// Lightweight inline port/verification of VaultDetailsLoader contract via dynamic TS/ESM check
// We test the compiled logic using Node's native test runner by importing from lib/vault-details-loader.ts
// (Node 22+ supports type-stripping, or we can run with tsx / node --experimental-strip-types).
import {
  VaultDetailsLoader,
  hasCompleteVaultDetails,
  mergeListWithCachedDetails,
} from "../lib/vault-details-loader.ts"

const RECORDS = [
  { id: "rec-1", title: "Flipboard", username: "rick@example.com", website: "flipboard.com", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" },
  { id: "rec-2", title: "GitHub", username: "rickdev", website: "github.com", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" },
  { id: "rec-3", title: "Chase Bank", username: "rberube", website: "chase.com", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" },
  { id: "rec-4", title: "Netflix", username: "rick@tv.com", website: "netflix.com", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" },
  { id: "rec-5", title: "AWS Console", username: "admin", website: "aws.amazon.com", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" },
]

function makeFullRecord(base) {
  return {
    ...base,
    password: `secret-for-${base.id}`,
    notes: `notes-for-${base.id}`,
    item_metadata: { custom_fields: [{ label: "PIN", value: "1234" }] },
    _detailsLoaded: true,
  }
}

test("hasCompleteVaultDetails rejects Tier 1 light projections and partial cache entries", () => {
  assert.equal(hasCompleteVaultDetails(RECORDS[0]), false)
  assert.equal(hasCompleteVaultDetails({ ...RECORDS[0], _detailsLoaded: true }), false)
  assert.equal(hasCompleteVaultDetails({ ...RECORDS[0], _detailsLoaded: true, password: "abc" }), false)
  assert.equal(hasCompleteVaultDetails(makeFullRecord(RECORDS[0])), true)
  // Empty string password/notes are valid if keys exist
  assert.equal(
    hasCompleteVaultDetails({ ...RECORDS[0], _detailsLoaded: true, password: "", notes: "", item_metadata: {} }),
    true
  )
})

test("rapid A -> B -> A selection always ends showing A loaded", async () => {
  let calls = 0
  const loader = new VaultDetailsLoader({
    timeoutMs: 500,
    fetcher: (id, signal) =>
      new Promise((resolve, reject) => {
        calls++
        const delay = id === "rec-2" ? 45 : 15
        const t = setTimeout(() => {
          if (signal?.aborted) return reject(new Error("aborted"))
          const base = RECORDS.find((r) => r.id === id)
          resolve(makeFullRecord(base))
        }, delay)
        signal?.addEventListener("abort", () => {
          clearTimeout(t)
          reject(new Error("aborted"))
        })
      }),
  })

  const p1 = loader.select("rec-1", RECORDS[0])
  const p2 = loader.select("rec-2", RECORDS[1])
  const p3 = loader.select("rec-1", RECORDS[0])

  await Promise.allSettled([p1, p2, p3])
  const state = loader.getState("rec-1")
  assert.equal(loader.getActiveId(), "rec-1")
  assert.equal(state.status, "loaded")
  assert.equal(state.data?.password, "secret-for-rec-1")
  assert.ok(calls >= 2)
  loader.dispose()
})

test("list refresh mid-load or after load NEVER drops cached details", async () => {
  const loader = new VaultDetailsLoader({
    timeoutMs: 500,
    fetcher: async (id) => {
      const base = RECORDS.find((r) => r.id === id)
      return makeFullRecord(base)
    },
  })

  await loader.select("rec-1", RECORDS[0])
  assert.equal(loader.getState("rec-1").status, "loaded")

  // Simulate a list refresh returning fresh light-projected rows (no password/notes/item_metadata)
  const refreshedList = RECORDS.map((r) => ({ ...r, title: `${r.title} (synced)` }))
  loader.syncListRecords(refreshedList)

  const state = loader.getState("rec-1")
  assert.equal(state.status, "loaded")
  assert.equal(state.data?.title, "Flipboard (synced)")
  assert.equal(state.data?.password, "secret-for-rec-1")
  assert.equal(state.data?.notes, "notes-for-rec-1")

  const merged = mergeListWithCachedDetails(refreshedList[0], loader.getCached("rec-1"))
  assert.equal(merged.password, "secret-for-rec-1")
  loader.dispose()
})

test("5 records, 200 random rapid selections with failures, slow responses, and mid-load list refreshes", async () => {
  // Deterministic PRNG for reproducible tests
  let seed = 42
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  const origConsoleError = console.error
  console.error = () => {} // silence expected failure logs during stress test

  try {
    const loader = new VaultDetailsLoader({
      timeoutMs: 80,
      fetcher: (id, signal) =>
        new Promise((resolve, reject) => {
          const r = nextRand()
          const delay = r < 0.15 ? 20 : r < 0.35 ? 10 : 2
          const shouldFail = r > 0.72 && r <= 0.88
          const shouldTimeout = r > 0.88

          const t = setTimeout(() => {
            if (signal?.aborted) return reject(new Error("aborted"))
            if (shouldFail) return reject(new Error(`Simulated network error for ${id}`))
            const base = RECORDS.find((rec) => rec.id === id)
            resolve(makeFullRecord(base))
          }, shouldTimeout ? 150 : delay)

          signal?.addEventListener("abort", () => {
            clearTimeout(t)
            reject(new Error("aborted"))
          })
        }),
    })

    for (let i = 0; i < 200; i++) {
      const idx = Math.floor(nextRand() * RECORDS.length)
      const target = RECORDS[idx]

      // Fire rapid selection (sometimes burst 2-3 clicks before awaiting)
      const p = loader.select(target.id, target)

      // Mid-load list refresh 25% of the time
      if (nextRand() < 0.25) {
        loader.syncListRecords(RECORDS.map((r) => ({ ...r })))
      }

      // Every 3rd step, wait for the selection to settle and verify invariants
      if (i % 3 === 0 || i === 199) {
        await p
        const activeId = loader.getActiveId()
        assert.equal(activeId, target.id)
        const st = loader.getState(activeId)
        assert.notEqual(st.status, "loading", `Iteration ${i}: drawer stuck in loading/placeholders for ${activeId}`)
        assert.notEqual(st.status, "idle", `Iteration ${i}: drawer stayed idle for ${activeId}`)
        if (st.status === "loaded") {
          assert.equal(st.data?.id, activeId)
          assert.equal(st.data?.password, `secret-for-${activeId}`)
        } else {
          assert.equal(st.status, "error")
          assert.ok(st.error && st.error.length > 0, "Error state must include a real message")
        }
      }
    }

    loader.dispose()
  } finally {
    console.error = origConsoleError
  }
})
