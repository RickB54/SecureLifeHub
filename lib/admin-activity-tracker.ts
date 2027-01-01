import { supabase } from "./supabase"
import { APP_ACCESS_CATALOG } from "./user-app-access"
import { recordSyncStatus } from "./sync-status-registry"

export const NEW_USER_EXCLUDED_APP_IDS = [
  "type-app-dev-journal",
  "type-social-security",
  "type-ag-tracker",
  "memories",
] as const

export function getDefaultNewUserAllowedAppIds(): string[] {
  const excluded = new Set<string>(NEW_USER_EXCLUDED_APP_IDS)
  return APP_ACCESS_CATALOG.map((a) => a.id).filter((id) => !excluded.has(id))
}

export const ADMIN_PANEL_OWNER_EMAIL = "rberube54@gmail.com"
export const ADMIN_PANEL_BUILD = "e9713cd"

export const FLAGS_CACHE_KEY = "slh_admin_flags_v1"
export const NOTES_CACHE_KEY = "slh_user_notes_cache_v1"
export const SESSION_LOGGED_KEY = "slh_user_session_logged_v1"
export const SUMMARY_CACHE_KEY = "slh_admin_summary_cache_v1"
export const DETAIL_CACHE_PREFIX = "slh_admin_detail_v1_"
export const PANEL_OPEN_LS_KEY = "slh_admin_panel_open_v1"
export const PANEL_EGRESS_LS_KEY = "slh_admin_panel_egress_v1"
export const DISPLAY_PREFS_LS_KEY = "slh_admin_display_prefs_v1"

export const FLAGS_TTL_MS = 30 * 60 * 1000 // 30 minutes
export const NOTES_TTL_MS = 30 * 60 * 1000 // 30 minutes
export const FLUSH_INTERVAL_MS = 60 * 1000 // 1 minute (one-shot timeout only when dirty)
export const DAILY_COUNTERS_LS_PREFIX = "slh_act_daily_v1_"
export const SUMMARY_THROTTLE_MS = 60 * 1000 // 60 seconds

export const QUICK_NOTE_TEMPLATES = [
  "Your stored data is getting large. Please clear what you no longer need.",
  "You're close to your storage limit.",
  "Welcome to the app! Tell me if anything is confusing.",
] as const

export const EGRESS_WARNING_NOTE =
  "Your data use is getting high. Please avoid repeatedly opening large files or reports."

export const ADMIN_DISPLAY_PREFS_EVENT = "slh-admin-display-prefs-changed"

export const WHY_THESE_NUMBERS_TEXT =
  "Your free plan has two limits to protect: 500 MB of stored data and 5 GB of data sent out per month. Divided among 10 people with room to spare: 25 MB stored and 300 MB of monthly data use per user. You get an early warning at 50% (12.5 MB stored, 150 MB egress), then again at 75% and 90%. Text like notes, contacts and medications stays small for a long time. What can push someone over the limit is photos or file uploads, very large pasted notes or long histories, and repeatedly reopening large reports or files, which is the main cause of high data use. Each limit can be changed per user. The old defaults (50 MB and 500 MB) are too high for 10 users, since 10 users at 50 MB would fill the whole database."

export type AdminNoteKind = "warning" | "info" | "welcome" | "freeform"

export function getFriendlyNameFromEmail(email?: string | null): string {
  const local = String(email || "").split("@")[0] || ""
  const first = local.split(/[._+-]/)[0] || ""
  const cleaned = first.replace(/[^a-zA-Z0-9]/g, "")
  if (!cleaned) return "there"
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase()
}

export function buildFriendlyWarningTemplates(email?: string | null): {
  id: string
  label: string
  kind: AdminNoteKind
  severity: "warning" | "info"
  text: string
}[] {
  const name = getFriendlyNameFromEmail(email)
  return [
    {
      id: "egress",
      label: "Data use (egress)",
      kind: "warning",
      severity: "warning",
      text: `Hi ${name}! Quick friendly heads-up from Rick. The app is using a bit more data on your account than usual, so you're getting close to the free usage limit we share. Nothing is wrong and you can keep using everything. To help keep things running smoothly for everyone, please avoid reopening large reports or files over and over, and delete notes or items you no longer need. Thank you, and let me know if you have any questions!`,
    },
    {
      id: "storage",
      label: "Storage size",
      kind: "warning",
      severity: "warning",
      text: `Hi ${name}! Your saved data is getting large. When you have a minute, please clear out anything you no longer need. Thanks for helping keep the app running well for everyone!`,
    },
    {
      id: "welcome",
      label: "Gentle welcome check-in",
      kind: "welcome",
      severity: "info",
      text: `Hi ${name}! Thanks for using the app. If anything is confusing or not working for you, tell me and I'll help.`,
    },
    {
      id: "freeform",
      label: "Freeform / blank",
      kind: "freeform",
      severity: "info",
      text: "",
    },
  ]
}

export function buildMailtoHref(email: string, subject: string, body: string): string {
  const qs = `subject=${encodeURIComponent(subject || "")}&body=${encodeURIComponent(body || "")}`
  return `mailto:${encodeURIComponent((email || "").trim())}?${qs}`
}

export function formatDateTimeLocal(iso?: string | null): string {
  if (!iso) return "never"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleString()
}

export function formatRelativeHint(iso?: string | null, nowMs: number = Date.now()): string {
  if (!iso) return ""
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ""
  const diffSec = Math.max(0, Math.floor((nowMs - t) / 1000))
  if (diffSec < 60) return "just now"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 48) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

