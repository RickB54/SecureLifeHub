import { getDoseStatusForMedDateSlot } from "./med-dose-status"
import { getProductTypeInfo, isOralProductMed } from "./med-product-types"

// Pure Pill Box domain model, pill shape/color catalog, row ordering,
// medication grouping, schedule auto-fill, sync diff, mismatch warnings,
// 24h interaction-door mapping, and organizer state helpers.
// Zero React or Supabase imports so unit tests can run directly in Node.

export type PillShapeId =
  | "round"
  | "oval"
  | "oblong"
  | "capsule"
  | "scored"
  | "square"
  | "diamond"
  | "triangle"
  | "half-moon"
  | "other"
  | "liquid"
  | "spray"
  | "inhaler"
  | "hexagon"
  | "star"
  | "jar"
  | "tube"
  | "tin"
  | "pump-bottle"
  | "foam-can"
  | "spray-bottle"
  | "nasal-spray"
  | "dropper-bottle"
  | "liquid-bottle"
  | "patch"
  | "pen-injector"
  | "syringe"
  | "suppository"
  | "powder-packet"

export type PillBoxTimeSlot = "morning" | "afternoon" | "night"

export type PillBoxRowOrder = "morning_first" | "night_first"

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6 // 0 = Sun ... 6 = Sat

export type MedGroupKey = "scheduled" | "as_needed" | "otc_supplements" | "short_term" | "ended_archived"

export interface PillShapeOption {
  id: PillShapeId
  label: string
  supportsTwoTone?: boolean
}

export const PILLBOX_SHAPES: PillShapeOption[] = [
  { id: "round", label: "Round", supportsTwoTone: true },
  { id: "oval", label: "Oval", supportsTwoTone: true },
  { id: "oblong", label: "Oblong / Caplet", supportsTwoTone: true },
  { id: "capsule", label: "Capsule", supportsTwoTone: true },
  { id: "scored", label: "Scored Tablet", supportsTwoTone: true },
  { id: "square", label: "Square", supportsTwoTone: true },
  { id: "diamond", label: "Diamond", supportsTwoTone: true },
  { id: "triangle", label: "Triangle", supportsTwoTone: true },
  { id: "half-moon", label: "Half-Moon", supportsTwoTone: true },
  { id: "other", label: "Other", supportsTwoTone: true },
]

export interface PillColorOption {
  id: string
  label: string
  hex: string
}

export const PILLBOX_COLOR_PALETTE: PillColorOption[] = [
  { id: "white", label: "White", hex: "#FFFFFF" },
  { id: "off-white", label: "Off-White", hex: "#F5F1E3" },
  { id: "yellow", label: "Yellow", hex: "#FACC15" },
  { id: "orange", label: "Orange", hex: "#FB923C" },
  { id: "red", label: "Red", hex: "#EF4444" },
  { id: "pink", label: "Pink", hex: "#F472B6" },
  { id: "blue", label: "Blue", hex: "#2563EB" },
  { id: "light-blue", label: "Light Blue", hex: "#7DD3FC" },
  { id: "green", label: "Green", hex: "#22C55E" },
  { id: "brown", label: "Brown", hex: "#92400E" },
  { id: "purple", label: "Purple", hex: "#A855F7" },
  { id: "gray", label: "Gray", hex: "#9CA3AF" },
  { id: "black", label: "Black", hex: "#1F2937" },
]

export const PILLBOX_DAYS: Array<{ index: DayOfWeek; short: string; full: string }> = [
  { index: 0, short: "SUN", full: "Sunday" },
  { index: 1, short: "MON", full: "Monday" },
  { index: 2, short: "TUE", full: "Tuesday" },
  { index: 3, short: "WED", full: "Wednesday" },
  { index: 4, short: "THU", full: "Thursday" },
  { index: 5, short: "FRI", full: "Friday" },
  { index: 6, short: "SAT", full: "Saturday" },
]

export const QUANTITY_PRESETS = ["1/4", "1/2", "1", "1.5", "2", "3", "4"]

export function stepQuantity(current: string, delta: -1 | 1): string {
  const idx = QUANTITY_PRESETS.indexOf(String(current || "1").trim())
  if (idx === -1) {
    const n = Number(current)
    if (Number.isFinite(n) && n > 0) {
      const next = Math.max(0.25, n + (delta > 0 ? 1 : -1))
      return String(next)
    }
    return "1"
  }
  const nextIdx = Math.max(0, Math.min(QUANTITY_PRESETS.length - 1, idx + delta))
  return QUANTITY_PRESETS[nextIdx]
}

export interface PillVisual {
  shape: PillShapeId
  primaryColor: string
  secondaryColor?: string | null
  labelColor?: string | null
  imprint?: string | null
  needsDesignHint?: boolean
}

export interface PillBoxSlot {
  id?: string
  medication_id: string
  day_of_week: DayOfWeek
  time_slot: PillBoxTimeSlot
  quantity: string
}

export interface PillBoxDisplayItem {
  id: string
  name: string
  strength: string
  quantity: string
  shape: PillShapeId
  primaryColor: string
  secondaryColor?: string | null
  labelColor?: string | null
  imprint?: string | null
  route?: string | null
  photoUrl?: string | null
  notes?: string | null
  needsDesignHint?: boolean
  isLowStock?: boolean
  lowStockRemaining?: number | null
  mismatchWarning?: string | null
}

export interface PillBoxLayoutSnapshot {
  id: string
  user_id: string
  name: string
  saved_date: string
  include_afternoon: boolean
  row_order: PillBoxRowOrder
  slots_json: PillBoxSlot[]
  created_at?: string
}

