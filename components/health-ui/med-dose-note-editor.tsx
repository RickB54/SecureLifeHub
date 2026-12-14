"use client"

import React, { useState, useEffect } from "react"
import { StickyNote, X, Check } from "lucide-react"
import { SmartSelect } from "./smart-select"
import { HealthTooltip } from "./health-tooltip"

export interface PendingDoseNoteContext {
  medId: string
  medTitle: string
  logType: "taken" | "skipped"
  index: number
  timestamp: string
  previousReasons?: string[]
  initialReason?: string
  initialNote?: string
}

interface MedDoseNotePromptBarProps {
  pending: PendingDoseNoteContext
  previousReasons?: string[]
  onSave: (reason: string, note: string) => Promise<void> | void
  onDismiss: () => void
  compact?: boolean
}

/**
 * Non-blocking inline bar shown right after any Take or Skip action (never blocks logging).
 */
export function MedDoseNotePromptBar({
  pending,
  previousReasons = [],
  onSave,
  onDismiss,
  compact = false,
}: MedDoseNotePromptBarProps) {
  const [reason, setReason] = useState(pending.initialReason || "")
  const [note, setNote] = useState(pending.initialNote || "")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setReason(pending.initialReason || "")
    setNote(pending.initialNote || "")
  }, [pending.medId, pending.logType, pending.index, pending.timestamp, pending.initialReason, pending.initialNote])

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(reason.trim(), note.trim())
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className={`rounded-xl bg-amber-950/35 border border-amber-500/40 ${compact ? "p-2.5" : "p-3"} space-y-2 text-xs text-white`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <StickyNote className="h-3.5 w-3.5 text-amber-300 shrink-0" />
          <span className="font-semibold text-amber-200 truncate">
            {pending.logType === "taken" ? "Taken" : "Skipped"} {pending.medTitle} — Add a reason or note (optional)
          </span>
        </div>
        <HealthTooltip content="Dismiss without adding a note (the logged dose stays saved)">
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss note prompt"
            className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </HealthTooltip>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <SmartSelect
          fieldKey="med_dose_reason"
          value={reason}
          onChange={setReason}
          previousValues={previousReasons}
          placeholder="Reason (optional or + Custom...)"
          compact
          allowClear
          tooltip="Choose a reason or type a custom reason"
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Free-text note (optional)..."
          aria-label="Dose note"
          className="h-9 px-3 bg-[#1e1e1e] border border-white/15 rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-400"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onDismiss}
          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-gray-300 cursor-pointer"
        >
          Skip note
        </button>
        <HealthTooltip content="Save reason & note onto this logged dose">
          <button
            type="button"
            disabled={saving || (!reason.trim() && !note.trim())}
            onClick={handleSave}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="h-3 w-3" />
            <span>{saving ? "Saving..." : "Save note"}</span>
          </button>
        </HealthTooltip>
      </div>
    </div>
  )
}
