"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  EyeOff,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  User,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useSmartBack } from "@/hooks/use-smart-back"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { useAuth } from "@/components/auth-provider"
import { SS_CATEGORY_DEFS, SS_ROUTE_MAP, getSSRouteEntry } from "@/lib/social-security-routes"
import {
  getSSPinLockEnabled,
  SS_ENTRY_URL_KEY,
  useSocialSecuritySettings,
} from "@/lib/social-security-settings"
import type { SSPageId } from "@/lib/social-security-types"
import { SocialSecuritySettingsView } from "./SocialSecuritySettingsView"

const SS_MENU_GROUPS_LS_KEY = "slh_ss_menu_groups_v1"
const SS_LAST_PAGE_BY_CAT_KEY = "slh_ss_last_page_by_cat_v1"

export interface SSNavBadges {
  correspondence?: number
  notices?: number
  tasks?: number
}

interface SocialSecurityShellProps {
  activePageId: SSPageId
  onSelectPage: (id: SSPageId) => void
  onOpenHelp: (topicHint?: string) => void
  onExitToSlh: (targetUrl: string) => void
  badges?: SSNavBadges
  hasUnsavedChanges?: boolean
  onSaveUnsaved?: () => Promise<void> | void
  onDiscardUnsaved?: () => void
  children: React.ReactNode
}

