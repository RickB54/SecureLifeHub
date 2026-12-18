"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { HEALTH_LABELS } from "./health-labels"

export const HEALTH_HUB_SETTINGS_VERSION = 2
export const HEALTH_HUB_SETTINGS_LS_KEY = "slh_health_hub_settings_v1"
export const HEALTH_HUB_LAST_PAGE_LS_KEY = "slh_health_hub_last_page_v1"

export const ALL_HEALTH_PAGE_DEFS = [
  { id: "dashboard", label: "Overview", defaultCategory: "today", lockedVisible: true },
  { id: "checkin", label: "Check-in", defaultCategory: "today" },
  { id: "issues", label: "Health Issues", defaultCategory: "my-health" },
  { id: "conditions", label: "Conditions", defaultCategory: "my-health" },
  { id: "records", label: "Medical History", defaultCategory: "my-health" },
  { id: "vitals", label: "Vitals", defaultCategory: "my-health" },
  { id: "labs", label: "Lab Results", defaultCategory: "my-health" },
  { id: "calendar", label: "Timeline", defaultCategory: "my-health" },
  { id: "meds", label: "Meds", defaultCategory: "meds" },
  { id: "pillbox", label: HEALTH_LABELS.PILL_BOX, defaultCategory: "meds" },
  { id: "doctors", label: "My Doctors", defaultCategory: "care-team" },
  { id: "appointments", label: "Appointments", defaultCategory: "care-team" },
  { id: "correspondence", label: HEALTH_LABELS.CORRESPONDENCE, defaultCategory: "care-team" },
  { id: "referrals", label: "Referrals", defaultCategory: "care-team" },
  { id: "letters", label: HEALTH_LABELS.LETTERS_FROM_DOCTORS, defaultCategory: "care-team" },
  { id: "notes", label: HEALTH_LABELS.MY_NOTES, defaultCategory: "visit-records" },
  { id: "questions", label: "Questions", defaultCategory: "visit-records" },
  { id: "summary", label: "Visit Summary", defaultCategory: "visit-records" },
  { id: "snapshot", label: "Medical Snapshot", defaultCategory: "my-health" },
  { id: "ai", label: "Dr. AI", defaultCategory: "tools" },
  { id: "archived", label: "Archived Items", defaultCategory: "tools" },
] as const

export const VALID_PAGE_IDS = new Set<string>(ALL_HEALTH_PAGE_DEFS.map((p) => p.id))

export const DEFAULT_OVERVIEW_SECTIONS = [
  { id: "summary", label: "Summary Stat Cards" },
  { id: "openFollowUps", label: "Open Follow-Ups Card" },
  { id: "records", label: "Medical History" },
  { id: "meds", label: "Meds" },
  { id: "pillbox", label: "Pill Box" },
  { id: "issues", label: "Health Issues" },
  { id: "conditions", label: "Conditions" },
  { id: "notes", label: "My Notes" },
  { id: "letters", label: "Letters from Doctors" },
  { id: "referrals", label: "Referrals" },
  { id: "questions", label: "Questions" },
  { id: "visitSummary", label: "Visit Summary" },
  { id: "correspondence", label: "Correspondence" },
  { id: "snapshot", label: "Medical Snapshot" },
  { id: "ai", label: "Dr. AI" },
  { id: "vitals", label: "Vitals" },
  { id: "labs", label: "Lab Results" },
  { id: "doctors", label: "My Doctors" },
  { id: "appointments", label: "Appointments" },
  { id: "calendar", label: "Timeline" },
  { id: "checkin", label: "Check-in" },
  { id: "archived", label: "Archived Items" },
] as const

export const VALID_OVERVIEW_SECTION_IDS = new Set<string>(DEFAULT_OVERVIEW_SECTIONS.map((s) => s.id))

export const DEFAULT_VISIT_PHASE_SECTIONS = {
  before: [
    { id: "questions", label: "Questions for this visit" },
    { id: "meds", label: "My current meds" },
    { id: "correspondence", label: "Recent contact with this doctor" },
    { id: "labsVitals", label: "Latest labs & vitals" },
    { id: "issuesChanged", label: "Health issues & what changed" },
    { id: "bringWithMe", label: "Bring with me" },
  ],
  during: [
    { id: "duringNotes", label: "Live Visit Notes & Quick-add buttons" },
    { id: "duringQuestions", label: "Question Checklist" },
  ],
  after: [
    { id: "afterSummary", label: "Visit Summary" },
    { id: "afterOrders", label: "Orders, Follow-Ups & Shortcuts" },
  ],
} as const

