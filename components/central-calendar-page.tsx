"use client"

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { createPortal } from "react-dom"
import { useRouter, useSearchParams } from "next/navigation"
import {
  Calendar as CalendarIcon,
  ArrowLeft,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
  Printer,
  SlidersHorizontal,
  Filter,
  Clock,
  Stethoscope,
  AlertTriangle,
  AlertCircle,
  Shield,
  CheckCircle2,
  X,
  Info,
} from "lucide-react"
import {
  listDueTodosForCalendar,
  softDeleteTodoItems,
  toggleTodoComplete,
  updateTodoItem,
} from "@/lib/todo-service"
import type { TodoItem } from "@/lib/todo-types"
import { getOpenTarget } from "@/lib/calendar-item-routing"
import { useAuth } from "@/components/auth-provider"
import { supabase } from "@/lib/supabase"
import { removeSharedHealthRecord } from "@/lib/health-store"
import { buildArchiveUpdates } from "@/lib/health-archive"
import { DASHBOARD_APPOINTMENTS_CHANGED_EVENT } from "@/lib/dashboard-appointments-api"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
import { toast } from "sonner"
import type { GoogleCalendarEventItem, GoogleCalendarItem } from "@/lib/google-calendar"
import {
  CALENDAR_SECTIONS,
  CALENDAR_SECTION_MAP,
  CalendarAppSettings,
  CalendarSectionKey,
  DEFAULT_CALENDAR_SETTINGS,
  SlhCalendarItem,
  UnifiedCalendarEvent,
  clearSharedCalendarCache,
  extractSlhItemsForSection,
  fetchSlhAppointmentsLightweight,
  formatShortTime,
  getSharedCalendarCache,
  invalidateSlhAppointmentsCache,
  isHolidayOrSportsCalendar,
  isLikelyBusinessCalendar,
  isValidCalendarSection,
  loadCalendarSettingsFromDb,
  mergeCalendarEvents,
  resolveCalendarsForSection,
  saveCalendarSettingsToDb,
  setSharedCalendarCache,
  toLocalDateKey,
} from "@/lib/calendar-section-config"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { HealthAppShell } from "@/components/health-ui/health-app-shell"
import { ExternalAppShell, type ExternalAppPageItem } from "@/components/shared/ExternalAppShell"
import {
  extractDoctorsFromRecords,
  extractFacilitiesFromRecords,
} from "@/components/health-ui/health-field-helpers"
import {
  getCachedHealthRecords,
  loadSharedHealthRecords,
  subscribeHealthStore,
  upsertSharedHealthRecord,
} from "@/lib/health-store"
import { createHealthAppointment } from "@/lib/health-appointments"
import {
  descriptionToPlainText,
  formatFriendlyDayHeading,
  formatFriendlyEventRange,
} from "@/lib/calendar-format"
import {
  AddEventModal,
  CalendarPdfModal,
  CalendarSettingsDrawer,
  EventActionSheet,
  type QuickAddAppointmentPayload,
} from "./calendar-modals"
import {
  GoogleCalendarConnectBanner,
  GoogleCalendarGuideModal,
  GoogleCalendarHelpButton,
} from "./google-calendar-setup-guide"
import {
  isGcalBannerDismissed,
  setGcalBannerDismissed,
} from "@/lib/google-calendar-guide"
import {
  createLocalCalendarEvent,
  deleteLocalCalendarEvent,
  fetchLocalCalendarEvents,
  updateLocalCalendarEvent,
} from "@/lib/local-calendar-events"
import {
  LOCAL_CALENDAR_COLOR,
  readCachedLocalCalendarEvents,
  verifyGoogleCreateResponse,
  verifyGoogleMutationResponse,
  type CalendarEventDestination,
  type GoogleWriteVerificationResult,
  type LocalCalendarEvent,
  type LocalCalendarEventInput,
} from "@/lib/local-calendar-helpers"

type CalendarViewMode = "month" | "week" | "year" | "upcoming"
const VIEW_PREF_KEY = "slh_calendar_view_pref_v1"

interface CentralCalendarPageProps {
  records?: any[]
  theme?: string
  standalone?: boolean
  onBack?: () => void
}

function addDaysLocal(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
}

function getMonthGridDays(year: number, month: number, weekStartsOn: 0 | 1): Date[] {
  const firstOfMonth = new Date(year, month, 1)
  const dow = firstOfMonth.getDay()
  const offset = (dow - weekStartsOn + 7) % 7
  const start = new Date(year, month, 1 - offset)
  const days: Date[] = []
  for (let i = 0; i < 42; i++) {
    days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  }
  return days
}

function getWeekDays(anchor: Date, weekStartsOn: 0 | 1): Date[] {
  const dow = anchor.getDay()
  const offset = (dow - weekStartsOn + 7) % 7
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offset)
  return Array.from({ length: 7 }, (_, i) => addDaysLocal(start, i))
}