export function computePlannedUsersMath(plannedUsers: number, dataMb: number, egressMb: number): {
  totalDbMb: number
  dbPct: number
  totalEgressGb: number
  egressPct: number
  dbLine: string
  egressLine: string
} {
  const users = Math.max(1, Math.round(plannedUsers || 10))
  const totalDbMb = users * dataMb
  const dbPct = Math.round((totalDbMb / 500) * 100)
  const totalEgressGb = (users * egressMb) / 1000
  const egressPct = Math.round((totalEgressGb / 5) * 100)
  return {
    totalDbMb,
    dbPct,
    totalEgressGb,
    egressPct,
    dbLine: `${users} users x ${dataMb} MB = ${totalDbMb} MB of your 500 MB database (${dbPct}%)`,
    egressLine: `${users} users x ${egressMb} MB = ${Number(totalEgressGb.toFixed(2))} GB of your 5 GB egress (${egressPct}%)`,
  }
}

export function formatReceiptText(opts: {
  email: string
  sentAt: string
  kind: string
  message: string
}): string {
  const when = (() => {
    try {
      return new Date(opts.sentAt).toLocaleString()
    } catch {
      return opts.sentAt
    }
  })()
  return `Receipt — To: ${opts.email} | Time: ${when} | Kind: ${opts.kind} | Message: ${opts.message}`
}

export interface AdminSentNoteRow {
  id: string
  to_user_id: string
  to_email: string
  message: string
  severity: string
  kind: string
  trigger_reason: string | null
  created_at: string
  delivered_at: string | null
  read_at: string | null
  dismissed_at: string | null
  notify_admin_on_read: boolean
}

export function findRecentWarningOfKind(
  notes: AdminSentNoteRow[],
  userId: string,
  kind: AdminNoteKind,
  nowMs: number = Date.now(),
  days: number = 7
): AdminSentNoteRow | null {
  // 7-day repeat guard applies to warning kinds only, never freeform/welcome/info
  if (kind !== "warning") return null
  const cutoff = nowMs - days * 86400000
  for (const n of notes || []) {
    if (n.to_user_id !== userId) continue
    if ((n.kind || n.severity) !== "warning") continue
    const t = Date.parse(n.created_at)
    if (Number.isFinite(t) && t >= cutoff) return n
  }
  return null
}

export const SENT_NOTES_CACHE_KEY = "slh_admin_sent_notes_v1"

export interface AdminPanelFlags {
  monitoring_enabled: boolean
  collect_usage: boolean
  notes_enabled: boolean
}

export interface AdminPanelSettingsRow extends AdminPanelFlags {
  id: number
  mode: "on_demand" | "live"
  daily_check_cap: number
  checks_today: number
  checks_day: string
  last_check_at: string | null
  last_summary_at: string | null
  soft_limit_data_mb: number
  soft_limit_egress_mb: number
  plan_egress_gb: number
  inactive_days: number
  updated_at: string
}

export interface AdminDisplayPrefs {
  softLimitDataMb: number
  softLimitEgressMb: number
  plannedUsers: number
  limitsMigratedV2: boolean
  inactiveDays: number
  warnPct: number
  egressWarnPct: number
  egressAmberPct: number
  egressRedPct: number
  includeTestInTotals: boolean
  hideTestAccounts: boolean
  testGroupOpen: boolean
  repeatGuardEnabled: boolean
  defaultNotifyAdmin: boolean
  mailtoSubject: string
  showRelativeHints: boolean
  defaultCollapsed: boolean
  newUserDefaultMode: "all" | "selected"
  newUserAllowedAppIds: string[]
  requirePasswordChangeOnTemp: boolean
  showDeleteUser: boolean
  allowInvites: boolean
  lastPruneAt?: string | null
  lastCleanupAt?: string | null
  perUserLimits: Record<string, { dataMb?: number; egressMb?: number }>
}

export interface AdminUserSummaryRow {
  user_id: string
  email: string
  created_at: string
  last_sign_in_at: string | null
  confirmed: boolean
  total_size_kb: number
  app_counts: Record<string, number>
  est_egress_7d_kb: number
  est_egress_30d_kb: number
  device_types: string[]
  top_apps: string[]
  unread_replies: number
  is_test?: boolean
  label?: string | null
  last_warning_at?: string | null
  last_warning_read_at?: string | null
  disabled_app_ids?: string[]
  provider?: string
  disabled?: boolean
  invited?: boolean
  must_change_password?: boolean
  admin_notes?: string | null
}

export interface AdminAuditLogRow {
  id: string
  at: string
  action: string
  target_user_id: string | null
  target_email: string | null
  detail: string | null
  ok: boolean
}

export type AdminAccountActionName =
  | "set_temp_password"
  | "create_user"
  | "sign_out_everywhere"
  | "disable_account"
  | "enable_account"
  | "confirm_email"
  | "resend_confirmation"
  | "invite_user"
  | "delete_user"

export interface EgressWarningResult {
  level: "none" | "warn" | "amber" | "red"
  pct: number
  projected30dPct: number
  messages: string[]
}

export interface TestDataCounts {
  test_users: number
  daily_rows: number
  session_rows: number
  note_rows: number
  size_cache_rows: number
}

