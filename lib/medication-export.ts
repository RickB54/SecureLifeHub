"use client"

import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import { format } from "date-fns"
import type { DoctorOption, FacilityOption } from "@/components/health-ui/health-field-helpers"
import { resolveDoctorInfo, resolveFacilityInfo } from "@/lib/health-store"
import { RX_PRESET_GROUP_LABELS, type InteractionCheckResult } from "@/lib/med-interactions"
import type { MedDayNote } from "@/lib/med-day-notes"
import {
  calculatePillCountEstimate,
  formatReminderTime12h,
  getEffectiveReminderTimes,
  getScheduledNextDose,
  isMedTracked,
  type PillCountEstimate,
} from "@/lib/pill-count"
import {
  getCountUnitLabel,
  isNonOralProductMeta,
  mapLegacyProductType,
} from "@/lib/med-product-types"

export const DEFAULT_MED_CATEGORIES = [
  "Every Day Usage",
  "As Needed",
  "Surgery",
  "Short-term / Temporary",
  "Supplements",
] as const

export const UNCATEGORIZED_MED_CATEGORY = "Uncategorized"
export const CUSTOM_MED_CATEGORIES_KEY = "slh_med_custom_categories"
export const MED_EXPORT_PREFS_KEY = "slh_med_export_prefs"

const MONTH_ABBR = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

/**
 * Formats YYYY-MM-DD strings by splitting directly — NEVER `new Date("YYYY-MM-DD")`
 * which parses as UTC midnight and shifts backward one day in local US timezones.
 */
export function formatMedDateOnly(val?: string | null): string {
  if (!val) return ""
  const trimmed = String(val).trim()
  if (!trimmed) return ""

  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1])
    const monthIdx = Number(dateOnlyMatch[2]) - 1
    const day = Number(dateOnlyMatch[3])
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${MONTH_ABBR[monthIdx]} ${day}, ${year}`
    }
  }

  // If ISO string starts with YYYY-MM-DDT00:00:00.000Z from a date-only picker, split date portion safely
  const isoMidnightMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.000)?Z$/)
  if (isoMidnightMatch) {
    const year = Number(isoMidnightMatch[1])
    const monthIdx = Number(isoMidnightMatch[2]) - 1
    const day = Number(isoMidnightMatch[3])
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${MONTH_ABBR[monthIdx]} ${day}, ${year}`
    }
  }

  const parsed = new Date(trimmed)
  if (isNaN(parsed.getTime())) return trimmed
  return format(parsed, "MMM d, yyyy")
}

/**
 * Parses a YYYY-MM-DD string into a local-midnight Date object without UTC shift.
 */
export function parseMedLocalDate(val?: string | null): Date | null {
  if (!val) return null
  const trimmed = String(val).trim()
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  }
  const d = new Date(trimmed)
  return isNaN(d.getTime()) ? null : d
}

export function formatMedDateTime(val?: string | null): string {
  if (!val) return ""
  const d = new Date(val)
  if (isNaN(d.getTime())) return String(val)
  return format(d, "MMM d, yyyy 'at' h:mm a")
}

export function getMedCategory(med: any): string {
  const raw = med?.item_metadata?.category
  if (typeof raw === "string" && raw.trim() && raw.trim() !== UNCATEGORIZED_MED_CATEGORY) {
    return raw.trim()
  }
  return UNCATEGORIZED_MED_CATEGORY
}

export function loadSavedCustomMedCategories(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(CUSTOM_MED_CATEGORIES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.map((c) => String(c).trim()).filter((c) => c && c !== UNCATEGORIZED_MED_CATEGORY)
      : []
  } catch {
    return []
  }
}

export function saveCustomMedCategories(categories: string[]) {
  if (typeof window === "undefined") return
  try {
    const clean = Array.from(
      new Set(categories.map((c) => c.trim()).filter((c) => c && c !== UNCATEGORIZED_MED_CATEGORY))
    )
    localStorage.setItem(CUSTOM_MED_CATEGORIES_KEY, JSON.stringify(clean))
  } catch {
    // ignore storage errors
  }
}

export function getAllMedicationCategories(meds: any[], customCategories: string[] = []): string[] {
  const seen = new Map<string, string>()
  const add = (name?: string | null) => {
    const trimmed = (name || "").trim()
    if (!trimmed || trimmed.toLowerCase() === UNCATEGORIZED_MED_CATEGORY.toLowerCase()) return
    const key = trimmed.toLowerCase()
    if (!seen.has(key)) seen.set(key, trimmed)
  }

  for (const def of DEFAULT_MED_CATEGORIES) add(def)
  for (const c of customCategories) add(c)
  for (const m of meds || []) add(m?.item_metadata?.category)

  return Array.from(seen.values())
}

const SHAPE_LABELS: Record<string, string> = {
  round: "Round Tablet",
  oval: "Oval Tablet",
  capsule: "Capsule",
  square: "Square Tablet",
  triangle: "Triangle Tablet",
  hexagon: "Hexagon Tablet",
  liquid: "Liquid",
  powder: "Powder / Packet",
  inhaler: "Inhaler",
}

export interface LabelValueField {
  key: string
  label: string
  value: string
}

export interface DoseScheduleDisplayRow {
  dayLabel: string
  dateLabel: string
  quantityLabel: string
}

export interface AdherenceDisplayEntry {
  logType: "taken" | "skipped"
  index: number
  timestamp: string
  formattedTime: string
  reason?: string
  note?: string
}

/**
 * Single Source of Truth for a medication's display & export fields.
 * Consumed by: MedicationDetailView, Quick Reference (PDF/Print/Text), and Full Details (PDF/Print/Text).
 */
export interface NormalizedMedicationData {
  id: string
  name: string
  genericName: string
  drugClass: string
  dosage: string
  form: string
  category: string
  isPreview?: boolean
  frequency: string
  purpose: string
  rxInstructions: string
  sideEffects: string
  interactions: string
  privateNotes: string
  medInfoText: string
  pillShapeLabel: string
  pillColor: string

  // Care team & pharmacy
  doctorId: string | null
  doctorName: string
  doctorSpecialty: string
  doctorPhone: string
  facilityName: string
  facilityAddress: string
  pharmacyName: string
  pharmacyPhone: string
  pharmacyAddress: string
  rxNumber: string
  refillsRemaining: string
  lastFilledDate: string

  // Schedule
  currentDose: string
  reminderTimesFormatted: string
  nextDoseFormatted: string
  startDateFormatted: string
  endDateFormatted: string // formatted date or "Ongoing" when startDate/frequency exists
  rawEndDateFormatted: string // empty if not set
  lastTakenFormatted: string
  doseScheduleRows: DoseScheduleDisplayRow[]

  // Inventory
  isTracked: boolean
  isLowStock: boolean
  pillEstimate: PillCountEstimate | null
  quantityRaw: string
  totalQuantityRaw: string
  pillsPerDose: string
  lowStockThreshold: string
  refillDateFormatted: string

  // Adherence
  takenCount: number
  skippedCount: number
  adherenceEntries: AdherenceDisplayEntry[]

  // Pre-built non-empty section rows (for Detail Screen & Full Details export)
  overviewRows: LabelValueField[]
  scheduleRows: LabelValueField[]
  prescriberPharmacyRows: LabelValueField[]
  inventoryRows: LabelValueField[]
  safetyRows: (includePrivateNotes: boolean) => LabelValueField[]
}

