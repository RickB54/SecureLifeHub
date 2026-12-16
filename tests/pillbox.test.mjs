import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  PILLBOX_ANIMATION_HELP_TEXT,
  PILLBOX_COLOR_PALETTE,
  PILLBOX_REDUCED_MOTION_NOTICE_TEXT,
  PILLBOX_SHAPES,
  autoFillFromSchedules,
  buildMedSyncSnapshot,
  buildSkipDoseMetadata,
  buildSlotDoseIsoTimestamp,
  buildTakeDoseMetadata,
  buildUndoDoseMetadata,
  classifyMedGroup,
  computeDoorDoseProgress,
  computeDoorInteractionWarnings,
  computePillBoxSyncChanges,
  copyDaySlots,
  copyDoorSlotToAllDays,
  getDateForWeekdayInCurrentWeek,
  getMedDoseStateForSlot,
  getPillSlotAriaLabel,
  getPillVisualFromMed,
  getScheduleMismatchWarning,
  getSlotDoseTime,
  getVisibleRows,
  isMedActiveForPillBox,
  isPillBoxDayActionable,
  movePillBetweenDoors,
  normalizePillShapeId,
  parseQuantityForDrawing,
  stepQuantity,
  toggleDoorKey,
} from "../lib/pillbox.ts"
import {
  buildLocalMigrationPlan,
  detectRemoteChangeConflict,
  formatSyncClockTime,
  mergeByKeyCloudWinsOnTie,
  mergePillBoxSlotsIncremental,
  shouldRefetchOnVisibilityChange,
  slotCompositeKey,
} from "../lib/pillbox-sync.ts"
import {
  mergeJournalCollectionById,
  shouldRefetchJournalOnReturn,
} from "../lib/journal-sync-helpers.ts"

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

test("Pill Box Take, Skip, Undo, double-tap deduplication, and door progress", () => {
  // Reference date: Wednesday 2026-12-16 09:15 local time (dayOfWeek = 3)
  const wedRef = new Date(2026, 11, 16, 9, 15, 0, 0)
  const wedDate = getDateForWeekdayInCurrentWeek(3, wedRef)
  assert.equal(wedDate, "2026-12-16")

  const med1 = {
    id: "syn-med-1",
    title: "SynthMed Alpha",
    item_metadata: {
      dosage: "25mg",
      frequency: "Once Daily - Night",
      reminders: ["21:30"],
      takenLog: [],
      skippedLog: [],
    },
  }
  const med2 = {
    id: "syn-med-2",
    title: "SynthMed Beta",
    item_metadata: {
      dosage: "10mg",
      frequency: "Once Daily - Night",
      takenLog: [],
      skippedLog: [],
    },
  }

  // Slot dose time respects med reminder when present, falls back to 21:00 for night
  assert.equal(getSlotDoseTime(med1, "night").timeStr, "21:30")
  assert.equal(getSlotDoseTime(med2, "night").timeStr, "21:00")

  const iso1 = buildSlotDoseIsoTimestamp(3, "night", med1, wedRef)
  const taken1 = buildTakeDoseMetadata(med1, {
    isoTimestamp: iso1,
    pillboxSlot: "night",
    dateStr: wedDate,
    medSlotsOnDay: ["night"],
  })
  assert.equal(taken1.changed, true)
  assert.equal(taken1.duplicate, false)
  assert.equal(taken1.updatedMeta.takenLog.length, 1)

  const med1AfterTake = { ...med1, item_metadata: taken1.updatedMeta }
  const state1 = getMedDoseStateForSlot(med1AfterTake, wedDate, "night", ["night"])
  assert.equal(state1.status, "taken")
  assert.equal(state1.logIndex, 0)

  // Double-tap Take must NEVER create a duplicate log
  const dupTake = buildTakeDoseMetadata(med1AfterTake, {
    isoTimestamp: iso1,
    pillboxSlot: "night",
    dateStr: wedDate,
    medSlotsOnDay: ["night"],
  })
  assert.equal(dupTake.changed, false)
  assert.equal(dupTake.duplicate, true)
  assert.equal(dupTake.updatedMeta.takenLog.length, 1)

  // Door progress: 1/2 taken
  const doorItems = [
    { id: "syn-med-1", name: "SynthMed Alpha", strength: "25mg", quantity: "1", shape: "round", primaryColor: "#FFFFFF" },
    { id: "syn-med-2", name: "SynthMed Beta", strength: "10mg", quantity: "1", shape: "oval", primaryColor: "#2563EB" },
  ]
  const progHalf = computeDoorDoseProgress(doorItems, {
    "syn-med-1": state1,
    "syn-med-2": getMedDoseStateForSlot(med2, wedDate, "night", ["night"]),
  })
  assert.deepEqual(progHalf, { takenCount: 1, skippedCount: 0, totalCount: 2, allTaken: false })

  // Skip med2 -> progress shows 1 taken, 1 skipped
  const iso2 = buildSlotDoseIsoTimestamp(3, "night", med2, wedRef)
  const skipped2 = buildSkipDoseMetadata(med2, {
    isoTimestamp: iso2,
    pillboxSlot: "night",
    dateStr: wedDate,
    medSlotsOnDay: ["night"],
  })
  assert.equal(skipped2.changed, true)
  const med2AfterSkip = { ...med2, item_metadata: skipped2.updatedMeta }
  const state2Skip = getMedDoseStateForSlot(med2AfterSkip, wedDate, "night", ["night"])
  assert.equal(state2Skip.status, "skipped")

  // Take med2 (transitions from skipped -> taken cleanly) -> allTaken = true (2/2)
  const taken2 = buildTakeDoseMetadata(med2AfterSkip, {
    isoTimestamp: iso2,
    pillboxSlot: "night",
    dateStr: wedDate,
    medSlotsOnDay: ["night"],
  })
  assert.equal(taken2.changed, true)
  assert.equal(taken2.updatedMeta.skippedLog.length, 0)
  assert.equal(taken2.updatedMeta.takenLog.length, 1)
  const med2AfterTake = { ...med2, item_metadata: taken2.updatedMeta }
  const progAll = computeDoorDoseProgress(doorItems, {
    "syn-med-1": state1,
    "syn-med-2": getMedDoseStateForSlot(med2AfterTake, wedDate, "night", ["night"]),
  })
  assert.deepEqual(progAll, { takenCount: 2, skippedCount: 0, totalCount: 2, allTaken: true })

  // Undo med1 taken -> back to pending
  const undone1 = buildUndoDoseMetadata(med1AfterTake, "taken", 0)
  assert.equal(undone1.changed, true)
  assert.equal(undone1.updatedMeta.takenLog.length, 0)
  const state1AfterUndo = getMedDoseStateForSlot(
    { ...med1, item_metadata: undone1.updatedMeta },
    wedDate,
    "night",
    ["night"]
  )
  assert.equal(state1AfterUndo.status, "pending")
})

