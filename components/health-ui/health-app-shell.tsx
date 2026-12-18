"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { useSmartBack } from "@/hooks/use-smart-back"
import { navigateToHealthPage } from "@/lib/health-nav-controller"
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Star,
  Stethoscope,
  User,
  X,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { useUnifiedFavorites } from "@/lib/dashboard-settings"
import { resolveCurrentPageFavoriteId } from "@/lib/favoritable-pages"
import { HealthTooltip } from "./health-tooltip"
import { CollapseAllToggle } from "./collapse-all-toggle"
import { HealthHubSettingsModal, type SettingsSectionKey } from "./health-hub-settings-modal"
import {
  HEALTH_MENU_CATEGORY_DEFS,
  HEALTH_ROUTE_MAP,
  getHealthPageLabel,
  getSlhReturnUrl,
  type HealthRouteEntry,
} from "@/lib/health-route-map"
import { updateHealthHubSettings, useHealthHubSettings } from "@/lib/health-hub-settings"

const MENU_GROUPS_LS_KEY = "slh_health_menu_groups_v1"

export interface HealthAppShellProps {
  /** Active page/tab identifier (e.g. "dashboard", "meds", "visit-mode", "health-diary", "health-calendar") */
  activeItemId: string
  /** Optional override for displayed current page title next to hamburger */
  pageTitle?: string
  /** Optional handler to switch Health Hub tabs in-place without full reload */
  onSelectHealthTab?: (tabId: string) => void
  /** Optional handler to open Correspondence Master Log in-place */
  onOpenCorrespondence?: () => void
  /** Optional handler to open Help Manual at Health Hub Guide */
  onOpenHelp?: (topicId?: string) => void
  /** Optional handler to override Exit behavior */
  onExit?: () => void
  /** Optional initial settings section when gear is tapped */
  defaultSettingsSection?: SettingsSectionKey
  /** Optional custom right-side extra buttons (e.g. Visit Mode's Classic button) */
  extraRightActions?: React.ReactNode
  children: React.ReactNode
}

