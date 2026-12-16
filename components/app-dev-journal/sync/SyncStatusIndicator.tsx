// @ts-nocheck
"use client"

import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { journalSync, type JournalSyncSnapshot, type SyncState } from "./journalSync"
import { AlertCircle, Cloud, RefreshCw, Upload, X } from "lucide-react"
import { toast } from "sonner"

export default function SyncStatusIndicator() {
  const [syncState, setSyncState] = useState<SyncState>("synced")
  const [statusMessage, setStatusMessage] = useState("Synced")
  const [unsyncedCount, setUnsyncedCount] = useState(0)
  const [unsyncedKeys, setUnsyncedKeys] = useState<string[]>([])
  const [skippedReasons, setSkippedReasons] = useState<Record<string, string>>({})
  const [lastError, setLastError] = useState<string | null>(null)
  const [lastSyncAt, setLastSyncAt] = useState("")
  const [uploading, setUploading] = useState(false)
  const [popoverOpen, setPopoverOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number }>({ top: 56, left: 12 })

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setMounted(true)
    const unsubscribe = journalSync.subscribe(
      (state, message, snap?: JournalSyncSnapshot) => {
        setSyncState(state)
        setStatusMessage(message)
        if (snap) {
          setUnsyncedCount(snap.unsyncedCount)
          setUnsyncedKeys(snap.unsyncedKeys || [])
          setSkippedReasons(snap.skippedReasons || {})
          setLastError(snap.lastError)
          setLastSyncAt(snap.lastSyncAt || "")
        }
      }
    )
    return () => unsubscribe()
  }, [])

  const updateAnchorPosition = () => {
    if (typeof window === "undefined") return
    const mobile = window.innerWidth < 768
    setIsMobile(mobile)
    if (!mobile && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect()
      const panelWidth = 340
      const margin = 12
      const left = Math.max(
        margin,
        Math.min(rect.left, window.innerWidth - panelWidth - margin)
      )
      setAnchorPos({
        top: Math.round(rect.bottom + 8),
        left: Math.round(left),
      })
    }
  }

  useEffect(() => {
    if (!popoverOpen) return
    updateAnchorPosition()
    const onResize = () => updateAnchorPosition()
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return
      }
      setPopoverOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPopoverOpen(false)
    }
    window.addEventListener("resize", onResize)
    document.addEventListener("mousedown", onOutside)
    document.addEventListener("touchstart", onOutside)
    document.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("resize", onResize)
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
    ? `Sync error: ${lastError || statusMessage} - click for details`
    : unsyncedCount > 0
      ? `Unsynced changes: ${unsyncedCount} - click for details`
      : syncState === "offline"
        ? "Offline - click for details"
        : "Synced - click for details"

  const popoverBody = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Dev Journal Sync Status"
      style={
        isMobile
          ? undefined
          : { position: "fixed", top: `${anchorPos.top}px`, left: `${anchorPos.left}px`, width: "340px" }
      }
      className={
        isMobile
          ? "fixed inset-x-0 bottom-0 z-[9999] rounded-t-2xl bg-[#111524] border-t border-white/20 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 text-xs text-slate-200 max-h-[80vh] overflow-y-auto"
          : "z-[9999] rounded-xl bg-[#111524] border border-white/20 shadow-2xl p-3.5 space-y-2.5 text-xs text-slate-200"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-white text-sm">
          <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
          <span>Dev Journal Sync</span>
        </div>
        <button
          type="button"
          onClick={() => setPopoverOpen(false)}
          aria-label="Close sync popover"
          className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-1 text-[11px] text-slate-300">
        <div>
          <span className="text-slate-400">Status: </span>
          <span className="font-semibold text-white">
            {syncState === "syncing"
              ? "Syncing…"
              : isError
                ? "Error"
                : unsyncedCount > 0
                  ? `Unsynced (${unsyncedCount})`
                  : syncState === "offline"
                    ? "Offline"
                    : "Synced"}
          </span>
        </div>
        <div>
          <span className="text-slate-400">Last successful sync: </span>
          <span className="text-white">
            {lastSyncAt ? new Date(lastSyncAt).toLocaleString() : "Not synced yet"}
          </span>
        </div>
      </div>

      {unsyncedKeys.length > 0 && (
        <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-400/35 space-y-1 text-[11px]">
          <div className="font-bold text-amber-200">Unsynced items ({unsyncedKeys.length}):</div>
          <ul className="list-disc pl-4 space-y-0.5 text-amber-100">
            {unsyncedKeys.map((k) => (
              <li key={k} className="break-words">
                <span className="font-mono font-semibold">{k}</span>
                {skippedReasons[k] ? (
                  <span className="text-amber-300"> — {skippedReasons[k]}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(isError || lastError) && (
        <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/45 text-[11px] text-rose-200 break-words whitespace-normal flex items-start gap-1.5">
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{lastError || statusMessage}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
        {(isError || unsyncedCount > 0) && (
          <button
            type="button"
            disabled={syncState === "syncing"}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white font-bold text-xs cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncState === "syncing" ? "animate-spin" : ""}`} />
            <span>Retry</span>
          </button>
        )}
        <button
          type="button"
          disabled={syncState === "syncing"}
          onClick={handleRefresh}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-45 text-white font-semibold text-xs cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncState === "syncing" ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
        <button
          type="button"
          disabled={uploading || syncState === "syncing"}
          onClick={() => void handleUploadBrowserData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 disabled:opacity-45 border border-sky-400/40 text-sky-100 font-semibold text-xs cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{uploading ? "Uploading…" : "Upload this browser's saved data"}</span>
        </button>
      </div>
    </div>
  )

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          updateAnchorPosition()
          setPopoverOpen((v) => !v)
        }}
        title={fullTooltip}
        aria-label={fullTooltip}
        aria-expanded={popoverOpen}
        data-testid="dev-journal-sync-trigger"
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

      {mounted &&
        popoverOpen &&
        createPortal(
          <>
            {isMobile && (
              <div
                aria-hidden="true"
                onClick={() => setPopoverOpen(false)}
                className="fixed inset-0 z-[9998] bg-black/60 backdrop-blur-[1px]"
              />
            )}
            {popoverBody}
          </>,
          document.body
        )}
    </>
  )
}