test("Sync with normal Meds view, future day disabled, and As-Needed pill count decrement/restore", () => {
  const wedRef = new Date(2026, 11, 16, 10, 0, 0, 0) // Wed Dec 16, 2026
  const todayCheck = isPillBoxDayActionable(3, wedRef, true)
  assert.equal(todayCheck.allowed, true)
  assert.equal(todayCheck.isToday, true)

  const pastCheck = isPillBoxDayActionable(1, wedRef, true) // Mon Dec 14
  assert.equal(pastCheck.allowed, true)
  assert.equal(pastCheck.isPast, true)

  const futureCheck = isPillBoxDayActionable(5, wedRef, true) // Fri Dec 18
  assert.equal(futureCheck.allowed, false)
  assert.equal(futureCheck.isFuture, true)
  assert.equal(futureCheck.disabledReason, "Not available yet")

  // Normal Meds view logs a dose WITHOUT pillboxSlot -> Pill Box sees it immediately
  const normalLoggedMed = {
    id: "syn-sync-1",
    title: "SynthSync",
    item_metadata: {
      dosage: "5mg",
      frequency: "Once Daily - Morning",
      takenLog: [{ timestamp: new Date(2026, 11, 16, 8, 12, 0, 0).toISOString(), dosage: "5mg", doseQty: 1 }],
      skippedLog: [],
    },
  }
  const syncState = getMedDoseStateForSlot(normalLoggedMed, "2026-12-16", "morning", ["morning"])
  assert.equal(syncState.status, "taken")
  assert.equal(syncState.timeLabel, "8:12 AM")

  // As-needed tracked med decrements pill count on Take and restores on Undo
  const prnMed = {
    id: "syn-prn-1",
    title: "SynthPRN",
    item_metadata: {
      dosage: "25mg",
      frequency: "As needed",
      trackInventory: true,
      quantity: 20,
      pillsPerDose: 1,
      takenLog: [],
      skippedLog: [],
    },
  }
  const prnTake = buildTakeDoseMetadata(prnMed, {
    isoTimestamp: wedRef.toISOString(),
    pillboxSlot: "morning",
    dateStr: "2026-12-16",
    medSlotsOnDay: ["morning"],
    isTracked: true,
  })
  assert.equal(prnTake.updatedMeta.quantity, 19)
  const prnUndo = buildUndoDoseMetadata(
    { ...prnMed, item_metadata: prnTake.updatedMeta },
    "taken",
    0,
    { isTracked: true }
  )
  assert.equal(prnUndo.updatedMeta.quantity, 20)
})

