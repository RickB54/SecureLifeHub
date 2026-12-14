"use client"

import { addDays, differenceInCalendarDays, format } from "date-fns"

export type CountStartOption = "now" | "after_today" | "tomorrow"
export type PillCountMethod = "schedule" | "logged"

export interface PillCountEstimate {
  tracked: boolean
  remaining: number
  baseline: number
  pillsPerDose: number
  dailyRate: number
  runOutDateStr: string | null
  isLowStock: boolean
  isAsNeeded: boolean
  countMethod: PillCountMethod
}

export interface UnloggedScheduledSlot {
  key: string
  dateIso: string
  dateLabel: string
  timeLabel: string
}

export function getMedCountMethod(meta?: any): PillCountMethod {
  if (meta?.countMethod === "logged") return "logged"
  if (meta?.countMethod === "schedule") return "schedule"
  return isMedAsNeeded(meta) ? "logged" : "schedule"
}

export function isMedTracked(meta?: any): boolean {
  if (!meta) return false
  if (typeof meta.trackInventory === "boolean") return meta.trackInventory
  return (parseFloat(meta.totalQuantity) || 0) > 0
}

export function getCountBaselineDateForOption(
  option: CountStartOption = "now",
  now: Date = new Date()
): string {
  if (option === "after_today" || option === "tomorrow") {
    // Local midnight at start of tomorrow: nothing subtracted today; tomorrow's doses are first subtracted
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0).toISOString()
  }
  return now.toISOString()
}

export function getDefaultReminderForFrequency(frequency?: string): string | null {
  const f = (frequency || "").toLowerCase().trim()
  if (f.includes("morning")) return "09:00"
  if (f.includes("afternoon")) return "13:00"
  if (f.includes("evening")) return "18:00"
  if (f.includes("bedtime")) return "21:00"
  return null
}

export function getDayIntervalFromFrequency(frequency?: string): number {
  const f = (frequency || "").toLowerCase().trim()
  if (f.includes("every other day")) return 2
  if (f.includes("weekly") || f.includes("once a week") || f.includes("1x a week")) return 7
  const everyDays = f.match(/every\s+(\d+)\s*day/i)
  if (everyDays) {
    const n = parseInt(everyDays[1], 10)
    if (n > 0) return n
  }
  return 1
}

function getDosesPerDayFromFrequency(frequency?: string): { dosesPerDay: number; isAsNeeded: boolean } {
  const f = (frequency || "").toLowerCase().trim()
  if (!f || f.includes("as needed") || f === "prn") {
    return { dosesPerDay: 0, isAsNeeded: true }
  }
  if (f.includes("every other day")) return { dosesPerDay: 0.5, isAsNeeded: false }
  if (f.includes("four") || f.includes("4x") || f.includes("4 times")) return { dosesPerDay: 4, isAsNeeded: false }
  if (f.includes("three") || f.includes("3x") || f.includes("3 times")) return { dosesPerDay: 3, isAsNeeded: false }
  if (f.includes("twice") || f.includes("2x") || f.includes("2 times") || f.includes("bid")) return { dosesPerDay: 2, isAsNeeded: false }
  if (f.includes("once") || f.includes("daily") || f.includes("1x") || f === "qd") return { dosesPerDay: 1, isAsNeeded: false }

  const everyHours = f.match(/every\s+(\d+(?:\.\d+)?)\s*(?:hr|hour)/i)
  if (everyHours) {
    const hrs = parseFloat(everyHours[1])
    if (hrs > 0) return { dosesPerDay: 24 / hrs, isAsNeeded: false }
  }

  const everyDays = f.match(/every\s+(\d+(?:\.\d+)?)\s*day/i)
  if (everyDays) {
    const days = parseFloat(everyDays[1])
    if (days > 0) return { dosesPerDay: 1 / days, isAsNeeded: false }
  }

  const weekly = f.match(/(\d+)\s*(?:x|times)?\s*(?:per|a)?\s*week|weekly/i)
  if (weekly) {
    const times = weekly[1] ? parseFloat(weekly[1]) : 1
    return { dosesPerDay: times / 7, isAsNeeded: false }
  }

  return { dosesPerDay: 1, isAsNeeded: false }
}

