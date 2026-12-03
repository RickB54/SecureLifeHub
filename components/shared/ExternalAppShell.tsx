"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import { useRouter } from "next/navigation"
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  LogOut,
  Menu,
  Search,
  Settings,
  User,
  X,
} from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { useAuth } from "@/components/auth-provider"
import { useSmartBack } from "@/hooks/use-smart-back"
import {
  readExternalAppEntry,
  useExternalAppSettings,
} from "@/lib/external-app-settings"

export interface ExternalAppPageItem {
  id: string
  label: string
  groupId: string
  groupLabel: string
  tooltip?: string
  keywords?: string[]
  badge?: number
  lockedVisible?: boolean
}

interface ExternalAppShellProps {
  appId: string
  appTitle: string
  appIcon?: React.ReactNode
  homePageId?: string
  activePageId: string
  pages: ExternalAppPageItem[]
  onSelectPage: (id: string) => void
  onBack?: () => void
  onExit?: (targetUrl: string) => void
  onOpenHelp?: () => void
  onOpenSettings?: () => void
  headerExtraActions?: React.ReactNode
  headerStatusBadge?: React.ReactNode
  previousPageLabel?: string
  skipUnsavedPrompt?: boolean
  hasUnsavedChanges?: boolean
  onSaveUnsaved?: () => Promise<void> | void
  onDiscardUnsaved?: () => void
  children: React.ReactNode
}