test("Hinged-lid CSS animation rules, reduced-motion notice, and animation help text", () => {
  const organizerSrc = fs.readFileSync(
    path.join(repoRoot, "components/health-ui/pillbox-organizer.tsx"),
    "utf8"
  )
  assert.ok(organizerSrc.includes("transform-origin: top center"))
  assert.ok(organizerSrc.includes("rotateX(-110deg)"))
  assert.ok(organizerSrc.includes("pillbox-lid-back"))
  assert.ok(organizerSrc.includes("500ms cubic-bezier"))
  assert.ok(organizerSrc.includes("350ms ease-in"))
  assert.ok(organizerSrc.includes("pillIdx * 40"))
  assert.ok(organizerSrc.includes("@media (prefers-reduced-motion: reduce)"))
  assert.ok(organizerSrc.includes("opacity 150ms ease"))
  assert.ok(organizerSrc.includes("PILLBOX_ANIMATION_HELP_TEXT"))
  assert.ok(organizerSrc.includes("PILLBOX_REDUCED_MOTION_NOTICE_TEXT"))

  // Verify exact wording in both lib/pillbox.ts constant and lib/helpContent.ts
  assert.ok(PILLBOX_ANIMATION_HELP_TEXT.includes("Lids not animating?"))
  assert.ok(PILLBOX_ANIMATION_HELP_TEXT.includes("Reduce animations"))
  assert.ok(PILLBOX_ANIMATION_HELP_TEXT.includes("Reduce Motion"))
  assert.ok(PILLBOX_ANIMATION_HELP_TEXT.includes("Animation effects"))
  assert.ok(PILLBOX_REDUCED_MOTION_NOTICE_TEXT.includes("Animations are reduced because of your device settings."))

  const helpSrc = fs.readFileSync(path.join(repoRoot, "lib/helpContent.ts"), "utf8")
  assert.ok(helpSrc.includes("Lids not animating? Your device may have animations turned off."))
})

test("Cross-device sync: two-session merge, cloud wins on ties, conflict protection, and >60s visibility refetch", () => {
  // Visibility threshold: only refetch after > 60s hidden
  assert.equal(shouldRefetchOnVisibilityChange(1000, 31_000), false)
  assert.equal(shouldRefetchOnVisibilityChange(1000, 61_000), false)
  assert.equal(shouldRefetchOnVisibilityChange(1000, 61_001), true)
  assert.equal(shouldRefetchOnVisibilityChange(null, 100_000), false)

  // Session A writes a slot & updates qty; Session B merges incrementally (cloud wins on tie)
  const sessionBLocal = [
    { id: "s1", medication_id: "m1", day_of_week: 3, time_slot: "morning", quantity: "1", updated_at: "2026-12-16T10:00:00.000Z" },
  ]
  const sessionACloudTie = [
    { id: "s1", medication_id: "m1", day_of_week: 3, time_slot: "morning", quantity: "2", updated_at: "2026-12-16T10:00:00.000Z" },
    { id: "s2", medication_id: "m2", day_of_week: 3, time_slot: "night", quantity: "1", updated_at: "2026-12-16T10:05:00.000Z" },
  ]
  const merged = mergePillBoxSlotsIncremental(sessionBLocal, sessionACloudTie)
  assert.equal(merged.length, 2)
  assert.equal(merged.find((s) => s.medication_id === "m1")?.quantity, "2") // cloud won on tie
  assert.equal(merged.find((s) => s.medication_id === "m2")?.time_slot, "night")

  // Newer local row is preserved if local updated_at > cloud updated_at
  const newerLocal = [
    { id: "s1", medication_id: "m1", day_of_week: 3, time_slot: "morning", quantity: "3", updated_at: "2026-12-16T10:10:00.000Z" },
  ]
  const mergedNewerLocal = mergeByKeyCloudWinsOnTie(newerLocal, sessionACloudTie, slotCompositeKey)
  assert.equal(mergedNewerLocal.find((s) => s.medication_id === "m1")?.quantity, "3")

  // Remote conflict protection: never wipe unsaved edits silently
  const cleanRefresh = detectRemoteChangeConflict({
    lastSyncedAt: "2026-12-16T10:00:00.000Z",
    remoteUpdatedAt: "2026-12-16T10:05:00.000Z",
    isDirtyEditing: false,
  })
  assert.deepEqual(cleanRefresh, { remoteIsNewer: true, needsUserPrompt: false })

  const dirtyConflict = detectRemoteChangeConflict({
    lastSyncedAt: "2026-12-16T10:00:00.000Z",
    remoteUpdatedAt: "2026-12-16T10:05:00.000Z",
    isDirtyEditing: true,
  })
  assert.deepEqual(dirtyConflict, { remoteIsNewer: true, needsUserPrompt: true })

  // One-time local-to-cloud migration merges without duplicates or overwriting newer cloud
  const plan = buildLocalMigrationPlan(
    {
      rowOrder: "night_first",
      lastSubview: "grid",
      recentMedIds: ["m1", "m2", "m3"],
      localUpdatedAt: "2026-12-15T08:00:00.000Z",
      otherWeeklyTakenByPerson: { p1: { "1:morning": true, "2:morning": true } },
    },
    {
      rowOrder: "morning_first",
      lastSubview: null,
      recentMedIds: ["m1"],
      updatedAt: "2026-12-16T08:00:00.000Z", // newer than local -> keep cloud rowOrder
      otherWeeklyTakenByPerson: { p1: { "1:morning": true } },
    }
  )
  assert.equal(plan.hasUploadableData, true)
  assert.equal(plan.mergedRowOrder, "morning_first") // cloud newer -> NOT overwritten
  assert.equal(plan.mergedLastSubview, "grid")
  assert.deepEqual(plan.mergedRecentMedIds, ["m1", "m2", "m3"]) // deduplicated
  assert.equal(plan.mergedOtherTakenByPerson.p1["2:morning"], true)

  assert.ok(formatSyncClockTime("2026-12-16T15:32:00.000Z").length > 0)
})

