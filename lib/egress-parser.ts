// Pure client-side parser, formatters, and local-only history helpers for Supabase Egress Monitor.
// Zero React or Supabase imports so Node unit tests can import directly.

export interface UsageMetricItem {
  label: string
  used: number
  limit: number
  unit: string
  raw: string
}

export type CompactMetricKey =
  | "egress"
  | "databaseSize"
  | "mau"
  | "fileStorage"
  | "logIngestion"
  | "logQuery"

export interface CompactSnapshotMetric {
  key: CompactMetricKey
  used: number
  limit: number
  unit: string
}

export interface CompactEgressSnapshot {
  savedAt: string // ISO
  source: "Pasted text" | "Manual save"
  metrics: CompactSnapshotMetric[]
}

export interface BillingPeriodRange {
  start: string // YYYY-MM-DD
  end: string // YYYY-MM-DD
}

export interface SupabaseUsageSnapshot {
  capturedAt: string
  egress?: UsageMetricItem
  databaseSize?: UsageMetricItem
  mau?: UsageMetricItem
  fileStorage?: UsageMetricItem
  logIngestion?: UsageMetricItem
  logQuery?: UsageMetricItem
  detectedUsageUrl?: string | null
  billingPeriod?: BillingPeriodRange | null
  billingPeriodError?: string | null
  missingMetrics?: string[]
}

export interface EgressHistoryMetric {
  label: string
  used: number
  limit: number
  unit: string
  raw: string
}

export interface EgressHistoryEntry {
  id: string
  timestamp: string // ISO
  source: "Pasted text" | "Manual save"
  usedGb: number
  planLimitGb: number
  percentDisplay: string
  cycleStart: string | null
  cycleEnd: string | null
  metrics?: EgressHistoryMetric[]
}

export interface EgressHistoryStore {
  entries: EgressHistoryEntry[]
  totalUpdates: number
  firstUpdatedAt: string | null
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const EGRESS_HISTORY_LS_KEY = "slh_egress_history_v1"
export const EGRESS_HISTORY_MAX_ENTRIES = 50

export function canParseEgressText(text: string | null | undefined, busy: boolean): boolean {
  if (busy) return false
  return typeof text === "string" && text.trim().length > 0
}

// ============================================================
// FORMATTING HELPERS (no timezone shift, small-value safe)
// ============================================================

export function formatIsoDateDisplay(iso?: string | null): string {
  const s = String(iso || "").slice(0, 10)
  const parts = s.split("-").map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return ""
  const [y, m, d] = parts
  if (m < 1 || m > 12 || d < 1 || d > 31) return ""
  return `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}`
}

export function formatCycleRange(start?: string | null, end?: string | null): string | null {
  const s = formatIsoDateDisplay(start)
  const e = formatIsoDateDisplay(end)
  if (!s || !e) return null
  return `${s} – ${e}`
}

export function formatGbValue(val: number): string {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) return "0"
  if (n < 0.01) {
    const d3 = n.toFixed(3)
    if (d3 !== "0.000") return d3
    const d4 = n.toFixed(4)
    if (d4 !== "0.0000") return d4
    return n.toPrecision(1)
  }
  return n.toFixed(2)
}

export function formatGbLimit(val: number): string {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) return "0"
  if (Number.isInteger(n)) return String(n)
  return formatGbValue(n)
}