export interface AdminUserDetailData {
  egress_by_day: { day: string; egress_kb: number }[]
  opens_by_app: { app_id: string; opens: number; writes?: number; egress_kb: number; last_day: string }[]
  size_by_app_kb: Record<string, number>
  recent_sessions: { started_at: string; device_type: string; app_build: string }[]
  prev_7d_egress_kb: number
  last_7d_egress_kb: number
}

export interface AdminRecentActivityRow {
  user_id: string
  day: string
  app_id: string
  opens: number
  est_egress_kb: number
  writes: number
  updated_at: string
}

export interface UserNoteRow {
  id: string
  message: string
  severity: "info" | "warning" | "important"
  created_at: string
  created_by?: "admin" | "user"
  read_at?: string | null
  dismissed_at?: string | null
}

export interface PanelEgressStats {
  sessionBytes: number
  day: string
  dayBytes: number
  month: string
  monthBytes: number
}

export interface CachedSummary {
  asOf: string
  rows: AdminUserSummaryRow[]
}

export type UserStatusChip = "Active" | "Inactive 30d+" | "Unconfirmed" | "Near limit"

export function isAdminPanelEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase() === ADMIN_PANEL_OWNER_EMAIL
}

export function isLikelyTestEmail(email?: string | null): boolean {
  const e = String(email || "").trim().toLowerCase()
  if (!e) return false
  if (/@(example\.com|test\.com|invalid)$/.test(e)) return true
  return e.includes("test") || e.includes("synthetic") || e.includes("demo")
}

export function isTestUserRow(u: AdminUserSummaryRow): boolean {
  return typeof u.is_test === "boolean" ? u.is_test : isLikelyTestEmail(u.email)
}

export function getDefaultAdminDisplayPrefs(): AdminDisplayPrefs {
  return {
    softLimitDataMb: 25,
    softLimitEgressMb: 300,
    plannedUsers: 10,
    limitsMigratedV2: true,
    inactiveDays: 30,
    warnPct: 80,
    egressWarnPct: 50,
    egressAmberPct: 75,
    egressRedPct: 90,
    includeTestInTotals: false,
    hideTestAccounts: false,
    testGroupOpen: false,
    repeatGuardEnabled: true,
    defaultNotifyAdmin: false,
    mailtoSubject: "Message from SecureLifeHub",
    showRelativeHints: true,
    defaultCollapsed: true,
    newUserDefaultMode: "selected",
    newUserAllowedAppIds: getDefaultNewUserAllowedAppIds(),
    requirePasswordChangeOnTemp: true,
    showDeleteUser: false,
    allowInvites: true,
    lastPruneAt: null,
    lastCleanupAt: null,
    perUserLimits: {},
  }
}

export function migrateAdminDisplayPrefs(raw: any): AdminDisplayPrefs {
  const defaults = getDefaultAdminDisplayPrefs()
  if (!raw || typeof raw !== "object") return defaults
  const merged: AdminDisplayPrefs = {
    ...defaults,
    ...raw,
    perUserLimits: raw.perUserLimits && typeof raw.perUserLimits === "object" ? raw.perUserLimits : {},
  }
  if (!raw.limitsMigratedV2) {
    if (merged.softLimitDataMb === 50) merged.softLimitDataMb = 25
    if (merged.softLimitEgressMb === 500) merged.softLimitEgressMb = 300
    merged.limitsMigratedV2 = true
  }
  return merged
}

export function getDefaultFlags(): AdminPanelFlags {
  return {
    monitoring_enabled: true,
    collect_usage: true,
    notes_enabled: true,
  }
}

export function detectDeviceType(): "phone" | "tablet" | "desktop" {
  if (typeof window === "undefined") return "desktop"
  const w = window.innerWidth
  if (w < 640) return "phone"
  if (w < 1024) return "tablet"
  return "desktop"
}

export function shouldRefreshByTtl(savedAtMs: number | null | undefined, nowMs: number, ttlMs: number): boolean {
  if (!savedAtMs || !Number.isFinite(savedAtMs)) return true
  return nowMs - savedAtMs >= ttlMs
}

export function shouldFlushActivity(lastFlushMs: number, nowMs: number, dirty: boolean): boolean {
  if (!dirty) return false
  return nowMs - lastFlushMs >= FLUSH_INTERVAL_MS
}

export function inferAppIdFromUrl(url: string): string {
  const m = String(url || "").match(/\/rest\/v1\/(?:rpc\/)?([a-zA-Z0-9_]+)/)
  if (!m) return "app"
  const raw = m[1].toLowerCase()
  if (raw.includes("health") || raw.includes("med") || raw.includes("pillbox") || raw.includes("appointment")) return "health"
  if (raw.includes("vault") || raw.includes("password") || raw.includes("folder")) return "vault"
  if (raw.includes("calendar")) return "calendar"
  if (raw.includes("journal") || raw.includes("ag_")) return "dev_journal"
  if (raw.includes("subscription")) return "subscriptions"
  if (raw.includes("budget") || raw.includes("finance") || raw.includes("card")) return "finance"
  if (raw.includes("todo") || raw.includes("task")) return "todo"
  if (raw.includes("home_automation") || raw.includes("home_info")) return "home_automation"
  if (raw.includes("contact")) return "contacts"
  if (raw.includes("diary")) return "diary"
  if (raw.includes("travel") || raw.includes("vehicle")) return "travel"
  if (raw.includes("sticky") || raw.includes("note")) return "notes"
  if (raw.includes("goal")) return "goals"
  if (raw.includes("social")) return "social_security"
  if (raw.includes("media")) return "media"
  return raw.slice(0, 24)
}

