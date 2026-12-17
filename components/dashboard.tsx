"use client"

import { useState, useEffect, useMemo } from "react"
import {
  Plus, Folder, Shield, AlertTriangle, Clock, ChevronRight, Calendar as CalendarIcon, RefreshCw,
  Heart, Car, Briefcase, Box, Smartphone,
  CheckCircle2,
  Book,
  BookOpen,
  Globe,
  Plane, Target, Key, Activity, CreditCard, Image, Lock, HelpCircle,
  Settings2, Star, Trash2, ChevronDown, ChevronUp, Zap, DollarSign, Database,
  LayoutGrid, PieChart as WheelIcon, TrendingUp, Sparkles, Wallet, Battery, Sun
} from "lucide-react"
import { 
    Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, 
    ResponsiveContainer, Tooltip as RechartsTooltip, 
    AreaChart, Area, XAxis, YAxis 
} from 'recharts'
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { DashboardTileGrid } from "./dashboard/DashboardTileGrid"
import { DASH_HIDE_ALL_LS_KEY, useDashboardSettings } from "@/lib/dashboard-settings"
import { countActiveVaultRecords } from "@/lib/vault-count"
import { readRecentPageVisits, RECENT_VISITS_EVENT, type RecentPageVisit } from "@/lib/recent-visits"
import { useAuth } from "@/components/auth-provider"
import { getSharedCalendarCache, setSharedCalendarCache } from "@/lib/calendar-section-config"
import { CONTACTS_COUNT_CHANGED_EVENT, getActiveContactsCount } from "@/lib/contacts-service"
import {
  DASHBOARD_APPOINTMENTS_CHANGED_EVENT,
  fetchDashboardAppointmentsCached,
} from "@/lib/dashboard-appointments-api"
import { MED_DOSE_SYNCED_EVENT, mergeRemoteMedDoseRow } from "@/lib/med-dose-sync"
import { TODO_COUNT_CHANGED_EVENT, getOpenTodoCount } from "@/lib/todo-service"
import { DATABASE_COUNT_CHANGED_EVENT, getDatabaseRecordCount } from "@/hooks/use-secure-database"
import { getActiveLocalItem } from "@/lib/user-storage"
import { readDashboardAppSummary } from "@/lib/external-app-settings"
import type { GoogleCalendarEventItem } from "@/lib/google-calendar"
import AddPasswordModal from "./modals/add-password-modal"
import AddFolderModal from "./modals/add-folder-modal"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { 
  MOCKED_HEALTH, 
  MOCKED_PASSWORDS, 
  MOCKED_SUBSCRIPTIONS, 
  MOCKED_GOALS, 
  MOCKED_TASKS,
  MOCKED_BUDGET
} from "../lib/mock-data"

interface DashboardProps {
  records: any[]
  setRecords: (records: any[]) => void
  setActivePage: (page: string) => void
  theme: string
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  addFolder: (name: string, parentId?: string, extra?: any) => Promise<any>
  securitySettings?: Record<string, { isLocked: boolean }>
  onOpenHelp?: (targetId?: string) => void
  mockSettings?: Record<string, boolean>
}

const DEFAULT_AREAS = [
    { subject: 'Health', score: 7, icon: Battery, color: '#10b981' },
    { subject: 'Wealth', score: 5, icon: Wallet, color: '#f59e0b' },
    { subject: 'Growth', score: 8, icon: TrendingUp, color: '#3b82f6' },
    { subject: 'Spirit', score: 4, icon: Sun, color: '#8b5cf6' },
    { subject: 'Social', score: 6, icon: UsersIcon, color: '#ec4899' },
    { subject: 'Career', score: 9, icon: Briefcase, color: '#ef4444' },
]

function UsersIcon(props: any) {
  return <Globe {...props} /> // Fallback or use Lucide Users if available
}

