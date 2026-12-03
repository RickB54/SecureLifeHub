"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

export interface ExternalAppCompactSettings {
  version: number
  hiddenPages: string[]
  pageOrder: string[]
  exitTarget: "previous" | "slh_dashboard"
  rememberCollapse: boolean
}

export function getDefaultExternalSettings(defaultOrder: string[] = []): ExternalAppCompactSettings {
  return {
    version: 1,
    hiddenPages: [],
    pageOrder: defaultOrder,
    exitTarget: "previous",
    rememberCollapse: true,
  }
}

export function sanitizeExternalSettings(
  raw: unknown,
  defaultOrder: string[] = []
): ExternalAppCompactSettings {
  const def = getDefaultExternalSettings(defaultOrder)
  if (!raw || typeof raw !== "object") return def
  const r = raw as Partial<ExternalAppCompactSettings>
  const validSet = new Set(defaultOrder)
  const hiddenPages = Array.isArray(r.hiddenPages)
    ? r.hiddenPages.filter((id) => typeof id === "string" && (validSet.size === 0 || validSet.has(id)))
    : []
  const seen = new Set<string>()
  const pageOrder: string[] = []
  if (Array.isArray(r.pageOrder)) {
    for (const id of r.pageOrder) {
      if (typeof id === "string" && (validSet.size === 0 || validSet.has(id)) && !seen.has(id)) {
        seen.add(id)
        pageOrder.push(id)
      }
    }
  }
  for (const id of defaultOrder) {
    if (!seen.has(id)) pageOrder.push(id)
  }
  return {
    version: 1,
    hiddenPages,
    pageOrder,
    exitTarget: r.exitTarget === "slh_dashboard" ? "slh_dashboard" : "previous",
    rememberCollapse: r.rememberCollapse !== false,
  }
}

const memCache = new Map<string, ExternalAppCompactSettings>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

export function readExternalSettingsSync(appId: string, defaultOrder: string[]): ExternalAppCompactSettings {
  const cached = memCache.get(appId)
  if (cached) return sanitizeExternalSettings(cached, defaultOrder)
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(`slh_ext_settings_${appId}_v1`)
      if (raw) {
        const parsed = sanitizeExternalSettings(JSON.parse(raw), defaultOrder)
        memCache.set(appId, parsed)
        return parsed
      }
    } catch {}
  }
  const def = getDefaultExternalSettings(defaultOrder)
  memCache.set(appId, def)
  return def
}

export function saveExternalSettings(
  appId: string,
  next: ExternalAppCompactSettings,
  userId?: string | null
) {
  memCache.set(appId, next)
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`slh_ext_settings_${appId}_v1`, JSON.stringify(next))
    } catch {}
  }
  if (!userId) return
  const prevTimer = timers.get(appId)
  if (prevTimer) clearTimeout(prevTimer)
  timers.set(
    appId,
    setTimeout(async () => {
      try {
        const { data } = await supabase
          .from("app_settings")
          .select("settings_json")
          .eq("user_id", userId)
          .maybeSingle()
        const existing = data?.settings_json && typeof data.settings_json === "object" ? data.settings_json : {}
        const extAll = existing.externalAppSettings && typeof existing.externalAppSettings === "object" ? existing.externalAppSettings : {}
        await supabase.from("app_settings").upsert(
          {
            user_id: userId,
            settings_json: {
              ...existing,
              externalAppSettings: { ...extAll, [appId]: next },
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        )
      } catch {
        // Local storage already has latest
      }
    }, 1500)
  )
}

export function useExternalAppSettings(appId: string, defaultOrder: string[], userId?: string | null) {
  const orderKey = defaultOrder.join("|")
  const [settings, setSettings] = useState<ExternalAppCompactSettings>(() =>
    readExternalSettingsSync(appId, defaultOrder)
  )

  useEffect(() => {
    setSettings(readExternalSettingsSync(appId, defaultOrder))
  }, [appId, orderKey])

  const update = (updater: (prev: ExternalAppCompactSettings) => ExternalAppCompactSettings) => {
    setSettings((prev) => {
      const next = sanitizeExternalSettings(updater(prev), defaultOrder)
      saveExternalSettings(appId, next, userId)
      return next
    })
  }

  return { settings, updateSettings: update }
}

/** Remember where an External App was entered from (sessionStorage only) */
export function recordExternalAppEntry(appId: string, url: string, label?: string) {
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(`slh_ext_entry_${appId}_v1`, JSON.stringify({ url, label: label || "Dashboard" }))
  } catch {}
}

export function readExternalAppEntry(appId: string): { url: string; label: string } {
  if (typeof window === "undefined") return { url: "/?page=dashboard", label: "Dashboard" }
  try {
    const raw = sessionStorage.getItem(`slh_ext_entry_${appId}_v1`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.url) return { url: parsed.url, label: parsed.label || "Dashboard" }
    }
  } catch {}
  return { url: "/?page=dashboard", label: "Dashboard" }
}

/** Per-device cached summary for Dashboard quick-view tiles (zero Supabase queries) */
export interface CachedAppSummary {
  updatedAt: string
  badge?: string
  count?: number
  lines: string[]
}

export function writeDashboardAppSummary(appId: string, summary: Omit<CachedAppSummary, "updatedAt">) {
  if (typeof window === "undefined") return
  try {
    const payload: CachedAppSummary = { ...summary, updatedAt: new Date().toISOString() }
    localStorage.setItem(`slh_dash_cache_${appId}_v1`, JSON.stringify(payload))
  } catch {}
}

export function readDashboardAppSummary(appId: string): CachedAppSummary | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(`slh_dash_cache_${appId}_v1`)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}
