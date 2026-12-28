"use client"

import React, { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { StickyNote, AlertTriangle, RefreshCw, X } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { useNotesStore } from "@/store/notes"
import StickyNotes from "@/components/StickyNotes"
import {
  resolveStickySourceContext,
  formatStickySourceLabel,
  type StickySourceContext,
} from "@/lib/sticky-source-context"
import {
  STICKY_BTN_PREFS_EVENT,
  STICKY_BTN_SIZE,
  defaultStickyButtonPrefs,
  getStickyButtonDevice,
  loadStickyButtonPrefs,
  resolveSafeButtonPosition,
  saveStickyButtonPrefs,
  type StickyButtonDevice,
  type StickyButtonPrefs,
} from "@/lib/sticky-button-prefs"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

class StickyNotesErrorBoundary extends Component<
  { children: React.ReactNode; onClose: () => void },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode; onClose: () => void }) {
    super(props)
    this.state = { hasError: false, message: "" }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "Unexpected error" }
  }

  componentDidCatch(error: Error) {
    console.error("[GlobalStickyNotes] Isolated error inside Sticky Notes popup:", error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full flex items-center justify-center bg-zinc-950 text-zinc-100 p-6 rounded-2xl border border-zinc-800">
          <div className="max-w-md w-full rounded-2xl bg-zinc-900 border border-red-500/30 p-6 space-y-4 text-center shadow-2xl">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">Sticky Notes ran into a problem</h3>
              <p className="text-xs text-zinc-400 mt-1">
                Your underlying screen is unaffected. You can retry Sticky Notes or close this popup.
              </p>
              {this.state.message && (
                <p className="text-[11px] text-red-300 mt-2 font-mono break-words">{this.state.message}</p>
              )}
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: "" })}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry
              </button>
              <button
                type="button"
                onClick={this.props.onClose}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Close
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

const DRAG_THRESHOLD_PX = 6