export default function Dashboard({ 
    records, 
    setRecords, 
    setActivePage, 
    theme, 
    addItem, 
    updateItem, 
    addFolder, 
    securitySettings = {}, 
    onOpenHelp,
    mockSettings
}: DashboardProps) {
  const [addPasswordModalOpen, setAddPasswordModalOpen] = useState(false)
  const [addFolderModalOpen, setAddFolderModalOpen] = useState(false)
  const [enabledPulseIds, setEnabledPulseIds] = useState<string[]>(['security', 'assets', 'goals'])
  const [dbCount, setDbCount] = useState(0)
  const [journalCount, setJournalCount] = useState(0)
  const [contactsCount, setContactsCount] = useState(0)
  const [todoOpenCount, setTodoOpenCount] = useState(0)
  const [dashboardAppointments, setDashboardAppointments] = useState<any[]>([])
  const [viewMode, setViewMode] = useState<'grid' | 'wheel'>('grid')
  const [localScores, setLocalScores] = useState<Record<string, number>>({})
  const [configOpen, setConfigOpen] = useState(false)
  const router = useRouter()
  const { session, user } = useAuth()
  // Calendar cache: read ONLY from already-loaded shared cache (NO auto fetch on dashboard load)
  const [calendarCacheLoaded, setCalendarCacheLoaded] = useState(false)
  const [cachedCalEvents, setCachedCalEvents] = useState<GoogleCalendarEventItem[]>([])
  const [loadingCalUpcoming, setLoadingCalUpcoming] = useState(false)

  useEffect(() => {
    const cached = getSharedCalendarCache()
    if (cached && Array.isArray(cached.events)) {
      setCachedCalEvents(cached.events)
      setCalendarCacheLoaded(true)
      return
    }
    const token = session?.access_token
    if (!token || !user?.id) return
    let cancelled = false
    // ONE small cached fetch for Google Calendar events (today through +14 days) so Dashboard Coming up includes them
    ;(async () => {
      try {
        const now = new Date()
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14, 23, 59, 59)
        const params = new URLSearchParams({
          timeMin: start.toISOString(),
          timeMax: end.toISOString(),
        })
        const res = await fetch(`/api/google-calendar/events?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) return
        const data = await res.json().catch(() => null)
        if (!cancelled && Array.isArray(data?.events)) {
          setCachedCalEvents(data.events)
          setCalendarCacheLoaded(true)
          setSharedCalendarCache(data.events)
        }
      } catch {
        // ignore if Google Calendar is not connected
      }
    })()
    return () => {
      cancelled = true
    }
  }, [session?.access_token, user?.id])

  // Contacts count: lightweight count-only HEAD query (cached per session, refreshed on Contacts mutations)
  useEffect(() => {
    const uid = user?.id
    if (!uid) {
      setContactsCount(0)
      return
    }
    let cancelled = false
    const refreshCount = (force = false) => {
      getActiveContactsCount(uid, force)
        .then((n) => {
          if (!cancelled) setContactsCount(n)
        })
        .catch(() => {})
    }
    refreshCount(false)
    const onChanged = () => refreshCount(true)
    window.addEventListener(CONTACTS_COUNT_CHANGED_EVENT, onChanged)
    return () => {
      cancelled = true
      window.removeEventListener(CONTACTS_COUNT_CHANGED_EVENT, onChanged)
    }
  }, [user?.id])

  // Health appointments: ONE small cached query (0 queries if Health store already loaded; refreshed on manual refresh)
  useEffect(() => {
    const uid = user?.id
    if (!uid) {
      setDashboardAppointments([])
      return
    }
    let cancelled = false
    const loadAppts = (force = false) => {
      fetchDashboardAppointmentsCached(uid, force)
        .then((rows) => {
          if (!cancelled) setDashboardAppointments(rows)
        })
        .catch(() => {})
    }
    loadAppts(false)
    const onRefresh = () => loadAppts(true)
    window.addEventListener(DASHBOARD_APPOINTMENTS_CHANGED_EVENT, onRefresh)
    window.addEventListener("vault-refresh", onRefresh)
    return () => {
      cancelled = true
      window.removeEventListener(DASHBOARD_APPOINTMENTS_CHANGED_EVENT, onRefresh)
      window.removeEventListener("vault-refresh", onRefresh)
    }
  }, [user?.id])

  // Keep Dashboard "meds due" count immediately in sync when a dose is logged or synced from another device
  useEffect(() => {
    const onDoseSynced = (e: Event) => {
      const updated = (e as CustomEvent)?.detail?.records
      if (!Array.isArray(updated) || updated.length === 0) return
      const byId = new Map<string, any>()
      for (const r of updated) {
        if (r?.id) byId.set(String(r.id), r)
      }
      if (byId.size === 0) return
      let changed = false
      const next = records.map((rec: any) => {
        const incoming = byId.get(String(rec?.id))
        if (!incoming) return rec
        const res = mergeRemoteMedDoseRow(rec, incoming)
        if (!res.shouldApply) return rec
        changed = true
        return res.merged
      })
      if (changed) setRecords(next)
    }
    window.addEventListener(MED_DOSE_SYNCED_EVENT, onDoseSynced)
    return () => window.removeEventListener(MED_DOSE_SYNCED_EVENT, onDoseSynced)
  }, [records, setRecords])

  // Database user-record count: count-only HEAD query on database_records (zero row egress, cached per session)
  useEffect(() => {
    const uid = user?.id
    if (!uid) {
      setDbCount(0)
      return
    }
    let cancelled = false
    const refreshDbCount = (force = false) => {
      getDatabaseRecordCount(uid, force)
        .then((n) => {
          if (!cancelled) setDbCount(n)
        })
        .catch(() => {})
    }
    refreshDbCount(false)
    const onChanged = () => refreshDbCount(true)
    window.addEventListener(DATABASE_COUNT_CHANGED_EVENT, onChanged)
    return () => {
      cancelled = true
      window.removeEventListener(DATABASE_COUNT_CHANGED_EVENT, onChanged)
    }
  }, [user?.id])

  // ToDo open-task count: count-only HEAD query (cached per session, refreshed on ToDo mutations)
  useEffect(() => {
    const uid = user?.id
    if (!uid) {
      setTodoOpenCount(0)
      return
    }
    let cancelled = false
    const refreshTodoCount = (force = false) => {
      getOpenTodoCount(uid, force)
        .then((n) => {
          if (!cancelled) setTodoOpenCount(n)
        })
        .catch(() => {})
    }
    refreshTodoCount(false)
    const onChanged = () => refreshTodoCount(true)
    window.addEventListener(TODO_COUNT_CHANGED_EVENT, onChanged)
    return () => {
      cancelled = true
      window.removeEventListener(TODO_COUNT_CHANGED_EVENT, onChanged)
    }
  }, [user?.id])

  const next7DaysEvents = useMemo(() => {
    if (!calendarCacheLoaded) return []
    const now = Date.now()
    const in7Days = now + 7 * 24 * 60 * 60 * 1000
    return cachedCalEvents
      .filter((ev) => {
        const raw = ev.start?.dateTime || ev.start?.date
        if (!raw) return false
        const ts = new Date(raw).getTime()
        return !isNaN(ts) && ts >= now - 60 * 60 * 1000 && ts <= in7Days
      })
      .slice(0, 3)
  }, [calendarCacheLoaded, cachedCalEvents])

  const handleLoadUpcomingCalendar = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const token = session?.access_token
    if (!token) {
      router.push("/calendar")
      return
    }
    setLoadingCalUpcoming(true)
    try {
      const calRes = await fetch("/api/google-calendar/calendars", {
        headers: { Authorization: `Bearer ${token}` },
      })
      const calData = await calRes.json().catch(() => ({}))
      if (!calRes.ok || calData.expired) {
        router.push("/calendar")
        return
      }
      const calList = calData.calendars || []
      const primary = calList.find((c: any) => c.primary) || calList[0]
      if (!primary) {
        setCalendarCacheLoaded(true)
        setCachedCalEvents([])
        return
      }
      const evRes = await fetch(`/api/google-calendar/events?calendarIds=${encodeURIComponent(primary.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const evData = await evRes.json().catch(() => ({}))
      const evList: GoogleCalendarEventItem[] = evData.events || []
      setSharedCalendarCache({ events: evList, calendars: calList, cachedAt: evData.cachedAt || Date.now() })
      setCachedCalEvents(evList)
      setCalendarCacheLoaded(true)
    } catch {
      toast.error("Could not load upcoming calendar events")
    } finally {
      setLoadingCalUpcoming(false)
    }
  }

  const isDark = theme !== "light"

  useEffect(() => {
    const saved = localStorage.getItem('dashboard_pulses')
    if (saved) {
      try { enEnabledPulseIds(JSON.parse(saved)) } catch (e) {}
    }
    // App Dev Journal project count: read user-scoped projects first, fallback to cached summary
    let jCount = 0
    const savedProjects = getActiveLocalItem('projects')
    if (savedProjects) {
      try {
        const parsed = JSON.parse(savedProjects)
        if (Array.isArray(parsed)) jCount = parsed.length
      } catch (e) {}
    }
    if (jCount === 0) {
      const summary = readDashboardAppSummary('app-dev-journal')
      if (summary && typeof summary.count === 'number') jCount = summary.count
    }
    setJournalCount(jCount)
  }, [user?.id])

  function enEnabledPulseIds(val: string[]) { setEnabledPulseIds(val) }

  const togglePulse = (id: string) => {
    const newIds = enabledPulseIds.includes(id)
      ? enabledPulseIds.filter(pid => pid !== id)
      : [...enabledPulseIds, id]
    setEnabledPulseIds(newIds)
    localStorage.setItem('dashboard_pulses', JSON.stringify(newIds))
  }
  // -- Base Records (Merged with Mocks) --
  const baseRecords = useMemo(() => {
    let combined = [...records];
    
    // Extract real records by type for checking
    const realPasswords = records.filter(r => r.type === 'password' || r.type === 'login' || r.category === 'Logins')
    const realHealth = records.filter(r => r.type === 'health-record' || r.category === 'Health Records' || r.category === 'Vitals' || r.type === 'medication' || r.category === 'Medications')
    const realSubs = records.filter(r => r.category === "Subscriptions" || r.type === "subscription")
    const realGoals = records.filter(r => r.item_metadata?.is_goal || r.category === "Goals")
    const realTasks = records.filter(r => r.type === "architect-task")
    const realBudget = records.filter(r => r.category === "Budget" || r.item_metadata?.is_budget)

    // Only add mock data if there are ZERO real records of that type, even if mock settings are enabled.
    // This follows the priority rule set for individual pages.
    if (mockSettings?.['type-health-records'] && realHealth.length === 0) combined = [...combined, ...MOCKED_HEALTH];
    if (mockSettings?.['passwords'] && realPasswords.length === 0) combined = [...combined, ...MOCKED_PASSWORDS];
    if (mockSettings?.['type-subscriptions'] && realSubs.length === 0) combined = [...combined, ...MOCKED_SUBSCRIPTIONS];
    if (mockSettings?.['type-goals'] && realGoals.length === 0) combined = [...combined, ...MOCKED_GOALS];
    if (mockSettings?.['type-tasks'] && realTasks.length === 0) combined = [...combined, ...MOCKED_TASKS];
    if (mockSettings?.['type-budget'] && realBudget.length === 0) combined = [...combined, ...MOCKED_BUDGET];
    
    return combined;
  }, [records, mockSettings]);

  // -- Stats Calculation --
  const folders = baseRecords.filter((r: any) => r.type === "folder")
  const healthCount = baseRecords.filter((r: any) => r.category === "Health Records" || r.category === "Medications" || r.item_metadata?.is_vital).length
  const vehicleCount = baseRecords.filter((r: any) => r.category === "Vehicles").length
  const bizCount = baseRecords.filter((r: any) => r.category === "Business").length
  const assetCount = baseRecords.filter((r: any) => r.category === "Assets" || r.type === "asset").length
  const digitalCount = baseRecords.filter((r: any) => r.category === "Digital Life" || r.category === "Social Life").length
  const diaryCount = baseRecords.filter((r: any) => r.category === "My Diary").length
  const knowledgeCount = baseRecords.filter((r: any) => r.category === "Knowledge Vault").length
  const travelCount = baseRecords.filter((r: any) => r.category === "Travel").length
  const goalsCount = baseRecords.filter((r: any) => r.category === "Goals" || r.type === "goal" || r.item_metadata?.is_goal).length
  const vaultCount = countActiveVaultRecords(baseRecords)

  const totalAssetValue = baseRecords
    .filter((r: any) => (r.category === "Assets" || r.type === "asset") && r.item_metadata?.value)
    .reduce((sum: number, r: any) => sum + (parseFloat(r.item_metadata.value) || 0), 0)

  const weakPasswords = baseRecords.filter((r: any) => r.type === "password" && r.strength === "weak").length
  const securityScore = Math.max(0, 100 - (weakPasswords * 5))
  const subCount = baseRecords.filter((r: any) => r.category === "Subscriptions" || r.type === "subscription").length
  const mediaCount = baseRecords.filter((r: any) => r.category === "Secure Media" || r.type === "media").length
  const passCount = countActiveVaultRecords(baseRecords)
  const favoriteCount = baseRecords.filter((r: any) => r.is_favorite).length

  // Subscriptions Financials
  const monthlyBurn = baseRecords
    .filter(r => r.category === "Subscriptions" || r.type === "subscription")
    .reduce((acc, s) => acc + (parseFloat(s.item_metadata?.cost) || 0), 0)

  // Net Profit
  const budgetItems = baseRecords.filter((r: any) => r.category === "Budget" || r.item_metadata?.is_budget)
  const totalIncome = budgetItems.filter((r: any) => r.item_metadata?.entry_type === 'income').reduce((s, r) => s + (parseFloat(r.item_metadata.amount) || 0), 0)
  const totalExpenses = budgetItems.filter((r: any) => r.item_metadata?.entry_type === 'expense').reduce((s, r) => s + (parseFloat(r.item_metadata.amount) || 0), 0)
  const netProfit = totalIncome - totalExpenses

  // Health Stats
  const healthLogs = baseRecords.filter(r => r.type === "energy-mood-log" || r.type === "health-checkin")
  const avgEnergy = healthLogs.length > 0 ? healthLogs.reduce((acc, l) => acc + (l.item_metadata.energy || 0), 0) / healthLogs.length : 0

  // Pulse Definitions
  const ALL_PULSES = [
    { id: 'security', label: 'Security', icon: Shield, color: 'text-yellow-500', value: securityScore, valueText: `${securityScore}% Safe` },
    { id: 'budget', label: 'Financials', icon: DollarSign, color: 'text-blue-500', valueText: `$${netProfit.toLocaleString()} Net` },
    { id: 'assets', label: 'Net Worth', icon: Activity, color: 'text-emerald-500', valueText: `$${totalAssetValue.toLocaleString()}` },
    { id: 'goals', label: 'Active Goals', icon: Target, color: 'text-violet-500', valueText: `${goalsCount} Targets` },
    { id: 'health', label: 'Health Vitals', icon: Heart, color: 'text-red-500', valueText: `${healthCount} Records` },
    { id: 'subscriptions', label: 'Monthly Sub', icon: CreditCard, color: 'text-green-500', valueText: `${subCount} Services` },
    { id: 'media', label: 'Media Vault', icon: Image, color: 'text-teal-500', valueText: `${mediaCount} Items` },
    { id: 'vehicles', label: 'Vehicles', icon: Car, color: 'text-blue-500', valueText: `${vehicleCount} Profiles` },
    { id: 'business', label: 'Business', icon: Briefcase, color: 'text-orange-500', valueText: `${bizCount} Projects` },
    { id: 'knowledge', label: 'Knowledge', icon: Book, color: 'text-yellow-500', valueText: `${knowledgeCount} Guides` },
    { id: 'travel', label: 'Travel Hub', icon: Plane, color: 'text-indigo-500', valueText: `${travelCount} Plans` },
    { id: 'vault', label: 'Vault Items', icon: Lock, color: 'text-purple-500', valueText: `${passCount} Credentials` },
    { id: 'favorites', label: 'Favorites', icon: Star, color: 'text-amber-500', valueText: `${favoriteCount} Starred` },
    { id: 'diary', label: 'Daily Diary', icon: Book, color: 'text-rose-500', valueText: `${diaryCount} Entries` },
  ]
  const activePulses = ALL_PULSES.filter(p => enabledPulseIds.includes(p.id))

  // Recents Log (collapsed by default, state remembered per device, Clear resets view cutoff only)
  const { user: dashUser } = useAuth()
  const { settings: dashSettings } = useDashboardSettings(dashUser?.id)
  const [clearedAt, setClearedAt] = useState<number>(0)
  const [recentsOpen, setRecentsOpen] = useState<boolean>(false)
  const [recentsLimit, setRecentsLimit] = useState<number>(10)
  const [confirmClearRecents, setConfirmClearRecents] = useState<boolean>(false)
  useEffect(() => {
    if (!confirmClearRecents) return
    const t = setTimeout(() => setConfirmClearRecents(false), 3500)
    return () => clearTimeout(t)
  }, [confirmClearRecents])
  useEffect(() => {
    const saved = localStorage.getItem('dashboard_activity_cleared_at')
    if (saved) setClearedAt(parseInt(saved))
    setRecentsOpen(localStorage.getItem('slh_dash_recents_open_v1') === 'true')
  }, [])

  const isSensitiveRecord = (item: any) => {
    const t = String(item?.type || "").toLowerCase()
    const c = String(item?.category || "").toLowerCase()
    return (
      t === "password" ||
      t === "financial-card" ||
      t === "social-security" ||
      c === "passwords" ||
      c === "social security"
    )
  }

  const routeForRecord = (item: any): string => {
    const t = String(item?.type || "").toLowerCase()
    const c = String(item?.category || "").toLowerCase()
    if (t === "health-record" || c === "health records" || c === "medications") return "type-health-records"
    if (t === "social-security") return "type-social-security"
    if (t === "financial-card") return "financial-cards"
    if (t === "password") return "passwords"
    if (t === "architect-task") return "type-tasks"
    if (c === "vehicles" || t === "vehicle") return "type-vehicles"
    if (c === "subscriptions" || t === "subscription") return "type-subscriptions"
    if (c === "diary" || t === "diary") return "type-diary"
    if (c === "goals" || t === "goal") return "type-goals"
    if (c === "travel" || t === "travel") return "type-travel"
    if (c === "business" || t === "business") return "type-business"
    return "passwords"
  }

  const [recentVisits, setRecentVisits] = useState<RecentPageVisit[]>([])

  useEffect(() => {
    const syncVisits = () => {
      setRecentVisits(readRecentPageVisits(10, clearedAt))
    }
    syncVisits()
    window.addEventListener(RECENT_VISITS_EVENT, syncVisits)
    window.addEventListener("storage", syncVisits)
    return () => {
      window.removeEventListener(RECENT_VISITS_EVENT, syncVisits)
      window.removeEventListener("storage", syncVisits)
    }
  }, [clearedAt])

  const recentItems = useMemo(() => {
    // Prefer real page-visit instances (last 10 across ALL pages); fall back to Vault records if none logged yet
    if (recentVisits.length > 0) {
      return recentVisits.slice(0, 10)
    }
    return [...records]
      .filter((item: any) => {
        const ts = new Date(item.updatedAt || item.updated_at || item.created_at || 0).getTime()
        if (ts <= clearedAt) return false
        if (!dashSettings.includeSensitiveInRecents && isSensitiveRecord(item)) return false
        return true
      })
      .sort(
        (a: any, b: any) =>
          new Date(b.updatedAt || b.updated_at || b.created_at || 0).getTime() -
          new Date(a.updatedAt || a.updated_at || a.created_at || 0).getTime()
      )
      .slice(0, 10)
  }, [recentVisits, records, clearedAt, dashSettings.includeSensitiveInRecents])

  // -- Unified Life Wheel Calculation --
  const lifeWheelData = useMemo(() => {
    return DEFAULT_AREAS.map(area => {
        let score = localScores[area.subject] || area.score
        if (area.subject === 'Health') score = Math.max(score, avgEnergy || 0)
        if (area.subject === 'Wealth') score = Math.max(score, Math.min(10, totalAssetValue / 10000))
        if (area.subject === 'Growth') score = Math.max(score, Math.min(10, goalsCount))
        return { ...area, A: score, fullMark: 10 }
    })
  }, [avgEnergy, totalAssetValue, goalsCount, localScores])

  const averageLifeScore = Math.round(lifeWheelData.reduce((acc, curr) => acc + curr.A, 0) / lifeWheelData.length * 10);

  // Styles
  const glassPanel = isDark
    ? "bg-[#1a1a1a]/60 backdrop-blur-3xl border border-white/5 shadow-2xl"
    : "bg-white/60 backdrop-blur-xl border border-gray-200 shadow-xl"

  return (
    <div className="space-y-4 animate-in fade-in duration-300 pb-20">
      <DashboardTileGrid
        records={records}
        securitySettings={securitySettings}
        onOpenTile={(tileId) => {
          if (tileId === "calendar") {
            router.push("/calendar")
          } else if (tileId.startsWith("ss:")) {
            const sstab = tileId.slice(3)
            router.push(`/?page=type-social-security&sstab=${encodeURIComponent(sstab)}`, { scroll: false })
            setActivePage("type-social-security")
          } else {
            setActivePage(tileId)
          }
        }}
        onOpenHelp={onOpenHelp}
        calendarNext7={next7DaysEvents}
        calendarEvents={cachedCalEvents}
        calendarCacheLoaded={calendarCacheLoaded}
        dbCount={dbCount}
        journalCount={journalCount}
        contactsCount={contactsCount}
        todoOpenCount={todoOpenCount}
        dashboardAppointments={dashboardAppointments}
        recentsOpen={recentsOpen}
        onSetRecentsOpen={(open) => {
          setRecentsOpen(open)
          try {
            localStorage.setItem("slh_dash_recents_open_v1", String(open))
          } catch {}
        }}
      />

      {/* Recents Log (collapsible, collapsed by default, 2-tap Clear confirm) */}
      <div className="w-full">
            {/* Collapsible Recents Log (collapsed by default) */}
            <div className={`p-5 rounded-3xl ${glassPanel}`}>
              <div className="flex justify-between items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRecentsOpen((prev) => {
                      const next = !prev
                      try { localStorage.setItem('slh_dash_recents_open_v1', String(next)) } catch {}
                      return next
                    })
                  }}
                  className="flex items-center gap-2 text-left cursor-pointer"
                >
                  {recentsOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                  <Clock className="h-4 w-4 text-amber-500" />
                  <h2 className="text-sm font-black uppercase tracking-wider">Recents Log</h2>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-slate-300 font-bold">{recentItems.length}</span>
                </button>
                {recentItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirmClearRecents) {
                        setConfirmClearRecents(true)
                        return
                      }
                      const now = Date.now()
                      setClearedAt(now)
                      setConfirmClearRecents(false)
                      localStorage.setItem('dashboard_activity_cleared_at', String(now))
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      confirmClearRecents
                        ? "bg-red-500/25 border border-red-500/50 text-red-200 animate-pulse"
                        : "text-amber-400 hover:text-white"
                    }`}
                    title={confirmClearRecents ? "Tap again to confirm clearing Recents view" : "Tap twice to clear Recents view (never deletes any record)"}
                  >
                    {confirmClearRecents ? "Tap again to clear" : "Clear"}
                  </button>
                )}
              </div>
              {recentsOpen && (
                <div className="mt-3 space-y-2">
                  {(() => {
                    const hideDetails = typeof window !== "undefined" && localStorage.getItem(DASH_HIDE_ALL_LS_KEY) === "true"
                    const shown = recentItems.slice(0, 10)
                    if (shown.length === 0) {
                      return <div className="text-center py-4 opacity-40 text-xs">No recent activity</div>
                    }
                    const todayStr = new Date().toDateString()
                    const yestStr = new Date(Date.now() - 86400000).toDateString()
                    const buckets: Array<{ label: string; items: any[] }> = [
                      { label: "Today", items: [] },
                      { label: "Yesterday", items: [] },
                      { label: "Earlier", items: [] },
                    ]
                    shown.forEach((it: any) => {
                      const ds = new Date(it.visitedAt || it.updatedAt || it.updated_at || it.created_at || 0).toDateString()
                      if (ds === todayStr) buckets[0].items.push(it)
                      else if (ds === yestStr) buckets[1].items.push(it)
                      else buckets[2].items.push(it)
                    })
                    return (
                      <>
                        {buckets.filter((b) => b.items.length > 0).map((b) => (
                          <div key={b.label} className="space-y-1">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-1">{b.label}</div>
                            {b.items.map((item: any) => {
                              const isVisit = typeof item.visitedAt === "number"
                              const ts = new Date(item.visitedAt || item.updatedAt || item.updated_at || item.created_at || 0)
                              const timeStr = isNaN(ts.getTime())
                                ? ""
                                : isVisit
                                  ? ts.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
                                  : ts.toLocaleDateString()
                              const appChip = isVisit ? "Page" : (item.category || item.type || "Item")
                              const titleText = isVisit ? item.label : (item.title || "Untitled record")
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    if (isVisit && item.url) {
                                      router.push(item.url)
                                    } else {
                                      setActivePage(routeForRecord(item))
                                    }
                                  }}
                                  className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-left transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-bold shrink-0">
                                      {appChip}
                                    </span>
                                    {(!hideDetails || isVisit) && (
                                      <span className="text-xs font-medium text-white truncate">
                                        {titleText}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                                    {timeStr}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        ))}
                      </>
                    )
                  })()}
                </div>
              )}
            </div>
      </div>

      <Modals addPasswordOpen={addPasswordModalOpen} setAddPasswordOpen={setAddPasswordModalOpen} addFolderOpen={addFolderModalOpen} setAddFolderOpen={setAddFolderModalOpen} folders={folders} theme={theme} addItem={addItem} addFolder={addFolder} />
    </div>
  )
}

function ModuleCard({ title, count, countLabel, description, icon, color, onClick, isLocked, onHelp, extraContent }: any) {
    const colors: any = {
        purple: "border-purple-500/30 hover:border-purple-500 text-purple-400 shadow-purple-900/10",
        red: "border-red-500/30 hover:border-red-500 text-red-500 shadow-red-900/10",
        emerald: "border-emerald-500/30 hover:border-emerald-500 text-emerald-400 shadow-emerald-900/10",
        amber: "border-amber-500/30 hover:border-amber-500 text-amber-500 shadow-amber-900/10",
        blue: "border-blue-500/30 hover:border-blue-500 text-blue-400 shadow-blue-900/10",
        orange: "border-orange-500/30 hover:border-orange-500 text-orange-400 shadow-orange-900/10",
        pink: "border-pink-500/30 hover:border-pink-500 text-pink-400 shadow-pink-900/10",
        indigo: "border-indigo-500/30 hover:border-indigo-500 text-indigo-400 shadow-indigo-900/10",
        rose: "border-rose-500/30 hover:border-rose-500 text-rose-500 shadow-rose-900/10",
        teal: "border-teal-500/30 hover:border-teal-500 text-teal-400 shadow-teal-900/10",
        cyan: "border-cyan-500/30 hover:border-cyan-500 text-cyan-400 shadow-cyan-900/10",
        violet: "border-violet-500/30 hover:border-violet-500 text-violet-400 shadow-violet-900/10",
    }
    const colorStyle = colors[color] || colors.blue

    return (
        <div 
            onClick={onClick}
            className={`cursor-pointer text-left p-8 rounded-[3rem] border bg-white/5 backdrop-blur-3xl transition-all hover:scale-[1.02] active:scale-[0.98] group relative flex flex-col justify-between h-full select-none ${colorStyle}`}
        >
            <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:scale-110 transition-transform pointer-events-none">
                {icon && <div className={color === 'pink' ? 'text-pink-500' : ''}>{Object.cloneElement(icon, { className: "h-20 w-20" })}</div>}
            </div>
            
            <div className="relative z-10 w-full mb-8">
                <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                        <div className="p-3 rounded-2xl bg-white/5">
                          {icon && Object.cloneElement(icon, { className: "h-5 w-5" })}
                        </div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xl font-black italic tracking-tighter text-white uppercase">{title}</h4>
                          <button 
                            type="button" 
                            onClick={(e) => { e.stopPropagation(); onHelp?.(); }}
                            className="p-1 rounded-full hover:bg-white/10 text-gray-500 hover:text-blue-400 transition-all focus:outline-none"
                            title={`Explain ${title}`}
                          >
                            <HelpCircle className="h-4 w-4" />
                          </button>
                        </div>
                    </div>
                    {isLocked && <Shield className="h-4 w-4 text-white opacity-40" />}
                </div>
                <div className="mb-4">
                  <span className="bg-white/5 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-tighter text-gray-400 border border-white/5">{countLabel || `${count} Items`}</span>
                </div>
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest leading-relaxed">{description}</p>
                {extraContent}
            </div>
            
            <div className="flex items-end justify-between relative z-10">
                <p className="text-5xl font-black italic tracking-tighter text-white">{count}</p>
                <div className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/5 border border-white/5 group-hover:bg-white/10 transition-all">
                    <span className="text-[9px] font-black uppercase tracking-widest text-gray-500 group-hover:text-white">Open Hub</span>
                    <ChevronRight className="h-3 w-3 text-gray-700 group-hover:text-white transition-colors" />
                </div>
            </div>
        </div>
    )
}

function Modals({ addPasswordOpen, setAddPasswordOpen, addFolderOpen, setAddFolderOpen, folders, theme, addItem, addFolder }: any) {
    return (
        <>
            {addPasswordOpen && <AddPasswordModal onClose={() => setAddPasswordOpen(false)} onAdd={(item: any) => { addItem({ ...item, type: "password", category: "Logins" }); setAddPasswordOpen(false); }} folders={folders} theme={theme} />}
            {addFolderOpen && <AddFolderModal onClose={() => setAddFolderOpen(false)} onAdd={async (folder: any) => { await addFolder(folder.name, undefined, folder.parentFolder); setAddFolderOpen(false); }} folders={folders} theme={theme} />}
        </>
    )
}

const Object: any = {
    cloneElement: (el: any, props: any) => { 
        if (!el) return null
        const Icon = el.type
        return <Icon {...el.props} {...props} />
    }
}
