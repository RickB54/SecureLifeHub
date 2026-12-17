// Pure timezone-safe Health Appointment filtering & Dashboard Coming Up helpers
// (no React/Supabase imports, unit-testable in Node).

export interface DashboardAppointmentItem {
  id: string
  title: string
  dateRaw: string
  dateKey: string // local YYYY-MM-DD (no UTC shift)
  timeLabel: string // e.g. "2:30 PM" or "All day"
  friendlyDate: string // e.g. "Today", "Tomorrow", "Thu, Dec 18"
  isToday: boolean
  isTomorrow: boolean
  daysAway: number
  status: string
  doctor: string
  sortTs: number
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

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

    upcoming.push({
      id: id || `${dateKey}-${r.title || "appt"}`,
      title: String(r.title || meta.doctor || "Appointment").trim(),
      dateRaw,
      dateKey,
      timeLabel,
      friendlyDate,
      isToday,
      isTomorrow,
      daysAway,
      status: String(meta.status || r.status || "Scheduled").trim(),
      doctor: String(meta.doctor || "").trim(),
      sortTs,
    })
  }

  upcoming.sort((a, b) => a.sortTs - b.sortTs || a.title.localeCompare(b.title))
  return {
    todayAppointments: upcoming.filter((a) => a.isToday),
    upcomingAppointments: upcoming,
  }
}
