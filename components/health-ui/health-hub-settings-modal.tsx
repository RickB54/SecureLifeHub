"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  HelpCircle,
  Lock,
  Plus,
  RotateCcw,
  Settings,
  Stethoscope,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "./health-tooltip"
import { ModuleIcon } from "@/components/module-icon"
import {
  ALL_HEALTH_PAGE_DEFS,
  DEFAULT_OVERVIEW_SECTIONS,
  DEFAULT_VISIT_PHASE_SECTIONS,
  getDefaultHealthHubSettings,
  getDefaultVisitHubSettings,
  resetAllCollapsedSectionsLocal,
  sanitizeHealthHubSettings,
  updateHealthHubSettings,
  useHealthHubSettings,
  type HealthHubSettings,
} from "@/lib/health-hub-settings"
import {
  getVoiceInputEnabled,
  getVoiceInputLanguagePref,
  setVoiceInputEnabled,
  setVoiceInputLanguagePref,
} from "@/lib/voice-dictation"

export type SettingsSectionKey =
  | "pages"
  | "overview"
  | "appearance"
  | "quick-links"
  | "remember"
  | "startup"
  | "defaults"
  | "voice"
  | "visit-hub"
  | "data"

const SETTINGS_SECTIONS: Array<{ id: SettingsSectionKey; label: string }> = [
  { id: "pages", label: "Pages & Nav" },
  { id: "overview", label: "Overview" },
  { id: "appearance", label: "Appearance" },
  { id: "remember", label: "Remember State" },
  { id: "startup", label: "Startup" },
  { id: "defaults", label: "Page Defaults" },
  { id: "voice", label: "Voice & Access" },
  { id: "visit-hub", label: "Doctor Visit Hub" },
  { id: "data", label: "Data & Privacy" },
]

const BASE_CATEGORIES = [
  { id: "today", label: "Today" },
  { id: "my-health", label: "My Health" },
  { id: "meds", label: "Meds" },
  { id: "care-team", label: "Care Team" },
  { id: "visit-records", label: "Visit Records" },
  { id: "tools", label: "Tools" },
]

export interface HealthHubSettingsModalProps {
  isOpen: boolean
  onClose: () => void
  userId?: string
  currentTabId?: string
  initialSection?: SettingsSectionKey
  availableVitals?: string[]
  availableLabs?: string[]
  onOpenHelp?: (topicId?: string) => void
}

function moveItem<T>(arr: T[], fromIdx: number, toIdx: number): T[] {
  if (toIdx < 0 || toIdx >= arr.length || fromIdx === toIdx) return arr
  const copy = [...arr]
  const [moved] = copy.splice(fromIdx, 1)
  copy.splice(toIdx, 0, moved)
  return copy
}