export interface MedSyncSnapshotEntry {
  title: string
  dosage: string
  frequency: string
  reminders: string[]
  isActive: boolean
  isArchived: boolean
  endDate: string
}

export type MedSyncSnapshotMap = Record<string, MedSyncSnapshotEntry>

export interface PillBoxSyncChange {
  id: string
  medId: string
  title: string
  dosage: string
  kind: "added" | "ended" | "archived" | "deleted" | "schedule_changed"
  summary: string
  med?: any
}

export interface OtherPerson {
  id: string
  user_id: string
  nickname: string
  include_afternoon: boolean
  created_at?: string
  updated_at?: string
}

export interface OtherPill {
  id: string
  user_id: string
  person_id: string
  name: string
  strength: string
  shape: PillShapeId
  primary_color: string
  secondary_color: string | null
  imprint: string | null
  default_quantity: string
  created_at?: string
  updated_at?: string
}

export interface OtherSlot {
  id?: string
  person_id: string
  other_pill_id: string
  day_of_week: DayOfWeek
  time_slot: PillBoxTimeSlot
  quantity: string
}

export function normalizePillShapeId(shape?: string | null): PillShapeId {
  const raw = String(shape || "").trim().toLowerCase()
  if (!raw) return "round"
  if (raw === "caplet" || raw === "oblong/caplet" || raw === "oblong") return "oblong"
  if (raw === "scored tablet" || raw === "scored_tablet" || raw === "scored") return "scored"
  if (raw === "half moon" || raw === "half_moon" || raw === "half-moon") return "half-moon"
  const valid: PillShapeId[] = [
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
    "liquid",
    "spray",
    "inhaler",
    "hexagon",
    "star",
    "jar",
    "tube",
    "tin",
    "pump-bottle",
    "foam-can",
    "spray-bottle",
    "nasal-spray",
    "dropper-bottle",
    "liquid-bottle",
    "patch",
    "pen-injector",
    "syringe",
    "suppository",
    "powder-packet",
  ]
  return valid.includes(raw as PillShapeId) ? (raw as PillShapeId) : "other"
}

export function getPillVisualFromMed(med: any): PillVisual {
  const meta = med?.item_metadata || {}
  const rawShape = typeof meta.pillShape === "string" ? meta.pillShape.trim() : ""
  const rawColor = typeof meta.pillColor === "string" ? meta.pillColor.trim() : ""
  const rawSecondary = typeof meta.pillSecondaryColor === "string" ? meta.pillSecondaryColor.trim() : ""
  const rawLabelColor = typeof meta.pillLabelColor === "string" ? meta.pillLabelColor.trim() : ""
  const rawImprint = typeof meta.pillImprint === "string" ? meta.pillImprint.trim() : ""
  const prodInfo = getProductTypeInfo(meta.dosageForm || meta.productType)

  const resolvedShape = rawShape || prodInfo?.defaultDrawing || "round"
  const needsDesignHint = !rawShape && !prodInfo?.defaultDrawing && !rawColor
  return {
    shape: normalizePillShapeId(resolvedShape),
    primaryColor: rawColor || "#FFFFFF",
    secondaryColor: rawSecondary || null,
    labelColor: rawLabelColor || null,
    imprint: rawImprint || null,
    needsDesignHint,
  }
}

export function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function isMedEndedForPillBox(med: any, todayDateStr: string = getLocalDateStr()): boolean {
  if (!med) return false
  const endRaw = String(med.item_metadata?.endDate || "").trim()
  if (!endRaw) return false
  const match = endRaw.match(/^(\d{4}-\d{2}-\d{2})/)
  const endDateStr = match ? match[1] : endRaw.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(endDateStr) && endDateStr < todayDateStr
}

export function isMedArchivedForPillBox(med: any): boolean {
  if (!med) return false
  return Boolean(med.is_archived) || Boolean(med.item_metadata?.archived)
}

export function isMedActiveForPillBox(med: any, todayDateStr: string = getLocalDateStr()): boolean {
  if (!med) return false
  if (isMedArchivedForPillBox(med)) return false
  if (isMedEndedForPillBox(med, todayDateStr)) return false
  return true
}

export function isMedAsNeededForPillBox(med: any): boolean {
  const freq = String(med?.item_metadata?.frequency || "").trim().toLowerCase()
  const cat = String(med?.item_metadata?.category || "").trim().toLowerCase()
  return freq.includes("as needed") || freq === "prn" || (!freq && cat.includes("as needed"))
}

export function isMedOtcOrSupplement(med: any): boolean {
  const meta = med?.item_metadata || {}
  if (meta.prescriptionType === "otc") return true
  const cat = String(meta.category || "").toLowerCase()
  if (cat.includes("otc") || cat.includes("over-the-counter") || cat.includes("supplement") || cat.includes("vitamin")) {
    return true
  }
  const name = `${med?.title || ""} ${meta.genericName || ""}`.toLowerCase()
  return /tylenol|acetaminophen|ibuprofen|advil|aleve|naproxen|aspirin|vitamin|melatonin|magnesium|zinc|fish oil|probiotic|calcium|benadryl|zyrtec|claritin/.test(
    name
  )
}

export function isMedShortTerm(med: any, todayDateStr: string = getLocalDateStr()): boolean {
  const meta = med?.item_metadata || {}
  const cat = String(meta.category || "").toLowerCase()
  if (cat.includes("short-term") || cat.includes("short term") || cat.includes("temporary") || cat.includes("surgery")) {
    return true
  }
  const endRaw = String(meta.endDate || "").trim()
  if (endRaw && !isMedEndedForPillBox(med, todayDateStr)) return true
  return false
}

