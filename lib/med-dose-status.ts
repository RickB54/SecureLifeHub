// Single source of truth for medication dose status (Taken, Skipped, Missed, Due, Upcoming)
// Shared by: Meds card, Pill Box doors, Usage Calendar, Dashboard "meds due", and Dr. AI.
// Pure TypeScript (zero React/Supabase imports, unit-testable in Node, local-date safe).

export type DoseSlotName = "morning" | "afternoon" | "night"
export type UnifiedDoseStatus = "taken" | "skipped" | "missed" | "due" | "upcoming"

export interface ScheduledSlotDef {
  slot: DoseSlotName
  label: string
  hh: number
  mm: number
  time24: string
  timeLabel: string
}

export interface DoseSlotEvaluation {
  slot: DoseSlotName
  label: string
  scheduledTime24: string | null
  scheduledTimeLabel: string | null
  status: UnifiedDoseStatus
  logType?: "taken" | "skipped"
  logIndex?: number
  loggedAtIso?: string
  loggedTimeLabel?: string
  reason?: string
  note?: string
}

export interface MedDayDoseSummary {
  dateKey: string
  isAsNeeded: boolean
  slots: DoseSlotEvaluation[]
  allComplete: boolean
  takenCount: number
  skippedCount: number
  dueCount: number
  missedCount: number
  upcomingCount: number
  summaryText: string
  nextUnfinishedSlot: DoseSlotEvaluation | null
  lastActionSlot: DoseSlotEvaluation | null
}

const SLOT_LABELS: Record<DoseSlotName, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  night: "Night",
}

const SLOT_DEFAULT_TIME: Record<DoseSlotName, { hh: number; mm: number }> = {
  morning: { hh: 9, mm: 0 },
  afternoon: { hh: 13, mm: 0 },
  night: { hh: 21, mm: 0 },
}

