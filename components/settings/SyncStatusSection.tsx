"use client"

import React, { useEffect, useState } from "react"
import { AlertCircle, CheckCircle2, Clock } from "lucide-react"
import {
  SYNC_STATUS_CHANGED_EVENT,
  readSyncStatusMap,
  type SyncStatusArea,
  type SyncStatusMap,
} from "@/lib/sync-status-store"

const AREA_META: Array<{ id: SyncStatusArea; label: string; subtitle: string }> = [
  { id: "dev-journal", label: "Dev Journal", subtitle: "app_dev_journal_data" },
  { id: "meds", label: "Meds", subtitle: "vault_items (dose logs & pill design)" },
  { id: "pillbox", label: "Pill Box", subtitle: "pillbox_settings, pillbox_slots, layouts" },
]

function formatTimestamp(iso: string | null): string {
  if (!iso) return "Not synced yet in this session"
  const d = new Date(iso)
  if (isNaN(d.getTime())) return "Not synced yet in this session"
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

export function SyncStatusSection({ userId }: { userId?: string | null }) {
  const [statusMap, setStatusMap] = useState<SyncStatusMap>(() => readSyncStatusMap(userId))

  useEffect(() => {
    const refresh = () => setStatusMap(readSyncStatusMap(userId))
    refresh()
    if (typeof window === "undefined") return
    window.addEventListener(SYNC_STATUS_CHANGED_EVENT, refresh)
    window.addEventListener("storage", refresh)
    return () => {
      window.removeEventListener(SYNC_STATUS_CHANGED_EVENT, refresh)
      window.removeEventListener("storage", refresh)
    }
  }, [userId])

  return (
    <div className="space-y-2.5 text-xs">
      <p className="text-slate-400">
        Per-area Supabase cloud sync status on this device (read from local sync metadata; zero extra queries).
      </p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {AREA_META.map((area) => {
          const rec = statusMap[area.id]
          const hasError = Boolean(rec.lastError)
          return (
            <div
              key={area.id}
              className={`p-3 rounded-xl border space-y-1.5 ${
                hasError
                  ? "bg-rose-950/30 border-rose-500/40"
                  : "bg-black/30 border-white/10"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white text-sm">{area.label}</span>
                {rec.unsyncedCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[10px] font-bold">
                    Unsynced ({rec.unsyncedCount})
                  </span>
                ) : hasError ? (
                  <span className="inline-flex items-center gap-1 text-rose-300 text-[10px] font-bold">
                    <AlertCircle className="h-3.5 w-3.5" /> Error
                  </span>
                ) : rec.lastSuccessAt ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300 text-[10px] font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Synced
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-400 text-[10px]">
                    <Clock className="h-3 w-3" /> Idle
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-500 font-mono truncate">{area.subtitle}</div>
              <div className="text-[11px] text-slate-300">
                <span className="text-slate-400">Last successful sync: </span>
                <span className="font-semibold text-white">{formatTimestamp(rec.lastSuccessAt)}</span>
              </div>
              <div className="text-[11px]">
                <span className="text-slate-400">Last error: </span>
                {rec.lastError ? (
                  <span className="text-rose-300 font-medium break-words">
                    {rec.lastError}
                    {rec.lastErrorAt ? ` (${formatTimestamp(rec.lastErrorAt)})` : ""}
                  </span>
                ) : (
                  <span className="text-emerald-300/80">None</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
