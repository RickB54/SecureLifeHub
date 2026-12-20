"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  Activity,
  BookOpen,
  Briefcase,
  Calendar,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  CreditCard,
  Database,
  FileText,
  Globe,
  HelpCircle,
  Home,
  Hospital,
  Image,
  Key,
  LayoutDashboard,
  Lock,
  Pill,
  Plane,
  Search,
  Settings,
  Shield,
  Sparkles,
  Star,
  StickyNote,
  Target,
  Trash2,
  User,
  Users,
  Wand2,
  Wrench,
  X,
} from "lucide-react"
import { useAuth } from "./auth-provider"
import { useUnifiedFavorites } from "@/lib/dashboard-settings"
import { isAdminPanelEmail } from "@/lib/admin-activity-tracker"
import { getAllTourAppOptions, triggerGuidedTour } from "@/lib/guided-tour-config"
import { resolveFavoriteItem } from "@/lib/favoritable-pages"
import {
  SLH_MENU_GROUPS_LS_KEY,
  checkIsSlhAdmin,
  getRecentPages,
} from "@/lib/appearance-settings"
import { buildSlhMenuGroups, findMissingSlhMenuPages, type SlhMenuItem } from "@/lib/slh-menu-config"
import { getModuleDescription } from "@/lib/module-descriptions"

function MenuIcon({ iconId, className = "h-4 w-4" }: { iconId: string; className?: string }) {
  switch (iconId) {
    case "passwords": return <Key className={className} />
    case "security-audit": return <Shield className={className} />
    case "generate-password": return <Wand2 className={className} />
    case "favorites": return <Star className={className} />
    case "trash": return <Trash2 className={className} />
    case "type-health-records": return <Hospital className={className} />
    case "type-medications":
    case "type-pillbox": return <Pill className={className} />
    case "type-health-ai": return <Sparkles className={className} />
    case "type-health-issues":
    case "type-vitals":
    case "type-gdft": return <Activity className={className} />
    case "type-doctors":
    case "contacts":
    case "type-clients": return <Users className={className} />
    case "calendar": return <Calendar className={className} />
    case "type-social-security": return <Shield className={className} />
    case "secure-database": return <Database className={className} />
    case "type-app-dev-journal": return <BookOpen className={className} />
    case "type-ag-tracker": return <Activity className={className} />
    case "type-vehicles": return <Car className={className} />
    case "type-maintenance": return <Wrench className={className} />
    case "type-travel": return <Plane className={className} />
    case "type-business": return <Briefcase className={className} />
    case "financial-cards":
    case "type-subscriptions":
    case "type-bills":
    case "type-budget": return <CreditCard className={className} />
    case "type-media": return <Image className={className} />
    case "type-goals":
    case "type-habits": return <Target className={className} />
    case "type-tasks":
    case "todo": return <CheckCircle2 className={className} />
    case "type-sticky-notes":
    case "type-secure-notes": return <StickyNote className={className} />
    case "type-digital-life":
    case "type-social":
    case "type-health-portals": return <Globe className={className} />
    case "settings": return <Settings className={className} />
    case "help": return <HelpCircle className={className} />
    case "home-automation": return <Home className={className} />
    default: return <FileText className={className} />
  }
}

export interface SlhMenuDrawerProps {
  open: boolean
  onOpen?: () => void
  showEdgeHandle?: boolean
  onClose: () => void
  activePage: string
  lockedModules?: Set<string>
  onNavigateHref: (href: string, itemId: string) => void
  onOpenHelp: () => void
}

