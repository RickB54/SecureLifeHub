// Persistent client cache + early, deduplicated Google Calendar prefetcher for the Dashboard
// (zero polling, 5-minute freshness window, 8-second timeout, unit-testable in Node).

export const CALENDAR_CACHE_REFRESH_MS = 5 * 60 * 1000 // 5 minutes
export const CALENDAR_FETCH_TIMEOUT_MS = 8_000 // 8 seconds
const STORAGE_PREFIX = "slh_dash_gcal_cache_v1_"

export interface CachedDashboardCalendarEvent {
  id: string
  summary: string
  status?: string
  calendarName?: string
  description?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
  extendedProperties?: { private?: Record<string, string> }
}

export interface DashboardCalendarCachePayload {
  fetchedAt: number
  events: CachedDashboardCalendarEvent[]
}

export interface DashboardCalendarState {
  userId: string | null
  events: CachedDashboardCalendarEvent[]
  hasCache: boolean
  loading: boolean
  error: string | null
  fetchedAt: number | null
}

type StateListener = (state: DashboardCalendarState) => void

const memoryStorage = new Map<string, DashboardCalendarCachePayload>()
const listeners = new Set<StateListener>()
let inFlightKey: string | null = null
let inFlightPromise: Promise<DashboardCalendarState> | null = null