export function classifyMedGroup(med: any, todayDateStr: string = getLocalDateStr()): MedGroupKey {
  if (!isMedActiveForPillBox(med, todayDateStr)) return "ended_archived"
  if (isMedAsNeededForPillBox(med)) return "as_needed"
  if (isMedShortTerm(med, todayDateStr)) return "short_term"
  if (isMedOtcOrSupplement(med)) return "otc_supplements"
  return "scheduled"
}

export const MED_GROUP_LABELS: Record<MedGroupKey, string> = {
  scheduled: "Scheduled",
  as_needed: "As Needed",
  otc_supplements: "OTC & Supplements",
  short_term: "Short-Term",
  ended_archived: "Ended / Archived",
}

/**
 * Returns row order from TOP to BOTTOM.
 * Default is "morning_first": Morning (top) -> Afternoon (middle, optional) -> Night (bottom).
 */
export function getVisibleRows(
  includeAfternoon: boolean,
  rowOrder: PillBoxRowOrder = "morning_first"
): PillBoxTimeSlot[] {
  if (rowOrder === "night_first") {
    return includeAfternoon ? ["night", "afternoon", "morning"] : ["night", "morning"]
  }
  return includeAfternoon ? ["morning", "afternoon", "night"] : ["morning", "night"]
}

export function toggleDoorKey(currentOpenKey: string | null, clickedKey: string): string | null {
  return currentOpenKey === clickedKey ? null : clickedKey
}

export function parseQuantityForDrawing(qty: string | number | undefined): {
  wholeCount: number
  hasFraction: boolean
  label: string
} {
  const raw = String(qty ?? "1").trim() || "1"
  if (raw === "1/2" || raw === "0.5" || raw === ".5") {
    return { wholeCount: 1, hasFraction: true, label: "1/2" }
  }
  if (raw === "1/4" || raw === "0.25") {
    return { wholeCount: 1, hasFraction: true, label: "1/4" }
  }
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) {
    return { wholeCount: 1, hasFraction: false, label: raw }
  }
  const whole = Math.floor(n)
  const frac = n - whole
  if (frac > 0.01) {
    return { wholeCount: Math.max(1, whole + 1), hasFraction: true, label: raw }
  }
  return { wholeCount: Math.max(1, Math.min(20, whole)), hasFraction: false, label: String(whole) }
}

function parseTimeStringToSlot(timeStr: string, includeAfternoon: boolean): PillBoxTimeSlot | null {
  const m = String(timeStr || "").trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const hh = parseInt(m[1], 10)
  if (hh < 0 || hh > 23) return null
  if (hh < 12) return "morning"
  if (hh < 17) return includeAfternoon ? "afternoon" : null
  return "night"
}

export interface AutoFillNotPlaced {
  medicationId: string
  name: string
  strength: string
  reason: string
}

export interface AutoFillPreviewResult {
  slots: PillBoxSlot[]
  placedMedIds: string[]
  notPlaced: AutoFillNotPlaced[]
}

