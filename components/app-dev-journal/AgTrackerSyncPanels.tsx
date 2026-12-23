"use client"

import React, { useMemo, useState } from "react"
import {
  AlertTriangle,
  Bot,
  Check,
  Cloud,
  CloudOff,
  Download,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  StickyNote,
  Undo2,
  Upload,
  X,
} from "lucide-react"
import { SmartSelect } from "@/components/health-ui/smart-select"
import {
  AG_STATUS_NOTE_MAX_LEN,
  buildBulkAgentPlan,
  clampStatusNote,
  getAgentTriState,
  getRowAgentNames,
  type AgConflictItem,
  type AgMergeCandidate,
  type AgRowData,
  type BulkAgentAction,
  type BulkAgentPlan,
} from "@/lib/ag-tracker-sync"

// ============================================================================
// 1. SYNC STATUS + ENVIRONMENT BADGE BAR
// ============================================================================

export function AgSyncStatusBar({
  envLabel,
  projectRef,
  syncState,
  lastSyncedLabel,
  queuedCount,
  missingTable,
  mergeCandidateCount,
  backupOlderThan30Days,
  onSyncNow,
  onOpenMerge,
  onRemoveOldBackup,
}: {
  envLabel: "Local" | "Live"
  projectRef: string
  syncState: "synced" | "syncing" | "offline" | "error"
  lastSyncedLabel: string
  queuedCount: number
  missingTable: boolean
  mergeCandidateCount: number
  backupOlderThan30Days: boolean
  onSyncNow: () => void
  onOpenMerge: () => void
  onRemoveOldBackup: () => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#0d1424] border-b border-white/10 text-[11px]">
      <div className="flex flex-wrap items-center gap-2">
        {/* Environment + Supabase project ref badge */}
        <span
          title={`Connected to Supabase project ${projectRef} from ${envLabel} environment`}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold border ${
            envLabel === "Local"
              ? "bg-amber-500/15 border-amber-400/35 text-amber-200"
              : "bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
          }`}
        >
          <span>{envLabel}</span>
          <span className="opacity-70 font-mono text-[10px]">({projectRef})</span>
        </span>

        {/* Sync status chip */}
        {missingTable ? (
          <span
            title="Run supabase/migrations/20261214_ag_tracker_sync.sql in Supabase SQL Editor to enable cloud sync"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-200 font-semibold"
          >
            <AlertTriangle className="h-3 w-3" />
            <span>Cloud table not created yet (local mode)</span>
          </span>
        ) : syncState === "syncing" ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-sky-200 font-semibold">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Syncing...</span>
          </span>
        ) : syncState === "offline" || queuedCount > 0 ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-200 font-semibold">
            <CloudOff className="h-3 w-3" />
            <span>Offline: {queuedCount} {queuedCount === 1 ? "change" : "changes"} queued</span>
          </span>
        ) : syncState === "error" ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/35 text-rose-200 font-semibold">
            <AlertTriangle className="h-3 w-3" />
            <span>Sync error — tap Sync now</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-400/30 text-emerald-200 font-semibold">
            <Cloud className="h-3 w-3" />
            <span>{lastSyncedLabel ? `Synced ${lastSyncedLabel}` : "Synced"}</span>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {mergeCandidateCount > 0 && !missingTable && (
          <button
            type="button"
            onClick={onOpenMerge}
            title="Review and merge local browser data that is not yet saved in Supabase"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/45 text-purple-100 font-bold cursor-pointer"
          >
            <Upload className="h-3 w-3" />
            <span>Upload this browser&apos;s saved data ({mergeCandidateCount})</span>
          </button>
        )}

        {backupOlderThan30Days && (
          <button
            type="button"
            onClick={onRemoveOldBackup}
            title="Your pre-merge local backup is over 30 days old and can safely be removed"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-rose-500/20 border border-white/15 text-slate-300 cursor-pointer"
          >
            <span>Remove 30-day local backup</span>
          </button>
        )}

        <button
          type="button"
          onClick={onSyncNow}
          disabled={syncState === "syncing"}
          title="Refetch from Supabase now (also refreshes automatically when window regains focus after 60s)"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 disabled:opacity-45 border border-white/15 text-slate-200 font-semibold cursor-pointer"
        >
          <RefreshCw className={`h-3 w-3 ${syncState === "syncing" ? "animate-spin" : ""}`} />
          <span>Sync now</span>
        </button>
      </div>
    </div>
  )
}

// ============================================================================
// 2. BULK AGENTS BAR + PREVIEW CONFIRMATION MODAL
// ============================================================================

export function AgBulkAgentsBar({
  rows,
  previousAgentsByRowId,
  canUndoBulk,
  onConfirmBulkPlan,
  onUndoLastBulk,
}: {
  rows: AgRowData[]
  previousAgentsByRowId: Record<string, string[]> | null
  canUndoBulk: boolean
  onConfirmBulkPlan: (plan: BulkAgentPlan, excludedRowIds: Set<string>) => void
  onUndoLastBulk: () => void
}) {
  const existingAgents = useMemo(() => {
    const set = new Set<string>()
    for (const r of rows) {
      for (const a of getRowAgentNames(r)) set.add(a)
    }
    if (set.size === 0) {
      set.add("Gemini")
      set.add("Claude")
    }
    return Array.from(set)
  }, [rows])

  const [selectedAgent, setSelectedAgent] = useState<string>(existingAgents[0] || "Claude")
  const [previewPlan, setPreviewPlan] = useState<BulkAgentPlan | null>(null)
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set())

  const openPreview = (action: BulkAgentAction, agentName: string) => {
    const plan = buildBulkAgentPlan(rows, action, agentName, previousAgentsByRowId || undefined)
    setExcludedIds(new Set())
    setPreviewPlan(plan)
  }

  return (
    <>
      <div className="px-3 py-2 bg-[#0f172a] border-b border-white/10 space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-bold text-violet-300 uppercase tracking-wider text-[10px]">
              <Bot className="h-3.5 w-3.5" />
              Bulk agents
            </span>

            {/* SmartSelect for agent choice (existing agents + "+ Custom...") */}
            <div className="w-40">
              <SmartSelect
                fieldKey="ag_bulk_agent"
                value={selectedAgent}
                onChange={(val) => setSelectedAgent(val)}
                defaults={existingAgents}
                placeholder="Pick agent..."
                triggerClassName="w-full px-2.5 py-1 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white flex items-center justify-between gap-1 text-left"
              />
            </div>

            <button
              type="button"
              disabled={!selectedAgent.trim()}
              onClick={() => openPreview("remove", selectedAgent)}
              title="Preview removing the selected agent from all unlocked accounts"
              className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 border border-rose-400/35 text-rose-200 font-semibold cursor-pointer"
            >
              Remove from all accounts
            </button>
            <button
              type="button"
              disabled={!selectedAgent.trim()}
              onClick={() => openPreview("add", selectedAgent)}
              title="Preview adding the selected agent to all unlocked accounts"
              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 border border-emerald-400/35 text-emerald-200 font-semibold cursor-pointer"
            >
              Add to all accounts
            </button>
          </div>

          {/* Presets & Undo */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => openPreview("gemini_only", "Gemini")}
              title="Turn every agent except Gemini off on all unlocked accounts"
              className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 font-semibold cursor-pointer"
            >
              Gemini only
            </button>
            <button
              type="button"
              disabled={!previousAgentsByRowId}
              onClick={() => openPreview("restore_previous", "")}
              title="Return each account line to its saved previous agents"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-40 border border-white/15 text-slate-200 font-semibold cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restore previous agents</span>
            </button>
            {canUndoBulk && (
              <button
                type="button"
                onClick={onUndoLastBulk}
                title="Undo the last bulk agent change"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
              >
                <Undo2 className="h-3 w-3" />
                <span>Undo last bulk change</span>
              </button>
            )}
          </div>
        </div>

        {/* Per-agent master tri-state toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] text-slate-400 uppercase font-bold mr-1">Master toggles:</span>
          {existingAgents.map((ag) => {
            const tri = getAgentTriState(rows, ag)
            const nextAction: BulkAgentAction = tri.state === "all_on" ? "remove" : "add"
            return (
              <button
                key={`tri-${ag}`}
                type="button"
                onClick={() => openPreview(nextAction, ag)}
                title={`${ag}: ${tri.onCount} of ${tri.totalCount} accounts (${tri.state === "all_on" ? "All on — click to remove from all" : tri.state === "all_off" ? "All off — click to add to all" : "Mixed — click to add to all"})`}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors ${
                  tri.state === "all_on"
                    ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-200"
                    : tri.state === "mixed"
                      ? "bg-amber-500/20 border-amber-400/45 text-amber-200"
                      : "bg-white/5 border-white/15 text-slate-400"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    tri.state === "all_on"
                      ? "bg-emerald-400"
                      : tri.state === "mixed"
                        ? "bg-amber-400"
                        : "bg-slate-500"
                  }`}
                />
                <span>{ag}</span>
                <span className="opacity-80 text-[10px]">
                  {tri.onCount}/{tri.totalCount}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Bulk Preview Confirmation Modal */}
      {previewPlan && (
        <div
          className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewPlan(null)
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Preview Bulk Agent Change"
        >
          <div className="w-full max-w-lg bg-[#141a2b] border border-white/15 rounded-2xl shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-white">
                  {previewPlan.action === "add"
                    ? `Add "${previewPlan.agentName}" to accounts`
                    : previewPlan.action === "remove"
                      ? `Remove "${previewPlan.agentName}" from accounts`
                      : previewPlan.action === "gemini_only"
                        ? "Preset: Gemini only"
                        : "Restore previous agents"}
                </h3>
                <p className="text-slate-300 mt-0.5">
                  <strong>
                    {
                      previewPlan.rows.filter(
                        (r) => r.willChange && !r.skippedReason && !excludedIds.has(r.rowId)
                      ).length
                    }{" "}
                    of {previewPlan.totalCount}
                  </strong>{" "}
                  accounts will change
                  {previewPlan.skippedCount > 0
                    ? ` (${previewPlan.skippedCount} locked/disabled skipped)`
                    : ""}
                  . Uncheck any account to exclude it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPlan(null)}
                className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {previewPlan.rows.map((r) => {
                const isSkipped = Boolean(r.skippedReason)
                const included = r.willChange && !isSkipped && !excludedIds.has(r.rowId)
                return (
                  <label
                    key={r.rowId}
                    className={`flex items-center justify-between gap-2 p-2 rounded-lg border ${
                      isSkipped
                        ? "bg-slate-900/60 border-white/5 opacity-60"
                        : r.willChange
                          ? "bg-white/[0.04] border-white/15 cursor-pointer"
                          : "bg-white/[0.02] border-white/5 opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        disabled={!r.willChange || isSkipped}
                        checked={included}
                        onChange={() =>
                          setExcludedIds((prev) => {
                            const next = new Set(prev)
                            if (next.has(r.rowId)) next.delete(r.rowId)
                            else next.add(r.rowId)
                            return next
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-gray-500 text-purple-500 cursor-pointer"
                      />
                      <span className="font-bold text-white truncate">{r.label}</span>
                      {isSkipped && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px]">
                          <Lock className="h-2.5 w-2.5" /> {r.skippedReason}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-300 shrink-0">
                      {r.willChange ? (
                        <span>
                          <span className="text-slate-400">{r.beforeAgents.join(", ") || "None"}</span>{" "}
                          → <strong className="text-emerald-300">{r.afterAgents.join(", ") || "None"}</strong>
                        </span>
                      ) : (
                        <span className="text-slate-500">No change</span>
                      )}
                    </div>
                  </label>
                )
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setPreviewPlan(null)}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  previewPlan.rows.filter(
                    (r) => r.willChange && !r.skippedReason && !excludedIds.has(r.rowId)
                  ).length === 0
                }
                onClick={() => {
                  onConfirmBulkPlan(previewPlan, excludedIds)
                  setPreviewPlan(null)
                }}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white font-bold cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" /> Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// ============================================================================
// 3. INLINE "WHY THIS STATUS?" NOTE EDITOR
// ============================================================================

export function AgStatusNoteEditor({
  accountLabel,
  reason,
  note,
  updatedAt,
  onChange,
  onClose,
  compact = false,
  triggerId,
}: {
  accountLabel: string
  reason: string
  note: string
  updatedAt?: string
  onChange: (next: { reason: string; note: string }) => void
  onClose: () => void
  compact?: boolean
  triggerId?: string
}) {
  return (
    <div className={compact ? "space-y-2 text-xs" : "p-3 rounded-xl bg-[#131b2e] border border-sky-400/35 space-y-2.5 text-xs"}>
      {!compact && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold text-sky-200">
            <StickyNote className="h-3.5 w-3.5" />
            <span>Why this status? — {accountLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            {updatedAt && (
              <span className="text-[10px] text-slate-400">
                Updated {new Date(updatedAt).toLocaleDateString()}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close status note editor"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div id={triggerId}>
        <SmartSelect
          fieldKey="ag_status_reason"
          label="Quick Reason"
          value={reason}
          onChange={(val) => onChange({ reason: val, note })}
          placeholder="Select a reason or + Custom..."
          triggerClassName="w-full px-2.5 py-1.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white flex items-center justify-between gap-2 text-left"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-[10px] font-bold uppercase text-slate-400">
            Status Note (autosaves)
          </label>
          <span className="text-[10px] text-slate-400">
            {note.length}/{AG_STATUS_NOTE_MAX_LEN}
          </span>
        </div>
        <textarea
          rows={2}
          maxLength={AG_STATUS_NOTE_MAX_LEN}
          value={note}
          onChange={(e) => onChange({ reason, note: clampStatusNote(e.target.value) })}
          placeholder="Add context for why this account has this status..."
          className="w-full px-3 py-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <p className="text-[10px] text-amber-300/90 mt-1 flex items-center gap-1">
          <ShieldAlert className="h-3 w-3 shrink-0" />
          <span>Do not store passwords or codes here.</span>
        </p>
      </div>
    </div>
  )
}

// ============================================================================
// 4. ONE-TIME BROWSER-TO-CLOUD MERGE MODAL
// ============================================================================

export function AgTrackerMergeModal({
  isOpen,
  candidates,
  onDownloadBackup,
  onMerge,
  onClose,
}: {
  isOpen: boolean
  candidates: AgMergeCandidate[]
  onDownloadBackup: () => void
  onMerge: (
    selectedIds: Set<string>,
    conflictChoices: Record<string, "mine" | "theirs">
  ) => Promise<void>
  onClose: () => void
}) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(candidates.map((c) => c.accountId))
  )
  const [choices, setChoices] = useState<Record<string, "mine" | "theirs">>({})
  const [merging, setMerging] = useState(false)

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[210] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Upload this browser's saved data"
    >
      <div className="w-full max-w-2xl max-h-[88vh] bg-[#141a2b] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs">
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-white">Upload this browser&apos;s saved data</h3>
            <p className="text-slate-300 mt-0.5">
              Browser data was found that differs from Supabase. Nothing is deleted automatically,
              and your local copy is kept for 30 days as a backup after merging.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/35 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sky-100 font-semibold">
              Step 1: Download a safety backup of this browser&apos;s data before merging.
            </span>
            <button
              type="button"
              onClick={onDownloadBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download a backup of this browser&apos;s data (JSON)</span>
            </button>
          </div>

          <div className="space-y-2">
            {candidates.map((c) => {
              const checked = selectedIds.has(c.accountId)
              const choice = choices[c.accountId] || "mine"
              return (
                <div
                  key={c.accountId}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) => {
                            const next = new Set(prev)
                            if (next.has(c.accountId)) next.delete(c.accountId)
                            else next.add(c.accountId)
                            return next
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-gray-500 text-purple-500 cursor-pointer"
                      />
                      <span className="font-bold text-white">{c.label}</span>
                      <span className="text-slate-400">({c.trackerTitle})</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          c.kind === "new"
                            ? "bg-emerald-500/20 text-emerald-200"
                            : "bg-amber-500/20 text-amber-200"
                        }`}
                      >
                        {c.kind === "new" ? "Add to Supabase" : "Conflict"}
                      </span>
                    </label>

                    {c.kind === "conflict" && checked && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setChoices((prev) => ({ ...prev, [c.accountId]: "mine" }))
                          }
                          className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                            choice === "mine"
                              ? "bg-purple-600 text-white"
                              : "bg-white/5 text-slate-300"
                          }`}
                        >
                          Use this browser
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setChoices((prev) => ({ ...prev, [c.accountId]: "theirs" }))
                          }
                          className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                            choice === "theirs"
                              ? "bg-sky-600 text-white"
                              : "bg-white/5 text-slate-300"
                          }`}
                        >
                          Keep already saved
                        </button>
                      </div>
                    )}
                  </div>

                  {c.kind === "conflict" && c.diffs.length > 0 && (
                    <div className="rounded-lg bg-black/30 border border-white/10 overflow-hidden">
                      <div className="grid grid-cols-3 px-2.5 py-1 bg-white/5 font-bold text-[10px] text-slate-300">
                        <span>Field</span>
                        <span>This browser</span>
                        <span>Already saved</span>
                      </div>
                      {c.diffs.map((d, i) => (
                        <div
                          key={`${c.accountId}-d-${i}`}
                          className="grid grid-cols-3 px-2.5 py-1 border-t border-white/5 text-[11px]"
                        >
                          <span className="text-slate-400 font-semibold">{d.field}</span>
                          <span className="text-purple-200 truncate" title={d.localValue}>
                            {d.localValue}
                          </span>
                          <span className="text-sky-200 truncate" title={d.remoteValue}>
                            {d.remoteValue}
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

        <div className="p-4 border-t border-white/10 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 font-semibold cursor-pointer"
          >
            Later
          </button>
          <button
            type="button"
            disabled={merging || selectedIds.size === 0}
            onClick={async () => {
              setMerging(true)
              await onMerge(selectedIds, choices)
              setMerging(false)
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold cursor-pointer"
          >
            {merging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            <span>Merge ({selectedIds.size})</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// 5. OPTIMISTIC CONCURRENCY CONFLICT MODAL
// ============================================================================

export function AgTrackerConflictModal({
  conflicts,
  onResolve,
  onClose,
}: {
  conflicts: AgConflictItem[]
  onResolve: (accountId: string, resolution: "mine" | "theirs") => Promise<void>
  onClose: () => void
}) {
  const [expandedDiffIds, setExpandedDiffIds] = useState<Set<string>>(new Set())

  if (conflicts.length === 0) return null

  return (
    <div
      className="fixed inset-0 z-[220] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account sync conflict"
    >
      <div className="w-full max-w-xl max-h-[85vh] bg-[#141a2b] border border-amber-400/45 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs">
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-sm font-black text-white">
                This account was changed on the other site
              </h3>
              <p className="text-slate-300 mt-0.5">
                Choose whether to keep your edits or use the version saved from the other site.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3">
          {conflicts.map((c) => {
            const showDiff = expandedDiffIds.has(c.accountId)
            return (
              <div
                key={c.accountId}
                className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-white">{c.label}</span>
                    <span className="text-slate-400 ml-1.5">({c.trackerTitle})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDiffIds((prev) => {
                          const next = new Set(prev)
                          if (next.has(c.accountId)) next.delete(c.accountId)
                          else next.add(c.accountId)
                          return next
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-200 font-semibold cursor-pointer"
                    >
                      {showDiff ? "Hide differences" : "See differences"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolve(c.accountId, "mine")}
                      className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold cursor-pointer"
                    >
                      Keep mine
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolve(c.accountId, "theirs")}
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                    >
                      Use theirs
                    </button>
                  </div>
                </div>

                {showDiff && (
                  <div className="rounded-lg bg-black/30 border border-white/10 overflow-hidden">
                    <div className="grid grid-cols-3 px-2.5 py-1 bg-white/5 font-bold text-[10px] text-slate-300">
                      <span>Field</span>
                      <span>Mine</span>
                      <span>Theirs</span>
                    </div>
                    {c.diffs.map((d, i) => (
                      <div
                        key={`cd-${c.accountId}-${i}`}
                        className="grid grid-cols-3 px-2.5 py-1 border-t border-white/5 text-[11px]"
                      >
                        <span className="text-slate-400 font-semibold">{d.field}</span>
                        <span className="text-purple-200 truncate" title={d.localValue}>
                          {d.localValue}
                        </span>
                        <span className="text-sky-200 truncate" title={d.remoteValue}>
                          {d.remoteValue}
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
    </div>
  )
}
