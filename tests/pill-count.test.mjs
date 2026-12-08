import assert from "node:assert/strict"
import test from "node:test"
import { calculatePillCountEstimate } from "../lib/pill-count.ts"

// Simple independent ledger oracle for property-based verification
function ledgerRemaining(meta, now, scheduledSlotsInWindow) {
  const pillsPerDose = meta.pillsPerDose ?? 1
  const baseline = meta.countBaseline
  const baselineTs = new Date(meta.countBaselineDate).getTime()
  const nowTs = now.getTime()

  const takenInWindow = (meta.takenLog || []).filter((e) => {
    const t = new Date(e.timestamp).getTime()
    return t >= baselineTs && t <= nowTs
  }).length

  const skippedInWindow = (meta.skippedLog || []).filter((e) => {
    const t = new Date(e.timestamp).getTime()
    return t >= baselineTs && t <= nowTs
  }).length

  if (meta.frequency === "As needed" || meta.countMethod === "logged") {
    return Math.max(0, Math.round((baseline - takenInWindow * pillsPerDose) * 100) / 100)
  }

  const extraTaken = Math.max(0, takenInWindow - scheduledSlotsInWindow)
  const consumed = Math.max(0, (scheduledSlotsInWindow + extraTaken - skippedInWindow) * pillsPerDose)
  return Math.max(0, Math.round((baseline - consumed) * 100) / 100)
}

