import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  AG_STATUS_NOTE_MAX_LEN,
  applyBulkAgentPlanToRows,
  buildBulkAgentPlan,
  clampStatusNote,
  cloudRecordsToTrackerData,
  compactOfflineQueue,
  computeBrowserMergePlan,
  detectOptimisticConflict,
  extractSupabaseProjectRef,
  getAgentTriState,
  getEnvironmentBadgeInfo,
  trackerDataToCloudRecords,
} from "../lib/ag-tracker-sync.ts"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, "..")

test("Environment badge extracts Supabase project ref only (never secrets)", () => {
  assert.equal(extractSupabaseProjectRef("https://abcdefgh1234.supabase.co"), "abcdefgh1234")
  assert.deepEqual(
    getEnvironmentBadgeInfo("localhost", "https://abcdefgh1234.supabase.co"),
    { env: "Local", projectRef: "abcdefgh1234" }
  )
  assert.deepEqual(
    getEnvironmentBadgeInfo("example.netlify.app", "https://abcdefgh1234.supabase.co"),
    { env: "Live", projectRef: "abcdefgh1234" }
  )
})

test("Lossless cloud round-trip preserves all fields, status notes (500-char clamp), and lock state", () => {
  const longNote = "x".repeat(600)
  const sample = {
    trackers: [
      {
        id: "t-1",
        title: "12-14-2026",
        day: "12-14-2026",
        appName: "SynthApp",
        trackerNotes: "Day summary",
        rows: [
          {
            id: "row-1",
            label: "Acct Alpha",
            statusReason: "Out of quota",
            statusNote: longNote,
            statusNoteUpdatedAt: "2026-12-14T10:00:00.000Z",
            statusChangedWithoutNote: false,
            locked: true,
            lines: [
              {
                id: "l-1",
                agent: "Gemini",
                googleAccount: "alpha@example.test",
                usedOn: "2026-12-14T09:00",
                nextAvailable: "2026-12-15T09:00",
                status: "Done",
                notes: "hit daily cap",
              },
              {
                id: "l-2",
                agent: "Claude",
                googleAccount: "alpha@example.test",
                usedOn: "",
                nextAvailable: "",
                status: "",
                notes: "",
              },
            ],
          },
        ],
      },
    ],
    activeTrackerIndex: 0,
    options: { customGoogleAccounts: ["alpha@example.test"] },
  }

  const { accounts, agents } = trackerDataToCloudRecords(sample, "2026-12-14T12:00:00.000Z")
  assert.equal(accounts.length, 1)
  assert.equal(agents.length, 2)
  assert.equal(accounts[0].status_note.length, AG_STATUS_NOTE_MAX_LEN)
  assert.equal(clampStatusNote(longNote).length, AG_STATUS_NOTE_MAX_LEN)
  assert.equal(accounts[0].locked, true)

  const restored = cloudRecordsToTrackerData(accounts)
  assert.ok(restored)
  assert.equal(restored.trackers[0].rows[0].label, "Acct Alpha")
  assert.equal(restored.trackers[0].rows[0].statusReason, "Out of quota")
  assert.equal(restored.trackers[0].rows[0].statusNote?.length, AG_STATUS_NOTE_MAX_LEN)
  assert.equal(restored.trackers[0].rows[0].locked, true)
  assert.equal(restored.trackers[0].rows[0].lines.length, 2)
})

test("Optimistic concurrency detects two clients editing the same account", () => {
  const baseTime = "2026-12-14T10:00:00.000Z"
  const localRow = {
    id: "row-1",
    tracker_id: "t-1",
    tracker_title: "12-14-2026",
    tracker_day: "12-14-2026",
    app_name: "",
    tracker_notes: "",
    label: "Acct Alpha",
    google_email: "alpha@example.test",
    status: "Done",
    status_reason: "Out of quota",
    status_note: "Edited on Local",
    status_note_updated_at: "2026-12-14T10:05:00.000Z",
    status_changed_without_note: false,
    locked: false,
    disabled: false,
    sort_order: 0,
    lines_json: [],
    updated_at: "2026-12-14T10:05:00.000Z",
  }
  const remoteRow = {
    ...localRow,
    status_reason: "Waiting for quota reset",
    status_note: "Edited on Live",
    updated_at: "2026-12-14T10:04:00.000Z",
  }

  // No conflict when timestamps match
  assert.equal(detectOptimisticConflict(localRow, { ...remoteRow, updated_at: baseTime }, baseTime), null)

  // Conflict detected when remote updated_at advanced since baseTime
  const conflict = detectOptimisticConflict(localRow, remoteRow, baseTime)
  assert.ok(conflict)
  assert.equal(conflict.accountId, "row-1")
  assert.ok(conflict.diffs.some((d) => d.field === "Status Reason"))
  assert.ok(conflict.diffs.some((d) => d.field === "Status Note"))
})

