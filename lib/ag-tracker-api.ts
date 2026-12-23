"use client"

import { supabase } from "@/lib/supabase"
import { userScopedKey } from "@/lib/user-storage"
import {
  compactOfflineQueue,
  detectOptimisticConflict,
  type AgCloudAccountRow,
  type AgCloudAgentRow,
  type AgConflictItem,
  type AgOfflineQueueOp,
} from "./ag-tracker-sync"

const AG_ACCOUNTS_COLS =
  "user_id, id, tracker_id, tracker_title, tracker_day, app_name, tracker_notes, label, google_email, status, status_reason, status_note, status_note_updated_at, status_changed_without_note, note, note_updated_at, locked, disabled, sort_order, lines_json, options_json, created_at, updated_at"
const AG_AGENTS_COLS = "user_id, account_id, agent, enabled, updated_at"

const OFFLINE_QUEUE_KEY = "slh-ag-tracker-offline-queue-v1"
const MERGE_BACKUP_KEY = "slh-ag-tracker-merge-backup-v1"
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000
export const FOCUS_REFETCH_THROTTLE_MS = 60_000

export interface AgCloudFetchResult {
  accounts: AgCloudAccountRow[]
  agents: AgCloudAgentRow[]
  fetchedAt: number
  missingTable?: boolean
  error?: string
}

let cachedUserId: string | null = null
let cachedResult: AgCloudFetchResult | null = null

export function resetAgTrackerCloudCache(): void {
  cachedUserId = null
  cachedResult = null
}

if (typeof window !== "undefined") {
  window.addEventListener("slh-user-changed", () => {
    resetAgTrackerCloudCache()
  })
}

function isMissingTable(msg: string): boolean {
  return /does not exist|schema cache|ag_accounts/i.test(msg)
}

/**
 * One small read per load (explicit columns, no select *, no polling).
 * Respects 60-second throttle when called from window focus / visibilitychange.
 */
export async function fetchAgTrackerCloud(
  userId?: string | null,
  options: { force?: boolean; respectThrottle?: boolean } = {}
): Promise<AgCloudFetchResult> {
  if (!userId) {
    resetAgTrackerCloudCache()
    return { accounts: [], agents: [], fetchedAt: Date.now() }
  }
  if (cachedUserId && cachedUserId !== userId) {
    resetAgTrackerCloudCache()
  }
  const now = Date.now()
  if (cachedResult && cachedUserId === userId) {
    if (!options.force) {
      if (!options.respectThrottle || now - cachedResult.fetchedAt < FOCUS_REFETCH_THROTTLE_MS) {
        return cachedResult
      }
    }
  }

  try {
    const [accRes, agRes] = await Promise.all([
      supabase
        .from("ag_accounts")
        .select(AG_ACCOUNTS_COLS)
        .eq("user_id", userId)
        .order("sort_order", { ascending: true }),
      supabase.from("ag_account_agents").select(AG_AGENTS_COLS).eq("user_id", userId),
    ])

    const err = accRes.error || agRes.error
    if (err) {
      const msg = String(err.message || "Failed to sync AG Tracker")
      return {
        accounts: cachedResult?.accounts || [],
        agents: cachedResult?.agents || [],
        fetchedAt: now,
        missingTable: isMissingTable(msg),
        error: msg,
      }
    }

    const res: AgCloudFetchResult = {
      accounts: (accRes.data || []) as AgCloudAccountRow[],
      agents: (agRes.data || []) as AgCloudAgentRow[],
      fetchedAt: now,
    }
    cachedUserId = userId
    cachedResult = res
    return res
  } catch (e: any) {
    const msg = String(e?.message || "Offline")
    return {
      accounts: cachedResult?.accounts || [],
      agents: cachedResult?.agents || [],
      fetchedAt: now,
      missingTable: isMissingTable(msg),
      error: msg,
    }
  }
}

