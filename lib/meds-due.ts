// Pure scheduled-doses-due-today calculator (no React/Supabase imports, unit-testable).
// Uses the exact same frequency, reminder, and adherenceLogs conventions as Meds and Pill Box.

export interface MedsDueTodaySummary {
  dosesDue: number
  medsDue: number
  totalScheduledDosesToday: number
  scheduledMedsToday: number
  hasDetailedData: boolean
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

function isAsNeededMed(meta: Record<string, any>): boolean {
  if (meta.asNeeded === true || meta.isAsNeeded === true || meta.prn === true) return true
  const f = String(meta.frequency || "").toLowerCase().trim()
  if (f.includes("as needed") || f === "prn" || f.includes("prn")) return true
  return false
}

function isInactiveOrOutOfRange(meta: Record<string, any>, todayIso: string): boolean {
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
  // 1. Explicit reminder times take priority (e.g. ["08:00", "20:00"] => 2 doses)
  if (Array.isArray(meta.reminders)) {
    const valid = meta.reminders.filter((r: any) => typeof r === "string" && /^\d{1,2}:\d{2}$/.test(r.trim()))
    if (valid.length > 0) return valid.length
  }

  // 2. Frequency string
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

function countCompletedDosesToday(meta: Record<string, any>, todayIso: string): number {
  const logs = Array.isArray(meta.adherenceLogs)
    ? meta.adherenceLogs
    : Array.isArray(meta.doseLogs)
      ? meta.doseLogs
      : []

  let count = 0
  for (const log of logs) {
    if (!log) continue
    const status = String(log.status || "taken").toLowerCase()
    if (status !== "taken" && status !== "skipped") continue
    const rawDate = log.dateStr || log.date || log.timestamp || log.takenAt
    if (!rawDate) continue
    const s = String(rawDate).trim()
    let logYmd = ""
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      logYmd = s
    } else {
      const dt = new Date(s)
      if (!Number.isNaN(dt.getTime())) {
        logYmd = toLocalYmd(dt)
      }
    }
    if (logYmd === todayIso) {
      count += 1
    }
  }
  return count
}

/**
 * Counts only scheduled doses still due today across active medications.
 * Excludes PRN/as-needed, inactive/ended/archived, and meds whose schedule does not apply today.
 * Subtracts doses already marked Taken or Skipped today in adherenceLogs (shared with Meds & Pill Box).
 */
export function computeMedsDueToday(
  records: any[],
  now: Date = new Date()
): MedsDueTodaySummary {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayIso = toLocalYmd(today)

  const medRecords = (records || []).filter(
    (r) => r && (r.category === "Medications" || r.type === "medication" || Boolean(r.item_metadata?.isMedication))
  )

  // Detect whether item_metadata is actually loaded on these medication records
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
    if (isInactiveOrOutOfRange(meta, todayIso)) continue
    if (isAsNeededMed(meta)) continue
    if (!appliesOnTodayWeekday({ ...meta, created_at: r.created_at }, today)) continue

    const scheduled = getScheduledDosesCountToday(meta)
    const completed = countCompletedDosesToday(meta, todayIso)
    const remaining = Math.max(0, scheduled - completed)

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
