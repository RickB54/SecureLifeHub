"use client"

import React, { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, X } from "lucide-react"
import {
  FEATURED_TOUR_APPS,
  GUIDED_TOUR_OPEN_EVENT,
  getAppTourSteps,
  getDashboardTourSteps,
  isShowTourOnFirstSignIn,
  isTourCompleted,
  markTourCompleted,
  type TourStep,
} from "@/lib/guided-tour-config"

type TourPhase = "steps" | "pick-app" | "app-steps" | "done"

export function GuidedTourOverlay({ userId }: { userId?: string | null }) {
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<TourPhase>("steps")
  const [stepIdx, setStepIdx] = useState(0)
  const [activeAppTitle, setActiveAppTitle] = useState("")
  const [activeAppSteps, setActiveAppSteps] = useState<TourStep[]>([])

  const dashboardSteps = useMemo(() => getDashboardTourSteps(), [])

  useEffect(() => {
    setMounted(true)
  }, [])

  // Auto-open on a user's first sign-in only (localStorage, zero queries)
  useEffect(() => {
    if (!userId) return
    if (isShowTourOnFirstSignIn(userId) && !isTourCompleted(userId)) {
      setPhase("steps")
      setStepIdx(0)
      setOpen(true)
    }
  }, [userId])

  // Listen for manual replay from Settings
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

  // Esc always closes instantly (never blocks the app)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        markTourCompleted(userId)
        setOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, userId])

  if (!open || !mounted || typeof document === "undefined") return null

  const closeAndComplete = () => {
    markTourCompleted(userId)
    setOpen(false)
  }

  const startAppTour = (appId: string) => {
    const cfg = getAppTourSteps(appId)
    setActiveAppTitle(cfg.title)
    setActiveAppSteps(cfg.steps)
    setPhase("app-steps")
    setStepIdx(0)
  }

  const steps = phase === "app-steps" ? activeAppSteps : dashboardSteps
  const current = steps[stepIdx]

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guided tour"
      data-testid="guided-tour-overlay"
      className="fixed inset-0 z-[250] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={closeAndComplete}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-blue-500/35 shadow-2xl p-5 space-y-4 text-white"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="h-4 w-4 text-blue-400 shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-300 truncate">
              {phase === "steps"
                ? `Dashboard Tour · ${stepIdx + 1} / ${dashboardSteps.length}`
                : phase === "pick-app"
                  ? "Pick an app to explore"
                  : phase === "app-steps"
                    ? `${activeAppTitle} · ${stepIdx + 1} / ${activeAppSteps.length}`
                    : "Tour Complete"}
            </span>
          </div>
          <button
            type="button"
            onClick={closeAndComplete}
            aria-label="Skip guided tour"
            className="h-7 px-2 rounded-lg text-[11px] font-bold text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>Skip</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Body */}
        {phase === "steps" && current && (
          <div className="space-y-1.5">
            <h2 className="text-base font-black text-white">{current.title}</h2>
            <p className="text-xs leading-relaxed text-slate-300">{current.body}</p>
          </div>
        )}

        {phase === "pick-app" && (
          <div className="space-y-2.5">
            <h2 className="text-base font-black text-white">Pick an app to explore</h2>
            <p className="text-xs text-slate-300">Choose one for a quick 4–6 step look at its tabs and buttons.</p>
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

        {phase === "app-steps" && current && (
          <div className="space-y-1.5">
            <h2 className="text-base font-black text-white">{current.title}</h2>
            <p className="text-xs leading-relaxed text-slate-300">{current.body}</p>
          </div>
        )}

        {phase === "done" && (
          <div className="py-3 text-center space-y-2">
            <CheckCircle2 className="h-9 w-9 text-emerald-400 mx-auto" />
            <h2 className="text-base font-black text-white">You&apos;re all set.</h2>
            <p className="text-xs text-slate-400">You can replay this tour anytime in Settings → Demo / Guided tour.</p>
          </div>
        )}

        {/* Footer Controls */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
          {phase === "steps" || phase === "app-steps" ? (
            <>
              <button
                type="button"
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (stepIdx < steps.length - 1) {
                    setStepIdx((i) => i + 1)
                  } else if (phase === "steps") {
                    setPhase("pick-app")
                    setStepIdx(0)
                  } else {
                    markTourCompleted(userId)
                    setPhase("done")
                  }
                }}
                className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{stepIdx < steps.length - 1 ? "Next" : phase === "steps" ? "Explore an app" : "Finish"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : phase === "pick-app" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setPhase("steps")
                  setStepIdx(dashboardSteps.length - 1)
                }}
                className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <button
                type="button"
                onClick={closeAndComplete}
                className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white cursor-pointer"
              >
                Done
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={closeAndComplete}
              className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white cursor-pointer"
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