test("500 random sequences of log, edit-time, edit-across-midnight, delete, skip & reload on scheduled and as-needed meds", () => {
  // Deterministic PRNG
  let seed = 20261207
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  const pickInt = (min, max) => min + Math.floor(rand() * (max - min + 1))

  // Fixed reference window: baseline Dec 1 00:00 local, now Dec 7 23:30 local -> 7 daily 21:00 slots
  const baselineDate = new Date(2026, 11, 1, 0, 0, 0, 0)
  const now = new Date(2026, 11, 7, 23, 30, 0, 0)
  const SCHEDULED_SLOTS = 7 // Dec 1..7 at 21:00

  const configs = [
    {
      name: "Scheduled (schedule mode)",
      baseMeta: {
        trackInventory: true,
        frequency: "Once Daily - Bedtime",
        reminders: ["21:00"],
        pillsPerDose: 1,
        countBaseline: 30,
        countBaselineDate: baselineDate.toISOString(),
        countMethod: "schedule",
      },
    },
    {
      name: "Scheduled (logged-only mode)",
      baseMeta: {
        trackInventory: true,
        frequency: "Once Daily - Bedtime",
        reminders: ["21:00"],
        pillsPerDose: 1,
        countBaseline: 30,
        countBaselineDate: baselineDate.toISOString(),
        countMethod: "logged",
      },
    },
    {
      name: "As-needed med",
      baseMeta: {
        trackInventory: true,
        frequency: "As needed",
        reminders: [],
        pillsPerDose: 2,
        countBaseline: 40,
        countBaselineDate: baselineDate.toISOString(),
        countMethod: "logged",
      },
    },
  ]

  for (const cfg of configs) {
    for (let seq = 0; seq < 500; seq++) {
      let meta = {
        ...cfg.baseMeta,
        takenLog: [],
        skippedLog: [],
      }

      const opsCount = pickInt(5, 16)
      for (let step = 0; step < opsCount; step++) {
        const op = pickInt(0, 5)
        const beforeEst = calculatePillCountEstimate(meta, now)

        if (op === 0) {
          // Log Taken (either before baseline Nov 25-30 OR inside window Dec 1-7)
          const beforeBaseline = rand() < 0.25
          const dt = beforeBaseline
            ? new Date(2026, 10, pickInt(25, 30), pickInt(0, 23), pickInt(0, 59))
            : new Date(2026, 11, pickInt(1, 7), pickInt(0, 22), pickInt(0, 59))
          meta.takenLog = [...meta.takenLog, { timestamp: dt.toISOString() }]
          const afterEst = calculatePillCountEstimate(meta, now)
          if (beforeBaseline) {
            assert.equal(afterEst.remaining, beforeEst.remaining, `${cfg.name} seq ${seq}: pre-baseline Taken must never change count`)
          }
        } else if (op === 1) {
          // Log Skipped (before baseline or inside window)
          const beforeBaseline = rand() < 0.25
          const dt = beforeBaseline
            ? new Date(2026, 10, pickInt(25, 30), 21, 0)
            : new Date(2026, 11, pickInt(1, 7), 21, 0)
          meta.skippedLog = [...meta.skippedLog, { timestamp: dt.toISOString() }]
          const afterEst = calculatePillCountEstimate(meta, now)
          if (beforeBaseline) {
            assert.equal(afterEst.remaining, beforeEst.remaining, `${cfg.name} seq ${seq}: pre-baseline Skipped must never change count`)
          }
        } else if (op === 2 && meta.takenLog.length > 0) {
          // Edit Taken time WITHIN same side of baseline (including across midnight Dec 3 23:50 -> Dec 4 00:15)
          const idx = pickInt(0, meta.takenLog.length - 1)
          const oldTs = new Date(meta.takenLog[idx].timestamp).getTime()
          const wasInWindow = oldTs >= baselineDate.getTime() && oldTs <= now.getTime()
          const nextDt = wasInWindow
            ? new Date(2026, 11, pickInt(1, 7), pickInt(0, 23) === 23 ? 0 : pickInt(0, 22), pickInt(0, 59))
            : new Date(2026, 10, pickInt(24, 30), pickInt(0, 23), pickInt(0, 59))
          meta.takenLog = meta.takenLog.map((e, i) => (i === idx ? { ...e, timestamp: nextDt.toISOString() } : e))
          const afterEst = calculatePillCountEstimate(meta, now)
          assert.equal(
            afterEst.remaining,
            beforeEst.remaining,
            `${cfg.name} seq ${seq}: editing time without crossing baseline must never change count`
          )
        } else if (op === 3 && meta.takenLog.length > 0) {
          // Edit Taken time ACROSS baseline boundary (Dec 2 <-> Nov 29)
          const idx = pickInt(0, meta.takenLog.length - 1)
          const oldTs = new Date(meta.takenLog[idx].timestamp).getTime()
          const wasInWindow = oldTs >= baselineDate.getTime()
          const crossed = wasInWindow ? new Date(2026, 10, 29, 12, 0) : new Date(2026, 11, 2, 12, 0)
          meta.takenLog = meta.takenLog.map((e, i) => (i === idx ? { ...e, timestamp: crossed.toISOString() } : e))
        } else if (op === 4 && (meta.takenLog.length > 0 || meta.skippedLog.length > 0)) {
          // Delete an entry and verify adding it back reverses exactly
          const deleteTaken = meta.takenLog.length > 0 && (meta.skippedLog.length === 0 || rand() < 0.6)
          if (deleteTaken) {
            const idx = pickInt(0, meta.takenLog.length - 1)
            const removed = meta.takenLog[idx]
            meta.takenLog = meta.takenLog.filter((_, i) => i !== idx)
            // Re-adding removed must restore exact beforeEst.remaining
            const restored = calculatePillCountEstimate(
              { ...meta, takenLog: [...meta.takenLog, removed] },
              now
            )
            assert.equal(restored.remaining, beforeEst.remaining, `${cfg.name} seq ${seq}: delete/re-add must reverse exactly`)
          } else {
            const idx = pickInt(0, meta.skippedLog.length - 1)
            const removed = meta.skippedLog[idx]
            meta.skippedLog = meta.skippedLog.filter((_, i) => i !== idx)
            const restored = calculatePillCountEstimate(
              { ...meta, skippedLog: [...meta.skippedLog, removed] },
              now
            )
            assert.equal(restored.remaining, beforeEst.remaining, `${cfg.name} seq ${seq}: skip delete/re-add must reverse exactly`)
          }
        } else if (op === 5) {
          // Simulate JSON serialize/reload round-trip
          const reloaded = JSON.parse(JSON.stringify(meta))
          const reloadedEst = calculatePillCountEstimate(reloaded, now)
          assert.equal(reloadedEst.remaining, beforeEst.remaining, `${cfg.name} seq ${seq}: reload must produce identical count`)
        }

        // Compare against independent ledger model after every single operation
        const actual = calculatePillCountEstimate(meta, now)
        const expected = ledgerRemaining(meta, now, SCHEDULED_SLOTS)
        assert.equal(actual.remaining, expected, `${cfg.name} seq ${seq} step ${step}: actual ${actual.remaining} !== ledger ${expected}`)
      }
    }
  }
})