export interface PagePref {
  id: string
  hidden: boolean
  categoryId: string
}

export interface OverviewSectionPref {
  id: string
  visible: boolean
  defaultState: "expanded" | "collapsed" | "remember"
}

export interface VisitSectionPref {
  id: string
  visible: boolean
  defaultOpen: boolean
}

export interface HealthHubSettings {
  version: number
  pages: PagePref[]
  customCategories: Array<{ id: string; label: string }>
  overview: {
    sections: OverviewSectionPref[]
    itemsPerSection: 3 | 5 | 10
  }
  appearance: {
    density: "comfortable" | "compact"
    textSize: "small" | "default" | "large"
    showTooltips: boolean
    desktopNavMode: "tabs_and_menu" | "flat_bar" | "slideout_only"
    phoneNavMode: "slideout" | "chip_bar"
    categoryTapBehavior: "last_used" | "first"
  }
  quickLinks: string[]
  rememberCollapse: boolean
  archiving: {
    showArchivedEverywhere: boolean
    suggestArchiveApptsDays: 0 | 30 | 60 | 90
  }
  startup: {
    landingPage: string // "dashboard" | "last" | pageId
    defaultVisitScreen: "visit_mode" | "classic"
    visitHubExitTarget: "previous" | "dashboard" | "last" | "appointments" | "slh_dashboard"
    reopenLastPanelOnReturn: boolean
  }
  defaultsByPage: {
    meds: { defaultView: "list" | "timeline"; rememberCategoryFilter: boolean }
    appointments: { defaultTab: "all" | "upcoming" | "past"; gcalExpanded: boolean }
    calendar: {
      defaultView: "month" | "week" | "year" | "upcoming"
      showCorrespondence: boolean
      filtersOpen: boolean
    }
    correspondence: {
      defaultSort: "date_desc" | "date_asc" | "followup" | "subject" | "starred"
      groupAsThreads: boolean
    }
  }
  accessibility: {
    reduceMotion: boolean
    largerTapTargets: boolean
  }
  visitHub: {
    phases: {
      before: VisitSectionPref[]
      during: VisitSectionPref[]
      after: VisitSectionPref[]
    }
    autoSelectPhase: boolean
    defaultPhase: "before" | "during" | "after"
    autoSelectVisit: "next_upcoming" | "last_used"
    recentCorrespondenceCount: 3 | 5 | 10
    visibleVitals: string[]
    visibleLabs: string[]
    lookupQuickLinks: string[]
    bringWithMe: { referrals: boolean; letters: boolean; snapshot: boolean }
    excludePreviewMeds: true
    columnsOnWide: 1 | 2
    density: "comfortable" | "compact"
    largeTextInOffice: boolean
    keepScreenAwake: boolean
  }
}

export function getDefaultVisitHubSettings(): HealthHubSettings["visitHub"] {
  return {
    phases: {
      before: DEFAULT_VISIT_PHASE_SECTIONS.before.map((s) => ({ id: s.id, visible: true, defaultOpen: true })),
      during: DEFAULT_VISIT_PHASE_SECTIONS.during.map((s) => ({ id: s.id, visible: true, defaultOpen: true })),
      after: DEFAULT_VISIT_PHASE_SECTIONS.after.map((s) => ({ id: s.id, visible: true, defaultOpen: true })),
    },
    autoSelectPhase: true,
    defaultPhase: "before",
    autoSelectVisit: "next_upcoming",
    recentCorrespondenceCount: 5,
    visibleVitals: [],
    visibleLabs: [],
    lookupQuickLinks: [
      "meds",
      "labs",
      "vitals",
      "issues",
      "doctors",
      "correspondence",
      "conditions",
      "notes",
      "letters",
      "referrals",
    ],
    bringWithMe: { referrals: true, letters: true, snapshot: true },
    excludePreviewMeds: true,
    columnsOnWide: 2,
    density: "comfortable",
    largeTextInOffice: false,
    keepScreenAwake: false,
  }
}

