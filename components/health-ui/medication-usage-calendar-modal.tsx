"use client"

import React, { useMemo, useState, useEffect } from "react"
import {
  X,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Check,
  Clock,
  AlertCircle,
  Ban,
  Info,
  HelpCircle,
  Pencil,
  Plus,
  Trash2,
  StickyNote,
} from "lucide-react"
import {
  addDays,
  addMonths,
  addYears,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isSameWeek,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subYears,
} from "date-fns"
import { HealthTooltip } from "./health-tooltip"
import { SmartSelect } from "./smart-select"
import { MedDoseNotePromptBar, type PendingDoseNoteContext } from "./med-dose-note-editor"
import {
  getDayIntervalFromFrequency,
  getEffectiveReminderTimes,
  getUnloggedScheduledSlots,
  isMedAsNeeded,
} from "@/lib/pill-count"
import { parseMedLocalDate } from "@/lib/medication-export"

export type UsageViewMode = "week" | "month" | "year"
export type DayUsageStatus = "taken" | "partial" | "skipped" | "missed" | "not_scheduled"

interface DoseEntry {
  timestamp: Date
  dosage?: string
  doseQty?: string | number
  reason?: string
  note?: string
}

export interface DayDoseSlot {
  label: string
  timeStr: string | null
  status: "taken" | "skipped" | "missed" | "upcoming"
  loggedAt?: string
  detail?: string
}

export interface DayUsageSummary {
  date: Date
  dateKey: string
  status: DayUsageStatus
  scheduledCount: number
  takenCount: number
  skippedCount: number
  missedCount: number
  isScheduledDay: boolean
  isFuture: boolean
  slots: DayDoseSlot[]
}

interface MedicationUsageCalendarModalProps {
  isOpen: boolean
  medication: any | null
  onClose: () => void
  onAddLogEntry?: (
    logType: "taken" | "skipped",
    isoTimestamp: string,
    reason?: string,
    note?: string
  ) => number | void | Promise<number | void>
  onEditLogEntry?: (
    logType: "taken" | "skipped",
    index: number,
    newIsoTimestamp: string,
    reason?: string,
    note?: string
  ) => void | Promise<void>
  onDeleteLogEntry?: (logType: "taken" | "skipped", index: number) => void | Promise<void>
  onIgnoreSlot?: (slotKey: string) => void | Promise<void>
  previousReasons?: string[]
}