export function extractNormalizedMedicationData(
  med: any,
  doctors: DoctorOption[] = [],
  facilities: FacilityOption[] = [],
  externalMedInfoText?: string
): NormalizedMedicationData {
  const meta = med?.item_metadata || {}
  const docInfo = resolveDoctorInfo(meta.doctor_id, { name: meta.prescribedBy }, doctors)
  const facInfo = resolveFacilityInfo(
    meta.facility_id,
    { name: meta.facility_name || docInfo.location },
    facilities
  )

  const pillEstimate = calculatePillCountEstimate(meta)
  const tracked = isMedTracked(meta)
  const lowStock = Boolean(pillEstimate?.isLowStock)

  const rawShape = String(meta.pillShape || "").toLowerCase().trim()
  const pillShapeLabel = SHAPE_LABELS[rawShape] || (rawShape ? rawShape : "")
  const form = mapLegacyProductType(String(meta.dosageForm || meta.productType || "").trim()) || pillShapeLabel
  const route = String(meta.route || "").trim()
  const whereAppliedList: string[] = Array.isArray(meta.whereApplied)
    ? meta.whereApplied.map((x: any) => String(x).trim()).filter(Boolean)
    : typeof meta.whereApplied === "string" && meta.whereApplied.trim()
      ? [meta.whereApplied.trim()]
      : []
  const whereAppliedText = whereAppliedList.join(", ")
  const amountPerUse = String(meta.amountPerUse || "").trim()
  const countUnit = getCountUnitLabel(meta)
  const isNonOral = isNonOralProductMeta(meta)
  const packageSize = String(meta.packageSize || "").trim()
  const expiryDateFormatted = formatMedDateOnly(meta.expiryDate)
  const discardAfterOpeningFormatted = formatMedDateOnly(meta.discardAfterOpeningDate)
  const directionsNote = String(meta.labelDirectionsNote || "").trim()

  const name = String(med?.title || meta.name || "Untitled Medication").trim()
  const genericName = String(meta.genericName || "").trim()
  const drugClass = String(meta.drugClass || "").trim()
  const dosage = String(meta.dosage || "").trim()
  const category = getMedCategory(med)
  const frequency = String(meta.frequency || "").trim()
  const purpose = String(meta.purpose || "").trim()
  const rxInstructions = String(meta.rxInstructions || "").trim()
  const sideEffects = String(meta.sideEffects || "").trim()
  const interactions = String(meta.interactions || "").trim()
  const privateNotes = String(meta.notes || "").trim()

  const savedAiText =
    typeof meta.aiDrugInfo === "string"
      ? meta.aiDrugInfo.trim()
      : meta.aiDrugInfo
      ? JSON.stringify(meta.aiDrugInfo, null, 2)
      : ""
  const medInfoText = (externalMedInfoText || savedAiText || "").trim()

  const doctorName = (docInfo.name || "").trim()
  const doctorSpecialty = (docInfo.specialty || "").trim()
  const doctorPhone = (docInfo.phone || "").trim()
  const facilityName = (facInfo.name || "").trim()
  const facilityAddress = (facInfo.address || "").trim()

  const pharmacyName = String(meta.pharmacy || "").trim()
  const pharmacyPhone = String(meta.pharmacyPhone || "").trim()
  const pharmacyAddress = String(meta.pharmacyAddress || "").trim()
  const rxNumber = String(meta.rxNumber || "").trim()
  const refillsRemaining =
    meta.refillsRemaining !== undefined && meta.refillsRemaining !== null && String(meta.refillsRemaining).trim() !== ""
      ? String(meta.refillsRemaining).trim()
      : ""
  const lastFilledDate = formatMedDateOnly(meta.lastFilledDate)

  const reminders = getEffectiveReminderTimes(meta)
  const reminderTimesFormatted =
    reminders.length > 0 ? reminders.map((r) => formatReminderTime12h(r.hh, r.mm)).join(", ") : ""

  // Current dose calculation
  let currentDose = dosage
  const rawSchedule: Array<{ dayIndex: number; quantity: number }> = Array.isArray(meta.doseSchedule)
    ? meta.doseSchedule
    : []
  const schedStartDate = parseMedLocalDate(meta.scheduleStartDate || meta.startDate)
  if (rawSchedule.length > 0 && schedStartDate) {
    const today = new Date()
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const dayIdx = Math.floor((todayMidnight.getTime() - schedStartDate.getTime()) / 86400000) + 1
    const match = rawSchedule.find((s) => Number(s.dayIndex) === dayIdx)
    if (match) {
      currentDose = `${match.quantity} pill(s)${reminderTimesFormatted ? ` at ${reminderTimesFormatted}` : ""}`
    } else if (dosage && reminderTimesFormatted) {
      currentDose = `${dosage} at ${reminderTimesFormatted}`
    }
  } else if (dosage && reminderTimesFormatted) {
    currentDose = `${dosage} at ${reminderTimesFormatted}`
  }

  const liveNext = getScheduledNextDose(meta) || meta.nextDose || ""
  const nextDoseFormatted = liveNext ? formatMedDateTime(liveNext) : ""
  const startDateFormatted = formatMedDateOnly(meta.startDate)
  const rawEndDateFormatted = formatMedDateOnly(meta.endDate)
  const endDateFormatted = rawEndDateFormatted || (startDateFormatted || frequency ? "Ongoing" : "")
  const lastTakenFormatted = meta.lastTaken ? formatMedDateTime(meta.lastTaken) : ""

  const doseScheduleRows: DoseScheduleDisplayRow[] = rawSchedule.map((entry) => {
    let dateLabel = ""
    if (schedStartDate) {
      const d = new Date(schedStartDate.getFullYear(), schedStartDate.getMonth(), schedStartDate.getDate() + (Number(entry.dayIndex) - 1))
      dateLabel = `${MONTH_ABBR[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
    }
    return {
      dayLabel: `Day ${entry.dayIndex}`,
      dateLabel,
      quantityLabel: `${entry.quantity} pill(s)`,
    }
  })

  const quantityRaw =
    tracked && pillEstimate
      ? String(pillEstimate.remaining)
      : meta.quantity !== undefined && meta.quantity !== null && Number(meta.quantity) > 0
      ? String(meta.quantity)
      : meta.totalQuantity !== undefined && meta.totalQuantity !== null && Number(meta.totalQuantity) > 0
      ? String(meta.totalQuantity)
      : ""

  const totalQuantityRaw =
    meta.totalQuantity !== undefined && meta.totalQuantity !== null && Number(meta.totalQuantity) > 0
      ? String(meta.totalQuantity)
      : ""

  const pillsPerDose = meta.pillsPerDose ? String(meta.pillsPerDose) : "1"
  const lowStockThreshold =
    meta.lowStockThreshold !== undefined && meta.lowStockThreshold !== null
      ? String(meta.lowStockThreshold)
      : "5"
  const refillDateFormatted = formatMedDateOnly(meta.refillDate)

  const takenArr = Array.isArray(meta.takenLog) ? meta.takenLog : []
  const skippedArr = Array.isArray(meta.skippedLog) ? meta.skippedLog : []
  const adherenceEntries: AdherenceDisplayEntry[] = [
    ...takenArr.map((e: any, index: number) => {
      const ts = e?.timestamp || (typeof e === "string" ? e : "")
      return {
        logType: "taken" as const,
        index,
        timestamp: ts,
        formattedTime: ts ? formatMedDateTime(ts) : "Unknown time",
        reason: typeof e?.reason === "string" ? e.reason.trim() : "",
        note: typeof e?.note === "string" ? e.note.trim() : "",
      }
    }),
    ...skippedArr.map((e: any, index: number) => {
      const ts = e?.timestamp || (typeof e === "string" ? e : "")
      const rawReason = typeof e?.reason === "string" ? e.reason.trim() : ""
      return {
        logType: "skipped" as const,
        index,
        timestamp: ts,
        formattedTime: ts ? formatMedDateTime(ts) : "Unknown time",
        reason: rawReason && rawReason !== "Skipped" ? rawReason : "",
        note: typeof e?.note === "string" ? e.note.trim() : "",
      }
    }),
  ].sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())

  const pushIf = (arr: LabelValueField[], key: string, label: string, val?: string | null) => {
    const clean = (val || "").trim()
    if (clean) arr.push({ key, label, value: clean })
  }

  const overviewRows: LabelValueField[] = []
  pushIf(overviewRows, "name", "Medication Name", name)
  pushIf(overviewRows, "genericName", "Generic Name", genericName)
  pushIf(overviewRows, "drugClass", "Drug Class", drugClass)
  pushIf(overviewRows, "dosage", "Strength / Dosage", dosage)
  pushIf(overviewRows, "form", "Product type", form)
  pushIf(overviewRows, "route", "Route", route)
  pushIf(overviewRows, "whereApplied", "Where applied", whereAppliedText)
  pushIf(overviewRows, "amountPerUse", "Amount per use", amountPerUse)
  pushIf(overviewRows, "packageSize", "Size / Package", packageSize)
  pushIf(overviewRows, "category", "Category", category !== UNCATEGORIZED_MED_CATEGORY ? category : "")
  pushIf(overviewRows, "purpose", "Purpose", purpose)

  const scheduleRows: LabelValueField[] = []
  pushIf(scheduleRows, "frequency", "Frequency", frequency)
  pushIf(scheduleRows, "currentDose", "Current Dose", currentDose)
  pushIf(scheduleRows, "reminderTimes", "Reminder Times", reminderTimesFormatted)
  pushIf(scheduleRows, "nextDose", "Next Scheduled Dose", nextDoseFormatted)
  pushIf(scheduleRows, "startDate", "Start Date", startDateFormatted)
  pushIf(scheduleRows, "endDate", "End Date", endDateFormatted)
  pushIf(scheduleRows, "lastTaken", "Last Taken", lastTakenFormatted)

  const prescriberPharmacyRows: LabelValueField[] = []
  pushIf(
    prescriberPharmacyRows,
    "doctor",
    "Prescribing Doctor",
    doctorName ? `${doctorName}${doctorSpecialty ? ` (${doctorSpecialty})` : ""}` : ""
  )
  pushIf(prescriberPharmacyRows, "doctorPhone", "Doctor Phone", doctorPhone)
  pushIf(prescriberPharmacyRows, "facility", "Facility", facilityName)
  pushIf(prescriberPharmacyRows, "facilityAddress", "Facility Address", facilityAddress)
  pushIf(prescriberPharmacyRows, "pharmacy", "Pharmacy", pharmacyName)
  pushIf(prescriberPharmacyRows, "pharmacyPhone", "Pharmacy Phone", pharmacyPhone)
  pushIf(prescriberPharmacyRows, "pharmacyAddress", "Pharmacy Address", pharmacyAddress)
  pushIf(prescriberPharmacyRows, "rxNumber", "Rx Number", rxNumber)
  pushIf(prescriberPharmacyRows, "refillsRemaining", "Refills Remaining", refillsRemaining)
  pushIf(prescriberPharmacyRows, "lastFilledDate", "Last Filled Date", lastFilledDate)

  const inventoryRows: LabelValueField[] = []
  if (tracked) {
    pushIf(
      inventoryRows,
      "estimatedRemaining",
      "Estimated Remaining",
      `Est. ${pillEstimate?.remaining ?? meta.quantity ?? 0} ${countUnit} left${lowStock ? " (Low Stock)" : ""}`
    )
    pushIf(
      inventoryRows,
      "runOutDate",
      "Estimated Run-Out",
      pillEstimate?.runOutDateStr ? `Runs out about ${pillEstimate.runOutDateStr}` : ""
    )
    pushIf(
      inventoryRows,
      "pillsPerDose",
      isNonOral ? `Amount per use (${countUnit})` : "Pills per Dose",
      `${pillsPerDose} ${countUnit}`
    )
    pushIf(inventoryRows, "totalQuantity", `Total Quantity (${countUnit})`, totalQuantityRaw)
    pushIf(inventoryRows, "lowStockThreshold", "Low-Stock Alert At", `<= ${lowStockThreshold} ${countUnit}`)
    pushIf(inventoryRows, "refillDate", "Refill Date", refillDateFormatted)
  }
  pushIf(inventoryRows, "expiryDate", "Expiry Date", expiryDateFormatted)
  pushIf(inventoryRows, "discardAfterOpeningDate", "Discard After Opening", discardAfterOpeningFormatted)

  const safetyRows = (includePrivateNotes: boolean): LabelValueField[] => {
    const list: LabelValueField[] = []
    pushIf(list, "labelDirectionsNote", "Label Directions Note", directionsNote)
    pushIf(list, "rxInstructions", "RX Label Instructions", rxInstructions)
    pushIf(list, "sideEffects", "Common Side Effects", sideEffects)
    pushIf(list, "interactions", "Drug Interactions", interactions)
    if (includePrivateNotes) {
      pushIf(list, "privateNotes", "Private Notes", privateNotes)
    }
    return list
  }

  return {
    id: med?.id || "",
    name,
    genericName,
    drugClass,
    dosage,
    form,
    category,
    isPreview: Boolean(meta.is_preview),
    frequency,
    purpose,
    rxInstructions,
    sideEffects,
    interactions,
    privateNotes,
    medInfoText,
    pillShapeLabel,
    pillColor: String(meta.pillColor || "#FFFFFF"),
    doctorId: docInfo.id || meta.doctor_id || null,
    doctorName,
    doctorSpecialty,
    doctorPhone,
    facilityName,
    facilityAddress,
    pharmacyName,
    pharmacyPhone,
    pharmacyAddress,
    rxNumber,
    refillsRemaining,
    lastFilledDate,
    currentDose,
    reminderTimesFormatted,
    nextDoseFormatted,
    startDateFormatted,
    endDateFormatted,
    rawEndDateFormatted,
    lastTakenFormatted,
    doseScheduleRows,
    isTracked: tracked,
    isLowStock: lowStock,
    pillEstimate,
    quantityRaw,
    totalQuantityRaw,
    pillsPerDose,
    lowStockThreshold,
    refillDateFormatted,
    takenCount: takenArr.length,
    skippedCount: skippedArr.length,
    adherenceEntries,
    overviewRows,
    scheduleRows,
    prescriberPharmacyRows,
    inventoryRows,
    safetyRows,
  }
}

export interface MedicationExportOptions {
  formatType: "quick" | "full"
  groupByCategory: boolean
  patientName: string
  includePrivateNotes: boolean
  includeAdherence: boolean
  includeMedInfo: boolean
  includeDoseNotes?: boolean
  includeDayNotes?: boolean
  dayNotes?: MedDayNote[]
  possibleInteractionsSummary?: string[]
  interactionReport?: InteractionCheckResult | null
  customInteractionReport?: InteractionCheckResult | null
}

function formatAdherenceEntryLine(e: AdherenceDisplayEntry, includeDoseNotes?: boolean): string {
  const base = `${e.logType === "taken" ? "Taken" : "Skipped"} — ${e.formattedTime}`
  if (!includeDoseNotes) return base
  const extras = [e.reason ? `Reason: ${e.reason}` : "", e.note ? `Note: ${e.note}` : ""].filter(Boolean)
  return extras.length > 0 ? `${base} (${extras.join(" • ")})` : base
}

function getVisibleExportDayNotes(options: MedicationExportOptions): MedDayNote[] {
  if (!options.includeDayNotes || !Array.isArray(options.dayNotes)) return []
  return options.dayNotes.filter((n) => !n.private || options.includePrivateNotes)
}

function groupSingleBucket(
  items: NormalizedMedicationData[],
  groupByCategory: boolean,
  sectionPrefix?: string
): Array<{ category: string | null; items: NormalizedMedicationData[] }> {
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name))
  if (!groupByCategory) {
    return [{ category: sectionPrefix || null, items: sorted }]
  }

  const groups = new Map<string, NormalizedMedicationData[]>()
  for (const item of sorted) {
    const cat = item.category || UNCATEGORIZED_MED_CATEGORY
    if (!groups.has(cat)) groups.set(cat, [])
    groups.get(cat)!.push(item)
  }

  // Order: for Preview / under consideration, keep Rx Import dropdown order; otherwise DEFAULT_MED_CATEGORIES first, then custom A-Z, then Uncategorized last
  const isPreviewBucket = sectionPrefix === "Preview / under consideration"
  const orderedKeys = Array.from(groups.keys()).sort((a, b) => {
    if (isPreviewBucket) {
      const pa = RX_PRESET_GROUP_LABELS.indexOf(a)
      const pb = RX_PRESET_GROUP_LABELS.indexOf(b)
      if (pa !== -1 && pb !== -1) return pa - pb
      if (pa !== -1) return -1
      if (pb !== -1) return 1
    }
    if (a === UNCATEGORIZED_MED_CATEGORY) return 1
    if (b === UNCATEGORIZED_MED_CATEGORY) return -1
    const ia = DEFAULT_MED_CATEGORIES.indexOf(a as any)
    const ib = DEFAULT_MED_CATEGORIES.indexOf(b as any)
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
    return a.localeCompare(b)
  })

  return orderedKeys.map((k) => ({
    category: sectionPrefix ? `${sectionPrefix} — ${k}` : k,
    items: groups.get(k)!,
  }))
}

function groupAndSortMedications(
  items: NormalizedMedicationData[],
  groupByCategory: boolean
): Array<{ category: string | null; items: NormalizedMedicationData[] }> {
  const hasPreviews = items.some((i) => i.isPreview)
  if (!hasPreviews) {
    return groupSingleBucket(items, groupByCategory)
  }
  const taking = items.filter((i) => !i.isPreview)
  const previews = items.filter((i) => i.isPreview)
  const out: Array<{ category: string | null; items: NormalizedMedicationData[] }> = []
  if (taking.length > 0) {
    out.push(...groupSingleBucket(taking, groupByCategory, "Currently taking"))
  }
  if (previews.length > 0) {
    out.push(...groupSingleBucket(previews, groupByCategory, "Preview / under consideration"))
  }
  return out
}

function appendInteractionLinesPlainText(
  lines: string[],
  report?: InteractionCheckResult | null,
  heading = "INTERACTION & RED-FLAG CHECK"
) {
  if (!report?.hasRun) return
  lines.push(`\n=== ${heading} ===`)
  lines.push(`Checked ${report.medCount} medication(s) on ${report.checkedAt}`)
  if (report.flags.length === 0) {
    lines.push("No interaction data found. Ask your pharmacist or doctor.")
  } else {
    for (const f of report.flags) {
      const pair = `${f.medA}${f.medAIsPreview ? " (Preview)" : ""} + ${f.medB}${f.medBIsPreview ? " (Preview)" : ""}`
      lines.push(`• [${f.section}] ${pair}`)
      lines.push(`  ${f.excerpt}`)
      lines.push(`  Source: ${f.source} (${f.sourceDrug}) — Retrieved ${f.retrievedDate}`)
    }
  }
  if (report.unverifiedMeds.length > 0) {
    lines.push(`No label found for: ${report.unverifiedMeds.join(", ")}. Ask your pharmacist or doctor.`)
  }
  lines.push("Note: Not complete or medical advice. Confirm with your pharmacist or doctor. A missing flag doesn't mean the drugs are safe together.")
}

function buildInteractionHtmlSection(
  report?: InteractionCheckResult | null,
  title = "Interaction & Red-Flag Check"
): string {
  if (!report?.hasRun) return ""
  const rows =
    report.flags.length === 0
      ? `<div class="kv"><div class="kv-v">No interaction data found. Ask your pharmacist or doctor.</div></div>`
      : report.flags
          .map((f) => {
            const pair = `${escapeHtml(f.medA)}${f.medAIsPreview ? " (Preview)" : ""} + ${escapeHtml(f.medB)}${f.medBIsPreview ? " (Preview)" : ""}`
            return `<div class="kv">
              <div class="kv-l" style="color:#991b1b;">${escapeHtml(f.section)}<br/><span style="font-weight:600;color:#111827;">${pair}</span></div>
              <div class="kv-v">${escapeHtml(f.excerpt)}<br/><span style="font-size:9pt;color:#4b5563;">Source: ${escapeHtml(f.source)} (${escapeHtml(f.sourceDrug)}) • Retrieved ${escapeHtml(f.retrievedDate)}</span></div>
            </div>`
          })
          .join("")

  const unverifiedRow =
    report.unverifiedMeds.length > 0
      ? `<div class="kv"><div class="kv-v" style="font-size:9.5pt;color:#92400e;">No label found for: ${escapeHtml(report.unverifiedMeds.join(", "))}. Ask your pharmacist or doctor.</div></div>`
      : ""

  return `
    <div class="sec" style="border-color:#fca5a5;margin-top:14px;">
      <div class="sec-h" style="background:#fef2f2;color:#991b1b;">${escapeHtml(title)} (${report.flags.length} flag${report.flags.length === 1 ? "" : "s"} • Checked ${escapeHtml(report.checkedAt)})</div>
      ${rows}
      ${unverifiedRow}
      <div class="kv" style="background:#fffbeb;"><div class="kv-v" style="font-size:9.5pt;color:#78350f;"><strong>Note:</strong> Not complete or medical advice. Confirm with your pharmacist or doctor. A missing flag doesn't mean the drugs are safe together.</div></div>
    </div>
  `
}

function appendInteractionSectionPdf(
  doc: jsPDF,
  marginX: number,
  contentWidth: number,
  report?: InteractionCheckResult | null,
  title = "Interaction & Red-Flag Check"
) {
  if (!report?.hasRun) return
  const lastY = (doc as any).lastAutoTable?.finalY
  const startY = typeof lastY === "number" && lastY < 660 ? lastY + 18 : 44
  if (typeof lastY !== "number" || lastY >= 660) {
    doc.addPage()
  }
  const body =
    report.flags.length === 0
      ? [["No interaction data found. Ask your pharmacist or doctor.", "—", "—"]]
      : report.flags.map((f) => [
          `${f.medA}${f.medAIsPreview ? " (Preview)" : ""} + ${f.medB}${f.medBIsPreview ? " (Preview)" : ""}\n[${f.section}]`,
          f.excerpt,
          `${f.source}\n(${f.sourceDrug})\nRetrieved ${f.retrievedDate}`,
        ])
  autoTable(doc, {
    startY,
    margin: { left: marginX, right: marginX, bottom: 44 },
    head: [[`${title} (${report.flags.length})`, "Official Label Excerpt", "Source & Date"]],
    body,
    foot: [["Not complete or medical advice. Confirm with your pharmacist or doctor. A missing flag doesn't mean the drugs are safe together.", "", ""]],
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 4.5, textColor: [17, 24, 39], lineColor: [252, 165, 165], lineWidth: 0.5 },
    headStyles: { fillColor: [153, 27, 27], textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: [254, 243, 199], textColor: [120, 53, 15], fontStyle: "italic", fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.27, fontStyle: "bold" },
      1: { cellWidth: contentWidth * 0.48 },
      2: { cellWidth: contentWidth * 0.25 },
    },
  })
}

function buildQuickRefCells(item: NormalizedMedicationData) {
  const formRow = item.overviewRows.find((r) => r.key === "form")?.value || item.form
  const routeRow = item.overviewRows.find((r) => r.key === "route")?.value || ""
  const whereRow = item.overviewRows.find((r) => r.key === "whereApplied")?.value || ""
  const amountRow = item.overviewRows.find((r) => r.key === "amountPerUse")?.value || ""

  const medParts = [
    item.name,
    item.genericName ? `Generic: ${item.genericName}` : "",
    [formRow, item.dosage, routeRow].filter(Boolean).join(" • "),
    whereRow ? `Where applied: ${whereRow}` : "",
  ].filter(Boolean)

  const dirParts = [
    [amountRow, item.frequency].filter(Boolean).join(" "),
    item.rxInstructions ? `RX: ${item.rxInstructions}` : "",
    item.purpose ? `For: ${item.purpose}` : "",
  ].filter(Boolean)

  const docParts = [item.doctorName, item.doctorPhone].filter(Boolean)
  const pharmParts = [item.pharmacyName, item.pharmacyPhone, item.pharmacyAddress].filter(Boolean)

  const rxParts = [
    item.rxNumber ? `Rx #: ${item.rxNumber}` : "",
    item.refillsRemaining ? `Refills: ${item.refillsRemaining}` : "",
    item.lastFilledDate ? `Last filled: ${item.lastFilledDate}` : "",
    item.totalQuantityRaw ? `Qty: ${item.totalQuantityRaw}` : item.quantityRaw ? `Qty: ${item.quantityRaw}` : "",
    item.startDateFormatted ? `Started: ${item.startDateFormatted}` : "",
  ].filter(Boolean)

  return {
    medication: medParts.join("\n"),
    directions: dirParts.join("\n"),
    prescriber: docParts.join("\n"),
    pharmacy: pharmParts.join("\n"),
    rxDetails: rxParts.join("\n"),
  }
}

/**
 * Generates plain-text output suitable for pasting into a pharmacy / patient portal message.
 */
export function buildMedicationPlainText(
  items: NormalizedMedicationData[],
  options: MedicationExportOptions
): string {
  const todayStr = format(new Date(), "MMM d, yyyy")
  const lines: string[] = []

  lines.push(
    options.formatType === "quick"
      ? "MEDICATION QUICK REFERENCE (REFILL / PROVIDER LIST)"
      : "COMPLETE MEDICATION DETAILS"
  )
  if (options.patientName.trim()) {
    lines.push(`Patient: ${options.patientName.trim()}`)
  }
  lines.push(`Prepared: ${todayStr} (${items.length} medication${items.length === 1 ? "" : "s"})`)
  lines.push("------------------------------------------------------------")

  const groups = groupAndSortMedications(items, options.groupByCategory)

  if (options.formatType === "quick") {
    for (const grp of groups) {
      if (grp.category) {
        lines.push(`\n[${grp.category.toUpperCase()}]`)
      }
      for (const m of grp.items) {
        const routeVal = m.overviewRows.find((r) => r.key === "route")?.value || ""
        const whereVal = m.overviewRows.find((r) => r.key === "whereApplied")?.value || ""
        const amountVal = m.overviewRows.find((r) => r.key === "amountPerUse")?.value || ""
        const header = [
          m.name,
          m.genericName ? `(${m.genericName})` : "",
          m.dosage ? `- ${m.dosage}` : "",
          m.form ? `[${m.form}]` : "",
        ]
          .filter(Boolean)
          .join(" ")
        lines.push(`• ${header}`)
        if (routeVal || whereVal) {
          lines.push(`  Route / Where: ${[routeVal, whereVal ? `Where applied: ${whereVal}` : ""].filter(Boolean).join(" — ")}`)
        }
        if (amountVal || m.frequency || m.rxInstructions) {
          lines.push(`  Directions: ${[[amountVal, m.frequency].filter(Boolean).join(" "), m.rxInstructions].filter(Boolean).join(" — ")}`)
        }
        if (m.purpose) lines.push(`  Purpose: ${m.purpose}`)
        if (m.doctorName || m.doctorPhone) {
          lines.push(`  Prescriber: ${[m.doctorName, m.doctorPhone].filter(Boolean).join(" | ")}`)
        }
        if (m.pharmacyName || m.pharmacyPhone || m.pharmacyAddress) {
          lines.push(`  Pharmacy: ${[m.pharmacyName, m.pharmacyPhone, m.pharmacyAddress].filter(Boolean).join(" | ")}`)
        }
        const rxMeta = [
          m.rxNumber ? `Rx #${m.rxNumber}` : "",
          m.refillsRemaining ? `Refills: ${m.refillsRemaining}` : "",
          m.lastFilledDate ? `Last filled: ${m.lastFilledDate}` : "",
          m.totalQuantityRaw ? `Qty: ${m.totalQuantityRaw}` : m.quantityRaw ? `Qty: ${m.quantityRaw}` : "",
          m.startDateFormatted ? `Start: ${m.startDateFormatted}` : "",
        ].filter(Boolean)
        if (rxMeta.length > 0) lines.push(`  Rx Info: ${rxMeta.join(" | ")}`)
      }
    }
    if (options.possibleInteractionsSummary && options.possibleInteractionsSummary.length > 0) {
      lines.push(`\nPossible interactions to review: ${options.possibleInteractionsSummary.join(" | ")}`)
    }
    lines.push("\n------------------------------------------------------------")
    lines.push(`Prepared ${todayStr} • Verify with your pharmacist or doctor`)
    return lines.join("\n")
  }

  // Full Details plain text
  for (const grp of groups) {
    if (grp.category) lines.push(`\n=== CATEGORY: ${grp.category.toUpperCase()} ===`)
    for (const m of grp.items) {
      lines.push(`\n${m.name.toUpperCase()}${m.dosage ? ` (${m.dosage})` : ""}${m.frequency ? ` — ${m.frequency}` : ""}`)
      const writeSection = (title: string, rows: LabelValueField[]) => {
        if (rows.length === 0) return
        lines.push(`  ${title}:`)
        for (const r of rows) lines.push(`    - ${r.label}: ${r.value}`)
      }
      writeSection("Medication Overview", m.overviewRows)
      writeSection("Schedule & Dosing", m.scheduleRows)
      if (m.doseScheduleRows.length > 0) {
        lines.push("    - Periodic Dose Schedule:")
        for (const dr of m.doseScheduleRows) {
          lines.push(`        ${dr.dayLabel}${dr.dateLabel ? ` (${dr.dateLabel})` : ""}: ${dr.quantityLabel}`)
        }
      }
      writeSection("Prescriber & Pharmacy", m.prescriberPharmacyRows)
      if (m.isTracked) writeSection("Inventory & Refills", m.inventoryRows)
      writeSection("Safety & Instructions", m.safetyRows(options.includePrivateNotes))
      if (options.includeAdherence && (m.takenCount > 0 || m.skippedCount > 0)) {
        lines.push(`  Adherence: Taken ${m.takenCount}x, Skipped ${m.skippedCount}x`)
        for (const entry of m.adherenceEntries.slice(0, 20)) {
          lines.push(`    - ${formatAdherenceEntryLine(entry, options.includeDoseNotes)}`)
        }
      }
      if (options.includeMedInfo && m.medInfoText) {
        lines.push(`  Medication Info:\n    ${m.medInfoText.replace(/\n/g, "\n    ")}`)
      }
    }
  }
  const visibleDayNotes = getVisibleExportDayNotes(options)
  if (visibleDayNotes.length > 0) {
    lines.push("\n=== MEDICATION DAY NOTES ===")
    for (const dn of visibleDayNotes) {
      lines.push(`• ${formatMedDateOnly(dn.note_date)}${dn.title ? ` — ${dn.title}` : ""}${dn.private ? " [Private]" : ""}`)
      if (dn.text) lines.push(`  ${dn.text}`)
    }
  }
  if (options.possibleInteractionsSummary && options.possibleInteractionsSummary.length > 0) {
    lines.push(`\nPossible interactions to review: ${options.possibleInteractionsSummary.join(" | ")}`)
  }
  appendInteractionLinesPlainText(lines, options.interactionReport)
  appendInteractionLinesPlainText(lines, options.customInteractionReport, "SPECIFIC DRUG CHECK")
  lines.push("\n------------------------------------------------------------")
  lines.push(`Generated ${todayStr} by Secure Life Hub - Verify with your pharmacist or doctor`)
  return lines.join("\n")
}

/**
 * Generates and downloads a Letter-size, high-contrast PDF (Quick Reference or Full Details).
 */
export function downloadMedicationPDF(
  items: NormalizedMedicationData[],
  options: MedicationExportOptions
) {
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" })
  const pageWidth = doc.internal.pageSize.getWidth() // 612pt
  const pageHeight = doc.internal.pageSize.getHeight() // 792pt
  const marginX = 36
  const contentWidth = pageWidth - marginX * 2
  const bottomLimit = pageHeight - 48
  const todayStr = format(new Date(), "MMM d, yyyy")

  const groups = groupAndSortMedications(items, options.groupByCategory)

  if (options.formatType === "quick") {
    // Header
    doc.setFont("helvetica", "bold")
    doc.setFontSize(16)
    doc.setTextColor(17, 24, 39)
    doc.text("Medication Quick Reference", marginX, 42)

    doc.setFont("helvetica", "normal")
    doc.setFontSize(10.5)
    doc.setTextColor(55, 65, 81)
    const subParts = [
      options.patientName.trim() ? `Patient: ${options.patientName.trim()}` : "",
      `Prepared: ${todayStr}`,
      `Total Medications: ${items.length}`,
    ].filter(Boolean)
    doc.text(subParts.join("   •   "), marginX, 58)

    doc.setDrawColor(180, 185, 195)
    doc.setLineWidth(1)
    doc.line(marginX, 66, pageWidth - marginX, 66)

    // Determine which optional columns actually have data so empty columns don't waste space
    const allCells = items.map(buildQuickRefCells)
    const hasDirections = allCells.some((c) => Boolean(c.directions))
    const hasPrescriber = allCells.some((c) => Boolean(c.prescriber))
    const hasPharmacy = allCells.some((c) => Boolean(c.pharmacy))
    const hasRxDetails = allCells.some((c) => Boolean(c.rxDetails))

    const columns: Array<{ key: keyof ReturnType<typeof buildQuickRefCells>; header: string }> = [
      { key: "medication", header: "Medication & Strength" },
    ]
    if (hasDirections) columns.push({ key: "directions", header: "Directions & Purpose" })
    if (hasPrescriber) columns.push({ key: "prescriber", header: "Prescriber" })
    if (hasPharmacy) columns.push({ key: "pharmacy", header: "Pharmacy" })
    if (hasRxDetails) columns.push({ key: "rxDetails", header: "Rx / Refill Info" })

    const bodyRows: any[] = []
    for (const grp of groups) {
      if (grp.category) {
        bodyRows.push([
          {
            content: `${grp.category} (${grp.items.length})`,
            colSpan: columns.length,
            styles: {
              fillColor: [238, 242, 255],
              textColor: [30, 41, 59],
              fontStyle: "bold",
              fontSize: 10.5,
              cellPadding: { top: 5, bottom: 5, left: 6, right: 6 },
            },
          },
        ])
      }
      for (const item of grp.items) {
        const c = buildQuickRefCells(item)
        bodyRows.push(columns.map((col) => c[col.key] || "—"))
      }
    }

    autoTable(doc, {
      startY: 76,
      margin: { left: marginX, right: marginX, bottom: 48 },
      head: [columns.map((c) => c.header)],
      body: bodyRows,
      rowPageBreak: "avoid",
      styles: {
        font: "helvetica",
        fontSize: items.length > 10 ? 9.5 : 10.5,
        textColor: [17, 24, 39],
        cellPadding: 5,
        lineColor: [209, 213, 219],
        lineWidth: 0.5,
        overflow: "linebreak",
        valign: "top",
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 10.5,
      },
      alternateRowStyles: {
        fillColor: [249, 250, 251],
      },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: columns.length >= 4 ? 130 : "auto" },
      },
    })

    appendInteractionSectionPdf(doc, marginX, contentWidth, options.interactionReport)
    appendInteractionSectionPdf(doc, marginX, contentWidth, options.customInteractionReport, "Specific drug check")

    if (options.possibleInteractionsSummary && options.possibleInteractionsSummary.length > 0) {
      const lastY = (doc as any).lastAutoTable?.finalY || 720
      let sumY = lastY + 14
      if (sumY > pageHeight - 60) {
        doc.addPage()
        sumY = 44
      }
      doc.setFont("helvetica", "bold")
      doc.setFontSize(9.5)
      doc.setTextColor(146, 64, 14)
      const wrapped = doc.splitTextToSize(
        `Possible interactions to review: ${options.possibleInteractionsSummary.join(" • ")}`,
        contentWidth
      ) as string[]
      doc.text(wrapped, marginX, sumY)
    }

    // Footers & page numbers
    const pageCount = (doc as any).internal.getNumberOfPages()
    for (let p = 1; p <= pageCount; p++) {
      doc.setPage(p)
      doc.setDrawColor(209, 213, 219)
      doc.line(marginX, pageHeight - 34, pageWidth - marginX, pageHeight - 34)
      doc.setFont("helvetica", "normal")
      doc.setFontSize(9)
      doc.setTextColor(75, 85, 99)
      doc.text(`Prepared ${todayStr} • Verify with your pharmacist or doctor`, marginX, pageHeight - 20)
      doc.text(`Page ${p} of ${pageCount}`, pageWidth - marginX, pageHeight - 20, { align: "right" })
    }

    const fileSuffix = items.length === 1 ? items[0].name.replace(/[^a-z0-9]+/gi, "_") : "Quick_Reference"
    doc.save(`Medications_${fileSuffix}_${format(new Date(), "yyyy-MM-dd")}.pdf`)
    return
  }

  // =========================================================================
  // FULL DETAILS PDF: Optional 1-page summary table (if >1 med), then 1 sheet per drug
  // =========================================================================
  const orderedMeds = groups.flatMap((g) => g.items)

  if (orderedMeds.length > 1) {
    doc.setFont("helvetica", "bold")
    doc.setFontSize(17)
    doc.setTextColor(17, 24, 39)
    doc.text("Complete Medication Summary", marginX, 42)

    doc.setFont("helvetica", "normal")
    doc.setFontSize(11)
    doc.setTextColor(55, 65, 81)
    const hdrParts = [
      options.patientName.trim() ? `Patient: ${options.patientName.trim()}` : "",
      `Date: ${todayStr}`,
      `Medications: ${orderedMeds.length}`,
    ].filter(Boolean)
    doc.text(hdrParts.join("   •   "), marginX, 58)

    const summaryBody: any[] = []
    for (const grp of groups) {
      if (grp.category) {
        summaryBody.push([
          {
            content: `${grp.category} (${grp.items.length})`,
            colSpan: 5,
            styles: {
              fillColor: [238, 242, 255],
              textColor: [30, 41, 59],
              fontStyle: "bold",
              fontSize: 10.5,
            },
          },
        ])
      }
      for (const m of grp.items) {
        summaryBody.push([
          m.name + (m.genericName ? `\n(${m.genericName})` : ""),
          [m.dosage, m.form].filter(Boolean).join(" • ") || "—",
          m.frequency || "—",
          m.purpose || "—",
          m.doctorName || "—",
        ])
      }
    }

    autoTable(doc, {
      startY: 70,
      margin: { left: marginX, right: marginX, bottom: 48 },
      head: [["Medication", "Dose / Form", "Frequency", "Purpose", "Prescriber"]],
      body: summaryBody,
      rowPageBreak: "avoid",
      styles: {
        font: "helvetica",
        fontSize: 10.5,
        textColor: [17, 24, 39],
        cellPadding: 6,
        lineColor: [209, 213, 219],
        lineWidth: 0.5,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [249, 250, 251] },
    })
  }

  // Render one dedicated sheet per medication
  orderedMeds.forEach((med, medIdx) => {
    if (medIdx > 0 || orderedMeds.length > 1) {
      doc.addPage()
    }

    let y = 36

    // Header Band
    doc.setFillColor(243, 244, 246)
    doc.setDrawColor(209, 213, 219)
    doc.roundedRect(marginX, y, contentWidth, 58, 6, 6, "FD")

    // Pill visual circle swatch
    doc.setDrawColor(75, 85, 99)
    doc.setFillColor(med.pillColor || "#FFFFFF")
    doc.circle(marginX + 20, y + 29, 9, "FD")

    doc.setFont("helvetica", "bold")
    doc.setFontSize(15)
    doc.setTextColor(17, 24, 39)
    doc.text(med.name, marginX + 38, y + 23)

    // Category badge at top right of header band
    if (med.category) {
      const badgeText = med.category
      doc.setFont("helvetica", "bold")
      doc.setFontSize(9.5)
      const bw = doc.getTextWidth(badgeText) + 14
      doc.setFillColor(224, 231, 255)
      doc.setDrawColor(165, 180, 252)
      doc.roundedRect(pageWidth - marginX - bw - 12, y + 10, bw, 18, 4, 4, "FD")
      doc.setTextColor(49, 46, 129)
      doc.text(badgeText, pageWidth - marginX - bw - 5, y + 22)
    }

    doc.setFont("helvetica", "normal")
    doc.setFontSize(11)
    doc.setTextColor(55, 65, 81)
    const subLine = [
      med.dosage,
      med.form,
      med.frequency,
      options.patientName.trim() ? `Patient: ${options.patientName.trim()}` : "",
    ]
      .filter(Boolean)
      .join("   •   ")
    doc.text(subLine, marginX + 38, y + 42)

    y += 74

    const renderKeyValueSection = (title: string, rows: LabelValueField[]) => {
      if (rows.length === 0) return

      const labelColW = 150
      const valColW = contentWidth - labelColW - 16
      const measured = rows.map((r) => {
        doc.setFont("helvetica", "normal")
        doc.setFontSize(11)
        const wrapped = doc.splitTextToSize(r.value, valColW) as string[]
        const rowH = Math.max(18, wrapped.length * 14 + 6)
        return { label: r.label, wrapped, rowH }
      })

      const totalBlockH = 26 + measured.reduce((sum, m) => sum + m.rowH, 0) + 10
      // Do not split a section across pages if the whole section fits on one page
      if (y + totalBlockH > bottomLimit && totalBlockH <= bottomLimit - 40) {
        doc.addPage()
        y = 40
      } else if (y + 48 > bottomLimit) {
        doc.addPage()
        y = 40
      }

      // Section Heading
      doc.setFillColor(248, 250, 252)
      doc.setDrawColor(203, 213, 225)
      doc.rect(marginX, y, contentWidth, 22, "FD")
      doc.setFont("helvetica", "bold")
      doc.setFontSize(11)
      doc.setTextColor(15, 23, 42)
      doc.text(title.toUpperCase(), marginX + 8, y + 15)
      y += 26

      for (const item of measured) {
        if (y + item.rowH > bottomLimit) {
          doc.addPage()
          y = 40
        }
        doc.setFont("helvetica", "bold")
        doc.setFontSize(10.5)
        doc.setTextColor(71, 85, 105)
        doc.text(item.label, marginX + 6, y + 12)

        doc.setFont("helvetica", "normal")
        doc.setFontSize(11)
        doc.setTextColor(17, 24, 39)

        // Wrap very long text cleanly across pages if needed
        let lineY = y + 12
        for (const line of item.wrapped) {
          if (lineY > bottomLimit) {
            doc.addPage()
            lineY = 48
          }
          doc.text(line, marginX + labelColW + 10, lineY)
          lineY += 14
        }

        y = Math.max(y + item.rowH, lineY - 8)
        doc.setDrawColor(229, 231, 235)
        doc.line(marginX, y, pageWidth - marginX, y)
      }

      y += 12
    }

    renderKeyValueSection("Medication Overview", med.overviewRows)
    renderKeyValueSection("Schedule & Dosing", med.scheduleRows)

    if (med.doseScheduleRows.length > 0) {
      if (y + 80 > bottomLimit) {
        doc.addPage()
        y = 40
      }
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX, bottom: 48 },
        head: [["Periodic Schedule Day", "Date", "Scheduled Dose"]],
        body: med.doseScheduleRows.map((dr) => [dr.dayLabel, dr.dateLabel || "—", dr.quantityLabel]),
        rowPageBreak: "avoid",
        styles: { fontSize: 10.5, textColor: [17, 24, 39], cellPadding: 5 },
        headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: "bold" },
      })
      y = (doc as any).lastAutoTable.finalY + 14
    }

    renderKeyValueSection("Prescriber & Pharmacy", med.prescriberPharmacyRows)
    if (med.isTracked) {
      renderKeyValueSection("Inventory & Refills", med.inventoryRows)
    }
    renderKeyValueSection("Safety & Instructions", med.safetyRows(options.includePrivateNotes))

    if (options.includeAdherence && (med.takenCount > 0 || med.skippedCount > 0)) {
      const adhRows: LabelValueField[] = [
        {
          key: "summary",
          label: "Adherence Summary",
          value: `Taken ${med.takenCount}x   •   Skipped ${med.skippedCount}x`,
        },
      ]
      if (med.adherenceEntries.length > 0) {
        adhRows.push({
          key: "recent",
          label: "Logged Doses",
          value: med.adherenceEntries
            .slice(0, 25)
            .map((e) => formatAdherenceEntryLine(e, options.includeDoseNotes))
            .join("\n"),
        })
      }
      renderKeyValueSection("Adherence Log", adhRows)
    }

    if (options.includeMedInfo && med.medInfoText) {
      renderKeyValueSection("Medication Reference Info", [
        { key: "medInfo", label: "Reference Details", value: med.medInfoText },
      ])
    }
  })

  const visibleFullDayNotes = getVisibleExportDayNotes(options)
  if (visibleFullDayNotes.length > 0) {
    doc.addPage()
    autoTable(doc, {
      startY: 44,
      margin: { left: marginX, right: marginX, bottom: 48 },
      head: [["Date", "Title", "Day Note"]],
      body: visibleFullDayNotes.map((dn) => [
        formatMedDateOnly(dn.note_date),
        `${dn.title || "—"}${dn.private ? " [Private]" : ""}`,
        dn.text || "—",
      ]),
      styles: { fontSize: 10, cellPadding: 5, textColor: [17, 24, 39], lineColor: [209, 213, 219], lineWidth: 0.5 },
      headStyles: { fillColor: [146, 64, 14], textColor: [255, 255, 255], fontStyle: "bold" },
    })
  }

  if (options.possibleInteractionsSummary && options.possibleInteractionsSummary.length > 0) {
    const lastY = (doc as any).lastAutoTable?.finalY
    let sumY = typeof lastY === "number" && lastY < pageHeight - 70 ? lastY + 18 : 44
    if (typeof lastY !== "number" || lastY >= pageHeight - 70) {
      doc.addPage()
    }
    doc.setFont("helvetica", "bold")
    doc.setFontSize(10)
    doc.setTextColor(146, 64, 14)
    const wrapped = doc.splitTextToSize(
      `Possible interactions to review: ${options.possibleInteractionsSummary.join(" • ")}`,
      contentWidth
    ) as string[]
    doc.text(wrapped, marginX, sumY)
  }

  appendInteractionSectionPdf(doc, marginX, contentWidth, options.interactionReport)
  appendInteractionSectionPdf(doc, marginX, contentWidth, options.customInteractionReport, "Specific drug check")

  // Footer on every page
  const totalPages = (doc as any).internal.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p)
    doc.setDrawColor(209, 213, 219)
    doc.line(marginX, pageHeight - 34, pageWidth - marginX, pageHeight - 34)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(9)
    doc.setTextColor(75, 85, 99)
    doc.text(
      `Generated ${todayStr} by Secure Life Hub - Verify with your pharmacist or doctor`,
      marginX,
      pageHeight - 20
    )
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 20, { align: "right" })
  }

  const fileSuffix = orderedMeds.length === 1 ? orderedMeds[0].name.replace(/[^a-z0-9]+/gi, "_") : "Full_Details"
  doc.save(`Medications_${fileSuffix}_${format(new Date(), "yyyy-MM-dd")}.pdf`)
}