export function formatPercentDisplay(used: number, limit: number): string {
  const u = Number(used)
  const l = Number(limit)
  if (!Number.isFinite(u) || !Number.isFinite(l) || u <= 0 || l <= 0) return "0%"
  const pct = (u / l) * 100
  if (pct > 0 && pct < 0.1) return "<0.1%"
  if (pct < 10) {
    const rounded = Math.round(pct * 10) / 10
    return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}%`
  }
  return `${Math.round(pct)}%`
}

function formatMetricNumber(val: number, unit: string): string {
  if (!Number.isFinite(val) || val <= 0) return "0"
  if (unit === "GB") return formatGbValue(val)
  if (unit === "MB" || unit === "KB") {
    return Number.isInteger(val) ? String(val) : String(Math.round(val * 100) / 100)
  }
  return Number.isInteger(val) ? val.toLocaleString("en-US") : String(val)
}

function formatMetricLimit(val: number, unit: string): string {
  if (!Number.isFinite(val) || val <= 0) return "0"
  if (unit === "GB") return formatGbLimit(val)
  if (unit === "MB" || unit === "KB") {
    return Number.isInteger(val) ? String(val) : String(Math.round(val * 100) / 100)
  }
  return Number.isInteger(val) ? val.toLocaleString("en-US") : String(val)
}

// ============================================================
// MARKDOWN LINK STRIPPER & BILLING PERIOD PARSER
// ============================================================

export function stripMarkdownLinks(text: string): string {
  return text.replace(/\[([^\]]*)\]\((?:[^()\s]+|\([^)]*\))*\)/g, "$1")
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
}

interface ParsedDateToken {
  year: number | null
  month: number
  day: number
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
}

function parseSingleDateToken(raw: string): ParsedDateToken | null {
  const s = raw.trim().replace(/\s+/g, " ")
  if (!s) return null

  // 1. ISO: YYYY-MM-DD
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) {
    const year = Number(m[1])
    const month = Number(m[2])
    const day = Number(m[3])
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null
  }

  // 2. US numeric: MM/DD/YYYY (or M/D/YYYY)
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (m) {
    const month = Number(m[1])
    const day = Number(m[2])
    const year = Number(m[3])
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null
  }

  // 3. Day-first: "04 Dec 2026", "4 December, 2026", "04 Dec"
  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)(?:,?\s+(\d{4}))?$/)
  if (m) {
    const day = Number(m[1])
    const month = MONTH_MAP[m[2].toLowerCase()]
    const year = m[3] ? Number(m[3]) : null
    if (!month || day < 1 || day > 31) return null
    if (year !== null && !isValidCalendarDate(year, month, day)) return null
    return { year, month, day }
  }

  // 4. Month-first: "Dec 1, 2026", "December 1 2026", "Dec 1"
  m = s.match(/^([A-Za-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?$/)
  if (m) {
    const month = MONTH_MAP[m[1].toLowerCase()]
    const day = Number(m[2])
    const year = m[3] ? Number(m[3]) : null
    if (!month || day < 1 || day > 31) return null
    if (year !== null && !isValidCalendarDate(year, month, day)) return null
    return { year, month, day }
  }

  return null
}

export function parseBillingPeriodFromLines(lines: string[]): {
  billingPeriod: BillingPeriodRange | null
  billingPeriodError: string | null
} {
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.length > 80) continue

    // Split ONLY on a range separator between two date tokens: " - ", " – ", " — ", " to ", or tight en/em dash
    const sepMatch = line.match(/^(.+?)(?:\s+[-–—]\s+|\s+to\s+|[–—])(.+)$/i)
    if (!sepMatch) continue

    const left = parseSingleDateToken(sepMatch[1])
    const right = parseSingleDateToken(sepMatch[2])
    if (!left || !right) continue
    if (right.year === null && left.year === null) continue

    let endYear = right.year ?? left.year!
    let startYear = left.year

    if (startYear === null) {
      // Cross-year inference when first date omits year (e.g. "Dec 4 - Jan 4, 2027")
      if (left.month > right.month || (left.month === right.month && left.day > right.day)) {
        startYear = endYear - 1
      } else {
        startYear = endYear
      }
    }

    if (!isValidCalendarDate(startYear, left.month, left.day) || !isValidCalendarDate(endYear, right.month, right.day)) {
      continue
    }

    const startIso = toIsoDate(startYear, left.month, left.day)
    const endIso = toIsoDate(endYear, right.month, right.day)

    if (endIso <= startIso) {
      return {
        billingPeriod: null,
        billingPeriodError: `Invalid billing period (${formatIsoDateDisplay(startIso)} – ${formatIsoDateDisplay(endIso)}): end date must be after start date. Kept saved dates.`,
      }
    }

    return {
      billingPeriod: { start: startIso, end: endIso },
      billingPeriodError: null,
    }
  }

  return { billingPeriod: null, billingPeriodError: null }
}

// ============================================================
// MAIN SUPABASE USAGE TEXT PARSER (Usage page + Free plan usage)
// ============================================================

type MetricKey = "egress" | "databaseSize" | "mau" | "fileStorage" | "logIngestion" | "logQuery"

const EXACT_LABEL_TO_KEY: Record<string, MetricKey> = {
  "egress": "egress",
  "database size": "databaseSize",
  "monthly active users": "mau",
  "storage size": "fileStorage",
  "file storage": "fileStorage",
  "log ingestion": "logIngestion",
  "log query": "logQuery",
}

const CANONICAL_LABELS: Record<MetricKey, string> = {
  egress: "Egress",
  databaseSize: "Database size",
  mau: "Monthly active users",
  fileStorage: "File storage",
  logIngestion: "Log Ingestion",
  logQuery: "Log Query",
}

const ALL_METRIC_KEYS: MetricKey[] = [
  "egress",
  "databaseSize",
  "mau",
  "fileStorage",
  "logIngestion",
  "logQuery",
]

function parseValueLine(line: string, key: MetricKey): UsageMetricItem | null {
  const cleaned = line.trim()
  if (!cleaned) return null
  if (/unavailable in plan/i.test(cleaned)) return null

  // Match "used / limit [unit] [(percent)]"
  const m = cleaned.match(
    /^([0-9][0-9,.]*)\s*\/\s*([0-9][0-9,.]*)(?:\s*(GB|MB|KB|TB|MAU))?(?:\s*\([^)]*\))?\s*$/i
  )
  if (!m) return null

  let used = parseFloat(m[1].replace(/,/g, ""))
  let limit = parseFloat(m[2].replace(/,/g, ""))
  if (Number.isNaN(used) || Number.isNaN(limit) || limit <= 0) return null

  let unit = (m[3] || "").toUpperCase()
  if (unit === "MAU") unit = ""

  // Database size: Usage page reports GB (e.g. 0.048 / 0.5 GB); convert sub-1-GB limits to MB (e.g. 48 / 500 MB)
  if (key === "databaseSize" && unit === "GB" && limit < 1) {
    used = Math.round(used * 1000 * 100) / 100
    limit = Math.round(limit * 1000 * 100) / 100
    unit = "MB"
  }

  const label = CANONICAL_LABELS[key]
  const usedStr = formatMetricNumber(used, unit)
  const limitStr = formatMetricLimit(limit, unit)
  const raw = `${usedStr} / ${limitStr}${unit ? ` ${unit}` : ""}`

  return { label, used, limit, unit, raw }
}

export function parseSupabaseUsageText(rawText: string): SupabaseUsageSnapshot | null {
  const raw = String(rawText || "").replace(/\r\n/g, "\n")
  if (!raw.trim()) return null

  const urlMatch = raw.match(/https:\/\/supabase\.com\/dashboard\/org\/[a-z0-9_-]+\/usage(?:#[a-z0-9_-]+)?/i)
  const detectedUsageUrl = urlMatch ? `${urlMatch[0].split("#")[0]}#egress` : null

  const stripped = stripMarkdownLinks(raw)
  const lines = stripped
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const { billingPeriod, billingPeriodError } = parseBillingPeriodFromLines(lines)

  const found: Partial<Record<MetricKey, UsageMetricItem>> = {}

  for (let i = 0; i < lines.length; i++) {
    const normLabel = lines[i].replace(/\s+/g, " ").trim().toLowerCase()
    const key = EXACT_LABEL_TO_KEY[normLabel]
    if (!key) continue
    if (i + 1 >= lines.length) continue // stray lone label at end of paste
    const parsedVal = parseValueLine(lines[i + 1], key)
    if (!parsedVal) continue
    if (!found[key]) {
      found[key] = parsedVal
    }
    i++ // consume value line
  }

  const foundKeys = ALL_METRIC_KEYS.filter((k) => Boolean(found[k]))
  if (foundKeys.length === 0) {
    return null
  }

  const missingMetrics = ALL_METRIC_KEYS.filter((k) => !found[k]).map((k) => CANONICAL_LABELS[k])

  return {
    capturedAt: new Date().toISOString(),
    egress: found.egress,
    databaseSize: found.databaseSize,
    mau: found.mau,
    fileStorage: found.fileStorage,
    logIngestion: found.logIngestion,
    logQuery: found.logQuery,
    detectedUsageUrl,
    billingPeriod,
    billingPeriodError,
    missingMetrics,
  }
}

