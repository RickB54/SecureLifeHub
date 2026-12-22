"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  FlaskConical,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Search,
  ExternalLink,
  Trash2,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Sparkles,
  FileText,
  TrendingUp,
  Loader2,
  Info,
  HelpCircle,
  GitCompare,
  Calendar,
  User,
  ChevronsDownUp,
  ChevronsUpDown,
  Printer,
  X,
  List,
  Tag,
} from "lucide-react"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceArea,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from "recharts"
import { toast } from "sonner"
import { useAuth } from "./auth-provider"
import {
  LAB_DISCLAIMER,
  LabDraft,
  LabExplanation,
  LabFlagStatus,
  LabReport,
  LabResultRow,
  LabTestAlias,
  LabTrendPoint,
} from "@/lib/lab-results-types"
import {
  deleteLabReport,
  fetchAllLabTrends,
  fetchLabAliases,
  fetchLabDrafts,
  fetchLabExplanation,
  fetchLabReportResults,
  fetchLabReportsPage,
  getOriginalLabFileSignedUrl,
} from "@/lib/lab-results-api"
import { parseComparatorAndNumber } from "@/lib/lab-results-rules"
import {
  LAB_ROW_OVERRIDES_STORAGE_KEY,
  buildLabTrendCards,
  buildReportAnalysis,
  filterAndSortLabReports,
  getLabRowOverrideKey,
  isMetaLabRow,
  isRealLabTest,
  type LabReportSortMode,
  type LabRowKindOverrides,
  type PerReportAnalysis,
  type ReportQuickStats,
} from "@/lib/lab-results-meta-classifier"
import { VitalsSparkline } from "./health-ui/vitals-sparkline"
import { VITAL_TONE_STYLES } from "@/lib/vitalsReference"
import { LabUploadReview } from "./health-ui/lab-upload-review"
import { HealthTooltip } from "./health-ui/health-tooltip"
import { HealthIssueChips, HealthIssueMultiSelect, useHealthIssuesCache } from "./health-ui/health-issue-picker"
import { syncItemIssueLinks } from "@/lib/health-issues-api"

import type { ExtractedVitalMeasurement } from "@/lib/lab-paste-importer"

interface LabResultsPageProps {
  theme?: string
  onOpenHelp?: (targetId?: string) => void
  vitalsContext?: { latestBp?: string | null; latestBmi?: string | null }
  syncGlucoseToVital?: (entry: {
    value: string
    unit: string
    date: string
    context: string
    notes: string
  }) => Promise<void>
  syncMeasurementsToVitals?: (entries: ExtractedVitalMeasurement[]) => Promise<number>
  onLabsChanged?: () => void
}

const LAB_OPEN_STORAGE_KEY = "slh_lab_report_open_v1"
const LAB_PARTS_STORAGE_KEY = "slh_lab_parts_open_v1"
const LAB_INDEX_OPEN_KEY = "slh_lab_index_open_v1"
const LAB_TRENDS_OPEN_KEY = "slh_lab_trends_open_v1"
const LAB_HIDE_NON_TESTS_KEY = "slh_lab_hide_non_tests_v1"

function getFlagBadgeStyle(status: LabFlagStatus, isBorderline: boolean) {
  if (status === "critical") return { label: "CRITICAL", className: VITAL_TONE_STYLES.red.chip }
  if (status === "high") return { label: "HIGH", className: VITAL_TONE_STYLES.orange.chip }
  if (status === "low") return { label: "LOW", className: VITAL_TONE_STYLES.orange.chip }
  if (status === "needs_review") return { label: "NEEDS REVIEW", className: VITAL_TONE_STYLES.yellow.chip }
  if (isBorderline) return { label: "BORDERLINE", className: VITAL_TONE_STYLES.yellow.chip }
  return { label: "NORMAL", className: VITAL_TONE_STYLES.green.chip }
}

function formatDistanceOutside(row: LabResultRow): string | null {
  if (row.value_numeric === null) return null
  if (
    (row.flag_status === "high" || row.flag_status === "critical") &&
    row.reference_high !== null &&
    row.value_numeric > row.reference_high
  ) {
    const diff = Math.round((row.value_numeric - row.reference_high) * 100) / 100
    return `+${diff}${row.unit ? ` ${row.unit}` : ""} above range`
  }
  if (
    (row.flag_status === "low" || row.flag_status === "critical") &&
    row.reference_low !== null &&
    row.value_numeric < row.reference_low
  ) {
    const diff = Math.round((row.reference_low - row.value_numeric) * 100) / 100
    return `-${diff}${row.unit ? ` ${row.unit}` : ""} below range`
  }
  return null
}