export function getDefaultHealthHubSettings(): HealthHubSettings {
  return {
    version: HEALTH_HUB_SETTINGS_VERSION,
    pages: ALL_HEALTH_PAGE_DEFS.map((p) => ({
      id: p.id,
      hidden: false,
      categoryId: p.defaultCategory,
    })),
    customCategories: [],
    overview: {
      sections: DEFAULT_OVERVIEW_SECTIONS.map((s) => ({
        id: s.id,
        visible: true,
        defaultState: "remember",
      })),
      itemsPerSection: 5,
    },
    appearance: {
      density: "comfortable",
      textSize: "default",
      showTooltips: true,
      desktopNavMode: "tabs_and_menu",
      phoneNavMode: "slideout",
      categoryTapBehavior: "last_used",
    },
    quickLinks: ["meds", "appointments", "doctors", "notes", "labs", "vitals", "correspondence"],
    rememberCollapse: true,
    archiving: {
      showArchivedEverywhere: false,
      suggestArchiveApptsDays: 0,
    },
    startup: {
      landingPage: "dashboard",
      defaultVisitScreen: "visit_mode",
      visitHubExitTarget: "previous",
      reopenLastPanelOnReturn: false,
    },
    defaultsByPage: {
      meds: { defaultView: "list", rememberCategoryFilter: true },
      appointments: { defaultTab: "all", gcalExpanded: false },
      calendar: { defaultView: "month", showCorrespondence: true, filtersOpen: false },
      correspondence: { defaultSort: "date_desc", groupAsThreads: false },
    },
    accessibility: {
      reduceMotion: false,
      largerTapTargets: false,
    },
    visitHub: getDefaultVisitHubSettings(),
  }
}

