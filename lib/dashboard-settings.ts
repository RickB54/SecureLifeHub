"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { migrateFavoritesList, normalizeFavoriteId } from "./favoritable-pages"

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
  "type-media",
  "type-travel",
  "type-secure-notes",
  "type-budget",
  "type-bills",
  "type-assets",
  "security-audit",
  "contacts",
  "todo",
  "home-automation",
  "memories",
  "paintings",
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

/**
 * Visible Dashboard tile groupings: Core Apps (top) & Quick Tools (bottom).
 * Merged apps live inside their parent tile's "Menu" dropdown rather than as separate tiles.
 */
export const CORE_TILE_IDS = [
  "passwords",
  "type-budget",
  "type-health-records",
  "calendar",
  "type-social-security",
  "type-business",
  "type-goals",
  "secure-database",
  "type-gdft",
  "type-app-dev-journal",
  "type-ag-tracker",
  "type-sticky-notes",
] as const

export const QUICK_TOOL_TILE_IDS = [
  "financial-cards",
  "type-subscriptions",
  "type-digital-life",
  "type-diary",
  "type-media",
  "type-travel",
  "type-vehicles",
  "contacts",
  "todo",
  "home-automation",
  "memories",
  "paintings",
] as const

export type CoreTileId = (typeof CORE_TILE_IDS)[number]
export type QuickToolTileId = (typeof QUICK_TOOL_TILE_IDS)[number]
export type VisibleDashboardTileId = CoreTileId | QuickToolTileId

export const VISIBLE_DASHBOARD_TILE_IDS: readonly VisibleDashboardTileId[] = [
  ...CORE_TILE_IDS,
  ...QUICK_TOOL_TILE_IDS,
]

/**
 * Apps merged into a parent tile's Menu dropdown.
 * Each merged app keeps its own route, page ID, and App Access Control permission ID.
 */
export const MERGED_APP_PARENT_MAP: Partial<Record<DashboardTileId, VisibleDashboardTileId>> = {
  "type-clients": "type-business",
  "type-habits": "type-goals",
  "type-secure-notes": "type-sticky-notes",
  "security-audit": "passwords",
  "type-bills": "type-budget",
  "type-assets": "type-budget",
}

export const MERGED_CHILDREN_BY_PARENT: Partial<Record<VisibleDashboardTileId, DashboardTileId[]>> = {
  "type-business": ["type-clients"],
  "type-goals": ["type-habits"],
  "type-sticky-notes": ["type-secure-notes"],
  passwords: ["security-audit"],
  "type-budget": ["type-bills", "type-assets"],
}

export function isMergedDashboardApp(id: string): boolean {
  return Boolean(MERGED_APP_PARENT_MAP[id as DashboardTileId])
}

export function getMergedAppParent(id: string): VisibleDashboardTileId | null {
  return MERGED_APP_PARENT_MAP[id as DashboardTileId] ?? null
}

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
  "type-vehicles": "Auto",
  "type-business": "Business",
  "type-clients": "Clients",
  "type-digital-life": "Social",
  "type-diary": "Diary",
  "type-goals": "Goals",
  "type-habits": "Habit Stack",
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
  "type-social-security": "Social Security & Medicare",
  "secure-database": "Database",
  "type-app-dev-journal": "App Dev Journal",
  "type-ag-tracker": "AG Account Tracker",
  "type-gdft": "Gym Day Fit Tracker",
  contacts: "Contacts",
  todo: "ToDo",
  "home-automation": "Home Automation",
  memories: "Memories",
  paintings: "Paintings",
}

export interface DashboardAppConfigItem {
  id: VisibleDashboardTileId
  label: string
  group: "Core Apps" | "Quick Tools"
  mergedChildren: DashboardTileId[]
  mergedChildrenLabels: string[]
}

function buildDashboardAppConfigItem(
  id: VisibleDashboardTileId,
  group: "Core Apps" | "Quick Tools"
): DashboardAppConfigItem {
  const mergedChildren = [...(MERGED_CHILDREN_BY_PARENT[id] || [])]
  return {
    id,
    label: DASHBOARD_TILE_LABELS[id] || id,
    group,
    mergedChildren,
    mergedChildrenLabels: mergedChildren.map((cid) => DASHBOARD_TILE_LABELS[cid] || cid),
  }
}