export function autoFillFromSchedules(
  meds: any[],
  includeAfternoon: boolean,
  todayDateStr: string = getLocalDateStr()
): AutoFillPreviewResult {
  const slots: PillBoxSlot[] = []
  const placedMedIds: string[] = []
  const notPlaced: AutoFillNotPlaced[] = []

  const allDays: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6]

  for (const med of meds) {
    if (!isMedActiveForPillBox(med, todayDateStr)) continue
    const meta = med.item_metadata || {}
    const medId = String(med.id || "")
    const name = String(med.title || "Medication").trim()
    const strength = String(meta.dosage || "").trim()
    const freq = String(meta.frequency || "").trim()
    const lower = freq.toLowerCase()
    const qtyNum = Number(meta.pillsPerDose)
    const qty = Number.isFinite(qtyNum) && qtyNum > 0 ? String(qtyNum) : "1"

    // Non-oral products (topical, eye, ear, nose, inhaled, injected, patch, etc.) are never auto-placed in Pill Box
    if (!isOralProductMed(med)) {
      notPlaced.push({
        medicationId: medId,
        name,
        strength,
        reason: "Not placed: not an oral product",
      })
      continue
    }

    if (!lower || lower.includes("as needed") || lower === "prn") {
      notPlaced.push({
        medicationId: medId,
        name,
        strength,
        reason: "Not placed: needs manual setup (As needed / no fixed schedule)",
      })
      continue
    }

    if (
      lower.includes("every other day") ||
      lower.includes("weekly") ||
      lower.includes("once a week") ||
      lower.includes("every 4 hour") ||
      lower.includes("every 6 hour") ||
      lower.includes("every 8 hour") ||
      lower.includes("with meals") ||
      lower === "other" ||
      lower.includes("four times") ||
      lower.includes("4x") ||
      lower.includes("4 times")
    ) {
      notPlaced.push({
        medicationId: medId,
        name,
        strength,
        reason: `Not placed: needs manual setup ("${freq}" cannot be mapped automatically)`,
      })
      continue
    }

    const reminders: string[] = Array.isArray(meta.reminders)
      ? meta.reminders.filter((r: any) => typeof r === "string" && /^\d{1,2}:\d{2}$/.test(r.trim()))
      : []

    let targetSlots: PillBoxTimeSlot[] | null = null
    let unmappableReason: string | null = null

    if (lower.includes("morning") && (lower.includes("once") || lower.includes("daily"))) {
      targetSlots = ["morning"]
    } else if (lower.includes("afternoon") && (lower.includes("once") || lower.includes("daily"))) {
      if (includeAfternoon) {
        targetSlots = ["afternoon"]
      } else {
        unmappableReason = 'Not placed: needs manual setup (turn on "Include Afternoon" for afternoon doses)'
      }
    } else if ((lower.includes("evening") || lower.includes("bedtime") || lower.includes("night")) && (lower.includes("once") || lower.includes("daily"))) {
      targetSlots = ["night"]
    } else if (lower.includes("twice") || lower.includes("2x") || lower.includes("2 times") || lower === "bid" || lower.includes("every 12 hour")) {
      if (reminders.length > 0) {
        const mapped = reminders.map((r) => parseTimeStringToSlot(r, includeAfternoon))
        if (mapped.every((s): s is PillBoxTimeSlot => s !== null)) {
          targetSlots = Array.from(new Set(mapped))
        } else {
          unmappableReason = 'Not placed: needs manual setup (reminder falls in Afternoon while Afternoon row is off)'
        }
      } else {
        targetSlots = ["morning", "night"]
      }
    } else if (lower.includes("three") || lower.includes("3x") || lower.includes("3 times") || lower === "tid") {
      if (includeAfternoon) {
        targetSlots = ["morning", "afternoon", "night"]
      } else {
        unmappableReason = 'Not placed: needs manual setup (Three Times Daily requires "Include Afternoon" enabled)'
      }
    } else if (lower === "once daily" || lower === "daily" || lower === "qd" || lower === "1x") {
      if (reminders.length > 0) {
        const mapped = reminders.map((r) => parseTimeStringToSlot(r, includeAfternoon))
        if (mapped.every((s): s is PillBoxTimeSlot => s !== null)) {
          targetSlots = Array.from(new Set(mapped))
        } else {
          unmappableReason = 'Not placed: needs manual setup (reminder falls in Afternoon while Afternoon row is off)'
        }
      } else {
        unmappableReason = 'Not placed: needs manual setup ("Once Daily" has no morning/night time set)'
      }
    } else {
      unmappableReason = `Not placed: needs manual setup ("${freq}" has no automatic slot mapping)`
    }

    if (!targetSlots || targetSlots.length === 0 || unmappableReason) {
      notPlaced.push({
        medicationId: medId,
        name,
        strength,
        reason: unmappableReason || "Not placed: needs manual setup",
      })
      continue
    }

    placedMedIds.push(medId)
    for (const day of allDays) {
      for (const slot of targetSlots) {
        slots.push({
          medication_id: medId,
          day_of_week: day,
          time_slot: slot,
          quantity: qty,
        })
      }
    }
  }

  return { slots, placedMedIds, notPlaced }
}

export function getScheduleMismatchWarning(med: any, medSlots: PillBoxSlot[]): string | null {
  if (!med || medSlots.length === 0) return null
  const meta = med.item_metadata || {}
  const freq = String(meta.frequency || "").trim()
  const lower = freq.toLowerCase()
  const usedTimeSlots = new Set(medSlots.map((s) => s.time_slot))

  if (lower.includes("as needed") || lower === "prn") {
    return `Saved schedule is "${freq || "As needed"}", placed manually in the weekly pill box.`
  }
  if (lower.includes("morning") && !usedTimeSlots.has("morning")) {
    return `Saved schedule is "${freq}", but not placed in any Morning slot.`
  }
  if (lower.includes("afternoon") && !usedTimeSlots.has("afternoon")) {
    return `Saved schedule is "${freq}", but not placed in any Afternoon slot.`
  }
  if ((lower.includes("evening") || lower.includes("bedtime") || lower.includes("night")) && !usedTimeSlots.has("night")) {
    return `Saved schedule is "${freq}", but not placed in any Night slot.`
  }
  if ((lower.includes("twice") || lower.includes("2x") || lower === "bid") && usedTimeSlots.size < 2) {
    return `Saved schedule is "${freq}", but currently placed in only ${usedTimeSlots.size} time-of-day row.`
  }
  return null
}

export function buildMedSyncSnapshot(
  allMeds: any[],
  todayDateStr: string = getLocalDateStr()
): MedSyncSnapshotMap {
  const snap: MedSyncSnapshotMap = {}
  for (const med of allMeds) {
    if (!med?.id) continue
    const meta = med.item_metadata || {}
    snap[String(med.id)] = {
      title: String(med.title || "Medication"),
      dosage: String(meta.dosage || "").trim(),
      frequency: String(meta.frequency || "").trim(),
      reminders: Array.isArray(meta.reminders)
        ? meta.reminders.map((r: any) => String(r)).sort()
        : [],
      isActive: isMedActiveForPillBox(med, todayDateStr),
      isArchived: isMedArchivedForPillBox(med),
      endDate: String(meta.endDate || "").trim(),
    }
  }
  return snap
}

/**
 * Computes differences between the saved pill box snapshot and the current Meds library.
 * Never mutates slots automatically; returns actionable diffs for the Sync Banner.
 */
