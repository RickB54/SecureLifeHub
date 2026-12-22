"use client"

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  LayoutDashboard,
  HelpCircle,
  Plus,
  CheckCircle2,
  Circle,
  Star,
  Trash2,
  RotateCcw,
  Pencil,
  Calendar,
  Clock,
  AlertCircle,
  Inbox,
  ListTodo,
  FolderPlus,
  X,
  Check,
  Flag,
  Menu,
  ChevronRight,
  Search,
  Tag,
  Repeat,
  Bell,
  BellRing,
  GripVertical,
  CheckSquare,
  Square,
  FilterX,
  RefreshCw,
  Settings,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { loadLocalCalendarSettings } from "@/lib/calendar-section-config"
import {
  DEFAULT_GOOGLE_TASKS_SETTINGS,
  formatSyncSummaryLine,
  loadGoogleTasksSettings,
  saveGoogleTasksSettings,
  shouldAutoSyncOnOpen,
  type GoogleTasksSyncSettings,
} from "@/lib/google-tasks-helpers"
import {
  GoogleTasksSyncModal,
  type GoogleTaskListOption,
} from "./GoogleTasksSyncModal"
import {
  bulkUpdateTodos,
  clearTodoCaches,
  createTodoItem,
  createTodoList,
  createTodoTag,
  deleteTodoList,
  deleteTodoTag,
  emptyTodoTrash,
  listTodoItems,
  listTodoLists,
  listTodoTags,
  permanentDeleteTodoItems,
  persistTodoSortOrders,
  pruneExpiredTodoTrash,
  renameTodoList,
  restoreTodoItems,
  softDeleteTodoItems,
  toggleTodoComplete,
  updateTodoItem,
} from "@/lib/todo-service"
import {
  formatTodoDueLabel,
  getTodayLocalYMD,
  isTodoDueToday,
  isTodoOverdue,
  isTodoUpcoming,
  type TodoDraft,
  type TodoItem,
  type TodoList,
  type TodoPriority,
  type TodoRecurrence,
  type TodoSubtask,
  type TodoTag,
  type TodoViewId,
} from "@/lib/todo-types"

interface TodoAppProps {
  onBack?: () => void
  onOpenHelp?: (topicId?: string) => void
  setActivePage?: (page: string) => void
}

type TodoSortMode = "manual" | "due_asc" | "priority_desc" | "title_asc" | "created_desc"

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
}

