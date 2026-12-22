// Pure TypeScript shared item-type detector and Open-target router for Calendar, Today, and Coming up.
// Zero React/Supabase imports so unit tests run directly in Node.

export type CalendarItemKind =
  | "todo"
  | "appointment"
  | "google"
  | "local"
  | "correspondence"
  | "subscription"
  | "vehicle"
  | "home"
  | "bill"
  | "budget"
  | "goal"
  | "travel"
  | "fitness"
  | "business"
  | "other"

export interface OpenTargetResult {
  kind: CalendarItemKind
  route: string
  label: string
  appName: string
}

export interface RoutableCalendarItemLike {
  id?: string
  uid?: string
  source?: string
  isAppointment?: boolean
  googleEvent?: { id?: string } | null
  localEvent?: { id?: string } | null
  slhItem?: {
    id?: string
    section?: string
    isAppointment?: boolean
    isTodo?: boolean
    isCorrespondence?: boolean
    correspondenceId?: string
    todoItem?: { id?: string } | null
  } | null
}

/**
 * Extracts the raw To-Do UUID whether stored as "todo:<uuid>" or inside slhItem.todoItem.id.
 */
export function extractTodoIdFromCalendarItem(item?: RoutableCalendarItemLike | null): string | null {
  if (!item) return null
  if (item.slhItem?.todoItem?.id) return String(item.slhItem.todoItem.id)
  const slhId = String(item.slhItem?.id || item.id || "")
  if (slhId.startsWith("todo:")) return slhId.slice(5)
  if (item.slhItem?.isTodo && slhId) return slhId
  return null
}

/**
 * Determines the authoritative item kind from source and type metadata.
 * Never defaults non-appointment SLH items to "appointment".
 */
export function getCalendarItemKind(item?: RoutableCalendarItemLike | null): CalendarItemKind {
  if (!item) return "other"
  if (item.source === "local" || item.localEvent) return "local"

  const slh = item.slhItem
  if (slh) {
    if (slh.isTodo || String(slh.id || "").startsWith("todo:") || slh.todoItem) {
      return "todo"
    }
    if (slh.isCorrespondence) return "correspondence"
    if (item.isAppointment || slh.isAppointment) return "appointment"
    switch (slh.section) {
      case "tasks":
        return "todo"
      case "subscriptions":
        return "subscription"
      case "vehicles":
        return "vehicle"
      case "bills":
        return "bill"
      case "budget":
        return "budget"
      case "goals":
        return "goal"
      case "travel":
        return "travel"
      case "fitness":
        return "fitness"
      case "business":
        return "business"
      default:
        return "other"
    }
  }

  if (item.source === "todo") return "todo"
  if (item.source === "health" || item.isAppointment) return "appointment"
  if (item.source === "subscription") return "subscription"
  if (item.source === "home") return "home"
  if (item.source === "vehicle") return "vehicle"
  if (item.source === "bill") return "bill"
  if (item.source === "google" || item.googleEvent) return "google"
  return "other"
}

/**
 * Single shared routing helper used by Calendar EventActionSheet, Dashboard Today,
 * Coming up, search, and any "Open in ..." button.
 */
export function getOpenTarget(item?: RoutableCalendarItemLike | null): OpenTargetResult {
  const kind = getCalendarItemKind(item)
  const rawId = String(item?.slhItem?.id || item?.id || "").trim()

  switch (kind) {
    case "todo": {
      const todoId = extractTodoIdFromCalendarItem(item)
      return {
        kind: "todo",
        route: todoId ? `/?page=todo&task=${encodeURIComponent(todoId)}` : "/?page=todo",
        label: "Open in To-Do",
        appName: "To-Do",
      }
    }
    case "appointment":
      return {
        kind: "appointment",
        route: rawId
          ? `/?page=type-health-records&tab=appointments&highlight=${encodeURIComponent(rawId)}`
          : "/?page=type-health-records&tab=appointments",
        label: "Open appointment",
        appName: "Health Appointments",
      }
    case "correspondence": {
      const corrId = item?.slhItem?.correspondenceId || rawId
      return {
        kind: "correspondence",
        route: corrId
          ? `/?page=type-health-records&tab=doctors&correspondence=master&corrId=${encodeURIComponent(corrId)}`
          : "/?page=type-health-records&tab=doctors",
        label: "Open in Correspondence",
        appName: "Correspondence",
      }
    }
    case "subscription":
      return {
        kind: "subscription",
        route: rawId
          ? `/?page=type-subscriptions&highlight=${encodeURIComponent(rawId)}`
          : "/?page=type-subscriptions",
        label: "Open in Subscriptions",
        appName: "Subscriptions",
      }
    case "vehicle":
      return {
        kind: "vehicle",
        route: "/?page=type-vehicles",
        label: "Open in Auto",
        appName: "Auto",
      }
    case "home":
      return {
        kind: "home",
        route: "/?page=home-automation",
        label: "Open in Home Automation",
        appName: "Home Automation",
      }
    case "bill":
      return {
        kind: "bill",
        route: "/?page=type-bills",
        label: "Open in Bills",
        appName: "Bills",
      }
    case "budget":
      return {
        kind: "budget",
        route: "/?page=type-budget",
        label: "Open in Budget",
        appName: "Budget",
      }
    case "goal":
      return {
        kind: "goal",
        route: "/?page=type-goals",
        label: "Open in Goals",
        appName: "Goals",
      }
    case "travel":
      return {
        kind: "travel",
        route: "/?page=type-travel",
        label: "Open in Travel",
        appName: "Travel",
      }
    case "fitness":
      return {
        kind: "fitness",
        route: "/?page=type-gdft",
        label: "Open in Fitness",
        appName: "Gym Day Fit Tracker",
      }
    case "business":
      return {
        kind: "business",
        route: "/?page=type-business",
        label: "Open in Business",
        appName: "Business",
      }
    case "local":
    case "google":
    default:
      return {
        kind,
        route: "/calendar",
        label: "Open in Calendar",
        appName: "Calendar",
      }
  }
}