function GlobalStickyNotesLauncherInner() {
  const { user, isLocked, mustChangePassword, getAppAccess } = useAuth()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [open, setOpen] = useState(false)
  const [sourceContext, setSourceContext] = useState<StickySourceContext | null>(null)
  const [prefs, setPrefs] = useState<StickyButtonPrefs>(() => defaultStickyButtonPrefs())
  const [device, setDevice] = useState<StickyButtonDevice>("desktop")
  const [renderedPos, setRenderedPos] = useState<{ x: number; y: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const hasUnsavedRef = useRef(false)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const dragStateRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    origX: number
    origY: number
    moved: boolean
    lastX: number
    lastY: number
  } | null>(null)

  const canAccessStickyNotes = Boolean(
    user && !isLocked && !mustChangePassword && getAppAccess("type-sticky-notes") !== "none"
  )

  const notes = useNotesStore((s) => s.notes)
  const lastFetchedAt = useNotesStore((s) => s.lastFetchedAt)
  const lastUserId = useNotesStore((s) => s.lastUserId)
  const refreshNotes = useNotesStore((s) => s.refresh)

  // Fetch sticky notes at most once per session (reuses 10m store cache; zero polling)
  useEffect(() => {
    if (!canAccessStickyNotes || !user?.id) return
    if (lastUserId !== user.id || !lastFetchedAt) {
      void refreshNotes(false)
    }
  }, [canAccessStickyNotes, user?.id, lastUserId, lastFetchedAt, refreshNotes])

  const currentSourceApp = useMemo(() => {
    const searchStr = searchParams?.toString()
    const ctx = resolveStickySourceContext(pathname || "/", searchStr ? `?${searchStr}` : "")
    return (ctx.source_app || "").trim()
  }, [pathname, searchParams])

  const pageStickyCount = useMemo(() => {
    if (!currentSourceApp || currentSourceApp === "Sticky Notes") return 0
    return notes.reduce(
      (count, n) => ((n.source_app || "").trim() === currentSourceApp ? count + 1 : count),
      0
    )
  }, [notes, currentSourceApp])

  const isOnFullStickyPage =
    pathname === "/" && (searchParams?.get("page") || "") === "type-sticky-notes"

  const isAuthUtilityRoute = pathname?.startsWith("/auth/")

  // Load per-user desktop/mobile button prefs & listen for live updates from Settings
  useEffect(() => {
    if (!user?.id) {
      setPrefs(defaultStickyButtonPrefs())
      return
    }
    setPrefs(loadStickyButtonPrefs(user.id))

    const onPrefsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail
      if (!detail || detail.userId === user.id) {
        setPrefs(detail?.prefs || loadStickyButtonPrefs(user.id))
      }
    }
    window.addEventListener(STICKY_BTN_PREFS_EVENT, onPrefsChanged)
    return () => window.removeEventListener(STICKY_BTN_PREFS_EVENT, onPrefsChanged)
  }, [user?.id])

  // Immediately close popup and hide note content if app locks or session ends
  useEffect(() => {
    if (!canAccessStickyNotes && open) {
      hasUnsavedRef.current = false
      setOpen(false)
    }
  }, [canAccessStickyNotes, open])

  // Compute safe on-screen position (temporary collision avoidance NEVER overwrites saved prefs!)
  const recomputeSafePosition = useCallback(() => {
    if (typeof window === "undefined") return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const dev = getStickyButtonDevice(vw)
    setDevice(dev)
    const activePrefs = prefs[dev]
    const safe = resolveSafeButtonPosition(activePrefs, vw, vh, STICKY_BTN_SIZE)
    setRenderedPos(safe)
  }, [prefs])

  useEffect(() => {
    if (!canAccessStickyNotes || isOnFullStickyPage || isAuthUtilityRoute || isDragging) return
    recomputeSafePosition()
    const onResize = () => recomputeSafePosition()
    const onScroll = () => recomputeSafePosition()
    window.addEventListener("resize", onResize)
    window.addEventListener("scroll", onScroll, { passive: true, capture: true })
    const t = setTimeout(recomputeSafePosition, 250)
    return () => {
      clearTimeout(t)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("scroll", onScroll, true)
    }
  }, [canAccessStickyNotes, isOnFullStickyPage, isAuthUtilityRoute, isDragging, recomputeSafePosition, pathname, searchParams])

  const restoreFocus = useCallback(() => {
    const prev = previousFocusRef.current
    previousFocusRef.current = null
    if (prev && document.contains(prev) && typeof prev.focus === "function") {
      try {
        prev.focus()
      } catch {}
    }
  }, [])

  const requestClose = useCallback(() => {
    if (hasUnsavedRef.current) {
      if (!window.confirm("You have unsaved text in your sticky note. Discard it and close?")) {
        return
      }
    }
    hasUnsavedRef.current = false
    setOpen(false)
    setTimeout(restoreFocus, 0)
  }, [restoreFocus])

  const openPopup = useCallback(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const ctx = resolveStickySourceContext()
    setSourceContext(ctx)
    setOpen(true)
  }, [])

  // Pointer drag handlers (6px movement threshold so dragging NEVER opens the popup)
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (e.button !== 0 && e.pointerType === "mouse") return
    const cur = renderedPos || { x: window.innerWidth - 60, y: window.innerHeight - 130 }
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
      moved: false,
      lastX: cur.x,
      lastY: cur.y,
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {}
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current
    if (!st || st.pointerId !== e.pointerId) return
    e.stopPropagation()
    const dx = e.clientX - st.startX
    const dy = e.clientY - st.startY
    if (!st.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      st.moved = true
      setIsDragging(true)
    }
    if (st.moved) {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const nx = Math.max(8, Math.min(vw - STICKY_BTN_SIZE - 8, Math.round(st.origX + dx)))
      const ny = Math.max(8, Math.min(vh - STICKY_BTN_SIZE - 8, Math.round(st.origY + dy)))
      st.lastX = nx
      st.lastY = ny
      setRenderedPos({ x: nx, y: ny })
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current
    if (!st || st.pointerId !== e.pointerId) return
    e.stopPropagation()
    dragStateRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {}

    if (st.moved) {
      setIsDragging(false)
      // Snap clear of obstacles & clamp on screen, then save user's explicit dragged position for this device
      const vw = window.innerWidth
      const vh = window.innerHeight
      const dev = getStickyButtonDevice(vw)
      const snapped = resolveSafeButtonPosition(
        { ...prefs[dev], customPos: { x: st.lastX, y: st.lastY } },
        vw,
        vh,
        STICKY_BTN_SIZE
      )
      setRenderedPos(snapped)
      if (user?.id) {
        const next: StickyButtonPrefs = {
          ...prefs,
          [dev]: { ...prefs[dev], customPos: snapped },
        }
        setPrefs(saveStickyButtonPrefs(user.id, next))
      }
      return
    }

    // Genuine click (moved < 6px) -> open Sticky Notes popup
    openPopup()
  }

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null
      setIsDragging(false)
      recomputeSafePosition()
    }
  }

  // Capture-phase Escape handler while popup is open so it never leaks to an underlying sub-app modal
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      e.preventDefault()
      requestClose()
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [open, requestClose])

  useEffect(() => {
    if (open && dialogRef.current) {
      dialogRef.current.focus()
    }
  }, [open])

  if (!canAccessStickyNotes || isOnFullStickyPage || isAuthUtilityRoute) {
    return null
  }

  const activeDevicePrefs = prefs[device]

  return (
    <>
      {/* Draggable, Collision-Safe Global Sticky Notes Button */}
      {!open && activeDevicePrefs.visible && renderedPos && (
        <div
          className={`fixed z-[210] print:hidden ${isDragging ? "" : "transition-[left,top] duration-150"}`}
          style={{
            left: `${renderedPos.x}px`,
            top: `${renderedPos.y}px`,
            touchAction: "none",
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <HealthTooltip
            content={
              pageStickyCount > 0
                ? `Sticky Notes — ${pageStickyCount} for ${currentSourceApp} (click to open, drag to move)`
                : "Sticky Notes (click to open, drag to move)"
            }
          >
            <button
              type="button"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  e.stopPropagation()
                  openPopup()
                }
              }}
              aria-label={
                pageStickyCount > 0
                  ? `Open Sticky Notes (${pageStickyCount} for ${currentSourceApp})`
                  : "Open Sticky Notes"
              }
              title={
                pageStickyCount > 0
                  ? `Sticky Notes (${pageStickyCount} for ${currentSourceApp}, drag to move)`
                  : "Sticky Notes (drag to move)"
              }
              data-global-sticky-launcher="true"
              className={`relative h-11 w-11 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 shadow-lg shadow-amber-900/40 border border-amber-200/60 flex items-center justify-center select-none ${
                isDragging ? "cursor-grabbing scale-105 ring-2 ring-amber-200" : "cursor-pointer active:scale-95"
              }`}
            >
              <StickyNote className="h-5 w-5 pointer-events-none" />
              {pageStickyCount > 0 && (
                <span
                  data-sticky-count-badge="true"
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-zinc-950 text-amber-300 border border-amber-200/80 text-[10px] font-black leading-none flex items-center justify-center shadow"
                >
                  {pageStickyCount > 99 ? "99+" : pageStickyCount}
                </span>
              )}
            </button>
          </HealthTooltip>
        </div>
      )}

      {/* Scoped Sticky Notes Popup Overlay (z-[220] — sits above host modals without closing them) */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sticky Notes Popup"
          className="fixed inset-0 z-[220] bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 md:p-6 print:hidden"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            if (e.target === e.currentTarget) {
              requestClose()
            }
          }}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl h-[92dvh] max-h-[92dvh] flex flex-col outline-none shadow-2xl rounded-2xl overflow-hidden"
          >
            {sourceContext && (
              <div className="px-3.5 py-1.5 bg-amber-500/15 border-x border-t border-amber-400/30 rounded-t-2xl flex items-center justify-between gap-2 text-[11px] text-amber-200 shrink-0">
                <span className="truncate">
                  Opened from: <strong className="text-amber-100">{formatStickySourceLabel(sourceContext)}</strong>
                  <span className="hidden sm:inline text-amber-300/75 ml-2">
                    • New notes automatically save under From {sourceContext.source_app}. Closing returns you right where you left off.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={requestClose}
                  className="px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-bold shrink-0 cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}
            <div className="flex-1 min-h-0">
              <StickyNotesErrorBoundary
                onClose={() => {
                  hasUnsavedRef.current = false
                  setOpen(false)
                  setTimeout(restoreFocus, 0)
                }}
              >
                <StickyNotes
                  isPopup={true}
                  onClosePopup={requestClose}
                  sourceContext={sourceContext}
                  onUnsavedChange={(dirty) => {
                    hasUnsavedRef.current = dirty
                  }}
                />
              </StickyNotesErrorBoundary>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default function GlobalStickyNotesLauncher() {
  return (
    <Suspense fallback={null}>
      <GlobalStickyNotesLauncherInner />
    </Suspense>
  )
}