let currentState: DashboardCalendarState = {
  userId: null,
  events: [],
  hasCache: false,
  loading: false,
  error: null,
  fetchedAt: null,
}

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`
}

function stripEventForCache(ev: any): CachedDashboardCalendarEvent {
  return {
    id: String(ev?.id || ""),
    summary: String(ev?.summary || ""),
    status: ev?.status ? String(ev.status) : undefined,
    calendarName: ev?.calendarName ? String(ev.calendarName) : undefined,
    description: ev?.description ? String(ev.description).slice(0, 120) : undefined,
    start: ev?.start
      ? {
          ...(ev.start.dateTime ? { dateTime: String(ev.start.dateTime) } : {}),
          ...(ev.start.date ? { date: String(ev.start.date) } : {}),
        }
      : undefined,
    end: ev?.end
      ? {
          ...(ev.end.dateTime ? { dateTime: String(ev.end.dateTime) } : {}),
          ...(ev.end.date ? { date: String(ev.end.date) } : {}),
        }
      : undefined,
    extendedProperties: ev?.extendedProperties?.private
      ? { private: { ...ev.extendedProperties.private } }
      : undefined,
  }
}

export function readDashboardCalendarCache(userId?: string | null): DashboardCalendarCachePayload | null {
  if (!userId) return null
  const key = storageKey(userId)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(key)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed.fetchedAt !== "number" || !Array.isArray(parsed.events)) {
        return null
      }
      return { fetchedAt: parsed.fetchedAt, events: parsed.events }
    } catch {
      return null
    }
  }
  return memoryStorage.get(key) || null
}

export function writeDashboardCalendarCache(
  userId: string | null | undefined,
  events: any[],
  fetchedAt: number = Date.now()
): DashboardCalendarCachePayload | null {
  if (!userId) return null
  const payload: DashboardCalendarCachePayload = {
    fetchedAt,
    events: (events || []).map(stripEventForCache),
  }
  const key = storageKey(userId)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(key, JSON.stringify(payload))
      return payload
    } catch {
      // fall through to memory cache
    }
  }
  memoryStorage.set(key, payload)
  return payload
}

export function clearDashboardCalendarCache(userId?: string | null): void {
  if (!userId) return
  const key = storageKey(userId)
  memoryStorage.delete(key)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // ignore
    }
  }
}

export function isCalendarCacheFresh(
  fetchedAtMs: number | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs: number = CALENDAR_CACHE_REFRESH_MS
): boolean {
  if (!fetchedAtMs || !Number.isFinite(fetchedAtMs)) return false
  return nowMs - fetchedAtMs < maxAgeMs
}

export function calendarEventsChanged(
  prevEvents: CachedDashboardCalendarEvent[],
  nextEvents: CachedDashboardCalendarEvent[]
): boolean {
  if (prevEvents.length !== nextEvents.length) return true
  const sig = (e: CachedDashboardCalendarEvent) =>
    `${e.id}|${e.summary}|${e.status || ""}|${e.start?.dateTime || e.start?.date || ""}|${e.end?.dateTime || e.end?.date || ""}`
  for (let i = 0; i < prevEvents.length; i++) {
    if (sig(prevEvents[i]) !== sig(nextEvents[i])) return true
  }
  return false
}

function emitState(next: DashboardCalendarState) {
  currentState = next
  listeners.forEach((fn) => {
    try {
      fn(currentState)
    } catch {
      // ignore subscriber errors
    }
  })
}

export function resetDashboardCalendarMemoryState(): void {
  inFlightKey = null
  inFlightPromise = null
  emitState({
    userId: null,
    events: [],
    hasCache: false,
    loading: false,
    error: null,
    fetchedAt: null,
  })
}

/**
 * Synchronously returns the current state for `userId`, hydrating immediately from client storage
 * if available so the Dashboard renders cached Google Calendar events on first paint.
 */
export function getDashboardCalendarState(userId?: string | null): DashboardCalendarState {
  if (!userId) {
    return {
      userId: null,
      events: [],
      hasCache: false,
      loading: false,
      error: null,
      fetchedAt: null,
    }
  }
  if (currentState.userId === userId) {
    return currentState
  }
  const cached = readDashboardCalendarCache(userId)
  if (cached) {
    currentState = {
      userId,
      events: cached.events,
      hasCache: true,
      loading: false,
      error: null,
      fetchedAt: cached.fetchedAt,
    }
    return currentState
  }
  return {
    userId,
    events: [],
    hasCache: false,
    loading: false,
    error: null,
    fetchedAt: null,
  }
}

export function subscribeDashboardCalendarState(listener: StateListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Starts (or reuses) a single Google Calendar fetch for today through +14 days.
 * - Immediately hydrates from client storage so cached events paint instantly.
 * - Skips network if cache is < 5 minutes old (unless `force` is true).
 * - Enforces an 8-second timeout and reports "Calendar unavailable. Tap to retry" on failure when uncached.
 * - Updates listeners only when something changed (or first load completes).
 */
export async function prefetchDashboardCalendarEvents(
  userId: string | null | undefined,
  accessToken: string | null | undefined,
  options?: {
    force?: boolean
    fetchImpl?: typeof fetch
    timeoutMs?: number
    nowMs?: number
    onEventsLoaded?: (events: CachedDashboardCalendarEvent[]) => void
  }
): Promise<DashboardCalendarState> {
  if (!userId || !accessToken) {
    return getDashboardCalendarState(userId)
  }

  const nowMs = options?.nowMs ?? Date.now()
  const force = Boolean(options?.force)
  const cached = readDashboardCalendarCache(userId)

  // Hydrate cached events immediately
  if (cached) {
    if (
      currentState.userId !== userId ||
      !currentState.hasCache ||
      currentState.fetchedAt !== cached.fetchedAt
    ) {
      emitState({
        userId,
        events: cached.events,
        hasCache: true,
        loading: false,
        error: null,
        fetchedAt: cached.fetchedAt,
      })
    }
    // Refetch at most once per 5 minutes unless manually forced
    if (!force && isCalendarCacheFresh(cached.fetchedAt, nowMs)) {
      return currentState
    }
  } else {
    emitState({
      userId,
      events: [],
      hasCache: false,
      loading: true,
      error: null,
      fetchedAt: null,
    })
  }

  const key = `${userId}:${force ? "force" : "bg"}`
  if (inFlightPromise && inFlightKey === key) {
    return inFlightPromise
  }

  const fetchFn = options?.fetchImpl ?? (typeof fetch !== "undefined" ? fetch : null)
  if (!fetchFn) {
    return currentState
  }

  const timeoutMs = options?.timeoutMs ?? CALENDAR_FETCH_TIMEOUT_MS
  inFlightKey = key

  const run = (async (): Promise<DashboardCalendarState> => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null
    const timerId =
      controller && timeoutMs > 0
        ? setTimeout(() => {
            try {
              controller.abort()
            } catch {
              // ignore
            }
          }, timeoutMs)
        : null

    try {
      const now = new Date(nowMs)
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14, 23, 59, 59)
      const params = new URLSearchParams({
        timeMin: start.toISOString(),
        timeMax: end.toISOString(),
      })

      const res = await fetchFn(`/api/google-calendar/events?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        ...(controller ? { signal: controller.signal } : {}),
      })

      if (!res.ok) {
        // 401/404 with connected:false means user hasn't connected Google Calendar; don't show error
        const body = await res.json().catch(() => null)
        if (body && body.connected === false) {
          emitState({
            userId,
            events: cached ? cached.events : [],
            hasCache: Boolean(cached),
            loading: false,
            error: null,
            fetchedAt: cached?.fetchedAt ?? null,
          })
          return currentState
        }
        throw new Error(`HTTP ${res.status}`)
      }

      const data = await res.json().catch(() => null)
      if (!data || !Array.isArray(data.events)) {
        if (data && data.connected === false) {
          emitState({
            userId,
            events: [],
            hasCache: false,
            loading: false,
            error: null,
            fetchedAt: null,
          })
          return currentState
        }
        throw new Error("Invalid calendar response")
      }

      const freshAt = Date.now()
      const saved = writeDashboardCalendarCache(userId, data.events, freshAt)
      const nextEvents = saved ? saved.events : data.events.map(stripEventForCache)
      const changed = !cached || calendarEventsChanged(cached.events, nextEvents)

      options?.onEventsLoaded?.(nextEvents)

      // Update UI only if something changed or we had no cache yet
      if (changed || currentState.loading || currentState.error) {
        emitState({
          userId,
          events: nextEvents,
          hasCache: true,
          loading: false,
          error: null,
          fetchedAt: freshAt,
        })
      } else {
        currentState = { ...currentState, fetchedAt: freshAt, loading: false, error: null }
      }
      return currentState
    } catch {
      // Keep cached events visible if we had them; show retry message only when there is no cache
      emitState({
        userId,
        events: cached ? cached.events : [],
        hasCache: Boolean(cached),
        loading: false,
        error: cached ? null : "Calendar unavailable. Tap to retry",
        fetchedAt: cached?.fetchedAt ?? null,
      })
      return currentState
    } finally {
      if (timerId) clearTimeout(timerId)
      if (inFlightKey === key) {
        inFlightKey = null
        inFlightPromise = null
      }
    }
  })()

  inFlightPromise = run
  return run
}
