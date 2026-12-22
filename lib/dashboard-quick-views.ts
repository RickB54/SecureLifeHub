"use client"

import { readDashboardAppSummary } from "./external-app-settings"
import { getHomeMaintenanceDueItems, readCachedHomeAutomationItems } from "./home-automation"
import { readCachedShowcase } from "./showcase-media"
import type { DashboardSettings, DashboardTileId } from "./dashboard-settings"
import { computeAppealDeadline, daysUntilDate, formatUsDate } from "./social-security-types"
import { isAppointmentUpcoming } from "./health-appointments"
import { countActiveVaultRecords, countArchivedVaultRecords } from "./vault-count"
import { computeMedsDueToday } from "./meds-due"
import { getCachedHealthRecords } from "./health-store"
import {
  getUpcomingDashboardAppointments,
  mergeDashboardUpcomingAppointments,
  type DashboardAppointmentItem,
} from "./dashboard-appointments"
import { getActiveLocalItem, getActiveStorageUserId } from "./user-storage"
import { readCachedLocalCalendarEvents } from "./local-calendar-helpers"
import { loadPaidServices } from "@/components/app-dev-journal/PaidServicesModal"
import {
  getRenewingSoonSubscriptions,
  type RawSubscriptionLike,
  type SubscriptionCountdownItem,
} from "./subscription-countdown"

export interface TileQuickView {
  badge: string
  sectionLabel: string
  subheading: string
  lines: string[]
  bigNumber: number
  /** Meaningful non-duplicate footer total (omitted when it duplicates the badge or is 0). */
  footerTotal?: { count: number; label: string } | null
  /** Optional structured renewing-soon subscriptions (used by Subscriptions card body). */
  renewingSoon?: SubscriptionCountdownItem[]
  emptyText?: string
}

export interface DashboardTodayStripData {
  medsDue: number
  dosesDue: number
  totalScheduledDosesToday: number
  hasMedDetails: boolean
  appointmentsToday: number
  todayAppointments: DashboardAppointmentItem[]
  upcomingAppointments: DashboardAppointmentItem[]
  billsDue: number
  billsTarget: "type-subscriptions" | "type-bills"
  renewingSoonSubs: SubscriptionCountdownItem[]
}

function getLocalTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/**
 * Merges already-loaded Vault records with already-cached Health Hub records (zero new queries).
 */
export function mergeLoadedHealthRecords(records: any[], extraAppointments?: any[]): any[] {
  const cachedHealth = getCachedHealthRecords()
  const hasCached = Array.isArray(cachedHealth) && cachedHealth.length > 0
  const hasExtra = Array.isArray(extraAppointments) && extraAppointments.length > 0
  if (!hasCached && !hasExtra) return records || []
  const byId = new Map<string, any>()
  for (const r of records || []) {
    if (r?.id) byId.set(r.id, r)
  }
  if (hasExtra) {
    for (const ap of extraAppointments!) {
      if (!ap?.id) continue
      const prev = byId.get(ap.id)
      byId.set(ap.id, prev ? { ...prev, ...ap } : ap)
    }
  }
  if (hasCached) {
    for (const hr of cachedHealth!) {
      if (!hr?.id) continue
      const prev = byId.get(hr.id)
      byId.set(hr.id, prev ? { ...prev, ...hr } : hr)
    }
  }
  return Array.from(byId.values())
}

/**
 * Collects already-loaded/cached subscriptions from Vault records, cached Subscriptions page summary,
 * and local Paid Services (zero new queries).
 */
export function collectLoadedSubscriptions(records: any[]): RawSubscriptionLike[] {
  const sources: RawSubscriptionLike[] = []
  for (const r of records || []) {
    if (r && (r.category === "Subscriptions" || r.type === "subscription")) {
      sources.push(r)
    }
  }
  if (typeof window !== "undefined") {
    try {
      const raw = getActiveLocalItem("slh_subs_dashboard_cache_v1")
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          for (const item of parsed) sources.push(item)
        }
      }
    } catch {}
    try {
      const paid = loadPaidServices()
      if (Array.isArray(paid)) {
        for (const ps of paid) {
          sources.push({
            id: ps.id,
            title: ps.name,
            renewalDate: ps.renewalDate,
            status: ps.status === "Free trial" ? "Trial" : ps.status,
            cost: ps.cost,
            billingCycle: ps.billingCycle,
          })
        }
      }
    } catch {}
  }
  return sources
}

