"use client"

import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { BookOpen, X } from "lucide-react"

export type InsightsHelpSectionId =
  | "overview"
  | "add-widget"
  | "edit-mode"
  | "chart-styles"
  | "privacy-levels"
  | "per-app-options"
  | "layouts-presets"
  | "snapshots"
  | "coming-up-settings"
  | "dashboard-settings"

export interface InsightsHelpSectionItem {
  id: InsightsHelpSectionId
  title: string
  body: string
  example: string
}

export const INSIGHTS_HELP_SECTIONS: InsightsHelpSectionItem[] = [
  {
    id: "overview",
    title: "Overview",
    body: "Insights shows small, customizable cards for your apps right on the dashboard. It reads local snapshots and already-loaded data so opening the dashboard uses no extra Supabase queries.",
    example: "Example: Pin a card showing Home Automation maintenance due this month next to your Calendar count.",
  },
  {
    id: "add-widget",
    title: "Add a widget step by step",
    body: "Click Add widget, search or pick a source app, choose a metric, select a chart or list style and time range, then optionally type a custom title and click Add Widget.",
    example: "Example: Search 'Meds', pick 'Active prescriptions', choose 'Big number', and click Add Widget.",
  },
  {
    id: "edit-mode",
    title: "Edit mode (drag by the grip handle)",
    body: "Click Edit insights to show grip handles, size menus, and remove buttons on every card. Drag a card by its left grip handle to move it anywhere on the grid, or use arrow keys + Enter. Click Reset layout to restore the starter cards.",
    example: "Example: Turn on Edit insights, change a chart to Wide or Large, then click Done to save.",
  },
  {
    id: "chart-styles",
    title: "Chart styles",
    body: "Choose how each metric renders: Big number for single totals, Progress bar for goals, List or Mini table for items, Bar chart or Donut chart for breakdowns, and Status badges for quick states.",
    example: "Example: Use Donut chart for a breakdown by category, or Big number for a quick count.",
  },
  {
    id: "privacy-levels",
    title: "Privacy levels",
    body: "Each app can be set to Show values, Counts only, or Hidden. Hide Details on the dashboard also masks health, finance, and secret widget values automatically.",
    example: "Example: Set Vault to Counts only so the widget shows '12 items' without revealing names.",
  },
  {
    id: "per-app-options",
    title: "Per-app options",
    body: "In Dashboard Settings > Insights, expand any app to turn it on or off for the picker, toggle individual metrics, and set that app's privacy level. Use search, category chips, and sort to find apps quickly.",
    example: "Example: Expand Home Automation and uncheck any metric you do not want in the Add widget picker.",
  },
  {
    id: "layouts-presets",
    title: "Layouts and presets",
    body: "Your widget order and sizes save automatically in this browser. Export layout JSON saves only your widget setup (no personal data), and Import layout JSON restores it on another device.",
    example: "Example: Click Export layout JSON to back up your dashboard layout before trying a new setup.",
  },
  {
    id: "snapshots",
    title: "Snapshots",
    body: "To keep egress low, Insights does not query every app when the dashboard opens. Each card reads a small local snapshot saved when you visit that app — open an app first so it has data.",
    example: "Example: If a card says 'not loaded yet — open app', open that app once and return to the dashboard.",
  },
  {
    id: "coming-up-settings",
    title: "Coming up settings",
    body: "Use the Coming up settings gear or Dashboard Settings > Coming up to control the rolling date window, sources, max items, grouping, sorting, Today overlap, and auto-expand behavior.",
    example: "Example: Change the window from 14 days to 30 days to see next month's appointments.",
  },
  {
    id: "dashboard-settings",
    title: "Dashboard settings",
    body: "Dashboard Settings controls your Favorites bar, Display & Behavior, Dashboard Privacy (Hide Details), Coming up, and Insights global options such as chart palette, default range, and max widgets.",
    example: "Example: Switch the chart palette to Color-blind safe in Dashboard Settings > Insights.",
  },
]

export function InsightsHelpPanel({
  open,
  sectionId,
  onClose,
  onOpenFullHelp,
}: {
  open: boolean
  sectionId?: InsightsHelpSectionId
  onClose: () => void
  onOpenFullHelp?: (topic?: string) => void
}) {
  const [mounted, setMounted] = useState(false)
  const [highlightedId, setHighlightedId] = useState<InsightsHelpSectionId | null>(null)
  const sectionRefs = useRef<Partial<Record<InsightsHelpSectionId, HTMLElement | null>>>({})
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Lock body scroll and support Esc to close while open
  useEffect(() => {
    if (!open || typeof document === "undefined") return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [open, onClose])

  // Scroll target section into view and briefly highlight it
  useEffect(() => {
    if (!open || !sectionId) return
    setHighlightedId(sectionId)
    const scrollTimer = window.setTimeout(() => {
      const el = sectionRefs.current[sectionId]
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    }, 60)
    const clearTimer = window.setTimeout(() => {
      setHighlightedId((curr) => (curr === sectionId ? null : curr))
    }, 1800)
    return () => {
      window.clearTimeout(scrollTimer)
      window.clearTimeout(clearTimer)
    }
  }, [open, sectionId])

  if (!open || !mounted || typeof document === "undefined") return null

  const activeTitle = INSIGHTS_HELP_SECTIONS.find((s) => s.id === sectionId)?.title

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Insights Help"
      data-testid="insights-help-panel"
      data-active-section={sectionId || "overview"}
      className="fixed inset-0 z-[220] bg-black/70 flex items-end sm:items-stretch sm:justify-end"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[85dvh] sm:h-full bg-[#0d111a] border-t sm:border-t-0 sm:border-l border-slate-700 rounded-t-2xl sm:rounded-none shadow-2xl flex flex-col text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="h-4 w-4 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-black truncate">Insights Help</h2>
              {activeTitle && (
                <p className="text-[11px] text-blue-300 truncate">{activeTitle}</p>
              )}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Insights help"
            className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Plain-text scrollable sections */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 overscroll-contain">
          {INSIGHTS_HELP_SECTIONS.map((sec) => {
            const isHighlighted = highlightedId === sec.id
            const isActive = sectionId === sec.id
            return (
              <section
                key={sec.id}
                id={`insights-help-${sec.id}`}
                data-help-section={sec.id}
                ref={(el) => {
                  sectionRefs.current[sec.id] = el
                }}
                className={`rounded-xl p-3 border transition-colors ${
                  isHighlighted
                    ? "bg-blue-500/15 border-blue-400 ring-2 ring-blue-400/60"
                    : isActive
                      ? "bg-slate-900 border-blue-500/40"
                      : "bg-slate-900/70 border-slate-800"
                }`}
              >
                <h3 className="text-xs font-black text-white mb-1">{sec.title}</h3>
                <p className="text-[11px] leading-relaxed text-slate-300">{sec.body}</p>
                <p className="text-[11px] leading-relaxed text-slate-400 mt-1.5 italic">{sec.example}</p>
              </section>
            )
          })}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-[#0d111a]">
          <span className="text-[10px] text-slate-500">Press Esc to close</span>
          {onOpenFullHelp ? (
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenFullHelp("dashboard-insights:insights-overview")
              }}
              className="text-[11px] font-bold text-blue-400 hover:text-blue-300 underline cursor-pointer"
            >
              Open full Help
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">Open full Help from the header ? icon</span>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
