"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { SS_CATEGORY_DEFS, SS_ROUTE_MAP, VALID_SS_PAGE_IDS } from "./social-security-routes"
import type { SSPageId } from "./social-security-types"

export const SS_SETTINGS_VERSION = 1
export const SS_SETTINGS_LS_KEY = "slh_ss_settings_v1"
export const SS_LAST_PAGE_LS_KEY = "slh_ss_last_page_v1"
export const SS_COLLAPSE_LS_KEY = "slh_ss_collapse_v1"
export const SS_ENTRY_URL_KEY = "slh_ss_entry_url_v1"

export const DEFAULT_SS_DASHBOARD_SECTIONS = [
  { id: "deadlines", label: "Next Deadlines" },
  { id: "needsAttention", label: "Needs Attention" },
  { id: "latestChange", label: "Latest Benefit Change" },
  { id: "colaThisYear", label: "COLA This Year" },
  { id: "medicareDecision", label: "Medicare Decision" },
  { id: "formsInProgress", label: "Forms in Progress" },
  { id: "awaitingReply", label: "Awaiting Reply & Open Follow-Ups" },
  { id: "quickActions", label: "Quick Actions & What Happened?" },
] as const

export const VALID_SS_DASHBOARD_SECTION_IDS = new Set<string>(
  DEFAULT_SS_DASHBOARD_SECTIONS.map((s) => s.id)
)

export interface SSPagePref {
  id: SSPageId
  hidden: boolean
  categoryId: string
}

export interface SSDashboardSectionPref {
  id: string
  visible: boolean
  defaultState: "expanded" | "collapsed" | "remember"
}

export interface SocialSecuritySettings {
  version: number
  pages: SSPagePref[]
  customCategories: Array<{ id: string; label: string }>
  dashboard: {
    sections: SSDashboardSectionPref[]
  }
  appearance: {
    density: "comfortable" | "compact"
    textSize: "small" | "default" | "large"
    showTooltips: boolean
    desktopNavMode: "tabs_and_menu" | "menu_only"
    phoneNavMode: "slideout" | "chip_bar"
    categoryTapBehavior: "last_used" | "first"
  }
  startup: {
    landingPage: string // "dashboard" | "last" | SSPageId
    exitTarget: "previous" | "slh_dashboard"
  }
  reminders: {
    leadDays: 14 | 7 | 3
    awaitingReplyDays: number
    appealLeadDays: number
  }
  features: {
    showDepositLog: boolean
    showColaTracker: boolean
    showWifeCoverage: boolean
  }
  rememberCollapse: boolean
}

export function getDefaultSocialSecuritySettings(): SocialSecuritySettings {
  return {
    version: SS_SETTINGS_VERSION,
    pages: SS_ROUTE_MAP.map((p) => ({
      id: p.id,
      hidden: false,
      categoryId: p.categoryId,
    })),
    customCategories: [],
    dashboard: {
      sections: DEFAULT_SS_DASHBOARD_SECTIONS.map((s) => ({
        id: s.id,
        visible: true,
        defaultState: "expanded",
      })),
    },
    appearance: {
      density: "comfortable",
      textSize: "default",
      showTooltips: true,
      desktopNavMode: "tabs_and_menu",
      phoneNavMode: "slideout",
      categoryTapBehavior: "last_used",
    },
    startup: {
      landingPage: "dashboard",
      exitTarget: "previous",
    },
    reminders: {
      leadDays: 7,
      awaitingReplyDays: 7,
      appealLeadDays: 14,
    },
    features: {
      showDepositLog: true,
      showColaTracker: true,
      showWifeCoverage: true,
    },
    rememberCollapse: true,
  }
}

