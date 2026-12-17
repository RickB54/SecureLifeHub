import { getMedDayDoseSummary } from "./med-dose-status"

// Pure scheduled-doses-due-today & "Used instead of" linked-med helpers
// (no React/Supabase imports, unit-testable in Node).
// Reads takenLog, skippedLog, and adherenceLogs — shared by Meds page, Pill Box, Health Overview, and Dashboard.

export interface MedsDueTodaySummary {
  dosesDue: number
  medsDue: number
  totalScheduledDosesToday: number
  scheduledMedsToday: number
  hasDetailedData: boolean
}

export interface LinkedAlternativeConflict {
  otherMedId: string
  otherMedName: string
  takenAtIso: string
  takenTimeLabel: string
  message: string
}

function toLocalYmd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function parseYmd(val?: string | null): Date | null {
  if (!val) return null
  const s = String(val).trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const dt = new Date(s)
  return Number.isNaN(dt.getTime()) ? null : new Date(dt.getFullYear(), dt.getMonth(), dt.getDate())
}

function formatTime12h(d: Date): string {
  const hours = d.getHours()
  const mins = String(d.getMinutes()).padStart(2, "0")
  const ampm = hours >= 12 ? "PM" : "AM"
  const h12 = hours % 12 || 12
  return `${h12}:${mins} ${ampm}`
}

function getCalendarDaysDiff(a: Date, b: Date): number {
  const msA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const msB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((msA - msB) / 86400000)
}

function getDayInterval(frequency?: string): number {
  const f = String(frequency || "").toLowerCase().trim()
  if (f.includes("every other day")) return 2
  if (f.includes("weekly") || f.includes("once a week") || f.includes("1x a week")) return 7
  const everyDays = f.match(/every\s+(\d+)\s*day/i)
  if (everyDays) {
    const n = parseInt(everyDays[1], 10)
    if (n > 0) return n
  }
  return 1
}

export function isAsNeededMedMeta(meta?: Record<string, any> | null): boolean {
  if (!meta) return false
  if (meta.asNeeded === true || meta.isAsNeeded === true || meta.prn === true) return true
  const f = String(meta.frequency || "").toLowerCase().trim()
  if (f.includes("as needed") || f === "prn" || f.includes("prn")) return true
  return false
}

export function isInactiveOrOutOfRangeMed(meta: Record<string, any>, todayIso: string): boolean {
  if (meta.archived === true || meta.is_archived === true) return true
  const status = String(meta.status || "active").toLowerCase().trim()
  if (
    status === "ended" ||
    status === "discontinued" ||
    status === "archived" ||
    status === "stopped" ||
    status === "inactive" ||
    status === "replaced" ||
    status === "paused"
  ) {
    return true
  }
  if (meta.active === false || meta.isActive === false) return true

  const endRaw = meta.endDate || meta.end_date || meta.stoppedDate
  if (endRaw) {
    const endDt = parseYmd(String(endRaw))
    if (endDt && toLocalYmd(endDt) < todayIso) return true
  }
  const startRaw = meta.startDate || meta.start_date
  if (startRaw) {
    const startDt = parseYmd(String(startRaw))
    if (startDt && toLocalYmd(startDt) > todayIso) return true
  }
  return false
}

const WEEKDAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]

function appliesOnTodayWeekday(meta: Record<string, any>, today: Date): boolean {
  const rawDays = meta.daysOfWeek || meta.scheduledDays || meta.days
  if (Array.isArray(rawDays) && rawDays.length > 0) {
    const todayIdx = today.getDay()
    const todayShort = WEEKDAY_NAMES[todayIdx]
    const matches = rawDays.some((entry: any) => {
      if (typeof entry === "number") return entry === todayIdx
      const s = String(entry || "").toLowerCase().trim()
      if (!s) return false
      if (s === String(todayIdx)) return true
      return s.startsWith(todayShort)
    })
    if (!matches) return false
  }

  const interval = getDayInterval(meta.frequency)
  if (interval > 1) {
    const anchor = parseYmd(meta.startDate || meta.start_date || meta.created_at)
    if (anchor) {
      const diff = getCalendarDaysDiff(today, anchor)
      if (diff >= 0 && diff % interval !== 0) return false
    }
  }
  return true
}

function getScheduledDosesCountToday(meta: Record<string, any>): number {
  if (Array.isArray(meta.reminders)) {
    const valid = meta.reminders.filter((r: any) => typeof r === "string" && /^\d{1,2}:\d{2}$/.test(r.trim()))
    if (valid.length > 0) return valid.length
  }

  const f = String(meta.frequency || "").toLowerCase().trim()
  if (!f) return 1
  if (f.includes("four") || f.includes("4x") || f.includes("4 times") || f === "qid") return 4
  if (f.includes("three") || f.includes("3x") || f.includes("3 times") || f === "tid") return 3
  if (f.includes("twice") || f.includes("2x") || f.includes("2 times") || f === "bid") return 2
  const everyHours = f.match(/every\s+(\d+(?:\.\d+)?)\s*(?:hr|hour)/i)
  if (everyHours) {
    const hrs = parseFloat(everyHours[1])
    if (hrs > 0 && hrs <= 24) return Math.max(1, Math.round(24 / hrs))
  }
  return 1
}

