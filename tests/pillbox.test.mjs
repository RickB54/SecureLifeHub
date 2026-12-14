import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  PILLBOX_SHAPES,
  PILLBOX_COLOR_PALETTE,
  autoFillFromSchedules,
  buildMedSyncSnapshot,
  classifyMedGroup,
  computeDoorInteractionWarnings,
  computePillBoxSyncChanges,
  copyDaySlots,
  copyDoorSlotToAllDays,
  getPillSlotAriaLabel,
  getPillVisualFromMed,
  getScheduleMismatchWarning,
  getVisibleRows,
  isMedActiveForPillBox,
  movePillBetweenDoors,
  normalizePillShapeId,
  parseQuantityForDrawing,
  stepQuantity,
  toggleDoorKey,
} from "../lib/pillbox.ts"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, "..")

test("Row order: Morning first (default) and Night first, with optional yellow Afternoon middle", () => {
  assert.deepEqual(getVisibleRows(false), ["morning", "night"])
  assert.deepEqual(getVisibleRows(true), ["morning", "afternoon", "night"])
  assert.deepEqual(getVisibleRows(false, "morning_first"), ["morning", "night"])
  assert.deepEqual(getVisibleRows(true, "morning_first"), ["morning", "afternoon", "night"])
  assert.deepEqual(getVisibleRows(false, "night_first"), ["night", "morning"])
  assert.deepEqual(getVisibleRows(true, "night_first"), ["night", "afternoon", "morning"])
})

test("One door open at a time, clicking open door closes it, and ARIA labels", () => {
  let open = null
  open = toggleDoorKey(open, "1:morning")
  assert.equal(open, "1:morning")
  open = toggleDoorKey(open, "3:night")
  assert.equal(open, "3:night")
  open = toggleDoorKey(open, "3:night")
  assert.equal(open, null)

  assert.equal(getPillSlotAriaLabel(1, "morning", 3, false), "Monday morning, 3 pills, closed")
  assert.equal(
    getPillSlotAriaLabel(1, "morning", 1, true, true),
    "Monday morning, 1 pill, open, marked taken"
  )
})

test("All 10 pill shapes, 13 palette colors, two-tone colors, quantity stepper, and default white round hint", () => {
  const expectedShapes = [
    "round",
    "oval",
    "oblong",
    "capsule",
    "scored",
    "square",
    "diamond",
    "triangle",
    "half-moon",
    "other",
  ]
  assert.deepEqual(PILLBOX_SHAPES.map((s) => s.id), expectedShapes)
  assert.equal(PILLBOX_COLOR_PALETTE.length, 13)
  for (const shape of expectedShapes) assert.equal(normalizePillShapeId(shape), shape)

  const unsetVisual = getPillVisualFromMed({ id: "syn-1", title: "SynthMed A", item_metadata: {} })
  assert.equal(unsetVisual.shape, "round")
  assert.equal(unsetVisual.primaryColor, "#FFFFFF")
  assert.equal(unsetVisual.needsDesignHint, true)

  const twoToneVisual = getPillVisualFromMed({
    id: "syn-2",
    title: "SynthCap B",
    item_metadata: {
      pillShape: "capsule",
      pillColor: "#2563EB",
      pillSecondaryColor: "#FACC15",
      pillImprint: "SYN 50",
    },
  })
  assert.equal(twoToneVisual.secondaryColor, "#FACC15")
  assert.equal(twoToneVisual.imprint, "SYN 50")

  assert.deepEqual(parseQuantityForDrawing("1/2"), { wholeCount: 1, hasFraction: true, label: "1/2" })
  assert.equal(stepQuantity("1", -1), "1/2")
  assert.equal(stepQuantity("1", 1), "1.5")
})

test("Medication grouping includes scheduled, as needed, OTC/supplements, short-term, and ended/archived", () => {
  assert.equal(classifyMedGroup({ id: "1", title: "SynthDaily", item_metadata: { frequency: "Once Daily - Morning" } }, "2026-12-14"), "scheduled")
  assert.equal(classifyMedGroup({ id: "2", title: "SynthPRN", item_metadata: { frequency: "As needed" } }, "2026-12-14"), "as_needed")
  assert.equal(classifyMedGroup({ id: "3", title: "Vitamin D3", item_metadata: { frequency: "Once Daily", prescriptionType: "otc" } }, "2026-12-14"), "otc_supplements")
  assert.equal(classifyMedGroup({ id: "4", title: "SynthCourse", item_metadata: { frequency: "Twice Daily", endDate: "2026-12-28" } }, "2026-12-14"), "short_term")
  assert.equal(classifyMedGroup({ id: "5", title: "SynthOld", item_metadata: { frequency: "Once Daily", endDate: "2026-01-01" } }, "2026-12-14"), "ended_archived")
})