export function sanitizeSocialSecuritySettings(raw: unknown): SocialSecuritySettings {
  const def = getDefaultSocialSecuritySettings()
  if (!raw || typeof raw !== "object") return def
  const r = raw as Partial<SocialSecuritySettings>

  const customCategories = Array.isArray(r.customCategories)
    ? r.customCategories
        .filter((c) => c && typeof c.id === "string" && typeof c.label === "string" && c.label.trim())
        .map((c) => ({ id: c.id.trim(), label: c.label.trim() }))
    : []

  const validCatIds = new Set<string>([
    ...SS_CATEGORY_DEFS.map((c) => c.id),
    ...customCategories.map((c) => c.id),
  ])

  const seenPages = new Set<string>()
  const pages: SSPagePref[] = []
  if (Array.isArray(r.pages)) {
    for (const p of r.pages) {
      if (!p || typeof p.id !== "string" || !VALID_SS_PAGE_IDS.has(p.id) || seenPages.has(p.id)) continue
      seenPages.add(p.id)
      const defRoute = SS_ROUTE_MAP.find((d) => d.id === p.id)!
      pages.push({
        id: p.id as SSPageId,
        hidden: defRoute.lockedVisible ? false : Boolean(p.hidden),
        categoryId: validCatIds.has(p.categoryId) ? p.categoryId : defRoute.categoryId,
      })
    }
  }
  for (const d of SS_ROUTE_MAP) {
    if (!seenPages.has(d.id)) {
      pages.push({ id: d.id, hidden: false, categoryId: d.categoryId })
    }
  }

  // Guard: if every page were somehow hidden, restore defaults
  if (pages.every((p) => p.hidden)) {
    pages.forEach((p) => {
      p.hidden = false
    })
  }

  const seenDash = new Set<string>()
  const dashSections: SSDashboardSectionPref[] = []
  if (Array.isArray(r.dashboard?.sections)) {
    for (const s of r.dashboard!.sections) {
      if (!s || typeof s.id !== "string" || !VALID_SS_DASHBOARD_SECTION_IDS.has(s.id) || seenDash.has(s.id)) continue
      seenDash.add(s.id)
      dashSections.push({
        id: s.id,
        visible: s.visible !== false,
        defaultState:
          s.defaultState === "collapsed" || s.defaultState === "remember" ? s.defaultState : "expanded",
      })
    }
  }
  for (const d of DEFAULT_SS_DASHBOARD_SECTIONS) {
    if (!seenDash.has(d.id)) {
      dashSections.push({ id: d.id, visible: true, defaultState: "expanded" })
    }
  }

  const leadDays = r.reminders?.leadDays === 14 || r.reminders?.leadDays === 3 ? r.reminders.leadDays : 7
  const awaitingReplyDays =
    typeof r.reminders?.awaitingReplyDays === "number" && r.reminders.awaitingReplyDays >= 1 && r.reminders.awaitingReplyDays <= 90
      ? Math.round(r.reminders.awaitingReplyDays)
      : 7
  const appealLeadDays =
    typeof r.reminders?.appealLeadDays === "number" && r.reminders.appealLeadDays >= 1 && r.reminders.appealLeadDays <= 60
      ? Math.round(r.reminders.appealLeadDays)
      : 14

  return {
    version: SS_SETTINGS_VERSION,
    pages,
    customCategories,
    dashboard: { sections: dashSections },
    appearance: {
      density: r.appearance?.density === "compact" ? "compact" : "comfortable",
      textSize:
        r.appearance?.textSize === "small" || r.appearance?.textSize === "large"
          ? r.appearance.textSize
          : "default",
      showTooltips: r.appearance?.showTooltips !== false,
      desktopNavMode: r.appearance?.desktopNavMode === "menu_only" ? "menu_only" : "tabs_and_menu",
      phoneNavMode: r.appearance?.phoneNavMode === "chip_bar" ? "chip_bar" : "slideout",
      categoryTapBehavior: r.appearance?.categoryTapBehavior === "first" ? "first" : "last_used",
    },
    startup: {
      landingPage:
        typeof r.startup?.landingPage === "string" &&
        (r.startup.landingPage === "last" || VALID_SS_PAGE_IDS.has(r.startup.landingPage))
          ? r.startup.landingPage
          : "dashboard",
      exitTarget: r.startup?.exitTarget === "slh_dashboard" ? "slh_dashboard" : "previous",
    },
    reminders: {
      leadDays,
      awaitingReplyDays,
      appealLeadDays,
    },
    features: {
      showDepositLog: r.features?.showDepositLog !== false,
      showColaTracker: r.features?.showColaTracker !== false,
      showWifeCoverage: r.features?.showWifeCoverage !== false,
    },
    rememberCollapse: r.rememberCollapse !== false,
  }
}

// Module-level store (same pattern as Health Hub Settings — zero extra queries, debounced sync on change only)
let cachedSettings: SocialSecuritySettings | null = null
let loadedForUserId: string | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(s: SocialSecuritySettings) => void>()

