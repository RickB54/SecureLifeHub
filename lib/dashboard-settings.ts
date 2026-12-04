"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

export const NATIVE_TILE_IDS = [
  "passwords",
  "financial-cards",
  "type-subscriptions",
  "type-vehicles",
  "type-business",
  "type-clients",
  "type-digital-life",
  "type-diary",
  "type-goals",
  "type-habits",
  "type-tasks",
  "type-media",
  "type-travel",
  "type-secure-notes",
  "type-budget",
  "type-bills",
  "type-assets",
  "security-audit",
] as const

export const EXTERNAL_TILE_IDS = [
  "calendar",
  "type-health-records",
  "type-social-security",
  "secure-database",
  "type-app-dev-journal",
  "type-ag-tracker",
  "type-gdft",
  "type-sticky-notes",
] as const

export type NativeTileId = (typeof NATIVE_TILE_IDS)[number]
export type ExternalTileId = (typeof EXTERNAL_TILE_IDS)[number]
export type DashboardTileId = NativeTileId | ExternalTileId
export const ALL_DASHBOARD_TILE_IDS: readonly DashboardTileId[] = [
  ...NATIVE_TILE_IDS,
  ...EXTERNAL_TILE_IDS,
]
export const FAVORITES_LS_KEY = "hub_pinned_shortcuts"

export const SENSITIVE_TILE_IDS = [
  "passwords",
  "financial-cards",
  "type-social-security",
  "type-health-records",
] as const

export const DASHBOARD_TILE_LABELS: Record<DashboardTileId, string> = {
  passwords: "Vault",
  "financial-cards": "Financial Cards",
  "type-subscriptions": "Subscriptions",
  "type-vehicles": "Vehicles",
  "type-business": "Business",
  "type-clients": "Clients",
  "type-digital-life": "Social",
  "type-diary": "Diary",
  "type-goals": "Goals",
  "type-habits": "Habit Stack",
  "type-tasks": "Task Architect",
  "type-media": "Media",
  "type-travel": "Travel",
  "type-sticky-notes": "Sticky Notes",
  "type-secure-notes": "Secure Notes",
  "type-budget": "Budget Manager",
  "type-bills": "Smart Bills",
  "type-assets": "Asset Ledger",
  "security-audit": "Security Audit",
  calendar: "Calendar",
  "type-health-records": "Health",
  "type-social-security": "Social Security",
  "secure-database": "Database",
  "type-app-dev-journal": "App Dev Journal",
  "type-ag-tracker": "AG Account Tracker",
  "type-gdft": "Gym Day Fit Tracker",
}

export interface DashboardSettings {
  version: number
  nativeOrder: NativeTileId[]
  externalOrder: ExternalTileId[]
  hiddenTiles: string[]
  compactTiles: boolean
  defaultNativeOpen: boolean
  defaultExternalOpen: boolean
  rememberCollapse: boolean
  showAmounts: boolean
  sensitiveDetails: Record<string, boolean>
  favoritesStyle: "auto" | "names" | "icons"
  favorites?: string[]
  includeSensitiveInRecents: boolean
}

const LS_KEY = "slh_dashboard_settings_v1"
export const DASH_SECTIONS_LS_KEY = "slh_dash_sections_v1"
export const DASH_HIDE_ALL_LS_KEY = "slh_dash_hide_all_v1"

export function getDefaultDashboardSettings(): DashboardSettings {
  return {
    version: 1,
    nativeOrder: [...NATIVE_TILE_IDS],
    externalOrder: [...EXTERNAL_TILE_IDS],
    hiddenTiles: [],
    compactTiles: false,
    defaultNativeOpen: true,
    defaultExternalOpen: true,
    rememberCollapse: true,
    showAmounts: false,
    sensitiveDetails: {
      passwords: false,
      "financial-cards": false,
      "type-social-security": false,
      "type-health-records": false,
    },
    favoritesStyle: "auto",
    includeSensitiveInRecents: false,
  }
}