test("One-time browser merge deduplicates duplicate lines, flags conflicts side-by-side, and never deletes remote rows", () => {
  const mkRow = (id, label, note) => ({
    id,
    tracker_id: "t-1",
    tracker_title: "12-14-2026",
    tracker_day: "12-14-2026",
    app_name: "",
    tracker_notes: "",
    label,
    google_email: "",
    status: "",
    status_reason: "",
    status_note: note,
    status_note_updated_at: null,
    status_changed_without_note: false,
    locked: false,
    disabled: false,
    sort_order: 0,
    lines_json: [],
    updated_at: "2026-12-14T10:00:00.000Z",
  })

  const localAccounts = [
    mkRow("loc-1", "Acct One", "Local note"),
    mkRow("loc-1-dup", "Acct One", "Duplicate local line"),
    mkRow("loc-2", "Acct Two", "Brand new local"),
  ]
  const remoteAccounts = [
    mkRow("rem-1", "Acct One", "Cloud note"),
    mkRow("rem-3", "Acct Remote Only", "Must stay"),
  ]

  const plan = computeBrowserMergePlan(localAccounts, remoteAccounts)
  // Duplicate "Acct One" is collapsed; Acct One is a conflict, Acct Two is new; Acct Remote Only is untouched
  assert.equal(plan.length, 2)
  assert.equal(plan[0].kind, "conflict")
  assert.equal(plan[0].accountId, "rem-1")
  assert.equal(plan[1].kind, "new")
  assert.equal(plan[1].label, "Acct Two")
})

test("Offline queue compaction collapses repeated edits and preserves deletes", () => {
  const compacted = compactOfflineQueue([
    { id: "1", accountId: "a1", type: "upsert", baseUpdatedAt: "t0", queuedAt: "t1" },
    { id: "2", accountId: "a1", type: "upsert", baseUpdatedAt: "t1", queuedAt: "t2" },
    { id: "3", accountId: "a2", type: "upsert", baseUpdatedAt: "t0", queuedAt: "t1" },
    { id: "4", accountId: "a2", type: "delete", queuedAt: "t3" },
  ])
  assert.equal(compacted.length, 2)
  const a1 = compacted.find((c) => c.accountId === "a1")
  const a2 = compacted.find((c) => c.accountId === "a2")
  assert.equal(a1?.baseUpdatedAt, "t0")
  assert.equal(a2?.type, "delete")
})

test("Bulk agents: tri-state, remove/add, Gemini only, restore previous, skips locked/disabled, honors exclusions", () => {
  const rows = [
    {
      id: "r1",
      label: "Acct 1",
      lines: [
        { id: "l1", agent: "Gemini", googleAccount: "", usedOn: "", nextAvailable: "", notes: "" },
        { id: "l2", agent: "Claude", googleAccount: "", usedOn: "", nextAvailable: "", notes: "" },
      ],
    },
    {
      id: "r2",
      label: "Acct 2",
      locked: true,
      lines: [
        { id: "l3", agent: "Gemini", googleAccount: "", usedOn: "", nextAvailable: "", notes: "" },
        { id: "l4", agent: "Claude", googleAccount: "", usedOn: "", nextAvailable: "", notes: "" },
      ],
    },
    {
      id: "r3",
      label: "Acct 3",
      lines: [
        { id: "l5", agent: "Gemini", googleAccount: "", usedOn: "", nextAvailable: "", notes: "" },
      ],
    },
  ]

  assert.deepEqual(getAgentTriState(rows, "Gemini"), { state: "all_on", onCount: 3, totalCount: 3 })
  assert.deepEqual(getAgentTriState(rows, "Claude"), { state: "mixed", onCount: 2, totalCount: 3 })
  assert.deepEqual(getAgentTriState(rows, "GPT-OSS"), { state: "all_off", onCount: 0, totalCount: 3 })

  // Remove Claude: r1 changes, r2 skipped (locked), r3 already has no Claude
  const removePlan = buildBulkAgentPlan(rows, "remove", "Claude")
  assert.equal(removePlan.affectedCount, 1)
  assert.equal(removePlan.skippedCount, 1)

  // Add GPT-OSS with r3 excluded
  const addPlan = buildBulkAgentPlan(rows, "add", "GPT-OSS")
  assert.equal(addPlan.affectedCount, 2)
  const afterAdd = applyBulkAgentPlanToRows(rows, addPlan, new Set(["r3"]), () => "new-id")
  assert.equal(afterAdd[0].lines.some((l) => l.agent === "GPT-OSS"), true)
  assert.equal(afterAdd[1].lines.some((l) => l.agent === "GPT-OSS"), false) // locked skipped
  assert.equal(afterAdd[2].lines.some((l) => l.agent === "GPT-OSS"), false) // excluded

  // Gemini only preset
  const gemPlan = buildBulkAgentPlan(afterAdd, "gemini_only", "Gemini")
  const afterGem = applyBulkAgentPlanToRows(afterAdd, gemPlan, new Set(), () => "new-id")
  assert.deepEqual(afterGem[0].lines.map((l) => l.agent), ["Gemini"])
  assert.equal(afterGem[1].lines.length, 2) // locked untouched
})

test("SQL migration enforces IF NOT EXISTS, DROP POLICY IF EXISTS, and RLS on both tables", () => {
  const sql = fs.readFileSync(
    path.join(repoRoot, "supabase/migrations/20261214_ag_tracker_sync.sql"),
    "utf8"
  )
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.ag_accounts"))
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.ag_account_agents"))
  assert.ok(sql.includes("ALTER TABLE public.ag_accounts ENABLE ROW LEVEL SECURITY"))
  assert.ok(sql.includes("ALTER TABLE public.ag_account_agents ENABLE ROW LEVEL SECURITY"))
  assert.ok(sql.includes("DROP POLICY IF EXISTS"))
  assert.ok(sql.includes("NOTIFY pgrst, 'reload schema';"))
})
