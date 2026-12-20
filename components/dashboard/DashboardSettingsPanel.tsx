"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  HelpCircle,
  Plus,
  RotateCcw,
  Search,
  Star,
  X,
} from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { ModuleIcon } from "@/components/module-icon"
import { useAuth } from "@/components/auth-provider"
import { AdminUsersSettingsFields } from "./AdminUsersSettingsFields"
import { AdminHelpPanel } from "./AdminHelpPanel"
import {
  ADMIN_DISPLAY_PREFS_EVENT,
  getDefaultAdminDisplayPrefs,
  isAdminPanelEmail,
  loadAdminDisplayPrefs,
  loadCachedAdminSummary,
  loadPanelEgressStats,
  saveAdminDisplayPrefs,
  type AdminDisplayPrefs,
} from "@/lib/admin-activity-tracker"
import {
  getAllTourAppOptions,
  isShowTourOnFirstSignIn,
  setShowTourOnFirstSignIn,
  triggerGuidedTour,
} from "@/lib/guided-tour-config"
import {
  APP_ACCESS_CATALOG,
  useUserAppAccess,
} from "@/lib/user-app-access"
import {
  SYNC_STATUS_UPDATED_EVENT,
  loadAllSyncStatuses,
  loadSyncStatusSelectedApps,
  saveSyncStatusSelectedApps,
  type SyncStatusEntry,
} from "@/lib/sync-status-registry"
import {
  FAVORITABLE_PAGES,
  getGroupedFavoritablePages,
  getSubPagesForParent,
  normalizeFavoriteId,
  resolveFavoriteItem,
} from "@/lib/favoritable-pages"
import {
  ALL_DASHBOARD_TILE_IDS,
  CORE_TILE_IDS,
  DASHBOARD_TILE_LABELS,
  MERGED_APP_PARENT_MAP,
  MERGED_CHILDREN_BY_PARENT,
  QUICK_TOOL_TILE_IDS,
  SENSITIVE_TILE_IDS,
  getDefaultDashboardSettings,
  useDashboardSettings,
  type DashboardTileId,
  type VisibleDashboardTileId,
} from "@/lib/dashboard-settings"

const SETTINGS_SECTIONS_LS_KEY = "slh_dash_settings_sections_v1"

interface SortableFavoriteRowProps {
  id: string
  idx: number
  total: number
  favoriteSet: Set<string>
  onMove: (idx: number, dir: -1 | 1) => void
  onRemove: (id: string) => void
  onToggleFavorite: (id: string) => void
}

