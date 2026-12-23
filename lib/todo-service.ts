import { supabase } from "./supabase"
import { recordSyncStatus } from "./sync-status-registry"
import {
  computeNextRecurrenceDate,
  type TodoDraft,
  type TodoItem,
  type TodoList,
  type TodoPriority,
  type TodoStatus,
  type TodoSubtask,
  type TodoTag,
} from "./todo-types"

const TODO_LIST_COLS = "id,user_id,name,color,icon,sort_order,is_default,created_at,updated_at"
const TODO_TAG_COLS = "id,user_id,name,color,created_at,updated_at"
const TODO_ITEM_COLS = [
  "id",
  "user_id",
  "list_id",
  "title",
  "notes",
  "status",
  "priority",
  "is_starred",
  "due_date",
  "due_time",
  "reminder_at",
  "reminded_at",
  "recurrence",
  "tag_ids",
  "subtasks",
  "sort_order",
  "completed_at",
  "deleted_at",
  "created_at",
  "updated_at",
].join(",")

export const TODO_COUNT_CHANGED_EVENT = "slh:todo-count-changed"

export function notifyTodoCountChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TODO_COUNT_CHANGED_EVENT))
  }
}

// Per-user in-memory session caches
const listsCache = new Map<string, TodoList[]>()
const tagsCache = new Map<string, TodoTag[]>()
const itemsCache = new Map<string, TodoItem[]>()
const openCountCache = new Map<string, number>()

export function clearTodoCaches(userId?: string) {
  if (!userId) {
    listsCache.clear()
    tagsCache.clear()
    itemsCache.clear()
    openCountCache.clear()
    return
  }
  listsCache.delete(userId)
  tagsCache.delete(userId)
  openCountCache.delete(userId)
  for (const k of Array.from(itemsCache.keys())) {
    if (k.startsWith(`${userId}:`)) itemsCache.delete(k)
  }
}

function invalidateItemsCache(userId: string) {
  openCountCache.delete(userId)
  for (const k of Array.from(itemsCache.keys())) {
    if (k.startsWith(`${userId}:`)) itemsCache.delete(k)
  }
}

/**
 * Count-only HEAD query for open (non-completed, non-trashed) tasks for Dashboard tile.
 */
export async function getOpenTodoCount(userId: string, force = false): Promise<number> {
  if (!userId) return 0
  if (!force && openCountCache.has(userId)) {
    return openCountCache.get(userId)!
  }
  const { count, error } = await supabase
    .from("todo_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "open")
    .is("deleted_at", null)
  if (error) return openCountCache.get(userId) ?? 0
  const n = count ?? 0
  openCountCache.set(userId, n)
  return n
}

// --- LISTS ---

export async function listTodoLists(userId: string, force = false): Promise<TodoList[]> {
  if (!force && listsCache.has(userId)) return listsCache.get(userId)!
  const { data, error } = await supabase
    .from("todo_lists")
    .select(TODO_LIST_COLS)
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true })
  if (error) throw new Error(error.message)
  const list = (data || []) as TodoList[]
  listsCache.set(userId, list)
  return list
}

export async function createTodoList(userId: string, name: string, color = "cyan"): Promise<TodoList> {
  const clean = name.trim()
  if (!clean) throw new Error("List name is required.")
  const { data, error } = await supabase
    .from("todo_lists")
    .insert({ user_id: userId, name: clean, color })
    .select(TODO_LIST_COLS)
    .single()
  if (error) throw new Error(error.message)
  listsCache.delete(userId)
  return data as TodoList
}

