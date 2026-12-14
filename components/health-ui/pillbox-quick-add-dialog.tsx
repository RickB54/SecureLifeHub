"use client"

import React, { useEffect, useState } from "react"
import { Check, Loader2, Pill, X } from "lucide-react"
import { toast } from "sonner"
import {
  PILLBOX_DAYS,
  QUANTITY_PRESETS,
  getPillVisualFromMed,
  getVisibleRows,
  type DayOfWeek,
  type PillBoxRowOrder,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import {
  addMedicationSlotsToPillBox,
  fetchMyPillBox,
  recordRecentlyUsedPillBoxMed,
} from "@/lib/pillbox-api"
import { PillSvg } from "./pill-svg"

export interface PillBoxQuickAddDialogProps {
  med: any | null
  userId?: string | null
  onClose: () => void
  onAdded?: () => void
}

const SLOT_LABELS: Record<PillBoxTimeSlot, string> = {
  morning: "Morning (Blue)",
  afternoon: "Afternoon (Yellow)",
  night: "Night (Purple)",
}

export function PillBoxQuickAddDialog({
  med,
  userId,
  onClose,
  onAdded,
}: PillBoxQuickAddDialogProps) {
  const [selectedDays, setSelectedDays] = useState<DayOfWeek[]>([0, 1, 2, 3, 4, 5, 6])
  const [selectedSlots, setSelectedSlots] = useState<PillBoxTimeSlot[]>(["morning"])
  const [quantity, setQuantity] = useState("1")
  const [includeAfternoon, setIncludeAfternoon] = useState(false)
  const [rowOrder, setRowOrder] = useState<PillBoxRowOrder>("morning_first")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!med) return
    const qtyNum = Number(med.item_metadata?.pillsPerDose)
    setQuantity(Number.isFinite(qtyNum) && qtyNum > 0 ? String(qtyNum) : "1")
    const freq = String(med.item_metadata?.frequency || "").toLowerCase()
    if (freq.includes("evening") || freq.includes("bedtime") || freq.includes("night")) {
      setSelectedSlots(["night"])
    } else if (freq.includes("twice") || freq.includes("2x")) {
      setSelectedSlots(["morning", "night"])
    } else {
      setSelectedSlots(["morning"])
    }
    setSelectedDays([0, 1, 2, 3, 4, 5, 6])
    if (userId) {
      void fetchMyPillBox(userId, false).then((res) => {
        setIncludeAfternoon(res.includeAfternoon)
        setRowOrder(res.rowOrder)
      })
    }
  }, [med, userId])

  useEffect(() => {
    if (!med) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [med, onClose])

  if (!med) return null

  const visual = getPillVisualFromMed(med)
  const availableSlots = getVisibleRows(includeAfternoon, rowOrder)

  const toggleDay = (d: DayOfWeek) => {
    setSelectedDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    )
  }

  const toggleSlot = (s: PillBoxTimeSlot) => {
    setSelectedSlots((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))
  }

  const handleSave = async () => {
    if (!userId) {
      toast.error("Please sign in to update your Pill Box.")
      return
    }
    if (selectedDays.length === 0 || selectedSlots.length === 0) {
      toast.error("Select at least one day and one time slot.")
      return
    }
    setSaving(true)
    const res = await addMedicationSlotsToPillBox(
      userId,
      String(med.id),
      selectedDays,
      selectedSlots,
      quantity
    )
    setSaving(false)
    if (!res.ok) {
      toast.error(res.error || "Could not add to Pill Box")
      return
    }
    recordRecentlyUsedPillBoxMed(userId, String(med.id))
    toast.success(`Added ${med.title} to ${res.addedCount} Pill Box slot${res.addedCount === 1 ? "" : "s"}.`)
    onAdded?.()
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Add ${med.title} to Pill Box`}
    >
      <div className="w-full max-w-md bg-[#161a26] border border-white/15 rounded-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <PillSvg
              shape={visual.shape}
              primaryColor={visual.primaryColor}
              secondaryColor={visual.secondaryColor}
              size={30}
            />
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white truncate">Add to Pill Box</h3>
              <p className="text-xs text-slate-300 truncate">
                {med.title} {med.item_metadata?.dosage ? `(${med.item_metadata.dosage})` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add to Pill Box dialog"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Days */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Days
            </label>
            <div className="flex items-center gap-1.5 text-[10px]">
              <button
                type="button"
                onClick={() => setSelectedDays([0, 1, 2, 3, 4, 5, 6])}
                className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                Every day
              </button>
              <button
                type="button"
                onClick={() => setSelectedDays([1, 2, 3, 4, 5])}
                className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                Weekdays
              </button>
              <button
                type="button"
                onClick={() => setSelectedDays([0, 6])}
                className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                Weekends
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {PILLBOX_DAYS.map((d) => {
              const on = selectedDays.includes(d.index)
              return (
                <button
                  key={d.index}
                  type="button"
                  onClick={() => toggleDay(d.index)}
                  className={`py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    on
                      ? "bg-emerald-600 border-emerald-400 text-white"
                      : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  {d.short}
                </button>
              )
            })}
          </div>
        </div>

        {/* Time Slots */}
        <div className="space-y-2">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
            Time Slots
          </label>
          <div className="flex flex-wrap gap-2">
            {availableSlots.map((slot) => {
              const on = selectedSlots.includes(slot)
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => toggleSlot(slot)}
                  className={`flex-1 min-w-[110px] py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    on
                      ? slot === "morning"
                        ? "bg-sky-600 border-sky-300 text-white"
                        : slot === "afternoon"
                          ? "bg-amber-500 border-amber-200 text-slate-950"
                          : "bg-purple-600 border-purple-300 text-white"
                      : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {SLOT_LABELS[slot]}
                </button>
              )
            })}
          </div>
        </div>

        {/* Quantity */}
        <div className="flex items-center justify-between gap-3">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Quantity per slot
          </label>
          <select
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-xs font-bold text-white"
          >
            {QUANTITY_PRESETS.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            <span>{saving ? "Saving..." : "Add to Pill Box"}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
