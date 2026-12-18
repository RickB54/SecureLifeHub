"use client"

import { useState, useEffect } from "react"
import { isAppointmentUpcoming } from "./health-appointments"
import { supabase } from "./supabase"
import { upsertSharedHealthRecord } from "./health-store"
import { DASHBOARD_APPOINTMENTS_CHANGED_EVENT } from "./dashboard-appointments-api"

export function isRecordArchived(item: any): boolean {
  return Boolean(item?.item_metadata?.archived)
}

export function countArchivedRecords(items: any[]): number {
  return (items || []).filter(isRecordArchived).length
}

export function filterActiveRecords<T>(items: T[], showArchived = false): T[] {
  if (showArchived) return items || []
  return (items || []).filter((item) => !isRecordArchived(item))
}

export function buildArchiveUpdates(item: any, archived: boolean) {
  const prevMeta = item?.item_metadata && typeof item.item_metadata === "object" ? item.item_metadata : {}
  return {
    item_metadata: {
      ...prevMeta,
      archived,
      archivedAt: archived ? new Date().toISOString() : null,
    },
  }
}

export type ArchiveSafetyKind = "med" | "correspondence" | "doctor" | "general"

/**
 * B4 Safety prompts before archiving sensitive Health records.
 */
export function confirmArchiveRecord(
  item: any,
  kind: ArchiveSafetyKind = "general",
  allRecords: any[] = []
): boolean {
  if (typeof window === "undefined") return true
  if (kind === "med") {
    return window.confirm("Archived meds leave your current med list, reminders, and interaction checks. Archive?")
  }
  if (kind === "correspondence") {
    const hasOpenFollowUp =
      item?.item_metadata?.followUpStatus === "Open" ||
      item?.item_metadata?.followUpStatus === "Waiting on them" ||
      Boolean(item?.item_metadata?.followUpDate && item?.item_metadata?.followUpStatus !== "Done")
    if (hasOpenFollowUp) {
      return window.confirm("This correspondence entry has an open follow-up and will leave Open Follow-Ups. Archive?")
    }
  }
  if (kind === "doctor") {
    const docId = item?.id
    const docName = (item?.title || item?.item_metadata?.name || "").toLowerCase()
    const hasFuture = allRecords.some((r) => {
      if (!isAppointmentUpcoming(r)) return false
      const m = r.item_metadata || {}
      return (docId && m.doctor_id === docId) || (docName && String(m.doctor || "").toLowerCase() === docName)
    })
    if (hasFuture) {
      return window.confirm("This doctor has upcoming appointment(s) scheduled. Archive anyway?")
    }
  }
  return true
}

function notifyDashboardAppointmentsChanged() {
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
    } catch {
      // ignore
    }
  }
}

/**
 * Single-record archive/restore helper: writes to Supabase via updateItem,
 * immediately updates shared Health Hub store and Dashboard cache.
 * On failure, keeps the item unchanged and returns { ok: false, error }.
 */
export async function setSingleRecordArchived(
  item: any,
  archived: boolean,
  updateItem: (id: string, updates: any) => Promise<any>
): Promise<{ ok: boolean; error?: string }> {
  if (!item?.id) return { ok: false, error: "Invalid record" }
  const updates = buildArchiveUpdates(item, archived)
  try {
    const res = await updateItem(item.id, updates)
    if (res === false) {
      return { ok: false, error: archived ? "Could not archive appointment." : "Could not restore appointment." }
    }
    const updatedRec = {
      ...item,
      item_metadata: updates.item_metadata,
      updated_at: new Date().toISOString(),
    }
    upsertSharedHealthRecord(updatedRec)
    notifyDashboardAppointmentsChanged()
    return { ok: true }
  } catch (err: any) {
    return { ok: false, error: err?.message || "Archive update failed." }
  }
}

