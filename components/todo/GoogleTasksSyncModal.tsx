"use client"

import React, { useEffect } from "react"
import {
  X,
  RefreshCw,
  Shield,
  LogOut,
  AlertTriangle,
  Info,
  CheckCircle2,
  ExternalLink,
} from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import type { TodoList } from "@/lib/todo-types"
import type {
  GoogleTasksSyncDirection,
  GoogleTasksSyncSettings,
} from "@/lib/google-tasks-helpers"

export interface GoogleTaskListOption {
  id: string
  title: string
}

interface GoogleTasksSyncModalProps {
  open: boolean
  onClose: () => void
  connected: boolean
  expired: boolean
  busy: boolean
  syncing: boolean
  error: string | null
  lastSummary: string | null
  pendingDeletes: Array<{ side: "google" | "slh"; title: string }>
  slhLists: TodoList[]
  googleLists: GoogleTaskListOption[]
  settings: GoogleTasksSyncSettings
  onUpdateSettings: (next: GoogleTasksSyncSettings) => void
  onConnect: () => void
  onDisconnect: () => void
  onSyncNow: (confirmDeletes?: boolean) => void
  onOpenHelp?: () => void
}

export function GoogleTasksSyncModal({
  open,
  onClose,
  connected,
  expired,
  busy,
  syncing,
  error,
  lastSummary,
  pendingDeletes,
  slhLists,
  googleLists,
  settings,
  onUpdateSettings,
  onConnect,
  onDisconnect,
  onSyncNow,
  onOpenHelp,
}: GoogleTasksSyncModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open) return null

  const allSlhListEntries: Array<{ key: string; label: string }> = [
    { key: "__inbox__", label: "Inbox (Unassigned)" },
    ...slhLists.map((l) => ({ key: l.id, label: l.name })),
  ]

  const isListSynced = (key: string) =>
    settings.syncedListIds.length === 0 || settings.syncedListIds.includes(key)

  const toggleListSynced = (key: string) => {
    const allKeys = allSlhListEntries.map((e) => e.key)
    const current = settings.syncedListIds.length === 0 ? allKeys : settings.syncedListIds
    const next = current.includes(key)
      ? current.filter((k) => k !== key)
      : [...current, key]
    onUpdateSettings({
      ...settings,
      syncedListIds: next.length === allKeys.length ? [] : next,
    })
  }

  const lastSyncedFormatted = settings.lastSyncedAt
    ? new Date(settings.lastSyncedAt).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gtasks-sync-modal-title"
      className="fixed inset-0 z-[100080] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[#111520] border border-white/15 shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <h2 id="gtasks-sync-modal-title" className="text-base font-black text-white truncate">
              Google Tasks Sync
            </h2>
            <p className="text-[11px] text-slate-400">
              {lastSyncedFormatted ? `Last synced ${lastSyncedFormatted}` : "Opt-in per-user sync"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenHelp && (
              <HealthTooltip content="Open Google Tasks sync help guide">
                <button
                  type="button"
                  onClick={onOpenHelp}
                  aria-label="Open Google Tasks help"
                  className="h-8 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-blue-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Info className="h-3.5 w-3.5" />
                  <span>Guide</span>
                </button>
              </HealthTooltip>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Google Tasks Sync settings"
              className="h-8 w-8 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          {/* Connection Status Card */}
          <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-white">Google Tasks Connection</span>
              {connected && !expired ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 text-[10px] font-bold">
                  Connected
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-bold">
                  {expired ? "Session Expired" : "Not connected"}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Requests only Google Tasks permission (separate from Calendar). Tokens stay server-side and encrypted per user. Medication &amp; Pill Box items are never synced.
            </p>
            <div className="flex flex-wrap gap-2">
              {!connected || expired ? (
                <HealthTooltip content="Connect Google Tasks using incremental consent (tasks scope only)">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onConnect}
                    aria-label="Connect Google Tasks"
                    className="flex-1 min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>{expired ? "Reconnect Google Tasks" : "Connect Google Tasks"}</span>
                  </button>
                </HealthTooltip>
              ) : (
                <>
                  <HealthTooltip content="Run Google Tasks sync right now">
                    <button
                      type="button"
                      disabled={syncing || busy}
                      onClick={() => onSyncNow(false)}
                      aria-label="Sync now"
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                      <span>{syncing ? "Syncing..." : "Sync now"}</span>
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Revoke only Google Tasks access and stop syncing (keeps Google Calendar connected)">
                    <button
                      type="button"
                      disabled={busy || syncing}
                      onClick={onDisconnect}
                      aria-label="Disconnect Google Tasks"
                      className="min-h-[38px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Disconnect Google Tasks</span>
                    </button>
                  </HealthTooltip>
                </>
              )}
            </div>
          </div>

          {/* One-Time Google Limits Note */}
          {!settings.limitsNoteDismissed && (
            <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-400/30 space-y-1.5 text-[11px] text-blue-100">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-blue-200 inline-flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0" /> Good to know about Google Tasks limits
                </span>
                <button
                  type="button"
                  aria-label="Dismiss Google Tasks limits note"
                  onClick={() => onUpdateSettings({ ...settings, limitsNoteDismissed: true })}
                  className="text-blue-300 hover:text-white cursor-pointer font-bold"
                >
                  Got it
                </button>
              </div>
              <p className="leading-snug text-blue-100/90">
                Google Tasks stores <strong>date-only</strong> due dates — your SLH due times are kept safely in SLH and never erased on the same day. Priorities, tags, and reminders stay in SLH only. Subtasks map to Google&apos;s child tasks.
              </p>
            </div>
          )}

          {/* Error Banner with Retry */}
          {error && (
            <div
              role="alert"
              className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/40 text-rose-100 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
                <span className="leading-snug">{error}</span>
              </div>
              {connected && !expired && (
                <button
                  type="button"
                  onClick={() => onSyncNow(false)}
                  aria-label="Retry Google Tasks sync"
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* First-Sync Delete Confirmation */}
          {pendingDeletes.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-100 space-y-2">
              <div className="font-bold text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Confirm {pendingDeletes.length} deletion{pendingDeletes.length === 1 ? "" : "s"} on first sync
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] max-h-24 overflow-y-auto">
                {pendingDeletes.slice(0, 8).map((d, i) => (
                  <li key={i}>
                    {d.title} ({d.side === "google" ? "delete from Google" : "move to SLH Trash"})
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={syncing}
                onClick={() => onSyncNow(true)}
                aria-label="Confirm deletions and sync"
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                Confirm deletions &amp; finish sync
              </button>
            </div>
          )}

          {/* Last Summary */}
          {lastSummary && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{lastSummary}</span>
            </div>
          )}

          {/* Sync Preferences */}
          <div className="space-y-3 pt-1">
            <label className="flex items-start justify-between gap-3 cursor-pointer p-3 rounded-xl bg-black/30 border border-white/10">
              <div className="min-w-0">
                <div className="font-bold text-white">Auto-sync when opening To-Do</div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  On by default. Runs at most once every 10 minutes per device when you open To-Do (no background polling).
                </p>
              </div>
              <HealthTooltip content="Automatically sync at most once every 10 minutes when opening the To-Do page">
                <input
                  type="checkbox"
                  aria-label="Auto-sync when opening To-Do"
                  checked={settings.autoSyncOnOpen}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, autoSyncOnOpen: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-cyan-500 cursor-pointer shrink-0"
                />
              </HealthTooltip>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="gtasks-direction" className="block font-bold text-slate-200">
                  Sync direction
                </label>
                <HealthTooltip content="Choose two-way sync or one-way sync between SLH To-Do and Google Tasks">
                  <select
                    id="gtasks-direction"
                    aria-label="Google Tasks sync direction"
                    value={settings.direction}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        direction: e.target.value as GoogleTasksSyncDirection,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white"
                  >
                    <option value="two_way">Two-way</option>
                    <option value="google_to_slh">Google to SLH only</option>
                    <option value="slh_to_google">SLH to Google only</option>
                  </select>
                </HealthTooltip>
              </div>

              <div className="space-y-1">
                <label htmlFor="gtasks-completed-days" className="block font-bold text-slate-200">
                  Include completed tasks
                </label>
                <HealthTooltip content="Limit completed tasks synced (default last 30 days only)">
                  <select
                    id="gtasks-completed-days"
                    aria-label="Include completed tasks"
                    value={String(settings.includeCompletedDays)}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        includeCompletedDays: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white"
                  >
                    <option value="30">Last 30 days only (default)</option>
                    <option value="0">Open tasks only</option>
                    <option value="-1">All completed tasks</option>
                  </select>
                </HealthTooltip>
              </div>
            </div>
          </div>

          {/* List Mapping */}
          <div className="space-y-2">
            <div className="font-bold text-slate-200">Lists to sync &amp; Google Task list mapping</div>
            <p className="text-[11px] text-slate-400">
              Choose which SLH lists sync. &ldquo;Auto (matching list)&rdquo; creates a matching Google Task list automatically.
            </p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
              {allSlhListEntries.map((entry) => {
                const enabled = isListSynced(entry.key)
                const mappedId = settings.listMappings[entry.key] || "__auto__"
                return (
                  <div
                    key={entry.key}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-2 rounded-xl bg-black/30 border border-white/10"
                  >
                    <label className="inline-flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => toggleListSynced(entry.key)}
                        aria-label={`Sync ${entry.label}`}
                        className="accent-cyan-500 cursor-pointer shrink-0"
                      />
                      <span className="truncate font-semibold text-slate-200">{entry.label}</span>
                    </label>
                    <select
                      aria-label={`Google list for ${entry.label}`}
                      disabled={!enabled}
                      value={mappedId}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          listMappings: {
                            ...settings.listMappings,
                            [entry.key]: e.target.value,
                          },
                        })
                      }
                      className="w-full sm:w-44 px-2 py-1.5 rounded-lg bg-black border border-white/15 text-[11px] text-white disabled:opacity-40"
                    >
                      <option value="__auto__">Auto (matching list)</option>
                      {googleLists.map((gl) => (
                        <option key={gl.id} value={gl.id}>
                          {gl.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="text-[11px] text-slate-400 pt-1">
            You can also revoke access anytime at{" "}
            <a
              href="https://myaccount.google.com/permissions"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-300 hover:underline inline-flex items-center gap-0.5"
            >
              myaccount.google.com/permissions
              <ExternalLink className="h-3 w-3 inline" />
            </a>
            .
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-5 pt-3 border-t border-white/10 bg-[#0d111a] flex justify-end shrink-0"
          style={{ paddingBottom: "max(0.85rem, env(safe-area-inset-bottom, 0px))" }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
