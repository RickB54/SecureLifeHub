"use client"

import React, { useEffect, useState } from "react"
import { Activity, AlertTriangle, ExternalLink, Save } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  EGRESS_UPDATED_EVENT,
  computeEgressStats,
  fetchEgressMonitorCached,
  getDefaultCycleDates,
  getEgressTierStyles,
  initEgressEstimator,
  isEgressAdminEmail,
  isEgressEstimatorEnabled,
  resolveSupabaseEgressUrl,
  saveEgressMonitor,
  setEgressEstimatorEnabled,
  validateSupabaseUsageUrl,
  type EgressMonitorRow,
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

  useEffect(() => {
    if (!isAllowed || !user?.id) return
    let active = true
    initEgressEstimator(user.id, user.email)
    setEstEnabled(isEgressEstimatorEnabled())

    const applyRow = (row: EgressMonitorRow | null) => {
      if (!row) return
      setPlanLimitGb(String(row.plan_limit_gb))
      setUsedGb(String(row.used_gb))
      setCycleStart(row.cycle_start)
      setCycleEnd(row.cycle_end)
      setUsageUrl(row.usage_url || "")
      setEstUsedMb(Number(row.est_used_mb || 0))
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
    window.addEventListener(EGRESS_UPDATED_EVENT, onUpdated)
    return () => {
      active = false
      window.removeEventListener(EGRESS_UPDATED_EVENT, onUpdated)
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
    setUsageUrlError(null)
    setSaving(true)
    const res = await saveEgressMonitor(user.id, user.email, {
      plan_limit_gb: numericPlan,
      used_gb: numericUsed,
      cycle_start: cycleStart,
      cycle_end: cycleEnd,
      usage_url: validation.normalized,
      est_used_mb: estUsedMb,
    })
    setSaving(false)
    if (res.error) {
      setErrorMsg(res.error)
    } else if (res.row) {
      setUpdatedAt(res.row.updated_at)
      setSavedToast("Saved Supabase Egress settings.")
      setTimeout(() => setSavedToast(null), 3000)
    }
  }

  const handleToggleEstimator = (checked: boolean) => {
    setEstEnabled(checked)
    setEgressEstimatorEnabled(checked, user?.id, user?.email)
  }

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
        <form onSubmit={handleSave} className="space-y-4">
          {/* Summary Bar + Pace Metrics */}
          <div className={`p-3 rounded-xl border ${tierStyles.border} ${tierStyles.bg} space-y-2`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className={`h-4 w-4 ${tierStyles.text}`} />
                <span className="font-bold text-white text-sm">
                  {numericUsed.toFixed(2)} / {numericPlan} GB ({stats.percentUsed}%)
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
                style={{ width: `${Math.min(100, Math.max(0, stats.percentUsed))}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-slate-300">
              <div>
                Days left in cycle: <strong className="text-white">{stats.daysLeft}</strong>
              </div>
              <div>
                Projected end-of-cycle: <strong className={tierStyles.text}>{stats.projectedGb.toFixed(2)} GB</strong>
              </div>
              <div>
                Last updated:{" "}
                <strong className="text-white">
                  {updatedAt ? new Date(updatedAt).toLocaleString() : "Never"}
                </strong>
              </div>
            </div>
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
                step="0.01"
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
      )}
    </div>
  )
}