export function SocialSecurityShell({
  activePageId,
  onSelectPage,
  onOpenHelp,
  onExitToSlh,
  badges = {},
  hasUnsavedChanges = false,
  onSaveUnsaved,
  onDiscardUnsaved,
  children,
}: SocialSecurityShellProps) {
  const { user } = useAuth()
  const router = useRouter()
  const { smartBack } = useSmartBack()
  const { settings } = useSocialSecuritySettings(user?.id)

  const [menuOpen, setMenuOpen] = useState(false)
  const [menuSearch, setMenuSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showHiddenInFooter, setShowHiddenInFooter] = useState(false)
  const [exitPromptOpen, setExitPromptOpen] = useState(false)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const drawerTouchRef = useRef<{ x: number; y: number } | null>(null)

  const currentRoute = getSSRouteEntry(activePageId)

  // Feature-flag filtering (Deposit Log, COLA Tracker)
  const isFeatureHidden = (id: SSPageId) => {
    if (id === "deposit-log" && !settings.features.showDepositLog) return true
    if (id === "cola-tracker" && !settings.features.showColaTracker) return true
    return false
  }

  const hiddenPageSet = useMemo(() => {
    const s = new Set<string>()
    settings.pages.forEach((p) => {
      if (p.hidden || isFeatureHidden(p.id)) s.add(p.id)
    })
    return s
  }, [settings.pages, settings.features])

  const allCategoryDefs = useMemo(
    () => [
      ...SS_CATEGORY_DEFS.map((c) => ({ id: c.id as string, label: c.label })),
      ...settings.customCategories.map((c) => ({ id: c.id, label: c.label })),
    ],
    [settings.customCategories]
  )

  // Effective categories with visible pages ordered by settings
  const effectiveCategories = useMemo(() => {
    const orderedIds = settings.pages.map((p) => p.id)
    const catMap = new Map<string, string>()
    settings.pages.forEach((p) => catMap.set(p.id, p.categoryId))

    return allCategoryDefs
      .map((cat) => {
        const items = orderedIds
          .filter((id) => !hiddenPageSet.has(id) && (catMap.get(id) || getSSRouteEntry(id).categoryId) === cat.id)
          .map((id) => getSSRouteEntry(id))
        return { ...cat, items }
      })
      .filter((c) => c.items.length > 0)
  }, [allCategoryDefs, settings.pages, hiddenPageSet])

  // SINGLE SOURCE OF TRUTH: Active PAGE always determines the active category
  const activeCategoryObj = useMemo(() => {
    const found = effectiveCategories.find((c) => c.items.some((it) => it.id === activePageId))
    return found || effectiveCategories[0] || null
  }, [effectiveCategories, activePageId])

  const activeCategoryId = activeCategoryObj?.id || "today"

  // Remember last-used page per category in localStorage
  useEffect(() => {
    if (typeof window === "undefined" || !activeCategoryObj) return
    try {
      const raw = localStorage.getItem(SS_LAST_PAGE_BY_CAT_KEY)
      const map = raw ? JSON.parse(raw) : {}
      map[activeCategoryObj.id] = activePageId
      localStorage.setItem(SS_LAST_PAGE_BY_CAT_KEY, JSON.stringify(map))
    } catch {}
  }, [activeCategoryObj, activePageId])

  // Accordion open state for slide-out menu (current category expanded, remembered per device)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({ [activeCategoryId]: true }))
  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const raw = localStorage.getItem(SS_MENU_GROUPS_LS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
          setOpenGroups({ ...parsed, [activeCategoryId]: true })
          return
        }
      }
    } catch {}
    setOpenGroups((prev) => ({ ...prev, [activeCategoryId]: true }))
  }, [activeCategoryId])

  const updateOpenGroups = (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => {
    setOpenGroups((prev) => {
      const next = updater(prev)
      if (settings.rememberCollapse) {
        try {
          localStorage.setItem(SS_MENU_GROUPS_LS_KEY, JSON.stringify(next))
        } catch {}
      }
      return next
    })
  }

  const allMenuGroupsOpen = effectiveCategories.every((c) => Boolean(openGroups[c.id]))
  const toggleAllMenuGroups = () => {
    const nextVal = !allMenuGroupsOpen
    updateOpenGroups(() => {
      const out: Record<string, boolean> = {}
      effectiveCategories.forEach((c) => {
        out[c.id] = nextVal
      })
      return out
    })
  }

  // Close overlays on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false)
        setSearchOpen(false)
        setSettingsOpen(false)
        setExitPromptOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Left-edge swipe to open slide-out menu
  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!t || t.clientX > 26 || menuOpen) return
      touchStartRef.current = { x: t.clientX, y: t.clientY }
    }
    const onEnd = (e: TouchEvent) => {
      const start = touchStartRef.current
      touchStartRef.current = null
      const t = e.changedTouches[0]
      if (!start || !t) return
      const dx = t.clientX - start.x
      const dy = Math.abs(t.clientY - start.y)
      if (dx > 50 && dy < 60) setMenuOpen(true)
    }
    window.addEventListener("touchstart", onStart, { passive: true })
    window.addEventListener("touchend", onEnd, { passive: true })
    return () => {
      window.removeEventListener("touchstart", onStart)
      window.removeEventListener("touchend", onEnd)
    }
  }, [menuOpen])

  const handleCategoryClick = (cat: (typeof effectiveCategories)[number]) => {
    if (!cat.items.length) return
    if (settings.appearance.categoryTapBehavior === "first") {
      onSelectPage(cat.items[0].id)
      return
    }
    try {
      const raw = localStorage.getItem(SS_LAST_PAGE_BY_CAT_KEY)
      const map = raw ? JSON.parse(raw) : {}
      const lastId = map[cat.id]
      if (lastId && cat.items.some((i) => i.id === lastId)) {
        onSelectPage(lastId)
        return
      }
    } catch {}
    onSelectPage(cat.items[0].id)
  }

  const performExit = () => {
    // Close every modal, drawer, menu, and tooltip; clear transient flags
    setMenuOpen(false)
    setSearchOpen(false)
    setSettingsOpen(false)
    setExitPromptOpen(false)
    if (getSSPinLockEnabled()) {
      try {
        sessionStorage.removeItem("slh_unlocked_type-social-security")
      } catch {}
    }
    const dest = "/?page=dashboard"
    onExitToSlh(dest)
  }

  const handleBack = () => {
    setMenuOpen(false)
    if (activePageId !== "dashboard") {
      onSelectPage("dashboard")
      return
    }
    let fallback = "/?page=dashboard"
    try {
      const entry = sessionStorage.getItem(SS_ENTRY_URL_KEY)
      if (entry && !entry.includes("type-social-security")) fallback = entry
    } catch {}
    smartBack(fallback)
  }

  const handleRequestExit = () => {
    if (hasUnsavedChanges) {
      setExitPromptOpen(true)
      return
    }
    performExit()
  }

  const getBadgeCount = (id: SSPageId): number => {
    if (id === "correspondence") return badges.correspondence || 0
    if (id === "notices") return badges.notices || 0
    if (id === "tasks") return badges.tasks || 0
    return 0
  }

  const hiddenPagesList = useMemo(
    () => SS_ROUTE_MAP.filter((r) => hiddenPageSet.has(r.id)),
    [hiddenPageSet]
  )

  const filteredMenuSearch = useMemo(() => {
    const q = menuSearch.trim().toLowerCase()
    if (!q) return null
    return SS_ROUTE_MAP.filter(
      (r) => r.label.toLowerCase().includes(q) || r.keywords.some((k) => k.toLowerCase().includes(q))
    )
  }, [menuSearch])

  const filteredModalSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return SS_ROUTE_MAP
    return SS_ROUTE_MAP.filter(
      (r) => r.label.toLowerCase().includes(q) || r.keywords.some((k) => k.toLowerCase().includes(q))
    )
  }, [searchQuery])

  const textSizeClass =
    settings.appearance.textSize === "large"
      ? "text-[15px]"
      : settings.appearance.textSize === "small"
      ? "text-[13px]"
      : "text-sm"

  return (
    <div className={`h-full w-full max-w-full box-border overflow-hidden flex flex-col bg-slate-950 text-slate-100 ${textSizeClass}`}>
      {/* COMPACT SINGLE-ROW STANDALONE HEADER (matches Health 751f0ad, zero clipping 320–1280px) */}
      <header className="shrink-0 w-full max-w-full box-border bg-slate-900/95 border-b border-slate-800 px-1.5 sm:px-3 py-1.5 flex flex-nowrap items-center justify-between gap-1 sm:gap-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 overflow-hidden">
          <HealthTooltip content={activePageId !== "dashboard" ? "Back to Social Security Dashboard" : "Back to the previous page"}>
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back to the previous page"
              className="min-h-[40px] min-w-[38px] px-2 sm:px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Back</span>
            </button>
          </HealthTooltip>

          <HealthTooltip content="Open Social Security menu">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open Social Security menu"
              className="min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/70 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 min-w-0 max-w-full cursor-pointer"
            >
              <Menu className="h-4 w-4 text-blue-400 shrink-0" />
              <span className="truncate">{currentRoute.label}</span>
              {hiddenPageSet.has(activePageId) && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                  Hidden
                </span>
              )}
            </button>
          </HealthTooltip>
        </div>

        <div className="flex flex-nowrap items-center gap-1 shrink-0">
          <HealthTooltip content="Search all Social Security pages">
            <button
              type="button"
              onClick={() => {
                setSearchQuery("")
                setSearchOpen(true)
              }}
              aria-label="Search Social Security pages"
              className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>
          </HealthTooltip>

          <HealthTooltip content="Open Social Security Help Center">
            <button
              type="button"
              onClick={() => onOpenHelp(activePageId)}
              aria-label="Social Security Help Center"
              className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </HealthTooltip>

          <HealthTooltip content="Social Security Settings">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Social Security Settings"
              className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <Settings className="h-4 w-4 text-blue-400" />
            </button>
          </HealthTooltip>

          <HealthTooltip content="Go directly to SLH Dashboard">
            <button
              type="button"
              onClick={handleRequestExit}
              aria-label="Dashboard"
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              <span>Dashboard</span>
            </button>
          </HealthTooltip>
        </div>
      </header>

      {/* DESKTOP/TABLET 2-ROW CATEGORY TAB BAR */}
      {settings.appearance.desktopNavMode !== "menu_only" && (
        <div className="hidden md:block shrink-0 bg-slate-900/70 border-b border-slate-800/90 px-3 py-1.5 space-y-1.5">
          {/* Row 1: Categories */}
          <div className="flex flex-wrap items-center gap-1">
            {effectiveCategories.map((cat) => {
              const isActive = cat.id === activeCategoryId
              return (
                <HealthTooltip key={cat.id} content={`Open ${cat.label}`}>
                  <button
                    type="button"
                    onClick={() => handleCategoryClick(cat)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      isActive
                        ? "bg-blue-600 text-white shadow-sm"
                        : "bg-slate-800/70 hover:bg-slate-800 text-slate-300"
                    }`}
                  >
                    {cat.label}
                  </button>
                </HealthTooltip>
              )
            })}
          </div>
          {/* Row 2: Pages in active category (hidden if only 1 visible page) */}
          {activeCategoryObj && activeCategoryObj.items.length > 1 && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {activeCategoryObj.items.map((item) => {
                const isActive = item.id === activePageId
                const badge = getBadgeCount(item.id)
                return (
                  <HealthTooltip key={item.id} content={item.tooltip}>
                    <button
                      type="button"
                      onClick={() => onSelectPage(item.id)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isActive
                          ? "bg-blue-500/20 text-blue-200 border border-blue-500/40"
                          : "bg-slate-950/60 hover:bg-slate-800 text-slate-300 border border-slate-800"
                      }`}
                    >
                      <span>{item.label}</span>
                      {badge > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-500/25 text-amber-200 text-[10px] font-bold">
                          {badge}
                        </span>
                      )}
                    </button>
                  </HealthTooltip>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* MOBILE OPTIONAL COMPACT CHIP BAR */}
      {settings.appearance.phoneNavMode === "chip_bar" && (
        <div className="md:hidden shrink-0 bg-slate-900/70 border-b border-slate-800 px-2 py-1.5 overflow-x-auto flex items-center gap-1.5">
          {effectiveCategories.map((cat) => {
            const isActive = cat.id === activeCategoryId
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryClick(cat)}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                  isActive ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300"
                }`}
              >
                {cat.label}
              </button>
            )
          })}
        </div>
      )}

      {/* SLIM ALWAYS-VISIBLE LEFT EDGE TAB */}
      {!menuOpen && (
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open Social Security slide-out menu"
          className="fixed left-0 top-1/2 -translate-y-1/2 z-30 w-2.5 hover:w-4 h-16 rounded-r-full bg-blue-500/45 hover:bg-blue-500/80 transition-all cursor-pointer"
        />
      )}

      {/* MAIN SCROLLABLE PAGE CONTENT */}
      <main
        id="ss-main-scroll"
        onScroll={(e) => setShowBackToTop((e.currentTarget.scrollTop || 0) > 220)}
        className="flex-1 overflow-y-auto overflow-x-hidden px-3 sm:px-5 py-4"
      >
        {children}
      </main>

      {/* FLOATING BACK-TO-TOP BUTTON */}
      {showBackToTop && (
        <HealthTooltip content="Back to top">
          <button
            type="button"
            onClick={() => document.getElementById("ss-main-scroll")?.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label="Back to top"
            className="fixed bottom-5 right-5 z-30 h-10 w-10 rounded-full bg-blue-600/90 hover:bg-blue-500 text-white shadow-lg border border-blue-400/40 flex items-center justify-center cursor-pointer"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </HealthTooltip>
      )}

      {/* SLIDE-OUT MENU DRAWER */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex"
          onClick={() => setMenuOpen(false)}
        >
          <aside
            className="w-[82vw] max-w-[320px] h-full bg-slate-900 border-r border-slate-800 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              const t = e.touches[0]
              if (t) drawerTouchRef.current = { x: t.clientX, y: t.clientY }
            }}
            onTouchEnd={(e) => {
              const s = drawerTouchRef.current
              drawerTouchRef.current = null
              const t = e.changedTouches[0]
              if (s && t && s.x - t.clientX > 50 && Math.abs(t.clientY - s.y) < 60) {
                setMenuOpen(false)
              }
            }}
          >
            <div className="p-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="font-black text-sm text-white truncate">Social Security</div>
              <div className="flex items-center gap-1">
                <CollapseAllToggle allExpanded={allMenuGroupsOpen} onToggle={toggleAllMenuGroups} />
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-2.5 border-b border-slate-800">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Filter pages..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filteredMenuSearch ? (
                filteredMenuSearch.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">No matching pages.</div>
                ) : (
                  filteredMenuSearch.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectPage(item.id)
                        setMenuOpen(false)
                        setMenuSearch("")
                      }}
                      className={`w-full min-h-[44px] px-3 rounded-xl text-left text-xs font-semibold flex items-center justify-between cursor-pointer ${
                        item.id === activePageId
                          ? "bg-blue-600 text-white"
                          : "bg-slate-950/60 hover:bg-slate-800 text-slate-200"
                      }`}
                    >
                      <span>{item.label}</span>
                      {hiddenPageSet.has(item.id) && (
                        <span className="text-[10px] text-amber-300">Hidden</span>
                      )}
                    </button>
                  ))
                )
              ) : (
                effectiveCategories.map((cat) => {
                  const isOpen = Boolean(openGroups[cat.id])
                  return (
                    <div key={cat.id} className="rounded-xl bg-slate-950/50 border border-slate-800/80 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateOpenGroups((p) => ({ ...p, [cat.id]: !p[cat.id] }))}
                        className="w-full min-h-[42px] px-3 flex items-center justify-between text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
                      >
                        <span>{cat.label}</span>
                        {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </button>
                      {isOpen && (
                        <div className="px-1.5 pb-1.5 space-y-1">
                          {cat.items.map((item) => {
                            const isActive = item.id === activePageId
                            const badge = getBadgeCount(item.id)
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  onSelectPage(item.id)
                                  setMenuOpen(false)
                                }}
                                className={`w-full min-h-[44px] px-3 rounded-lg text-left text-xs font-semibold flex items-center justify-between cursor-pointer ${
                                  isActive
                                    ? "bg-blue-600 text-white"
                                    : "hover:bg-slate-800 text-slate-200"
                                }`}
                              >
                                <span className="truncate">{item.label}</span>
                                {badge > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-200 text-[10px] font-bold">
                                    {badge}
                                  </span>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            {/* FOOTER: Hidden pages + Exit Social Security */}
            <div className="p-2.5 border-t border-slate-800 space-y-1.5">
              {hiddenPagesList.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowHiddenInFooter((v) => !v)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-800/70 hover:bg-slate-800 text-xs font-semibold text-amber-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <EyeOff className="h-3.5 w-3.5" /> Hidden pages ({hiddenPagesList.length})
                    </span>
                    {showHiddenInFooter ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  {showHiddenInFooter && (
                    <div className="mt-1 space-y-1 max-h-32 overflow-y-auto">
                      {hiddenPagesList.map((hp) => (
                        <button
                          key={hp.id}
                          type="button"
                          onClick={() => {
                            onSelectPage(hp.id)
                            setMenuOpen(false)
                          }}
                          className="w-full min-h-[38px] px-3 rounded-lg bg-slate-950 hover:bg-slate-800 text-left text-xs text-slate-300 cursor-pointer"
                        >
                          {hp.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleRequestExit}
                className="w-full min-h-[42px] px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-cyan-200 hover:text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <LayoutDashboard className="h-4 w-4" /> Dashboard
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  router.push("/?page=user-settings")
                }}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-800 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <div className="h-7 w-7 rounded-full bg-blue-600/30 border border-blue-500/40 flex items-center justify-center text-blue-300 shrink-0">
                  <User className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-white truncate">
                    {(user?.user_metadata as any)?.full_name || (user?.user_metadata as any)?.name || (user?.email ? user.email.split("@")[0] : "Account")}
                  </div>
                  {user?.email && <div className="text-[10px] text-slate-400 truncate">{user.email}</div>}
                </div>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* SEARCH PAGES MODAL */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-start justify-center p-4 pt-16"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b border-slate-800 flex items-center gap-2">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to any Social Security page..."
                className="flex-1 bg-transparent text-sm text-white outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {filteredModalSearch.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPage(item.id)
                    setSearchOpen(false)
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-slate-800 text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-white">{item.label}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-1">{item.tooltip}</div>
                  </div>
                  {hiddenPageSet.has(item.id) && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0">
                      Hidden
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS MODAL SHEET */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] rounded-2xl bg-slate-950 border border-slate-800 flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-sm font-black text-white">Social Security Settings</span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close Settings"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              <SocialSecuritySettingsView
                userId={user?.id}
                currentPageId={activePageId}
                onNavigatePage={(id) => {
                  onSelectPage(id)
                  setSettingsOpen(false)
                }}
                onClose={() => setSettingsOpen(false)}
              />
            </div>
          </div>
        </div>
      )}

      {/* UNSAVED CHANGES EXIT PROMPT */}
      {exitPromptOpen && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-white">You have unsaved changes</h3>
            <p className="text-xs text-slate-300">
              Save your typed changes before leaving Social Security, discard them, or stay on this page.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              {onSaveUnsaved && (
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveUnsaved()
                    performExit()
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Save &amp; Exit
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onDiscardUnsaved?.()
                  performExit()
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => setExitPromptOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Stay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
