import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  PILLBOX_SHAPES,
  PILLBOX_COLOR_PALETTE,
  autoFillFromSchedules,
  getPillSlotAriaLabel,
  getPillVisualFromMed,
  getScheduleMismatchWarning,
  getVisibleRows,
  isMedActiveForPillBox,
  normalizePillShapeId,
  parseQuantityForDrawing,
  toggleDoorKey,
} from "../lib/pillbox.ts"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, "..")

test("Two-row (blue front, purple back) and three-row (yellow middle) layouts", () => {
  assert.deepEqual(getVisibleRows(false), ["night", "morning"])
  assert.deepEqual(getVisibleRows(true), ["night", "afternoon", "morning"])
})

test("One door open at a time and clicking open door closes it", () => {
  let open = null
  open = toggleDoorKey(open, "1:morning")
  assert.equal(open, "1:morning")
  // Opening another door closes the previous one
  open = toggleDoorKey(open, "3:night")
  assert.equal(open, "3:night")
  // Clicking the open door closes it
  open = toggleDoorKey(open, "3:night")
  assert.equal(open, null)

  // Accessible aria-label format
  assert.equal(
    getPillSlotAriaLabel(1, "morning", 3, false),
    "Monday morning, 3 pills, closed"
  )
  assert.equal(
    getPillSlotAriaLabel(1, "morning", 1, true, true),
    "Monday morning, 1 pill, open, marked taken"
  )
})

test("All 10 pill shapes, 13 palette colors, two-tone colors, and default white round hint", () => {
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
  assert.deepEqual(
    PILLBOX_SHAPES.map((s) => s.id),
    expectedShapes
  )
  assert.equal(PILLBOX_COLOR_PALETTE.length, 13)

  for (const shape of expectedShapes) {
    assert.equal(normalizePillShapeId(shape), shape)
  }

  // Unconfigured med defaults to white round pill with set shape/color hint
  const unsetMed = { id: "syn-1", title: "SynthMed A", item_metadata: {} }
  const unsetVisual = getPillVisualFromMed(unsetMed)
  assert.equal(unsetVisual.shape, "round")
  assert.equal(unsetVisual.primaryColor, "#FFFFFF")
  assert.equal(unsetVisual.secondaryColor, null)
  assert.equal(unsetVisual.needsDesignHint, true)

  // Two-tone capsule preserves both primary & secondary colors and imprint
  const twoToneMed = {
    id: "syn-2",
    title: "SynthCap B",
    item_metadata: {
      pillShape: "capsule",
      pillColor: "#2563EB",
      pillSecondaryColor: "#FACC15",
      pillImprint: "SYN 50",
    },
  }
  const twoToneVisual = getPillVisualFromMed(twoToneMed)
  assert.equal(twoToneVisual.shape, "capsule")
  assert.equal(twoToneVisual.primaryColor, "#2563EB")
  assert.equal(twoToneVisual.secondaryColor, "#FACC15")
  assert.equal(twoToneVisual.imprint, "SYN 50")
  assert.equal(twoToneVisual.needsDesignHint, false)

  // Quantities including fractions
  assert.deepEqual(parseQuantityForDrawing("1/2"), { wholeCount: 1, hasFraction: true, label: "1/2" })
  assert.deepEqual(parseQuantityForDrawing("2"), { wholeCount: 2, hasFraction: false, label: "2" })
})

