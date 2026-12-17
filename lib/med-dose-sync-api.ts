"use client"

import { supabase } from "@/lib/supabase"
import { getCachedHealthRecords, upsertSharedHealthRecord } from "@/lib/health-store"
import {
  MED_DOSE_SYNCED_EVENT,
  getStartOfTodayLocalIso,
  mergeRemoteMedDoseRows,
  type RemoteMedDoseRow,
} from "@/lib/med-dose-sync"
import { recordAreaSyncError, recordAreaSyncSuccess } from "@/lib/sync-status-store"

const lastDoseSyncByUser = new Map<string, string>()

export function dispatchMedDoseSynced(records: any[]) {
  if (typeof window === "undefined" || !Array.isArray(records) || records.length === 0) return
  try {
    window.dispatchEvent(new CustomEvent(MED_DOSE_SYNCED_EVENT, { detail: { records } }))
  } catch {
    // ignore event errors
  }
}

export function getLastDoseSyncTimestamp(userId?: string | null): string | null {
  if (!userId) return null
  return lastDoseSyncByUser.get(userId) || null
}

/**
 * Fetches ONLY today's changed medication dose records (explicit columns only: id, item_metadata, updated_at).
 * Zero polling, zero realtime. Never overwrites a newer local record with an older remote record.
 */
export async function fetchTodayChangedMedDoses(
  userId: string | null | undefined,
  options?: { sinceIso?: string | null; localMeds?: any[] }
): Promise<{
  ok: boolean
  changedCount: number
  updatedRecords: any[]
  maxUpdatedAt: string | null
  error?: string
}> {
  if (!userId) {
    return { ok: false, changedCount: 0, updatedRecords: [], maxUpdatedAt: null, error: "Not signed in" }
  }

  const effectiveSince = options?.sinceIso ?? lastDoseSyncByUser.get(userId) ?? null
  const todayStartIso = getStartOfTodayLocalIso()
  const cutoffIso = effectiveSince && effectiveSince > todayStartIso ? effectiveSince : todayStartIso

  try {
    const query = supabase
      .from("vault_items")
      .select("id, item_metadata, updated_at")
      .eq("user_id", userId)
      .or('category.eq.Medications,type.eq.medication')
      .gte("updated_at", cutoffIso)

    const { data, error } = await query
    if (error) {
      recordAreaSyncError("meds", error.message)
      return { ok: false, changedCount: 0, updatedRecords: [], maxUpdatedAt: null, error: error.message }
    }

    const remoteRows = (data || []) as RemoteMedDoseRow[]
    const cachedHealth = getCachedHealthRecords(userId) || []
    const localMeds = options?.localMeds && options.localMeds.length > 0 ? options.localMeds : cachedHealth

    const merged = mergeRemoteMedDoseRows(localMeds, remoteRows)

    if (merged.updatedRecords.length > 0) {
      for (const rec of merged.updatedRecords) {
        upsertSharedHealthRecord(rec)
      }
      dispatchMedDoseSynced(merged.updatedRecords)
    }

    const nextCursor = merged.maxUpdatedAt || new Date().toISOString()
    lastDoseSyncByUser.set(userId, nextCursor)
    recordAreaSyncSuccess("meds")

    return {
      ok: true,
      changedCount: merged.changedCount,
      updatedRecords: merged.updatedRecords,
      maxUpdatedAt: nextCursor,
    }
  } catch (err: any) {
    const msg = err?.message || "Could not refresh medication doses"
    recordAreaSyncError("meds", msg)
    return { ok: false, changedCount: 0, updatedRecords: [], maxUpdatedAt: null, error: msg }
  }
}
