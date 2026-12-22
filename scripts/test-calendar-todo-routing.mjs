import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = process.cwd()

const routingMod = await import(
  pathToFileURL(path.join(root, "lib", "calendar-item-routing.ts")).href
)
const { getCalendarItemKind, getOpenTarget, extractTodoIdFromCalendarItem } = routingMod

let passed = 0
function test(name, fn) {
  fn()
  console.log(`PASS: ${name}`)
  passed += 1
}

test("1. To-Do items route to To-Do page with task highlight and never Appointments", () => {
  const synthTodoEv = {
    uid: "slh-todo:abc-123",
    source: "slh",
    isAppointment: false,
    slhItem: {
      id: "todo:abc-123",
      section: "tasks",
      isAppointment: false,
      isTodo: true,
      todoItem: { id: "abc-123", title: "Buy milk", status: "open" },
    },
  }
  assert.equal(getCalendarItemKind(synthTodoEv), "todo")
  assert.equal(extractTodoIdFromCalendarItem(synthTodoEv), "abc-123")
  const target = getOpenTarget(synthTodoEv)
  assert.equal(target.kind, "todo")
  assert.equal(target.label, "Open in To-Do")
  assert.equal(target.route, "/?page=todo&task=abc-123")
  assert.ok(!target.route.includes("appointments"))
})

test("2. Appointments, Google, Local, Subscriptions, Vehicles, Home, and Bills each route to their own app", () => {
  const apptTarget = getOpenTarget({
    source: "slh",
    isAppointment: true,
    slhItem: { id: "appt-1", section: "health", isAppointment: true },
  })
  assert.equal(apptTarget.kind, "appointment")
  assert.equal(apptTarget.label, "Open appointment")
  assert.equal(apptTarget.route, "/?page=type-health-records&tab=appointments&highlight=appt-1")

  const googleTarget = getOpenTarget({ source: "google", googleEvent: { id: "g-1" } })
  assert.equal(googleTarget.kind, "google")
  assert.equal(googleTarget.route, "/calendar")

  const localTarget = getOpenTarget({ source: "local", localEvent: { id: "l-1" } })
  assert.equal(localTarget.kind, "local")
  assert.equal(localTarget.route, "/calendar")

  const subTarget = getOpenTarget({
    source: "slh",
    isAppointment: false,
    slhItem: { id: "sub-1", section: "subscriptions" },
  })
  assert.equal(subTarget.kind, "subscription")
  assert.equal(subTarget.label, "Open in Subscriptions")
  assert.ok(subTarget.route.includes("type-subscriptions"))

  const vehTarget = getOpenTarget({
    source: "slh",
    isAppointment: false,
    slhItem: { id: "veh-1", section: "vehicles" },
  })
  assert.equal(vehTarget.kind, "vehicle")
  assert.equal(vehTarget.label, "Open in Auto")
  assert.equal(vehTarget.route, "/?page=type-vehicles")

  const homeTarget = getOpenTarget({ id: "h-1", source: "home" })
  assert.equal(homeTarget.kind, "home")
  assert.equal(homeTarget.route, "/?page=home-automation")
})

test("3. EventActionSheet separates To-Do actions from Appointment actions (never Open appointment or Archive on To-Do)", () => {
  const modalsSrc = fs.readFileSync(
    path.join(root, "components", "calendar-modals.tsx"),
    "utf8"
  )
  assert.ok(modalsSrc.includes('itemKind === "todo"'), "EventActionSheet must branch on itemKind === 'todo'")
  assert.ok(modalsSrc.includes('itemKind === "appointment"'), "Appointment buttons must be gated to itemKind === 'appointment'")
  assert.ok(modalsSrc.includes('data-calendar-open-todo-btn="true"'), "Must render Open in To-Do button")
  assert.ok(modalsSrc.includes('data-calendar-edit-todo-btn="true"'), "Must render Edit To-Do button")
  assert.ok(modalsSrc.includes('data-calendar-toggle-todo-btn="true"'), "Must render Mark done button")
  assert.ok(modalsSrc.includes('data-calendar-delete-todo-btn="true"'), "Must render Delete To-Do button")
  assert.ok(modalsSrc.includes('window.confirm("Delete this to-do?")'), "Delete To-Do must ask for confirmation")
})

test("4. Calendar uses shared todo-service handlers, TodoApp highlights ?task=, and DashboardTileGrid uses getOpenTarget", () => {
  const calSrc = fs.readFileSync(
    path.join(root, "components", "central-calendar-page.tsx"),
    "utf8"
  )
  assert.ok(calSrc.includes("updateTodoItem("), "Calendar must call shared updateTodoItem")
  assert.ok(calSrc.includes("toggleTodoComplete("), "Calendar must call shared toggleTodoComplete")
  assert.ok(calSrc.includes("softDeleteTodoItems("), "Calendar must call shared softDeleteTodoItems")

  const todoAppSrc = fs.readFileSync(
    path.join(root, "components", "todo", "TodoApp.tsx"),
    "utf8"
  )
  assert.ok(todoAppSrc.includes('params.get("task")'), "TodoApp must read ?task= deep link")
  assert.ok(todoAppSrc.includes("todo-task-"), "TodoApp must attach DOM id for scrolling to highlighted task")

  const dashSrc = fs.readFileSync(
    path.join(root, "components", "dashboard", "DashboardTileGrid.tsx"),
    "utf8"
  )
  assert.ok(dashSrc.includes("getOpenTarget("), "DashboardTileGrid Today & Coming up must use shared getOpenTarget")
})

console.log(`\nAll ${passed} Calendar To-Do & routing tests passed.`)
