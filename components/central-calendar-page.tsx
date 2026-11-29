"use client"

import React, { useState, useEffect, useMemo, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  Calendar as CalendarIcon,
  ArrowLeft,
  RefreshCw,
  Settings,
  ExternalLink,
  Check,
  Clock,
  MapPin,
  Shield,
  LogOut,
  AlertCircle,
  Filter,
  SlidersHorizontal,
  X,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { toast } from "sonner"
import type { GoogleCalendarEventItem, GoogleCalendarItem } from "@/lib/google-calendar"
import {
  CALENDAR_SECTIONS,
  CALENDAR_SECTION_MAP,
  CalendarSectionKey,
  SectionCalendarMapping,
  clearSharedCalendarCache,
  extractSlhItemsForSection,
  getSharedCalendarCache,
  isLikelyBusinessCalendar,
  isValidCalendarSection,
  loadSectionCalendarMapping,
  resolveCalendarsForSection,
  saveSectionCalendarMapping,
  setSharedCalendarCache,
} from "@/lib/calendar-section-config"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

interface CentralCalendarPageProps {
  records?: any[]
  theme?: string
  standalone?: boolean
  onBack?: () => void
}

export default function CentralCalendarPage({
  records = [],
  theme = "dark",
  standalone = false,
  onBack,
}: CentralCalendarPageProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { session } = useAuth()
  const accessToken = session?.access_token

  const rawSection = searchParams.get("section")
  const initialSection: CalendarSectionKey | null = isValidCalendarSection(rawSection) ? rawSection : null
  const fromParam = searchParams.get("from")
  const openSettingsParam = searchParams.get("settings") === "1"

  const [activeSection, setActiveSection] = useState<CalendarSectionKey | null>(initialSection)
  const [showSettings, setShowSettings] = useState<boolean>(openSettingsParam)
  const [sectionMapping, setSectionMapping] = useState<SectionCalendarMapping>(() =>
    loadSectionCalendarMapping()
  )

  const [isConnected, setIsConnected] = useState(false)
  const [isExpired, setIsExpired] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [calendars, setCalendars] = useState<GoogleCalendarItem[]>(() => getSharedCalendarCache()?.calendars || [])
  const [selectedCalendarIds, setSelectedCalendarIds] = useState<string[]>([])
  const [events, setEvents] = useState<GoogleCalendarEventItem[]>(() => getSharedCalendarCache()?.events || [])

  useEffect(() => {
    setActiveSection(isValidCalendarSection(rawSection) ? rawSection : null)
  }, [rawSection])

  useEffect(() => {
    if (openSettingsParam) setShowSettings(true)
  }, [openSettingsParam])

  const checkStatus = useCallback(async () => {
    if (!accessToken) return { connected: false }
    try {
      const res = await fetch("/api/google-calendar/status", {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()
      setIsConnected(!!data.connected)
      setIsExpired(!!data.expired)
      return data
    } catch {
      setIsConnected(false)
      return { connected: false }
    }
  }, [accessToken])

  const loadCalendars = useCallback(async () => {
    if (!accessToken) return []
    try {
      const res = await fetch("/api/google-calendar/calendars", {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()
      if (data.expired) {
        setIsExpired(true)
        return []
      }
      if (!res.ok) throw new Error(data.error || "Failed to load calendars")
      const list: GoogleCalendarItem[] = data.calendars || []
      setCalendars(list)
      return list
    } catch (e: any) {
      setError(e.message)
      return []
    }
  }, [accessToken])

  const loadEvents = useCallback(
    async (calIds: string[], calList: GoogleCalendarItem[], forceRefresh = false) => {
      if (!accessToken || calIds.length === 0) {
        setEvents([])
        return
      }
      if (forceRefresh) setIsRefreshing(true)
      else setIsLoading(true)
      setError(null)

      try {
        const params = new URLSearchParams({ calendarIds: calIds.join(",") })
        if (forceRefresh) params.set("refresh", "true")
        const res = await fetch(`/api/google-calendar/events?${params.toString()}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        const data = await res.json()
        if (data.expired) {
          setIsExpired(true)
          return
        }
        if (!res.ok) throw new Error(data.error || "Failed to load calendar events")
        const loaded: GoogleCalendarEventItem[] = data.events || []
        setEvents(loaded)
        setSharedCalendarCache({
          events: loaded,
          calendars: calList,
          cachedAt: data.cachedAt || Date.now(),
        })
      } catch (e: any) {
        setError(e.message)
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
      }
    },
    [accessToken]
  )

  useEffect(() => {
    if (!accessToken) return
    let mounted = true
    ;(async () => {
      const status = await checkStatus()
      if (!mounted || !status?.connected || status?.expired) return
      const list = await loadCalendars()
      if (!mounted || list.length === 0) return
      const preselected = resolveCalendarsForSection(activeSection, list, loadSectionCalendarMapping())
      setSelectedCalendarIds(preselected)
      await loadEvents(preselected, list, false)
    })()
    return () => {
      mounted = false
    }
  }, [accessToken, checkStatus, loadCalendars, loadEvents, activeSection])

  // Re-resolve calendars whenever section or mapping changes
  useEffect(() => {
    if (calendars.length === 0) return
    const nextIds = resolveCalendarsForSection(activeSection, calendars, sectionMapping)
    setSelectedCalendarIds(nextIds)
    if (isConnected && !isExpired && nextIds.length > 0) {
      loadEvents(nextIds, calendars, false)
    }
  }, [activeSection, sectionMapping, calendars, isConnected, isExpired, loadEvents])

  const handleConnect = async () => {
    if (!accessToken) {
      toast.error("Please sign in first.")
      return
    }
    try {
      const res = await fetch("/api/google-calendar/auth-url", {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()
      if (!res.ok || !data.url) throw new Error(data.error || "Could not start Google connection")
      window.location.href = data.url
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const handleDisconnect = async () => {
    if (!accessToken || !confirm("Disconnect Google Calendar?")) return
    try {
      await fetch("/api/google-calendar/disconnect", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      clearSharedCalendarCache()
      setIsConnected(false)
      setCalendars([])
      setEvents([])
      toast.success("Google Calendar disconnected.")
    } catch {
      toast.error("Failed to disconnect")
    }
  }

  const toggleCalendarId = (calId: string) => {
    const next = selectedCalendarIds.includes(calId)
      ? selectedCalendarIds.filter((id) => id !== calId)
      : [...selectedCalendarIds, calId]
    setSelectedCalendarIds(next)
    if (isConnected && !isExpired) {
      loadEvents(next, calendars, false)
    }
  }

  const toggleSectionCalendarMapping = (sec: CalendarSectionKey, calId: string) => {
    setSectionMapping((prev) => {
      const current = prev[sec] || []
      const nextList = current.includes(calId)
        ? current.filter((id) => id !== calId)
        : [...current, calId]
      const next = { ...prev, [sec]: nextList }
      saveSectionCalendarMapping(next)
      return next
    })
  }

  const handleShowAllCalendars = () => {
    setActiveSection(null)
    if (calendars.length > 0) {
      const allNonBizOrAll = calendars.map((c) => c.id)
      setSelectedCalendarIds(allNonBizOrAll)
      if (isConnected && !isExpired) loadEvents(allNonBizOrAll, calendars, false)
    }
    if (standalone) {
      router.replace("/calendar", { scroll: false })
    }
  }

  const sectionDef = activeSection ? CALENDAR_SECTION_MAP[activeSection] : null
  const backLabel = fromParam || sectionDef?.pageName || "Dashboard"

  const slhItems = useMemo(
    () => extractSlhItemsForSection(records, activeSection),
    [records, activeSection]
  )

  const handleBackClick = () => {
    if (onBack) {
      onBack()
      return
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back()
    } else {
      router.push("/?page=dashboard")
    }
  }

  const visibleCalendars = useMemo(() => {
    if (!activeSection) return calendars
    const mapped = sectionMapping[activeSection] || []
    // Never show business calendars in a section unless explicitly mapped
    return calendars.filter((c) => !isLikelyBusinessCalendar(c) || mapped.includes(c.id))
  }, [calendars, activeSection, sectionMapping])

  return (
    <div className={`min-h-screen ${theme === "light" ? "bg-gray-50 text-gray-900" : "bg-[#121212] text-white"} p-4 md:p-8`}>
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              {(activeSection || standalone) && (
                <HealthTooltip content={`Return to ${backLabel}`}>
                  <button
                    type="button"
                    onClick={handleBackClick}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back to {backLabel}</span>
                  </button>
                </HealthTooltip>
              )}
              <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2.5">
                <CalendarIcon className="h-7 w-7 text-blue-400" />
                <span>Calendar</span>
              </h1>
              {sectionDef && (
                <span className="px-2.5 py-1 rounded-full bg-blue-500/20 border border-blue-500/35 text-xs font-bold text-blue-300">
                  {sectionDef.label}
                </span>
              )}
              {activeSection && (
                <HealthTooltip content="Clear section filter and show all calendars">
                  <button
                    type="button"
                    onClick={handleShowAllCalendars}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-gray-300 hover:text-white cursor-pointer"
                  >
                    <Filter className="h-3 w-3" /> Show all calendars
                  </button>
                </HealthTooltip>
              )}
            </div>
            <p className="text-xs text-gray-400">
              {sectionDef
                ? `Showing ${sectionDef.label} mapped Google calendar(s) and SLH schedule items.`
                : "Central schedule across Google Calendar and Secure Life Hub."}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <HealthTooltip content="Configure which Google calendars open for each SLH section">
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  showSettings
                    ? "bg-blue-600 text-white border-blue-500"
                    : "bg-white/5 hover:bg-white/10 text-gray-200 border-white/10"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Calendar settings</span>
              </button>
            </HealthTooltip>

            {isConnected && !isExpired ? (
              <>
                <HealthTooltip content="Refresh Google Calendar events">
                  <button
                    type="button"
                    onClick={() => loadEvents(selectedCalendarIds, calendars, true)}
                    disabled={isRefreshing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                </HealthTooltip>
                <HealthTooltip content="Disconnect Google Calendar">
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="p-2 rounded-xl bg-white/5 hover:bg-red-500/20 border border-white/10 text-gray-400 hover:text-red-300 cursor-pointer"
                    aria-label="Disconnect Google Calendar"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </HealthTooltip>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>{isExpired ? "Reconnect Google Calendar" : "Connect Google Calendar"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Section Mapping Settings Panel */}
        {showSettings && (
          <div className="rounded-2xl bg-[#1a1a1a] border border-blue-500/30 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                  <Settings className="h-4 w-4 text-blue-400" /> Section Mapping
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Choose which Google calendar(s) open for each section shortcut. Unmapped sections default to Primary. Business calendars are never shown in a section unless mapped here.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {CALENDAR_SECTIONS.map((sec) => {
                const mappedIds = sectionMapping[sec.key] || []
                return (
                  <div
                    key={sec.key}
                    className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">{sec.label}</div>
                        <div className="text-[11px] text-gray-500">{sec.description}</div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/5 text-gray-300 border border-white/10">
                        {mappedIds.length > 0 ? `${mappedIds.length} mapped` : "Default: Primary"}
                      </span>
                    </div>

                    {calendars.length === 0 ? (
                      <div className="text-[11px] text-gray-500 italic">
                        Connect Google Calendar to map specific calendars (defaults to Primary).
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {calendars.map((cal) => {
                          const checked = mappedIds.includes(cal.id)
                          return (
                            <button
                              key={cal.id}
                              type="button"
                              onClick={() => toggleSectionCalendarMapping(sec.key, cal.id)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                                checked
                                  ? "bg-blue-600/25 border-blue-500/50 text-blue-200"
                                  : "bg-white/5 border-white/10 text-gray-400 hover:text-white"
                              }`}
                            >
                              {checked && <Check className="h-3 w-3 text-blue-400" />}
                              <span>{cal.primary ? `${cal.summary} (Primary)` : cal.summary}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Section Filter Bar */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleShowAllCalendars}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              !activeSection
                ? "bg-blue-600 text-white border-blue-500"
                : "bg-white/5 text-gray-400 hover:text-white border-white/10"
            }`}
          >
            All
          </button>
          {CALENDAR_SECTIONS.map((sec) => (
            <button
              key={sec.key}
              type="button"
              onClick={() => setActiveSection(sec.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                activeSection === sec.key
                  ? "bg-blue-600 text-white border-blue-500"
                  : "bg-white/5 text-gray-400 hover:text-white border-white/10"
              }`}
            >
              {sec.label}
            </button>
          ))}
        </div>

        {/* Active Google Calendars Chips */}
        {visibleCalendars.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Calendars:</span>
            {visibleCalendars.map((cal) => {
              const active = selectedCalendarIds.includes(cal.id)
              return (
                <button
                  key={cal.id}
                  type="button"
                  onClick={() => toggleCalendarId(cal.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                    active
                      ? "bg-blue-500/20 border-blue-500/40 text-blue-200"
                      : "bg-white/5 border-white/10 text-gray-400 hover:text-white"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: cal.backgroundColor || "#3b82f6" }}
                  />
                  <span>{cal.primary ? `${cal.summary} (Primary)` : cal.summary}</span>
                </button>
              )
            })}
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Main Content Grid: Google Events + SLH Section Items */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Google Calendar Events (2 cols) */}
          <div className="lg:col-span-2 rounded-2xl bg-[#1a1a1a] border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Upcoming Google Calendar Events ({events.length})
              </h2>
            </div>

            {!isConnected ? (
              <div className="py-10 text-center space-y-3 border border-dashed border-white/10 rounded-xl">
                <CalendarIcon className="h-10 w-10 text-gray-600 mx-auto" />
                <p className="text-sm font-bold text-gray-300">Google Calendar not connected</p>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Connect your Google Calendar to see events here and map specific calendars to each SLH section.
                </p>
                <button
                  type="button"
                  onClick={handleConnect}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                >
                  Connect Google Calendar
                </button>
              </div>
            ) : isLoading ? (
              <div className="py-10 text-center text-xs text-gray-400">Loading upcoming events...</div>
            ) : events.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-500">
                No upcoming Google Calendar events found for the selected calendar(s).
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                {events.map((ev) => {
                  const startRaw = ev.start?.dateTime || ev.start?.date || ""
                  const startLabel = startRaw
                    ? new Date(startRaw).toLocaleString(undefined, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        ...(ev.start?.dateTime ? { hour: "numeric", minute: "2-digit" } : {}),
                      })
                    : "TBD"
                  return (
                    <div
                      key={`${ev.calendarId}-${ev.id}`}
                      className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-white">{ev.summary || "(No Title)"}</span>
                          {ev.calendarName && (
                            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] text-gray-400">
                              {ev.calendarName}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-blue-300 flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {startLabel}
                          </span>
                          {ev.location && (
                            <span className="inline-flex items-center gap-1 text-gray-400 truncate max-w-[260px]">
                              <MapPin className="h-3 w-3" /> {ev.location}
                            </span>
                          )}
                        </div>
                      </div>
                      {(ev as any).htmlLink && (
                        <a
                          href={(ev as any).htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white shrink-0"
                          title="Open in Google Calendar"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* SLH Dated Items (1 col) */}
          <div className="rounded-2xl bg-[#1a1a1a] border border-white/10 p-5 space-y-4">
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              SLH {sectionDef ? `${sectionDef.label} ` : ""}Items ({slhItems.length})
            </h2>
            {slhItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-500">
                No dated SLH items for this view.
              </div>
            ) : (
              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                {slhItems.slice(0, 30).map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-0.5"
                  >
                    <div className="text-xs font-bold text-white truncate">{item.title}</div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                      <span className="truncate">{item.subtitle || item.section}</span>
                      <span className="text-cyan-300 shrink-0">
                        {new Date(item.date).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
