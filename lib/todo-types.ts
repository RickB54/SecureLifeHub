export type TodoStatus = "open" | "completed"
export type TodoPriority = "none" | "low" | "medium" | "high"

export interface TodoSubtask {
  id: string
  title: string
  done: boolean
}

export interface TodoRecurrence {
  freq: "daily" | "weekly" | "monthly" | "yearly"
  interval: number
}

export interface TodoList {
  id: string
  user_id: string
  name: string
  color?: string | null
  icon?: string | null
  sort_order: number
  is_default: boolean
  created_at: string
  updated_at: string
}

export interface TodoTag {
  id: string
  user_id: string
  name: string
  color?: string | null
  created_at: string
  updated_at: string
}

export interface TodoItem {
  id: string
  user_id: string
  list_id: string | null
  title: string
  notes: string | null
  status: TodoStatus
  priority: TodoPriority
  is_starred: boolean
  due_date: string | null // YYYY-MM-DD
  due_time: string | null // HH:MM
  reminder_at: string | null
  reminded_at: string | null
  recurrence: TodoRecurrence | null
  tag_ids: string[]
  subtasks: TodoSubtask[]
  sort_order: number
  completed_at: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export interface TodoDraft {
  list_id?: string | null
  title: string
  notes?: string | null
  priority?: TodoPriority
  is_starred?: boolean
  due_date?: string | null
  due_time?: string | null
  reminder_at?: string | null
  recurrence?: TodoRecurrence | null
  tag_ids?: string[]
  subtasks?: TodoSubtask[]
}

export type TodoViewId = "today" | "upcoming" | "overdue" | "all" | "completed" | "starred" | "trash"

export function getTodayLocalYMD(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function isTodoOverdue(t: TodoItem, todayYmd = getTodayLocalYMD()): boolean {
  if (t.status !== "open" || !t.due_date || t.deleted_at) return false
  return t.due_date < todayYmd
}

export function isTodoDueToday(t: TodoItem, todayYmd = getTodayLocalYMD()): boolean {
  if (t.status !== "open" || !t.due_date || t.deleted_at) return false
  return t.due_date === todayYmd
}

export function isTodoUpcoming(t: TodoItem, todayYmd = getTodayLocalYMD()): boolean {
  if (t.status !== "open" || !t.due_date || t.deleted_at) return false
  return t.due_date > todayYmd
}

export function computeNextRecurrenceDate(
  baseYmd: string | null,
  rec: TodoRecurrence
): string {
  const start = baseYmd && /^\d{4}-\d{2}-\d{2}$/.test(baseYmd) ? baseYmd : getTodayLocalYMD()
  const [y, m, d] = start.split("-").map(Number)
  const dt = new Date(y, m - 1, d)
  const step = Math.max(1, Number(rec.interval) || 1)
  if (rec.freq === "daily") dt.setDate(dt.getDate() + step)
  else if (rec.freq === "weekly") dt.setDate(dt.getDate() + step * 7)
  else if (rec.freq === "monthly") dt.setMonth(dt.getMonth() + step)
  else if (rec.freq === "yearly") dt.setFullYear(dt.getFullYear() + step)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`
}

export function formatTodoDueLabel(dueDate?: string | null, dueTime?: string | null): string {
  if (!dueDate) return ""
  const today = getTodayLocalYMD()
  let dateLabel = dueDate
  if (dueDate === today) {
    dateLabel = "Today"
  } else {
    const [y, m, d] = dueDate.split("-").map(Number)
    if (y && m && d) {
      const dt = new Date(y, m - 1, d)
      dateLabel = dt.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    }
  }
  if (dueTime) {
    const [hh, mm] = dueTime.split(":").map(Number)
    if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
      const ampm = hh >= 12 ? "PM" : "AM"
      const h12 = hh % 12 || 12
      return `${dateLabel} · ${h12}:${String(mm).padStart(2, "0")} ${ampm}`
    }
  }
  return dateLabel
}