// ============================================================
// LOCAL-ONLY RECENT UPDATES HISTORY STORE (pure, storage-injectable)
// ============================================================

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function emptyHistoryStore(): EgressHistoryStore {
  return { entries: [], totalUpdates: 0, firstUpdatedAt: null }
}

export function loadEgressHistory(storage?: StorageLike | null): EgressHistoryStore {
  const store = storage === undefined ? getDefaultStorage() : storage
  if (!store) return emptyHistoryStore()
  try {
    const raw = store.getItem(EGRESS_HISTORY_LS_KEY)
    if (!raw) return emptyHistoryStore()
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.entries)) {
      return emptyHistoryStore()
    }
    const entries: EgressHistoryEntry[] = parsed.entries
      .filter((e: unknown): e is EgressHistoryEntry => {
        if (!e || typeof e !== "object") return false
        const obj = e as Record<string, unknown>
        return typeof obj.timestamp === "string" && typeof obj.source === "string"
      })
      .slice(0, EGRESS_HISTORY_MAX_ENTRIES)
    const totalUpdates =
      typeof parsed.totalUpdates === "number" && Number.isFinite(parsed.totalUpdates) && parsed.totalUpdates >= entries.length
        ? Math.floor(parsed.totalUpdates)
        : entries.length
    const firstUpdatedAt =
      typeof parsed.firstUpdatedAt === "string"
        ? parsed.firstUpdatedAt
        : entries.length > 0
          ? entries[entries.length - 1].timestamp
          : null
    return { entries, totalUpdates, firstUpdatedAt }
  } catch {
    return emptyHistoryStore()
  }
}

