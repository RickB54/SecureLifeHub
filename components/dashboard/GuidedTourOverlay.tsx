"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, X } from "lucide-react"
import {
  FEATURED_TOUR_APPS,
  GUIDED_TOUR_OPEN_EVENT,
  getAppTourSteps,
  getDashboardTourSteps,
  isBrandNewAccount,
  isShowTourOnFirstSignIn,
  isTourCompleted,
  markTourSeenOnce,
  type TourStep,
} from "@/lib/guided-tour-config"
import { isAdminPanelEmail } from "@/lib/admin-activity-tracker"

type TourPhase = "steps" | "pick-app" | "app-steps" | "done"

interface TargetRect {
  top: number
  left: number
  width: number
  height: number
}

function findVisibleTarget(step?: TourStep): HTMLElement | null {
  if (!step || typeof document === "undefined") return null
  const trySel = (sel?: string) => {
    if (!sel) return null
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) return null
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 ? el : null
  }
  return trySel(step.selector) || trySel(step.fallbackSelector)
}

export function GuidedTourOverlay({
  userId,
  userEmail,
  userCreatedAt,
  remoteTourSeen = false,
}: {
  userId?: string | null
  userEmail?: string | null
  userCreatedAt?: string | null
  remoteTourSeen?: boolean
}) {
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<TourPhase>("steps")
  const [stepIdx, setStepIdx] = useState(0)
  const [activeAppTitle, setActiveAppTitle] = useState("")
  const [activeAppSteps, setActiveAppSteps] = useState<TourStep[]>([])
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null)
  const [viewport, setViewport] = useState<{ vw: number; vh: number }>({ vw: 400, vh: 800 })

  const dashboardSteps = useMemo(() => {
    try {
      return getDashboardTourSteps()
    } catch {
      return []
    }
  }, [])
  const steps = phase === "app-steps" ? activeAppSteps : dashboardSteps
  const current = steps[stepIdx]

  useEffect(() => {
    setMounted(true)
    try {
      setViewport({ vw: window.innerWidth, vh: window.innerHeight })
      const onResize = () => setViewport({ vw: window.innerWidth, vh: window.innerHeight })
      window.addEventListener("resize", onResize)
      return () => window.removeEventListener("resize", onResize)
    } catch {}
  }, [])

  // Auto-open ONLY for brand-new non-admin accounts (<= 7 days old) where neither flag is set.
  // Marks tour_seen IMMEDIATELY upon first open so Skip/Esc/backdrop/finish all count as seen.
  useEffect(() => {
    try {
      if (!userId) return
      if (isAdminPanelEmail(userEmail)) return
      if (!isShowTourOnFirstSignIn(userId)) return
      if (isTourCompleted(userId) || remoteTourSeen) return
      if (!isBrandNewAccount(userCreatedAt)) return

      markTourSeenOnce(userId, remoteTourSeen)
      setPhase("steps")
      setStepIdx(0)
      setOpen(true)
    } catch {}
  }, [userId, userEmail, userCreatedAt, remoteTourSeen])

  // Manual replay from Settings or Slide-out Menu Demo item
  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ mode: "dashboard" | "app"; appId?: string }>).detail
      if (!detail) return
      if (detail.mode === "app" && detail.appId) {
        const cfg = getAppTourSteps(detail.appId)
        setActiveAppTitle(cfg.title)
        setActiveAppSteps(cfg.steps)
        setPhase("app-steps")
        setStepIdx(0)
        setOpen(true)
      } else {
        setPhase("steps")
        setStepIdx(0)
        setOpen(true)
      }
    }
    window.addEventListener(GUIDED_TOUR_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(GUIDED_TOUR_OPEN_EVENT, onOpen)
  }, [])

  const closeTour = useCallback(() => {
    markTourSeenOnce(userId, remoteTourSeen)
    setOpen(false)
    setTargetRect(null)
  }, [userId, remoteTourSeen])

  const advanceStep = useCallback(() => {
    if (stepIdx < steps.length - 1) {
      setStepIdx((i) => i + 1)
    } else if (phase === "steps") {
      setTargetRect(null)
      setPhase("pick-app")
      setStepIdx(0)
    } else {
      setTargetRect(null)
      setPhase("done")
    }
  }, [stepIdx, steps.length, phase])

  // Esc closes immediately
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, closeTour])

  // Spotlight measurement + auto-skip missing elements + tap-to-advance listener
  useEffect(() => {
    if (!open || phase !== "steps" || !current) {
      setTargetRect(null)
      return
    }

    const el = findVisibleTarget(current)
    if (!el) {
      // Skip missing step gracefully instead of breaking
      advanceStep()
      return
    }

    try {
      el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" })
    } catch {}

    const updateRect = () => {
      const r = el.getBoundingClientRect()
      setTargetRect({ top: r.top, left: r.left, width: r.width, height: r.height })
    }
    const timer = window.setTimeout(updateRect, 120)
    window.addEventListener("resize", updateRect)
    window.addEventListener("scroll", updateRect, true)

    let cleanupTap: (() => void) | undefined
    if (current.tapToAdvance) {
      const onTap = () => {
        window.setTimeout(() => advanceStep(), 150)
      }
      el.addEventListener("click", onTap, { once: true })
      cleanupTap = () => el.removeEventListener("click", onTap)
    }

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("resize", updateRect)
      window.removeEventListener("scroll", updateRect, true)
      cleanupTap?.()
    }
  }, [open, phase, current, advanceStep])

  if (!open || !mounted || typeof document === "undefined") return null

  const startAppTour = (appId: string) => {
    const cfg = getAppTourSteps(appId)
    setActiveAppTitle(cfg.title)
    setActiveAppSteps(cfg.steps)
    setPhase("app-steps")
    setStepIdx(0)
  }

  // Position tooltip so it never covers the highlighted element (phone & desktop)
  const vh = viewport.vh
  const vw = viewport.vw
  const showSpotlight = phase === "steps" && Boolean(targetRect)
  const placeBelow = targetRect ? targetRect.top + targetRect.height / 2 < vh / 2 : false
  const tooltipStyle: React.CSSProperties = showSpotlight && targetRect
    ? {
        position: "fixed",
        left: Math.max(12, Math.min(vw - 332, targetRect.left + targetRect.width / 2 - 160)),
        width: Math.min(320, vw - 24),
        ...(placeBelow
          ? { top: Math.min(vh - 200, Math.max(12, targetRect.top + targetRect.height + 14)) }
          : { bottom: Math.min(vh - 200, Math.max(12, vh - targetRect.top + 14)) }),
      }
    : {}

  return createPortal(
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Guided tour"
      data-testid="guided-tour-overlay"
      className="fixed inset-0 z-[250] pointer-events-none"
    >
      {/* Dimmed backdrop (click closes & marks seen; bypassed around tap-to-advance element) */}
      <div
        className={`fixed inset-0 ${current?.tapToAdvance ? "pointer-events-none bg-black/50" : "pointer-events-auto bg-black/60"}`}
        onClick={current?.tapToAdvance ? undefined : closeTour}
      />

      {/* Glowing spotlight ring around real element */}
      {showSpotlight && targetRect && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            top: Math.max(0, targetRect.top - 6),
            left: Math.max(0, targetRect.left - 6),
            width: targetRect.width + 12,
            height: targetRect.height + 12,
          }}
          className="rounded-xl ring-4 ring-blue-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.45),0_0_24px_rgba(59,130,246,0.9)] pointer-events-none transition-all duration-200"
        />
      )}

      {/* Tooltip / Modal card */}
      <div
        style={showSpotlight ? tooltipStyle : undefined}
        onClick={(e) => e.stopPropagation()}
        className={
          showSpotlight
            ? "pointer-events-auto rounded-2xl bg-[#0d111a] border border-blue-400/60 shadow-2xl p-4 space-y-3 text-white z-10"
            : "pointer-events-auto fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-24px)] max-w-md rounded-2xl bg-[#0d111a] border border-blue-500/40 shadow-2xl p-5 space-y-4 text-white z-10"
        }
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Compass className="h-4 w-4 text-blue-400 shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-300 truncate">
              {phase === "steps"
                ? `${stepIdx + 1} of ${dashboardSteps.length}`
                : phase === "pick-app"
                  ? "Pick an app to explore"
                  : phase === "app-steps"
                    ? `${activeAppTitle} · ${stepIdx + 1} of ${activeAppSteps.length}`
                    : "Tour complete"}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={closeTour}
              className="h-6 px-2 rounded text-[10px] font-bold text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              Skip tour
            </button>
            <button
              type="button"
              onClick={closeTour}
              aria-label="Close guided tour"
              className="h-6 w-6 rounded hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {(phase === "steps" || phase === "app-steps") && current && (
          <div className="space-y-1">
            <h2 className="text-sm font-black text-white">{current.title}</h2>
            <p className="text-xs leading-relaxed text-slate-300">{current.body}</p>
            {current.tapToAdvance && (
              <p className="text-[11px] font-bold text-blue-300 pt-0.5">Tap the highlighted tab to continue.</p>
            )}
          </div>
        )}

        {phase === "pick-app" && (
          <div className="space-y-2.5">
            <h2 className="text-base font-black text-white">Pick an app to explore</h2>
            <p className="text-xs text-slate-300">Choose one for a quick walkthrough (up to 4 steps).</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FEATURED_TOUR_APPS.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => startAppTour(app.id)}
                  className="h-10 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-left text-white cursor-pointer"
                >
                  {app.shortLabel}
                </button>
              ))}
            </div>
          </div>
        )}

        {phase === "done" && (
          <div className="py-2 text-center space-y-2">
            <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
            <h2 className="text-base font-black text-white">You&apos;re all set.</h2>
            <p className="text-xs text-slate-400">Replay anytime from the menu under Demo or in Settings.</p>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
          {phase === "steps" || phase === "app-steps" ? (
            <>
              <button
                type="button"
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="h-3 w-3" /> Back
              </button>
              <button
                type="button"
                onClick={advanceStep}
                className="h-7 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-[11px] font-black text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{stepIdx < steps.length - 1 ? "Next" : phase === "steps" ? "Explore an app" : "Finish"}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </>
          ) : phase === "pick-app" ? (
            <button
              type="button"
              onClick={closeTour}
              className="w-full h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white cursor-pointer"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={closeTour}
              className="w-full h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