/** Validate & merge stored settings so unknown/corrupted values never break the UI */
export function sanitizeHealthHubSettings(raw: unknown): HealthHubSettings {
  const def = getDefaultHealthHubSettings()
  if (!raw || typeof raw !== "object") return def
  const r = raw as Partial<HealthHubSettings>

  // Pages: preserve saved order, drop unknown ids, append any new defaults, never hide dashboard
  const customCategories = Array.isArray(r.customCategories)
    ? r.customCategories
        .filter((c) => c && typeof c.id === "string" && typeof c.label === "string" && c.label.trim())
        .map((c) => ({ id: c.id.trim(), label: c.label.trim() }))
    : []

  const validCatIds = new Set<string>([
    "today",
    "my-health",
    "meds",
    "care-team",
    "visit-records",
    "tools",
    ...customCategories.map((c) => c.id),
  ])

  const seenPages = new Set<string>()
  const pages: PagePref[] = []
  if (Array.isArray(r.pages)) {
    for (const p of r.pages) {
      if (!p || typeof p.id !== "string" || !VALID_PAGE_IDS.has(p.id) || seenPages.has(p.id)) continue
      seenPages.add(p.id)
      const defPage = ALL_HEALTH_PAGE_DEFS.find((d) => d.id === p.id)!
      pages.push({
        id: p.id,
        hidden: p.id === "dashboard" ? false : Boolean(p.hidden),
        categoryId: validCatIds.has(p.categoryId) ? p.categoryId : defPage.defaultCategory,
      })
    }
  }
  for (const d of ALL_HEALTH_PAGE_DEFS) {
    if (!seenPages.has(d.id)) {
      pages.push({ id: d.id, hidden: false, categoryId: d.defaultCategory })
    }
  }
  // Safety: if everything somehow got hidden, restore defaults
  if (pages.every((p) => p.hidden)) {
    pages.forEach((p) => (p.hidden = false))
  }

  // Overview sections
  const seenOv = new Set<string>()
  const ovSections: OverviewSectionPref[] = []
  if (Array.isArray(r.overview?.sections)) {
    for (const s of r.overview!.sections) {
      if (!s || typeof s.id !== "string" || !VALID_OVERVIEW_SECTION_IDS.has(s.id) || seenOv.has(s.id)) continue
      seenOv.add(s.id)
      const st = s.defaultState === "expanded" || s.defaultState === "collapsed" ? s.defaultState : "remember"
      ovSections.push({ id: s.id, visible: s.visible !== false, defaultState: st })
    }
  }
  for (const d of DEFAULT_OVERVIEW_SECTIONS) {
    if (!seenOv.has(d.id)) ovSections.push({ id: d.id, visible: true, defaultState: "remember" })
  }

  // Visit Hub phases
  const sanitizePhase = (
    rawList: VisitSectionPref[] | undefined,
    defList: readonly { id: string; label: string }[]
  ): VisitSectionPref[] => {
    const validIds = new Set(defList.map((d) => d.id))
    const seen = new Set<string>()
    const out: VisitSectionPref[] = []
    if (Array.isArray(rawList)) {
      for (const item of rawList) {
        if (!item || typeof item.id !== "string" || !validIds.has(item.id) || seen.has(item.id)) continue
        seen.add(item.id)
        out.push({ id: item.id, visible: item.visible !== false, defaultOpen: item.defaultOpen !== false })
      }
    }
    for (const d of defList) {
      if (!seen.has(d.id)) out.push({ id: d.id, visible: true, defaultOpen: true })
    }
    return out
  }

  const quickLinks = Array.isArray(r.quickLinks)
    ? Array.from(new Set(r.quickLinks.filter((id) => typeof id === "string" && VALID_PAGE_IDS.has(id))))
    : [...def.quickLinks]

  const lookupQuickLinks = Array.isArray(r.visitHub?.lookupQuickLinks)
    ? r.visitHub!.lookupQuickLinks.filter((id) => typeof id === "string" && VALID_PAGE_IDS.has(id))
    : def.visitHub.lookupQuickLinks

  const itemsPerSection = r.overview?.itemsPerSection === 3 || r.overview?.itemsPerSection === 10 ? r.overview.itemsPerSection : 5
  const recentCorrCount =
    r.visitHub?.recentCorrespondenceCount === 3 || r.visitHub?.recentCorrespondenceCount === 10
      ? r.visitHub.recentCorrespondenceCount
      : 5

  return {
    version: HEALTH_HUB_SETTINGS_VERSION,
    pages,
    customCategories,
    overview: {
      sections: ovSections,
      itemsPerSection,
    },
    appearance: {
      density: r.appearance?.density === "compact" ? "compact" : "comfortable",
      textSize:
        r.appearance?.textSize === "small" || r.appearance?.textSize === "large"
          ? r.appearance.textSize
          : "default",
      showTooltips: r.appearance?.showTooltips !== false,
      desktopNavMode:
        r.appearance?.desktopNavMode === "slideout_only"
          ? "slideout_only"
          : r.appearance?.desktopNavMode === "flat_bar"
            ? "flat_bar"
            : "tabs_and_menu",
      phoneNavMode: r.appearance?.phoneNavMode === "chip_bar" ? "chip_bar" : "slideout",
      categoryTapBehavior: r.appearance?.categoryTapBehavior === "first" ? "first" : "last_used",
    },
    quickLinks,
    rememberCollapse: r.rememberCollapse !== false,
    archiving: {
      showArchivedEverywhere: Boolean(r.archiving?.showArchivedEverywhere),
      suggestArchiveApptsDays:
        r.archiving?.suggestArchiveApptsDays === 30 ||
        r.archiving?.suggestArchiveApptsDays === 60 ||
        r.archiving?.suggestArchiveApptsDays === 90
          ? r.archiving.suggestArchiveApptsDays
          : 0,
    },
    startup: {
      landingPage:
        typeof r.startup?.landingPage === "string" &&
        (r.startup.landingPage === "last" || VALID_PAGE_IDS.has(r.startup.landingPage))
          ? r.startup.landingPage
          : "dashboard",
      defaultVisitScreen: r.startup?.defaultVisitScreen === "classic" ? "classic" : "visit_mode",
      visitHubExitTarget:
        r.startup?.visitHubExitTarget === "dashboard" ||
        r.startup?.visitHubExitTarget === "last" ||
        r.startup?.visitHubExitTarget === "appointments" ||
        r.startup?.visitHubExitTarget === "slh_dashboard"
          ? r.startup.visitHubExitTarget
          : "previous",
      reopenLastPanelOnReturn: Boolean(r.startup?.reopenLastPanelOnReturn),
    },
    defaultsByPage: {
      meds: {
        defaultView: r.defaultsByPage?.meds?.defaultView === "timeline" ? "timeline" : "list",
        rememberCategoryFilter: r.defaultsByPage?.meds?.rememberCategoryFilter !== false,
      },
      appointments: {
        defaultTab:
          r.defaultsByPage?.appointments?.defaultTab === "upcoming" ||
          r.defaultsByPage?.appointments?.defaultTab === "past"
            ? r.defaultsByPage.appointments.defaultTab
            : "all",
        gcalExpanded: Boolean(r.defaultsByPage?.appointments?.gcalExpanded),
      },
      calendar: {
        defaultView:
          r.defaultsByPage?.calendar?.defaultView === "week" ||
          r.defaultsByPage?.calendar?.defaultView === "year" ||
          r.defaultsByPage?.calendar?.defaultView === "upcoming"
            ? r.defaultsByPage.calendar.defaultView
            : "month",
        showCorrespondence: r.defaultsByPage?.calendar?.showCorrespondence !== false,
        filtersOpen: Boolean(r.defaultsByPage?.calendar?.filtersOpen),
      },
      correspondence: {
        defaultSort:
          r.defaultsByPage?.correspondence?.defaultSort === "date_asc" ||
          r.defaultsByPage?.correspondence?.defaultSort === "followup" ||
          r.defaultsByPage?.correspondence?.defaultSort === "subject" ||
          r.defaultsByPage?.correspondence?.defaultSort === "starred"
            ? r.defaultsByPage.correspondence.defaultSort
            : "date_desc",
        groupAsThreads: Boolean(r.defaultsByPage?.correspondence?.groupAsThreads),
      },
    },
    accessibility: {
      reduceMotion: Boolean(r.accessibility?.reduceMotion),
      largerTapTargets: Boolean(r.accessibility?.largerTapTargets),
    },
    visitHub: {
      phases: {
        before: sanitizePhase(r.visitHub?.phases?.before, DEFAULT_VISIT_PHASE_SECTIONS.before),
        during: sanitizePhase(r.visitHub?.phases?.during, DEFAULT_VISIT_PHASE_SECTIONS.during),
        after: sanitizePhase(r.visitHub?.phases?.after, DEFAULT_VISIT_PHASE_SECTIONS.after),
      },
      autoSelectPhase: r.visitHub?.autoSelectPhase !== false,
      defaultPhase:
        r.visitHub?.defaultPhase === "during" || r.visitHub?.defaultPhase === "after"
          ? r.visitHub.defaultPhase
          : "before",
      autoSelectVisit: r.visitHub?.autoSelectVisit === "last_used" ? "last_used" : "next_upcoming",
      recentCorrespondenceCount: recentCorrCount,
      visibleVitals: Array.isArray(r.visitHub?.visibleVitals) ? r.visitHub!.visibleVitals.filter((x) => typeof x === "string") : [],
      visibleLabs: Array.isArray(r.visitHub?.visibleLabs) ? r.visitHub!.visibleLabs.filter((x) => typeof x === "string") : [],
      lookupQuickLinks,
      bringWithMe: {
        referrals: r.visitHub?.bringWithMe?.referrals !== false,
        letters: r.visitHub?.bringWithMe?.letters !== false,
        snapshot: r.visitHub?.bringWithMe?.snapshot !== false,
      },
      excludePreviewMeds: true, // Always locked ON
      columnsOnWide: r.visitHub?.columnsOnWide === 1 ? 1 : 2,
      density: r.visitHub?.density === "compact" ? "compact" : "comfortable",
      largeTextInOffice: Boolean(r.visitHub?.largeTextInOffice),
      keepScreenAwake: Boolean(r.visitHub?.keepScreenAwake),
    },
  }
}

