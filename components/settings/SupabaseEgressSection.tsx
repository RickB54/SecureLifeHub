"use client"

import React, { useEffect, useRef, useState } from "react"
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  ExternalLink,
  History,
  Image as ImageIcon,
  Save,
  Trash2,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  EGRESS_HISTORY_UPDATED_EVENT,
  EGRESS_SNAPSHOT_UPDATED_EVENT,
  EGRESS_UPDATED_EVENT,
  canParseEgressText,
  clearAllLocalEgressData,
  clearEgressHistory,
  computeEgressStats,
  deserializeCompactSnapshot,
  executeClearAllEgress,
  fetchEgressMonitorCached,
  formatCycleRange,
  formatGbLimit,
  formatGbValue,
  formatPercentDisplay,
  getDefaultCycleDates,
  getEgressTierStyles,
  initEgressEstimator,
  isEgressAdminEmail,
  isEgressEstimatorEnabled,
  loadEgressHistory,
  loadLocalUsageScreenshot,
  loadLocalUsageSnapshot,
  parseSupabaseUsageText,
  pickNewestUsageSnapshot,
  recordEgressSaveToHistory,
  resetEgressMonitorInSupabase,
  resolveSupabaseEgressUrl,
  saveEgressMonitor,
  saveLocalUsageScreenshot,
  saveLocalUsageSnapshot,
  serializeUsageSnapshot,
  setEgressEstimatorEnabled,
  validateSupabaseUsageUrl,
  type CompactEgressSnapshot,
  type EgressHistoryMetric,
  type EgressHistoryStore,
  type EgressMonitorRow,
  type LocalUsageScreenshot,
  type SupabaseUsageSnapshot,
} from "@/lib/egress-monitor"