export function estimatePayloadBytes(payload: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(payload ?? "")).byteLength
  } catch {
    return 0
  }
}

export function getUserEffectiveLimits(userId: string, prefs: AdminDisplayPrefs): { dataMb: number; egressMb: number } {
  const ov = prefs.perUserLimits[userId] || {}
  return {
    dataMb: ov.dataMb && ov.dataMb > 0 ? ov.dataMb : prefs.softLimitDataMb,
    egressMb: ov.egressMb && ov.egressMb > 0 ? ov.egressMb : prefs.softLimitEgressMb,
  }
}

export function computeEgressWarning(
  user: AdminUserSummaryRow,
  prefs: AdminDisplayPrefs
): EgressWarningResult {
  const limits = getUserEffectiveLimits(user.user_id, prefs)
  const limitMb = Math.max(1, limits.egressMb)
  const pct = (user.est_egress_30d_kb / 1024 / limitMb) * 100
  const projected30dKb = (user.est_egress_7d_kb / 7) * 30
  const projected30dPct = (projected30dKb / 1024 / limitMb) * 100
  const messages: string[] = []
  let level: "none" | "warn" | "amber" | "red" = "none"

  if (pct >= prefs.egressRedPct) {
    level = "red"
    messages.push(`Egress 30d at ${Math.round(pct)}% of limit (critical)`)
  } else if (pct >= prefs.egressAmberPct) {
    level = "amber"
    messages.push(`Egress 30d at ${Math.round(pct)}% of limit (high)`)
  } else if (pct >= prefs.egressWarnPct) {
    level = "warn"
    messages.push(`Egress 30d at ${Math.round(pct)}% of limit`)
  }

  if (projected30dPct > 100) {
    if (level === "none") level = "amber"
    messages.push(`7d pace projects ${Math.round(projected30dPct)}% of 30d limit`)
  }

  return { level, pct, projected30dPct, messages }
}

export function isDisplayableAdminAppId(appId?: string | null): boolean {
  const key = String(appId || "").trim().toLowerCase()
  if (!key) return false
  if (key.startsWith("admin_") || key === "admin") return false
  return true
}

export function dedupeAppsByOpens(
  list: { app_id: string; opens: number; writes?: number; egress_kb: number; last_day: string }[]
): { app_id: string; opens: number; writes: number; egress_kb: number; last_day: string }[] {
  const map = new Map<string, { app_id: string; opens: number; writes: number; egress_kb: number; last_day: string }>()
  for (const row of list || []) {
    const key = String(row.app_id || "").trim().toLowerCase()
    if (!isDisplayableAdminAppId(key)) continue
    const prev = map.get(key)
    if (!prev) {
      map.set(key, { ...row, writes: row.writes || 0 })
    } else {
      prev.opens += row.opens || 0
      prev.writes += row.writes || 0
      prev.egress_kb += row.egress_kb || 0
      if (row.last_day > prev.last_day) prev.last_day = row.last_day
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const dayCmp = String(b.last_day || "").localeCompare(String(a.last_day || ""))
    if (dayCmp !== 0) return dayCmp
    return (b.opens || 0) - (a.opens || 0)
  })
}

export function summarizeTestAccountsByApp(
  testUsers: AdminUserSummaryRow[]
): { app_id: string; count: number; emails: string[] }[] {
  const map = new Map<string, Set<string>>()
  for (const u of testUsers) {
    const apps = new Set([...(u.top_apps || []), ...Object.keys(u.app_counts || {})])
    for (const rawApp of apps) {
      const app = String(rawApp || "").trim()
      if (!app) continue
      if (!map.has(app)) map.set(app, new Set())
      map.get(app)!.add(u.email)
    }
  }
  return Array.from(map.entries())
    .map(([app_id, set]) => ({ app_id, count: set.size, emails: Array.from(set) }))
    .sort((a, b) => b.count - a.count)
}

export function computeUserWarnings(
  user: AdminUserSummaryRow,
  prefs: AdminDisplayPrefs,
  detail?: AdminUserDetailData | null,
  nowMs: number = Date.now()
): string[] {
  const warnings: string[] = []
  const limits = getUserEffectiveLimits(user.user_id, prefs)
  const dataPct = limits.dataMb > 0 ? (user.total_size_kb / 1024 / limits.dataMb) * 100 : 0

  if (dataPct >= prefs.warnPct) {
    warnings.push(`Data size ${Math.round(dataPct)}% of limit`)
  }
  const ew = computeEgressWarning(user, prefs)
  warnings.push(...ew.messages)
  if (detail && detail.prev_7d_egress_kb > 0 && detail.last_7d_egress_kb >= detail.prev_7d_egress_kb * 3) {
    const ratio = (detail.last_7d_egress_kb / detail.prev_7d_egress_kb).toFixed(1)
    warnings.push(`Egress rose ${ratio}x vs last week`)
  }
  if (!user.confirmed) {
    warnings.push("Never confirmed email")
  }
  if (user.last_sign_in_at) {
    const days = Math.floor((nowMs - Date.parse(user.last_sign_in_at)) / 86400000)
    if (Number.isFinite(days) && days >= prefs.inactiveDays) {
      warnings.push(`No sign-in for ${days} days`)
    }
  } else {
    warnings.push("Never signed in")
  }
  return warnings
}