function emit(s: SocialSecuritySettings) {
  cachedSettings = s
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SS_SETTINGS_LS_KEY, JSON.stringify(s))
    } catch {}
  }
  listeners.forEach((fn) => fn(s))
}

export function getSocialSecuritySettingsSync(): SocialSecuritySettings {
  if (cachedSettings) return cachedSettings
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(SS_SETTINGS_LS_KEY)
      if (raw) {
        cachedSettings = sanitizeSocialSecuritySettings(JSON.parse(raw))
        return cachedSettings
      }
    } catch {}
  }
  cachedSettings = getDefaultSocialSecuritySettings()
  return cachedSettings
}

async function loadFromAppSettingsOnce(userId?: string | null) {
  if (!userId || loadedForUserId === userId) return
  loadedForUserId = userId
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("settings_json")
      .eq("user_id", userId)
      .maybeSingle()
    if (!error && data?.settings_json?.socialSecuritySettings) {
      emit(sanitizeSocialSecuritySettings(data.settings_json.socialSecuritySettings))
    }
  } catch {
    // Keep local settings silently
  }
}

export function updateSocialSecuritySettings(
  updater: (prev: SocialSecuritySettings) => SocialSecuritySettings,
  userId?: string | null
): SocialSecuritySettings {
  const next = sanitizeSocialSecuritySettings(updater(getSocialSecuritySettingsSync()))
  emit(next)

  if (userId) {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from("app_settings")
          .select("settings_json")
          .eq("user_id", userId)
          .maybeSingle()
        const mergedJson = {
          ...(data?.settings_json && typeof data.settings_json === "object" ? data.settings_json : {}),
          socialSecuritySettings: next,
        }
        await supabase.from("app_settings").upsert(
          {
            user_id: userId,
            settings_json: mergedJson,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        )
      } catch {
        // Local cache still holds the latest settings
      }
    }, 1500)
  }

  return next
}

export function useSocialSecuritySettings(userId?: string | null) {
  const [settings, setSettings] = useState<SocialSecuritySettings>(() => getSocialSecuritySettingsSync())

  useEffect(() => {
    const fn = (s: SocialSecuritySettings) => setSettings(s)
    listeners.add(fn)
    setSettings(getSocialSecuritySettingsSync())
    loadFromAppSettingsOnce(userId)
    return () => {
      listeners.delete(fn)
    }
  }, [userId])

  return {
    settings,
    updateSettings: (updater: (prev: SocialSecuritySettings) => SocialSecuritySettings) =>
      updateSocialSecuritySettings(updater, userId),
  }
}

/** Per-device collapse state helper (localStorage only, zero Supabase writes) */
export function readSSCollapseState(pageKey: string, defaults: Record<string, boolean>): Record<string, boolean> {
  if (typeof window === "undefined") return defaults
  try {
    const raw = localStorage.getItem(`${SS_COLLAPSE_LS_KEY}_${pageKey}`)
    if (!raw) return defaults
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === "object") return { ...defaults, ...parsed }
  } catch {}
  return defaults
}

export function writeSSCollapseState(pageKey: string, state: Record<string, boolean>) {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(`${SS_COLLAPSE_LS_KEY}_${pageKey}`, JSON.stringify(state))
  } catch {}
}

/** PIN Lock helpers reusing SLH's existing hub_security_settings + PinAuthScreen mechanism */
export function getSSPinLockEnabled(): boolean {
  if (typeof window === "undefined") return false
  try {
    const raw = localStorage.getItem("hub_security_settings")
    if (!raw) return false
    const parsed = JSON.parse(raw)
    return Boolean(parsed?.["type-social-security"]?.isLocked)
  } catch {
    return false
  }
}

export function setSSPinLockEnabled(enabled: boolean, pin = "1234") {
  if (typeof window === "undefined") return
  try {
    const raw = localStorage.getItem("hub_security_settings")
    const parsed = raw ? JSON.parse(raw) : {}
    parsed["type-social-security"] = {
      ...(parsed["type-social-security"] || {}),
      isLocked: enabled,
      pin: parsed["type-social-security"]?.pin || pin,
    }
    localStorage.setItem("hub_security_settings", JSON.stringify(parsed))
    if (enabled) {
      // Keep current session unlocked until user exits
      sessionStorage.setItem("slh_unlocked_type-social-security", "true")
    }
  } catch {}
}
