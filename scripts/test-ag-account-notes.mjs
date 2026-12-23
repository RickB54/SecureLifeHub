import assert from "node:assert/strict"
import {
  AG_ACCOUNT_NOTE_MAX_LEN,
  clampAccountNote,
  cloudRecordsToTrackerData,
  compactOfflineQueue,
  diffAccountRows,
  trackerDataToCloudRecords,
} from "../lib/ag-tracker-sync.ts"

// 1. Clamping to 1,000 characters
const longNote = "x".repeat(1200)
const clamped = clampAccountNote(longNote)
assert.equal(clamped.length, AG_ACCOUNT_NOTE_MAX_LEN)

// 2. Round-trip through cloud rows (trackerDataToCloudRecords -> cloudRecordsToTrackerData)
const sampleData = {
  activeTrackerIndex: 0,
  options: { customGoogleAccounts: [] },
  trackers: [
    {
      id: "t-1",
      title: "Day 1",
      appName: "Tracker",
      trackerNotes: "",
      rows: [
        {
          id: "acc-rb",
          label: "RB",
          note: "Usage: 40% left for Gemini",
          noteUpdatedAt: "2026-12-23T16:40:00.000Z",
          lines: [
            {
              id: "l-1",
              googleAccount: "rb@example.com",
              usedOn: "",
              nextAvailable: "",
              status: "In use",
              notes: "",
              agent: "Gemini",
            },
          ],
        },
        {
          id: "acc-15d",
          label: "15D",
          note: "",
          lines: [],
        },
      ],
    },
  ],
}

const { accounts } = trackerDataToCloudRecords(sampleData, "2026-12-23T16:40:00.000Z")
assert.equal(accounts.length, 2)
assert.equal(accounts[0].note, "Usage: 40% left for Gemini")
assert.equal(accounts[0].note_updated_at, "2026-12-23T16:40:00.000Z")
assert.equal(accounts[1].note, null)

const restored = cloudRecordsToTrackerData(accounts)
assert.ok(restored)
assert.equal(restored.trackers[0].rows[0].note, "Usage: 40% left for Gemini")
assert.equal(restored.trackers[0].rows[0].noteUpdatedAt, "2026-12-23T16:40:00.000Z")
assert.equal(restored.trackers[0].rows[1].note, "")

// 3. Diff detection & offline queue compaction
const updatedRow = { ...accounts[0], note: "Usage: 15% left" }
const diffs = diffAccountRows(updatedRow, accounts[0])
assert.ok(diffs.some((d) => d.field === "Account Note"))

const compacted = compactOfflineQueue([
  { id: "op-1", accountId: "acc-rb", type: "upsert", row: accounts[0], queuedAt: "2026-12-23T16:40:00.000Z" },
  { id: "op-2", accountId: "acc-rb", type: "upsert", row: updatedRow, queuedAt: "2026-12-23T16:41:00.000Z" },
])
assert.equal(compacted.length, 1)
assert.equal(compacted[0].row?.note, "Usage: 15% left")

console.log("All 3 AG account note sync tests passed.")