test("Sync SQL migration, RLS enforcement, explicit columns, and zero polling/realtime", () => {
  const sqlSync = fs.readFileSync(
    path.join(repoRoot, "supabase/migrations/20261216_pillbox_sync.sql"),
    "utf8"
  )
  assert.ok(sqlSync.includes("ADD COLUMN IF NOT EXISTS sync_view_prefs"))
  assert.ok(sqlSync.includes("ADD COLUMN IF NOT EXISTS last_subview"))
  assert.ok(sqlSync.includes("ADD COLUMN IF NOT EXISTS recent_med_ids"))
  assert.ok(sqlSync.includes("ADD COLUMN IF NOT EXISTS updated_at"))
  assert.ok(sqlSync.includes("ADD COLUMN IF NOT EXISTS weekly_taken_map"))
  assert.ok(sqlSync.includes("NOTIFY pgrst, 'reload schema';"))

  const apiSrc = fs.readFileSync(path.join(repoRoot, "lib/pillbox-api.ts"), "utf8")
  assert.equal(/\.select\(\s*['"]\*['"]\s*\)/.test(apiSrc), false, "pillbox-api.ts must never use select('*')")
  assert.equal(/setInterval\s*\(/.test(apiSrc), false, "pillbox-api.ts must never poll")
  assert.equal(/postgres_changes/.test(apiSrc), false, "pillbox-api.ts must never use realtime")
  assert.ok(apiSrc.includes('.gt("updated_at", sinceIso)'), "pillbox-api.ts must support incremental updated_at > last_synced fetch")
})

test("Dev Journal merge by id + updated_at (cloud wins ties, skips duplicates) and 60s visibility refetch", () => {
  assert.equal(shouldRefetchJournalOnReturn(1000, 30_000), false)
  assert.equal(shouldRefetchJournalOnReturn(1000, 61_000), true)

  const localItems = [
    { id: "p1", appName: "Local Tie", updated_at: "2026-12-16T10:00:00.000Z" },
    { id: "p2", appName: "Local Newer", updated_at: "2026-12-16T12:00:00.000Z" },
    { id: "p3", appName: "Local Only", updated_at: "2026-12-16T09:00:00.000Z" },
    { id: "p3", appName: "Local Only Dup", updated_at: "2026-12-16T08:00:00.000Z" },
  ]
  const remoteItems = [
    { id: "p1", appName: "Cloud Tie Wins", updated_at: "2026-12-16T10:00:00.000Z" },
    { id: "p2", appName: "Cloud Older", updated_at: "2026-12-16T11:00:00.000Z" },
    { id: "p4", appName: "Cloud Only", updated_at: "2026-12-16T10:30:00.000Z" },
  ]
  const merged = mergeJournalCollectionById(localItems, remoteItems)
  assert.equal(merged.length, 4)
  assert.equal(merged.find((x) => x.id === "p1")?.appName, "Cloud Tie Wins")
  assert.equal(merged.find((x) => x.id === "p2")?.appName, "Local Newer")
  assert.equal(merged.find((x) => x.id === "p3")?.appName, "Local Only")
  assert.equal(merged.find((x) => x.id === "p4")?.appName, "Cloud Only")
})
