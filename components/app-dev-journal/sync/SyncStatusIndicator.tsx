// @ts-nocheck
"use client"

import React, { useEffect, useRef, useState } from "react"
import { journalSync, type JournalSyncSnapshot, type SyncState } from "./journalSync"
import { AlertCircle, Cloud, RefreshCw, Upload, X } from "lucide-react"
import { toast } from "sonner"

export default function SyncStatusIndicator() {
  const [syncState, setSyncState] = useState<SyncState>("synced")
  const [statusMessage, setStatusMessage] = useState("Synced")
  const [unsyncedCount, setUnsyncedCount] = useState(0)
  const [lastError, setLastError] = useState<string | null>(null)
  const [lastSyncAt, setLastSyncAt] = useState("")
  const [uploading, setUploading] = useState(false)
  const [popoverOpen, setPopoverOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const unsubscribe = journalSync.subscribe(
      (state, message, snap?: JournalSyncSnapshot) => {
        setSyncState(state)
        setStatusMessage(message)
        if (snap) {
          setUnsyncedCount(snap.unsyncedCount)
          setLastError(snap.lastError)
          setLastSyncAt(snap.lastSyncAt || "")
        }
      }
    )
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (!popoverOpen) return
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPopoverOpen(false)
    }
    document.addEventListener("mousedown", onOutside)
    document.addEventListener("touchstart", onOutside)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onOutside)
      document.removeEventListener("touchstart", onOutside)
      document.removeEventListener("keydown", onKey)
    }
  }, [popoverOpen])

  const handleRefresh = () => {
    void journalSync.syncNow()
  }

  const handleUploadBrowserData = async () => {
    if (uploading) return
    setUploading(true)
    const res = await journalSync.uploadBrowserSavedData()
    setUploading(false)
    if (res.ok) {
      toast.success(`Uploaded & merged ${res.uploadedCount} Dev Journal section(s)`)
    } else {
      toast.error(res.error || "Could not upload browser data")
    }
  }

  const isError = syncState === "error"
  const isUnsynced = !isError && (unsyncedCount > 0 || syncState === "offline")
  const dotClass =
    syncState === "syncing"
      ? "bg-blue-400 animate-pulse"
      : isError
        ? "bg-rose-500"
        : isUnsynced
          ? "bg-amber-400"
          : "bg-emerald-400"

  const fullTooltip = isError
    ? `Sync error: ${lastError || statusMessage}`
    : isUnsynced
      ? `Unsynced (${unsyncedCount}) — tap for details`
      : `Synced${lastSyncAt ? ` (${new Date(lastSyncAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})` : ""} — tap for sync options`

  return (
    <div ref={containerRef} className="relative inline-flex items-center shrink-0">
      {/* ONE compact sync indicator button — never wraps or overlaps at 360px or 1280px */}
      <button
        type="button"
        onClick={() => setPopoverOpen((v) => !v)}
        title={fullTooltip}
        aria-label={fullTooltip}
        aria-expanded={popoverOpen}
        className={`relative h-8 px-2 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
          isError
            ? "bg-rose-600/20 hover:bg-rose-600/30 border-rose-400/50 text-rose-200"
            : isUnsynced
              ? "bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200"
              : "bg-white/5 hover:bg-white/10 border-white/15 text-slate-200"
        }`}
      >
        {syncState === "syncing" ? (
          <RefreshCw className="h-3.5 w-3.5 text-blue-400 animate-spin shrink-0" />
        ) : (
          <Cloud className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} />
        {unsyncedCount > 0 && (
          <span className="text-[10px] font-bold leading-none">{unsyncedCount}</span>
        )}
      </button>

      {popoverOpen && (
        <div
          role="dialog"
          aria-label="Dev Journal Sync Status"
          className="absolute right-0 top-full mt-2 z-[120] w-[min(320px,90vw)] rounded-xl bg-[#111524] border border-white/20 shadow-2xl p-3 space-y-2.5 text-xs text-slate-200"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
              <span>Dev Journal Sync</span>
            </div>
            <button
              type="button"
              onClick={() => setPopoverOpen(false)}
              aria-label="Close sync popover"
              className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1 text-[11px] text-slate-300">
            <div>
              <span className="text-slate-400">Status: </span>
              <span className="font-semibold text-white">
                {syncState === "syncing"
                  ? "Syncing…"
                  : isError
                    ? "Sync error"
                    : syncState === "offline"
                      ? "Offline"
                      : "Synced"}
              </span>
              {unsyncedCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold">
                  Unsynced ({unsyncedCount})
                </span>
              )}
            </div>
            {lastSyncAt && (
              <div>
                <span className="text-slate-400">Last synced: </span>
                <span>{new Date(lastSyncAt).toLocaleString()}</span>
              </div>
            )}
          </div>

          {isError && (lastError || statusMessage) && (
            <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/45 text-[11px] text-rose-200 break-words whitespace-normal flex items-start gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>{lastError || statusMessage}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
            {isError && (
              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              disabled={syncState === "syncing"}
              onClick={handleRefresh}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-45 text-white font-semibold text-[11px] cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${syncState === "syncing" ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={uploading || syncState === "syncing"}
              onClick={() => void handleUploadBrowserData()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 disabled:opacity-45 border border-sky-400/40 text-sky-100 font-semibold text-[11px] cursor-pointer"
            >
              <Upload className="h-3 w-3" />
              <span>{uploading ? "Uploading…" : "Upload this browser's saved data"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
