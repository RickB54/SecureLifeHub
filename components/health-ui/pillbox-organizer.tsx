"use client"

import React, { useMemo, useState } from "react"
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Copy,
  Edit3,
  Minus,
  Moon,
  Plus,
  Search,
  Sun,
  Sunrise,
  Trash2,
} from "lucide-react"
import {
  PILLBOX_DAYS,
  QUANTITY_PRESETS,
  getPillSlotAriaLabel,
  getVisibleRows,
  parseQuantityForDrawing,
  stepQuantity,
  toggleDoorKey,
  type DayOfWeek,
  type PillBoxDisplayItem,
  type PillBoxRowOrder,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import { PillSvg } from "./pill-svg"

export interface AddableMedOption {
  id: string
  name: string
  strength: string
  frequency: string
  shape: string
  primaryColor: string
  secondaryColor?: string | null
  imprint?: string | null
  statusChip?: string
  defaultQuantity: string
}

export interface PillBoxOrganizerProps {
  includeAfternoon: boolean
  rowOrder?: PillBoxRowOrder
  editMode?: boolean
  compartmentMap: Record<string, PillBoxDisplayItem[]>
  takenMap: Record<string, boolean>
  onToggleTaken: (compartmentKey: string) => void
  onEditCompartment?: (day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onClickSetDesign?: (itemId: string) => void
  todayDayIndex?: DayOfWeek
  /** Optional deep-link ?door=today to highlight and open today's first compartment */
  highlightDoorParam?: string | null
  /** Door-level label-based interaction warnings (when optional setting is ON) */
  doorWarnings?: Record<string, Array<{ message: string; excerpt?: string }>>
  /** Edit-mode callbacks */
  allAddableMeds?: AddableMedOption[]
  recentMedIds?: string[]
  selectedTrayMedId?: string | null
  copyDragMode?: boolean
  onTapPlaceSelectedMed?: (day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onDropMedOnDoor?: (payload: {
    medId: string
    toDay: DayOfWeek
    toSlot: PillBoxTimeSlot
    fromDay?: DayOfWeek
    fromSlot?: PillBoxTimeSlot
    copyMode: boolean
  }) => void
  onStepQuantity?: (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot, nextQty: string) => void
  onRemoveFromDoor?: (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onMovePill?: (
    medId: string,
    fromDay: DayOfWeek,
    fromSlot: PillBoxTimeSlot,
    toDay: DayOfWeek,
    toSlot: PillBoxTimeSlot
  ) => void
  onCopyPillToTargets?: (
    medId: string,
    quantity: string,
    targets: Array<{ day: DayOfWeek; slot: PillBoxTimeSlot }>
  ) => void
  onAddPillToDoor?: (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot, quantity: string) => void
  onClearDoor?: (day: DayOfWeek, slot: PillBoxTimeSlot) => void
}

const ROW_META: Record<
  PillBoxTimeSlot,
  {
    label: string
    shortCode: string
    lidClosedBg: string
    lidBorder: string
    lidText: string
    badgeBg: string
    trayBg: string
    dotBg: string
    icon: React.ComponentType<{ className?: string }>
  }
> = {
  morning: {
    label: "Morning",
    shortCode: "am",
    lidClosedBg: "from-sky-400/95 via-sky-500/90 to-blue-500/95",
    lidBorder: "border-sky-200/70",
    lidText: "text-slate-950",
    badgeBg: "bg-sky-950/80 text-sky-100 border-sky-200/50",
    trayBg: "bg-slate-900/95 border-sky-400/60",
    dotBg: "bg-sky-400 border-sky-200/70",
    icon: Sunrise,
  },
  afternoon: {
    label: "Afternoon",
    shortCode: "aft",
    lidClosedBg: "from-amber-300/95 via-yellow-400/95 to-amber-400/95",
    lidBorder: "border-amber-200/80",
    lidText: "text-slate-950",
    badgeBg: "bg-amber-950/80 text-amber-100 border-amber-200/50",
    trayBg: "bg-slate-900/95 border-amber-400/60",
    dotBg: "bg-amber-400 border-amber-200/70",
    icon: Sun,
  },
  night: {
    label: "Night",
    shortCode: "pm",
    lidClosedBg: "from-purple-500/95 via-purple-600/90 to-purple-700/95",
    lidBorder: "border-purple-300/60",
    lidText: "text-white",
    badgeBg: "bg-purple-950/75 text-purple-100 border-purple-300/40",
    trayBg: "bg-slate-900/95 border-purple-400/50",
    dotBg: "bg-purple-500 border-purple-300/60",
    icon: Moon,
  },
}

const MAX_PILLS_DRAWN = 6

export function PillBoxOrganizer({
  includeAfternoon,
  rowOrder = "morning_first",
  editMode = false,
  compartmentMap,
  takenMap,
  onToggleTaken,
  onEditCompartment,
  onClickSetDesign,
  todayDayIndex = new Date().getDay() as DayOfWeek,
  highlightDoorParam = null,
  doorWarnings = {},
  allAddableMeds = [],
  recentMedIds = [],
  selectedTrayMedId = null,
  copyDragMode = false,
  onTapPlaceSelectedMed,
  onDropMedOnDoor,
  onStepQuantity,
  onRemoveFromDoor,
  onMovePill,
  onCopyPillToTargets,
  onAddPillToDoor,
  onClearDoor,
}: PillBoxOrganizerProps) {
  const [openDoorKey, setOpenDoorKey] = useState<string | null>(() => {
    if (highlightDoorParam === "today") {
      const firstRow = getVisibleRows(includeAfternoon, rowOrder)[0] || "morning"
      return `${todayDayIndex}:${firstRow}`
    }
    return null
  })
  const [activeTooltipPillKey, setActiveTooltipPillKey] = useState<string | null>(null)
  const [dragOverKey, setDragOverKey] = useState<string | null>(null)

  // Open-door inline panels: Move, Copy, +Add pill
  const [moveTargetItemId, setMoveTargetItemId] = useState<string | null>(null)
  const [moveDestDay, setMoveDestDay] = useState<DayOfWeek>(0)
  const [moveDestSlot, setMoveDestSlot] = useState<PillBoxTimeSlot>("morning")

  const [copyTargetItem, setCopyTargetItem] = useState<{ id: string; quantity: string } | null>(null)
  const [copySelectedTargets, setCopySelectedTargets] = useState<string[]>([])

  const [addPickerOpen, setAddPickerOpen] = useState(false)
  const [addSearch, setAddSearch] = useState("")

  const rows = useMemo(
    () => getVisibleRows(includeAfternoon, rowOrder),
    [includeAfternoon, rowOrder]
  )

  // Legend items ordered cleanly with row badges in active rowOrder
  const legendItems = useMemo(() => {
    const map = new Map<string, { item: PillBoxDisplayItem; slotsUsed: Set<PillBoxTimeSlot> }>()
    for (const slot of rows) {
      for (const day of PILLBOX_DAYS) {
        const items = compartmentMap[`${day.index}:${slot}`] || []
        for (const item of items) {
          const existing = map.get(item.id)
          if (!existing) {
            map.set(item.id, { item, slotsUsed: new Set([slot]) })
          } else {
            existing.slotsUsed.add(slot)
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
    const warnings = doorWarnings[openDoorKey] || []
    return { dayIdx, slot, items, warnings }
  }, [openDoorKey, compartmentMap, doorWarnings])

  const sortedAddableMeds = useMemo(() => {
    const q = addSearch.trim().toLowerCase()
    const recentRank = new Map<string, number>()
    recentMedIds.forEach((id, idx) => recentRank.set(id, idx))
    return [...allAddableMeds]
      .filter((m) => {
        if (!q) return true
        return (
          m.name.toLowerCase().includes(q) ||
          m.strength.toLowerCase().includes(q) ||
          m.frequency.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const ra = recentRank.has(a.id) ? recentRank.get(a.id)! : 9999
        const rb = recentRank.has(b.id) ? recentRank.get(b.id)! : 9999
        if (ra !== rb) return ra - rb
        return a.name.localeCompare(b.name)
      })
  }, [allAddableMeds, recentMedIds, addSearch])

  const handleDoorClick = (day: DayOfWeek, slot: PillBoxTimeSlot, key: string) => {
    if (editMode && selectedTrayMedId && onTapPlaceSelectedMed) {
      onTapPlaceSelectedMed(day, slot)
      return
    }
    setActiveTooltipPillKey(null)
    setMoveTargetItemId(null)
    setCopyTargetItem(null)
    setAddPickerOpen(false)
    setOpenDoorKey((prev) => toggleDoorKey(prev, key))
  }

  return (
    <div className="space-y-4">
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

      {/* Row legend header in active rowOrder */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          {rows.map((slot, idx) => {
            const meta = ROW_META[slot]
            const posLabel =
              idx === 0 ? "Top" : idx === rows.length - 1 ? "Bottom" : "Middle"
            return (
              <span key={`row-leg-${slot}`} className="inline-flex items-center gap-1.5">
                <span className={`h-3 w-3 rounded-sm border ${meta.dotBg}`} />
                <span>
                  {posLabel}: {meta.label} ({meta.shortCode.toUpperCase()})
                </span>
              </span>
            )
          })}
        </div>
        <span className="text-[11px] text-slate-400">
          {editMode && selectedTrayMedId
            ? "Tap any door to place the selected medication"
            : editMode
              ? "Drag meds onto doors, drag pills between doors (hold Ctrl/Alt to copy), or click a door to edit"
              : "View mode: tap any lid to open or close"}
        </span>
      </div>

      {/* Physical Weekly Pill Organizer Case */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[680px] rounded-2xl bg-gradient-to-b from-slate-100 via-white to-slate-200 p-3 sm:p-4 shadow-[0_18px_45px_rgba(0,0,0,0.45)] border-2 border-white/90">
          <div className="space-y-2.5">
            {rows.map((slot) => {
              const meta = ROW_META[slot]
              const RowIcon = meta.icon
              return (
                <div
                  key={slot}
                  className="grid grid-cols-[58px_repeat(7,minmax(0,1fr))] gap-1.5 sm:gap-2 items-stretch"
                >
                  <div className="flex flex-col items-center justify-center rounded-xl bg-slate-200/90 border border-slate-300 text-slate-700 px-1 py-2 select-none">
                    <RowIcon className="h-4 w-4 mb-0.5" />
                    <span className="text-[10px] font-black uppercase tracking-tight leading-none text-center">
                      {meta.label}
                    </span>
                  </div>

                  {PILLBOX_DAYS.map((day) => {
                    const key = `${day.index}:${slot}`
                    const items = compartmentMap[key] || []
                    const isOpen = openDoorKey === key
                    const isToday = day.index === todayDayIndex
                    const isTaken = Boolean(takenMap[key])
                    const hasMismatch = items.some((it) => Boolean(it.mismatchWarning))
                    const warnings = doorWarnings[key] || []
                    const hasInteractionWarn = warnings.length > 0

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
                    const isDragTarget = dragOverKey === key

                    return (
                      <div
                        key={key}
                        onDragOver={(e) => {
                          if (!editMode || !onDropMedOnDoor) return
                          e.preventDefault()
                          e.dataTransfer.dropEffect = e.ctrlKey || e.altKey || copyDragMode ? "copy" : "move"
                          if (dragOverKey !== key) setDragOverKey(key)
                        }}
                        onDragLeave={() => {
                          if (dragOverKey === key) setDragOverKey(null)
                        }}
                        onDrop={(e) => {
                          if (!editMode || !onDropMedOnDoor) return
                          e.preventDefault()
                          setDragOverKey(null)
                          try {
                            const raw = e.dataTransfer.getData("application/json")
                            if (!raw) return
                            const parsed = JSON.parse(raw)
                            if (!parsed?.medId) return
                            onDropMedOnDoor({
                              medId: String(parsed.medId),
                              toDay: day.index,
                              toSlot: slot,
                              fromDay: parsed.fromDay !== undefined ? (Number(parsed.fromDay) as DayOfWeek) : undefined,
                              fromSlot: parsed.fromSlot as PillBoxTimeSlot | undefined,
                              copyMode: Boolean(e.ctrlKey || e.altKey || copyDragMode || parsed.fromDay === undefined),
                            })
                          } catch {
                            // Ignore malformed drag payload
                          }
                        }}
                        className={`pillbox-door-stage relative min-h-[106px] sm:min-h-[116px] rounded-xl transition-all ${
                          isDragTarget
                            ? "ring-2 ring-sky-400 scale-[1.02]"
                            : selectedTrayMedId && editMode
                              ? "ring-2 ring-dashed ring-purple-500/80"
                              : isToday
                                ? "ring-2 ring-emerald-500 ring-offset-1 ring-offset-white"
                                : ""
                        }`}
                      >
                        {/* Recessed Compartment Tray */}
                        <div
                          className={`absolute inset-0 rounded-xl border-2 p-1.5 flex flex-col justify-between ${meta.trayBg} shadow-inner`}
                        >
                          {items.length === 0 ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-center px-1">
                              <span className="text-[11px] font-semibold text-slate-400">Empty</span>
                              {editMode && isOpen && onAddPillToDoor && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setAddPickerOpen(true)
                                  }}
                                  className="mt-1 text-[10px] font-bold text-sky-300 hover:text-sky-200 underline cursor-pointer"
                                >
                                  + Add pill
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
                                    draggable={editMode && Boolean(onDropMedOnDoor)}
                                    onDragStart={(e) => {
                                      if (!editMode) return
                                      e.dataTransfer.setData(
                                        "application/json",
                                        JSON.stringify({
                                          medId: p.item.id,
                                          fromDay: day.index,
                                          fromSlot: slot,
                                        })
                                      )
                                      e.dataTransfer.effectAllowed = "copyMove"
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setActiveTooltipPillKey((prev) => (prev === tipKey ? null : tipKey))
                                    }}
                                    title={`${p.item.name}${p.item.strength ? ` (${p.item.strength})` : ""} • Qty: ${p.item.quantity}${p.item.imprint ? ` • ${p.item.imprint}` : ""}`}
                                    className={`relative group/pill rounded-full p-0.5 hover:scale-110 transition-transform focus:outline-none focus:ring-1 focus:ring-white ${
                                      editMode ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                                    }`}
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
                          onClick={() => handleDoorClick(day.index, slot, key)}
                          className={`pillbox-lid absolute inset-0 w-full h-full rounded-xl bg-gradient-to-b ${meta.lidClosedBg} border-2 ${meta.lidBorder} shadow-[inset_0_2px_4px_rgba(255,255,255,0.45),0_3px_8px_rgba(15,23,42,0.22)] flex flex-col items-center justify-between p-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500`}
                        >
                          {/* Top hinge ridge + optional warning badges */}
                          <div className="w-full flex items-center justify-between gap-1">
                            <span className="w-4" />
                            <div className="w-8 h-1 rounded-full bg-white/50" />
                            <div className="flex items-center gap-0.5">
                              {hasInteractionWarn && (
                                <span
                                  className="h-4 w-4 rounded-full bg-amber-500 text-slate-950 inline-flex items-center justify-center shadow"
                                  title={warnings.map((w) => w.message).join(" ")}
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                </span>
                              )}
                              {hasMismatch && !hasInteractionWarn && (
                                <span
                                  className="h-4 w-4 rounded-full bg-amber-950/85 text-amber-300 border border-amber-300/60 inline-flex items-center justify-center text-[9px] font-black"
                                  title="One or more medications in this door differ from their saved schedule"
                                >
                                  !
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Day + AM/PM label */}
                          <div className="text-center leading-tight">
                            <div className={`text-sm font-black tracking-wide ${meta.lidText}`}>
                              {day.short}
                            </div>
                            <div className={`text-[11px] font-bold uppercase opacity-90 ${meta.lidText}`}>
                              {meta.shortCode}
                            </div>
                          </div>

                          {/* Pill-count / Empty badge + Taken check */}
                          <div className="flex items-center justify-center gap-1 w-full">
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border leading-none ${meta.badgeBg}`}
                            >
                              {totalPillUnits === 0
                                ? "Empty"
                                : `${totalPillUnits} ${totalPillUnits === 1 ? "pill" : "pills"}`}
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

          {/* White Molded Front Base with Bold Day Labels (SUN - SAT) */}
          <div className="mt-3 pt-2.5 border-t-2 border-slate-300/90 grid grid-cols-[58px_repeat(7,minmax(0,1fr))] gap-1.5 sm:gap-2 items-center">
            <div className="text-[9px] font-black uppercase tracking-widest text-slate-500 text-center">
              WEEK
            </div>
            {PILLBOX_DAYS.map((day) => {
              const isToday = day.index === todayDayIndex
              return (
                <div
                  key={`base-${day.index}`}
                  className={`text-center py-1 rounded-lg font-black tracking-wider text-xs sm:text-sm ${
                    isToday ? "bg-emerald-600 text-white shadow-sm" : "text-slate-900"
                  }`}
                >
                  {day.short}
                  {isToday && (
                    <span className="ml-1 text-[9px] font-bold uppercase opacity-90">Today</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Expanded Open Door Panel & Editor */}
      {openDetails && (
        <div className="rounded-xl bg-[#191d2b] border border-white/15 p-3.5 sm:p-4 space-y-3 animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-white">
                {PILLBOX_DAYS[openDetails.dayIdx]?.full} — {ROW_META[openDetails.slot].label}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                {openDetails.items.length}{" "}
                {openDetails.items.length === 1 ? "medication" : "medications"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 bg-white/5 border border-white/10 px-2.5 py-1 rounded-lg cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(takenMap[openDoorKey!])}
                  onChange={() => onToggleTaken(openDoorKey!)}
                  className="h-3.5 w-3.5 rounded border-gray-500 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                />
                <span>Taken this week (local)</span>
              </label>

              {editMode && onAddPillToDoor && (
                <button
                  type="button"
                  onClick={() => setAddPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add pill</span>
                </button>
              )}

              {editMode && onClearDoor && openDetails.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => onClearDoor(openDetails.dayIdx, openDetails.slot)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear door</span>
                </button>
              )}

              {!editMode && onEditCompartment && (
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

          {/* Optional label-based interaction warnings for this compartment */}
          {openDetails.warnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/45 space-y-1.5">
              {openDetails.warnings.map((w, i) => (
                <div key={`dw-${i}`} className="flex items-start gap-2 text-xs text-amber-100">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{w.message}</div>
                    {w.excerpt && <div className="text-[11px] text-amber-200/80 mt-0.5">{w.excerpt}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Inline "+ Add pill" picker (search + recently used first) */}
          {editMode && addPickerOpen && onAddPillToDoor && (
            <div className="p-3 rounded-xl bg-black/35 border border-sky-400/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-sky-200">
                  Add pill to {PILLBOX_DAYS[openDetails.dayIdx].full} {ROW_META[openDetails.slot].label} (recently used first)
                </span>
                <button
                  type="button"
                  onClick={() => setAddPickerOpen(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Done
                </button>
              </div>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={addSearch}
                  onChange={(e) => setAddSearch(e.target.value)}
                  placeholder="Search all medications..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                {sortedAddableMeds.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">No matching medications.</p>
                ) : (
                  sortedAddableMeds.map((med) => {
                    const alreadyInDoor = openDetails.items.some((i) => i.id === med.id)
                    return (
                      <button
                        key={`add-opt-${med.id}`}
                        type="button"
                        disabled={alreadyInDoor}
                        onClick={() =>
                          onAddPillToDoor(
                            med.id,
                            openDetails.dayIdx,
                            openDetails.slot,
                            med.defaultQuantity
                          )
                        }
                        className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.04] hover:bg-sky-500/20 disabled:opacity-45 border border-white/10 text-left cursor-pointer"
                      >
                        <PillSvg
                          shape={med.shape}
                          primaryColor={med.primaryColor}
                          secondaryColor={med.secondaryColor}
                          size={22}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{med.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {med.strength || "No strength"}
                            {med.frequency ? ` • ${med.frequency}` : ""}
                            {med.statusChip ? ` • ${med.statusChip}` : ""}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-sky-300 shrink-0">
                          {alreadyInDoor ? "In door" : "+ Add"}
                        </span>
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          )}

          {openDetails.items.length === 0 ? (
            <p className="text-xs text-slate-400">
              This compartment is empty.{" "}
              {editMode
                ? 'Click "+ Add pill" above or drag a medication from the tray onto this door.'
                : 'Switch to Edit mode or Pill Setup to place medications here.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {openDetails.items.map((item) => {
                const isSelectedTip = activeTooltipPillKey?.startsWith(`${openDoorKey}:${item.id}-`)
                const isMovingThis = moveTargetItemId === item.id
                const isCopyingThis = copyTargetItem?.id === item.id

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col gap-2 p-2.5 rounded-xl border transition-colors ${
                      isSelectedTip
                        ? "bg-purple-500/15 border-purple-400/60"
                        : "bg-white/[0.03] border-white/10"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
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
                        {item.mismatchWarning && (
                          <div className="text-[10px] text-amber-300 mt-0.5">
                            Schedule mismatch: {item.mismatchWarning}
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

                    {/* Edit-mode per-pill controls: Stepper, Move, Copy, Remove */}
                    {editMode && (
                      <div className="pt-2 border-t border-white/10 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          {onStepQuantity && (
                            <div className="inline-flex items-center gap-1 bg-black/30 border border-white/10 rounded-lg p-0.5">
                              <button
                                type="button"
                                aria-label={`Decrease quantity for ${item.name}`}
                                onClick={() =>
                                  onStepQuantity(
                                    item.id,
                                    openDetails.dayIdx,
                                    openDetails.slot,
                                    stepQuantity(item.quantity, -1)
                                  )
                                }
                                className="h-6 w-6 rounded hover:bg-white/10 inline-flex items-center justify-center text-slate-200 cursor-pointer"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <select
                                aria-label={`Quantity for ${item.name}`}
                                value={item.quantity}
                                onChange={(e) =>
                                  onStepQuantity(
                                    item.id,
                                    openDetails.dayIdx,
                                    openDetails.slot,
                                    e.target.value
                                  )
                                }
                                className="bg-transparent text-xs font-bold text-white px-1 focus:outline-none"
                              >
                                {!QUANTITY_PRESETS.includes(item.quantity) && (
                                  <option value={item.quantity} className="bg-[#1e2230]">
                                    {item.quantity}
                                  </option>
                                )}
                                {QUANTITY_PRESETS.map((q) => (
                                  <option key={q} value={q} className="bg-[#1e2230]">
                                    {q}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                aria-label={`Increase quantity for ${item.name}`}
                                onClick={() =>
                                  onStepQuantity(
                                    item.id,
                                    openDetails.dayIdx,
                                    openDetails.slot,
                                    stepQuantity(item.quantity, 1)
                                  )
                                }
                                className="h-6 w-6 rounded hover:bg-white/10 inline-flex items-center justify-center text-slate-200 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          )}

                          <div className="flex items-center gap-1">
                            {onMovePill && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCopyTargetItem(null)
                                  setMoveDestDay(openDetails.dayIdx)
                                  setMoveDestSlot(openDetails.slot)
                                  setMoveTargetItemId(isMovingThis ? null : item.id)
                                }}
                                title="Move this pill to another day/slot"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-[11px] text-slate-200 cursor-pointer"
                              >
                                <ArrowRightLeft className="h-3 w-3" />
                                <span>Move</span>
                              </button>
                            )}
                            {onCopyPillToTargets && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoveTargetItemId(null)
                                  setCopySelectedTargets([])
                                  setCopyTargetItem(
                                    isCopyingThis ? null : { id: item.id, quantity: item.quantity }
                                  )
                                }}
                                title="Copy this pill to multiple days/slots"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-[11px] text-slate-200 cursor-pointer"
                              >
                                <Copy className="h-3 w-3" />
                                <span>Copy</span>
                              </button>
                            )}
                            {onRemoveFromDoor && (
                              <button
                                type="button"
                                onClick={() =>
                                  onRemoveFromDoor(item.id, openDetails.dayIdx, openDetails.slot)
                                }
                                title="Remove from this door (with Undo)"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-[11px] text-rose-200 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Move to picker */}
                        {isMovingThis && onMovePill && (
                          <div className="p-2 rounded-lg bg-black/40 border border-white/10 space-y-2 text-[11px]">
                            <div className="font-bold text-slate-200">Move to:</div>
                            <div className="flex items-center gap-1.5">
                              <select
                                value={moveDestDay}
                                onChange={(e) => setMoveDestDay(Number(e.target.value) as DayOfWeek)}
                                className="flex-1 px-2 py-1 rounded bg-[#232736] border border-white/15 text-white"
                              >
                                {PILLBOX_DAYS.map((d) => (
                                  <option key={d.index} value={d.index}>
                                    {d.full}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={moveDestSlot}
                                onChange={(e) => setMoveDestSlot(e.target.value as PillBoxTimeSlot)}
                                className="flex-1 px-2 py-1 rounded bg-[#232736] border border-white/15 text-white"
                              >
                                {rows.map((s) => (
                                  <option key={s} value={s}>
                                    {ROW_META[s].label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setMoveTargetItemId(null)}
                                className="px-2 py-1 rounded bg-white/5 text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onMovePill(
                                    item.id,
                                    openDetails.dayIdx,
                                    openDetails.slot,
                                    moveDestDay,
                                    moveDestSlot
                                  )
                                  setMoveTargetItemId(null)
                                }}
                                className="px-2.5 py-1 rounded bg-purple-600 text-white font-bold cursor-pointer"
                              >
                                Move
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Copy to multi-select picker */}
                        {isCopyingThis && onCopyPillToTargets && (
                          <div className="p-2 rounded-lg bg-black/40 border border-white/10 space-y-2 text-[11px]">
                            <div className="font-bold text-slate-200">Copy to (select days &amp; slots):</div>
                            <div className="space-y-1">
                              {rows.map((s) => (
                                <div key={`cp-${s}`} className="flex flex-wrap items-center gap-1">
                                  <span className="w-16 text-[10px] font-bold uppercase text-slate-400">
                                    {ROW_META[s].label}
                                  </span>
                                  {PILLBOX_DAYS.map((d) => {
                                    const tk = `${d.index}:${s}`
                                    const active = copySelectedTargets.includes(tk)
                                    return (
                                      <button
                                        key={tk}
                                        type="button"
                                        onClick={() =>
                                          setCopySelectedTargets((prev) =>
                                            prev.includes(tk)
                                              ? prev.filter((x) => x !== tk)
                                              : [...prev, tk]
                                          )
                                        }
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                          active
                                            ? "bg-emerald-600 border-emerald-400 text-white"
                                            : "bg-white/5 border-white/10 text-slate-400"
                                        }`}
                                      >
                                        {d.short}
                                      </button>
                                    )
                                  })}
                                </div>
                              ))}
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setCopyTargetItem(null)}
                                className="px-2 py-1 rounded bg-white/5 text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={copySelectedTargets.length === 0}
                                onClick={() => {
                                  const targets = copySelectedTargets.map((tk) => {
                                    const [dStr, sStr] = tk.split(":")
                                    return {
                                      day: Number(dStr) as DayOfWeek,
                                      slot: sStr as PillBoxTimeSlot,
                                    }
                                  })
                                  onCopyPillToTargets(item.id, item.quantity, targets)
                                  setCopyTargetItem(null)
                                  setCopySelectedTargets([])
                                }}
                                className="px-2.5 py-1 rounded bg-emerald-600 disabled:opacity-40 text-white font-bold cursor-pointer"
                              >
                                Copy ({copySelectedTargets.length})
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Legend of medications in the pill box (with Low Supply badge & row order) */}
      <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
          Pill Legend ({legendItems.length})
        </div>
        {legendItems.length === 0 ? (
          <p className="text-xs text-slate-400">
            No pills placed yet. Switch to Edit mode, Grid, or Pill Setup to place medications.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {legendItems.map(({ item, slotsUsed }) => (
              <div
                key={`legend-${item.id}`}
                title={`${item.name}${item.strength ? ` (${item.strength})` : ""}${item.imprint ? ` — ${item.imprint}` : ""}`}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#1c2030] border border-white/10 max-w-[260px]"
              >
                <PillSvg
                  shape={item.shape}
                  primaryColor={item.primaryColor}
                  secondaryColor={item.secondaryColor}
                  imprint={item.imprint}
                  size={22}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-white truncate">{item.name}</span>
                    {item.isLowStock && (
                      <span
                        className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-[9px] font-black text-rose-200 uppercase shrink-0"
                        title={
                          item.lowStockRemaining !== null && item.lowStockRemaining !== undefined
                            ? `Low supply: about ${item.lowStockRemaining} left`
                            : "Low supply"
                        }
                      >
                        Low supply
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                    {item.strength && <span className="truncate">{item.strength}</span>}
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {rows
                        .filter((s) => slotsUsed.has(s))
                        .map((s) => (
                          <span
                            key={`lg-dot-${item.id}-${s}`}
                            className={`h-2 w-2 rounded-full ${ROW_META[s].dotBg}`}
                            title={ROW_META[s].label}
                          />
                        ))}
                    </span>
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
