"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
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
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import {
  clearTodoCaches,
  createTodoItem,
  createTodoList,
  deleteTodoList,
  emptyTodoTrash,
  listTodoItems,
  listTodoLists,
  permanentDeleteTodoItems,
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
  type TodoSubtask,
  type TodoViewId,
} from "@/lib/todo-types"

interface TodoAppProps {
  onBack?: () => void
  onOpenHelp?: (topicId?: string) => void
  setActivePage?: (page: string) => void
}

const PRIORITY_STYLES: Record<TodoPriority, { label: string; cls: string }> = {
  none: { label: "None", cls: "text-slate-400 border-slate-700 bg-slate-900" },
  low: { label: "Low", cls: "text-sky-300 border-sky-500/40 bg-sky-500/15" },
  medium: { label: "Medium", cls: "text-amber-300 border-amber-500/40 bg-amber-500/15" },
  high: { label: "High", cls: "text-rose-300 border-rose-500/40 bg-rose-500/15" },
}

export default function TodoApp({ onBack, onOpenHelp, setActivePage }: TodoAppProps) {
  const { user } = useAuth()
  const userId = user?.id || ""

  const [items, setItems] = useState<TodoItem[]>([])
  const [trashItems, setTrashItems] = useState<TodoItem[]>([])
  const [lists, setLists] = useState<TodoList[]>([])
  const [loading, setLoading] = useState(true)
  const [migrationMissing, setMigrationMissing] = useState(false)

  // Navigation: Smart view OR specific list
  const [activeView, setActiveView] = useState<TodoViewId>("today")
  const [selectedListId, setSelectedListId] = useState<string | null>(null) // null = smart view; "__inbox__" = no list; UUID = custom list
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  // Quick Add state
  const [quickTitle, setQuickTitle] = useState("")
  const [quickDueDate, setQuickDueDate] = useState("")
  const [quickPriority, setQuickPriority] = useState<TodoPriority>("none")
  const [quickAdding, setQuickAdding] = useState(false)

  // List management state
  const [newListName, setNewListName] = useState("")
  const [addingList, setAddingList] = useState(false)
  const [renamingListId, setRenamingListId] = useState<string | null>(null)
  const [renamingListText, setRenamingListText] = useState("")

  // Add/Edit Task Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<TodoItem | null>(null)
  const [formTitle, setFormTitle] = useState("")
  const [formNotes, setFormNotes] = useState("")
  const [formListId, setFormListId] = useState<string>("")
  const [formPriority, setFormPriority] = useState<TodoPriority>("none")
  const [formDueDate, setFormDueDate] = useState("")
  const [formDueTime, setFormDueTime] = useState("")
  const [formStarred, setFormStarred] = useState(false)
  const [formSubtasks, setFormSubtasks] = useState<TodoSubtask[]>([])
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("")
  const [savingTask, setSavingTask] = useState(false)

  const listMap = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists])
  const todayYmd = getTodayLocalYMD()

  const loadAll = useCallback(
    async (force = false) => {
      if (!userId) return
      setLoading(true)
      try {
        const [activeList, todoLists] = await Promise.all([
          listTodoItems(userId, false, force),
          listTodoLists(userId, force),
        ])
        setItems(activeList)
        setLists(todoLists)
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

  useEffect(() => {
    if (activeView === "trash" && !selectedListId) {
      loadTrash(true)
    }
  }, [activeView, selectedListId, loadTrash])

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
    }
    return { today, upcoming, overdue, openAll, starred, completed, inbox, byList }
  }, [items, todayYmd])

  // Displayed tasks for current view or list
  const displayedTasks = useMemo(() => {
    if (!selectedListId && activeView === "trash") return trashItems

    return items.filter((t) => {
      if (selectedListId) {
        if (t.status !== "open") return false
        if (selectedListId === "__inbox__") return !t.list_id
        return t.list_id === selectedListId
      }
      if (activeView === "today") return isTodoDueToday(t, todayYmd) || isTodoOverdue(t, todayYmd)
      if (activeView === "upcoming") return isTodoUpcoming(t, todayYmd)
      if (activeView === "overdue") return isTodoOverdue(t, todayYmd)
      if (activeView === "starred") return t.status === "open" && t.is_starred
      if (activeView === "completed") return t.status === "completed"
      return t.status === "open" // "all"
    })
  }, [items, trashItems, activeView, selectedListId, todayYmd])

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

  // --- ACTIONS ---
  const openCreateModal = () => {
    setEditingItem(null)
    setFormTitle("")
    setFormNotes("")
    setFormListId(selectedListId && selectedListId !== "__inbox__" ? selectedListId : "")
    setFormPriority("none")
    setFormDueDate(activeView === "today" && !selectedListId ? todayYmd : "")
    setFormDueTime("")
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
        is_starred: formStarred,
        subtasks: formSubtasks.filter((s) => s.title.trim()),
      }
      if (editingItem) {
        const updated = await updateTodoItem(userId, editingItem.id, draft)
        setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
        toast.success("Task updated")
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
      toast.success(wasCompleted ? "Task reopened" : "Task completed", {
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
      })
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

  const handleMoveToTrash = async (t: TodoItem) => {
    if (!userId) return
    try {
      await softDeleteTodoItems(userId, [t.id])
      setItems((prev) => prev.filter((x) => x.id !== t.id))
      toast.success("Moved to Trash", {
        action: {
          label: "Undo",
          onClick: async () => {
            await restoreTodoItems(userId, [t.id])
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
      toast.success("Restored from Trash")
      await Promise.all([loadAll(true), loadTrash(true)])
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Restore failed")
    }
  }

  const handlePermanentDelete = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    if (!window.confirm("Permanently delete? This cannot be undone.")) return
    try {
      await permanentDeleteTodoItems(userId, ids)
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
                <button
                  type="button"
                  onClick={() => handleRenameList(l.id)}
                  className="rounded bg-cyan-600 p-1 text-white"
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingListId(null)}
                  className="rounded bg-slate-800 p-1 text-slate-300"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedListId(l.id)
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
            <button
              type="submit"
              className="rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
            >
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

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
          >
            <Plus className="h-4 w-4" /> New Task
          </button>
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
          {/* Desktop Sidebar */}
          <aside className="hidden lg:col-span-3 lg:block">
            <div className="sticky top-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              {renderSidebarContent()}
            </div>
          </aside>

          {/* Main Task Area */}
          <main className="space-y-4 lg:col-span-9">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">{currentHeading}</h2>
              {!selectedListId && activeView === "trash" && trashItems.length > 0 && (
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

            {/* Quick Add Bar (hidden in Trash & Completed views) */}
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

            {/* Task List */}
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
              {loading ? (
                <div className="py-12 text-center text-sm text-slate-400">Loading tasks...</div>
              ) : displayedTasks.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                  <CheckCircle2 className="h-9 w-9 text-slate-600" />
                  <p className="text-sm font-medium text-slate-300">No tasks here</p>
                  <p className="text-xs text-slate-500">Use Quick Add above or click + New Task to create one.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {displayedTasks.map((t) => {
                    const isTrash = !selectedListId && activeView === "trash"
                    const overdue = isTodoOverdue(t, todayYmd)
                    const dueLabel = formatTodoDueLabel(t.due_date, t.due_time)
                    const listObj = t.list_id ? listMap.get(t.list_id) : null
                    const doneSubs = t.subtasks.filter((s) => s.done).length
                    const pri = PRIORITY_STYLES[t.priority || "none"]

                    return (
                      <div
                        key={t.id}
                        className="flex items-start gap-3 px-3.5 py-3 transition hover:bg-slate-800/50"
                      >
                        {!isTrash && (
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
                          onClick={() => (!isTrash ? openEditModal(t) : undefined)}
                          className={`min-w-0 flex-1 ${!isTrash ? "cursor-pointer" : ""}`}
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
                            {t.subtasks.length > 0 && (
                              <span className="rounded-md bg-slate-800/80 px-1.5 py-0.5 text-slate-400">
                                {doneSubs}/{t.subtasks.length} subtasks
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {isTrash ? (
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
                                onClick={() => handleMoveToTrash(t)}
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
              </div>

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
    </div>
  )
}