/**
 * Batch archive/unarchive helper: ONE batched Supabase upsert (falling back to updateItem
 * when rows lack user_id), immediately updating shared Health Hub store and Dashboard cache.
 * On failure, keeps items unchanged and returns { ok: false, error }.
 */
export async function batchSetArchived(
  items: any[],
  archived: boolean,
  updateItem?: (id: string, updates: any) => Promise<any>
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!items || items.length === 0) return { ok: true, count: 0 }
  const nowIso = new Date().toISOString()
  const prepared = items.map((item) => {
    const updates = buildArchiveUpdates(item, archived)
    return {
      item,
      updates,
      updatedRec: {
        ...item,
        item_metadata: updates.item_metadata,
        updated_at: nowIso,
      },
    }
  })

  try {
    const allHaveUserId = prepared.every((p) => Boolean(p.item?.id && p.item?.user_id))
    if (allHaveUserId && typeof supabase?.from === "function") {
      // ONE batched write to Supabase (no N separate writes)
      const upsertRows = prepared.map((p) => ({
        id: p.item.id,
        user_id: p.item.user_id,
        type: p.item.type || "health-record",
        title: p.item.title || "Appointment",
        category: p.item.category || "Health Records",
        item_metadata: p.updates.item_metadata,
        updated_at: nowIso,
      }))
      const { error } = await supabase
        .from("vault_items")
        .upsert(upsertRows, { onConflict: "id" })
      if (error) {
        return { ok: false, count: 0, error: error.message || "Batch archive failed." }
      }
    } else if (updateItem) {
      const results = await Promise.all(
        prepared.map((p) => updateItem(p.item.id, p.updates))
      )
      if (results.some((r) => r === false)) {
        return { ok: false, count: 0, error: "One or more records failed to update." }
      }
    } else {
      return { ok: false, count: 0, error: "No update handler available." }
    }

    // Update shared Health Hub store and Dashboard cache immediately
    for (const p of prepared) {
      upsertSharedHealthRecord(p.updatedRec)
    }
    notifyDashboardAppointmentsChanged()
    return { ok: true, count: prepared.length }
  } catch (err: any) {
    return { ok: false, count: 0, error: err?.message || "Batch archive failed." }
  }
}

/**
 * Per-page "Show archived" toggle state remembered per device in localStorage.
 */
export function useShowArchived(pageKey: string, globalShowArchived = false) {
  const storageKey = `slh_health_show_archived_${pageKey}_v1`
  const [localShow, setLocalShow] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      setLocalShow(localStorage.getItem(storageKey) === "true")
    } catch {}
  }, [storageKey])

  const setShowArchived = (val: boolean | ((prev: boolean) => boolean)) => {
    setLocalShow((prev) => {
      const next = typeof val === "function" ? val(prev) : val
      try {
        localStorage.setItem(storageKey, String(next))
      } catch {}
      return next
    })
  }

  return {
    showArchived: globalShowArchived || localShow,
    localShowArchived: localShow,
    setShowArchived,
  }
}

export function classifyHealthRecordGroup(item: any): string {
  const m = item?.item_metadata || {}
  const cat = String(item?.category || "").toLowerCase()
  const recType = String(m.recordType || "").toLowerCase()
  if (recType === "appointment" || m.isAppointment) return "Appointments"
  if (cat === "medications" || item?.type === "medication" || m.isMedication) return "Medications"
  if (m.correspondence || recType === "correspondence") return "Correspondence"
  if (recType === "doctor" || cat === "doctors") return "My Doctors"
  if (recType === "facility" || cat === "facilities") return "Facilities"
  if (m.is_vital || recType === "vital" || cat === "vitals") return "Vitals"
  if (recType === "checkin" || cat === "check-in") return "Check-ins"
  if (cat === "health diary") return "Health Diary"
  if (cat === "energy & mood") return "Energy & Mood"
  if (cat === "health portals") return "Health Portals"
  if (cat === "health insurance") return "Health Insurance"
  return "Medical History & Records"
}
