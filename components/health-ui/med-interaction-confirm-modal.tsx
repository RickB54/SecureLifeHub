"use client"

import React, { useState, useEffect } from "react"
import { AlertTriangle, Check, X, StickyNote } from "lucide-react"
import {
  formatPossibleInteractionText,
  type TakeConfirmationConflict,
} from "@/lib/med-interactions"
import { toLocalDateKeyStr } from "@/lib/med-day-notes"
import { HealthTooltip } from "./health-tooltip"

interface MedInteractionConfirmModalProps {
  conflict: TakeConfirmationConflict | null
  targetMedTitle: string
  onTakeAnyway: (reviewedInfo?: { pairKey: string; reviewedAt: string; note: string } | null) => void
  onSkipAndAddNote: (reviewedInfo?: { pairKey: string; reviewedAt: string; note: string } | null) => void
  onCancel: () => void
}

export function MedInteractionConfirmModal({
  conflict,
  targetMedTitle,
  onTakeAnyway,
  onSkipAndAddNote,
  onCancel,
}: MedInteractionConfirmModalProps) {
  const [reviewedChecked, setReviewedChecked] = useState(false)
  const [reviewedDate, setReviewedDate] = useState(() => toLocalDateKeyStr(new Date()))
  const [reviewedNote, setReviewedNote] = useState("")

  useEffect(() => {
    setReviewedChecked(false)
    setReviewedDate(toLocalDateKeyStr(new Date()))
    setReviewedNote("")
  }, [conflict?.pairKey, targetMedTitle])

  if (!conflict) return null

  const reviewedPayload = reviewedChecked
    ? { pairKey: conflict.pairKey, reviewedAt: reviewedDate || toLocalDateKeyStr(new Date()), note: reviewedNote.trim() }
    : null

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-label="Confirm before taking medication"
    >
      <div
        className="w-full max-w-md bg-[#1a1a20] border-2 border-amber-500/60 rounded-2xl p-4 sm:p-5 shadow-2xl text-white space-y-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-300">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold">Review Before Taking {targetMedTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/35 space-y-1.5 text-xs">
          <p className="font-semibold text-white">
            {conflict.partnerMed.title}{" "}
            {conflict.relation === "taken"
              ? `was taken at ${conflict.atTimeLabel}.`
              : `is scheduled at ${conflict.atTimeLabel}.`}{" "}
            {formatPossibleInteractionText(conflict.flag)}
          </p>
          <p className="text-[11px] text-amber-100/90 leading-relaxed bg-black/30 p-2 rounded-lg border border-white/5">
            &ldquo;{conflict.flag.excerpt}&rdquo;
          </p>
          <p className="text-[10px] text-gray-400">
            Source: {conflict.flag.source} ({conflict.flag.sourceDrug})
          </p>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2 text-xs">
          <HealthTooltip content="Silences this pre-take confirmation for this medication pair while keeping a reviewed badge on your list">
            <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-gray-200">
              <input
                type="checkbox"
                checked={reviewedChecked}
                onChange={(e) => setReviewedChecked(e.target.checked)}
                className="rounded border-gray-600 text-purple-600 focus:ring-0"
              />
              <span>I reviewed this with my pharmacist</span>
            </label>
          </HealthTooltip>

          {reviewedChecked && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <input
                type="date"
                aria-label="Date reviewed with pharmacist"
                value={reviewedDate}
                onChange={(e) => setReviewedDate(e.target.value)}
                className="h-8 px-2 rounded-lg bg-[#242429] border border-white/15 text-xs text-white"
                style={{ colorScheme: "dark" }}
              />
              <input
                type="text"
                placeholder="Pharmacist guidance / note (optional)"
                value={reviewedNote}
                onChange={(e) => setReviewedNote(e.target.value)}
                className="sm:col-span-2 h-8 px-2.5 rounded-lg bg-[#242429] border border-white/15 text-xs text-white"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSkipAndAddNote(reviewedPayload)}
            className="h-9 px-3 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span>Skip and add a note</span>
          </button>
          <button
            type="button"
            onClick={() => onTakeAnyway(reviewedPayload)}
            className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Take anyway</span>
          </button>
        </div>
      </div>
    </div>
  )
}
