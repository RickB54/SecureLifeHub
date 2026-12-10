"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

export const DEMO_MODE_APPS = [
  { id: "type-budget", label: "Budget Manager" },
  { id: "type-health-records", label: "Health Hub" },
  { id: "type-subscriptions", label: "Subscriptions" },
  { id: "type-goals", label: "Goals" },
  { id: "type-tasks", label: "Task Architect" },
  { id: "passwords", label: "Password Vault" },
] as const

export type DemoModeAppId = (typeof DEMO_MODE_APPS)[number]["id"]

export interface DemoModePrefs {
  dismissed: Record<string, boolean>
  enabled: Record<string, boolean>
}

const DEMO_LS_BASE = "slh_demo_mode_v1"
export const DEMO_MODE_EVENT = "slh_demo_mode_changed"

const LEGACY_DISMISSED_KEYS: Partial<Record<DemoModeAppId, string>> = {
  "type-health-records": "health_mock_dismissed",
  "type-subscriptions": "subs_mock_dismissed",
  "type-goals": "goals_mock_dismissed",
  "type-tasks": "tasks_mock_dismissed",
  passwords: "passwords_mock_dismissed",
}

function emptyPrefs(): DemoModePrefs {
  return { dismissed: {}, enabled: {} }
}

function scopedKey(userId: string): string {
  return `u:${userId}:${DEMO_LS_BASE}`
}

let cachedUserId: string | null = null
let cachedPrefs: DemoModePrefs = emptyPrefs()
let loadedRemoteUserId: string | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(prefs: DemoModePrefs) => void>()

function sanitizePrefs(raw: unknown): DemoModePrefs {
  const out = emptyPrefs()
  if (!raw || typeof raw !== "object") return out
  const r = raw as Partial<DemoModePrefs>
  if (r.dismissed && typeof r.dismissed === "object") {
    for (const [k, v] of Object.entries(r.dismissed)) {
      if (v) out.dismissed[k] = true
    }
  }
  if (r.enabled && typeof r.enabled === "object") {
    for (const [k, v] of Object.entries(r.enabled)) {
      if (v) out.enabled[k] = true
    }
  }
  return out
}

function readLocalPrefs(userId?: string | null): DemoModePrefs {
  if (!userId || typeof window === "undefined") return emptyPrefs()
  try {
    const raw = localStorage.getItem(scopedKey(userId))
    if (raw) return sanitizePrefs(JSON.parse(raw))
    // One-time read of user-scoped legacy dismissed keys (never reads other users' keys)
    const migrated = emptyPrefs()
    for (const [appId, legacyKey] of Object.entries(LEGACY_DISMISSED_KEYS)) {
      if (!legacyKey) continue
      if (localStorage.getItem(`u:${userId}:${legacyKey}`) === "true") {
        migrated.dismissed[appId] = true
      }
    }
    return migrated
  } catch {
    return emptyPrefs()
  }
}

function persistLocal(userId: string, prefs: DemoModePrefs) {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(scopedKey(userId), JSON.stringify(prefs))
    // Keep user-scoped hub_mock_settings mirrored for any legacy readers
    localStorage.setItem(`u:${userId}:hub_mock_settings`, JSON.stringify(prefs.enabled))
    // Clear stale un-scoped budget flag if present
    localStorage.removeItem("budget_mock_data_enabled")
    window.dispatchEvent(new CustomEvent(DEMO_MODE_EVENT))
  } catch {}
}

function emit(userId: string, prefs: DemoModePrefs) {
  cachedUserId = userId
  cachedPrefs = prefs
  persistLocal(userId, prefs)
  listeners.forEach((fn) => fn(prefs))
}

async function loadRemoteOnce(userId?: string | null) {
  if (!userId || loadedRemoteUserId === userId) return
  loadedRemoteUserId = userId
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("settings_json")
      .eq("user_id", userId)
      .maybeSingle()
    if (!error && data?.settings_json?.demoMode) {
      const remote = sanitizePrefs(data.settings_json.demoMode)
      const local = readLocalPrefs(userId)
      // Merge: preserve explicit dismissals from either side; remote enabled wins unless locally dismissed
      const merged: DemoModePrefs = {
        dismissed: { ...remote.dismissed, ...local.dismissed },
        enabled: { ...remote.enabled, ...local.enabled },
      }
      for (const id of Object.keys(merged.enabled)) {
        if (merged.enabled[id]) delete merged.dismissed[id]
      }
      emit(userId, merged)
    }
  } catch {}
}

