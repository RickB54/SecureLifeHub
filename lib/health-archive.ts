"use client"

import { useState, useEffect } from "react"
import { isAppointmentUpcoming } from "./health-appointments"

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

/**
 * Batch archive/unarchive helper (single pass, no extra fetches).
 */
export async function batchSetArchived(
  items: any[],
  archived: boolean,
  updateItem: (id: string, updates: any) => Promise<any>
) {
  if (!items.length) return
  await Promise.all(
    items.map((item) => updateItem(item.id, buildArchiveUpdates(item, archived)))
  )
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