function toLocalDateTimeInput(d: Date): string {
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function toLocalTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function toDateKey(d: Date): string {
  return format(d, "yyyy-MM-dd")
}

function parseLogEntries(raw: any): DoseEntry[] {
  if (!Array.isArray(raw)) return []
  const out: DoseEntry[] = []
  for (const item of raw) {
    const ts = typeof item === "string" ? item : item?.timestamp
    if (!ts) continue
    const dt = new Date(ts)
    if (isNaN(dt.getTime())) continue
    out.push({
      timestamp: dt,
      dosage: typeof item === "object" ? item?.dosage : undefined,
      doseQty: typeof item === "object" ? item?.doseQty : undefined,
      reason: typeof item === "object" ? item?.reason : undefined,
      note: typeof item === "object" ? item?.note : undefined,
    })
  }
  return out.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
}

function formatHm(hh: number, mm: number): string {
  const d = new Date(2000, 0, 1, hh, mm, 0, 0)
  return format(d, "h:mm a")
}

function getExpectedDoseTimesForMed(meta: any): Array<{ hh: number; mm: number }> {
  const times = getEffectiveReminderTimes(meta)
  if (times.length > 0) return times

  // Fallback from frequency text when no explicit reminder times are saved
  const f = String(meta?.frequency || "").toLowerCase()
  if (!f || f.includes("as needed") || f === "prn") return []
  if (f.includes("four") || f.includes("4x") || f.includes("4 times")) {
    return [
      { hh: 8, mm: 0 },
      { hh: 12, mm: 0 },
      { hh: 16, mm: 0 },
      { hh: 20, mm: 0 },
    ]
  }
  if (f.includes("three") || f.includes("3x") || f.includes("3 times")) {
    return [
      { hh: 8, mm: 0 },
      { hh: 14, mm: 0 },
      { hh: 20, mm: 0 },
    ]
  }
  if (f.includes("twice") || f.includes("2x") || f.includes("2 times") || f.includes("bid")) {
    return [
      { hh: 9, mm: 0 },
      { hh: 21, mm: 0 },
    ]
  }
  return [{ hh: 9, mm: 0 }]
}

export function MedicationUsageCalendarModal({
  isOpen,
  medication,
  onClose,
  onAddLogEntry,
  onEditLogEntry,
  onDeleteLogEntry,
  onIgnoreSlot,
  previousReasons = [],
}: MedicationUsageCalendarModalProps) {
  const [viewMode, setViewMode] = useState<UsageViewMode>("month")
  const [anchorDate, setAnchorDate] = useState<Date>(() => startOfDay(new Date()))
  const [selectedDate, setSelectedDate] = useState<Date>(() => startOfDay(new Date()))
  const [addingOnDay, setAddingOnDay] = useState(false)
  const [newLogType, setNewLogType] = useState<"taken" | "skipped">("taken")
  const [newLogTime, setNewLogTime] = useState<string>(() => toLocalTimeInput(new Date()))
  const [editingEntryKey, setEditingEntryKey] = useState<string | null>(null)
  const [editDateTimeVal, setEditDateTimeVal] = useState<string>("")
  const [editReasonVal, setEditReasonVal] = useState<string>("")
  const [editNoteVal, setEditNoteVal] = useState<string>("")
  const [pendingNotePrompt, setPendingNotePrompt] = useState<PendingDoseNoteContext | null>(null)
  const [showCalendarHelp, setShowCalendarHelp] = useState(false)
  const [showAllUnlogged, setShowAllUnlogged] = useState(false)

  // Reset to today when opening a different medication
  useEffect(() => {
    if (!isOpen) return
    const today = startOfDay(new Date())
    setAnchorDate(today)
    setSelectedDate(today)
  }, [isOpen, medication?.id])

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen, onClose])

  const computed = useMemo(() => {
    if (!medication) return null
    const meta = medication.item_metadata || {}
    const now = new Date()
    const today = startOfDay(now)
    const asNeeded = isMedAsNeeded(meta)
    const dayInterval = getDayIntervalFromFrequency(meta.frequency)
    const reminderTimes = asNeeded ? [] : getExpectedDoseTimesForMed(meta)

    const takenEntries = parseLogEntries(meta.takenLog)
    const skippedEntries = parseLogEntries(meta.skippedLog)

    const takenByDay = new Map<string, DoseEntry[]>()
    for (const entry of takenEntries) {
      const key = toDateKey(entry.timestamp)
      if (!takenByDay.has(key)) takenByDay.set(key, [])
      takenByDay.get(key)!.push(entry)
    }

    const skippedByDay = new Map<string, DoseEntry[]>()
    for (const entry of skippedEntries) {
      const key = toDateKey(entry.timestamp)
      if (!skippedByDay.has(key)) skippedByDay.set(key, [])
      skippedByDay.get(key)!.push(entry)
    }

    // Determine earliest tracking boundary so days before the user had this med aren't marked missed
    const candidateStarts: Date[] = []
    const parsedStart = parseMedLocalDate(meta.scheduleStartDate || meta.startDate)
    if (parsedStart) candidateStarts.push(startOfDay(parsedStart))
    if (medication.created_at) {
      const c = new Date(medication.created_at)
      if (!isNaN(c.getTime())) candidateStarts.push(startOfDay(c))
    }
    if (takenEntries.length > 0) candidateStarts.push(startOfDay(takenEntries[0].timestamp))
    if (skippedEntries.length > 0) candidateStarts.push(startOfDay(skippedEntries[0].timestamp))

    const scheduleStart =
      candidateStarts.length > 0
        ? new Date(Math.min(...candidateStarts.map((d) => d.getTime())))
        : today

    const parsedEnd = parseMedLocalDate(meta.endDate)
    const scheduleEnd = parsedEnd ? startOfDay(parsedEnd) : null

    const getDaySummary = (dayDate: Date): DayUsageSummary => {
      const d = startOfDay(dayDate)
      const key = toDateKey(d)
      const taken = takenByDay.get(key) || []
      const skipped = skippedByDay.get(key) || []
      const isFuture = isAfter(d, today)
      const isToday = isSameDay(d, today)

      const withinRange =
        !isBefore(d, scheduleStart) && (!scheduleEnd || !isAfter(d, scheduleEnd))
      const matchesInterval =
        dayInterval <= 1 || Math.abs(differenceInCalendarDays(d, scheduleStart)) % dayInterval === 0
      const isScheduledDay = !asNeeded && withinRange && matchesInterval && reminderTimes.length > 0
      const scheduledCount = isScheduledDay ? reminderTimes.length : 0

      const slots: DayDoseSlot[] = []

      if (isScheduledDay) {
        // Pair each scheduled slot with taken, then skipped, then missed/upcoming
        let takenIdx = 0
        let skippedIdx = 0
        for (let i = 0; i < reminderTimes.length; i++) {
          const rt = reminderTimes[i]
          const slotTime = new Date(d.getFullYear(), d.getMonth(), d.getDate(), rt.hh, rt.mm, 0, 0)
          const timeLabel = formatHm(rt.hh, rt.mm)

          if (takenIdx < taken.length) {
            const entry = taken[takenIdx++]
            slots.push({
              label: `Dose ${i + 1}`,
              timeStr: timeLabel,
              status: "taken",
              loggedAt: format(entry.timestamp, "h:mm a"),
              detail: entry.dosage || meta.dosage || undefined,
            })
          } else if (skippedIdx < skipped.length) {
            const entry = skipped[skippedIdx++]
            slots.push({
              label: `Dose ${i + 1}`,
              timeStr: timeLabel,
              status: "skipped",
              loggedAt: format(entry.timestamp, "h:mm a"),
              detail: entry.reason || "Skipped",
            })
          } else if (isFuture || (isToday && isAfter(slotTime, now))) {
            slots.push({
              label: `Dose ${i + 1}`,
              timeStr: timeLabel,
              status: "upcoming",
            })
          } else {
            slots.push({
              label: `Dose ${i + 1}`,
              timeStr: timeLabel,
              status: "missed",
            })
          }
        }
        // Any extra logged doses beyond scheduled count
        while (takenIdx < taken.length) {
          const entry = taken[takenIdx++]
          slots.push({
            label: "Extra dose",
            timeStr: null,
            status: "taken",
            loggedAt: format(entry.timestamp, "h:mm a"),
            detail: entry.dosage || meta.dosage || undefined,
          })
        }
        while (skippedIdx < skipped.length) {
          const entry = skipped[skippedIdx++]
          slots.push({
            label: "Skipped",
            timeStr: null,
            status: "skipped",
            loggedAt: format(entry.timestamp, "h:mm a"),
            detail: entry.reason || "Skipped",
          })
        }
      } else {
        // As-needed or unscheduled day: show any logged taken/skipped entries
        taken.forEach((entry, idx) => {
          slots.push({
            label: asNeeded ? `As-needed dose ${idx + 1}` : `Logged dose ${idx + 1}`,
            timeStr: null,
            status: "taken",
            loggedAt: format(entry.timestamp, "h:mm a"),
            detail: entry.dosage || meta.dosage || undefined,
          })
        })
        skipped.forEach((entry) => {
          slots.push({
            label: "Skipped",
            timeStr: null,
            status: "skipped",
            loggedAt: format(entry.timestamp, "h:mm a"),
            detail: entry.reason || "Skipped",
          })
        })
      }

      const takenCount = taken.length
      const skippedCount = skipped.length
      const missedCount = slots.filter((s) => s.status === "missed").length
      const upcomingCount = slots.filter((s) => s.status === "upcoming").length

      let status: DayUsageStatus = "not_scheduled"
      if (isFuture && takenCount === 0 && skippedCount === 0) {
        status = "not_scheduled"
      } else if (scheduledCount === 0) {
        if (takenCount > 0) status = "taken"
        else if (skippedCount > 0) status = "skipped"
        else status = "not_scheduled"
      } else {
        if (takenCount >= scheduledCount) {
          status = "taken"
        } else if (takenCount > 0) {
          status = "partial"
        } else if (skippedCount > 0) {
          status = "skipped"
        } else if (isToday && upcomingCount === scheduledCount) {
          status = "not_scheduled"
        } else {
          status = "missed"
        }
      }

      return {
        date: d,
        dateKey: key,
        status,
        scheduledCount,
        takenCount,
        skippedCount,
        missedCount,
        isScheduledDay,
        isFuture,
        slots,
      }
    }

    return {
      today,
      asNeeded,
      scheduleStart,
      getDaySummary,
      totalTakenAllTime: takenEntries.length,
      totalSkippedAllTime: skippedEntries.length,
    }
  }, [medication])

  if (!isOpen || !medication || !computed) return null

  const { today, asNeeded, getDaySummary } = computed

  // Navigation handlers
  const handlePrev = () => {
    if (viewMode === "week") setAnchorDate((d) => subDays(d, 7))
    else if (viewMode === "month") setAnchorDate((d) => subMonths(d, 1))
    else setAnchorDate((d) => subYears(d, 1))
  }
  const handleNext = () => {
    if (viewMode === "week") setAnchorDate((d) => addDays(d, 7))
    else if (viewMode === "month") setAnchorDate((d) => addMonths(d, 1))
    else setAnchorDate((d) => addYears(d, 1))
  }
  const handleToday = () => {
    const t = startOfDay(new Date())
    setAnchorDate(t)
    setSelectedDate(t)
  }

  // Build period days for summary + rendering
  const weekStart = startOfWeek(anchorDate, { weekStartsOn: 0 })
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  const monthStart = startOfMonth(anchorDate)
  const monthEnd = endOfMonth(anchorDate)
  const monthGridStart = startOfWeek(monthStart, { weekStartsOn: 0 })
  const monthGridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 })
  const monthGridDays: Date[] = []
  for (let cur = monthGridStart; !isAfter(cur, monthGridEnd); cur = addDays(cur, 1)) {
    monthGridDays.push(cur)
  }
  const monthOwnDays = monthGridDays.filter((d) => isSameMonth(d, anchorDate))

  const yearNum = anchorDate.getFullYear()
  const yearMonths = Array.from({ length: 12 }, (_, m) => new Date(yearNum, m, 1))

  // Compute summary line for active period (up through today so future days don't penalize %)
  const periodSummary = (() => {
    let daysToScore: Date[] = []
    let periodLabel = "this month"
    if (viewMode === "week") {
      daysToScore = weekDays
      periodLabel = "this week"
    } else if (viewMode === "month") {
      daysToScore = monthOwnDays
      periodLabel = "this month"
    } else {
      const startY = new Date(yearNum, 0, 1)
      const endY = new Date(yearNum, 11, 31)
      for (let cur = startY; !isAfter(cur, endY); cur = addDays(cur, 1)) {
        daysToScore.push(cur)
      }
      periodLabel = `in ${yearNum}`
    }

    let scheduledTotal = 0
    let takenOnScheduled = 0
    let takenTotal = 0
    let skippedTotal = 0

    for (const d of daysToScore) {
      const s = getDaySummary(d)
      takenTotal += s.takenCount
      skippedTotal += s.skippedCount
      if (!s.isFuture && s.scheduledCount > 0) {
        // On today, only count doses whose scheduled time has passed or were logged
        const dueCount = isSameDay(d, today)
          ? s.slots.filter((sl) => sl.status !== "upcoming").length
          : s.scheduledCount
        scheduledTotal += dueCount
        takenOnScheduled += Math.min(s.takenCount, dueCount)
      }
    }

    if (asNeeded || scheduledTotal === 0) {
      return `Logged ${takenTotal} taken${skippedTotal > 0 ? `, ${skippedTotal} skipped` : ""} ${periodLabel}`
    }
    const pct = Math.round((takenOnScheduled / scheduledTotal) * 100)
    return `Taken ${takenOnScheduled} of ${scheduledTotal} scheduled doses ${periodLabel}, ${pct}%`
  })()

  const periodTitle =
    viewMode === "week"
      ? weekDays[0].getFullYear() === weekDays[6].getFullYear()
        ? weekDays[0].getMonth() === weekDays[6].getMonth()
          ? `${format(weekDays[0], "MMM d")} – ${format(weekDays[6], "d, yyyy")}`
          : `${format(weekDays[0], "MMM d")} – ${format(weekDays[6], "MMM d, yyyy")}`
        : `${format(weekDays[0], "MMM d, yyyy")} – ${format(weekDays[6], "MMM d, yyyy")}`
      : viewMode === "month"
        ? format(anchorDate, "MMMM yyyy")
        : String(yearNum)

  const isCurrentUsagePeriod =
    viewMode === "week"
      ? isSameWeek(anchorDate, today, { weekStartsOn: 0 })
      : viewMode === "month"
        ? isSameMonth(anchorDate, today) && anchorDate.getFullYear() === today.getFullYear()
        : yearNum === today.getFullYear()

  const doseNotesByDay = useMemo(() => {
    const map = new Map<string, string[]>()
    const meta = medication?.item_metadata || {}
    const collect = (arr: any[]) => {
      for (const e of arr) {
        const ts = e?.timestamp || e
        const d = ts ? new Date(ts) : null
        if (!d || isNaN(d.getTime())) continue
        const r = typeof e?.reason === "string" && e.reason !== "Skipped" ? e.reason.trim() : ""
        const n = typeof e?.note === "string" ? e.note.trim() : ""
        const txt = [r, n].filter(Boolean).join(": ")
        if (!txt) continue
        const k = toDateKey(d)
        const list = map.get(k) || []
        list.push(txt)
        map.set(k, list)
      }
    }
    if (Array.isArray(meta.takenLog)) collect(meta.takenLog)
    if (Array.isArray(meta.skippedLog)) collect(meta.skippedLog)
    return map
  }, [medication])

  const selectedSummary = getDaySummary(selectedDate)

  const statusCellClasses = (status: DayUsageStatus) => {
    switch (status) {
      case "taken":
        return "bg-emerald-500/25 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/35"
      case "partial":
        return "bg-gradient-to-br from-emerald-500/25 to-amber-500/25 border-amber-400/50 text-amber-100 hover:from-emerald-500/35 hover:to-amber-500/35"
      case "skipped":
        return "bg-red-500/25 border-red-500/50 text-red-200 hover:bg-red-500/35"
      case "missed":
        return "bg-amber-500/15 border-amber-500/35 text-amber-200/90 hover:bg-amber-500/25"
      default:
        return "bg-white/[0.02] border-white/10 text-gray-400 hover:bg-white/[0.06]"
    }
  }

  const heatmapDotClasses = (status: DayUsageStatus) => {
    switch (status) {
      case "taken":
        return "bg-emerald-500"
      case "partial":
        return "bg-amber-400"
      case "skipped":
        return "bg-red-500"
      case "missed":
        return "bg-zinc-600"
      default:
        return "bg-white/[0.06]"
    }
  }

  const statusLabel = (status: DayUsageStatus) => {
    switch (status) {
      case "taken":
        return "Taken"
      case "partial":
        return "Partially taken"
      case "skipped":
        return "Skipped"
      case "missed":
        return "Missed / not logged"
      default:
        return "Not scheduled"
    }
  }

  return (
    <div
      className="fixed inset-0 z-[135] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Medication usage calendar for ${medication.title}`}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto custom-scrollbar bg-[#18181b] border border-white/10 rounded-2xl p-4 sm:p-5 shadow-2xl text-white space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-5 w-5 text-emerald-400 shrink-0" />
              <h3 className="text-base sm:text-lg font-bold text-white truncate">
                {medication.title} — Usage Calendar
              </h3>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              {[medication.item_metadata?.dosage, medication.item_metadata?.frequency]
                .filter(Boolean)
                .join(" • ") || "Dose adherence history"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <HealthTooltip content="How to log, edit, or delete medication dose times">
              <button
                type="button"
                onClick={() => setShowCalendarHelp((v) => !v)}
                aria-label="How to edit doses in usage calendar"
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  showCalendarHelp
                    ? "bg-cyan-500/20 border border-cyan-500/40 text-cyan-200"
                    : "bg-white/5 hover:bg-white/10 text-gray-300"
                }`}
              >
                <HelpCircle className="h-4 w-4 text-cyan-300" />
                <span className="hidden sm:inline">How to Edit</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Close usage calendar">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close usage calendar"
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Collapsible Quick Help Guide directly on the Calendar */}
        {showCalendarHelp && (
          <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-xs text-cyan-100 space-y-1.5">
            <div className="font-bold text-cyan-200 flex items-center justify-between">
              <span>How to Log or Edit Dose Dates &amp; Times</span>
              <button type="button" onClick={() => setShowCalendarHelp(false)} className="text-cyan-300 hover:text-white cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-200">
              <li><strong>Tap any date</strong> on the calendar to inspect or edit doses for that day in the bottom panel.</li>
              <li><strong>Log a missed or past dose:</strong> click <strong>+ Log Dose</strong> (or <strong>Log Taken</strong> on a Missed slot), pick the actual time you took it, and click <strong>Save</strong>.</li>
              <li><strong>Edit a wrong date or time:</strong> under <em>Logged Entries</em>, click the <strong>Pencil</strong> icon to adjust the exact date &amp; time without double-counting pills.</li>
              <li><strong>Undo a mistake:</strong> click the <strong>Trash</strong> icon to remove the entry and restore your pill count.</li>
            </ul>
          </div>
        )}

        {/* Controls: View Toggle + Period Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center bg-[#232329] border border-white/10 rounded-lg p-0.5">
            {(["week", "month", "year"] as UsageViewMode[]).map((mode) => (
              <HealthTooltip
                key={mode}
                content={
                  mode === "week"
                    ? "Show 7 days with each scheduled dose and status"
                    : mode === "month"
                      ? "Show full monthly calendar grid"
                      : "Show 12-month compact adherence heatmap"
                }
              >
                <button
                  type="button"
                  onClick={() => setViewMode(mode)}
                  aria-label={`Switch to ${mode} view`}
                  className={`h-8 px-3 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    viewMode === mode
                      ? "bg-purple-600 text-white"
                      : "text-gray-400 hover:text-white"
                  }`}
                >
                  {mode}
                </button>
              </HealthTooltip>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <HealthTooltip content={`Previous ${viewMode}`}>
              <button
                type="button"
                onClick={handlePrev}
                aria-label={`Previous ${viewMode}`}
                className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 inline-flex items-center justify-center text-gray-300 hover:text-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </HealthTooltip>
            <span className="text-xs sm:text-sm font-semibold text-white min-w-[125px] text-center">
              {periodTitle}
            </span>
            <HealthTooltip content={`Next ${viewMode}`}>
              <button
                type="button"
                onClick={handleNext}
                aria-label={`Next ${viewMode}`}
                className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 inline-flex items-center justify-center text-gray-300 hover:text-white cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </HealthTooltip>
            <HealthTooltip content={isCurrentUsagePeriod ? "Already on the current period" : "Jump back to today"}>
              <button
                type="button"
                onClick={handleToday}
                disabled={isCurrentUsagePeriod}
                aria-label="Jump to today"
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                  isCurrentUsagePeriod
                    ? "bg-white/5 border-white/10 text-gray-500 cursor-not-allowed opacity-50"
                    : "bg-purple-500/15 hover:bg-purple-500/25 border-purple-500/30 text-purple-200 cursor-pointer"
                }`}
              >
                Today
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Not-logged scheduled doses banner (one-tap Taken / Skipped / Ignore) */}
        {(() => {
          const unloggedSlots = getUnloggedScheduledSlots(medication?.item_metadata)
          if (unloggedSlots.length === 0) return null
          const visibleSlots = showAllUnlogged ? unloggedSlots : unloggedSlots.slice(0, 3)
          return (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <HealthTooltip content="Scheduled doses with no Taken or Skipped entry yet. Use one tap to mark Taken, Skipped, or Ignore.">
                  <span className="text-xs font-bold text-amber-300 inline-flex items-center gap-1.5 cursor-help">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {unloggedSlots.length} {unloggedSlots.length === 1 ? "dose" : "doses"} not logged
                  </span>
                </HealthTooltip>
                {unloggedSlots.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllUnlogged((v) => !v)}
                    className="text-[11px] font-semibold text-amber-200 hover:text-white underline cursor-pointer"
                  >
                    {showAllUnlogged ? "Show fewer" : `Show all ${unloggedSlots.length}`}
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {visibleSlots.map((slot) => (
                  <div
                    key={slot.key}
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 border border-white/5 text-xs"
                  >
                    <span className="text-gray-200 font-medium">
                      {slot.dateLabel} • {slot.timeLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {onAddLogEntry && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const idx = await onAddLogEntry("taken", slot.dateIso)
                              if (typeof idx === "number" && idx >= 0 && onEditLogEntry) {
                                setPendingNotePrompt({
                                  medId: medication.id,
                                  medTitle: medication.title || "Medication",
                                  logType: "taken",
                                  index: idx,
                                  timestamp: slot.dateIso,
                                })
                              }
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 font-semibold text-[11px] cursor-pointer"
                          >
                            Taken
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const idx = await onAddLogEntry("skipped", slot.dateIso)
                              if (typeof idx === "number" && idx >= 0 && onEditLogEntry) {
                                setPendingNotePrompt({
                                  medId: medication.id,
                                  medTitle: medication.title || "Medication",
                                  logType: "skipped",
                                  index: idx,
                                  timestamp: slot.dateIso,
                                })
                              }
                            }}
                            className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/35 text-red-300 font-semibold text-[11px] cursor-pointer"
                          >
                            Skipped
                          </button>
                        </>
                      )}
                      {onIgnoreSlot && (
                        <button
                          type="button"
                          onClick={() => onIgnoreSlot(slot.key)}
                          className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 font-semibold text-[11px] cursor-pointer"
                        >
                          Ignore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {/* Summary Banner */}
        {pendingNotePrompt && onEditLogEntry && (
          <MedDoseNotePromptBar
            pending={pendingNotePrompt}
            previousReasons={previousReasons}
            onSave={async (reason, note) => {
              await onEditLogEntry(
                pendingNotePrompt.logType,
                pendingNotePrompt.index,
                pendingNotePrompt.timestamp,
                reason,
                note
              )
              setPendingNotePrompt(null)
            }}
            onDismiss={() => setPendingNotePrompt(null)}
            compact
          />
        )}

        <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs sm:text-sm font-semibold text-emerald-300">{periodSummary}</span>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-gray-300">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" /> Taken
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-400 inline-block" /> Partial
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-500 inline-block" /> Skipped
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-zinc-600 border border-amber-500/40 inline-block" /> Missed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-white/10 border border-white/20 inline-block" /> Not scheduled
            </span>
          </div>
        </div>

        {/* WEEK VIEW */}
        {viewMode === "week" && (
          <div className="space-y-2">
            {weekDays.map((day) => {
              const summary = getDaySummary(day)
              const isSelected = isSameDay(day, selectedDate)
              const isTodayDay = isSameDay(day, today)
              return (
                <button
                  key={summary.dateKey}
                  type="button"
                  onClick={() => setSelectedDate(day)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-purple-500/15 border-purple-400/60"
                      : "bg-white/[0.02] border-white/10 hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">
                        {format(day, "EEE, MMM d")}
                      </span>
                      {isTodayDay && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-200 text-[10px] font-semibold">
                          Today
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-gray-300">
                      {summary.status === "partial"
                        ? `${summary.takenCount} of ${summary.scheduledCount} taken`
                        : statusLabel(summary.status)}
                    </span>
                  </div>
                  {summary.slots.length === 0 ? (
                    <p className="text-xs text-gray-500">Not scheduled</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {summary.slots.map((slot, idx) => (
                        <span
                          key={idx}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                            slot.status === "taken"
                              ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                              : slot.status === "skipped"
                                ? "bg-red-500/20 border-red-500/40 text-red-200"
                                : slot.status === "missed"
                                  ? "bg-amber-500/15 border-amber-500/35 text-amber-200"
                                  : "bg-white/5 border-white/15 text-gray-300"
                          }`}
                        >
                          {slot.status === "taken" && <Check className="h-3 w-3" />}
                          {slot.status === "skipped" && <Ban className="h-3 w-3" />}
                          {slot.status === "missed" && <AlertCircle className="h-3 w-3" />}
                          {slot.status === "upcoming" && <Clock className="h-3 w-3" />}
                          <span>{slot.timeStr || slot.label}</span>
                          {slot.loggedAt && (
                            <span className="opacity-80">({slot.loggedAt})</span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        )}

        {/* MONTH VIEW */}
        {viewMode === "month" && (
          <div>
            <div className="grid grid-cols-7 gap-1 mb-1">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-semibold text-gray-400 py-1"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthGridDays.map((day) => {
                const inMonth = isSameMonth(day, anchorDate)
                const summary = getDaySummary(day)
                const isSelected = isSameDay(day, selectedDate)
                const isTodayDay = isSameDay(day, today)
                const dayNotePreviews = doseNotesByDay.get(summary.dateKey) || []
                const previewTitle = dayNotePreviews.length > 0
                  ? dayNotePreviews[0].split(/\s+/).slice(0, 10).join(" ")
                  : ""
                return (
                  <button
                    key={summary.dateKey}
                    type="button"
                    onClick={() => setSelectedDate(day)}
                    title={previewTitle ? `Note: ${previewTitle}` : undefined}
                    aria-label={`${format(day, "MMMM d, yyyy")}: ${
                      summary.status === "partial"
                        ? `${summary.takenCount} of ${summary.scheduledCount} taken`
                        : statusLabel(summary.status)
                    }`}
                    className={`min-h-[52px] sm:min-h-[58px] p-1.5 rounded-lg border flex flex-col items-start justify-between transition-all cursor-pointer ${statusCellClasses(
                      summary.status
                    )} ${!inMonth ? "opacity-35" : ""} ${
                      isSelected ? "ring-2 ring-purple-400 ring-offset-1 ring-offset-[#18181b]" : ""
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-bold ${
                          isTodayDay ? "text-purple-300 underline" : ""
                        }`}
                      >
                        {format(day, "d")}
                      </span>
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        {dayNotePreviews.length > 0 && (
                          <StickyNote className="h-2.5 w-2.5 text-amber-300" aria-label="Has dose note" />
                        )}
                        {summary.status === "taken" && <Check className="h-3 w-3 text-emerald-300" />}
                        {summary.status === "skipped" && <Ban className="h-3 w-3 text-red-300" />}
                        {summary.status === "missed" && (
                          <AlertCircle className="h-3 w-3 text-amber-300/80" />
                        )}
                      </span>
                    </div>
                    <div className="text-[10px] leading-tight truncate w-full text-left opacity-90">
                      {summary.status === "partial"
                        ? `${summary.takenCount}/${summary.scheduledCount} taken`
                        : summary.takenCount > 1
                          ? `${summary.takenCount} taken`
                          : summary.status === "taken"
                            ? "Taken"
                            : summary.status === "skipped"
                              ? "Skipped"
                              : summary.status === "missed"
                                ? "Missed"
                                : ""}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* YEAR VIEW (12-month compact heatmap) */}
        {viewMode === "year" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {yearMonths.map((monthDate) => {
              const mStart = startOfMonth(monthDate)
              const mEnd = endOfMonth(monthDate)
              const pad = mStart.getDay()
              const daysInM: Date[] = []
              for (let cur = mStart; !isAfter(cur, mEnd); cur = addDays(cur, 1)) {
                daysInM.push(cur)
              }
              return (
                <div
                  key={monthDate.getMonth()}
                  className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setAnchorDate(monthDate)
                        setViewMode("month")
                      }}
                      className="text-xs font-bold text-gray-200 hover:text-purple-300 transition-colors cursor-pointer"
                    >
                      {format(monthDate, "MMM")}
                    </button>
                    <span className="text-[10px] text-gray-500">
                      {daysInM.reduce((acc, d) => acc + getDaySummary(d).takenCount, 0)} taken
                    </span>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: pad }).map((_, idx) => (
                      <span key={`p-${idx}`} className="h-3 w-3" />
                    ))}
                    {daysInM.map((day) => {
                      const summary = getDaySummary(day)
                      const isSelected = isSameDay(day, selectedDate)
                      return (
                        <button
                          key={summary.dateKey}
                          type="button"
                          onClick={() => setSelectedDate(day)}
                          title={`${format(day, "MMM d, yyyy")}: ${
                            summary.status === "partial"
                              ? `${summary.takenCount} of ${summary.scheduledCount} taken`
                              : statusLabel(summary.status)
                          }`}
                          aria-label={`${format(day, "MMM d, yyyy")}: ${statusLabel(summary.status)}`}
                          className={`h-3 w-3 rounded-[3px] transition-transform hover:scale-125 cursor-pointer ${heatmapDotClasses(
                            summary.status
                          )} ${isSelected ? "ring-2 ring-purple-400" : ""}`}
                        />
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Selected Day Details Panel */}
        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-bold text-white">
              {format(selectedDate, "EEEE, MMMM d, yyyy")}
            </h4>
            <span className="text-xs font-semibold text-purple-300">
              {selectedSummary.status === "partial"
                ? `${selectedSummary.takenCount} of ${selectedSummary.scheduledCount} taken`
                : statusLabel(selectedSummary.status)}
            </span>
            {onAddLogEntry && (
              <HealthTooltip content="Log a Taken or Skipped dose with its exact time on the selected date">
                <button
                  type="button"
                  onClick={() => {
                    const defaultTimes = getExpectedDoseTimesForMed(medication?.item_metadata)
                    const pad = (n: number) => String(n).padStart(2, "0")
                    const fallbackTime =
                      defaultTimes.length > 0
                        ? `${pad(defaultTimes[0].hh)}:${pad(defaultTimes[0].mm)}`
                        : toLocalTimeInput(new Date())
                    setNewLogType("taken")
                    setNewLogTime(fallbackTime)
                    setAddingOnDay((v) => !v)
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold cursor-pointer ml-auto"
                >
                  <Plus className="h-3 w-3" /> Log Dose
                </button>
              </HealthTooltip>
            )}
          </div>

          {/* Inline Log Dose on Selected Calendar Day */}
          {addingOnDay && onAddLogEntry && (
            <div className="p-2.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Dose status"
                value={newLogType}
                onChange={(e) => setNewLogType(e.target.value as "taken" | "skipped")}
                className="h-8 px-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white"
              >
                <option value="taken">Taken</option>
                <option value="skipped">Skipped</option>
              </select>
              <span className="text-gray-400 text-[11px]">{format(selectedDate, "MMM d, yyyy")} at</span>
              <input
                type="time"
                aria-label="Time taken"
                value={newLogTime}
                onChange={(e) => setNewLogTime(e.target.value)}
                className="h-8 px-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  const [hh, mm] = (newLogTime || "09:00").split(":").map((n) => parseInt(n, 10))
                  const dt = new Date(
                    selectedDate.getFullYear(),
                    selectedDate.getMonth(),
                    selectedDate.getDate(),
                    Number.isNaN(hh) ? 9 : hh,
                    Number.isNaN(mm) ? 0 : mm,
                    0
                  )
                  const idx = await onAddLogEntry(newLogType, dt.toISOString())
                  setAddingOnDay(false)
                  if (typeof idx === "number" && idx >= 0 && onEditLogEntry) {
                    setPendingNotePrompt({
                      medId: medication.id,
                      medTitle: medication.title || "Medication",
                      logType: newLogType,
                      index: idx,
                      timestamp: dt.toISOString(),
                    })
                  }
                }}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" /> Save
              </button>
              <button
                type="button"
                onClick={() => setAddingOnDay(false)}
                className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {selectedSummary.slots.length === 0 ? (
            <p className="text-xs text-gray-400">
              {asNeeded
                ? "No as-needed doses logged on this day."
                : "No doses scheduled or logged on this day."}
            </p>
          ) : (
            <div className="space-y-1.5">
              {selectedSummary.slots.map((slot, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 border border-white/5 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-gray-200">{slot.label}</span>
                    {slot.timeStr && (
                      <span className="text-gray-400">Scheduled {slot.timeStr}</span>
                    )}
                    {slot.detail && (
                      <span className="text-gray-500 truncate">• {slot.detail}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        slot.status === "taken"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : slot.status === "skipped"
                            ? "bg-red-500/20 text-red-300"
                            : slot.status === "missed"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-white/10 text-gray-300"
                      }`}
                    >
                      {slot.status === "taken"
                        ? `Taken${slot.loggedAt ? ` at ${slot.loggedAt}` : ""}`
                        : slot.status === "skipped"
                          ? `Skipped${slot.loggedAt ? ` at ${slot.loggedAt}` : ""}`
                          : slot.status === "missed"
                            ? "Missed / not logged"
                            : "Upcoming"}
                    </span>
                    {onAddLogEntry && (slot.status === "missed" || slot.status === "upcoming") && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewLogType("taken")
                          const defaultTimes = getExpectedDoseTimesForMed(medication?.item_metadata)
                          const pad = (n: number) => String(n).padStart(2, "0")
                          const slotT = defaultTimes[idx] || defaultTimes[0]
                          setNewLogTime(slotT ? `${pad(slotT.hh)}:${pad(slotT.mm)}` : toLocalTimeInput(new Date()))
                          setAddingOnDay(true)
                        }}
                        className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold cursor-pointer"
                      >
                        Log Taken
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Logged Entries for Selected Day — Edit Date/Time or Delete directly in Calendar */}
          {(() => {
            const meta = medication?.item_metadata || {}
            const dayKey = toDateKey(selectedDate)
            const dayLogs: Array<{
              logType: "taken" | "skipped"
              index: number
              timestamp: string
              dateObj: Date
              reason?: string
              note?: string
            }> = []
            ;(Array.isArray(meta.takenLog) ? meta.takenLog : []).forEach((e: any, index: number) => {
              const ts = e?.timestamp || e
              if (!ts) return
              const d = new Date(ts)
              if (!Number.isNaN(d.getTime()) && toDateKey(d) === dayKey) {
                dayLogs.push({
                  logType: "taken",
                  index,
                  timestamp: String(ts),
                  dateObj: d,
                  reason: typeof e?.reason === "string" ? e.reason.trim() : "",
                  note: typeof e?.note === "string" ? e.note.trim() : "",
                })
              }
            })
            ;(Array.isArray(meta.skippedLog) ? meta.skippedLog : []).forEach((e: any, index: number) => {
              const ts = e?.timestamp || e
              if (!ts) return
              const d = new Date(ts)
              if (!Number.isNaN(d.getTime()) && toDateKey(d) === dayKey) {
                const rawR = typeof e?.reason === "string" ? e.reason.trim() : ""
                dayLogs.push({
                  logType: "skipped",
                  index,
                  timestamp: String(ts),
                  dateObj: d,
                  reason: rawR && rawR !== "Skipped" ? rawR : "",
                  note: typeof e?.note === "string" ? e.note.trim() : "",
                })
              }
            })
            if (dayLogs.length === 0 || (!onEditLogEntry && !onDeleteLogEntry)) return null
            return (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Logged Entries on {format(selectedDate, "MMM d")} ({dayLogs.length})
                </div>
                {dayLogs.map((entry) => {
                  const key = `${entry.logType}-${entry.index}-${entry.timestamp}`
                  const isEditing = editingEntryKey === key
                  const hasNote = Boolean(entry.reason || entry.note)
                  return (
                    <div
                      key={key}
                      className="flex flex-col gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              entry.logType === "taken"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-red-500/20 text-red-300"
                            }`}
                          >
                            {entry.logType === "taken" ? "Taken" : "Skipped"}
                          </span>
                          <span className="text-gray-200">{format(entry.dateObj, "MMM d, yyyy 'at' h:mm a")}</span>
                          {hasNote && !isEditing && (
                            <StickyNote className="h-3 w-3 text-amber-300 shrink-0" aria-label="Has reason or note" />
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!editDateTimeVal || !onEditLogEntry) return
                                  await onEditLogEntry(
                                    entry.logType,
                                    entry.index,
                                    new Date(editDateTimeVal).toISOString(),
                                    editReasonVal.trim(),
                                    editNoteVal.trim()
                                  )
                                  setEditingEntryKey(null)
                                }}
                                className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                                title="Save dose entry"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingEntryKey(null)}
                                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 cursor-pointer"
                                title="Cancel"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              {onEditLogEntry && (
                                <HealthTooltip content="Edit date, time, reason, or note (keeps pill count accurate)">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingEntryKey(key)
                                      setEditDateTimeVal(toLocalDateTimeInput(entry.dateObj))
                                      setEditReasonVal(entry.reason || "")
                                      setEditNoteVal(entry.note || "")
                                    }}
                                    className="p-1.5 rounded-lg hover:bg-blue-500/20 text-gray-400 hover:text-blue-300 cursor-pointer"
                                    aria-label="Edit date, reason, and note"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                </HealthTooltip>
                              )}
                              {onDeleteLogEntry && (
                                <HealthTooltip content="Delete this dose entry and restore pill count">
                                  <button
                                    type="button"
                                    onClick={() => onDeleteLogEntry(entry.logType, entry.index)}
                                    className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-400 hover:text-red-400 cursor-pointer"
                                    aria-label="Delete log entry"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </HealthTooltip>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      {isEditing ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1">
                          <input
                            type="datetime-local"
                            aria-label="Edit dose date and time"
                            value={editDateTimeVal}
                            onChange={(e) => setEditDateTimeVal(e.target.value)}
                            className="h-8 px-2 rounded-lg bg-black/60 border border-cyan-500/50 text-xs text-white"
                          />
                          <SmartSelect
                            fieldKey="med_dose_reason"
                            value={editReasonVal}
                            onChange={setEditReasonVal}
                            previousValues={previousReasons}
                            placeholder="Reason (optional)..."
                            compact
                            allowClear
                          />
                          <input
                            type="text"
                            aria-label="Edit dose note"
                            placeholder="Note (optional)..."
                            value={editNoteVal}
                            onChange={(e) => setEditNoteVal(e.target.value)}
                            className="h-8 px-2.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white"
                          />
                        </div>
                      ) : hasNote ? (
                        <div className="pl-2 border-l-2 border-amber-500/40 text-[11px] text-amber-100/90 space-y-0.5">
                          {entry.reason && <div className="font-semibold text-amber-200">{entry.reason}</div>}
                          {entry.note && <div className="text-gray-200 whitespace-pre-wrap">{entry.note}</div>}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </div>

        {/* Footer Note */}
        <p className="text-[11px] text-gray-400 flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 text-gray-500 shrink-0" />
          History starts from when you began logging doses in the app.
        </p>
      </div>
    </div>
  )
}