export function SupabaseEgressSection() {
  const { user, isAdmin } = useAuth()
  const isAllowed = Boolean(isAdmin && user?.id && isEgressAdminEmail(user.email))

  const defaults = getDefaultCycleDates()
  const [loading, setLoading] = useState(true)
  const [missingTable, setMissingTable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [savedToast, setSavedToast] = useState<string | null>(null)

  const [planLimitGb, setPlanLimitGb] = useState<string>("5")
  const [usedGb, setUsedGb] = useState<string>("0")
  const [cycleStart, setCycleStart] = useState<string>(defaults.cycle_start)
  const [cycleEnd, setCycleEnd] = useState<string>(defaults.cycle_end)
  const [usageUrl, setUsageUrl] = useState<string>("")
  const [usageUrlError, setUsageUrlError] = useState<string | null>(null)
  const [estUsedMb, setEstUsedMb] = useState<number>(0)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [estEnabled, setEstEnabled] = useState<boolean>(false)
  const [pasteText, setPasteText] = useState<string>("")
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<SupabaseUsageSnapshot | null>(null)
  const [remoteSnapshotRaw, setRemoteSnapshotRaw] = useState<CompactEgressSnapshot | null>(null)
  const [screenshot, setScreenshot] = useState<LocalUsageScreenshot | null>(null)

  // Local-only Recent Updates History
  const [historyStore, setHistoryStore] = useState<EgressHistoryStore>({
    entries: [],
    totalUpdates: 0,
    firstUpdatedAt: null,
  })
  const [historyOpen, setHistoryOpen] = useState(false)
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({})
  const [confirmClearHistory, setConfirmClearHistory] = useState(false)
  const clearConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pasteTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  // Clear All Local Data (+ optional Supabase reset)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [alsoResetSupabase, setAlsoResetSupabase] = useState(false)
  const [clearAllBusy, setClearAllBusy] = useState(false)
  const [clearAllFeedback, setClearAllFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null)
  const clearAllConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!isAllowed || !user?.id) return
    let active = true
    initEgressEstimator(user.id, user.email)
    setEstEnabled(isEgressEstimatorEnabled())
    setSnapshot(loadLocalUsageSnapshot())
    setScreenshot(loadLocalUsageScreenshot())
    setHistoryStore(loadEgressHistory())

    const applyRow = (row: EgressMonitorRow | null) => {
      if (!row) return
      setPlanLimitGb(String(row.plan_limit_gb))
      setUsedGb(String(row.used_gb))
      setCycleStart(row.cycle_start)
      setCycleEnd(row.cycle_end)
      setUsageUrl(row.usage_url || "")
      setEstUsedMb(Number(row.est_used_mb || 0))
      setRemoteSnapshotRaw(row.snapshot ?? null)
      setUpdatedAt(row.updated_at)
    }

    fetchEgressMonitorCached(user.id, user.email).then((res) => {
      if (!active) return
      setMissingTable(Boolean(res.missingTable))
      if (res.error) setErrorMsg(res.error)
      applyRow(res.row)
      setLoading(false)
    })

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<EgressMonitorRow | null>).detail
      if (detail) applyRow(detail)
    }
    const onSnapUpdated = (e: Event) => {
      const detail = (e as CustomEvent<SupabaseUsageSnapshot | null>).detail
      setSnapshot(detail)
    }
    const onHistoryUpdated = (e: Event) => {
      const detail = (e as CustomEvent<EgressHistoryStore>).detail
      if (detail) setHistoryStore(detail)
    }
    window.addEventListener(EGRESS_UPDATED_EVENT, onUpdated)
    window.addEventListener(EGRESS_SNAPSHOT_UPDATED_EVENT, onSnapUpdated)
    window.addEventListener(EGRESS_HISTORY_UPDATED_EVENT, onHistoryUpdated)
    return () => {
      active = false
      window.removeEventListener(EGRESS_UPDATED_EVENT, onUpdated)
      window.removeEventListener(EGRESS_SNAPSHOT_UPDATED_EVENT, onSnapUpdated)
      window.removeEventListener(EGRESS_HISTORY_UPDATED_EVENT, onHistoryUpdated)
      if (clearConfirmTimerRef.current) clearTimeout(clearConfirmTimerRef.current)
      if (clearAllConfirmTimerRef.current) clearTimeout(clearAllConfirmTimerRef.current)
    }
  }, [isAllowed, user?.id, user?.email])

  // Render nothing for non-admins (no empty box)
  if (!isAllowed) return null

  const numericPlan = Math.max(0.1, parseFloat(planLimitGb) || 5)
  const numericUsed = Math.max(0, parseFloat(usedGb) || 0)
  const stats = computeEgressStats({
    plan_limit_gb: numericPlan,
    used_gb: numericUsed,
    cycle_start: cycleStart,
    cycle_end: cycleEnd,
    updated_at: updatedAt,
  })
  const tierStyles = getEgressTierStyles(stats.colorTier)
  const resolvedLink = resolveSupabaseEgressUrl(usageUrl)
  const cycleRangeText = formatCycleRange(cycleStart, cycleEnd)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id) return
    setErrorMsg(null)
    setSavedToast(null)
    const validation = validateSupabaseUsageUrl(usageUrl)
    if (!validation.valid) {
      setUsageUrlError(validation.error)
      return
    }
    if (cycleStart && cycleEnd && cycleEnd <= cycleStart) {
      setErrorMsg("Billing cycle end date must be after start date.")
      return
    }
    setUsageUrlError(null)
    setSaving(true)
    try {
      const res = await saveEgressMonitor(user.id, user.email, {
        plan_limit_gb: numericPlan,
        used_gb: numericUsed,
        cycle_start: cycleStart,
        cycle_end: cycleEnd,
        usage_url: validation.normalized,
        est_used_mb: estUsedMb,
      })
      if (res.error || !res.row) {
        setErrorMsg(res.error || "Failed to save egress settings.")
        return
      }
      setUpdatedAt(res.row.updated_at)
      const { store: nextHistory } = recordEgressSaveToHistory(res, {
        timestamp: res.row.updated_at,
        source: "Manual save",
        usedGb: res.row.used_gb,
        planLimitGb: res.row.plan_limit_gb,
        percentDisplay: formatPercentDisplay(res.row.used_gb, res.row.plan_limit_gb),
        cycleStart: res.row.cycle_start || null,
        cycleEnd: res.row.cycle_end || null,
      })
      setHistoryStore(nextHistory)
      setSavedToast("Saved Supabase Egress settings.")
      setTimeout(() => setSavedToast(null), 3000)
    } catch {
      setErrorMsg("Failed to save egress settings.")
    } finally {
      setSaving(false)
    }
  }

  const handleToggleEstimator = (checked: boolean) => {
    setEstEnabled(checked)
    setEgressEstimatorEnabled(checked, user?.id, user?.email)
  }

  const handleParseUsageText = async (inputText: string) => {
    setErrorMsg(null)
    const parsed = parseSupabaseUsageText(inputText)
    if (!parsed) {
      setPasteFeedback(
        "Could not find usage metrics. Copy the Usage page or Free plan usage block from Supabase and paste it here."
      )
      return
    }

    let nextUsed = numericUsed
    let nextPlan = numericPlan
    let nextStart = cycleStart
    let nextEnd = cycleEnd
    let nextUrl = usageUrl.trim() || null

    if (parsed.egress) {
      const usedInGb = parsed.egress.unit === "MB" ? parsed.egress.used / 1000 : parsed.egress.used
      const limitInGb = parsed.egress.unit === "MB" ? parsed.egress.limit / 1000 : parsed.egress.limit
      nextUsed = Math.round(usedInGb * 10000) / 10000
      nextPlan = Math.max(0.1, Math.round(limitInGb * 1000) / 1000)
      setUsedGb(String(nextUsed))
      setPlanLimitGb(String(nextPlan))
    }

    if (parsed.billingPeriod) {
      nextStart = parsed.billingPeriod.start
      nextEnd = parsed.billingPeriod.end
      setCycleStart(nextStart)
      setCycleEnd(nextEnd)
    }

    if (!nextUrl && parsed.detectedUsageUrl) {
      nextUrl = parsed.detectedUsageUrl
      setUsageUrl(parsed.detectedUsageUrl)
    }

    setSnapshot(parsed)
    saveLocalUsageSnapshot(parsed)

    const metricsList: EgressHistoryMetric[] = [
      parsed.egress,
      parsed.databaseSize,
      parsed.mau,
      parsed.fileStorage,
      parsed.logIngestion,
      parsed.logQuery,
    ]
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => ({
        label: m.label,
        used: m.used,
        limit: m.limit,
        unit: m.unit,
        raw: m.raw,
      }))

    const foundCount = metricsList.length
    const missingSuffix =
      parsed.missingMetrics && parsed.missingMetrics.length > 0
        ? ` Missing: ${parsed.missingMetrics.join(", ")}.`
        : ""

    if (!user?.id) {
      setPasteFeedback(`Parsed ${foundCount} plan metric${foundCount === 1 ? "" : "s"} (not saved — sign in required).`)
      return
    }

    setSaving(true)
    const compactSnapshot = serializeUsageSnapshot(parsed, "Pasted text")
    let res: { row: EgressMonitorRow | null; error?: string }
    try {
      res = await saveEgressMonitor(user.id, user.email, {
        plan_limit_gb: nextPlan,
        used_gb: nextUsed,
        cycle_start: nextStart,
        cycle_end: nextEnd,
        usage_url: nextUrl,
        est_used_mb: estUsedMb,
        snapshot: compactSnapshot,
      })
    } catch {
      setErrorMsg("Failed to save parsed egress metrics.")
      setPasteFeedback(`Parsed ${foundCount} metrics, but save failed — history not recorded.`)
      return
    } finally {
      setSaving(false)
    }

    if (res.error || !res.row) {
      setErrorMsg(res.error || "Failed to save parsed egress metrics.")
      setPasteFeedback(`Parsed ${foundCount} metrics, but save failed — history not recorded.`)
      return
    }

    setUpdatedAt(res.row.updated_at)
    const { store: nextHistory } = recordEgressSaveToHistory(res, {
      timestamp: res.row.updated_at,
      source: "Pasted text",
      usedGb: res.row.used_gb,
      planLimitGb: res.row.plan_limit_gb,
      percentDisplay: formatPercentDisplay(res.row.used_gb, res.row.plan_limit_gb),
      cycleStart: res.row.cycle_start || null,
      cycleEnd: res.row.cycle_end || null,
      metrics: metricsList,
    })
    setHistoryStore(nextHistory)

    const savedTime = new Date(res.row.updated_at).toLocaleString()
    if (parsed.billingPeriod) {
      const periodText = formatCycleRange(parsed.billingPeriod.start, parsed.billingPeriod.end)
      setPasteFeedback(
        `Imported ${foundCount} plan metric${foundCount === 1 ? "" : "s"} and billing period ${periodText}, saved (${savedTime}).${missingSuffix}`
      )
    } else if (parsed.billingPeriodError) {
      setPasteFeedback(
        `Imported ${foundCount} plan metric${foundCount === 1 ? "" : "s"}, saved (${savedTime}). ${parsed.billingPeriodError}${missingSuffix}`
      )
    } else {
      setPasteFeedback(
        `Imported ${foundCount} plan metric${foundCount === 1 ? "" : "s"}, saved (${savedTime}). Billing period not found in pasted text — kept saved dates.${missingSuffix}`
      )
    }
    setPasteText("")
  }

  const processScreenshotFile = (file: File) => {
    const isImageByType = file.type.startsWith("image/")
    const isImageByName = !file.type && /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name || "")
    if (!isImageByType && !isImageByName) {
      setPasteFeedback("Please paste or choose an image file (PNG/JPG/WebP).")
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const img = new window.Image()
      img.onload = () => {
        const maxDim = 1400
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
        const canvas = document.createElement("canvas")
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const ctx = canvas.getContext("2d")
        if (!ctx) return
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const dataUrl = canvas.toDataURL("image/jpeg", 0.78)
        const sizeKb = Math.round((dataUrl.length * 3) / 4 / 1024)
        const shot: LocalUsageScreenshot = {
          dataUrl,
          capturedAt: new Date().toISOString(),
          sizeKb,
        }
        setScreenshot(shot)
        saveLocalUsageScreenshot(shot)
        setPasteFeedback(`Screenshot saved locally (${sizeKb} KB — 0 bytes sent to Supabase).`)
      }
      img.onerror = () => {
        setPasteFeedback("Could not read that image format in this browser. Try PNG or JPG.")
      }
      img.src = String(reader.result || "")
    }
    reader.readAsDataURL(file)
  }

  const syncPasteTextareaValue = (el: HTMLTextAreaElement | null) => {
    if (!el) return
    const val = el.value
    setPasteText((prev) => (prev === val ? prev : val))
  }

  const handlePasteZonePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const targetEl = e.currentTarget
    const clipboard = e.clipboardData
    if (clipboard) {
      const plainText = clipboard.getData("text/plain")
      const htmlText = clipboard.getData("text/html")
      const items = clipboard.items
      let hasTextItem = Boolean(plainText || htmlText)
      let imageFile: File | null = null

      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type.startsWith("text/")) {
            hasTextItem = true
          } else if (!imageFile && items[i].type.startsWith("image/")) {
            imageFile = items[i].getAsFile()
          }
        }
      }

      // Only intercept for screenshot paste when clipboard has an image file AND NO text
      if (imageFile && !hasTextItem) {
        e.preventDefault()
        processScreenshotFile(imageFile)
        return
      }
    }

    // Sync textarea value after native paste completes (handles touch long-press & mobile keyboard clipboard chips)
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => syncPasteTextareaValue(targetEl || pasteTextareaRef.current))
      window.setTimeout(() => syncPasteTextareaValue(targetEl || pasteTextareaRef.current), 0)
    }
  }

  const handleDeleteScreenshot = () => {
    setScreenshot(null)
    saveLocalUsageScreenshot(null)
    setPasteFeedback("Screenshot deleted.")
  }

  const handleClearHistoryClick = () => {
    if (!confirmClearHistory) {
      setConfirmClearHistory(true)
      if (clearConfirmTimerRef.current) clearTimeout(clearConfirmTimerRef.current)
      clearConfirmTimerRef.current = setTimeout(() => {
        setConfirmClearHistory(false)
      }, 4000)
      return
    }
    if (clearConfirmTimerRef.current) clearTimeout(clearConfirmTimerRef.current)
    setConfirmClearHistory(false)
    setExpandedHistoryIds({})
    const cleared = clearEgressHistory()
    setHistoryStore(cleared)
  }

  const handleClearAllClick = async () => {
    if (clearAllBusy) return
    if (!confirmClearAll) {
      setClearAllFeedback(null)
      setConfirmClearAll(true)
      if (clearAllConfirmTimerRef.current) clearTimeout(clearAllConfirmTimerRef.current)
      clearAllConfirmTimerRef.current = setTimeout(() => {
        setConfirmClearAll(false)
      }, 4000)
      return
    }
    if (clearAllConfirmTimerRef.current) clearTimeout(clearAllConfirmTimerRef.current)
    setConfirmClearAll(false)

    setClearAllBusy(true)
    try {
      const validation = validateSupabaseUsageUrl(usageUrl)
      const keepUrl = validation.valid ? validation.normalized : null
      const outcome = await executeClearAllEgress({
        alsoResetSupabase: Boolean(alsoResetSupabase && user?.id),
        clearLocal: () => {
          const emptyHistory = clearAllLocalEgressData()
          setSnapshot(null)
          setScreenshot(null)
          setHistoryStore(emptyHistory)
          setExpandedHistoryIds({})
          setPasteText("")
          setPasteFeedback(null)
          return emptyHistory
        },
        resetRemote: () =>
          resetEgressMonitorInSupabase(user!.id, user!.email, {
            plan_limit_gb: numericPlan,
            cycle_start: cycleStart,
            cycle_end: cycleEnd,
            usage_url: keepUrl,
          }),
      })

      if (!alsoResetSupabase) {
        setClearAllFeedback({
          type: "ok",
          text: "Cleared this browser's local snapshot, screenshot, and history.",
        })
        return
      }
      if (!user?.id) {
        setClearAllFeedback({
          type: "err",
          text: "Local data cleared, but could not reset Supabase (sign in required).",
        })
        return
      }
      const res = outcome.remoteResult
      if (!res || res.error || !res.row) {
        setClearAllFeedback({
          type: "err",
          text: `Local data cleared, but Supabase reset failed: ${res?.error || "Unknown error"}`,
        })
        return
      }
      setUsedGb("0")
      setEstUsedMb(0)
      setRemoteSnapshotRaw(null)
      setUpdatedAt(res.row.updated_at)
      setAlsoResetSupabase(false)
      setClearAllFeedback({
        type: "ok",
        text: "Cleared local data and reset saved Supabase usage numbers (plan limit, cycle dates, and link kept).",
      })
    } catch {
      setClearAllFeedback({
        type: "err",
        text: "Local data cleared, but Supabase reset failed.",
      })
    } finally {
      setClearAllBusy(false)
    }
  }

  const effectiveSnapshot = pickNewestUsageSnapshot(
    deserializeCompactSnapshot(remoteSnapshotRaw),
    snapshot
  )

  const lastHistoryEntry = historyStore.entries[0] || null
  const lastHistoryLabel = lastHistoryEntry
    ? new Date(lastHistoryEntry.timestamp).toLocaleString(undefined, {
        month: "numeric",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null

  return (
    <div className="space-y-4 text-xs">
      {missingTable && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <div className="font-bold">Migration needed</div>
            <p className="text-[11px] opacity-90">
              Run <code className="text-amber-100">supabase/migrations/20261215_egress_monitor.sql</code> in Supabase SQL Editor, then refresh.
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-slate-400 py-2">Loading egress monitor...</div>
      ) : (
        <>
          <form onSubmit={handleSave} className="space-y-4">
            {/* Summary Bar + Pace Metrics */}
            <div className={`p-3 rounded-xl border ${tierStyles.border} ${tierStyles.bg} space-y-2`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className={`h-4 w-4 ${tierStyles.text}`} />
                  <span className="font-bold text-white text-sm">
                    {formatGbValue(numericUsed)} / {formatGbLimit(numericPlan)} GB ({formatPercentDisplay(numericUsed, numericPlan)})
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {stats.isStale && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-bold">
                      Update your egress number
                    </span>
                  )}
                  {resolvedLink && (
                    <a
                      href={resolvedLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600/25 hover:bg-blue-600/35 border border-blue-400/50 text-blue-100 font-bold inline-flex items-center gap-1.5"
                    >
                      <span>Open Supabase Egress</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-900/90 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${tierStyles.bar}`}
                  style={{ width: `${Math.min(100, Math.max(numericUsed > 0 ? 2 : 0, stats.percentUsed))}%` }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1 text-[11px] text-slate-300">
                <div>
                  Cycle: <strong className="text-white">{cycleRangeText || "Not set"}</strong>
                </div>
                <div>
                  Days left in cycle: <strong className="text-white">{stats.daysLeft}</strong>
                </div>
                <div>
                  Projected end-of-cycle: <strong className={tierStyles.text}>{formatGbValue(stats.projectedGb)} GB</strong>
                </div>
                <div>
                  Last updated:{" "}
                  <strong className="text-white">
                    {updatedAt ? new Date(updatedAt).toLocaleString() : "Never"}
                  </strong>
                </div>
              </div>
            </div>

            {/* Quick Paste from Supabase (Text Auto-Fill + Local-Only Screenshot) */}
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-100">
                  <ClipboardPaste className="h-3.5 w-3.5 text-sky-400" />
                  <span>Quick Paste from Supabase (Text or Screenshot)</span>
                </div>
                <a
                  href="https://supabase.com/dashboard/projects"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
                >
                  <span>Open Projects &amp; Usage Page</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <textarea
                ref={pasteTextareaRef}
                rows={3}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                onInput={(e) => setPasteText(e.currentTarget.value)}
                onPaste={handlePasteZonePaste}
                onCompositionEnd={(e) => setPasteText(e.currentTarget.value)}
                onBlur={(e) => setPasteText(e.currentTarget.value)}
                placeholder="Paste copied text from Supabase's Usage page or Free plan usage block to auto-fill all 6 metrics & billing period — or press Ctrl+V with a screenshot image (stored locally only)."
                className="w-full p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 resize-y"
              />

              <div className="relative z-10 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canParseEgressText(pasteText, saving)}
                  onClick={() => void handleParseUsageText(pasteTextareaRef.current?.value ?? pasteText)}
                  className="min-h-[44px] px-3.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/35 disabled:opacity-40 disabled:cursor-not-allowed border border-sky-400/50 text-sky-100 font-bold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>Parse &amp; Auto-Fill</span>
                </button>

                <label className="min-h-[44px] px-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation">
                  <ImageIcon className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Attach Screenshot (local only)</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) processScreenshotFile(f)
                      e.target.value = ""
                    }}
                  />
                </label>

                {screenshot && (
                  <button
                    type="button"
                    onClick={handleDeleteScreenshot}
                    className="min-h-[44px] px-3.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Screenshot</span>
                  </button>
                )}
              </div>

              {pasteFeedback && <div className="text-[11px] text-sky-300 font-semibold">{pasteFeedback}</div>}

              {/* All 6 parsed plan metrics (newest of Supabase snapshot or local snapshot) */}
              {effectiveSnapshot && (
                <div className="pt-1 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Last Pasted Plan Usage ({new Date(effectiveSnapshot.capturedAt).toLocaleString()})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {[
                      effectiveSnapshot.egress,
                      effectiveSnapshot.databaseSize,
                      effectiveSnapshot.mau,
                      effectiveSnapshot.fileStorage,
                      effectiveSnapshot.logIngestion,
                      effectiveSnapshot.logQuery,
                    ]
                      .filter((m): m is NonNullable<typeof m> => Boolean(m))
                      .map((m) => {
                        const pct = m.limit > 0 ? Math.min(100, (m.used / m.limit) * 100) : 0
                        const barColor =
                          pct >= 95 ? "bg-red-500" : pct >= 85 ? "bg-orange-500" : pct >= 70 ? "bg-amber-400" : "bg-emerald-500"
                        return (
                          <div key={m.label} className="p-2 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-slate-300 truncate">{m.label}</span>
                              <span className="font-bold text-white whitespace-nowrap">{m.raw}</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.max(m.used > 0 ? 2 : 0, pct)}%` }} />
                            </div>
                          </div>
                        )
                      })}
                  </div>
                </div>
              )}

              {/* Local-only screenshot preview (never uploaded to Supabase) */}
              {screenshot && (
                <div className="pt-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span>
                      Local screenshot ({new Date(screenshot.capturedAt).toLocaleString()} · {screenshot.sizeKb} KB · stored in this browser only, 0 Supabase disk/egress)
                    </span>
                  </div>
                  <img
                    src={screenshot.dataUrl}
                    alt="Supabase usage screenshot"
                    className="max-h-64 w-auto rounded-lg border border-slate-700 object-contain bg-black"
                  />
                </div>
              )}
            </div>

            {/* Manual Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-semibold text-slate-200 block">Plan allotment (GB)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={planLimitGb}
                  onChange={(e) => setPlanLimitGb(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-200 block">Current usage (GB)</span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={usedGb}
                  onChange={(e) => setUsedGb(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-200 block">Billing cycle start</span>
                <input
                  type="date"
                  value={cycleStart}
                  onChange={(e) => setCycleStart(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-200 block">Billing cycle end</span>
                <input
                  type="date"
                  value={cycleEnd}
                  onChange={(e) => setCycleEnd(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </label>
            </div>

            {/* Usage page link (optional) */}
            <div className="space-y-1">
              <label className="font-semibold text-slate-200 block">Usage page link (optional)</label>
              <input
                type="url"
                value={usageUrl}
                onChange={(e) => {
                  setUsageUrl(e.target.value)
                  setUsageUrlError(null)
                }}
                placeholder="https://supabase.com/dashboard/org/.../usage#egress"
                className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white placeholder-slate-500"
              />
              {usageUrlError && <p className="text-[11px] text-rose-400 font-semibold">{usageUrlError}</p>}
              <p className="text-[11px] text-slate-400">
                If the default link doesn&apos;t land on Egress, open Supabase &gt; Organization &gt; Usage, scroll to Egress, copy the address from your browser, and paste it here.
              </p>
            </div>

            {/* Optional client-side estimate (off by default) */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-semibold text-slate-200">
                  Track approximate app-side response bytes (optional)
                </span>
                <input
                  type="checkbox"
                  checked={estEnabled}
                  onChange={(e) => handleToggleEstimator(e.target.checked)}
                  className="h-4 w-4 accent-blue-500"
                />
              </label>
              <div className="text-[11px] text-slate-400">
                Estimated from this app only, not official.{" "}
                {estEnabled && (
                  <strong className="text-slate-200">
                    ({estUsedMb.toFixed(2)} MB logged; flushes at most every 10 min &amp; on page hide)
                  </strong>
                )}
              </div>
            </div>

            {errorMsg && <p className="text-[11px] text-rose-400 font-semibold">{errorMsg}</p>}
            {savedToast && <p className="text-[11px] text-emerald-300 font-semibold">{savedToast}</p>}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? "Saving..." : "Save Egress Settings"}</span>
              </button>
            </div>
          </form>

          {/* Local-Only Recent Updates History (at the very END of Settings panel, below Save button) */}
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              aria-expanded={historyOpen}
              className="w-full px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                {historyOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                )}
                <History className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                <span className="font-bold text-slate-100">Recent Updates</span>
              </div>
              <span className="text-[11px] text-slate-400">
                Total updates: <strong className="text-slate-200">{historyStore.totalUpdates}</strong>
                {lastHistoryLabel ? ` · Last: ${lastHistoryLabel}` : ""}
              </span>
            </button>

            {historyOpen && (
              <div className="px-3 pb-3 pt-2 border-t border-slate-800 space-y-2.5">
                {historyStore.entries.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-1">
                    No updates recorded in this browser yet. Save manually or use Parse &amp; Auto-Fill to log an entry.
                  </p>
                ) : (
                  <div className="max-h-[320px] overflow-y-auto overflow-x-hidden space-y-1.5 pr-0.5">
                    {historyStore.entries.map((entry) => {
                      const hasMetrics = entry.source === "Pasted text" && Array.isArray(entry.metrics) && entry.metrics.length > 0
                      const isRowOpen = Boolean(expandedHistoryIds[entry.id])
                      const entryCycle = formatCycleRange(entry.cycleStart, entry.cycleEnd)
                      const entryDateStr = new Date(entry.timestamp).toLocaleString(undefined, {
                        month: "numeric",
                        day: "numeric",
                        year: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })

                      return (
                        <div
                          key={entry.id}
                          className="rounded-lg bg-slate-900/90 border border-slate-800 overflow-hidden"
                        >
                          <div
                            role={hasMetrics ? "button" : undefined}
                            tabIndex={hasMetrics ? 0 : undefined}
                            onClick={
                              hasMetrics
                                ? () =>
                                    setExpandedHistoryIds((prev) => ({
                                      ...prev,
                                      [entry.id]: !prev[entry.id],
                                    }))
                                : undefined
                            }
                            onKeyDown={
                              hasMetrics
                                ? (e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault()
                                      setExpandedHistoryIds((prev) => ({
                                        ...prev,
                                        [entry.id]: !prev[entry.id],
                                      }))
                                    }
                                  }
                                : undefined
                            }
                            className={`px-2.5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] ${
                              hasMetrics ? "cursor-pointer hover:bg-white/5" : ""
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {hasMetrics &&
                                (isRowOpen ? (
                                  <ChevronDown className="h-3 w-3 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
                                ))}
                              <span className="text-slate-300 whitespace-nowrap">{entryDateStr}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                                  entry.source === "Pasted text"
                                    ? "bg-sky-500/20 text-sky-200 border border-sky-500/30"
                                    : "bg-slate-700/70 text-slate-200 border border-slate-600/60"
                                }`}
                              >
                                {entry.source}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                              <strong className="text-white whitespace-nowrap">
                                {formatGbValue(entry.usedGb)} / {formatGbLimit(entry.planLimitGb)} GB ({entry.percentDisplay})
                              </strong>
                              {entryCycle && (
                                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                  {entryCycle}
                                </span>
                              )}
                            </div>
                          </div>

                          {hasMetrics && isRowOpen && entry.metrics && (
                            <div className="px-2.5 pb-2 pt-1.5 border-t border-slate-800/80 bg-slate-950/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                              {entry.metrics.map((m) => (
                                <div
                                  key={`${entry.id}-${m.label}`}
                                  className="px-2 py-1 rounded bg-slate-900 border border-slate-800/80 flex items-center justify-between gap-2 text-[10px]"
                                >
                                  <span className="text-slate-400 truncate">{m.label}</span>
                                  <span className="font-semibold text-slate-100 whitespace-nowrap">{m.raw}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-slate-400">
                    Saved in this browser only. Other devices keep their own history.
                  </span>
                  {historyStore.totalUpdates > 0 && (
                    <button
                      type="button"
                      onClick={handleClearHistoryClick}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        confirmClearHistory
                          ? "bg-rose-600 text-white border border-rose-400"
                          : "bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40"
                      }`}
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{confirmClearHistory ? "Click again to confirm" : "Clear history"}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Clear All Local Data (+ optional Supabase reset) */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={clearAllBusy}
                onClick={() => void handleClearAllClick()}
                className={`min-h-[44px] px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation transition-colors disabled:opacity-50 ${
                  confirmClearAll
                    ? "bg-rose-600 text-white border border-rose-400"
                    : "bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40"
                }`}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {clearAllBusy
                    ? "Clearing..."
                    : confirmClearAll
                      ? "Click again to confirm"
                      : "Clear all local data"}
                </span>
              </button>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={alsoResetSupabase}
                onChange={(e) => {
                  setAlsoResetSupabase(e.target.checked)
                  setConfirmClearAll(false)
                }}
                className="h-4 w-4 mt-0.5 accent-rose-500 shrink-0"
              />
              <span className="text-[11px] font-semibold text-slate-200">
                Also reset the saved numbers in Supabase (one small write)
              </span>
            </label>

            <p className="text-[11px] text-slate-400">
              Clears this browser&apos;s saved paste data, screenshot and history. Saved Supabase numbers stay unless you check the box.
            </p>

            {clearAllFeedback && (
              <p
                className={`text-[11px] font-semibold ${
                  clearAllFeedback.type === "err" ? "text-rose-400" : "text-emerald-300"
                }`}
              >
                {clearAllFeedback.text}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}
