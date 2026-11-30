import { isKnownLabAnalyte, normalizeAnalyteLookupKey } from "./lab-analyte-dictionary"
import type { LabFlagStatus, LabReport, LabResultRow, LabTrendPoint } from "./lab-results-types"

export type LabRowKind = "test" | "meta" | "needs_review"
export type LabRowKindOverrideValue = "test" | "meta"
export type LabRowKindOverrides = Record<string, LabRowKindOverrideValue>

export const LAB_ROW_OVERRIDES_STORAGE_KEY = "slh_lab_row_kind_overrides_v1"

/**
 * Normalizes a row name so user choices ("Treat as test" / "Treat as info")
 * are remembered by row name across all reports and future uploads.
 */
export function normalizeRowOverrideName(testName?: string | null): string {
  return `name::${normalizeAnalyteLookupKey(testName || "")}`
}

export function getLabRowOverrideKey(row: {
  id?: string
  report_id?: string
  test_name?: string
  normalized_test_key?: string
}): string {
  const byName = normalizeRowOverrideName(row.test_name)
  if (byName !== "name::") return byName
  if (row.id) return row.id
  return `${row.report_id || "rep"}::${(row.normalized_test_key || row.test_name || "").toLowerCase()}`
}

export function loadStoredRowKindOverrides(): LabRowKindOverrides {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.localStorage.getItem(LAB_ROW_OVERRIDES_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as LabRowKindOverrides) : {}
  } catch {
    return {}
  }
}

/**
 * Explicit META patterns: headers, footers, addresses, city/state/ZIP, phone/fax,
 * dates, IDs, accession/specimen numbers, NPI, patient name/DOB, page numbers.
 */