export function appendEgressHistory(
  entryInput: Omit<EgressHistoryEntry, "id">,
  storage?: StorageLike | null
): EgressHistoryStore {
  const store = storage === undefined ? getDefaultStorage() : storage
  const current = loadEgressHistory(store)
  const newEntry: EgressHistoryEntry = {
    ...entryInput,
    id: `eg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  }
  const next: EgressHistoryStore = {
    entries: [newEntry, ...current.entries].slice(0, EGRESS_HISTORY_MAX_ENTRIES),
    totalUpdates: current.totalUpdates + 1,
    firstUpdatedAt: current.firstUpdatedAt || newEntry.timestamp,
  }
  if (store) {
    try {
      store.setItem(EGRESS_HISTORY_LS_KEY, JSON.stringify(next))
    } catch {
      // Handle quota errors gracefully (try trimming to 20 entries, else ignore silently)
      try {
        const trimmed: EgressHistoryStore = {
          ...next,
          entries: next.entries.slice(0, 20),
        }
        store.setItem(EGRESS_HISTORY_LS_KEY, JSON.stringify(trimmed))
        return trimmed
      } catch {}
    }
  }
  return next
}

export function clearEgressHistory(storage?: StorageLike | null): EgressHistoryStore {
  const store = storage === undefined ? getDefaultStorage() : storage
  if (store) {
    try {
      store.removeItem(EGRESS_HISTORY_LS_KEY)
    } catch {}
  }
  return emptyHistoryStore()
}

export function recordEgressSaveToHistory(
  saveResult: { row: { updated_at: string } | null; error?: string },
  entryInput: Omit<EgressHistoryEntry, "id">,
  storage?: StorageLike | null
): { recorded: boolean; store: EgressHistoryStore } {
  if (!saveResult || saveResult.error || !saveResult.row) {
    return { recorded: false, store: loadEgressHistory(storage) }
  }
  return { recorded: true, store: appendEgressHistory(entryInput, storage) }
}

// ============================================================
// COMPACT SNAPSHOT SERIALIZATION, NEWEST-WINS, FALLBACK & CLEAR-ALL HELPERS
// ============================================================

export const EGRESS_COLUMNS_BASE =
  "id, user_id, plan_limit_gb, used_gb, cycle_start, cycle_end, usage_url, est_used_mb, updated_at"
export const EGRESS_COLUMNS_WITH_SNAPSHOT = `${EGRESS_COLUMNS_BASE}, snapshot`

export function serializeUsageSnapshot(
  snap: SupabaseUsageSnapshot,
  source: "Pasted text" | "Manual save" = "Pasted text"
): CompactEgressSnapshot {
  const metrics: CompactSnapshotMetric[] = []
  for (const key of ALL_METRIC_KEYS) {
    const item = snap[key]
    if (!item) continue
    metrics.push({
      key,
      used: Number(item.used) || 0,
      limit: Number(item.limit) || 0,
      unit: String(item.unit || ""),
    })
  }
  return {
    savedAt: snap.capturedAt || new Date().toISOString(),
    source,
    metrics,
  }
}

export function deserializeCompactSnapshot(raw: unknown): SupabaseUsageSnapshot | null {
  if (!raw || typeof raw !== "object") return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.savedAt !== "string" || !Array.isArray(obj.metrics)) return null

  const out: SupabaseUsageSnapshot = { capturedAt: obj.savedAt }
  let count = 0

  for (const item of obj.metrics) {
    if (!item || typeof item !== "object") continue
    const m = item as Record<string, unknown>
    const key = String(m.key || "") as CompactMetricKey
    if (!(key in CANONICAL_LABELS)) continue
    const used = Number(m.used)
    const limit = Number(m.limit)
    if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) continue
    const unit = String(m.unit || "").toUpperCase()
    const usedStr = formatMetricNumber(used, unit)
    const limitStr = formatMetricLimit(limit, unit)
    out[key] = {
      label: CANONICAL_LABELS[key],
      used,
      limit,
      unit,
      raw: `${usedStr} / ${limitStr}${unit ? ` ${unit}` : ""}`,
    }
    count++
  }

  return count > 0 ? out : null
}

export function pickNewestUsageSnapshot(
  remote: SupabaseUsageSnapshot | null | undefined,
  local: SupabaseUsageSnapshot | null | undefined
): SupabaseUsageSnapshot | null {
  if (!remote && !local) return null
  if (remote && !local) return remote
  if (!remote && local) return local
  const remoteMs = new Date(remote!.capturedAt).getTime()
  const localMs = new Date(local!.capturedAt).getTime()
  if (Number.isNaN(remoteMs)) return local!
  if (Number.isNaN(localMs)) return remote!
  return remoteMs >= localMs ? remote! : local!
}

export function isMissingSnapshotColumnError(
  error: { code?: string | null; message?: string | null } | null | undefined
): boolean {
  if (!error) return false
  const code = String(error.code || "")
  const msg = String(error.message || "").toLowerCase()
  if (code === "42703" || code === "PGRST204") {
    return !msg || msg.includes("snapshot") || msg.includes("does not exist")
  }
  return msg.includes("snapshot") && (msg.includes("does not exist") || msg.includes("schema cache"))
}

export interface SnapshotFallbackState {
  snapshotColumnMissing: boolean
}

export async function fetchRowWithSnapshotFallback<T>(
  runQuery: (columns: string) => Promise<{ data: T | null; error: { code?: string; message?: string } | null }>,
  state: SnapshotFallbackState
): Promise<{ data: T | null; error: { code?: string; message?: string } | null; usedFallback: boolean }> {
  if (state.snapshotColumnMissing) {
    const res = await runQuery(EGRESS_COLUMNS_BASE)
    return { ...res, usedFallback: false }
  }
  const first = await runQuery(EGRESS_COLUMNS_WITH_SNAPSHOT)
  if (first.error && isMissingSnapshotColumnError(first.error)) {
    state.snapshotColumnMissing = true
    const retry = await runQuery(EGRESS_COLUMNS_BASE)
    return { ...retry, usedFallback: true }
  }
  return { ...first, usedFallback: false }
}

export interface EgressUpsertPayloadParams {
  userId: string
  plan_limit_gb: number
  used_gb: number
  cycle_start: string
  cycle_end: string
  usage_url: string | null
  est_used_mb: number
  updated_at?: string
  /** Undefined = manual save (keep existing snapshot); CompactEgressSnapshot = paste save; null = explicit reset */
  snapshot?: CompactEgressSnapshot | null
  existingSnapshot?: CompactEgressSnapshot | null
  snapshotColumnMissing?: boolean
}

export function buildEgressUpsertPayload(params: EgressUpsertPayloadParams): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    user_id: params.userId,
    plan_limit_gb: Math.max(0.1, Number(params.plan_limit_gb) || 5),
    used_gb: Math.max(0, Number(params.used_gb) || 0),
    cycle_start: params.cycle_start,
    cycle_end: params.cycle_end,
    usage_url: params.usage_url,
    est_used_mb: Math.max(0, Number(params.est_used_mb) || 0),
    updated_at: params.updated_at || new Date().toISOString(),
  }

  if (!params.snapshotColumnMissing) {
    if (params.snapshot !== undefined) {
      payload.snapshot = params.snapshot
    } else if (params.existingSnapshot !== undefined) {
      payload.snapshot = params.existingSnapshot
    }
  }

  return payload
}

export function buildEgressResetPayload(params: {
  userId: string
  plan_limit_gb: number
  cycle_start: string
  cycle_end: string
  usage_url: string | null
  snapshotColumnMissing?: boolean
  updated_at?: string
}): Record<string, unknown> {
  return buildEgressUpsertPayload({
    userId: params.userId,
    plan_limit_gb: params.plan_limit_gb,
    used_gb: 0,
    cycle_start: params.cycle_start,
    cycle_end: params.cycle_end,
    usage_url: params.usage_url,
    est_used_mb: 0,
    snapshot: null,
    snapshotColumnMissing: params.snapshotColumnMissing,
    updated_at: params.updated_at,
  })
}

export function clearAllLocalEgressStorage(
  keys: { snapshotKey: string; screenshotKey: string; historyKey?: string },
  storage?: StorageLike | null
): EgressHistoryStore {
  const store = storage === undefined ? getDefaultStorage() : storage
  if (store) {
    try { store.removeItem(keys.snapshotKey) } catch {}
    try { store.removeItem(keys.screenshotKey) } catch {}
    try { store.removeItem(keys.historyKey || EGRESS_HISTORY_LS_KEY) } catch {}
  }
  return emptyHistoryStore()
}

export async function executeClearAllEgress<T>(params: {
  alsoResetSupabase: boolean
  clearLocal: () => EgressHistoryStore
  resetRemote: () => Promise<T>
}): Promise<{ history: EgressHistoryStore; remoteCalled: boolean; remoteResult?: T }> {
  const history = params.clearLocal()
  if (!params.alsoResetSupabase) {
    return { history, remoteCalled: false }
  }
  const remoteResult = await params.resetRemote()
  return { history, remoteCalled: true, remoteResult }
}