test("Auto-fill maps deterministic schedules, skips As needed / unmappable, and warns on mismatch", () => {
  const syntheticMeds = [
    {
      id: "m-am",
      title: "SynthMorning",
      item_metadata: { dosage: "10mg", frequency: "Once Daily - Morning", pillsPerDose: 1 },
    },
    {
      id: "m-pm",
      title: "SynthNight",
      item_metadata: { dosage: "5mg", frequency: "Once Daily - Bedtime", pillsPerDose: 1 },
    },
    {
      id: "m-bid",
      title: "SynthTwice",
      item_metadata: { dosage: "20mg", frequency: "Twice Daily", pillsPerDose: 2 },
    },
    {
      id: "m-tid",
      title: "SynthThree",
      item_metadata: { dosage: "50mg", frequency: "Three Times Daily", pillsPerDose: 1 },
    },
    {
      id: "m-prn",
      title: "SynthPRN",
      item_metadata: { dosage: "25mg", frequency: "As needed" },
    },
    {
      id: "m-ambig",
      title: "SynthOnceNoTime",
      item_metadata: { dosage: "100mg", frequency: "Once Daily" },
    },
    {
      id: "m-archived",
      title: "SynthOld",
      is_archived: true,
      item_metadata: { dosage: "10mg", frequency: "Once Daily - Morning" },
    },
    {
      id: "m-ended",
      title: "SynthEnded",
      item_metadata: { dosage: "10mg", frequency: "Once Daily - Morning", endDate: "2025-01-01" },
    },
  ]

  // With Afternoon OFF: m-am, m-pm, m-bid placed; m-tid, m-prn, m-ambig NOT placed; archived/ended ignored
  const resOff = autoFillFromSchedules(syntheticMeds, false, "2026-12-14")
  assert.deepEqual(resOff.placedMedIds, ["m-am", "m-pm", "m-bid"])
  assert.deepEqual(
    resOff.notPlaced.map((x) => x.medicationId),
    ["m-tid", "m-prn", "m-ambig"]
  )
  assert.equal(resOff.slots.filter((s) => s.medication_id === "m-am" && s.time_slot === "morning").length, 7)
  assert.equal(resOff.slots.filter((s) => s.medication_id === "m-pm" && s.time_slot === "night").length, 7)
  assert.equal(resOff.slots.filter((s) => s.medication_id === "m-bid").length, 14)
  assert.equal(resOff.slots.find((s) => s.medication_id === "m-bid")?.quantity, "2")

  // With Afternoon ON: m-tid is also placed across morning + afternoon + night (21 slots)
  const resOn = autoFillFromSchedules(syntheticMeds, true, "2026-12-14")
  assert.deepEqual(resOn.placedMedIds, ["m-am", "m-pm", "m-bid", "m-tid"])
  assert.equal(resOn.slots.filter((s) => s.medication_id === "m-tid").length, 21)
  assert.deepEqual(
    resOn.notPlaced.map((x) => x.medicationId),
    ["m-prn", "m-ambig"]
  )

  // Deactivated / archived / ended check
  assert.equal(isMedActiveForPillBox(syntheticMeds[0], "2026-12-14"), true)
  assert.equal(isMedActiveForPillBox(syntheticMeds[6], "2026-12-14"), false)
  assert.equal(isMedActiveForPillBox(syntheticMeds[7], "2026-12-14"), false)

  // Schedule mismatch non-blocking warning
  const mismatch = getScheduleMismatchWarning(syntheticMeds[0], [
    { medication_id: "m-am", day_of_week: 1, time_slot: "night", quantity: "1" },
  ])
  assert.ok(mismatch && mismatch.includes("Morning"))
  const prnWarn = getScheduleMismatchWarning(syntheticMeds[4], [
    { medication_id: "m-prn", day_of_week: 1, time_slot: "morning", quantity: "1" },
  ])
  assert.ok(prnWarn && prnWarn.toLowerCase().includes("as needed"))
})

test("Hard isolation: Another Person tables appear nowhere in existing Health Hub queries or exports", () => {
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
    assert.equal(
      /pillbox_other_/.test(content),
      false,
      `Existing file ${rel} must never reference pillbox_other_* tables`
    )
  }
})

test("SQL migration enforces RLS, cascade delete on vault_items, and zero FKs from Another Person to user health tables", () => {
  const sqlPath = path.join(repoRoot, "supabase/migrations/20261214_pillbox.sql")
  const sql = fs.readFileSync(sqlPath, "utf8")

  // All 5 tables created with IF NOT EXISTS and RLS enabled
  const tables = [
    "pillbox_settings",
    "pillbox_slots",
    "pillbox_other_people",
    "pillbox_other_pills",
    "pillbox_other_slots",
  ]
  for (const t of tables) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS public.${t}`), `Missing table ${t}`)
    assert.ok(sql.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`), `Missing RLS on ${t}`)
  }

  // Cascade delete on user's pillbox_slots -> vault_items
  assert.ok(
    /medication_id UUID NOT NULL REFERENCES public\.vault_items\(id\) ON DELETE CASCADE/.test(sql),
    "pillbox_slots must cascade delete when a medication in vault_items is deleted"
  )

  // Isolate section 3 (Another Person tables): must NOT reference vault_items or health_* tables
  const otherSection = sql.slice(sql.indexOf("CREATE TABLE IF NOT EXISTS public.pillbox_other_people"))
  assert.equal(/vault_items/.test(otherSection), false, "Another Person tables must not reference vault_items")
  assert.equal(/health_/.test(otherSection), false, "Another Person tables must not reference health_* tables")
  assert.ok(sql.includes("NOTIFY pgrst, 'reload schema';"), "Missing schema reload notification")
})