export function computePillBoxSyncChanges(
  allMeds: any[],
  savedSlots: PillBoxSlot[],
  savedSnapshot: MedSyncSnapshotMap | null | undefined,
  todayDateStr: string = getLocalDateStr()
): PillBoxSyncChange[] {
  const changes: PillBoxSyncChange[] = []
  const placedMedIds = new Set(savedSlots.map((s) => s.medication_id))
  const currentById = new Map<string, any>()
  for (const m of allMeds) {
    if (m?.id) currentById.set(String(m.id), m)
  }

  // Always catch placed meds that are now ended, archived, or deleted (even if no snapshot existed yet)
  for (const medId of placedMedIds) {
    const med = currentById.get(medId)
    if (!med) {
      const prevTitle = savedSnapshot?.[medId]?.title || "Deleted medication"
      changes.push({
        id: `deleted:${medId}`,
        medId,
        title: prevTitle,
        dosage: savedSnapshot?.[medId]?.dosage || "",
        kind: "deleted",
        summary: "Medication was deleted from your library but still has slots in this box.",
      })
    } else if (isMedArchivedForPillBox(med)) {
      changes.push({
        id: `archived:${medId}`,
        medId,
        title: String(med.title || "Medication"),
        dosage: String(med.item_metadata?.dosage || "").trim(),
        kind: "archived",
        summary: "Medication was archived. Remove its slots from this box?",
        med,
      })
    } else if (isMedEndedForPillBox(med, todayDateStr)) {
      changes.push({
        id: `ended:${medId}`,
        medId,
        title: String(med.title || "Medication"),
        dosage: String(med.item_metadata?.dosage || "").trim(),
        kind: "ended",
        summary: `Medication ended (${med.item_metadata?.endDate}). Remove its slots from this box?`,
        med,
      })
    }
  }

  if (!savedSnapshot || Object.keys(savedSnapshot).length === 0) {
    return changes
  }

  for (const med of allMeds) {
    if (!med?.id) continue
    const medId = String(med.id)
    const prev = savedSnapshot[medId]
    const activeNow = isMedActiveForPillBox(med, todayDateStr)
    const meta = med.item_metadata || {}

    if (!prev && activeNow) {
      changes.push({
        id: `added:${medId}`,
        medId,
        title: String(med.title || "Medication"),
        dosage: String(meta.dosage || "").trim(),
        kind: "added",
        summary: `Added to your library (${meta.frequency || "no frequency set"}).`,
        med,
      })
      continue
    }

    if (prev && activeNow) {
      const nextFreq = String(meta.frequency || "").trim()
      const nextRems = Array.isArray(meta.reminders)
        ? meta.reminders.map((r: any) => String(r)).sort().join(",")
        : ""
      const prevRems = Array.isArray(prev.reminders) ? [...prev.reminders].sort().join(",") : ""
      if (prev.frequency !== nextFreq || prevRems !== nextRems) {
        changes.push({
          id: `schedule_changed:${medId}`,
          medId,
          title: String(med.title || "Medication"),
          dosage: String(meta.dosage || "").trim(),
          kind: "schedule_changed",
          summary: `Schedule changed from "${prev.frequency || "none"}" to "${nextFreq || "none"}".`,
          med,
        })
      }
    }
  }

  return changes
}

// ============================================================================
// BULK EDIT HELPERS (pure, immutable — ideal for Undo/Redo stack)
// ============================================================================

export function movePillBetweenDoors(
  slots: PillBoxSlot[],
  medId: string,
  fromDay: DayOfWeek,
  fromSlot: PillBoxTimeSlot,
  toDay: DayOfWeek,
  toSlot: PillBoxTimeSlot,
  copyMode = false
): PillBoxSlot[] {
  if (fromDay === toDay && fromSlot === toSlot) return slots
  const source = slots.find(
    (s) => s.medication_id === medId && s.day_of_week === fromDay && s.time_slot === fromSlot
  )
  if (!source) return slots
  let next = copyMode
    ? [...slots]
    : slots.filter(
        (s) => !(s.medication_id === medId && s.day_of_week === fromDay && s.time_slot === fromSlot)
      )
  const existsAtTarget = next.some(
    (s) => s.medication_id === medId && s.day_of_week === toDay && s.time_slot === toSlot
  )
  if (!existsAtTarget) {
    next.push({
      medication_id: medId,
      day_of_week: toDay,
      time_slot: toSlot,
      quantity: source.quantity,
    })
  }
  return next
}

export function copyDaySlots(
  slots: PillBoxSlot[],
  fromDay: DayOfWeek,
  targetDays: DayOfWeek[]
): PillBoxSlot[] {
  const sourceRows = slots.filter((s) => s.day_of_week === fromDay)
  const targetSet = new Set(targetDays.filter((d) => d !== fromDay))
  if (targetSet.size === 0) return slots
  const kept = slots.filter((s) => !targetSet.has(s.day_of_week))
  const copied: PillBoxSlot[] = []
  for (const d of targetSet) {
    for (const s of sourceRows) {
      copied.push({
        medication_id: s.medication_id,
        day_of_week: d,
        time_slot: s.time_slot,
        quantity: s.quantity,
      })
    }
  }
  return [...kept, ...copied]
}

export function copyDoorSlotToAllDays(
  slots: PillBoxSlot[],
  fromDay: DayOfWeek,
  timeSlot: PillBoxTimeSlot
): PillBoxSlot[] {
  const sourceRows = slots.filter((s) => s.day_of_week === fromDay && s.time_slot === timeSlot)
  const kept = slots.filter((s) => s.time_slot !== timeSlot)
  const copied: PillBoxSlot[] = []
  for (const day of PILLBOX_DAYS) {
    for (const s of sourceRows) {
      copied.push({
        medication_id: s.medication_id,
        day_of_week: day.index,
        time_slot: timeSlot,
        quantity: s.quantity,
      })
    }
  }
  return [...kept, ...copied]
}