/**
 * Single source of truth for the exact visible Dashboard app list:
 * 12 Core Apps + 8 Quick Tools (20 apps total), with merged sub-apps attached to their parents.
 */
export const DASHBOARD_CORE_APPS: DashboardAppConfigItem[] = CORE_TILE_IDS.map((id) =>
  buildDashboardAppConfigItem(id, "Core Apps")
)

export const DASHBOARD_QUICK_TOOLS: DashboardAppConfigItem[] = QUICK_TOOL_TILE_IDS.map((id) =>
  buildDashboardAppConfigItem(id, "Quick Tools")
)

export const DASHBOARD_APP_CONFIG: DashboardAppConfigItem[] = [
  ...DASHBOARD_CORE_APPS,
  ...DASHBOARD_QUICK_TOOLS,
]

/**
 * Maps legacy / merged child app IDs (and old backup keys) onto the canonical 20 Dashboard parent apps.
 */
export const LEGACY_TO_DASHBOARD_PARENT_ID: Record<string, VisibleDashboardTileId> = {
  ...MERGED_APP_PARENT_MAP,
  "type-payment-cards": "financial-cards",
  subscriptions: "type-subscriptions",
  vehicles: "type-vehicles",
  "type-vehicle-docs": "type-vehicles",
  "type-maintenance": "type-vehicles",
  clients: "type-business",
  habits: "type-goals",
  bills: "type-budget",
  assets: "type-budget",
  "type-tasks": "todo",
  tasks: "todo",
  "type-social": "type-digital-life",
  "type-social-audit": "type-digital-life",
  "secure-notes": "type-sticky-notes",
  "all-items": "passwords",
  "type-logins": "passwords",
}

export function resolveDashboardParentId(appId: string): VisibleDashboardTileId | string {
  return LEGACY_TO_DASHBOARD_PARENT_ID[appId] || appId
}

export interface DashboardSettings {
  version: number
  /** Ordered list of visible tiles shown in the Core Apps section (top). */
  coreOrder: VisibleDashboardTileId[]
  /** Ordered list of visible tiles shown in the Quick Tools section (bottom). */
  quickOrder: VisibleDashboardTileId[]
  /** Legacy fields kept for backward compatibility. */
  nativeOrder: NativeTileId[]
  externalOrder: ExternalTileId[]
  hiddenTiles: string[]
  compactTiles: boolean
  defaultCoreOpen: boolean
  defaultQuickOpen: boolean
  /** Legacy collapse flags kept in sync with defaultCoreOpen / defaultQuickOpen. */
  defaultNativeOpen: boolean
  defaultExternalOpen: boolean
  rememberCollapse: boolean
  showAmounts: boolean
  sensitiveDetails: Record<string, boolean>
  favoritesStyle: "auto" | "names" | "icons"
  favorites?: string[]
  includeSensitiveInRecents: boolean
  /** Per-tile expanded state (default collapsed: false/absent). Saved in dashboard settings. */
  expandedTiles?: Record<string, boolean>
}

const LS_KEY = "slh_dashboard_settings_v1"
export const DASH_SECTIONS_LS_KEY = "slh_dash_sections_v1"
export const DASH_HIDE_ALL_LS_KEY = "slh_dash_hide_all_v1"

export function getDefaultDashboardSettings(): DashboardSettings {
  return {
    version: 2,
    coreOrder: [...CORE_TILE_IDS],
    quickOrder: [...QUICK_TOOL_TILE_IDS],
    nativeOrder: [...NATIVE_TILE_IDS],
    externalOrder: [...EXTERNAL_TILE_IDS],
    hiddenTiles: [],
    compactTiles: false,
    defaultCoreOpen: true,
    defaultQuickOpen: true,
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
    expandedTiles: {},
  }
}

