// Home Automation data model, pure helpers, and Supabase + localStorage cache.
// Pure functions (launch link builder, maintenance date math, due items) work in Node tests.

import { supabase } from "./supabase"

export type HomeItemKind = "device" | "scene" | "maintenance"

export interface HomeDeviceData {
  name: string
  room: string
  icon: string // lucide icon key: "lightbulb" | "fan" | "plug" | "thermometer" | "lock" | "camera" | "speaker" | "tv" | "home"
  appName?: string
  androidPackage?: string
  webUrl?: string
  warrantyEndDate?: string // YYYY-MM-DD
  notes?: string
  sortOrder?: number
}

export interface HomeSceneStep {
  id: string
  text: string
  kind: "check" | "device" | "slh_page"
  deviceId?: string
  slhHref?: string
}

export interface HomeSceneData {
  name: string
  icon?: string
  steps: HomeSceneStep[]
  sortOrder?: number
}

export type MaintenanceIntervalType = "monthly" | "quarterly" | "semiannual" | "yearly" | "custom_days"

export interface HomeMaintenanceData {
  name: string
  intervalType: MaintenanceIntervalType
  customDays?: number
  lastDoneDate?: string // YYYY-MM-DD
  nextDueDate?: string // YYYY-MM-DD
  notes?: string
  sortOrder?: number
}

export interface HomeAutomationItem<T = HomeDeviceData | HomeSceneData | HomeMaintenanceData> {
  id: string
  user_id?: string
  kind: HomeItemKind
  data: T
  updated_at?: string
}

export interface HomeDueItem {
  id: string
  title: string
  dueDate: string // YYYY-MM-DD
  daysUntil: number
  source: "maintenance" | "warranty"
  severity: "overdue" | "soon" | "upcoming"
}

export const HOME_AUTOMATION_CACHE_KEY = "slh_home_automation_cache_v1"
export const HOME_AUTOMATION_SEEDED_KEY = "slh_home_automation_seeded_v1"

export const COMMON_MAINTENANCE_PRESETS: Array<{ name: string; intervalType: MaintenanceIntervalType; customDays?: number; notes?: string }> = [
  { name: "Furnace filter", intervalType: "quarterly", notes: "Replace HVAC air filter" },
  { name: "Smoke detector batteries", intervalType: "semiannual", notes: "Test alarms and replace batteries" },
  { name: "Water heater flush", intervalType: "yearly", notes: "Drain sediment and check pressure relief valve" },
  { name: "Clean gutters", intervalType: "semiannual", notes: "Clear leaves and check downspouts" },
  { name: "HVAC service", intervalType: "yearly", notes: "Annual inspection & tune-up" },
]

export function getTodayLocalISO(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function parseLocalDate(iso?: string | null): Date | null {
  if (!iso) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso).trim())
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export function diffDaysFromToday(iso?: string | null, todayIso = getTodayLocalISO()): number | null {
  const target = parseLocalDate(iso)
  const today = parseLocalDate(todayIso)
  if (!target || !today) return null
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
}

export function calculateNextDueDate(
  lastDoneIso: string,
  intervalType: MaintenanceIntervalType,
  customDays?: number
): string {
  const base = parseLocalDate(lastDoneIso) || parseLocalDate(getTodayLocalISO())!
  const next = new Date(base.getTime())
  if (intervalType === "monthly") next.setMonth(next.getMonth() + 1)
  else if (intervalType === "quarterly") next.setMonth(next.getMonth() + 3)
  else if (intervalType === "semiannual") next.setMonth(next.getMonth() + 6)
  else if (intervalType === "yearly") next.setFullYear(next.getFullYear() + 1)
  else next.setDate(next.getDate() + Math.max(1, Number(customDays || 30)))
  return toLocalISO(next)
}

export function markReminderDone(
  data: HomeMaintenanceData,
  todayIso = getTodayLocalISO()
): HomeMaintenanceData {
  return {
    ...data,
    lastDoneDate: todayIso,
    nextDueDate: calculateNextDueDate(todayIso, data.intervalType, data.customDays),
  }
}

