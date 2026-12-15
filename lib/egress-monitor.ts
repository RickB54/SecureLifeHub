"use client"

import { supabase } from "@/lib/supabase"
import { isPrimaryOwnerEmail } from "@/lib/user-storage"
import {
  EGRESS_COLUMNS_BASE,
  EGRESS_COLUMNS_WITH_SNAPSHOT,
  EGRESS_HISTORY_LS_KEY,
  EGRESS_HISTORY_MAX_ENTRIES,
  appendEgressHistory as appendEgressHistoryRaw,
  buildEgressResetPayload,
  buildEgressUpsertPayload,
  canParseEgressText,
  clearAllLocalEgressStorage,
  clearEgressHistory as clearEgressHistoryRaw,
  deserializeCompactSnapshot,
  executeClearAllEgress,
  fetchRowWithSnapshotFallback,
  formatCycleRange,
  formatGbLimit,
  formatGbValue,
  formatIsoDateDisplay,
  formatPercentDisplay,
  isMissingSnapshotColumnError,
  loadEgressHistory,
  parseSupabaseUsageText,
  pickNewestUsageSnapshot,
  recordEgressSaveToHistory as recordEgressSaveToHistoryRaw,
  serializeUsageSnapshot,
  type BillingPeriodRange,
  type CompactEgressSnapshot,
  type CompactMetricKey,
  type CompactSnapshotMetric,
  type EgressHistoryEntry,
  type EgressHistoryMetric,
  type EgressHistoryStore,
  type SnapshotFallbackState,
  type SupabaseUsageSnapshot,
  type UsageMetricItem,
} from "./egress-parser"

export {
  EGRESS_COLUMNS_BASE,
  EGRESS_COLUMNS_WITH_SNAPSHOT,
  EGRESS_HISTORY_LS_KEY,
  EGRESS_HISTORY_MAX_ENTRIES,
  buildEgressResetPayload,
  buildEgressUpsertPayload,
  canParseEgressText,
  deserializeCompactSnapshot,
  executeClearAllEgress,
  formatCycleRange,
  formatGbLimit,
  formatGbValue,
  formatIsoDateDisplay,
  formatPercentDisplay,
  loadEgressHistory,
  parseSupabaseUsageText,
  pickNewestUsageSnapshot,
  serializeUsageSnapshot,
  type BillingPeriodRange,
  type CompactEgressSnapshot,
  type CompactMetricKey,
  type CompactSnapshotMetric,
  type EgressHistoryEntry,
  type EgressHistoryMetric,
  type EgressHistoryStore,
  type SupabaseUsageSnapshot,
  type UsageMetricItem,
}

export interface EgressMonitorRow {
  id: string
  user_id: string
  plan_limit_gb: number
  used_gb: number
  cycle_start: string // YYYY-MM-DD
  cycle_end: string // YYYY-MM-DD
  usage_url: string | null
  est_used_mb: number
  snapshot?: CompactEgressSnapshot | null
  updated_at: string
}

export interface EgressMonitorInput {
  plan_limit_gb: number
  used_gb: number
  cycle_start: string
  cycle_end: string
  usage_url: string | null
  est_used_mb?: number
  /** Undefined = manual save (keep existing snapshot); CompactEgressSnapshot = paste save; null = explicit reset */
  snapshot?: CompactEgressSnapshot | null
}

export type EgressColorTier = "green" | "yellow" | "orange" | "red"

export interface EgressStats {
  percentUsed: number
  daysLeft: number
  daysElapsed: number
  totalDays: number
  projectedGb: number
  colorTier: EgressColorTier
  isStale: boolean
}

export const EGRESS_EST_TOGGLE_LS_KEY = "slh_egress_est_enabled_v1"
export const EGRESS_UPDATED_EVENT = "slh-egress-monitor-updated"
export const EGRESS_SNAPSHOT_UPDATED_EVENT = "slh-egress-snapshot-updated"
export const EGRESS_HISTORY_UPDATED_EVENT = "slh-egress-history-updated"
export const EGRESS_SNAPSHOT_LS_KEY = "slh_egress_usage_snapshot_v1"
export const EGRESS_SCREENSHOT_LS_KEY = "slh_egress_usage_screenshot_v1"

export interface LocalUsageScreenshot {
  dataUrl: string
  capturedAt: string
  sizeKb: number
}

export function loadLocalUsageSnapshot(): SupabaseUsageSnapshot | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(EGRESS_SNAPSHOT_LS_KEY)
    return raw ? (JSON.parse(raw) as SupabaseUsageSnapshot) : null
  } catch {
    return null
  }
}

