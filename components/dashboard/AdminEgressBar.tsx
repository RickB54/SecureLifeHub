"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ExternalLink } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  EGRESS_UPDATED_EVENT,
  computeEgressStats,
  fetchEgressMonitorCached,
  getDefaultCycleDates,
  getEgressTierStyles,
  initEgressEstimator,
  isEgressAdminEmail,
  resolveSupabaseEgressUrl,
  type EgressMonitorRow,
} from "@/lib/egress-monitor"

export function AdminEgressBar() {
  const { user, isAdmin } = useAuth()
  const router = useRouter()
  const isAllowed = Boolean(isAdmin && user?.id && isEgressAdminEmail(user.email))

  const [row, setRow] = useState<EgressMonitorRow | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!isAllowed || !user?.id) return
    let active = true
    initEgressEstimator(user.id, user.email)

    fetchEgressMonitorCached(user.id, user.email).then((res) => {
      if (!active) return
      setRow(res.row)
      setLoaded(true)
    })

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<EgressMonitorRow | null>).detail
      setRow(detail)
    }
    window.addEventListener(EGRESS_UPDATED_EVENT, onUpdated)
    return () => {
      active = false
      window.removeEventListener(EGRESS_UPDATED_EVENT, onUpdated)
    }
  }, [isAllowed, user?.id, user?.email])

  // Render nothing for non-admins (no empty box)
  if (!isAllowed || !loaded) return null

  const defaults = getDefaultCycleDates()
  const planLimit = row?.plan_limit_gb ?? 5
  const usedGb = row?.used_gb ?? 0
  const stats = computeEgressStats({
    plan_limit_gb: planLimit,
    used_gb: usedGb,
    cycle_start: row?.cycle_start || defaults.cycle_start,
    cycle_end: row?.cycle_end || defaults.cycle_end,
    updated_at: row?.updated_at ?? null,
  })
  const tier = getEgressTierStyles(stats.colorTier)
  const egressUrl = resolveSupabaseEgressUrl(row?.usage_url)

  const usedDisplay = Number.isInteger(usedGb) ? String(usedGb) : usedGb.toFixed(1)
  const limitDisplay = Number.isInteger(planLimit) ? String(planLimit) : planLimit.toFixed(1)

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => router.push("/?page=settings&section=egress", { scroll: false })}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          router.push("/?page=settings&section=egress", { scroll: false })
        }
      }}
      title="Open Supabase Egress settings"
      className={`px-3 py-1.5 rounded-xl border ${tier.border} ${tier.bg} flex items-center justify-between gap-3 cursor-pointer hover:brightness-110 transition-all`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className={`text-[11px] font-bold whitespace-nowrap ${tier.text}`}>
          Egress {usedDisplay} / {limitDisplay} GB ({Math.round(stats.percentUsed)}%)
        </span>
        <div className="h-1.5 flex-1 max-w-[160px] rounded-full bg-slate-900/90 overflow-hidden hidden xs:block sm:block">
          <div
            className={`h-full rounded-full ${tier.bar}`}
            style={{ width: `${Math.min(100, Math.max(2, stats.percentUsed))}%` }}
          />
        </div>
        {stats.isStale && (
          <span className="text-[10px] font-semibold text-amber-300 hidden md:inline whitespace-nowrap">
            · Update your egress number
          </span>
        )}
      </div>

      {egressUrl && (
        <a
          href={egressUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-[11px] font-semibold text-blue-300 hover:text-blue-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <span>Check usage</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  )
}