function isSameArray(a: readonly string[] | undefined, b: readonly string[]): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false
  for (let i = 0; i < b.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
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
  const visibleValid = new Set<string>(VISIBLE_DASHBOARD_TILE_IDS)

  const nativeOrder = dedupeOrder(r.nativeOrder, NATIVE_TILE_IDS)
  const externalOrder = dedupeOrder(r.externalOrder, EXTERNAL_TILE_IDS)

  // Build coreOrder & quickOrder cleanly:
  // - If user already has v2 coreOrder/quickOrder saved, preserve their exact placement & order.
  // - Otherwise migrate from v1 nativeOrder/externalOrder, keeping custom order if they reordered.
  let coreOrder: VisibleDashboardTileId[] = []
  let quickOrder: VisibleDashboardTileId[] = []

  const hasV2Orders =
    (Array.isArray(r.coreOrder) && r.coreOrder.length > 0) ||
    (Array.isArray(r.quickOrder) && r.quickOrder.length > 0)

  if (hasV2Orders) {
    const seen = new Set<string>()
    if (Array.isArray(r.coreOrder)) {
      for (const id of r.coreOrder) {
        if (typeof id === "string" && visibleValid.has(id) && !seen.has(id)) {
          seen.add(id)
          coreOrder.push(id as VisibleDashboardTileId)
        }
      }
    }
    if (Array.isArray(r.quickOrder)) {
      for (const id of r.quickOrder) {
        if (typeof id === "string" && visibleValid.has(id) && !seen.has(id)) {
          seen.add(id)
          quickOrder.push(id as VisibleDashboardTileId)
        }
      }
    }
    // Append any newly added visible tiles to their default section
    for (const id of CORE_TILE_IDS) {
      if (!seen.has(id)) {
        seen.add(id)
        coreOrder.push(id)
      }
    }
    for (const id of QUICK_TOOL_TILE_IDS) {
      if (!seen.has(id)) {
        seen.add(id)
        quickOrder.push(id)
      }
    }
  } else {
    const hadCustomV1 =
      (Array.isArray(r.nativeOrder) && !isSameArray(r.nativeOrder, NATIVE_TILE_IDS)) ||
      (Array.isArray(r.externalOrder) && !isSameArray(r.externalOrder, EXTERNAL_TILE_IDS))

    if (hadCustomV1) {
      const rank = new Map<string, number>()
      const combined = [...externalOrder, ...nativeOrder]
      combined.forEach((id, idx) => rank.set(id, idx))
      coreOrder = [...CORE_TILE_IDS].sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999))
      quickOrder = [...QUICK_TOOL_TILE_IDS].sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999))
    } else {
      coreOrder = [...CORE_TILE_IDS]
      quickOrder = [...QUICK_TOOL_TILE_IDS]
    }
  }

  const hiddenTiles = Array.isArray(r.hiddenTiles)
    ? r.hiddenTiles.filter((id) => typeof id === "string" && allValid.has(id))
    : []

  const sens: Record<string, boolean> = { ...def.sensitiveDetails }
  if (r.sensitiveDetails && typeof r.sensitiveDetails === "object") {
    for (const k of SENSITIVE_TILE_IDS) {
      sens[k] = Boolean((r.sensitiveDetails as any)[k])
    }
  }

  // Allow ANY registered app or sub-page ID (plus unknown IDs so removed/renamed pages render as "Unavailable" with Remove)
  const favorites = Array.isArray(r.favorites)
    ? migrateFavoritesList(r.favorites, null)
    : undefined

  const defaultCoreOpen =
    r.defaultCoreOpen !== undefined ? Boolean(r.defaultCoreOpen) : r.defaultNativeOpen !== false
  const defaultQuickOpen =
    r.defaultQuickOpen !== undefined ? Boolean(r.defaultQuickOpen) : r.defaultExternalOpen !== false

  const expandedTiles: Record<string, boolean> = {}
  if (r.expandedTiles && typeof r.expandedTiles === "object") {
    for (const [k, v] of Object.entries(r.expandedTiles)) {
      if (typeof k === "string" && typeof v === "boolean") {
        expandedTiles[k] = v
      }
    }
  }

  return {
    version: 2,
    coreOrder,
    quickOrder,
    nativeOrder,
    externalOrder,
    hiddenTiles,
    compactTiles: Boolean(r.compactTiles),
    defaultCoreOpen,
    defaultQuickOpen,
    defaultNativeOpen: defaultCoreOpen,
    defaultExternalOpen: defaultQuickOpen,
    rememberCollapse: r.rememberCollapse !== false,
    showAmounts: Boolean(r.showAmounts),
    sensitiveDetails: sens,
    favoritesStyle:
      r.favoritesStyle === "names" || r.favoritesStyle === "icons" ? r.favoritesStyle : "auto",
    ...(favorites !== undefined ? { favorites } : {}),
    includeSensitiveInRecents: Boolean(r.includeSensitiveInRecents),
    expandedTiles,
  }
}

