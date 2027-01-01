"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ModuleIcon } from "@/components/module-icon"
import { getOpenTarget } from "@/lib/calendar-item-routing"
import { normalizeFavoriteId, resolveFavoriteItem } from "@/lib/favoritable-pages"
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Book,
  BookOpen,
  Box,
  Briefcase,
  Calendar as CalendarIcon,
  Car,
  CheckCircle2,
  Home,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  CreditCard,
  Database,
  Dumbbell,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Film,
  FlaskConical,
  Globe,
  Heart,
  HelpCircle,
  Hospital,
  Image,
  Key,
  Lock,
  Mail,
  Palette,
  PieChart,
  Pill,
  Plane,
  Settings,
  Share2,
  Shield,
  Smartphone,
  Sparkles,
  Star,
  Stethoscope,
  StickyNote,
  Target,
  Trash,
  Users,
  Wand2,
  Wrench,
  X,
  Zap,
} from "lucide-react"
import { HEALTH_LABELS } from "@/lib/health-labels"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { useAuth } from "@/components/auth-provider"
import {
  DASH_HIDE_ALL_LS_KEY,
  DASH_SECTIONS_LS_KEY,
  DASHBOARD_TILE_LABELS,
  MERGED_CHILDREN_BY_PARENT,
  isMergedDashboardApp,
  useDashboardSettings,
  type DashboardTileId,
  type VisibleDashboardTileId,
} from "@/lib/dashboard-settings"
import { getControlledAppIdForPage } from "@/lib/app-access-control"
import { getHomeMaintenanceDueItems, readCachedHomeAutomationItems } from "@/lib/home-automation"
import { getModuleDescription } from "@/lib/module-descriptions"
import {
  COMING_UP_SETTINGS_EVENT,
  filterComingUpWithAutoExpand,
  getDefaultComingUpSettings,
  loadComingUpSettings,
  saveComingUpSettings,
  type ComingUpSettings,
} from "@/lib/coming-up-settings"
import { ComingUpSettingsModal } from "./ComingUpSettingsModal"
import { InsightsSection } from "./InsightsSection"
import { AdminUsersPanel } from "./AdminUsersPanel"
import dynamic from "next/dynamic"
import { UserNotesBanner } from "./UserNotesBanner"

const GuidedTourOverlay = dynamic(
  () => import("./GuidedTourOverlay").then((m) => m.GuidedTourOverlay),
  { ssr: false }
)

class GuidedTourErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  componentDidCatch() {}
  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}
import { initUserActivityTracking, isAdminPanelEmail, recordAppOpen } from "@/lib/admin-activity-tracker"
import { useUserAppAccess } from "@/lib/user-app-access"
import { computeDashboardTodayStrip, computeTileQuickView } from "@/lib/dashboard-quick-views"
import { subscribeHealthStore } from "@/lib/health-store"
import { DashboardSettingsPanel } from "./DashboardSettingsPanel"
import { AdminEgressBar } from "./AdminEgressBar"
import { ShowcaseAdminSettingsModal } from "@/components/showcase/ShowcaseAdminSettingsPanel"

const TILE_VISUALS: Record<
  DashboardTileId,
  { icon: React.ReactNode; accent: string; badgeBg: string; helpId: string }
