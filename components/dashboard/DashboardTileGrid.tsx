"use client"

import React, { useState, useEffect, useMemo } from "react"
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Book,
  BookOpen,
  Box,
  Briefcase,
  Calendar as CalendarIcon,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Database,
  Dumbbell,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Heart,
  HelpCircle,
  Image,
  Key,
  Lock,
  PieChart,
  Plane,
  Settings,
  Shield,
  Star,
  StickyNote,
  Target,
  Users,
  X,
  Zap,
} from "lucide-react"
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
  "type-sticky-notes": { icon: <StickyNote className="h-5 w-5" />, accent: "text-amber-300", badgeBg: "bg-amber-500/15 text-amber-200 border-amber-500/30", helpId: "social" },
  "type-secure-notes": { icon: <FileText className="h-5 w-5" />, accent: "text-purple-300", badgeBg: "bg-purple-500/15 text-purple-200 border-purple-500/30", helpId: "passwords" },
  "type-budget": { icon: <PieChart className="h-5 w-5" />, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", helpId: "finance" },
  "type-bills": { icon: <CreditCard className="h-5 w-5" />, accent: "text-amber-400", badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30", helpId: "finance" },
  "type-assets": { icon: <Box className="h-5 w-5" />, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", helpId: "finance" },
  "security-audit": { icon: <Shield className="h-5 w-5" />, accent: "text-rose-400", badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30", helpId: "passwords" },
}

interface DashboardTileGridProps {
  records: any[]
  securitySettings: Record<string, any>
  onOpenTile: (tileId: DashboardTileId) => void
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
  const { settings } = useDashboardSettings(user?.id)

  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [hideAllDetails, setHideAllDetails] = useState(false)
  const [sectionsOpen, setSectionsOpen] = useState<{ native: boolean; external: boolean }>({
    native: settings.defaultNativeOpen,
    external: settings.defaultExternalOpen,
  })
  const [favorites, setFavorites] = useState<string[]>([])
  const [editingFavOrder, setEditingFavOrder] = useState(false)
  const [dragFavId, setDragFavId] = useState<string | null>(null)
  const [showHiddenTilesRow, setShowHiddenTilesRow] = useState(false)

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
      const rawFav = localStorage.getItem("hub_pinned_shortcuts")
      if (rawFav) {
        const parsed = JSON.parse(rawFav)
        if (Array.isArray(parsed)) setFavorites(parsed)
      }
    } catch {}
  }, [settings.rememberCollapse])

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

  const persistFavorites = (next: string[]) => {
    setFavorites(next)
    try {
      localStorage.setItem("hub_pinned_shortcuts", JSON.stringify(next))
    } catch {}
  }

  const toggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id]
    persistFavorites(next)
  }

  const moveFavorite = (fid: string, dir: -1 | 1) => {
    const idx = favorites.indexOf(fid)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= favorites.length) return
    const next = [...favorites]
    const [m] = next.splice(idx, 1)
    next.splice(target, 0, m)
    persistFavorites(next)
  }

  const dropFavorite = (targetId: string) => {
    if (!dragFavId || dragFavId === targetId) return
    const from = favorites.indexOf(dragFavId)
    const to = favorites.indexOf(targetId)
    if (from < 0 || to < 0) return
    const next = [...favorites]
    const [m] = next.splice(from, 1)
    next.splice(to, 0, m)
    persistFavorites(next)
    setDragFavId(null)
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
  const favIconOnly =
    settings.favoritesStyle === "icons" ||
    (settings.favoritesStyle === "auto" && favoriteTiles.length > 8)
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

    return (
      <div
        key={id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenTile(id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onOpenTile(id)
          }
        }}
        className="group relative overflow-hidden rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-blue-500/40 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 transition-all cursor-pointer select-none shadow-lg"
      >
        {/* Faint watermark icon */}
        <div className={`pointer-events-none absolute -right-3 -bottom-3 opacity-[0.06] scale-[3.2] ${vis.accent}`}>
          {vis.icon}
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

        {/* Bottom row: Large number left + OPEN HUB button right */}
        <div className="relative z-10 flex items-end justify-between pt-1 border-t border-white/5">
          <div className="text-2xl font-black tracking-tight text-white leading-none">{qv.bigNumber}</div>
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-blue-300 group-hover:text-blue-200">
            OPEN HUB <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 w-full max-w-full overflow-x-hidden">
      {/* FAVORITES BAR ACROSS TOP OF DASHBOARD (replaces sidebar Quick Access) */}
      <div className="p-2.5 rounded-2xl bg-slate-900/80 border border-white/10 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 inline-flex items-center gap-1 pr-1">
            <Star className="h-3 w-3 fill-amber-400" /> Favorites
          </span>
          {favoriteTiles.length === 0 ? (
            <span className="text-[11px] text-slate-500">Tap the star on any tile to pin it here.</span>
          ) : (
            favoriteTiles.map((fid, idx) => (
              <div
                key={fid}
                draggable
                onDragStart={() => setDragFavId(fid)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => dropFavorite(fid)}
                className="inline-flex items-center gap-0.5"
              >
                {editingFavOrder && (
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveFavorite(fid, -1)}
                    aria-label={`Move ${DASHBOARD_TILE_LABELS[fid]} left`}
                    className="h-7 w-6 rounded bg-slate-800 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                )}
                <HealthTooltip content={`Open ${DASHBOARD_TILE_LABELS[fid]}`}>
                  <button
                    type="button"
                    onClick={() => onOpenTile(fid)}
                    aria-label={DASHBOARD_TILE_LABELS[fid]}
                    className={`min-h-[38px] ${favIconOnly ? "min-w-[38px] px-2" : "px-2.5"} rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                  >
                    <span className={TILE_VISUALS[fid].accent}>{TILE_VISUALS[fid].icon}</span>
                    {!favIconOnly && <span>{DASHBOARD_TILE_LABELS[fid]}</span>}
                  </button>
                </HealthTooltip>
                {editingFavOrder && (
                  <button
                    type="button"
                    disabled={idx === favoriteTiles.length - 1}
                    onClick={() => moveFavorite(fid, 1)}
                    aria-label={`Move ${DASHBOARD_TILE_LABELS[fid]} right`}
                    className="h-7 w-6 rounded bg-slate-800 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))
          )}
          {favoriteTiles.length > 1 && (
            <button
              type="button"
              onClick={() => setEditingFavOrder((v) => !v)}
              className={`min-h-[32px] px-2 rounded-lg text-[10px] font-bold cursor-pointer ${
                editingFavOrder ? "bg-blue-600 text-white" : "bg-white/5 text-slate-400 hover:text-white"
              }`}
            >
              {editingFavOrder ? "Done" : "Edit order"}
            </button>
          )}
        </div>

        {/* Dashboard quick controls: Hide all details + CollapseAll + Dashboard Settings */}
        <div className="flex items-center gap-1.5 shrink-0">
          <HealthTooltip content={hideAllDetails ? "Show tile quick-view details" : "Hide all tile details (privacy mode)"}>
            <button
              type="button"
              onClick={toggleHideAll}
              aria-label={hideAllDetails ? "Show all details" : "Hide all details"}
              className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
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

          <HealthTooltip content="Customize Dashboard tiles, layout, and privacy">
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              aria-label="Dashboard Settings"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <Settings className="h-4 w-4 text-blue-400" />
            </button>
          </HealthTooltip>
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

      {/* DASHBOARD SETTINGS MODAL */}
      {settingsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3" onClick={() => setSettingsModalOpen(false)}>
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black text-white">Dashboard Layout &amp; Privacy Settings</h3>
              <button type="button" onClick={() => setSettingsModalOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <DashboardSettingsPanel userId={user?.id} />
          </div>
        </div>
      )}
    </div>
  )
}
