"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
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
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Database,
  Dumbbell,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  FlaskConical,
  Globe,
  Heart,
  HelpCircle,
  Hospital,
  Image,
  Key,
  Lock,
  Mail,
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
  useDashboardSettings,
  type DashboardTileId,
} from "@/lib/dashboard-settings"
import { computeTileQuickView } from "@/lib/dashboard-quick-views"
import { DashboardSettingsPanel } from "./DashboardSettingsPanel"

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
  "type-vehicles": { icon: <Car className="h-5 w-5" />, accent: "text-blue-400", badgeBg: "bg-blue-500/15 text-blue-300 border-blue-500/30", helpId: "mobility" },
  "type-business": { icon: <Briefcase className="h-5 w-5" />, accent: "text-orange-400", badgeBg: "bg-orange-500/15 text-orange-300 border-orange-500/30", helpId: "finance" },
  "type-clients": { icon: <Users className="h-5 w-5" />, accent: "text-indigo-400", badgeBg: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", helpId: "finance" },
  "type-digital-life": { icon: <Globe className="h-5 w-5" />, accent: "text-pink-400", badgeBg: "bg-pink-500/15 text-pink-300 border-pink-500/30", helpId: "social" },
  "type-diary": { icon: <Book className="h-5 w-5" />, accent: "text-rose-400", badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30", helpId: "social" },
  "type-goals": { icon: <Target className="h-5 w-5" />, accent: "text-teal-400", badgeBg: "bg-teal-500/15 text-teal-300 border-teal-500/30", helpId: "goals" },
  "type-habits": { icon: <Activity className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "goals" },
  "type-tasks": { icon: <CheckCircle2 className="h-5 w-5" />, accent: "text-blue-400", badgeBg: "bg-blue-500/15 text-blue-300 border-blue-500/30", helpId: "goals" },
  "type-media": { icon: <Image className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "media" },
  "type-travel": { icon: <Plane className="h-5 w-5" />, accent: "text-indigo-400", badgeBg: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", helpId: "mobility" },
  "type-sticky-notes": { icon: <StickyNote className="h-5 w-5" />, accent: "text-amber-300", badgeBg: "bg-amber-500/15 text-amber-200 border-amber-500/30", helpId: "sticky-notes" },
  "type-secure-notes": { icon: <FileText className="h-5 w-5" />, accent: "text-purple-300", badgeBg: "bg-purple-500/15 text-purple-200 border-purple-500/30", helpId: "passwords" },
  "type-budget": { icon: <PieChart className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "finance" },
  "type-bills": { icon: <CreditCard className="h-5 w-5" />, accent: "text-amber-400", badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30", helpId: "finance" },
  "type-assets": { icon: <Box className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "finance" },
  "security-audit": { icon: <Shield className="h-5 w-5" />, accent: "text-rose-400", badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30", helpId: "passwords" },
}

interface TileSubmenuItem {
  id: string
  label: string
  icon: React.ReactNode
}

const TILE_SUBMENU_ITEMS: Partial<Record<DashboardTileId, TileSubmenuItem[]>> = {
  passwords: [
    { id: "passwords", label: "Passwords", icon: <Key className="h-3.5 w-3.5 text-purple-400" /> },
    { id: "generate-password", label: "Generate Password", icon: <Wand2 className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "security-audit", label: "Security Audit", icon: <Shield className="h-3.5 w-3.5 text-rose-400" /> },
    { id: "favorites", label: "Favorites", icon: <Star className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "trash", label: "Deleted", icon: <Trash className="h-3.5 w-3.5 text-slate-400" /> },
    { id: "type-secure-notes", label: "Secure Notes", icon: <FileText className="h-3.5 w-3.5 text-purple-300" /> },
  ],
  "financial-cards": [
    { id: "type-payment-cards", label: "Payment Cards", icon: <CreditCard className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "type-assets", label: "Asset Ledger", icon: <Box className="h-3.5 w-3.5 text-cyan-400" /> },
    { id: "type-bills", label: "Smart Bill Tracker", icon: <CreditCard className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "type-budget", label: "Budget Manager", icon: <PieChart className="h-3.5 w-3.5 text-emerald-400" /> },
  ],
  "type-vehicles": [
    { id: "type-vehicles", label: "Vehicle Profiles", icon: <Car className="h-3.5 w-3.5 text-blue-400" /> },
    { id: "type-vehicle-docs", label: "Registration & Docs", icon: <FileText className="h-3.5 w-3.5 text-sky-400" /> },
    { id: "type-maintenance", label: "Maintenance Logs", icon: <Wrench className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "type-travel", label: "Travel Hub", icon: <Plane className="h-3.5 w-3.5 text-indigo-400" /> },
  ],
  "type-business": [
    { id: "type-business", label: "Business Hub", icon: <Briefcase className="h-3.5 w-3.5 text-orange-400" /> },
    { id: "type-clients", label: "Client Records", icon: <Users className="h-3.5 w-3.5 text-indigo-400" /> },
  ],
  "type-digital-life": [
    { id: "type-digital-life", label: "Online Presence", icon: <Globe className="h-3.5 w-3.5 text-pink-400" /> },
    { id: "type-social", label: "Social Media", icon: <Smartphone className="h-3.5 w-3.5 text-violet-400" /> },
    { id: "type-social-audit", label: "Social Media Security Audit", icon: <Shield className="h-3.5 w-3.5 text-rose-400" /> },
    { id: "type-diary", label: "My Diary", icon: <Book className="h-3.5 w-3.5 text-rose-300" /> },
    { id: "type-subscriptions", label: "Subscription Manager", icon: <Zap className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "type-secure-notes", label: "Secure Notes", icon: <FileText className="h-3.5 w-3.5 text-purple-300" /> },
    { id: "type-sticky-notes", label: "Sticky Notes", icon: <StickyNote className="h-3.5 w-3.5 text-amber-300" /> },
  ],
  "type-goals": [
    { id: "type-goals", label: "Goals & Timeline", icon: <Target className="h-3.5 w-3.5 text-teal-400" /> },
    { id: "type-habits", label: "Habit Stack Builder", icon: <Activity className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "type-tasks", label: "Task Architect", icon: <CheckCircle2 className="h-3.5 w-3.5 text-blue-400" /> },
  ],
  "type-app-dev-journal": [
    { id: "type-app-dev-journal", label: "App Dev Journal", icon: <BookOpen className="h-3.5 w-3.5 text-violet-400" /> },
    { id: "type-ag-tracker", label: "AG Account Tracker", icon: <BarChart3 className="h-3.5 w-3.5 text-cyan-400" /> },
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
    { id: "type-health-ai", label: "Dr. AI", icon: <Sparkles className="h-3.5 w-3.5 text-amber-300" /> },
    { id: "type-vitals", label: "Vitals", icon: <Heart className="h-3.5 w-3.5 text-rose-400" /> },
    { id: "type-lab-results", label: "Lab Results", icon: <FlaskConical className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "type-health-diary", label: "Health Diary", icon: <FileText className="h-3.5 w-3.5 text-teal-400" /> },
    { id: "type-energy-mood", label: "Energy & Mood", icon: <Zap className="h-3.5 w-3.5 text-amber-400" /> },
    { id: "type-health-portals", label: "Health Portals", icon: <Globe className="h-3.5 w-3.5 text-blue-400" /> },
    { id: "type-doctors", label: "My Doctors", icon: <Users className="h-3.5 w-3.5 text-cyan-400" /> },
    { id: "type-medical", label: "Health Insurance", icon: <Shield className="h-3.5 w-3.5 text-emerald-400" /> },
    { id: "type-gdft", label: "Gym Day Fit Tracker", icon: <Dumbbell className="h-3.5 w-3.5 text-emerald-400" /> },
  ],
}

interface DashboardTileGridProps {
  records: any[]
  securitySettings: Record<string, any>
  onOpenTile: (tileId: string) => void
  onOpenHelp?: (topicId?: string) => void
  calendarNext7?: Array<{ id: string; summary?: string }>
  calendarCacheLoaded?: boolean
  dbCount?: number
  journalCount?: number
}

export function DashboardTileGrid({
  records,
  securitySettings,
  onOpenTile,
  onOpenHelp,
  calendarNext7,
  calendarCacheLoaded,
  dbCount,
  journalCount,
}: DashboardTileGridProps) {
  const { user } = useAuth()
  const { settings, updateSettings } = useDashboardSettings(user?.id)

  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [hideAllDetails, setHideAllDetails] = useState(false)
  const [sectionsOpen, setSectionsOpen] = useState<{ native: boolean; external: boolean }>({
    native: settings.defaultNativeOpen,
    external: settings.defaultExternalOpen,
  })
  const [showHiddenTilesRow, setShowHiddenTilesRow] = useState(false)
  const [openSubmenuTileId, setOpenSubmenuTileId] = useState<DashboardTileId | null>(null)
  const [isNarrowScreen, setIsNarrowScreen] = useState(false)
  const [favBarWidth, setFavBarWidth] = useState(1024)
  const gridContainerRef = useRef<HTMLDivElement | null>(null)
  const favBarRef = useRef<HTMLDivElement | null>(null)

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

  // Close open tile submenu on outside click or Escape
  useEffect(() => {
    if (!openSubmenuTileId) return
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (target && target.closest(`[data-tile-submenu="${openSubmenuTileId}"]`)) return
      setOpenSubmenuTileId(null)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenSubmenuTileId(null)
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [openSubmenuTileId])

  // Hydrate per-device states after mount (no hydration mismatch)
  useEffect(() => {
    try {
      setHideAllDetails(localStorage.getItem(DASH_HIDE_ALL_LS_KEY) === "true")
      if (settings.rememberCollapse) {
        const rawSec = localStorage.getItem(DASH_SECTIONS_LS_KEY)
        if (rawSec) {
          const parsed = JSON.parse(rawSec)
          setSectionsOpen({
            native: parsed.native !== false,
            external: parsed.external !== false,
          })
        }
      }
    } catch {}
  }, [settings.rememberCollapse])

  const favorites = useMemo(() => settings.favorites || [], [settings.favorites])

  const toggleHideAll = () => {
    setHideAllDetails((prev) => {
      const next = !prev
      try {
        localStorage.setItem(DASH_HIDE_ALL_LS_KEY, String(next))
      } catch {}
      return next
    })
  }

  const updateSections = (updater: (p: { native: boolean; external: boolean }) => { native: boolean; external: boolean }) => {
    setSectionsOpen((prev) => {
      const next = updater(prev)
      if (settings.rememberCollapse) {
        try {
          localStorage.setItem(DASH_SECTIONS_LS_KEY, JSON.stringify(next))
        } catch {}
      }
      return next
    })
  }

  const toggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    updateSettings((prev) => {
      const cur = prev.favorites || []
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
      return { ...prev, favorites: next }
    })
  }

  const hiddenSet = useMemo(() => new Set(settings.hiddenTiles), [settings.hiddenTiles])
  const visibleNative = useMemo(
    () => settings.nativeOrder.filter((id) => !hiddenSet.has(id)),
    [settings.nativeOrder, hiddenSet]
  )
  const visibleExternal = useMemo(
    () => settings.externalOrder.filter((id) => !hiddenSet.has(id)),
    [settings.externalOrder, hiddenSet]
  )

  const allOpen = sectionsOpen.native && sectionsOpen.external

  // Memoize quick views for all visible tiles (zero extra Supabase queries)
  const quickViews = useMemo(() => {
    const map: Record<string, ReturnType<typeof computeTileQuickView>> = {}
    const extras = { calendarNext7, calendarCacheLoaded, dbCount, journalCount }
    for (const id of [...visibleNative, ...visibleExternal]) {
      map[id] = computeTileQuickView(id, records, settings, hideAllDetails, extras)
    }
    return map
  }, [visibleNative, visibleExternal, records, settings, hideAllDetails, calendarNext7, calendarCacheLoaded, dbCount, journalCount])

  const favoriteTiles = useMemo(
    () => favorites.filter((id): id is DashboardTileId => id in TILE_VISUALS),
    [favorites]
  )
  // Smart Auto: compact 40px round icon-only chips on narrow screens (<640px) or when named chips would exceed 1 row
  const estimatedNamesWidth = useMemo(
    () =>
      favoriteTiles.reduce(
        (acc, fid) => acc + Math.max(92, DASHBOARD_TILE_LABELS[fid].length * 7.5 + 48) + 6,
        0
      ),
    [favoriteTiles]
  )
  const favIconOnly =
    settings.favoritesStyle === "icons" ||
    (settings.favoritesStyle === "auto" && (isNarrowScreen || estimatedNamesWidth > Math.max(260, favBarWidth - 20)))
  const hiddenTilesList = useMemo(
    () =>
      [...settings.nativeOrder, ...settings.externalOrder].filter((id) => hiddenSet.has(id)),
    [settings.nativeOrder, settings.externalOrder, hiddenSet]
  )

  const renderTile = (id: DashboardTileId) => {
    const vis = TILE_VISUALS[id]
    const qv = quickViews[id]
    const label = DASHBOARD_TILE_LABELS[id]
    const isLocked = Boolean(securitySettings?.[id]?.isLocked)
    const isFav = favorites.includes(id)
    const subItems = TILE_SUBMENU_ITEMS[id]
    const isSubmenuOpen = openSubmenuTileId === id

    return (
      <div
        key={id}
        data-tile-submenu={id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenTile(id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onOpenTile(id)
          }
        }}
        className={`group relative ${isSubmenuOpen ? "z-30 border-blue-500/50" : "z-0"} rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-blue-500/40 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 transition-all cursor-pointer select-none shadow-lg`}
      >
        {/* Faint watermark icon clipped strictly inside the box */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          <div className={`absolute -right-3 -bottom-3 opacity-[0.06] scale-[3.2] ${vis.accent}`}>
            {vis.icon}
          </div>
        </div>

        {/* Top row: icon + name + badge + star + help */}
        <div className="flex items-start justify-between gap-2 relative z-10">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`h-9 w-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 ${vis.accent}`}>
              {vis.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-black text-white truncate">{label}</h3>
                {isLocked && <Lock className="h-3 w-3 text-amber-400 shrink-0" />}
              </div>
              {!settings.compactTiles && (
                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 truncate">
                  {qv.sectionLabel}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider ${vis.badgeBg}`}>
              {qv.badge}
            </span>
            <HealthTooltip content={isFav ? `Unpin ${label} from Favorites` : `Pin ${label} to top Favorites bar`}>
              <button
                type="button"
                onClick={(e) => toggleFavorite(id, e)}
                aria-label={isFav ? `Unpin ${label}` : `Pin ${label}`}
                className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <Star className={`h-3.5 w-3.5 ${isFav ? "text-amber-400 fill-amber-400" : "text-slate-500 hover:text-slate-300"}`} />
              </button>
            </HealthTooltip>
            {onOpenHelp && (
              <HealthTooltip content={`Open ${label} help guide`}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenHelp(vis.helpId)
                  }}
                  aria-label={`${label} Help`}
                  className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </button>
              </HealthTooltip>
            )}
          </div>
        </div>

        {/* Middle: Highlighted subheading + up to 3 short data lines (hidden in compactTiles mode) */}
        {!settings.compactTiles && (
          <div className="relative z-10 space-y-1 min-h-[54px]">
            <div className={`text-[9px] font-black uppercase tracking-widest ${vis.accent}`}>{qv.subheading}</div>
            {qv.lines.length === 0 ? (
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

        {/* Bottom row: Large number left + optional submenu dropdown trigger + OPEN HUB right */}
        <div className="relative z-10 flex items-center justify-between gap-2 pt-1 border-t border-white/5">
          <div className="text-2xl font-black tracking-tight text-white leading-none">{qv.bigNumber}</div>
          <div className="flex items-center gap-2 shrink-0">
            {subItems && subItems.length > 0 && (
              <HealthTooltip content={`Show ${label} sub-menu items`}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setOpenSubmenuTileId((cur) => (cur === id ? null : id))
                  }}
                  aria-expanded={isSubmenuOpen}
                  aria-haspopup="menu"
                  aria-label={`${label} sub-menu`}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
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
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-blue-300 group-hover:text-blue-200">
              OPEN HUB <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>

        {/* Floating dropdown menu (only mounts when opened; never disturbs box structure when closed) */}
        {isSubmenuOpen && subItems && (
          <div
            role="menu"
            onClick={(e) => e.stopPropagation()}
            className="absolute left-2.5 right-2.5 top-full mt-1.5 z-40 rounded-xl bg-slate-950/98 border border-slate-700/90 shadow-2xl p-1.5 max-h-64 overflow-y-auto backdrop-blur-md space-y-0.5"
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
            {subItems.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenSubmenuTileId(null)
                  onOpenTile(item.id)
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div ref={gridContainerRef} className="space-y-4 w-full max-w-full overflow-x-clip">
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
            onToggle={() => updateSections(() => ({ native: !allOpen, external: !allOpen }))}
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

      {/* COMPACT FAVORITES BAR */}
      <div
        ref={favBarRef}
        className="p-2.5 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 inline-flex items-center gap-1 shrink-0">
            <Star className="h-3.5 w-3.5 fill-amber-400" /> Favorites
          </span>
        </div>

        {/* Favorites chips row (max 2 rows on phone with 6 favorites; 40px round colored chips in compact mode) */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {favoriteTiles.length === 0 ? (
            <span className="text-[11px] text-slate-500">Tap the star on any tile or open Settings to add favorites.</span>
          ) : (
            favoriteTiles.map((fid) => (
              <HealthTooltip key={fid} content={DASHBOARD_TILE_LABELS[fid]}>
                <button
                  type="button"
                  onClick={() => onOpenTile(fid)}
                  title={DASHBOARD_TILE_LABELS[fid]}
                  aria-label={DASHBOARD_TILE_LABELS[fid]}
                  className={
                    favIconOnly
                      ? `h-10 w-10 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/15 inline-flex items-center justify-center cursor-pointer transition-transform active:scale-95`
                      : `min-h-[40px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors`
                  }
                >
                  <span className={TILE_VISUALS[fid].accent}>{TILE_VISUALS[fid].icon}</span>
                  {!favIconOnly && <span>{DASHBOARD_TILE_LABELS[fid]}</span>}
                </button>
              </HealthTooltip>
            ))
          )}
        </div>
      </div>

      {/* SECTION 1: NATIVE APPS */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => updateSections((p) => ({ ...p, native: !p.native }))}
            className="min-h-[40px] flex items-center gap-2 text-left cursor-pointer"
          >
            {sectionsOpen.native ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
            <h3 className="text-sm font-black uppercase tracking-wider text-white">Native Apps</h3>
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-bold text-slate-300">
              {visibleNative.length}
            </span>
          </button>
        </div>
        {sectionsOpen.native && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleNative.map((id) => renderTile(id))}
          </div>
        )}
      </section>

      {/* SECTION 2: EXTERNAL APPS */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => updateSections((p) => ({ ...p, external: !p.external }))}
            className="min-h-[40px] flex items-center gap-2 text-left cursor-pointer"
          >
            {sectionsOpen.external ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
            <h3 className="text-sm font-black uppercase tracking-wider text-white">External Apps</h3>
            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-[11px] font-bold text-blue-300">
              {visibleExternal.length}
            </span>
          </button>
        </div>
        {sectionsOpen.external && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleExternal.map((id) => renderTile(id))}
          </div>
        )}
      </section>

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
    </div>
  )
}