// ==============================================================================
// IN-MEMORY STORE + LOCALSTORAGE + DEBOUNCED SYNC VIA EXISTING app_settings TABLE
// ==============================================================================

let currentSettings: HealthHubSettings = getDefaultHealthHubSettings()
let hasHydratedLocal = false
let loadedRemoteForUser: string | null = null
let debounceTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(s: HealthHubSettings) => void>()

export function loadLocalHealthHubSettings(): HealthHubSettings {
  if (typeof window === "undefined") return getDefaultHealthHubSettings()
  try {
    const raw = localStorage.getItem(HEALTH_HUB_SETTINGS_LS_KEY)
    if (!raw) return getDefaultHealthHubSettings()
    return sanitizeHealthHubSettings(JSON.parse(raw))
  } catch {
    return getDefaultHealthHubSettings()
  }
}

export function getHealthHubSettings(): HealthHubSettings {
  return currentSettings
}

function notifyListeners(next: HealthHubSettings) {
  currentSettings = next
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(HEALTH_HUB_SETTINGS_LS_KEY, JSON.stringify(next))
      localStorage.setItem("slh_default_visit_screen_v1", next.startup.defaultVisitScreen)
      localStorage.setItem("slh_show_helper_tooltips_v1", String(next.appearance.showTooltips))
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent("slh-health-settings-changed", { detail: next }))
  }
  listeners.forEach((fn) => fn(next))
}