export function ExternalAppShell({
  appId,
  appTitle,
  appIcon,
  homePageId,
  activePageId,
  pages,
  onSelectPage,
  onBack,
  onExit,
  onOpenHelp,
  onOpenSettings,
  headerExtraActions,
  headerStatusBadge,
  previousPageLabel,
  skipUnsavedPrompt = false,
  hasUnsavedChanges = false,
  onSaveUnsaved,
  onDiscardUnsaved,
  children,
}: ExternalAppShellProps) {
  const router = useRouter()
  const { user } = useAuth()
  const { smartBack } = useSmartBack()
  const defaultOrder = useMemo(() => pages.map((p) => p.id), [pages])
  const { settings, updateSettings } = useExternalAppSettings(appId, defaultOrder, user?.id)

  const [menuOpen, setMenuOpen] = useState(false)
  const [menuSearch, setMenuSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [compactSettingsOpen, setCompactSettingsOpen] = useState(false)
  const [showHiddenFooter, setShowHiddenFooter] = useState(false)
  const [exitPromptOpen, setExitPromptOpen] = useState(false)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const drawerTouchRef = useRef<{ x: number; y: number } | null>(null)

  const entryInfo = useMemo(() => readExternalAppEntry(appId), [appId])
  const effectiveHomeId = homePageId || pages[0]?.id || "home"
  const activePage = pages.find((p) => p.id === activePageId) || pages[0]
  const hiddenSet = useMemo(() => new Set(settings.hiddenPages), [settings.hiddenPages])

  const orderedPages = useMemo(() => {
    const map = new Map(pages.map((p) => [p.id, p]))
    const out: ExternalAppPageItem[] = []
    settings.pageOrder.forEach((id) => {
      const item = map.get(id)
      if (item) {
        out.push(item)
        map.delete(id)
      }
    })
    map.forEach((item) => out.push(item))
    return out
  }, [pages, settings.pageOrder])

  const groups = useMemo(() => {
    const list: Array<{ id: string; label: string; items: ExternalAppPageItem[] }> = []
    const byId = new Map<string, { id: string; label: string; items: ExternalAppPageItem[] }>()
    for (const p of orderedPages) {
      if (hiddenSet.has(p.id)) continue
      let g = byId.get(p.groupId)
      if (!g) {
        g = { id: p.groupId, label: p.groupLabel, items: [] }
        byId.set(p.groupId, g)
        list.push(g)
      }
      g.items.push(p)
    }
    return list
  }, [orderedPages, hiddenSet])

  const activeGroupId = activePage?.groupId || groups[0]?.id || "main"
  const groupsStorageKey = `slh_ext_menu_groups_${appId}_v1`
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({ [activeGroupId]: true }))

  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const raw = localStorage.getItem(groupsStorageKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
          setOpenGroups({ ...parsed, [activeGroupId]: true })
          return
        }
      }
    } catch {}
    setOpenGroups((prev) => ({ ...prev, [activeGroupId]: true }))
  }, [activeGroupId, groupsStorageKey])

  const updateOpenGroups = (updater: (p: Record<string, boolean>) => Record<string, boolean>) => {
    setOpenGroups((prev) => {
      const next = updater(prev)
      if (settings.rememberCollapse) {
        try {
          localStorage.setItem(groupsStorageKey, JSON.stringify(next))
        } catch {}
      }
      return next
    })
  }

  // Close overlays on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false)
        setSearchOpen(false)
        setCompactSettingsOpen(false)
        setExitPromptOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Left-edge swipe to open slide-out
  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!t || t.clientX > 26 || menuOpen) return
      touchStartRef.current = { x: t.clientX, y: t.clientY }
    }
    const onEnd = (e: TouchEvent) => {
      const s = touchStartRef.current
      touchStartRef.current = null
      const t = e.changedTouches[0]
      if (s && t && t.clientX - s.x > 50 && Math.abs(t.clientY - s.y) < 60) {
        setMenuOpen(true)
      }
    }
    window.addEventListener("touchstart", onStart, { passive: true })
    window.addEventListener("touchend", onEnd, { passive: true })
    return () => {
      window.removeEventListener("touchstart", onStart)
      window.removeEventListener("touchend", onEnd)
    }
  }, [menuOpen])

  const performExit = () => {
    setMenuOpen(false)
    setSearchOpen(false)
    setCompactSettingsOpen(false)
    setExitPromptOpen(false)
    const dest =
      settings.exitTarget === "slh_dashboard"
        ? "/?page=dashboard"
        : entryInfo.url || "/?page=dashboard"
    if (onExit) {
      onExit(dest)
    } else {
      router.push(dest)
    }
  }

  const handleRequestExit = () => {
    if (!skipUnsavedPrompt && hasUnsavedChanges) {
      setExitPromptOpen(true)
      return
    }
    performExit()
  }

  const handleBackClick = () => {
    setMenuOpen(false)
    if (onBack) {
      onBack()
      return
    }
    if (activePageId !== effectiveHomeId) {
      onSelectPage(effectiveHomeId)
      return
    }
    smartBack(entryInfo.url || "/?page=dashboard")
  }

  const backTooltip = `Back to ${
    previousPageLabel ||
    (activePageId !== effectiveHomeId
      ? pages.find((p) => p.id === effectiveHomeId)?.label || appTitle
      : entryInfo.label || "previous page")
  }`

  const allGroupsOpen = groups.length > 0 && groups.every((g) => Boolean(openGroups[g.id]))
  const toggleAllGroups = () => {
    const n = !allGroupsOpen
    updateOpenGroups(() => {
      const out: Record<string, boolean> = {}
      groups.forEach((g) => (out[g.id] = n))
      return out
    })
  }

  const hiddenList = useMemo(() => orderedPages.filter((p) => hiddenSet.has(p.id)), [orderedPages, hiddenSet])
  const filteredSearch = useMemo(() => {
    const q = (searchOpen ? searchQuery : menuSearch).trim().toLowerCase()
    if (!q) return orderedPages
    return orderedPages.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        (p.keywords || []).some((k) => k.toLowerCase().includes(q))
    )
  }, [orderedPages, searchOpen, searchQuery, menuSearch])

  const displayName =
    (user?.user_metadata as any)?.full_name ||
    (user?.user_metadata as any)?.name ||
    (user?.email ? user.email.split("@")[0] : "Account")
  const displayEmail = user?.email || ""

  return (
    <div className="h-full w-full max-w-full box-border overflow-hidden flex flex-col bg-slate-950 text-white">
      {/* SHARED STANDALONE EXTERNAL-APP HEADER (identical to Health 751f0ad, zero clipping 320–1280px) */}
      <header className="shrink-0 w-full max-w-full box-border sticky top-0 z-40 bg-slate-950/95 backdrop-blur-md border-b border-white/10 px-1.5 sm:px-3 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
        <div className="flex flex-nowrap items-center justify-between gap-1 sm:gap-1.5 w-full min-w-0">
          {/* Left: Back + Menu button (hamburger + current page) + optional status badge */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 overflow-hidden">
            <HealthTooltip content={backTooltip}>
              <button
                type="button"
                onClick={handleBackClick}
                aria-label={backTooltip}
                className="min-h-[40px] min-w-[38px] px-2 sm:px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-100 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </button>
            </HealthTooltip>

            <HealthTooltip content={`Open ${appTitle} menu`}>
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label={`Open ${appTitle} menu`}
                aria-expanded={menuOpen}
                className="min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 min-w-0 max-w-full cursor-pointer"
              >
                <Menu className="h-4 w-4 text-blue-400 shrink-0" />
                {appIcon && <span className="hidden md:inline-flex shrink-0">{appIcon}</span>}
                <span className="truncate">{activePage?.label || appTitle}</span>
                {hiddenSet.has(activePageId) && (
                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-200 text-[10px] font-bold shrink-0">
                    Hidden
                  </span>
                )}
              </button>
            </HealthTooltip>

            {headerStatusBadge && <div className="hidden sm:flex items-center shrink-0">{headerStatusBadge}</div>}
          </div>

          {/* Right: App actions + Search + Help (?) + Settings + Red Exit */}
          <div className="flex flex-nowrap items-center gap-1 sm:gap-1.5 shrink-0">
            {headerExtraActions}

            <HealthTooltip content={`Search ${appTitle} pages`}>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("")
                  setSearchOpen(true)
                }}
                aria-label={`Search ${appTitle} pages`}
                className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 inline-flex items-center justify-center cursor-pointer"
              >
                <Search className="h-4 w-4 text-blue-400" />
              </button>
            </HealthTooltip>

            {onOpenHelp && (
              <HealthTooltip content={`Open ${appTitle} Help`}>
                <button
                  type="button"
                  onClick={onOpenHelp}
                  aria-label={`${appTitle} Help`}
                  className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}

            <HealthTooltip content={`${appTitle} Settings`}>
              <button
                type="button"
                onClick={() => {
                  if (onOpenSettings) onOpenSettings()
                  else setCompactSettingsOpen(true)
                }}
                aria-label={`${appTitle} Settings`}
                className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Settings className="h-4 w-4 text-blue-400" />
              </button>
            </HealthTooltip>

            <HealthTooltip content={`Exit ${appTitle}`}>
              <button
                type="button"
                onClick={handleRequestExit}
                aria-label={`Exit ${appTitle}`}
                className="min-h-[40px] min-w-[38px] px-2 sm:px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-200 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Exit</span>
              </button>
            </HealthTooltip>
          </div>
        </div>
      </header>

      {/* SLIM ALWAYS-VISIBLE LEFT EDGE TAB */}
      {!menuOpen && (
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label={`Open ${appTitle} slide-out menu`}
          className="fixed left-0 top-1/2 -translate-y-1/2 z-30 w-2.5 hover:w-4 h-16 rounded-r-full bg-blue-500/40 hover:bg-blue-500/80 transition-all cursor-pointer"
        />
      )}

      {/* MAIN CONTENT */}
      <div className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden relative">{children}</div>

      {/* SLIDE-OUT MENU */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex" onClick={() => setMenuOpen(false)}>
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
              if (s && t && s.x - t.clientX > 50 && Math.abs(t.clientY - s.y) < 60) setMenuOpen(false)
            }}
          >
            <div className="p-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-black text-sm text-white truncate">
                {appIcon}
                <span className="truncate">{appTitle}</span>
              </div>
              <div className="flex items-center gap-1">
                {groups.length > 1 && <CollapseAllToggle allExpanded={allGroupsOpen} onToggle={toggleAllGroups} />}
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
                  placeholder={`Filter ${appTitle} pages...`}
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {menuSearch.trim() ? (
                filteredSearch.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectPage(item.id)
                      setMenuOpen(false)
                      setMenuSearch("")
                    }}
                    className={`w-full min-h-[44px] px-3 rounded-xl text-left text-xs font-semibold flex items-center justify-between cursor-pointer ${
                      item.id === activePageId ? "bg-blue-600 text-white" : "bg-slate-950/60 hover:bg-slate-800 text-slate-200"
                    }`}
                  >
                    <span>{item.label}</span>
                    {hiddenSet.has(item.id) && <span className="text-[10px] text-amber-300">Hidden</span>}
                  </button>
                ))
              ) : (
                groups.map((g) => {
                  const isOpen = Boolean(openGroups[g.id])
                  return (
                    <div key={g.id} className="rounded-xl bg-slate-950/50 border border-slate-800/80 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateOpenGroups((p) => ({ ...p, [g.id]: !p[g.id] }))}
                        className="w-full min-h-[42px] px-3 flex items-center justify-between text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
                      >
                        <span>{g.label}</span>
                        {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </button>
                      {isOpen && (
                        <div className="px-1.5 pb-1.5 space-y-1">
                          {g.items.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                onSelectPage(item.id)
                                setMenuOpen(false)
                              }}
                              className={`w-full min-h-[44px] px-3 rounded-lg text-left text-xs font-semibold flex items-center justify-between cursor-pointer ${
                                item.id === activePageId ? "bg-blue-600 text-white" : "hover:bg-slate-800 text-slate-200"
                              }`}
                            >
                              <span className="truncate">{item.label}</span>
                              {item.badge && item.badge > 0 ? (
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-200 text-[10px] font-bold">
                                  {item.badge}
                                </span>
                              ) : null}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            {/* FOOTER: Hidden pages + Exit + Account Row */}
            <div className="p-2.5 border-t border-slate-800 space-y-1.5">
              {hiddenList.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowHiddenFooter((v) => !v)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-slate-800/70 text-xs font-semibold text-amber-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <EyeOff className="h-3.5 w-3.5" /> Hidden pages ({hiddenList.length})
                    </span>
                    {showHiddenFooter ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  {showHiddenFooter && (
                    <div className="mt-1 space-y-1 max-h-28 overflow-y-auto">
                      {hiddenList.map((hp) => (
                        <button
                          key={hp.id}
                          type="button"
                          onClick={() => {
                            onSelectPage(hp.id)
                            setMenuOpen(false)
                          }}
                          className="w-full min-h-[36px] px-3 rounded-lg bg-slate-950 hover:bg-slate-800 text-left text-xs text-slate-300 cursor-pointer"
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
                className="w-full min-h-[42px] px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-bold text-red-200 hover:text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="h-4 w-4" /> Exit {appTitle}
              </button>

              {/* Account row so login info is never lost */}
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
                  <div className="text-[11px] font-bold text-white truncate">{displayName}</div>
                  {displayEmail && <div className="text-[10px] text-slate-400 truncate">{displayEmail}</div>}
                </div>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* SEARCH MODAL */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-start justify-center p-4 pt-16" onClick={() => setSearchOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-3 border-b border-slate-800 flex items-center gap-2">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${appTitle} pages...`}
                className="flex-1 bg-transparent text-sm text-white outline-none"
              />
              <button type="button" onClick={() => setSearchOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {filteredSearch.map((item) => (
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
                    {item.tooltip && <div className="text-[11px] text-slate-400 line-clamp-1">{item.tooltip}</div>}
                  </div>
                  {hiddenSet.has(item.id) && <span className="text-[10px] text-amber-300 shrink-0">Hidden</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* COMPACT SETTINGS SHEET (for external apps without their own Settings modal) */}
      {compactSettingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3" onClick={() => setCompactSettingsOpen(false)}>
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-4 space-y-4 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black text-white">{appTitle} Settings</h3>
              <button type="button" onClick={() => setCompactSettingsOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="font-bold text-slate-300 block">When I exit {appTitle}, go to:</label>
              <select
                value={settings.exitTarget}
                onChange={(e) => updateSettings((p) => ({ ...p, exitTarget: e.target.value as any }))}
                className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="previous">Page I came from (default)</option>
                <option value="slh_dashboard">SLH dashboard</option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <span className="font-semibold text-slate-200">Remember menu collapse state</span>
              <input
                type="checkbox"
                checked={settings.rememberCollapse}
                onChange={(e) => updateSettings((p) => ({ ...p, rememberCollapse: e.target.checked }))}
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <div className="space-y-1.5">
              <div className="font-bold text-slate-300">Menu pages (show/hide &amp; reorder)</div>
              {orderedPages.map((pg, idx) => {
                const isHidden = hiddenSet.has(pg.id)
                const cannotHide = Boolean(pg.lockedVisible) || pg.id === activePageId
                return (
                  <div key={pg.id} className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                    <span className={`font-semibold ${isHidden ? "text-slate-500 line-through" : "text-white"}`}>{pg.label}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          updateSettings((p) => {
                            const arr = [...p.pageOrder]
                            const [m] = arr.splice(idx, 1)
                            arr.splice(idx - 1, 0, m)
                            return { ...p, pageOrder: arr }
                          })
                        }
                        className="h-8 w-8 rounded-lg bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedPages.length - 1}
                        onClick={() =>
                          updateSettings((p) => {
                            const arr = [...p.pageOrder]
                            const [m] = arr.splice(idx, 1)
                            arr.splice(idx + 1, 0, m)
                            return { ...p, pageOrder: arr }
                          })
                        }
                        className="h-8 w-8 rounded-lg bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={cannotHide}
                        onClick={() =>
                          updateSettings((p) => ({
                            ...p,
                            hiddenPages: isHidden
                              ? p.hiddenPages.filter((x) => x !== pg.id)
                              : [...p.hiddenPages, pg.id],
                          }))
                        }
                        className="h-8 px-2 rounded-lg bg-slate-800 disabled:opacity-30 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isHidden ? <EyeOff className="h-3.5 w-3.5 text-amber-300" /> : <Eye className="h-3.5 w-3.5 text-slate-200" />}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* UNSAVED CHANGES EXIT PROMPT (skipped when skipUnsavedPrompt is true) */}
      {exitPromptOpen && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-white">You have unsaved changes</h3>
            <p className="text-xs text-slate-300">Save your changes before leaving {appTitle}, discard them, or stay.</p>
            <div className="flex flex-col sm:flex-row gap-2">
              {onSaveUnsaved && (
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveUnsaved()
                    performExit()
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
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
                className="flex-1 min-h-[42px] rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => setExitPromptOpen(false)}
                className="flex-1 min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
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