export function toLocalDateKey(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function formatTime12hLocal(hh: number, mm: number): string {
  const ampm = hh >= 12 ? "PM" : "AM"
  const h12 = hh % 12 || 12
  return `${h12}:${String(mm).padStart(2, "0")} ${ampm}`
}

export function formatIsoToLocalTime12h(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return formatTime12hLocal(d.getHours(), d.getMinutes())
}

export function hourToDoseSlot(hh: number): DoseSlotName {
  if (hh < 12) return "morning"
  if (hh < 17) return "afternoon"
  return "night"
}

export function getSlotHourWindow(slot: DoseSlotName): [number, number] {
  if (slot === "morning") return [0, 11]
  if (slot === "afternoon") return [12, 16]
  return [17, 23]
}

function isAsNeededMeta(meta?: any): boolean {
  if (!meta) return false
  if (meta.asNeeded === true || meta.isAsNeeded === true || meta.prn === true) return true
  const f = String(meta.frequency || "").toLowerCase().trim()
  return f.includes("as needed") || f === "prn" || f.includes("prn")
}

function parseReminderTime24(raw: any): { hh: number; mm: number; time24: string } | null {
  if (typeof raw !== "string") return null
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return {
    hh,
    mm,
    time24: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
  }
}

/**
 * Derives the ordered scheduled slots for a medication on a given day,
 * combining explicit reminder times, frequency text, and optional Pill Box slots.
 */
export function getScheduledSlotsForMed(
  med: any,
  pillboxSlotsOnDay?: DoseSlotName[]
): ScheduledSlotDef[] {
  const meta = med?.item_metadata || {}
  const reminders: Array<{ hh: number; mm: number; time24: string }> = []
  if (Array.isArray(meta.reminders)) {
    for (const r of meta.reminders) {
      const parsed = parseReminderTime24(r)
      if (parsed) reminders.push(parsed)
    }
  }
  reminders.sort((a, b) => a.hh * 60 + a.mm - (b.hh * 60 + b.mm))

  const bySlot = new Map<DoseSlotName, ScheduledSlotDef>()

  // 1. Explicit reminder times first (highest priority)
  for (const r of reminders) {
    const slot = hourToDoseSlot(r.hh)
    if (!bySlot.has(slot)) {
      bySlot.set(slot, {
        slot,
        label: SLOT_LABELS[slot],
        hh: r.hh,
        mm: r.mm,
        time24: r.time24,
        timeLabel: formatTime12hLocal(r.hh, r.mm),
      })
    }
  }

  // 2. If Pill Box has explicit slots for this day, ensure they are represented
  if (Array.isArray(pillboxSlotsOnDay) && pillboxSlotsOnDay.length > 0) {
    for (const slot of pillboxSlotsOnDay) {
      if (!bySlot.has(slot)) {
        const def = SLOT_DEFAULT_TIME[slot]
        bySlot.set(slot, {
          slot,
          label: SLOT_LABELS[slot],
          hh: def.hh,
          mm: def.mm,
          time24: `${String(def.hh).padStart(2, "0")}:${String(def.mm).padStart(2, "0")}`,
          timeLabel: formatTime12hLocal(def.hh, def.mm),
        })
      }
    }
  }

  // 3. Fallback to frequency text if no reminders and no pillbox slots
  if (bySlot.size === 0 && !isAsNeededMeta(meta)) {
    const f = String(meta.frequency || "").toLowerCase().trim()
    const inferred: DoseSlotName[] = []
    if (f.includes("three") || f.includes("3x") || f.includes("3 times") || f === "tid") {
      inferred.push("morning", "afternoon", "night")
    } else if (f.includes("twice") || f.includes("2x") || f.includes("2 times") || f === "bid") {
      inferred.push("morning", "night")
    } else if (
      f.includes("bedtime") ||
      f.includes("night") ||
      f.includes("evening") ||
      f.includes("pm") ||
      f === "qhs"
    ) {
      inferred.push("night")
    } else if (f.includes("afternoon") || f.includes("lunch") || f.includes("noon")) {
      inferred.push("afternoon")
    } else {
      inferred.push("morning")
    }
    for (const slot of inferred) {
      const def = SLOT_DEFAULT_TIME[slot]
      bySlot.set(slot, {
        slot,
        label: SLOT_LABELS[slot],
        hh: def.hh,
        mm: def.mm,
        time24: `${String(def.hh).padStart(2, "0")}:${String(def.mm).padStart(2, "0")}`,
        timeLabel: formatTime12hLocal(def.hh, def.mm),
      })
    }
  }

  const order: DoseSlotName[] = ["morning", "afternoon", "night"]
  return order.filter((s) => bySlot.has(s)).map((s) => bySlot.get(s)!)
}

interface NormalizedDoseLog {
  logType: "taken" | "skipped"
  logIndex: number
  timestamp: string
  date: Date
  minutesOfDay: number
  explicitSlot: DoseSlotName | null
  reason?: string
  note?: string
}

function parseEntryDateLocal(entry: any): { date: Date; iso: string } | null {
  if (!entry) return null
  const raw =
    typeof entry === "string"
      ? entry
      : entry.timestamp || entry.takenAt || entry.dateStr || entry.date
  if (!raw) return null
  const s = String(raw).trim()
  // Bare YYYY-MM-DD treated as local noon so it never shifts to previous day in UTC
  const bare = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (bare) {
    const d = new Date(Number(bare[1]), Number(bare[2]) - 1, Number(bare[3]), 12, 0, 0, 0)
    return { date: d, iso: d.toISOString() }
  }
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return null
  return { date: d, iso: s }
}

function normalizeSlotName(val: any): DoseSlotName | null {
  const s = String(val || "").toLowerCase().trim()
  if (s === "morning" || s === "afternoon" || s === "night") return s
  return null
}

function collectDayLogs(med: any, dateStr: string): NormalizedDoseLog[] {
  const meta = med?.item_metadata || {}
  const out: NormalizedDoseLog[] = []

  const addFromArray = (arr: any[], kind: "taken" | "skipped") => {
    if (!Array.isArray(arr)) return
    for (let i = 0; i < arr.length; i++) {
      const entry = arr[i]
      const parsed = parseEntryDateLocal(entry)
      if (!parsed) continue
      if (toLocalDateKey(parsed.date) !== dateStr) continue
      out.push({
        logType: kind,
        logIndex: i,
        timestamp: parsed.iso,
        date: parsed.date,
        minutesOfDay: parsed.date.getHours() * 60 + parsed.date.getMinutes(),
        explicitSlot: entry && typeof entry === "object" ? normalizeSlotName(entry.pillboxSlot) : null,
        reason: entry && typeof entry === "object" && typeof entry.reason === "string" ? entry.reason : undefined,
        note: entry && typeof entry === "object" && typeof entry.note === "string" ? entry.note : undefined,
      })
    }
  }

  addFromArray(meta.skippedLog, "skipped")
  addFromArray(meta.takenLog, "taken")

  // Also include legacy adherenceLogs if not already represented by timestamp
  if (Array.isArray(meta.adherenceLogs)) {
    const seenTs = new Set(out.map((o) => o.date.getTime()))
    for (let i = 0; i < meta.adherenceLogs.length; i++) {
      const entry = meta.adherenceLogs[i]
      const status = String(entry?.status || "").toLowerCase()
      if (status !== "taken" && status !== "skipped") continue
      const parsed = parseEntryDateLocal(entry)
      if (!parsed) continue
      if (toLocalDateKey(parsed.date) !== dateStr) continue
      if (seenTs.has(parsed.date.getTime())) continue
      out.push({
        logType: status === "taken" ? "taken" : "skipped",
        logIndex: -1,
        timestamp: parsed.iso,
        date: parsed.date,
        minutesOfDay: parsed.date.getHours() * 60 + parsed.date.getMinutes(),
        explicitSlot: normalizeSlotName(entry?.pillboxSlot),
        reason: typeof entry?.reason === "string" ? entry.reason : undefined,
        note: typeof entry?.note === "string" ? entry.note : undefined,
      })
    }
  }

  // Sort chronologically; taken wins ties over skipped at same timestamp
  out.sort((a, b) => a.date.getTime() - b.date.getTime() || (a.logType === "taken" ? 1 : -1))
  return out
}

/**
 * Assigns every log on `dateStr` to its matching scheduled slot:
 * 1. Explicit `pillboxSlot` if that slot exists in `slots`.
 * 2. Exact slot hour window (`morning` 0-11, `afternoon` 12-16, `night` 17-23) if that slot exists.
 * 3. Nearest scheduled slot by minute distance so an early or late log is NEVER left unmatched.
 */
function assignLogsToSlots(
  logs: NormalizedDoseLog[],
  slots: ScheduledSlotDef[]
): Map<DoseSlotName, NormalizedDoseLog> {
  const assigned = new Map<DoseSlotName, NormalizedDoseLog>()
  if (slots.length === 0 || logs.length === 0) return assigned

  const slotSet = new Set(slots.map((s) => s.slot))

  for (const log of logs) {
    let target: DoseSlotName | null = null

    if (log.explicitSlot && slotSet.has(log.explicitSlot)) {
      target = log.explicitSlot
    } else {
      const windowSlot = hourToDoseSlot(log.date.getHours())
      if (slotSet.has(windowSlot)) {
        target = windowSlot
      } else {
        // Match nearest scheduled dose that day (never leave an early/late log unmatched)
        let bestSlot = slots[0].slot
        let bestDist = Infinity
        for (const s of slots) {
          const slotMin = s.hh * 60 + s.mm
          const dist = Math.abs(log.minutesOfDay - slotMin)
          if (dist < bestDist) {
            bestDist = dist
            bestSlot = s.slot
          }
        }
        target = bestSlot
      }
    }

    if (target) {
      const prev = assigned.get(target)
      // Prefer "taken" over "skipped", or latest timestamp if same type
      if (
        !prev ||
        (prev.logType === "skipped" && log.logType === "taken") ||
        (prev.logType === log.logType && log.date.getTime() >= prev.date.getTime())
      ) {
        assigned.set(target, log)
      }
    }
  }

  return assigned
}

/**
 * ONE SHARED FUNCTION: computes dose status for med X, local date Y (YYYY-MM-DD), slot Z.
 */
export function getDoseStatusForMedDateSlot(
  med: any,
  dateStr: string,
  slot: DoseSlotName,
  options?: { now?: Date; medSlotsOnDay?: DoseSlotName[] }
): DoseSlotEvaluation {
  const now = options?.now ?? new Date()
  const todayStr = toLocalDateKey(now)
  const slots = getScheduledSlotsForMed(med, options?.medSlotsOnDay)

  // Ensure the queried slot is present in the candidate list (e.g. for as-needed med placed in Pill Box)
  let targetDef = slots.find((s) => s.slot === slot)
  const effectiveSlots = [...slots]
  if (!targetDef) {
    const def = SLOT_DEFAULT_TIME[slot]
    targetDef = {
      slot,
      label: SLOT_LABELS[slot],
      hh: def.hh,
      mm: def.mm,
      time24: `${String(def.hh).padStart(2, "0")}:${String(def.mm).padStart(2, "0")}`,
      timeLabel: formatTime12hLocal(def.hh, def.mm),
    }
    effectiveSlots.push(targetDef)
  }

  const dayLogs = collectDayLogs(med, dateStr)
  const matched = assignLogsToSlots(dayLogs, effectiveSlots).get(slot)

  if (matched) {
    return {
      slot,
      label: targetDef.label,
      scheduledTime24: targetDef.time24,
      scheduledTimeLabel: targetDef.timeLabel,
      status: matched.logType,
      logType: matched.logType,
      logIndex: matched.logIndex,
      loggedAtIso: matched.timestamp,
      loggedTimeLabel: formatIsoToLocalTime12h(matched.timestamp),
      reason: matched.reason,
      note: matched.note,
    }
  }

  // No matching log on this day -> compute Missed / Due / Upcoming
  let status: UnifiedDoseStatus = "upcoming"
  if (dateStr < todayStr) {
    status = "missed"
  } else if (dateStr > todayStr) {
    status = "upcoming"
  } else {
    const nowMins = now.getHours() * 60 + now.getMinutes()
    const slotMins = targetDef.hh * 60 + targetDef.mm
    const [winStartH] = getSlotHourWindow(slot)
    // Due once we are within 60 min of scheduled time OR inside/past the slot window
    if (nowMins >= slotMins - 60 || now.getHours() >= winStartH) {
      status = "due"
    } else {
      status = "upcoming"
    }
  }

  return {
    slot,
    label: targetDef.label,
    scheduledTime24: targetDef.time24,
    scheduledTimeLabel: targetDef.timeLabel,
    status,
  }
}

/**
 * Computes full day summary for a medication (used by Meds card, Dashboard, Usage Calendar, Dr. AI).
 */
export function getMedDayDoseSummary(
  med: any,
  dateStr?: string,
  options?: { now?: Date; pillboxSlotsOnDay?: DoseSlotName[] }
): MedDayDoseSummary {
  const now = options?.now ?? new Date()
  const effectiveDate = dateStr || toLocalDateKey(now)
  const meta = med?.item_metadata || {}
  const isAsNeeded = isAsNeededMeta(meta)
  const scheduledDefs = getScheduledSlotsForMed(med, options?.pillboxSlotsOnDay)

  // As-needed med with no scheduled slots: still surface any doses logged today
  if (isAsNeeded && scheduledDefs.length === 0) {
    const dayLogs = collectDayLogs(med, effectiveDate)
    const latest = dayLogs[dayLogs.length - 1]
    const slots: DoseSlotEvaluation[] = latest
      ? [
          {
            slot: hourToDoseSlot(latest.date.getHours()),
            label: "As needed",
            scheduledTime24: null,
            scheduledTimeLabel: null,
            status: latest.logType,
            logType: latest.logType,
            logIndex: latest.logIndex,
            loggedAtIso: latest.timestamp,
            loggedTimeLabel: formatIsoToLocalTime12h(latest.timestamp),
            reason: latest.reason,
            note: latest.note,
          },
        ]
      : []
    const takenCount = dayLogs.filter((l) => l.logType === "taken").length
    const skippedCount = dayLogs.filter((l) => l.logType === "skipped").length
    const summaryText = latest
      ? latest.logType === "taken"
        ? `Taken today at ${formatIsoToLocalTime12h(latest.timestamp)}`
        : "Skipped today"
      : ""
    return {
      dateKey: effectiveDate,
      isAsNeeded: true,
      slots,
      allComplete: false, // As-needed meds can always be taken again
      takenCount,
      skippedCount,
      dueCount: 0,
      missedCount: 0,
      upcomingCount: 0,
      summaryText,
      nextUnfinishedSlot: null,
      lastActionSlot: slots[0] || null,
    }
  }

  const slotNames = scheduledDefs.map((s) => s.slot)
  const evaluated = scheduledDefs.map((def) =>
    getDoseStatusForMedDateSlot(med, effectiveDate, def.slot, {
      now,
      medSlotsOnDay: slotNames,
    })
  )

  const takenCount = evaluated.filter((s) => s.status === "taken").length
  const skippedCount = evaluated.filter((s) => s.status === "skipped").length
  const dueCount = evaluated.filter((s) => s.status === "due").length
  const missedCount = evaluated.filter((s) => s.status === "missed").length
  const upcomingCount = evaluated.filter((s) => s.status === "upcoming").length
  const allComplete = evaluated.length > 0 && takenCount + skippedCount === evaluated.length

  const nextUnfinishedSlot =
    evaluated.find((s) => s.status === "due" || s.status === "upcoming" || s.status === "missed") || null
  const completedSlots = evaluated.filter((s) => s.status === "taken" || s.status === "skipped")
  const lastActionSlot = completedSlots.length > 0 ? completedSlots[completedSlots.length - 1] : null

  let summaryText = ""
  if (evaluated.length === 1) {
    const s = evaluated[0]
    if (s.status === "taken") {
      summaryText = `Taken today${s.loggedTimeLabel ? ` at ${s.loggedTimeLabel}` : ""}`
    } else if (s.status === "skipped") {
      summaryText = "Skipped today"
    } else if (s.status === "due") {
      summaryText = `Due${s.scheduledTimeLabel ? ` ${s.scheduledTimeLabel}` : ""}`
    } else if (s.status === "missed") {
      summaryText = `Missed${s.scheduledTimeLabel ? ` ${s.scheduledTimeLabel}` : ""}`
    } else {
      summaryText = `Due${s.scheduledTimeLabel ? ` ${s.scheduledTimeLabel}` : ""}`
    }
  } else if (evaluated.length > 1) {
    summaryText = evaluated
      .map((s) => {
        if (s.status === "taken") {
          return `${s.label}: Taken${s.loggedTimeLabel ? ` ${s.loggedTimeLabel}` : ""}`
        }
        if (s.status === "skipped") return `${s.label}: Skipped`
        if (s.status === "missed") return `${s.label}: Missed`
        return `${s.label}: Due`
      })
      .join(", ")
  }

  return {
    dateKey: effectiveDate,
    isAsNeeded,
    slots: evaluated,
    allComplete,
    takenCount,
    skippedCount,
    dueCount,
    missedCount,
    upcomingCount,
    summaryText,
    nextUnfinishedSlot,
    lastActionSlot,
  }
}

function getDayInterval(frequency?: string): number {
  const f = String(frequency || "").toLowerCase().trim()
  if (f.includes("every other day")) return 2
  if (f.includes("weekly") || f.includes("once a week") || f.includes("1x a week")) return 7
  const m = f.match(/every\s+(\d+)\s*day/i)
  if (m) {
    const n = parseInt(m[1], 10)
    if (n > 0) return n
  }
  return 1
}

/**
 * Computes the next scheduled dose ISO string taking today's already-taken/skipped logs into account.
 * Once today's dose(s) are taken/skipped, moves "Next dose" to tomorrow (or next interval day).
 */
export function getNextUnloggedDoseIso(med: any, now: Date = new Date()): string | null {
  const meta = med?.item_metadata || {}
  const scheduledDefs = getScheduledSlotsForMed(med)
  if (scheduledDefs.length === 0) return null

  const todayStr = toLocalDateKey(now)
  const summary = getMedDayDoseSummary(med, todayStr, { now })

  // If there is an unfinished slot today, return that slot's local Date ISO
  if (!summary.allComplete && summary.nextUnfinishedSlot) {
    const targetDef = scheduledDefs.find((d) => d.slot === summary.nextUnfinishedSlot?.slot)
    if (targetDef) {
      const todaySlot = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        targetDef.hh,
        targetDef.mm,
        0,
        0
      )
      // If it's still unfinished today, show today's slot time
      return todaySlot.toISOString()
    }
  }

  // Otherwise all of today's doses are complete -> advance to tomorrow (or next interval day)
  const interval = getDayInterval(meta.frequency)
  const firstDef = scheduledDefs[0]
  const nextDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + interval,
    firstDef.hh,
    firstDef.mm,
    0,
    0
  )
  return nextDate.toISOString()
}