export function HealthAppShell({
  activeItemId,
  pageTitle,
  onSelectHealthTab,
  onOpenCorrespondence,
  onOpenHelp,
  onExit,
  defaultSettingsSection = "pages",
  extraRightActions,
  children,
}: HealthAppShellProps) {
  const router = useRouter()
  const { smartBack } = useSmartBack()
  const { user } = useAuth()
  const { settings } = useHealthHubSettings(user?.id)

  const [menuOpen, setMenuOpen] = useState(false)
  const [menuSearch, setMenuSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSectionKey>(defaultSettingsSection)
  const [showHiddenInFooter, setShowHiddenInFooter] = useState(false)

  useEffect(() => {
    const onOpenSettingsEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ section?: SettingsSectionKey }>).detail
      setSettingsInitialSection(detail?.section || defaultSettingsSection)
      setSettingsOpen(true)
    }
    window.addEventListener("slh-open-health-settings", onOpenSettingsEvent)
    return () => window.removeEventListener("slh-open-health-settings", onOpenSettingsEvent)
  }, [defaultSettingsSection])

  // Determine which category contains the active item
  const activeCatId = useMemo(() => {
    const found = HEALTH_ROUTE_MAP.find(
      (r) => r.id === activeItemId || r.tabId === activeItemId || r.standalonePageId === activeItemId || r.visitSection === activeItemId
    )
    if (!found) return "today"
    const pref = settings.pages.find((p) => p.id === found.id)
    if (pref) return pref.categoryId
    return found.categoryId
  }, [activeItemId, settings.pages])

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({ [activeCatId]: true }))

  // Hydrate remembered menu group state & ensure active category is expanded
  useEffect(() => {
    try {
      const raw = localStorage.getItem(MENU_GROUPS_LS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
          setOpenGroups({ ...parsed, [activeCatId]: true })
          return
        }
      }
    } catch {}
    setOpenGroups((prev) => ({ ...prev, [activeCatId]: true }))
  }, [activeCatId])

  const updateOpenGroups = (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => {
    setOpenGroups((prev) => {
      const next = updater(prev)
      try {
        localStorage.setItem(MENU_GROUPS_LS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  // Edge swipe gesture (open from left edge, close on swipe left)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (!touchStartRef.current || e.changedTouches.length !== 1) return
      const dx = e.changedTouches[0].clientX - touchStartRef.current.x
      const dy = Math.abs(e.changedTouches[0].clientY - touchStartRef.current.y)
      const startX = touchStartRef.current.x
      touchStartRef.current = null
      if (dy > 60) return
      if (!menuOpen && startX <= 40 && dx >= 45) {
        setMenuOpen(true)
      } else if (menuOpen && dx <= -45) {
        setMenuOpen(false)
      }
    }
    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchend", onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchend", onTouchEnd)
    }
  }, [menuOpen])

  // Escape closes menu or search
  useEffect(() => {
    if (!menuOpen && !searchOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false)
        setSearchOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [menuOpen, searchOpen])

  const hiddenPageSet = useMemo(() => {
    const s = new Set<string>()
    for (const p of settings.pages) {
      if (p.hidden) s.add(p.id)
    }
    return s
  }, [settings.pages])

  const hiddenEntries = useMemo(
    () => HEALTH_ROUTE_MAP.filter((r) => hiddenPageSet.has(r.id)),
    [hiddenPageSet]
  )

  // Grouped menu items respecting Settings order, hidden pages, and custom categories
  const groupedMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase()
    const baseCats: Array<{ id: string; label: string; isGreen?: boolean; items: HealthRouteEntry[] }> = [
      ...HEALTH_MENU_CATEGORY_DEFS.map((c) => ({ id: c.id as string, label: c.label, isGreen: (c as any).isGreen, items: [] as HealthRouteEntry[] })),
      ...settings.customCategories.map((c) => ({ id: c.id, label: c.label, items: [] as HealthRouteEntry[] })),
    ]
    const catMap = new Map(baseCats.map((c) => [c.id, c]))

    // Respect user page order where configured
    const orderRank = new Map<string, number>()
    settings.pages.forEach((p, i) => orderRank.set(p.id, i))

    const sortedEntries = [...HEALTH_ROUTE_MAP].sort((a, b) => {
      const ra = orderRank.has(a.id) ? orderRank.get(a.id)! : 500
      const rb = orderRank.has(b.id) ? orderRank.get(b.id)! : 500
      return ra - rb
    })

    for (const entry of sortedEntries) {
      if (hiddenPageSet.has(entry.id) && !q) continue
      if (q) {
        const matches =
          entry.label.toLowerCase().includes(q) || entry.keywords.some((k) => k.includes(q))
        if (!matches) continue
      }
      const pref = settings.pages.find((p) => p.id === entry.id)
      const targetCatId =
        pref && pref.categoryId && catMap.has(pref.categoryId) ? pref.categoryId : entry.categoryId
      const targetCat = catMap.get(targetCatId) || baseCats[0]
      targetCat.items.push(entry)
    }

    return baseCats.filter((c) => c.items.length > 0)
  }, [menuSearch, settings.pages, settings.customCategories, hiddenPageSet])

  const handleBack = () => {
    setMenuOpen(false)
    const fallback =
      activeItemId === "dashboard"
        ? "/?page=dashboard"
        : "/?page=type-health-records&tab=dashboard"
    smartBack(fallback)
  }

  const handleGoToDashboard = () => {
    setMenuOpen(false)
    router.push("/?page=dashboard")
  }

  const handleNavigateEntry = (entry: HealthRouteEntry) => {
    setMenuOpen(false)
    setSearchOpen(false)
    if (entry.isSettings) {
      setSettingsInitialSection("pages")
      setSettingsOpen(true)
      return
    }
    if (entry.tabId && onSelectHealthTab && !entry.isVisitHub) {
      onSelectHealthTab(entry.tabId)
      return
    }
    if (entry.tabId && !entry.isVisitHub) {
      navigateToHealthPage(router, entry.tabId)
      return
    }
    router.push(entry.href)
  }

  const allGroupsOpen = groupedMenu.some((g) => openGroups[g.id] === true)
  const displayTitle = pageTitle || getHealthPageLabel(activeItemId)
  const { isFavorite, toggleFavorite } = useUnifiedFavorites(user?.id)
  const currentHealthFavId = resolveCurrentPageFavoriteId("type-health-records", activeItemId)
  const currentHealthIsFav = isFavorite(currentHealthFavId)
  const resolveEntryFavId = (entry: HealthRouteEntry): string | null => {
    if (entry.isSettings) return null
    if (entry.standalonePageId) return entry.standalonePageId
    if (entry.isVisitHub) return "type-doctor-visit-hub"
    if (entry.id === "health-calendar") return "calendar"
    return resolveCurrentPageFavoriteId("type-health-records", entry.tabId || entry.id)
  }

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return HEALTH_ROUTE_MAP
    return HEALTH_ROUTE_MAP.filter(
      (item) => item.label.toLowerCase().includes(q) || item.keywords.some((k) => k.includes(q))
    )
  }, [searchQuery])

  return (
    <div className="flex flex-col h-full min-h-0 w-full max-w-full box-border bg-[#121212] text-white overflow-hidden">
      {/* STANDALONE HEALTH APP HEADER (one compact line, safe-area aware, no wrap on phones) */}
      <header className="shrink-0 w-full max-w-full box-border sticky top-0 z-40 bg-slate-950/95 backdrop-blur-md border-b border-white/10 px-1.5 sm:px-3 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
        <div className="flex flex-nowrap items-center justify-between gap-1 sm:gap-1.5 min-w-0">
          {/* Left: Back + Health Menu (hamburger + current page name) */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
            <HealthTooltip content="Back to the previous page">
              <button
                type="button"
                onClick={handleBack}
                aria-label="Back to the previous page"
                className="min-h-[40px] min-w-[38px] px-2 sm:px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-100 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </button>
            </HealthTooltip>

            <HealthTooltip content="Open Health app menu">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label="Open Health menu"
                aria-expanded={menuOpen}
                className="min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 sm:gap-2 min-w-0 max-w-full cursor-pointer"
              >
                <Menu className="h-4 w-4 text-blue-400 shrink-0" />
                <span className="truncate">{displayTitle}</span>
                {hiddenPageSet.has(activeItemId) && (
                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold shrink-0">
                    Hidden
                  </span>
                )}
              </button>
            </HealthTooltip>

            {currentHealthFavId && (
              <HealthTooltip content={currentHealthIsFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}>
                <button
                  type="button"
                  onClick={() => toggleFavorite(currentHealthFavId)}
                  title={currentHealthIsFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}
                  aria-label={currentHealthIsFav ? `Remove ${displayTitle} from dashboard favorites` : `Add ${displayTitle} to dashboard favorites`}
                  className={`min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    currentHealthIsFav
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                      : "bg-white/5 hover:bg-white/10 border-white/10 text-gray-300 hover:text-amber-300"
                  }`}
                >
                  <Star className={`h-4 w-4 ${currentHealthIsFav ? "fill-amber-400 text-amber-400" : ""}`} />
                </button>
              </HealthTooltip>
            )}
          </div>

          {/* Right: Search + Calendar + Help + Settings + Exit + Green DOCTOR VISIT HUB */}
          <div className="flex flex-nowrap items-center gap-1 sm:gap-1.5 shrink-0">
            {extraRightActions}
            <HealthTooltip content="Search all Health Hub pages">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search Health pages"
                className="min-h-[40px] min-w-[36px] sm:min-w-[40px] sm:px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <Search className="h-4 w-4 text-blue-400 shrink-0" />
                <span className="hidden lg:inline">Search</span>
              </button>
            </HealthTooltip>

            <HealthTooltip content="Open Health Calendar">
              <button
                type="button"
                onClick={() => router.push("/calendar?section=health&from=Health%20Hub")}
                aria-label="Health Calendar"
                className="min-h-[40px] min-w-[36px] sm:min-w-[40px] sm:px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <CalendarIcon className="h-4 w-4 text-cyan-400 shrink-0" />
                <span className="hidden lg:inline">Calendar</span>
              </button>
            </HealthTooltip>

            {onOpenHelp && (
              <HealthTooltip content={`Open Help Guide for ${displayTitle}`}>
                <button
                  type="button"
                  onClick={() => onOpenHelp(activeItemId === "dashboard" ? "type-health-records" : activeItemId)}
                  aria-label={`${displayTitle} Help`}
                  className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}

            <HealthTooltip content="Health Hub Settings (customize pages, Quick Links bar, layout, and Visit Mode)">
              <button
                type="button"
                onClick={() => {
                  setSettingsInitialSection(defaultSettingsSection)
                  setSettingsOpen(true)
                }}
                aria-label="Health Hub Settings"
                className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Settings className="h-4 w-4 text-blue-400" />
              </button>
            </HealthTooltip>

            <HealthTooltip content="Go directly to SLH Dashboard">
              <button
                type="button"
                onClick={handleGoToDashboard}
                aria-label="Dashboard"
                className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                <span>Dashboard</span>
              </button>
            </HealthTooltip>

            <HealthTooltip content="Open Doctor Visit Hub (Visit Mode or Classic)">
              <button
                type="button"
                onClick={() => router.push("/doctor-visit-hub")}
                aria-label="Doctor Visit Hub"
                className="min-h-[40px] px-2 sm:px-3 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 shadow-md shadow-teal-500/20 cursor-pointer shrink-0"
              >
                <Stethoscope className="h-4 w-4 shrink-0" />
                <span className="hidden md:inline">Doctor Visit Hub</span>
              </button>
            </HealthTooltip>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <div data-scroll-container="true" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden relative">{children}</div>

      {/* ALWAYS-VISIBLE SOLID BLUE LEFT-EDGE HANDLE TO OPEN HEALTH MENU (portaled above overflow/z-index) */}
      {!menuOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <HealthTooltip content="Open side panel" side="right">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open side panel"
              title="Open side panel"
              style={{ left: "env(safe-area-inset-left, 0px)" }}
              className="fixed top-1/2 -translate-y-1/2 z-[9500] h-16 min-h-[44px] w-4 rounded-r-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 border border-l-0 border-blue-300/70 text-white flex items-center justify-center shadow-[0_2px_12px_rgba(37,99,235,0.55)] transition-colors cursor-pointer touch-manipulation"
            >
              <ChevronRight className="h-3.5 w-3.5 stroke-[2.5]" />
            </button>
          </HealthTooltip>,
          document.body
        )}

      {/* HEALTH SLIDE-OUT MENU (82% width, max 320px, dimmed backdrop, accordion sections) */}
      {menuOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9820] bg-black/70 backdrop-blur-[1px] flex"
            onClick={() => setMenuOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Health App Menu"
          >
            <nav
              onClick={(e) => e.stopPropagation()}
              className="w-[82vw] max-w-[320px] h-full bg-[#0b1120] border-r border-white/15 shadow-2xl text-gray-100 flex flex-col overflow-hidden animate-in slide-in-from-left duration-200"
            >
              {/* Menu Header */}
              <div className="px-3.5 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Stethoscope className="h-4 w-4 text-blue-400 shrink-0" />
                  <span className="text-sm font-bold text-white truncate">Health Menu</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <CollapseAllToggle
                    allExpanded={allGroupsOpen}
                    showLabel={false}
                    onToggle={() => {
                      const nextVal = !allGroupsOpen
                      updateOpenGroups(() => {
                        const next: Record<string, boolean> = {}
                        for (const g of groupedMenu) next[g.id] = nextVal
                        return next
                      })
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    aria-label="Close Health menu"
                    className="h-8 w-8 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Live In-Memory Filter */}
              <div className="p-2.5 border-b border-white/10 shrink-0">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Filter Health pages..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-slate-900 border border-white/15 text-xs text-white placeholder-gray-500"
                  />
                </div>
              </div>

              {/* Accordion Sections */}
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {groupedMenu.map((grp) => {
                  const isOpen = menuSearch.trim() ? true : Boolean(openGroups[grp.id])
                  return (
                    <div key={grp.id} className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                      <HealthTooltip content={isOpen ? `Collapse ${grp.label}` : `Expand ${grp.label}`}>
                        <button
                          type="button"
                          onClick={() => updateOpenGroups((p) => ({ ...p, [grp.id]: !p[grp.id] }))}
                          aria-expanded={isOpen}
                          className={`w-full px-3 py-2 flex items-center justify-between text-xs font-bold cursor-pointer ${
                            grp.isGreen
                              ? "text-emerald-300 hover:bg-emerald-500/10"
                              : "text-gray-200 hover:bg-white/[0.04]"
                          }`}
                        >
                          <span>{grp.label}</span>
                          {isOpen ? <ChevronUp className="h-3.5 w-3.5 opacity-70" /> : <ChevronDown className="h-3.5 w-3.5 opacity-70" />}
                        </button>
                      </HealthTooltip>
                      {isOpen && (
                        <div className="px-1.5 pb-1.5 space-y-0.5 border-t border-white/5 pt-1">
                          {grp.items.map((item) => {
                            const isActive =
                              item.id === activeItemId ||
                              item.tabId === activeItemId ||
                              item.standalonePageId === activeItemId ||
                              item.visitSection === activeItemId
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleNavigateEntry(item)}
                                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                  isActive
                                    ? grp.isGreen
                                      ? "bg-emerald-600 text-white"
                                      : "bg-blue-600 text-white"
                                    : grp.isGreen
                                      ? "text-emerald-200 hover:bg-emerald-500/15"
                                      : "text-gray-300 hover:bg-white/10 hover:text-white"
                                }`}
                              >
                                <span className="truncate">{item.label}</span>
                                {hiddenPageSet.has(item.id) && (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-200">
                                    Hidden
                                  </span>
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

              {/* Footer: Hidden Pages + Exit Health */}
              <div className="p-2.5 border-t border-white/10 bg-slate-950/90 space-y-2 shrink-0">
                {hiddenEntries.length > 0 && (
                  <div className="rounded-lg bg-amber-950/20 border border-amber-500/30 p-2 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setShowHiddenInFooter((v) => !v)}
                      className="w-full flex items-center justify-between text-[11px] font-bold text-amber-200 cursor-pointer"
                    >
                      <span>Hidden pages ({hiddenEntries.length})</span>
                      {showHiddenInFooter ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                    {showHiddenInFooter && (
                      <div className="space-y-1 pt-1">
                        {hiddenEntries.map((he) => (
                          <div key={he.id} className="flex items-center justify-between gap-1 text-[11px]">
                            <button
                              type="button"
                              onClick={() => handleNavigateEntry(he)}
                              className="text-left text-gray-200 hover:text-white truncate cursor-pointer"
                            >
                              {he.label}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateHealthHubSettings(
                                  (p) => ({
                                    ...p,
                                    pages: p.pages.map((x) => (x.id === he.id ? { ...x, hidden: false } : x)),
                                  }),
                                  user?.id
                                )
                              }
                              className="text-[10px] text-amber-300 hover:underline shrink-0 cursor-pointer"
                            >
                              Restore
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <HealthTooltip content="Go directly to SLH Dashboard">
                  <button
                    type="button"
                    onClick={handleGoToDashboard}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    <span>Dashboard</span>
                  </button>
                </HealthTooltip>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    router.push("/?page=user-settings")
                  }}
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <div className="h-7 w-7 rounded-full bg-blue-600/30 border border-blue-500/40 flex items-center justify-center text-blue-300 shrink-0">
                    <User className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold text-white truncate">
                      {(user?.user_metadata as any)?.full_name || (user?.user_metadata as any)?.name || (user?.email ? user.email.split("@")[0] : "Account")}
                    </div>
                    {user?.email && <div className="text-[10px] text-gray-400 truncate">{user.email}</div>}
                  </div>
                </button>
              </div>
            </nav>
          </div>,
          document.body
        )}

      {/* UNIVERSAL SEARCH PAGES DIALOG */}
      {searchOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9850] flex items-start justify-center bg-black/75 backdrop-blur-sm p-4 pt-16 sm:pt-24"
            onClick={() => setSearchOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Search Health pages"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#0f172a] border border-white/15 rounded-2xl shadow-2xl overflow-hidden text-gray-100"
            >
              <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-white/10">
                <Search className="h-4 w-4 text-blue-400 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to any Health page..."
                  className="flex-1 bg-transparent text-sm text-white placeholder-gray-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto p-2 space-y-1">
                {searchResults.map((item) => {
                  const favId = resolveEntryFavId(item)
                  const favOn = isFavorite(favId)
                  return (
                    <div key={item.id} className="flex items-center gap-1 rounded-xl hover:bg-white/10">
                      <button
                        type="button"
                        onClick={() => handleNavigateEntry(item)}
                        className="flex-1 min-w-0 min-h-[42px] px-3 py-2 text-left flex items-center justify-between gap-2 text-gray-200 text-xs font-semibold cursor-pointer"
                      >
                        <span className="truncate">{item.label}</span>
                        {hiddenPageSet.has(item.id) && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-200">
                            Hidden
                          </span>
                        )}
                      </button>
                      {favId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleFavorite(favId)
                          }}
                          aria-label={favOn ? `Remove ${item.label} from Favorites` : `Add ${item.label} to Favorites`}
                          title={favOn ? "Remove from Favorites" : "Add to Favorites"}
                          className="p-2 mr-1 rounded-lg hover:bg-white/10 shrink-0 cursor-pointer"
                        >
                          <Star className={`h-4 w-4 ${favOn ? "fill-amber-400 text-amber-400" : "text-gray-400 hover:text-amber-300"}`} />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* HEALTH HUB SETTINGS MODAL */}
      <HealthHubSettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        userId={user?.id}
        currentTabId={activeItemId}
        initialSection={settingsInitialSection}
        onOpenHelp={onOpenHelp}
      />
    </div>
  )
}