export async function renameTodoList(userId: string, listId: string, name: string): Promise<TodoList> {
  const clean = name.trim()
  if (!clean) throw new Error("List name is required.")
  const { data, error } = await supabase
    .from("todo_lists")
    .update({ name: clean, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", listId)
    .select(TODO_LIST_COLS)
    .single()
  if (error) throw new Error(error.message)
  listsCache.delete(userId)
  return data as TodoList
}

export async function deleteTodoList(userId: string, listId: string): Promise<void> {
  // FK is ON DELETE SET NULL so tasks stay in Inbox (never deleted)
  const { error } = await supabase
    .from("todo_lists")
    .delete()
    .eq("user_id", userId)
    .eq("id", listId)
  if (error) throw new Error(error.message)
  listsCache.delete(userId)
  invalidateItemsCache(userId)
}

// --- TAGS ---

export async function listTodoTags(userId: string, force = false): Promise<TodoTag[]> {
  if (!force && tagsCache.has(userId)) return tagsCache.get(userId)!
  const { data, error } = await supabase
    .from("todo_tags")
    .select(TODO_TAG_COLS)
    .eq("user_id", userId)
    .order("name", { ascending: true })
  if (error) throw new Error(error.message)
  const list = (data || []) as TodoTag[]
  tagsCache.set(userId, list)
  return list
}

export async function createTodoTag(userId: string, name: string, color = "indigo"): Promise<TodoTag> {
  const clean = name.trim()
  if (!clean) throw new Error("Tag name is required.")
  const { data, error } = await supabase
    .from("todo_tags")
    .insert({ user_id: userId, name: clean, color })
    .select(TODO_TAG_COLS)
    .single()
  if (error) throw new Error(error.message)
  tagsCache.delete(userId)
  return data as TodoTag
}

export async function deleteTodoTag(userId: string, tagId: string): Promise<void> {
  const { data: affected } = await supabase
    .from("todo_items")
    .select("id,tag_ids")
    .eq("user_id", userId)
    .contains("tag_ids", [tagId])
  for (const row of affected || []) {
    const next = (Array.isArray(row.tag_ids) ? row.tag_ids : []).filter((id: string) => id !== tagId)
    await supabase
      .from("todo_items")
      .update({ tag_ids: next, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", row.id)
  }
  const { error } = await supabase
    .from("todo_tags")
    .delete()
    .eq("user_id", userId)
    .eq("id", tagId)
  if (error) throw new Error(error.message)
  tagsCache.delete(userId)
  invalidateItemsCache(userId)
}

// --- ITEMS ---

export async function listTodoItems(
  userId: string,
  trashOnly = false,
  force = false
): Promise<TodoItem[]> {
  const key = `${userId}:${trashOnly ? "trash" : "active"}`
  if (!force && itemsCache.has(key)) return itemsCache.get(key)!

  let q = supabase
    .from("todo_items")
    .select(TODO_ITEM_COLS)
    .eq("user_id", userId)
  q = trashOnly ? q.not("deleted_at", "is", null) : q.is("deleted_at", null)
  const { data, error } = await q
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })
  if (error) {
    recordSyncStatus("todo", { ok: false, error: error.message, table: "todo_items" })
    throw new Error(error.message)
  }
  recordSyncStatus("todo", { ok: true, table: "todo_items" })

  const items = ((data || []) as unknown as TodoItem[]).map((t) => ({
    ...t,
    tag_ids: Array.isArray(t.tag_ids) ? t.tag_ids : [],
    subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
  }))
  itemsCache.set(key, items)
  if (!trashOnly) {
    openCountCache.set(userId, items.filter((t) => t.status === "open").length)
  }
  return items
}

/**
 * Lightweight query for Calendar integration (Stage 3): only active open tasks with a due_date.
 */
export async function listDueTodosForCalendar(userId: string): Promise<TodoItem[]> {
  const { data, error } = await supabase
    .from("todo_items")
    .select("id,user_id,list_id,title,notes,status,priority,is_starred,due_date,due_time,recurrence,tag_ids,subtasks,sort_order,created_at,updated_at")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .not("due_date", "is", null)
    .order("due_date", { ascending: true })
  if (error) return []
  return (data || []) as unknown as TodoItem[]
}

export async function createTodoItem(userId: string, draft: TodoDraft): Promise<TodoItem> {
  const title = (draft.title || "").trim()
  if (!title) throw new Error("Task title is required.")
  const payload = {
    user_id: userId,
    list_id: draft.list_id || null,
    title,
    notes: draft.notes?.trim() || null,
    status: "open" as TodoStatus,
    priority: draft.priority || "none",
    is_starred: Boolean(draft.is_starred),
    due_date: draft.due_date || null,
    due_time: draft.due_time || null,
    reminder_at: draft.reminder_at || null,
    recurrence: draft.recurrence || null,
    tag_ids: Array.from(new Set(draft.tag_ids || [])),
    subtasks: (draft.subtasks || []).filter((s) => s.title.trim()),
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await supabase
    .from("todo_items")
    .insert(payload)
    .select(TODO_ITEM_COLS)
    .single()
  if (error) {
    recordSyncStatus("todo", { ok: false, error: error.message, table: "todo_items" })
    throw new Error(error.message)
  }
  recordSyncStatus("todo", { ok: true, table: "todo_items" })
  invalidateItemsCache(userId)
  notifyTodoCountChanged()
  return data as unknown as TodoItem
}

export async function updateTodoItem(
  userId: string,
  id: string,
  updates: Partial<TodoDraft> & {
    status?: TodoStatus
    completed_at?: string | null
    reminded_at?: string | null
    sort_order?: number
  }
): Promise<TodoItem> {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }
  if (updates.title !== undefined) payload.title = updates.title.trim()
  if (updates.notes !== undefined) payload.notes = updates.notes?.trim() || null
  if (updates.list_id !== undefined) payload.list_id = updates.list_id || null
  if (updates.priority !== undefined) payload.priority = updates.priority
  if (updates.is_starred !== undefined) payload.is_starred = updates.is_starred
  if (updates.due_date !== undefined) payload.due_date = updates.due_date || null
  if (updates.due_time !== undefined) payload.due_time = updates.due_time || null
  if (updates.reminder_at !== undefined) {
    payload.reminder_at = updates.reminder_at || null
    payload.reminded_at = null
  }
  if (updates.reminded_at !== undefined) payload.reminded_at = updates.reminded_at
  if (updates.recurrence !== undefined) payload.recurrence = updates.recurrence || null
  if (updates.tag_ids !== undefined) payload.tag_ids = Array.from(new Set(updates.tag_ids))
  if (updates.subtasks !== undefined) payload.subtasks = updates.subtasks
  if (updates.status !== undefined) payload.status = updates.status
  if (updates.completed_at !== undefined) payload.completed_at = updates.completed_at
  if (updates.sort_order !== undefined) payload.sort_order = updates.sort_order

  const { data, error } = await supabase
    .from("todo_items")
    .update(payload)
    .eq("user_id", userId)
    .eq("id", id)
    .select(TODO_ITEM_COLS)
    .single()
  if (error) {
    recordSyncStatus("todo", { ok: false, error: error.message, table: "todo_items" })
    throw new Error(error.message)
  }
  recordSyncStatus("todo", { ok: true, table: "todo_items" })
  invalidateItemsCache(userId)
  notifyTodoCountChanged()
  return data as unknown as TodoItem
}

/**
 * Completes or re-opens a task. If completing a recurring task, automatically creates
 * the next occurrence (with subtasks reset to unchecked) and returns its ID for Undo.
 */
export async function toggleTodoComplete(
  userId: string,
  item: TodoItem
): Promise<{ updated: TodoItem; nextRecurringId?: string }> {
  const completing = item.status !== "completed"
  const updated = await updateTodoItem(userId, item.id, {
    status: completing ? "completed" : "open",
    completed_at: completing ? new Date().toISOString() : null,
  })

  let nextRecurringId: string | undefined
  if (completing && item.recurrence?.freq) {
    const nextDue = computeNextRecurrenceDate(item.due_date, item.recurrence)
    const nextSubtasks: TodoSubtask[] = (item.subtasks || []).map((s) => ({ ...s, done: false }))
    const created = await createTodoItem(userId, {
      list_id: item.list_id,
      title: item.title,
      notes: item.notes,
      priority: item.priority,
      is_starred: item.is_starred,
      due_date: nextDue,
      due_time: item.due_time,
      recurrence: item.recurrence,
      tag_ids: item.tag_ids,
      subtasks: nextSubtasks,
    })
    nextRecurringId = created.id
  }
  return { updated, nextRecurringId }
}

export async function softDeleteTodoItems(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const now = new Date().toISOString()
  const { error } = await supabase
    .from("todo_items")
    .update({ deleted_at: now, updated_at: now })
    .eq("user_id", userId)
    .in("id", ids)
  if (error) throw new Error(error.message)
  invalidateItemsCache(userId)
  notifyTodoCountChanged()
}

export async function restoreTodoItems(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabase
    .from("todo_items")
    .update({ deleted_at: null, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .in("id", ids)
  if (error) throw new Error(error.message)
  invalidateItemsCache(userId)
  notifyTodoCountChanged()
}

export async function permanentDeleteTodoItems(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabase
    .from("todo_items")
    .delete()
    .eq("user_id", userId)
    .in("id", ids)
  if (error) throw new Error(error.message)
  invalidateItemsCache(userId)
  notifyTodoCountChanged()
}

export async function pruneExpiredTodoTrash(userId: string): Promise<number> {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await supabase
    .from("todo_items")
    .delete()
    .eq("user_id", userId)
    .lt("deleted_at", cutoff)
    .select("id")
  if (error) return 0
  return (data || []).length
}

export async function emptyTodoTrash(userId: string): Promise<void> {
  const { error } = await supabase
    .from("todo_items")
    .delete()
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
  if (error) throw new Error(error.message)
  invalidateItemsCache(userId)
  notifyTodoCountChanged()
}

export async function bulkUpdateTodos(
  userId: string,
  ids: string[],
  patch: {
    status?: TodoStatus
    priority?: TodoPriority
    list_id?: string | null
    is_starred?: boolean
  }
): Promise<void> {
  if (ids.length === 0) return
  const payload: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() }
  if (patch.status === "completed") payload.completed_at = new Date().toISOString()
  if (patch.status === "open") payload.completed_at = null
  const { error } = await supabase
    .from("todo_items")
    .update(payload)
    .eq("user_id", userId)
    .in("id", ids)
  if (error) throw new Error(error.message)
  invalidateItemsCache(userId)
  notifyTodoCountChanged()
}

export async function persistTodoSortOrders(
  userId: string,
  orderedIds: string[]
): Promise<void> {
  const now = new Date().toISOString()
  for (let i = 0; i < orderedIds.length; i++) {
    await supabase
      .from("todo_items")
      .update({ sort_order: i, updated_at: now })
      .eq("user_id", userId)
      .eq("id", orderedIds[i])
  }
  invalidateItemsCache(userId)
}