export function subscribeHealthHubSettings(fn: (s: HealthHubSettings) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/**
 * Loads synced Health Hub settings ONCE per session from the existing `app_settings` table
 * (reusing `calendar_settings` JSONB — zero schema change, zero polling).
 */
export async function hydrateHealthHubSettings(userId?: string): Promise<HealthHubSettings> {
  if (!hasHydratedLocal) {
    hasHydratedLocal = true
    const local = loadLocalHealthHubSettings()
    notifyListeners(local)
  } else {
    // Already hydrated in memory — ensure all subscribers reflect the live in-memory settings
    listeners.forEach((fn) => fn(currentSettings))
  }
  if (!userId || loadedRemoteForUser === userId) return currentSettings
  loadedRemoteForUser = userId
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("calendar_settings")
      .eq("user_id", userId)
      .maybeSingle()
    if (!error && data?.calendar_settings && typeof data.calendar_settings === "object") {
      const remoteObj = (data.calendar_settings as any).healthHubSettings
      if (remoteObj && typeof remoteObj === "object") {
        const merged = sanitizeHealthHubSettings(remoteObj)
        notifyListeners(merged)
        return merged
      }
    }
  } catch {
    // Graceful local-only fallback
  }
  return currentSettings
}

/**
 * Updates settings immediately in memory & localStorage, and debounces ONE synced write (~1.5s)
 * to `app_settings.calendar_settings.healthHubSettings` preserving all existing calendar_settings keys.
 */
export function updateHealthHubSettings(
  updater: (prev: HealthHubSettings) => HealthHubSettings,
  userId?: string
): { previous: HealthHubSettings; next: HealthHubSettings } {
  const previous = currentSettings
  const next = sanitizeHealthHubSettings(updater(previous))
  notifyListeners(next)

  if (userId) {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(async () => {
      debounceTimer = null
      try {
        const { data } = await supabase
          .from("app_settings")
          .select("calendar_settings")
          .eq("user_id", userId)
          .maybeSingle()
        const existingCalSettings =
          data?.calendar_settings && typeof data.calendar_settings === "object"
            ? data.calendar_settings
            : {}
        await supabase.from("app_settings").upsert(
          {
            user_id: userId,
            calendar_settings: {
              ...existingCalSettings,
              healthHubSettings: next,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        )
      } catch {
        // Ignore if table unavailable
      }
    }, 1500)
  }

  return { previous, next }
}

export function resetAllCollapsedSectionsLocal(): void {
  if (typeof window === "undefined") return
  const keys = [
    "slh_appt_sections_v1",
    "slh_gcal_sections_v1",
    "slh_doctors_sections_v1",
    "slh_facilities_expanded_v1",
    "slh_visit_mode_sections_v1",
    "slh_corr_expand_all_v1",
    "slh_overview_sections_v1",
    "slh_cal_filters_panel_open_v1",
  ]
  for (const k of keys) {
    try {
      localStorage.removeItem(k)
    } catch {}
  }
}

export function useHealthHubSettings(userId?: string) {
  const [settings, setSettings] = useState<HealthHubSettings>(() =>
    hasHydratedLocal ? currentSettings : getDefaultHealthHubSettings()
  )

  useEffect(() => {
    const unsub = subscribeHealthHubSettings(setSettings)
    hydrateHealthHubSettings(userId)
    return unsub
  }, [userId])

  return {
    settings,
    update: (updater: (prev: HealthHubSettings) => HealthHubSettings) =>
      updateHealthHubSettings(updater, userId),
  }
}
