// Pure client-side parser for Supabase "Free plan usage" text / markdown blocks.
// Zero React or Supabase imports so Node unit tests can import directly.

export interface UsageMetricItem {
  label: string
  used: number
  limit: number
  unit: string
  raw: string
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
}

function parseMetricPair(text: string, labelPattern: RegExp): UsageMetricItem | undefined {
  const re = new RegExp(
    `${labelPattern.source}[^\\n]*\\n+\\s*\\[?([0-9][0-9,.]*)\\s*\\/\\s*([0-9][0-9,.]*)\\s*(GB|MB|KB|TB)?\\]?`,
    "i"
  )
  const m = text.match(re)
  if (!m) return undefined
  const used = parseFloat(m[1].replace(/,/g, ""))
  const limit = parseFloat(m[2].replace(/,/g, ""))
  if (Number.isNaN(used) || Number.isNaN(limit)) return undefined
  const unit = (m[3] || "").toUpperCase()
  return {
    label: labelPattern.source,
    used,
    limit,
    unit,
    raw: `${m[1]} / ${m[2]}${unit ? ` ${unit}` : ""}`,
  }
}

export function parseSupabaseUsageText(rawText: string): SupabaseUsageSnapshot | null {
  const text = String(rawText || "").replace(/\r\n/g, "\n")
  if (!text.trim()) return null

  const egress = parseMetricPair(text, /Egress/i)
  const databaseSize = parseMetricPair(text, /Database size/i)
  const mau = parseMetricPair(text, /Monthly active users/i)
  const fileStorage = parseMetricPair(text, /File storage/i)
  const logIngestion = parseMetricPair(text, /Log Ingestion/i)
  const logQuery = parseMetricPair(text, /Log Query/i)

  const urlMatch = text.match(/https:\/\/supabase\.com\/dashboard\/org\/[a-z0-9_-]+\/usage(?:#[a-z0-9_-]+)?/i)
  const detectedUsageUrl = urlMatch ? `${urlMatch[0].split("#")[0]}#egress` : null

  if (!egress && !databaseSize && !mau && !fileStorage && !logIngestion && !logQuery) {
    return null
  }

  return {
    capturedAt: new Date().toISOString(),
    egress: egress ? { ...egress, label: "Egress" } : undefined,
    databaseSize: databaseSize ? { ...databaseSize, label: "Database size" } : undefined,
    mau: mau ? { ...mau, label: "Monthly active users" } : undefined,
    fileStorage: fileStorage ? { ...fileStorage, label: "File storage" } : undefined,
    logIngestion: logIngestion ? { ...logIngestion, label: "Log Ingestion" } : undefined,
    logQuery: logQuery ? { ...logQuery, label: "Log Query" } : undefined,
    detectedUsageUrl,
  }
}