function scheduleRemoteSave(userId: string, prefs: DemoModePrefs) {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    try {
      const { data } = await supabase
        .from("app_settings")
        .select("settings_json")
        .eq("user_id", userId)
        .maybeSingle()
      const existing =
        data?.settings_json && typeof data.settings_json === "object"
          ? data.settings_json
          : {}
      await supabase.from("app_settings").upsert(
        {
          user_id: userId,
          settings_json: { ...existing, demoMode: prefs },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
    } catch {}
  }, 800)
}

export function getDemoModePrefsSync(userId?: string | null): DemoModePrefs {
  if (!userId) return emptyPrefs()
  if (cachedUserId === userId) return cachedPrefs
  const local = readLocalPrefs(userId)
  cachedUserId = userId
  cachedPrefs = local
  return local
}

export function dismissDemoMode(appId: DemoModeAppId, userId?: string | null): DemoModePrefs {
  if (!userId) return emptyPrefs()
  const prev = getDemoModePrefsSync(userId)
  const next: DemoModePrefs = {
    dismissed: { ...prev.dismissed, [appId]: true },
    enabled: { ...prev.enabled, [appId]: false },
  }
  emit(userId, next)
  scheduleRemoteSave(userId, next)
  return next
}

export function setDemoModeEnabled(
  appId: DemoModeAppId,
  enabled: boolean,
  userId?: string | null
): DemoModePrefs {
  if (!userId) return emptyPrefs()
  const prev = getDemoModePrefsSync(userId)
  const next: DemoModePrefs = {
    dismissed: { ...prev.dismissed, [appId]: !enabled },
    enabled: { ...prev.enabled, [appId]: enabled },
  }
  emit(userId, next)
  scheduleRemoteSave(userId, next)
  return next
}

/**
 * Single rule for whether an app should show demo data:
 * - If the user explicitly turned ON "Show demo data" in Settings → true (unless they have real data and the app prefers real data, or forced preview)
 * - If the user has real records (> 0) and hasn't explicitly turned ON demo mode → false
 * - If the user has 0 real records and has NOT dismissed demo mode → true
 * - If the user clicked "Clear & Start Real Tracking" (dismissed) and hasn't re-enabled in Settings → false FOREVER
 */
export function shouldShowDemoData(
  appId: DemoModeAppId,
  realCount: number,
  prefs: DemoModePrefs,
  options?: { defaultOnWhenEmpty?: boolean }
): { showDemo: boolean; isForced: boolean } {
  const forced = Boolean(prefs.enabled[appId])
  const dismissed = Boolean(prefs.dismissed[appId])
  const defaultOnWhenEmpty = options?.defaultOnWhenEmpty ?? (appId === "type-budget" || appId === "type-health-records")
  if (forced) return { showDemo: true, isForced: true }
  if (realCount > 0) return { showDemo: false, isForced: false }
  if (dismissed) return { showDemo: false, isForced: false }
  return { showDemo: defaultOnWhenEmpty, isForced: false }
}

export function useDemoMode(userId?: string | null) {
  const [prefs, setPrefs] = useState<DemoModePrefs>(() => emptyPrefs())

  useEffect(() => {
    if (!userId) {
      setPrefs(emptyPrefs())
      return
    }
    const sync = () => setPrefs(getDemoModePrefsSync(userId))
    sync()
    const fn = (next: DemoModePrefs) => setPrefs(next)
    listeners.add(fn)
    window.addEventListener(DEMO_MODE_EVENT, sync)
    loadRemoteOnce(userId)
    return () => {
      listeners.delete(fn)
      window.removeEventListener(DEMO_MODE_EVENT, sync)
    }
  }, [userId])

  return {
    prefs,
    dismiss: (appId: DemoModeAppId) => dismissDemoMode(appId, userId),
    setEnabled: (appId: DemoModeAppId, enabled: boolean) => setDemoModeEnabled(appId, enabled, userId),
    check: (appId: DemoModeAppId, realCount: number) => shouldShowDemoData(appId, realCount, prefs),
  }
}
