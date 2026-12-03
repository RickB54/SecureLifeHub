"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  Activity,
  Calendar as CalendarIcon,
  ChevronDown,
  Clock,
  FileCheck2,
  FileText,
  FlaskConical,
  HelpCircle,
  Hospital,
  LayoutDashboard,
  Mail,
  MessageSquare,
  MoreHorizontal,
  Pill,
  Search,
  Settings,
  Share2,
  Sparkles,
  Stethoscope,
  User,
  X,
} from "lucide-react"
import { HealthTooltip } from "./health-tooltip"
import { CalendarShortcut } from "../calendar-shortcut"
import { HEALTH_LABELS } from "@/lib/health-labels"
import type { HealthHubSettings } from "@/lib/health-hub-settings"

export type HealthNavTabId =
  | "dashboard"
  | "issues"
  | "conditions"
  | "records"
  | "meds"
  | "vitals"
  | "labs"
  | "calendar"
  | "appointments"
  | "ai"
  | "checkin"
  | "doctors"

export interface HealthNavItem {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  tab?: HealthNavTabId
  visitSection?: "notes" | "letters" | "referrals" | "questions" | "summary"
  isCorrespondence?: boolean
  tooltip: string
  keywords: string[]
}

export interface HealthNavCategory {
  id: "today" | "my-health" | "meds" | "care-team" | "visit-records" | "tools"
  label: string
  tooltip: string
  items: HealthNavItem[]
}

