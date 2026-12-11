"use client"

import React, { Component, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { StickyNote, AlertTriangle, RefreshCw, X } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import StickyNotes from "@/components/StickyNotes"
import {
  resolveStickySourceContext,
  formatStickySourceLabel,
  type StickySourceContext,
} from "@/lib/sticky-source-context"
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

function GlobalStickyNotesLauncherInner() {
  const { user, isLocked, mustChangePassword, getAppAccess } = useAuth()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [open, setOpen] = useState(false)
  const [sourceContext, setSourceContext] = useState<StickySourceContext | null>(null)
  const [shiftLeft, setShiftLeft] = useState(false)
  const [shiftUp, setShiftUp] = useState(false)

  const hasUnsavedRef = useRef(false)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const canAccessStickyNotes = Boolean(
    user && !isLocked && !mustChangePassword && getAppAccess("type-sticky-notes") !== "none"
  )

  const isOnFullStickyPage =
    pathname === "/" && (searchParams?.get("page") || "") === "type-sticky-notes"

  const isAuthUtilityRoute = pathname?.startsWith("/auth/")

  // Immediately close popup and hide note content if app locks or session ends
  useEffect(() => {
    if (!canAccessStickyNotes && open) {
      hasUnsavedRef.current = false
      setOpen(false)
    }
  }, [canAccessStickyNotes, open])

  // Detect right-edge A-Z rulers and fixed mobile bottom nav bars so the icon never overlaps them
  useEffect(() => {
    if (!canAccessStickyNotes || isOnFullStickyPage || isAuthUtilityRoute) return

    const checkLayoutCollisions = () => {
      try {
        const vw = window.innerWidth
        const vh = window.innerHeight
        let needLeft = false
        let needUp = false

        // Detect right-edge A-Z ruler (e.g. Vault desktop ruler)
        const rightRulers = document.querySelectorAll<HTMLElement>(
          '[aria-label*="A to Z"], [aria-label*="A–Z"], [data-az-ruler="true"]'
        )
        for (const el of rightRulers) {
          const r = el.getBoundingClientRect()
          if (r.width > 0 && r.height > 100 && r.right >= vw - 48) {
            needLeft = true
            break
          }
        }

        // Detect fixed bottom navigation bars on mobile/narrow viewports
        const fixedEls = document.querySelectorAll<HTMLElement>("nav, footer, [data-bottom-nav='true']")
        for (const el of fixedEls) {
          const st = window.getComputedStyle(el)
          if (st.position === "fixed" && st.display !== "none" && st.visibility !== "hidden") {
            const r = el.getBoundingClientRect()
            if (r.height >= 40 && r.bottom >= vh - 8 && r.width >= vw * 0.5) {
              needUp = true
              break
            }
          }
        }

        setShiftLeft(needLeft)
        setShiftUp(needUp)
      } catch {}
    }

    checkLayoutCollisions()
    window.addEventListener("resize", checkLayoutCollisions)
    return () => window.removeEventListener("resize", checkLayoutCollisions)
  }, [canAccessStickyNotes, isOnFullStickyPage, isAuthUtilityRoute, pathname, searchParams])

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

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation()
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const ctx = resolveStickySourceContext()
    setSourceContext(ctx)
    setOpen(true)
  }

  // Capture-phase Escape handler while popup is open so it never leaks to an underlying sub-app modal
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      // Always stop Escape from reaching the host sub-app / host modal while Sticky Notes popup is open
      e.stopPropagation()
      e.preventDefault()
      requestClose()
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [open, requestClose])

  // Move focus into the popup container when opened
  useEffect(() => {
    if (open && dialogRef.current) {
      dialogRef.current.focus()
    }
  }, [open])

  if (!canAccessStickyNotes || isOnFullStickyPage || isAuthUtilityRoute) {
    return null
  }

  return (
    <>
      {/* Global Sticky Notes Icon — stacked cleanly above Back-to-Top on right edge (never covers sidebars or nav bars) */}
      {!open && (
        <div
          className="fixed z-[210] transition-all duration-200 print:hidden"
          style={{
            bottom: shiftUp
              ? "max(8.25rem, calc(env(safe-area-inset-bottom, 0px) + 7.75rem))"
              : "max(4.75rem, calc(env(safe-area-inset-bottom, 0px) + 4.25rem))",
            right: shiftLeft
              ? "max(3.5rem, calc(env(safe-area-inset-right, 0px) + 3.25rem))"
              : "max(1.25rem, calc(env(safe-area-inset-right, 0px) + 0.75rem))",
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <HealthTooltip content="Sticky Notes (popup over current screen)">
            <button
              type="button"
              onClick={handleOpen}
              aria-label="Open Sticky Notes"
              title="Sticky Notes"
              data-global-sticky-launcher="true"
              className="h-11 w-11 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 shadow-lg shadow-amber-900/40 border border-amber-200/60 flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            >
              <StickyNote className="h-5 w-5" />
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
                    • New notes automatically save this source. Closing returns you right where you left off.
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