/**
 * Maps label-based interaction pairs onto compartments that share a pair in the
 * same compartment or within 24 hours across the weekly Sun-Sat cycle.
 */
export function computeDoorInteractionWarnings(
  slots: PillBoxSlot[],
  pairs: Array<{ medIdA: string; medIdB: string; message: string; excerpt?: string }>
): Record<string, Array<{ message: string; excerpt?: string }>> {
  const result: Record<string, Array<{ message: string; excerpt?: string }>> = {}
  if (pairs.length === 0 || slots.length === 0) return result

  const slotHour: Record<PillBoxTimeSlot, number> = {
    morning: 8,
    afternoon: 13,
    night: 21,
  }

  const occurrencesByMed = new Map<string, Array<{ day: DayOfWeek; slot: PillBoxTimeSlot; hourInWeek: number }>>()
  for (const s of slots) {
    const arr = occurrencesByMed.get(s.medication_id) || []
    arr.push({
      day: s.day_of_week,
      slot: s.time_slot,
      hourInWeek: s.day_of_week * 24 + slotHour[s.time_slot],
    })
    occurrencesByMed.set(s.medication_id, arr)
  }

  const WEEK_HOURS = 168
  const pushWarn = (key: string, warn: { message: string; excerpt?: string }) => {
    if (!result[key]) result[key] = []
    if (!result[key].some((w) => w.message === warn.message)) {
      result[key].push(warn)
    }
  }

  for (const pair of pairs) {
    const occA = occurrencesByMed.get(pair.medIdA) || []
    const occB = occurrencesByMed.get(pair.medIdB) || []
    if (occA.length === 0 || occB.length === 0) continue

    for (const a of occA) {
      for (const b of occB) {
        const rawDiff = Math.abs(a.hourInWeek - b.hourInWeek)
        const circularDiff = Math.min(rawDiff, WEEK_HOURS - rawDiff)
        if (circularDiff <= 24) {
          pushWarn(`${a.day}:${a.slot}`, { message: pair.message, excerpt: pair.excerpt })
          pushWarn(`${b.day}:${b.slot}`, { message: pair.message, excerpt: pair.excerpt })
        }
      }
    }
  }

  return result
}

export function getLocalWeekKey(now: Date = new Date()): string {
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay())
  return getLocalDateStr(sunday)
}

export function getPillSlotAriaLabel(
  dayIndex: DayOfWeek,
  timeSlot: PillBoxTimeSlot,
  pillCount: number,
  isOpen: boolean,
  isTaken?: boolean
): string {
  const dayName = PILLBOX_DAYS[dayIndex]?.full || "Day"
  const slotLabel = timeSlot === "morning" ? "morning" : timeSlot === "afternoon" ? "afternoon" : "night"
  const countText = pillCount === 1 ? "1 pill" : `${pillCount} pills`
  const stateText = isOpen ? "open" : "closed"
  const takenText = isTaken ? ", marked taken" : ""
  return `${dayName} ${slotLabel}, ${countText}, ${stateText}${takenText}`
}

export const PILLBOX_ANIMATION_HELP_TEXT =
  "Lids not animating? Your device may have animations turned off. Android: Settings > Accessibility > turn OFF 'Remove animations' (Samsung: Settings > Accessibility > Visual enhancements > Reduce animations). iPhone: Settings > Accessibility > Motion > turn OFF 'Reduce Motion'. Windows: Settings > Visual effects > turn ON 'Animation effects'. Mac: System Settings > Accessibility > Display > turn OFF 'Reduce motion'. Battery saver or low-power mode can also reduce animations."

export const PILLBOX_REDUCED_MOTION_NOTICE_TEXT =
  "Animations are reduced because of your device settings. Tap ? for how to change this."

export interface PillBoxMedDoseState {
  status: "taken" | "skipped" | "pending"
  logType?: "taken" | "skipped"
  logIndex?: number
  timestamp?: string
  timeLabel?: string
}

export interface PillBoxDoorProgress {
  takenCount: number
  skippedCount: number
  totalCount: number
  allTaken: boolean
}

export function getDateForWeekdayInCurrentWeek(
  dayOfWeek: DayOfWeek,
  referenceDate: Date = new Date()
): string {
  const sunday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - referenceDate.getDay()
  )
  const target = new Date(
    sunday.getFullYear(),
    sunday.getMonth(),
    sunday.getDate() + dayOfWeek
  )
  return getLocalDateStr(target)
}

export function isPillBoxDayActionable(
  dayOfWeek: DayOfWeek,
  referenceDate: Date = new Date(),
  allowPastThisWeek: boolean = true
): {
  allowed: boolean
  isToday: boolean
  isPast: boolean
  isFuture: boolean
  dateStr: string
  disabledReason?: string
} {
  const todayStr = getLocalDateStr(referenceDate)
  const dateStr = getDateForWeekdayInCurrentWeek(dayOfWeek, referenceDate)
  const isToday = dateStr === todayStr
  const isFuture = dateStr > todayStr
  const isPast = dateStr < todayStr
  if (isFuture) {
    return {
      allowed: false,
      isToday: false,
      isPast: false,
      isFuture: true,
      dateStr,
      disabledReason: "Not available yet",
    }
  }
  if (isPast && !allowPastThisWeek) {
    return {
      allowed: false,
      isToday: false,
      isPast: true,
      isFuture: false,
      dateStr,
      disabledReason: "Past day logging is disabled",
    }
  }
  return {
    allowed: true,
    isToday,
    isPast,
    isFuture: false,
    dateStr,
  }
}