const PRIORITY_STYLES: Record<TodoPriority, { label: string; cls: string }> = {
  none: { label: "None", cls: "text-slate-400 border-slate-700 bg-slate-900" },
  low: { label: "Low", cls: "text-sky-300 border-sky-500/40 bg-sky-500/15" },
  medium: { label: "Medium", cls: "text-amber-300 border-amber-500/40 bg-amber-500/15" },
  high: { label: "High", cls: "text-rose-300 border-rose-500/40 bg-rose-500/15" },
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function TodoApp({ onBack, onOpenHelp, setActivePage }: TodoAppProps) {
  const router = useRouter()
  const { user, session } = useAuth()
  const userId = user?.id || ""
  const accessToken = session?.access_token || ""

  // Google Tasks Sync state (opt-in, zero polling, no errors for unconnected users)
  const [allowGoogleTasks, setAllowGoogleTasks] = useState(true)
  const [gtasksConnected, setGtasksConnected] = useState(false)
  const [gtasksExpired, setGtasksExpired] = useState(false)
  const [gtasksBusy, setGtasksBusy] = useState(false)
  const [gtasksSyncing, setGtasksSyncing] = useState(false)
  const [gtasksError, setGtasksError] = useState<string | null>(null)
  const [gtasksSummary, setGtasksSummary] = useState<string | null>(null)
  const [gtasksPendingDeletes, setGtasksPendingDeletes] = useState<
    Array<{ side: "google" | "slh"; title: string }>
  >([])
  const [gtasksGoogleLists, setGtasksGoogleLists] = useState<GoogleTaskListOption[]>([])
  const [gtasksSettings, setGtasksSettings] = useState<GoogleTasksSyncSettings>(
    DEFAULT_GOOGLE_TASKS_SETTINGS
  )
  const [gtasksModalOpen, setGtasksModalOpen] = useState(false)
  const autoSyncedOnOpenRef = useRef(false)

  const [items, setItems] = useState<TodoItem[]>([])
  const [trashItems, setTrashItems] = useState<TodoItem[]>([])
  const [lists, setLists] = useState<TodoList[]>([])
  const [tags, setTags] = useState<TodoTag[]>([])
  const [loading, setLoading] = useState(true)
  const [migrationMissing, setMigrationMissing] = useState(false)

  // Navigation: Smart view OR specific list
  const [activeView, setActiveView] = useState<TodoViewId>("today")
  const [selectedListId, setSelectedListId] = useState<string | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  // Stage 2: Search, Sort, Filters
  const [searchQuery, setSearchQuery] = useState("")
  const [sortMode, setSortMode] = useState<TodoSortMode>("manual")
  const [priorityFilter, setPriorityFilter] = useState<"all" | TodoPriority>("all")
  const [tagFilter, setTagFilter] = useState<string>("all")
  const [hasDueOnly, setHasDueOnly] = useState(false)
  const [recurringOnly, setRecurringOnly] = useState(false)

  // Stage 2: Bulk selection & Drag reorder
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkMoveListId, setBulkMoveListId] = useState<string>("__none__")
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)

  // Browser notification permission status
  const [notifPerm, setNotifPerm] = useState<string>("default")

  // Quick Add state
  const [quickTitle, setQuickTitle] = useState("")
  const [quickDueDate, setQuickDueDate] = useState("")
  const [quickPriority, setQuickPriority] = useState<TodoPriority>("none")
  const [quickAdding, setQuickAdding] = useState(false)

  // List & Tag management state
  const [newListName, setNewListName] = useState("")
  const [addingList, setAddingList] = useState(false)
  const [renamingListId, setRenamingListId] = useState<string | null>(null)
  const [renamingListText, setRenamingListText] = useState("")
  const [newTagName, setNewTagName] = useState("")
  const [addingTag, setAddingTag] = useState(false)

  // Add/Edit Task Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<TodoItem | null>(null)
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null)
  const [formTitle, setFormTitle] = useState("")
  const [formNotes, setFormNotes] = useState("")
  const [formListId, setFormListId] = useState<string>("")
  const [formPriority, setFormPriority] = useState<TodoPriority>("none")
  const [formDueDate, setFormDueDate] = useState("")
  const [formDueTime, setFormDueTime] = useState("")
  const [formReminderLocal, setFormReminderLocal] = useState("")
  const [formRecFreq, setFormRecFreq] = useState<"" | TodoRecurrence["freq"]>("")
  const [formRecInterval, setFormRecInterval] = useState(1)
  const [formTagIds, setFormTagIds] = useState<string[]>([])
  const [formStarred, setFormStarred] = useState(false)
  const [formSubtasks, setFormSubtasks] = useState<TodoSubtask[]>([])
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("")
  const [savingTask, setSavingTask] = useState(false)

  const listMap = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists])
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags])
  const todayYmd = getTodayLocalYMD()

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPerm(Notification.permission)
    }
    const calSettings = loadLocalCalendarSettings()
    setAllowGoogleTasks(calSettings.allowGoogleTasks !== false)
  }, [])

  useEffect(() => {
    if (!userId) return
    setGtasksSettings(loadGoogleTasksSettings(userId))
  }, [userId])

  const updateGtasksSettings = useCallback(
    (next: GoogleTasksSyncSettings) => {
      setGtasksSettings(next)
      saveGoogleTasksSettings(userId, next)
    },
    [userId]
  )

  const handleOpenCalendarShortcut = useCallback(
    (dueDate?: string | null, taskId?: string | null) => {
      const params = new URLSearchParams({ section: "tasks", from: "ToDo" })
      if (dueDate) params.set("date", dueDate.slice(0, 10))
      if (taskId) params.set("highlight", `todo:${taskId}`)
      router.push(`/calendar?${params.toString()}`)
    },
    [router]
  )

  const handleConnectGoogleTasks = useCallback(async () => {
    if (!accessToken) {
      toast.error("Please sign in first.")
      return
    }
    setGtasksBusy(true)
    setGtasksError(null)
    try {
      const res = await fetch("/api/google-tasks/auth-url", {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || "Could not start Google Tasks connection.")
      }
      window.location.href = data.url
    } catch (err: any) {
      const msg = err?.message || "Failed to start Google Tasks connection."
      setGtasksError(msg)
      toast.error(msg)
    } finally {
      setGtasksBusy(false)
    }
  }, [accessToken])

  const handleDisconnectGoogleTasks = useCallback(async () => {
    if (!accessToken) return
    if (!window.confirm("Disconnect Google Tasks? This revokes only Google Tasks access and keeps Google Calendar unchanged.")) {
      return
    }
    setGtasksBusy(true)
    setGtasksError(null)
    try {
      const res = await fetch("/api/google-tasks/disconnect", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to disconnect Google Tasks.")
      }
      setGtasksConnected(false)
      setGtasksExpired(false)
      setGtasksGoogleLists([])
      setGtasksPendingDeletes([])
      setGtasksSummary(null)
      toast.success("Google Tasks disconnected.")
    } catch (err: any) {
      const msg = err?.message || "Failed to disconnect Google Tasks."
      setGtasksError(msg)
      toast.error(msg)
    } finally {
      setGtasksBusy(false)
    }
  }, [accessToken])

  const loadAll = useCallback(
    async (force = false) => {
      if (!userId) return
      setLoading(true)
      try {
        const [activeList, todoLists, todoTags] = await Promise.all([
          listTodoItems(userId, false, force),
          listTodoLists(userId, force),
          listTodoTags(userId, force),
        ])
        setItems(activeList)
        setLists(todoLists)
        setTags(todoTags)
        setMigrationMissing(false)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        if (msg.includes("todo_items") || msg.includes("42P01") || msg.includes("schema cache")) {
          setMigrationMissing(true)
        } else {
          toast.error(msg)
        }
      } finally {
        setLoading(false)
      }
    },
    [userId]
  )

  const loadTrash = useCallback(
    async (force = false) => {
      if (!userId) return
      try {
        await pruneExpiredTodoTrash(userId)
        const trashed = await listTodoItems(userId, true, force)
        setTrashItems(trashed)
      } catch {
        // Ignore if migration not yet run
      }
    },
    [userId]
  )

  useEffect(() => {
    loadAll(false)
    return () => {
      if (userId) clearTodoCaches(userId)
    }
  }, [loadAll, userId])

  const runGoogleTasksSync = useCallback(
    async (confirmDeletes = false, silentOnSuccess = false) => {
      if (!accessToken || !userId) return
      setGtasksSyncing(true)
      setGtasksError(null)
      try {
        const res = await fetch("/api/google-tasks/sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            action: "sync",
            direction: gtasksSettings.direction,
            includeCompletedDays: gtasksSettings.includeCompletedDays,
            firstSyncCompleted: gtasksSettings.firstSyncCompleted,
            confirmDeletes,
            listMappings: gtasksSettings.listMappings,
            syncedListIds: gtasksSettings.syncedListIds,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (data?.needsDeleteConfirmation && Array.isArray(data.pendingDeletes)) {
          setGtasksPendingDeletes(data.pendingDeletes)
          setGtasksModalOpen(true)
          return
        }
        if (!res.ok || !data?.success) {
          if (data?.expired) setGtasksExpired(true)
          throw new Error(data?.error || "Google Tasks sync failed.")
        }
        setGtasksPendingDeletes([])
        if (Array.isArray(data.googleLists)) setGtasksGoogleLists(data.googleLists)
        const nextSettings: GoogleTasksSyncSettings = {
          ...gtasksSettings,
          lastSyncedAt: data.syncedAt || new Date().toISOString(),
          firstSyncCompleted: true,
          listMappings: data.listMappings || gtasksSettings.listMappings,
        }
        updateGtasksSettings(nextSettings)
        const line = formatSyncSummaryLine(data.summary || { added: 0, updated: 0, deleted: 0, conflicts: 0 })
        setGtasksSummary(line)
        await loadAll(true)
        if (!silentOnSuccess) {
          toast.success(`Google Tasks synced: ${line}`)
        }
      } catch (err: any) {
        const msg = err?.message || "Google Tasks sync failed."
        setGtasksError(msg)
        if (!silentOnSuccess) toast.error(msg)
      } finally {
        setGtasksSyncing(false)
      }
    },
    [accessToken, userId, gtasksSettings, updateGtasksSettings, loadAll]
  )

  const pushSingleTaskToGoogle = useCallback(
    async (taskId: string) => {
      if (!accessToken || !gtasksConnected || gtasksExpired) return
      try {
        const res = await fetch("/api/google-tasks/sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ action: "push_single", taskId }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.success) {
          if (data?.expired) setGtasksExpired(true)
          setGtasksError(data?.error || "Could not push task change to Google Tasks.")
        }
      } catch (err: any) {
        setGtasksError(err?.message || "Could not push task change to Google Tasks.")
      }
    },
    [accessToken, gtasksConnected, gtasksExpired]
  )

  // Handle Google Tasks OAuth callback (?gtasks_code=...) & check status ONCE on open (no polling)
  useEffect(() => {
    if (!accessToken || !userId || !allowGoogleTasks || typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    const code = params.get("gtasks_code")
    const gtasksErr = params.get("gtasks_error")

    if (gtasksErr) {
      setGtasksError(`Google Tasks connection canceled or failed (${gtasksErr}).`)
      params.delete("gtasks_error")
      const ns = params.toString()
      window.history.replaceState({}, "", `${window.location.pathname}${ns ? `?${ns}` : ""}`)
      return
    }

    if (code) {
      setGtasksBusy(true)
      fetch("/api/google-tasks/connect", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ code }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.success) {
            setGtasksConnected(true)
            setGtasksExpired(false)
            setGtasksModalOpen(true)
            toast.success("Google Tasks connected! Tap Sync now to sync your lists.")
            return fetch("/api/google-tasks/status?lists=1", {
              headers: { Authorization: `Bearer ${accessToken}` },
            })
              .then((r) => r.json())
              .then((st) => {
                if (Array.isArray(st?.lists)) setGtasksGoogleLists(st.lists)
              })
          } else {
            setGtasksError(data?.error || "Failed to connect Google Tasks.")
            toast.error(data?.error || "Failed to connect Google Tasks.")
          }
        })
        .catch(() => {
          setGtasksError("Failed to complete Google Tasks connection.")
        })
        .finally(() => {
          setGtasksBusy(false)
          params.delete("gtasks_code")
          params.delete("gtasks_state")
          const ns = params.toString()
          window.history.replaceState({}, "", `${window.location.pathname}${ns ? `?${ns}` : ""}`)
        })
      return
    }

    // Check connection status once on mount (never shows an error if unconnected)
    let cancelled = false
    fetch("/api/google-tasks/status?lists=1", {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return
        const isConn = Boolean(data?.connected)
        const isExp = Boolean(data?.expired)
        setGtasksConnected(isConn)
        setGtasksExpired(isExp)
        if (Array.isArray(data?.lists)) setGtasksGoogleLists(data.lists)
        const stored = loadGoogleTasksSettings(userId)
        if (
          isConn &&
          !isExp &&
          !autoSyncedOnOpenRef.current &&
          shouldAutoSyncOnOpen(stored.lastSyncedAt, stored.autoSyncOnOpen)
        ) {
          autoSyncedOnOpenRef.current = true
          void runGoogleTasksSync(false, true)
        }
      })
      .catch(() => {
        // Silent for unconnected users
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, userId, allowGoogleTasks])

  // Deep-link from Calendar ("Open in To-Do"): ?page=todo&task=<id>
  useEffect(() => {
    if (loading || items.length === 0 || typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    const taskId = params.get("task")
    if (!taskId) return
    const found = items.find((t) => t.id === taskId)
    if (!found) return
    setSelectedListId(null)
    setActiveView(found.status === "completed" ? "completed" : "all")
    setHighlightedTaskId(found.id)
    setEditingItem(found)
    setFormTitle(found.title)
    setFormNotes(found.notes || "")
    setFormListId(found.list_id || "")
    setFormPriority(found.priority || "none")
    setFormDueDate(found.due_date || "")
    setFormDueTime(found.due_time || "")
    setFormReminderLocal(toDatetimeLocalValue(found.reminder_at))
    setFormRecFreq(found.recurrence?.freq || "")
    setFormRecInterval(found.recurrence?.interval || 1)
    setFormTagIds(found.tag_ids || [])
    setFormStarred(Boolean(found.is_starred))
    setFormSubtasks(found.subtasks || [])
    setNewSubtaskTitle("")
    setModalOpen(true)
    params.delete("task")
    const nextSearch = params.toString()
    window.history.replaceState({}, "", `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`)
    const tmr = window.setTimeout(() => setHighlightedTaskId(null), 3500)
    const scrollTmr = window.setTimeout(() => {
      const el = document.getElementById(`todo-task-${found.id}`)
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" })
    }, 150)
    return () => {
      window.clearTimeout(tmr)
      window.clearTimeout(scrollTmr)
    }
  }, [loading, items])

  useEffect(() => {
    if (activeView === "trash" && !selectedListId) {
      loadTrash(true)
    }
  }, [activeView, selectedListId, loadTrash])

  // Stage 2: In-app & browser reminder checker (zero Supabase polling — checks in-memory items only!)
  useEffect(() => {
    if (!userId || items.length === 0) return
    const checkReminders = () => {
      const now = Date.now()
      for (const t of items) {
        if (t.status !== "open" || !t.reminder_at || t.reminded_at) continue
        const dueMs = new Date(t.reminder_at).getTime()
        if (!Number.isNaN(dueMs) && dueMs <= now) {
          const stamped = new Date().toISOString()
          setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, reminded_at: stamped } : x)))
          updateTodoItem(userId, t.id, { reminded_at: stamped }).catch(() => {})
          toast.info(`Reminder: ${t.title}`, {
            description: t.due_date ? formatTodoDueLabel(t.due_date, t.due_time) : undefined,
            duration: 8000,
          })
          if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
            try {
              new Notification("ToDo Reminder", { body: t.title })
            } catch {}
          }
        }
      }
    }
    checkReminders()
    const timer = window.setInterval(checkReminders, 30000)
    return () => window.clearInterval(timer)
  }, [userId, items])

  const requestBrowserNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.info("Browser notifications are not supported on this device.")
      return
    }
    const perm = await Notification.requestPermission()
    setNotifPerm(perm)
    if (perm === "granted") toast.success("Browser reminders enabled")
    else toast.info("Browser notifications not granted — in-app reminders will still appear.")
  }

  // Smart View Counts
  const counts = useMemo(() => {
    let today = 0
    let upcoming = 0
    let overdue = 0
    let openAll = 0
    let starred = 0
    let completed = 0
    let inbox = 0
    const byList: Record<string, number> = {}
    const byTag: Record<string, number> = {}

    for (const t of items) {
      if (t.status === "completed") {
        completed++
        continue
      }
      openAll++
      if (t.is_starred) starred++
      if (isTodoOverdue(t, todayYmd)) overdue++
      if (isTodoDueToday(t, todayYmd)) today++
      if (isTodoUpcoming(t, todayYmd)) upcoming++
      if (!t.list_id) inbox++
      else byList[t.list_id] = (byList[t.list_id] || 0) + 1
      for (const tid of t.tag_ids) {
        byTag[tid] = (byTag[tid] || 0) + 1
      }
    }
    return { today, upcoming, overdue, openAll, starred, completed, inbox, byList, byTag }
  }, [items, todayYmd])

  const hasActiveFilters = Boolean(
    searchQuery.trim() || priorityFilter !== "all" || tagFilter !== "all" || hasDueOnly || recurringOnly
  )

  const clearFilters = () => {
    setSearchQuery("")
    setPriorityFilter("all")
    setTagFilter("all")
    setHasDueOnly(false)
    setRecurringOnly(false)
  }

  // Filtered + Sorted tasks
  const displayedTasks = useMemo(() => {
    const isTrash = !selectedListId && activeView === "trash"
    const source = isTrash ? trashItems : items
    const q = searchQuery.trim().toLowerCase()

    const filtered = source.filter((t) => {
      if (!isTrash) {
        if (selectedListId) {
          if (t.status !== "open") return false
          if (selectedListId === "__inbox__" && t.list_id) return false
          if (selectedListId !== "__inbox__" && t.list_id !== selectedListId) return false
        } else if (activeView === "today") {
          if (!(isTodoDueToday(t, todayYmd) || isTodoOverdue(t, todayYmd))) return false
        } else if (activeView === "upcoming") {
          if (!isTodoUpcoming(t, todayYmd)) return false
        } else if (activeView === "overdue") {
          if (!isTodoOverdue(t, todayYmd)) return false
        } else if (activeView === "starred") {
          if (!(t.status === "open" && t.is_starred)) return false
        } else if (activeView === "completed") {
          if (t.status !== "completed") return false
        } else {
          if (t.status !== "open") return false
        }
      }

      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false
      if (tagFilter !== "all" && !t.tag_ids.includes(tagFilter)) return false
      if (hasDueOnly && !t.due_date) return false
      if (recurringOnly && !t.recurrence?.freq) return false

      if (q) {
        const listName = t.list_id ? listMap.get(t.list_id)?.name || "" : ""
        const tagNames = t.tag_ids.map((id) => tagMap.get(id)?.name || "").join(" ")
        const subText = t.subtasks.map((s) => s.title).join(" ")
        const hay = `${t.title} ${t.notes || ""} ${listName} ${tagNames} ${subText}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    const sorted = [...filtered]
    if (sortMode === "due_asc") {
      sorted.sort((a, b) => {
        const da = a.due_date ? `${a.due_date} ${a.due_time || "23:59"}` : "9999-99-99"
        const db = b.due_date ? `${b.due_date} ${b.due_time || "23:59"}` : "9999-99-99"
        return da.localeCompare(db)
      })
    } else if (sortMode === "priority_desc") {
      sorted.sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority])
    } else if (sortMode === "title_asc") {
      sorted.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
    } else if (sortMode === "created_desc") {
      sorted.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    } else {
      sorted.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    }
    return sorted
  }, [
    items,
    trashItems,
    activeView,
    selectedListId,
    todayYmd,
    searchQuery,
    priorityFilter,
    tagFilter,
    hasDueOnly,
    recurringOnly,
    sortMode,
    listMap,
    tagMap,
  ])

  const currentHeading = useMemo(() => {
    if (selectedListId === "__inbox__") return "Inbox"
    if (selectedListId) return listMap.get(selectedListId)?.name || "List"
    const labels: Record<TodoViewId, string> = {
      today: "Today",
      upcoming: "Upcoming",
      overdue: "Overdue",
      all: "All Open Tasks",
      starred: "Starred",
      completed: "Completed",
      trash: "Trash (30-Day Restore)",
    }
    return labels[activeView]
  }, [selectedListId, activeView, listMap])

  const isTrashView = !selectedListId && activeView === "trash"
  const canDragReorder = sortMode === "manual" && !isTrashView

  // --- DRAG REORDER ---
  const handleDropOnTask = async (targetId: string) => {
    if (!draggedId || draggedId === targetId || !userId) {
      setDraggedId(null)
      setDragOverId(null)
      return
    }
    const order = displayedTasks.map((t) => t.id)
    const fromIdx = order.indexOf(draggedId)
    const toIdx = order.indexOf(targetId)
    if (fromIdx === -1 || toIdx === -1) return
    order.splice(fromIdx, 1)
    order.splice(toIdx, 0, draggedId)

    const orderRank = new Map(order.map((id, i) => [id, i]))
    setItems((prev) =>
      prev.map((t) => (orderRank.has(t.id) ? { ...t, sort_order: orderRank.get(t.id)! } : t))
    )
    setDraggedId(null)
    setDragOverId(null)
    try {
      await persistTodoSortOrders(userId, order)
    } catch {
      toast.error("Could not save task order")
    }
  }

  // --- ACTIONS ---
  const openCreateModal = () => {
    setEditingItem(null)
    setFormTitle("")
    setFormNotes("")
    setFormListId(selectedListId && selectedListId !== "__inbox__" ? selectedListId : "")
    setFormPriority("none")
    setFormDueDate(activeView === "today" && !selectedListId ? todayYmd : "")
    setFormDueTime("")
    setFormReminderLocal("")
    setFormRecFreq("")
    setFormRecInterval(1)
    setFormTagIds(tagFilter !== "all" ? [tagFilter] : [])
    setFormStarred(activeView === "starred" && !selectedListId)
    setFormSubtasks([])
    setNewSubtaskTitle("")
    setModalOpen(true)
  }

  const openEditModal = (t: TodoItem) => {
    setEditingItem(t)
    setFormTitle(t.title)
    setFormNotes(t.notes || "")
    setFormListId(t.list_id || "")
    setFormPriority(t.priority || "none")
    setFormDueDate(t.due_date || "")
    setFormDueTime(t.due_time || "")
    setFormReminderLocal(toDatetimeLocalValue(t.reminder_at))
    setFormRecFreq(t.recurrence?.freq || "")
    setFormRecInterval(t.recurrence?.interval || 1)
    setFormTagIds(Array.isArray(t.tag_ids) ? t.tag_ids : [])
    setFormStarred(Boolean(t.is_starred))
    setFormSubtasks(Array.isArray(t.subtasks) ? t.subtasks : [])
    setNewSubtaskTitle("")
    setModalOpen(true)
  }

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !quickTitle.trim()) return
    setQuickAdding(true)
    try {
      const draft: TodoDraft = {
        title: quickTitle.trim(),
        list_id: selectedListId && selectedListId !== "__inbox__" ? selectedListId : null,
        priority: quickPriority,
        due_date: quickDueDate || (activeView === "today" && !selectedListId ? todayYmd : null),
        is_starred: activeView === "starred" && !selectedListId,
        tag_ids: tagFilter !== "all" ? [tagFilter] : [],
      }
      const created = await createTodoItem(userId, draft)
      setItems((prev) => [created, ...prev])
      setQuickTitle("")
      setQuickDueDate("")
      setQuickPriority("none")
      toast.success("Task added")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not add task")
    } finally {
      setQuickAdding(false)
    }
  }

  const handleSaveTaskModal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !formTitle.trim()) {
      toast.error("Please enter a task title.")
      return
    }
    setSavingTask(true)
    try {
      const draft: TodoDraft = {
        title: formTitle.trim(),
        notes: formNotes.trim() || null,
        list_id: formListId || null,
        priority: formPriority,
        due_date: formDueDate || null,
        due_time: formDueTime || null,
        reminder_at: formReminderLocal ? new Date(formReminderLocal).toISOString() : null,
        recurrence: formRecFreq
          ? { freq: formRecFreq, interval: Math.max(1, Number(formRecInterval) || 1) }
          : null,
        tag_ids: formTagIds,
        is_starred: formStarred,
        subtasks: formSubtasks.filter((s) => s.title.trim()),
      }
      if (editingItem) {
        const updated = await updateTodoItem(userId, editingItem.id, draft)
        setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
        toast.success("Task updated")
        void pushSingleTaskToGoogle(updated.id)
      } else {
        const created = await createTodoItem(userId, draft)
        setItems((prev) => [created, ...prev])
        toast.success("Task created")
      }
      setModalOpen(false)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save task")
    } finally {
      setSavingTask(false)
    }
  }

  const handleToggleComplete = async (t: TodoItem) => {
    if (!userId) return
    const wasCompleted = t.status === "completed"
    try {
      const { updated, nextRecurringId } = await toggleTodoComplete(userId, t)
      if (nextRecurringId) {
        await loadAll(true)
      } else {
        setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      }
      void pushSingleTaskToGoogle(updated.id)
      toast.success(
        wasCompleted
          ? "Task reopened"
          : nextRecurringId
          ? "Task completed — next recurrence scheduled"
          : "Task completed",
        {
          action: {
            label: "Undo",
            onClick: async () => {
              await updateTodoItem(userId, t.id, {
                status: wasCompleted ? "completed" : "open",
                completed_at: wasCompleted ? t.completed_at : null,
              })
              if (nextRecurringId) {
                await permanentDeleteTodoItems(userId, [nextRecurringId])
              }
              loadAll(true)
            },
          },
        }
      )
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not update task")
    }
  }

  const handleToggleStar = async (t: TodoItem) => {
    if (!userId) return
    const next = !t.is_starred
    setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, is_starred: next } : x)))
    try {
      await updateTodoItem(userId, t.id, { is_starred: next })
    } catch {
      loadAll(true)
    }
  }

  const handleMoveToTrash = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    try {
      await softDeleteTodoItems(userId, ids)
      setItems((prev) => prev.filter((x) => !ids.includes(x.id)))
      setSelectedIds(new Set())
      toast.success(`Moved ${ids.length} task${ids.length === 1 ? "" : "s"} to Trash`, {
        action: {
          label: "Undo",
          onClick: async () => {
            await restoreTodoItems(userId, ids)
            loadAll(true)
          },
        },
      })
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not delete task")
    }
  }

  const handleRestore = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    try {
      await restoreTodoItems(userId, ids)
      setSelectedIds(new Set())
      toast.success(`Restored ${ids.length} task${ids.length === 1 ? "" : "s"}`)
      await Promise.all([loadAll(true), loadTrash(true)])
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Restore failed")
    }
  }

  const handlePermanentDelete = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    if (!window.confirm(`Permanently delete ${ids.length} task(s)? This cannot be undone.`)) return
    try {
      await permanentDeleteTodoItems(userId, ids)
      setSelectedIds(new Set())
      toast.success("Permanently deleted")
      await loadTrash(true)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed")
    }
  }

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !newListName.trim()) return
    try {
      const created = await createTodoList(userId, newListName.trim())
      setLists((prev) => [...prev, created])
      setNewListName("")
      setAddingList(false)
      toast.success(`List "${created.name}" created`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not create list")
    }
  }

  const handleRenameList = async (listId: string) => {
    if (!userId || !renamingListText.trim()) return
    try {
      const updated = await renameTodoList(userId, listId, renamingListText.trim())
      setLists((prev) => prev.map((l) => (l.id === listId ? updated : l)))
      setRenamingListId(null)
      toast.success("List renamed")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not rename list")
    }
  }

  const handleDeleteList = async (list: TodoList) => {
    if (!userId) return
    if (!window.confirm(`Delete list "${list.name}"? Tasks in it will move to Inbox (not deleted).`)) return
    try {
      await deleteTodoList(userId, list.id)
      setLists((prev) => prev.filter((l) => l.id !== list.id))
      if (selectedListId === list.id) {
        setSelectedListId(null)
        setActiveView("all")
      }
      await loadAll(true)
      toast.success(`List "${list.name}" deleted`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not delete list")
    }
  }

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !newTagName.trim()) return
    try {
      const created = await createTodoTag(userId, newTagName.trim())
      setTags((prev) => [...prev, created])
      setNewTagName("")
      setAddingTag(false)
      toast.success(`Tag "#${created.name}" created`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not create tag")
    }
  }

  const handleDeleteTag = async (tag: TodoTag) => {
    if (!userId) return
    if (!window.confirm(`Delete tag "#${tag.name}"? Tasks will NOT be deleted.`)) return
    try {
      await deleteTodoTag(userId, tag.id)
      setTags((prev) => prev.filter((t) => t.id !== tag.id))
      if (tagFilter === tag.id) setTagFilter("all")
      await loadAll(true)
      toast.success(`Tag "#${tag.name}" deleted`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not delete tag")
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allSelected = displayedTasks.length > 0 && displayedTasks.every((t) => selectedIds.has(t.id))
  const selectedArr = useMemo(() => Array.from(selectedIds), [selectedIds])

  const addSubtaskToForm = () => {
    const clean = newSubtaskTitle.trim()
    if (!clean) return
    setFormSubtasks((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: clean, done: false },
    ])
    setNewSubtaskTitle("")
  }

  const renderSidebarContent = () => (
    <div className="space-y-5">
      {/* Smart Views */}
      <div className="space-y-1">
        <HealthTooltip content="Open the Calendar filtered to To-Do tasks">
          <button
            type="button"
            onClick={() => handleOpenCalendarShortcut()}
            aria-label="Open Calendar"
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-500/15 hover:text-blue-200 border border-blue-500/25 mb-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-blue-400" />
              Calendar
            </span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </HealthTooltip>
        {(
          [
            { id: "today" as TodoViewId, label: "Today", count: counts.today + counts.overdue, icon: Calendar, color: "text-cyan-400" },
            { id: "upcoming" as TodoViewId, label: "Upcoming", count: counts.upcoming, icon: Clock, color: "text-indigo-400" },
            { id: "overdue" as TodoViewId, label: "Overdue", count: counts.overdue, icon: AlertCircle, color: "text-rose-400" },
            { id: "all" as TodoViewId, label: "All Open", count: counts.openAll, icon: ListTodo, color: "text-emerald-400" },
            { id: "starred" as TodoViewId, label: "Starred", count: counts.starred, icon: Star, color: "text-amber-400" },
            { id: "completed" as TodoViewId, label: "Completed", count: counts.completed, icon: CheckCircle2, color: "text-slate-400" },
            { id: "trash" as TodoViewId, label: "Trash", count: trashItems.length, icon: Trash2, color: "text-rose-300" },
          ]
        ).map((v) => {
          const Icon = v.icon
          const active = !selectedListId && activeView === v.id
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                setSelectedListId(null)
                setActiveView(v.id)
                setSelectedIds(new Set())
                setMobileNavOpen(false)
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                active
                  ? "bg-cyan-600/20 text-white ring-1 ring-cyan-500/40"
                  : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 ${v.color}`} />
                {v.label}
              </span>
              {v.count > 0 && (
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  {v.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Lists */}
      <div className="space-y-1 border-t border-slate-800 pt-4">
        <div className="flex items-center justify-between px-2 pb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Lists</span>
          <button
            type="button"
            onClick={() => setAddingList((v) => !v)}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-400"
            title="New list"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedListId("__inbox__")
            setSelectedIds(new Set())
            setMobileNavOpen(false)
          }}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
            selectedListId === "__inbox__"
              ? "bg-cyan-600/20 text-white ring-1 ring-cyan-500/40"
              : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Inbox className="h-4 w-4 text-slate-400" />
            Inbox
          </span>
          {counts.inbox > 0 && (
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
              {counts.inbox}
            </span>
          )}
        </button>

        {lists.map((l) => (
          <div key={l.id} className="group flex items-center gap-1">
            {renamingListId === l.id ? (
              <div className="flex flex-1 items-center gap-1 px-1 py-1">
                <input
                  type="text"
                  value={renamingListText}
                  onChange={(e) => setRenamingListText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRenameList(l.id)
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                  autoFocus
                />
                <button type="button" onClick={() => handleRenameList(l.id)} className="rounded bg-cyan-600 p-1 text-white">
                  <Check className="h-3 w-3" />
                </button>
                <button type="button" onClick={() => setRenamingListId(null)} className="rounded bg-slate-800 p-1 text-slate-300">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedListId(l.id)
                    setSelectedIds(new Set())
                    setMobileNavOpen(false)
                  }}
                  className={`flex flex-1 items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                    selectedListId === l.id
                      ? "bg-cyan-600/20 text-white ring-1 ring-cyan-500/40"
                      : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <ChevronRight className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="truncate">{l.name}</span>
                  </span>
                  {(counts.byList[l.id] || 0) > 0 && (
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                      {counts.byList[l.id]}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingListId(l.id)
                    setRenamingListText(l.name)
                  }}
                  className="hidden rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-cyan-300 group-hover:inline-flex"
                  title="Rename list"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteList(l)}
                  className="hidden rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 group-hover:inline-flex"
                  title="Delete list"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        ))}

        {addingList && (
          <form onSubmit={handleCreateList} className="mt-2 flex gap-1.5 px-1">
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="List name..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
              autoFocus
            />
            <button type="submit" className="rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500">
              Add
            </button>
          </form>
        )}
      </div>

      {/* Tags */}
      <div className="space-y-1.5 border-t border-slate-800 pt-4">
        <div className="flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Tags</span>
          <button
            type="button"
            onClick={() => setAddingTag((v) => !v)}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-400"
            title="New tag"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 px-1">
          {tags.map((tg) => {
            const active = tagFilter === tg.id
            return (
              <span
                key={tg.id}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setTagFilter((cur) => (cur === tg.id ? "all" : tg.id))
                    setMobileNavOpen(false)
                  }}
                >
                  #{tg.name} {counts.byTag[tg.id] ? `(${counts.byTag[tg.id]})` : ""}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteTag(tg)}
                  className="text-slate-400 hover:text-rose-300"
                  title={`Delete tag #${tg.name}`}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            )
          })}
          {tags.length === 0 && !addingTag && (
            <span className="px-1 text-[11px] text-slate-500">No tags yet</span>
          )}
        </div>

        {addingTag && (
          <form onSubmit={handleCreateTag} className="mt-1 flex gap-1.5 px-1">
            <input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder="Tag name..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
              autoFocus
            />
            <button type="submit" className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
              Add
            </button>
          </form>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-950 pb-24 text-slate-100">
      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
              aria-label="Toggle views and lists"
            >
              <Menu className="h-4 w-4" />
            </button>
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            )}
            {setActivePage && (
              <button
                type="button"
                onClick={() => setActivePage("dashboard")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <LayoutDashboard className="h-4 w-4" /> Dashboard
              </button>
            )}
            <div className="ml-1 flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">ToDo</h1>
              <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-xs font-semibold text-cyan-300">
                {counts.openAll} open
              </span>
              {onOpenHelp && (
                <button
                  type="button"
                  onClick={() => onOpenHelp("todo")}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-400"
                  title="ToDo Help"
                  aria-label="ToDo Help"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <HealthTooltip content="Open the Calendar showing your To-Do due dates (Back returns here)">
              <button
                type="button"
                data-todo-calendar-btn="true"
                onClick={() => handleOpenCalendarShortcut()}
                aria-label="Open Calendar"
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/35 bg-blue-500/15 px-2.5 sm:px-3 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-500/25 cursor-pointer"
              >
                <Calendar className="h-3.5 w-3.5 text-blue-300" />
                <span>Calendar</span>
              </button>
            </HealthTooltip>
            {allowGoogleTasks && (
              gtasksConnected && !gtasksExpired ? (
                <>
                  <HealthTooltip content="Sync your To-Do lists with Google Tasks now">
                    <button
                      type="button"
                      disabled={gtasksSyncing}
                      onClick={() => void runGoogleTasksSync(false)}
                      aria-label="Sync Google Tasks now"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${gtasksSyncing ? "animate-spin" : ""}`} />
                      <span className="hidden sm:inline">{gtasksSyncing ? "Syncing..." : "Sync now"}</span>
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Google Tasks sync settings, list mapping, and disconnect">
                    <button
                      type="button"
                      onClick={() => setGtasksModalOpen(true)}
                      aria-label="Google Tasks sync settings"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      <Settings className="h-3.5 w-3.5 text-cyan-400" />
                      <span className="hidden md:inline">Google Tasks</span>
                    </button>
                  </HealthTooltip>
                </>
              ) : (
                <HealthTooltip content="Optional: connect Google Tasks to sync your To-Do lists two-way">
                  <button
                    type="button"
                    data-todo-google-tasks-prompt="true"
                    onClick={() => setGtasksModalOpen(true)}
                    aria-label="Sync with Google Tasks"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="hidden sm:inline">Sync with Google Tasks</span>
                    <span className="sm:hidden">Sync</span>
                  </button>
                </HealthTooltip>
              )
            )}
            <HealthTooltip content="Enable browser reminder notifications for tasks">
              <button
                type="button"
                onClick={requestBrowserNotifications}
                aria-label={notifPerm === "granted" ? "Browser reminders enabled" : "Enable browser reminders"}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-2 text-xs font-medium transition cursor-pointer ${
                  notifPerm === "granted"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {notifPerm === "granted" ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                <span className="hidden md:inline">
                  {notifPerm === "granted" ? "Reminders On" : "Enable Reminders"}
                </span>
              </button>
            </HealthTooltip>
            <button
              type="button"
              onClick={openCreateModal}
              aria-label="New Task"
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> New Task
            </button>
          </div>
        </div>

        {/* Missing SQL Migration Banner */}
        {migrationMissing && (
          <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-200">
            <strong>ToDo tables not found yet.</strong> Please run{" "}
            <code className="rounded bg-slate-900 px-1.5 py-0.5">supabase/migrations/20261211_todo_app.sql</code> in
            your Supabase SQL Editor, then refresh this page.
          </div>
        )}

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-900 p-3 lg:hidden">
            {renderSidebarContent()}
          </div>
        )}

        {/* Main 2-Column Layout */}
        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <aside className="hidden lg:col-span-3 lg:block">
            <div className="sticky top-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              {renderSidebarContent()}
            </div>
          </aside>

          <main className="space-y-3.5 lg:col-span-9">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">
                {currentHeading}{" "}
                <span className="ml-1 text-xs font-normal text-slate-400">({displayedTasks.length})</span>
              </h2>
              {isTrashView && trashItems.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!window.confirm(`Permanently delete all ${trashItems.length} item(s) in Trash?`)) return
                    await emptyTodoTrash(userId)
                    setTrashItems([])
                    toast.success("Trash emptied")
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Empty Trash
                </button>
              )}
            </div>

            {/* Search, Sort & Filters Bar */}
            <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tasks, notes, subtasks, tags..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as TodoSortMode)}
                  className="rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                  aria-label="Sort tasks"
                >
                  <option value="manual">Sort: Manual (drag)</option>
                  <option value="due_asc">Sort: Due date</option>
                  <option value="priority_desc">Sort: Priority</option>
                  <option value="title_asc">Sort: Title (A–Z)</option>
                  <option value="created_desc">Sort: Recently added</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as "all" | TodoPriority)}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                >
                  <option value="all">All priorities</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                  <option value="none">No priority</option>
                </select>

                {tags.length > 0 && (
                  <select
                    value={tagFilter}
                    onChange={(e) => setTagFilter(e.target.value)}
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                  >
                    <option value="all">All tags</option>
                    {tags.map((tg) => (
                      <option key={tg.id} value={tg.id}>
                        #{tg.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setHasDueOnly((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    hasDueOnly
                      ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  Has due date
                </button>

                <button
                  type="button"
                  onClick={() => setRecurringOnly((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    recurringOnly
                      ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-200"
                      : "border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  Recurring
                </button>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
                  >
                    <FilterX className="h-3 w-3" /> Clear filters
                  </button>
                )}
              </div>
            </div>

            {/* Quick Add Bar */}
            {(selectedListId || (activeView !== "trash" && activeView !== "completed")) && !migrationMissing && (
              <form
                onSubmit={handleQuickAdd}
                className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-3 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="Quick add a task... (press Enter)"
                  className="flex-1 bg-transparent px-2 py-1 text-sm text-white placeholder-slate-500 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={quickDueDate}
                    onChange={(e) => setQuickDueDate(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                    aria-label="Due date"
                  />
                  <select
                    value={quickPriority}
                    onChange={(e) => setQuickPriority(e.target.value as TodoPriority)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                    aria-label="Priority"
                  >
                    <option value="none">No priority</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                  <button
                    type="submit"
                    disabled={quickAdding || !quickTitle.trim()}
                    className="rounded-xl bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
                  >
                    {quickAdding ? "Adding..." : "Add"}
                  </button>
                </div>
              </form>
            )}

            {/* Bulk Actions Bar */}
            {selectedArr.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/30 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-cyan-200">{selectedArr.length} selected</span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-slate-400 hover:text-white"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isTrashView ? (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await bulkUpdateTodos(userId, selectedArr, { status: "completed" })
                          setSelectedIds(new Set())
                          toast.success(`Completed ${selectedArr.length} task(s)`)
                          loadAll(true)
                        }}
                        className="rounded-lg bg-emerald-600/80 px-2.5 py-1 font-medium text-white hover:bg-emerald-600"
                      >
                        Complete
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await bulkUpdateTodos(userId, selectedArr, { is_starred: true })
                          setSelectedIds(new Set())
                          toast.success("Starred selected")
                          loadAll(true)
                        }}
                        className="rounded-lg bg-slate-800 px-2.5 py-1 text-amber-300 hover:bg-slate-700"
                      >
                        Star
                      </button>
                      <select
                        value={bulkMoveListId}
                        onChange={async (e) => {
                          const val = e.target.value
                          setBulkMoveListId("__none__")
                          if (val === "__none__") return
                          await bulkUpdateTodos(userId, selectedArr, {
                            list_id: val === "__inbox__" ? null : val,
                          })
                          setSelectedIds(new Set())
                          toast.success("Moved selected tasks")
                          loadAll(true)
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                      >
                        <option value="__none__">Move to list...</option>
                        <option value="__inbox__">Inbox</option>
                        {lists.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleMoveToTrash(selectedArr)}
                        className="rounded-lg bg-rose-600/80 px-2.5 py-1 font-medium text-white hover:bg-rose-600"
                      >
                        Trash
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRestore(selectedArr)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-500"
                      >
                        Restore selected
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePermanentDelete(selectedArr)}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-500"
                      >
                        Delete permanently
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Task List */}
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
              {displayedTasks.length > 0 && (
                <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2 text-xs text-slate-400">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(allSelected ? new Set() : new Set(displayedTasks.map((t) => t.id)))
                    }
                    className="inline-flex items-center gap-1.5 hover:text-white"
                  >
                    {allSelected ? (
                      <CheckSquare className="h-4 w-4 text-cyan-400" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                    {allSelected
                      ? `Deselect all (${displayedTasks.length})`
                      : `Select all (${displayedTasks.length})`}
                  </button>
                  {canDragReorder && (
                    <span className="text-[11px] text-slate-500">Drag ⋮⋮ to reorder</span>
                  )}
                </div>
              )}

              {loading ? (
                <div className="py-12 text-center text-sm text-slate-400">Loading tasks...</div>
              ) : displayedTasks.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                  <CheckCircle2 className="h-9 w-9 text-slate-600" />
                  <p className="text-sm font-medium text-slate-300">
                    {hasActiveFilters ? "No tasks match your filters" : "No tasks here"}
                  </p>
                  {!hasActiveFilters && (
                    <p className="text-xs text-slate-500">Use Quick Add above or click + New Task to create one.</p>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {displayedTasks.map((t) => {
                    const checked = selectedIds.has(t.id)
                    const overdue = isTodoOverdue(t, todayYmd)
                    const dueLabel = formatTodoDueLabel(t.due_date, t.due_time)
                    const listObj = t.list_id ? listMap.get(t.list_id) : null
                    const doneSubs = t.subtasks.filter((s) => s.done).length
                    const pri = PRIORITY_STYLES[t.priority || "none"]

                    return (
                      <div
                        key={t.id}
                        id={`todo-task-${t.id}`}
                        data-highlighted-task={highlightedTaskId === t.id ? "true" : undefined}
                        draggable={canDragReorder}
                        onDragStart={() => setDraggedId(t.id)}
                        onDragOver={(e) => {
                          if (!canDragReorder) return
                          e.preventDefault()
                          setDragOverId(t.id)
                        }}
                        onDragLeave={() => setDragOverId(null)}
                        onDrop={(e) => {
                          e.preventDefault()
                          handleDropOnTask(t.id)
                        }}
                        onDragEnd={() => {
                          setDraggedId(null)
                          setDragOverId(null)
                        }}
                        className={`flex items-start gap-2.5 px-3 py-3 transition hover:bg-slate-800/50 ${
                          dragOverId === t.id ? "border-t-2 border-cyan-400 bg-cyan-950/20" : ""
                        }`}
                      >
                        {canDragReorder && (
                          <span className="mt-1 hidden cursor-grab text-slate-600 hover:text-slate-400 sm:inline-flex">
                            <GripVertical className="h-4 w-4" />
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleSelect(t.id)}
                          className="mt-0.5 shrink-0 text-slate-500 hover:text-white"
                          aria-label={`Select ${t.title}`}
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-cyan-400" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>

                        {!isTrashView && (
                          <button
                            type="button"
                            onClick={() => handleToggleComplete(t)}
                            className="mt-0.5 shrink-0 text-slate-400 hover:text-cyan-400"
                            aria-label={t.status === "completed" ? "Reopen task" : "Complete task"}
                          >
                            {t.status === "completed" ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                            ) : (
                              <Circle className="h-5 w-5" />
                            )}
                          </button>
                        )}

                        <div
                          onClick={() => (!isTrashView ? openEditModal(t) : undefined)}
                          className={`min-w-0 flex-1 ${!isTrashView ? "cursor-pointer" : ""}`}
                        >
                          <div
                            className={`break-words text-sm font-medium ${
                              t.status === "completed" ? "text-slate-500 line-through" : "text-white"
                            }`}
                          >
                            {t.title}
                          </div>
                          {t.notes && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{t.notes}</p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            {dueLabel && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium ${
                                  overdue
                                    ? "bg-rose-500/20 text-rose-300"
                                    : t.due_date === todayYmd
                                    ? "bg-cyan-500/20 text-cyan-300"
                                    : "bg-slate-800 text-slate-300"
                                }`}
                              >
                                <Calendar className="h-3 w-3" /> {dueLabel}
                              </span>
                            )}
                            {t.recurrence?.freq && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-indigo-300">
                                <Repeat className="h-3 w-3" /> Every {t.recurrence.interval > 1 ? `${t.recurrence.interval} ` : ""}
                                {t.recurrence.freq}
                              </span>
                            )}
                            {t.reminder_at && !t.reminded_at && t.status === "open" && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                                <Bell className="h-3 w-3" /> Reminder
                              </span>
                            )}
                            {t.priority !== "none" && (
                              <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 ${pri.cls}`}>
                                <Flag className="h-2.5 w-2.5" /> {pri.label}
                              </span>
                            )}
                            {listObj && (
                              <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-slate-300">
                                {listObj.name}
                              </span>
                            )}
                            {t.tag_ids.map((tid) => {
                              const tg = tagMap.get(tid)
                              return tg ? (
                                <span
                                  key={tid}
                                  className="inline-flex items-center gap-0.5 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-300"
                                >
                                  <Tag className="h-2.5 w-2.5" /> {tg.name}
                                </span>
                              ) : null
                            })}
                            {t.subtasks.length > 0 && (
                              <span className="rounded-md bg-slate-800/80 px-1.5 py-0.5 text-slate-400">
                                {doneSubs}/{t.subtasks.length} subtasks
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {isTrashView ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleRestore([t.id])}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/20 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30"
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Restore
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePermanentDelete([t.id])}
                                className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                                title="Delete permanently"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              {t.due_date && (
                                <HealthTooltip content="View this task on the Calendar on its due date">
                                  <button
                                    type="button"
                                    data-todo-view-calendar-btn="true"
                                    onClick={() => handleOpenCalendarShortcut(t.due_date, t.id)}
                                    aria-label="View on Calendar"
                                    className="rounded-lg p-1.5 text-blue-300 hover:bg-blue-500/15 hover:text-blue-200 cursor-pointer"
                                  >
                                    <Calendar className="h-4 w-4" />
                                  </button>
                                </HealthTooltip>
                              )}
                              <button
                                type="button"
                                onClick={() => handleToggleStar(t)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
                                title="Star task"
                              >
                                <Star
                                  className={`h-4 w-4 ${
                                    t.is_starred ? "fill-amber-400 text-amber-400" : ""
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(t)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                                title="Edit task"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveToTrash([t.id])}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                                title="Move to Trash"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Add / Edit Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <h2 className="text-base font-semibold">{editingItem ? "Edit Task" : "New Task"}</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFormStarred((s) => !s)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                    formStarred ? "bg-amber-500/20 text-amber-300" : "bg-slate-800 text-slate-400"
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${formStarred ? "fill-amber-400 text-amber-400" : ""}`} />
                  Star
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveTaskModal} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Title *</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  placeholder="What needs to get done?"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">List</label>
                  <select
                    value={formListId}
                    onChange={(e) => setFormListId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Inbox (No list)</option>
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Priority</label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as TodoPriority)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="none">None</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Due date</label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Due time (optional)</label>
                  <input
                    type="time"
                    value={formDueTime}
                    onChange={(e) => setFormDueTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Repeat (recurring)</label>
                  <div className="flex gap-1.5">
                    <select
                      value={formRecFreq}
                      onChange={(e) => setFormRecFreq(e.target.value as "" | TodoRecurrence["freq"])}
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="">Does not repeat</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                    </select>
                    {formRecFreq && (
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={formRecInterval}
                        onChange={(e) => setFormRecInterval(Math.max(1, Number(e.target.value) || 1))}
                        className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
                        title="Interval"
                      />
                    )}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Reminder (in-app / browser)</label>
                  <input
                    type="datetime-local"
                    value={formReminderLocal}
                    onChange={(e) => setFormReminderLocal(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              {/* Tags */}
              {tags.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs text-slate-400">Tags</label>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tg) => {
                      const active = formTagIds.includes(tg.id)
                      return (
                        <button
                          key={tg.id}
                          type="button"
                          onClick={() =>
                            setFormTagIds((prev) =>
                              prev.includes(tg.id) ? prev.filter((id) => id !== tg.id) : [...prev, tg.id]
                            )
                          }
                          className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                            active
                              ? "bg-indigo-600 text-white"
                              : "border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                          }`}
                        >
                          #{tg.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Subtasks */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Subtasks
                </label>
                {formSubtasks.map((st, i) => (
                  <div key={st.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormSubtasks((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, done: !x.done } : x))
                        )
                      }
                      className="text-slate-400 hover:text-cyan-400"
                    >
                      {st.done ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <Circle className="h-4 w-4" />
                      )}
                    </button>
                    <input
                      type="text"
                      value={st.title}
                      onChange={(e) =>
                        setFormSubtasks((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, title: e.target.value } : x))
                        )
                      }
                      className={`flex-1 bg-transparent text-xs focus:outline-none ${
                        st.done ? "text-slate-500 line-through" : "text-slate-200"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setFormSubtasks((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addSubtaskToForm()
                      }
                    }}
                    placeholder="Add a subtask..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={addSubtaskToForm}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    + Add
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">Notes</label>
                <textarea
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  placeholder="Optional details..."
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTask}
                  className="rounded-xl bg-cyan-600 px-5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                >
                  {savingTask ? "Saving..." : editingItem ? "Save Changes" : "Create Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <GoogleTasksSyncModal
        open={gtasksModalOpen}
        onClose={() => setGtasksModalOpen(false)}
        connected={gtasksConnected}
        expired={gtasksExpired}
        busy={gtasksBusy}
        syncing={gtasksSyncing}
        error={gtasksError}
        lastSummary={gtasksSummary}
        pendingDeletes={gtasksPendingDeletes}
        slhLists={lists}
        googleLists={gtasksGoogleLists}
        settings={gtasksSettings}
        onUpdateSettings={updateGtasksSettings}
        onConnect={() => void handleConnectGoogleTasks()}
        onDisconnect={() => void handleDisconnectGoogleTasks()}
        onSyncNow={(confirmDel) => void runGoogleTasksSync(Boolean(confirmDel))}
        onOpenHelp={
          onOpenHelp
            ? () => {
                setGtasksModalOpen(false)
                onOpenHelp("todo-google-tasks")
              }
            : undefined
        }
      />
    </div>
  )
}