> = {
  calendar: { icon: <CalendarIcon className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "calendar" },
  "type-health-records": { icon: <Heart className="h-5 w-5" />, accent: "text-rose-400", badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30", helpId: "health" },
  "type-social-security": { icon: <Shield className="h-5 w-5" />, accent: "text-blue-400", badgeBg: "bg-blue-500/15 text-blue-300 border-blue-500/30", helpId: "social-security-app" },
  "secure-database": { icon: <Database className="h-5 w-5" />, accent: "text-indigo-400", badgeBg: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", helpId: "secure-database" },
  "type-app-dev-journal": { icon: <BookOpen className="h-5 w-5" />, accent: "text-violet-400", badgeBg: "bg-violet-500/15 text-violet-300 border-violet-500/30", helpId: "app-dev-journal" },
  "type-ag-tracker": { icon: <Activity className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "app-dev-journal" },
  "type-gdft": { icon: <Dumbbell className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "gdft" },
  passwords: { icon: <Key className="h-5 w-5" />, accent: "text-purple-400", badgeBg: "bg-purple-500/15 text-purple-300 border-purple-500/30", helpId: "passwords" },
  "financial-cards": { icon: <CreditCard className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "finance" },
  "type-subscriptions": { icon: <Zap className="h-5 w-5" />, accent: "text-amber-400", badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30", helpId: "subscriptions" },
  "type-vehicles": { icon: <Car className="h-5 w-5" />, accent: "text-sky-400", badgeBg: "bg-sky-500/15 text-sky-300 border-sky-500/30", helpId: "auto" },
  "type-business": { icon: <Briefcase className="h-5 w-5" />, accent: "text-orange-400", badgeBg: "bg-orange-500/15 text-orange-300 border-orange-500/30", helpId: "finance" },
  "type-clients": { icon: <Users className="h-5 w-5" />, accent: "text-indigo-400", badgeBg: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", helpId: "finance" },
  "type-digital-life": { icon: <Globe className="h-5 w-5" />, accent: "text-pink-400", badgeBg: "bg-pink-500/15 text-pink-300 border-pink-500/30", helpId: "social" },
  "type-diary": { icon: <Book className="h-5 w-5" />, accent: "text-rose-400", badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30", helpId: "social" },
  "type-goals": { icon: <Target className="h-5 w-5" />, accent: "text-teal-400", badgeBg: "bg-teal-500/15 text-teal-300 border-teal-500/30", helpId: "goals" },
  "type-habits": { icon: <Activity className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "goals" },
  "type-media": { icon: <Image className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "media" },
  "type-travel": { icon: <Plane className="h-5 w-5" />, accent: "text-indigo-400", badgeBg: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", helpId: "mobility" },
  "type-sticky-notes": { icon: <StickyNote className="h-5 w-5" />, accent: "text-amber-300", badgeBg: "bg-amber-500/15 text-amber-200 border-amber-500/30", helpId: "sticky-notes" },
  "type-secure-notes": { icon: <FileText className="h-5 w-5" />, accent: "text-purple-300", badgeBg: "bg-purple-500/15 text-purple-200 border-purple-500/30", helpId: "passwords" },
  "type-budget": { icon: <PieChart className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "finance" },
  "type-bills": { icon: <CreditCard className="h-5 w-5" />, accent: "text-amber-400", badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30", helpId: "finance" },
  "type-assets": { icon: <Box className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "finance" },
  "security-audit": { icon: <Shield className="h-5 w-5" />, accent: "text-rose-400", badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30", helpId: "passwords" },
  contacts: { icon: <Users className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "contacts" },
  todo: { icon: <CheckCircle2 className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "todo" },
  "home-automation": { icon: <Home className="h-5 w-5" />, accent: "text-amber-400", badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30", helpId: "home-automation" },
  memories: { icon: <Film className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "memories" },
  paintings: { icon: <Palette className="h-5 w-5" />, accent: "text-amber-400", badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30", helpId: "paintings" },
}

interface TileSubmenuItem {
  id: string
  label: string
  icon: React.ReactNode
  isMergedApp?: boolean
  showCount?: boolean
  groupLabel?: string
}

const TILE_SUBMENU_ITEMS: Partial<Record<VisibleDashboardTileId, TileSubmenuItem[]>> = {
  passwords: [
    { id: "passwords", label: "Passwords", icon: <Key className="h-3.5 w-3.5 text-purple-400" /> },
    { id: "financial-cards", label: "Financial Cards", icon: <CreditCard className="h-3.5 w-3.5 text-emerald-400" />, showCount: true },
    { id: "generate-password", label: "Generate Password", icon: <Wand2 className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "security-audit", label: "Security Audit", icon: <Shield className="h-3.5 w-3.5 text-rose-400" />, isMergedApp: true, showCount: true },
    { id: "favorites", label: "Favorites", icon: <Star className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "trash", label: "Deleted", icon: <Trash className="h-3.5 w-3.5 text-slate-400" /> },
  ],
  "type-social-security": [
    { id: "ss:dashboard", label: "Today Overview", icon: <Shield className="h-3.5 w-3.5 text-blue-400" />, groupLabel: "Today" },
    { id: "ss:benefit-summary", label: "Benefit Summary", icon: <ClipboardList className="h-3.5 w-3.5 text-cyan-400" />, groupLabel: "My Benefits" },
    { id: "ss:change-ledger", label: "Change Ledger", icon: <BarChart3 className="h-3.5 w-3.5 text-indigo-400" />, showCount: true },
    { id: "ss:cola-tracker", label: "COLA Tracker", icon: <Activity className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "ss:deposit-log", label: "Deposit Log", icon: <CreditCard className="h-3.5 w-3.5 text-emerald-300" />, showCount: true },
    { id: "ss:key-figures", label: "Key Figures", icon: <Sparkles className="h-3.5 w-3.5 text-amber-300" /> },
    { id: "ss:medicare-decision", label: "Medicare & Part B Refusal", icon: <Heart className="h-3.5 w-3.5 text-rose-400" />, groupLabel: "Medicare" },
    { id: "ss:documents", label: "Paperwork Vault", icon: <FileText className="h-3.5 w-3.5 text-blue-300" />, groupLabel: "Paperwork" },
    { id: "ss:forms", label: "Forms", icon: <FileCheck2 className="h-3.5 w-3.5 text-sky-400" />, showCount: true },
    { id: "ss:notices", label: "Notices", icon: <Mail className="h-3.5 w-3.5 text-amber-400" />, showCount: true },
    { id: "ss:correspondence", label: "Correspondence Log", icon: <Mail className="h-3.5 w-3.5 text-violet-400" />, groupLabel: "Contacts & Links", showCount: true },
    { id: "ss:contacts", label: "Contacts", icon: <Users className="h-3.5 w-3.5 text-cyan-300" />, showCount: true },
    { id: "ss:links", label: "Websites & Links", icon: <Globe className="h-3.5 w-3.5 text-emerald-400" />, showCount: true },
    { id: "ss:help-center", label: "Help Center", icon: <HelpCircle className="h-3.5 w-3.5 text-blue-300" />, groupLabel: "Help" },
    { id: "ss:info-cards", label: "Info Cards", icon: <BookOpen className="h-3.5 w-3.5 text-indigo-300" /> },
    { id: "ss:tasks", label: "Tasks", icon: <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" />, groupLabel: "Tools", showCount: true },
    { id: "ss:notes", label: "Notes", icon: <StickyNote className="h-3.5 w-3.5 text-amber-300" />, showCount: true },
    { id: "ss:settings", label: "SS Settings", icon: <Settings className="h-3.5 w-3.5 text-slate-400" /> },
  ],
  "type-budget": [
    { id: "type-budget", label: "Budget Manager", icon: <PieChart className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "type-bills", label: "Smart Bills", icon: <CreditCard className="h-3.5 w-3.5 text-amber-400" />, isMergedApp: true },
    { id: "type-assets", label: "Asset Ledger", icon: <Box className="h-3.5 w-3.5 text-cyan-400" />, isMergedApp: true },
  ],
  "type-business": [
    { id: "type-business", label: "Business Hub", icon: <Briefcase className="h-3.5 w-3.5 text-orange-400" /> },
    { id: "type-clients", label: "Clients", icon: <Users className="h-3.5 w-3.5 text-indigo-400" />, isMergedApp: true },
  ],
  "type-goals": [
    { id: "type-goals", label: "Goals & Timeline", icon: <Target className="h-3.5 w-3.5 text-teal-400" /> },
    { id: "type-habits", label: "Habit Stack", icon: <Activity className="h-3.5 w-3.5 text-emerald-400" />, isMergedApp: true },
  ],
  "type-sticky-notes": [
    { id: "type-sticky-notes", label: "Sticky Notes", icon: <StickyNote className="h-3.5 w-3.5 text-amber-300" /> },
    { id: "type-secure-notes", label: "Secure Notes", icon: <FileText className="h-3.5 w-3.5 text-purple-300" />, isMergedApp: true },
  ],
  "type-vehicles": [
    { id: "type-vehicles", label: "Vehicles", icon: <Car className="h-3.5 w-3.5 text-sky-400" />, showCount: true },
    { id: "type-vehicle-docs", label: "Registration & Docs", icon: <FileText className="h-3.5 w-3.5 text-sky-400" />, showCount: true },
    { id: "type-maintenance", label: "Maintenance Logs", icon: <Wrench className="h-3.5 w-3.5 text-amber-400" />, showCount: true },
  ],
  "type-digital-life": [
    { id: "type-digital-life", label: "Online Presence", icon: <Globe className="h-3.5 w-3.5 text-pink-400" /> },
    { id: "type-social", label: "Social Media", icon: <Smartphone className="h-3.5 w-3.5 text-violet-400" /> },
    { id: "type-social-audit", label: "Social Media Security Audit", icon: <Shield className="h-3.5 w-3.5 text-rose-400" /> },
  ],
  "type-health-records": [
    { id: "type-health-records", label: "Health Hub", icon: <Hospital className="h-3.5 w-3.5 text-rose-400" /> },
    { id: "type-health-issues", label: HEALTH_LABELS.HEALTH_ISSUES, icon: <Activity className="h-3.5 w-3.5 text-rose-400" /> },
    { id: "type-condition-explorer", label: HEALTH_LABELS.CONDITION_EXPLORER, icon: <Stethoscope className="h-3.5 w-3.5 text-cyan-400" /> },
    { id: "type-medical-snapshot", label: "Medical Snapshot", icon: <ClipboardList className="h-3.5 w-3.5 text-blue-400" /> },
    { id: "type-visit-hub-notes", label: "Health Notes", icon: <FileText className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "type-visit-hub-letters", label: "Letters", icon: <Mail className="h-3.5 w-3.5 text-sky-400" /> },
    { id: "type-visit-hub-referrals", label: "Referrals", icon: <Share2 className="h-3.5 w-3.5 text-indigo-400" /> },
    { id: "type-visit-hub-questions", label: "Questions", icon: <HelpCircle className="h-3.5 w-3.5 text-violet-400" /> },
    { id: "type-visit-hub-summary", label: "Visit Summary", icon: <FileCheck2 className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "type-medications", label: "Medications", icon: <Pill className="h-3.5 w-3.5 text-purple-400" /> },
    { id: "type-pillbox", label: HEALTH_LABELS.PILL_BOX, icon: <Pill className="h-3.5 w-3.5 text-sky-400" /> },
    { id: "type-health-ai", label: "Dr. AI", icon: <Sparkles className="h-3.5 w-3.5 text-amber-300" /> },
    { id: "type-vitals", label: "Vitals", icon: <Heart className="h-3.5 w-3.5 text-rose-400" /> },
    { id: "type-lab-results", label: "Lab Results", icon: <FlaskConical className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "type-health-diary", label: "Health Diary", icon: <FileText className="h-3.5 w-3.5 text-teal-400" /> },
    { id: "type-energy-mood", label: "Energy & Mood", icon: <Zap className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "type-health-portals", label: "Health Portals", icon: <Globe className="h-3.5 w-3.5 text-blue-400" /> },
    { id: "type-doctors", label: "My Doctors", icon: <Users className="h-3.5 w-3.5 text-cyan-400" /> },
    { id: "type-medical", label: "Health Insurance", icon: <Shield className="h-3.5 w-3.5 text-emerald-400" /> },
  ],
}

interface DashboardTileGridProps {
  records: any[]
  securitySettings: Record<string, any>
  onOpenTile: (tileId: string) => void
  onOpenHelp?: (topicId?: string) => void
  calendarNext7?: Array<{ id: string; summary?: string }>
  calendarEvents?: any[]
  calendarCacheLoaded?: boolean
  calendarLoading?: boolean
  calendarError?: string | null
  onRetryCalendar?: () => void
  dbCount?: number
  journalCount?: number
  contactsCount?: number
  todoOpenCount?: number
  dashboardAppointments?: any[]
  recentsOpen?: boolean
  onSetRecentsOpen?: (open: boolean) => void
}

export function DashboardTileGrid({
  records,
  securitySettings,
  onOpenTile,
  onOpenHelp,
  calendarNext7,
  calendarEvents,
  calendarCacheLoaded,
  calendarLoading = false,
  calendarError = null,
  onRetryCalendar,
  dbCount,
  journalCount,
  contactsCount,
  todoOpenCount,
  dashboardAppointments,
  recentsOpen,
  onSetRecentsOpen,
}: DashboardTileGridProps) {
  const { user, getAppAccess } = useAuth()
  const { settings, updateSettings } = useDashboardSettings(user?.id)
  const isAdminOwner = isAdminPanelEmail(user?.email)
  const { isEnabled: isAppEnabledForAccess } = useUserAppAccess(user?.id, isAdminOwner)

  useEffect(() => {
    if (!user?.id) return
    void initUserActivityTracking(user.id)
  }, [user?.id])

  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [hideAllDetails, setHideAllDetails] = useState(false)
  const [sectionsOpen, setSectionsOpen] = useState<{ core: boolean; quick: boolean }>({
    core: settings.defaultCoreOpen,
    quick: settings.defaultQuickOpen,
  })
  const [showHiddenTilesRow, setShowHiddenTilesRow] = useState(false)
  const [openSubmenuTileId, setOpenSubmenuTileId] = useState<VisibleDashboardTileId | null>(null)
  const [submenuAnchorRect, setSubmenuAnchorRect] = useState<{ top: number; bottom: number; left: number; right: number; width: number } | null>(null)
  const [isNarrowScreen, setIsNarrowScreen] = useState(false)
  const [favBarWidth, setFavBarWidth] = useState(1024)
  const gridContainerRef = useRef<HTMLDivElement | null>(null)
  const favBarRef = useRef<HTMLDivElement | null>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const didTouchScrollRef = useRef(false)

  const [healthStoreTick, setHealthStoreTick] = useState(0)
  const [todayExpanded, setTodayExpanded] = useState(false)
  const [comingUpExpanded, setComingUpExpanded] = useState(false)
  const [comingUpSettings, setComingUpSettings] = useState<ComingUpSettings>(() => getDefaultComingUpSettings())
  const [comingUpSettingsOpen, setComingUpSettingsOpen] = useState(false)

  useEffect(() => {
    setComingUpSettings(loadComingUpSettings())
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<ComingUpSettings>).detail
      if (detail) setComingUpSettings(detail)
    }
    window.addEventListener(COMING_UP_SETTINGS_EVENT, onChanged)
    return () => window.removeEventListener(COMING_UP_SETTINGS_EVENT, onChanged)
  }, [])

  // Subscribe to already-loaded Health store so taking/skipping doses in Meds or Pill Box updates Dashboard immediately (0 queries)
  useEffect(() => {
    return subscribeHealthStore(() => {
      setHealthStoreTick((t) => t + 1)
    })
  }, [])

  const todayStrip = useMemo(
    () => computeDashboardTodayStrip(records, hideAllDetails, dashboardAppointments, calendarEvents),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, hideAllDetails, dashboardAppointments, calendarEvents, healthStoreTick]
  )

  // Measure screen & Favorites bar width in useEffect (hydration-safe)
  useEffect(() => {
    const updateSize = () => {
      setIsNarrowScreen(window.innerWidth < 640)
      if (favBarRef.current) {
        setFavBarWidth(favBarRef.current.clientWidth)
      }
    }
    updateSize()
    window.addEventListener("resize", updateSize)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== "undefined" && favBarRef.current) {
      ro = new ResizeObserver(updateSize)
      ro.observe(favBarRef.current)
    }
    return () => {
      window.removeEventListener("resize", updateSize)
      ro?.disconnect()
    }
  }, [])

  // Close open tile submenu on outside click, Escape, or scroll/resize
  useEffect(() => {
    if (!openSubmenuTileId) return
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.closest(`[data-tile-submenu="${openSubmenuTileId}"]`) || target.closest(`[data-tile-submenu-portal="${openSubmenuTileId}"]`))) return
      setOpenSubmenuTileId(null)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenSubmenuTileId(null)
    }
    const handleResize = () => setOpenSubmenuTileId(null)
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    window.addEventListener("resize", handleResize)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("resize", handleResize)
    }
  }, [openSubmenuTileId])

  // Hydrate per-device states after mount (no hydration mismatch)
  useEffect(() => {
    try {
      const uid = user?.id
      const hideKey = uid ? `u:${uid}:${DASH_HIDE_ALL_LS_KEY}` : DASH_HIDE_ALL_LS_KEY
      const secKey = uid ? `u:${uid}:${DASH_SECTIONS_LS_KEY}` : DASH_SECTIONS_LS_KEY
      setHideAllDetails((localStorage.getItem(hideKey) ?? localStorage.getItem(DASH_HIDE_ALL_LS_KEY)) === "true")
      if (settings.rememberCollapse) {
        const rawSec = localStorage.getItem(secKey) ?? localStorage.getItem(DASH_SECTIONS_LS_KEY)
        if (rawSec) {
          const parsed = JSON.parse(rawSec)
          setSectionsOpen({
            core: parsed.core !== undefined ? parsed.core !== false : parsed.native !== false,
            quick: parsed.quick !== undefined ? parsed.quick !== false : parsed.external !== false,
          })
        }
      }
    } catch {}
  }, [settings.rememberCollapse, user?.id])

  const router = useRouter()
  const isOwnerAdmin = isAdminPanelEmail(user?.email)
  const [showcaseAdminPage, setShowcaseAdminPage] = useState<"memories" | "paintings" | null>(null)
  const favorites = useMemo(() => settings.favorites || [], [settings.favorites])

  const toggleHideAll = () => {
    setHideAllDetails((prev) => {
      const next = !prev
      try {
        const key = user?.id ? `u:${user.id}:${DASH_HIDE_ALL_LS_KEY}` : DASH_HIDE_ALL_LS_KEY
        localStorage.setItem(key, String(next))
      } catch {}
      return next
    })
  }

  const updateSections = (updater: (p: { core: boolean; quick: boolean }) => { core: boolean; quick: boolean }) => {
    setSectionsOpen((prev) => {
      const next = updater(prev)
      if (settings.rememberCollapse) {
        try {
          const key = user?.id ? `u:${user.id}:${DASH_SECTIONS_LS_KEY}` : DASH_SECTIONS_LS_KEY
          localStorage.setItem(key, JSON.stringify(next))
        } catch {}
      }
      return next
    })
  }

  const toggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const norm = normalizeFavoriteId(id)
    if (!norm) return
    const wasFav = favorites.includes(norm)
    updateSettings((prev) => {
      const cur = prev.favorites || []
      const next = cur.includes(norm) ? cur.filter((x) => x !== norm) : [...cur, norm]
      return { ...prev, favorites: next }
    })
    toast.success(wasFav ? "Removed from Favorites" : "Added to Favorites")
  }

  const toggleTileExpanded = (id: VisibleDashboardTileId, e: React.MouseEvent) => {
    e.stopPropagation()
    updateSettings((prev) => {
      const cur = prev.expandedTiles || {}
      return {
        ...prev,
        expandedTiles: {
          ...cur,
          [id]: !cur[id],
        },
      }
    })
  }

  const canAccessItem = (itemId: string): boolean => {
    if (itemId.startsWith("ss:")) {
      return getAppAccess("type-social-security") !== "none"
    }
    const controlled = getControlledAppIdForPage(itemId)
    if (!controlled) return true
    return getAppAccess(controlled) !== "none"
  }

  const hasTileOrChildAccess = (id: VisibleDashboardTileId): boolean => {
    if (canAccessItem(id)) return true
    const children = MERGED_CHILDREN_BY_PARENT[id] || []
    return children.some((childId) => canAccessItem(childId))
  }

  const hiddenSet = useMemo(() => new Set(settings.hiddenTiles), [settings.hiddenTiles])
  const visibleCore = useMemo(
    () => settings.coreOrder.filter((id) => !hiddenSet.has(id) && hasTileOrChildAccess(id) && isAppEnabledForAccess(id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.coreOrder, hiddenSet, getAppAccess, isAppEnabledForAccess]
  )
  const visibleQuick = useMemo(
    () => settings.quickOrder.filter((id) => !hiddenSet.has(id) && hasTileOrChildAccess(id) && isAppEnabledForAccess(id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.quickOrder, hiddenSet, getAppAccess, isAppEnabledForAccess]
  )

  const allOpen =
    (visibleCore.length === 0 || sectionsOpen.core) &&
    (visibleQuick.length === 0 || sectionsOpen.quick) &&
    (recentsOpen === undefined || recentsOpen)

  // Counts for Social Security submenu sections from already-loaded records (zero extra queries)
  const ssSectionCounts = useMemo(() => {
    const ss = (records || []).filter(
      (r) => r.type === "social-security" || r.category === "Social Security" || Boolean(r.item_metadata?.ssKind)
    )
    const countKind = (kind: string) => ss.filter((r) => r.item_metadata?.ssKind === kind).length
    const active = records.filter((r) => !r.is_deleted)
    const vehicleDocsCount = active.filter(
      (r) => r.category === "Vehicle Documentation" || r.type === "vehicle-doc" || r.item_metadata?.is_vehicle_doc
    ).length
    const maintenanceCount = active.filter(
      (r) => r.category === "Vehicle Maintenance" || r.type === "maintenance-log" || r.item_metadata?.is_maintenance_log
    ).length
    return {
      "ss:change-ledger": countKind("ledger"),
      "ss:deposit-log": countKind("deposit"),
      "ss:forms": countKind("form"),
      "ss:notices": countKind("notice"),
      "ss:correspondence": countKind("correspondence"),
      "ss:contacts": countKind("contact"),
      "ss:links": countKind("link"),
      "ss:tasks": ss.filter((r) => r.item_metadata?.ssKind === "task" && !r.item_metadata?.task?.done).length,
      "ss:notes": countKind("note"),
      "type-vehicle-docs": vehicleDocsCount,
      "type-maintenance": maintenanceCount,
    } as Record<string, number>
  }, [records])

  // Memoize quick views for all visible tiles + merged children + linked submenu apps (zero extra Supabase queries)
  const quickViews = useMemo(() => {
    const map: Record<string, ReturnType<typeof computeTileQuickView>> = {}
    const extras = { calendarNext7, calendarEvents, calendarCacheLoaded, dbCount, journalCount, contactsCount, todoOpenCount, dashboardAppointments }
    const idsToCompute = new Set<DashboardTileId>([...visibleCore, ...visibleQuick, "financial-cards"])
    for (const parentId of [...visibleCore, ...visibleQuick]) {
      for (const childId of MERGED_CHILDREN_BY_PARENT[parentId] || []) {
        idsToCompute.add(childId)
      }
    }
    for (const id of idsToCompute) {
      map[id] = computeTileQuickView(id, records, settings, hideAllDetails, extras)
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleCore, visibleQuick, records, settings, hideAllDetails, calendarNext7, calendarEvents, calendarCacheLoaded, dbCount, journalCount, contactsCount, todoOpenCount, dashboardAppointments, healthStoreTick])

  const favoriteItems = useMemo(
    () =>
      favorites
        .map((id) => resolveFavoriteItem(id))
        .filter((item) => item.isUnavailable || canAccessItem(item.parentId || item.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [favorites, getAppAccess]
  )
  // Smart Auto: compact 40px round icon-only chips on narrow screens (<640px) or when named chips would exceed 1 row
  const estimatedNamesWidth = useMemo(
    () =>
      favoriteItems.reduce(
        (acc, fav) => acc + Math.max(92, fav.label.length * 7.5 + (fav.isSubPage ? 62 : 48)) + 6,
        0
      ),
    [favoriteItems]
  )
  const favIconOnly =
    settings.favoritesStyle === "icons" ||
    (settings.favoritesStyle === "auto" && (isNarrowScreen || estimatedNamesWidth > Math.max(260, favBarWidth - 20)))
  const hiddenTilesList = useMemo(
    () =>
      [...settings.coreOrder, ...settings.quickOrder].filter(
        (id) => hiddenSet.has(id) && hasTileOrChildAccess(id)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.coreOrder, settings.quickOrder, hiddenSet, getAppAccess]
  )

  const renderTile = (id: VisibleDashboardTileId) => {
    const vis = TILE_VISUALS[id]
    const qv = quickViews[id]
    const label = DASHBOARD_TILE_LABELS[id]
    const isLocked = Boolean(securitySettings?.[id]?.isLocked)
    const isFav = favorites.includes(id)
    const isExpanded = Boolean(settings.expandedTiles?.[id])
    const parentAllowed = canAccessItem(id)
    const rawSubItems = TILE_SUBMENU_ITEMS[id] || []
    const subItems = rawSubItems.filter((item) => canAccessItem(item.id))
    const isSubmenuOpen = openSubmenuTileId === id

    const handleTileClick = () => {
      if (parentAllowed) {
        recordAppOpen(id)
        if (id === "memories" || id === "paintings") {
          router.push(`/${id}`)
          return
        }
        onOpenTile(id)
        return
      }
      // User only has access to merged child(ren) under this tile
      if (subItems.length === 1) {
        recordAppOpen(subItems[0].id)
        onOpenTile(subItems[0].id)
      } else if (subItems.length > 0) {
        setOpenSubmenuTileId((cur) => (cur === id ? null : id))
      }
    }

    const handleOpenSubmenu = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation()
      if (isSubmenuOpen) {
        setOpenSubmenuTileId(null)
        return
      }
      const rect = e.currentTarget.getBoundingClientRect()
      setSubmenuAnchorRect({
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
      })
      setOpenSubmenuTileId(id)
    }

    const portalMenuStyle = (): React.CSSProperties => {
      if (!submenuAnchorRect || typeof window === "undefined") return {}
      const vw = window.innerWidth
      const vh = window.innerHeight
      const menuWidth = Math.min(280, vw - 16)
      const menuMaxH = 288
      const left = Math.max(8, Math.min(submenuAnchorRect.right - menuWidth, vw - menuWidth - 8))
      const spaceBelow = vh - submenuAnchorRect.bottom - 12
      const openUp = spaceBelow < 180 && submenuAnchorRect.top > spaceBelow
      if (openUp) {
        return {
          position: "fixed",
          left,
          width: menuWidth,
          bottom: Math.max(8, vh - submenuAnchorRect.top + 6),
          maxHeight: Math.min(menuMaxH, submenuAnchorRect.top - 16),
          zIndex: 9999,
        }
      }
      return {
        position: "fixed",
        left,
        width: menuWidth,
        top: submenuAnchorRect.bottom + 6,
        maxHeight: Math.min(menuMaxH, Math.max(140, spaceBelow)),
        zIndex: 9999,
      }
    }

    const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (didTouchScrollRef.current) {
        didTouchScrollRef.current = false
        return
      }
      if (typeof window !== "undefined" && window.getSelection()?.toString().trim()) {
        return
      }
      const target = e.target as HTMLElement | null
      if (target && target.closest("button, a, input, select, textarea, [role='menuitem']")) {
        return
      }
      handleTileClick()
    }

    const handleCardTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      const t = e.touches[0]
      if (t) {
        touchStartRef.current = { x: t.clientX, y: t.clientY }
        didTouchScrollRef.current = false
      }
    }

    const handleCardTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
      const t = e.touches[0]
      const start = touchStartRef.current
      if (t && start && (Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10)) {
        didTouchScrollRef.current = true
      }
    }

    const hasFooterTotal = Boolean(parentAllowed && qv.footerTotal && qv.footerTotal.count > 0)

    return (
      <div
        key={id}
        data-tile-submenu={id}
        data-tile-expanded={isExpanded ? "true" : "false"}
        role="button"
        tabIndex={0}
        aria-label={`Open ${label} hub`}
        onClick={handleCardClick}
        onTouchStart={handleCardTouchStart}
        onTouchMove={handleCardTouchMove}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault()
            handleTileClick()
          }
        }}
        className={`group relative ${isSubmenuOpen ? "z-20 border-blue-500/50" : "z-0"} rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-blue-500/40 active:scale-[0.99] p-3 sm:p-3.5 flex flex-col justify-between gap-2 transition-all cursor-pointer select-none shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70`}
      >
        {/* Faint watermark icon clipped strictly inside the box */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          <div className={`absolute -right-3 -bottom-3 opacity-[0.06] scale-[3.2] ${vis.accent}`}>
            {vis.icon}
          </div>
        </div>

        {/* Line 1: icon + title + subtitle + badge + star + help + expand/collapse chevron */}
        <div className="flex items-center justify-between gap-1.5 relative z-10 min-w-0">
          <HealthTooltip content={getModuleDescription(id, qv.sectionLabel)}>
            <div className="flex items-center gap-2 min-w-0 flex-1" title={getModuleDescription(id, qv.sectionLabel)}>
              <div className={`h-8 w-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 ${vis.accent}`}>
                {vis.icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 min-w-0">
                  <h3 className="text-xs sm:text-sm font-black text-white truncate">{label}</h3>
                  {isLocked && <Lock className="h-3 w-3 text-amber-400 shrink-0" />}
                </div>
                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 truncate">
                  {qv.sectionLabel}
                </div>
              </div>
            </div>
          </HealthTooltip>

          <div className="flex items-center gap-0.5 shrink-0">
            <span className={`px-1.5 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider whitespace-nowrap ${vis.badgeBg}`}>
              {qv.badge}
            </span>
            <HealthTooltip content={isFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}>
              <button
                type="button"
                onClick={(e) => toggleFavorite(id, e)}
                title={isFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}
                aria-label={isFav ? `Remove ${label} from dashboard favorites` : `Add ${label} to dashboard favorites`}
                className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <Star className={`h-3.5 w-3.5 ${isFav ? "text-amber-400 fill-amber-400" : "text-slate-500 hover:text-slate-300"}`} />
              </button>
            </HealthTooltip>
            {isOwnerAdmin && (id === "memories" || id === "paintings") && (
              <HealthTooltip content={`Open ${label} Admin Settings`}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowcaseAdminPage(id)
                  }}
                  aria-label={`${label} Admin Settings`}
                  title={`${label} Admin Settings`}
                  className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-amber-500/20 text-amber-300 hover:text-amber-200 flex items-center justify-center cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              </HealthTooltip>
            )}
            {onOpenHelp && (
              <HealthTooltip content={`Open ${label} help guide`}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenHelp(vis.helpId)
                  }}
                  aria-label={`${label} Help`}
                  className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </button>
              </HealthTooltip>
            )}
            <HealthTooltip content={isExpanded ? `Collapse ${label} details` : `Expand ${label} details`}>
              <button
                type="button"
                onClick={(e) => toggleTileExpanded(id, e)}
                aria-expanded={isExpanded}
                aria-label={isExpanded ? `Collapse ${label} card` : `Expand ${label} card`}
                className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Middle: Highlighted subheading + up to 3 short data lines (only shown when expanded and not in compactTiles mode) */}
        {isExpanded && !settings.compactTiles && (
          <div className="relative z-10 space-y-1 pt-1">
            <div className={`text-[9px] font-black uppercase tracking-widest ${vis.accent}`}>{qv.subheading}</div>
            {id === "type-subscriptions" && !hideAllDetails && qv.renewingSoon && qv.renewingSoon.length > 0 ? (
              <div className="space-y-1">
                {qv.renewingSoon.slice(0, 3).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      router.push(`/?page=type-subscriptions&highlight=${encodeURIComponent(sub.id)}`, { scroll: false })
                    }}
                    className={`w-full text-left text-[11px] font-semibold truncate leading-snug hover:underline cursor-pointer ${
                      sub.urgency === "red"
                        ? "text-rose-300"
                        : sub.urgency === "amber"
                          ? "text-amber-300"
                          : "text-slate-200"
                    }`}
                  >
                    • {sub.label}
                  </button>
                ))}
                {qv.renewingSoon.length > 3 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenTile("type-subscriptions")
                    }}
                    className="text-[11px] font-bold text-blue-300 hover:text-blue-200 hover:underline cursor-pointer"
                  >
                    +{qv.renewingSoon.length - 3} more
                  </button>
                )}
              </div>
            ) : qv.lines.length === 0 ? (
              <p className="text-[11px] text-slate-500">{qv.emptyText || "No upcoming items"}</p>
            ) : (
              qv.lines.slice(0, 3).map((line, i) => (
                <div key={i} className="text-[11px] text-slate-300 truncate leading-snug">
                  • {line}
                </div>
              ))
            )}
          </div>
        )}

        {/* Line 2: Optional non-duplicate total + description left, Menu (N) + OPEN HUB right (single line, no wrap) */}
        <div className={`relative z-10 flex flex-nowrap items-center ${hasFooterTotal ? "justify-between" : "justify-end"} gap-2 pt-1.5 border-t border-white/5 min-w-0`}>
          {hasFooterTotal && qv.footerTotal && (
            <div className="flex items-baseline gap-1 min-w-0 flex-1 overflow-hidden whitespace-nowrap">
              <span className="text-sm sm:text-base font-black tracking-tight text-white leading-none tabular-nums shrink-0">
                {qv.footerTotal.count}
              </span>
              <span className="text-[11px] font-semibold text-slate-400 truncate">
                {qv.footerTotal.label}
              </span>
            </div>
          )}
          <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
            {subItems.length > 0 && (
              <HealthTooltip content={`Show ${label} menu items & merged apps`}>
                <button
                  type="button"
                  onClick={handleOpenSubmenu}
                  aria-expanded={isSubmenuOpen}
                  aria-haspopup="menu"
                  aria-label={`${label} menu`}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    isSubmenuOpen
                      ? "bg-blue-600/25 border-blue-400/50 text-blue-200"
                      : "bg-white/5 hover:bg-white/10 border-white/10 text-slate-300 hover:text-white"
                  }`}
                >
                  <span>Menu ({subItems.length})</span>
                  <ChevronDown className={`h-3 w-3 transition-transform ${isSubmenuOpen ? "rotate-180" : ""}`} />
                </button>
              </HealthTooltip>
            )}
            <button
              type="button"
              data-tour-open-hub="true"
              onClick={(e) => {
                e.stopPropagation()
                handleTileClick()
              }}
              className="px-2 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 border border-blue-400/25 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-blue-300 hover:text-blue-200 whitespace-nowrap transition-colors cursor-pointer"
            >
              <span>{parentAllowed ? "OPEN HUB" : "OPEN MENU"}</span>
              <ArrowRight className="h-3 w-3 shrink-0" />
            </button>
          </div>
        </div>

        {/* Portaled dropdown menu (never clipped by collapsed card or sticky bar) */}
        {isSubmenuOpen && subItems.length > 0 && typeof document !== "undefined" &&
          createPortal(
            <div
              role="menu"
              data-tile-submenu-portal={id}
              style={portalMenuStyle()}
              onClick={(e) => e.stopPropagation()}
              className="rounded-xl bg-slate-950/98 border border-slate-700/90 shadow-2xl p-1.5 overflow-y-auto overscroll-contain backdrop-blur-md space-y-0.5"
            >
              <div className="px-2 py-1 text-[9px] font-black uppercase tracking-widest text-slate-400 flex items-center justify-between border-b border-white/10 mb-1">
                <span>{label} Menu</span>
                <button
                  type="button"
                  onClick={() => setOpenSubmenuTileId(null)}
                  aria-label="Close submenu"
                  className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              {subItems.map((item) => {
                const itemCount =
                  item.id in ssSectionCounts
                    ? ssSectionCounts[item.id]
                    : (item.isMergedApp || item.showCount) && quickViews[item.id]
                    ? quickViews[item.id].bigNumber
                    : undefined
                const isItemFav = favorites.includes(normalizeFavoriteId(item.id))
                const canFav = true
                return (
                  <React.Fragment key={item.id}>
                    {item.groupLabel && (
                      <div className="px-2 pt-1.5 pb-0.5 text-[9px] font-black uppercase tracking-widest text-blue-300/80">
                        {item.groupLabel}
                      </div>
                    )}
                    <div className="flex items-center gap-1 rounded-lg hover:bg-white/10 transition-colors">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenSubmenuTileId(null)
                          recordAppOpen(item.id)
                          onOpenTile(item.id)
                        }}
                        className="flex-1 min-w-0 px-2.5 py-2 text-left text-xs font-semibold text-slate-200 hover:text-white flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{item.icon}</span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        {itemCount !== undefined && (
                          <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300 shrink-0 tabular-nums">
                            {itemCount}
                          </span>
                        )}
                      </button>
                      {canFav && (
                        <button
                          type="button"
                          onClick={(e) => toggleFavorite(item.id, e)}
                          aria-label={isItemFav ? `Remove ${item.label} from dashboard favorites` : `Add ${item.label} to dashboard favorites`}
                          title={isItemFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}
                          className="p-1.5 mr-1 rounded-md hover:bg-white/10 shrink-0 cursor-pointer"
                        >
                          <Star className={`h-3.5 w-3.5 ${isItemFav ? "text-amber-400 fill-amber-400" : "text-slate-500 hover:text-slate-300"}`} />
                        </button>
                      )}
                    </div>
                  </React.Fragment>
                )
              })}
            </div>,
            document.body
          )}
      </div>
    )
  }

  return (
    <div ref={gridContainerRef} className="space-y-4 w-full max-w-full">
      {/* TOP HEADER ROW: Dashboard title left + Hide Details, Collapse all, and Settings cog right */}
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-base sm:text-lg font-black italic uppercase tracking-tight text-white/85">
          Dashboard
        </h2>

        <div className="flex items-center gap-1 shrink-0">
          <HealthTooltip content={hideAllDetails ? "Show tile quick-view details" : "Hide all tile details (privacy mode)"}>
            <button
              type="button"
              onClick={toggleHideAll}
              aria-label={hideAllDetails ? "Show all details" : "Hide all details"}
              className={`h-9 min-w-[36px] sm:px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                hideAllDetails
                  ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                  : "bg-white/5 hover:bg-white/10 border-white/10 text-slate-200"
              }`}
            >
              {hideAllDetails ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              <span className="hidden sm:inline">{hideAllDetails ? "Details Hidden" : "Hide Details"}</span>
            </button>
          </HealthTooltip>

          <CollapseAllToggle
            allExpanded={allOpen}
            onToggle={() => {
              const nextOpen = !allOpen
              updateSections(() => ({ core: nextOpen, quick: nextOpen }))
              onSetRecentsOpen?.(nextOpen)
            }}
          />

          <HealthTooltip content="Dashboard Layout, Favorites order & Privacy Settings">
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              aria-label="Dashboard Settings"
              className="h-9 w-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <Settings className="h-4 w-4 text-blue-400" />
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* STICKY PINNED BAR: Admin Egress (1 slim line, admin only) + Icons-only Favorites (max 3 rows, scrolls inside) */}
      <div
        data-dashboard-sticky-bar="true"
        className="sticky -top-4 md:-top-6 z-30 -mx-4 md:-mx-6 px-4 md:px-6 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] bg-[#0a0d14]/95 backdrop-blur-md border-b border-white/10 space-y-1.5 shadow-md"
      >
        {/* ADMIN-ONLY SLIM SUPABASE EGRESS BAR (renders nothing for non-admins, zero gap) */}
        <AdminEgressBar slimPinned onOpenSettings={() => onOpenTile("settings")} />

        {/* COMPACT ICONS-ONLY FAVORITES BAR (max 3 rows, internal scroll if more) */}
        <div
          ref={favBarRef}
          className="px-2.5 py-2 rounded-2xl bg-slate-900/90 border border-white/10 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 inline-flex items-center gap-1 shrink-0">
              <Star className="h-3.5 w-3.5 fill-amber-400" /> Favorites
            </span>
          </div>

          <div
            data-favorites-scroll="true"
            className="flex items-center gap-1.5 flex-wrap max-h-[136px] overflow-y-auto overscroll-contain pr-0.5 custom-scrollbar"
          >
            {favoriteItems.length === 0 ? (
              <span className="text-[11px] text-slate-500">Tap the star on any page, tile, or Menu item to add favorites.</span>
            ) : (
              favoriteItems.map((fav) => {
                if (fav.isUnavailable) {
                  return (
                    <HealthTooltip key={fav.id} content={fav.tooltip}>
                      <span className="min-h-[40px] px-2.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-[11px] font-semibold text-rose-200 inline-flex items-center gap-1.5">
                        <span>Unavailable</span>
                        <button
                          type="button"
                          onClick={(e) => toggleFavorite(fav.id, e)}
                          aria-label="Remove unavailable favorite"
                          className="p-0.5 rounded hover:bg-rose-500/30 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    </HealthTooltip>
                  )
                }

                const handleOpenFav = () => {
                  recordAppOpen(fav.id)
                  if (fav.isSubPage && fav.href) {
                    router.push(fav.href, { scroll: false })
                    return
                  }
                  onOpenTile(fav.id)
                }

                return (
                  <HealthTooltip key={fav.id} content={fav.tooltip}>
                    <button
                      type="button"
                      onClick={handleOpenFav}
                      title={fav.tooltip}
                      aria-label={fav.tooltip}
                      className="relative h-10 w-10 min-h-[40px] min-w-[40px] rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/15 inline-flex items-center justify-center cursor-pointer transition-transform active:scale-95 shrink-0"
                    >
                      <ModuleIcon id={fav.iconId} size={18} badge={false} />
                      {fav.isSubPage && fav.parentId && (
                        <span
                          className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-slate-950 border border-white/25 inline-flex items-center justify-center"
                          aria-hidden="true"
                        >
                          <ModuleIcon id={fav.parentId} size={10} badge={false} />
                        </span>
                      )}
                    </button>
                  </HealthTooltip>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* UNREAD ADMIN NOTES BANNER (checked once per session, LIMIT 5, hidden when none) */}
      <UserNotesBanner userId={user?.id} />
      {/* STATIC ZERO-EGRESS GUIDED TOUR (client-only dynamic import + error boundary) */}
      <GuidedTourErrorBoundary>
        <GuidedTourOverlay
          userId={user?.id}
          userEmail={user?.email}
          userCreatedAt={user?.created_at}
          remoteTourSeen={Boolean(user?.user_metadata?.tour_seen)}
        />
      </GuidedTourErrorBoundary>

      {/* COMPACT STACKED TODAY & COMING UP LISTS (zero horizontal scroll, fits 360-412px phones cleanly) */}
      {(() => {
        type StackedRow = {
          key: string
          text: string
          dotClass: string
          textClass: string
          onClick: () => void
        }

        const todayRows: StackedRow[] = []
        if (!hideAllDetails && todayStrip.hasMedDetails && canAccessItem("type-health-records")) {
          if (todayStrip.dosesDue > 0) {
            todayRows.push({
              key: "meds",
              text: `${todayStrip.dosesDue} ${todayStrip.dosesDue === 1 ? "dose" : "doses"} due`,
              dotClass: "bg-rose-400",
              textClass: "text-rose-200",
              onClick: () => router.push("/?page=type-health-records&tab=meds", { scroll: false }),
            })
          } else if (todayStrip.totalScheduledDosesToday > 0) {
            todayRows.push({
              key: "meds-done",
              text: "Meds done for today",
              dotClass: "bg-emerald-400",
              textClass: "text-emerald-200",
              onClick: () => router.push("/?page=type-health-records&tab=meds", { scroll: false }),
            })
          }
        }

        if (todayStrip.todayAppointments.length > 0 && canAccessItem("type-health-records")) {
          for (const ap of todayStrip.todayAppointments) {
            todayRows.push({
              key: `today-ap-${ap.id}`,
              text: ap.compactLine,
              dotClass:
                ap.source === "health"
                  ? "bg-emerald-400"
                  : ap.source === "local"
                    ? "bg-teal-400"
                    : "bg-cyan-400",
              textClass: "text-slate-100",
              onClick: () => {
                const target = getOpenTarget({ id: ap.id, source: ap.source, isAppointment: ap.source === "health" })
                router.push(target.route, { scroll: false })
              },
            })
          }
        }

        if (todayStrip.billsDue > 0 && canAccessItem(todayStrip.billsTarget)) {
          todayRows.push({
            key: "bills",
            text: `${todayStrip.billsDue} ${todayStrip.billsDue === 1 ? "bill" : "bills"} due today`,
            dotClass: "bg-amber-400",
            textClass: "text-amber-200",
            onClick: () => onOpenTile(todayStrip.billsTarget),
          })
        }

        if (todayStrip.renewingSoonSubs.length > 0 && canAccessItem("type-subscriptions")) {
          for (const sub of todayStrip.renewingSoonSubs) {
            todayRows.push({
              key: `sub-${sub.id}`,
              text: sub.label,
              dotClass:
                sub.urgency === "red"
                  ? "bg-rose-400"
                  : sub.urgency === "amber"
                    ? "bg-amber-400"
                    : "bg-slate-400",
              textClass:
                sub.urgency === "red"
                  ? "text-rose-200"
                  : sub.urgency === "amber"
                    ? "text-amber-200"
                    : "text-slate-200",
              onClick: () =>
                router.push(`/?page=type-subscriptions&highlight=${encodeURIComponent(sub.id)}`, { scroll: false }),
            })
          }
        }

        const homeDue = hideAllDetails ? [] : getHomeMaintenanceDueItems(readCachedHomeAutomationItems(), 365)
        for (const h of homeDue) {
          if (h.daysUntil <= 0) {
            todayRows.push({
              key: `home-${h.id}`,
              text: `Home: ${h.title}${h.daysUntil < 0 ? ` (overdue ${Math.abs(h.daysUntil)}d)` : " (due today)"}`,
              dotClass: h.daysUntil < 0 ? "bg-rose-400" : "bg-amber-400",
              textClass: h.daysUntil < 0 ? "text-rose-200" : "text-amber-200",
              onClick: () => onOpenTile("home-automation"),
            })
          }
        }

        const allComingUpCandidates = [
          ...todayStrip.upcomingAppointments.map((a) => ({
            id: a.id,
            title: a.title,
            dateKey: a.dateKey,
            compactLine: a.compactLine,
            isToday: a.isToday,
            isAllDay: a.timeLabel === "All day",
            source: a.source as string,
            sourceType: (a.source === "health" ? "appointments" : "googleCalendar") as any,
            daysUntil: a.daysAway,
          })),
          ...homeDue
            .filter((h) => h.daysUntil > 0)
            .map((h) => ({
              id: `home-${h.id}`,
              title: `Home: ${h.title}`,
              dateKey: h.dueDate,
              compactLine: `Home: ${h.title} · ${h.dueDate}`,
              isToday: false,
              isAllDay: true,
              source: "home",
              sourceType: "home" as any,
              daysUntil: h.daysUntil,
            })),
        ]

        const cuFiltered = filterComingUpWithAutoExpand(allComingUpCandidates, comingUpSettings)
        let comingUpItems = [...cuFiltered.inWindow]
        comingUpItems.sort((a, b) => {
          if (comingUpSettings.pinAppointments) {
            const apA = a.source === "health" ? 0 : 1
            const apB = b.source === "health" ? 0 : 1
            if (apA !== apB) return apA - apB
          }
          if (comingUpSettings.sortBy === "type_then_date") {
            const cmp = a.source.localeCompare(b.source)
            if (cmp !== 0) return cmp
          }
          return a.dateKey.localeCompare(b.dateKey)
        })

        const maxCount = comingUpSettings.maxItems === "all" ? comingUpItems.length : comingUpSettings.maxItems
        const visibleTodayRows = todayExpanded ? todayRows : todayRows.slice(0, 3)
        const visibleComingUp = comingUpExpanded ? comingUpItems : comingUpItems.slice(0, maxCount)

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 w-full max-w-full">
            {/* TODAY (stacked, max 3 lines + "+N more" in place) */}
            <div
              data-dashboard-today-strip="true"
              className="px-3 py-2 rounded-2xl bg-slate-900/85 border border-white/10 space-y-1 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-cyan-400 inline-flex items-center gap-1.5">
                  <span>Today</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-cyan-500/15 text-cyan-300 text-[10px] font-bold tabular-nums">
                    {todayRows.length}
                  </span>
                </span>
              </div>
              {todayRows.length === 0 ? (
                calendarLoading ? (
                  <div data-calendar-loading="today" className="text-xs text-slate-400 py-0.5">
                    Loading calendar...
                  </div>
                ) : calendarError ? (
                  <button
                    type="button"
                    data-calendar-error="today"
                    onClick={onRetryCalendar}
                    className="text-left text-xs text-amber-300 hover:text-amber-200 underline py-0.5 cursor-pointer"
                  >
                    {calendarError}
                  </button>
                ) : (
                  <div className="text-xs text-slate-400 py-0.5">Nothing due today</div>
                )
              ) : hideAllDetails ? (
                <button
                  type="button"
                  onClick={() => router.push("/calendar", { scroll: false })}
                  className="w-full text-left py-1 text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-2 cursor-pointer"
                >
                  <span className="h-2 w-2 rounded-full bg-cyan-400 shrink-0" />
                  <span className="truncate">
                    {todayRows.length} {todayRows.length === 1 ? "item" : "items"} today (details hidden)
                  </span>
                </button>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {visibleTodayRows.map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={row.onClick}
                      className="w-full min-h-[30px] px-1.5 py-1 rounded-lg hover:bg-white/5 text-left text-xs font-semibold flex items-center gap-2 min-w-0 transition-colors cursor-pointer"
                    >
                      <span className={`h-2 w-2 rounded-full shrink-0 ${row.dotClass}`} aria-hidden="true" />
                      <span className={`truncate ${row.textClass}`}>{row.text}</span>
                    </button>
                  ))}
                  {todayRows.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setTodayExpanded((v) => !v)}
                      className="self-start px-1.5 py-0.5 text-[11px] font-bold text-blue-300 hover:text-blue-200 hover:underline cursor-pointer"
                    >
                      {todayExpanded ? "Show less" : `+${todayRows.length - 3} more`}
                    </button>
                  )}
                  {calendarLoading && (
                    <div data-calendar-loading="today" className="px-1.5 py-0.5 text-[11px] text-slate-400">
                      Loading calendar...
                    </div>
                  )}
                  {calendarError && (
                    <button
                      type="button"
                      data-calendar-error="today"
                      onClick={onRetryCalendar}
                      className="self-start px-1.5 py-0.5 text-[11px] text-amber-300 hover:text-amber-200 underline cursor-pointer"
                    >
                      {calendarError}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* COMING UP (stacked, max 3 lines + "+N more" in place, Health + Calendar deduplicated) */}
            <div
              data-dashboard-coming-up="true"
              className="px-3 py-2 rounded-2xl bg-slate-900/85 border border-white/10 space-y-1 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setComingUpSettingsOpen(true)}
                  title="Open Coming up settings"
                  aria-label="Open Coming up settings"
                  className="text-[10px] font-black uppercase tracking-widest text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Coming up</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-bold tabular-nums">
                    {comingUpItems.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setComingUpSettingsOpen(true)}
                  title="Coming up settings"
                  aria-label="Coming up settings"
                  className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              </div>
              {comingUpItems.length === 0 ? (
                calendarLoading ? (
                  <div data-calendar-loading="coming-up" className="text-xs text-slate-400 py-0.5">
                    Loading calendar...
                  </div>
                ) : calendarError ? (
                  <button
                    type="button"
                    data-calendar-error="coming-up"
                    onClick={onRetryCalendar}
                    className="text-left text-xs text-amber-300 hover:text-amber-200 underline py-0.5 cursor-pointer"
                  >
                    {calendarError}
                  </button>
                ) : (
                  <div className="space-y-1 py-0.5 text-xs text-slate-400">
                    <div>Nothing in the {cuFiltered.window.label}</div>
                    {cuFiltered.nextBeyondWindow && !hideAllDetails && (
                      <div className="text-[11px] text-slate-300">
                        Next: {cuFiltered.nextBeyondWindow.dateKey} {cuFiltered.nextBeyondWindow.title}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setComingUpSettingsOpen(true)}
                      className="text-[11px] font-bold text-blue-300 hover:text-blue-200 underline cursor-pointer"
                    >
                      Widen range
                    </button>
                  </div>
                )
              ) : hideAllDetails ? (
                <button
                  type="button"
                  onClick={() => router.push("/?page=type-health-records&tab=appointments", { scroll: false })}
                  className="w-full text-left py-1 text-xs font-semibold text-emerald-200 hover:text-white flex items-center gap-2 cursor-pointer"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                  <span className="truncate">
                    {comingUpItems.length}{" "}
                    {comingUpItems.length === 1 ? "upcoming item" : "upcoming items"} (details hidden)
                  </span>
                </button>
              ) : (
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2 pb-0.5">
                    <button
                      type="button"
                      onClick={() => setComingUpSettingsOpen(true)}
                      className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 underline cursor-pointer truncate"
                      title="Customize Coming up window, sources and display"
                    >
                      {cuFiltered.autoExpandedLabel
                        ? `${cuFiltered.window.label.charAt(0).toUpperCase()}${cuFiltered.window.label.slice(1)} (auto-expanded from ${comingUpSettings.amount}${comingUpSettings.unit.charAt(0)})`
                        : `${cuFiltered.window.label.charAt(0).toUpperCase()}${cuFiltered.window.label.slice(1)}`}
                    </button>
                  </div>
                  {visibleComingUp.map((ap) => {
                    const isSoon48h = comingUpSettings.highlight48h && ap.daysUntil >= 0 && ap.daysUntil <= 2
                    return (
                      <button
                        key={`${ap.source}-${ap.id}`}
                        type="button"
                        onClick={() => {
                          const target = getOpenTarget({
                            id: ap.id,
                            source: ap.source,
                            isAppointment: ap.source === "health",
                          })
                          router.push(target.route, { scroll: false })
                        }}
                        className={`w-full min-h-[30px] px-1.5 py-1 rounded-lg hover:bg-white/5 text-left text-xs font-semibold flex items-center gap-2 min-w-0 transition-colors cursor-pointer ${
                          isSoon48h ? "bg-amber-500/10 border border-amber-400/25" : ""
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            ap.source === "health"
                              ? "bg-emerald-400"
                              : ap.source === "home"
                                ? "bg-amber-400"
                                : ap.source === "local"
                                  ? "bg-teal-400"
                                  : "bg-cyan-400"
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate text-slate-100 flex-1">{ap.compactLine}</span>
                        {comingUpSettings.showRelativeDays && ap.daysUntil >= 0 && (
                          <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                            {ap.daysUntil === 0 ? "today" : `in ${ap.daysUntil}d`}
                          </span>
                        )}
                      </button>
                    )
                  })}
                  {comingUpItems.length > maxCount && (
                    <button
                      type="button"
                      onClick={() => setComingUpExpanded((v) => !v)}
                      className="self-start px-1.5 py-0.5 text-[11px] font-bold text-blue-300 hover:text-blue-200 hover:underline cursor-pointer"
                    >
                      {comingUpExpanded ? "Show less" : `+${comingUpItems.length - maxCount} more`}
                    </button>
                  )}
                  {calendarLoading && (
                    <div data-calendar-loading="coming-up" className="px-1.5 py-0.5 text-[11px] text-slate-400">
                      Loading calendar...
                    </div>
                  )}
                  {calendarError && (
                    <button
                      type="button"
                      data-calendar-error="coming-up"
                      onClick={onRetryCalendar}
                      className="self-start px-1.5 py-0.5 text-[11px] text-amber-300 hover:text-amber-200 underline cursor-pointer"
                    >
                      {calendarError}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {comingUpSettingsOpen && (
        <ComingUpSettingsModal
          settings={comingUpSettings}
          onChange={(next) => {
            setComingUpSettings(next)
            saveComingUpSettings(next)
          }}
          onClose={() => setComingUpSettingsOpen(false)}
        />
      )}

      {/* ADMIN-ONLY USER ACTIVITY & NOTES PANEL (renders nothing for non-admins, zero queries on open) */}
      <AdminUsersPanel userEmail={user?.email} />

      {/* CUSTOM INSIGHTS WIDGETS (default collapsed, zero queries on open) */}
      <InsightsSection
        records={records}
        hideAllDetails={hideAllDetails}
        isAdmin={isAdminOwner}
        isAppEnabled={isAppEnabledForAccess}
        onOpenHelp={onOpenHelp}
      />

      {/* SECTION 1: CORE APPS (on top) */}
      {visibleCore.length > 0 && (
        <section data-tour-section="core-apps" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <HealthTooltip content="Your primary apps. Related tools live inside each tile's Menu dropdown. Reorder or move apps between Core Apps and Quick Tools in Settings.">
              <button
                type="button"
                onClick={() => updateSections((p) => ({ ...p, core: !p.core }))}
                className="min-h-[40px] flex items-center gap-2 text-left cursor-pointer"
              >
                {sectionsOpen.core ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                <h3 className="text-sm font-black uppercase tracking-wider text-white">Core Apps</h3>
                <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-[11px] font-bold text-blue-300">
                  {visibleCore.length}
                </span>
              </button>
            </HealthTooltip>
          </div>
          {sectionsOpen.core && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleCore.map((id) => renderTile(id))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: QUICK TOOLS (below Core Apps) */}
      {visibleQuick.length > 0 && (
        <section data-tour-section="quick-tools" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <HealthTooltip content="Everyday companion tools and utilities. Move any app between Quick Tools and Core Apps in Settings → Apps Order & Visibility.">
              <button
                type="button"
                onClick={() => updateSections((p) => ({ ...p, quick: !p.quick }))}
                className="min-h-[40px] flex items-center gap-2 text-left cursor-pointer"
              >
                {sectionsOpen.quick ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                <h3 className="text-sm font-black uppercase tracking-wider text-white">Quick Tools</h3>
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-bold text-slate-300">
                  {visibleQuick.length}
                </span>
              </button>
            </HealthTooltip>
          </div>
          {sectionsOpen.quick && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleQuick.map((id) => renderTile(id))}
            </div>
          )}
        </section>
      )}

      {/* HIDDEN TILES ROW (so no app is ever unreachable) */}
      {hiddenTilesList.length > 0 && (
        <div className="p-2.5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => setShowHiddenTilesRow((v) => !v)}
            className="text-xs font-bold text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" /> Hidden tiles ({hiddenTilesList.length})
            {showHiddenTilesRow ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          {showHiddenTilesRow && (
            <div className="flex flex-wrap gap-1.5">
              {hiddenTilesList.map((hid) => (
                <button
                  key={hid}
                  type="button"
                  onClick={() => onOpenTile(hid)}
                  className="min-h-[36px] px-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className={TILE_VISUALS[hid].accent}>{TILE_VISUALS[hid].icon}</span>
                  <span>{DASHBOARD_TILE_LABELS[hid]}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DASHBOARD SETTINGS MODAL (sticky header with visible X, scrollable middle only) */}
      {settingsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setSettingsModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Dashboard Layout & Privacy Settings"
            className="w-full max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[88dvh] rounded-t-2xl sm:rounded-2xl bg-slate-900 border border-slate-700 flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 sticky top-0 z-10 px-4 py-3 border-b border-slate-800 bg-slate-950/95 flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-white truncate">Dashboard Layout &amp; Privacy Settings</h3>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                aria-label="Close Dashboard Settings"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 custom-scrollbar">
              <DashboardSettingsPanel
                userId={user?.id}
                isNarrowScreen={isNarrowScreen}
              />
            </div>
          </div>
        </div>
      )}
      {isOwnerAdmin && (
        <ShowcaseAdminSettingsModal
          open={Boolean(showcaseAdminPage)}
          focusPage={showcaseAdminPage || undefined}
          onClose={() => setShowcaseAdminPage(null)}
          onOpenPage={(p) => router.push(`/${p}`)}
        />
      )}
    </div>
  )
}