/**
 * Computes Today strip counts strictly from already-loaded/cached dashboard data (zero new queries).
 * Respects hideAllDetails by omitting health & medication counts when hidden.
 */
export function computeDashboardTodayStrip(
  records: any[],
  hideAllDetails: boolean,
  dashboardAppointments?: any[],
  calendarEvents?: any[]
): DashboardTodayStripData {
  const mergedHealth = mergeLoadedHealthRecords(records || [], dashboardAppointments)

  const medsSummary = hideAllDetails
    ? { dosesDue: 0, medsDue: 0, totalScheduledDosesToday: 0, scheduledMedsToday: 0, hasDetailedData: false }
    : computeMedsDueToday(mergedHealth)

  const cachedLocalEvents = readCachedLocalCalendarEvents(getActiveStorageUserId())
  const { todayAppointments, upcomingAppointments } = mergeDashboardUpcomingAppointments(
    mergedHealth,
    calendarEvents || [],
    365,
    new Date(),
    cachedLocalEvents,
    hideAllDetails
  )

  let billsDueToday = 0
  for (const r of mergedHealth) {
    if (!r) continue
    const meta = r.item_metadata || {}
    const isBill = r.category === "Bills" || r.type === "bill"
    if (isBill) {
      const dueRaw = meta.nextBillingDate || meta.renewalDate || meta.dueDate
      if (dueRaw && daysUntilDate(String(dueRaw).slice(0, 10)) === 0) {
        billsDueToday += 1
      }
    }
  }

  const renewingSoonSubs = getRenewingSoonSubscriptions(collectLoadedSubscriptions(records || []), 14)

  return {
    medsDue: medsSummary.medsDue,
    dosesDue: medsSummary.dosesDue,
    totalScheduledDosesToday: medsSummary.totalScheduledDosesToday,
    hasMedDetails: medsSummary.hasDetailedData,
    appointmentsToday: todayAppointments.length,
    todayAppointments,
    upcomingAppointments,
    billsDue: billsDueToday,
    billsTarget: "type-bills",
    renewingSoonSubs,
  }
}