export function isMedAsNeeded(meta?: any): boolean {
  return getDosesPerDayFromFrequency(meta?.frequency).isAsNeeded
}

function parseLocalDate(val?: string | null): Date | null {
  if (!val) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    const [y, m, d] = val.trim().split("-").map(Number)
    return new Date(y, m - 1, d)
  }
  const parsed = new Date(val)
  return isNaN(parsed.getTime()) ? null : parsed
}

export function parseReminderTimes(reminders?: any): Array<{ hh: number; mm: number }> {
  if (!Array.isArray(reminders)) return []
  const result: Array<{ hh: number; mm: number }> = []
  for (const r of reminders) {
    if (typeof r !== "string") continue
    const m = r.trim().match(/^(\d{1,2}):(\d{2})$/)
    if (!m) continue
    const hh = parseInt(m[1], 10)
    const mm = parseInt(m[2], 10)
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      result.push({ hh, mm })
    }
  }
  return result.sort((a, b) => a.hh * 60 + a.mm - (b.hh * 60 + b.mm))
}

export function getEffectiveReminderTimes(meta?: any): Array<{ hh: number; mm: number }> {
  const parsed = parseReminderTimes(meta?.reminders)
  if (parsed.length > 0) return parsed
  const def = getDefaultReminderForFrequency(meta?.frequency)
  return def ? parseReminderTimes([def]) : []
}

export function formatReminderTime12h(hh: number, mm: number): string {
  const period = hh >= 12 ? "PM" : "AM"
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return `${h12}:${String(mm).padStart(2, "0")} ${period}`
}

/**
 * Computes the next scheduled dose ISO string strictly from Reminder Times + Frequency (local time).
 * Never uses the medication's creation/save timestamp when reminder times or time-of-day frequency exist.
 */
export function getScheduledNextDose(
  meta?: any,
  fromDate: Date = new Date(),
  isTakeAction = false
): string | null {
  if (!meta) return null
  if (isMedAsNeeded(meta) && parseReminderTimes(meta.reminders).length === 0) return null

  const reminderTimes = getEffectiveReminderTimes(meta)
  const dayInterval = getDayIntervalFromFrequency(meta.frequency)
  const anchorDate = parseLocalDate(meta.startDate || meta.scheduleStartDate)

  if (reminderTimes.length > 0) {
    const baseDay = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate())

    // If user just tapped Take on a 1-slot/day med, jump forward by dayInterval (1, 2, or 7 days)
    if (isTakeAction && reminderTimes.length === 1) {
      const nextDay = addDays(baseDay, dayInterval)
      nextDay.setHours(reminderTimes[0].hh, reminderTimes[0].mm, 0, 0)
      return nextDay.toISOString()
    }

    // Search forward up to dayInterval + 1 days for the next valid reminder slot after fromDate
    for (let offset = 0; offset <= Math.max(dayInterval, 7); offset++) {
      const candidateDay = addDays(baseDay, offset)
      if (dayInterval > 1 && anchorDate) {
        const anchorDay = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate())
        const diff = differenceInCalendarDays(candidateDay, anchorDay)
        if (diff < 0 || diff % dayInterval !== 0) continue
      }
      for (const rem of reminderTimes) {
        const slot = new Date(
          candidateDay.getFullYear(),
          candidateDay.getMonth(),
          candidateDay.getDate(),
          rem.hh,
          rem.mm,
          0,
          0
        )
        if (slot.getTime() > fromDate.getTime() + 60000) {
          return slot.toISOString()
        }
      }
    }

    const fallback = addDays(baseDay, dayInterval)
    fallback.setHours(reminderTimes[0].hh, reminderTimes[0].mm, 0, 0)
    return fallback.toISOString()
  }

  return null
}