export interface DeviceLaunchTarget {
  mode: "android_intent" | "play_search" | "non_android"
  url: string | null
  webUrl: string | null
  message: string | null
}

export function isAndroidUserAgent(ua?: string): boolean {
  const str = ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "")
  return /android/i.test(str)
}

/**
 * Builds the exact launch behavior for a smart device:
 * - Android + package name: intent://#Intent;package=<PACKAGE>;S.browser_fallback_url=<encoded Play Store URL>;end
 * - Android + blank package: Play Store search URL for app name / device name
 * - PC / iPhone: message explaining Bluetooth app opens on Android, while still allowing optional webUrl
 */
export function buildDeviceLaunchTarget(
  device: Pick<HomeDeviceData, "name" | "appName" | "androidPackage" | "webUrl">,
  isAndroid: boolean
): DeviceLaunchTarget {
  const pkg = String(device.androidPackage || "").trim()
  const webUrl = String(device.webUrl || "").trim() || null
  const searchQuery = String(device.appName || device.name || "").trim()

  if (!isAndroid) {
    return {
      mode: "non_android",
      url: null,
      webUrl,
      message: "This device's app opens on an Android phone with Bluetooth. Use your phone.",
    }
  }

  if (pkg) {
    const playUrl = `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`
    const intentUrl = `intent://#Intent;package=${pkg};S.browser_fallback_url=${encodeURIComponent(playUrl)};end`
    return {
      mode: "android_intent",
      url: intentUrl,
      webUrl,
      message: null,
    }
  }

  return {
    mode: "play_search",
    url: `https://play.google.com/store/search?q=${encodeURIComponent(searchQuery)}&c=apps`,
    webUrl,
    message: null,
  }
}

export function getHomeMaintenanceDueItems(
  items: HomeAutomationItem[],
  windowDays = 14,
  todayIso = getTodayLocalISO()
): HomeDueItem[] {
  const out: HomeDueItem[] = []
  for (const item of items) {
    if (item.kind === "maintenance") {
      const m = item.data as HomeMaintenanceData
      if (!m?.nextDueDate) continue
      const days = diffDaysFromToday(m.nextDueDate, todayIso)
      if (days === null || days > windowDays) continue
      out.push({
        id: item.id,
        title: m.name || "Home maintenance",
        dueDate: m.nextDueDate,
        daysUntil: days,
        source: "maintenance",
        severity: days < 0 ? "overdue" : days <= 14 ? "soon" : "upcoming",
      })
    } else if (item.kind === "device") {
      const d = item.data as HomeDeviceData
      if (!d?.warrantyEndDate) continue
      const days = diffDaysFromToday(d.warrantyEndDate, todayIso)
      // Surface warranty reminders 30 days before warranty ends
      if (days === null || days > Math.max(windowDays, 30)) continue
      out.push({
        id: `warranty-${item.id}`,
        title: `${d.name || "Device"} warranty ends`,
        dueDate: d.warrantyEndDate,
        daysUntil: days,
        source: "warranty",
        severity: days < 0 ? "overdue" : days <= 14 ? "soon" : "upcoming",
      })
    }
  }
  return out.sort((a, b) => a.daysUntil - b.daysUntil)
}

