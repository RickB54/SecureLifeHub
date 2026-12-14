"use client"

import React, { useMemo, useState } from "react"
import { Check, Edit3, Moon, Sun, Sunrise } from "lucide-react"
import {
  PILLBOX_DAYS,
  getPillSlotAriaLabel,
  getVisibleRows,
  parseQuantityForDrawing,
  toggleDoorKey,
  type DayOfWeek,
  type PillBoxDisplayItem,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import { PillSvg } from "./pill-svg"

export interface PillBoxOrganizerProps {
  includeAfternoon: boolean
  /** Map keyed by `${day_of_week}:${time_slot}` -> display items in that compartment */
  compartmentMap: Record<string, PillBoxDisplayItem[]>
  /** Optional local weekly "Taken" map keyed by `${day_of_week}:${time_slot}` */
  takenMap: Record<string, boolean>
  onToggleTaken: (compartmentKey: string) => void
  onEditCompartment?: (day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onClickSetDesign?: (itemId: string) => void
  todayDayIndex?: DayOfWeek
}

const ROW_META: Record<
  PillBoxTimeSlot,
  {
    label: string
    shortCode: string
    lidClosedBg: string
    lidOpenBg: string
    lidBorder: string
    lidText: string
    badgeBg: string
    trayBg: string
    icon: React.ComponentType<{ className?: string }>
  }
> = {
  night: {
    label: "Night",
    shortCode: "pm",
    lidClosedBg: "from-purple-500/95 via-purple-600/90 to-purple-700/95",
    lidOpenBg: "bg-purple-500/80",
    lidBorder: "border-purple-300/60",
    lidText: "text-white",
    badgeBg: "bg-purple-950/75 text-purple-100 border-purple-300/40",
    trayBg: "bg-slate-900/95 border-purple-400/50",
    icon: Moon,
  },
  afternoon: {
    label: "Afternoon",
    shortCode: "aft",
    lidClosedBg: "from-amber-300/95 via-yellow-400/95 to-amber-400/95",
    lidOpenBg: "bg-amber-400/85",
    lidBorder: "border-amber-200/80",
    lidText: "text-slate-950",
    badgeBg: "bg-amber-950/80 text-amber-100 border-amber-200/50",
    trayBg: "bg-slate-900/95 border-amber-400/60",
    icon: Sun,
  },
  morning: {
    label: "Morning",
    shortCode: "am",
    lidClosedBg: "from-sky-400/95 via-sky-500/90 to-blue-500/95",
    lidOpenBg: "bg-sky-500/80",
    lidBorder: "border-sky-200/70",
    lidText: "text-slate-950",
    badgeBg: "bg-sky-950/80 text-sky-100 border-sky-200/50",
    trayBg: "bg-slate-900/95 border-sky-400/60",
    icon: Sunrise,
  },
}

const MAX_PILLS_DRAWN = 6

export function PillBoxOrganizer({
  includeAfternoon,
  compartmentMap,
  takenMap,
  onToggleTaken,
  onEditCompartment,
  onClickSetDesign,
  todayDayIndex = new Date().getDay() as DayOfWeek,
}: PillBoxOrganizerProps) {
  const [openDoorKey, setOpenDoorKey] = useState<string | null>(null)
  const [activeTooltipPillKey, setActiveTooltipPillKey] = useState<string | null>(null)

  const rows = useMemo(() => getVisibleRows(includeAfternoon), [includeAfternoon])

  // Build legend of unique meds placed anywhere in the visible rows
  const legendItems = useMemo(() => {
    const map = new Map<string, PillBoxDisplayItem>()
    for (const day of PILLBOX_DAYS) {
      for (const slot of rows) {
        const items = compartmentMap[`${day.index}:${slot}`] || []
        for (const item of items) {
          if (!map.has(item.id)) {
            map.set(item.id, item)
          }
        }
      }
    }
    return Array.from(map.values())
  }, [compartmentMap, rows])

  const openDetails = useMemo(() => {
    if (!openDoorKey) return null
    const [dStr, slotStr] = openDoorKey.split(":")
    const dayIdx = Number(dStr) as DayOfWeek
    const slot = slotStr as PillBoxTimeSlot
    const items = compartmentMap[openDoorKey] || []
    return { dayIdx, slot, items }
  }, [openDoorKey, compartmentMap])

  return (
    <div className="space-y-4">
      {/* Inline CSS for smooth 3D hinged lid + prefers-reduced-motion fallback */}
      <style>{`
        .pillbox-door-stage {
          perspective: 900px;
        }
        .pillbox-lid {
          transform-origin: top center;
          transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease;
          backface-visibility: hidden;
          will-change: transform, opacity;
        }
        .pillbox-lid[data-open="true"] {
          transform: rotateX(118deg);
          opacity: 0.22;
          pointer-events: none;
        }
        @media (prefers-reduced-motion: reduce) {
          .pillbox-lid {
            transition: opacity 160ms ease;
            transform: none !important;
          }
          .pillbox-lid[data-open="true"] {
            transform: none !important;
            opacity: 0;
          }
        }
      `}</style>

      {/* Row legend header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-purple-500 border border-purple-300/60" />
            <span>Back Row: Night (PM)</span>
          </span>
          {includeAfternoon && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-amber-400 border border-amber-200/70" />
              <span>Middle Row: Afternoon</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-sky-400 border border-sky-200/70" />
            <span>Front Row: Morning (AM)</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          Tap any lid to open (one door opens at a time; tap again to close)
        </span>
      </div>

      {/* Physical Weekly Pill Organizer Case (white molded base with SUN-SAT on front rim) */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[680px] rounded-2xl bg-gradient-to-b from-slate-100 via-white to-slate-200 p-3 sm:p-4 shadow-[0_18px_45px_rgba(0,0,0,0.45)] border-2 border-white/90">
          {/* Rows: Back (Night) -> Optional Middle (Afternoon) -> Front (Morning) */}
          <div className="space-y-2.5">
            {rows.map((slot) => {
              const meta = ROW_META[slot]
              const RowIcon = meta.icon
              return (
                <div key={slot} className="grid grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-1.5 sm:gap-2 items-stretch">
                  {/* Row side tag */}
                  <div className="flex flex-col items-center justify-center rounded-xl bg-slate-200/90 border border-slate-300 text-slate-700 px-1 py-2 select-none">
                    <RowIcon className="h-4 w-4 mb-0.5" />
                    <span className="text-[10px] font-black uppercase tracking-tight leading-none text-center">
                      {meta.label}
                    </span>
                  </div>

                  {/* 7 Day Compartments */}
                  {PILLBOX_DAYS.map((day) => {
                    const key = `${day.index}:${slot}`
                    const items = compartmentMap[key] || []
                    const isOpen = openDoorKey === key
                    const isToday = day.index === todayDayIndex
                    const isTaken = Boolean(takenMap[key])

                    // Flatten individual pill drawings for the compartment
                    const pillIcons: Array<{
                      renderKey: string
                      item: PillBoxDisplayItem
                      isFraction: boolean
                    }> = []
                    for (const item of items) {
                      const parsed = parseQuantityForDrawing(item.quantity)
                      for (let i = 0; i < parsed.wholeCount; i++) {
                        pillIcons.push({
                          renderKey: `${item.id}-${i}`,
                          item,
                          isFraction: parsed.hasFraction && i === parsed.wholeCount - 1,
                        })
                      }
                    }

                    const visiblePills = pillIcons.slice(0, MAX_PILLS_DRAWN)
                    const overflowCount = Math.max(0, pillIcons.length - MAX_PILLS_DRAWN)
                    const totalPillUnits = pillIcons.length
                    const ariaLabel = getPillSlotAriaLabel(day.index, slot, totalPillUnits, isOpen, isTaken)

                    return (
                      <div
                        key={key}
                        className={`pillbox-door-stage relative min-h-[104px] sm:min-h-[114px] rounded-xl transition-shadow ${
                          isToday ? "ring-2 ring-emerald-500 ring-offset-1 ring-offset-white" : ""
                        }`}
                      >
                        {/* Recessed Compartment Tray (revealed when lid flips open) */}
                        <div
                          className={`absolute inset-0 rounded-xl border-2 p-1.5 flex flex-col justify-between ${meta.trayBg} shadow-inner`}
                        >
                          {items.length === 0 ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-center px-1">
                              <span className="text-[11px] font-semibold text-slate-400">Empty</span>
                              {onEditCompartment && isOpen && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onEditCompartment(day.index, slot)
                                  }}
                                  className="mt-1 text-[10px] font-bold text-sky-300 hover:text-sky-200 underline cursor-pointer"
                                >
                                  + Add
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex-1 flex flex-wrap items-center justify-center content-center gap-1 p-0.5">
                              {visiblePills.map((p) => {
                                const tipKey = `${key}:${p.renderKey}`
                                return (
                                  <button
                                    key={p.renderKey}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setActiveTooltipPillKey((prev) => (prev === tipKey ? null : tipKey))
                                    }}
                                    title={`${p.item.name}${p.item.strength ? ` (${p.item.strength})` : ""} • Qty: ${p.item.quantity}${p.item.imprint ? ` • ${p.item.imprint}` : ""}`}
                                    className="relative group/pill rounded-full p-0.5 hover:scale-110 transition-transform focus:outline-none focus:ring-1 focus:ring-white cursor-pointer"
                                    aria-label={`${p.item.name} ${p.item.strength}, quantity ${p.item.quantity}`}
                                  >
                                    <PillSvg
                                      shape={p.item.shape}
                                      primaryColor={p.item.primaryColor}
                                      secondaryColor={p.item.secondaryColor}
                                      imprint={p.item.imprint}
                                      size={visiblePills.length > 4 ? 20 : 24}
                                    />
                                    {p.isFraction && (
                                      <span className="absolute -bottom-1 -right-1 px-1 rounded bg-slate-950/90 border border-white/25 text-[8px] font-black text-amber-300 leading-tight">
                                        {p.item.quantity}
                                      </span>
                                    )}
                                  </button>
                                )
                              })}
                              {overflowCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-black text-white">
                                  +{overflowCount}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Bottom bar inside open compartment */}
                          {isOpen && (
                            <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setOpenDoorKey(null)
                                  setActiveTooltipPillKey(null)
                                }}
                                className="text-[10px] font-bold text-slate-300 hover:text-white px-1 py-0.5 rounded hover:bg-white/10 cursor-pointer"
                              >
                                Close
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onToggleTaken(key)
                                }}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold border transition-colors cursor-pointer ${
                                  isTaken
                                    ? "bg-emerald-500/25 border-emerald-400/60 text-emerald-200"
                                    : "bg-white/5 border-white/15 text-slate-300 hover:bg-white/10"
                                }`}
                                title="Optional weekly check-off (stored locally per week; separate from adherence logs)"
                              >
                                <Check className="h-2.5 w-2.5" />
                                <span>{isTaken ? "Taken" : "Mark"}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Hinged Translucent Lid */}
                        <button
                          type="button"
                          data-open={isOpen ? "true" : "false"}
                          aria-label={ariaLabel}
                          aria-expanded={isOpen}
                          onClick={() => {
                            setActiveTooltipPillKey(null)
                            setOpenDoorKey((prev) => toggleDoorKey(prev, key))
                          }}
                          className={`pillbox-lid absolute inset-0 w-full h-full rounded-xl bg-gradient-to-b ${meta.lidClosedBg} border-2 ${meta.lidBorder} shadow-[inset_0_2px_4px_rgba(255,255,255,0.45),0_3px_8px_rgba(15,23,42,0.22)] flex flex-col items-center justify-between p-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500`}
                        >
                          {/* Top hinge ridge */}
                          <div className="w-8 h-1 rounded-full bg-white/50" />

                          {/* Day + AM/PM label printed on lid (like reference image) */}
                          <div className="text-center leading-tight">
                            <div className={`text-sm font-black tracking-wide ${meta.lidText}`}>
                              {day.short}
                            </div>
                            <div className={`text-[11px] font-bold uppercase opacity-90 ${meta.lidText}`}>
                              {meta.shortCode}
                            </div>
                          </div>

                          {/* Bottom pill-count badge + taken check */}
                          <div className="flex items-center justify-center gap-1 w-full">
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border leading-none ${meta.badgeBg}`}
                            >
                              {totalPillUnits === 0 ? "Empty" : `${totalPillUnits} ${totalPillUnits === 1 ? "pill" : "pills"}`}
                            </span>
                            {isTaken && (
                              <span
                                className="h-4 w-4 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center border border-white/70"
                                title="Checked off for this week"
                              >
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>

          {/* White Molded Front Base with Bold Day Labels (SUN - SAT) matching reference image */}
          <div className="mt-3 pt-2.5 border-t-2 border-slate-300/90 grid grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-1.5 sm:gap-2 items-center">
            <div className="text-[9px] font-black uppercase tracking-widest text-slate-500 text-center">
              WEEK
            </div>
            {PILLBOX_DAYS.map((day) => {
              const isToday = day.index === todayDayIndex
              return (
                <div
                  key={`base-${day.index}`}
                  className={`text-center py-1 rounded-lg font-black tracking-wider text-xs sm:text-sm ${
                    isToday
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-900"
                  }`}
                >
                  {day.short}
                  {isToday && <span className="ml-1 text-[9px] font-bold uppercase opacity-90">Today</span>}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Expanded Open Compartment Detail Drawer (shows exact pills, tooltips/details, edit & weekly Taken checkbox) */}
      {openDetails && (
        <div className="rounded-xl bg-[#191d2b] border border-white/15 p-3.5 sm:p-4 space-y-3 animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white">
                {PILLBOX_DAYS[openDetails.dayIdx]?.full} — {ROW_META[openDetails.slot].label}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                {openDetails.items.length} {openDetails.items.length === 1 ? "medication" : "medications"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 bg-white/5 border border-white/10 px-2.5 py-1 rounded-lg cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(takenMap[openDoorKey!])}
                  onChange={() => onToggleTaken(openDoorKey!)}
                  className="h-3.5 w-3.5 rounded border-gray-500 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                />
                <span>Taken this week (local)</span>
              </label>
              {onEditCompartment && (
                <button
                  type="button"
                  onClick={() => onEditCompartment(openDetails.dayIdx, openDetails.slot)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200 text-xs font-semibold cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit this slot</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenDoorKey(null)}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 cursor-pointer"
              >
                Close lid
              </button>
            </div>
          </div>

          {openDetails.items.length === 0 ? (
            <p className="text-xs text-slate-400">
              This compartment is empty. Use Pill Setup or &ldquo;Edit this slot&rdquo; to place medications here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {openDetails.items.map((item) => {
                const isSelectedTip = activeTooltipPillKey?.startsWith(`${openDoorKey}:${item.id}-`)
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors ${
                      isSelectedTip
                        ? "bg-purple-500/15 border-purple-400/60"
                        : "bg-white/[0.03] border-white/10"
                    }`}
                  >
                    <PillSvg
                      shape={item.shape}
                      primaryColor={item.primaryColor}
                      secondaryColor={item.secondaryColor}
                      imprint={item.imprint}
                      size={32}
                      showImprint
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white truncate" title={item.name}>
                          {item.name}
                        </span>
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-[11px] font-bold text-sky-200">
                          Qty {item.quantity}
                        </span>
                      </div>
                      {item.strength && (
                        <div className="text-xs text-slate-300 truncate" title={item.strength}>
                          {item.strength}
                        </div>
                      )}
                      {item.imprint && (
                        <div className="text-[11px] text-purple-300 truncate" title={item.imprint}>
                          Imprint/notes: {item.imprint}
                        </div>
                      )}
                      {item.notes && (
                        <div className="text-[11px] text-slate-400 line-clamp-2" title={item.notes}>
                          {item.notes}
                        </div>
                      )}
                      {item.needsDesignHint && onClickSetDesign && (
                        <button
                          type="button"
                          onClick={() => onClickSetDesign(item.id)}
                          className="mt-1 text-[10px] font-semibold text-amber-300 hover:text-amber-200 underline cursor-pointer"
                        >
                          set shape/color
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Legend of medications in the pill box */}
      <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
          Pill Legend ({legendItems.length})
        </div>
        {legendItems.length === 0 ? (
          <p className="text-xs text-slate-400">
            No pills placed yet. Open Pill Setup to assign medications to morning, afternoon, or night compartments.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {legendItems.map((item) => (
              <div
                key={`legend-${item.id}`}
                title={`${item.name}${item.strength ? ` (${item.strength})` : ""}${item.imprint ? ` — ${item.imprint}` : ""}`}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#1c2030] border border-white/10 max-w-[240px]"
              >
                <PillSvg
                  shape={item.shape}
                  primaryColor={item.primaryColor}
                  secondaryColor={item.secondaryColor}
                  imprint={item.imprint}
                  size={22}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                    {item.strength && <span className="truncate">{item.strength}</span>}
                    {item.needsDesignHint && onClickSetDesign && (
                      <button
                        type="button"
                        onClick={() => onClickSetDesign(item.id)}
                        className="text-amber-300 hover:text-amber-200 underline shrink-0 cursor-pointer"
                      >
                        set shape/color
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