test("Auto-fill maps deterministic schedules, skips As needed / unmappable, and warns on mismatch", () => {
  const syntheticMeds = [
    { id: "m-am", title: "SynthMorning", item_metadata: { dosage: "10mg", frequency: "Once Daily - Morning", pillsPerDose: 1 } },
    { id: "m-pm", title: "SynthNight", item_metadata: { dosage: "5mg", frequency: "Once Daily - Bedtime", pillsPerDose: 1 } },
    { id: "m-bid", title: "SynthTwice", item_metadata: { dosage: "20mg", frequency: "Twice Daily", pillsPerDose: 2 } },
    { id: "m-tid", title: "SynthThree", item_metadata: { dosage: "50mg", frequency: "Three Times Daily", pillsPerDose: 1 } },
    { id: "m-prn", title: "SynthPRN", item_metadata: { dosage: "25mg", frequency: "As needed" } },
    { id: "m-ambig", title: "SynthOnceNoTime", item_metadata: { dosage: "100mg", frequency: "Once Daily" } },
    { id: "m-archived", title: "SynthOld", is_archived: true, item_metadata: { dosage: "10mg", frequency: "Once Daily - Morning" } },
  ]

  const resOff = autoFillFromSchedules(syntheticMeds, false, "2026-12-14")
  assert.deepEqual(resOff.placedMedIds, ["m-am", "m-pm", "m-bid"])
  assert.deepEqual(resOff.notPlaced.map((x) => x.medicationId), ["m-tid", "m-prn", "m-ambig"])

  const resOn = autoFillFromSchedules(syntheticMeds, true, "2026-12-14")
  assert.deepEqual(resOn.placedMedIds, ["m-am", "m-pm", "m-bid", "m-tid"])

  assert.equal(isMedActiveForPillBox(syntheticMeds[6], "2026-12-14"), false)
  const mismatch = getScheduleMismatchWarning(syntheticMeds[0], [
    { medication_id: "m-am", day_of_week: 1, time_slot: "night", quantity: "1" },
  ])
  assert.ok(mismatch && mismatch.includes("Morning"))
})

test("Bulk edit helpers (move, copy, copyDay, copySlotToAllDays) and Sync Banner diff", () => {
  const base = [{ medication_id: "m1", day_of_week: 1, time_slot: "morning", quantity: "1" }]
  const moved = movePillBetweenDoors(base, "m1", 1, "morning", 2, "night", false)
  assert.equal(moved.length, 1)
  assert.equal(moved[0].day_of_week, 2)
  assert.equal(moved[0].time_slot, "night")

  const copied = movePillBetweenDoors(base, "m1", 1, "morning", 2, "morning", true)
  assert.equal(copied.length, 2)

  const copiedDay = copyDaySlots(base, 1, [2, 3])
  assert.equal(copiedDay.length, 3)

  const copiedAll = copyDoorSlotToAllDays(base, 1, "morning")
  assert.equal(copiedAll.length, 7)

  // Sync Banner diff detects added, ended, archived, deleted, schedule_changed without mutating slots
  const initialMeds = [
    { id: "m1", title: "SynthOne", item_metadata: { dosage: "10mg", frequency: "Once Daily - Morning" } },
    { id: "m2", title: "SynthTwo", item_metadata: { dosage: "5mg", frequency: "Once Daily - Bedtime" } },
  ]
  const snap = buildMedSyncSnapshot(initialMeds, "2026-12-14")
  const updatedMeds = [
    { id: "m1", title: "SynthOne", item_metadata: { dosage: "10mg", frequency: "Twice Daily" } },
    { id: "m2", title: "SynthTwo", is_archived: true, item_metadata: { dosage: "5mg", frequency: "Once Daily - Bedtime" } },
    { id: "m3", title: "SynthNew", item_metadata: { dosage: "20mg", frequency: "Once Daily - Morning" } },
  ]
  const savedSlots = [
    { medication_id: "m1", day_of_week: 1, time_slot: "morning", quantity: "1" },
    { medication_id: "m2", day_of_week: 1, time_slot: "night", quantity: "1" },
    { medication_id: "m-gone", day_of_week: 2, time_slot: "morning", quantity: "1" },
  ]
  const diffs = computePillBoxSyncChanges(updatedMeds, savedSlots, snap, "2026-12-14")
  const kinds = diffs.map((d) => d.kind).sort()
  assert.deepEqual(kinds, ["added", "archived", "deleted", "schedule_changed"])
})

test("Door 24h interaction warning mapping uses exact non-alarmist wording", () => {
  const slots = [
    { medication_id: "a", day_of_week: 6, time_slot: "night", quantity: "1" },
    { medication_id: "b", day_of_week: 0, time_slot: "morning", quantity: "1" },
  ]
  const msg = "Possible interaction: the label for SynthA mentions SynthB. Ask your pharmacist."
  const map = computeDoorInteractionWarnings(slots, [{ medIdA: "a", medIdB: "b", message: msg }])
  assert.equal(map["6:night"]?.[0]?.message, msg)
  assert.equal(map["0:morning"]?.[0]?.message, msg)
  assert.equal(/\b(safe|dangerous)\b/i.test(msg), false)
})

test("Hard isolation & SQL v2 migration RLS checks", () => {
  const existingFiles = [
    "components/medications.tsx",
    "components/health-records.tsx",
    "components/health-ai.tsx",
    "lib/medication-export.ts",
    "lib/health-store.ts",
    "lib/app-backup-engine.ts",
    "lib/med-interactions.ts",
    "lib/med-day-notes.ts",
  ]
  for (const rel of existingFiles) {
    const full = path.join(repoRoot, rel)
    if (!fs.existsSync(full)) continue
    const content = fs.readFileSync(full, "utf8")
    assert.equal(/pillbox_other_/.test(content), false, `${rel} must never reference pillbox_other_*`)
  }

  const sqlV2 = fs.readFileSync(path.join(repoRoot, "supabase/migrations/20261214_pillbox_v2.sql"), "utf8")
  assert.ok(sqlV2.includes("CREATE TABLE IF NOT EXISTS public.pillbox_layouts"))
  assert.ok(sqlV2.includes("ALTER TABLE public.pillbox_layouts ENABLE ROW LEVEL SECURITY"))
  assert.ok(sqlV2.includes("DROP POLICY IF EXISTS"))
  assert.ok(sqlV2.includes("NOTIFY pgrst, 'reload schema';"))
})
