import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

import {
  getDoseStatusForMedDateSlot,
  getMedDayDoseSummary,
  getNextUnloggedDoseIso,
  toLocalDateKey,
} from "../lib/med-dose-status.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

test("9:27 AM log for 9:00 AM daily med shows Taken on card, Pill Box & calendar, and moves Next dose to tomorrow", () => {
  const now = new Date(2026, 11, 17, 10, 0, 0) // Thu Dec 17, 2026 10:00 AM local
  const todayStr = toLocalDateKey(now)
  const loggedAt = new Date(2026, 11, 17, 9, 27, 0).toISOString()

  const med = {
    id: "med-daily-1",
    title: "ExampleMed",
    item_metadata: {
      frequency: "Once daily",
      reminders: ["09:00"],
      takenLog: [{ timestamp: loggedAt }],
      skippedLog: [],
    },
  }

  // Unified slot check (Pill Box)
  const slotEval = getDoseStatusForMedDateSlot(med, todayStr, "morning", { now })
  assert.equal(slotEval.status, "taken")
  assert.equal(slotEval.loggedTimeLabel, "9:27 AM")
  assert.equal(slotEval.logIndex, 0)

  // Unified day summary (Meds card + Usage Calendar + Dashboard)
  const summary = getMedDayDoseSummary(med, todayStr, { now })
  assert.equal(summary.allComplete, true)
  assert.equal(summary.takenCount, 1)
  assert.equal(summary.summaryText, "Taken today at 9:27 AM")

  // Next dose moves to tomorrow at 9:00 AM
  const nextIso = getNextUnloggedDoseIso(med, now)
  assert.ok(nextIso)
  const nextDt = new Date(nextIso)
  assert.equal(toLocalDateKey(nextDt), "2026-12-18")
  assert.equal(nextDt.getHours(), 9)
  assert.equal(nextDt.getMinutes(), 0)

  // Undo clears it everywhere -> shows Due 9:00 AM and Next returns to today
  const afterUndo = {
    ...med,
    item_metadata: { ...med.item_metadata, takenLog: [] },
  }
  const undoSlot = getDoseStatusForMedDateSlot(afterUndo, todayStr, "morning", { now })
  assert.equal(undoSlot.status, "due")
  const undoSummary = getMedDayDoseSummary(afterUndo, todayStr, { now })
  assert.equal(undoSummary.allComplete, false)
  assert.equal(undoSummary.summaryText, "Due 9:00 AM")
})

test("Twice-daily med shows each dose separately (Morning Taken, Night Due) and late log matches nearest slot", () => {
  const now = new Date(2026, 11, 17, 11, 0, 0)
  const todayStr = toLocalDateKey(now)
  const morningLog = new Date(2026, 11, 17, 9, 27, 0).toISOString()

  const bidMed = {
    id: "med-bid-1",
    title: "TwiceDailyMed",
    item_metadata: {
      frequency: "Twice daily",
      reminders: ["09:00", "21:00"],
      takenLog: [{ timestamp: morningLog }],
      skippedLog: [],
    },
  }

  const summary = getMedDayDoseSummary(bidMed, todayStr, { now })
  assert.equal(summary.slots.length, 2)
  assert.equal(summary.slots[0].status, "taken")
  assert.equal(summary.slots[1].status, "upcoming")
  assert.equal(summary.allComplete, false)
  assert.equal(summary.summaryText, "Morning: Taken 9:27 AM, Night: Due")

  // Late log at 12:30 PM for a 9:00 AM single-dose med still matches Morning (never left unmatched)
  const lateMed = {
    id: "med-late-1",
    title: "LateLogMed",
    item_metadata: {
      frequency: "Once daily",
      reminders: ["09:00"],
      takenLog: [{ timestamp: new Date(2026, 11, 17, 12, 30, 0).toISOString() }],
    },
  }
  const lateEval = getDoseStatusForMedDateSlot(lateMed, todayStr, "morning", { now: new Date(2026, 11, 17, 13, 0, 0) })
  assert.equal(lateEval.status, "taken")
  assert.equal(lateEval.loggedTimeLabel, "12:30 PM")
})

test("All 5 consumers share lib/med-dose-status and Meds card renders Taken+Undo when complete", () => {
  assert.match(read("lib/pillbox.ts"), /from "\.\/med-dose-status"/)
  assert.match(read("lib/meds-due.ts"), /from "\.\/med-dose-status"/)
  assert.match(read("components/health-ui/medication-usage-calendar-modal.tsx"), /from "@\/lib\/med-dose-status"/)
  assert.match(read("components/health-ui/medication-ai-assistant.tsx"), /from "@\/lib\/med-dose-status"/)

  const medsPage = read("components/medications.tsx")
  assert.match(medsPage, /from '@\/lib\/med-dose-status'/)
  assert.match(medsPage, /data-med-card-today-status/)
  assert.match(medsPage, /data-med-card-complete-badge="true"/)
  assert.match(medsPage, /data-med-card-undo-btn="true"/)
})