let cached: DashboardSettings | null = null
let loadedUser: string | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(s: DashboardSettings) => void>()

function scopedKey(base: string, userId?: string | null): string {
  return userId ? `u:${userId}:${base}` : base
}

function emit(s: DashboardSettings, userId?: string | null) {
  cached = s
  if (typeof window !== "undefined") {
    try {
      const key = scopedKey(LS_KEY, userId || loadedUser)
      localStorage.setItem(key, JSON.stringify(s))
      if (Array.isArray(s.favorites)) {
        localStorage.setItem(scopedKey(FAVORITES_LS_KEY, userId || loadedUser), JSON.stringify(s.favorites))
      }
    } catch {}
  }
  listeners.forEach((fn) => fn(s))
}

export function getDashboardSettingsSync(userId?: string | null): DashboardSettings {
  if (cached && (!userId || loadedUser === userId)) return cached
  if (typeof window !== "undefined") {
    try {
      const uid = userId || loadedUser
      const raw =
        (uid ? localStorage.getItem(scopedKey(LS_KEY, uid)) : null) ||
        (!uid ? localStorage.getItem(LS_KEY) : null)
      const base = raw ? sanitizeDashboardSettings(JSON.parse(raw)) : getDefaultDashboardSettings()
      if (base.favorites === undefined) {
        const rawFav =
          (uid ? localStorage.getItem(scopedKey(FAVORITES_LS_KEY, uid)) : null) ||
          (!uid ? localStorage.getItem(FAVORITES_LS_KEY) : null)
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
  cached = null
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("settings_json")
      .eq("user_id", userId)
      .maybeSingle()
    if (!error && data?.settings_json?.dashboardSettings) {
      emit(sanitizeDashboardSettings(data.settings_json.dashboardSettings), userId)
    } else {
      emit(getDashboardSettingsSync(userId), userId)
    }
  } catch {}
}

export function updateDashboardSettings(
  updater: (prev: DashboardSettings) => DashboardSettings,
  userId?: string | null
) {
  const next = sanitizeDashboardSettings(updater(getDashboardSettingsSync(userId)))
  emit(next, userId)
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
    setSettings(getDashboardSettingsSync(userId))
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

/**
 * Single source of truth for Favorites across Dashboard Favorites Bar, Sidebar Quick Access,
 * Page Headers, Dashboard tile Menu dropdowns, Search pages, and Dashboard Settings.
 * Uses existing dashboard-settings storage & sync with zero extra Supabase queries.
 */
export function useUnifiedFavorites(userId?: string | null) {
  const { settings, updateSettings } = useDashboardSettings(userId)
  const favorites = Array.isArray(settings.favorites) ? settings.favorites : []

  const isFavorite = (id: string | null | undefined): boolean => {
    if (!id) return false
    const norm = normalizeFavoriteId(id)
    return favorites.includes(norm)
  }

  const toggleFavorite = (id: string) => {
    const norm = normalizeFavoriteId(id)
    if (!norm) return
    const wasFavorite = favorites.includes(norm)
    updateSettings((prev) => {
      const current = Array.isArray(prev.favorites) ? prev.favorites : []
      const exists = current.includes(norm)
      return {
        ...prev,
        favorites: exists ? current.filter((x) => x !== norm) : [...current, norm],
      }
    })
    toast.success(wasFavorite ? "Removed from Favorites" : "Added to Favorites")
  }

  const setFavorites = (next: string[]) => {
    updateSettings((prev) => ({
      ...prev,
      favorites: migrateFavoritesList(next, null),
    }))
  }

  return {
    favorites,
    favoritesStyle: settings.favoritesStyle,
    isFavorite,
    toggleFavorite,
    setFavorites,
  }
}