export function computeUserStatus(
  user: AdminUserSummaryRow,
  prefs: AdminDisplayPrefs,
  nowMs: number = Date.now()
): UserStatusChip {
  if (!user.confirmed) return "Unconfirmed"
  const limits = getUserEffectiveLimits(user.user_id, prefs)
  const dataPct = limits.dataMb > 0 ? (user.total_size_kb / 1024 / limits.dataMb) * 100 : 0
  const egressPct = limits.egressMb > 0 ? (user.est_egress_30d_kb / 1024 / limits.egressMb) * 100 : 0
  if (dataPct >= prefs.warnPct || egressPct >= prefs.warnPct) return "Near limit"
  if (!user.last_sign_in_at) return "Inactive 30d+"
  const days = Math.floor((nowMs - Date.parse(user.last_sign_in_at)) / 86400000)
  if (Number.isFinite(days) && days >= prefs.inactiveDays) return "Inactive 30d+"
  return "Active"
}

export function formatKb(kb: number): string {
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(2)} GB`
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`
  return `${Math.max(0, Math.round(kb))} KB`
}

// ---------- Local storage helpers (SSR-safe) ----------

function todayKey(): string {
  return new Date().toISOString().slice(0, 10)
}

function monthKey(): string {
  return new Date().toISOString().slice(0, 7)
}

let sessionPanelBytes = 0

export function loadPanelEgressStats(): PanelEgressStats {
  const day = todayKey()
  const month = monthKey()
  if (typeof window === "undefined") {
    return { sessionBytes: sessionPanelBytes, day, dayBytes: 0, month, monthBytes: 0 }
  }
  try {
    const raw = JSON.parse(localStorage.getItem(PANEL_EGRESS_LS_KEY) || "{}")
    const dayBytes = raw.day === day ? Number(raw.dayBytes || 0) : 0
    const monthBytes = raw.month === month ? Number(raw.monthBytes || 0) : 0
    return { sessionBytes: sessionPanelBytes, day, dayBytes, month, monthBytes }
  } catch {
    return { sessionBytes: sessionPanelBytes, day, dayBytes: 0, month, monthBytes: 0 }
  }
}

export function recordPanelEgressBytes(bytes: number): PanelEgressStats {
  const safe = Math.max(0, Math.round(bytes || 0))
  sessionPanelBytes += safe
  const curr = loadPanelEgressStats()
  const next: PanelEgressStats = {
    sessionBytes: sessionPanelBytes,
    day: curr.day,
    dayBytes: curr.dayBytes + safe,
    month: curr.month,
    monthBytes: curr.monthBytes + safe,
  }
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(PANEL_EGRESS_LS_KEY, JSON.stringify({ day: next.day, dayBytes: next.dayBytes, month: next.month, monthBytes: next.monthBytes }))
    } catch {}
  }
  return next
}

export function loadAdminDisplayPrefs(): AdminDisplayPrefs {
  if (typeof window === "undefined") return getDefaultAdminDisplayPrefs()
  try {
    const raw = JSON.parse(localStorage.getItem(DISPLAY_PREFS_LS_KEY) || "null")
    const migrated = migrateAdminDisplayPrefs(raw)
    if (raw && !raw.limitsMigratedV2) {
      localStorage.setItem(DISPLAY_PREFS_LS_KEY, JSON.stringify(migrated))
    }
    return migrated
  } catch {
    return getDefaultAdminDisplayPrefs()
  }
}

export function saveAdminDisplayPrefs(prefs: AdminDisplayPrefs): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(DISPLAY_PREFS_LS_KEY, JSON.stringify(prefs))
    window.dispatchEvent(new CustomEvent(ADMIN_DISPLAY_PREFS_EVENT, { detail: prefs }))
  } catch {}
}

export function loadCachedAdminSummary(): CachedSummary | null {
  if (typeof window === "undefined") return null
  try {
    const raw = JSON.parse(localStorage.getItem(SUMMARY_CACHE_KEY) || "null")
    if (raw && Array.isArray(raw.rows) && typeof raw.asOf === "string") return raw
  } catch {}
  return null
}

export function saveCachedAdminSummary(summary: CachedSummary): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(SUMMARY_CACHE_KEY, JSON.stringify(summary))
  } catch {}
}

export function loadCachedUserDetail(userId: string): AdminUserDetailData | null {
  if (typeof window === "undefined") return null
  try {
    const raw = JSON.parse(sessionStorage.getItem(DETAIL_CACHE_PREFIX + userId) || "null")
    if (raw && Array.isArray(raw.recent_sessions)) return raw
  } catch {}
  return null
}

export function saveCachedUserDetail(userId: string, data: AdminUserDetailData): void {
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(DETAIL_CACHE_PREFIX + userId, JSON.stringify(data))
  } catch {}
}

export function clearCachedUserDetails(): void {
  if (typeof window === "undefined") return
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i)
      if (k && k.startsWith(DETAIL_CACHE_PREFIX)) sessionStorage.removeItem(k)
    }
  } catch {}
}

// ---------- In-memory per-app activity accumulator ----------

interface AppCounter {
  opens: number
  bytes: number
  writes: number
}

const activityState: {
  userId: string | null
  day: string
  active: boolean
  dirty: boolean
  lastFlushMs: number
  counters: Record<string, AppCounter>
  timerId: number | null
  listenersAttached: boolean
} = {
  userId: null,
  day: "",
  active: false,
  dirty: false,
  lastFlushMs: 0,
  counters: {},
  timerId: null,
  listenersAttached: false,
}