function SortableFavoriteRow({
  id,
  idx,
  total,
  favoriteSet,
  onMove,
  onRemove,
  onToggleFavorite,
}: SortableFavoriteRowProps) {
  const [subOpen, setSubOpen] = useState(false)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  }
  const fav = resolveFavoriteItem(id)
  const label = fav.label
  const subPages = useMemo(
    () => (!fav.isSubPage && !fav.isUnavailable ? getSubPagesForParent(fav.id) : []),
    [fav.id, fav.isSubPage, fav.isUnavailable]
  )
  const starredSubCount = useMemo(
    () => subPages.filter((sp) => favoriteSet.has(sp.id)).length,
    [subPages, favoriteSet]
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border text-xs transition-colors overflow-hidden ${
        isDragging
          ? "bg-slate-800 border-amber-400/60 shadow-xl"
          : fav.isUnavailable
            ? "bg-rose-950/30 border-rose-500/35"
            : "bg-slate-950 border-slate-800"
      }`}
    >
      <div className="p-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Drag to reorder ${fav.tooltip}`}
            className="h-9 w-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <ModuleIcon id={fav.iconId} size={18} />
          <div className="min-w-0 flex-1">
            <div className={`font-semibold truncate ${fav.isUnavailable ? "text-rose-200" : "text-white"}`}>
              {label}
            </div>
            {fav.isSubPage && fav.parentLabel && (
              <div className="text-[10px] text-slate-400 truncate">{fav.parentLabel} &gt; {label}</div>
            )}
            {fav.isUnavailable && (
              <div className="text-[10px] text-rose-300 truncate">Removed or renamed ({id})</div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {subPages.length > 0 && (
            <HealthTooltip
              content={
                subOpen
                  ? `Hide ${label} sub-items`
                  : `Show ${subPages.length} ${label} sub-items to individually favorite`
              }
            >
              <button
                type="button"
                onClick={() => setSubOpen((v) => !v)}
                aria-expanded={subOpen}
                aria-label={`${subOpen ? "Hide" : "Show"} ${label} sub-items`}
                className={`h-8 px-2 rounded-lg border inline-flex items-center gap-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                  subOpen
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                    : starredSubCount > 0
                      ? "bg-slate-800/90 border-amber-500/30 text-amber-200 hover:bg-slate-700"
                      : "bg-slate-800/80 border-slate-700/80 text-slate-300 hover:bg-slate-700 hover:text-white"
                }`}
              >
                {subOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">Sub-items</span>
                <span className="text-[10px] opacity-85">
                  {starredSubCount > 0 ? `${starredSubCount}/${subPages.length}` : subPages.length}
                </span>
              </button>
            </HealthTooltip>
          )}
          <HealthTooltip content={`Move ${label} up`}>
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => onMove(idx, -1)}
              aria-label={`Move ${label} up`}
              className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 inline-flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </HealthTooltip>
          <HealthTooltip content={`Move ${label} down`}>
            <button
              type="button"
              disabled={idx === total - 1}
              onClick={() => onMove(idx, 1)}
              aria-label={`Move ${label} down`}
              className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 inline-flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </HealthTooltip>
          <HealthTooltip content={`Remove ${label} from Favorites`}>
            <button
              type="button"
              onClick={() => onRemove(id)}
              aria-label={`Remove ${label} from Favorites`}
              className="h-8 w-8 rounded-lg bg-amber-500/15 hover:bg-rose-500/20 border border-amber-500/30 hover:border-rose-500/40 inline-flex items-center justify-center cursor-pointer"
            >
              <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />
            </button>
          </HealthTooltip>
        </div>
      </div>

      {subOpen && subPages.length > 0 && (
        <div className="border-t border-slate-800/80 bg-slate-900/50 px-3 py-2 pl-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {subPages.map((sp) => {
              const isStarred = favoriteSet.has(sp.id)
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => onToggleFavorite(sp.id)}
                  className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    isStarred
                      ? "bg-amber-500/10 border-amber-500/35 text-amber-100 hover:bg-amber-500/15"
                      : "bg-slate-950/70 border-slate-800/80 text-slate-300 hover:bg-slate-800/70 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ModuleIcon id={sp.iconId} size={14} badge={false} />
                    <span className="text-[11px] font-medium truncate">{sp.label}</span>
                  </span>
                  <Star
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isStarred ? "text-amber-400 fill-amber-400" : "text-slate-500"
                    }`}
                  />
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

interface DashboardSettingsPanelProps {
  userId?: string | null
  isNarrowScreen?: boolean
  /** Optional broadcast from full Settings page to collapse/expand all sections together */
  externalCollapseSignal?: { seq: number; expand: boolean } | null
  /** Optional callback when user clicks Collapse all / Expand all inside the panel */
  onGlobalToggleAll?: (expand: boolean) => void
  /** Hide the panel's own Collapse/Expand button when the host page provides a unified one */
  hideToggleAllButton?: boolean
  /** Deep-link any section's ? icon directly to its Help topic */
  onOpenHelp?: (targetId?: string) => void
}

import { ComingUpSettingsFields } from "./ComingUpSettingsModal"
import { InsightsSettingsSection } from "./InsightsSettingsSection"
import {
  COMING_UP_SETTINGS_EVENT,
  getDefaultComingUpSettings,
  loadComingUpSettings,
  saveComingUpSettings,
  type ComingUpSettings,
} from "@/lib/coming-up-settings"

type SettingsSectionId = "favorites" | "display" | "privacy" | "comingUp" | "usersEgressAdmin" | "insights" | "apps"

const SECTION_HELP_IDS: Record<SettingsSectionId, string> = {
  favorites: "settings-dashboard-favorites",
  comingUp: "settings-dashboard-coming-up",
  usersEgressAdmin: "settings-users-egress-admin",
  insights: "settings-dashboard-insights",
  display: "settings-dashboard-display",
  privacy: "settings-dashboard-privacy",
  apps: "settings-dashboard-apps",
}

export function DashboardSettingsPanel({
  userId,
  isNarrowScreen = false,
  externalCollapseSignal = null,
  onGlobalToggleAll,
  hideToggleAllButton = false,
  onOpenHelp,
}: DashboardSettingsPanelProps) {
  const { user } = useAuth()
  const isAdmin = isAdminPanelEmail(user?.email)
  const { settings, updateSettings } = useDashboardSettings(userId)
  const hiddenSet = new Set(settings.hiddenTiles)

  const [adminPrefs, setAdminPrefs] = useState<AdminDisplayPrefs>(() => getDefaultAdminDisplayPrefs())
  const [adminHelpOpen, setAdminHelpOpen] = useState(false)
  const [adminLastChecked, setAdminLastChecked] = useState<string | null>(null)
  const [adminEgressStats, setAdminEgressStats] = useState(() => loadPanelEgressStats())
  const { isEnabled: isSyncAppEnabled } = useUserAppAccess(user?.id, isAdmin)
  const [syncSectionOpen, setSyncSectionOpen] = useState(false)
  const [syncSearch, setSyncSearch] = useState("")
  const [syncSelected, setSyncSelected] = useState<string[]>([])
  const [syncMap, setSyncMap] = useState<Record<string, SyncStatusEntry>>({})

  useEffect(() => {
    setSyncSelected(loadSyncStatusSelectedApps())
    setSyncMap(loadAllSyncStatuses())
    const onSyncUpd = (e: Event) => {
      const d = (e as CustomEvent<Record<string, SyncStatusEntry>>).detail
      if (d) setSyncMap(d)
    }
    window.addEventListener(SYNC_STATUS_UPDATED_EVENT, onSyncUpd)
    return () => window.removeEventListener(SYNC_STATUS_UPDATED_EVENT, onSyncUpd)
  }, [])

  const accessibleSyncApps = useMemo(
    () => APP_ACCESS_CATALOG.filter((a) => isSyncAppEnabled(a.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin, user?.id]
  )
  const filteredSyncApps = useMemo(() => {
    const q = syncSearch.trim().toLowerCase()
    return accessibleSyncApps.filter((a) => !q || a.label.toLowerCase().includes(q))
  }, [accessibleSyncApps, syncSearch])
  const selectedAccessibleSyncApps = useMemo(
    () => accessibleSyncApps.filter((a) => syncSelected.includes(a.id)),
    [accessibleSyncApps, syncSelected]
  )

  const [tourFirstSignIn, setTourFirstSignIn] = useState(true)
  const [tourAppId, setTourAppId] = useState("type-health-records")
  const tourApps = useMemo(() => getAllTourAppOptions(), [])

  useEffect(() => {
    setTourFirstSignIn(isShowTourOnFirstSignIn(userId))
  }, [userId])

  useEffect(() => {
    if (!isAdmin) return
    setAdminPrefs(loadAdminDisplayPrefs())
    setAdminLastChecked(loadCachedAdminSummary()?.asOf || null)
    setAdminEgressStats(loadPanelEgressStats())
    const onChanged = (e: Event) => {
      const d = (e as CustomEvent<AdminDisplayPrefs>).detail
      if (d) setAdminPrefs(d)
    }
    window.addEventListener(ADMIN_DISPLAY_PREFS_EVENT, onChanged)
    return () => window.removeEventListener(ADMIN_DISPLAY_PREFS_EVENT, onChanged)
  }, [isAdmin])

  const [openSections, setOpenSections] = useState<Record<SettingsSectionId, boolean>>({
    favorites: true,
    display: false,
    privacy: false,
    comingUp: false,
    usersEgressAdmin: false,
    insights: false,
    apps: false,
  })
  const [addPickerOpen, setAddPickerOpen] = useState(false)
  const [addSearch, setAddSearch] = useState("")

  // Hydrate remembered section collapse state on this device (no hydration mismatch)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_SECTIONS_LS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
          setOpenSections({
            favorites: parsed.favorites !== false,
            display: Boolean(parsed.display),
            privacy: Boolean(parsed.privacy),
            comingUp: Boolean(parsed.comingUp),
            usersEgressAdmin: Boolean(parsed.usersEgressAdmin),
            insights: Boolean(parsed.insights),
            apps: Boolean(parsed.apps),
          })
        }
      }
    } catch {}
  }, [])

  const updateOpenSections = (
    updater: (prev: Record<SettingsSectionId, boolean>) => Record<SettingsSectionId, boolean>
  ) => {
    setOpenSections((prev) => {
      const next = updater(prev)
      try {
        localStorage.setItem(SETTINGS_SECTIONS_LS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  // Obey main Settings page Collapse all / Expand all broadcast
  useEffect(() => {
    if (!externalCollapseSignal || externalCollapseSignal.seq === 0) return
    const expand = externalCollapseSignal.expand
    updateOpenSections(() => ({
      favorites: expand,
      display: expand,
      privacy: expand,
      comingUp: expand,
      usersEgressAdmin: expand,
      insights: expand,
      apps: expand,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCollapseSignal?.seq])

  const allExpanded = Object.values(openSections).every(Boolean)
  const toggleAllSections = () => {
    const nextVal = !allExpanded
    updateOpenSections(() => ({
      favorites: nextVal,
      display: nextVal,
      privacy: nextVal,
      comingUp: nextVal,
      usersEgressAdmin: nextVal,
      insights: nextVal,
      apps: nextVal,
    }))
  }

  const [comingUpSettings, setComingUpSettings] = useState<ComingUpSettings>(() => getDefaultComingUpSettings())
  useEffect(() => {
    setComingUpSettings(loadComingUpSettings())
    const onCuChanged = (e: Event) => {
      const detail = (e as CustomEvent<ComingUpSettings>).detail
      if (detail) setComingUpSettings(detail)
    }
    window.addEventListener(COMING_UP_SETTINGS_EVENT, onCuChanged)
    return () => window.removeEventListener(COMING_UP_SETTINGS_EVENT, onCuChanged)
  }, [])

  const favoriteTiles = useMemo(
    () => (settings.favorites || []).filter((id): id is string => typeof id === "string" && id.trim().length > 0),
    [settings.favorites]
  )

  const favoriteSet = useMemo(() => new Set<string>(favoriteTiles), [favoriteTiles])

  const groupedAddablePages = useMemo(() => {
    const q = addSearch.trim().toLowerCase()
    const groups = getGroupedFavoritablePages()
    if (!q) return groups
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (p) =>
            p.label.toLowerCase().includes(q) ||
            p.tooltip.toLowerCase().includes(q) ||
            p.keywords.some((k) => k.includes(q))
        ),
      }))
      .filter((g) => g.items.length > 0)
  }, [addSearch])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleFavoriteDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = favoriteTiles.indexOf(String(active.id))
    const newIndex = favoriteTiles.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    const reordered = arrayMove(favoriteTiles, oldIndex, newIndex)
    updateSettings((prev) => ({ ...prev, favorites: reordered }))
  }

  const moveFavorite = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= favoriteTiles.length) return
    const next = [...favoriteTiles]
    const [m] = next.splice(idx, 1)
    next.splice(target, 0, m)
    updateSettings((prev) => ({ ...prev, favorites: next }))
  }

  const removeFavorite = (id: string) => {
    updateSettings((prev) => ({
      ...prev,
      favorites: (prev.favorites || []).filter((x) => x !== id),
    }))
  }

  const toggleFavoriteId = (id: string) => {
    const norm = normalizeFavoriteId(id)
    if (!norm) return
    updateSettings((prev) => {
      const cur = prev.favorites || []
      const exists = cur.includes(norm)
      return { ...prev, favorites: exists ? cur.filter((x) => x !== norm) : [...cur, norm] }
    })
  }

  const resetFavoriteOrder = () => {
    const defaultRank = new Map<string, number>()
    FAVORITABLE_PAGES.forEach((p, i) => defaultRank.set(p.id, i))
    const sorted = [...favoriteTiles].sort(
      (a, b) => (defaultRank.get(a) ?? 9999) - (defaultRank.get(b) ?? 9999)
    )
    updateSettings((prev) => ({ ...prev, favorites: sorted }))
  }

  const previewCompact =
    settings.favoritesStyle === "icons" ||
    (settings.favoritesStyle === "auto" && (isNarrowScreen || favoriteTiles.length > 5))

  const moveTile = (kind: "coreOrder" | "quickOrder", idx: number, dir: -1 | 1) => {
    updateSettings((prev) => {
      const list = [...prev[kind]]
      const target = idx + dir
      if (target < 0 || target >= list.length) return prev
      const [moved] = list.splice(idx, 1)
      list.splice(target, 0, moved)
      return { ...prev, [kind]: list }
    })
  }

  const moveTileAcrossSection = (id: VisibleDashboardTileId, from: "coreOrder" | "quickOrder") => {
    const to: "coreOrder" | "quickOrder" = from === "coreOrder" ? "quickOrder" : "coreOrder"
    updateSettings((prev) => ({
      ...prev,
      [from]: prev[from].filter((x) => x !== id),
      [to]: [...prev[to].filter((x) => x !== id), id],
    }))
  }

  const toggleHidden = (id: DashboardTileId) => {
    updateSettings((prev) => ({
      ...prev,
      hiddenTiles: prev.hiddenTiles.includes(id)
        ? prev.hiddenTiles.filter((x) => x !== id)
        : [...prev.hiddenTiles, id],
    }))
  }

  const renderTileList = (kind: "coreOrder" | "quickOrder", title: string) => {
    const destLabel = kind === "coreOrder" ? "Quick Tools" : "Core Apps"
    return (
      <div className="space-y-1.5">
        <div className="text-xs font-black uppercase tracking-wider text-blue-300 flex items-center justify-between">
          <span>{title}</span>
          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300">
            {settings[kind].length}
          </span>
        </div>
        {settings[kind].length === 0 ? (
          <p className="text-[11px] text-slate-500 italic p-2 rounded-xl bg-slate-950/60 border border-slate-800/60">
            No apps in this section. Use the switch icon on any app to move it here.
          </p>
        ) : (
          settings[kind].map((id, idx) => {
            const isHidden = hiddenSet.has(id)
            const mergedChildren = MERGED_CHILDREN_BY_PARENT[id] || []
            return (
              <div key={id} className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <ModuleIcon id={id} size={18} dimmed={isHidden} />
                  <div className="min-w-0">
                    <div className={`truncate ${isHidden ? "line-through text-slate-500" : "font-semibold text-white"}`}>
                      {DASHBOARD_TILE_LABELS[id]}
                    </div>
                    {mergedChildren.length > 0 && (
                      <div className="text-[10px] text-slate-400 truncate">
                        Menu: {mergedChildren.map((cid) => DASHBOARD_TILE_LABELS[cid]).join(", ")}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <HealthTooltip content={`Move ${DASHBOARD_TILE_LABELS[id]} to ${destLabel}`}>
                    <button
                      type="button"
                      onClick={() => moveTileAcrossSection(id, kind)}
                      className="h-8 px-2 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-200 inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
                      aria-label={`Move ${DASHBOARD_TILE_LABELS[id]} to ${destLabel}`}
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      <span className="hidden sm:inline">{kind === "coreOrder" ? "Quick" : "Core"}</span>
                    </button>
                  </HealthTooltip>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveTile(kind, idx, -1)}
                    className="h-8 w-8 rounded-lg bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                    aria-label={`Move ${DASHBOARD_TILE_LABELS[id]} up`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === settings[kind].length - 1}
                    onClick={() => moveTile(kind, idx, 1)}
                    className="h-8 w-8 rounded-lg bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                    aria-label={`Move ${DASHBOARD_TILE_LABELS[id]} down`}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHidden(id)}
                    className="h-8 px-2 rounded-lg bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                    aria-label={isHidden ? `Show ${DASHBOARD_TILE_LABELS[id]}` : `Hide ${DASHBOARD_TILE_LABELS[id]}`}
                  >
                    {isHidden ? <EyeOff className="h-3.5 w-3.5 text-amber-300" /> : <Eye className="h-3.5 w-3.5 text-slate-200" />}
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    )
  }

  const renderSectionHeader = (
    id: SettingsSectionId,
    title: string,
    badge?: string,
    accentClass = "text-white"
  ) => {
    const isOpen = openSections[id]
    return (
      <div className="w-full px-3 py-2.5 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => updateOpenSections((p) => ({ ...p, [id]: !p[id] }))}
          aria-expanded={isOpen}
          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
        >
          {isOpen ? (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          )}
          <span className={`text-xs font-black uppercase tracking-wider ${accentClass}`}>{title}</span>
          {badge && (
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300">
              {badge}
            </span>
          )}
        </button>
        {onOpenHelp && (
          <HealthTooltip content={`Help: ${title}`}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onOpenHelp(SECTION_HELP_IDS[id])
              }}
              aria-label={`Help for ${title}`}
              className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white shrink-0 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </HealthTooltip>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3 text-xs">
      {/* Expand all / Collapse all */}
      {!hideToggleAllButton && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Changes apply immediately and sync across your devices.</span>
          <HealthTooltip content={allExpanded ? "Collapse all settings sections" : "Expand all settings sections"}>
            <button
              type="button"
              onClick={() => {
                toggleAllSections()
                onGlobalToggleAll?.(!allExpanded)
              }}
              className="min-h-[32px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer shrink-0"
            >
              {allExpanded ? "Collapse all" : "Expand all"}
            </button>
          </HealthTooltip>
        </div>
      )}

      {/* SECTION 1: FAVORITES (at the top, open by default) */}
      <div className="rounded-2xl border border-amber-500/30 bg-slate-900/60 overflow-hidden">
        {renderSectionHeader("favorites", "Favorites", `${favoriteTiles.length}`, "text-amber-300")}
        {openSections.favorites && (
          <div className="p-3 border-t border-white/10 space-y-3">
            {/* Live mini preview */}
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Live Favorites Bar Preview ({previewCompact ? "Compact icons" : "Icons & names"})
                </span>
              </div>
              {favoriteTiles.length === 0 ? (
                <p className="text-[11px] text-slate-500 italic">No favorites yet — tap &ldquo;+ Add favorite&rdquo; below or star any app tile.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  {favoriteTiles.map((fid) => {
                    const fav = resolveFavoriteItem(fid)
                    return (
                      <HealthTooltip key={`mini-${fid}`} content={fav.tooltip}>
                        <span
                          className={`relative ${
                            previewCompact
                              ? "h-10 w-10 rounded-full"
                              : "min-h-[38px] px-2.5 rounded-xl"
                          } bg-white/5 border border-white/15 inline-flex items-center justify-center gap-1.5 text-[11px] font-bold text-white`}
                        >
                          <ModuleIcon id={fav.iconId} size={18} badge={false} />
                          {!previewCompact && <span>{fav.label}</span>}
                          {fav.isSubPage && fav.parentId && (
                            <span
                              className={
                                previewCompact
                                  ? "absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-slate-950 border border-white/25 inline-flex items-center justify-center"
                                  : "h-4 w-4 rounded-full bg-slate-900 border border-white/15 inline-flex items-center justify-center"
                              }
                            >
                              <ModuleIcon id={fav.parentId} size={10} badge={false} />
                            </span>
                          )}
                        </span>
                      </HealthTooltip>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Favorites bar style + Action buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
              <div className="space-y-1">
                <label className="font-semibold text-white block">Favorites bar style</label>
                <HealthTooltip content="Auto uses compact 40px icons on phones or whenever chips would wrap past one row, and icons + names on wide screens.">
                  <select
                    value={settings.favoritesStyle}
                    onChange={(e) => updateSettings((p) => ({ ...p, favoritesStyle: e.target.value as any }))}
                    className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    <option value="auto">Auto (smart compact on narrow screens / &gt;1 row)</option>
                    <option value="icons">Compact (icons only)</option>
                    <option value="names">Icons and names</option>
                  </select>
                </HealthTooltip>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <HealthTooltip content="Pick any Core App, Quick Tool, or Menu sub-app to add to Favorites">
                  <button
                    type="button"
                    onClick={() => setAddPickerOpen((v) => !v)}
                    className="h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add favorite
                  </button>
                </HealthTooltip>
                <HealthTooltip content="Restore your favorites to the default Dashboard app order">
                  <button
                    type="button"
                    disabled={favoriteTiles.length < 2}
                    onClick={resetFavoriteOrder}
                    className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 border border-white/10 text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset order
                  </button>
                </HealthTooltip>
              </div>
            </div>

            {/* Searchable + Add favorite picker */}
            {addPickerOpen && (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-amber-500/35 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={addSearch}
                      onChange={(e) => setAddSearch(e.target.value)}
                      placeholder="Search apps to star..."
                      className="w-full h-8 pl-8 pr-7 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    {addSearch && (
                      <button
                        type="button"
                        onClick={() => setAddSearch("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Clear search"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddPickerOpen(false)}
                    className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>

                {groupedAddablePages.length === 0 ? (
                  <p className="text-[11px] text-slate-500 py-1">
                    No matching pages found.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                    {groupedAddablePages.map((group) => (
                      <div key={`add-grp-${group.groupId}`} className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-blue-300">
                          {group.groupLabel}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {group.items.map((page) => {
                            const isFav = favoriteSet.has(page.id)
                            return (
                              <button
                                key={`add-${page.id}`}
                                type="button"
                                onClick={() => toggleFavoriteId(page.id)}
                                title={page.tooltip}
                                className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  isFav
                                    ? "bg-amber-500/20 border-amber-400/50 text-amber-100"
                                    : "bg-white/5 hover:bg-amber-500/15 border-white/10 hover:border-amber-400/40 text-slate-200 hover:text-white"
                                }`}
                              >
                                <ModuleIcon id={page.iconId} size={15} badge={false} />
                                <span>{page.label}</span>
                                {isFav && <Check className="h-3.5 w-3.5 text-amber-300 shrink-0" />}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Sortable Favorites list (@dnd-kit, touch friendly) */}
            {favoriteTiles.length > 0 && (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleFavoriteDragEnd}
              >
                <SortableContext items={favoriteTiles} strategy={verticalListSortingStrategy}>
                  <div className="space-y-1.5">
                    {favoriteTiles.map((fid, idx) => (
                      <SortableFavoriteRow
                        key={fid}
                        id={fid}
                        idx={idx}
                        total={favoriteTiles.length}
                        favoriteSet={favoriteSet}
                        onMove={moveFavorite}
                        onRemove={removeFavorite}
                        onToggleFavorite={toggleFavoriteId}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: DISPLAY & BEHAVIOR */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/60 overflow-hidden">
        {renderSectionHeader("display", "Display & Behavior")}
        {openSections.display && (
          <div className="p-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-semibold text-white">Compact tiles (header, badge &amp; number only)</span>
              <input
                type="checkbox"
                checked={settings.compactTiles}
                onChange={(e) => updateSettings((p) => ({ ...p, compactTiles: e.target.checked }))}
                className="h-4 w-4 accent-blue-500"
              />
            </label>
            <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-semibold text-white">Remember section collapse state</span>
              <input
                type="checkbox"
                checked={settings.rememberCollapse}
                onChange={(e) => updateSettings((p) => ({ ...p, rememberCollapse: e.target.checked }))}
                className="h-4 w-4 accent-blue-500"
              />
            </label>
            <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-semibold text-white">Core Apps section open by default</span>
              <input
                type="checkbox"
                checked={settings.defaultCoreOpen}
                onChange={(e) => updateSettings((p) => ({ ...p, defaultCoreOpen: e.target.checked, defaultNativeOpen: e.target.checked }))}
                className="h-4 w-4 accent-blue-500"
              />
            </label>
            <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-semibold text-white">Quick Tools section open by default</span>
              <input
                type="checkbox"
                checked={settings.defaultQuickOpen}
                onChange={(e) => updateSettings((p) => ({ ...p, defaultQuickOpen: e.target.checked, defaultExternalOpen: e.target.checked }))}
                className="h-4 w-4 accent-blue-500"
              />
            </label>
            <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer sm:col-span-2">
              <span className="font-semibold text-white">Include sensitive apps in Recents Log</span>
              <input
                type="checkbox"
                checked={settings.includeSensitiveInRecents}
                onChange={(e) => updateSettings((p) => ({ ...p, includeSensitiveInRecents: e.target.checked }))}
                className="h-4 w-4 accent-amber-500"
              />
            </label>
          </div>
        )}
      </div>

      {/* SECTION 3: DASHBOARD PRIVACY */}
      <div className="rounded-2xl border border-amber-500/25 bg-slate-900/60 overflow-hidden">
        {renderSectionHeader("privacy", "Dashboard Privacy (Phone-Safe Defaults)", undefined, "text-amber-300")}
        {openSections.privacy && (
          <div className="p-3 border-t border-white/10 space-y-2">
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-[11px] text-slate-300 leading-relaxed">
              The app owner can see usage metrics (which apps you open, how much data you store, and approximate data use), never the contents of your data.
            </div>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-slate-200">Show amounts on tiles (default OFF)</span>
              <input
                type="checkbox"
                checked={settings.showAmounts}
                onChange={(e) => updateSettings((p) => ({ ...p, showAmounts: e.target.checked }))}
                className="h-4 w-4 accent-amber-500"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
              {SENSITIVE_TILE_IDS.map((sid) => {
                const enabled = Boolean(settings.sensitiveDetails[sid])
                return (
                  <label key={sid} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                    <span className="flex items-center gap-2 min-w-0 text-slate-300">
                      <ModuleIcon id={sid} size={18} dimmed={!enabled} />
                      <span className="truncate">Show details: {DASHBOARD_TILE_LABELS[sid]}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        updateSettings((p) => ({
                          ...p,
                          sensitiveDetails: { ...p.sensitiveDetails, [sid]: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-amber-500 shrink-0"
                    />
                  </label>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* SECTION 3B: COMING UP SETTINGS */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/60 overflow-hidden">
        {renderSectionHeader("comingUp", "Coming up")}
        {openSections.comingUp && (
          <div className="p-4 border-t border-white/10">
            <ComingUpSettingsFields
              settings={comingUpSettings}
              onChange={(next) => {
                setComingUpSettings(next)
                saveComingUpSettings(next)
              }}
            />
          </div>
        )}
      </div>

      {/* SECTION 3B2: USERS & EGRESS (ADMIN ONLY, consolidated shared settings) */}
      {isAdmin && (
        <div id="settings-users-egress-admin" className="rounded-2xl border border-emerald-500/25 bg-slate-900/60 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
            <button
              type="button"
              onClick={() => updateOpenSections((p) => ({ ...p, usersEgressAdmin: !p.usersEgressAdmin }))}
              aria-expanded={openSections.usersEgressAdmin}
              className="flex items-center gap-2 text-left text-xs font-black uppercase tracking-wider text-emerald-300 cursor-pointer"
            >
              {openSections.usersEgressAdmin ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <span>Users & Egress (Admin)</span>
            </button>
            <HealthTooltip content="Open Admin Panel help.">
              <button
                type="button"
                onClick={() => setAdminHelpOpen(true)}
                aria-label="Help for Users and Egress Admin settings"
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </HealthTooltip>
          </div>
          {openSections.usersEgressAdmin && (
            <div className="p-3 border-t border-white/10">
              <AdminUsersSettingsFields
                prefs={adminPrefs}
                onChangePrefs={(next) => {
                  setAdminPrefs(next)
                  saveAdminDisplayPrefs(next)
                }}
                settingsRow={null}
                egressStats={adminEgressStats}
                lastCheckedAt={adminLastChecked}
                onOpenHelp={() => setAdminHelpOpen(true)}
              />
            </div>
          )}
          <AdminHelpPanel open={adminHelpOpen} onClose={() => setAdminHelpOpen(false)} />
        </div>
      )}

      {/* SECTION 3C: INSIGHTS SETTINGS */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/60 overflow-hidden">
        {renderSectionHeader("insights", "Insights (All Apps)")}
        {openSections.insights && (
          <div className="p-4 border-t border-white/10">
            <InsightsSettingsSection />
          </div>
        )}
      </div>

      {/* SECTION 3D: DEMO / GUIDED TOUR (static, zero egress, localStorage per user) */}
      <div className="rounded-2xl border border-blue-500/25 bg-slate-900/60 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-xs font-black uppercase tracking-wider text-blue-300">Demo / Guided tour</h4>
          <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={tourFirstSignIn}
              aria-label="Show tour on first sign-in"
              onChange={(e) => {
                const next = e.target.checked
                setTourFirstSignIn(next)
                setShowTourOnFirstSignIn(userId, next)
              }}
              className="accent-blue-500"
            />
            <span>Show tour on first sign-in</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerGuidedTour("dashboard")}
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
          >
            Replay dashboard tour
          </button>

          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={tourAppId}
              aria-label="Select an app to tour"
              onChange={(e) => setTourAppId(e.target.value)}
              className="h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            >
              {tourApps.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => triggerGuidedTour("app", tourAppId)}
              className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
            >
              Tour an app
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 3E: SYNC STATUS PICKER (local metadata only, zero network requests) */}
      <div className="rounded-2xl border border-emerald-500/25 bg-slate-900/60 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <button
            type="button"
            onClick={() => setSyncSectionOpen((v) => !v)}
            aria-expanded={syncSectionOpen}
            className="flex items-center gap-2 text-left text-xs font-black uppercase tracking-wider text-emerald-300 cursor-pointer"
          >
            {syncSectionOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <span>Sync Status</span>
          </button>
          <HealthTooltip content="Pick which accessible apps show local sync status cards. Zero network requests.">
            <span className="p-1 rounded-full text-slate-400">
              <HelpCircle className="h-3.5 w-3.5" />
            </span>
          </HealthTooltip>
        </div>

        {syncSectionOpen && (
          <div className="p-3 border-t border-white/10 space-y-3 text-xs">
            <p className="text-[11px] text-slate-400">
              Choose which apps to display. Status is read strictly from local device metadata (zero network requests).
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={syncSearch}
                  onChange={(e) => setSyncSearch(e.target.value)}
                  placeholder="Search apps..."
                  aria-label="Search Sync Status apps"
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const allIds = accessibleSyncApps.map((a) => a.id)
                  setSyncSelected(allIds)
                  saveSyncStatusSelectedApps(allIds)
                }}
                aria-label="Select all Sync Status apps"
                className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold text-slate-200 cursor-pointer"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => {
                  setSyncSelected([])
                  saveSyncStatusSelectedApps([])
                }}
                aria-label="Clear all Sync Status apps"
                className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold text-slate-200 cursor-pointer"
              >
                Clear all
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1">
              {filteredSyncApps.map((app) => {
                const checked = syncSelected.includes(app.id)
                return (
                  <label
                    key={app.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer text-[11px]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={`Show ${app.label} in Sync Status`}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? Array.from(new Set([...syncSelected, app.id]))
                          : syncSelected.filter((id) => id !== app.id)
                        setSyncSelected(next)
                        saveSyncStatusSelectedApps(next)
                      }}
                      className="accent-emerald-500"
                    />
                    <span className="truncate text-slate-200">{app.label}</span>
                  </label>
                )
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-800">
              {selectedAccessibleSyncApps.length === 0 ? (
                <p className="text-[11px] text-slate-500">No apps selected.</p>
              ) : (
                selectedAccessibleSyncApps.map((app) => {
                  const st = syncMap[app.id]
                  return (
                    <div key={app.id} className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">{app.label}</span>
                        {st ? (
                          <span className={`text-[10px] font-bold ${st.ok ? "text-emerald-400" : "text-rose-400"}`}>
                            {st.ok ? "Synced" : "Error"}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">Pending</span>
                        )}
                      </div>
                      {st ? (
                        <div className="text-[10px] text-slate-400 space-y-0.5">
                          <div>Last sync: {st.lastSuccessAt ? new Date(st.lastSuccessAt).toLocaleString() : "never"}</div>
                          {st.table && <div>Table: <code>{st.table}</code></div>}
                          {st.lastError && <div className="text-rose-300 break-words">Error: {st.lastError}</div>}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-500">No sync recorded yet. Open the app.</div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* SECTION 4: APPS ORDER & VISIBILITY */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/60 overflow-hidden">
        {renderSectionHeader("apps", "Apps Order & Visibility")}
        {openSections.apps && (
          <div className="p-3 border-t border-white/10 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {renderTileList("coreOrder", "Core Apps (Top)")}
              {renderTileList("quickOrder", "Quick Tools (Bottom)")}
            </div>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Reset dashboard layout & privacy settings to defaults? Your data is untouched.")) {
                  updateSettings((prev) => ({
                    ...getDefaultDashboardSettings(),
                    favorites: prev.favorites,
                  }))
                }
              }}
              className="min-h-[40px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" /> Reset Dashboard Layout
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
