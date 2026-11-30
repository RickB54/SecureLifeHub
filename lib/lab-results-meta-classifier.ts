import type { LabFlagStatus, LabReport, LabResultRow } from "./lab-results-types"

export type LabRowKind = "test" | "meta"
export type LabRowKindOverrides = Record<string, LabRowKind>

export const LAB_ROW_OVERRIDES_STORAGE_KEY = "slh_lab_row_kind_overrides_v1"

/**
 * Exact or pattern matches for non-test report header / metadata lines that
 * OCR or paste-text parsers can accidentally pick up as rows (patient name,
 * DOB, NPI, Date Entered, Rte/Route, accession/specimen IDs, page numbers, etc.).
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
  /\bspecimen\s*(id|#|number|type|details)?\b/i,
  /\bcontrol\s*(id|#|number)\b/i,
  /\baccount\s*(#|id|number|name)\b/i,
  /\bpatient\s*(name|id|#|number|details|info|sex|gender|age|phone|address)?\b/i,
  /\b(ordering|referring)\s*(physician|doctor|provider|md|clinician)?\b/i,
  /\bphysician\s*(details|name|id|npi)?\b/i,
  /\blab\s*(director|code|id|phone|address|branch)\b/i,
  /\bpage\s+\d+(\s+of\s+\d+)?\b/i,
  /^\s*(phone|fax|tel|telephone|address|city|state|zip|branch|client|facility|location|status|final\s+report|fasting|total\s+volume|sex|gender|age|mrn|chart\s*#|requisition|req\s*#)\s*:?\s*$/i,
  /\bfinal\s+report\b/i,
  /\bplease\s+note\b/i,
  /\bgeneral\s+comments\b/i,
  /\badditional\s+information\b/i,
  /\bordered\s+items\b/i,
  /\btotal\s+volume\b/i,
  /\bfasting\s*:/i,
]

const LAB_COMMA_QUALIFIER_RE = /,\s*(total|direct|indirect|serum|plasma|urine|blood|free|bound|fasting|random|quant|quantitative|qual|qualitative|ratio|calc|calculated|automated|absolute|percent|unconjugated|conjugated)\b/i

export function getLabRowOverrideKey(row: {
  id?: string
  report_id?: string
  test_name?: string
  normalized_test_key?: string
}): string {
  if (row.id) return row.id
  return `${row.report_id || "rep"}::${(row.normalized_test_key || row.test_name || "").toLowerCase()}`
}

/**
 * Classifies a row as "meta" (non-test report header/patient info) or "test".
 * Non-destructive: respects per-row user overrides ("Treat as test / Treat as info").
 */
export function classifyLabRowKind(
  row: {
    id?: string
    report_id?: string
    test_name?: string
    normalized_test_key?: string
    value_text?: string
    unit?: string | null
    reference_text?: string | null
  },
  overrides?: LabRowKindOverrides
): LabRowKind {
  const key = getLabRowOverrideKey(row)
  if (overrides && (overrides[key] === "test" || overrides[key] === "meta")) {
    return overrides[key]
  }

  const name = String(row.test_name || "").trim()
  if (!name) return "meta"

  for (const rx of META_NAME_PATTERNS) {
    if (rx.test(name)) return "meta"
  }

  // Catch date-only or NPI-like 10-digit values with no unit and no reference range
  const val = String(row.value_text || "").trim()
  const hasUnit = Boolean(row.unit && String(row.unit).trim())
  const hasRef = Boolean(
    row.reference_text &&
      String(row.reference_text).trim() &&
      !/^(not\s+estab\.?|n\/a|none|-+)$/i.test(String(row.reference_text).trim())
  )
  if (!hasUnit && !hasRef) {
    if (/^\d{10}$/.test(val)) return "meta" // 10-digit NPI / phone
    if (/^\d{1,2}\/\d{1,2}\/\d{2,4}(\s+\d{1,2}:\d{2})?$/.test(val) && /date|dob|birth|enter|order|report|collect/i.test(name)) {
      return "meta"
    }
    // "Last, First [Middle]" patient header line (only when no unit/ref and not a lab qualifier like "Protein, Total" or "Ferritin, Serum")
    if (
      /^[A-Z][a-zA-Z'-]+,\s+[A-Z][a-zA-Z'-]+(\s+[A-Z]\.?)?$/i.test(name) &&
      !LAB_COMMA_QUALIFIER_RE.test(name)
    ) {
      return "meta"
    }
  }

  return "test"
}

export function isMetaLabRow(
  row: Parameters<typeof classifyLabRowKind>[0],
  overrides?: LabRowKindOverrides
): boolean {
  return classifyLabRowKind(row, overrides) === "meta"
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
 * strictly from real test rows (excluding kind="meta" rows).
 * Designed to be called lazily when a report is expanded and cached in memory.
 */
export function buildReportAnalysis(
  report: LabReport,
  allRows: LabResultRow[],
  overrides?: LabRowKindOverrides
): PerReportAnalysis {
  const testRows: LabResultRow[] = []
  const metaRows: LabResultRow[] = []

  for (const row of allRows) {
    if (classifyLabRowKind(row, overrides) === "meta") {
      metaRows.push(row)
    } else {
      testRows.push(row)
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

  // Recounted plain-language summary (never includes meta rows)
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

  // Per-report Big Picture (What's Good, What Needs Attention, What to Bring to My Doctor, Where I Could Improve)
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

  // Merge existing doctor checklist if present on report, filtered to exclude meta keywords
  const savedChecklist = Array.isArray(report.big_picture_json?.doctor_checklist)
    ? report.big_picture_json!.doctor_checklist.filter((c) => !/\b(dob|npi|rte|date entered)\b/i.test(c))
    : []
  const whatToBringToDoctor: string[] =
    savedChecklist.length > 0
      ? savedChecklist
      : flaggedRows.length > 0
        ? [
            ...flaggedRows.slice(0, 3).map((r) => `Ask about ${r.test_name} (${r.value_text}${r.unit ? ` ${r.unit}` : ""}, ${r.flag_status}) and whether a retest or follow-up is needed.`),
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
