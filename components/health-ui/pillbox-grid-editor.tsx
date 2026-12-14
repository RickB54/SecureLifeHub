"use client"

import React, { useMemo } from "react"
import {
  PILLBOX_DAYS,
  getPillVisualFromMed,
  getVisibleRows,
  isMedActiveForPillBox,
  isMedAsNeededForPillBox,
  type DayOfWeek,
  type PillBoxRowOrder,
  type PillBoxSlot,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import { PillSvg } from "./pill-svg"

export interface PillBoxGridEditorProps {
  meds: any[]
  draftSlots: PillBoxSlot[]
  includeAfternoon: boolean
  rowOrder: PillBoxRowOrder
  onToggleCell: (med: any, day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onSetRowDays: (med: any, days: DayOfWeek[], slots: PillBoxTimeSlot[]) => void
  onClearRow: (medId: string) => void
}

const SLOT_SHORT: Record<PillBoxTimeSlot, { code: string; bg: string; cellOn: string }> = {
  morning: {
    code: "AM",
    bg: "bg-sky-500/20 text-sky-200 border-sky-400/30",
    cellOn: "bg-sky-500/35 border-sky-400 text-white",
  },
  afternoon: {
    code: "AF",
    bg: "bg-amber-400/20 text-amber-200 border-amber-400/30",
    cellOn: "bg-amber-400/35 border-amber-300 text-amber-50",
  },
  night: {
    code: "PM",
    bg: "bg-purple-500/20 text-purple-200 border-purple-400/30",
    cellOn: "bg-purple-500/35 border-purple-400 text-white",
  },
}

export function PillBoxGridEditor({
  meds,
  draftSlots,
  includeAfternoon,
  rowOrder,
  onToggleCell,
  onSetRowDays,
  onClearRow,
}: PillBoxGridEditorProps) {
  const orderedSlots = useMemo(
    () => getVisibleRows(includeAfternoon, rowOrder),
    [includeAfternoon, rowOrder]
  )

  const columns = useMemo(() => {
    const cols: Array<{ day: DayOfWeek; dayShort: string; slot: PillBoxTimeSlot; key: string }> = []
    for (const d of PILLBOX_DAYS) {
      for (const s of orderedSlots) {
        cols.push({ day: d.index, dayShort: d.short, slot: s, key: `${d.index}:${s}` })
      }
    }
    return cols
  }, [orderedSlots])

  const slotLookup = useMemo(() => {
    const map = new Map<string, PillBoxSlot>()
    for (const s of draftSlots) {
      map.set(`${s.medication_id}::${s.day_of_week}:${s.time_slot}`, s)
    }
    return map
  }, [draftSlots])

  const doorTotals = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const s of draftSlots) {
      const k = `${s.day_of_week}:${s.time_slot}`
      totals[k] = (totals[k] || 0) + 1
    }
    return totals
  }, [draftSlots])

  if (meds.length === 0) {
    return (
      <div className="text-center py-10 text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
        No medications match your current filters.
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#161a26]">
      <table className="w-full border-collapse text-xs min-w-[780px]">
        <thead>
          <tr className="border-b border-white/10 bg-[#1b2030]">
            <th className="text-left p-2.5 font-bold text-slate-200 sticky left-0 z-10 bg-[#1b2030] min-w-[210px] border-r border-white/10">
              Medication
            </th>
            {PILLBOX_DAYS.map((d) => (
              <th
                key={`gh-${d.index}`}
                colSpan={orderedSlots.length}
                className="p-1.5 text-center font-black text-slate-200 border-r border-white/10"
              >
                {d.short}
              </th>
            ))}
          </tr>
          <tr className="border-b border-white/10 bg-[#181c2a]">
            <th className="text-left px-2.5 py-1 text-[10px] text-slate-400 sticky left-0 z-10 bg-[#181c2a] border-r border-white/10">
              Tap cell to toggle
            </th>
            {columns.map((c) => (
              <th
                key={`gs-${c.key}`}
                className="p-1 text-center border-r border-white/5"
              >
                <span
                  className={`inline-block px-1 py-0.5 rounded text-[9px] font-black border ${SLOT_SHORT[c.slot].bg}`}
                >
                  {SLOT_SHORT[c.slot].code}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {meds.map((med) => {
            const medId = String(med.id)
            const visual = getPillVisualFromMed(med)
            const active = isMedActiveForPillBox(med)
            const asNeeded = isMedAsNeededForPillBox(med)
            const firstSlot = orderedSlots[0] || "morning"

            return (
              <tr
                key={`gr-${medId}`}
                className={`border-b border-white/5 hover:bg-white/[0.02] ${
                  active ? "" : "opacity-60"
                }`}
              >
                <td className="p-2 sticky left-0 z-10 bg-[#161a26] border-r border-white/10 align-top">
                  <div className="flex items-start gap-2">
                    <PillSvg
                      shape={visual.shape}
                      primaryColor={visual.primaryColor}
                      secondaryColor={visual.secondaryColor}
                      size={22}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white truncate max-w-[165px]" title={med.title}>
                        {med.title}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {med.item_metadata?.dosage || "No strength"}
                        {asNeeded ? " • As needed" : ""}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <button
                          type="button"
                          onClick={() => onSetRowDays(med, [0, 1, 2, 3, 4, 5, 6], [firstSlot])}
                          title={`Set ${SLOT_SHORT[firstSlot].code} every day`}
                          className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[9px] font-semibold text-slate-300 cursor-pointer"
                        >
                          Every day
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetRowDays(med, [1, 2, 3, 4, 5], [firstSlot])}
                          title={`Set ${SLOT_SHORT[firstSlot].code} weekdays (Mon-Fri)`}
                          className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[9px] font-semibold text-slate-300 cursor-pointer"
                        >
                          Weekdays
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetRowDays(med, [0, 6], [firstSlot])}
                          title={`Set ${SLOT_SHORT[firstSlot].code} weekends (Sat-Sun)`}
                          className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[9px] font-semibold text-slate-300 cursor-pointer"
                        >
                          Weekends
                        </button>
                        <button
                          type="button"
                          onClick={() => onClearRow(medId)}
                          title="Clear all slots for this medication"
                          className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-[9px] font-semibold text-rose-200 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  </div>
                </td>
                {columns.map((c) => {
                  const found = slotLookup.get(`${medId}::${c.key}`)
                  return (
                    <td key={`${medId}-${c.key}`} className="p-1 text-center border-r border-white/5">
                      <button
                        type="button"
                        aria-label={`${med.title} ${c.dayShort} ${c.slot} ${found ? `assigned quantity ${found.quantity}` : "empty"}`}
                        aria-pressed={Boolean(found)}
                        onClick={() => onToggleCell(med, c.day, c.slot)}
                        className={`h-8 w-8 rounded-lg border text-[10px] font-black transition-colors cursor-pointer ${
                          found
                            ? SLOT_SHORT[c.slot].cellOn
                            : "bg-white/[0.02] border-white/10 text-slate-600 hover:border-white/30 hover:text-slate-300"
                        }`}
                      >
                        {found ? found.quantity : "·"}
                      </button>
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="bg-[#1b2030] border-t border-white/10">
            <td className="p-2 font-bold text-slate-300 sticky left-0 z-10 bg-[#1b2030] border-r border-white/10">
              Door Totals
            </td>
            {columns.map((c) => {
              const count = doorTotals[c.key] || 0
              return (
                <td
                  key={`gt-${c.key}`}
                  className="p-1.5 text-center text-[10px] font-black text-slate-300 border-r border-white/5"
                >
                  {count > 0 ? count : "—"}
                </td>
              )
            })}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
