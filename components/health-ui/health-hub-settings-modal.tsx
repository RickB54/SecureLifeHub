"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  ArrowDown,
  ArrowUp,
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
  const [voiceEnabled, setVoiceEnabledState] = useState(true)
  const [voiceLang, setVoiceLangState] = useState("en-US")
  const importInputRef = useRef<HTMLInputElement>(null)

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
            {activeSection === "pages" && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Pages &amp; Navigation</h3>
                  <p className="text-xs text-gray-400">
                    Show/hide pages, reorder with drag or up/down buttons, or move pages into custom categories. Hiding never deletes data.
                  </p>
                </div>

                {/* Top Nav Bar Style Selector */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-white">Top Navigation Bar Style</div>
                    <HealthTooltip content="Choose Category Tabs (groups pages under Today, My Health, etc. with counts), Custom Top Bar (shows every Shown page directly in one row in your exact ↑/↓ order), or Slide-out only.">
                      <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-white/10 text-gray-300 cursor-help">
                        <HelpCircle className="h-3.5 w-3.5" />
                      </span>
                    </HealthTooltip>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { id: "tabs_and_menu" as const, label: "Category Tabs (#)", desc: "2-row grouped tabs with counts" },
                      { id: "flat_bar" as const, label: "Custom Top Bar", desc: "Direct buttons in your exact order" },
                      { id: "slideout_only" as const, label: "Slide-out Only", desc: "Hide top bar, use menu button" },
                    ].map((opt) => {
                      const active = settings.appearance.desktopNavMode === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            applySetting(
                              (p) => ({ ...p, appearance: { ...p.appearance, desktopNavMode: opt.id } }),
                              `Top Nav: ${opt.label}`
                            )
                          }
                          className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? "bg-blue-600/25 border-blue-500 text-white"
                              : "bg-black/20 border-white/10 text-gray-300 hover:bg-white/5"
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div className="text-[10px] text-gray-400">{opt.desc}</div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Live Preview */}
                <div className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Live Top Bar Preview ({settings.appearance.desktopNavMode === "flat_bar" ? "Custom Top Bar" : settings.appearance.desktopNavMode === "slideout_only" ? "Hidden — Slide-out Only" : "Category Tabs"})
                  </div>
                  {settings.appearance.desktopNavMode === "slideout_only" ? (
                    <div className="text-xs text-gray-500 italic">Top bar hidden. All shown pages appear in the slide-out Health Menu.</div>
                  ) : settings.appearance.desktopNavMode === "flat_bar" ? (
                    <div className="flex flex-wrap gap-1.5">
                      {settings.pages
                        .filter((p) => !p.hidden)
                        .map((p) => (
                          <span
                            key={`prev-${p.id}`}
                            className="px-2.5 py-1 rounded-lg bg-blue-600/20 border border-blue-500/40 text-[11px] font-semibold text-blue-100"
                          >
                            {pageLabel(p.id)}
                          </span>
                        ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {(() => {
                        const counts = new Map<string, number>()
                        const order: string[] = []
                        for (const p of settings.pages) {
                          if (p.hidden) continue
                          if (!counts.has(p.categoryId)) order.push(p.categoryId)
                          counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1)
                        }
                        return order.map((cid) => {
                          const cat = allCategories.find((c) => c.id === cid)
                          const n = counts.get(cid) || 0
                          return (
                            <span
                              key={`prev-cat-${cid}`}
                              className="px-2.5 py-1 rounded-lg bg-blue-600/20 border border-blue-500/40 text-[11px] font-bold text-blue-100"
                            >
                              {cat?.label || cid} {n > 1 ? `(${n})` : ""}
                            </span>
                          )
                        })
                      })()}
                    </div>
                  )}
                </div>

                {/* Custom Category Creator */}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddCustomCategory() } }}
                    placeholder="New custom category name..."
                    className="h-9 flex-1 min-w-[180px] px-3 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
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

                {/* Pages List */}
                <div className="space-y-1.5">
                  {settings.pages.map((p, idx) => {
                    const locked = p.id === "dashboard" || p.id === currentTabId
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={() => setDragPageIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragPageIdx === null || dragPageIdx === idx) return
                          applySetting(
                            (prev) => ({ ...prev, pages: moveItem(prev.pages, dragPageIdx, idx) }),
                            `Moved ${pageLabel(p.id)}`
                          )
                          setDragPageIdx(null)
                        }}
                        className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                          p.hidden
                            ? "bg-black/20 border-white/5 opacity-60"
                            : "bg-white/[0.03] border-white/10"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <GripVertical className="h-4 w-4 text-gray-500 cursor-grab shrink-0" />
                          <span className="text-xs font-bold text-white truncate">{pageLabel(p.id)}</span>
                          {locked && (
                            <span className="px-1.5 py-0.2 rounded bg-white/10 text-[10px] text-gray-400">
                              Required
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <HealthTooltip content="Category where this page appears">
                            <select
                              aria-label={`Category for ${pageLabel(p.id)}`}
                              value={p.categoryId}
                              onChange={(e) =>
                                applySetting(
                                  (prev) => ({
                                    ...prev,
                                    pages: prev.pages.map((x) =>
                                      x.id === p.id ? { ...x, categoryId: e.target.value } : x
                                    ),
                                  }),
                                  `Moved ${pageLabel(p.id)}`
                                )
                              }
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
                              disabled={idx === 0}
                              onClick={() =>
                                applySetting((prev) => ({ ...prev, pages: moveItem(prev.pages, idx, idx - 1) }))
                              }
                              aria-label={`Move ${pageLabel(p.id)} up`}
                              className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                          </HealthTooltip>
                          <HealthTooltip content="Move down">
                            <button
                              type="button"
                              disabled={idx === settings.pages.length - 1}
                              onClick={() =>
                                applySetting((prev) => ({ ...prev, pages: moveItem(prev.pages, idx, idx + 1) }))
                              }
                              aria-label={`Move ${pageLabel(p.id)} down`}
                              className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </HealthTooltip>
                          <HealthTooltip content={locked ? "Overview and the current page cannot be hidden" : p.hidden ? "Show page in navigation" : "Hide page from navigation (still reachable in Search pages)"}>
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() =>
                                applySetting(
                                  (prev) => ({
                                    ...prev,
                                    pages: prev.pages.map((x) =>
                                      x.id === p.id ? { ...x, hidden: !x.hidden } : x
                                    ),
                                  }),
                                  p.hidden ? `Restored ${pageLabel(p.id)}` : `Hidden ${pageLabel(p.id)}`
                                )
                              }
                              className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                                p.hidden
                                  ? "bg-white/5 border-white/10 text-gray-400"
                                  : "bg-emerald-600/20 border-emerald-500/40 text-emerald-200"
                              }`}
                            >
                              {p.hidden ? <><EyeOff className="h-3.5 w-3.5" /> Hidden</> : <><Eye className="h-3.5 w-3.5" /> Shown</>}
                            </button>
                          </HealthTooltip>
                        </div>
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
                          onClick={() =>
                            applySetting(
                              (prev) => ({
                                ...prev,
                                pages: prev.pages.map((x) => (x.id === p.id ? { ...x, hidden: false } : x)),
                              }),
                              `Restored ${pageLabel(p.id)}`
                            )
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-100 cursor-pointer"
                        >
                          Restore {pageLabel(p.id)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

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