export function saveLocalUsageSnapshot(snap: SupabaseUsageSnapshot | null) {
  if (typeof window === "undefined") return
  try {
    if (!snap) window.localStorage.removeItem(EGRESS_SNAPSHOT_LS_KEY)
    else window.localStorage.setItem(EGRESS_SNAPSHOT_LS_KEY, JSON.stringify(snap))
    window.dispatchEvent(new CustomEvent(EGRESS_SNAPSHOT_UPDATED_EVENT, { detail: snap }))
  } catch {}
}

export function loadLocalUsageScreenshot(): LocalUsageScreenshot | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(EGRESS_SCREENSHOT_LS_KEY)
    return raw ? (JSON.parse(raw) as LocalUsageScreenshot) : null
  } catch {
    return null
  }
}

export function saveLocalUsageScreenshot(shot: LocalUsageScreenshot | null) {
  if (typeof window === "undefined") return
  try {
    if (!shot) window.localStorage.removeItem(EGRESS_SCREENSHOT_LS_KEY)
    else window.localStorage.setItem(EGRESS_SCREENSHOT_LS_KEY, JSON.stringify(shot))
  } catch {}
}

export function appendEgressHistory(entryInput: Omit<EgressHistoryEntry, "id">): EgressHistoryStore {
  const next = appendEgressHistoryRaw(entryInput)
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(EGRESS_HISTORY_UPDATED_EVENT, { detail: next }))
    } catch {}
  }
  return next
}

export function clearEgressHistory(): EgressHistoryStore {
  const next = clearEgressHistoryRaw()
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(EGRESS_HISTORY_UPDATED_EVENT, { detail: next }))
    } catch {}
  }
  return next
}

export function recordEgressSaveToHistory(
  saveResult: { row: EgressMonitorRow | null; error?: string },
  entryInput: Omit<EgressHistoryEntry, "id">
): { recorded: boolean; store: EgressHistoryStore } {
  const result = recordEgressSaveToHistoryRaw(saveResult, entryInput)
  if (result.recorded && typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(EGRESS_HISTORY_UPDATED_EVENT, { detail: result.store }))
    } catch {}
  }
  return result
}

export function clearAllLocalEgressData(): EgressHistoryStore {
  const emptyHistory = clearAllLocalEgressStorage({
    snapshotKey: EGRESS_SNAPSHOT_LS_KEY,
    screenshotKey: EGRESS_SCREENSHOT_LS_KEY,
    historyKey: EGRESS_HISTORY_LS_KEY,
  })
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(EGRESS_SNAPSHOT_UPDATED_EVENT, { detail: null }))
      window.dispatchEvent(new CustomEvent(EGRESS_HISTORY_UPDATED_EVENT, { detail: emptyHistory }))
    } catch {}
  }
  return emptyHistory
}

// In-memory cache (1 single-row fetch per session/user; zero polling)
let cachedUserId: string | null = null
let cachedRow: EgressMonitorRow | null = null
let cachedFetched = false
let inFlightPromise: Promise<EgressMonitorRow | null> | null = null
const snapshotFallbackState: SnapshotFallbackState = { snapshotColumnMissing: false }

// Optional response-size estimator state (OFF by default)
let estimatorEnabled = false
let estimatorUserId: string | null = null
let estimatorUserEmail: string | null = null
let pendingBytes = 0
let lastFlushMs = 0
let flushTimer: ReturnType<typeof setTimeout> | null = null
let lifecycleBound = false
const FLUSH_INTERVAL_MS = 10 * 60 * 1000 // 10 minutes

export function isEgressAdminEmail(email?: string | null): boolean {
  return isPrimaryOwnerEmail(email)
}