export const HEALTH_NAV_CATEGORIES: HealthNavCategory[] = [
  {
    id: "today",
    label: "Today",
    tooltip: "Overview dashboard and daily health check-in",
    items: [
      {
        id: "dashboard",
        label: "Overview",
        icon: LayoutDashboard,
        tab: "dashboard",
        tooltip: "Health Hub Overview dashboard",
        keywords: ["home", "overview", "dashboard", "summary", "today"],
      },
      {
        id: "checkin",
        label: "Check-in",
        icon: Activity,
        tab: "checkin",
        tooltip: "Daily symptom and mood check-in",
        keywords: ["check-in", "checkin", "diary", "today", "daily"],
      },
    ],
  },
  {
    id: "my-health",
    label: "My Health",
    tooltip: "Health issues, conditions, medical history, vitals, labs, and timeline",
    items: [
      {
        id: "issues",
        label: HEALTH_LABELS.HEALTH_ISSUES,
        icon: Activity,
        tab: "issues",
        tooltip: "Track ongoing health issues and work-ups",
        keywords: ["health issues", "symptoms", "workup", "cases"],
      },
      {
        id: "conditions",
        label: HEALTH_LABELS.CONDITION_EXPLORER_TAB,
        icon: Stethoscope,
        tab: "conditions",
        tooltip: "Explore medical conditions and symptom matches",
        keywords: ["conditions", "explorer", "diagnosis", "hpo"],
      },
      {
        id: "records",
        label: "Medical History",
        icon: FileText,
        tab: "records",
        tooltip: "Medical records, diagnoses, procedures, and documents",
        keywords: ["medical history", "records", "history", "documents"],
      },
      {
        id: "vitals",
        label: "Vitals",
        icon: Activity,
        tab: "vitals",
        tooltip: "Blood pressure, weight, glucose, heart rate, and more",
        keywords: ["vitals", "bp", "blood pressure", "weight", "glucose"],
      },
      {
        id: "labs",
        label: "Lab Results",
        icon: FlaskConical,
        tab: "labs",
        tooltip: "Bloodwork, lab reports, and flagged results",
        keywords: ["labs", "lab results", "bloodwork", "tests"],
      },
      {
        id: "calendar",
        label: "Timeline",
        icon: CalendarIcon,
        tab: "calendar",
        tooltip: "Chronological timeline of health events",
        keywords: ["timeline", "calendar", "history"],
      },
    ],
  },
  {
    id: "meds",
    label: "Meds",
    tooltip: "Medications, dosages, refills, usage calendar, and interactions",
    items: [
      {
        id: "meds",
        label: "Meds",
        icon: Pill,
        tab: "meds",
        tooltip: "Manage saved medications, schedules, and interactions",
        keywords: ["meds", "medications", "prescriptions", "rx", "pills", "refills"],
      },
    ],
  },
  {
    id: "care-team",
    label: "Care Team",
    tooltip: "Doctors, facilities, appointments, correspondence, referrals, and letters",
    items: [
      {
        id: "doctors",
        label: "My Doctors",
        icon: User,
        tab: "doctors",
        tooltip: "Manage doctors, specialists, and medical facilities",
        keywords: ["doctors", "providers", "facilities", "clinics", "specialists"],
      },
      {
        id: "appointments",
        label: "Appointments",
        icon: Clock,
        tab: "appointments",
        tooltip: "Upcoming and past medical appointments",
        keywords: ["appointments", "visits", "schedule", "calendar"],
      },
      {
        id: "correspondence",
        label: "Correspondence",
        icon: MessageSquare,
        isCorrespondence: true,
        tooltip: "Master Correspondence Log across all doctors and facilities",
        keywords: ["correspondence", "calls", "messages", "follow-ups", "master log"],
      },
      {
        id: "referrals",
        label: "Referrals",
        icon: Share2,
        visitSection: "referrals",
        tooltip: "Specialist referrals and authorizations",
        keywords: ["referrals", "specialist"],
      },
      {
        id: "letters",
        label: "Letters",
        icon: Mail,
        visitSection: "letters",
        tooltip: "Doctor letters and medical correspondence documents",
        keywords: ["letters", "mail", "documents"],
      },
    ],
  },
  {
    id: "visit-records",
    label: "Visit Records",
    tooltip: "Notes, questions to ask, and visit summaries",
    items: [
      {
        id: "notes",
        label: "Notes",
        icon: FileText,
        visitSection: "notes",
        tooltip: "Health and visit notes",
        keywords: ["notes", "visit notes"],
      },
      {
        id: "questions",
        label: "Questions",
        icon: HelpCircle,
        visitSection: "questions",
        tooltip: "Questions to ask your doctor",
        keywords: ["questions", "ask doctor"],
      },
      {
        id: "summary",
        label: "Visit Summary",
        icon: FileCheck2,
        visitSection: "summary",
        tooltip: "After-visit summaries and outcomes",
        keywords: ["visit summary", "after visit", "summary"],
      },
    ],
  },
  {
    id: "tools",
    label: "Tools",
    tooltip: "Dr. AI assistant",
    items: [
      {
        id: "ai",
        label: "Dr. AI",
        icon: Sparkles,
        tab: "ai",
        tooltip: "Ask Dr. AI health questions",
        keywords: ["dr ai", "ai", "assistant", "tools"],
      },
    ],
  },
]

const ALL_NAV_ITEMS: HealthNavItem[] = HEALTH_NAV_CATEGORIES.flatMap((c) => c.items)

const MOBILE_QUICK_IDS = ["dashboard", "meds", "appointments", "doctors", "checkin"] as const
const MOBILE_CATEGORY_IDS: HealthNavCategory["id"][] = ["my-health", "care-team", "visit-records", "tools"]

export interface HealthHubNavProps {
  activeTab: HealthNavTabId
  theme: string
  settings?: HealthHubSettings
  onOpenSettings?: () => void
  onSelectTab: (tab: HealthNavTabId) => void
  onOpenVisitHub: (section?: "notes" | "letters" | "referrals" | "questions" | "summary") => void
  onOpenCorrespondence: () => void
}