function dailyCountersKey(userId: string, day: string): string {
  return `${DAILY_COUNTERS_LS_PREFIX}${userId}_${day}`
}

function loadDailyCounters(userId: string, day: string): Record<string, AppCounter> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(dailyCountersKey(userId, day)) || "null")
    if (raw && typeof raw === "object") return raw as Record<string, AppCounter>
  } catch {}
  return {}
}

function saveDailyCounters(userId: string, day: string, counters: Record<string, AppCounter>): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(dailyCountersKey(userId, day), JSON.stringify(counters))
  } catch {}
}

function scheduleFlush(): void {
  if (typeof window === "undefined" || activityState.timerId !== null) return
  activityState.timerId = window.setTimeout(() => {
    activityState.timerId = null
    if (activityState.dirty) {
      void flushUserActivity(false)
    }
  }, FLUSH_INTERVAL_MS)
}

function clearScheduledFlush(): void {
  if (typeof window !== "undefined" && activityState.timerId !== null) {
    window.clearTimeout(activityState.timerId)
    activityState.timerId = null
  }
}

export function resetActivityTrackingState(): void {
  clearScheduledFlush()
  activityState.userId = null
  activityState.day = ""
  activityState.active = false
  activityState.dirty = false
  activityState.counters = {}
}

function bumpCounter(appId: string, delta: Partial<AppCounter>): void {
  if (!activityState.active || !activityState.userId) return
  const day = todayKey()
  if (activityState.day !== day) {
    activityState.day = day
    activityState.counters = loadDailyCounters(activityState.userId, day)
  }
  const key = (appId || "app").slice(0, 32)
  const curr = activityState.counters[key] || { opens: 0, bytes: 0, writes: 0 }
  curr.opens += delta.opens || 0
  curr.bytes += delta.bytes || 0
  curr.writes += delta.writes || 0
  activityState.counters[key] = curr
  activityState.dirty = true
  saveDailyCounters(activityState.userId, day, activityState.counters)
  scheduleFlush()
}

export function recordAppOpen(appId: string): void {
  bumpCounter(appId, { opens: 1 })
}

export async function fetchAdminFlagsOnce(force = false): Promise<AdminPanelFlags> {
  if (typeof window === "undefined") return getDefaultFlags()
  const now = Date.now()
  if (!force) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(FLAGS_CACHE_KEY) || "null")
      if (cached && cached.flags && !shouldRefreshByTtl(cached.fetchedAt, now, FLAGS_TTL_MS)) {
        return cached.flags as AdminPanelFlags
      }
    } catch {}
  }

  try {
    const { data, error } = await supabase.rpc("get_admin_panel_flags")
    if (error || !data) return getDefaultFlags()
    const row = Array.isArray(data) ? data[0] : data
    const flags: AdminPanelFlags = {
      monitoring_enabled: row?.monitoring_enabled !== false,
      collect_usage: row?.collect_usage !== false,
      notes_enabled: row?.notes_enabled !== false,
    }
    try {
      sessionStorage.setItem(FLAGS_CACHE_KEY, JSON.stringify({ flags, fetchedAt: now }))
    } catch {}
    return flags
  } catch {
    return getDefaultFlags()
  }
}

export async function flushUserActivity(useBeacon = false): Promise<boolean> {
  if (!activityState.active || !activityState.userId || !activityState.dirty) return false
  const entries = Object.entries(activityState.counters)
  if (entries.length === 0) {
    activityState.dirty = false
    return false
  }

  const day = activityState.day || todayKey()
  const rows = entries.map(([app_id, c]) => ({
    user_id: activityState.userId!,
    day,
    app_id,
    opens: c.opens,
    est_egress_kb: Math.max(0, Math.round(c.bytes / 1024)),
    writes: c.writes,
    updated_at: new Date().toISOString(),
  }))

  clearScheduledFlush()
  activityState.dirty = false
  activityState.lastFlushMs = Date.now()

  try {
    const { error } = await supabase
      .from("user_activity_daily")
      .upsert(rows, { onConflict: "user_id,day,app_id" })
    if (error) {
      recordSyncStatus("admin", { ok: false, error: error.message, table: "user_activity_daily" })
      activityState.dirty = true
      if (!useBeacon) scheduleFlush()
      return false
    }
    recordSyncStatus("admin", { ok: true, table: "user_activity_daily" })
    return true
  } catch {
    activityState.dirty = true
    if (!useBeacon) scheduleFlush()
    return false
  }
}