export function extractSupabaseProjectRef(supabaseUrl?: string | null): string | null {
  const raw = (supabaseUrl || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim()
  if (!raw) return null
  try {
    const host = new URL(raw).hostname
    const suffix = ".supabase.co"
    if (host.endsWith(suffix)) {
      const ref = host.slice(0, -suffix.length)
      return ref || null
    }
  } catch {}
  return null
}

export function buildDefaultSupabaseEgressUrl(supabaseUrl?: string | null): string | null {
  const ref = extractSupabaseProjectRef(supabaseUrl)
  if (!ref) return null
  return `https://supabase.com/dashboard/org/_/usage?projectRef=${encodeURIComponent(ref)}#egress`
}

export function validateSupabaseUsageUrl(
  raw: string
): { valid: true; normalized: string | null } | { valid: false; error: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { valid: true, normalized: null }
  if (!trimmed.startsWith("https://supabase.com/dashboard/")) {
    return {
      valid: false,
      error: "Usage page link must start with https://supabase.com/dashboard/",
    }
  }
  return { valid: true, normalized: trimmed }
}

export function resolveSupabaseEgressUrl(
  usageUrl?: string | null,
  supabaseUrl?: string | null
): string | null {
  const trimmed = (usageUrl || "").trim()
  if (trimmed && trimmed.startsWith("https://supabase.com/dashboard/")) {
    if (trimmed.includes("#egress")) return trimmed
    const withoutHash = trimmed.split("#")[0]
    return `${withoutHash}#egress`
  }
  return buildDefaultSupabaseEgressUrl(supabaseUrl)
}

export function getDefaultCycleDates(): { cycle_start: string; cycle_end: string } {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const start = new Date(y, m, 1)
  const end = new Date(y, m + 1, 0)
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  return { cycle_start: fmt(start), cycle_end: fmt(end) }
}

function parseLocalDate(iso: string): Date | null {
  const parts = String(iso || "").slice(0, 10).split("-").map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null
  return new Date(parts[0], parts[1] - 1, parts[2])
}

export function computeEgressStats(row: {
  plan_limit_gb: number
  used_gb: number
  cycle_start: string
  cycle_end: string
  updated_at?: string | null
}): EgressStats {
  const limit = Math.max(0.001, Number(row.plan_limit_gb) || 5)
  const used = Math.max(0, Number(row.used_gb) || 0)
  const percentUsed = Math.round((used / limit) * 1000) / 10

  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const start = parseLocalDate(row.cycle_start) || new Date(now.getFullYear(), now.getMonth(), 1)
  const end = parseLocalDate(row.cycle_end) || new Date(now.getFullYear(), now.getMonth() + 1, 0)

  const msPerDay = 24 * 60 * 60 * 1000
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / msPerDay) + 1)
  const rawElapsed = Math.floor((today.getTime() - start.getTime()) / msPerDay) + 1
  const daysElapsed = Math.max(1, Math.min(totalDays, rawElapsed))
  const daysLeft = Math.max(0, Math.round((end.getTime() - today.getTime()) / msPerDay))

  const projectedGb = Math.round(((used / daysElapsed) * totalDays) * 100) / 100

  let colorTier: EgressColorTier = "green"
  if (percentUsed >= 95) colorTier = "red"
  else if (percentUsed >= 85) colorTier = "orange"
  else if (percentUsed >= 70) colorTier = "yellow"

  let isStale = false
  if (row.updated_at) {
    const updatedMs = new Date(row.updated_at).getTime()
    if (!Number.isNaN(updatedMs)) {
      isStale = Date.now() - updatedMs > 7 * msPerDay
    }
  } else {
    isStale = true
  }

  return {
    percentUsed,
    daysLeft,
    daysElapsed,
    totalDays,
    projectedGb,
    colorTier,
    isStale,
  }
}

export function getEgressTierStyles(tier: EgressColorTier) {
  if (tier === "red") {
    return {
      bar: "bg-red-500",
      text: "text-red-300",
      border: "border-red-500/40",
      bg: "bg-red-500/10",
    }
  }
  if (tier === "orange") {
    return {
      bar: "bg-orange-500",
      text: "text-orange-300",
      border: "border-orange-500/40",
      bg: "bg-orange-500/10",
    }
  }
  if (tier === "yellow") {
    return {
      bar: "bg-amber-400",
      text: "text-amber-300",
      border: "border-amber-500/40",
      bg: "bg-amber-500/10",
    }
  }
  return {
    bar: "bg-emerald-500",
    text: "text-emerald-300",
    border: "border-emerald-500/35",
    bg: "bg-emerald-500/10",
  }
}

export function getCachedEgressMonitor(userId?: string | null): EgressMonitorRow | null {
  if (!userId || cachedUserId !== userId) return null
  return cachedRow
}

export function clearEgressMonitorCache() {
  cachedUserId = null
  cachedRow = null
  cachedFetched = false
  inFlightPromise = null
}

function notifyEgressUpdated(row: EgressMonitorRow | null) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EGRESS_UPDATED_EVENT, { detail: row }))
  }
}

