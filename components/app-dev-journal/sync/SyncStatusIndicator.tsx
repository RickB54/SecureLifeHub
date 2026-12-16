// @ts-nocheck
"use client"

import React, { useEffect, useState } from "react"
import { journalSync, type JournalSyncSnapshot, type SyncState } from "./journalSync"
import { AlertCircle, RefreshCw, Upload } from "lucide-react"
import { toast } from "sonner"

export default function SyncStatusIndicator() {
  const [syncState, setSyncState] = useState<SyncState>("synced")
  const [statusMessage, setStatusMessage] = useState("Synced")
  const [unsyncedCount, setUnsyncedCount] = useState(0)
  const [lastError, setLastError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    const unsubscribe = journalSync.subscribe(
      (state, message, snap?: JournalSyncSnapshot) => {
        setSyncState(state)
        setStatusMessage(message)
        if (snap) {
          setUnsyncedCount(snap.unsyncedCount)
          setLastError(snap.lastError)
        }
      }
    )
    return () => unsubscribe()
  }, [])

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

  const getDotClass = () => {
    switch (syncState) {
      case "syncing":
        return "bg-blue-400 animate-pulse ring-2 ring-blue-400/40"
      case "offline":
        return "bg-amber-400 ring-2 ring-amber-400/40"
      case "error":
        return "bg-red-400 ring-2 ring-red-400/40"
      case "synced":
      default:
        return "bg-emerald-400 ring-2 ring-emerald-400/40"
    }
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {unsyncedCount > 0 && (
        <span
          title="Local Dev Journal changes have not reached Supabase yet"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-bold"
        >
          Unsynced ({unsyncedCount})
        </span>
      )}

      {syncState === "error" && (
        <button
          type="button"
          onClick={handleRefresh}
          title={lastError || statusMessage}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-600/30 hover:bg-rose-600/45 border border-rose-400/50 text-rose-100 text-[11px] font-bold cursor-pointer"
        >
          <AlertCircle className="h-3 w-3 shrink-0" />
          <span className="max-w-[140px] truncate">{lastError || "Save failed"}</span>
          <span className="underline ml-0.5">Retry</span>
        </button>
      )}

      <button
        type="button"
        onClick={handleRefresh}
        title={`${statusMessage} — Click to refresh from Supabase`}
        aria-label="Refresh Dev Journal from Supabase"
        className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors select-none cursor-pointer"
      >
        {syncState === "syncing" ? (
          <RefreshCw className="h-3 w-3 text-blue-400 animate-spin" />
        ) : (
          <span className={`h-2 w-2 rounded-full ${getDotClass()}`} />
        )}
        <span className="hidden sm:inline text-[11px] font-semibold text-gray-300">
          {syncState === "syncing"
            ? "Syncing…"
            : syncState === "offline"
              ? "Offline"
              : syncState === "error"
                ? "Error"
                : "Refresh"}
        </span>
      </button>

      <button
        type="button"
        disabled={uploading || syncState === "syncing"}
        onClick={() => void handleUploadBrowserData()}
        title="Upload this browser's saved Dev Journal data to Supabase (merges by id & updated_at, skips duplicates)"
        className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-sky-200 hover:text-white bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-45 border border-sky-400/35 transition-colors cursor-pointer"
      >
        <Upload className="h-3 w-3" />
        <span>{uploading ? "Uploading…" : "Upload this browser's saved data"}</span>
      </button>
    </div>
  )
}