export function loadOfflineQueue(userId?: string | null): AgOfflineQueueOp[] {
  if (typeof window === "undefined" || !userId) return []
  try {
    const raw = window.localStorage.getItem(userScopedKey(OFFLINE_QUEUE_KEY, userId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveOfflineQueue(userId: string | undefined | null, queue: AgOfflineQueueOp[]): void {
  if (typeof window === "undefined" || !userId) return
  try {
    window.localStorage.setItem(
      userScopedKey(OFFLINE_QUEUE_KEY, userId),
      JSON.stringify(compactOfflineQueue(queue))
    )
  } catch {
    // Ignore quota errors
  }
}

/**
 * Optimistically saves changed account rows + deletes removed account rows.
 * Checks remote updated_at first for optimistic concurrency; if a row changed on
 * another site, returns { conflicts } and NEVER silently overwrites.
 */
export async function syncAgTrackerChangesToCloud(
  userId: string,
  nextAccounts: AgCloudAccountRow[],
  nextAgents: AgCloudAgentRow[],
  baseUpdatedAtById: Record<string, string>,
  deletedAccountIds: string[] = [],
  forceOverwriteIds: Set<string> = new Set()
): Promise<{
  ok: boolean
  offline?: boolean
  conflicts: AgConflictItem[]
  updatedTimestamps: Record<string, string>
  error?: string
}> {
  const nowIso = new Date().toISOString()

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const existing = loadOfflineQueue(userId)
    const ops: AgOfflineQueueOp[] = [
      ...existing,
      ...nextAccounts.map((row) => ({
        id: `op-${row.id}`,
        accountId: row.id,
        type: "upsert" as const,
        row,
        agents: nextAgents.filter((a) => a.account_id === row.id),
        baseUpdatedAt: baseUpdatedAtById[row.id] || null,
        queuedAt: nowIso,
      })),
      ...deletedAccountIds.map((id) => ({
        id: `del-${id}`,
        accountId: id,
        type: "delete" as const,
        queuedAt: nowIso,
      })),
    ]
    saveOfflineQueue(userId, ops)
    return { ok: false, offline: true, conflicts: [], updatedTimestamps: {} }
  }

  try {
    // 1) Optimistic concurrency check on existing accounts
    const idsToCheck = nextAccounts
      .map((a) => a.id)
      .filter((id) => Boolean(baseUpdatedAtById[id]) && !forceOverwriteIds.has(id))

    const conflicts: AgConflictItem[] = []
    if (idsToCheck.length > 0) {
      const { data: remoteRows, error: checkErr } = await supabase
        .from("ag_accounts")
        .select(AG_ACCOUNTS_COLS)
        .eq("user_id", userId)
        .in("id", idsToCheck)

      if (checkErr) {
        if (isMissingTable(String(checkErr.message || ""))) {
          return { ok: false, conflicts: [], updatedTimestamps: {}, error: checkErr.message }
        }
        throw checkErr
      }

      const remoteMap = new Map<string, AgCloudAccountRow>()
      for (const r of (remoteRows || []) as AgCloudAccountRow[]) {
        remoteMap.set(r.id, r)
      }

      for (const localRow of nextAccounts) {
        if (forceOverwriteIds.has(localRow.id)) continue
        const conflict = detectOptimisticConflict(
          localRow,
          remoteMap.get(localRow.id),
          baseUpdatedAtById[localRow.id]
        )
        if (conflict) conflicts.push(conflict)
      }
    }

    if (conflicts.length > 0) {
      return { ok: false, conflicts, updatedTimestamps: {} }
    }

    // 2) Batched upsert of accounts + agents + deletes
    const accountPayloads = nextAccounts.map((a) => ({
      ...a,
      user_id: userId,
      updated_at: nowIso,
    }))

    const agentAccountIds = nextAccounts.map((a) => a.id)
    const agentPayloads = nextAgents.map((ag) => ({
      ...ag,
      user_id: userId,
      updated_at: nowIso,
    }))

    if (accountPayloads.length > 0) {
      const { error: upErr } = await supabase
        .from("ag_accounts")
        .upsert(accountPayloads, { onConflict: "user_id,id" })
      if (upErr) throw upErr
    }

    if (agentAccountIds.length > 0) {
      await supabase
        .from("ag_account_agents")
        .delete()
        .eq("user_id", userId)
        .in("account_id", agentAccountIds)

      if (agentPayloads.length > 0) {
        const { error: agErr } = await supabase
          .from("ag_account_agents")
          .upsert(agentPayloads, { onConflict: "user_id,account_id,agent" })
        if (agErr) throw agErr
      }
    }

    if (deletedAccountIds.length > 0) {
      const { error: delErr } = await supabase
        .from("ag_accounts")
        .delete()
        .eq("user_id", userId)
        .in("id", deletedAccountIds)
      if (delErr) throw delErr
    }

    const updatedTimestamps: Record<string, string> = {}
    for (const a of nextAccounts) updatedTimestamps[a.id] = nowIso

    if (cachedResult && cachedUserId === userId) {
      const delSet = new Set(deletedAccountIds)
      const upMap = new Map(accountPayloads.map((a) => [a.id, a as AgCloudAccountRow]))
      const kept = cachedResult.accounts.filter((a) => !delSet.has(a.id) && !upMap.has(a.id))
      cachedResult = {
        ...cachedResult,
        accounts: [...kept, ...accountPayloads],
        fetchedAt: Date.now(),
      }
    }

    return { ok: true, conflicts: [], updatedTimestamps }
  } catch (e: any) {
    const msg = String(e?.message || "Sync failed")
    // Queue offline if network error
    if (/fetch|network|offline|Failed to fetch/i.test(msg)) {
      const existing = loadOfflineQueue(userId)
      const ops: AgOfflineQueueOp[] = [
        ...existing,
        ...nextAccounts.map((row) => ({
          id: `op-${row.id}`,
          accountId: row.id,
          type: "upsert" as const,
          row,
          agents: nextAgents.filter((a) => a.account_id === row.id),
          baseUpdatedAt: baseUpdatedAtById[row.id] || null,
          queuedAt: nowIso,
        })),
      ]
      saveOfflineQueue(userId, ops)
      return { ok: false, offline: true, conflicts: [], updatedTimestamps: {} }
    }
    return { ok: false, conflicts: [], updatedTimestamps: {}, error: msg }
  }
}

export async function flushOfflineQueue(
  userId: string
): Promise<{ ok: boolean; flushed: number; conflicts: AgConflictItem[]; error?: string }> {
  const queue = loadOfflineQueue(userId)
  if (queue.length === 0) return { ok: true, flushed: 0, conflicts: [] }

  const upserts = queue.filter((q) => q.type === "upsert" && q.row).map((q) => q.row!)
  const agents = queue.flatMap((q) => q.agents || [])
  const deletes = queue.filter((q) => q.type === "delete").map((q) => q.accountId)
  const baseMap: Record<string, string> = {}
  for (const q of queue) {
    if (q.baseUpdatedAt) baseMap[q.accountId] = q.baseUpdatedAt
  }

  const res = await syncAgTrackerChangesToCloud(userId, upserts, agents, baseMap, deletes)
  if (res.ok) {
    saveOfflineQueue(userId, [])
    return { ok: true, flushed: queue.length, conflicts: [] }
  }
  return { ok: false, flushed: 0, conflicts: res.conflicts, error: res.error }
}

// ============================================================================
// 30-DAY LOCAL MERGE BACKUP HELPERS
// ============================================================================

export function saveMergeBackupCopy(userId: string, rawJson: string): void {
  if (typeof window === "undefined" || !userId) return
  try {
    window.localStorage.setItem(
      userScopedKey(MERGE_BACKUP_KEY, userId),
      JSON.stringify({ savedAt: Date.now(), payload: rawJson })
    )
  } catch {
    // Ignore quota errors
  }
}

export function getMergeBackupStatus(userId?: string | null): {
  exists: boolean
  olderThan30Days: boolean
  savedAt?: number
} {
  if (typeof window === "undefined" || !userId) return { exists: false, olderThan30Days: false }
  try {
    const raw = window.localStorage.getItem(userScopedKey(MERGE_BACKUP_KEY, userId))
    if (!raw) return { exists: false, olderThan30Days: false }
    const parsed = JSON.parse(raw)
    const savedAt = Number(parsed?.savedAt || 0)
    return {
      exists: Boolean(savedAt),
      olderThan30Days: savedAt > 0 && Date.now() - savedAt >= THIRTY_DAYS_MS,
      savedAt,
    }
  } catch {
    return { exists: false, olderThan30Days: false }
  }
}

export function removeMergeBackupCopy(userId?: string | null): void {
  if (typeof window === "undefined" || !userId) return
  try {
    window.localStorage.removeItem(userScopedKey(MERGE_BACKUP_KEY, userId))
  } catch {
    // Ignore
  }
}
