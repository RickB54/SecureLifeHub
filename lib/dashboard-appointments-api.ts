"use client"

import { supabase } from "@/lib/supabase"
import { getCachedHealthRecords } from "@/lib/health-store"
import { isHealthAppointmentRecord } from "@/lib/dashboard-appointments"

let cachedDashAppointments: { userId: string; rows: any[] } | null = null
let inFlightPromise: Promise<any[]> | null = null

export const DASHBOARD_APPOINTMENTS_CHANGED_EVENT = "slh:dashboard-appointments-changed"

export function invalidateDashboardAppointmentsCache(): void {
  cachedDashAppointments = null
}

/**
 * Fetches Health Hub appointments for the Dashboard with minimal egress:
 * 1. Reuses already-loaded Health Hub store cache if available (0 queries).
 * 2. Otherwise runs ONE small explicit-column query scoped to user_id, cached for the session.
 */
export async function fetchDashboardAppointmentsCached(
  userId?: string | null,
  force = false
): Promise<any[]> {
  if (!userId) return []

  if (!force) {
    // Reuse Health Hub store cache if already loaded in this session (0 Supabase queries)
    const healthCached = getCachedHealthRecords(userId)
    if (Array.isArray(healthCached) && healthCached.length > 0) {
      const appts = healthCached.filter(isHealthAppointmentRecord)
      cachedDashAppointments = { userId, rows: appts }
      return appts
    }
    if (cachedDashAppointments && cachedDashAppointments.userId === userId) {
      return cachedDashAppointments.rows
    }
    if (inFlightPromise) return inFlightPromise
  }

  inFlightPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from("vault_items")
        .select("id, title, type, category, item_metadata")
        .eq("user_id", userId)
        .or('category.in.("Appointments","Health Records"),type.in.(appointment,health-record)')
        .limit(200)

      if (!error && Array.isArray(data)) {
        const appts = data.filter(isHealthAppointmentRecord)
        cachedDashAppointments = { userId, rows: appts }
        return appts
      }
    } catch {
      // ignore network error; return cached or empty
    } finally {
      inFlightPromise = null
    }
    return cachedDashAppointments?.userId === userId ? cachedDashAppointments.rows : []
  })()

  return inFlightPromise
}
