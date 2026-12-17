import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

import {
  DOSE_VISIBILITY_REFETCH_MS,
  enqueuePendingDoseWrite,
  flushPendingDoseWrites,
  loadPendingDoseWrites,
  mergeRemoteMedDoseRow,
  mergeRemoteMedDoseRows,
  shouldRefetchDosesOnVisibility,
} from "../lib/med-dose-sync.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

test("10-second focus refetch rule triggers at >=10s and skips <10s", () => {
  assert.equal(DOSE_VISIBILITY_REFETCH_MS, 10_000)
  const hiddenAt = 1_700_000_000_000
  assert.equal(shouldRefetchDosesOnVisibility(hiddenAt, hiddenAt + 9_999), false)
  assert.equal(shouldRefetchDosesOnVisibility(hiddenAt, hiddenAt + 10_000), true)
  assert.equal(shouldRefetchDosesOnVisibility(null, hiddenAt + 30_000), false)
})

test("Take on device A merges into device B immediately and older remote row never overwrites newer local record", () => {
  const deviceBMed = {
    id: "med-synth-1",
    title: "ExampleMed",
    updated_at: "2026-12-16T08:00:00.000Z",
    item_metadata: { takenLog: [], skippedLog: [] },
  }

  const deviceARemote = {
    id: "med-synth-1",
    updated_at: "2026-12-16T08:15:00.000Z",
    item_metadata: {
      takenLog: [{ timestamp: "2026-12-16T08:15:00.000Z", pillboxSlot: "morning" }],
      lastTaken: "2026-12-16T08:15:00.000Z",
    },
  }

  const merged = mergeRemoteMedDoseRows([deviceBMed], [deviceARemote])
  assert.equal(merged.changedCount, 1)
  assert.equal(merged.updatedRecords.length, 1)
  assert.equal(merged.updatedRecords[0].item_metadata.takenLog.length, 1)

  // Older remote record must NOT overwrite newer local state
  const staleRemote = {
    id: "med-synth-1",
    updated_at: "2026-12-16T07:55:00.000Z",
    item_metadata: { takenLog: [] },
  }
  const staleRes = mergeRemoteMedDoseRow(merged.updatedRecords[0], staleRemote)
  assert.equal(staleRes.shouldApply, false)
  assert.equal(staleRes.doseChanged, false)
  assert.equal(staleRes.merged.item_metadata.takenLog.length, 1)
})

test("Offline Take queues locally and syncs automatically when back online", async () => {
  const uid = "synth-user-offline-1"
  enqueuePendingDoseWrite(uid, {
    medId: "med-synth-2",
    item_metadata: { takenLog: [{ timestamp: "2026-12-16T09:00:00.000Z" }] },
    updated_at: "2026-12-16T09:00:00.000Z",
    action: "take",
  })
  assert.equal(loadPendingDoseWrites(uid).length, 1)

  // Still offline -> fails, stays queued
  const failRes = await flushPendingDoseWrites(uid, async () => false)
  assert.equal(failRes.flushed, 0)
  assert.equal(failRes.remaining, 1)

  // Back online -> flushes and clears queue
  const syncedIds = []
  const okRes = await flushPendingDoseWrites(uid, async (entry) => {
    syncedIds.push(entry.medId)
    return true
  })
  assert.equal(okRes.flushed, 1)
  assert.equal(okRes.remaining, 0)
  assert.deepEqual(syncedIds, ["med-synth-2"])
  assert.equal(loadPendingDoseWrites(uid).length, 0)
})

test("Dose sync uses explicit columns only (no select *, no polling) and keeps Pill Box footer outside fixed box", () => {
  const api = read("lib/med-dose-sync-api.ts")
  assert.match(api, /\.select\("id, item_metadata, updated_at"\)/)
  assert.doesNotMatch(api, /select\(\s*["']\*["']\s*\)/)
  assert.doesNotMatch(api, /setInterval\s*\(|\.\s*channel\s*\(/)

  const modal = read("components/health-ui/pillbox-modal.tsx")
  assert.match(modal, /data-pillbox-dose-saved="true"/)
  assert.match(modal, /data-pillbox-dose-unsynced="true"/)
  assert.match(modal, /Footer Sync Status Bar \(outside fixed pill box so nothing shifts\)/)
})
