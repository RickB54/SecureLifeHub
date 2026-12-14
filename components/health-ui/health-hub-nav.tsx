"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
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
import { resolveCategoryTargetPage } from "@/lib/health-nav-controller"

export type HealthNavTabId =
  | "dashboard"
  | "issues"
  | "conditions"
  | "records"
  | "meds"
  | "pillbox"
  | "vitals"
  | "labs"
  | "calendar"
  | "appointments"
  | "ai"
  | "checkin"
  | "doctors"
  | "correspondence"
  | "letters"
  | "referrals"
  | "notes"
  | "questions"
  | "summary"
  | "snapshot"
  | "archived"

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
      {
        id: "snapshot",
        label: "Medical Snapshot",
        icon: FileCheck2,
        tab: "snapshot",
        tooltip: "At-a-glance medical profile, allergies, emergency contacts, and summary",
        keywords: ["snapshot", "profile", "emergency", "medical snapshot"],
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
      {
        id: "pillbox",
        label: HEALTH_LABELS.PILL_BOX,
        icon: Pill,
        tab: "pillbox",
        tooltip: "Weekly Pill Box organizer (Sun–Sat Morning, Afternoon, Night)",
        keywords: ["pillbox", "pill box", "weekly", "organizer", "fill guide", "morning", "night"],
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
        label: HEALTH_LABELS.CORRESPONDENCE,
        icon: MessageSquare,
        tab: "correspondence",
        tooltip: HEALTH_LABELS.CORRESPONDENCE_SUBTITLE,
        keywords: ["correspondence", "calls", "messages", "follow-ups", "master log"],
      },
      {
        id: "referrals",
        label: "Referrals",
        icon: Share2,
        tab: "referrals",
        tooltip: "Specialist referrals and authorizations",
        keywords: ["referrals", "specialist"],
      },
      {
        id: "letters",
        label: HEALTH_LABELS.LETTERS_FROM_DOCTORS,
        icon: Mail,
        tab: "letters",
        tooltip: HEALTH_LABELS.LETTERS_FROM_DOCTORS_SUBTITLE,
        keywords: ["letters", "letters from doctors", "mail", "documents"],
      },
    ],
  },
  {
    id: "visit-records",
    label: "Visit Records",
    tooltip: "My Notes, questions to ask, and visit summaries",
    items: [
      {
        id: "notes",
        label: HEALTH_LABELS.MY_NOTES,
        icon: FileText,
        tab: "notes",
        tooltip: HEALTH_LABELS.MY_NOTES_SUBTITLE,
        keywords: ["notes", "my notes", "visit notes", "letter to a doctor"],
      },
      {
        id: "questions",
        label: "Questions",
        icon: HelpCircle,
        tab: "questions",
        tooltip: "Questions to ask your doctor",
        keywords: ["questions", "ask doctor"],
      },
      {
        id: "summary",
        label: "Visit Summary",
        icon: FileCheck2,
        tab: "summary",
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
      {
        id: "archived",
        label: "Archived Items",
        icon: FileCheck2,
        tab: "archived",
        tooltip: "View and unarchive archived Health Hub items",
        keywords: ["archived", "archive", "restore", "declutter"],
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
    const orderedCatIds: string[] = []

    for (const pref of settings.pages) {
      if (pref.hidden) continue
      const item = itemById.get(pref.id)
      if (!item) continue
      const targetCat = catMap.get(pref.categoryId) || baseCats[0]
      if (!orderedCatIds.includes(targetCat.id)) {
        orderedCatIds.push(targetCat.id)
      }
      targetCat.items.push(item)
    }

    const ordered = orderedCatIds
      .map((cid) => catMap.get(cid))
      .filter((c): c is NonNullable<typeof c> => Boolean(c && c.items.length > 0))
    return ordered.length > 0 ? ordered : HEALTH_NAV_CATEGORIES
  }, [settings])

  // Direct flat list of visible pages in exact user-selected Pages & Nav order
  const flatVisibleItems = useMemo<HealthNavItem[]>(() => {
    if (!settings) return ALL_NAV_ITEMS
    const itemById = new Map<string, HealthNavItem>()
    for (const item of ALL_NAV_ITEMS) itemById.set(item.id, item)
    const out: HealthNavItem[] = []
    for (const pref of settings.pages) {
      if (pref.hidden) continue
      const item = itemById.get(pref.id)
      if (item) out.push(item)
    }
    return out.length > 0 ? out : ALL_NAV_ITEMS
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

  const [mobileSheetCat, setMobileSheetCat] = useState<string | "more" | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Remember last-used page per category in localStorage
  useEffect(() => {
    const activeCat = effectiveCategories.find((c) => c.items.some((i) => i.tab === activeTab))
    if (!activeCat) return
    const activeItem = activeCat.items.find((i) => i.tab === activeTab)
    if (!activeItem) return
    try {
      const raw = getActiveLocalItem("slh_health_last_page_by_cat_v1")
      const map = raw ? JSON.parse(raw) : {}
      map[activeCat.id] = activeItem.id
      setActiveLocalItem("slh_health_last_page_by_cat_v1", JSON.stringify(map))
    } catch {}
  }, [activeTab, effectiveCategories])

  const handleSelectCategory = (cat: { id: string; items: HealthNavItem[] }) => {
    if (cat.items.length === 0) return
    const behavior = settings?.appearance?.categoryTapBehavior || "last_used"
    let lastMap: Record<string, string> | null = null
    try {
      const raw = getActiveLocalItem("slh_health_last_page_by_cat_v1")
      if (raw) lastMap = JSON.parse(raw)
    } catch {}
    const targetId = resolveCategoryTargetPage(
      cat.id,
      cat.items.map((i) => i.id),
      behavior,
      lastMap
    )
    const targetItem = cat.items.find((i) => i.id === targetId) || cat.items[0]
    handleSelectItem(targetItem)
  }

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
    effectiveCategories.find((c) => c.id === activeCategoryId) || effectiveCategories[0]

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

  const desktopNavMode = settings?.appearance?.desktopNavMode || "tabs_and_menu"
  const showDesktopTabBar = desktopNavMode !== "slideout_only"
  const showPhoneChipBar = settings?.appearance?.phoneNavMode === "chip_bar"

  return (
    <>
      {/* 1. OPTIONAL PHONE COMPACT CHIP BAR (only when user picks "Compact chip bar" in Settings; default is Slide-out menu) */}
      {showPhoneChipBar && (
        <div className="md:hidden sticky top-0 z-20 bg-slate-950/95 backdrop-blur-md border-b border-white/10">
          <div className="px-2 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
      )}

      {/* 2. DESKTOP / TABLET TOP NAV BAR (Category Tabs with counts OR Custom Single-Row Bar; toggleable in Pages & Nav) */}
      {showDesktopTabBar && (
        <div className="hidden md:block px-4 md:px-8 pt-3 pb-2 border-b border-white/5">
          {desktopNavMode === "flat_bar" ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {flatVisibleItems.map((item) => {
                const isActive = item.tab === activeTab
                const Icon = item.icon
                return (
                  <HealthTooltip key={item.id} content={item.tooltip}>
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
                        isActive
                          ? "bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-600/20"
                          : theme === "light"
                            ? "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                            : "bg-white/[0.04] text-gray-200 border-white/10 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  </HealthTooltip>
                )
              })}
            </div>
          ) : (
            <>
              {/* Row 1: Category Tabs */}
              <div
                className={`flex flex-wrap items-center gap-1.5 border-b ${
                  theme === "light" ? "border-gray-200" : "border-white/10"
                } pb-2`}
              >
                {effectiveCategories.map((cat) => {
                  const isSelected = activeCategoryId === cat.id
                  const pageListTooltip = `${cat.label}: ${cat.items.map((i) => i.label).join(", ")}`
                  return (
                    <HealthTooltip key={cat.id} content={pageListTooltip}>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory(cat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold tracking-wide transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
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

              {/* Row 2: Pages in Active Category (hidden when category has only 1 visible page, e.g. Meds) */}
              {desktopCategoryObj.items.length > 1 && (
                <div className="pt-2 flex flex-wrap items-center gap-1.5">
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
          )}
            </>
          )}
        </div>
      )}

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