export function sanitizeDashboardSettings(raw: unknown): DashboardSettings {
  const def = getDefaultDashboardSettings()
  if (!raw || typeof raw !== "object") return def
  const r = raw as Partial<DashboardSettings>

  const dedupeOrder = <T extends string>(input: unknown, valid: readonly T[]): T[] => {
    const validSet = new Set<string>(valid)
    const seen = new Set<string>()
    const out: T[] = []
    if (Array.isArray(input)) {
      for (const id of input) {
        if (typeof id === "string" && validSet.has(id) && !seen.has(id)) {
          seen.add(id)
          out.push(id as T)
        }
      }
    }
    for (const id of valid) {
      if (!seen.has(id)) out.push(id)
    }
    return out
  }

  const allValid = new Set<string>([...NATIVE_TILE_IDS, ...EXTERNAL_TILE_IDS])
  const hiddenTiles = Array.isArray(r.hiddenTiles)
    ? r.hiddenTiles.filter((id) => typeof id === "string" && allValid.has(id))
    : []

  const sens: Record<string, boolean> = { ...def.sensitiveDetails }
  if (r.sensitiveDetails && typeof r.sensitiveDetails === "object") {
    for (const k of SENSITIVE_TILE_IDS) {
      sens[k] = Boolean((r.sensitiveDetails as any)[k])
    }
  }

  const favorites = Array.isArray(r.favorites)
    ? Array.from(new Set(r.favorites.filter((id): id is string => typeof id === "string" && allValid.has(id))))
    : undefined

  return {
    version: 1,
    nativeOrder: dedupeOrder(r.nativeOrder, NATIVE_TILE_IDS),
    externalOrder: dedupeOrder(r.externalOrder, EXTERNAL_TILE_IDS),
    hiddenTiles,
    compactTiles: Boolean(r.compactTiles),
    defaultNativeOpen: r.defaultNativeOpen !== false,
    defaultExternalOpen: r.defaultExternalOpen !== false,
    rememberCollapse: r.rememberCollapse !== false,
    showAmounts: Boolean(r.showAmounts),
    sensitiveDetails: sens,
    favoritesStyle:
      r.favoritesStyle === "names" || r.favoritesStyle === "icons" ? r.favoritesStyle : "auto",
    ...(favorites !== undefined ? { favorites } : {}),
    includeSensitiveInRecents: Boolean(r.includeSensitiveInRecents),
  }
}

let cached: DashboardSettings | null = null
let loadedUser: string | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(s: DashboardSettings) => void>()

function emit(s: DashboardSettings) {
  cached = s
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(s))
      if (Array.isArray(s.favorites)) {
        localStorage.setItem(FAVORITES_LS_KEY, JSON.stringify(s.favorites))
      }
    } catch {}
  }
  listeners.forEach((fn) => fn(s))
}

export function getDashboardSettingsSync(): DashboardSettings {
  if (cached) return cached
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(LS_KEY)
      const base = raw ? sanitizeDashboardSettings(JSON.parse(raw)) : getDefaultDashboardSettings()
      if (base.favorites === undefined) {
        const rawFav = localStorage.getItem(FAVORITES_LS_KEY)
        if (rawFav) {
          const parsedFav = JSON.parse(rawFav)
          if (Array.isArray(parsedFav)) {
            base.favorites = sanitizeDashboardSettings({ ...base, favorites: parsedFav }).favorites || []
          }
        }
      }
      cached = base
      return cached
    } catch {}
  }
  cached = getDefaultDashboardSettings()
  return cached
}

async function loadOnce(userId?: string | null) {
  if (!userId || loadedUser === userId) return
  loadedUser = userId
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("settings_json")
      .eq("user_id", userId)
      .maybeSingle()
    if (!error && data?.settings_json?.dashboardSettings) {
      emit(sanitizeDashboardSettings(data.settings_json.dashboardSettings))
    }
  } catch {}
}

export function updateDashboardSettings(
  updater: (prev: DashboardSettings) => DashboardSettings,
  userId?: string | null
) {
  const next = sanitizeDashboardSettings(updater(getDashboardSettingsSync()))
  emit(next)
  if (!userId) return next
  if (timer) clearTimeout(timer)
  timer = setTimeout(async () => {
    try {
      const { data } = await supabase
        .from("app_settings")
        .select("settings_json")
        .eq("user_id", userId)
        .maybeSingle()
      const existing = data?.settings_json && typeof data.settings_json === "object" ? data.settings_json : {}
      await supabase.from("app_settings").upsert(
        {
          user_id: userId,
          settings_json: { ...existing, dashboardSettings: next },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
    } catch {}
  }, 1500)
  return next
}

export function useDashboardSettings(userId?: string | null) {
  const [settings, setSettings] = useState<DashboardSettings>(() => getDefaultDashboardSettings())
  useEffect(() => {
    const fn = (s: DashboardSettings) => setSettings(s)
    listeners.add(fn)
    setSettings(getDashboardSettingsSync())
    loadOnce(userId)
    return () => {
      listeners.delete(fn)
    }
  }, [userId])

  return {
    settings,
    updateSettings: (updater: (prev: DashboardSettings) => DashboardSettings) =>
      updateDashboardSettings(updater, userId),
  }
}