export default function CentralCalendarPage({
  records = [],
  theme = "dark",
  standalone = false,
  onBack,
}: CentralCalendarPageProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, session, isAdmin, getAppAccess } = useAuth()
  const userId = user?.id
  const accessToken = session?.access_token
  const canUseGoogleCalendar = isAdmin || getAppAccess("google-calendar-connection") !== "none"

  const rawSection = searchParams.get("section")
  const fromParam = searchParams.get("from")
  const dateParam = searchParams.get("date")
  const highlightParam = searchParams.get("highlight")
  const openSettingsParam = searchParams.get("settings") === "1"

  const [activeSection, setActiveSection] = useState<CalendarSectionKey | null>(
    isValidCalendarSection(rawSection) ? rawSection : null
  )
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month")
  const [cursorDate, setCursorDate] = useState<Date>(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const [y, m, d] = dateParam.split("-").map(Number)
      return new Date(y, (m || 1) - 1, d || 1)
    }
    return new Date()
  })
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() =>
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : toLocalDateKey(new Date())
  )
  const [showCalTooltipGuide, setShowCalTooltipGuide] = useState(false)
  const [yearListScope, setYearListScope] = useState<"day" | "all">("all")
  const yearDetailRef = useRef<HTMLDivElement | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [mobileUpcomingOpen, setMobileUpcomingOpen] = useState(true)

  // Settings (synced via app_settings table + localStorage fallback)
  const [settings, setSettings] = useState<CalendarAppSettings>(DEFAULT_CALENDAR_SETTINGS)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [showSettingsDrawer, setShowSettingsDrawer] = useState<boolean>(openSettingsParam)
  const [scrollToAdminGuide, setScrollToAdminGuide] = useState(false)
  const [gcalGuideOpen, setGcalGuideOpen] = useState(false)
  const [gcalBannerDismissed, setGcalBannerDismissedState] = useState(false)

  // Google Calendar state
  const [isConnected, setIsConnected] = useState(false)
  const [isExpired, setIsExpired] = useState(false)
  const [isLoadingEvents, setIsLoadingEvents] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)
  const [calendars, setCalendars] = useState<GoogleCalendarItem[]>([])
  const [selectedCalendarIds, setSelectedCalendarIds] = useState<string[]>([])
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEventItem[]>([])
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null)

  // Lightweight SLH appointments + doctors + facilities (reuses shared Health Hub cache, zero extra queries)
  const [extraSlhRecords, setExtraSlhRecords] = useState<any[]>([])

  // Hydrate cached calendar & health data strictly after mount and scoped to userId
  useEffect(() => {
    setMounted(true)
    if (!userId) {
      setCalendars([])
      setGoogleEvents([])
      setExtraSlhRecords([])
      return
    }
    const cached = getSharedCalendarCache(userId)
    if (cached) {
      if (Array.isArray(cached.calendars) && cached.calendars.length > 0) setCalendars(cached.calendars)
      if (Array.isArray(cached.events) && cached.events.length > 0) setGoogleEvents(cached.events)
      if (cached.cachedAt) setLastUpdatedAt(cached.cachedAt)
    } else {
      setCalendars([])
      setGoogleEvents([])
    }
    const cachedHealth = getCachedHealthRecords(userId)
    if (Array.isArray(cachedHealth) && cachedHealth.length > 0) {
      setExtraSlhRecords(cachedHealth)
    } else {
      setExtraSlhRecords([])
    }
    setLocalEvents(readCachedLocalCalendarEvents(userId))
    setGcalBannerDismissedState(isGcalBannerDismissed(userId))
  }, [userId])

  const handleDismissGcalBanner = useCallback(() => {
    setGcalBannerDismissedState(true)
    setGcalBannerDismissed(userId, true)
  }, [userId])

  const handleOpenAdminGuideSettings = useCallback(() => {
    setScrollToAdminGuide(true)
    setShowSettingsDrawer(true)
  }, [])

  // Modals
  const [activeEvent, setActiveEvent] = useState<UnifiedCalendarEvent | null>(null)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [addModalDate, setAddModalDate] = useState<string>(() => toLocalDateKey(new Date()))
  const [addModalDestination, setAddModalDestination] = useState<CalendarEventDestination | null>(null)
  const [editingLocalEvent, setEditingLocalEvent] = useState<LocalCalendarEvent | null>(null)
  const [localEvents, setLocalEvents] = useState<LocalCalendarEvent[]>([])
  const [pdfModalOpen, setPdfModalOpen] = useState(false)
  const [showCorrespondence, setShowCorrespondence] = useState(true)

  // Compact Filters popover (desktop) / bottom sheet (phone < 640px)
  const [calFiltersOpen, setCalFiltersOpen] = useState(false)
  const [calFilterSections, setCalFilterSections] = useState<{ categories: boolean; correspondence: boolean; accounts: boolean }>({
    categories: true,
    correspondence: true,
    accounts: true,
  })
  const calFilterAnchorRef = useRef<HTMLButtonElement>(null)
  const calFilterPanelRef = useRef<HTMLDivElement>(null)
  const [calIsMobile, setCalIsMobile] = useState(false)
  const [calPopoverPos, setCalPopoverPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null)

  useEffect(() => {
    try {
      const savedOpen = getActiveLocalItem("slh_cal_filters_panel_open_v1")
      if (savedOpen === "true") setCalFiltersOpen(true)
    } catch {}
  }, [userId])

  const toggleCalFiltersOpen = (next?: boolean) => {
    setCalFiltersOpen((prev) => {
      const val = typeof next === "boolean" ? next : !prev
      try { setActiveLocalItem("slh_cal_filters_panel_open_v1", String(val)) } catch {}
      return val
    })
  }

  useEffect(() => {
    if (!calFiltersOpen) return
    const updatePos = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const mobile = vw < 640
      setCalIsMobile(mobile)
      if (mobile) {
        setCalPopoverPos(null)
        return
      }
      const anchor = calFilterAnchorRef.current
      if (!anchor) return
      const rect = anchor.getBoundingClientRect()
      const margin = 8
      const width = Math.min(420, vw - margin * 2)
      let left = rect.left
      if (left + width > vw - margin) left = Math.max(margin, vw - margin - width)
      if (left < margin) left = margin
      const spaceBelow = vh - rect.bottom - margin - 6
      const spaceAbove = rect.top - margin - 6
      const openAbove = spaceBelow < 260 && spaceAbove > spaceBelow
      const avail = openAbove ? spaceAbove : spaceBelow
      const maxHeight = Math.max(200, Math.min(Math.floor(vh * 0.7), Math.floor(avail)))
      const top = openAbove
        ? Math.max(margin, rect.top - 6 - maxHeight)
        : Math.min(vh - margin - maxHeight, rect.bottom + 6)
      setCalPopoverPos({ top, left, width, maxHeight })
    }
    updatePos()
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node | null
      if (!t) return
      if (calFilterPanelRef.current?.contains(t) || calFilterAnchorRef.current?.contains(t)) return
      toggleCalFiltersOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggleCalFiltersOpen(false)
    }
    window.addEventListener("resize", updatePos, { passive: true })
    window.addEventListener("orientationchange", updatePos, { passive: true })
    window.addEventListener("scroll", updatePos, { capture: true, passive: true })
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown, { passive: true })
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("resize", updatePos)
      window.removeEventListener("orientationchange", updatePos)
      window.removeEventListener("scroll", updatePos, { capture: true })
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
      window.removeEventListener("keydown", onKey)
    }
  }, [calFiltersOpen])

  // Hydrate remembered showCorrespondence toggle
  useEffect(() => {
    try {
      const saved = localStorage.getItem("slh_cal_show_correspondence_v1")
      if (saved === "false") setShowCorrespondence(false)
    } catch {
      // ignore
    }
  }, [])

  const toggleShowCorrespondence = () => {
    setShowCorrespondence((prev) => {
      const next = !prev
      try {
        localStorage.setItem("slh_cal_show_correspondence_v1", String(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const handleSelectCalendarEvent = (ev: UnifiedCalendarEvent) => {
    if (ev.slhItem?.isCorrespondence && ev.slhItem.correspondenceId) {
      router.push(
        `/?page=type-health-records&tab=doctors&correspondence=master&corrId=${encodeURIComponent(
          ev.slhItem.correspondenceId
        )}`
      )
      return
    }
    setActiveEvent(ev)
  }

  // Touch swipe tracking
  const touchStartX = useRef<number | null>(null)

  // Hydrate remembered view mode in useEffect (zero hydration mismatch)
  useEffect(() => {
    try {
      const savedView = localStorage.getItem(VIEW_PREF_KEY) as CalendarViewMode | null
      if (savedView && ["month", "week", "year", "upcoming"].includes(savedView)) {
        setViewMode(savedView)
      }
    } catch {
      // ignore
    }
  }, [])

  const handleSetViewMode = (mode: CalendarViewMode) => {
    setViewMode(mode)
    try {
      localStorage.setItem(VIEW_PREF_KEY, mode)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    setActiveSection(isValidCalendarSection(rawSection) ? rawSection : null)
  }, [rawSection])

  useEffect(() => {
    if (openSettingsParam) setShowSettingsDrawer(true)
  }, [openSettingsParam])

  // Load app_settings ONCE per session
  useEffect(() => {
    let mounted = true
    loadCalendarSettingsFromDb(userId).then((loaded) => {
      if (!mounted) return
      setSettings(loaded)
      setSettingsLoaded(true)
    })
    return () => {
      mounted = false
    }
  }, [userId])

  // Ensure SLH appointments, My Doctors & Facilities are available (reuses shared Health Hub store)
  useEffect(() => {
    if (!userId) return
    const unsub = subscribeHealthStore((data) => {
      if (Array.isArray(data) && data.length > 0) setExtraSlhRecords(data)
    })
    let mounted = true
    loadSharedHealthRecords(userId).then((rows) => {
      if (mounted && Array.isArray(rows) && rows.length > 0) {
        setExtraSlhRecords(rows)
      } else if (mounted) {
        fetchSlhAppointmentsLightweight(userId).then((fallback) => {
          if (mounted && fallback.length > 0) setExtraSlhRecords(fallback)
        })
      }
    })
    return () => {
      mounted = false
      unsub()
    }
  }, [userId])

  const combinedRecords = useMemo(() => {
    if (extraSlhRecords.length === 0) return records
    const extraById = new Map(extraSlhRecords.map((r) => [r.id, r]))
    const pickFresher = (base: any, shared: any) => {
      if (!shared) return base
      const baseTs = String(base?.updated_at || base?.item_metadata?.lastModified || "")
      const sharedTs = String(shared?.updated_at || shared?.item_metadata?.lastModified || "")
      if (sharedTs > baseTs) return shared
      if (baseTs > sharedTs) return base
      const baseLogs = Array.isArray(base?.item_metadata?.takenLog) ? base.item_metadata.takenLog.length : 0
      const sharedLogs = Array.isArray(shared?.item_metadata?.takenLog) ? shared.item_metadata.takenLog.length : 0
      return sharedLogs >= baseLogs ? shared : base
    }
    const merged = (records || []).map((r) => pickFresher(r, extraById.get(r.id)))
    const ids = new Set((records || []).map((r) => r.id))
    return [...merged, ...extraSlhRecords.filter((r) => !ids.has(r.id))]
  }, [records, extraSlhRecords])

  const savedDoctors = useMemo(() => extractDoctorsFromRecords(combinedRecords), [combinedRecords])
  const savedFacilities = useMemo(() => extractFacilitiesFromRecords(combinedRecords), [combinedRecords])

  // Compute fetch range = union of visible period + Upcoming range (no prefetching)
  const fetchRange = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const upcomingEnd = new Date(today.getTime() + settings.upcomingDays * 24 * 60 * 60 * 1000)
    upcomingEnd.setHours(23, 59, 59, 999)

    let visStart = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1)
    let visEnd = new Date(cursorDate.getFullYear(), cursorDate.getMonth() + 1, 0, 23, 59, 59, 999)

    if (viewMode === "month") {
      const grid = getMonthGridDays(cursorDate.getFullYear(), cursorDate.getMonth(), settings.weekStartsOn)
      visStart = grid[0]
      visEnd = new Date(grid[41].getFullYear(), grid[41].getMonth(), grid[41].getDate(), 23, 59, 59, 999)
    } else if (viewMode === "week") {
      const wk = getWeekDays(cursorDate, settings.weekStartsOn)
      visStart = wk[0]
      visEnd = new Date(wk[6].getFullYear(), wk[6].getMonth(), wk[6].getDate(), 23, 59, 59, 999)
    } else if (viewMode === "year") {
      visStart = new Date(cursorDate.getFullYear(), 0, 1)
      visEnd = new Date(cursorDate.getFullYear(), 11, 31, 23, 59, 59, 999)
    } else {
      visStart = today
      visEnd = upcomingEnd
    }

    const minTs = Math.min(visStart.getTime(), today.getTime())
    const maxTs = Math.max(visEnd.getTime(), upcomingEnd.getTime())
    return {
      timeMin: new Date(minTs).toISOString(),
      timeMax: new Date(maxTs).toISOString(),
      visFromKey: toLocalDateKey(visStart),
      visToKey: toLocalDateKey(visEnd),
    }
  }, [cursorDate, viewMode, settings.weekStartsOn, settings.upcomingDays])

  const loadEvents = useCallback(
    async (
      calIds: string[],
      calList: GoogleCalendarItem[],
      timeMin: string,
      timeMax: string,
      forceRefresh = false
    ) => {
      if (!accessToken || calIds.length === 0) {
        setGoogleEvents([])
        return
      }
      const rangeKey = `${calIds.slice().sort().join(",")}:${timeMin.slice(0, 10)}:${timeMax.slice(0, 10)}`
      if (!forceRefresh) {
        const cached = getSharedCalendarCache()
        if (cached && cached.rangeKey === rangeKey) {
          setGoogleEvents(cached.events)
          setLastUpdatedAt(cached.cachedAt)
          return
        }
      }

      if (forceRefresh) setIsRefreshing(true)
      else setIsLoadingEvents(true)
      setError(null)

      try {
        const params = new URLSearchParams({
          calendarIds: calIds.join(","),
          timeMin,
          timeMax,
        })
        if (forceRefresh) params.set("refresh", "true")
        const res = await fetch(`/api/google-calendar/events?${params.toString()}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        const data = await res.json()
        if (data.expired) {
          setIsExpired(true)
          return
        }
        if (!res.ok) throw new Error(data.error || "Failed to load Google Calendar events")
        const loaded: GoogleCalendarEventItem[] = data.events || []
        const ts = data.cachedAt || Date.now()
        setGoogleEvents(loaded)
        setLastUpdatedAt(ts)
        setSharedCalendarCache({ events: loaded, calendars: calList, cachedAt: ts, rangeKey })
      } catch (e: any) {
        setError(e.message || "Could not load calendar events")
      } finally {
        setIsLoadingEvents(false)
        setIsRefreshing(false)
      }
    },
    [accessToken]
  )

  // Initial Google status + calendars load (once; skipped completely unless admin granted Google Calendar connection)
  useEffect(() => {
    if (!canUseGoogleCalendar) {
      setIsConnected(false)
      setIsExpired(false)
      setCalendars([])
      setGoogleEvents([])
      return
    }
    if (!accessToken || !settingsLoaded) return
    let mounted = true
    ;(async () => {
      try {
        const statusRes = await fetch("/api/google-calendar/status", {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        const status = await statusRes.json()
        if (!mounted) return
        setIsConnected(!!status.connected)
        setIsExpired(!!status.expired)
        if (!status.connected || status.expired) return

        const calRes = await fetch("/api/google-calendar/calendars", {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        const calData = await calRes.json()
        if (!mounted) return
        if (calData.expired) {
          setIsExpired(true)
          return
        }
        const list: GoogleCalendarItem[] = calData.calendars || []
        setCalendars(list)

        const initialIds = resolveCalendarsForSection(
          activeSection,
          list,
          settings.sectionMapping,
          settings.selectedCalendarIds
        )
        setSelectedCalendarIds(initialIds)
      } catch (e: any) {
        if (mounted) setError(e.message)
      }
    })()
    return () => {
      mounted = false
    }
  }, [accessToken, settingsLoaded, canUseGoogleCalendar])

  // Re-resolve calendars when section or section mapping changes
  useEffect(() => {
    if (calendars.length === 0) return
    const nextIds = resolveCalendarsForSection(
      activeSection,
      calendars,
      settings.sectionMapping,
      settings.selectedCalendarIds
    )
    setSelectedCalendarIds(nextIds)
  }, [activeSection, settings.sectionMapping, calendars])

  // Fetch events whenever selected calendars or visible+upcoming range changes
  useEffect(() => {
    if (!isConnected || isExpired || selectedCalendarIds.length === 0) return
    loadEvents(selectedCalendarIds, calendars, fetchRange.timeMin, fetchRange.timeMax, false)
  }, [isConnected, isExpired, selectedCalendarIds, fetchRange.timeMin, fetchRange.timeMax, calendars, loadEvents])

  const handleUpdateSettings = (next: CalendarAppSettings) => {
    setSettings(next)
    saveCalendarSettingsToDb(userId, next)
  }

  const handleToggleCalendar = (calId: string) => {
    const next = selectedCalendarIds.includes(calId)
      ? selectedCalendarIds.filter((id) => id !== calId)
      : [...selectedCalendarIds, calId]
    setSelectedCalendarIds(next)
    if (!activeSection) {
      handleUpdateSettings({ ...settings, selectedCalendarIds: next })
    }
  }

  const [connectConfirmOpen, setConnectConfirmOpen] = useState(false)

  const handleConnect = () => {
    if (!accessToken) {
      toast.error("Please sign in first.")
      return
    }
    setConnectConfirmOpen(true)
  }

  const startGoogleOAuth = async () => {
    if (!accessToken) {
      toast.error("Please sign in first.")
      return
    }
    setConnectConfirmOpen(false)
    const res = await fetch("/api/google-calendar/auth-url", {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const data = await res.json()
    if (!res.ok || !data.url) {
      toast.error(data.error || "Could not start Google connection")
      return
    }
    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 768
    if (isDesktop) {
      const popup = window.open(
        data.url,
        "slh_google_oauth",
        "width=520,height=640,noopener=no"
      )
      if (!popup) {
        window.location.href = data.url
      }
    } else {
      window.location.href = data.url
    }
  }

  const handleDisconnect = async () => {
    if (!accessToken || !confirm("Disconnect Google Calendar?")) return
    await fetch("/api/google-calendar/disconnect", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    clearSharedCalendarCache()
    setIsConnected(false)
    setCalendars([])
    setGoogleEvents([])
    toast.success("Google Calendar disconnected.")
  }

  // Due ToDo tasks (lightweight query, no Google sync changes)
  const [dueTodos, setDueTodos] = useState<TodoItem[]>([])
  useEffect(() => {
    const uid = user?.id
    if (!uid) {
      setDueTodos([])
      return
    }
    let cancelled = false
    listDueTodosForCalendar(uid)
      .then((list) => {
        if (!cancelled) setDueTodos(list)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user?.id])

  // Merge Google events + SLH items + Due ToDo tasks + Search filter
  const slhItems = useMemo(() => {
    const base = extractSlhItemsForSection(combinedRecords, activeSection, {
      showMedicationsOnCalendar: Boolean(settings.showMedicationsOnCalendar),
    })
    if (activeSection !== null && activeSection !== "tasks") return base
    const todoSlh: SlhCalendarItem[] = dueTodos
      .filter((t) => Boolean(t.due_date))
      .map((t) => ({
        id: `todo:${t.id}`,
        title: `${t.status === "completed" ? "✓ " : "☐ "}${t.title}`,
        date: t.due_time ? `${t.due_date}T${t.due_time}:00` : String(t.due_date),
        allDay: !t.due_time,
        section: "tasks",
        subtitle: t.priority !== "none" ? `Priority: ${t.priority}` : "ToDo task",
        notes: t.notes || "",
        isAppointment: false,
        isTodo: true,
        todoItem: t,
        todoPriority: t.priority || "none",
        colorOverride:
          t.status === "completed"
            ? "#64748b"
            : t.priority === "high"
            ? "#f43f5e"
            : t.priority === "medium"
            ? "#f59e0b"
            : "#10b981",
        calendarNameOverride: "ToDo",
      }))
    return [...base, ...todoSlh]
  }, [combinedRecords, activeSection, dueTodos, settings.showMedicationsOnCalendar])
  const slhAppointments = useMemo(
    () => extractSlhItemsForSection(combinedRecords, "health").filter((i) => i.isAppointment),
    [combinedRecords]
  )

  // Load user's Local Calendar events once per visible range + 60 days (explicit columns, no polling)
  useEffect(() => {
    if (!userId) {
      setLocalEvents([])
      return
    }
    let cancelled = false
    const rangeEndPlus60 = toLocalDateKey(
      addDaysLocal(new Date(), Math.max(60, settings.upcomingDays || 60))
    )
    const maxBound =
      fetchRange.visToKey > rangeEndPlus60 ? fetchRange.visToKey : rangeEndPlus60
    fetchLocalCalendarEvents(userId, fetchRange.visFromKey, maxBound)
      .then((res) => {
        if (!cancelled) setLocalEvents(res.events)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [userId, fetchRange.visFromKey, fetchRange.visToKey, settings.upcomingDays])

  const allUnifiedEvents = useMemo(
    () => mergeCalendarEvents(googleEvents, slhItems, localEvents),
    [googleEvents, slhItems, localEvents]
  )

  const highlightedAppliedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!highlightParam || highlightedAppliedRef.current === highlightParam) return
    const match = allUnifiedEvents.find(
      (ev) => ev.slhItem?.id === highlightParam || ev.uid === `slh-${highlightParam}`
    )
    if (match) {
      highlightedAppliedRef.current = highlightParam
      setSelectedDayKey(match.dateKey)
      setActiveEvent(match)
    }
  }, [highlightParam, allUnifiedEvents])

  const filteredEvents = useMemo(() => {
    const base = showCorrespondence
      ? allUnifiedEvents
      : allUnifiedEvents.filter((ev) => !ev.slhItem?.isCorrespondence)
    const q = searchQuery.trim().toLowerCase()
    if (!q) return base
    return base.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        (ev.location && ev.location.toLowerCase().includes(q)) ||
        ev.calendarName.toLowerCase().includes(q)
    )
  }, [allUnifiedEvents, searchQuery, showCorrespondence])

  const eventsByDate = useMemo(() => {
    const map = new Map<string, UnifiedCalendarEvent[]>()
    for (const ev of filteredEvents) {
      const arr = map.get(ev.dateKey) || []
      arr.push(ev)
      map.set(ev.dateKey, arr)
    }
    return map
  }, [filteredEvents])

  // Upcoming grouped: Today, Tomorrow, This week, Later
  const todayKey = toLocalDateKey(new Date())
  const upcomingGroups = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrowKey = toLocalDateKey(addDaysLocal(today, 1))
    const weekEndKey = toLocalDateKey(addDaysLocal(today, 7))
    const rangeEndKey = toLocalDateKey(addDaysLocal(today, settings.upcomingDays))

    const upcoming = filteredEvents.filter((e) => e.dateKey >= todayKey && e.dateKey <= rangeEndKey)
    const groups: Array<{ label: string; items: Array<UnifiedCalendarEvent & { daysAway: number }> }> = [
      { label: "Today", items: [] },
      { label: "Tomorrow", items: [] },
      { label: "This week", items: [] },
      { label: "Later", items: [] },
    ]

    for (const ev of upcoming) {
      const [y, m, d] = ev.dateKey.split("-").map(Number)
      const evDate = new Date(y, (m || 1) - 1, d || 1)
      const daysAway = Math.round((evDate.getTime() - today.getTime()) / (24 * 60 * 60 * 1000))
      const enriched = { ...ev, daysAway }
      if (ev.dateKey === todayKey) groups[0].items.push(enriched)
      else if (ev.dateKey === tomorrowKey) groups[1].items.push(enriched)
      else if (ev.dateKey <= weekEndKey) groups[2].items.push(enriched)
      else groups[3].items.push(enriched)
    }
    return groups.filter((g) => g.items.length > 0)
  }, [filteredEvents, todayKey, settings.upcomingDays])

  const totalUpcomingCount = upcomingGroups.reduce((s, g) => s + g.items.length, 0)

  // Period navigation
  const shiftPeriod = (dir: -1 | 1) => {
    setCursorDate((prev) => {
      if (viewMode === "month") return new Date(prev.getFullYear(), prev.getMonth() + dir, 1)
      if (viewMode === "week") return addDaysLocal(prev, dir * 7)
      if (viewMode === "year") return new Date(prev.getFullYear() + dir, 0, 1)
      return addDaysLocal(prev, dir * 30)
    })
  }

  const periodTitle = useMemo(() => {
    if (viewMode === "month") {
      return cursorDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    }
    if (viewMode === "week") {
      const wk = getWeekDays(cursorDate, settings.weekStartsOn)
      return `${wk[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${wk[6].toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`
    }
    if (viewMode === "year") return String(cursorDate.getFullYear())
    return `Next ${settings.upcomingDays} Days`
  }, [cursorDate, viewMode, settings.weekStartsOn, settings.upcomingDays])

  const weekdayHeaders = useMemo(() => {
    const sunFirst = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    return settings.weekStartsOn === 1 ? [...sunFirst.slice(1), sunFirst[0]] : sunFirst
  }, [settings.weekStartsOn])

  // Event actions (Import, Link, Edit+Sync, Use Google time, Re-create on 404, Add Event)
  const refreshSlhAppts = async () => {
    invalidateSlhAppointmentsCache()
    if (userId) {
      const rows = await fetchSlhAppointmentsLightweight(userId)
      setExtraSlhRecords(rows)
    }
  }

  const handleOpenAppointment = (slhApptId: string) => {
    router.push(`/?page=type-health-records&tab=appointments&highlight=${encodeURIComponent(slhApptId)}`)
  }

  const handleOpenTargetRoute = (route: string) => {
    router.push(route)
  }

  const handleUpdateTodoFromCalendar = async (
    todoItem: TodoItem,
    patch: {
      title: string
      due_date: string | null
      due_time: string | null
      priority: "none" | "low" | "medium" | "high"
      notes: string
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!userId || !todoItem?.id) return { ok: false, error: "Not signed in." }
    try {
      const updated = await updateTodoItem(userId, todoItem.id, {
        title: patch.title,
        due_date: patch.due_date,
        due_time: patch.due_time,
        priority: patch.priority,
        notes: patch.notes,
      })
      setDueTodos((prev) =>
        updated.due_date
          ? prev.map((t) => (t.id === updated.id ? updated : t))
          : prev.filter((t) => t.id !== updated.id)
      )
      window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
      toast.success("To-Do updated.")
      return { ok: true }
    } catch (err: any) {
      const msg = err?.message || "Could not update To-Do."
      toast.error(msg)
      return { ok: false, error: msg }
    }
  }

  const handleToggleTodoCompleteFromCalendar = async (
    todoItem: TodoItem
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!userId || !todoItem?.id) return { ok: false, error: "Not signed in." }
    try {
      const { updated, nextRecurringId } = await toggleTodoComplete(userId, todoItem)
      if (nextRecurringId) {
        // Reload due todos once so the new recurring occurrence appears immediately
        const refreshed = await listDueTodosForCalendar(userId)
        setDueTodos(refreshed)
      } else {
        setDueTodos((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
      }
      window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
      toast.success(updated.status === "completed" ? "To-Do marked done." : "To-Do re-opened.")
      return { ok: true }
    } catch (err: any) {
      const msg = err?.message || "Could not update To-Do status."
      toast.error(msg)
      return { ok: false, error: msg }
    }
  }

  const handleDeleteTodoFromCalendar = async (
    todoItem: TodoItem
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!userId || !todoItem?.id) return { ok: false, error: "Not signed in." }
    try {
      await softDeleteTodoItems(userId, [todoItem.id])
      setDueTodos((prev) => prev.filter((t) => t.id !== todoItem.id))
      window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
      toast.success("To-Do deleted.")
      return { ok: true }
    } catch (err: any) {
      const msg = err?.message || "Could not delete To-Do."
      toast.error(msg)
      return { ok: false, error: msg }
    }
  }

  const handleDeleteSlhAppointment = async (slhItem: SlhCalendarItem) => {
    if (!userId || !slhItem?.id) return
    const { error } = await supabase
      .from("vault_items")
      .delete()
      .eq("id", slhItem.id)
      .eq("user_id", userId)
    if (error) {
      toast.error(error.message || "Could not delete Health Appointment")
      return
    }
    removeSharedHealthRecord(slhItem.id)
    setExtraSlhRecords((prev) => prev.filter((r) => String(r.id) !== String(slhItem.id)))
    window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
    toast.success("Health Appointment deleted")
  }

  const handleArchiveSlhAppointment = async (slhItem: SlhCalendarItem) => {
    if (!userId || !slhItem?.id) return
    const rawRec = slhItem.rawRecord || { id: slhItem.id, item_metadata: {} }
    const updates = buildArchiveUpdates(rawRec, true)
    const { error } = await supabase
      .from("vault_items")
      .update({ item_metadata: updates.item_metadata, updated_at: new Date().toISOString() })
      .eq("id", slhItem.id)
      .eq("user_id", userId)
    if (error) {
      toast.error(error.message || "Could not archive Health Appointment")
      return
    }
    upsertSharedHealthRecord({ ...rawRec, item_metadata: updates.item_metadata })
    setExtraSlhRecords((prev) => prev.filter((r) => String(r.id) !== String(slhItem.id)))
    window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
    toast.success("Health Appointment archived")
  }

  const handleDeleteGoogleEvent = async (
    ev: UnifiedCalendarEvent
  ): Promise<{ ok: boolean; needsGoogleCalendar?: boolean; error?: string }> => {
    const gId = ev.googleEvent?.id
    const calId = ev.googleEvent?.calendarId || "primary"
    const token = session?.access_token
    if (!gId || !token || !isConnected || isExpired) {
      return {
        ok: false,
        needsGoogleCalendar: true,
        error: "This is a Google Calendar event. Delete it in Google Calendar",
      }
    }
    try {
      const res = await fetch("/api/google-calendar/delete-event", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ eventId: gId, calendarId: calId, fallbackCalendarIds: selectedCalendarIds }),
      })
      const data = await res.json().catch(() => ({}))
      const verified = verifyGoogleMutationResponse({
        isConnected,
        isExpired,
        hasSessionToken: Boolean(token),
        status: res.status,
        ok: res.ok,
        data,
      })
      if (!verified.ok) {
        if (verified.expired) setIsExpired(true)
        return {
          ok: false,
          needsGoogleCalendar: true,
          error: verified.error || "This is a Google Calendar event. Delete it in Google Calendar",
        }
      }
      setGoogleEvents((prev) => {
        const next = prev.filter((g) => g.id !== gId)
        setSharedCalendarCache({ events: next, calendars, cachedAt: Date.now() })
        return next
      })
      toast.success("Google Calendar event deleted")
      return { ok: true }
    } catch {
      return {
        ok: false,
        needsGoogleCalendar: true,
        error: "This is a Google Calendar event. Delete it in Google Calendar",
      }
    }
  }

  const handleQuickAddAppointment = async (
    ev: UnifiedCalendarEvent,
    data: QuickAddAppointmentPayload
  ) => {
    if (!userId) return
    const plain = data.copyDetails && ev.description ? descriptionToPlainText(ev.description) : ""
    const dateLabel = formatFriendlyDayHeading(ev.dateKey)
    const notesText = plain ? `--- From Google Calendar ${dateLabel} ---\n${plain}` : ""

    try {
      const created = await createHealthAppointment(
        {
          title: data.title,
          date: data.date,
          location: data.location,
          doctor: data.doctor,
          doctor_id: data.doctor_id,
          facility_name: data.facility_name,
          facility_id: data.facility_id,
          specialty: data.specialty,
          notes: notesText,
          google_event_id: ev.googleEvent?.id || null,
          google_calendar_id: ev.googleEvent?.calendarId || "primary",
          linked_to_existing_google_event: true,
        },
        { userId }
      )
      await refreshSlhAppts()
      toast.success("Added to Health Appointments (linked to Google event).", {
        action: created?.id
          ? {
              label: "Open appointment",
              onClick: () => handleOpenAppointment(created.id),
            }
          : undefined,
      })
    } catch (err: any) {
      toast.error(err?.message || "Failed to add appointment")
    }
  }

  const handleUnlinkAppointment = async (ev: UnifiedCalendarEvent) => {
    if (!userId || !ev.slhItem) return
    const cleanedMeta = { ...(ev.slhItem.rawRecord?.item_metadata || {}) }
    delete cleanedMeta.google_event_id
    delete cleanedMeta.google_calendar_id
    delete cleanedMeta.googleEventId
    delete cleanedMeta.googleCalendarId
    delete cleanedMeta.linked_to_existing_google_event

    const { error: updErr } = await supabase
      .from("vault_items")
      .update({ item_metadata: cleanedMeta })
      .eq("id", ev.slhItem.id)
      .eq("user_id", userId)

    if (updErr) {
      toast.error(updErr.message)
      return
    }
    upsertSharedHealthRecord({
      ...(ev.slhItem.rawRecord || { id: ev.slhItem.id }),
      item_metadata: cleanedMeta,
    })
    await refreshSlhAppts()
    toast.success("Unlinked from Google Calendar (neither item was deleted).")
  }

  const handleLinkToAppointment = async (
    ev: UnifiedCalendarEvent,
    slhApptId: string,
    copyDetails = true
  ) => {
    if (!userId || !ev.googleEvent) return
    const target = slhAppointments.find((a) => a.id === slhApptId)
    const existingMeta = target?.rawRecord?.item_metadata || {}
    const existingNotes = String(existingMeta.notes || "").trim()
    const plain = copyDetails && ev.description ? descriptionToPlainText(ev.description) : ""
    const dateLabel = formatFriendlyDayHeading(ev.dateKey)
    const appendedBlock = plain ? `--- From Google Calendar ${dateLabel} ---\n${plain}` : ""
    const nextNotes = appendedBlock
      ? existingNotes
        ? `${existingNotes}\n\n${appendedBlock}`
        : appendedBlock
      : existingMeta.notes || ""

    const meta = {
      ...existingMeta,
      notes: nextNotes,
      google_event_id: ev.googleEvent.id,
      google_calendar_id: ev.googleEvent.calendarId,
      linked_to_existing_google_event: true,
    }
    const { error: updErr } = await supabase
      .from("vault_items")
      .update({ item_metadata: meta })
      .eq("id", slhApptId)
      .eq("user_id", userId)
    if (updErr) {
      toast.error(updErr.message)
      return
    }
    upsertSharedHealthRecord({
      ...(target?.rawRecord || { id: slhApptId }),
      item_metadata: meta,
    })
    await refreshSlhAppts()
    toast.success("Linked Google event to Health Appointment.", {
      action: {
        label: "Open appointment",
        onClick: () => handleOpenAppointment(slhApptId),
      },
    })
  }

  const handleUpdateLinkedAppointment = async (params: {
    slhItem: any
    title: string
    date: string
    location: string
    notes: string
    syncToGoogle: boolean
  }) => {
    if (!userId) return {}
    const nextMeta = {
      ...(params.slhItem.rawRecord?.item_metadata || {}),
      date: params.date,
      location: params.location,
      notes: params.notes,
    }
    const { error: updErr } = await supabase
      .from("vault_items")
      .update({ title: params.title, item_metadata: nextMeta })
      .eq("id", params.slhItem.id)
      .eq("user_id", userId)
    if (updErr) {
      toast.error(updErr.message)
      return {}
    }

    if (params.syncToGoogle && params.slhItem.google_event_id) {
      if (!accessToken || !isConnected || isExpired) {
        await refreshSlhAppts()
        toast.error("Saved in SLH, but Google Calendar is not connected. Reconnect to sync changes to Google.")
        return {}
      }
      try {
        const res = await fetch("/api/google-calendar/update-event", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            eventId: params.slhItem.google_event_id,
            calendarId: params.slhItem.google_calendar_id || "primary",
            fallbackCalendarIds: selectedCalendarIds,
            start: params.date,
            allDay: !params.date.includes("T"),
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.status === 404 || data.notFound) {
          await refreshSlhAppts()
          return { notFoundInGoogle: true }
        }
        const verified = verifyGoogleMutationResponse({
          isConnected,
          isExpired,
          hasSessionToken: Boolean(accessToken),
          status: res.status,
          ok: res.ok,
          data,
        })
        if (!verified.ok) {
          if (verified.expired) setIsExpired(true)
          await refreshSlhAppts()
          toast.error(`Saved in SLH, but Google Calendar update failed: ${verified.error}`)
          return {}
        }
        if (data.movedToCalendarId) {
          await supabase
            .from("vault_items")
            .update({
              item_metadata: { ...nextMeta, google_calendar_id: data.movedToCalendarId },
            })
            .eq("id", params.slhItem.id)
            .eq("user_id", userId)
        }
      } catch (err: any) {
        await refreshSlhAppts()
        toast.error(`Saved in SLH, but Google Calendar update failed: ${err?.message || "Network error"}`)
        return {}
      }
    }

    await refreshSlhAppts()
    if (isConnected && !isExpired) {
      loadEvents(selectedCalendarIds, calendars, fetchRange.timeMin, fetchRange.timeMax, true)
    }
    toast.success("Appointment updated.")
    return {}
  }

  const handleUseGoogleTime = async (ev: UnifiedCalendarEvent) => {
    if (!userId || !ev.slhItem) return
    const nextMeta = {
      ...(ev.slhItem.rawRecord?.item_metadata || {}),
      date: ev.startRaw,
    }
    await supabase
      .from("vault_items")
      .update({ item_metadata: nextMeta })
      .eq("id", ev.slhItem.id)
      .eq("user_id", userId)
    await refreshSlhAppts()
    toast.success("SLH appointment updated to match Google time.")
  }

  const handleRecreateInGoogle = async (ev: UnifiedCalendarEvent, calendarId: string) => {
    if (!accessToken || !userId || !ev.slhItem) return
    const res = await fetch("/api/google-calendar/create-event", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        summary: "Doctor appointment",
        start: ev.slhItem.date,
        allDay: !!ev.slhItem.allDay,
        calendarId,
        isMedical: true,
        includeDetails: false,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.event?.id) {
      toast.error(data.error || "Could not re-create event in Google Calendar")
      return
    }
    const nextMeta = {
      ...(ev.slhItem.rawRecord?.item_metadata || {}),
      google_event_id: data.event.id,
      google_calendar_id: calendarId,
    }
    await supabase
      .from("vault_items")
      .update({ item_metadata: nextMeta })
      .eq("id", ev.slhItem.id)
      .eq("user_id", userId)
    await refreshSlhAppts()
    loadEvents(selectedCalendarIds, calendars, fetchRange.timeMin, fetchRange.timeMax, true)
    toast.success("Re-created event in Google Calendar.")
  }

  const handleCreateEvent = async (payload: any): Promise<GoogleWriteVerificationResult> => {
    const preCheck = verifyGoogleCreateResponse({
      isConnected,
      isExpired,
      hasSessionToken: Boolean(accessToken),
      ok: true,
      data: { event: { id: "precheck" } },
    })
    if (!preCheck.ok) {
      return preCheck
    }

    try {
      const res = await fetch("/api/google-calendar/create-event", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      const verified = verifyGoogleCreateResponse({
        isConnected,
        isExpired,
        hasSessionToken: Boolean(accessToken),
        status: res.status,
        ok: res.ok,
        data,
      })
      if (!verified.ok) {
        if (verified.expired) setIsExpired(true)
        return verified
      }
      toast.success("Event created in Google Calendar.")
      loadEvents(selectedCalendarIds, calendars, fetchRange.timeMin, fetchRange.timeMax, true)
      return verified
    } catch (err: any) {
      return verifyGoogleCreateResponse({
        isConnected,
        isExpired,
        hasSessionToken: Boolean(accessToken),
        networkError: err?.message || "Network error",
      })
    }
  }

  const handleCreateLocalEvent = async (
    input: LocalCalendarEventInput
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!userId) return { ok: false, error: "Please sign in first." }
    const res = await createLocalCalendarEvent(userId, input)
    if (!res.ok || !res.event) {
      toast.error(res.error || "Failed to save Local Calendar event.")
      return { ok: false, error: res.error }
    }
    setLocalEvents((prev) =>
      [...prev.filter((e) => e.id !== res.event!.id), res.event!].sort((a, b) =>
        a.start_at.localeCompare(b.start_at)
      )
    )
    window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
    toast.success("Saved to Local Calendar.")
    return { ok: true }
  }

  const handleUpdateLocalEvent = async (
    id: string,
    input: LocalCalendarEventInput
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!userId) return { ok: false, error: "Please sign in first." }
    const res = await updateLocalCalendarEvent(userId, id, input)
    if (!res.ok) {
      toast.error(res.error || "Failed to update Local Calendar event.")
      return { ok: false, error: res.error }
    }
    setLocalEvents((prev) =>
      prev.map((e) =>
        e.id === id
          ? {
              ...e,
              title: input.title,
              start_at: input.all_day ? input.start_at.slice(0, 10) : input.start_at,
              end_at: input.end_at
                ? input.all_day
                  ? input.end_at.slice(0, 10)
                  : input.end_at
                : null,
              all_day: input.all_day,
              location: input.location ?? null,
              description: input.description ?? null,
              reminder_minutes: input.reminder_minutes ?? null,
              color: input.color || LOCAL_CALENDAR_COLOR,
              updated_at: new Date().toISOString(),
            }
          : e
      )
    )
    window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
    toast.success("Local Calendar event updated.")
    return { ok: true }
  }

  const handleDeleteLocalEvent = async (localEv: LocalCalendarEvent): Promise<boolean> => {
    if (!userId) return false
    const res = await deleteLocalCalendarEvent(userId, localEv.id)
    if (!res.ok) {
      toast.error(res.error || "Failed to delete Local Calendar event.")
      return false
    }
    setLocalEvents((prev) => prev.filter((e) => e.id !== localEv.id))
    window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
    toast.success("Local Calendar event deleted.")
    return true
  }

  const handleDuplicateLocalEvent = async (localEv: LocalCalendarEvent): Promise<void> => {
    await handleCreateLocalEvent({
      title: `${localEv.title} (Copy)`,
      start_at: localEv.start_at,
      end_at: localEv.end_at,
      all_day: localEv.all_day,
      location: localEv.location,
      description: localEv.description,
      reminder_minutes: localEv.reminder_minutes,
      color: localEv.color || LOCAL_CALENDAR_COLOR,
      recurrence: localEv.recurrence,
    })
  }

  const handleCopyLocalToGoogle = async (
    localEv: LocalCalendarEvent
  ): Promise<GoogleWriteVerificationResult> => {
    const res = await handleCreateEvent({
      summary: localEv.title,
      start: localEv.start_at,
      end: localEv.end_at || localEv.start_at,
      allDay: localEv.all_day,
      calendarId: settings.defaultNewEventCalendarId || "primary",
      location: localEv.location || "",
      description: localEv.description || "",
      reminders:
        typeof localEv.reminder_minutes === "number" ? [localEv.reminder_minutes] : [],
      isMedical: false,
      includeDetails: true,
    })
    if (!res.ok) {
      toast.error(res.error || "Failed to copy event to Google Calendar.")
    }
    return res
  }

  const handleMoveGoogleToLocal = async (
    ev: UnifiedCalendarEvent
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!ev.googleEvent) return { ok: false, error: "Not a Google Calendar event." }
    // Step 1: Save to Local Calendar FIRST and verify success before deleting from Google
    const created = await handleCreateLocalEvent({
      title: ev.title,
      start_at: ev.allDay ? ev.dateKey : ev.startRaw,
      end_at: ev.endRaw ? (ev.allDay ? ev.endRaw.slice(0, 10) : ev.endRaw) : null,
      all_day: ev.allDay,
      location: ev.location || null,
      description: ev.description || null,
      reminder_minutes: settings.defaultReminders?.[0] ?? 30,
      color: LOCAL_CALENDAR_COLOR,
    })
    if (!created.ok) {
      return { ok: false, error: created.error || "Could not save to Local Calendar." }
    }
    // Step 2: Delete from Google ONLY after Local Calendar confirmed
    const delRes = await handleDeleteGoogleEvent(ev)
    if (!delRes.ok) {
      toast.warning(
        "Saved to Local Calendar, but could not delete the original from Google Calendar. You can delete it in Google Calendar."
      )
      return { ok: true }
    }
    toast.success("Moved event to Local Calendar.")
    return { ok: true }
  }

  const sectionDef = activeSection ? CALENDAR_SECTION_MAP[activeSection] : null
  const backLabel = fromParam || sectionDef?.pageName || "Dashboard"

  const visibleCalendars = useMemo(() => {
    if (!activeSection) return calendars
    const mapped = settings.sectionMapping[activeSection] || []
    return calendars.filter((c) => !isLikelyBusinessCalendar(c) || mapped.includes(c.id))
  }, [calendars, activeSection, settings.sectionMapping])

  const handleBackClick = () => {
    if (onBack) {
      onBack()
      return
    }
    if (fromParam === "ToDo") {
      router.push("/?page=todo")
      return
    }
    if (typeof window !== "undefined" && window.history.length > 1) router.back()
    else router.push("/?page=dashboard")
  }

  const handleShowAllCalendars = () => {
    setActiveSection(null)
    const defaultOn = calendars
      .filter((c) => !isHolidayOrSportsCalendar(c) && !isLikelyBusinessCalendar(c))
      .map((c) => c.id)
    const nextIds = defaultOn.length > 0 ? defaultOn : calendars.slice(0, 1).map((c) => c.id)
    setSelectedCalendarIds(nextIds)
    if (standalone) router.replace("/calendar", { scroll: false })
  }

  // Reusable Upcoming List renderer (used in desktop right sticky panel, mobile collapsible card, and Upcoming full-width tab)
  const renderUpcomingList = (fullWidth = false) => (
    <div className="space-y-3">
      {!isConnected && slhItems.length === 0 ? (
        <div className="py-6 text-center space-y-2 border border-dashed border-white/10 rounded-xl">
          <p className="text-xs text-gray-400">
            {canUseGoogleCalendar
              ? "Connect Google Calendar to view upcoming events."
              : "No upcoming SLH events yet. Click + Add Event to create one."}
          </p>
          {canUseGoogleCalendar && (
            <button
              type="button"
              onClick={handleConnect}
              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
            >
              Connect Google
            </button>
          )}
        </div>
      ) : isLoadingEvents ? (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-14 rounded-xl bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : upcomingGroups.length === 0 ? (
        <div className="py-6 text-center text-xs text-gray-500">
          No upcoming events in the next {settings.upcomingDays} days.
        </div>
      ) : (
        upcomingGroups.map((grp) => (
          <div key={grp.label} className="space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 px-1">
              {grp.label}
            </div>
            <div className={fullWidth ? "grid grid-cols-1 md:grid-cols-2 gap-2" : "space-y-1.5"}>
              {grp.items.map((ev) => {
                const friendlyRange = formatFriendlyEventRange(ev.startRaw, ev.endRaw, ev.allDay)
                return (
                  <button
                    key={ev.uid}
                    type="button"
                    onClick={() => handleSelectCalendarEvent(ev)}
                    className="w-full text-left p-2.5 rounded-xl bg-black/40 hover:bg-white/[0.06] border border-white/10 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <HealthTooltip content={ev.calendarName}>
                          <span className="mt-0.5 shrink-0 inline-flex items-center">
                            {ev.isAppointment ? (
                              <Stethoscope className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <span
                                className="h-2.5 w-2.5 rounded-full inline-block"
                                style={{ backgroundColor: ev.calendarColor }}
                              />
                            )}
                          </span>
                        </HealthTooltip>
                        <span className="text-xs font-bold text-white leading-snug line-clamp-2">
                          {ev.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {ev.hasConflict && (
                          <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/35 text-[9px] font-black uppercase">
                            Conflict
                          </span>
                        )}
                        {ev.daysAway > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-white/5 text-gray-400 text-[9px] font-bold">
                            in {ev.daysAway}d
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 pl-4">
                      <span className="truncate">{friendlyRange.label}</span>
                      {ev.source === "local" && (
                        <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/35 text-[9px] font-bold shrink-0">
                          Local
                        </span>
                      )}
                      {ev.isAppointment && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9px] font-bold shrink-0">
                          In Health Appointments
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        ))
      )}
    </div>
  )

  const monthDays = useMemo(
    () => getMonthGridDays(cursorDate.getFullYear(), cursorDate.getMonth(), settings.weekStartsOn),
    [cursorDate, settings.weekStartsOn]
  )
  // Week view always displays Sunday on top through Saturday on the bottom
  const weekDays = useMemo(
    () => getWeekDays(cursorDate, 0),
    [cursorDate]
  )
  const selectedDayEvents = eventsByDate.get(selectedDayKey) || []
  const yearAllEvents = useMemo(() => {
    const yrPrefix = `${cursorDate.getFullYear()}-`
    return filteredEvents
      .filter((ev) => (ev.dateKey || "").startsWith(yrPrefix))
      .sort(
        (a, b) =>
          (a.dateKey || "").localeCompare(b.dateKey || "") ||
          (a.startRaw || "").localeCompare(b.startRaw || "")
      )
  }, [filteredEvents, cursorDate])

  const isInHealthContext =
    activeSection === "health" || backLabel === "Health Hub" || backLabel === "Doctor Visit Hub"

  const calendarContent = (
    <div className={`min-h-screen ${theme === "light" ? "bg-gray-50 text-gray-900" : "bg-[#121212] text-white"} p-3 sm:p-5 md:p-6`}>
      <div className="max-w-[1440px] mx-auto space-y-4">
        {/* Top Bar (Back + Exit live in the shared shell header above) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <CalendarIcon className="h-6 w-6 text-blue-400" />
              <span>Calendar</span>
            </h1>
            {sectionDef && (
              <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/35 text-xs font-bold text-blue-300">
                {sectionDef.label}
              </span>
            )}
            {activeSection && (
              <HealthTooltip content="Clear the category filter and show events from all calendars.">
                <button
                  type="button"
                  aria-label="Show all calendars"
                  onClick={handleShowAllCalendars}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-gray-300 cursor-pointer"
                >
                  <Filter className="h-3 w-3" /> Show all calendars
                </button>
              </HealthTooltip>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="relative flex-1 sm:flex-none min-w-[160px]">
              <Search className="h-3.5 w-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <HealthTooltip content="Search events by title, doctor, or location.">
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search titles & locations..."
                  aria-label="Search calendar titles and locations"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </HealthTooltip>
            </div>

            <HealthTooltip content="Open a quick reference explaining every button, icon, badge, and filter on the Calendar.">
              <button
                type="button"
                data-calendar-info-btn="true"
                onClick={() => setShowCalTooltipGuide((v) => !v)}
                aria-label="Calendar buttons and icons guide"
                className={`h-8 w-8 rounded-xl border inline-flex items-center justify-center cursor-pointer transition-colors ${
                  showCalTooltipGuide
                    ? "bg-blue-600/30 border-blue-400/50 text-blue-200"
                    : "bg-white/5 hover:bg-white/10 border-white/10 text-gray-200"
                }`}
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </HealthTooltip>

            <HealthTooltip content="Open your To-Do page.">
              <button
                type="button"
                aria-label="Open To-Do"
                onClick={() => router.push("/?page=todo")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-bold text-emerald-300 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">To-Do</span>
              </button>
            </HealthTooltip>

            <HealthTooltip content="Create a new calendar event.">
              <button
                type="button"
                aria-label="Add Event"
                onClick={() => {
                  setEditingLocalEvent(null)
                  setAddModalDestination(null)
                  setAddModalDate(selectedDayKey || todayKey)
                  setAddModalOpen(true)
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Add Event</span>
              </button>
            </HealthTooltip>

            <HealthTooltip content="Print or download a Letter-size PDF agenda.">
              <button
                type="button"
                aria-label="Print or download PDF"
                onClick={() => setPdfModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Print / PDF</span>
              </button>
            </HealthTooltip>

            {isConnected && !isExpired ? (
              <div className="inline-flex items-center gap-1.5 flex-wrap">
                <HealthTooltip content="Reload from Google Calendar (updates only when you tap this).">
                  <button
                    type="button"
                    aria-label="Reload from Google Calendar (updates only when you tap this)."
                    onClick={() =>
                      loadEvents(selectedCalendarIds, calendars, fetchRange.timeMin, fetchRange.timeMax, true)
                    }
                    disabled={isRefreshing}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                    <span className="hidden md:inline">Refresh</span>
                  </button>
                </HealthTooltip>
                <HealthTooltip content="Revoke Google access and disconnect your calendar (keeps your SLH login active).">
                  <button
                    type="button"
                    aria-label="Disconnect Google Calendar"
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-xs font-bold text-gray-300 hover:text-rose-200 cursor-pointer"
                  >
                    <span className="hidden sm:inline">Disconnect</span>
                    <X className="h-3.5 w-3.5 sm:hidden" />
                  </button>
                </HealthTooltip>
                <GoogleCalendarHelpButton
                  onOpenGuide={() => setGcalGuideOpen(true)}
                  isAdmin={isAdmin}
                  onEditGuideText={handleOpenAdminGuideSettings}
                  compact
                />
              </div>
            ) : canUseGoogleCalendar ? (
              <div className="inline-flex items-center gap-1.5 flex-wrap">
                {settings.allowLocalCalendar !== false && (
                  <HealthTooltip content="Add an event to your private Local Calendar (no Google account needed)">
                    <button
                      type="button"
                      data-local-calendar-btn="true"
                      aria-label="Add event to Local Calendar"
                      onClick={() => {
                        setEditingLocalEvent(null)
                        setAddModalDestination("local")
                        setAddModalDate(selectedDayKey || todayKey)
                        setAddModalOpen(true)
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-teal-600/25 hover:bg-teal-600/35 border border-teal-400/45 text-teal-100 text-xs font-bold cursor-pointer"
                    >
                      <CalendarIcon className="h-3.5 w-3.5 text-teal-300" />
                      <span>Local Calendar</span>
                    </button>
                  </HealthTooltip>
                )}
                <HealthTooltip content="Connect your Google Calendar account to view and sync events.">
                  <button
                    type="button"
                    aria-label={isExpired ? "Reconnect Google Calendar" : "Connect Google Calendar"}
                    onClick={handleConnect}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>{isExpired ? "Reconnect" : "Connect Google"}</span>
                  </button>
                </HealthTooltip>
                <GoogleCalendarHelpButton
                  onOpenGuide={() => setGcalGuideOpen(true)}
                  isAdmin={isAdmin}
                  onEditGuideText={handleOpenAdminGuideSettings}
                />
              </div>
            ) : settings.allowLocalCalendar !== false ? (
              <HealthTooltip content="Add an event to your private Local Calendar (no Google account needed)">
                <button
                  type="button"
                  data-local-calendar-btn="true"
                  aria-label="Add event to Local Calendar"
                  onClick={() => {
                    setEditingLocalEvent(null)
                    setAddModalDestination("local")
                    setAddModalDate(selectedDayKey || todayKey)
                    setAddModalOpen(true)
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-teal-600/25 hover:bg-teal-600/35 border border-teal-400/45 text-teal-100 text-xs font-bold cursor-pointer"
                >
                  <CalendarIcon className="h-3.5 w-3.5 text-teal-300" />
                  <span>Local Calendar</span>
                </button>
              </HealthTooltip>
            ) : null}

            <HealthTooltip content="Open Calendar settings, Google connection, and medication display toggles.">
              <button
                type="button"
                aria-label="Calendar Settings"
                onClick={() => setShowSettingsDrawer(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Quick (i) Tooltip & Icon Reference Guide for Calendar */}
        {showCalTooltipGuide && (
          <div
            data-calendar-help-guide="true"
            className="p-3.5 rounded-2xl bg-[#161a26] border border-blue-400/35 text-xs text-slate-200 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-blue-200">Calendar Icons, Badges &amp; Buttons Guide</span>
              <button
                type="button"
                onClick={() => setShowCalTooltipGuide(false)}
                aria-label="Close calendar guide"
                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-300">
              <li><strong className="text-emerald-300">In Health Appointments:</strong> This is a Health Hub appointment. Edit or delete it on the Appointments page or here in the calendar.</li>
              <li><strong className="text-purple-300">Purple dot:</strong> Google Calendar event. Delete it here only if Google access is allowed, otherwise delete it in Google Calendar.</li>
              <li><strong className="text-red-300">CONFLICT badge:</strong> Two items overlap in time. This can be a duplicate or a reminder note. Review both.</li>
              <li><strong className="text-white">Trash / Delete:</strong> Delete permanently (each item in a conflict pair is deleted separately).</li>
              <li><strong className="text-white">Archive:</strong> Hides it from the list, keeps the record. Restore from Archived.</li>
              <li><strong className="text-white">Refresh:</strong> Reload from Google Calendar (updates only when you tap this).</li>
              <li><strong className="text-white">Month / Week / Year / Upcoming / Today:</strong> Switch calendar views or jump to today.</li>
              <li><strong className="text-white">Filters &amp; Chips:</strong> Show all calendars, toggle hidden correspondence, or pick which Google calendars appear.</li>
              <li>
                <strong className="text-blue-300">Connect your Google Calendar:</strong>{" "}
                Private per-user connection — never shares your events or exports medications.{" "}
                <button
                  type="button"
                  onClick={() => setGcalGuideOpen(true)}
                  className="text-blue-300 hover:text-blue-200 underline font-bold cursor-pointer"
                >
                  Open 1-minute setup guide →
                </button>
              </li>
            </ul>
          </div>
        )}

        {/* Dismissible Setup Guide Banner for users who have NOT connected Google Calendar yet */}
        {mounted && !isConnected && canUseGoogleCalendar && !gcalBannerDismissed && (
          <GoogleCalendarConnectBanner
            onOpenGuide={() => setGcalGuideOpen(true)}
            onDismiss={handleDismissGcalBanner}
          />
        )}

        {/* Navigation + View Switcher + Jump to Date */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Segmented control: Month | Week | Year | Upcoming */}
          <div className="inline-flex rounded-xl bg-black/50 border border-white/10 p-1">
            {(
              [
                { id: "month", label: "Month", tip: "View the full month grid with day detail below." },
                { id: "week", label: "Week", tip: "View this week stacked day by day." },
                { id: "year", label: "Year", tip: "View all 12 months at a glance." },
                { id: "upcoming", label: "Upcoming", tip: "List upcoming events in chronological order." },
              ] as const
            ).map((m) => (
              <HealthTooltip key={m.id} content={m.tip}>
                <button
                  type="button"
                  aria-label={`${m.label} view — ${m.tip}`}
                  onClick={() => handleSetViewMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors cursor-pointer ${
                    viewMode === m.id ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              </HealthTooltip>
            ))}
          </div>

          {/* Today + Prev/Next + Title + Jump to date */}
          <div className="flex items-center gap-2 flex-wrap">
            <HealthTooltip content="Jump back to today's date.">
              <button
                type="button"
                aria-label="Jump to Today"
                onClick={() => {
                  const now = new Date()
                  setCursorDate(now)
                  setSelectedDayKey(toLocalDateKey(now))
                }}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
              >
                Today
              </button>
            </HealthTooltip>
            <div className="inline-flex items-center rounded-xl bg-white/5 border border-white/10">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                className="p-1.5 hover:bg-white/10 rounded-l-xl text-gray-300 cursor-pointer"
                aria-label="Previous period"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                className="p-1.5 hover:bg-white/10 rounded-r-xl text-gray-300 cursor-pointer"
                aria-label="Next period"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h2 className="text-sm sm:text-base font-black text-white min-w-[140px]">{periodTitle}</h2>
            <input
              type="date"
              aria-label="Jump to date"
              title="Jump to date"
              value={selectedDayKey}
              onChange={(e) => {
                if (!e.target.value) return
                const [y, m, d] = e.target.value.split("-").map(Number)
                const next = new Date(y, (m || 1) - 1, d || 1)
                setCursorDate(next)
                setSelectedDayKey(e.target.value)
              }}
              className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-200"
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        {/* Compact Filters Bar (replaces category chips, correspondence toggle, and account chips clutter) */}
        {(() => {
          const nonDefaultChips: Array<{ id: string; label: string; onRemove: () => void }> = []
          if (activeSection) {
            nonDefaultChips.push({
              id: "section",
              label: CALENDAR_SECTION_MAP[activeSection]?.label || activeSection,
              onRemove: handleShowAllCalendars,
            })
          }
          if (!showCorrespondence) {
            nonDefaultChips.push({
              id: "corr",
              label: "Correspondence hidden",
              onRemove: toggleShowCorrespondence,
            })
          }
          if (visibleCalendars.length > 0 && selectedCalendarIds.length < visibleCalendars.length) {
            nonDefaultChips.push({
              id: "cals",
              label: `${selectedCalendarIds.length}/${visibleCalendars.length} calendars`,
              onRemove: () => {
                const allIds = visibleCalendars.map((c) => c.id)
                setSelectedCalendarIds(allIds)
              },
            })
          }

          return (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <HealthTooltip content="Filter by category, correspondence markers, and Google Calendar accounts">
                    <button
                      ref={calFilterAnchorRef}
                      type="button"
                      onClick={() => toggleCalFiltersOpen()}
                      aria-expanded={calFiltersOpen}
                      aria-haspopup="dialog"
                      className={`h-8 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        calFiltersOpen || nonDefaultChips.length > 0
                          ? "bg-blue-600/20 border-blue-500/60 text-blue-100"
                          : "bg-white/5 border-white/10 text-gray-200 hover:bg-white/10"
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-blue-400" />
                      <span>Filters</span>
                      {nonDefaultChips.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-blue-500/35 text-blue-100 text-[10px] font-black">
                          · {nonDefaultChips.length}
                        </span>
                      )}
                    </button>
                  </HealthTooltip>

                  {nonDefaultChips.map((chip) => {
                    const chipTip =
                      chip.id === "corr"
                        ? "Correspondence entries are currently hidden; tap × to show them."
                        : chip.id === "cals"
                          ? "Showing only the selected Google calendars; tap × to show all calendars."
                          : `Filtered to ${chip.label}; tap × to show all calendars.`
                    return (
                      <HealthTooltip key={chip.id} content={chipTip}>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-400/40 text-[11px] font-semibold text-blue-100">
                          <span>{chip.label}</span>
                          <button
                            type="button"
                            onClick={chip.onRemove}
                            aria-label={`Remove ${chip.label} filter`}
                            className="hover:text-white cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      </HealthTooltip>
                    )
                  })}
                </div>

                {mounted && lastUpdatedAt && (
                  <span className="text-[11px] text-gray-500">
                    Last updated {new Date(lastUpdatedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                  </span>
                )}
              </div>

              {/* Portaled Filters Popover (desktop) / Bottom Sheet (phone < 640px) */}
              {calFiltersOpen &&
                typeof document !== "undefined" &&
                createPortal(
                  (() => {
                    const panelBody = (
                      <>
                        {/* Collapsible Categories */}
                        <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setCalFilterSections((p) => ({ ...p, categories: !p.categories }))}
                            className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-gray-200 hover:bg-white/[0.04] cursor-pointer"
                          >
                            <span>Categories</span>
                            {calFilterSections.categories ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                          </button>
                          {calFilterSections.categories && (
                            <div className="px-3 pb-3 pt-1 flex flex-wrap gap-1.5 border-t border-white/5">
                              <button
                                type="button"
                                onClick={handleShowAllCalendars}
                                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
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
                                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                    activeSection === sec.key
                                      ? "bg-blue-600 text-white border-blue-500"
                                      : "bg-white/5 text-gray-400 hover:text-white border-white/10"
                                  }`}
                                >
                                  {sec.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Collapsible Correspondence & Legend */}
                        <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setCalFilterSections((p) => ({ ...p, correspondence: !p.correspondence }))}
                            className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-gray-200 hover:bg-white/[0.04] cursor-pointer"
                          >
                            <span>Correspondence Markers</span>
                            {calFilterSections.correspondence ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                          </button>
                          {calFilterSections.correspondence && (
                            <div className="px-3 pb-3 pt-2 space-y-2 border-t border-white/5 text-xs">
                              <button
                                type="button"
                                onClick={toggleShowCorrespondence}
                                className={`min-h-[36px] px-3 py-1 rounded-lg font-bold border transition-colors cursor-pointer ${
                                  showCorrespondence
                                    ? "bg-cyan-500/15 text-cyan-200 border-cyan-500/35"
                                    : "bg-white/5 text-gray-400 border-white/10 hover:text-white"
                                }`}
                              >
                                {showCorrespondence ? "✓ Show correspondence" : "Show correspondence"}
                              </button>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="h-2.5 w-2.5 rounded-full bg-cyan-500 inline-block" />
                                  Contact logged (real time)
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500 inline-block" />
                                  Open follow-up (all-day)
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Collapsible Google Calendar Accounts */}
                        {visibleCalendars.length > 0 && (
                          <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setCalFilterSections((p) => ({ ...p, accounts: !p.accounts }))}
                              className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-gray-200 hover:bg-white/[0.04] cursor-pointer"
                            >
                              <span>Calendar Accounts ({selectedCalendarIds.length}/{visibleCalendars.length})</span>
                              {calFilterSections.accounts ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                            </button>
                            {calFilterSections.accounts && (
                              <div className="px-3 pb-3 pt-2 flex flex-wrap gap-1.5 border-t border-white/5">
                                {visibleCalendars.map((cal) => {
                                  const active = selectedCalendarIds.includes(cal.id)
                                  return (
                                    <button
                                      key={cal.id}
                                      type="button"
                                      onClick={() => handleToggleCalendar(cal.id)}
                                      className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                                        active
                                          ? "bg-blue-500/20 border-blue-500/40 text-blue-200"
                                          : "bg-white/5 border-white/10 text-gray-500 hover:text-gray-200"
                                      }`}
                                    >
                                      <span
                                        className="h-2 w-2 rounded-full shrink-0"
                                        style={{ backgroundColor: cal.backgroundColor || "#3b82f6" }}
                                      />
                                      <span className="truncate max-w-[180px]">
                                        {cal.primary ? `${cal.summary} (Primary)` : cal.summary}
                                      </span>
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )

                    const panelFooter = (
                      <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#0b1120] flex items-center justify-between gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            handleShowAllCalendars()
                            if (!showCorrespondence) toggleShowCorrespondence()
                            if (visibleCalendars.length > 0) {
                              setSelectedCalendarIds(visibleCalendars.map((c) => c.id))
                            }
                          }}
                          className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 cursor-pointer"
                        >
                          Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCalFiltersOpen(false)}
                          className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    )

                    if (calIsMobile) {
                      return (
                        <div
                          className="fixed inset-0 z-[9750] flex items-end bg-black/70 backdrop-blur-[1px]"
                          onClick={() => toggleCalFiltersOpen(false)}
                          role="dialog"
                          aria-modal="true"
                          aria-label="Calendar filters"
                        >
                          <div
                            ref={calFilterPanelRef}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-h-[82vh] bg-[#0f172a] border-t border-white/15 rounded-t-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
                          >
                            <div className="flex flex-col items-center pt-2 pb-1.5 border-b border-white/10 shrink-0">
                              <div className="w-10 h-1 rounded-full bg-white/25 mb-1.5" />
                              <div className="w-full px-4 flex items-center justify-between">
                                <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                                  <SlidersHorizontal className="h-3.5 w-3.5 text-blue-400" />
                                  Calendar Filters
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleCalFiltersOpen(false)}
                                  aria-label="Close calendar filters"
                                  className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">{panelBody}</div>
                            {panelFooter}
                          </div>
                        </div>
                      )
                    }

                    if (!calPopoverPos) return null
                    return (
                      <div
                        ref={calFilterPanelRef}
                        role="dialog"
                        aria-label="Calendar filters"
                        style={{
                          position: "fixed",
                          top: `${calPopoverPos.top}px`,
                          left: `${calPopoverPos.left}px`,
                          width: `${calPopoverPos.width}px`,
                          maxHeight: `${calPopoverPos.maxHeight}px`,
                        }}
                        className="z-[9750] bg-[#0f172a] border border-white/15 rounded-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
                      >
                        <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#0b1120] flex items-center justify-between shrink-0">
                          <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                            <SlidersHorizontal className="h-3.5 w-3.5 text-blue-400" />
                            Calendar Filters
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleCalFiltersOpen(false)}
                            aria-label="Close calendar filters"
                            className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">{panelBody}</div>
                        {panelFooter}
                      </div>
                    )
                  })(),
                  document.body
                )}
            </div>
          )
        })()}

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* MOBILE COLLAPSIBLE UPCOMING CARD (expanded by default, above Month/Week/Year) */}
        {viewMode !== "upcoming" && (
          <div className="lg:hidden rounded-2xl bg-[#1a1a1a] border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setMobileUpcomingOpen((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-black uppercase tracking-wider text-white cursor-pointer"
            >
              <span>Upcoming ({totalUpcomingCount})</span>
              {mobileUpcomingOpen ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
            </button>
            {mobileUpcomingOpen && (
              <div className="px-3 pb-3 border-t border-white/10 pt-3 max-h-72 overflow-y-auto">
                {renderUpcomingList(false)}
              </div>
            )}
          </div>
        )}

        {/* MAIN LAYOUT: Calendar View + Sticky Desktop Right Upcoming Panel */}
        {viewMode === "upcoming" ? (
          <div className="rounded-2xl bg-[#1a1a1a] border border-white/10 p-4 sm:p-5">
            <h3 className="text-sm font-black uppercase tracking-wider text-white mb-4">
              Upcoming Events ({totalUpcomingCount})
            </h3>
            {renderUpcomingList(true)}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left/Main Calendar Grid (9 cols on desktop) */}
            <div
              className="lg:col-span-9 space-y-4"
              onTouchStart={(e) => {
                touchStartX.current = e.touches[0]?.clientX ?? null
              }}
              onTouchEnd={(e) => {
                if (touchStartX.current === null) return
                const endX = e.changedTouches[0]?.clientX ?? touchStartX.current
                const diff = endX - touchStartX.current
                if (Math.abs(diff) > 55) {
                  shiftPeriod(diff < 0 ? 1 : -1)
                }
                touchStartX.current = null
              }}
            >
              {/* MONTH VIEW */}
              {viewMode === "month" && (
                <div className="rounded-2xl bg-[#1a1a1a] border border-white/10 overflow-hidden">
                  <div className="grid grid-cols-7 border-b border-white/10 bg-black/40">
                    {weekdayHeaders.map((wd) => (
                      <div key={wd} className="py-2 text-center text-[10px] font-black uppercase tracking-wider text-gray-400">
                        {wd}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7">
                    {monthDays.map((day) => {
                      const key = toLocalDateKey(day)
                      const inMonth = day.getMonth() === cursorDate.getMonth()
                      const isToday = key === todayKey
                      const isSelected = key === selectedDayKey
                      const isWeekend = day.getDay() === 0 || day.getDay() === 6
                      const dayEvents = eventsByDate.get(key) || []

                      return (
                        <div
                          key={key}
                          onClick={() => {
                            setSelectedDayKey(key)
                            if (dayEvents.length === 0) {
                              setAddModalDate(key)
                              setAddModalOpen(true)
                            }
                          }}
                          className={`min-h-[64px] sm:min-h-[104px] p-1.5 border-b border-r border-white/5 cursor-pointer transition-colors ${
                            isWeekend ? "bg-white/[0.015]" : ""
                          } ${!inMonth ? "opacity-40" : ""} ${
                            isSelected ? "ring-1 ring-inset ring-blue-500 bg-blue-500/10" : "hover:bg-white/[0.03]"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span
                              className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full ${
                                isToday ? "bg-blue-600 text-white" : "text-gray-300"
                              }`}
                            >
                              {day.getDate()}
                            </span>
                            {dayEvents.length > 0 && (
                              <span className="sm:hidden text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300">
                                {dayEvents.length}
                              </span>
                            )}
                          </div>

                          {/* Phone: colored dots */}
                          <div className="flex sm:hidden flex-wrap gap-1 mt-1">
                            {dayEvents.slice(0, 4).map((ev) => (
                              <span
                                key={ev.uid}
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: ev.calendarColor }}
                              />
                            ))}
                          </div>

                          {/* Desktop: up to 3 chips + "+N more" */}
                          <div className="hidden sm:block space-y-1">
                            {dayEvents.slice(0, 3).map((ev) => (
                              <button
                                key={ev.uid}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleSelectCalendarEvent(ev)
                                }}
                                className="w-full text-left px-1.5 py-0.5 rounded-md text-[10px] font-semibold truncate flex items-center gap-1 hover:brightness-125 cursor-pointer"
                                style={{
                                  backgroundColor: `${ev.calendarColor}25`,
                                  borderLeft: `2px solid ${ev.calendarColor}`,
                                  color: "#f1f5f9",
                                }}
                              >
                                {ev.isAppointment && <Stethoscope className="h-2.5 w-2.5 text-emerald-300 shrink-0" />}
                                {!ev.allDay && (
                                  <span className="opacity-75 shrink-0">
                                    {formatShortTime(ev.startRaw, false)}
                                  </span>
                                )}
                                <span className="truncate">{ev.title}</span>
                              </button>
                            ))}
                            {dayEvents.length > 3 && (
                              <div className="text-[10px] font-bold text-blue-400 px-1">
                                +{dayEvents.length - 3} more
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Selected Day Detail Panel (under Month view) */}
              {viewMode === "month" && (
                <div className="rounded-2xl bg-[#1a1a1a] border border-white/10 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">
                      {formatFriendlyDayHeading(selectedDayKey)}{" "}
                      <span className="text-xs font-semibold text-gray-400">
                        ({selectedDayEvents.length} {selectedDayEvents.length === 1 ? "item" : "items"})
                      </span>
                    </h3>
                    <HealthTooltip content="Create a new calendar event on this day.">
                      <button
                        type="button"
                        aria-label="Add event on this day"
                        onClick={() => {
                          setAddModalDate(selectedDayKey)
                          setAddModalOpen(true)
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Add on this day
                      </button>
                    </HealthTooltip>
                  </div>
                  <p
                    data-day-detail-tip="true"
                    className="text-[11px] text-slate-400 bg-white/[0.03] border border-white/10 rounded-lg px-2.5 py-1"
                  >
                    Tip: Health Hub items are deleted here or in Appointments. Google items may need Google Calendar.
                  </p>
                  {selectedDayEvents.length === 0 ? (
                    <p className="text-xs text-gray-500">No events</p>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedDayEvents.map((ev) => {
                        const range = formatFriendlyEventRange(ev.startRaw, ev.endRaw, ev.allDay)
                        const timePart = ev.allDay
                          ? "All day"
                          : range.label.includes(" - ")
                            ? range.label.split(" - ").slice(1).join(" - ")
                            : formatShortTime(ev.startRaw, false)
                        const isHealthAppt = Boolean(ev.isAppointment || ev.slhItem)
                        const sourceLabel = isHealthAppt ? "Health Appointment" : "Google Calendar"
                        return (
                          <button
                            key={ev.uid}
                            type="button"
                            onClick={() => handleSelectCalendarEvent(ev)}
                            className="w-full text-left p-2.5 rounded-xl bg-black/40 hover:bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                              <HealthTooltip
                                content={
                                  isHealthAppt
                                    ? "In Health Appointments: this is a Health Hub appointment. Edit or delete it on the Appointments page or here in the calendar."
                                    : "Purple dot: Google Calendar event. Delete it here only if Google access is allowed, otherwise delete it in Google Calendar."
                                }
                              >
                                <span
                                  aria-label={sourceLabel}
                                  className="shrink-0 inline-flex items-center"
                                >
                                  {isHealthAppt ? (
                                    <Stethoscope className="h-3.5 w-3.5 text-emerald-400" />
                                  ) : (
                                    <span
                                      className="h-2.5 w-2.5 rounded-full inline-block"
                                      style={{ backgroundColor: ev.calendarColor }}
                                    />
                                  )}
                                </span>
                              </HealthTooltip>
                              <span className="text-xs font-bold text-white truncate">{ev.title}</span>
                              <HealthTooltip
                                content={
                                  isHealthAppt
                                    ? "In Health Appointments: this is a Health Hub appointment. Edit or delete it on the Appointments page or here in the calendar."
                                    : "Purple dot: Google Calendar event. Delete it here only if Google access is allowed, otherwise delete it in Google Calendar."
                                }
                              >
                                <span
                                  data-event-source-label={sourceLabel}
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${
                                    isHealthAppt
                                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                      : "bg-purple-500/15 text-purple-200 border-purple-500/35"
                                  }`}
                                >
                                  {isHealthAppt ? "Health Appointment · In Health Appointments" : "Google Calendar"}
                                </span>
                              </HealthTooltip>
                              {ev.hasConflict && (
                                <HealthTooltip content="Two items overlap in time. This can be a duplicate or a reminder note. Review both.">
                                  <span
                                    aria-label="Conflict: two items overlap in time"
                                    className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[9px] font-black uppercase"
                                  >
                                    Conflict
                                  </span>
                                </HealthTooltip>
                              )}
                            </div>
                            <span className="text-[11px] text-gray-400 shrink-0">{timePart}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* WEEK VIEW (Stacked Sun on top through Sat on bottom for rich event details) */}
              {viewMode === "week" && (
                <div className="space-y-2.5">
                  {weekDays.map((day) => {
                    const key = toLocalDateKey(day)
                    const isToday = key === todayKey
                    const dayEvs = eventsByDate.get(key) || []
                    return (
                      <div
                        key={key}
                        className={`rounded-2xl bg-[#1a1a1a] border p-3.5 space-y-2.5 ${
                          isToday ? "border-blue-500/60 ring-1 ring-blue-500/20" : "border-white/10"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                          <div className="flex items-center gap-2.5">
                            <span className={`text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${isToday ? "bg-blue-600 text-white" : "bg-white/5 text-gray-300"}`}>
                              {day.toLocaleDateString(undefined, { weekday: "short" })}
                            </span>
                            <span className={`text-sm font-black ${isToday ? "text-blue-400" : "text-white"}`}>
                              {day.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                            </span>
                            {isToday && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                Today
                              </span>
                            )}
                            <span className="text-[11px] font-semibold text-gray-400">
                              ({dayEvs.length} {dayEvs.length === 1 ? "event" : "events"})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setAddModalDate(key)
                              setAddModalOpen(true)
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white text-[11px] font-semibold cursor-pointer"
                            title="Add event on this day"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add
                          </button>
                        </div>

                        {dayEvs.length === 0 ? (
                          <p className="text-xs text-gray-500 italic">No events scheduled</p>
                        ) : (
                          <div className="space-y-2">
                            {dayEvs.map((ev) => {
                              const range = formatFriendlyEventRange(ev.startRaw, ev.endRaw, ev.allDay)
                              const timePart = ev.allDay
                                ? "All day"
                                : range.label.includes(" - ")
                                  ? range.label.split(" - ").slice(1).join(" - ")
                                  : formatShortTime(ev.startRaw, false)
                              return (
                                <button
                                  key={ev.uid}
                                  type="button"
                                  onClick={() => handleSelectCalendarEvent(ev)}
                                  className="w-full text-left p-3 rounded-xl bg-black/40 hover:bg-white/[0.06] border border-white/10 space-y-1 transition-colors cursor-pointer"
                                  style={{ borderLeft: `4px solid ${ev.calendarColor}` }}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      {ev.isAppointment ? (
                                        <Stethoscope className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                      ) : (
                                        <span
                                          className="h-2.5 w-2.5 rounded-full shrink-0"
                                          style={{ backgroundColor: ev.calendarColor }}
                                        />
                                      )}
                                      <span className="text-sm font-bold text-white">{ev.title}</span>
                                      {ev.isAppointment && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold shrink-0">
                                          Health Appointment
                                        </span>
                                      )}
                                      {ev.hasConflict && (
                                        <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px] font-black uppercase shrink-0">
                                          Conflict
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-xs font-semibold text-blue-300 shrink-0">{timePart}</span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-400 pl-4">
                                    <span>{ev.calendarName}</span>
                                    {ev.location && <span>• {ev.location}</span>}
                                  </div>
                                  {ev.description && (
                                    <p className="text-xs text-gray-300/90 pl-4 line-clamp-2">{ev.description}</p>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* YEAR VIEW (12 mini-month grids; clicking a day stays in Year view and shows details below) */}
              {viewMode === "year" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {Array.from({ length: 12 }, (_, mIdx) => {
                      const y = cursorDate.getFullYear()
                      const mDays = getMonthGridDays(y, mIdx, settings.weekStartsOn)
                      const mLabel = new Date(y, mIdx, 1).toLocaleDateString(undefined, { month: "long" })
                      return (
                        <div
                          key={mIdx}
                          className="rounded-2xl bg-[#1a1a1a] border border-white/10 p-3 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-xs font-black uppercase tracking-wider text-white">
                              {mLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setCursorDate(new Date(y, mIdx, 1))
                                handleSetViewMode("month")
                              }}
                              className="text-[10px] font-semibold text-gray-500 hover:text-blue-400 cursor-pointer"
                              title={`Open ${mLabel} in Month view`}
                            >
                              Month →
                            </button>
                          </div>
                          <div className="grid grid-cols-7 gap-0.5 text-center">
                            {mDays.map((d) => {
                              const k = toLocalDateKey(d)
                              const inM = d.getMonth() === mIdx
                              const count = (eventsByDate.get(k) || []).length
                              const isSelected = inM && yearListScope === "day" && k === selectedDayKey
                              const dotOpacity = count >= 3 ? "bg-blue-400" : count === 2 ? "bg-blue-500/80" : "bg-blue-500/50"
                              return (
                                <button
                                  key={k}
                                  type="button"
                                  disabled={!inM}
                                  onClick={() => {
                                    if (!inM) return
                                    setSelectedDayKey(k)
                                    setYearListScope("day")
                                    setTimeout(() => {
                                      yearDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
                                    }, 50)
                                  }}
                                  className={`py-1 rounded-md flex flex-col items-center transition-colors ${
                                    !inM
                                      ? "opacity-20 cursor-default"
                                      : isSelected
                                        ? "bg-blue-600 text-white ring-1 ring-blue-300 cursor-pointer"
                                        : count > 0
                                          ? "hover:bg-blue-500/20 cursor-pointer"
                                          : "hover:bg-white/5 cursor-pointer"
                                  }`}
                                >
                                  <span
                                    className={`text-[10px] leading-none ${
                                      isSelected
                                        ? "text-white font-black"
                                        : k === todayKey
                                          ? "text-blue-400 font-black"
                                          : count > 0
                                            ? "text-white font-bold"
                                            : "text-gray-400"
                                    }`}
                                  >
                                    {d.getDate()}
                                  </span>
                                  <span
                                    className={`h-1 w-1 rounded-full mt-0.5 ${
                                      count > 0 ? (isSelected ? "bg-white" : dotOpacity) : "bg-transparent"
                                    }`}
                                  />
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Year Bottom Panel: Selected Day Details OR All Appointments/Events for the Year */}
                  <div
                    ref={yearDetailRef}
                    className="rounded-2xl bg-[#1a1a1a] border border-white/10 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          {yearListScope === "day"
                            ? formatFriendlyDayHeading(selectedDayKey)
                            : `All ${cursorDate.getFullYear()} Appointments & Events`}
                          <span className="text-xs font-semibold text-gray-400 ml-2">
                            ({(yearListScope === "day" ? selectedDayEvents : yearAllEvents).length}{" "}
                            {(yearListScope === "day" ? selectedDayEvents : yearAllEvents).length === 1 ? "item" : "items"})
                          </span>
                        </h3>
                        <p className="text-[11px] text-gray-400">
                          Click any day above to inspect its appointments without leaving Year view.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex rounded-lg bg-black/40 border border-white/10 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setYearListScope("day")}
                            className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                              yearListScope === "day" ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white"
                            }`}
                          >
                            Selected Day ({selectedDayEvents.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setYearListScope("all")}
                            className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                              yearListScope === "all" ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white"
                            }`}
                          >
                            All {cursorDate.getFullYear()} ({yearAllEvents.length})
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAddModalDate(selectedDayKey)
                            setAddModalOpen(true)
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-[11px] font-bold cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Add on {formatFriendlyDayHeading(selectedDayKey).split(",")[0]}
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const list = yearListScope === "day" ? selectedDayEvents : yearAllEvents
                      if (list.length === 0) {
                        return (
                          <p className="text-xs text-gray-500">
                            {yearListScope === "day"
                              ? "No appointments or events on this day."
                              : `No appointments or events found in ${cursorDate.getFullYear()}.`}
                          </p>
                        )
                      }
                      return (
                        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                          {list.map((ev) => {
                            const range = formatFriendlyEventRange(ev.startRaw, ev.endRaw, ev.allDay)
                            const timePart = ev.allDay
                              ? "All day"
                              : range.label.includes(" - ")
                                ? range.label.split(" - ").slice(1).join(" - ")
                                : formatShortTime(ev.startRaw, false)
                            return (
                              <button
                                key={ev.uid}
                                type="button"
                                onClick={() => handleSelectCalendarEvent(ev)}
                                className="w-full text-left p-2.5 rounded-xl bg-black/40 hover:bg-white/[0.06] border border-white/10 flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                                style={{ borderLeft: `3px solid ${ev.calendarColor}` }}
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {ev.isAppointment ? (
                                      <Stethoscope className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                    ) : (
                                      <span
                                        className="h-2.5 w-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: ev.calendarColor }}
                                      />
                                    )}
                                    <span className="text-xs font-bold text-white">{ev.title}</span>
                                    {ev.isAppointment && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9px] font-bold shrink-0">
                                        In Health Appointments
                                      </span>
                                    )}
                                    {ev.hasConflict && (
                                      <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[9px] font-black uppercase">
                                        Conflict
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-gray-400 pl-4 flex flex-wrap items-center gap-2">
                                    <span>{ev.calendarName}</span>
                                    {ev.location && <span>• {ev.location}</span>}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  {yearListScope === "all" && (
                                    <div className="text-[11px] font-bold text-blue-300">
                                      {formatFriendlyDayHeading(ev.dateKey)}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-gray-400">{timePart}</div>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      )
                    })()}
                  </div>
                </div>
              )}
            </div>

            {/* DESKTOP STICKY RIGHT-HAND UPCOMING PANEL (3 cols) */}
            <aside className="hidden lg:block lg:col-span-3 sticky top-4 rounded-2xl bg-[#1a1a1a] border border-white/10 p-4 space-y-3 max-h-[calc(100vh-3rem)] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-blue-400" />
                  Upcoming ({totalUpcomingCount})
                </h3>
                <span className="text-[10px] text-gray-500">{settings.upcomingDays}d</span>
              </div>
              {renderUpcomingList(false)}
            </aside>
          </div>
        )}
      </div>

      {/* Modals & Settings Drawer */}
      <EventActionSheet
        event={activeEvent}
        onClose={() => setActiveEvent(null)}
        slhAppointments={slhAppointments}
        savedDoctors={savedDoctors}
        savedFacilities={savedFacilities}
        calendars={calendars}
        selectedCalendarIds={selectedCalendarIds}
        onQuickAddAppointment={handleQuickAddAppointment}
        onLinkToAppointment={handleLinkToAppointment}
        onUnlinkAppointment={handleUnlinkAppointment}
        onOpenAppointment={handleOpenAppointment}
        onUpdateLinkedAppointment={handleUpdateLinkedAppointment}
        onUseGoogleTime={handleUseGoogleTime}
        onRecreateInGoogle={handleRecreateInGoogle}
        onDeleteSlhAppointment={handleDeleteSlhAppointment}
        onArchiveSlhAppointment={handleArchiveSlhAppointment}
        onDeleteGoogleEvent={handleDeleteGoogleEvent}
        isConnected={isConnected}
        isExpired={isExpired}
        allowLocalCalendar={settings.allowLocalCalendar !== false}
        onEditLocalEvent={(localEv) => {
          setEditingLocalEvent(localEv)
          setAddModalDestination("local")
          setAddModalDate(String(localEv.start_at || todayKey).slice(0, 10))
          setAddModalOpen(true)
        }}
        onDuplicateLocalEvent={handleDuplicateLocalEvent}
        onDeleteLocalEvent={handleDeleteLocalEvent}
        onCopyLocalToGoogle={handleCopyLocalToGoogle}
        onMoveGoogleToLocal={handleMoveGoogleToLocal}
        onOpenTarget={handleOpenTargetRoute}
        onUpdateTodo={handleUpdateTodoFromCalendar}
        onToggleTodoComplete={handleToggleTodoCompleteFromCalendar}
        onDeleteTodo={handleDeleteTodoFromCalendar}
      />

      <AddEventModal
        open={addModalOpen}
        initialDate={addModalDate}
        onClose={() => {
          setAddModalOpen(false)
          setEditingLocalEvent(null)
          setAddModalDestination(null)
        }}
        calendars={calendars}
        defaultCalendarId={settings.defaultNewEventCalendarId}
        defaultReminders={settings.defaultReminders}
        defaultMedical={activeSection === "health"}
        isConnected={isConnected}
        isExpired={isExpired}
        allowLocalCalendar={settings.allowLocalCalendar !== false}
        adminDefaultDestination={settings.defaultDestination || "auto"}
        initialDestination={addModalDestination}
        editingLocalEvent={editingLocalEvent}
        onConnectGoogle={canUseGoogleCalendar ? handleConnect : undefined}
        onCreateEvent={handleCreateEvent}
        onCreateLocalEvent={handleCreateLocalEvent}
        onUpdateLocalEvent={handleUpdateLocalEvent}
      />

      <CalendarPdfModal
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        viewTitle={periodTitle}
        defaultFrom={fetchRange.visFromKey}
        defaultTo={fetchRange.visToKey}
        events={filteredEvents}
      />

      <CalendarSettingsDrawer
        open={showSettingsDrawer}
        onClose={() => {
          setShowSettingsDrawer(false)
          setScrollToAdminGuide(false)
        }}
        isConnected={isConnected}
        isExpired={isExpired}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        calendars={calendars}
        googleEvents={googleEvents}
        selectedCalendarIds={selectedCalendarIds}
        onToggleCalendar={handleToggleCalendar}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        isAdmin={isAdmin}
        onOpenGuide={() => setGcalGuideOpen(true)}
        scrollToAdminGuide={scrollToAdminGuide}
      />

      <GoogleCalendarGuideModal
        open={gcalGuideOpen}
        onClose={() => setGcalGuideOpen(false)}
        onConnect={handleConnect}
        isConnected={isConnected}
        isExpired={isExpired}
        canUseGoogleCalendar={canUseGoogleCalendar}
        config={settings.googleGuideConfig}
        isAdmin={isAdmin}
        onEditGuideText={handleOpenAdminGuideSettings}
      />

      {connectConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Connect Google Calendar"
          className="fixed inset-0 z-[240] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setConnectConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-xs text-white shadow-2xl"
          >
            <h3 className="text-sm font-black">Connect Google Calendar</h3>
            <p className="text-slate-300 leading-relaxed">
              Secure Life Hub asks Google for permission to view your calendars and create or edit Health visit events.
            </p>
            <p className="text-slate-400 leading-relaxed">
              Events are never copied into our database, tokens stay private on the server, and you can disconnect anytime.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConnectConfirmOpen(false)}
                className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void startGoogleOAuth()}
                className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 font-black cursor-pointer"
              >
                Continue to Google
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  if (isInHealthContext) {
    return (
      <div className="h-screen w-full overflow-hidden">
        <HealthAppShell activeItemId="health-calendar" pageTitle="Health Calendar">
          {calendarContent}
        </HealthAppShell>
      </div>
    )
  }

  const calendarPages: ExternalAppPageItem[] = [
    { id: "month", label: "Month", groupId: "views", groupLabel: "Calendar Views", keywords: ["month", "calendar"], lockedVisible: true },
    { id: "week", label: "Week", groupId: "views", groupLabel: "Calendar Views", keywords: ["week"] },
    { id: "year", label: "Year", groupId: "views", groupLabel: "Calendar Views", keywords: ["year"] },
    { id: "upcoming", label: "Upcoming", groupId: "views", groupLabel: "Calendar Views", keywords: ["upcoming", "agenda", "list"] },
    { id: "filters", label: "Filters", groupId: "tools", groupLabel: "Options", keywords: ["filters", "categories", "google"] },
  ]

  return (
    <div className="h-screen w-full overflow-hidden">
      <ExternalAppShell
        appId="calendar"
        appTitle="Calendar"
        appIcon={<CalendarIcon className="h-4 w-4 text-cyan-400" />}
        homePageId="month"
        activePageId={viewMode}
        pages={calendarPages}
        onSelectPage={(id) => {
          if (id === "filters") {
            setShowSettingsDrawer(true)
          } else if (id === "month" || id === "week" || id === "year" || id === "upcoming") {
            handleSetViewMode(id)
          }
        }}
        onBack={handleBackClick}
        onOpenSettings={() => setShowSettingsDrawer(true)}
        previousPageLabel={backLabel}
      >
        {calendarContent}
      </ExternalAppShell>
    </div>
  )
}