export function getDefaultSeedItems(userId?: string): HomeAutomationItem[] {
  const now = new Date().toISOString()
  return [
    {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "seed-device-kitchen-fan",
      user_id: userId,
      kind: "device",
      updated_at: now,
      data: {
        name: "Kitchen Fan Lamp",
        room: "Kitchen",
        icon: "fan",
        appName: "FanLampPro",
        androidPackage: "",
        webUrl: "",
        notes: "Amazon link: https://www.amazon.com/dp/B0DXFJLJJ6",
        sortOrder: 0,
      } as HomeDeviceData,
    },
    {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "seed-scene-bedtime",
      user_id: userId,
      kind: "scene",
      updated_at: now,
      data: {
        name: "Bedtime",
        icon: "moon",
        sortOrder: 0,
        steps: [
          { id: "st-1", text: "Lock doors", kind: "check" },
          { id: "st-2", text: "Turn off kitchen lamp", kind: "check" },
          { id: "st-3", text: "Open Pill Box", kind: "slh_page", slhHref: "/?page=type-health-records&tab=pillbox&door=today" },
        ],
      } as HomeSceneData,
    },
    {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "seed-scene-leaving",
      user_id: userId,
      kind: "scene",
      updated_at: now,
      data: {
        name: "Leaving home",
        icon: "door",
        sortOrder: 1,
        steps: [
          { id: "st-4", text: "Lights off", kind: "check" },
          { id: "st-5", text: "Lock doors", kind: "check" },
          { id: "st-6", text: "Adjust thermostat", kind: "check" },
        ],
      } as HomeSceneData,
    },
  ]
}

export function readCachedHomeAutomationItems(): HomeAutomationItem[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(HOME_AUTOMATION_CACHE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function writeCachedHomeAutomationItems(items: HomeAutomationItem[]): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(HOME_AUTOMATION_CACHE_KEY, JSON.stringify(items))
    window.dispatchEvent(new CustomEvent("slh-home-automation-updated", { detail: items }))
  } catch {}
}

export async function loadHomeAutomationItems(userId?: string): Promise<HomeAutomationItem[]> {
  const cached = readCachedHomeAutomationItems()
  if (!userId || (typeof window !== "undefined" && !navigator.onLine)) {
    if (cached.length === 0) {
      const seeded = getDefaultSeedItems(userId)
      writeCachedHomeAutomationItems(seeded)
      return seeded
    }
    return cached
  }

  try {
    const { data, error } = await supabase
      .from("home_automation_items")
      .select("id, user_id, kind, data, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: true })

    if (!error && Array.isArray(data)) {
      if (data.length === 0) {
        const alreadySeeded = typeof window !== "undefined" && localStorage.getItem(`${HOME_AUTOMATION_SEEDED_KEY}_${userId}`) === "1"
        if (!alreadySeeded) {
          const seeds = getDefaultSeedItems(userId)
          try {
            localStorage.setItem(`${HOME_AUTOMATION_SEEDED_KEY}_${userId}`, "1")
          } catch {}
          await supabase.from("home_automation_items").upsert(seeds)
          writeCachedHomeAutomationItems(seeds)
          return seeds
        }
      }
      writeCachedHomeAutomationItems(data as HomeAutomationItem[])
      return data as HomeAutomationItem[]
    }
  } catch {
    // Table may not exist before SQL migration — gracefully fall back to cache/seed
  }

  if (cached.length > 0) return cached
  const seeds = getDefaultSeedItems(userId)
  writeCachedHomeAutomationItems(seeds)
  return seeds
}

export async function saveHomeAutomationItem(
  item: HomeAutomationItem,
  userId?: string
): Promise<HomeAutomationItem> {
  const updated: HomeAutomationItem = {
    ...item,
    user_id: userId,
    updated_at: new Date().toISOString(),
  }
  const current = readCachedHomeAutomationItems()
  const exists = current.some((x) => x.id === updated.id)
  const next = exists ? current.map((x) => (x.id === updated.id ? updated : x)) : [...current, updated]
  writeCachedHomeAutomationItems(next)

  if (userId && (typeof window === "undefined" || navigator.onLine)) {
    try {
      await supabase.from("home_automation_items").upsert(updated)
    } catch {
      // Keep local cache if table not migrated yet
    }
  }
  return updated
}

export async function deleteHomeAutomationItem(id: string, userId?: string): Promise<void> {
  const next = readCachedHomeAutomationItems().filter((x) => x.id !== id)
  writeCachedHomeAutomationItems(next)
  if (userId && (typeof window === "undefined" || navigator.onLine)) {
    try {
      await supabase.from("home_automation_items").delete().eq("id", id).eq("user_id", userId)
    } catch {
      // ignore
    }
  }
}