export async function initUserActivityTracking(userId: string): Promise<AdminPanelFlags> {
  const flags = await fetchAdminFlagsOnce()
  const day = todayKey()
  if (activityState.userId !== userId || activityState.day !== day) {
    activityState.userId = userId
    activityState.day = day
    activityState.counters = loadDailyCounters(userId, day)
  }

  if (!flags.monitoring_enabled || !flags.collect_usage) {
    activityState.active = false
    const g = globalThis as unknown as {
      __slhRecordAppEgressBytes?: (bytes: number, url: string) => void
      __slhRecordAppWrite?: (url: string) => void
    }
    g.__slhRecordAppEgressBytes = undefined
    g.__slhRecordAppWrite = undefined
    return flags
  }

  activityState.active = true

  // Log session start ONCE per browser session (return=minimal, no select)
  if (typeof window !== "undefined") {
    const alreadyLogged = sessionStorage.getItem(SESSION_LOGGED_KEY) === userId
    if (!alreadyLogged) {
      sessionStorage.setItem(SESSION_LOGGED_KEY, userId)
      try {
        await supabase.from("user_sessions").insert({
          user_id: userId,
          device_type: detectDeviceType(),
          app_build: ADMIN_PANEL_BUILD,
        })
      } catch {}
    }
  }

  // Attach lightweight response-size & write-count hooks to supabase fetch wrapper
  const g = globalThis as unknown as {
    __slhRecordAppEgressBytes?: (bytes: number, url: string) => void
    __slhRecordAppWrite?: (url: string) => void
  }
  g.__slhRecordAppEgressBytes = (bytes: number, url: string) => {
    if (!activityState.active) return
    if (url.includes("user_activity_daily") || url.includes("user_sessions")) return
    const appId = inferAppIdFromUrl(url)
    bumpCounter(appId, { bytes })
  }
  g.__slhRecordAppWrite = (url: string) => {
    if (!activityState.active) return
    if (url.includes("user_activity_daily") || url.includes("user_sessions") || url.includes("admin_panel_settings")) return
    const appId = inferAppIdFromUrl(url)
    bumpCounter(appId, { writes: 1 })
  }

  // Attach pagehide + visibilitychange flush once (NO idle polling interval)
  if (typeof window !== "undefined" && !activityState.listenersAttached) {
    activityState.listenersAttached = true
    window.addEventListener("pagehide", () => {
      if (activityState.dirty) void flushUserActivity(true)
    })
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && activityState.dirty) {
        void flushUserActivity(true)
      }
    })
  }

  return flags
}

// ---------- User notes (ONE query per session, LIMIT 5, unread only) ----------

export async function fetchUnreadUserNotesOnce(userId: string, force = false): Promise<UserNoteRow[]> {
  if (typeof window === "undefined" || !userId) return []
  const now = Date.now()

  const flags = await fetchAdminFlagsOnce()
  if (!flags.monitoring_enabled || !flags.notes_enabled) return []

  if (!force) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(NOTES_CACHE_KEY) || "null")
      if (cached && cached.userId === userId && !shouldRefreshByTtl(cached.fetchedAt, now, NOTES_TTL_MS)) {
        return Array.isArray(cached.notes) ? cached.notes : []
      }
    } catch {}
  }

  try {
    const { data, error } = await supabase
      .from("admin_user_notes")
      .select("id,message,severity,created_at,created_by")
      .eq("to_user_id", userId)
      .is("read_at", null)
      .is("dismissed_at", null)
      .order("created_at", { ascending: false })
      .limit(5)

    if (error) return []
    const notes = (data || []) as UserNoteRow[]
    try {
      sessionStorage.setItem(NOTES_CACHE_KEY, JSON.stringify({ userId, notes, fetchedAt: now }))
    } catch {}
    return notes
  } catch {
    return []
  }
}

export async function markUserNoteRead(noteId: string, dismiss = false): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("mark_user_note_read", {
      p_note_id: noteId,
      p_dismiss: dismiss,
    })
    if (error) return false
    if (typeof window !== "undefined") {
      try {
        const cached = JSON.parse(sessionStorage.getItem(NOTES_CACHE_KEY) || "null")
        if (cached && Array.isArray(cached.notes)) {
          cached.notes = cached.notes.filter((n: UserNoteRow) => n.id !== noteId)
          sessionStorage.setItem(NOTES_CACHE_KEY, JSON.stringify(cached))
        }
      } catch {}
    }
    return true
  } catch {
    return false
  }
}

export async function replyToAdmin(message: string, severity: "info" | "warning" | "important" = "info"): Promise<boolean> {
  const clean = message.trim().slice(0, 500)
  if (!clean) return false
  try {
    const { error } = await supabase.rpc("reply_to_admin_note", {
      p_message: clean,
      p_severity: severity,
    })
    return !error
  } catch {
    return false
  }
}

// ---------- Admin-only panel API (tracks own egress locally) ----------

export async function fetchAdminPanelSettings(): Promise<AdminPanelSettingsRow | null> {
  const { data, error } = await supabase
    .from("admin_panel_settings")
    .select("id,monitoring_enabled,mode,collect_usage,notes_enabled,daily_check_cap,checks_today,checks_day,last_check_at,last_summary_at,soft_limit_data_mb,soft_limit_egress_mb,plan_egress_gb,inactive_days,updated_at")
    .eq("id", 1)
    .single()
  if (error || !data) return null
  recordPanelEgressBytes(estimatePayloadBytes(data))
  return data as AdminPanelSettingsRow
}

export async function updateAdminPanelSettings(patch: Partial<AdminPanelSettingsRow>): Promise<boolean> {
  const { error } = await supabase
    .from("admin_panel_settings")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", 1)
  if (!error && typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(FLAGS_CACHE_KEY)
    } catch {}
  }
  return !error
}

export async function runAdminUserSummaryCheck(forceSizeRefresh = false): Promise<{
  rows: AdminUserSummaryRow[]
  error?: string
}> {
  const { data, error } = await supabase.rpc("admin_user_summary", {
    p_force_size_refresh: forceSizeRefresh,
  })
  if (error) return { rows: [], error: error.message }
  const rows = (data || []) as AdminUserSummaryRow[]
  recordPanelEgressBytes(estimatePayloadBytes(rows))
  saveCachedAdminSummary({ asOf: new Date().toISOString(), rows })
  return { rows }
}

