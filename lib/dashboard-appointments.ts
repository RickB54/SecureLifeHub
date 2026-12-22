// Pure timezone-safe Health Appointment filtering & Dashboard Coming Up helpers
// (no React/Supabase imports, unit-testable in Node).

function isLikelyMedGoogleEvent(ev: any): boolean {
  if (!ev) return false
  if (ev.extendedProperties?.private?.slhMedEvent === "true") return true
  const text = `${ev.summary || ""} ${ev.description || ""}`.toLowerCase()
  return (
    /^taken:\s*/i.test(String(ev.summary || "").trim()) ||
    text.includes("medication") ||
    text.includes("pill box") ||
    text.includes("pillbox") ||
    text.includes("(refill)") ||
    text.includes("refill due") ||
    text.includes("next dose") ||
    text.includes("skipped:")
  )
}

export interface DashboardAppointmentItem {
  id: string
  title: string
  shortTitle: string
  compactLine: string
  dateRaw: string
  dateKey: string // local YYYY-MM-DD (no UTC shift)
  timeLabel: string // e.g. "2:30 PM" or "All day"
  compactTime: string // e.g. "2:30p" or ""
  friendlyDate: string // e.g. "Today", "Tomorrow", "Thu, Dec 18"
  compactDate: string // e.g. "Thu 12/17"
  isToday: boolean
  isTomorrow: boolean
  daysAway: number
  status: string
  doctor: string
  source: "health" | "google" | "local"
  googleEventId?: string | null
  sortTs: number
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/**
 * Smartly abbreviates appointment/event titles for narrow phone rows:
 * drops "Dr.", middle initials ("P."), and credentials ("M.D.", "DO", "Ph.D.", "NP", "PA-C", etc.),
 * then truncates with an ellipsis after `maxLen` characters (~22).
 */
export function abbreviateDashboardTitle(rawTitle: string, maxLen: number = 22): string {
  let s = String(rawTitle || "").trim()
  if (!s) return "Appointment"
  // Drop leading "Dr." / "Dr "
  s = s.replace(/^dr\.?\s+/i, "")
  // Drop trailing credentials like M.D., MD, D.O., Ph.D., NP, PA-C, DDS, RN, APRN
  s = s.replace(/,?\s*\b(?:M\.?D\.?|D\.?O\.?|Ph\.?D\.?|N\.?P\.?|P\.?A\.?-?C?|D\.?D\.?S\.?|D\.?M\.?D\.?|R\.?N\.?|A\.?P\.?R\.?N\.?|F\.?A\.?C\.?S\.?)\b\.?/gi, "")
  // Drop standalone middle initials between words (e.g. "Thomas P. Pappavaselio" -> "Thomas Pappavaselio")
  s = s.replace(/\s+[A-Z]\.?\s+(?=[A-Z][a-z])/g, " ")
  s = s.replace(/\s{2,}/g, " ").replace(/,\s*$/, "").trim()
  if (s.length <= maxLen) return s
  return `${s.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`
}

export function formatCompactTimeShort(timeLabel: string): string {
  const m = String(timeLabel || "").match(/^(\d{1,2}:\d{2})\s*(AM|PM)$/i)
  if (!m) return ""
  return `${m[1]}${m[2].toLowerCase().startsWith("p") ? "p" : "a"}`
}

export function formatCompactDateShort(dateKey: string): string {
  const parts = String(dateKey || "").split("-").map(Number)
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateKey
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  return `${SHORT_DAYS[d.getDay()]} ${parts[1]}/${parts[2]}`
}

export function toLocalYmdString(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/**
 * Extracts local YYYY-MM-DD without UTC shifting evening times into the next/previous day.
 */
export function extractAppointmentLocalDateKey(raw?: string | null): string {
  if (!raw) return ""
  const s = String(raw).trim()
  // Local ISO without Z/offset or date-only (e.g. "2026-12-17" or "2026-12-17T19:30")
  if (/^\d{4}-\d{2}-\d{2}(?:$|[T ]\d{1,2}:\d{2}(?::\d{2})?$)/.test(s)) {
    return s.slice(0, 10)
  }
  // Full ISO with timezone offset / Z: convert to local calendar date
  const dt = new Date(s)
  if (!Number.isNaN(dt.getTime())) {
    return toLocalYmdString(dt)
  }
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ""
}

export function extractAppointmentTimeLabel(raw?: string | null): { label: string; minutesOfDay: number } {
  if (!raw) return { label: "All day", minutesOfDay: 0 }
  const s = String(raw).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return { label: "All day", minutesOfDay: 0 }
  }
  const localTimeMatch = s.match(/^\d{4}-\d{2}-\d{2}[T ](\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (localTimeMatch) {
    const hh = Number(localTimeMatch[1])
    const mm = Number(localTimeMatch[2])
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      const ampm = hh >= 12 ? "PM" : "AM"
      const h12 = hh % 12 === 0 ? 12 : hh % 12
      return { label: `${h12}:${String(mm).padStart(2, "0")} ${ampm}`, minutesOfDay: hh * 60 + mm }
    }
  }
  const dt = new Date(s)
  if (!Number.isNaN(dt.getTime())) {
    const hh = dt.getHours()
    const mm = dt.getMinutes()
    const ampm = hh >= 12 ? "PM" : "AM"
    const h12 = hh % 12 === 0 ? 12 : hh % 12
    return { label: `${h12}:${String(mm).padStart(2, "0")} ${ampm}`, minutesOfDay: hh * 60 + mm }
  }
  return { label: "All day", minutesOfDay: 0 }
}

export function isHealthAppointmentRecord(r: any): boolean {
  if (!r) return false
  const meta = r.item_metadata || {}
  if (meta.archived === true || r.is_archived === true) return false
  const cat = String(r.category || "").toLowerCase().trim()
  const type = String(r.type || "").toLowerCase().trim()
  const metaType = String(meta.type || meta.recordType || "").toLowerCase().trim()
  return (
    metaType === "appointment" ||
    type === "appointment" ||
    cat === "appointments" ||
    meta.isAppointment === true ||
    meta.is_appointment === true
  )
}

export function isAppointmentStatusActive(r: any): boolean {
  const raw = String(r?.item_metadata?.status || r?.status || "Scheduled").toLowerCase().trim()
  return raw !== "cancelled" && raw !== "canceled" && raw !== "completed" && raw !== "done" && raw !== "no-show"
}

export function getUpcomingDashboardAppointments(
  records: any[],
  windowDays: number = 14,
  now: Date = new Date()
): {
  todayAppointments: DashboardAppointmentItem[]
  upcomingAppointments: DashboardAppointmentItem[]
} {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayKey = toLocalYmdString(today)
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  const tomorrowKey = toLocalYmdString(tomorrow)
  const endDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + Math.max(1, windowDays))
  const endKey = toLocalYmdString(endDate)

  const seen = new Set<string>()
  const upcoming: DashboardAppointmentItem[] = []

  for (const r of records || []) {
    if (!isHealthAppointmentRecord(r)) continue
    if (!isAppointmentStatusActive(r)) continue
    const id = String(r.id || "")
    if (id && seen.has(id)) continue

    const meta = r.item_metadata || {}
    const dateRaw = String(meta.date || meta.appointmentDate || r.date || "").trim()
    if (!dateRaw) continue

    const dateKey = extractAppointmentLocalDateKey(dateRaw)
    if (!dateKey || dateKey < todayKey || dateKey > endKey) continue

    if (id) seen.add(id)

    const [y, m, d] = dateKey.split("-").map(Number)
    const localDay = new Date(y, (m || 1) - 1, d || 1)
    const daysAway = Math.round(
      (Date.UTC(y, (m || 1) - 1, d || 1) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
        86400000
    )
    const isToday = dateKey === todayKey
    const isTomorrow = dateKey === tomorrowKey
    const friendlyDate = isToday
      ? "Today"
      : isTomorrow
        ? "Tomorrow"
        : `${SHORT_DAYS[localDay.getDay()]}, ${SHORT_MONTHS[(m || 1) - 1]} ${d}`

    const { label: timeLabel, minutesOfDay } = extractAppointmentTimeLabel(dateRaw)
    const sortTs = localDay.getTime() + minutesOfDay * 60_000
    const title = String(r.title || meta.doctor || "Appointment").trim()
    const shortTitle = abbreviateDashboardTitle(title, 22)
    const compactDate = formatCompactDateShort(dateKey)
    const compactTime = formatCompactTimeShort(timeLabel)
    const compactLine = [compactDate, compactTime, shortTitle].filter(Boolean).join(" ")

    upcoming.push({
      id: id || `${dateKey}-${title}`,
      title,
      shortTitle,
      compactLine,
      dateRaw,
      dateKey,
      timeLabel,
      compactTime,
      friendlyDate,
      compactDate,
      isToday,
      isTomorrow,
      daysAway,
      status: String(meta.status || r.status || "Scheduled").trim(),
      doctor: String(meta.doctor || "").trim(),
      source: "health",
      googleEventId: meta.google_event_id || meta.googleEventId || null,
      sortTs,
    })
  }

  upcoming.sort((a, b) => a.sortTs - b.sortTs || a.title.localeCompare(b.title))
  return {
    todayAppointments: upcoming.filter((a) => a.isToday),
    upcomingAppointments: upcoming,
  }
}

/**
 * Merges Health Hub appointments AND Google Calendar events within `windowDays`,
 * using local dates, excluding cancelled/completed and medication events,
 * and deduplicating when the same item exists in both sources.
 */
export function mergeDashboardUpcomingAppointments(
  healthRecords: any[],
  googleEvents: any[],
  windowDays: number = 14,
  now: Date = new Date(),
  localCalendarEvents: any[] = [],
  hideAllDetails: boolean = false
): {
  todayAppointments: DashboardAppointmentItem[]
  upcomingAppointments: DashboardAppointmentItem[]
} {
  const base = getUpcomingDashboardAppointments(healthRecords, windowDays, now)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayKey = toLocalYmdString(today)
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  const tomorrowKey = toLocalYmdString(tomorrow)
  const endDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + Math.max(1, windowDays))
  const endKey = toLocalYmdString(endDate)

  const merged = [...base.upcomingAppointments]
  const seenGoogleIds = new Set<string>(
    merged.map((a) => String(a.googleEventId || "")).filter(Boolean)
  )
  const seenDayTitle = new Set<string>(
    merged.map((a) => `${a.dateKey}::${a.shortTitle.toLowerCase().slice(0, 14)}`)
  )

  for (const ev of googleEvents || []) {
    if (!ev) continue
    const status = String(ev.status || "confirmed").toLowerCase().trim()
    if (status === "cancelled" || status === "canceled" || status === "completed") continue
    const summary = String(ev.summary || "").trim()
    if (!summary) continue
    if (/^cancelled\b/i.test(summary)) continue
    // Never include medication events in Dashboard appointments
    if (isLikelyMedGoogleEvent(ev)) continue

    const calName = String(ev.calendarName || "").toLowerCase()
    if (calName.includes("holiday") || calName.includes("birthday")) continue

    const evId = String(ev.id || "")
    if (evId && seenGoogleIds.has(evId)) continue

    const startRaw = String(ev.start?.dateTime || ev.start?.date || "").trim()
    if (!startRaw) continue
    const dateKey = extractAppointmentLocalDateKey(startRaw)
    if (!dateKey || dateKey < todayKey || dateKey > endKey) continue

    const shortTitle = abbreviateDashboardTitle(summary, 22)
    const dedupeKey = `${dateKey}::${shortTitle.toLowerCase().slice(0, 14)}`
    if (seenDayTitle.has(dedupeKey)) continue
    seenDayTitle.add(dedupeKey)
    if (evId) seenGoogleIds.add(evId)

    const [y, m, d] = dateKey.split("-").map(Number)
    const localDay = new Date(y, (m || 1) - 1, d || 1)
    const daysAway = Math.round(
      (Date.UTC(y, (m || 1) - 1, d || 1) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
        86400000
    )
    const isToday = dateKey === todayKey
    const isTomorrow = dateKey === tomorrowKey
    const friendlyDate = isToday
      ? "Today"
      : isTomorrow
        ? "Tomorrow"
        : `${SHORT_DAYS[localDay.getDay()]}, ${SHORT_MONTHS[(m || 1) - 1]} ${d}`

    const isAllDay = Boolean(ev.start?.date && !ev.start?.dateTime)
    const { label: timeLabel, minutesOfDay } = isAllDay
      ? { label: "All day", minutesOfDay: 0 }
      : extractAppointmentTimeLabel(startRaw)
    const sortTs = localDay.getTime() + minutesOfDay * 60_000
    const compactDate = formatCompactDateShort(dateKey)
    const compactTime = formatCompactTimeShort(timeLabel)
    const compactLine = [compactDate, compactTime, shortTitle].filter(Boolean).join(" ")

    merged.push({
      id: evId || `${dateKey}-${summary}`,
      title: summary,
      shortTitle,
      compactLine,
      dateRaw: startRaw,
      dateKey,
      timeLabel,
      compactTime,
      friendlyDate,
      compactDate,
      isToday,
      isTomorrow,
      daysAway,
      status: "Scheduled",
      doctor: "",
      source: "google",
      googleEventId: evId || null,
      sortTs,
    })
  }

  // Merge user's Local Calendar events (labeled "Local", honoring hideAllDetails)
  for (const loc of localCalendarEvents || []) {
    if (!loc || !loc.start_at) continue
    const rawTitle = String(loc.title || "Local event").trim()
    if (!rawTitle) continue
    const startRaw = String(loc.start_at).trim()
    const dateKey = extractAppointmentLocalDateKey(startRaw)
    if (!dateKey || dateKey < todayKey || dateKey > endKey) continue

    const displayTitle = hideAllDetails ? "Local event" : rawTitle
    const shortTitle = abbreviateDashboardTitle(displayTitle, 22)
    const [y, m, d] = dateKey.split("-").map(Number)
    const localDay = new Date(y, (m || 1) - 1, d || 1)
    const daysAway = Math.round(
      (Date.UTC(y, (m || 1) - 1, d || 1) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
        86400000
    )
    const isToday = dateKey === todayKey
    const isTomorrow = dateKey === tomorrowKey
    const friendlyDate = isToday
      ? "Today"
      : isTomorrow
        ? "Tomorrow"
        : `${SHORT_DAYS[localDay.getDay()]}, ${SHORT_MONTHS[(m || 1) - 1]} ${d}`

    const isAllDay = Boolean(loc.all_day) || /^\d{4}-\d{2}-\d{2}$/.test(startRaw)
    const { label: timeLabel, minutesOfDay } = isAllDay
      ? { label: "All day", minutesOfDay: 0 }
      : extractAppointmentTimeLabel(startRaw)
    const sortTs = localDay.getTime() + minutesOfDay * 60_000
    const compactDate = formatCompactDateShort(dateKey)
    const compactTime = formatCompactTimeShort(timeLabel)
    const compactLine = [compactDate, compactTime, `Local: ${shortTitle}`].filter(Boolean).join(" ")

    merged.push({
      id: `local-${loc.id || `${dateKey}-${rawTitle}`}`,
      title: displayTitle,
      shortTitle,
      compactLine,
      dateRaw: startRaw,
      dateKey,
      timeLabel,
      compactTime,
      friendlyDate,
      compactDate,
      isToday,
      isTomorrow,
      daysAway,
      status: "Local",
      doctor: "Local",
      source: "local",
      googleEventId: null,
      sortTs,
    })
  }

  merged.sort((a, b) => a.sortTs - b.sortTs || a.title.localeCompare(b.title))
  return {
    todayAppointments: merged.filter((a) => a.isToday),
    upcomingAppointments: merged,
  }
}