function extractEntryDate(entry: any): Date | null {
  if (!entry) return null
  const raw = typeof entry === "string" ? entry : (entry.timestamp || entry.takenAt || entry.dateStr || entry.date)
  if (!raw) return null
  const s = String(raw).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return parseYmd(s)
  }
  const dt = new Date(s)
  return Number.isNaN(dt.getTime()) ? null : dt
}

function collectTakenDates(meta: Record<string, any>): Date[] {
  const out: Date[] = []
  const seen = new Set<string>()
  const addFrom = (arr: any[]) => {
    for (const entry of arr) {
      const dt = extractEntryDate(entry)
      if (!dt) continue
      const key = String(dt.getTime())
      if (seen.has(key)) continue
      seen.add(key)
      out.push(dt)
    }
  }
  if (Array.isArray(meta.takenLog)) addFrom(meta.takenLog)
  const adh = Array.isArray(meta.adherenceLogs)
    ? meta.adherenceLogs
    : Array.isArray(meta.doseLogs)
      ? meta.doseLogs
      : []
  if (adh.length > 0) {
    addFrom(adh.filter((e: any) => !e?.status || String(e.status).toLowerCase() === "taken"))
  }
  return out
}

function collectSkippedDates(meta: Record<string, any>): Date[] {
  const out: Date[] = []
  const seen = new Set<string>()
  const addFrom = (arr: any[]) => {
    for (const entry of arr) {
      const dt = extractEntryDate(entry)
      if (!dt) continue
      const key = String(dt.getTime())
      if (seen.has(key)) continue
      seen.add(key)
      out.push(dt)
    }
  }
  if (Array.isArray(meta.skippedLog)) addFrom(meta.skippedLog)
  const adh = Array.isArray(meta.adherenceLogs)
    ? meta.adherenceLogs
    : Array.isArray(meta.doseLogs)
      ? meta.doseLogs
      : []
  if (adh.length > 0) {
    addFrom(adh.filter((e: any) => String(e?.status || "").toLowerCase() === "skipped"))
  }
  return out
}

function countTakenOnDay(meta: Record<string, any>, todayIso: string): number {
  return collectTakenDates(meta).filter((d) => toLocalYmd(d) === todayIso).length
}

function countSkippedOnDay(meta: Record<string, any>, todayIso: string): number {
  return collectSkippedDates(meta).filter((d) => toLocalYmd(d) === todayIso).length
}

export function getMedReplacesId(med: any): string {
  return String(med?.item_metadata?.replacesMedId || "").trim()
}

export function getMedReplacesName(med: any, allMeds: any[] = []): string {
  const id = getMedReplacesId(med)
  if (id) {
    const found = allMeds.find((m) => String(m?.id) === id)
    if (found?.title) return String(found.title)
  }
  return String(med?.item_metadata?.replacesMedName || "").trim()
}

/**
 * Finds all linked as-needed alternatives that have `replacesMedId === scheduledMed.id`.
 */
export function getLinkedAlternativesForMed(scheduledMed: any, allMeds: any[]): any[] {
  if (!scheduledMed?.id) return []
  const sid = String(scheduledMed.id)
  return (allMeds || []).filter((m) => {
    if (!m?.id || String(m.id) === sid) return false
    const repId = getMedReplacesId(m)
    return repId === sid
  })
}

/**
 * Checks if taking `targetMed` conflicts with its linked pair (taken within the last 12 hours or same day).
 * Checks both directions: PRN -> replaced med, and scheduled med -> linked PRN alternatives.
 */
export function findLinkedAlternativeConflict(
  targetMed: any,
  allMeds: any[],
  now: Date = new Date()
): LinkedAlternativeConflict | null {
  if (!targetMed?.id) return null
  const todayIso = toLocalYmd(now)
  const twelveHoursMs = 12 * 60 * 60 * 1000
  const nowMs = now.getTime()

  const counterparts: any[] = []
  const replacesId = getMedReplacesId(targetMed)
  if (replacesId) {
    const replaced = (allMeds || []).find((m) => String(m?.id) === replacesId)
    if (replaced) counterparts.push(replaced)
  }
  for (const alt of getLinkedAlternativesForMed(targetMed, allMeds)) {
    if (!counterparts.some((c) => String(c.id) === String(alt.id))) {
      counterparts.push(alt)
    }
  }

  for (const other of counterparts) {
    const meta = other?.item_metadata
    if (!meta || typeof meta !== "object") continue
    const takenDates = collectTakenDates(meta).sort((a, b) => b.getTime() - a.getTime())
    for (const dt of takenDates) {
      const within12h = Math.abs(nowMs - dt.getTime()) <= twelveHoursMs
      const sameDay = toLocalYmd(dt) === todayIso
      if (within12h || sameDay) {
        const otherName = String(other.title || "the linked medication").trim()
        const timeLabel = formatTime12h(dt)
        return {
          otherMedId: String(other.id),
          otherMedName: otherName,
          takenAtIso: dt.toISOString(),
          takenTimeLabel: timeLabel,
          message: `You already took ${otherName} at ${timeLabel}. These are marked as used instead of each other. Check with your doctor or pharmacist before taking both.`,
        }
      }
    }
  }
  return null
}