export function getSlotHourRange(slot: PillBoxTimeSlot): [number, number] {
  if (slot === "morning") return [0, 11]
  if (slot === "afternoon") return [12, 16]
  return [17, 23]
}

export function getSlotDoseTime(
  med: any,
  slot: PillBoxTimeSlot
): { hh: number; mm: number; timeStr: string } {
  const [minH, maxH] = getSlotHourRange(slot)
  const reminders: string[] = Array.isArray(med?.item_metadata?.reminders)
    ? med.item_metadata.reminders
    : []
  for (const r of reminders) {
    const m = String(r || "").trim().match(/^(\d{1,2}):(\d{2})$/)
    if (!m) continue
    const hh = parseInt(m[1], 10)
    const mm = parseInt(m[2], 10)
    if (hh >= minH && hh <= maxH && mm >= 0 && mm <= 59) {
      return {
        hh,
        mm,
        timeStr: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
      }
    }
  }
  if (slot === "morning") return { hh: 8, mm: 0, timeStr: "08:00" }
  if (slot === "afternoon") return { hh: 13, mm: 0, timeStr: "13:00" }
  return { hh: 21, mm: 0, timeStr: "21:00" }
}

export function formatLocalTime12hFromIso(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const hh = d.getHours()
  const mm = d.getMinutes()
  const suffix = hh >= 12 ? "PM" : "AM"
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return `${h12}:${String(mm).padStart(2, "0")} ${suffix}`
}

export function buildSlotDoseIsoTimestamp(
  dayOfWeek: DayOfWeek,
  slot: PillBoxTimeSlot,
  med: any,
  referenceDate: Date = new Date()
): string {
  const dateStr = getDateForWeekdayInCurrentWeek(dayOfWeek, referenceDate)
  const todayStr = getLocalDateStr(referenceDate)
  const [yStr, mStr, dStr] = dateStr.split("-")
  const y = Number(yStr)
  const m = Number(mStr) - 1
  const d = Number(dStr)

  if (dateStr === todayStr) {
    const nowH = referenceDate.getHours()
    const [minH, maxH] = getSlotHourRange(slot)
    if (nowH >= minH && nowH <= maxH) {
      return referenceDate.toISOString()
    }
  }
  const { hh, mm } = getSlotDoseTime(med, slot)
  return new Date(y, m, d, hh, mm, 0, 0).toISOString()
}

function doesEntryMatchSlot(
  entry: any,
  entryDate: Date,
  slot: PillBoxTimeSlot,
  medSlotsOnDay?: PillBoxTimeSlot[]
): boolean {
  if (entry && typeof entry === "object" && typeof entry.pillboxSlot === "string") {
    return entry.pillboxSlot === slot
  }
  const [minH, maxH] = getSlotHourRange(slot)
  const hh = entryDate.getHours()
  if (hh >= minH && hh <= maxH) return true
  if (medSlotsOnDay && medSlotsOnDay.length === 1 && medSlotsOnDay[0] === slot) {
    return true
  }
  return false
}

export function getMedDoseStateForSlot(
  med: any,
  dateStr: string,
  slot: PillBoxTimeSlot,
  medSlotsOnDay?: PillBoxTimeSlot[]
): PillBoxMedDoseState {
  const evalRes = getDoseStatusForMedDateSlot(med, dateStr, slot, {
    medSlotsOnDay,
  })
  if (evalRes.status === "taken" || evalRes.status === "skipped") {
    return {
      status: evalRes.status,
      logType: evalRes.logType,
      logIndex: evalRes.logIndex,
      timestamp: evalRes.loggedAtIso,
      timeLabel: evalRes.loggedTimeLabel,
    }
  }
  return { status: "pending" }
}

export function computeDoorDoseProgress(
  items: PillBoxDisplayItem[],
  doseStateByMedId: Record<string, PillBoxMedDoseState>
): PillBoxDoorProgress {
  const totalCount = items.length
  let takenCount = 0
  let skippedCount = 0
  for (const item of items) {
    const st = doseStateByMedId[item.id]?.status
    if (st === "taken") takenCount += 1
    else if (st === "skipped") skippedCount += 1
  }
  return {
    takenCount,
    skippedCount,
    totalCount,
    allTaken: totalCount > 0 && takenCount === totalCount,
  }
}

function getLatestTakenTimestamp(takenLog: any[]): string | null {
  if (!takenLog.length) return null
  const sorted = takenLog
    .map((e: any) => (typeof e === "string" ? e : e?.timestamp))
    .filter(Boolean)
    .sort((a: string, b: string) => new Date(b).getTime() - new Date(a).getTime())
  return sorted[0] || null
}