/**
 * Pure client-side pill count estimator (zero daily DB writes / zero cron).
 * Drops at each scheduled dose time (local time), not at midnight.
 * Skipped doses after countBaselineDate do not count.
 * For "as needed" meds, reduces only via Take (meta.quantity).
 */
export function calculatePillCountEstimate(meta?: any, now: Date = new Date()): PillCountEstimate | null {
  if (!isMedTracked(meta)) return null

  const pillsPerDose = Math.max(0.25, parseFloat(meta.pillsPerDose ?? "1") || 1)
  const threshold = parseFloat(meta.lowStockThreshold ?? "5")
  const safeThreshold = isNaN(threshold) ? 5 : threshold
  const { dosesPerDay, isAsNeeded } = getDosesPerDayFromFrequency(meta.frequency)

  const baseline = parseFloat(meta.countBaseline ?? meta.quantity ?? "0") || 0
  const hasExplicitBaselineDate = Boolean(parseLocalDate(meta.countBaselineDate))
  const baselineDate = parseLocalDate(meta.countBaselineDate) || now
  const countMethod = getMedCountMethod(meta)
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const startDate = parseLocalDate(meta.startDate)
  const endDate = parseLocalDate(meta.endDate)
  const effectiveStartTs = Math.max(
    baselineDate.getTime(),
    startDate ? startDate.getTime() : 0
  )
  const endOfTreatmentTs = endDate
    ? new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate(), 23, 59, 59, 999).getTime()
    : Infinity
  const effectiveEndTs = Math.min(now.getTime(), endOfTreatmentTs)

  const validReminders = getEffectiveReminderTimes(meta)
  const dayInterval = getDayIntervalFromFrequency(meta.frequency)
  const schedule: Array<{ dayIndex: number; quantity: number }> = Array.isArray(meta.doseSchedule)
    ? meta.doseSchedule
    : []
  const scheduleStart = parseLocalDate(meta.scheduleStartDate || meta.startDate)

  let dailyRate =
    isAsNeeded
      ? 0
      : validReminders.length > 0
        ? (validReminders.length / dayInterval) * pillsPerDose
        : dosesPerDay * pillsPerDose
  if (!isAsNeeded && schedule.length > 0) {
    const avgSched =
      schedule.reduce((acc, s) => acc + (parseFloat(String(s.quantity)) || 0), 0) / schedule.length
    if (avgSched > 0) dailyRate = avgSched
  }

  // "Logged doses only" mode (and As-Needed meds):
  // Pure ledger calculation from countBaseline - logged Taken doses in [effectiveStartTs, effectiveEndTs].
  // Legacy as-needed meds without countBaselineDate fall back to stored meta.quantity.
  if (isAsNeeded || countMethod === "logged") {
    let remaining: number
    if (hasExplicitBaselineDate) {
      const takenInWindow = Array.isArray(meta.takenLog)
        ? meta.takenLog.filter((entry: any) => {
            const ts = parseLocalDate(entry?.timestamp || entry)
            return ts && ts.getTime() >= effectiveStartTs && ts.getTime() <= effectiveEndTs
          }).length
        : 0
      remaining = Math.max(0, Math.round((baseline - takenInWindow * pillsPerDose) * 100) / 100)
    } else {
      remaining = Math.max(0, Math.round((parseFloat(meta.quantity ?? baseline ?? "0") || 0) * 100) / 100)
    }

    let runOutDateStr: string | null = null
    if (!isAsNeeded && dailyRate > 0) {
      runOutDateStr =
        remaining <= 0 ? "Now (0 left)" : format(addDays(todayLocal, Math.ceil(remaining / dailyRate)), "MMM d, yyyy")
    }

    return {
      tracked: true,
      remaining,
      baseline,
      pillsPerDose,
      dailyRate,
      runOutDateStr,
      isLowStock: remaining <= safeThreshold,
      isAsNeeded,
      countMethod: "logged",
    }
  }

  let consumedPills = 0

  if (effectiveEndTs >= effectiveStartTs) {
    const startLocal = new Date(effectiveStartTs)
    const startDay = new Date(startLocal.getFullYear(), startLocal.getMonth(), startLocal.getDate())
    const endLocal = new Date(effectiveEndTs)
    const endDay = new Date(endLocal.getFullYear(), endLocal.getMonth(), endLocal.getDate())
    const anchorDay = startDate
      ? new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate())
      : startDay

    let scheduledSlotsInWindow = 0

    if (validReminders.length > 0) {
      // Exact local-time reminder-slot counting: drops at each scheduled dose time, not midnight
      const totalDays = Math.max(0, differenceInCalendarDays(endDay, startDay))
      for (let i = 0; i <= totalDays; i++) {
        const d = addDays(startDay, i)
        if (dayInterval > 1) {
          const diff = differenceInCalendarDays(d, anchorDay)
          if (diff < 0 || diff % dayInterval !== 0) continue
        }
        let perSlotPills = pillsPerDose
        if (schedule.length > 0 && scheduleStart) {
          const dayIdx = differenceInCalendarDays(d, scheduleStart) + 1
          const entry = schedule.find((s) => Number(s.dayIndex) === dayIdx)
          if (entry) {
            perSlotPills = (parseFloat(String(entry.quantity)) || 0) / validReminders.length
          }
        }
        for (const rem of validReminders) {
          const slotTs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), rem.hh, rem.mm, 0, 0).getTime()
          if (slotTs >= effectiveStartTs && slotTs <= effectiveEndTs) {
            consumedPills += perSlotPills
            scheduledSlotsInWindow++
          }
        }
      }
    } else {
      // Fallback when no reminder times or time-of-day frequency are configured
      const isMidnightStart =
        startLocal.getHours() === 0 &&
        startLocal.getMinutes() === 0 &&
        startLocal.getSeconds() === 0
      const elapsedDays = isMidnightStart
        ? differenceInCalendarDays(endDay, startDay) + 1
        : Math.max(0, differenceInCalendarDays(endDay, startDay))

      if (schedule.length > 0 && scheduleStart && elapsedDays > 0) {
        for (let i = 0; i < elapsedDays; i++) {
          const d = addDays(startDay, i)
          const dayIdx = differenceInCalendarDays(d, scheduleStart) + 1
          const entry = schedule.find((s) => Number(s.dayIndex) === dayIdx)
          if (entry) {
            consumedPills += parseFloat(String(entry.quantity)) || 0
          } else {
            consumedPills += dosesPerDay * pillsPerDose
          }
        }
        scheduledSlotsInWindow = Math.round(consumedPills / pillsPerDose)
      } else {
        consumedPills = elapsedDays * dosesPerDay * pillsPerDose
        scheduledSlotsInWindow = Math.round(elapsedDays * dosesPerDay)
      }
    }

    // Skipped doses recorded in [effectiveStartTs, effectiveEndTs] restore pills
    const skippedCount = Array.isArray(meta.skippedLog)
      ? meta.skippedLog.filter((s: any) => {
          const ts = parseLocalDate(s?.timestamp || s)
          return ts && ts.getTime() >= effectiveStartTs && ts.getTime() <= effectiveEndTs
        }).length
      : 0

    // Extra logged Taken doses beyond total scheduled slots in [effectiveStartTs, effectiveEndTs] deduct pills
    // (window-level comparison ensures editing a dose timestamp within the window never changes the count)
    const takenInWindow = Array.isArray(meta.takenLog)
      ? meta.takenLog.filter((entry: any) => {
          const ts = parseLocalDate(entry?.timestamp || entry)
          return ts && ts.getTime() >= effectiveStartTs && ts.getTime() <= effectiveEndTs
        }).length
      : 0
    const extraTakenPills = Math.max(0, takenInWindow - scheduledSlotsInWindow) * pillsPerDose

    consumedPills = Math.max(0, consumedPills + extraTakenPills - skippedCount * pillsPerDose)
  }

  const remaining = Math.max(0, Math.round((baseline - consumedPills) * 100) / 100)

  let runOutDateStr: string | null = null
  if (remaining <= 0) {
    runOutDateStr = "Now (0 left)"
  } else if (dailyRate > 0) {
    const daysLeft = Math.ceil(remaining / dailyRate)
    const runOutDate = addDays(todayLocal, daysLeft)
    runOutDateStr = format(runOutDate, "MMM d, yyyy")
  }

  return {
    tracked: true,
    remaining,
    baseline,
    pillsPerDose,
    dailyRate,
    runOutDateStr,
    isLowStock: remaining <= safeThreshold,
    isAsNeeded: false,
    countMethod: "schedule",
  }
}