function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "<br/>")
}

/**
 * Opens a clean Letter-formatted high-contrast print window (Quick Reference or Full Details).
 */
export function printMedicationReport(
  items: NormalizedMedicationData[],
  options: MedicationExportOptions
) {
  const printWin = window.open("", "_blank")
  if (!printWin) return

  const todayStr = format(new Date(), "MMM d, yyyy")
  const groups = groupAndSortMedications(items, options.groupByCategory)

  const commonCss = `
    @page { size: letter portrait; margin: 0.5in; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.45;
      color: #111827;
      background: #ffffff;
      margin: 0;
      padding: 0;
    }
    h1 { font-size: 18pt; margin: 0 0 4px 0; color: #0f172a; }
    .sub { font-size: 10pt; color: #374151; margin-bottom: 14px; padding-bottom: 8px; border-bottom: 2px solid #1e293b; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 10.5pt; }
    th { background: #1e293b; color: #ffffff; text-align: left; padding: 7px 8px; font-weight: 700; border: 1px solid #1e293b; }
    td { padding: 6px 8px; border: 1px solid #cbd5e1; vertical-align: top; color: #111827; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    .cat-row td { background: #eef2ff; color: #1e293b; font-weight: 700; font-size: 10.5pt; }
    .drug-sheet { page-break-before: always; break-before: page; }
    .drug-sheet.first-sheet { page-break-before: auto; break-before: auto; }
    .band { background: #f3f4f6; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; page-break-inside: avoid; break-inside: avoid; }
    .band-title { font-size: 15pt; font-weight: 800; color: #0f172a; margin: 0; }
    .band-sub { font-size: 10.5pt; color: #374151; margin-top: 3px; }
    .badge { background: #e0e7ff; border: 1px solid #a5b4fc; color: #312e81; padding: 3px 9px; border-radius: 6px; font-size: 9.5pt; font-weight: 700; white-space: nowrap; }
    .sec { margin-bottom: 12px; page-break-inside: avoid; break-inside: avoid; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; }
    .sec-h { background: #f8fafc; padding: 6px 10px; font-weight: 700; font-size: 10.5pt; text-transform: uppercase; color: #0f172a; border-bottom: 1px solid #cbd5e1; }
    .kv { display: flex; border-bottom: 1px solid #e5e7eb; padding: 5px 10px; gap: 12px; }
    .kv:last-child { border-bottom: none; }
    .kv-l { width: 170px; flex-shrink: 0; font-weight: 700; color: #334155; font-size: 10pt; }
    .kv-v { flex: 1; color: #111827; font-size: 11pt; word-break: break-word; }
    .footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 9pt; color: #4b5563; display: flex; justify-content: space-between; }
  `

  let bodyHtml = ""

  if (options.formatType === "quick") {
    const allCells = items.map(buildQuickRefCells)
    const cols: Array<{ key: keyof ReturnType<typeof buildQuickRefCells>; header: string }> = [
      { key: "medication", header: "Medication & Strength" },
    ]
    if (allCells.some((c) => Boolean(c.directions))) cols.push({ key: "directions", header: "Directions & Purpose" })
    if (allCells.some((c) => Boolean(c.prescriber))) cols.push({ key: "prescriber", header: "Prescriber" })
    if (allCells.some((c) => Boolean(c.pharmacy))) cols.push({ key: "pharmacy", header: "Pharmacy" })
    if (allCells.some((c) => Boolean(c.rxDetails))) cols.push({ key: "rxDetails", header: "Rx / Refill Info" })

    const rowsHtml = groups
      .map((grp) => {
        const catTr = grp.category
          ? `<tr class="cat-row"><td colspan="${cols.length}">${escapeHtml(grp.category)} (${grp.items.length})</td></tr>`
          : ""
        const itemTrs = grp.items
          .map((item) => {
            const c = buildQuickRefCells(item)
            return `<tr>${cols
              .map((col, idx) => `<td style="${idx === 0 ? "font-weight:600;" : ""}">${escapeHtml(c[col.key] || "—")}</td>`)
              .join("")}</tr>`
          })
          .join("")
        return catTr + itemTrs
      })
      .join("")

    bodyHtml = `
      <h1>Medication Quick Reference</h1>
      <div class="sub">
        ${options.patientName.trim() ? `<strong>Patient:</strong> ${escapeHtml(options.patientName.trim())} &nbsp;&bull;&nbsp; ` : ""}
        <strong>Prepared:</strong> ${escapeHtml(todayStr)} &nbsp;&bull;&nbsp; <strong>Total Medications:</strong> ${items.length}
      </div>
      <table>
        <thead><tr>${cols.map((c) => `<th>${escapeHtml(c.header)}</th>`).join("")}</tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${options.possibleInteractionsSummary && options.possibleInteractionsSummary.length > 0 ? `<div class="sec" style="border-color:#fbbf24;margin-top:10px;"><div class="kv" style="background:#fffbeb;"><div class="kv-v" style="font-size:10pt;color:#92400e;"><strong>Possible interactions to review:</strong> ${escapeHtml(options.possibleInteractionsSummary.join(" • "))}</div></div></div>` : ""}
      ${buildInteractionHtmlSection(options.interactionReport)}
      ${buildInteractionHtmlSection(options.customInteractionReport, "Specific drug check")}
      <div class="footer">
        <span>Prepared ${escapeHtml(todayStr)}</span>
        <span>Verify with your pharmacist or doctor</span>
      </div>
    `
  } else {
    const orderedMeds = groups.flatMap((g) => g.items)
    let summaryHtml = ""
    if (orderedMeds.length > 1) {
      const sumRows = groups
        .map((grp) => {
          const catTr = grp.category
            ? `<tr class="cat-row"><td colspan="5">${escapeHtml(grp.category)} (${grp.items.length})</td></tr>`
            : ""
          const trs = grp.items
            .map(
              (m) => `<tr>
                <td><strong>${escapeHtml(m.name)}</strong>${m.genericName ? `<br/><span style="font-size:9.5pt;color:#4b5563;">(${escapeHtml(m.genericName)})</span>` : ""}</td>
                <td>${escapeHtml([m.dosage, m.form].filter(Boolean).join(" • ") || "—")}</td>
                <td>${escapeHtml(m.frequency || "—")}</td>
                <td>${escapeHtml(m.purpose || "—")}</td>
                <td>${escapeHtml(m.doctorName || "—")}</td>
              </tr>`
            )
            .join("")
          return catTr + trs
        })
        .join("")

      summaryHtml = `
        <div class="first-sheet">
          <h1>Complete Medication Summary</h1>
          <div class="sub">
            ${options.patientName.trim() ? `<strong>Patient:</strong> ${escapeHtml(options.patientName.trim())} &nbsp;&bull;&nbsp; ` : ""}
            <strong>Date:</strong> ${escapeHtml(todayStr)} &nbsp;&bull;&nbsp; <strong>Medications:</strong> ${orderedMeds.length}
          </div>
          <table>
            <thead><tr><th>Medication</th><th>Dose / Form</th><th>Frequency</th><th>Purpose</th><th>Prescriber</th></tr></thead>
            <tbody>${sumRows}</tbody>
          </table>
          <div class="footer">
            <span>Generated ${escapeHtml(todayStr)} by Secure Life Hub</span>
            <span>Verify with your pharmacist or doctor</span>
          </div>
        </div>
      `
    }

    const renderSecHtml = (title: string, rows: LabelValueField[]) => {
      if (rows.length === 0) return ""
      return `
        <div class="sec">
          <div class="sec-h">${escapeHtml(title)}</div>
          ${rows
            .map(
              (r) => `<div class="kv"><div class="kv-l">${escapeHtml(r.label)}</div><div class="kv-v">${escapeHtml(r.value)}</div></div>`
            )
            .join("")}
        </div>
      `
    }

    const sheetsHtml = orderedMeds
      .map((m, idx) => {
        const isVeryFirstPage = orderedMeds.length === 1 && idx === 0
        const schedTable =
          m.doseScheduleRows.length > 0
            ? `<div class="sec"><div class="sec-h">Periodic Dose Schedule</div><table><thead><tr><th>Day</th><th>Date</th><th>Dose</th></tr></thead><tbody>${m.doseScheduleRows
                .map(
                  (dr) =>
                    `<tr><td>${escapeHtml(dr.dayLabel)}</td><td>${escapeHtml(dr.dateLabel || "—")}</td><td>${escapeHtml(dr.quantityLabel)}</td></tr>`
                )
                .join("")}</tbody></table></div>`
            : ""

        const adhSec =
          options.includeAdherence && (m.takenCount > 0 || m.skippedCount > 0)
            ? renderSecHtml("Adherence Log", [
                { key: "sum", label: "Summary", value: `Taken ${m.takenCount}x • Skipped ${m.skippedCount}x` },
                ...(m.adherenceEntries.length > 0
                  ? [
                      {
                        key: "logs",
                        label: "Logged Doses",
                        value: m.adherenceEntries
                          .slice(0, 25)
                          .map((e) => formatAdherenceEntryLine(e, options.includeDoseNotes))
                          .join("\n"),
                      },
                    ]
                  : []),
              ])
            : ""

        const medInfoSec =
          options.includeMedInfo && m.medInfoText
            ? renderSecHtml("Medication Reference Info", [{ key: "info", label: "Details", value: m.medInfoText }])
            : ""

        return `
          <div class="${isVeryFirstPage ? "first-sheet" : "drug-sheet"}">
            <div class="band">
              <div>
                <div class="band-title">${escapeHtml(m.name)}</div>
                <div class="band-sub">${escapeHtml(
                  [
                    m.dosage,
                    m.form,
                    m.frequency,
                    options.patientName.trim() ? `Patient: ${options.patientName.trim()}` : "",
                  ]
                    .filter(Boolean)
                    .join(" • ")
                )}</div>
              </div>
              ${m.category ? `<div class="badge">${escapeHtml(m.category)}</div>` : ""}
            </div>
            ${renderSecHtml("Medication Overview", m.overviewRows)}
            ${renderSecHtml("Schedule & Dosing", m.scheduleRows)}
            ${schedTable}
            ${renderSecHtml("Prescriber & Pharmacy", m.prescriberPharmacyRows)}
            ${m.isTracked ? renderSecHtml("Inventory & Refills", m.inventoryRows) : ""}
            ${renderSecHtml("Safety & Instructions", m.safetyRows(options.includePrivateNotes))}
            ${adhSec}
            ${medInfoSec}
            <div class="footer">
              <span>Generated ${escapeHtml(todayStr)} by Secure Life Hub</span>
              <span>Verify with your pharmacist or doctor</span>
            </div>
          </div>
        `
      })
      .join("")

    const visiblePrintDayNotes = getVisibleExportDayNotes(options)
    const dayNotesHtml =
      visiblePrintDayNotes.length > 0
        ? `<div class="sec" style="margin-top:14px;"><div class="sec-h">Medication Day Notes (${visiblePrintDayNotes.length})</div>${visiblePrintDayNotes
            .map(
              (dn) =>
                `<div class="kv"><div class="kv-l">${escapeHtml(formatMedDateOnly(dn.note_date))}${dn.private ? " [Private]" : ""}</div><div class="kv-v">${dn.title ? `<strong>${escapeHtml(dn.title)}</strong><br/>` : ""}${escapeHtml(dn.text || "—")}</div></div>`
            )
            .join("")}</div>`
        : ""
    const reviewSummaryHtml =
      options.possibleInteractionsSummary && options.possibleInteractionsSummary.length > 0
        ? `<div class="sec" style="border-color:#fbbf24;margin-top:12px;"><div class="kv" style="background:#fffbeb;"><div class="kv-v" style="font-size:10pt;color:#92400e;"><strong>Possible interactions to review:</strong> ${escapeHtml(options.possibleInteractionsSummary.join(" • "))}</div></div></div>`
        : ""

    bodyHtml = summaryHtml + reviewSummaryHtml + buildInteractionHtmlSection(options.interactionReport) + buildInteractionHtmlSection(options.customInteractionReport, "Specific drug check") + sheetsHtml + dayNotesHtml
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Medication Report - Secure Life Hub</title>
        <style>${commonCss}</style>
      </head>
      <body>
        ${bodyHtml}
        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `)
  printWin.document.close()
}

export interface TimelineExportDoseRow {
  dateLabel: string
  timeLabel: string
  medication: string
  dosage: string
  status: "Taken" | "Skipped"
  reason?: string
  note?: string
}

export interface TimelineExportOptions {
  periodTitle: string
  doses: TimelineExportDoseRow[]
  dayNotes: MedDayNote[]
  includeDoseNotes: boolean
  includeDayNotes: boolean
  includePrivateNotes: boolean
  possibleInteractionsSummary?: string[]
}

export function downloadMedicationTimelinePDF(opts: TimelineExportOptions) {
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" })
  const marginX = 36
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const contentWidth = pageWidth - marginX * 2
  const todayStr = format(new Date(), "MMM d, yyyy")

  doc.setFont("helvetica", "bold")
  doc.setFontSize(16)
  doc.setTextColor(17, 24, 39)
  doc.text(`Medication Timeline — ${opts.periodTitle}`, marginX, 42)

  doc.setFont("helvetica", "normal")
  doc.setFontSize(10.5)
  doc.setTextColor(55, 65, 81)
  doc.text(`Prepared ${todayStr} • ${opts.doses.length} logged dose(s)`, marginX, 58)

  let nextY = 72
  if (opts.doses.length > 0) {
    autoTable(doc, {
      startY: nextY,
      margin: { left: marginX, right: marginX, bottom: 48 },
      head: opts.includeDoseNotes
        ? [["Date & Time", "Medication", "Status", "Reason / Note"]]
        : [["Date & Time", "Medication", "Status"]],
      body: opts.doses.map((d) => {
        const medCol = d.dosage ? `${d.medication} (${d.dosage})` : d.medication
        const dtCol = `${d.dateLabel}\n${d.timeLabel}`
        if (!opts.includeDoseNotes) return [dtCol, medCol, d.status]
        const extra = [d.reason ? `Reason: ${d.reason}` : "", d.note ? `Note: ${d.note}` : ""].filter(Boolean).join("\n")
        return [dtCol, medCol, d.status, extra || "—"]
      }),
      styles: { fontSize: 9.5, cellPadding: 5, textColor: [17, 24, 39], lineColor: [209, 213, 219], lineWidth: 0.5 },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: "bold" },
    })
    nextY = ((doc as any).lastAutoTable?.finalY || 120) + 16
  } else {
    doc.setFontSize(10.5)
    doc.text("No logged doses in this period.", marginX, nextY + 10)
    nextY += 28
  }

  const visibleNotes = opts.includeDayNotes
    ? opts.dayNotes.filter((n) => !n.private || opts.includePrivateNotes)
    : []
  if (visibleNotes.length > 0) {
    if (nextY > pageHeight - 100) {
      doc.addPage()
      nextY = 44
    }
    autoTable(doc, {
      startY: nextY,
      margin: { left: marginX, right: marginX, bottom: 48 },
      head: [["Date", "Title", "Day Note"]],
      body: visibleNotes.map((n) => [
        formatMedDateOnly(n.note_date),
        `${n.title || "—"}${n.private ? " [Private]" : ""}`,
        n.text || "—",
      ]),
      styles: { fontSize: 9.5, cellPadding: 5, textColor: [17, 24, 39], lineColor: [209, 213, 219], lineWidth: 0.5 },
      headStyles: { fillColor: [146, 64, 14], textColor: [255, 255, 255], fontStyle: "bold" },
    })
    nextY = ((doc as any).lastAutoTable?.finalY || nextY) + 16
  }

  if (opts.possibleInteractionsSummary && opts.possibleInteractionsSummary.length > 0) {
    if (nextY > pageHeight - 60) {
      doc.addPage()
      nextY = 44
    }
    doc.setFont("helvetica", "bold")
    doc.setFontSize(9.5)
    doc.setTextColor(146, 64, 14)
    const wrapped = doc.splitTextToSize(
      `Possible interactions to review: ${opts.possibleInteractionsSummary.join(" • ")}`,
      contentWidth
    ) as string[]
    doc.text(wrapped, marginX, nextY)
  }

  doc.save(`Medication_Timeline_${format(new Date(), "yyyy-MM-dd")}.pdf`)
}

export function printMedicationTimeline(opts: TimelineExportOptions) {
  const win = window.open("", "_blank")
  if (!win) return
  const todayStr = format(new Date(), "MMM d, yyyy")
  const visibleNotes = opts.includeDayNotes
    ? opts.dayNotes.filter((n) => !n.private || opts.includePrivateNotes)
    : []
  const doseRowsHtml = opts.doses
    .map((d) => {
      const extra = opts.includeDoseNotes
        ? `<td>${escapeHtml([d.reason ? `Reason: ${d.reason}` : "", d.note ? `Note: ${d.note}` : ""].filter(Boolean).join(" • ") || "—")}</td>`
        : ""
      return `<tr><td>${escapeHtml(d.dateLabel)} ${escapeHtml(d.timeLabel)}</td><td><strong>${escapeHtml(d.medication)}</strong>${d.dosage ? ` (${escapeHtml(d.dosage)})` : ""}</td><td>${escapeHtml(d.status)}</td>${extra}</tr>`
    })
    .join("")
  const notesHtml =
    visibleNotes.length > 0
      ? `<h2 style="font-size:13pt;margin:16px 0 6px;">Day Notes (${visibleNotes.length})</h2><table><thead><tr><th>Date</th><th>Title</th><th>Note</th></tr></thead><tbody>${visibleNotes
          .map(
            (n) =>
              `<tr><td>${escapeHtml(formatMedDateOnly(n.note_date))}</td><td>${escapeHtml(n.title || "—")}${n.private ? " [Private]" : ""}</td><td>${escapeHtml(n.text || "—")}</td></tr>`
          )
          .join("")}</tbody></table>`
      : ""
  const interHtml =
    opts.possibleInteractionsSummary && opts.possibleInteractionsSummary.length > 0
      ? `<p style="margin-top:12px;padding:8px;border:1px solid #fbbf24;background:#fffbeb;color:#92400e;font-size:10pt;"><strong>Possible interactions to review:</strong> ${escapeHtml(opts.possibleInteractionsSummary.join(" • "))}</p>`
      : ""

  win.document.write(`
    <!DOCTYPE html>
    <html>
      <head><meta charset="utf-8" /><title>Medication Timeline - ${escapeHtml(opts.periodTitle)}</title>
        <style>
          @page { size: letter portrait; margin: 0.5in; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; font-size: 10.5pt; }
          h1 { font-size: 16pt; margin: 0 0 4px; }
          .sub { font-size: 10pt; color: #4b5563; margin-bottom: 12px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
          th { background: #1e293b; color: #fff; text-align: left; padding: 6px 8px; border: 1px solid #1e293b; }
          td { padding: 6px 8px; border: 1px solid #cbd5e1; vertical-align: top; }
        </style>
      </head>
      <body>
        <h1>Medication Timeline — ${escapeHtml(opts.periodTitle)}</h1>
        <div class="sub">Prepared ${escapeHtml(todayStr)} • ${opts.doses.length} logged dose(s)</div>
        ${
          opts.doses.length > 0
            ? `<table><thead><tr><th>Date &amp; Time</th><th>Medication</th><th>Status</th>${opts.includeDoseNotes ? "<th>Reason / Note</th>" : ""}</tr></thead><tbody>${doseRowsHtml}</tbody></table>`
            : `<p>No logged doses in this period.</p>`
        }
        ${notesHtml}
        ${interHtml}
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `)
  win.document.close()
}