function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export default function LabResultsPage({
  onOpenHelp,
  vitalsContext,
  syncGlucoseToVital,
  syncMeasurementsToVitals,
  onLabsChanged,
}: LabResultsPageProps) {
  const { user } = useAuth()
  const userId = user?.id || ""
  const { links: labIssueLinks } = useHealthIssuesCache(userId)

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [reports, setReports] = useState<LabReport[]>([])
  const [totalReports, setTotalReports] = useState(0)
  const [historyPage, setHistoryPage] = useState(0)
  const [loadingMoreReports, setLoadingMoreReports] = useState(false)
  const PAGE_SIZE = 20

  // Lazy-loaded & cached full results per report ID
  const [reportResultsCache, setReportResultsCache] = useState<Record<string, LabResultRow[]>>({})
  const [loadingReportId, setLoadingReportId] = useState<string | null>(null)

  // Compare to prior report
  const [compareForReportId, setCompareForReportId] = useState<string | null>(null)
  const [compareReport, setCompareReport] = useState<LabReport | null>(null)
  const [compareResults, setCompareResults] = useState<LabResultRow[]>([])

  // Trends (ONE lightweight query for whole page)
  const [trends, setTrends] = useState<LabTrendPoint[]>([])
  const [trendSearch, setTrendSearch] = useState("")
  const [onlyFlaggedTrends, setOnlyFlaggedTrends] = useState(false)
  const [expandedTrendKey, setExpandedTrendKey] = useState<string | null>(null)
  const [selectedTrendTestKey, setSelectedTrendTestKey] = useState<string | null>(null)

  // Drafts & Aliases
  const [drafts, setDrafts] = useState<LabDraft[]>([])
  const [userAliases, setUserAliases] = useState<LabTestAlias[]>([])

  // Device-local open/closed state (hydrated in useEffect to prevent hydration mismatch)
  const [expandedReportIds, setExpandedReportIds] = useState<Record<string, boolean>>({})
  const [openPartsMap, setOpenPartsMap] = useState<Record<string, boolean>>({})
  const [indexOpen, setIndexOpen] = useState<boolean>(true)
  const [trendsSectionOpen, setTrendsSectionOpen] = useState<boolean>(false)
  const [prefsHydrated, setPrefsHydrated] = useState(false)
  const hasStoredOpenPrefsRef = useRef(false)

  // Per-row "Treat as test / Treat as info" non-destructive overrides (remembered by row name)
  const [rowKindOverrides, setRowKindOverrides] = useState<LabRowKindOverrides>({})
  const [hideNonTests, setHideNonTests] = useState<boolean>(true)

  // Toolbar filters, sort, search, print selection
  const [reportSearch, setReportSearch] = useState("")
  const [reportSort, setReportSort] = useState<LabReportSortMode>("newest")
  const [reportFlaggedOnly, setReportFlaggedOnly] = useState(false)
  const [reportLabFilter, setReportLabFilter] = useState("all")
  const [reportYearFilter, setReportYearFilter] = useState("all")
  const [selectedPrintIds, setSelectedPrintIds] = useState<string[]>([])
  const [includePatientDetailsInPdf, setIncludePatientDetailsInPdf] = useState(false)

  // Per-panel collapse, row explanations (lazy), row lab notes
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>({})
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({})
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({})
  const [loadedExplanations, setLoadedExplanations] = useState<Record<string, LabExplanation | null>>({})
  const [loadingExpKey, setLoadingExpKey] = useState<string | null>(null)
  const [showUploadPanel, setShowUploadPanel] = useState(false)

  // Hydrate all device-local preferences in useEffect (zero hydration mismatch)
  useEffect(() => {
    try {
      const rawOpen = localStorage.getItem(LAB_OPEN_STORAGE_KEY)
      if (rawOpen) {
        const parsed = JSON.parse(rawOpen)
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
          setExpandedReportIds(parsed)
          hasStoredOpenPrefsRef.current = true
        }
      }
      const rawParts = localStorage.getItem(LAB_PARTS_STORAGE_KEY)
      if (rawParts) {
        const parsed = JSON.parse(rawParts)
        if (parsed && typeof parsed === "object") setOpenPartsMap(parsed)
      }
      const rawIndex = localStorage.getItem(LAB_INDEX_OPEN_KEY)
      if (rawIndex !== null) setIndexOpen(rawIndex === "true")
      const rawTrends = localStorage.getItem(LAB_TRENDS_OPEN_KEY)
      if (rawTrends !== null) setTrendsSectionOpen(rawTrends === "true")
      const rawOverrides = localStorage.getItem(LAB_ROW_OVERRIDES_STORAGE_KEY)
      if (rawOverrides) {
        const parsed = JSON.parse(rawOverrides)
        if (parsed && typeof parsed === "object") setRowKindOverrides(parsed)
      }
      const rawHideNonTests = localStorage.getItem(LAB_HIDE_NON_TESTS_KEY)
      if (rawHideNonTests !== null) setHideNonTests(rawHideNonTests === "true")
    } catch {
      // ignore
    } finally {
      setPrefsHydrated(true)
    }
  }, [])

  const persistExpandedReports = (next: Record<string, boolean>) => {
    setExpandedReportIds(next)
    hasStoredOpenPrefsRef.current = true
    try {
      localStorage.setItem(LAB_OPEN_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  const toggleReportPart = (reportId: string, part: string, defaultOpen = true) => {
    const key = `${reportId}:${part}`
    const current = key in openPartsMap ? openPartsMap[key] : defaultOpen
    const next = { ...openPartsMap, [key]: !current }
    setOpenPartsMap(next)
    try {
      localStorage.setItem(LAB_PARTS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  const isPartOpen = (reportId: string, part: string, defaultOpen = true): boolean => {
    const key = `${reportId}:${part}`
    return key in openPartsMap ? openPartsMap[key] : defaultOpen
  }

  const toggleIndexOpen = () => {
    const next = !indexOpen
    setIndexOpen(next)
    try {
      localStorage.setItem(LAB_INDEX_OPEN_KEY, String(next))
    } catch {
      // ignore
    }
  }

  const toggleTrendsSectionOpen = () => {
    const next = !trendsSectionOpen
    setTrendsSectionOpen(next)
    try {
      localStorage.setItem(LAB_TRENDS_OPEN_KEY, String(next))
    } catch {
      // ignore
    }
  }

  const toggleHideNonTests = () => {
    const next = !hideNonTests
    setHideNonTests(next)
    try {
      localStorage.setItem(LAB_HIDE_NON_TESTS_KEY, String(next))
    } catch {
      // ignore
    }
  }

  const toggleRowKindOverride = (row: LabResultRow, nextKind: "test" | "meta") => {
    const key = getLabRowOverrideKey(row)
    const next: LabRowKindOverrides = { ...rowKindOverrides, [key]: nextKind }
    setRowKindOverrides(next)
    try {
      localStorage.setItem(LAB_ROW_OVERRIDES_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    toast.success(
      nextKind === "meta"
        ? `Moved "${row.test_name}" to Report details (remembered for future uploads)`
        : `Treated "${row.test_name}" as a lab test (remembered for future uploads)`
    )
  }

  const ensureReportResultsLoaded = async (reportId: string): Promise<LabResultRow[]> => {
    if (reportResultsCache[reportId]) return reportResultsCache[reportId]
    setLoadingReportId(reportId)
    try {
      const rows = await fetchLabReportResults(userId, reportId)
      setReportResultsCache((prev) => ({ ...prev, [reportId]: rows }))
      return rows
    } finally {
      setLoadingReportId((cur) => (cur === reportId ? null : cur))
    }
  }

  // Initial single fetch per page visit (no polling, no realtime; never reopens collapsed reports)
  useEffect(() => {
    if (!userId || !prefsHydrated) {
      if (!userId) setLoading(false)
      return
    }
    let mounted = true
    const load = async () => {
      setLoading(true)
      setErrorMsg(null)
      try {
        const [pageRes, trendRows, draftRows, aliasRows] = await Promise.all([
          fetchLabReportsPage(userId, 0, PAGE_SIZE),
          fetchAllLabTrends(userId),
          fetchLabDrafts(userId),
          fetchLabAliases(userId),
        ])
        if (!mounted) return
        setReports(pageRes.reports)
        setTotalReports(pageRes.totalCount)
        setTrends(trendRows)
        setDrafts(draftRows)
        setUserAliases(aliasRows)

        if (pageRes.reports.length === 0) {
          setShowUploadPanel(true)
        } else {
          const newest = pageRes.reports[0]
          // Default: newest report expanded, older reports collapsed (only if user has no saved preference yet)
          setExpandedReportIds((prev) => {
            if (hasStoredOpenPrefsRef.current) return prev
            return { [newest.id]: true }
          })

          // Lazy-load ONLY currently expanded reports (never reopen collapsed ones)
          const shouldLoadNewest = !hasStoredOpenPrefsRef.current || Boolean(expandedReportIds[newest.id])
          if (shouldLoadNewest) {
            const rows = await fetchLabReportResults(userId, newest.id)
            if (mounted) {
              setReportResultsCache((prev) => ({ ...prev, [newest.id]: rows }))
            }
          }
        }
      } catch (err: any) {
        if (mounted) setErrorMsg(err?.message || "Could not load lab results.")
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, prefsHydrated])

  const toggleReportAccordion = async (rep: LabReport) => {
    const isCurrentlyOpen = Boolean(expandedReportIds[rep.id])
    const next = { ...expandedReportIds, [rep.id]: !isCurrentlyOpen }
    persistExpandedReports(next)
    if (!isCurrentlyOpen && !reportResultsCache[rep.id]) {
      try {
        await ensureReportResultsLoaded(rep.id)
      } catch (err: any) {
        toast.error(err?.message || "Could not load report details")
      }
    }
  }

  const jumpToAndExpandReport = async (rep: LabReport) => {
    if (!expandedReportIds[rep.id]) {
      persistExpandedReports({ ...expandedReportIds, [rep.id]: true })
    }
    if (!reportResultsCache[rep.id]) {
      ensureReportResultsLoaded(rep.id).catch(() => {})
    }
    requestAnimationFrame(() => {
      document.getElementById(`lab-report-card-${rep.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      })
    })
  }

  const handleShowMoreReports = async () => {
    if (loadingMoreReports || reports.length >= totalReports) return
    setLoadingMoreReports(true)
    try {
      const nextPage = historyPage + 1
      const pageRes = await fetchLabReportsPage(userId, nextPage, PAGE_SIZE)
      setHistoryPage(nextPage)
      setReports((prev) => {
        const seen = new Set(prev.map((r) => r.id))
        return [...prev, ...pageRes.reports.filter((r) => !seen.has(r.id))]
      })
      setTotalReports(pageRes.totalCount)
    } catch (err: any) {
      toast.error(err?.message || "Failed to load more reports")
    } finally {
      setLoadingMoreReports(false)
    }
  }

  // Lazy per-report analysis cache (recomputed only when cached rows or overrides change)
  const analysisByReportId = useMemo(() => {
    const map: Record<string, PerReportAnalysis> = {}
    for (const rep of reports) {
      const rows = reportResultsCache[rep.id]
      if (rows) {
        map[rep.id] = buildReportAnalysis(rep, rows, rowKindOverrides)
      }
    }
    return map
  }, [reports, reportResultsCache, rowKindOverrides])

  // Compact header stats per report (prefers full cached analysis, falls back to meta-filtered trends — zero extra queries)
  const reportStatsMap = useMemo<Record<string, ReportQuickStats>>(() => {
    const map: Record<string, ReportQuickStats> = {}

    for (const pt of trends) {
      if (!pt.report_id || pt.source_kind === "previous_column") continue
      if (isMetaLabRow(pt, rowKindOverrides)) continue
      if (!map[pt.report_id]) {
        map[pt.report_id] = {
          highCount: 0,
          lowCount: 0,
          normalCount: 0,
          borderlineCount: 0,
          totalTests: 0,
          abnormalChips: [],
          testNames: [],
        }
      }
      const entry = map[pt.report_id]
      entry.totalTests++
      entry.testNames.push(pt.test_name.toLowerCase())
      if (pt.flag_status === "high" || pt.flag_status === "critical") {
        entry.highCount++
        entry.abnormalChips.push({
          key: pt.normalized_test_key,
          label: `${pt.test_name} ${pt.value_text} ${pt.flag_status === "critical" ? "!" : "H"}`,
          status: pt.flag_status,
        })
      } else if (pt.flag_status === "low") {
        entry.lowCount++
        entry.abnormalChips.push({
          key: pt.normalized_test_key,
          label: `${pt.test_name} ${pt.value_text} L`,
          status: pt.flag_status,
        })
      } else {
        entry.normalCount++
        if (pt.is_borderline) entry.borderlineCount++
      }
    }

    // Override with exact analysis for any report whose full rows are loaded
    for (const [repId, analysis] of Object.entries(analysisByReportId)) {
      map[repId] = {
        highCount: analysis.highCount + analysis.criticalCount,
        lowCount: analysis.lowCount,
        normalCount: analysis.normalCount,
        borderlineCount: analysis.borderlineCount,
        totalTests: analysis.totalTests,
        abnormalChips: analysis.flaggedRows.map((r) => ({
          key: r.normalized_test_key,
          label: `${r.test_name} ${r.value_text} ${r.flag_status === "low" ? "L" : r.flag_status === "critical" ? "!" : "H"}`,
          status: r.flag_status,
        })),
        testNames: analysis.testRows.map((r) => r.test_name.toLowerCase()),
      }
    }

    return map
  }, [trends, analysisByReportId, rowKindOverrides])

  const distinctLabs = useMemo(
    () => Array.from(new Set(reports.map((r) => r.lab_name).filter(Boolean))).sort(),
    [reports]
  )
  const distinctYears = useMemo(
    () =>
      Array.from(
        new Set(
          reports
            .map((r) => (r.date_collected ? r.date_collected.slice(0, 4) : ""))
            .filter((y) => /^\d{4}$/.test(y))
        )
      ).sort((a, b) => b.localeCompare(a)),
    [reports]
  )

  const filteredSortedReports = useMemo(
    () =>
      filterAndSortLabReports(reports, reportStatsMap, {
        search: reportSearch,
        sort: reportSort,
        flaggedOnly: reportFlaggedOnly,
        lab: reportLabFilter,
        year: reportYearFilter,
      }),
    [reports, reportStatsMap, reportSearch, reportSort, reportFlaggedOnly, reportLabFilter, reportYearFilter]
  )

  const allVisibleExpanded =
    filteredSortedReports.length > 0 && filteredSortedReports.every((r) => Boolean(expandedReportIds[r.id]))

  const handleToggleExpandAllReports = async () => {
    if (allVisibleExpanded) {
      const next: Record<string, boolean> = { ...expandedReportIds }
      for (const r of filteredSortedReports) next[r.id] = false
      persistExpandedReports(next)
    } else {
      const next: Record<string, boolean> = { ...expandedReportIds }
      for (const r of filteredSortedReports) next[r.id] = true
      persistExpandedReports(next)
      for (const r of filteredSortedReports.slice(0, 10)) {
        if (!reportResultsCache[r.id]) {
          await ensureReportResultsLoaded(r.id).catch(() => {})
        }
      }
    }
  }

  const handleCompareToPrior = async (rep: LabReport) => {
    const idx = reports.findIndex((r) => r.id === rep.id)
    const prior = idx >= 0 && idx + 1 < reports.length ? reports[idx + 1] : null
    if (!prior) {
      toast.info("No earlier report available to compare.")
      return
    }
    if (compareForReportId === rep.id && compareReport?.id === prior.id) {
      setCompareForReportId(null)
      setCompareReport(null)
      setCompareResults([])
      return
    }
    try {
      const rows = await ensureReportResultsLoaded(prior.id)
      setCompareForReportId(rep.id)
      setCompareReport(prior)
      setCompareResults(rows)
      if (!expandedReportIds[rep.id]) {
        persistExpandedReports({ ...expandedReportIds, [rep.id]: true })
      }
      toast.success(`Comparing with ${prior.lab_name} (${prior.date_collected || "Prior"})`)
    } catch (err: any) {
      toast.error(err?.message || "Could not load prior report")
    }
  }

  const compareMap = useMemo(() => {
    const map = new Map<string, LabResultRow>()
    for (const r of compareResults) {
      if (!isMetaLabRow(r, rowKindOverrides)) {
        map.set(r.normalized_test_key, r)
      }
    }
    return map
  }, [compareResults, rowKindOverrides])

  const handleViewOriginal = async (rep: LabReport) => {
    if (!rep.source_file_path) {
      toast.info("No original file was stored for this report.")
      return
    }
    try {
      const url = await getOriginalLabFileSignedUrl(rep.source_file_path)
      window.open(url, "_blank", "noopener,noreferrer")
    } catch (err: any) {
      toast.error(err?.message || "Could not generate secure link")
    }
  }

  const handleDeleteReport = async (rep: LabReport) => {
    if (!confirm(`Delete ${rep.lab_name} report (${rep.date_collected || "No date"}) and its stored file?`)) return
    try {
      await deleteLabReport(userId, rep)
      setReports((prev) => prev.filter((r) => r.id !== rep.id))
      setTotalReports((c) => Math.max(0, c - 1))
      setSelectedPrintIds((prev) => prev.filter((id) => id !== rep.id))
      const nextTrends = await fetchAllLabTrends(userId, true)
      setTrends(nextTrends)
      onLabsChanged?.()
      toast.success("Lab report and stored file deleted.")
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete report")
    }
  }

  const toggleRowExplanation = async (row: LabResultRow) => {
    const rowId = row.id || `${row.normalized_test_key}-${row.test_name}`
    const willOpen = !expandedRows[rowId]
    setExpandedRows((prev) => ({ ...prev, [rowId]: willOpen }))
    if (willOpen && !(row.normalized_test_key in loadedExplanations) && userId) {
      setLoadingExpKey(row.normalized_test_key)
      const exp = await fetchLabExplanation(userId, row.normalized_test_key)
      setLoadedExplanations((prev) => ({ ...prev, [row.normalized_test_key]: exp }))
      setLoadingExpKey(null)
    }
  }

  // Print / PDF for checked reports in index (Letter size, highlighted flags, footer with generation date, excludes patient details by default)
  const handlePrintSelectedReports = async () => {
    const targetReports =
      selectedPrintIds.length > 0
        ? filteredSortedReports.filter((r) => selectedPrintIds.includes(r.id))
        : filteredSortedReports.slice(0, 1)

    if (targetReports.length === 0) {
      toast.info("No lab reports selected to print.")
      return
    }

    const generatedOn = new Date().toLocaleString()
    const sectionsHtml: string[] = []

    for (const rep of targetReports) {
      const rows = reportResultsCache[rep.id] || (await ensureReportResultsLoaded(rep.id).catch(() => []))
      const analysis = buildReportAnalysis(rep, rows, rowKindOverrides)

      const patientHeaderHtml = includePatientDetailsInPdf
        ? `<p style="margin:0 0 8px 0;font-size:11px;color:#334155;">${
            rep.patient_name ? `<strong>Patient:</strong> ${escapeHtml(rep.patient_name)}` : ""
          }${rep.dob ? ` &bull; <strong>DOB:</strong> ${escapeHtml(rep.dob)}` : ""}</p>`
        : ""

      const rowsHtml = analysis.testRows
        .map((r) => {
          const isFlagged = r.flag_status === "high" || r.flag_status === "low" || r.flag_status === "critical"
          const rowBg = isFlagged ? "background:#fff7ed;" : ""
          const flagColor = isFlagged ? "color:#c2410c;font-weight:800;" : "color:#15803d;font-weight:700;"
          return `
            <tr style="${rowBg}">
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:600;">${escapeHtml(r.test_name)}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${escapeHtml(r.value_text)} ${escapeHtml(r.unit || "")}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;color:#475569;">${escapeHtml(r.reference_text || "—")}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-transform:uppercase;${flagColor}">${escapeHtml(r.flag_status)}</td>
            </tr>`
        })
        .join("")

      sectionsHtml.push(`
        <section style="margin-bottom:28px;page-break-after:auto;break-inside:avoid-page;">
          <h2 style="margin:0 0 4px 0;font-size:16px;color:#0f172a;">${escapeHtml(rep.lab_name)} — ${escapeHtml(rep.date_collected || "No date")}</h2>
          <p style="margin:0 0 6px 0;font-size:12px;color:#475569;">
            ${rep.ordering_physician ? `Ordering Doctor: ${escapeHtml(rep.ordering_physician)} &bull; ` : ""}${analysis.totalTests} tests (${analysis.flaggedCount} flagged, ${analysis.normalCount} normal)
          </p>
          ${patientHeaderHtml}
          <p style="margin:0 0 10px 0;font-size:12px;color:#1e293b;background:#f8fafc;padding:8px 10px;border-radius:6px;border:1px solid #e2e8f0;">
            ${escapeHtml(analysis.summaryText)}
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#f1f5f9;text-align:left;">
                <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">Test</th>
                <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">Result</th>
                <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">Reference Range</th>
                <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">Status</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </section>`)
    }

    const win = window.open("", "_blank", "width=920,height=720")
    if (!win) {
      toast.error("Please allow popups to print or save PDF.")
      return
    }
    win.document.write(
      `<!doctype html><html><head><title>Lab Results Report</title><style>body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#0f172a;}@page{size:letter;margin:0.6in;}footer{margin-top:24px;padding-top:10px;border-top:1px solid #cbd5e1;font-size:10px;color:#64748b;display:flex;justify-content:space-between;}</style></head><body><h1 style="margin-top:0;font-size:20px;">Lab Results (${targetReports.length} report${targetReports.length === 1 ? "" : "s"})</h1>${sectionsHtml.join("")}<footer><span>${escapeHtml(LAB_DISCLAIMER)}</span><span>Generated ${escapeHtml(generatedOn)}</span></footer><script>window.onload=function(){window.print();}</script></body></html>`
    )
    win.document.close()
  }

  // Group Lab Trends strictly from real lab tests (kind === "test") using each report's collected date only
  const trendCards = useMemo(
    () =>
      buildLabTrendCards(trends, reports, rowKindOverrides, {
        search: trendSearch,
        onlyFlagged: onlyFlaggedTrends,
      }),
    [trends, reports, trendSearch, onlyFlaggedTrends, rowKindOverrides]
  )

  // Trend modal data when tapping any test name (report collected date only, real tests only)
  const selectedTrendData = useMemo(() => {
    if (!selectedTrendTestKey) return null
    const reportDateById = new Map<string, string | null>(reports.map((r) => [r.id, r.date_collected || null]))
    const pts = trends
      .filter(
        (t) =>
          t.source_kind !== "previous_column" &&
          t.normalized_test_key === selectedTrendTestKey &&
          isRealLabTest(t, rowKindOverrides)
      )
      .map((t) => ({
        ...t,
        date_collected:
          t.report_id && reportDateById.has(t.report_id)
            ? reportDateById.get(t.report_id) || null
            : t.date_collected,
      }))
      .sort((a, b) => (a.date_collected || "").localeCompare(b.date_collected || ""))
    if (pts.length === 0) return null
    const latest = pts[pts.length - 1]
    const chartPoints = pts
      .filter((p) => p.value_numeric !== null)
      .map((p) => ({
        date: p.date_collected || "N/A",
        value: p.value_numeric,
        unit: p.unit,
      }))
    return {
      testName: latest.test_name,
      unit: latest.unit,
      referenceText: latest.reference_text,
      refLow: latest.reference_low,
      refHigh: latest.reference_high,
      points: pts,
      chartPoints,
    }
  }, [selectedTrendTestKey, trends, reports, rowKindOverrides])

  if (!userId) {
    return (
      <div className="p-8 text-center text-sm text-gray-400">
        Sign in to view and upload your Lab Results.
      </div>
    )
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* 1. PAGE HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-white flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-cyan-400" />
            Lab Results
            {onOpenHelp && (
              <HealthTooltip content="Open Lab Results Help guide">
                <button
                  type="button"
                  onClick={() => onOpenHelp("lab-results")}
                  className="p-1 text-gray-400 hover:text-cyan-400 cursor-pointer"
                  aria-label="Lab Results Help"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}
          </h2>
          <p className="text-xs text-gray-400">
            Per-report summaries, panels, plain-language explanations, and cross-report trends.
          </p>
        </div>

        <HealthTooltip content="Upload PDF/image lab reports, paste text, or enter results manually">
          <button
            type="button"
            onClick={() => setShowUploadPanel((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-md shadow-blue-600/20"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            {showUploadPanel ? "Hide Upload / Queue" : `Upload / Add Lab${drafts.length > 0 ? ` (${drafts.length} pending)` : ""}`}
          </button>
        </HealthTooltip>
      </div>

      {/* Upload / Batch Queue Panel */}
      {(showUploadPanel || drafts.length > 0) && (
        <LabUploadReview
          userId={userId}
          drafts={drafts}
          setDrafts={setDrafts}
          userAliases={userAliases}
          onAliasesUpdated={setUserAliases}
          vitalsContext={vitalsContext}
          syncGlucoseToVital={syncGlucoseToVital}
          syncMeasurementsToVitals={syncMeasurementsToVitals}
          onUndoSavedReport={async (reportId) => {
            await deleteLabReport(userId, { id: reportId, source_file_path: null })
            const [pageRes, trendRows] = await Promise.all([
              fetchLabReportsPage(userId, 0, PAGE_SIZE),
              fetchAllLabTrends(userId, true),
            ])
            setReports(pageRes.reports)
            setTotalReports(pageRes.totalCount)
            setTrends(trendRows)
            onLabsChanged?.()
          }}
          onReportSaved={async (saved) => {
            const [pageRes, trendRows] = await Promise.all([
              fetchLabReportsPage(userId, 0, PAGE_SIZE),
              fetchAllLabTrends(userId, true),
            ])
            setReports(pageRes.reports)
            setTotalReports(pageRes.totalCount)
            setTrends(trendRows)
            setShowUploadPanel(false)
            // Open newly added report and scroll into view
            persistExpandedReports({ ...expandedReportIds, [saved.id]: true })
            await ensureReportResultsLoaded(saved.id).catch(() => {})
            onLabsChanged?.()
            requestAnimationFrame(() => {
              document.getElementById(`lab-report-card-${saved.id}`)?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              })
            })
          }}
        />
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="p-10 rounded-2xl bg-black border border-white/10 text-center text-xs text-gray-400">
          <Loader2 className="h-5 w-5 inline mr-2 animate-spin text-cyan-400" /> Loading lab reports...
        </div>
      ) : reports.length === 0 ? (
        <div className="p-10 rounded-2xl bg-black border border-dashed border-white/15 text-center space-y-2">
          <FlaskConical className="h-8 w-8 text-cyan-400/60 mx-auto" />
          <p className="text-sm font-bold text-white">No lab reports yet</p>
          <p className="text-xs text-gray-400">
            Click <strong>Upload / Add Lab</strong> above to upload a report or paste copied lab text.
          </p>
        </div>
      ) : (
        <>
          {/* 2. STICKY TOOLBAR */}
          <div className="sticky top-0 z-30 -mx-1 px-3 py-2.5 rounded-2xl bg-[#121212]/95 backdrop-blur-md border border-white/10 shadow-lg space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
              <div className="relative lg:col-span-2">
                <Search className="h-3.5 w-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder="Search test name, lab, or doctor..."
                  aria-label="Search lab reports"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <select
                value={reportSort}
                onChange={(e) => setReportSort(e.target.value as LabReportSortMode)}
                aria-label="Sort lab reports"
                className="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
              >
                <option value="newest" className="bg-slate-900">Sort: Newest</option>
                <option value="oldest" className="bg-slate-900">Sort: Oldest</option>
                <option value="lab_az" className="bg-slate-900">Sort: Lab A–Z</option>
                <option value="doctor_az" className="bg-slate-900">Sort: Doctor A–Z</option>
                <option value="most_flagged" className="bg-slate-900">Sort: Most flagged</option>
              </select>

              <select
                value={reportLabFilter}
                onChange={(e) => setReportLabFilter(e.target.value)}
                aria-label="Filter by lab"
                className="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
              >
                <option value="all" className="bg-slate-900">All labs</option>
                {distinctLabs.map((l) => (
                  <option key={l} value={l} className="bg-slate-900">{l}</option>
                ))}
              </select>

              <select
                value={reportYearFilter}
                onChange={(e) => setReportYearFilter(e.target.value)}
                aria-label="Filter by year"
                className="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
              >
                <option value="all" className="bg-slate-900">All years</option>
                {distinctYears.map((y) => (
                  <option key={y} value={y} className="bg-slate-900">{y}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setReportFlaggedOnly((v) => !v)}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  reportFlaggedOnly
                    ? "bg-orange-500/20 border-orange-500/40 text-orange-200"
                    : "bg-white/5 border-white/10 text-gray-300 hover:text-white"
                }`}
              >
                {reportFlaggedOnly ? "Flagged only: ON" : "Flagged only"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
              <HealthTooltip content={allVisibleExpanded ? "Collapse all lab reports" : "Expand all lab reports"}>
                <button
                  type="button"
                  onClick={handleToggleExpandAllReports}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
                >
                  {allVisibleExpanded ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
                  <span>{allVisibleExpanded ? "Collapse all" : "Expand all"}</span>
                </button>
              </HealthTooltip>

              <div className="flex flex-wrap items-center gap-2.5">
                <HealthTooltip content="Hide non-test header, address, and info lines by default (they remain safely in Report details)">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={hideNonTests}
                      onChange={toggleHideNonTests}
                      className="rounded accent-cyan-500 cursor-pointer"
                    />
                    <span>Hide non-tests</span>
                  </label>
                </HealthTooltip>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includePatientDetailsInPdf}
                    onChange={(e) => setIncludePatientDetailsInPdf(e.target.checked)}
                    className="rounded accent-cyan-500 cursor-pointer"
                  />
                  <span>Include patient details</span>
                </label>

                <HealthTooltip content="Print or save Letter-size PDF for checked reports in the index (or newest report)">
                  <button
                    type="button"
                    onClick={handlePrintSelectedReports}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print / PDF{selectedPrintIds.length > 0 ? ` (${selectedPrintIds.length})` : ""}</span>
                  </button>
                </HealthTooltip>
              </div>
            </div>
          </div>

          {/* 3. COLLAPSIBLE REPORTS INDEX (default open, compact row per report) */}
          <div className="rounded-2xl bg-black border border-white/15 overflow-hidden">
            <button
              type="button"
              onClick={toggleIndexOpen}
              aria-expanded={indexOpen}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
            >
              <div className="flex items-center gap-2">
                <List className="h-4 w-4 text-cyan-400" />
                <span className="text-xs font-black uppercase tracking-wider text-white">
                  Reports Index ({filteredSortedReports.length}
                  {filteredSortedReports.length !== totalReports ? ` of ${totalReports}` : ""})
                </span>
              </div>
              {indexOpen ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
            </button>

            {indexOpen && (
              <div className="border-t border-white/10 divide-y divide-white/5 max-h-60 overflow-y-auto">
                {filteredSortedReports.map((rep) => {
                  const st = reportStatsMap[rep.id]
                  const flaggedCount = st ? st.highCount + st.lowCount : rep.flagged_count || 0
                  const checked = selectedPrintIds.includes(rep.id)
                  return (
                    <div
                      key={rep.id}
                      className="px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03] text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedPrintIds((prev) =>
                              prev.includes(rep.id) ? prev.filter((id) => id !== rep.id) : [...prev, rep.id]
                            )
                          }
                          aria-label={`Select ${rep.lab_name} ${rep.date_collected || ""} for Print/PDF`}
                          className="rounded accent-cyan-500 cursor-pointer shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => jumpToAndExpandReport(rep)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span className="font-bold text-white shrink-0">{rep.date_collected || "No date"}</span>
                          <span className="text-cyan-300 font-semibold truncate">{rep.lab_name}</span>
                          {rep.ordering_physician && (
                            <span className="text-gray-400 truncate hidden sm:inline">&bull; {rep.ordering_physician}</span>
                          )}
                        </button>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          flaggedCount > 0 ? VITAL_TONE_STYLES.orange.chip : VITAL_TONE_STYLES.green.chip
                        }`}
                      >
                        {flaggedCount > 0 ? `${flaggedCount} flagged` : "All normal"}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* 4. PER-REPORT ACCORDIONS (EVERYTHING FOR EACH REPORT INSIDE ITS OWN ACCORDION) */}
          <div className="space-y-3">
            {filteredSortedReports.map((rep) => {
              const isExpanded = Boolean(expandedReportIds[rep.id])
              const stats = reportStatsMap[rep.id]
              const analysis = analysisByReportId[rep.id]
              const highCount = analysis ? analysis.highCount + analysis.criticalCount : stats?.highCount ?? 0
              const lowCount = analysis ? analysis.lowCount : stats?.lowCount ?? 0
              const normalCount = analysis ? analysis.normalCount : stats?.normalCount ?? 0
              const borderlineCount = analysis ? analysis.borderlineCount : stats?.borderlineCount ?? 0
              const isComparingThis = compareForReportId === rep.id && compareReport !== null

              return (
                <article
                  key={rep.id}
                  id={`lab-report-card-${rep.id}`}
                  className="rounded-2xl bg-black border border-white/15 overflow-hidden scroll-mt-28"
                >
                  {/* Accordion Header (full clickable & keyboard-accessible) */}
                  <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
                    <button
                      type="button"
                      onClick={() => toggleReportAccordion(rep)}
                      aria-expanded={isExpanded}
                      className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span className="mt-0.5 text-gray-400 shrink-0">
                        {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-white">{rep.date_collected || "No date"}</span>
                          <span className="text-xs font-bold text-cyan-300">{rep.lab_name}</span>
                          {rep.ordering_physician && (
                            <span className="text-xs text-gray-400 inline-flex items-center gap-1">
                              <User className="h-3 w-3" /> {rep.ordering_physician}
                            </span>
                          )}
                        </div>
                        <HealthIssueChips userId={userId} itemType="lab" itemId={rep.id} />
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                          {highCount > 0 && (
                            <span className={`px-1.5 py-0.5 rounded font-bold border ${VITAL_TONE_STYLES.orange.chip}`}>
                              {highCount} High
                            </span>
                          )}
                          {lowCount > 0 && (
                            <span className={`px-1.5 py-0.5 rounded font-bold border ${VITAL_TONE_STYLES.orange.chip}`}>
                              {lowCount} Low
                            </span>
                          )}
                          <span className={`px-1.5 py-0.5 rounded font-bold border ${VITAL_TONE_STYLES.green.chip}`}>
                            {normalCount} Normal
                          </span>
                          {borderlineCount > 0 && (
                            <span className={`px-1.5 py-0.5 rounded font-bold border ${VITAL_TONE_STYLES.yellow.chip}`}>
                              {borderlineCount} Borderline
                            </span>
                          )}
                          {stats?.abnormalChips.slice(0, 5).map((chip, idx) => (
                            <span
                              key={`${chip.key}-${idx}`}
                              className="px-1.5 py-0.5 rounded bg-orange-500/10 border border-orange-500/25 text-orange-200 font-semibold"
                            >
                              {chip.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <HealthTooltip content="Compare this report to the previous report">
                        <button
                          type="button"
                          onClick={() => handleCompareToPrior(rep)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                            isComparingThis
                              ? "bg-cyan-600/25 border-cyan-500/40 text-cyan-200"
                              : "bg-white/5 hover:bg-white/10 border-white/10 text-cyan-300"
                          }`}
                        >
                          <GitCompare className="h-3 w-3" />
                          <span className="hidden sm:inline">{isComparingThis ? "Comparing" : "Compare"}</span>
                        </button>
                      </HealthTooltip>
                      <HealthTooltip content="Delete this lab report">
                        <button
                          type="button"
                          onClick={() => handleDeleteReport(rep)}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/20 text-gray-400 hover:text-red-300 cursor-pointer"
                          aria-label="Delete lab report"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </HealthTooltip>
                    </div>
                  </div>

                  {/* Expanded Report Body (lazily loaded & cached) */}
                  {isExpanded && (
                    <div className="p-4 border-t border-white/10 space-y-4">
                      {loadingReportId === rep.id && !analysis ? (
                        <div className="py-6 text-center text-xs text-gray-400">
                          <Loader2 className="h-4 w-4 inline mr-2 animate-spin text-cyan-400" /> Loading report details...
                        </div>
                      ) : !analysis ? (
                        <p className="text-xs text-gray-500 italic">No results found for this report.</p>
                      ) : (
                        <>
                          {/* PART A: PLAIN-LANGUAGE SUMMARY */}
                          <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => toggleReportPart(rep.id, "summary", true)}
                              aria-expanded={isPartOpen(rep.id, "summary", true)}
                              className="w-full px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                            >
                              <span className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                                <Sparkles className="h-3.5 w-3.5" /> Plain-Language Summary ({analysis.totalTests} tests)
                              </span>
                              {isPartOpen(rep.id, "summary", true) ? (
                                <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                              )}
                            </button>
                            {isPartOpen(rep.id, "summary", true) && (
                              <div className="px-3.5 pb-3 pt-1.5 border-t border-white/5 space-y-1.5 text-xs text-gray-200 leading-relaxed">
                                <p>{analysis.summaryText}</p>
                                <p className="text-[10px] text-gray-500 italic">{LAB_DISCLAIMER}</p>
                              </div>
                            )}
                          </div>

                          {/* PART B: BIG PICTURE */}
                          <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => toggleReportPart(rep.id, "bigPicture", true)}
                              aria-expanded={isPartOpen(rep.id, "bigPicture", true)}
                              className="w-full px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                            >
                              <span className="text-xs font-black uppercase tracking-wider text-white">Big Picture</span>
                              {isPartOpen(rep.id, "bigPicture", true) ? (
                                <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                              )}
                            </button>
                            {isPartOpen(rep.id, "bigPicture", true) && (
                              <div className="p-3 border-t border-white/5 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                                <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-1">
                                  <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> What&apos;s Good
                                  </div>
                                  <ul className="list-disc pl-4 space-y-0.5 text-gray-300">
                                    {analysis.bigPicture.whatsGood.map((line, i) => (
                                      <li key={i}>{line}</li>
                                    ))}
                                  </ul>
                                </div>
                                <div className="p-3 rounded-xl bg-orange-500/5 border border-orange-500/20 space-y-1">
                                  <div className="font-bold text-orange-300 flex items-center gap-1.5">
                                    <AlertTriangle className="h-3.5 w-3.5" /> What Needs Attention
                                  </div>
                                  {analysis.bigPicture.whatNeedsAttention.length === 0 ? (
                                    <p className="text-gray-400">Nothing flagged outside range in this report.</p>
                                  ) : (
                                    <ul className="list-disc pl-4 space-y-0.5 text-gray-300">
                                      {analysis.bigPicture.whatNeedsAttention.map((line, i) => (
                                        <li key={i}>{line}</li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                                <div className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/20 space-y-1">
                                  <div className="font-bold text-blue-300">What to Bring to My Doctor</div>
                                  <ul className="list-disc pl-4 space-y-0.5 text-gray-300">
                                    {analysis.bigPicture.whatToBringToDoctor.map((line, i) => (
                                      <li key={i}>{line}</li>
                                    ))}
                                  </ul>
                                </div>
                                <div className="p-3 rounded-xl bg-purple-500/5 border border-purple-500/20 space-y-1">
                                  <div className="font-bold text-purple-300">Where I Could Improve</div>
                                  <ul className="list-disc pl-4 space-y-0.5 text-gray-300">
                                    {analysis.bigPicture.whereToImprove.map((line, i) => (
                                      <li key={i}>{line}</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* PART C: NEEDS ATTENTION LIST */}
                          {(analysis.flaggedRows.length > 0 || analysis.borderlineRows.length > 0) && (
                            <div className="rounded-xl bg-white/[0.02] border border-orange-500/25 overflow-hidden">
                              <button
                                type="button"
                                onClick={() => toggleReportPart(rep.id, "needsAttention", true)}
                                aria-expanded={isPartOpen(rep.id, "needsAttention", true)}
                                className="w-full px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                              >
                                <span className="text-xs font-black uppercase tracking-wider text-orange-300">
                                  Needs Attention ({analysis.flaggedRows.length + analysis.borderlineRows.length})
                                </span>
                                {isPartOpen(rep.id, "needsAttention", true) ? (
                                  <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                                )}
                              </button>
                              {isPartOpen(rep.id, "needsAttention", true) && (
                                <div className="p-3 border-t border-white/5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {analysis.flaggedRows.map((row) => {
                                    const badge = getFlagBadgeStyle(row.flag_status, row.is_borderline)
                                    const dist = formatDistanceOutside(row)
                                    return (
                                      <div key={row.id || row.test_name} className="p-2.5 rounded-xl bg-orange-500/5 border border-orange-500/25 space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedTrendTestKey(row.normalized_test_key)}
                                            className="text-xs font-bold text-white hover:text-cyan-300 hover:underline truncate cursor-pointer"
                                          >
                                            {row.test_name}
                                          </button>
                                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black border shrink-0 ${badge.className}`}>
                                            {badge.label}
                                          </span>
                                        </div>
                                        <div className="text-sm font-black text-white">
                                          {row.value_text} <span className="text-xs font-normal text-gray-300">{row.unit}</span>
                                        </div>
                                        <div className="text-[11px] text-gray-400">
                                          Range: {row.reference_text || "None"} {dist ? `• ${dist}` : ""}
                                        </div>
                                      </div>
                                    )
                                  })}
                                  {analysis.borderlineRows.map((row) => (
                                    <div key={row.id || row.test_name} className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedTrendTestKey(row.normalized_test_key)}
                                          className="text-xs font-bold text-white hover:text-cyan-300 hover:underline truncate cursor-pointer"
                                        >
                                          {row.test_name}
                                        </button>
                                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 ${VITAL_TONE_STYLES.yellow.chip}`}>
                                          Borderline
                                        </span>
                                      </div>
                                      <div className="text-sm font-black text-white">
                                        {row.value_text} <span className="text-xs font-normal text-gray-300">{row.unit}</span>
                                      </div>
                                      <div className="text-[11px] text-gray-400">Edge of range ({row.reference_text})</div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* PART D: FULL REPORT PANELS (EACH PANEL KEEPS ITS OWN COLLAPSE) */}
                          <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => toggleReportPart(rep.id, "panels", true)}
                              aria-expanded={isPartOpen(rep.id, "panels", true)}
                              className="w-full px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                            >
                              <span className="text-xs font-black uppercase tracking-wider text-white">
                                Full Report Panels ({analysis.totalTests} tests)
                              </span>
                              {isPartOpen(rep.id, "panels", true) ? (
                                <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                              )}
                            </button>

                            {isPartOpen(rep.id, "panels", true) && (
                              <div className="p-3 border-t border-white/5 space-y-2.5">
                                {analysis.panels.map(([panelName, rows]) => {
                                  const panelKey = `${rep.id}::${panelName}`
                                  const isPanelOpen = openPanels[panelKey] !== false
                                  const panelFlagged = rows.filter(
                                    (r) => r.flag_status === "high" || r.flag_status === "low" || r.flag_status === "critical"
                                  ).length
                                  const panelOverview = rep.panel_overviews_json?.[panelName]

                                  return (
                                    <div key={panelKey} className="rounded-xl bg-black border border-white/10 overflow-hidden">
                                      <button
                                        type="button"
                                        onClick={() => setOpenPanels((prev) => ({ ...prev, [panelKey]: !isPanelOpen }))}
                                        aria-expanded={isPanelOpen}
                                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="text-xs sm:text-sm font-bold text-white truncate">{panelName}</span>
                                          <span className="px-2 py-0.5 rounded-full bg-white/5 text-[10px] font-bold text-gray-400">
                                            {rows.length} tests
                                          </span>
                                          <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                              panelFlagged > 0 ? VITAL_TONE_STYLES.orange.chip : VITAL_TONE_STYLES.green.chip
                                            }`}
                                          >
                                            {panelFlagged > 0 ? `${panelFlagged} flagged` : "All normal"}
                                          </span>
                                        </div>
                                        {isPanelOpen ? (
                                          <ChevronUp className="h-4 w-4 text-gray-400 shrink-0" />
                                        ) : (
                                          <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />
                                        )}
                                      </button>

                                      {isPanelOpen && (
                                        <div className="border-t border-white/10">
                                          {panelOverview && (
                                            <div className="px-3.5 py-2 bg-white/[0.02] border-b border-white/10 text-xs text-gray-300">
                                              {panelOverview}
                                            </div>
                                          )}
                                          <div className="divide-y divide-white/10">
                                            {rows.map((row) => {
                                              const rowId = row.id || `${rep.id}-${row.normalized_test_key}-${row.test_name}`
                                              const badge = getFlagBadgeStyle(row.flag_status, row.is_borderline)
                                              const isExpOpen = Boolean(expandedRows[rowId])
                                              const isNoteOpen = Boolean(expandedNotes[rowId])
                                              const cachedExp = loadedExplanations[row.normalized_test_key]
                                              const compareRow = isComparingThis ? compareMap.get(row.normalized_test_key) : undefined
                                              const prevValStr = compareRow?.value_text || row.previous_value
                                              const prevNum = prevValStr ? parseComparatorAndNumber(prevValStr).value_numeric : null
                                              const trendDir =
                                                prevNum !== null && row.value_numeric !== null
                                                  ? row.value_numeric > prevNum
                                                    ? "up"
                                                    : row.value_numeric < prevNum
                                                      ? "down"
                                                      : "same"
                                                  : null

                                              return (
                                                <div key={rowId} className="p-3 space-y-2 hover:bg-white/[0.015]">
                                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="min-w-0 flex-1">
                                                      <div className="flex items-center gap-2 flex-wrap">
                                                        <button
                                                          type="button"
                                                          onClick={() => setSelectedTrendTestKey(row.normalized_test_key)}
                                                          className="text-xs sm:text-sm font-bold text-white hover:text-cyan-300 hover:underline text-left cursor-pointer"
                                                          title={`View ${row.test_name} trend across all reports`}
                                                        >
                                                          {row.test_name}
                                                        </button>
                                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badge.className}`}>
                                                          {badge.label}
                                                        </span>
                                                      </div>
                                                      <div className="text-[11px] text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
                                                        <span>Range: {row.reference_text || "Not established"}</span>
                                                        {prevValStr && (
                                                          <span className="inline-flex items-center gap-0.5 text-gray-300">
                                                            &bull; Prev: {prevValStr}
                                                            {row.previous_date ? ` (${row.previous_date})` : ""}
                                                            {trendDir === "up" && <ArrowUpRight className="h-3 w-3 text-amber-400" />}
                                                            {trendDir === "down" && <ArrowDownRight className="h-3 w-3 text-emerald-400" />}
                                                            {trendDir === "same" && <Minus className="h-3 w-3 text-gray-500" />}
                                                          </span>
                                                        )}
                                                      </div>
                                                    </div>

                                                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                                      <div className="text-sm font-black text-white">
                                                        {row.value_text}{" "}
                                                        <span className="text-xs font-normal text-gray-400">{row.unit}</span>
                                                      </div>
                                                      <HealthTooltip content="Show plain-language explanation for this lab test">
                                                        <button
                                                          type="button"
                                                          onClick={() => toggleRowExplanation(row)}
                                                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
                                                        >
                                                          <Info className="h-3 w-3" /> What this means
                                                        </button>
                                                      </HealthTooltip>
                                                      <HealthTooltip content="Move non-test header lines into Report details (non-destructive)">
                                                        <button
                                                          type="button"
                                                          onClick={() => toggleRowKindOverride(row, "meta")}
                                                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] text-gray-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                                        >
                                                          <Tag className="h-2.5 w-2.5" /> Treat as info
                                                        </button>
                                                      </HealthTooltip>
                                                    </div>
                                                  </div>

                                                  {/* Lab Note (report's own notes only) */}
                                                  {row.notes && (
                                                    <div>
                                                      <button
                                                        type="button"
                                                        onClick={() => setExpandedNotes((prev) => ({ ...prev, [rowId]: !isNoteOpen }))}
                                                        className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold cursor-pointer"
                                                      >
                                                        {isNoteOpen ? "Hide lab note" : "Lab note"}
                                                      </button>
                                                      {isNoteOpen && (
                                                        <div className="mt-1.5 p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-[11px] text-gray-300 whitespace-pre-wrap">
                                                          {row.notes}
                                                        </div>
                                                      )}
                                                    </div>
                                                  )}

                                                  {/* Lazy-loaded "What this means" */}
                                                  {isExpOpen && (
                                                    <div className="mt-2 p-3 rounded-xl bg-slate-950 border border-cyan-500/20 space-y-1.5 text-xs">
                                                      {loadingExpKey === row.normalized_test_key ? (
                                                        <div className="text-gray-400 flex items-center gap-2">
                                                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading explanation...
                                                        </div>
                                                      ) : (
                                                        <>
                                                          <div>
                                                            <span className="font-bold text-cyan-300">What it is: </span>
                                                            <span className="text-gray-200">
                                                              {cachedExp?.what_it_is ||
                                                                `This test measures ${row.test_name}.${
                                                                  row.reference_text
                                                                    ? ` Your lab's range is ${row.reference_text}${row.unit ? ` ${row.unit}` : ""}.`
                                                                    : ""
                                                                } Ask your doctor what it means for you.`}
                                                            </span>
                                                          </div>
                                                          {cachedExp?.what_abnormal_means && (row.flag_status !== "normal" || row.is_borderline) && (
                                                            <div>
                                                              <span className="font-bold text-orange-300">What abnormal can mean: </span>
                                                              <span className="text-gray-300">{cachedExp.what_abnormal_means}</span>
                                                            </div>
                                                          )}
                                                          <p className="text-[10px] text-gray-500 italic">{LAB_DISCLAIMER}</p>
                                                        </>
                                                      )}
                                                    </div>
                                                  )}
                                                </div>
                                              )
                                            })}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>

                          {/* PART E: REPORT DETAILS (COLLAPSED BY DEFAULT — SHOWS METADATA & NON-TEST INFO ROWS) */}
                          <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => toggleReportPart(rep.id, "details", false)}
                              aria-expanded={isPartOpen(rep.id, "details", false)}
                              className="w-full px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                            >
                              <span className="text-xs font-black uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
                                <FileText className="h-3.5 w-3.5 text-gray-400" />
                                Report Details
                                {analysis.needsReviewRows.length > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-300">
                                    {analysis.needsReviewRows.length} needs review
                                  </span>
                                )}
                                {analysis.metaRows.length > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-white/5 text-[10px] font-semibold text-gray-400">
                                    {analysis.metaRows.length} info {analysis.metaRows.length === 1 ? "line" : "lines"}
                                  </span>
                                )}
                              </span>
                              {isPartOpen(rep.id, "details", false) ? (
                                <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                              )}
                            </button>

                            {isPartOpen(rep.id, "details", false) && (
                              <div className="p-3.5 border-t border-white/5 space-y-3 text-xs">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  <div className="p-2 rounded-lg bg-black/50 border border-white/5">
                                    <span className="text-[10px] text-gray-500 uppercase block">Lab</span>
                                    <span className="font-semibold text-white">{rep.lab_name}</span>
                                  </div>
                                  <div className="p-2 rounded-lg bg-black/50 border border-white/5">
                                    <span className="text-[10px] text-gray-500 uppercase block">Collected Date</span>
                                    <span className="font-semibold text-white">{rep.date_collected || "Not listed"}</span>
                                  </div>
                                  <div className="p-2 rounded-lg bg-black/50 border border-white/5">
                                    <span className="text-[10px] text-gray-500 uppercase block">Ordering Doctor</span>
                                    <span className="font-semibold text-white">{rep.ordering_physician || "Not listed"}</span>
                                  </div>
                                  <div className="p-2 rounded-lg bg-black/50 border border-white/5">
                                    <span className="text-[10px] text-gray-500 uppercase block">Fasting</span>
                                    <span className="font-semibold text-white">
                                      {rep.fasting === true ? "Yes" : rep.fasting === false ? "No" : "Not specified"}
                                    </span>
                                  </div>
                                  {rep.specimen_id && (
                                    <div className="p-2 rounded-lg bg-black/50 border border-white/5">
                                      <span className="text-[10px] text-gray-500 uppercase block">Specimen ID</span>
                                      <span className="font-semibold text-white">{rep.specimen_id}</span>
                                    </div>
                                  )}
                                  {rep.source_file_path && (
                                    <div className="p-2 rounded-lg bg-black/50 border border-white/5 flex items-center">
                                      <button
                                        type="button"
                                        onClick={() => handleViewOriginal(rep)}
                                        className="inline-flex items-center gap-1.5 text-cyan-300 hover:text-cyan-200 font-bold cursor-pointer"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" /> View original attachment
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="pt-2 border-t border-white/10">
                                  <HealthIssueMultiSelect
                                    userId={userId}
                                    selectedIssueIds={labIssueLinks
                                      .filter((l) => l.item_type === "lab" && l.item_id === rep.id)
                                      .map((l) => l.issue_id)}
                                    onChange={(ids) => {
                                      syncItemIssueLinks(userId, "lab", rep.id, ids)
                                    }}
                                    compact
                                  />
                                </div>

                                {analysis.needsReviewRows.length > 0 && (
                                  <div className="pt-2 border-t border-white/10">
                                    <button
                                      type="button"
                                      onClick={() => toggleReportPart(rep.id, "needsReview", false)}
                                      aria-expanded={isPartOpen(rep.id, "needsReview", false)}
                                      className="w-full py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                                    >
                                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                                        Needs Review ({analysis.needsReviewRows.length}) — uncertain rows excluded until confirmed
                                      </span>
                                      {isPartOpen(rep.id, "needsReview", false) ? (
                                        <ChevronUp className="h-3.5 w-3.5 text-amber-300" />
                                      ) : (
                                        <ChevronDown className="h-3.5 w-3.5 text-amber-300" />
                                      )}
                                    </button>
                                    {isPartOpen(rep.id, "needsReview", false) && (
                                      <div className="mt-1.5 divide-y divide-white/5 rounded-xl bg-amber-500/5 border border-amber-500/20">
                                        {analysis.needsReviewRows.map((uRow) => {
                                          const uKey = uRow.id || `${rep.id}-nr-${uRow.test_name}`
                                          return (
                                            <div key={uKey} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                                              <div className="min-w-0">
                                                <span className="font-semibold text-amber-100">{uRow.test_name}: </span>
                                                <span className="text-gray-300">
                                                  {uRow.value_text || "—"} {uRow.unit || ""}
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-1.5 shrink-0">
                                                <HealthTooltip content="Treat as a real lab test (remembered by name for future uploads)">
                                                  <button
                                                    type="button"
                                                    onClick={() => toggleRowKindOverride(uRow, "test")}
                                                    className="px-2 py-0.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-[10px] font-semibold text-cyan-200 cursor-pointer"
                                                  >
                                                    Treat as test
                                                  </button>
                                                </HealthTooltip>
                                                <HealthTooltip content="Treat as non-test report info (remembered by name for future uploads)">
                                                  <button
                                                    type="button"
                                                    onClick={() => toggleRowKindOverride(uRow, "meta")}
                                                    className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-semibold text-gray-300 cursor-pointer"
                                                  >
                                                    Treat as info
                                                  </button>
                                                </HealthTooltip>
                                              </div>
                                            </div>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {analysis.metaRows.length > 0 && (
                                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                                        Non-Test Report Info ({analysis.metaRows.length} — excluded from counts, summaries &amp; trends)
                                      </span>
                                      {hideNonTests && (
                                        <button
                                          type="button"
                                          onClick={toggleHideNonTests}
                                          className="text-[10px] font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
                                        >
                                          Show non-tests
                                        </button>
                                      )}
                                    </div>
                                    {!hideNonTests && (
                                      <div className="divide-y divide-white/5 rounded-xl bg-black/40 border border-white/10">
                                        {analysis.metaRows.map((mRow) => {
                                          const mKey = mRow.id || `${rep.id}-${mRow.test_name}`
                                          return (
                                            <div key={mKey} className="px-3 py-2 flex items-center justify-between gap-2">
                                              <div className="min-w-0">
                                                <span className="font-semibold text-gray-300">{mRow.test_name}: </span>
                                                <span className="text-gray-400">{mRow.value_text || "—"}</span>
                                              </div>
                                              <HealthTooltip content="Reclassify this line as a real lab test (remembered by name for future uploads)">
                                                <button
                                                  type="button"
                                                  onClick={() => toggleRowKindOverride(mRow, "test")}
                                                  className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-semibold text-cyan-300 shrink-0 cursor-pointer"
                                                >
                                                  Treat as test
                                                </button>
                                              </HealthTooltip>
                                            </div>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </article>
              )
            })}

            {reports.length < totalReports && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  disabled={loadingMoreReports}
                  onClick={handleShowMoreReports}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer disabled:opacity-50"
                >
                  {loadingMoreReports ? "Loading more..." : `Show more (${totalReports - reports.length} remaining)`}
                </button>
              </div>
            )}
          </div>

          {/* 5. COLLAPSIBLE LAB TRENDS (ALL REPORTS) AT BOTTOM — COLLAPSED BY DEFAULT */}
          <div className="rounded-2xl bg-black border border-white/15 overflow-hidden">
            <button
              type="button"
              onClick={toggleTrendsSectionOpen}
              aria-expanded={trendsSectionOpen}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
            >
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-cyan-400" />
                <span className="text-sm font-black uppercase tracking-wider text-white">
                  Lab Trends (all reports) ({trendCards.length} tests)
                </span>
              </div>
              {trendsSectionOpen ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
            </button>

            {trendsSectionOpen && (
              <div className="p-4 border-t border-white/10 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="h-3.5 w-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={trendSearch}
                      onChange={(e) => setTrendSearch(e.target.value)}
                      placeholder="Filter trends by test or panel..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setOnlyFlaggedTrends((v) => !v)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      onlyFlaggedTrends
                        ? "bg-orange-500/20 border-orange-500/40 text-orange-200"
                        : "bg-white/5 border-white/10 text-gray-300"
                    }`}
                  >
                    Flagged only
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {trendCards.map((card) => {
                    const badge = getFlagBadgeStyle(card.latest.flag_status, card.latest.is_borderline)
                    const isCardOpen = expandedTrendKey === card.key
                    const sparkPoints = card.points
                      .filter((p) => p.value_numeric !== null)
                      .map((p) => ({ date: p.date_collected || "", value: p.value_numeric as number }))

                    return (
                      <div key={card.key} className="p-3 rounded-xl bg-white/[0.02] border border-white/10 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTrendTestKey(card.key)}
                            className="text-xs font-bold text-white hover:text-cyan-300 hover:underline text-left truncate cursor-pointer"
                          >
                            {card.testName}
                          </button>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 ${badge.className}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-base font-black text-white">
                              {card.latest.value_text}{" "}
                              <span className="text-xs font-normal text-gray-400">{card.latest.unit}</span>
                            </div>
                            <div className="text-[10px] text-gray-500">
                              {card.latest.date_collected || "No date"} &bull; {card.points.length} reading{card.points.length === 1 ? "" : "s"}
                            </div>
                          </div>
                          {sparkPoints.length >= 2 && (
                            <VitalsSparkline id={card.key} points={sparkPoints} color="#22d3ee" />
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setExpandedTrendKey(isCardOpen ? null : card.key)}
                          className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          {isCardOpen ? "Hide readings" : "Show readings"}
                        </button>
                        {isCardOpen && (
                          <div className="space-y-1 text-xs pt-1 border-t border-white/10">
                            {[...card.points].reverse().map((p) => (
                              <div key={p.id} className="flex items-center justify-between gap-2">
                                <span className="text-gray-400">{p.date_collected || "No date"}</span>
                                <span className="font-bold text-white">
                                  {p.value_text} {p.unit}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* TEST TREND MODAL (tapping any test name shows all values + line chart with reference range) */}
      {selectedTrendData && (
        <div
          className="fixed inset-0 z-[100070] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedTrendTestKey(null)}
        >
          <div
            className="w-full max-w-xl rounded-3xl bg-[#14171f] border border-white/15 p-5 space-y-4 max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-cyan-400" /> {selectedTrendData.testName} Trend
                </h3>
                <p className="text-xs text-gray-400">
                  Reference range: {selectedTrendData.referenceText || "Not established"}
                  {selectedTrendData.unit ? ` (${selectedTrendData.unit})` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrendTestKey(null)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedTrendData.chartPoints.length >= 2 && (
              <div className="h-48 w-full bg-black/40 rounded-2xl border border-white/10 p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={selectedTrendData.chartPoints}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="date" stroke="#94a3b8" fontSize={10} />
                    <YAxis stroke="#94a3b8" fontSize={10} />
                    {selectedTrendData.refLow !== null && selectedTrendData.refHigh !== null && (
                      <ReferenceArea
                        y1={selectedTrendData.refLow}
                        y2={selectedTrendData.refHigh}
                        fill="#10b981"
                        fillOpacity={0.12}
                      />
                    )}
                    <RechartsTooltip
                      contentStyle={{ backgroundColor: "#0f172a", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 12 }}
                    />
                    <Line type="monotone" dataKey="value" stroke="#22d3ee" strokeWidth={2.5} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="rounded-2xl bg-black/40 border border-white/10 overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-white/5 text-left text-[10px] uppercase tracking-wider text-gray-400">
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Value</th>
                    <th className="px-3 py-2">Range</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {[...selectedTrendData.points].reverse().map((p) => {
                    const b = getFlagBadgeStyle(p.flag_status, p.is_borderline)
                    return (
                      <tr key={p.id}>
                        <td className="px-3 py-2 text-gray-300">{p.date_collected || "No date"}</td>
                        <td className="px-3 py-2 font-bold text-white">
                          {p.value_text} {p.unit}
                        </td>
                        <td className="px-3 py-2 text-gray-400">{p.reference_text || "—"}</td>
                        <td className="px-3 py-2">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${b.className}`}>
                            {b.label}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