export function HealthHubSettingsModal({
  isOpen,
  onClose,
  userId,
  currentTabId = "dashboard",
  initialSection = "pages",
  availableVitals = [],
  availableLabs = [],
  onOpenHelp,
}: HealthHubSettingsModalProps) {
  const { settings } = useHealthHubSettings(userId)
  const [activeSection, setActiveSection] = useState<SettingsSectionKey>(initialSection)
  const [newCatName, setNewCatName] = useState("")
  const [dragPageIdx, setDragPageIdx] = useState<number | null>(null)
  const [expandedPreview, setExpandedPreview] = useState(true)
  const [previewSelectedCat, setPreviewSelectedCat] = useState<string>("today")
  const [hoveredPageId, setHoveredPageId] = useState<string | null>(null)
  const [flashedPageId, setFlashedPageId] = useState<string | null>(null)
  const [openCatGroups, setOpenCatGroups] = useState<Record<string, boolean>>({})
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [voiceEnabled, setVoiceEnabledState] = useState(true)
  const [voiceLang, setVoiceLangState] = useState("en-US")
  const importInputRef = useRef<HTMLInputElement>(null)

  const triggerPageFlash = (pageId: string) => {
    setFlashedPageId(pageId)
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    flashTimerRef.current = setTimeout(() => {
      setFlashedPageId((cur) => (cur === pageId ? null : cur))
    }, 950)
  }

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    setActiveSection(initialSection)
    setVoiceEnabledState(getVoiceInputEnabled())
    setVoiceLangState(getVoiceInputLanguagePref())
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen, initialSection, onClose])

  const allCategories = useMemo(
    () => [...BASE_CATEGORIES, ...settings.customCategories],
    [settings.customCategories]
  )

  const hiddenPages = useMemo(
    () => settings.pages.filter((p) => p.hidden),
    [settings.pages]
  )

  const pageLabel = (id: string) => ALL_HEALTH_PAGE_DEFS.find((d) => d.id === id)?.label || id
  const overviewLabel = (id: string) => DEFAULT_OVERVIEW_SECTIONS.find((d) => d.id === id)?.label || id
  const visitPhaseLabel = (phase: "before" | "during" | "after", id: string) =>
    DEFAULT_VISIT_PHASE_SECTIONS[phase].find((d) => d.id === id)?.label || id

  const applySetting = (updater: (prev: HealthHubSettings) => HealthHubSettings, toastMsg?: string) => {
    const { previous } = updateHealthHubSettings(updater, userId)
    if (toastMsg) {
      toast.success(toastMsg, {
        action: {
          label: "Undo",
          onClick: () => {
            updateHealthHubSettings(() => previous, userId)
          },
        },
      })
    }
  }

  if (!isOpen || typeof document === "undefined") return null

  const handleAddCustomCategory = () => {
    const clean = newCatName.trim()
    if (!clean) return
    const id = `custom-${clean.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36).slice(-3)}`
    applySetting(
      (p) => ({ ...p, customCategories: [...p.customCategories, { id, label: clean }] }),
      `Added category "${clean}"`
    )
    setNewCatName("")
  }

  const handleExportSettings = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "health-hub-settings.json"
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Settings exported")
  }

  const handleImportSettings = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"))
        const clean = sanitizeHealthHubSettings(parsed)
        applySetting(() => clean, "Settings imported")
      } catch {
        toast.error("Invalid settings JSON file")
      }
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9860] flex items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Health Hub Settings"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full sm:h-[88vh] sm:max-w-5xl bg-[#0f172a] border-0 sm:border border-white/15 rounded-none sm:rounded-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 bg-[#0b1120] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="h-5 w-5 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">Health Hub Settings</h2>
              <p className="text-[11px] text-gray-400 truncate">
                Changes apply live &amp; sync across your devices
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenHelp && (
              <HealthTooltip content="Open Health Hub Settings guide in the Hub Manual">
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onOpenHelp("health-hub-settings")
                  }}
                  aria-label="Settings Help"
                  className="h-9 w-9 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}
            <HealthTooltip content="Close Settings">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Settings"
                className="h-9 w-9 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Phone top segmented section bar */}
        <div className="sm:hidden px-2 py-2 border-b border-white/10 bg-slate-900/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {SETTINGS_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === sec.id
                  ? "bg-blue-600 text-white"
                  : "bg-white/5 text-gray-300 border border-white/10"
              }`}
            >
              {sec.label}
            </button>
          ))}
        </div>

        {/* Body: Desktop Left Sidebar + Content */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <aside className="hidden sm:flex flex-col w-52 border-r border-white/10 bg-[#0b1120]/70 p-2.5 space-y-1 overflow-y-auto shrink-0">
            {SETTINGS_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  activeSection === sec.id
                    ? "bg-blue-600 text-white"
                    : "text-gray-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                {sec.label}
              </button>
            ))}
          </aside>

          <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4">
            {/* 1. PAGES & NAVIGATION */}
            {activeSection === "pages" && (() => {
              const catLabel = (cid: string) => allCategories.find((c) => c.id === cid)?.label || cid
              const totalPagesCount = settings.pages.length
              const shownPagesCount = settings.pages.filter((p) => !p.hidden).length

              // Build category groups in dynamic order (preserving all base + custom categories that have pages)
              const groupedByCategory = allCategories
                .map((cat) => {
                  const rows = settings.pages
                    .map((p, globalIdx) => ({ p, globalIdx }))
                    .filter(({ p }) => p.categoryId === cat.id)
                  const shownInCat = rows.filter(({ p }) => !p.hidden).length
                  return { cat, rows, shownInCat }
                })
                .filter((g) => g.rows.length > 0)

              const allGroupsExpanded = groupedByCategory.every((g) => openCatGroups[g.cat.id] !== false)
              const toggleAllGroups = () => {
                const nextState = !allGroupsExpanded
                const next: Record<string, boolean> = {}
                groupedByCategory.forEach((g) => {
                  next[g.cat.id] = nextState
                })
                setOpenCatGroups(next)
              }

              const togglePageVisibility = (pageId: string) => {
                if (pageId === "dashboard") return
                const target = settings.pages.find((x) => x.id === pageId)
                if (!target) return
                const nextHidden = !target.hidden
                const catName = catLabel(target.categoryId)
                const nextCountInCat = settings.pages.filter((x) => {
                  if (x.categoryId !== target.categoryId) return false
                  const willBeHidden = x.id === pageId ? nextHidden : x.hidden
                  return !willBeHidden
                }).length
                const msg = nextHidden
                  ? `${pageLabel(pageId)} hidden (${nextCountInCat} ${nextCountInCat === 1 ? "page" : "pages"} left in ${catName})`
                  : `${pageLabel(pageId)} added to ${catName} (now ${nextCountInCat} ${nextCountInCat === 1 ? "page" : "pages"})`
                triggerPageFlash(pageId)
                setPreviewSelectedCat(target.categoryId)
                applySetting(
                  (prev) => ({
                    ...prev,
                    pages: prev.pages.map((x) => (x.id === pageId ? { ...x, hidden: nextHidden } : x)),
                  }),
                  msg
                )
              }

              const setCategoryVisibility = (catId: string, show: boolean) => {
                const catName = catLabel(catId)
                applySetting(
                  (prev) => ({
                    ...prev,
                    pages: prev.pages.map((x) => {
                      if (x.categoryId !== catId) return x
                      if (!show && x.id === "dashboard") return x
                      return { ...x, hidden: !show }
                    }),
                  }),
                  show ? `Shown all pages in ${catName}` : `Hidden pages in ${catName}`
                )
              }

              // Ordered categories for Category Tabs preview (same order as real top bar)
              const previewCatOrder: string[] = []
              for (const p of settings.pages) {
                if (!previewCatOrder.includes(p.categoryId)) previewCatOrder.push(p.categoryId)
              }
              const activePreviewCatId = previewCatOrder.includes(previewSelectedCat)
                ? previewSelectedCat
                : previewCatOrder[0] || "today"

              return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">Pages &amp; Navigation</h3>
                    <p className="text-xs text-gray-400">
                      Click any row or preview chip to show/hide it. Amber/yellow = shown, gray = hidden. Hiding never deletes data.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-xs font-bold text-amber-200 shrink-0">
                    {shownPagesCount} of {totalPagesCount} pages shown
                  </span>
                </div>

                {/* Top Nav Bar Style Selector */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-white">Top Navigation Bar Style</div>
                    <HealthTooltip content="Choose Category Tabs (2-row grouped tabs with counts), Custom Top Bar (all shown pages directly in one row), or Slide-out Only (hides the top bar).">
                      <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-white/10 text-gray-300 cursor-help">
                        <HelpCircle className="h-3.5 w-3.5" />
                      </span>
                    </HealthTooltip>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      {
                        id: "tabs_and_menu" as const,
                        label: "Category Tabs (#)",
                        desc: "2-row grouped tabs with counts",
                        tip: "Shows category pills with page counts in Row 1 and the selected category's pages in Row 2.",
                      },
                      {
                        id: "flat_bar" as const,
                        label: "Custom Top Bar",
                        desc: "Direct buttons in your exact order",
                        tip: "Shows every Shown page directly as a button in one row in your exact ↑/↓ order.",
                      },
                      {
                        id: "slideout_only" as const,
                        label: "Slide-out Only",
                        desc: "Hide top bar, use menu button",
                        tip: "Hides the top bar completely — navigate using the Health Menu button in the header.",
                      },
                    ].map((opt) => {
                      const active = settings.appearance.desktopNavMode === opt.id
                      return (
                        <HealthTooltip key={opt.id} content={opt.tip}>
                          <button
                            type="button"
                            onClick={() =>
                              applySetting(
                                (p) => ({ ...p, appearance: { ...p.appearance, desktopNavMode: opt.id } }),
                                `Top Nav: ${opt.label}`
                              )
                            }
                            className={`w-full p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              active
                                ? "bg-amber-500/15 border-amber-400/60 text-white"
                                : "bg-black/20 border-white/10 text-gray-300 hover:bg-white/5"
                            }`}
                          >
                            <div className="text-xs font-bold">{opt.label}</div>
                            <div className="text-[10px] text-gray-400">{opt.desc}</div>
                          </button>
                        </HealthTooltip>
                      )
                    })}
                  </div>
                </div>

                {/* Live Preview (Expanded preview ON by default, linked to list) */}
                <div className="p-3 rounded-xl bg-black/35 border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Live Preview ({settings.appearance.desktopNavMode === "flat_bar" ? "Custom Top Bar" : settings.appearance.desktopNavMode === "slideout_only" ? "Slide-out Only" : "Category Tabs"}) — click any chip to toggle
                    </div>
                    {settings.appearance.desktopNavMode !== "slideout_only" && (
                      <HealthTooltip content="When ON, shows all categories and every sub-page chip (amber = shown, dashed gray = hidden). When OFF, mirrors the compact bar.">
                        <button
                          type="button"
                          onClick={() => setExpandedPreview((v) => !v)}
                          aria-pressed={expandedPreview}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            expandedPreview
                              ? "bg-amber-500/15 border-amber-400/50 text-amber-200"
                              : "bg-white/5 border-white/10 text-gray-300 hover:text-white"
                          }`}
                        >
                          <span>Expanded preview</span>
                          <span className={`inline-block h-2 w-2 rounded-full ${expandedPreview ? "bg-amber-400" : "bg-gray-500"}`} />
                        </button>
                      </HealthTooltip>
                    )}
                  </div>

                  {settings.appearance.desktopNavMode === "slideout_only" ? (
                    <div className="text-xs text-gray-400 italic py-1">Top bar hidden - use the menu button</div>
                  ) : settings.appearance.desktopNavMode === "flat_bar" ? (
                    <div className="flex flex-wrap gap-1.5">
                      {(expandedPreview ? settings.pages : settings.pages.filter((p) => !p.hidden)).map((p) => {
                        const isShown = !p.hidden
                        const isHovered = hoveredPageId === p.id
                        const isFlashed = flashedPageId === p.id
                        const isReq = p.id === "dashboard"
                        return (
                          <HealthTooltip
                            key={`prev-${p.id}`}
                            content={isReq ? "Overview is required and always shown" : isShown ? `Click to hide ${pageLabel(p.id)}` : `Click to show ${pageLabel(p.id)}`}
                          >
                            <button
                              type="button"
                              disabled={isReq}
                              onClick={() => togglePageVisibility(p.id)}
                              onMouseEnter={() => setHoveredPageId(p.id)}
                              onMouseLeave={() => setHoveredPageId((cur) => (cur === p.id ? null : cur))}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer disabled:cursor-default ${
                                isShown
                                  ? "bg-amber-500/20 border border-amber-400/55 text-amber-100 hover:bg-amber-500/30"
                                  : "bg-slate-900/60 border border-dashed border-white/20 text-gray-400 opacity-75 hover:opacity-100"
                              } ${isHovered ? "ring-2 ring-amber-300/80 scale-[1.03]" : ""} ${isFlashed ? "animate-pulse ring-2 ring-amber-300" : ""}`}
                            >
                              {isShown ? <Check className="h-3 w-3 text-amber-300" /> : <EyeOff className="h-3 w-3 text-gray-500" />}
                              <ModuleIcon id={p.id} size={14} badge={false} dimmed={!isShown} />
                              <span>{pageLabel(p.id)}</span>
                              {!isShown && <span className="text-[9px] uppercase tracking-wider text-gray-500">Hidden</span>}
                            </button>
                          </HealthTooltip>
                        )
                      })}
                    </div>
                  ) : expandedPreview ? (
                    /* Expanded Category Tabs preview: every category pill + all its sub-page chips */
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {previewCatOrder.map((cid) => {
                        const pagesInCat = settings.pages.filter((p) => p.categoryId === cid)
                        const shownInCat = pagesInCat.filter((p) => !p.hidden).length
                        const isSelected = activePreviewCatId === cid
                        return (
                          <div
                            key={`prev-exp-${cid}`}
                            onClick={() => setPreviewSelectedCat(cid)}
                            className={`p-2 rounded-xl border space-y-1.5 transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-blue-950/30 border-blue-500/45"
                                : "bg-white/[0.02] border-white/10 hover:border-white/20"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                  shownInCat > 0
                                    ? "bg-blue-600/30 text-blue-100 border border-blue-500/40"
                                    : "bg-white/5 text-gray-500 border border-dashed border-white/15"
                                }`}
                              >
                                {catLabel(cid)} ({shownInCat})
                              </span>
                              <span className="text-[10px] text-gray-400">
                                {shownInCat}/{pagesInCat.length} shown
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {pagesInCat.map((p) => {
                                const isShown = !p.hidden
                                const isHovered = hoveredPageId === p.id
                                const isFlashed = flashedPageId === p.id
                                const isReq = p.id === "dashboard"
                                return (
                                  <button
                                    key={`prev-chip-${p.id}`}
                                    type="button"
                                    disabled={isReq}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      togglePageVisibility(p.id)
                                    }}
                                    onMouseEnter={() => setHoveredPageId(p.id)}
                                    onMouseLeave={() => setHoveredPageId((cur) => (cur === p.id ? null : cur))}
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer disabled:cursor-default ${
                                      isShown
                                        ? "bg-amber-500/20 border border-amber-400/55 text-amber-100 hover:bg-amber-500/30"
                                        : "bg-slate-900/60 border border-dashed border-white/20 text-gray-400 opacity-70 hover:opacity-100"
                                    } ${isHovered ? "ring-2 ring-amber-300/80 scale-[1.04]" : ""} ${isFlashed ? "animate-pulse ring-2 ring-amber-300" : ""}`}
                                  >
                                    {isShown ? <Check className="h-2.5 w-2.5 text-amber-300" /> : <EyeOff className="h-2.5 w-2.5 text-gray-500" />}
                                    <ModuleIcon id={p.id} size={13} badge={false} dimmed={!isShown} />
                                    <span>{pageLabel(p.id)}</span>
                                    {!isShown && <span className="text-[9px] text-gray-500">Hidden</span>}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    /* Compact 2-row mirror of real Category Tabs bar */
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5 pb-1.5 border-b border-white/10">
                        {previewCatOrder.map((cid) => {
                          const shownInCat = settings.pages.filter((p) => p.categoryId === cid && !p.hidden).length
                          if (shownInCat === 0) return null
                          const isSelected = activePreviewCatId === cid
                          return (
                            <button
                              key={`prev-cat-${cid}`}
                              type="button"
                              onClick={() => setPreviewSelectedCat(cid)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                isSelected
                                  ? "bg-blue-600 text-white"
                                  : "bg-white/5 text-gray-300 hover:bg-white/10"
                              }`}
                            >
                              {catLabel(cid)} {shownInCat > 1 ? `(${shownInCat})` : ""}
                            </button>
                          )
                        })}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {settings.pages
                          .filter((p) => p.categoryId === activePreviewCatId && !p.hidden)
                          .map((p) => (
                            <button
                              key={`prev-sub-${p.id}`}
                              type="button"
                              disabled={p.id === "dashboard"}
                              onClick={() => togglePageVisibility(p.id)}
                              onMouseEnter={() => setHoveredPageId(p.id)}
                              onMouseLeave={() => setHoveredPageId((cur) => (cur === p.id ? null : cur))}
                              className={`px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-[11px] font-semibold text-amber-100 inline-flex items-center gap-1 cursor-pointer ${
                                hoveredPageId === p.id ? "ring-2 ring-amber-300/80" : ""
                              } ${flashedPageId === p.id ? "animate-pulse ring-2 ring-amber-300" : ""}`}
                            >
                              <Check className="h-3 w-3 text-amber-300" />
                              <span>{pageLabel(p.id)}</span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Custom Category Creator + Expand/Collapse All */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddCustomCategory() } }}
                      placeholder="New custom category name..."
                      className="h-9 flex-1 min-w-[160px] px-3 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    />
                    <HealthTooltip content="Create a new navigation category to group pages">
                      <button
                        type="button"
                        onClick={handleAddCustomCategory}
                        className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add category
                      </button>
                    </HealthTooltip>
                  </div>
                  <HealthTooltip content={allGroupsExpanded ? "Collapse all category groups" : "Expand all category groups"}>
                    <button
                      type="button"
                      onClick={toggleAllGroups}
                      className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 cursor-pointer shrink-0"
                    >
                      {allGroupsExpanded ? "Collapse all" : "Expand all"}
                    </button>
                  </HealthTooltip>
                </div>

                {/* Grouped Pages List by Category */}
                <div className="space-y-2.5">
                  {groupedByCategory.map(({ cat, rows, shownInCat }) => {
                    const isGroupOpen = openCatGroups[cat.id] !== false
                    return (
                      <div key={`grp-${cat.id}`} className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                        {/* Category Group Header */}
                        <div className="px-3 py-2 bg-slate-900/70 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenCatGroups((prev) => ({ ...prev, [cat.id]: !isGroupOpen }))
                            }
                            aria-expanded={isGroupOpen}
                            className="flex items-center gap-2 text-left cursor-pointer min-w-0"
                          >
                            {isGroupOpen ? (
                              <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-gray-400 shrink-0" />
                            )}
                            <ModuleIcon id={cat.id} size={16} />
                            <span className="text-xs font-bold text-white">{cat.label}</span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200">
                              {shownInCat} of {rows.length} shown
                            </span>
                          </button>
                          <div className="flex items-center gap-1.5">
                            <HealthTooltip content={`Show all pages in ${cat.label}`}>
                              <button
                                type="button"
                                disabled={shownInCat === rows.length}
                                onClick={() => setCategoryVisibility(cat.id, true)}
                                className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-35 border border-amber-400/35 text-[10px] font-bold text-amber-200 cursor-pointer"
                              >
                                Show all
                              </button>
                            </HealthTooltip>
                            <HealthTooltip content={`Hide all pages in ${cat.label} (Overview stays required)`}>
                              <button
                                type="button"
                                disabled={shownInCat === 0 || (cat.id === "today" && shownInCat === 1 && rows.some((r) => r.p.id === "dashboard" && !r.p.hidden))}
                                onClick={() => setCategoryVisibility(cat.id, false)}
                                className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-35 border border-white/10 text-[10px] font-semibold text-gray-300 cursor-pointer"
                              >
                                Hide all
                              </button>
                            </HealthTooltip>
                          </div>
                        </div>

                        {/* Category Page Rows */}
                        {isGroupOpen && (
                          <div className="p-2 space-y-1.5">
                            {rows.map(({ p, globalIdx }) => {
                              const locked = p.id === "dashboard"
                              const isShown = !p.hidden
                              const isHovered = hoveredPageId === p.id
                              const isFlashed = flashedPageId === p.id
                              return (
                                <div
                                  key={p.id}
                                  role="button"
                                  tabIndex={0}
                                  aria-pressed={isShown}
                                  aria-label={`${pageLabel(p.id)} — ${isShown ? "Shown" : "Hidden"}${locked ? " (Required)" : ". Press Enter or Space to toggle."}`}
                                  draggable
                                  onClick={() => {
                                    if (!locked) togglePageVisibility(p.id)
                                  }}
                                  onKeyDown={(e) => {
                                    if ((e.key === "Enter" || e.key === " ") && !locked) {
                                      e.preventDefault()
                                      togglePageVisibility(p.id)
                                    }
                                  }}
                                  onMouseEnter={() => {
                                    setHoveredPageId(p.id)
                                    setPreviewSelectedCat(p.categoryId)
                                  }}
                                  onMouseLeave={() => setHoveredPageId((cur) => (cur === p.id ? null : cur))}
                                  onDragStart={() => setDragPageIdx(globalIdx)}
                                  onDragOver={(e) => e.preventDefault()}
                                  onDrop={() => {
                                    if (dragPageIdx === null || dragPageIdx === globalIdx) return
                                    applySetting(
                                      (prev) => ({ ...prev, pages: moveItem(prev.pages, dragPageIdx, globalIdx) }),
                                      `Moved ${pageLabel(p.id)}`
                                    )
                                    setDragPageIdx(null)
                                  }}
                                  className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 transition-all outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                                    locked ? "cursor-default" : "cursor-pointer"
                                  } ${
                                    isShown
                                      ? "bg-amber-500/10 border-amber-400/50 hover:bg-amber-500/15"
                                      : "bg-slate-900/50 border-white/10 opacity-70 hover:opacity-95"
                                  } ${isHovered ? "ring-1 ring-amber-300/70" : ""} ${
                                    isFlashed ? "ring-2 ring-amber-300 bg-amber-500/25" : ""
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <GripVertical
                                      className="h-4 w-4 text-gray-500 cursor-grab shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    />
                                    {isShown ? (
                                      <span className="h-5 w-5 rounded-full bg-amber-400/20 border border-amber-400/60 text-amber-300 inline-flex items-center justify-center shrink-0">
                                        <Check className="h-3 w-3" />
                                      </span>
                                    ) : (
                                      <span className="h-5 w-5 rounded-full bg-white/5 border border-white/15 text-gray-500 inline-flex items-center justify-center shrink-0">
                                        <EyeOff className="h-3 w-3" />
                                      </span>
                                    )}
                                    <ModuleIcon id={p.id} size={18} dimmed={!isShown} />
                                    <span className={`text-xs font-bold truncate ${isShown ? "text-amber-50" : "text-gray-400"}`}>
                                      {pageLabel(p.id)}
                                    </span>
                                    {locked && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-200">
                                        Required
                                      </span>
                                    )}
                                  </div>

                                  <div
                                    className="flex flex-wrap items-center gap-1.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <HealthTooltip content="Category where this page appears">
                                      <select
                                        aria-label={`Category for ${pageLabel(p.id)}`}
                                        value={p.categoryId}
                                        onChange={(e) => {
                                          const nextCat = e.target.value
                                          triggerPageFlash(p.id)
                                          setPreviewSelectedCat(nextCat)
                                          applySetting(
                                            (prev) => ({
                                              ...prev,
                                              pages: prev.pages.map((x) =>
                                                x.id === p.id ? { ...x, categoryId: nextCat } : x
                                              ),
                                            }),
                                            `Moved ${pageLabel(p.id)} to ${catLabel(nextCat)}`
                                          )
                                        }}
                                        className="h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-[11px] text-gray-200"
                                      >
                                        {allCategories.map((c) => (
                                          <option key={c.id} value={c.id}>{c.label}</option>
                                        ))}
                                      </select>
                                    </HealthTooltip>
                                    <HealthTooltip content="Move up">
                                      <button
                                        type="button"
                                        disabled={globalIdx === 0}
                                        onClick={() => {
                                          triggerPageFlash(p.id)
                                          applySetting((prev) => ({ ...prev, pages: moveItem(prev.pages, globalIdx, globalIdx - 1) }))
                                        }}
                                        aria-label={`Move ${pageLabel(p.id)} up`}
                                        className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowUp className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    <HealthTooltip content="Move down">
                                      <button
                                        type="button"
                                        disabled={globalIdx === settings.pages.length - 1}
                                        onClick={() => {
                                          triggerPageFlash(p.id)
                                          applySetting((prev) => ({ ...prev, pages: moveItem(prev.pages, globalIdx, globalIdx + 1) }))
                                        }}
                                        aria-label={`Move ${pageLabel(p.id)} down`}
                                        className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowDown className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    <HealthTooltip content={locked ? "Overview is required and cannot be hidden" : isShown ? "Click to hide from navigation (data is kept; still reachable in Search pages)" : "Click to show in navigation"}>
                                      <button
                                        type="button"
                                        disabled={locked}
                                        onClick={() => togglePageVisibility(p.id)}
                                        className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors ${
                                          isShown
                                            ? "bg-amber-500/20 border-amber-400/60 text-amber-100"
                                            : "bg-white/5 border-white/10 text-gray-400"
                                        }`}
                                      >
                                        <span>{isShown ? "Shown" : "Hidden"}</span>
                                        <span
                                          className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                                            isShown ? "bg-amber-400" : "bg-gray-600"
                                          }`}
                                        >
                                          <span
                                            className={`inline-block h-3 w-3 transform rounded-full bg-slate-950 transition-transform ${
                                              isShown ? "translate-x-3.5" : "translate-x-0.5"
                                            }`}
                                          />
                                        </span>
                                      </button>
                                    </HealthTooltip>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                {/* Hidden Pages Restore List */}
                {hiddenPages.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/35 space-y-2">
                    <div className="text-xs font-bold text-amber-200">Hidden Pages ({hiddenPages.length})</div>
                    <div className="flex flex-wrap gap-1.5">
                      {hiddenPages.map((p) => (
                        <button
                          key={`restore-${p.id}`}
                          type="button"
                          onClick={() => togglePageVisibility(p.id)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-100 cursor-pointer"
                        >
                          Restore {pageLabel(p.id)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              )
            })()}

            {/* 2. OVERVIEW SECTIONS */}
            {activeSection === "overview" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">Overview Sections</h3>
                    <p className="text-xs text-gray-400">Show/hide, reorder, and set default open state for each Overview block.</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-gray-400">Show items per section:</span>
                    {([3, 5, 10] as const).map((n) => (
                      <HealthTooltip key={n} content={`Show up to ${n} items per Overview list section`}>
                        <button
                          type="button"
                          onClick={() =>
                            applySetting(
                              (prev) => ({ ...prev, overview: { ...prev.overview, itemsPerSection: n } }),
                              `Overview items set to ${n}`
                            )
                          }
                          className={`h-8 w-8 rounded-lg font-bold cursor-pointer ${
                            settings.overview.itemsPerSection === n
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {n}
                        </button>
                      </HealthTooltip>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {settings.overview.sections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="text-xs font-bold text-white">{overviewLabel(sec.id)}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <HealthTooltip content="Default open/collapsed state on Overview">
                          <select
                            value={sec.defaultState}
                            onChange={(e) =>
                              applySetting((prev) => ({
                                ...prev,
                                overview: {
                                  ...prev.overview,
                                  sections: prev.overview.sections.map((x) =>
                                    x.id === sec.id ? { ...x, defaultState: e.target.value as any } : x
                                  ),
                                },
                              }))
                            }
                            className="h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-[11px] text-gray-200"
                          >
                            <option value="remember">Remember last</option>
                            <option value="expanded">Expanded</option>
                            <option value="collapsed">Collapsed</option>
                          </select>
                        </HealthTooltip>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            applySetting((prev) => ({
                              ...prev,
                              overview: {
                                ...prev.overview,
                                sections: moveItem(prev.overview.sections, idx, idx - 1),
                              },
                            }))
                          }
                          aria-label={`Move ${overviewLabel(sec.id)} up`}
                          className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === settings.overview.sections.length - 1}
                          onClick={() =>
                            applySetting((prev) => ({
                              ...prev,
                              overview: {
                                ...prev.overview,
                                sections: moveItem(prev.overview.sections, idx, idx + 1),
                              },
                            }))
                          }
                          aria-label={`Move ${overviewLabel(sec.id)} down`}
                          className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applySetting(
                              (prev) => ({
                                ...prev,
                                overview: {
                                  ...prev.overview,
                                  sections: prev.overview.sections.map((x) =>
                                    x.id === sec.id ? { ...x, visible: !x.visible } : x
                                  ),
                                },
                              }),
                              sec.visible ? `Hidden ${overviewLabel(sec.id)}` : `Shown ${overviewLabel(sec.id)}`
                            )
                          }
                          className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            sec.visible
                              ? "bg-emerald-600/20 border-emerald-500/40 text-emerald-200"
                              : "bg-white/5 border-white/10 text-gray-400"
                          }`}
                        >
                          {sec.visible ? "Shown" : "Hidden"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 3. APPEARANCE */}
            {activeSection === "appearance" && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-white">Appearance</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-gray-200">Density</div>
                    <div className="flex gap-2">
                      {(["comfortable", "compact"] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            applySetting((p) => ({ ...p, appearance: { ...p.appearance, density: d } }), `Density: ${d}`)
                          }
                          className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                            settings.appearance.density === d
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-gray-200">Text size</div>
                    <div className="flex gap-2">
                      {(["small", "default", "large"] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() =>
                            applySetting((p) => ({ ...p, appearance: { ...p.appearance, textSize: sz } }), `Text size: ${sz}`)
                          }
                          className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                            settings.appearance.textSize === sz
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-gray-200">Desktop Navigation</div>
                    <div className="flex gap-2">
                      {(
                        [
                          ["tabs_and_menu", "Tab bar + menu"],
                          ["slideout_only", "Slide-out only"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, appearance: { ...p.appearance, desktopNavMode: val } }),
                              `Desktop nav: ${lbl}`
                            )
                          }
                          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                            settings.appearance.desktopNavMode === val
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-gray-200">Phone Navigation</div>
                    <div className="flex gap-2">
                      {(
                        [
                          ["slideout", "Slide-out menu"],
                          ["chip_bar", "Compact chip bar"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, appearance: { ...p.appearance, phoneNavMode: val } }),
                              `Phone nav: ${lbl}`
                            )
                          }
                          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                            settings.appearance.phoneNavMode === val
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2 sm:col-span-2">
                    <div className="text-xs font-bold text-gray-200">When tapping a category tab</div>
                    <div className="flex gap-2">
                      {(
                        [
                          ["last_used", "Open last used page (default)"],
                          ["first", "Open first page"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, appearance: { ...p.appearance, categoryTapBehavior: val } }),
                              `Category tap: ${lbl}`
                            )
                          }
                          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                            settings.appearance.categoryTapBehavior === val
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <label className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Show helper tooltips</div>
                    <div className="text-[11px] text-gray-400">Display helpful hover/long-press tips on buttons and labels</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.appearance.showTooltips}
                    onChange={(e) =>
                      applySetting(
                        (p) => ({ ...p, appearance: { ...p.appearance, showTooltips: e.target.checked } }),
                        e.target.checked ? "Helper tooltips enabled" : "Helper tooltips hidden"
                      )
                    }
                    className="h-5 w-5 accent-blue-600 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* 4. QUICK LINKS */}
            {activeSection === "quick-links" && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">Overview Quick Links</h3>
                    <HealthTooltip content="Controls the Quick Links button row at the top of Health Hub Overview. Use ↑ / ↓ to reorder, Remove to hide a button, or tap any + button below to add a page. Changes apply immediately and sync across devices.">
                      <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-white/10 text-gray-300 hover:text-white cursor-help">
                        <HelpCircle className="h-3.5 w-3.5" />
                      </span>
                    </HealthTooltip>
                  </div>
                  <p className="text-xs text-gray-400">
                    Choose which pages appear as quick-link buttons at the top of Overview, and in what order. Only items listed below are shown on the bar.
                  </p>
                </div>
                <div className="space-y-1.5">
                  {settings.quickLinks.map((id, idx) => (
                    <div key={id} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{pageLabel(id)}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => applySetting((p) => ({ ...p, quickLinks: moveItem(p.quickLinks, idx, idx - 1) }))}
                          className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === settings.quickLinks.length - 1}
                          onClick={() => applySetting((p) => ({ ...p, quickLinks: moveItem(p.quickLinks, idx, idx + 1) }))}
                          className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, quickLinks: p.quickLinks.filter((x) => x !== id) }),
                              `Removed ${pageLabel(id)} from quick links`
                            )
                          }
                          className="h-8 px-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[11px] font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-gray-400">Add a quick link</div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_HEALTH_PAGE_DEFS.filter((d) => !settings.quickLinks.includes(d.id)).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          applySetting((p) => ({ ...p, quickLinks: [...p.quickLinks, d.id] }), `Added ${d.label}`)
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-blue-600/25 border border-white/10 text-xs text-gray-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="h-3 w-3 text-blue-400" /> {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5. REMEMBER STATE */}
            {activeSection === "remember" && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-white">Remember Expanded / Collapsed State</h3>
                <label className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Remember expanded/collapsed sections</div>
                    <div className="text-[11px] text-gray-400">Stored per device in localStorage so each screen stays just how you left it</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.rememberCollapse}
                    onChange={(e) =>
                      applySetting((p) => ({ ...p, rememberCollapse: e.target.checked }), "Updated section memory")
                    }
                    className="h-5 w-5 accent-blue-600 cursor-pointer"
                  />
                </label>
                <HealthTooltip content="Reset every page's local expanded/collapsed sections back to defaults">
                  <button
                    type="button"
                    onClick={() => {
                      resetAllCollapsedSectionsLocal()
                      toast.success("All section states reset to default")
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-gray-200 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" /> Reset all sections to default
                  </button>
                </HealthTooltip>
              </div>
            )}

            {/* 6. STARTUP */}
            {activeSection === "startup" && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-white">Startup Preferences</h3>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                  <label className="block text-xs font-bold text-gray-200">Default Health Hub landing page</label>
                  <select
                    value={settings.startup.landingPage}
                    onChange={(e) =>
                      applySetting(
                        (p) => ({ ...p, startup: { ...p.startup, landingPage: e.target.value } }),
                        "Updated landing page"
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                  >
                    <option value="dashboard">Overview (default)</option>
                    <option value="last">Last page I used</option>
                    {ALL_HEALTH_PAGE_DEFS.filter((d) => d.id !== "dashboard").map((d) => (
                      <option key={d.id} value={d.id}>{d.label}</option>
                    ))}
                  </select>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                  <div className="text-xs font-bold text-gray-200">Default Doctor Visit Hub screen</div>
                  <div className="flex gap-2">
                    {(
                      [
                        ["visit_mode", "Visit Mode"],
                        ["classic", "Classic Visit Hub"],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          applySetting(
                            (p) => ({ ...p, startup: { ...p.startup, defaultVisitScreen: val } }),
                            `Default visit screen: ${lbl}`
                          )
                        }
                        className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
                          settings.startup.defaultVisitScreen === val
                            ? "bg-emerald-600 text-white"
                            : "bg-white/5 text-gray-300 border border-white/10"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                  <HealthTooltip content="Choose where Health Hub takes you when you leave Visit Mode or Classic Visit Hub">
                    <label className="text-xs font-bold text-gray-200 block">When I leave the Doctor Visit Hub, go to:</label>
                  </HealthTooltip>
                  <select
                    value={settings.startup.visitHubExitTarget}
                    onChange={(e) =>
                      applySetting(
                        (p) => ({
                          ...p,
                          startup: {
                            ...p.startup,
                            visitHubExitTarget: e.target.value as HealthHubSettings["startup"]["visitHubExitTarget"],
                          },
                        }),
                        "Visit Hub exit destination updated"
                      )
                    }
                    className="w-full h-10 px-3 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                  >
                    <option value="previous">Page I came from (default)</option>
                    <option value="dashboard">Health Overview</option>
                    <option value="last">Last Health page I used</option>
                    <option value="appointments">Appointments</option>
                    <option value="slh_dashboard">SLH dashboard</option>
                  </select>
                </div>
                <HealthTooltip content="When OFF (default), modals and panels like Master Correspondence Log never reopen automatically when you return or refresh">
                  <label className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white">Reopen the last panel or window when I return</div>
                      <div className="text-[11px] text-gray-400">Off by default so panels only open when you tap their button</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.startup.reopenLastPanelOnReturn}
                      onChange={(e) =>
                        applySetting(
                          (p) => ({
                            ...p,
                            startup: { ...p.startup, reopenLastPanelOnReturn: e.target.checked },
                          }),
                          e.target.checked ? "Reopen last panel enabled" : "Reopen last panel disabled"
                        )
                      }
                      className="h-4 w-4 accent-blue-500"
                    />
                  </label>
                </HealthTooltip>
                {/* Archiving Settings */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                  <div className="text-xs font-bold text-amber-300">Archiving</div>
                  <HealthTooltip content="When ON, archived items appear muted across all Health Hub lists">
                    <label className="flex items-center justify-between gap-2 text-xs text-gray-200 cursor-pointer">
                      <span>Show archived items everywhere</span>
                      <input
                        type="checkbox"
                        checked={settings.archiving.showArchivedEverywhere}
                        onChange={(e) =>
                          applySetting(
                            (p) => ({
                              ...p,
                              archiving: { ...p.archiving, showArchivedEverywhere: e.target.checked },
                            }),
                            e.target.checked ? "Showing archived everywhere" : "Hiding archived by default"
                          )
                        }
                        className="h-4 w-4 accent-amber-500"
                      />
                    </label>
                  </HealthTooltip>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-gray-300 block">
                      Suggest archiving Done/Cancelled appointments older than:
                    </label>
                    <select
                      value={settings.archiving.suggestArchiveApptsDays}
                      onChange={(e) =>
                        applySetting(
                          (p) => ({
                            ...p,
                            archiving: {
                              ...p.archiving,
                              suggestArchiveApptsDays: Number(e.target.value) as 0 | 30 | 60 | 90,
                            },
                          }),
                          "Archive suggestion interval updated"
                        )
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    >
                      <option value={0}>Never (default)</option>
                      <option value={30}>30 days</option>
                      <option value={60}>60 days</option>
                      <option value={90}>90 days</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* 7. DEFAULTS BY PAGE */}
            {activeSection === "defaults" && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-white">Defaults by Page</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Meds */}
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-white">Meds</div>
                    <select
                      value={settings.defaultsByPage.meds.defaultView}
                      onChange={(e) =>
                        applySetting((p) => ({
                          ...p,
                          defaultsByPage: {
                            ...p.defaultsByPage,
                            meds: { ...p.defaultsByPage.meds, defaultView: e.target.value as any },
                          },
                        }))
                      }
                      className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    >
                      <option value="list">Default view: List</option>
                      <option value="timeline">Default view: Timeline</option>
                    </select>
                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.defaultsByPage.meds.rememberCategoryFilter}
                        onChange={(e) =>
                          applySetting((p) => ({
                            ...p,
                            defaultsByPage: {
                              ...p.defaultsByPage,
                              meds: { ...p.defaultsByPage.meds, rememberCategoryFilter: e.target.checked },
                            },
                          }))
                        }
                        className="accent-blue-600"
                      />
                      Remember category filter
                    </label>
                  </div>

                  {/* Appointments */}
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-white">Appointments</div>
                    <select
                      value={settings.defaultsByPage.appointments.defaultTab}
                      onChange={(e) =>
                        applySetting((p) => ({
                          ...p,
                          defaultsByPage: {
                            ...p.defaultsByPage,
                            appointments: { ...p.defaultsByPage.appointments, defaultTab: e.target.value as any },
                          },
                        }))
                      }
                      className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    >
                      <option value="all">Default tab: All</option>
                      <option value="upcoming">Default tab: Upcoming</option>
                      <option value="past">Default tab: Past</option>
                    </select>
                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.defaultsByPage.appointments.gcalExpanded}
                        onChange={(e) =>
                          applySetting((p) => ({
                            ...p,
                            defaultsByPage: {
                              ...p.defaultsByPage,
                              appointments: { ...p.defaultsByPage.appointments, gcalExpanded: e.target.checked },
                            },
                          }))
                        }
                        className="accent-blue-600"
                      />
                      Google Calendar block starts expanded
                    </label>
                  </div>

                  {/* Calendar */}
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-white">Calendar</div>
                    <select
                      value={settings.defaultsByPage.calendar.defaultView}
                      onChange={(e) =>
                        applySetting((p) => ({
                          ...p,
                          defaultsByPage: {
                            ...p.defaultsByPage,
                            calendar: { ...p.defaultsByPage.calendar, defaultView: e.target.value as any },
                          },
                        }))
                      }
                      className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    >
                      <option value="month">Default view: Month</option>
                      <option value="week">Default view: Week</option>
                      <option value="year">Default view: Year</option>
                      <option value="upcoming">Default view: Upcoming</option>
                    </select>
                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.defaultsByPage.calendar.showCorrespondence}
                        onChange={(e) =>
                          applySetting((p) => ({
                            ...p,
                            defaultsByPage: {
                              ...p.defaultsByPage,
                              calendar: { ...p.defaultsByPage.calendar, showCorrespondence: e.target.checked },
                            },
                          }))
                        }
                        className="accent-blue-600"
                      />
                      Show correspondence by default
                    </label>
                  </div>

                  {/* Correspondence Log */}
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-white">Correspondence Log</div>
                    <select
                      value={settings.defaultsByPage.correspondence.defaultSort}
                      onChange={(e) =>
                        applySetting((p) => ({
                          ...p,
                          defaultsByPage: {
                            ...p.defaultsByPage,
                            correspondence: { ...p.defaultsByPage.correspondence, defaultSort: e.target.value as any },
                          },
                        }))
                      }
                      className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    >
                      <option value="date_desc">Sort: Newest first</option>
                      <option value="date_asc">Sort: Oldest first</option>
                      <option value="followup">Sort: Follow-up due soonest</option>
                      <option value="subject">Sort: Subject A–Z</option>
                      <option value="starred">Sort: Starred first</option>
                    </select>
                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.defaultsByPage.correspondence.groupAsThreads}
                        onChange={(e) =>
                          applySetting((p) => ({
                            ...p,
                            defaultsByPage: {
                              ...p.defaultsByPage,
                              correspondence: { ...p.defaultsByPage.correspondence, groupAsThreads: e.target.checked },
                            },
                          }))
                        }
                        className="accent-blue-600"
                      />
                      Group as threads by default
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* 8. VOICE & ACCESSIBILITY */}
            {activeSection === "voice" && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-white">Voice &amp; Accessibility</h3>
                <label className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Enable voice input (Health Hub)</div>
                    <div className="text-[11px] text-gray-400">Reuses your existing microphone dictation preference</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={voiceEnabled}
                    onChange={(e) => {
                      setVoiceEnabledState(e.target.checked)
                      setVoiceInputEnabled(e.target.checked)
                      toast.success(e.target.checked ? "Voice input enabled" : "Voice input disabled")
                    }}
                    className="h-5 w-5 accent-blue-600 cursor-pointer"
                  />
                </label>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                  <label className="block text-xs font-bold text-gray-200">Voice language</label>
                  <select
                    value={voiceLang}
                    onChange={(e) => {
                      setVoiceLangState(e.target.value)
                      setVoiceInputLanguagePref(e.target.value)
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                  >
                    <option value="en-US">English (US)</option>
                    <option value="en-GB">English (UK)</option>
                    <option value="es-US">Spanish (US)</option>
                    <option value="fr-FR">French</option>
                  </select>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-gray-200">Desktop Navigation</div>
                    <div className="flex gap-2">
                      {(
                        [
                          ["tabs_and_menu", "Tab bar + menu"],
                          ["slideout_only", "Slide-out only"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, appearance: { ...p.appearance, desktopNavMode: val } }),
                              `Desktop nav: ${lbl}`
                            )
                          }
                          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                            settings.appearance.desktopNavMode === val
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-gray-200">Phone Navigation</div>
                    <div className="flex gap-2">
                      {(
                        [
                          ["slideout", "Slide-out menu"],
                          ["chip_bar", "Compact chip bar"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, appearance: { ...p.appearance, phoneNavMode: val } }),
                              `Phone nav: ${lbl}`
                            )
                          }
                          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                            settings.appearance.phoneNavMode === val
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2 sm:col-span-2">
                    <div className="text-xs font-bold text-gray-200">When tapping a category tab</div>
                    <div className="flex gap-2">
                      {(
                        [
                          ["last_used", "Open last used page (default)"],
                          ["first", "Open first page"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, appearance: { ...p.appearance, categoryTapBehavior: val } }),
                              `Category tap: ${lbl}`
                            )
                          }
                          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                            settings.appearance.categoryTapBehavior === val
                              ? "bg-blue-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <label className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Reduce motion</div>
                    <div className="text-[11px] text-gray-400">Minimize transitions and animations</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.accessibility.reduceMotion}
                    onChange={(e) =>
                      applySetting((p) => ({ ...p, accessibility: { ...p.accessibility, reduceMotion: e.target.checked } }))
                    }
                    className="h-5 w-5 accent-blue-600 cursor-pointer"
                  />
                </label>
                <label className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Larger tap targets</div>
                    <div className="text-[11px] text-gray-400">Increases button padding and spacing for easier tapping</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.accessibility.largerTapTargets}
                    onChange={(e) =>
                      applySetting((p) => ({ ...p, accessibility: { ...p.accessibility, largerTapTargets: e.target.checked } }))
                    }
                    className="h-5 w-5 accent-blue-600 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* 9. DOCTOR VISIT HUB SETTINGS (PART 3) */}
            {activeSection === "visit-hub" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Stethoscope className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-bold text-white">Doctor Visit Hub Settings</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      applySetting((p) => ({ ...p, visitHub: getDefaultVisitHubSettings() }), "Visit Hub settings reset")
                    }
                    className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 cursor-pointer"
                  >
                    Reset Visit Hub defaults
                  </button>
                </div>

                {/* Behavior & Layout */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2 sm:col-span-2">
                    <HealthTooltip content="Choose where Health Hub takes you when you leave Visit Mode or Classic Visit Hub">
                      <label className="text-xs font-bold text-white block">When I leave the Doctor Visit Hub, go to:</label>
                    </HealthTooltip>
                    <select
                      value={settings.startup.visitHubExitTarget}
                      onChange={(e) =>
                        applySetting(
                          (p) => ({
                            ...p,
                            startup: {
                              ...p.startup,
                              visitHubExitTarget: e.target.value as HealthHubSettings["startup"]["visitHubExitTarget"],
                            },
                          }),
                          "Visit Hub exit destination updated"
                        )
                      }
                      className="w-full h-9 px-3 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    >
                      <option value="previous">Page I came from (default)</option>
                      <option value="dashboard">Health Overview</option>
                      <option value="last">Last Health page I used</option>
                      <option value="appointments">Appointments</option>
                      <option value="slh_dashboard">SLH dashboard</option>
                    </select>
                    <HealthTooltip content="When OFF (default), panels like Master Correspondence Log never reopen by themselves on return">
                      <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={settings.startup.reopenLastPanelOnReturn}
                          onChange={(e) =>
                            applySetting(
                              (p) => ({
                                ...p,
                                startup: { ...p.startup, reopenLastPanelOnReturn: e.target.checked },
                              }),
                              e.target.checked ? "Reopen last panel enabled" : "Reopen last panel disabled"
                            )
                          }
                          className="accent-emerald-500"
                        />
                        Reopen the last panel or window when I return
                      </label>
                    </HealthTooltip>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-white">Phase &amp; Visit Behavior</div>
                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.visitHub.autoSelectPhase}
                        onChange={(e) =>
                          applySetting((p) => ({ ...p, visitHub: { ...p.visitHub, autoSelectPhase: e.target.checked } }))
                        }
                        className="accent-emerald-500"
                      />
                      Auto-select Before/During/After by appointment time
                    </label>
                    {!settings.visitHub.autoSelectPhase && (
                      <select
                        value={settings.visitHub.defaultPhase}
                        onChange={(e) =>
                          applySetting((p) => ({ ...p, visitHub: { ...p.visitHub, defaultPhase: e.target.value as any } }))
                        }
                        className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                      >
                        <option value="before">Default phase: Before</option>
                        <option value="during">Default phase: During</option>
                        <option value="after">Default phase: After</option>
                      </select>
                    )}
                    <select
                      value={settings.visitHub.autoSelectVisit}
                      onChange={(e) =>
                        applySetting((p) => ({ ...p, visitHub: { ...p.visitHub, autoSelectVisit: e.target.value as any } }))
                      }
                      className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
                    >
                      <option value="next_upcoming">Auto-select: Next upcoming visit</option>
                      <option value="last_used">Auto-select: Last used visit</option>
                    </select>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="text-xs font-bold text-white">Office Layout &amp; Screen</div>
                    <div className="flex gap-2">
                      {([1, 2] as const).map((cols) => (
                        <button
                          key={cols}
                          type="button"
                          onClick={() =>
                            applySetting((p) => ({ ...p, visitHub: { ...p.visitHub, columnsOnWide: cols } }))
                          }
                          className={`flex-1 h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                            settings.visitHub.columnsOnWide === cols
                              ? "bg-emerald-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {cols} col{cols > 1 ? "s" : ""} (wide)
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.visitHub.largeTextInOffice}
                        onChange={(e) =>
                          applySetting((p) => ({ ...p, visitHub: { ...p.visitHub, largeTextInOffice: e.target.checked } }))
                        }
                        className="accent-emerald-500"
                      />
                      Large text for use in the office
                    </label>
                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.visitHub.keepScreenAwake}
                        onChange={(e) =>
                          applySetting((p) => ({ ...p, visitHub: { ...p.visitHub, keepScreenAwake: e.target.checked } }))
                        }
                        className="accent-emerald-500"
                      />
                      Keep screen awake during visit (Wake Lock)
                    </label>
                  </div>
                </div>

                {/* Content choices */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">Content Choices</span>
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-gray-400">Recent contacts:</span>
                      {([3, 5, 10] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            applySetting((p) => ({ ...p, visitHub: { ...p.visitHub, recentCorrespondenceCount: n } }))
                          }
                          className={`h-7 w-7 rounded-lg font-bold cursor-pointer ${
                            settings.visitHub.recentCorrespondenceCount === n
                              ? "bg-emerald-600 text-white"
                              : "bg-white/5 text-gray-300 border border-white/10"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-gray-300">
                    {(["referrals", "letters", "snapshot"] as const).map((k) => (
                      <label key={k} className="inline-flex items-center gap-1.5 capitalize cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.visitHub.bringWithMe[k]}
                          onChange={(e) =>
                            applySetting((p) => ({
                              ...p,
                              visitHub: {
                                ...p.visitHub,
                                bringWithMe: { ...p.visitHub.bringWithMe, [k]: e.target.checked },
                              },
                            }))
                          }
                          className="accent-emerald-500"
                        />
                        Bring: {k}
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-amber-200/90 bg-amber-950/20 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>Preview / unsaved medications are always excluded from Visit Mode (locked ON for safety).</span>
                  </div>
                </div>

                {/* Phase sections (Before / During / After) */}
                {(["before", "during", "after"] as const).map((phase) => (
                  <div key={phase} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                    <div className="text-xs font-black uppercase tracking-wider text-emerald-300">{phase} Sections</div>
                    {settings.visitHub.phases[phase].map((sec, idx) => (
                      <div key={sec.id} className="p-2 rounded-lg bg-black/25 border border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{visitPhaseLabel(phase, sec.id)}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              applySetting((p) => ({
                                ...p,
                                visitHub: {
                                  ...p.visitHub,
                                  phases: {
                                    ...p.visitHub.phases,
                                    [phase]: p.visitHub.phases[phase].map((x) =>
                                      x.id === sec.id ? { ...x, defaultOpen: !x.defaultOpen } : x
                                    ),
                                  },
                                },
                              }))
                            }
                            className="h-7 px-2 rounded bg-white/5 hover:bg-white/10 text-[10px] text-gray-300 cursor-pointer"
                          >
                            {sec.defaultOpen ? "Default: Open" : "Default: Closed"}
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              applySetting((p) => ({
                                ...p,
                                visitHub: {
                                  ...p.visitHub,
                                  phases: {
                                    ...p.visitHub.phases,
                                    [phase]: moveItem(p.visitHub.phases[phase], idx, idx - 1),
                                  },
                                },
                              }))
                            }
                            className="h-7 w-7 rounded bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === settings.visitHub.phases[phase].length - 1}
                            onClick={() =>
                              applySetting((p) => ({
                                ...p,
                                visitHub: {
                                  ...p.visitHub,
                                  phases: {
                                    ...p.visitHub.phases,
                                    [phase]: moveItem(p.visitHub.phases[phase], idx, idx + 1),
                                  },
                                },
                              }))
                            }
                            className="h-7 w-7 rounded bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applySetting((p) => ({
                                ...p,
                                visitHub: {
                                  ...p.visitHub,
                                  phases: {
                                    ...p.visitHub.phases,
                                    [phase]: p.visitHub.phases[phase].map((x) =>
                                      x.id === sec.id ? { ...x, visible: !x.visible } : x
                                    ),
                                  },
                                },
                              }))
                            }
                            className={`h-7 px-2 rounded border text-[10px] font-semibold cursor-pointer ${
                              sec.visible
                                ? "bg-emerald-600/20 border-emerald-500/40 text-emerald-200"
                                : "bg-white/5 border-white/10 text-gray-400"
                            }`}
                          >
                            {sec.visible ? "Shown" : "Hidden"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {/* 10. DATA & PRIVACY */}
            {activeSection === "data" && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-white">Data &amp; Privacy</h3>
                <div className="p-3 rounded-xl bg-blue-950/25 border border-blue-500/35 text-xs text-blue-200">
                  Settings change only how things are shown. Your health records are never changed or deleted here.
                </div>
                <div className="flex flex-wrap gap-2">
                  <HealthTooltip content="Download your Health Hub display settings as JSON">
                    <button
                      type="button"
                      onClick={handleExportSettings}
                      className="min-h-[42px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-gray-200 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="h-4 w-4" /> Export settings
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Import previously exported Health Hub settings JSON">
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="min-h-[42px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-gray-200 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Upload className="h-4 w-4" /> Import settings
                    </button>
                  </HealthTooltip>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportSettings}
                    className="hidden"
                  />
                  <HealthTooltip content="Restore all Health Hub & Visit Mode display settings to defaults (health data untouched)">
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm("Reset all Health Hub display settings to defaults? Your health data will NOT be touched.")) return
                        applySetting(() => getDefaultHealthHubSettings(), "Health Hub display reset to defaults")
                        resetAllCollapsedSectionsLocal()
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-bold text-red-200 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" /> Reset Health Hub display to defaults
                    </button>
                  </HealthTooltip>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
