"use client"

import React, { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ChevronDown, ChevronRight, ExternalLink, Settings, Shield } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  EGRESS_SNAPSHOT_UPDATED_EVENT,
  EGRESS_UPDATED_EVENT,
  computeEgressStats,
  deserializeCompactSnapshot,
  fetchEgressMonitorCached,
  formatCycleRange,
  formatGbLimit,
  formatGbValue,
  formatPercentDisplay,
  getDefaultCycleDates,
  getEgressTierStyles,
  initEgressEstimator,
  isEgressAdminEmail,
  loadLocalUsageSnapshot,
  pickNewestUsageSnapshot,
  resolveSupabaseEgressUrl,
  type EgressMonitorRow,
  type SupabaseUsageSnapshot,
} from "@/lib/egress-monitor"

interface AdminEgressBarProps {
  onOpenSettings?: () => void
  /** When pinned in the sticky dashboard bar, keep to ONE slim single line (hide cycle dates until expanded). */
  slimPinned?: boolean
}

export function AdminEgressBar({ onOpenSettings, slimPinned = false }: AdminEgressBarProps) {
  const { user, isAdmin } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const onAdminPage = pathname === "/admin"
  const isAllowed = Boolean(isAdmin && user?.id && isEgressAdminEmail(user.email))

  const [row, setRow] = useState<EgressMonitorRow | null>(null)
  const [snapshot, setSnapshot] = useState<SupabaseUsageSnapshot | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (!isAllowed || !user?.id) return
    let active = true
    initEgressEstimator(user.id, user.email)
    setSnapshot(loadLocalUsageSnapshot())

    fetchEgressMonitorCached(user.id, user.email).then((res) => {
      if (!active) return
      setRow(res.row)
      setLoaded(true)
    })

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<EgressMonitorRow | null>).detail
      setRow(detail)
    }
    const onSnapUpdated = (e: Event) => {
      const detail = (e as CustomEvent<SupabaseUsageSnapshot | null>).detail
      setSnapshot(detail)
    }
    window.addEventListener(EGRESS_UPDATED_EVENT, onUpdated)
    window.addEventListener(EGRESS_SNAPSHOT_UPDATED_EVENT, onSnapUpdated)
    return () => {
      active = false
      window.removeEventListener(EGRESS_UPDATED_EVENT, onUpdated)
      window.removeEventListener(EGRESS_SNAPSHOT_UPDATED_EVENT, onSnapUpdated)
    }
  }, [isAllowed, user?.id, user?.email])

  // Render nothing for non-admins (no empty box)
  if (!isAllowed || !loaded) return null

  const defaults = getDefaultCycleDates()
  const planLimit = row?.plan_limit_gb ?? 5
  const usedGb = row?.used_gb ?? 0
  const hasSavedCycle = Boolean(row?.cycle_start && row?.cycle_end)
  const cycleRangeText = hasSavedCycle ? formatCycleRange(row?.cycle_start, row?.cycle_end) : null
  const stats = computeEgressStats({
    plan_limit_gb: planLimit,
    used_gb: usedGb,
    cycle_start: row?.cycle_start || defaults.cycle_start,
    cycle_end: row?.cycle_end || defaults.cycle_end,
    updated_at: row?.updated_at ?? null,
  })
  const tier = getEgressTierStyles(stats.colorTier)
  const egressUrl = resolveSupabaseEgressUrl(row?.usage_url)

  const usedDisplay = formatGbValue(usedGb)
  const limitDisplay = formatGbLimit(planLimit)
  const pctDisplay = formatPercentDisplay(usedGb, planLimit)

  const goToEgressSettings = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    try {
      sessionStorage.setItem("slh_settings_focus_section", "egress")
    } catch {}
    if (onOpenSettings) {
      onOpenSettings()
    }
    router.push("/?page=settings&section=egress", { scroll: false })
  }

  const remoteSnapshot = deserializeCompactSnapshot(row?.snapshot)
  const effectiveSnapshot = pickNewestUsageSnapshot(remoteSnapshot, snapshot)

  const allMetrics = effectiveSnapshot
    ? [
        effectiveSnapshot.egress,
        effectiveSnapshot.databaseSize,
        effectiveSnapshot.mau,
        effectiveSnapshot.fileStorage,
        effectiveSnapshot.logIngestion,
        effectiveSnapshot.logQuery,
      ].filter((m): m is NonNullable<typeof m> => Boolean(m))
    : []

  return (
    <div className={`rounded-xl border ${tier.border} ${tier.bg} overflow-hidden transition-all`}>
      {/* Always-visible slim top bar (toggles accordion) */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            setExpanded((v) => !v)
          }
        }}
        title={expanded ? "Collapse Supabase usage details" : "Expand to view all Supabase usage areas"}
        className={`px-2.5 sm:px-3 py-1.5 flex ${slimPinned ? "flex-nowrap" : "flex-wrap"} items-center justify-between gap-x-2 gap-y-1 cursor-pointer hover:brightness-110 transition-all`}
      >
        <div className={`flex ${slimPinned ? "flex-nowrap" : "flex-wrap"} items-center gap-x-2 gap-y-1 min-w-0 flex-1`}>
          <div className="flex items-center gap-1.5 min-w-0">
            {expanded ? (
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 ${tier.text}`} />
            ) : (
              <ChevronRight className={`h-3.5 w-3.5 shrink-0 ${tier.text}`} />
            )}
            <span className={`text-[11px] font-bold truncate sm:whitespace-nowrap ${tier.text}`}>
              Egress {usedDisplay} / {limitDisplay} GB ({pctDisplay})
            </span>
          </div>

          <div className="h-1.5 w-20 sm:w-28 rounded-full bg-slate-900/90 overflow-hidden shrink-0 hidden md:block">
            <div
              className={`h-full rounded-full ${tier.bar}`}
              style={{ width: `${Math.min(100, Math.max(usedGb > 0 ? 2 : 0, stats.percentUsed))}%` }}
            />
          </div>

          {!slimPinned && (
            cycleRangeText ? (
              <span className="text-[10px] font-medium text-slate-300 whitespace-nowrap">
                Cycle: {cycleRangeText}
              </span>
            ) : (
              <button
                type="button"
                onClick={goToEgressSettings}
                className="text-[10px] font-semibold text-amber-300 hover:text-amber-200 underline whitespace-nowrap cursor-pointer"
              >
                Cycle: not set
              </button>
            )
          )}

          {!slimPinned && stats.isStale && (
            <span className="text-[10px] font-semibold text-amber-300 hidden lg:inline whitespace-nowrap">
              · Update your egress number
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!onAdminPage && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                router.push("/admin")
              }}
              aria-label="Open Admin page"
              title="Open Admin page"
              className="text-[11px] font-semibold text-emerald-200 hover:text-white inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 whitespace-nowrap cursor-pointer"
            >
              <Shield className="h-3 w-3 text-emerald-300 shrink-0" />
              <span>Admin</span>
            </button>
          )}
          <button
            type="button"
            onClick={goToEgressSettings}
            title="Jump directly to Settings > Supabase Egress to update"
            className="text-[11px] font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 whitespace-nowrap cursor-pointer"
          >
            <Settings className="h-3 w-3 text-sky-400 shrink-0" />
            <span>Update</span>
          </button>

          {egressUrl && (
            <a
              href={egressUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[11px] font-semibold text-blue-300 hover:text-blue-200 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Check usage</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          )}
        </div>
      </div>

      {/* Expandable accordion body showing all 6 Supabase usage areas + cycle pace */}
      {expanded && (
        <div className="px-3 pb-3 pt-2 border-t border-white/10 bg-slate-950/60 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Cycle:{" "}
                {cycleRangeText ? (
                  <strong className="text-white">{cycleRangeText}</strong>
                ) : (
                  <button
                    type="button"
                    onClick={goToEgressSettings}
                    className="text-amber-300 underline font-semibold cursor-pointer"
                  >
                    not set
                  </button>
                )}
              </span>
              <span>
                Days left: <strong className="text-white">{stats.daysLeft}</strong>
              </span>
              <span>
                Projected end-of-cycle: <strong className={tier.text}>{formatGbValue(stats.projectedGb)} GB</strong>
              </span>
              <span>
                Last updated:{" "}
                <strong className="text-white">
                  {row?.updated_at ? new Date(row.updated_at).toLocaleString() : "Never"}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={goToEgressSettings}
              className="text-[11px] font-bold text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Settings className="h-3 w-3" />
              <span>Open Supabase Egress in Settings &rarr;</span>
            </button>
          </div>

          {allMetrics.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {allMetrics.map((m) => {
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
          ) : (
            <div className="text-[11px] text-slate-400">
              No full plan snapshot pasted yet — click{" "}
              <button
                type="button"
                onClick={goToEgressSettings}
                className="text-sky-300 underline font-semibold cursor-pointer"
              >
                Update
              </button>{" "}
              to paste your Supabase Free plan usage block.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
