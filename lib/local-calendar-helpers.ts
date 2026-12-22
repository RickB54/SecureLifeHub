// Pure TypeScript helpers for Local Calendar events, destination rules, and verified Google responses.
// Zero React/Supabase imports so unit tests run directly in Node.

export const LOCAL_CALENDAR_ID = "__slh_local__"
export const LOCAL_CALENDAR_NAME = "Local Calendar"
export const LOCAL_CALENDAR_COLOR = "#14b8a6"
export const LOCAL_EVENTS_CACHE_PREFIX = "slh_local_cal_events_v1"

export type CalendarEventDestination = "google" | "local"
export type AdminDefaultCalendarDestination = "auto" | "always_local" | "always_google"

export interface LocalCalendarEvent {
  id: string
  user_id: string
  title: string
  start_at: string // YYYY-MM-DD for all-day, or local/ISO datetime string
  end_at: string | null
  all_day: boolean
  location: string | null
  description: string | null
  reminder_minutes: number | null
  color: string | null
  recurrence: string | null
  created_at: string
  updated_at: string
}

export interface LocalCalendarEventInput {
  title: string
  start_at: string
  end_at?: string | null
  all_day: boolean
  location?: string | null
  description?: string | null
  reminder_minutes?: number | null
  color?: string | null
  recurrence?: string | null
}

export interface GoogleWriteVerificationResult {
  ok: boolean
  eventId?: string
  error?: string
  notConnected?: boolean
  expired?: boolean
}

export const GOOGLE_NOT_CONNECTED_ERROR =
  "Google Calendar is not connected for this account. Connect it, or save to your Local Calendar instead."

/**
 * Verifies that a Google Calendar create API response actually succeeded AND returned a confirmed event id.
 * Never treats missing token, expired token, 401/403, quota, or network errors as success.
 */
export function verifyGoogleCreateResponse(params: {
  isConnected: boolean
  isExpired: boolean
  hasSessionToken: boolean
  status?: number
  ok?: boolean
  data?: any
  networkError?: string | null
}): GoogleWriteVerificationResult {
  if (!params.hasSessionToken || !params.isConnected || params.isExpired) {
    return {
      ok: false,
      notConnected: !params.isConnected,
      expired: params.isExpired,
      error: GOOGLE_NOT_CONNECTED_ERROR,
    }
  }
  if (params.networkError) {
    return {
      ok: false,
      error: `${GOOGLE_NOT_CONNECTED_ERROR} (${params.networkError})`,
    }
  }
  const status = params.status ?? 0
  if (status === 401 || params.data?.expired) {
    return {
      ok: false,
      expired: true,
      error: GOOGLE_NOT_CONNECTED_ERROR,
    }
  }
  if (status === 403 || status === 429 || !params.ok) {
    const serverMsg = String(params.data?.error || "").trim()
    const isMissingToken =
      /not connected|no google|token|auth/i.test(serverMsg) || status === 401 || status === 403
    return {
      ok: false,
      notConnected: isMissingToken,
      error: isMissingToken
        ? GOOGLE_NOT_CONNECTED_ERROR
        : serverMsg || GOOGLE_NOT_CONNECTED_ERROR,
    }
  }
  const confirmedId = String(params.data?.event?.id || "").trim()
  if (!confirmedId) {
    return {
      ok: false,
      error: "Google Calendar did not confirm the new event ID. Your event was not saved.",
    }
  }
  return { ok: true, eventId: confirmedId }
}

/**
 * Verifies Google update/delete API responses (never silently treats 401/403/500/network errors as success).
 */
export function verifyGoogleMutationResponse(params: {
  isConnected: boolean
  isExpired: boolean
  hasSessionToken: boolean
  status?: number
  ok?: boolean
  data?: any
  networkError?: string | null
}): GoogleWriteVerificationResult {
  if (!params.hasSessionToken || !params.isConnected || params.isExpired) {
    return {
      ok: false,
      notConnected: !params.isConnected,
      expired: params.isExpired,
      error: GOOGLE_NOT_CONNECTED_ERROR,
    }
  }
  if (params.networkError) {
    return { ok: false, error: params.networkError }
  }
  if (params.status === 401 || params.data?.expired) {
    return { ok: false, expired: true, error: GOOGLE_NOT_CONNECTED_ERROR }
  }
  if (!params.ok || params.data?.success === false) {
    return {
      ok: false,
      error: String(params.data?.error || "Google Calendar request failed."),
    }
  }
  return { ok: true }
}

/**
 * Resolves the default destination for Add Event based on Google connection state and Admin settings.
 */
export function resolveAddEventDestination(params: {
  isConnected: boolean
  isExpired: boolean
  adminDefaultDestination?: AdminDefaultCalendarDestination
  allowLocalCalendar?: boolean
  forcedDestination?: CalendarEventDestination | null
}): {
  destination: CalendarEventDestination
  googleEnabled: boolean
  localEnabled: boolean
} {
  const googleEnabled = Boolean(params.isConnected && !params.isExpired)
  const localEnabled = params.allowLocalCalendar !== false

  if (params.forcedDestination === "local" && localEnabled) {
    return { destination: "local", googleEnabled, localEnabled }
  }
  if (params.forcedDestination === "google" && googleEnabled) {
    return { destination: "google", googleEnabled, localEnabled }
  }

  if (!googleEnabled) {
    return {
      destination: localEnabled ? "local" : "google",
      googleEnabled,
      localEnabled,
    }
  }

  const pref = params.adminDefaultDestination || "auto"
  if (pref === "always_local" && localEnabled) {
    return { destination: "local", googleEnabled, localEnabled }
  }
  return { destination: "google", googleEnabled, localEnabled }
}

export function getLocalEventsCacheKey(userId?: string | null): string {
  const safeUid = (userId || "").trim()
  return safeUid ? `${LOCAL_EVENTS_CACHE_PREFIX}_${safeUid}` : ""
}

export function readCachedLocalCalendarEvents(
  userId?: string | null,
  storage?: Pick<Storage, "getItem"> | null
): LocalCalendarEvent[] {
  const key = getLocalEventsCacheKey(userId)
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!key || !store) return []
  try {
    const raw = store.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // Defense in depth: only return events matching userId
    return parsed.filter((ev) => ev && ev.id && (!userId || ev.user_id === userId))
  } catch {
    return []
  }
}

export function writeCachedLocalCalendarEvents(
  userId: string | null | undefined,
  events: LocalCalendarEvent[],
  storage?: Pick<Storage, "setItem"> | null
): void {
  const key = getLocalEventsCacheKey(userId)
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!key || !store) return
  try {
    store.setItem(key, JSON.stringify(events))
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Formats a local event for Dashboard Today / Coming up, respecting hideAllDetails.
 */
export function formatLocalEventTitleForPrivacy(title: string, hideAllDetails: boolean): string {
  if (hideAllDetails) return "Local event"
  return String(title || "Local event").trim() || "Local event"
}