export function buildTakeDoseMetadata(
  med: any,
  options: {
    isoTimestamp: string
    doseQty?: number
    pillboxSlot?: PillBoxTimeSlot
    dateStr?: string
    medSlotsOnDay?: PillBoxTimeSlot[]
    nextDoseIso?: string
    isTracked?: boolean
  }
): {
  changed: boolean
  duplicate: boolean
  updatedMeta: any
  logIndex: number
} {
  const meta = med?.item_metadata || {}
  const takenLog = Array.isArray(meta.takenLog) ? [...meta.takenLog] : []
  const skippedLog = Array.isArray(meta.skippedLog) ? [...meta.skippedLog] : []

  if (options.pillboxSlot && options.dateStr) {
    const existing = getMedDoseStateForSlot(
      med,
      options.dateStr,
      options.pillboxSlot,
      options.medSlotsOnDay
    )
    if (existing.status === "taken") {
      return {
        changed: false,
        duplicate: true,
        updatedMeta: meta,
        logIndex: existing.logIndex ?? -1,
      }
    }
    if (existing.status === "skipped" && typeof existing.logIndex === "number" && existing.logIndex >= 0) {
      skippedLog.splice(existing.logIndex, 1)
    }
  }

  const doseQty = options.doseQty ?? (parseFloat(String(meta.pillsPerDose ?? "1")) || 1)
  takenLog.push({
    timestamp: options.isoTimestamp,
    dosage: meta.dosage,
    doseQty,
    ...(options.pillboxSlot ? { pillboxSlot: options.pillboxSlot } : {}),
  })

  const updatedMeta: any = {
    ...meta,
    takenLog,
    skippedLog,
    lastTaken: getLatestTakenTimestamp(takenLog) || options.isoTimestamp,
    ...(options.nextDoseIso !== undefined ? { nextDose: options.nextDoseIso } : {}),
  }

  const tracked = options.isTracked ?? Boolean(meta.trackInventory)
  if (tracked && isMedAsNeededForPillBox(med)) {
    const pillsStep = parseFloat(String(meta.pillsPerDose ?? doseQty ?? "1")) || 1
    const currentQty = parseFloat(String(meta.quantity ?? "0")) || 0
    updatedMeta.quantity = Math.max(0, Math.round((currentQty - pillsStep) * 100) / 100)
  }

  return {
    changed: true,
    duplicate: false,
    updatedMeta,
    logIndex: takenLog.length - 1,
  }
}

export function buildSkipDoseMetadata(
  med: any,
  options: {
    isoTimestamp: string
    reason?: string
    pillboxSlot?: PillBoxTimeSlot
    dateStr?: string
    medSlotsOnDay?: PillBoxTimeSlot[]
    nextDoseIso?: string
    isTracked?: boolean
  }
): {
  changed: boolean
  duplicate: boolean
  updatedMeta: any
  logIndex: number
} {
  const meta = med?.item_metadata || {}
  const takenLog = Array.isArray(meta.takenLog) ? [...meta.takenLog] : []
  const skippedLog = Array.isArray(meta.skippedLog) ? [...meta.skippedLog] : []
  let restoredAsNeededQty = false

  if (options.pillboxSlot && options.dateStr) {
    const existing = getMedDoseStateForSlot(
      med,
      options.dateStr,
      options.pillboxSlot,
      options.medSlotsOnDay
    )
    if (existing.status === "skipped") {
      return {
        changed: false,
        duplicate: true,
        updatedMeta: meta,
        logIndex: existing.logIndex ?? -1,
      }
    }
    if (existing.status === "taken" && typeof existing.logIndex === "number" && existing.logIndex >= 0) {
      takenLog.splice(existing.logIndex, 1)
      restoredAsNeededQty = true
    }
  }

  skippedLog.push({
    timestamp: options.isoTimestamp,
    reason: options.reason?.trim() || "Skipped",
    ...(options.pillboxSlot ? { pillboxSlot: options.pillboxSlot } : {}),
  })

  const updatedMeta: any = {
    ...meta,
    takenLog,
    skippedLog,
    lastTaken: getLatestTakenTimestamp(takenLog),
    ...(options.nextDoseIso !== undefined ? { nextDose: options.nextDoseIso } : {}),
  }

  const tracked = options.isTracked ?? Boolean(meta.trackInventory)
  if (restoredAsNeededQty && tracked && isMedAsNeededForPillBox(med)) {
    const pillsStep = parseFloat(String(meta.pillsPerDose ?? "1")) || 1
    const currentQty = parseFloat(String(meta.quantity ?? "0")) || 0
    updatedMeta.quantity = Math.round((currentQty + pillsStep) * 100) / 100
  }

  return {
    changed: true,
    duplicate: false,
    updatedMeta,
    logIndex: skippedLog.length - 1,
  }
}

export function buildUndoDoseMetadata(
  med: any,
  logType: "taken" | "skipped",
  logIndex: number,
  options?: { nextDoseIso?: string; isTracked?: boolean }
): {
  changed: boolean
  updatedMeta: any
} {
  const meta = med?.item_metadata || {}
  const takenLog = Array.isArray(meta.takenLog) ? [...meta.takenLog] : []
  const skippedLog = Array.isArray(meta.skippedLog) ? [...meta.skippedLog] : []

  if (logType === "taken") {
    if (logIndex < 0 || logIndex >= takenLog.length) {
      return { changed: false, updatedMeta: meta }
    }
    takenLog.splice(logIndex, 1)
  } else {
    if (logIndex < 0 || logIndex >= skippedLog.length) {
      return { changed: false, updatedMeta: meta }
    }
    skippedLog.splice(logIndex, 1)
  }

  const updatedMeta: any = {
    ...meta,
    takenLog,
    skippedLog,
    lastTaken: getLatestTakenTimestamp(takenLog),
    ...(options?.nextDoseIso !== undefined ? { nextDose: options.nextDoseIso } : {}),
  }

  const tracked = options?.isTracked ?? Boolean(meta.trackInventory)
  if (logType === "taken" && tracked && isMedAsNeededForPillBox(med)) {
    const pillsStep = parseFloat(String(meta.pillsPerDose ?? "1")) || 1
    const currentQty = parseFloat(String(meta.quantity ?? "0")) || 0
    updatedMeta.quantity = Math.round((currentQty + pillsStep) * 100) / 100
  }

  return { changed: true, updatedMeta }
}