export async function fetchEgressMonitorCached(
  userId?: string | null,
  email?: string | null,
  force = false
): Promise<{ row: EgressMonitorRow | null; missingTable?: boolean; error?: string }> {
  if (!userId || !isEgressAdminEmail(email)) {
    return { row: null }
  }

  if (!force && cachedFetched && cachedUserId === userId) {
    return { row: cachedRow }
  }

  if (!force && inFlightPromise && cachedUserId === userId) {
    const r = await inFlightPromise
    return { row: r }
  }

  cachedUserId = userId
  let missingTable = false
  let errorMsg: string | undefined

  inFlightPromise = (async () => {
    const { data, error } = await fetchRowWithSnapshotFallback<Record<string, unknown>>(
      async (columns) => {
        const res = await supabase
          .from("egress_monitor")
          .select(columns)
          .eq("user_id", userId)
          .maybeSingle()
        return {
          data: (res.data as Record<string, unknown> | null) ?? null,
          error: res.error ? { code: res.error.code, message: res.error.message } : null,
        }
      },
      snapshotFallbackState
    )

    if (error) {
      const msg = String(error.message || "")
      if (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        msg.toLowerCase().includes("egress_monitor")
      ) {
        missingTable = true
      } else {
        errorMsg = msg
      }
      return null
    }

    const row: EgressMonitorRow | null = data
      ? {
          id: String(data.id),
          user_id: String(data.user_id),
          plan_limit_gb: Number(data.plan_limit_gb ?? 5),
          used_gb: Number(data.used_gb ?? 0),
          cycle_start: String(data.cycle_start || getDefaultCycleDates().cycle_start).slice(0, 10),
          cycle_end: String(data.cycle_end || getDefaultCycleDates().cycle_end).slice(0, 10),
          usage_url: data.usage_url ? String(data.usage_url) : null,
          est_used_mb: Number(data.est_used_mb ?? 0),
          snapshot: (data.snapshot as CompactEgressSnapshot | null | undefined) ?? null,
          updated_at: String(data.updated_at || new Date().toISOString()),
        }
      : null

    cachedRow = row
    cachedFetched = true
    return row
  })()

  const row = await inFlightPromise
  inFlightPromise = null
  return { row, missingTable, error: errorMsg }
}

export async function saveEgressMonitor(
  userId: string,
  email: string | null | undefined,
  input: EgressMonitorInput
): Promise<{ row: EgressMonitorRow | null; error?: string }> {
  if (!userId || !isEgressAdminEmail(email)) {
    return { row: null, error: "Admin access required." }
  }

  const runUpsert = async (omitSnapshot: boolean) => {
    const payload = buildEgressUpsertPayload({
      userId,
      plan_limit_gb: input.plan_limit_gb,
      used_gb: input.used_gb,
      cycle_start: input.cycle_start,
      cycle_end: input.cycle_end,
      usage_url: input.usage_url,
      est_used_mb: Number(input.est_used_mb ?? cachedRow?.est_used_mb ?? 0),
      snapshot: input.snapshot,
      existingSnapshot: cachedRow?.snapshot,
      snapshotColumnMissing: omitSnapshot,
    })
    const selectCols = omitSnapshot ? EGRESS_COLUMNS_BASE : EGRESS_COLUMNS_WITH_SNAPSHOT
    const res = await supabase
      .from("egress_monitor")
      .upsert(payload, { onConflict: "user_id" })
      .select(selectCols)
      .single()
    return {
      data: (res.data as Record<string, unknown> | null) ?? null,
      error: res.error ? { code: res.error.code, message: res.error.message } : null,
    }
  }

  let res = await runUpsert(snapshotFallbackState.snapshotColumnMissing)
  if (res.error && !snapshotFallbackState.snapshotColumnMissing && isMissingSnapshotColumnError(res.error)) {
    snapshotFallbackState.snapshotColumnMissing = true
    res = await runUpsert(true)
  }

  if (res.error || !res.data) {
    return { row: null, error: res.error?.message || "Failed to save egress settings." }
  }

  const data = res.data
  const resolvedSnapshot =
    snapshotFallbackState.snapshotColumnMissing
      ? input.snapshot !== undefined
        ? input.snapshot
        : cachedRow?.snapshot ?? null
      : ((data.snapshot as CompactEgressSnapshot | null | undefined) ?? null)

  const row: EgressMonitorRow = {
    id: String(data.id),
    user_id: String(data.user_id),
    plan_limit_gb: Number(data.plan_limit_gb ?? 5),
    used_gb: Number(data.used_gb ?? 0),
    cycle_start: String(data.cycle_start).slice(0, 10),
    cycle_end: String(data.cycle_end).slice(0, 10),
    usage_url: data.usage_url ? String(data.usage_url) : null,
    est_used_mb: Number(data.est_used_mb ?? 0),
    snapshot: resolvedSnapshot,
    updated_at: String(data.updated_at),
  }

  cachedUserId = userId
  cachedRow = row
  cachedFetched = true
  notifyEgressUpdated(row)
  return { row }
}