/**
 * Detects if a Pill Box slot contains both a scheduled med and its linked "Used instead of" alternative.
 */
export function findPillBoxSlotLinkedPairs(
  slotMedIds: string[],
  allMeds: any[]
): Array<{ medA: string; medB: string; message: string }> {
  const idSet = new Set(slotMedIds.map(String))
  const warnings: Array<{ medA: string; medB: string; message: string }> = []
  const seen = new Set<string>()
  for (const med of allMeds || []) {
    if (!med?.id || !idSet.has(String(med.id))) continue
    const repId = getMedReplacesId(med)
    if (repId && idSet.has(repId)) {
      const key = [String(med.id), repId].sort().join("::")
      if (seen.has(key)) continue
      seen.add(key)
      const replaced = allMeds.find((m) => String(m?.id) === repId)
      const nameA = String(med.title || "Medication")
      const nameB = String(replaced?.title || med.item_metadata?.replacesMedName || "Medication")
      warnings.push({
        medA: nameA,
        medB: nameB,
        message: `${nameA} and ${nameB} are marked as used instead of each other. Check with your doctor or pharmacist before taking both.`,
      })
    }
  }
  return warnings
}

/**
 * Counts only scheduled doses still due today across active medications.
 * - Unlinked as-needed (PRN) meds are never counted as due.
 * - Linked as-needed meds are never counted as an extra dose.
 * - A scheduled med's dose counts as done if EITHER the scheduled med OR its linked alternative
 *   is logged Taken today (or the scheduled med is logged Skipped today).
 */
export function computeMedsDueToday(
  records: any[],
  now: Date = new Date()
): MedsDueTodaySummary {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayIso = toLocalYmd(today)

  const medRecords = (records || []).filter(
    (r) =>
      r &&
      (r.category === "Medications" ||
        r.type === "medication" ||
        Boolean(r.item_metadata?.isMedication) ||
        Boolean(r.item_metadata?.is_medication))
  )

  const hasDetailedData = medRecords.some(
    (r) => r.item_metadata && typeof r.item_metadata === "object" && Object.keys(r.item_metadata).length > 0
  )

  if (!hasDetailedData) {
    return {
      dosesDue: 0,
      medsDue: 0,
      totalScheduledDosesToday: 0,
      scheduledMedsToday: 0,
      hasDetailedData: false,
    }
  }

  let dosesDue = 0
  let medsDue = 0
  let totalScheduledDosesToday = 0
  let scheduledMedsToday = 0

  for (const r of medRecords) {
    const meta = r.item_metadata && typeof r.item_metadata === "object" ? r.item_metadata : null
    if (!meta || Object.keys(meta).length === 0) continue
    if (isInactiveOrOutOfRangeMed(meta, todayIso)) continue
    if (isAsNeededMedMeta(meta)) continue
    if (!appliesOnTodayWeekday({ ...meta, created_at: r.created_at }, today)) continue

    const daySummary = getMedDayDoseSummary(r, todayIso, { now })
    const scheduled = Math.max(getScheduledDosesCountToday(meta), daySummary.slots.length)
    const ownCompleted = Math.max(
      daySummary.takenCount + daySummary.skippedCount,
      countTakenOnDay(meta, todayIso) + countSkippedOnDay(meta, todayIso)
    )

    // Also credit Taken doses logged on any linked "Used instead of" alternative today
    const linkedAlts = getLinkedAlternativesForMed(r, medRecords)
    let altTakenToday = 0
    for (const alt of linkedAlts) {
      if (alt?.item_metadata && !isInactiveOrOutOfRangeMed(alt.item_metadata, todayIso)) {
        altTakenToday += countTakenOnDay(alt.item_metadata, todayIso)
      }
    }

    const remaining = Math.max(0, scheduled - (ownCompleted + altTakenToday))

    totalScheduledDosesToday += scheduled
    scheduledMedsToday += 1
    dosesDue += remaining
    if (remaining > 0) medsDue += 1
  }

  return {
    dosesDue,
    medsDue,
    totalScheduledDosesToday,
    scheduledMedsToday,
    hasDetailedData: true,
  }
}