const META_NAME_PATTERNS: RegExp[] = [
  /^\s*rte\.?\s*$/i,
  /\b(route|rte)\b/i,
  /\bdob\b/i,
  /\bdate\s+of\s+birth\b/i,
  /\bbirth\s*date\b/i,
  /\bnpi\b/i,
  /\bdate\s+(entered|collected|reported|received|ordered|issued|printed|drawn)\b/i,
  /\border\s*date\b/i,
  /\btime\s+(collected|reported|received|entered)\b/i,
  /\baccession\b/i,
  /\bspecimen(\s*(id|#|number|type|details|info))?\b/i,
  /\bcontrol\s*(id|#|number)\b/i,
  /\baccount(\s*(#|id|number|name))?\b/i,
  /\bclient(\s*(#|id|number|name|info))?\b/i,
  /\bpatient(\s*(name|id|#|number|details|info|sex|gender|age|phone|address))?\b/i,
  /\b(ordering|referring)\s*(physician|doctor|provider|md|clinician)?\b/i,
  /\bphysician(\s*(details|name|id|npi))?\b/i,
  /\blab\s*(director|code|id|phone|address|branch)\b/i,
  /\bpage\s+\d+(\s+of\s+\d+)?\b/i,
  /\b(phone|fax|tel|telephone)\b/i,
  /\b\d{3}[-.\s)]\s*\d{3}[-.\s]\d{4}\b/, // US phone/fax number
  /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/, // Date like 01/02/2021
  /\b\d{4}-\d{2}-\d{2}\b/, // ISO date like 2021-02-10
  // US City, State ZIP (e.g. "SALEM NH 03079", "Boston, MA 02115")
  /\b[A-Z]{2}\s+\d{5}(-\d{4})?\b/,
  // Street address (e.g. "123 Main St", "450 Broadway Ave")
  /\b\d+\s+[a-z0-9.'-]+\s+(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pkwy|parkway|hwy|highway|ste|suite|fl|floor|pl|place|cir|circle)\b/i,
  /^\s*(collected|received|reported|fasting|page|address|city|state|zip|branch|facility|location|status|final\s+report|total\s+volume|sex|gender|age|mrn|chart\s*#|requisition|req\s*#)\s*:?\s*$/i,
  /\bfinal\s+report\b/i,
  /\bplease\s+note\b/i,
  /\bgeneral\s+comments\b/i,
  /\badditional\s+information\b/i,
  /\bordered\s+items\b/i,
  /\btotal\s+volume\b/i,
  /\bfasting\s*:/i,
]

const LAB_COMMA_QUALIFIER_RE =
  /,\s*(total|direct|indirect|serum|plasma|urine|blood|free|bound|fasting|random|quant|quantitative|qual|qualitative|ratio|calc|calculated|automated|absolute|percent|unconjugated|conjugated)\b/i

const RECOGNIZABLE_QUALITATIVE_RESULT_RE =
  /^(positive|negative|neg|pos|normal|abnormal|detected|not\s+detected|non[-\s]?reactive|reactive|trace|present|absent|none|none\s+seen|clear|cloudy|turbid|hazy|yellow|pale\s+yellow|straw|amber|colorless|small|moderate|large|few|many|rare|occasional|indeterminate|equivocal|borderline|high|low|within\s+normal\s+limits|wnl|reactive|nonreactive|[1-4]\+)$/i

const NUMERIC_OR_COMPARISON_RESULT_RE =
  /^(?:[<>]=?\s*)?-?\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?(?:\s*:\s*\d+)?(?:\s*%)?$/

export function isMostlyDigits(text: string): boolean {
  const letters = (text.match(/[a-zA-Z]/g) || []).length
  const digits = (text.match(/\d/g) || []).length
  if (letters === 0) return true
  return digits > letters
}

export function hasRecognizableLabResult(row: {
  value_numeric?: number | null
  value_text?: string | null
}): boolean {
  if (row.value_numeric !== null && row.value_numeric !== undefined && !Number.isNaN(Number(row.value_numeric))) {
    return true
  }
  const val = String(row.value_text || "").trim()
  if (!val) return false
  if (NUMERIC_OR_COMPARISON_RESULT_RE.test(val)) return true
  if (RECOGNIZABLE_QUALITATIVE_RESULT_RE.test(val)) return true
  return false
}

/**
 * Allowlist-based non-destructive classifier:
 * - "test": real lab test (matches allowlist rules a + b + c, or user override = "test")
 * - "meta": header/footer/address/ZIP/ID/phone/date/DOB/NPI/patient/page line (or user override = "meta")
 * - "needs_review": uncertain row that failed the allowlist (shown in collapsed "Needs review" group in Report details)
 */
export function classifyLabRowKind(
  row: {
    id?: string
    report_id?: string
    test_name?: string
    normalized_test_key?: string
    value_numeric?: number | null
    value_text?: string | null
    unit?: string | null
    reference_text?: string | null
    lab_flag?: string | null
    flag_status?: LabFlagStatus | string | null
  },
  overrides?: LabRowKindOverrides
): LabRowKind {
  // 1. User override (remembered by row name for all reports & future uploads, or legacy row id)
  if (overrides) {
    const byName = normalizeRowOverrideName(row.test_name)
    if (byName !== "name::" && (overrides[byName] === "test" || overrides[byName] === "meta")) {
      return overrides[byName]
    }
    if (row.id && (overrides[row.id] === "test" || overrides[row.id] === "meta")) {
      return overrides[row.id]
    }
  }

  const name = String(row.test_name || "").trim()
  if (!name) return "meta"

  const knownAnalyte = isKnownLabAnalyte(name)

  // 2. Explicit META checks (unless it's a known analyte like "B12", "CO2", "T4", "CA 19-9")
  if (!knownAnalyte) {
    if (isMostlyDigits(name)) return "meta"

    for (const rx of META_NAME_PATTERNS) {
      if (rx.test(name)) return "meta"
    }
  }

  const val = String(row.value_text || "").trim()
  const hasUnit = Boolean(row.unit && String(row.unit).trim())
  const hasRef = Boolean(
    row.reference_text &&
      String(row.reference_text).trim() &&
      !/^(not\s+estab\.?|n\/a|none|-+)$/i.test(String(row.reference_text).trim())
  )
  const hasLabFlag = Boolean(
    (row.lab_flag && String(row.lab_flag).trim()) ||
      row.flag_status === "high" ||
      row.flag_status === "low" ||
      row.flag_status === "critical"
  )

  if (!knownAnalyte && !hasUnit && !hasRef) {
    if (/^\d{10}$/.test(val)) return "meta" // 10-digit NPI / phone
    if (
      /^\d{1,2}\/\d{1,2}\/\d{2,4}(\s+\d{1,2}:\d{2})?$/.test(val) &&
      /date|dob|birth|enter|order|report|collect/i.test(name)
    ) {
      return "meta"
    }
    // "Last, First [Middle]" patient name line (excluding lab qualifiers like "Protein, Total")
    if (
      /^[A-Z][a-zA-Z'-]+,\s+[A-Z][a-zA-Z'-]+(\s+[A-Z]\.?)?$/i.test(name) &&
      !LAB_COMMA_QUALIFIER_RE.test(name)
    ) {
      return "meta"
    }
  }

  // 3. ALLOWLIST checks for a real lab TEST:
  // (a) Name contains letters & matches known analyte OR plausible test name
  const hasLetters = /[a-zA-Z]{2,}/.test(name)
  const plausibleName = hasLetters && name.length >= 2 && name.length <= 80 && !isMostlyDigits(name)

  // (b) Recognizable numeric/comparison/qualitative result
  const hasResult = hasRecognizableLabResult(row)

  // (c) Known analyte OR has unit/reference range/lab flag
  if (knownAnalyte && hasResult) {
    return "test"
  }

  if (plausibleName && hasResult && (hasUnit || hasRef || hasLabFlag)) {
    // Guard against stray all-caps address/header lines that only have a generic "normal" flag with no unit/ref
    if (!hasUnit && !hasRef && !row.lab_flag) {
      return "needs_review"
    }
    return "test"
  }

  // 4. Uncertain rows that failed the allowlist go into collapsed "Needs review"
  return "needs_review"
}

/**
 * Returns true if the row is a real lab test (kind === "test").
 */
export function isRealLabTest(
  row: Parameters<typeof classifyLabRowKind>[0],
  overrides?: LabRowKindOverrides
): boolean {
  return classifyLabRowKind(row, overrides) === "test"
}

/**
 * Returns true if the row should be excluded from test counts, panels, summaries,
 * flags, Needs Attention, Lab Trends, Compare, Snapshot, and PDFs (i.e. meta OR needs_review).
 */
export function isMetaLabRow(
  row: Parameters<typeof classifyLabRowKind>[0],
  overrides?: LabRowKindOverrides
): boolean {
  return classifyLabRowKind(row, overrides) !== "test"
}

export interface PerReportBigPicture {
  whatsGood: string[]
  whatNeedsAttention: string[]
  whatToBringToDoctor: string[]
  whereToImprove: string[]
}

export interface PerReportAnalysis {
  reportId: string
  testRows: LabResultRow[]
  metaRows: LabResultRow[]
  needsReviewRows: LabResultRow[]
  totalTests: number
  highCount: number
  lowCount: number
  criticalCount: number
  flaggedCount: number
  borderlineCount: number
  normalCount: number
  flaggedRows: LabResultRow[]
  borderlineRows: LabResultRow[]
  panels: Array<[string, LabResultRow[]]>
  summaryText: string
  bigPicture: PerReportBigPicture
}

/**
 * Computes per-report counts, panels, plain-language summary, and Big Picture
 * strictly from real test rows (excluding "meta" and "needs_review" rows).
 * Designed to be called lazily when a report is expanded and cached in memory.
 */
export function buildReportAnalysis(
  report: LabReport,
  allRows: LabResultRow[],
  overrides?: LabRowKindOverrides
): PerReportAnalysis {
  const testRows: LabResultRow[] = []
  const metaRows: LabResultRow[] = []
  const needsReviewRows: LabResultRow[] = []

  for (const row of allRows) {
    const kind = classifyLabRowKind(row, overrides)
    if (kind === "test") {
      testRows.push(row)
    } else if (kind === "needs_review") {
      needsReviewRows.push(row)
    } else {
      metaRows.push(row)
    }
  }

  let highCount = 0
  let lowCount = 0
  let criticalCount = 0
  let borderlineCount = 0
  let normalCount = 0
  const flaggedRows: LabResultRow[] = []
  const borderlineRows: LabResultRow[] = []

  for (const r of testRows) {
    if (r.flag_status === "critical") {
      criticalCount++
      flaggedRows.push(r)
    } else if (r.flag_status === "high") {
      highCount++
      flaggedRows.push(r)
    } else if (r.flag_status === "low") {
      lowCount++
      flaggedRows.push(r)
    } else if (r.is_borderline) {
      borderlineCount++
      borderlineRows.push(r)
      normalCount++
    } else {
      normalCount++
    }
  }

  const flaggedCount = highCount + lowCount + criticalCount
  const totalTests = testRows.length

  // Group real tests by panel
  const panelMap = new Map<string, LabResultRow[]>()
  for (const r of testRows) {
    const panel = r.panel_name || "General"
    const arr = panelMap.get(panel) || []
    arr.push(r)
    panelMap.set(panel, arr)
  }
  const panels = Array.from(panelMap.entries())

  // Recounted plain-language summary (never includes meta or needs_review rows)
  let summaryText = ""
  if (totalTests === 0) {
    summaryText = "No lab test rows found in this report."
  } else if (flaggedCount === 0) {
    summaryText = `All ${totalTests} lab test${totalTests === 1 ? "" : "s"} in this ${report.lab_name || "lab"} report are within the printed reference range.${
      borderlineCount > 0 ? ` ${borderlineCount} ${borderlineCount === 1 ? "result is" : "results are"} near the edge of range.` : ""
    }`
  } else {
    const flaggedPreview = flaggedRows
      .slice(0, 4)
      .map((r) => `${r.test_name} (${r.value_text}${r.unit ? ` ${r.unit}` : ""}, ${r.flag_status.toUpperCase()})`)
      .join(", ")
    summaryText = `Out of ${totalTests} lab test${totalTests === 1 ? "" : "s"} in this ${report.lab_name || "lab"} report, ${normalCount} ${
      normalCount === 1 ? "is" : "are"
    } within the normal range and ${flaggedCount} ${flaggedCount === 1 ? "is" : "are"} flagged outside range: ${flaggedPreview}${
      flaggedRows.length > 4 ? ` (+${flaggedRows.length - 4} more)` : ""
    }.`
  }

  // Per-report Big Picture
  const normalPanels = panels
    .filter(([, rows]) => rows.every((r) => r.flag_status === "normal"))
    .map(([name, rows]) => `${name} (${rows.length} normal)`)

  const whatsGood: string[] = []
  if (normalCount > 0) {
    whatsGood.push(`${normalCount} of ${totalTests} tests are within the lab's normal reference range.`)
  }
  if (normalPanels.length > 0) {
    whatsGood.push(`All-normal panels: ${normalPanels.slice(0, 4).join(", ")}.`)
  }

  const whatNeedsAttention: string[] = flaggedRows.map(
    (r) =>
      `${r.test_name}: ${r.value_text}${r.unit ? ` ${r.unit}` : ""} [${r.flag_status.toUpperCase()}]${
        r.reference_text ? ` (range ${r.reference_text})` : ""
      }`
  )
  if (whatNeedsAttention.length === 0 && borderlineRows.length > 0) {
    borderlineRows.slice(0, 3).forEach((r) => {
      whatNeedsAttention.push(`${r.test_name}: ${r.value_text} ${r.unit || ""} (edge of range ${r.reference_text || ""})`)
    })
  }

  const savedChecklist = Array.isArray(report.big_picture_json?.doctor_checklist)
    ? report.big_picture_json!.doctor_checklist.filter((c) => !/\b(dob|npi|rte|date entered)\b/i.test(c))
    : []
  const whatToBringToDoctor: string[] =
    savedChecklist.length > 0
      ? savedChecklist
      : flaggedRows.length > 0
        ? [
            ...flaggedRows.slice(0, 3).map(
              (r) =>
                `Ask about ${r.test_name} (${r.value_text}${r.unit ? ` ${r.unit}` : ""}, ${r.flag_status}) and whether a retest or follow-up is needed.`
            ),
            "Confirm if fasting, hydration, or current medications could affect any flagged values.",
          ]
        : ["Ask when to schedule your next routine follow-up lab panel."]

  const whereToImprove: string[] = []
  if (flaggedRows.length > 0) {
    whereToImprove.push(
      `Track ${flaggedRows.slice(0, 3).map((r) => r.test_name).join(", ")} on your next lab draw to watch direction of change.`
    )
  }
  if (borderlineRows.length > 0) {
    whereToImprove.push(
      `Monitor borderline ${borderlineRows.slice(0, 2).map((r) => r.test_name).join(", ")} before they drift outside range.`
    )
  }
  if (whereToImprove.length === 0) {
    whereToImprove.push("Keep up your current routine and log future labs to build long-term trends.")
  }

  return {
    reportId: report.id,
    testRows,
    metaRows,
    needsReviewRows,
    totalTests,
    highCount,
    lowCount,
    criticalCount,
    flaggedCount,
    borderlineCount,
    normalCount,
    flaggedRows,
    borderlineRows,
    panels,
    summaryText,
    bigPicture: {
      whatsGood,
      whatNeedsAttention,
      whatToBringToDoctor,
      whereToImprove,
    },
  }
}

export interface LabTrendCardGroup {
  key: string
  testName: string
  panelName: string
  latest: LabTrendPoint
  points: LabTrendPoint[]
  distinctUnits: string[]
  isFlagged: boolean
}

/**
 * Builds Lab Trend groups strictly from real lab tests (kind === "test"):
 * - Excludes meta, needs_review, and mostly-digit names (e.g. "4871", "SALEM NH 03079")
 * - Uses each report's collected date ONLY (ignores OCR-extracted secondary dates like previous_column)
 * - Groups by normalized test name and requires at least one real test reading
 */
export function buildLabTrendCards(
  trends: LabTrendPoint[],
  reports: LabReport[],
  overrides?: LabRowKindOverrides,
  opts?: { search?: string; onlyFlagged?: boolean }
): LabTrendCardGroup[] {
  const reportDateById = new Map<string, string | null>()
  for (const r of reports) {
    reportDateById.set(r.id, r.date_collected || null)
  }

  const groups = new Map<string, LabTrendPoint[]>()
  for (const pt of trends) {
    // Only use actual report rows (not OCR previous_column synthetic dates)
    if (pt.source_kind === "previous_column") continue
    if (classifyLabRowKind(pt, overrides) !== "test") continue
    if (!isKnownLabAnalyte(pt.test_name) && isMostlyDigits(pt.test_name)) continue

    // Always use the parent report's collected date when available
    const reportDate = pt.report_id && reportDateById.has(pt.report_id)
      ? reportDateById.get(pt.report_id) || null
      : pt.date_collected
    const normalizedPt: LabTrendPoint = {
      ...pt,
      date_collected: reportDate,
    }

    const groupKey = pt.normalized_test_key || normalizeAnalyteLookupKey(pt.test_name)
    if (!groupKey) continue
    const arr = groups.get(groupKey) || []
    arr.push(normalizedPt)
    groups.set(groupKey, arr)
  }

  const q = (opts?.search || "").trim().toLowerCase()
  const onlyFlagged = Boolean(opts?.onlyFlagged)

  return Array.from(groups.entries())
    .filter(([, pts]) => pts.length >= 1)
    .map(([key, pts]) => {
      const sorted = [...pts].sort((a, b) => (a.date_collected || "").localeCompare(b.date_collected || ""))
      const latest = sorted[sorted.length - 1]
      const distinctUnits = Array.from(new Set(sorted.map((p) => (p.unit || "").trim()).filter(Boolean)))
      const isFlagged =
        latest.flag_status === "high" || latest.flag_status === "low" || latest.flag_status === "critical"
      return {
        key,
        testName: latest.test_name,
        panelName: latest.panel_name,
        latest,
        points: sorted,
        distinctUnits,
        isFlagged,
      }
    })
    .filter((c) => {
      if (onlyFlagged && !c.isFlagged) return false
      if (!q) return true
      return (
        c.testName.toLowerCase().includes(q) ||
        c.panelName.toLowerCase().includes(q) ||
        c.key.toLowerCase().includes(q)
      )
    })
    .sort((a, b) => {
      if (a.isFlagged !== b.isFlagged) return a.isFlagged ? -1 : 1
      return a.testName.localeCompare(b.testName)
    })
}

export type LabReportSortMode = "newest" | "oldest" | "lab_az" | "doctor_az" | "most_flagged"

export interface ReportQuickStats {
  highCount: number
  lowCount: number
  normalCount: number
  borderlineCount: number
  totalTests: number
  abnormalChips: Array<{ key: string; label: string; status: LabFlagStatus }>
  testNames: string[]
}

export function filterAndSortLabReports(
  reports: LabReport[],
  statsMap: Record<string, ReportQuickStats>,
  opts: {
    search: string
    sort: LabReportSortMode
    flaggedOnly: boolean
    lab: string
    year: string
  }
): LabReport[] {
  const q = opts.search.trim().toLowerCase()
  const filtered = reports.filter((rep) => {
    const stats = statsMap[rep.id]
    const flaggedTotal = stats ? stats.highCount + stats.lowCount : rep.flagged_count || 0
    if (opts.flaggedOnly && flaggedTotal === 0) return false
    if (opts.lab !== "all" && rep.lab_name !== opts.lab) return false
    if (opts.year !== "all" && !(rep.date_collected || "").startsWith(opts.year)) return false
    if (q) {
      const matchLab = (rep.lab_name || "").toLowerCase().includes(q)
      const matchDoc = (rep.ordering_physician || "").toLowerCase().includes(q)
      const matchTest = Boolean(stats?.testNames.some((n) => n.includes(q)))
      if (!matchLab && !matchDoc && !matchTest) return false
    }
    return true
  })

  const sorted = [...filtered]
  if (opts.sort === "newest") {
    sorted.sort((a, b) => (b.date_collected || "").localeCompare(a.date_collected || ""))
  } else if (opts.sort === "oldest") {
    sorted.sort((a, b) => (a.date_collected || "").localeCompare(b.date_collected || ""))
  } else if (opts.sort === "lab_az") {
    sorted.sort((a, b) => (a.lab_name || "").localeCompare(b.lab_name || ""))
  } else if (opts.sort === "doctor_az") {
    sorted.sort((a, b) => (a.ordering_physician || "zzz").localeCompare(b.ordering_physician || "zzz"))
  } else if (opts.sort === "most_flagged") {
    sorted.sort((a, b) => {
      const fa = statsMap[a.id] ? statsMap[a.id].highCount + statsMap[a.id].lowCount : a.flagged_count || 0
      const fb = statsMap[b.id] ? statsMap[b.id].highCount + statsMap[b.id].lowCount : b.flagged_count || 0
      return fb - fa
    })
  }
  return sorted
}