export function HealthHubNav({
  activeTab,
  theme,
  settings,
  onOpenSettings,
  onSelectTab,
  onOpenVisitHub,
  onOpenCorrespondence,
}: HealthHubNavProps) {
  // Build dynamic visible categories from user settings (order, hidden pages, custom categories)
  const effectiveCategories = useMemo(() => {
    if (!settings) return HEALTH_NAV_CATEGORIES
    const itemById = new Map<string, HealthNavItem>()
    for (const item of ALL_NAV_ITEMS) itemById.set(item.id, item)

    const baseCats: Array<{ id: string; label: string; tooltip: string; items: HealthNavItem[] }> = [
      ...HEALTH_NAV_CATEGORIES.map((c) => ({ id: c.id as string, label: c.label, tooltip: c.tooltip, items: [] as HealthNavItem[] })),
      ...settings.customCategories.map((c) => ({ id: c.id, label: c.label, tooltip: `${c.label} pages`, items: [] as HealthNavItem[] })),
    ]
    const catMap = new Map(baseCats.map((c) => [c.id, c]))

    for (const pref of settings.pages) {
      if (pref.hidden) continue
      const item = itemById.get(pref.id)
      if (!item) continue
      const targetCat = catMap.get(pref.categoryId) || baseCats[0]
      targetCat.items.push(item)
    }

    const nonEmpty = baseCats.filter((c) => c.items.length > 0)
    return nonEmpty.length > 0 ? nonEmpty : HEALTH_NAV_CATEGORIES
  }, [settings])

  const hiddenPageIdSet = useMemo(() => {
    const set = new Set<string>()
    if (settings) {
      for (const p of settings.pages) {
        if (p.hidden) set.add(p.id)
      }
    }
    return set
  }, [settings])

  const activeCategoryId = useMemo<string>(() => {
    for (const cat of effectiveCategories) {
      if (cat.items.some((item) => item.tab === activeTab)) return cat.id
    }
    return effectiveCategories[0]?.id || "today"
  }, [activeTab, effectiveCategories])

  const [selectedDesktopCat, setSelectedDesktopCat] = useState<string>(activeCategoryId)
  const [mobileSheetCat, setMobileSheetCat] = useState<string | "more" | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setSelectedDesktopCat(activeCategoryId)
  }, [activeCategoryId])

  useEffect(() => {
    if (!mobileSheetCat && !searchOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileSheetCat(null)
        setSearchOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [mobileSheetCat, searchOpen])

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 30)
    } else {
      setSearchQuery("")
    }
  }, [searchOpen])

  const handleSelectItem = (item: HealthNavItem) => {
    setMobileSheetCat(null)
    setSearchOpen(false)
    if (item.isCorrespondence) {
      onOpenCorrespondence()
      return
    }
    if (item.visitSection) {
      onOpenVisitHub(item.visitSection)
      return
    }
    if (item.tab) {
      onSelectTab(item.tab)
    }
  }

  const desktopCategoryObj =
    effectiveCategories.find((c) => c.id === selectedDesktopCat) || effectiveCategories[0]

  const mobileSheetItems: { title: string; items: HealthNavItem[] } | null = useMemo(() => {
    if (!mobileSheetCat) return null
    if (mobileSheetCat === "more") {
      return { title: "All Health Hub Pages", items: ALL_NAV_ITEMS }
    }
    const cat = effectiveCategories.find((c) => c.id === mobileSheetCat)
    return cat ? { title: cat.label, items: cat.items } : null
  }, [mobileSheetCat, effectiveCategories])

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return ALL_NAV_ITEMS
    return ALL_NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.tooltip.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    )
  }, [searchQuery])

  const mobileQuickItems = useMemo(
    () =>
      MOBILE_QUICK_IDS.filter((id) => !hiddenPageIdSet.has(id))
        .map((id) => ALL_NAV_ITEMS.find((i) => i.id === id))
        .filter(Boolean) as HealthNavItem[],
    [hiddenPageIdSet]
  )

  return (
    <>
      {/* 1. PHONE / MOBILE STICKY HEADER (< 768px) */}
      <div className="md:hidden sticky top-0 z-30 bg-slate-950/95 backdrop-blur-md border-b border-white/10">
        {/* Top bar: Brand + Search + Calendar + Green Doctor Visit Hub button */}
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Activity className="h-4 w-4 text-blue-400 shrink-0" />
            <span className="text-sm font-bold text-white truncate">Health Hub</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenSettings && (
              <HealthTooltip content="Health Hub Settings (customize pages, Overview sections, appearance, and Visit Mode)">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  aria-label="Health Hub Settings"
                  className="h-9 w-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <Settings className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}
            <HealthTooltip content="Search all Health Hub pages">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search Health Hub pages"
                className="h-9 w-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Search className="h-4 w-4" />
              </button>
            </HealthTooltip>
            {activeTab !== "ai" && <CalendarShortcut section="health" fromLabel="Health Hub" compact />}
            <HealthTooltip content="Open Doctor Visit Hub (Visit Mode or Classic)">
              <button
                type="button"
                onClick={() => onOpenVisitHub()}
                className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-bold text-[11px] uppercase tracking-wider shrink-0 shadow-md shadow-teal-500/20 transition-all cursor-pointer"
              >
                <Stethoscope className="h-3.5 w-3.5" />
                <span>Doctor Visit Hub</span>
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Compact horizontal scrollable chip bar (44px min tap targets, zero page-level horizontal scroll) */}
        <div className="px-2 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {mobileQuickItems.map((item) => {
            const isActive = item.tab === activeTab
            const Icon = item.icon
            return (
              <HealthTooltip key={item.id} content={item.tooltip}>
                <button
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    isActive
                      ? "bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-600/20"
                      : "bg-slate-900/80 text-gray-300 border-white/10 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              </HealthTooltip>
            )
          })}

          {effectiveCategories
            .filter((c) => c.id !== "today" && c.id !== "meds")
            .map((cat) => {
            const containsActive = cat.items.some((i) => i.tab === activeTab)
            return (
              <HealthTooltip key={cat.id} content={cat.tooltip}>
                <button
                  type="button"
                  onClick={() => setMobileSheetCat(cat.id)}
                  aria-expanded={mobileSheetCat === cat.id}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    containsActive
                      ? "bg-blue-600/25 text-blue-200 border-blue-500/50"
                      : "bg-slate-900/60 text-gray-300 border-white/10 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span>{cat.label}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-75" />
                </button>
              </HealthTooltip>
            )
          })}

          <HealthTooltip content="Browse all Health Hub pages">
            <button
              type="button"
              onClick={() => setMobileSheetCat("more")}
              aria-label="More Health Hub pages"
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border bg-slate-900/60 text-gray-300 border-white/10 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
              <span>More</span>
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* 2. TABLET / DESKTOP HEADER (>= 768px) */}
      <div className="hidden md:block p-4 md:p-8 pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3 bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-indigo-400">
            <Activity className="h-8 w-8 text-blue-400" /> Health Hub
          </h1>
          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
            {activeTab !== "dashboard" && (
              <HealthTooltip content="Back to Health Hub Overview">
                <button
                  type="button"
                  onClick={() => onSelectTab("dashboard")}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer"
                >
                  <Hospital className="h-4 w-4 text-rose-400" />
                  Health Hub
                </button>
              </HealthTooltip>
            )}
            {onOpenSettings && (
              <HealthTooltip content="Health Hub Settings (customize pages, Overview sections, appearance, and Visit Mode)">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  aria-label="Health Hub Settings"
                  className="h-9 w-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 inline-flex items-center justify-center transition-all cursor-pointer"
                >
                  <Settings className="h-4 w-4 text-blue-400" />
                </button>
              </HealthTooltip>
            )}
            <HealthTooltip content="Search and jump to any Health Hub page">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 font-semibold text-xs transition-all cursor-pointer"
              >
                <Search className="h-3.5 w-3.5 text-blue-400" />
                <span>Search pages</span>
              </button>
            </HealthTooltip>
            {activeTab !== "ai" && <CalendarShortcut section="health" fromLabel="Health Hub" />}
            <HealthTooltip content="Open Doctor Visit Hub (Visit Mode or Classic)">
              <button
                type="button"
                onClick={() => onOpenVisitHub()}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-bold text-xs uppercase tracking-wider shadow-lg shadow-teal-500/20 transition-all cursor-pointer"
              >
                <Stethoscope className="h-4 w-4" /> Doctor Visit Hub
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Row 1: Category Tabs (single clean row) */}
        <div
          className={`flex flex-wrap items-center gap-1.5 border-b ${
            theme === "light" ? "border-gray-200" : "border-white/10"
          } pb-2.5`}
        >
          {effectiveCategories.map((cat) => {
            const isSelected = selectedDesktopCat === cat.id
            const containsActive = cat.items.some((i) => i.tab === activeTab)
            return (
              <HealthTooltip key={cat.id} content={cat.tooltip}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDesktopCat(cat.id)
                    if (cat.items.length === 1) {
                      handleSelectItem(cat.items[0])
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold tracking-wide transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                    isSelected
                      ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                      : containsActive
                        ? "bg-blue-600/20 text-blue-200 border border-blue-500/40"
                        : theme === "light"
                          ? "bg-gray-100 text-gray-600 hover:bg-gray-200"
                          : "bg-white/[0.04] text-gray-300 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <span>{cat.label}</span>
                  {cat.items.length > 1 && (
                    <span className="text-[10px] opacity-75">({cat.items.length})</span>
                  )}
                </button>
              </HealthTooltip>
            )
          })}
        </div>

        {/* Row 2: Pages in Selected Category (uniform blue/neutral style — zero green tabs) */}
        <div className="pt-2.5 flex flex-wrap items-center gap-1.5">
          {desktopCategoryObj.items.map((item) => {
            const isActive = item.tab === activeTab
            const Icon = item.icon
            return (
              <HealthTooltip key={item.id} content={item.tooltip}>
                <button
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
                    isActive
                      ? "bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-500/20"
                      : theme === "light"
                        ? "bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-200"
                        : "bg-white/[0.03] text-gray-300 border-white/10 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              </HealthTooltip>
            )
          })}
        </div>
      </div>

      {/* MOBILE CATEGORY BOTTOM SHEET (small list, max ~6 items, 44px+ targets) */}
      {mobileSheetItems &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9800] flex items-end bg-black/70 backdrop-blur-[1px]"
            onClick={() => setMobileSheetCat(null)}
            role="dialog"
            aria-modal="true"
            aria-label={mobileSheetItems.title}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[75vh] bg-[#0f172a] border-t border-white/15 rounded-t-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
            >
              <div className="flex flex-col items-center pt-2 pb-2 border-b border-white/10 shrink-0">
                <div className="w-10 h-1 rounded-full bg-white/25 mb-1.5" />
                <div className="w-full px-4 flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{mobileSheetItems.title}</span>
                  <button
                    type="button"
                    onClick={() => setMobileSheetCat(null)}
                    aria-label="Close menu"
                    className="h-8 w-8 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="p-3 space-y-1.5 overflow-y-auto">
                {mobileSheetItems.items.map((item) => {
                  const isActive = item.tab === activeTab
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? "bg-blue-600 text-white border-blue-500 font-bold"
                          : "bg-white/[0.04] hover:bg-white/10 text-gray-200 border-white/10 font-semibold"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="text-sm truncate">{item.label}</span>
                        {hiddenPageIdSet.has(item.id) && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-200 text-[10px] font-semibold">
                            Hidden
                          </span>
                        )}
                      </span>
                      {isActive && (
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/20">
                          Current
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* UNIVERSAL SEARCH PAGES DIALOG */}
      {searchOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9850] flex items-start justify-center bg-black/75 backdrop-blur-sm p-4 pt-16 sm:pt-24"
            onClick={() => setSearchOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Search Health Hub pages"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#0f172a] border border-white/15 rounded-2xl shadow-2xl overflow-hidden text-gray-100"
            >
              <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-white/10">
                <Search className="h-4 w-4 text-blue-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to any Health Hub page..."
                  className="flex-1 bg-transparent text-sm text-white placeholder-gray-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close page search"
                  className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto p-2 space-y-1">
                {searchResults.length === 0 ? (
                  <p className="py-6 text-center text-xs text-gray-500">No matching Health Hub pages.</p>
                ) : (
                  searchResults.map((item) => {
                    const isActive = item.tab === activeTab
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isActive
                            ? "bg-blue-600 text-white font-bold"
                            : "hover:bg-white/10 text-gray-200 font-medium"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="text-sm truncate">{item.label}</span>
                        </span>
                        <span className="text-[11px] opacity-70 truncate max-w-[160px] hidden sm:inline">
                          {item.tooltip}
                        </span>
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