export async function resetEgressMonitorInSupabase(
  userId: string,
  email: string | null | undefined,
  keep: {
    plan_limit_gb: number
    cycle_start: string
    cycle_end: string
    usage_url: string | null
  }
): Promise<{ row: EgressMonitorRow | null; error?: string }> {
  return saveEgressMonitor(userId, email, {
    plan_limit_gb: keep.plan_limit_gb,
    used_gb: 0,
    cycle_start: keep.cycle_start,
    cycle_end: keep.cycle_end,
    usage_url: keep.usage_url,
    est_used_mb: 0,
    snapshot: null,
  })
}

// ============================================================
// OPTIONAL IN-MEMORY RESPONSE-SIZE ESTIMATOR (OFF BY DEFAULT)
// ============================================================
export function isEgressEstimatorEnabled(): boolean {
  return estimatorEnabled
}

export function initEgressEstimator(userId?: string | null, email?: string | null) {
  const g = globalThis as unknown as { __slhRecordEgressBytes?: (bytes: number) => void }
  if (!userId || !isEgressAdminEmail(email)) {
    estimatorEnabled = false
    estimatorUserId = null
    estimatorUserEmail = null
    g.__slhRecordEgressBytes = undefined
    return
  }
  estimatorUserId = userId
  estimatorUserEmail = email || null
  try {
    estimatorEnabled = window.localStorage.getItem(EGRESS_EST_TOGGLE_LS_KEY) === "1"
  } catch {
    estimatorEnabled = false
  }
  g.__slhRecordEgressBytes = estimatorEnabled ? recordEstimatedSupabaseBytes : undefined
  if (!lifecycleBound && typeof window !== "undefined") {
    lifecycleBound = true
    const handleHide = () => {
      if (document.visibilityState === "hidden") {
        void flushEstimatedEgress(true)
      }
    }
    window.addEventListener("visibilitychange", handleHide)
    window.addEventListener("pagehide", () => {
      void flushEstimatedEgress(true)
    })
  }
}

export function setEgressEstimatorEnabled(enabled: boolean, userId?: string | null, email?: string | null) {
  const g = globalThis as unknown as { __slhRecordEgressBytes?: (bytes: number) => void }
  if (!userId || !isEgressAdminEmail(email)) {
    estimatorEnabled = false
    g.__slhRecordEgressBytes = undefined
    return
  }
  estimatorUserId = userId
  estimatorUserEmail = email || null
  estimatorEnabled = enabled
  g.__slhRecordEgressBytes = enabled ? recordEstimatedSupabaseBytes : undefined
  try {
    window.localStorage.setItem(EGRESS_EST_TOGGLE_LS_KEY, enabled ? "1" : "0")
  } catch {}
  if (!enabled) {
    pendingBytes = 0
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
  }
}

export function recordEstimatedSupabaseBytes(bytes: number) {
  if (!estimatorEnabled || !estimatorUserId || !bytes || bytes <= 0) return
  pendingBytes += bytes
  const now = Date.now()
  if (now - lastFlushMs >= FLUSH_INTERVAL_MS) {
    void flushEstimatedEgress(false)
  } else if (!flushTimer) {
    const remaining = Math.max(1000, FLUSH_INTERVAL_MS - (now - lastFlushMs))
    flushTimer = setTimeout(() => {
      flushTimer = null
      void flushEstimatedEgress(false)
    }, remaining)
  }
}

export async function flushEstimatedEgress(force = false): Promise<void> {
  if (!estimatorEnabled || !estimatorUserId || !isEgressAdminEmail(estimatorUserEmail)) return
  if (pendingBytes <= 0) return
  const now = Date.now()
  if (!force && now - lastFlushMs < FLUSH_INTERVAL_MS) return
  // Only flush if a row already exists in cache (adds zero extra reads)
  if (!cachedRow || cachedUserId !== estimatorUserId) return

  const deltaMb = pendingBytes / (1024 * 1024)
  pendingBytes = 0
  lastFlushMs = now

  const nextEstMb = Math.round((Number(cachedRow.est_used_mb || 0) + deltaMb) * 1000) / 1000
  cachedRow = { ...cachedRow, est_used_mb: nextEstMb }
  notifyEgressUpdated(cachedRow)

  try {
    await supabase
      .from("egress_monitor")
      .update({ est_used_mb: nextEstMb })
      .eq("user_id", estimatorUserId)
  } catch {
    // Ignore transient network errors on background flush
  }
}
