import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = process.cwd()

const helpersMod = await import(
  pathToFileURL(path.join(root, "lib", "google-tasks-helpers.ts")).href
)

const {
  GOOGLE_TASKS_SCOPE,
  isMedicationOrPillboxTask,
  toGoogleTasksDue,
  mergeGoogleDuePreservingSlhTime,
  shouldAutoSyncOnOpen,
  planGoogleTasksSync,
  formatSyncSummaryLine,
} = helpersMod

let passed = 0
function test(name, fn) {
  fn()
  console.log(`PASS: ${name}`)
  passed += 1
}

test("1. Incremental consent requests ONLY Google Tasks scope (never added to Calendar connect)", () => {
  assert.equal(GOOGLE_TASKS_SCOPE, "https://www.googleapis.com/auth/tasks")
  const calLibSrc = fs.readFileSync(path.join(root, "lib", "google-calendar.ts"), "utf8")
  assert.ok(!calLibSrc.includes("auth/tasks"), "Calendar OAuth must NOT request tasks scope")

  const tasksServerSrc = fs.readFileSync(path.join(root, "lib", "google-tasks-server.ts"), "utf8")
  assert.ok(tasksServerSrc.includes("scope: GOOGLE_TASKS_SCOPE"), "Tasks OAuth must request ONLY tasks scope")
  assert.ok(tasksServerSrc.includes("include_granted_scopes"), "Tasks OAuth must use incremental consent")
})

test("2. Date-only Google due date preserves existing SLH due_time on same day", () => {
  assert.equal(toGoogleTasksDue("2026-12-25"), "2026-12-25T00:00:00.000Z")
  const preserved = mergeGoogleDuePreservingSlhTime(
    "2026-12-25T00:00:00.000Z",
    "2026-12-25",
    "14:30"
  )
  assert.equal(preserved.due_date, "2026-12-25")
  assert.equal(preserved.due_time, "14:30", "Must NOT erase SLH time for same-day date-only Google value")
})

test("3. Two-way sync planner: creates, completes, newest-wins conflicts, first-sync delete confirmation, and med exclusion", () => {
  const slhTasks = [
    {
      id: "slh-new",
      list_id: null,
      title: "Buy groceries",
      status: "open",
      due_date: "2026-12-26",
      due_time: "10:00",
      updated_at: "2026-12-22T12:00:00Z",
    },
    {
      id: "slh-med",
      list_id: null,
      title: "Taken: Synthetic Med 10mg",
      status: "open",
      due_date: "2026-12-26",
      updated_at: "2026-12-22T12:00:00Z",
    },
    {
      id: "slh-pillbox",
      list_id: null,
      title: "Refill pill box",
      notes: "Pill Box evening slot",
      status: "open",
      due_date: "2026-12-26",
      updated_at: "2026-12-22T12:00:00Z",
    },
    {
      id: "slh-synced-done",
      list_id: null,
      title: "Pay water bill",
      status: "completed",
      due_date: "2026-12-24",
      updated_at: "2026-12-22T14:00:00Z",
      google_task_id: "g-1",
      google_synced_at: "2026-12-22T10:00:00Z",
    },
    {
      id: "slh-deleted-first",
      list_id: null,
      title: "Old task",
      status: "open",
      deleted_at: "2026-12-22T13:00:00Z",
      updated_at: "2026-12-22T13:00:00Z",
      google_task_id: "g-del",
      google_synced_at: "2026-12-22T10:00:00Z",
    },
  ]

  const googleTasks = [
    {
      id: "g-1",
      title: "Pay water bill",
      status: "needsAction",
      updated: "2026-12-22T11:00:00Z",
    },
    {
      id: "g-del",
      title: "Old task",
      status: "needsAction",
      updated: "2026-12-22T10:00:00Z",
    },
    {
      id: "g-new",
      title: "Call plumber",
      status: "needsAction",
      due: "2026-12-27T00:00:00.000Z",
      updated: "2026-12-22T12:00:00Z",
    },
  ]

  assert.equal(isMedicationOrPillboxTask(slhTasks[1]), true)
  assert.equal(isMedicationOrPillboxTask(slhTasks[2]), true)

  // First sync without confirmDeletes -> flags needsDeleteConfirmation
  const firstPlan = planGoogleTasksSync({
    slhTasks,
    googleTasks,
    direction: "two_way",
    firstSyncCompleted: false,
    confirmDeletes: false,
  })
  assert.equal(firstPlan.needsDeleteConfirmation, true)
  assert.equal(firstPlan.toCreateInGoogle.length, 1, "Only non-med new SLH task should push")
  assert.equal(firstPlan.toCreateInGoogle[0].id, "slh-new")
  assert.equal(firstPlan.toCreateInSlh.length, 1)
  assert.equal(firstPlan.toCreateInSlh[0].id, "g-new")
  assert.equal(firstPlan.toUpdateInGoogle.length, 1)
  assert.equal(firstPlan.toUpdateInGoogle[0].googleId, "g-1")

  // Confirmed first sync -> proceeds with delete
  const confirmedPlan = planGoogleTasksSync({
    slhTasks,
    googleTasks,
    direction: "two_way",
    firstSyncCompleted: false,
    confirmDeletes: true,
  })
  assert.equal(confirmedPlan.needsDeleteConfirmation, false)
  assert.equal(confirmedPlan.toDeleteInGoogle.length, 1)

  assert.equal(
    formatSyncSummaryLine({ added: 2, updated: 1, deleted: 1, conflicts: 0 }),
    "Added 2, updated 1, deleted 1, conflicts 0"
  )
})

test("4. Auto-sync cooldown (10 min max on open, zero background polling) & Calendar shortcut + migration wiring", () => {
  const now = Date.parse("2026-12-22T15:00:00Z")
  assert.equal(shouldAutoSyncOnOpen("2026-12-22T14:55:00Z", true, now), false)
  assert.equal(shouldAutoSyncOnOpen("2026-12-22T14:49:00Z", true, now), true)
  assert.equal(shouldAutoSyncOnOpen(null, false, now), false)

  const todoSrc = fs.readFileSync(path.join(root, "components", "todo", "TodoApp.tsx"), "utf8")
  assert.ok(todoSrc.includes('data-todo-calendar-btn="true"'), "To-Do header must have Calendar button")
  assert.ok(todoSrc.includes('data-todo-view-calendar-btn="true"'), "Dated tasks must have View on Calendar button")
  assert.ok(todoSrc.includes('data-todo-google-tasks-prompt="true"'), "Unconnected users see calm Sync prompt")

  const calSrc = fs.readFileSync(path.join(root, "components", "central-calendar-page.tsx"), "utf8")
  assert.ok(calSrc.includes('fromParam === "ToDo"'), "Back from Calendar must return to To-Do")
  assert.ok(calSrc.includes('searchParams.get("date")'), "Calendar must honor ?date= param")

  const migSql = fs.readFileSync(
    path.join(root, "supabase", "migrations", "20261225_todo_google_tasks_sync.sql"),
    "utf8"
  )
  assert.ok(migSql.includes("google_task_id"))
  assert.ok(migSql.includes("user_google_tasks_tokens"))
  assert.ok(migSql.includes("ENABLE ROW LEVEL SECURITY"))
  assert.ok(migSql.includes("NOTIFY pgrst, 'reload schema'"))
})

console.log(`\nAll ${passed} Google Tasks sync & Calendar shortcut tests passed.`)