export function SlhMenuDrawer({
  open,
  onOpen,
  showEdgeHandle = false,
  onClose,
  activePage,
  lockedModules,
  onNavigateHref,
  onOpenHelp,
}: SlhMenuDrawerProps) {
  const { user } = useAuth()
  const { favorites, isFavorite, toggleFavorite } = useUnifiedFavorites(user?.id)
  const [filter, setFilter] = useState("")
  const [isAdmin, setIsAdmin] = useState(false)
  const [recentIds, setRecentIds] = useState<string[]>([])
  const [demoMenuOpen, setDemoMenuOpen] = useState(false)
  const [demoAppId, setDemoAppId] = useState("type-health-records")
  const demoApps = useMemo(() => getAllTourAppOptions(), [])
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    favorites: true,
    recent: false,
    vault: true,
    health: false,
  })
  const [mounted, setMounted] = useState(false)
  const [dragX, setDragX] = useState<number | null>(null)
  const [reducedMotion, setReducedMotion] = useState(false)

  const drawerRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null)
  const edgeSwipeRef = useRef<{ x: number; y: number; time: number; horizontal: boolean } | null>(null)
  const ignoreClickUntilRef = useRef<number>(0)

  useEffect(() => {
    setMounted(true)
    if (typeof window !== "undefined" && window.matchMedia) {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
      setReducedMotion(mq.matches)
      const listener = (e: MediaQueryListEvent) => setReducedMotion(e.matches)
      mq.addEventListener?.("change", listener)
      return () => mq.removeEventListener?.("change", listener)
    }
    if (process.env.NODE_ENV !== "production") {
      const missing = findMissingSlhMenuPages()
      if (missing.length > 0) {
        console.warn("[SLH Menu] Registry pages missing from menu:", missing)
      }
    }
  }, [])

  // Read remembered collapse state in useEffect (SSR safe)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SLH_MENU_GROUPS_LS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setOpenGroups(parsed)
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (!open) {
      setFilter("")
      if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
        if (drawerRef.current?.contains(document.activeElement) || document.activeElement === searchRef.current) {
          document.activeElement.blur()
        }
      }
      return
    }
    setRecentIds(getRecentPages())
    if (user?.id) {
      checkIsSlhAdmin(user.id).then(setIsAdmin).catch(() => {})
    }
    const isTouchDevice =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(pointer: coarse)").matches || window.matchMedia?.("(hover: none)").matches)
    setTimeout(() => {
      if (isTouchDevice) {
        drawerRef.current?.focus({ preventScroll: true })
      } else {
        searchRef.current?.focus({ preventScroll: true })
      }
    }, 40)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        onClose()
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose, user?.id])

  const saveGroupState = (next: Record<string, boolean>) => {
    setOpenGroups(next)
    try {
      localStorage.setItem(SLH_MENU_GROUPS_LS_KEY, JSON.stringify(next))
    } catch {}
  }

  const toggleGroup = (id: string) => {
    saveGroupState({ ...openGroups, [id]: !openGroups[id] })
  }

  const baseGroups = useMemo(() => buildSlhMenuGroups({ isAdmin }), [isAdmin])

  const favItems: SlhMenuItem[] = useMemo(
    () =>
      favorites
        .map((fid) => resolveFavoriteItem(fid))
        .filter((f) => !f.isUnavailable && f.href)
        .map((f) => ({
          id: `fav:${f.id}`,
          favId: f.id,
          label: f.label,
          href: f.href!,
          iconId: f.iconId,
          keywords: [f.label.toLowerCase(), (f.parentLabel || "").toLowerCase()],
        })),
    [favorites]
  )

  const recentItems: SlhMenuItem[] = useMemo(
    () =>
      recentIds
        .map((rid) => resolveFavoriteItem(rid))
        .filter((r) => !r.isUnavailable && r.href)
        .map((r) => ({
          id: `recent:${r.id}`,
          favId: r.id,
          label: r.label,
          href: r.href!,
          iconId: r.iconId,
          keywords: [r.label.toLowerCase()],
        })),
    [recentIds]
  )

  const allGroups = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const merged = [
      ...(favItems.length > 0 ? [{ id: "favorites", label: "Favorites", accent: "amber", items: favItems }] : []),
      ...(recentItems.length > 0 ? [{ id: "recent", label: "Recent", accent: "sky", items: recentItems }] : []),
      ...baseGroups,
    ]
    if (!q) return merged
    return merged
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (it) => it.label.toLowerCase().includes(q) || it.keywords.some((k) => k.includes(q))
        ),
      }))
      .filter((g) => g.items.length > 0)
  }, [favItems, recentItems, baseGroups, filter])

  const allExpanded = allGroups.length > 0 && allGroups.every((g) => openGroups[g.id])
  const toggleAllGroups = () => {
    const nextVal = !allExpanded
    const next: Record<string, boolean> = {}
    allGroups.forEach((g) => (next[g.id] = nextVal))
    saveGroupState(next)
  }

  // Helper: ignore edge swipes while a modal, lock screen, or fullscreen view is active
  const isSwipeBlocked = (target: EventTarget | null) => {
    if (typeof document === "undefined") return true
    if (document.querySelector('[role="dialog"][aria-modal="true"], [data-slh-fullscreen="true"]')) return true
    if (target instanceof HTMLElement) {
      if (target.closest('[role="dialog"], [aria-modal="true"], [data-no-edge-swipe="true"]')) return true
    }
    return false
  }

  const handleEdgeTouchStart = (e: React.TouchEvent) => {
    if (open || !onOpen || e.touches.length !== 1) return
    if (isSwipeBlocked(e.target)) return
    const t = e.touches[0]
    edgeSwipeRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), horizontal: false }
  }

  const handleEdgeTouchMove = (e: React.TouchEvent) => {
    const start = edgeSwipeRef.current
    if (!start || e.touches.length !== 1) return
    const t = e.touches[0]
    const dx = t.clientX - start.x
    const dy = Math.abs(t.clientY - start.y)
    if (!start.horizontal) {
      if (dy > 14 && dy > Math.abs(dx)) {
        edgeSwipeRef.current = null
        setDragX(null)
        return
      }
      if (dx > 10 && dx > dy * 1.4) {
        start.horizontal = true
      }
    }
    if (start.horizontal) {
      if (e.cancelable) e.preventDefault()
      setDragX(Math.max(0, Math.min(340, dx)))
    }
  }

  const handleEdgeTouchEnd = (e: React.TouchEvent) => {
    const start = edgeSwipeRef.current
    edgeSwipeRef.current = null
    if (!start || !onOpen) {
      setDragX(null)
      return
    }
    const endX = e.changedTouches[0]?.clientX ?? start.x
    const dx = endX - start.x
    const dt = Math.max(1, Date.now() - start.time)
    const velocity = dx / dt // px/ms
    setDragX(null)
    if (start.horizontal && (dx >= 40 || dx >= 320 * 0.35 || velocity > 0.35)) {
      if (e.cancelable) e.preventDefault()
      ignoreClickUntilRef.current = Date.now() + 300
      onOpen()
    }
  }

  if (!mounted) return null

  if (!open) {
    if (!showEdgeHandle || !onOpen) return null
    const drawerWidth = 320
    const isDragging = dragX !== null && dragX > 0
    return createPortal(
      <>
        {/* Invisible left-edge swipe-to-open zone (starts 4px in to avoid fighting Android Back gesture) */}
        <div
          aria-hidden="true"
          data-slh-edge-swipe-zone="true"
          onTouchStart={handleEdgeTouchStart}
          onTouchMove={handleEdgeTouchMove}
          onTouchEnd={handleEdgeTouchEnd}
          onTouchCancel={() => {
            edgeSwipeRef.current = null
            setDragX(null)
          }}
          style={{
            left: "calc(env(safe-area-inset-left, 0px) + 4px)",
            top: "56px",
            bottom: "env(safe-area-inset-bottom, 0px)",
            touchAction: "pan-y",
          }}
          className="fixed w-[28px] z-[9490] bg-transparent"
        />

        {/* Visual drag preview when pulling open from the left edge */}
        {isDragging && (
          <div
            aria-hidden="true"
            style={{
              transform: `translateX(${dragX - drawerWidth}px)`,
              width: `${drawerWidth}px`,
            }}
            className={`fixed top-0 left-0 h-[100dvh] z-[9510] bg-slate-950/95 border-r border-white/15 shadow-2xl pointer-events-none ${
              reducedMotion ? "" : "transition-none"
            }`}
          />
        )}

        {/* Solid blue 16x64px left-edge handle with 44px-wide touch target */}
        <button
          type="button"
          onClick={onOpen}
          onTouchStart={handleEdgeTouchStart}
          onTouchMove={handleEdgeTouchMove}
          onTouchEnd={handleEdgeTouchEnd}
          onTouchCancel={() => {
            edgeSwipeRef.current = null
            setDragX(null)
          }}
          aria-label="Open side panel"
          title="Open side panel"
          style={{
            left: "env(safe-area-inset-left, 0px)",
            touchAction: "pan-y",
          }}
          className="fixed top-1/2 -translate-y-1/2 z-[9500] h-[64px] min-h-[44px] w-[44px] flex items-center justify-start bg-transparent cursor-pointer touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <span className="h-[64px] w-[16px] rounded-r-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 border border-l-0 border-blue-300/70 text-white flex items-center justify-center shadow-[0_2px_12px_rgba(37,99,235,0.55)] transition-colors">
            <ChevronRight className="h-3.5 w-3.5 stroke-[2.5]" />
          </span>
        </button>
      </>,
      document.body
    )
  }

  const displayName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "User"
  const email = user?.email || ""

  return createPortal(
    <div className="fixed inset-0 z-[120] flex">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-out Drawer */}
      <aside
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="SLH Menu"
        onClickCapture={(e) => {
          if (Date.now() < ignoreClickUntilRef.current) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 1) {
            touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now() }
          }
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current || e.changedTouches.length !== 1) return
          const dx = e.changedTouches[0].clientX - touchStartRef.current.x
          const dy = Math.abs(e.changedTouches[0].clientY - touchStartRef.current.y)
          touchStartRef.current = null
          if (dy < 60 && dx <= -50) onClose()
        }}
        className={`relative z-10 w-[86vw] max-w-[340px] h-[100dvh] bg-slate-950 border-r border-white/10 shadow-2xl flex flex-col text-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${
          reducedMotion ? "" : "animate-in slide-in-from-left duration-200"
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0">
              <Shield className="h-4 w-4 text-blue-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black tracking-tight truncate">SLH Menu</h2>
              <p className="text-[10px] text-slate-400 truncate">All apps &amp; sub-pages</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleAllGroups}
              title={allExpanded ? "Collapse all groups" : "Expand all groups"}
              aria-label={allExpanded ? "Collapse all groups" : "Expand all groups"}
              className="h-8 w-8 rounded-lg hover:bg-white/10 text-slate-300 inline-flex items-center justify-center cursor-pointer"
            >
              {allExpanded ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close SLH Menu"
              aria-label="Close SLH Menu"
              className="h-8 w-8 rounded-lg hover:bg-white/10 text-slate-300 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter input */}
        <div className="px-3 py-2.5 border-b border-white/5 shrink-0">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={filter}
              onFocus={(e) => {
                if (Date.now() < ignoreClickUntilRef.current) {
                  e.currentTarget.blur()
                }
              }}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter pages..."
              aria-label="Filter pages"
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
            {filter && (
              <button
                type="button"
                onClick={() => setFilter("")}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2 overscroll-contain">
          {allGroups.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No pages match &quot;{filter}&quot;.</div>
          ) : (
            allGroups.map((group) => {
              const isOpen = filter.trim().length > 0 ? true : Boolean(openGroups[group.id])
              return (
                <React.Fragment key={group.id}>
                  {group.label === "Settings & Help" && (
                    <div className="rounded-xl bg-blue-950/35 border border-blue-500/25 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setDemoMenuOpen((v) => !v)}
                        aria-expanded={demoMenuOpen}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-blue-900/20 cursor-pointer"
                      >
                        <span className="text-xs font-black text-blue-200">Demo</span>
                        <span className="text-[10px] text-blue-300/80">{demoMenuOpen ? "Hide" : "Tour"}</span>
                      </button>
                      {demoMenuOpen && (
                        <div className="px-3 pb-2.5 pt-1.5 border-t border-blue-500/20 space-y-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose()
                              triggerGuidedTour("dashboard")
                            }}
                            className="w-full h-8 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
                          >
                            Dashboard tour
                          </button>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={demoAppId}
                              aria-label="Choose app to tour"
                              onChange={(e) => setDemoAppId(e.target.value)}
                              className="flex-1 h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white"
                            >
                              {demoApps.map((a) => (
                                <option key={a.id} value={a.id}>{a.label}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                onClose()
                                triggerGuidedTour("app", demoAppId)
                              }}
                              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white cursor-pointer shrink-0"
                            >
                              Tour an app
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="rounded-xl bg-slate-900/70 border border-white/5 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isOpen}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-black text-slate-200">
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      {group.id === "favorites" && <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400 shrink-0" />}
                      {group.id === "recent" && <Clock className="h-3.5 w-3.5 text-sky-400 shrink-0" />}
                      <span>{group.label}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-white/5 text-[10px] font-bold text-slate-400">
                      {group.items.length}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t border-white/5 divide-y divide-white/[0.03]">
                      {group.items.map((item) => {
                        const targetFavId = item.favId
                        const starred = targetFavId ? isFavorite(targetFavId) : false
                        const isLocked = Boolean(
                          lockedModules &&
                            (lockedModules.has(item.id) || (targetFavId && lockedModules.has(targetFavId)))
                        )
                        const isActive =
                          item.id === activePage ||
                          (item.favId && item.favId === activePage) ||
                          item.href.endsWith(`page=${activePage}`)

                        return (
                          <div
                            key={`${group.id}-${item.id}`}
                            className={`flex items-center justify-between gap-1 px-2 py-1 ${
                              isActive ? "bg-blue-600/20 text-blue-200" : "hover:bg-white/5 text-slate-200"
                            }`}
                          >
                            <button
                              type="button"
                              title={getModuleDescription(targetFavId || item.id, item.label)}
                              onClick={() => {
                                onClose()
                                if (item.isHelp) {
                                  onOpenHelp()
                                } else {
                                  onNavigateHref(item.href, targetFavId || item.id)
                                }
                              }}
                              className="flex-1 min-w-0 flex items-center gap-2.5 px-1.5 py-1.5 text-left text-xs font-semibold cursor-pointer"
                            >
                              <MenuIcon iconId={item.iconId} className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">{item.label}</span>
                              {isLocked && <Lock className="h-3 w-3 text-amber-400 shrink-0 ml-auto" aria-label="Locked" />}
                            </button>
                            {targetFavId && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  toggleFavorite(targetFavId)
                                }}
                                aria-label={starred ? `Remove ${item.label} from favorites` : `Add ${item.label} to favorites`}
                                title={starred ? "Remove from favorites" : "Add to favorites"}
                                className="h-7 w-7 rounded-lg hover:bg-white/10 inline-flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <Star
                                  className={`h-3.5 w-3.5 ${
                                    starred ? "text-amber-400 fill-amber-400" : "text-slate-500 hover:text-amber-300"
                                  }`}
                                />
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
                </React.Fragment>
              )
            })
          )}
        </nav>

        {/* Bottom Admin (admin-only) + Dashboard Button + User Card */}
        <div className="p-3 border-t border-white/10 space-y-2 shrink-0 bg-slate-950">
          {isAdminPanelEmail(user?.email) && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onNavigateHref("/admin", "admin")
              }}
              aria-current={activePage === "admin" ? "page" : undefined}
              className={`w-full h-9 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                activePage === "admin"
                  ? "bg-emerald-600 text-white ring-2 ring-emerald-400/60"
                  : "bg-emerald-700/80 hover:bg-emerald-600 text-white"
              }`}
            >
              <Shield className="h-4 w-4" />
              <span>Admin</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose()
              onNavigateHref("/?page=dashboard", "dashboard")
            }}
            className="w-full h-9 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>Dashboard</span>
          </button>
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-slate-900 border border-white/5">
            <div className="h-8 w-8 rounded-full bg-purple-600 flex items-center justify-center shrink-0">
              <User className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-white truncate">{displayName}</div>
              <div className="text-[10px] text-blue-400 truncate">{email}</div>
            </div>
          </div>
        </div>
      </aside>
    </div>,
    document.body
  )
}
