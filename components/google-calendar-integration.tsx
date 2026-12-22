"use client"

import React, { useState, useEffect, useMemo, useCallback } from "react"
import {
  Calendar as CalendarIcon,
  Plus,
  RefreshCw,
  AlertCircle,
  Check,
  Clock,
  MapPin,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Shield,
  LogOut,
  AlertTriangle,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { toast } from "sonner"
import { GoogleCalendarItem, GoogleCalendarEventItem } from "@/lib/google-calendar"
import { setSharedCalendarCache } from "@/lib/calendar-section-config"
import { HealthTooltip } from "./health-ui/health-tooltip"

interface GoogleCalendarIntegrationProps {
  theme: string
  existingAppointments: any[]
  onScheduleAppointment: () => void
  onAddEventAsAppointment?: (ev: GoogleCalendarEventItem) => void
  onEventsLoaded?: (events: GoogleCalendarEventItem[]) => void
  onConnectionChange?: (connected: boolean) => void
  collapseCommand?: { action: "collapse" | "expand"; seq: number } | null
}

const STORAGE_KEY_SELECTED_CALS = "slh_gcal_selected_calendars"
const STORAGE_KEY_GCAL_SECTIONS = "slh_gcal_sections_v1"

interface GcalSectionsState {
  blockOpen: boolean
  chooseCalendarsOpen: boolean
  upcomingEventsOpen: boolean
}

const DEFAULT_GCAL_SECTIONS: GcalSectionsState = {
  blockOpen: false,
  chooseCalendarsOpen: false,
  upcomingEventsOpen: true,
}

export default function GoogleCalendarIntegration({
  theme,
  existingAppointments,
  onScheduleAppointment,
  onAddEventAsAppointment,
  onEventsLoaded,
  onConnectionChange,
  collapseCommand = null,
}: GoogleCalendarIntegrationProps) {
  const { session } = useAuth()
  const accessToken = session?.access_token

  const [mounted, setMounted] = useState(false)
  const [isConnected, setIsConnected] = useState(false)
  const [isExpired, setIsExpired] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [gcalSections, setGcalSections] = useState<GcalSectionsState>(DEFAULT_GCAL_SECTIONS)
  const [showAllUpcoming, setShowAllUpcoming] = useState(false)

  useEffect(() => {
    setMounted(true)
    try {
      const raw = localStorage.getItem(STORAGE_KEY_GCAL_SECTIONS)
      if (raw) {
        const parsed = JSON.parse(raw)
        setGcalSections({
          blockOpen: Boolean(parsed.blockOpen),
          chooseCalendarsOpen: Boolean(parsed.chooseCalendarsOpen),
          upcomingEventsOpen: parsed.upcomingEventsOpen !== false,
        })
      }
    } catch {
      // ignore
    }
  }, [])

  const updateGcalSections = useCallback((updater: (prev: GcalSectionsState) => GcalSectionsState) => {
    setGcalSections((prev) => {
      const next = updater(prev)
      try {
        localStorage.setItem(STORAGE_KEY_GCAL_SECTIONS, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  useEffect(() => {
    if (!collapseCommand) return
    const open = collapseCommand.action === "expand"
    updateGcalSections(() => ({
      blockOpen: open,
      chooseCalendarsOpen: open,
      upcomingEventsOpen: open,
    }))
  }, [collapseCommand, updateGcalSections])

  const [calendars, setCalendars] = useState<GoogleCalendarItem[]>([])
  const [selectedCalendarIds, setSelectedCalendarIds] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(STORAGE_KEY_SELECTED_CALS)
        if (saved) return JSON.parse(saved)
      } catch {}
    }
    return []
  })

  const [events, setEvents] = useState<GoogleCalendarEventItem[]>([])
  const [cachedAt, setCachedAt] = useState<number | null>(null)

  // 1. Check connection status
  const checkStatus = useCallback(async () => {
    if (!accessToken) return
    try {
      const res = await fetch("/api/google-calendar/status", {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()
      setIsConnected(!!data.connected)
      setIsExpired(!!data.expired)
      onConnectionChange?.(!!data.connected && !data.expired)
      return data
    } catch (e: any) {
      console.error("Status check failed:", e)
      setIsConnected(false)
      onConnectionChange?.(false)
      return { connected: false }
    }
  }, [accessToken, onConnectionChange])

  // 2. Fetch calendars
  const loadCalendars = useCallback(async () => {
    if (!accessToken) return
    try {
      const res = await fetch("/api/google-calendar/calendars", {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()

      if (data.expired) {
        setIsExpired(true)
        toast.error("Google Calendar session expired. Please click Reconnect.")
        return
      }

      if (!res.ok) {
        throw new Error(data.error || "Failed to load calendars")
      }

      const list: GoogleCalendarItem[] = data.calendars || []
      setCalendars(list)

      // Set initial selected calendars if none selected yet
      setSelectedCalendarIds((prev) => {
        if (prev.length > 0) return prev
        const primary = list.find((c) => c.primary)
        const initial = primary ? [primary.id] : list.map((c) => c.id)
        if (typeof window !== "undefined") {
          localStorage.setItem(STORAGE_KEY_SELECTED_CALS, JSON.stringify(initial))
        }
        return initial
      })
    } catch (e: any) {
      setError(e.message)
    }
  }, [accessToken])

  // 3. Fetch events (Next 60 days, cached for 10 minutes)
  const loadEvents = useCallback(
    async (forceRefresh = false) => {
      if (!accessToken || selectedCalendarIds.length === 0) {
        setEvents([])
        onEventsLoaded?.([])
        return
      }

      if (forceRefresh) {
        setIsRefreshing(true)
      } else {
        setIsLoading(true)
      }
      setError(null)

      try {
        const params = new URLSearchParams({
          calendarIds: selectedCalendarIds.join(","),
        })
        if (forceRefresh) params.set("refresh", "true")

        const res = await fetch(`/api/google-calendar/events?${params.toString()}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        const data = await res.json()

        if (data.expired) {
          setIsExpired(true)
          toast.error("Google Calendar session expired. Please click Reconnect.")
          return
        }

        if (!res.ok) {
          throw new Error(data.error || "Failed to load calendar events")
        }

        const loadedEvents: GoogleCalendarEventItem[] = data.events || []
        setEvents(loadedEvents)
        if (data.cachedAt) setCachedAt(data.cachedAt)
        setSharedCalendarCache({
          events: loadedEvents,
          calendars,
          cachedAt: data.cachedAt || Date.now(),
        })
        onEventsLoaded?.(loadedEvents)

        if (forceRefresh) {
          toast.success("Calendar events refreshed")
        }
      } catch (e: any) {
        setError(e.message)
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
      }
    },
    [accessToken, selectedCalendarIds, onEventsLoaded]
  )

  // 4. Handle OAuth connect initiation
  const handleConnect = async () => {
    if (!accessToken) {
      toast.error("Please sign in to Secure Life Hub first.")
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const res = await fetch("/api/google-calendar/auth-url", {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()

      if (!res.ok) {
        if (data.needsConfig) {
          setError(
            `Google OAuth credentials missing.\n\nPlease set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local.\nRedirect URI: ${data.redirectUri}`
          )
          return
        }
        throw new Error(data.error || "Failed to start Google connection")
      }

      if (data.url) {
        window.location.href = data.url
      }
    } catch (e: any) {
      setError(e.message)
      toast.error(e.message)
    } finally {
      setIsLoading(false)
    }
  }

  // 5. Handle OAuth Callback from URL param (?gcal_code=...)
  useEffect(() => {
    if (typeof window === "undefined" || !accessToken) return

    const urlParams = new URLSearchParams(window.location.search)
    const code = urlParams.get("gcal_code")
    const gcalError = urlParams.get("gcal_error")

    if (gcalError) {
      toast.error(`Google Calendar connection failed: ${gcalError}`)
      urlParams.delete("gcal_error")
      window.history.replaceState({}, "", `${window.location.pathname}?${urlParams.toString()}`)
      return
    }

    if (code) {
      setIsLoading(true)
      fetch("/api/google-calendar/connect", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setIsConnected(true)
            setIsExpired(false)
            onConnectionChange?.(true)
            toast.success("Google Calendar connected successfully!")
            loadCalendars()
          } else {
            toast.error(data.error || "Failed to complete Google Calendar connection")
            setError(data.error)
          }
        })
        .catch((err) => {
          console.error("Connect code exchange failed:", err)
          toast.error("Failed to complete Google Calendar connection")
        })
        .finally(() => {
          setIsLoading(false)
          urlParams.delete("gcal_code")
          urlParams.delete("gcal_state")
          const newSearch = urlParams.toString()
          window.history.replaceState(
            {},
            "",
            `${window.location.pathname}${newSearch ? `?${newSearch}` : ""}`
          )
        })
    }
  }, [accessToken, onConnectionChange, loadCalendars])

  // 6. Initial check on mount
  useEffect(() => {
    if (accessToken) {
      checkStatus().then((res) => {
        if (res?.connected && !res.expired) {
          loadCalendars()
        }
      })
    }
  }, [accessToken, checkStatus, loadCalendars])

  // 7. Load events whenever selected calendars change
  useEffect(() => {
    if (isConnected && !isExpired && selectedCalendarIds.length > 0) {
      loadEvents()
    }
  }, [isConnected, isExpired, selectedCalendarIds, loadEvents])

  // Toggle calendar selection
  const handleToggleCalendar = (calId: string) => {
    setSelectedCalendarIds((prev) => {
      let updated: string[]
      if (prev.includes(calId)) {
        updated = prev.filter((id) => id !== calId)
      } else {
        updated = [...prev, calId]
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY_SELECTED_CALS, JSON.stringify(updated))
      }
      return updated
    })
  }

  // Handle Disconnect
  const handleDisconnect = async () => {
    if (!confirm("Disconnect Google Calendar? This revokes access and removes saved tokens.")) {
      return
    }

    setIsLoading(true)
    try {
      const res = await fetch("/api/google-calendar/disconnect", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()

      if (data.success) {
        setIsConnected(false)
        setIsExpired(false)
        setCalendars([])
        setEvents([])
        onEventsLoaded?.([])
        onConnectionChange?.(false)
        toast.success("Google Calendar disconnected")
      } else {
        throw new Error(data.error || "Failed to disconnect")
      }
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setIsLoading(false)
    }
  }

  // Group events by Date header (Next 60 days)
  const groupedEvents = useMemo(() => {
    const groups: { [dateStr: string]: { label: string; dateObj: Date; items: GoogleCalendarEventItem[] } } = {}

    for (const ev of events) {
      const startStr = ev.start.dateTime || ev.start.date
      if (!startStr) continue

      const d = new Date(startStr)
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

      if (!groups[dateKey]) {
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000)

        const eventDay = new Date(d)
        eventDay.setHours(0, 0, 0, 0)

        let label = d.toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        })

        if (eventDay.getTime() === today.getTime()) {
          label = `Today – ${label}`
        } else if (eventDay.getTime() === tomorrow.getTime()) {
          label = `Tomorrow – ${label}`
        }

        groups[dateKey] = { label, dateObj: d, items: [] }
      }

      groups[dateKey].items.push(ev)
    }

    return Object.keys(groups)
      .sort()
      .map((k) => groups[k])
  }, [events])

  // Helper format event time
  const formatEventTime = (ev: GoogleCalendarEventItem) => {
    if (ev.start.date && !ev.start.dateTime) {
      return "All Day"
    }
    if (ev.start.dateTime) {
      const start = new Date(ev.start.dateTime)
      const startStr = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      if (ev.end?.dateTime) {
        const end = new Date(ev.end.dateTime)
        const endStr = end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
        return `${startStr} – ${endStr}`
      }
      return startStr
    }
    return ""
  }

  const visibleUpcomingEvents = useMemo(
    () => (showAllUpcoming ? events : events.slice(0, 5)),
    [events, showAllUpcoming]
  )

  const compactGroupedEvents = useMemo(() => {
    const groups: { label: string; items: GoogleCalendarEventItem[] }[] = []
    const byLabel = new Map<string, GoogleCalendarEventItem[]>()
    for (const ev of visibleUpcomingEvents) {
      const rawDate = ev.start?.dateTime || ev.start?.date || ""
      let label = "Upcoming"
      if (rawDate) {
        const d = new Date(rawDate.length === 10 ? `${rawDate}T00:00:00` : rawDate)
        if (!isNaN(d.getTime())) {
          label = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
        }
      }
      let arr = byLabel.get(label)
      if (!arr) {
        arr = []
        byLabel.set(label, arr)
        groups.push({ label, items: arr })
      }
      arr.push(ev)
    }
    return groups
  }, [visibleUpcomingEvents])

  // Not connected view — single compact bar
  if (!isConnected) {
    return (
      <div className="space-y-1.5">
        <div className="px-3 py-2 rounded-lg bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <CalendarIcon className="h-4 w-4 text-blue-400 shrink-0" />
            <span>Google Calendar not connected (optional)</span>
          </div>
          <HealthTooltip content="Connect your Google account to view upcoming calendar events alongside your Health Hub appointments">
            <button
              type="button"
              onClick={handleConnect}
              disabled={isLoading}
              className="h-8 px-3 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Connecting...</span>
                </>
              ) : (
                <>
                  <CalendarIcon className="h-3.5 w-3.5" />
                  <span>Connect Google Calendar</span>
                </>
              )}
            </button>
          </HealthTooltip>
        </div>
        {error && (
          <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded-lg flex items-start gap-2 text-xs text-amber-300 whitespace-pre-wrap">
            <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 text-amber-400" />
            <span>{error}</span>
          </div>
        )}
      </div>
    )
  }

  // Connected view
  const cachedTimeLabel =
    mounted && cachedAt
      ? new Date(cachedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : null

  return (
    <div
      className={`rounded-2xl border transition-all overflow-hidden ${
        theme === "light"
          ? "bg-white border-gray-200 shadow-sm"
          : "bg-slate-900/60 border-slate-800 backdrop-blur-md"
      }`}
    >
      {/* 1. One-Line Collapsible Header ("Google Calendar · N upcoming · cached 8:14 PM · Refresh") */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-950/40">
        <button
          type="button"
          onClick={() => updateGcalSections((p) => ({ ...p, blockOpen: !p.blockOpen }))}
          aria-expanded={gcalSections.blockOpen}
          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left min-w-0 flex-1 cursor-pointer group"
        >
          {gcalSections.blockOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400 group-hover:text-white shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400 group-hover:text-white shrink-0" />
          )}
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="text-xs sm:text-sm font-bold text-slate-100">Google Calendar</span>
          <span className="text-[11px] text-slate-400">
            · {events.length} upcoming
            {cachedTimeLabel ? ` · cached ${cachedTimeLabel}` : ""}
          </span>
          {isExpired && (
            <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 text-[10px] font-bold uppercase border border-red-500/30">
              Session Expired
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {isExpired && (
            <button
              type="button"
              onClick={handleConnect}
              disabled={isLoading}
              className="h-7 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" /> Reconnect
            </button>
          )}
          <HealthTooltip content="Refresh calendar events from Google (cached for 10 minutes)">
            <button
              type="button"
              onClick={() => loadEvents(true)}
              disabled={isRefreshing || isLoading}
              className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border border-slate-700"
            >
              <RefreshCw className={`h-3 w-3 ${isRefreshing ? "animate-spin text-blue-400" : ""}`} />
              <span>Refresh</span>
            </button>
          </HealthTooltip>
          {gcalSections.blockOpen && (
            <HealthTooltip content="Disconnect Google Calendar and revoke saved tokens">
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isLoading}
                className="h-7 px-2 rounded-lg bg-slate-800/80 hover:bg-red-500/10 text-slate-400 hover:text-red-400 border border-slate-700 hover:border-red-500/30 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span className="hidden sm:inline">Disconnect</span>
              </button>
            </HealthTooltip>
          )}
        </div>
      </div>

      {gcalSections.blockOpen && (
        <div className="p-3.5 space-y-3 border-t border-slate-800/80">
          {/* 2. Collapsible Calendars Selector (collapsed by default) */}
          <div className="bg-slate-950/50 rounded-xl border border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <button
                type="button"
                onClick={() => updateGcalSections((p) => ({ ...p, chooseCalendarsOpen: !p.chooseCalendarsOpen }))}
                aria-expanded={gcalSections.chooseCalendarsOpen}
                className="flex items-center gap-1.5 text-left min-w-0 flex-1 cursor-pointer"
              >
                {gcalSections.chooseCalendarsOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                )}
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Choose Calendars to Display
                </span>
                <span className="text-[10px] text-slate-500">
                  ({selectedCalendarIds.length}/{calendars.length})
                </span>
              </button>
              {gcalSections.chooseCalendarsOpen && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const allIds = calendars.map((c) => c.id)
                      setSelectedCalendarIds(allIds)
                      if (typeof window !== "undefined") {
                        localStorage.setItem(STORAGE_KEY_SELECTED_CALS, JSON.stringify(allIds))
                      }
                    }}
                    className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-slate-600">•</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCalendarIds([])
                      if (typeof window !== "undefined") {
                        localStorage.setItem(STORAGE_KEY_SELECTED_CALS, JSON.stringify([]))
                      }
                    }}
                    className="text-[11px] text-slate-400 hover:text-slate-300 font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {gcalSections.chooseCalendarsOpen && (
              <div className="px-3 pb-3 pt-1 border-t border-slate-800/70 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                {calendars.map((cal) => {
                  const isSelected = selectedCalendarIds.includes(cal.id)
                  const color = cal.backgroundColor || "#3b82f6"
                  return (
                    <label
                      key={cal.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-slate-900 border-slate-700"
                          : "bg-slate-950/40 border-slate-900 opacity-60 hover:opacity-90"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleCalendar(cal.id)}
                        className="rounded border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
                      />
                      <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                      <span className="text-xs font-medium text-slate-200 truncate flex-1">
                        {cal.summary}
                        {cal.primary && <span className="ml-1 text-[10px] text-blue-400">(Primary)</span>}
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          </div>

          {/* 3. Collapsible Compact Upcoming Events (next 5 + Show all) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => updateGcalSections((p) => ({ ...p, upcomingEventsOpen: !p.upcomingEventsOpen }))}
                aria-expanded={gcalSections.upcomingEventsOpen}
                className="flex items-center gap-1.5 text-left cursor-pointer"
              >
                {gcalSections.upcomingEventsOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                )}
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Upcoming Events ({events.length})
                </h4>
              </button>
              <div className="flex items-center gap-2">
                {gcalSections.upcomingEventsOpen && events.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllUpcoming((v) => !v)}
                    className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 underline cursor-pointer"
                  >
                    {showAllUpcoming ? "Show top 5" : `Show all (${events.length})`}
                  </button>
                )}
                <span className="text-[10px] text-slate-500">Next 60 days</span>
              </div>
            </div>

            {gcalSections.upcomingEventsOpen && (
              isLoading ? (
                <div className="py-5 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-blue-500" />
                  <span>Loading calendar events...</span>
                </div>
              ) : events.length === 0 ? (
                <div className="py-5 text-center text-slate-500 rounded-xl border border-dashed border-slate-800 text-xs">
                  No upcoming events found in selected calendars.
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto custom-scrollbar pr-0.5">
                  {compactGroupedEvents.map((group) => (
                    <div key={group.label} className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1.5 py-0.5 bg-slate-950/60 rounded">
                        {group.label}
                      </div>
                      <div className="space-y-1">
                        {group.items.map((ev) => {
                          const evDate = String(ev.start?.dateTime || ev.start?.date || "").slice(0, 10)
                          const evTitleLower = String(ev.summary || "").trim().toLowerCase()
                          const alreadyAdded = (existingAppointments || []).some((apt: any) => {
                            if (apt?.item_metadata?.google_event_id && apt.item_metadata.google_event_id === ev.id) {
                              return true
                            }
                            const aptDate = String(apt?.item_metadata?.date || "").slice(0, 10)
                            const aptTitle = String(apt?.title || "").trim().toLowerCase()
                            return aptDate === evDate && aptTitle === evTitleLower
                          })
                          return (
                            <div
                              key={ev.id}
                              className="flex items-center gap-2 px-2 py-1 rounded-lg bg-slate-950/70 border border-slate-800/80 text-[11px] min-w-0"
                              style={{ borderLeftWidth: "3px", borderLeftColor: ev.calendarColor }}
                            >
                              <span className="text-[10px] text-slate-400 font-mono shrink-0 w-[72px] truncate">
                                {formatEventTime(ev)}
                              </span>
                              <span className="font-medium text-slate-100 truncate flex-1 min-w-0">
                                {ev.summary}
                              </span>
                              <span
                                className="hidden sm:inline-block px-1.5 py-0.2 rounded text-[9px] font-bold truncate max-w-[110px] shrink-0"
                                style={{
                                  backgroundColor: `${ev.calendarColor}22`,
                                  color: ev.calendarColor,
                                }}
                              >
                                {ev.calendarName}
                              </span>
                              {onAddEventAsAppointment && (
                                alreadyAdded ? (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                                    <Check className="h-3 w-3" /> Added
                                  </span>
                                ) : (
                                  <HealthTooltip content="Add this Google Calendar event as a Health Hub Appointment.">
                                    <button
                                      type="button"
                                      onClick={() => onAddEventAsAppointment(ev)}
                                      aria-label={`Add ${ev.summary} as Appointment`}
                                      className="h-6 px-2 rounded-md bg-blue-600/80 hover:bg-blue-500 text-white text-[10px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                    >
                                      <Plus className="h-3 w-3" /> Appointment
                                    </button>
                                  </HealthTooltip>
                                )
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  )
}