function fmtShortDate(raw?: string | null): string {
  if (!raw) return ""
  const d = new Date(raw)
  if (isNaN(d.getTime())) return String(raw).slice(0, 10)
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function asOfLabel(iso?: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  return `as of ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
}

/**
 * Computes all Dashboard tile quick-views strictly from ALREADY-LOADED records
 * and per-device cached summaries (zero new Supabase queries, zero media thumbnails).
 */
export function computeTileQuickView(
  tileId: DashboardTileId,
  records: any[],
  settings: DashboardSettings,
  hideAllDetails: boolean,
  extras?: {
    calendarNext7?: Array<{ id: string; summary?: string }>
    calendarEvents?: any[]
    calendarCacheLoaded?: boolean
    dbCount?: number
    journalCount?: number
    contactsCount?: number
    todoOpenCount?: number
    dashboardAppointments?: any[]
  }
): TileQuickView {
  const all = records || []
  const isSensitive =
    tileId === "passwords" ||
    tileId === "financial-cards" ||
    tileId === "type-social-security" ||
    tileId === "type-health-records"
  const detailsAllowed = !hideAllDetails && (!isSensitive || Boolean(settings.sensitiveDetails[tileId]))

  // ==================== EXTERNAL APPS ====================
  if (tileId === "calendar") {
    let evs = extras?.calendarNext7 || []
    let loaded = Boolean(extras?.calendarCacheLoaded)
    let asOf = ""
    if (!loaded && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("slh_central_calendar_cache_v1") || localStorage.getItem("slh_google_calendar_events_cache_v1")
        if (raw) {
          const parsed = JSON.parse(raw)
          const list = Array.isArray(parsed?.events) ? parsed.events : Array.isArray(parsed) ? parsed : []
          const now = Date.now()
          const in7d = now + 7 * 24 * 60 * 60 * 1000
          evs = list
            .filter((e: any) => {
              const t = new Date(e?.start?.dateTime || e?.start?.date || e?.date || 0).getTime()
              return t >= now - 86400000 && t <= in7d
            })
            .slice(0, 5)
          loaded = true
          if (parsed?.savedAt || parsed?.updatedAt) asOf = asOfLabel(parsed.savedAt || parsed.updatedAt)
        }
      } catch {}
    }
    const mergedForCal = mergeLoadedHealthRecords(all, extras?.dashboardAppointments)
    const { upcomingAppointments: mergedNext7 } = mergeDashboardUpcomingAppointments(
      mergedForCal,
      extras?.calendarEvents || [],
      7
    )
    const combinedCount = mergedNext7.length
    const calLines = mergedNext7.slice(0, 3).map((a) => a.compactLine)
    const hasAnyLoaded = loaded || combinedCount > 0
    return {
      badge: hasAnyLoaded ? `${combinedCount} NEXT 7D` : "SCHEDULE",
      sectionLabel: "SCHEDULE & DATES",
      subheading: asOf ? `NEXT 7 DAYS (${asOf})` : "NEXT 7 DAYS",
      bigNumber: combinedCount,
      lines: !detailsAllowed
        ? [combinedCount > 0 ? `${combinedCount} upcoming` : "Details hidden"]
        : hasAnyLoaded
        ? calLines
        : ["Open Calendar to load"],
      emptyText: "No upcoming events",
    }
  }

  if (tileId === "type-health-records") {
    const mergedHealth = mergeLoadedHealthRecords(all, extras?.dashboardAppointments)
    const health = mergedHealth.filter(
      (r) =>
        !r.item_metadata?.archived &&
        (r.type === "health-record" || r.category === "Health Records" || r.category === "Medications" || r.category === "Appointments")
    )
    const { upcomingAppointments: appts } = getUpcomingDashboardAppointments(mergedHealth, 60)
    const medsSummary = computeMedsDueToday(mergedHealth)
    const followUps = health.filter((r) => r.item_metadata?.correspondence && r.item_metadata?.followUpStatus === "Open")
    const lines: string[] = []
    for (const ap of appts.slice(0, 2)) {
      lines.push(`${ap.title} (${ap.friendlyDate}${ap.timeLabel !== "All day" ? ` • ${ap.timeLabel}` : ""})`)
    }
    if (medsSummary.hasDetailedData) {
      if (medsSummary.dosesDue > 0) {
        lines.push(`${medsSummary.dosesDue} ${medsSummary.dosesDue === 1 ? "dose" : "doses"} due today`)
      } else if (medsSummary.totalScheduledDosesToday > 0) {
        lines.push("Meds done for today")
      }
    }
    if (followUps.length > 0 && lines.length < 3) lines.push(`${followUps.length} open follow-up(s)`)
    const hiddenSummary = medsSummary.hasDetailedData
      ? `${appts.length} upcoming · ${medsSummary.dosesDue > 0 ? `${medsSummary.dosesDue} due today` : "meds done"}`
      : `${appts.length} upcoming`
    return {
      badge: `${appts.length} UPCOMING`,
      sectionLabel: "MEDICAL & CARE",
      subheading: "HEALTH SNAPSHOT",
      bigNumber: appts.length,
      lines: detailsAllowed ? lines.slice(0, 3) : [hiddenSummary, "Details hidden (Settings > Dashboard)"],
      emptyText: "No upcoming items",
    }
  }

  if (tileId === "type-social-security") {
    const ss = all.filter((r) => r.type === "social-security")
    const notices = ss.filter((r) => r.item_metadata?.ssKind === "notice")
    const actionNotices = notices.filter((n) => n.item_metadata?.notice?.status === "New" || n.item_metadata?.notice?.status === "Action needed")
    const medicare = ss.find((r) => r.item_metadata?.ssKind === "medicare_decision")?.item_metadata?.medicareDecision
    const ledgers = ss.filter((r) => r.item_metadata?.ssKind === "ledger")
    const tasksDue = ss.filter((r) => r.item_metadata?.ssKind === "task" && !r.item_metadata?.task?.done)
    const attention = actionNotices.length + tasksDue.length
    const lines: string[] = []
    if (actionNotices[0]) {
      const n = actionNotices[0].item_metadata.notice
      const app = computeAppealDeadline(n.datePrinted, n.appealOverrideDate)
      lines.push(`Notice: ${n.noticeType}${app ? ` (by ${formatUsDate(app.deadlineIso)})` : ""}`)
    }
    lines.push(`Medicare file: ${medicare?.status ? medicare.status.replace(/_/g, " ") : "Not recorded"}`)
    if (ledgers[0]) lines.push(`Last change: ${ledgers[0].item_metadata?.ledger?.changeType || "Recorded"}`)
    return {
      badge: `${attention} NEEDS ATTN`,
      sectionLabel: "BENEFITS & MEDICARE",
      subheading: "STATUS & DEADLINES",
      bigNumber: ss.length,
      footerTotal: ss.length > 0 ? { count: ss.length, label: ss.length === 1 ? "record" : "records" } : null,
      lines: detailsAllowed ? lines.slice(0, 3) : [`${actionNotices.length} notice(s) · ${tasksDue.length} open task(s)`, "Details hidden (Settings > Dashboard)"],
      emptyText: "No upcoming items",
    }
  }

  if (tileId === "secure-database") {
    const count = extras?.dbCount ?? 0
    return {
      badge: `${count} RECORDS`,
      sectionLabel: "CUSTOM DATABASES",
      subheading: "USER RECORDS",
      bigNumber: count,
      lines: hideAllDetails
        ? ["Details hidden"]
        : [count > 0 ? `${count} user record(s) saved` : "No user records yet (16 empty defaults ready)"],
      emptyText: "No user records yet",
    }
  }

  if (tileId === "type-app-dev-journal") {
    const cached = readDashboardAppSummary("app-dev-journal")
    const count = (extras?.journalCount && extras.journalCount > 0 ? extras.journalCount : null) ?? cached?.count ?? 0
    return {
      badge: cached?.badge || `${count} PROJECTS`,
      sectionLabel: "DEVELOPMENT LOG",
      subheading: cached ? `SUMMARY (${asOfLabel(cached.updatedAt)})` : "PROJECTS & REQUESTS",
      bigNumber: count,
      lines: hideAllDetails ? ["Details hidden"] : cached?.lines?.slice(0, 3) || ["Open to load project summary"],
      emptyText: "Open to load",
    }
  }

  if (tileId === "type-ag-tracker") {
    const cached = readDashboardAppSummary("ag-tracker")
    const count = cached?.count ?? 0
    return {
      badge: cached?.badge || `${count} ACCOUNTS`,
      sectionLabel: "AGENT QUOTAS",
      subheading: cached ? `STATUS (${asOfLabel(cached.updatedAt)})` : "LOCAL TRACKER",
      bigNumber: count,
      lines: hideAllDetails ? ["Details hidden"] : cached?.lines?.slice(0, 3) || ["Open to load account status"],
      emptyText: "Open to load",
    }
  }

  if (tileId === "type-gdft") {
    const cached = readDashboardAppSummary("gdft")
    const count = cached?.count ?? 0
    const badge = cached?.badge || "WORKOUTS"
    const badgeDuplicatesCount = count > 0 && badge.includes(String(count))
    return {
      badge,
      sectionLabel: "FITNESS & LIFTING",
      subheading: cached ? `RECENT (${asOfLabel(cached.updatedAt)})` : "GYM DAY FIT TRACKER",
      bigNumber: count,
      footerTotal: count > 0 && !badgeDuplicatesCount ? { count, label: count === 1 ? "workout" : "workouts" } : null,
      lines: hideAllDetails ? ["Details hidden"] : cached?.lines?.slice(0, 3) || ["Open to load workout summary"],
      emptyText: "Open to load",
    }
  }

  // ==================== CORE / QUICK TOOLS ====================
  if (tileId === "passwords") {
    const activeCount = countActiveVaultRecords(all)
    const archivedCount = countArchivedVaultRecords(all)
    return {
      badge: `${activeCount} RECORDS`,
      sectionLabel: "CREDENTIALS",
      subheading: "COUNTS ONLY (NO SECRETS)",
      bigNumber: activeCount,
      lines: detailsAllowed
        ? [
            archivedCount > 0 ? `${activeCount} active login(s) · ${archivedCount} archived` : `${activeCount} active login(s)`,
            "Never displays secrets on dashboard",
          ]
        : [`${activeCount} protected item(s)`, "Details hidden"],
      emptyText: "No vault items",
    }
  }

  if (tileId === "financial-cards") {
    const cards = all.filter((r) => r.type === "financial-card")
    const dueDates = cards
      .map((c) => ({ title: c.title, due: c.item_metadata?.dueDate || c.item_metadata?.paymentDueDate }))
      .filter((c) => c.due)
    return {
      badge: `${cards.length} CARDS`,
      sectionLabel: "PAYMENT CARDS",
      subheading: "CARD SUMMARY",
      bigNumber: cards.length,
      lines: detailsAllowed
        ? dueDates.length > 0
          ? dueDates.slice(0, 3).map((d) => `${d.title}: due ${fmtShortDate(d.due)}`)
          : [`${cards.length} saved card(s) (numbers hidden)`]
        : [`${cards.length} card(s) saved`, "Details hidden"],
      emptyText: "No cards saved",
    }
  }

  if (tileId === "type-subscriptions") {
    const subs = all.filter((r) => r.category === "Subscriptions" || r.type === "subscription")
    const allSubSources = collectLoadedSubscriptions(all)
    const renewingSoon = getRenewingSoonSubscriptions(allSubSources, 14)
    const due7 = renewingSoon.filter((s) => s.daysLeft <= 7)
    const totalCount = Math.max(subs.length, renewingSoon.length)
    const lines = renewingSoon.slice(0, 3).map((s) => s.label)
    if (renewingSoon.length > 3) {
      lines.push(`+${renewingSoon.length - 3} more`)
    }
    return {
      badge: `${due7.length} DUE 7D`,
      sectionLabel: "RECURRING BILLS",
      subheading: "CANCEL COUNTDOWN (14D)",
      bigNumber: totalCount,
      footerTotal: totalCount > 0 ? { count: totalCount, label: totalCount === 1 ? "subscription" : "subscriptions" } : null,
      renewingSoon,
      lines: hideAllDetails ? ["Details hidden"] : lines,
      emptyText: "No renewals in the next 14 days",
    }
  }

  if (tileId === "type-vehicles") {
    const vehicles = all.filter((r) => r.category === "Vehicles" || r.type === "vehicle")
    const vehicleDocs = all.filter(
      (r) => r.category === "Vehicle Documentation" || r.type === "vehicle-doc" || r.item_metadata?.is_vehicle_doc
    )
    const maintLogs = all.filter(
      (r) => r.category === "Vehicle Maintenance" || r.type === "maintenance-log" || r.item_metadata?.is_maintenance_log
    )
    const lines: string[] = []
    if (vehicles.length > 0) {
      lines.push(`${vehicles.length} ${vehicles.length === 1 ? "vehicle" : "vehicles"} saved`)
    }
    const dueCandidates: Array<{ label: string; iso: string }> = []
    for (const v of vehicles) {
      const regIso = v.item_metadata?.registrationExpiry || v.item_metadata?.registration_expiry || v.item_metadata?.expiryDate
      if (regIso) dueCandidates.push({ label: "Reg. due", iso: String(regIso).slice(0, 10) })
      const svcIso = v.item_metadata?.nextServiceDate || v.item_metadata?.next_service_date || v.item_metadata?.maintenanceDue
      if (svcIso) dueCandidates.push({ label: "Next service", iso: String(svcIso).slice(0, 10) })
    }
    for (const d of vehicleDocs) {
      const expIso = d.item_metadata?.expiryDate || d.item_metadata?.expirationDate || d.item_metadata?.dueDate
      if (expIso) dueCandidates.push({ label: "Reg. due", iso: String(expIso).slice(0, 10) })
    }
    for (const m of maintLogs) {
      const nextIso = m.item_metadata?.nextServiceDate || m.item_metadata?.nextDueDate || m.item_metadata?.dueDate
      if (nextIso) dueCandidates.push({ label: "Next service", iso: String(nextIso).slice(0, 10) })
    }
    const upcomingDue = dueCandidates
      .map((c) => ({ ...c, days: daysUntilDate(c.iso) }))
      .filter((c) => c.days !== null && c.days >= 0)
      .sort((a, b) => (a.days ?? 99999) - (b.days ?? 99999))[0]
    if (upcomingDue) {
      lines.push(`${upcomingDue.label}: ${fmtShortDate(upcomingDue.iso)}`)
    }
    return {
      badge: `${vehicles.length} ${vehicles.length === 1 ? "VEHICLE" : "VEHICLES"}`,
      sectionLabel: "FAMILY VEHICLE RECORDS",
      subheading: "VEHICLES & DUE DATES",
      bigNumber: vehicles.length,
      lines: hideAllDetails ? ["Details hidden"] : lines,
      emptyText: "No vehicles saved",
    }
  }

  if (tileId === "type-business") {
    const biz = all.filter((r) => r.category === "Business" || r.type === "business")
    return {
      badge: `${biz.length} ITEMS`,
      sectionLabel: "PROJECTS & CLIENTS",
      subheading: "RECENT BUSINESS",
      bigNumber: biz.length,
      lines: hideAllDetails ? ["Details hidden"] : biz.slice(0, 3).map((b) => b.title || "Business item"),
      emptyText: "No open business items",
    }
  }

  if (tileId === "type-digital-life") {
    const soc = all.filter((r) => r.category === "Digital Life" || r.type === "digital-life")
    return {
      badge: `${soc.length} ITEMS`,
      sectionLabel: "ONLINE & EVENTS",
      subheading: "LATEST ITEMS",
      bigNumber: soc.length,
      lines: hideAllDetails ? ["Details hidden"] : soc.slice(0, 3).map((s) => s.title || "Digital item"),
      emptyText: "No upcoming items",
    }
  }

  if (tileId === "type-diary") {
    const entries = all
      .filter((r) => r.category === "Diary" || r.type === "diary")
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    const thisWeek = entries.filter((e) => new Date(e.created_at || 0).getTime() >= weekAgo).length
    const lines = entries.length > 0 ? [`${thisWeek} entry(s) this week`, `Last entry: ${fmtShortDate(entries[0].created_at)}`] : []
    return {
      badge: `${thisWeek} THIS WK`,
      sectionLabel: "PERSONAL JOURNAL",
      subheading: "RECENT ACTIVITY",
      bigNumber: entries.length,
      footerTotal: entries.length > 0 ? { count: entries.length, label: entries.length === 1 ? "entry" : "entries" } : null,
      lines: hideAllDetails ? ["Details hidden"] : lines,
      emptyText: "No diary entries yet",
    }
  }

  if (tileId === "type-goals") {
    const goals = all.filter((r) => r.category === "Goals" || r.type === "goal")
    const active = goals.filter((g) => !g.item_metadata?.completed)
    const avg =
      active.length > 0
        ? Math.round(active.reduce((s, g) => s + Number(g.item_metadata?.progress || 0), 0) / active.length)
        : 0
    const lines = active.length > 0 ? [`${active.length} active goal(s)`, `Avg progress: ${avg}%`, active[0]?.title ? `Top: ${active[0].title}` : ""].filter(Boolean) : []
    return {
      badge: `${active.length} ACTIVE`,
      sectionLabel: "OBJECTIVES",
      subheading: "GOAL PROGRESS",
      bigNumber: goals.length,
      footerTotal: goals.length > 0 ? { count: goals.length, label: goals.length === 1 ? "total goal" : "total goals" } : null,
      lines: hideAllDetails ? ["Details hidden"] : lines.slice(0, 3),
      emptyText: "No active goals",
    }
  }

  if (tileId === "type-media") {
    // NEVER load thumbnails or media on the dashboard — counts only!
    const media = all.filter((r) => r.category === "Media" || r.type === "media")
    return {
      badge: `${media.length} FILES`,
      sectionLabel: "VISUAL VAULT",
      subheading: "COUNTS ONLY",
      bigNumber: media.length,
      lines: [`${media.length} saved media item(s)`, "Thumbnails load only when opened"],
      emptyText: "No media saved",
    }
  }

  if (tileId === "type-sticky-notes") {
    let count = 0
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("notes-storage")
        if (raw) {
          const parsed = JSON.parse(raw)
          const list = parsed?.state?.notes || parsed?.notes || []
          if (Array.isArray(list)) count = list.length
        }
      } catch {}
    }
    return {
      badge: `${count} NOTES`,
      sectionLabel: "QUICK NOTES",
      subheading: "STICKY BOARD",
      bigNumber: count,
      lines: hideAllDetails ? ["Details hidden"] : [count > 0 ? `${count} sticky note(s) pinned` : "No sticky notes yet"],
      emptyText: "No sticky notes yet",
    }
  }

  if (tileId === "type-secure-notes") {
    const notes = all.filter(
      (r) =>
        (r.type === "note" || r.type === "secure-note") &&
        r.category !== "Social Security" &&
        !r.item_metadata?.ssKind &&
        r.category !== "Subscriptions"
    )
    return {
      badge: `${notes.length} NOTES`,
      sectionLabel: "SECURE VAULT",
      subheading: "ENCRYPTED NOTES",
      bigNumber: notes.length,
      lines: [`${notes.length} secure note(s)`, "Content hidden on dashboard"],
      emptyText: "No secure notes",
    }
  }

  if (tileId === "type-budget" || tileId === "type-bills" || tileId === "type-assets") {
    const matchers: Record<string, (r: any) => boolean> = {
      "type-budget": (r) => r.category === "Budget" || r.type === "budget",
      "type-bills": (r) => r.category === "Bills" || r.type === "bill",
      "type-assets": (r) => r.category === "Assets" || r.type === "asset",
    }
    const items = all.filter(matchers[tileId])
    return {
      badge: `${items.length} ITEMS`,
      sectionLabel: tileId === "type-bills" ? "BILL TRACKER" : tileId === "type-assets" ? "NET WORTH" : "BUDGET",
      subheading: "SUMMARY",
      bigNumber: items.length,
      lines: hideAllDetails ? ["Details hidden"] : items.slice(0, 3).map((x) => x.title || "Item"),
      emptyText: "No items yet",
    }
  }

  if (tileId === "type-habits") {
    const habits = all.filter((r) => r.type === "habit" || r.category === "Habits")
    return {
      badge: `${habits.length} HABITS`,
      sectionLabel: "DAILY ROUTINES",
      subheading: "HABIT STACK",
      bigNumber: habits.length,
      lines: hideAllDetails ? ["Details hidden"] : habits.slice(0, 3).map((h) => h.title || "Habit"),
      emptyText: "No habits added",
    }
  }

  if (tileId === "type-clients") {
    const clients = all.filter((r) => r.category === "Client Records" || r.type === "client")
    return {
      badge: `${clients.length} CLIENTS`,
      sectionLabel: "DIRECTORY",
      subheading: "CLIENT RECORDS",
      bigNumber: clients.length,
      lines: hideAllDetails ? ["Details hidden"] : clients.slice(0, 3).map((c) => c.title || "Client"),
      emptyText: "No clients saved",
    }
  }

  if (tileId === "todo") {
    const open = extras?.todoOpenCount ?? 0
    return {
      badge: `${open} OPEN`,
      sectionLabel: "TASKS & LISTS",
      subheading: "TODAY & UPCOMING",
      bigNumber: open,
      lines: [
        open > 0 ? `${open} open task${open === 1 ? "" : "s"}` : "All caught up!",
        "Lists, subtasks, due dates & reminders",
      ],
      emptyText: "Open ToDo",
    }
  }

  if (tileId === "contacts") {
    const cCount = extras?.contactsCount ?? 0
    return {
      badge: `${cCount} CONTACTS`,
      sectionLabel: "PEOPLE & BUSINESSES",
      subheading: "PRIVATE ADDRESS BOOK",
      bigNumber: cCount,
      lines: [
        cCount > 0 ? `${cCount} active contact${cCount === 1 ? "" : "s"} (excludes Trash)` : "No contacts added yet",
        "Import Google/Outlook CSV, vCard, JSON",
      ],
      emptyText: "Open Contacts",
    }
  }

  if (tileId === "security-audit") {
    const pw = all.filter((r) => r.type === "password")
    return {
      badge: `${pw.length} LOGINS`,
      sectionLabel: "VAULT HEALTH",
      subheading: "SECURITY AUDIT",
      bigNumber: pw.length,
      lines: [`${pw.length} login(s) monitored`, "Open to run password health audit"],
      emptyText: "Open to audit",
    }
  }

  if (tileId === "home-automation") {
    const homeItems = readCachedHomeAutomationItems()
    const devCount = homeItems.filter((i) => i.kind === "device").length
    const sceneCount = homeItems.filter((i) => i.kind === "scene").length
    const due = getHomeMaintenanceDueItems(homeItems, 14)
    const lines = hideAllDetails
      ? ["Details hidden"]
      : [
          `${devCount} device${devCount === 1 ? "" : "s"} · ${sceneCount} scene${sceneCount === 1 ? "" : "s"}`,
          due.length > 0 ? `${due.length} maintenance/warranty due soon` : "No maintenance due within 14d",
        ]
    return {
      badge: `${devCount} ${devCount === 1 ? "DEVICE" : "DEVICES"}`,
      sectionLabel: "SMART DEVICES",
      subheading: "DEVICES, SCENES & CARE",
      bigNumber: devCount,
      lines,
      emptyText: "Open Home Automation",
    }
  }

  if (tileId === "memories") {
    const cached = readCachedShowcase("memories")
    const count = cached?.items.length ?? 0
    const colCount = cached?.collections.length ?? 0
    return {
      badge: `${count} ${count === 1 ? "MEMORY" : "MEMORIES"}`,
      sectionLabel: "VIDEOS & ALBUMS",
      subheading: "PRIVATE FAMILY MEMORIES",
      bigNumber: count,
      lines: hideAllDetails
        ? ["Details hidden"]
        : [
            count > 0
              ? `${count} item${count === 1 ? "" : "s"} · ${colCount} album${colCount === 1 ? "" : "s"}`
              : "Open Memories to view or add links",
            "Loads directly from Google Drive, Photos & YouTube",
          ],
      emptyText: "Open Memories",
    }
  }

  if (tileId === "paintings") {
    const cached = readCachedShowcase("paintings")
    const count = cached?.items.length ?? 0
    const colCount = cached?.collections.length ?? 0
    return {
      badge: `${count} ${count === 1 ? "PAINTING" : "PAINTINGS"}`,
      sectionLabel: "ART GALLERY",
      subheading: "YOUTUBE PAINTING SHOWCASE",
      bigNumber: count,
      lines: hideAllDetails
        ? ["Details hidden"]
        : [
            count > 0
              ? `${count} painting${count === 1 ? "" : "s"} · ${colCount} playlist${colCount === 1 ? "" : "s"}`
              : "Open Paintings to browse gallery",
            "Lightbox, Slideshow & fullscreen Showcase mode",
          ],
      emptyText: "Open Paintings",
    }
  }

  // type-travel
  const trips = all
    .filter((r) => r.category === "Travel" || r.type === "travel")
    .sort((a, b) => String(a.item_metadata?.startDate || "9999").localeCompare(String(b.item_metadata?.startDate || "9999")))
  const nextTrip = trips.find((t) => {
    const d = daysUntilDate(String(t.item_metadata?.startDate || "").slice(0, 10))
    return d === null || d >= 0
  })
  const days = nextTrip ? daysUntilDate(String(nextTrip.item_metadata?.startDate || "").slice(0, 10)) : null
  const lines = nextTrip
    ? [`Next: ${nextTrip.title}${days !== null ? ` (in ${days}d)` : ""}`, `${trips.length} trip(s) saved`]
    : []
  return {
    badge: `${trips.length} ${trips.length === 1 ? "TRIP" : "TRIPS"}`,
    sectionLabel: "ITINERARY",
    subheading: "UPCOMING TRAVEL",
    bigNumber: trips.length,
    lines: hideAllDetails ? ["Details hidden"] : lines,
    emptyText: "No upcoming trips",
  }
}
