"use client"

import { addDays, addHours } from "date-fns"
import { getScheduledNextDose, isMedTracked } from "@/lib/pill-count"
import { upsertSharedHealthRecord } from "@/lib/health-store"
import {
  buildSkipDoseMetadata,
  buildTakeDoseMetadata,
  buildUndoDoseMetadata,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import { recordAreaSyncError, recordAreaSyncSuccess } from "@/lib/sync-status-store"

export function calculateMedNextDose(
  med: any,
  fromDate: Date = new Date(),
  isTakeAction: boolean = false
): string {
  const metadata = med?.item_metadata || {}
  const scheduled = getScheduledNextDose(metadata, fromDate, isTakeAction)
  if (scheduled) return scheduled

  const frequency = String(metadata.frequency || "").toLowerCase()
  if (!frequency || frequency.includes("as needed") || frequency === "prn") {
    return ""
  }
  if (frequency.includes("every other day")) return addDays(fromDate, 2).toISOString()
  if (frequency.includes("weekly")) return addDays(fromDate, 7).toISOString()
  if (frequency.includes("twice") || frequency === "bid") return addHours(fromDate, 12).toISOString()
  if (frequency.includes("three") || frequency === "tid") return addHours(fromDate, 8).toISOString()
  if (frequency.includes("four") || frequency === "qid") return addHours(fromDate, 6).toISOString()
  return addDays(fromDate, 1).toISOString()
}

export interface MedDosePersistResult {
  ok: boolean
  duplicate?: boolean
  updatedMeta?: any
  logIndex?: number
  error?: string
}

export async function executeMedTakeDose(params: {
  med: any
  updateItem: (id: string, updates: any) => Promise<any>
  isoTimestamp?: string
  doseQty?: number
  pillboxSlot?: PillBoxTimeSlot
  dateStr?: string
  medSlotsOnDay?: PillBoxTimeSlot[]
}): Promise<MedDosePersistResult> {
  const { med, updateItem, doseQty, pillboxSlot, dateStr, medSlotsOnDay } = params
  const timestamp = params.isoTimestamp || new Date().toISOString()
  const nextDoseIso = calculateMedNextDose(med, new Date(timestamp), true)
  const tracked = isMedTracked(med?.item_metadata)

  const built = buildTakeDoseMetadata(med, {
    isoTimestamp: timestamp,
    doseQty,
    pillboxSlot,
    dateStr,
    medSlotsOnDay,
    nextDoseIso,
    isTracked: tracked,
  })

  if (built.duplicate || !built.changed) {
    return {
      ok: true,
      duplicate: true,
      updatedMeta: built.updatedMeta,
      logIndex: built.logIndex,
    }
  }

  try {
    const res = await updateItem(med.id, { item_metadata: built.updatedMeta })
    if (res === false) {
      recordAreaSyncError("meds", "Could not save taken dose.")
      return { ok: false, error: "Could not save taken dose. Please try again." }
    }
    upsertSharedHealthRecord({ ...med, item_metadata: built.updatedMeta })
    recordAreaSyncSuccess("meds")
    return {
      ok: true,
      duplicate: false,
      updatedMeta: built.updatedMeta,
      logIndex: built.logIndex,
    }
  } catch (err: any) {
    const msg = err?.message || "Could not save taken dose."
    recordAreaSyncError("meds", msg)
    return { ok: false, error: msg }
  }
}

export async function executeMedSkipDose(params: {
  med: any
  updateItem: (id: string, updates: any) => Promise<any>
  isoTimestamp?: string
  reason?: string
  pillboxSlot?: PillBoxTimeSlot
  dateStr?: string
  medSlotsOnDay?: PillBoxTimeSlot[]
}): Promise<MedDosePersistResult> {
  const { med, updateItem, reason, pillboxSlot, dateStr, medSlotsOnDay } = params
  const timestamp = params.isoTimestamp || new Date().toISOString()
  const tracked = isMedTracked(med?.item_metadata)

  const built = buildSkipDoseMetadata(med, {
    isoTimestamp: timestamp,
    reason,
    pillboxSlot,
    dateStr,
    medSlotsOnDay,
    isTracked: tracked,
  })

  if (built.duplicate || !built.changed) {
    return {
      ok: true,
      duplicate: true,
      updatedMeta: built.updatedMeta,
      logIndex: built.logIndex,
    }
  }

  const finalMeta = {
    ...built.updatedMeta,
    nextDose: calculateMedNextDose({ item_metadata: built.updatedMeta }),
  }

  try {
    const res = await updateItem(med.id, { item_metadata: finalMeta })
    if (res === false) {
      recordAreaSyncError("meds", "Could not save skipped dose.")
      return { ok: false, error: "Could not save skipped dose. Please try again." }
    }
    upsertSharedHealthRecord({ ...med, item_metadata: finalMeta })
    recordAreaSyncSuccess("meds")
    return {
      ok: true,
      duplicate: false,
      updatedMeta: finalMeta,
      logIndex: built.logIndex,
    }
  } catch (err: any) {
    const msg = err?.message || "Could not save skipped dose."
    recordAreaSyncError("meds", msg)
    return { ok: false, error: msg }
  }
}

export async function executeMedUndoDose(params: {
  med: any
  updateItem: (id: string, updates: any) => Promise<any>
  logType: "taken" | "skipped"
  logIndex: number
}): Promise<MedDosePersistResult> {
  const { med, updateItem, logType, logIndex } = params
  const tracked = isMedTracked(med?.item_metadata)

  const built = buildUndoDoseMetadata(med, logType, logIndex, {
    isTracked: tracked,
  })
  if (!built.changed) {
    return { ok: false, error: "Dose log entry was not found." }
  }

  const finalMeta = {
    ...built.updatedMeta,
    nextDose: calculateMedNextDose({ item_metadata: built.updatedMeta }),
  }

  try {
    const res = await updateItem(med.id, { item_metadata: finalMeta })
    if (res === false) {
      recordAreaSyncError("meds", "Could not undo dose entry.")
      return { ok: false, error: "Could not undo dose entry. Please try again." }
    }
    upsertSharedHealthRecord({ ...med, item_metadata: finalMeta })
    recordAreaSyncSuccess("meds")
    return { ok: true, updatedMeta: finalMeta }
  } catch (err: any) {
    const msg = err?.message || "Could not undo dose entry."
    recordAreaSyncError("meds", msg)
    return { ok: false, error: msg }
  }
}