export async function fetchAdminUserDetail(userId: string): Promise<{
  data: AdminUserDetailData | null
  error?: string
  fromCache: boolean
}> {
  const cached = loadCachedUserDetail(userId)
  if (cached) return { data: cached, fromCache: true }

  const { data, error } = await supabase.rpc("admin_user_detail", {
    p_user_id: userId,
  })
  if (error || !data) return { data: null, error: error?.message || "Failed to load user details", fromCache: false }
  const detail = data as AdminUserDetailData
  recordPanelEgressBytes(estimatePayloadBytes(detail))
  saveCachedUserDetail(userId, detail)
  return { data: detail, fromCache: false }
}

export async function fetchAdminRecentActivity(opts: {
  userId?: string | null
  day?: string | null
}): Promise<{ rows: AdminRecentActivityRow[]; error?: string }> {
  const { data, error } = await supabase.rpc("admin_recent_activity", {
    p_user_id: opts.userId || null,
    p_day: opts.day || null,
    p_limit: 25,
  })
  if (error) return { rows: [], error: error.message }
  const rows = (data || []) as AdminRecentActivityRow[]
  recordPanelEgressBytes(estimatePayloadBytes(rows))
  return { rows }
}

export async function sendAdminUserNote(
  toUserId: string,
  message: string,
  severity: "info" | "warning" | "important",
  opts?: {
    kind?: AdminNoteKind
    triggerReason?: string | null
    notifyAdminOnRead?: boolean
  }
): Promise<boolean> {
  const clean = message.trim().slice(0, 500)
  if (!clean) return false
  const { error } = await supabase.from("admin_user_notes").insert({
    to_user_id: toUserId,
    message: clean,
    severity,
    kind: opts?.kind || (severity === "warning" ? "warning" : "info"),
    trigger_reason: opts?.triggerReason ?? null,
    delivered_at: new Date().toISOString(),
    notify_admin_on_read: Boolean(opts?.notifyAdminOnRead),
    created_by: "admin",
  })
  return !error
}

export async function fetchAdminSentNotesOnce(force = false): Promise<AdminSentNoteRow[]> {
  if (!force && typeof window !== "undefined") {
    try {
      const cached = JSON.parse(sessionStorage.getItem(SENT_NOTES_CACHE_KEY) || "null")
      if (cached && Array.isArray(cached.rows)) return cached.rows as AdminSentNoteRow[]
    } catch {}
  }
  const { data, error } = await supabase.rpc("admin_sent_notes", { p_limit: 25 })
  if (error || !data) return []
  const rows = data as AdminSentNoteRow[]
  recordPanelEgressBytes(estimatePayloadBytes(rows))
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(SENT_NOTES_CACHE_KEY, JSON.stringify({ rows, fetchedAt: Date.now() }))
    } catch {}
  }
  return rows
}

export async function pruneOldActivity(): Promise<{ deletedDaily: number; deletedSessions: number } | null> {
  const { data, error } = await supabase.rpc("admin_prune_old_activity")
  if (error || !data) return null
  recordPanelEgressBytes(estimatePayloadBytes(data))
  return {
    deletedDaily: Number((data as any).deleted_daily || 0),
    deletedSessions: Number((data as any).deleted_sessions || 0),
  }
}

export async function setAdminUserFlag(
  userId: string,
  isTest: boolean,
  label?: string | null
): Promise<boolean> {
  const { error } = await supabase
    .from("admin_user_flags")
    .upsert(
      {
        user_id: userId,
        is_test: isTest,
        label: label ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
  return !error
}

export async function fetchAdminTestDataCounts(): Promise<TestDataCounts | null> {
  const { data, error } = await supabase.rpc("admin_test_data_counts")
  if (error || !data) return null
  recordPanelEgressBytes(estimatePayloadBytes(data))
  return data as TestDataCounts
}

export async function cleanupAdminTestData(): Promise<{
  deleted_daily: number
  deleted_sessions: number
  deleted_notes: number
  deleted_cache: number
} | null> {
  const { data, error } = await supabase.rpc("admin_cleanup_test_data")
  if (error || !data) return null
  recordPanelEgressBytes(estimatePayloadBytes(data))
  return data as any
}

export async function sendPasswordResetLink(email: string): Promise<{ ok: boolean; error?: string }> {
  const origin = typeof window !== "undefined" ? window.location.origin : ""
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset-password`,
  })
  return { ok: !error, error: error?.message }
}

export async function invokeAdminUserAction(
  action: AdminAccountActionName,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; data?: any; error?: string }> {
  const { data, error } = await supabase.functions.invoke("admin-user-actions", {
    body: { action, ...payload },
  })
  if (error) return { ok: false, error: error.message }
  if (data?.error) return { ok: false, error: String(data.error) }
  return { ok: true, data }
}

export async function fetchAdminAuditLogOnce(): Promise<AdminAuditLogRow[]> {
  const { data, error } = await supabase.rpc("admin_get_audit_log", { p_limit: 50 })
  if (error || !data) return []
  const rows = data as AdminAuditLogRow[]
  recordPanelEgressBytes(estimatePayloadBytes(rows))
  return rows
}

export async function saveAdminUserPrivateNotes(userId: string, notes: string): Promise<boolean> {
  const { error } = await supabase.rpc("admin_save_user_notes", {
    p_user_id: userId,
    p_notes: notes.slice(0, 300),
  })
  return !error
}