/**
 * Returns past scheduled dose slots in the last `lookbackDays` (and >= baseline/startDate)
 * that have no Taken, Skipped, or Ignored entry yet.
 */
export function getUnloggedScheduledSlots(
  meta?: any,
  now: Date = new Date(),
  lookbackDays = 14
): UnloggedScheduledSlot[] {
  if (!meta) return []
  if (isMedAsNeeded(meta) && parseReminderTimes(meta.reminders).length === 0) return []
  const validReminders = getEffectiveReminderTimes(meta)
  if (validReminders.length === 0) return []

  const dayInterval = getDayIntervalFromFrequency(meta.frequency)
  const startDate = parseLocalDate(meta.startDate)
  const baselineDate = parseLocalDate(meta.countBaselineDate)
  const lookbackStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - lookbackDays, 0, 0, 0, 0)
  const floorTs = Math.max(
    lookbackStart.getTime(),
    baselineDate ? baselineDate.getTime() : 0,
    startDate ? startDate.getTime() : 0
  )

  if (floorTs > now.getTime()) return []

  const toDayKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

  const loggedPerDay = new Map<string, number>()
  const addLog = (arr: any) => {
    if (!Array.isArray(arr)) return
    for (const e of arr) {
      const d = parseLocalDate(e?.timestamp || e)
      if (!d) continue
      const k = toDayKey(d)
      loggedPerDay.set(k, (loggedPerDay.get(k) || 0) + 1)
    }
  }
  addLog(meta.takenLog)
  addLog(meta.skippedLog)

  const ignoredSet = new Set<string>(
    Array.isArray(meta.ignoredLog)
      ? meta.ignoredLog.map((x: any) => String(typeof x === "string" ? x : x?.key || ""))
      : []
  )

  const startFloor = new Date(floorTs)
  const startDay = new Date(startFloor.getFullYear(), startFloor.getMonth(), startFloor.getDate())
  const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const anchorDay = startDate
    ? new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate())
    : startDay

  const unlogged: UnloggedScheduledSlot[] = []
  const totalDays = Math.max(0, differenceInCalendarDays(endDay, startDay))

  for (let i = 0; i <= totalDays; i++) {
    const d = addDays(startDay, i)
    if (dayInterval > 1) {
      const diff = differenceInCalendarDays(d, anchorDay)
      if (diff < 0 || diff % dayInterval !== 0) continue
    }
    const dayKey = toDayKey(d)
    let remainingLoggedForDay = loggedPerDay.get(dayKey) || 0

    for (const rem of validReminders) {
      const slotDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), rem.hh, rem.mm, 0, 0)
      if (slotDate.getTime() < floorTs || slotDate.getTime() > now.getTime()) continue
      const slotKey = `${dayKey}@${String(rem.hh).padStart(2, "0")}:${String(rem.mm).padStart(2, "0")}`
      if (ignoredSet.has(slotKey)) continue
      if (remainingLoggedForDay > 0) {
        remainingLoggedForDay--
        continue
      }
      unlogged.push({
        key: slotKey,
        dateIso: slotDate.toISOString(),
        dateLabel: format(slotDate, "EEE, MMM d"),
        timeLabel: formatReminderTime12h(rem.hh, rem.mm),
      })
    }
  }

  return unlogged.reverse()
}

export function isMedLowStockCalculated(meta?: any): boolean {
  const est = calculatePillCountEstimate(meta)
  return Boolean(est?.isLowStock)
}
