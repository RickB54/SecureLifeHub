"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCheck,
  Copy,
  Edit3,
  HelpCircle,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  Smartphone,
  Sun,
  Sunrise,
  Trash2,
  X,
} from "lucide-react"
import {
  PILLBOX_ANIMATION_HELP_TEXT,
  PILLBOX_DAYS,
  PILLBOX_REDUCED_MOTION_NOTICE_TEXT,
  QUANTITY_PRESETS,
  computeDoorDoseProgress,
  getPillSlotAriaLabel,
  getVisibleRows,
  isPillBoxDayActionable,
  parseQuantityForDrawing,
  stepQuantity,
  toggleDoorKey,
  type DayOfWeek,
  type PillBoxDisplayItem,
  type PillBoxMedDoseState,
  type PillBoxRowOrder,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import { PillSvg } from "./pill-svg"
import { HealthTooltip } from "./health-tooltip"

function MedVisualThumb({
  item,
  size,
}: {
  item: {
    shape?: string | null
    primaryColor?: string | null
    secondaryColor?: string | null
    labelColor?: string | null
    imprint?: string | null
    photoUrl?: string | null
    name?: string
  }
  size: number
}) {
  const [imgFailed, setImgFailed] = useState(false)
  if (item.photoUrl && !imgFailed) {
    return (
      <img
        src={item.photoUrl}
        alt={item.name || "Medication"}
        loading="lazy"
        onError={() => setImgFailed(true)}
        style={{ width: size, height: size }}
        className="rounded-md object-cover border border-white/15 bg-slate-900 shrink-0"
      />
    )
  }
  return (
    <PillSvg
      shape={item.shape || "round"}
      primaryColor={item.primaryColor}
      secondaryColor={item.secondaryColor}
      labelColor={item.labelColor}
      imprint={item.imprint}
      size={size}
    />
  )
}

export interface AddableMedOption {
  id: string
  name: string
  strength: string
  frequency: string
  shape: string
  primaryColor: string
  secondaryColor?: string | null
  labelColor?: string | null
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
  /** Real dose logging mode (enabled for My Pill Box; disabled for Other Person tab) */
  enableRealDoseActions?: boolean
  doseStateMap?: Record<string, Record<string, PillBoxMedDoseState>>
  busyDoseKeys?: Record<string, boolean>
  onTakeMedInSlot?: (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onSkipMedInSlot?: (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onUndoMedInSlot?: (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) => void
  onTakeAllInSlot?: (day: DayOfWeek, slot: PillBoxTimeSlot) => void
  /** Phone layout preference (ignored on desktop >= 768px) */
  phoneLayout?: "portrait" | "landscape"
  onChangePhoneLayout?: (layout: "portrait" | "landscape") => void
  /** Increment to replay a sample lid open/close animation */
  replaySignal?: number
}

const PILLBOX_RM_NOTICE_STORAGE_KEY = "slh_pillbox_rm_notice_dismissed_v1"

const ROW_META: Record<
  PillBoxTimeSlot,
  {
    label: string
    shortCode: string
    lidClosedBg: string
    lidBackBg: string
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
    lidBackBg: "from-sky-900 via-sky-950 to-slate-950 border-sky-400/60",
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
    lidBackBg: "from-amber-900 via-amber-950 to-slate-950 border-amber-400/60",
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
    lidBackBg: "from-purple-900 via-purple-950 to-slate-950 border-purple-400/60",
    lidBorder: "border-purple-300/60",
    lidText: "text-white",
    badgeBg: "bg-purple-950/75 text-purple-100 border-purple-300/40",
    trayBg: "bg-slate-900/95 border-purple-400/50",
    dotBg: "bg-purple-500 border-purple-300/60",
    icon: Moon,
  },
}

/** Maximum pill drawings rendered inside an open compartment (4 cols × 2 rows). */
export const MAX_VISIBLE_PILLS = 8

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
  enableRealDoseActions = false,
  doseStateMap = {},
  busyDoseKeys = {},
  onTakeMedInSlot,
  onSkipMedInSlot,
  onUndoMedInSlot,
  onTakeAllInSlot,
  phoneLayout = "portrait",
  onChangePhoneLayout,
  replaySignal = 0,
}: PillBoxOrganizerProps) {
  const [openDoorKey, setOpenDoorKey] = useState<string | null>(() => {
    if (highlightDoorParam === "today") {
      const firstRow = getVisibleRows(includeAfternoon, rowOrder)[0] || "morning"
      return `${todayDayIndex}:${firstRow}`
    }
    return null
  })
  const [activeTooltipPillKey, setActiveTooltipPillKey] = useState<string | null>(null)
  const [selectedPillId, setSelectedPillId] = useState<string | null>(null)
  const [overflowPopoverDoorKey, setOverflowPopoverDoorKey] = useState<string | null>(null)
  const [dragOverKey, setDragOverKey] = useState<string | null>(null)
  const [animHelpOpen, setAnimHelpOpen] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)
  const [rmNoticeDismissed, setRmNoticeDismissed] = useState(true)
  const [isPhoneViewport, setIsPhoneViewport] = useState(false)
  const [isPortraitOrientation, setIsPortraitOrientation] = useState(false)
  const [mountedClient, setMountedClient] = useState(false)
  const animHelpRef = useRef<HTMLDivElement | null>(null)
  const detailPanelRef = useRef<HTMLDivElement | null>(null)
  const replayTimersRef = useRef<number[]>([])

  useEffect(() => {
    if (selectedPillId && detailPanelRef.current) {
      detailPanelRef.current.scrollTo({ top: 0, behavior: "smooth" })
    }
  }, [selectedPillId])

  useEffect(() => {
    setMountedClient(true)
    if (typeof window === "undefined") return
    const updateViewport = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      // Treat narrow viewports (or phone rotated to landscape with short height < 520px and width < 960px) as phone
      const isPhone = w < 768 || (h < 520 && w < 960)
      setIsPhoneViewport(isPhone)
      setIsPortraitOrientation(h > w)
    }
    updateViewport()
    window.addEventListener("resize", updateViewport)
    window.addEventListener("orientationchange", updateViewport)
    return () => {
      window.removeEventListener("resize", updateViewport)
      window.removeEventListener("orientationchange", updateViewport)
    }
  }, [])

  const isPhoneLandscapeActive = isPhoneViewport && phoneLayout === "landscape"
  const isPhonePortraitActive = isPhoneViewport && phoneLayout !== "landscape"

  // Attempt fullscreen + landscape orientation lock when Phone Landscape mode is active
  useEffect(() => {
    if (!isPhoneLandscapeActive || typeof window === "undefined") return
    let active = true
    const tryLock = async () => {
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen()
        }
      } catch {
        // Ignore fullscreen rejection (browser policy / iOS)
      }
      if (!active) return
      try {
        const orient = (window.screen as any)?.orientation
        if (orient && typeof orient.lock === "function") {
          await orient.lock("landscape")
        }
      } catch {
        // Ignore orientation lock failure; CSS 90deg fallback handles portrait screens
      }
    }
    void tryLock()
    return () => {
      active = false
      try {
        const orient = (window.screen as any)?.orientation
        if (orient && typeof orient.unlock === "function") {
          orient.unlock()
        }
      } catch {
        // Ignore
      }
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen()
        }
      } catch {
        // Ignore
      }
    }
  }, [isPhoneLandscapeActive])

  // Replay sample lid animation when requested from Options
  useEffect(() => {
    if (!replaySignal || replaySignal <= 0) return
    replayTimersRef.current.forEach((id) => window.clearTimeout(id))
    replayTimersRef.current = []

    const targetRow = getVisibleRows(includeAfternoon, rowOrder)[0] || "morning"
    const sampleKey = `${todayDayIndex}:${targetRow}`
    setOpenDoorKey(null)
    const t1 = window.setTimeout(() => {
      setOpenDoorKey(sampleKey)
    }, 60)
    const t2 = window.setTimeout(() => {
      setOpenDoorKey((prev) => (prev === sampleKey ? null : prev))
    }, 1050)
    replayTimersRef.current = [t1, t2]

    return () => {
      replayTimersRef.current.forEach((id) => window.clearTimeout(id))
      replayTimersRef.current = []
    }
  }, [replaySignal, includeAfternoon, rowOrder, todayDayIndex])

  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      setRmNoticeDismissed(window.localStorage.getItem(PILLBOX_RM_NOTICE_STORAGE_KEY) === "1")
    } catch {
      setRmNoticeDismissed(false)
    }
    if (typeof window.matchMedia !== "function") return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setPrefersReducedMotion(Boolean(mq.matches))
    update()
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update)
      return () => mq.removeEventListener("change", update)
    }
    mq.addListener?.(update)
    return () => mq.removeListener?.(update)
  }, [])

  useEffect(() => {
    if (!animHelpOpen) return
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (animHelpRef.current && !animHelpRef.current.contains(e.target as Node)) {
        setAnimHelpOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAnimHelpOpen(false)
    }
    document.addEventListener("mousedown", handleOutside)
    document.addEventListener("touchstart", handleOutside)
    document.addEventListener("keydown", handleKey)
    return () => {
      document.removeEventListener("mousedown", handleOutside)
      document.removeEventListener("touchstart", handleOutside)
      document.removeEventListener("keydown", handleKey)
    }
  }, [animHelpOpen])

  const dismissReducedMotionNotice = () => {
    setRmNoticeDismissed(true)
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(PILLBOX_RM_NOTICE_STORAGE_KEY, "1")
      } catch {
        // Ignore storage errors
      }
    }
  }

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
    setSelectedPillId(null)
    setMoveTargetItemId(null)
    setCopyTargetItem(null)
    setAddPickerOpen(false)
    setOpenDoorKey((prev) => toggleDoorKey(prev, key))
  }

  const openDayActionable = useMemo(() => {
    if (!openDetails) return null
    return isPillBoxDayActionable(openDetails.dayIdx, new Date(), true)
  }, [openDetails])

  const openSlotDoseMap = useMemo(() => {
    if (!openDoorKey) return {}
    return doseStateMap[openDoorKey] || {}
  }, [openDoorKey, doseStateMap])

  const openSlotProgress = useMemo(() => {
    if (!openDetails) return { takenCount: 0, skippedCount: 0, totalCount: 0, allTaken: false }
    return computeDoorDoseProgress(openDetails.items, openSlotDoseMap)
  }, [openDetails, openSlotDoseMap])

  const renderDoorCompartment = (
    day: { index: DayOfWeek; short: string; full: string },
    slot: PillBoxTimeSlot,
    compactPortrait: boolean
  ) => {
    const meta = ROW_META[slot]
    const key = `${day.index}:${slot}`
    const items = compartmentMap[key] || []
    const isOpen = openDoorKey === key
    const isToday = day.index === todayDayIndex
    const slotDoseStates = doseStateMap[key] || {}
    const doorProgress = enableRealDoseActions
      ? computeDoorDoseProgress(items, slotDoseStates)
      : null
    const isTaken = enableRealDoseActions
      ? Boolean(doorProgress?.allTaken)
      : Boolean(takenMap[key])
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

    const visiblePills = pillIcons.slice(0, MAX_VISIBLE_PILLS)
    const overflowPills = pillIcons.slice(MAX_VISIBLE_PILLS)
    const overflowCount = overflowPills.length
    const totalPillUnits = pillIcons.length
    const ariaLabel = getPillSlotAriaLabel(day.index, slot, totalPillUnits, isOpen, isTaken)
    const isDragTarget = dragOverKey === key
    const allTakenGreen = Boolean(enableRealDoseActions && doorProgress?.allTaken)
    const isBottomRow = compactPortrait
      ? day.index >= 5
      : slot === rows[rows.length - 1]
    const isRightEdge = compactPortrait
      ? slot === rows[rows.length - 1]
      : day.index >= 5
    const showOverflowPopover = isOpen && overflowPopoverDoorKey === key && overflowCount > 0

    return (
      <div
        key={key}
        data-open={isOpen ? "true" : "false"}
        data-door-key={key}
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
        className={`pillbox-door-stage relative ${
          compactPortrait ? "min-h-[58px]" : "min-h-[106px] sm:min-h-[116px]"
        } rounded-xl ${isOpen ? "z-30" : "z-10"} ${
          isDragTarget
            ? "ring-2 ring-sky-400"
            : selectedTrayMedId && editMode
              ? "ring-2 ring-dashed ring-purple-500/80"
              : isToday && !compactPortrait
                ? "ring-2 ring-emerald-500 ring-offset-1 ring-offset-white"
                : ""
        }`}
      >
        {/* Recessed Compartment Tray (always mounted beneath the hinged lid; expands as overlay when open) */}
        <div
          data-open-tray={isOpen ? "true" : "false"}
          data-flip-up={isOpen && isBottomRow ? "true" : "false"}
          className={`pillbox-tray absolute rounded-xl border-2 ${
            compactPortrait ? "p-1" : "p-1.5"
          } flex flex-col justify-between ${meta.trayBg} ${
            isOpen
              ? `z-40 shadow-2xl ${isBottomRow ? "bottom-0" : "top-0"} ${
                  isRightEdge ? "right-0" : "left-0"
                } ${
                  compactPortrait
                    ? "min-w-[132px] min-h-[96px]"
                    : "min-w-full min-h-full"
                }`
              : "inset-0 shadow-inner"
          }`}
        >
          {/* Subtle interior brightness boost while lid is open */}
          <div
            data-open={isOpen ? "true" : "false"}
            className="pillbox-tray-glow absolute inset-0 rounded-xl bg-gradient-to-b from-white/[0.14] via-white/[0.04] to-transparent"
          />

          {items.length === 0 ? (
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-1">
              <span className="text-[10px] font-semibold text-slate-400">Empty</span>
              {editMode && isOpen && onAddPillToDoor && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setAddPickerOpen(true)
                  }}
                  className="mt-0.5 text-[10px] font-bold text-sky-300 hover:text-sky-200 underline cursor-pointer"
                >
                  + Add
                </button>
              )}
            </div>
          ) : (
            <div
              data-pillbox-pill-grid="true"
              className="relative z-10 flex-1 grid grid-cols-4 gap-1 items-center justify-items-center content-center p-0.5"
            >
              {visiblePills.map((p, pillIdx) => {
                const tipKey = `${key}:${p.renderKey}`
                const medDoseState = enableRealDoseActions ? slotDoseStates[p.item.id] : undefined
                const isPillSelected = isOpen && selectedPillId === p.item.id
                return (
                  <HealthTooltip
                    key={p.renderKey}
                    content={
                      <span className="inline-flex items-center gap-2">
                        <PillSvg
                          shape={p.item.shape || "round"}
                          primaryColor={p.item.primaryColor}
                          secondaryColor={p.item.secondaryColor}
                          labelColor={p.item.labelColor}
                          imprint={p.item.imprint}
                          size={20}
                        />
                        <span>
                          {p.item.name}
                          {p.item.strength ? ` ${p.item.strength}` : ""}
                          {p.item.route ? ` • ${p.item.route}` : ""}
                          {` • Qty: ${p.item.quantity}`}
                        </span>
                      </span>
                    }
                  >
                    <button
                      type="button"
                      style={{
                        transitionDelay: isOpen ? `${pillIdx * 40}ms` : "0ms",
                      }}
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
                        setSelectedPillId((prev) => (prev === p.item.id ? null : p.item.id))
                      }}
                      title={`${p.item.name}${p.item.strength ? ` ${p.item.strength}` : ""}${p.item.route ? ` • ${p.item.route}` : ""} • Qty: ${p.item.quantity}${p.item.imprint ? ` • ${p.item.imprint}` : ""}`}
                      className={`pillbox-pill-reveal relative group/pill rounded-full p-0.5 hover:scale-110 focus:outline-none focus:ring-2 focus:ring-white ${
                        isPillSelected ? "ring-2 ring-emerald-300 bg-emerald-500/20 scale-105" : ""
                      } ${editMode ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
                      aria-label={`${p.item.name} ${p.item.strength}, quantity ${p.item.quantity}${p.item.route ? `, ${p.item.route}` : ""}${medDoseState?.status === "taken" ? ", taken" : medDoseState?.status === "skipped" ? ", skipped" : ""}`}
                      aria-pressed={isPillSelected}
                    >
                      <PillSvg
                        shape={p.item.shape || "round"}
                        primaryColor={p.item.primaryColor}
                        secondaryColor={p.item.secondaryColor}
                        labelColor={p.item.labelColor}
                        imprint={p.item.imprint}
                        size={compactPortrait ? 22 : 24}
                      />
                      {p.isFraction && (
                        <span className="absolute -bottom-1 -right-1 px-1 rounded bg-slate-950/90 border border-white/25 text-[8px] font-black text-amber-300 leading-tight">
                          {p.item.quantity}
                        </span>
                      )}
                      {enableRealDoseActions && medDoseState?.status === "taken" && (
                        <span
                          className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 text-white border border-slate-950 inline-flex items-center justify-center shadow"
                          title={`Taken${medDoseState.timeLabel ? ` at ${medDoseState.timeLabel}` : ""}`}
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                      {enableRealDoseActions && medDoseState?.status === "skipped" && (
                        <span
                          className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-slate-500 text-white border border-slate-950 inline-flex items-center justify-center shadow"
                          title="Skipped"
                        >
                          <SkipForward className="h-2 w-2" />
                        </span>
                      )}
                    </button>
                  </HealthTooltip>
                )
              })}
            </div>
          )}

          {/* Overflow popover (when tapping +N) */}
          {showOverflowPopover && (
            <div
              data-pillbox-overflow-popover="true"
              onClick={(e) => e.stopPropagation()}
              className={`absolute ${isBottomRow ? "bottom-full mb-1" : "top-full mt-1"} ${
                isRightEdge ? "right-0" : "left-0"
              } z-50 w-52 max-w-[85vw] rounded-lg bg-slate-950/95 border border-white/25 shadow-2xl p-2 space-y-1`}
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-300 pb-0.5 border-b border-white/10">
                <span>More pills ({overflowCount})</span>
                <button
                  type="button"
                  onClick={() => setOverflowPopoverDoorKey(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close more pills list"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {overflowPills.map((op) => (
                  <button
                    key={`ov-${op.renderKey}`}
                    type="button"
                    onClick={() => {
                      setSelectedPillId(op.item.id)
                      setOverflowPopoverDoorKey(null)
                    }}
                    className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-white/10 text-left cursor-pointer"
                    title={`${op.item.name}${op.item.strength ? ` ${op.item.strength}` : ""} • Qty: ${op.item.quantity}`}
                  >
                    <PillSvg
                      shape={op.item.shape || "round"}
                      primaryColor={op.item.primaryColor}
                      secondaryColor={op.item.secondaryColor}
                      labelColor={op.item.labelColor}
                      imprint={op.item.imprint}
                      size={18}
                    />
                    <span className="text-[11px] font-semibold text-white truncate flex-1">
                      {op.item.name}
                      {op.item.strength ? ` ${op.item.strength}` : ""}
                    </span>
                    <span className="text-[10px] text-sky-300 font-bold shrink-0">
                      ×{op.item.quantity}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            aria-hidden={!isOpen}
            className={`relative z-10 flex items-center justify-between gap-1 pt-0.5 border-t border-white/10 transition-opacity duration-200 ${
              isOpen ? "opacity-100 visible" : "opacity-0 invisible pointer-events-none"
            }`}
          >
            <button
              type="button"
              tabIndex={isOpen ? 0 : -1}
              onClick={(e) => {
                e.stopPropagation()
                setOpenDoorKey(null)
                setActiveTooltipPillKey(null)
                setSelectedPillId(null)
                setOverflowPopoverDoorKey(null)
              }}
              className="text-[10px] font-bold text-slate-300 hover:text-white px-1 py-0.5 rounded hover:bg-white/10 cursor-pointer"
            >
              Close
            </button>
            {overflowCount > 0 && (
              <HealthTooltip content={`Show ${overflowCount} more ${overflowCount === 1 ? "pill" : "pills"} in this compartment`}>
                <button
                  type="button"
                  tabIndex={isOpen ? 0 : -1}
                  data-pillbox-overflow-chip="true"
                  onClick={(e) => {
                    e.stopPropagation()
                    setOverflowPopoverDoorKey((prev) => (prev === key ? null : key))
                  }}
                  aria-label={`Show ${overflowCount} more pills`}
                  className="px-1.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[10px] font-black text-white leading-none cursor-pointer"
                >
                  +{overflowCount}
                </button>
              </HealthTooltip>
            )}
            {enableRealDoseActions && doorProgress && doorProgress.totalCount > 0 ? (
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                  doorProgress.allTaken
                    ? "bg-emerald-500/25 border-emerald-400/60 text-emerald-200"
                    : "bg-white/5 border-white/15 text-slate-300"
                }`}
              >
                {doorProgress.allTaken && <Check className="h-2.5 w-2.5" />}
                <span>
                  {doorProgress.takenCount}/{doorProgress.totalCount}
                </span>
              </span>
            ) : !enableRealDoseActions ? (
              <button
                type="button"
                tabIndex={isOpen ? 0 : -1}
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
            ) : null}
          </div>
        </div>

        {/* Soft shadow cast by hinged lid onto the compartment */}
        <div
          data-open={isOpen ? "true" : "false"}
          aria-hidden="true"
          className="pillbox-lid-shadow absolute inset-x-1 top-0 h-5 rounded-b-xl bg-gradient-to-b from-black/75 via-black/30 to-transparent z-10"
        />

        {/* ONE Persistent 3D Hinged Lid Element (stays visible & tilted back when open) */}
        <button
          type="button"
          data-open={isOpen ? "true" : "false"}
          data-pillbox-lid={key}
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          onClick={() => handleDoorClick(day.index, slot, key)}
          className="pillbox-lid absolute inset-0 z-20 w-full h-full rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500"
        >
          {/* Front Face of the Lid */}
          <span
            className={`pillbox-lid-face pillbox-lid-front rounded-xl bg-gradient-to-b ${
              allTakenGreen
                ? "from-emerald-400/95 via-emerald-500/90 to-green-600/95 border-emerald-200/80"
                : `${meta.lidClosedBg} ${meta.lidBorder}`
            } border-2 shadow-[inset_0_2px_4px_rgba(255,255,255,0.45),0_3px_8px_rgba(15,23,42,0.22)] flex flex-col items-center justify-between ${
              compactPortrait ? "p-1" : "p-2"
            }`}
          >
            {/* Top hinge ridge + optional warning badges */}
            <span className="w-full flex items-center justify-between gap-1">
              <span className="w-3" />
              <span className="w-7 h-1 rounded-full bg-white/55" />
              <span className="flex items-center gap-0.5">
                {hasInteractionWarn && (
                  <span
                    className="h-3.5 w-3.5 rounded-full bg-amber-500 text-slate-950 inline-flex items-center justify-center shadow"
                    title={warnings.map((w) => w.message).join(" ")}
                  >
                    <AlertTriangle className="h-2 w-2" />
                  </span>
                )}
                {hasMismatch && !hasInteractionWarn && (
                  <span
                    className="h-3.5 w-3.5 rounded-full bg-amber-950/85 text-amber-300 border border-amber-300/60 inline-flex items-center justify-center text-[8px] font-black"
                    title="One or more medications in this door differ from their saved schedule"
                  >
                    !
                  </span>
                )}
              </span>
            </span>

            {/* Day + AM/PM label */}
            {!compactPortrait ? (
              <span className="text-center leading-tight block">
                <span
                  className={`block text-sm font-black tracking-wide ${
                    allTakenGreen ? "text-white" : meta.lidText
                  }`}
                >
                  {day.short}
                </span>
                <span
                  className={`block text-[11px] font-bold uppercase opacity-90 ${
                    allTakenGreen ? "text-emerald-50" : meta.lidText
                  }`}
                >
                  {meta.shortCode}
                </span>
              </span>
            ) : (
              <span
                className={`text-[11px] font-black uppercase leading-none ${
                  allTakenGreen ? "text-white" : meta.lidText
                }`}
              >
                {meta.shortCode}
              </span>
            )}

            {/* Pill-count / Progress badge + Taken check */}
            <span className="flex items-center justify-center gap-1 w-full">
              {enableRealDoseActions && doorProgress && doorProgress.totalCount > 0 ? (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border leading-none ${
                    doorProgress.allTaken
                      ? "bg-emerald-950/75 text-emerald-100 border-emerald-200/60"
                      : meta.badgeBg
                  }`}
                  title={`${doorProgress.takenCount} of ${doorProgress.totalCount} medications taken`}
                >
                  {doorProgress.takenCount}/{doorProgress.totalCount}
                </span>
              ) : (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border leading-none ${meta.badgeBg}`}
                >
                  {totalPillUnits === 0
                    ? "Empty"
                    : compactPortrait
                      ? `${totalPillUnits}`
                      : `${totalPillUnits} ${totalPillUnits === 1 ? "pill" : "pills"}`}
                </span>
              )}
              {isTaken && (
                <span
                  className="h-4 w-4 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center border border-white/70"
                  title={
                    enableRealDoseActions
                      ? "All medications in this door taken"
                      : "Checked off for this week"
                  }
                >
                  <Check className="h-2.5 w-2.5" />
                </span>
              )}
            </span>
          </span>

          {/* Darker Inner/Back Face of the Lid (visible when tilted open at -110deg) */}
          <span
            aria-hidden="true"
            className={`pillbox-lid-face pillbox-lid-back rounded-xl bg-gradient-to-b ${
              allTakenGreen
                ? "from-emerald-900 via-emerald-950 to-slate-950 border-emerald-400/70"
                : meta.lidBackBg
            } border-2 shadow-[inset_0_3px_10px_rgba(0,0,0,0.65),0_-4px_12px_rgba(0,0,0,0.45)] flex flex-col items-center justify-between p-1.5`}
          >
            <span className="w-8 h-1 rounded-full bg-white/25" />
            <span className="text-[9px] font-bold uppercase tracking-wider text-white/80">
              {day.short} {meta.shortCode}
            </span>
            <span className="text-[8px] font-semibold text-white/60">Tap to close</span>
          </span>
        </button>
      </div>
    )
  }

  const organizerStyles = (
    <style>{`
      .pillbox-door-stage {
        perspective: 900px;
        transform-style: preserve-3d;
        overflow: visible;
      }
      .pillbox-lid {
        transform-style: preserve-3d;
        transform-origin: top center;
        transform: rotateX(0deg);
        opacity: 1;
        transition: transform 350ms ease-in;
        will-change: transform;
        background: transparent;
        border: 0;
        padding: 0;
      }
      .pillbox-lid[data-open="true"] {
        transform: rotateX(-110deg);
        transition: transform 500ms cubic-bezier(0.34, 1.28, 0.64, 1);
      }
      .pillbox-lid-face {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        backface-visibility: hidden;
        -webkit-backface-visibility: hidden;
      }
      .pillbox-lid-front {
        transform: rotateX(0deg);
      }
      .pillbox-lid-back {
        transform: rotateX(180deg);
      }
      .pillbox-lid-shadow {
        transform-origin: top center;
        transform: scaleY(0.08);
        opacity: 0;
        transition: transform 350ms ease-in, opacity 280ms ease-in;
        will-change: transform, opacity;
        pointer-events: none;
      }
      .pillbox-lid-shadow[data-open="true"] {
        transform: scaleY(1);
        opacity: 0.5;
        transition: transform 500ms cubic-bezier(0.34, 1.28, 0.64, 1), opacity 420ms ease-out;
      }
      .pillbox-tray-glow {
        opacity: 0;
        transition: opacity 350ms ease-in;
        will-change: opacity;
        pointer-events: none;
      }
      .pillbox-tray-glow[data-open="true"] {
        opacity: 1;
        transition: opacity 480ms ease-out;
      }
      .pillbox-pill-reveal {
        opacity: 0;
        transform: translateY(8px) scale(0.92);
        transition: transform 220ms ease-in, opacity 180ms ease-in;
        will-change: transform, opacity;
      }
      .pillbox-door-stage[data-open="true"] .pillbox-pill-reveal {
        opacity: 1;
        transform: translateY(0px) scale(1);
        transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out;
      }
      @media (prefers-reduced-motion: reduce) {
        .pillbox-lid {
          transition: opacity 150ms ease !important;
          transform: none !important;
        }
        .pillbox-lid[data-open="true"] {
          transform: none !important;
          opacity: 0 !important;
          pointer-events: none !important;
        }
        .pillbox-lid-shadow,
        .pillbox-lid-shadow[data-open="true"] {
          transition: opacity 150ms ease !important;
          transform: none !important;
          opacity: 0 !important;
        }
        .pillbox-tray-glow,
        .pillbox-tray-glow[data-open="true"] {
          transition: opacity 150ms ease !important;
        }
        .pillbox-pill-reveal,
        .pillbox-door-stage[data-open="true"] .pillbox-pill-reveal {
          transition: opacity 150ms ease !important;
          transition-delay: 0ms !important;
          transform: none !important;
        }
      }
    `}</style>
  )

  const wideOrganizerCase = (
    <div data-pillbox-case="true" className="pt-10 sm:pt-12 pb-2 overflow-visible">
      <div className="w-full rounded-2xl bg-gradient-to-b from-slate-100 via-white to-slate-200 p-3 sm:p-4 shadow-[0_18px_45px_rgba(0,0,0,0.45)] border-2 border-white/90 overflow-visible">
        <div className="space-y-3 overflow-visible">
          {rows.map((slot) => {
            const meta = ROW_META[slot]
            const RowIcon = meta.icon
            return (
              <div
                key={slot}
                className="grid grid-cols-[58px_repeat(7,minmax(0,1fr))] gap-1.5 sm:gap-2 items-stretch overflow-visible"
              >
                <div className="flex flex-col items-center justify-center rounded-xl bg-slate-200/90 border border-slate-300 text-slate-700 px-1 py-2 select-none">
                  <RowIcon className="h-4 w-4 mb-0.5" />
                  <span className="text-[10px] font-black uppercase tracking-tight leading-none text-center">
                    {meta.label}
                  </span>
                </div>

                {PILLBOX_DAYS.map((day) => renderDoorCompartment(day, slot, false))}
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
  )

  const portraitPhoneOrganizerCase = (
    <div
      data-pillbox-layout="portrait"
      data-pillbox-case="true"
      className="pt-8 pb-2 overflow-visible w-full"
    >
      <div className="w-full rounded-2xl bg-gradient-to-b from-slate-100 via-white to-slate-200 p-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.4)] border-2 border-white/90 overflow-visible">
        {/* Column headers: Day + Morning / [Afternoon] / Night */}
        <div
          className={`grid ${
            rows.length === 3
              ? "grid-cols-[46px_repeat(3,minmax(0,1fr))]"
              : "grid-cols-[48px_repeat(2,minmax(0,1fr))]"
          } gap-1.5 mb-2 items-center`}
        >
          <div className="text-[9px] font-black uppercase tracking-wider text-slate-500 text-center">
            DAY
          </div>
          {rows.map((slot) => {
            const meta = ROW_META[slot]
            const RowIcon = meta.icon
            return (
              <div
                key={`ph-hdr-${slot}`}
                className="flex items-center justify-center gap-1 py-1 rounded-lg bg-slate-200/90 border border-slate-300 text-slate-800"
              >
                <RowIcon className="h-3 w-3 shrink-0" />
                <span className="text-[10px] font-black uppercase leading-none">
                  {meta.label}
                </span>
              </div>
            )
          })}
        </div>

        {/* 7 Day Rows (SUN-SAT) — zero horizontal scroll, >=44px touch targets */}
        <div className="space-y-2 overflow-visible">
          {PILLBOX_DAYS.map((day) => {
            const isToday = day.index === todayDayIndex
            return (
              <div
                key={`ph-row-${day.index}`}
                className={`grid ${
                  rows.length === 3
                    ? "grid-cols-[46px_repeat(3,minmax(0,1fr))]"
                    : "grid-cols-[48px_repeat(2,minmax(0,1fr))]"
                } gap-1.5 items-stretch overflow-visible`}
              >
                <div
                  className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1 select-none ${
                    isToday
                      ? "bg-emerald-600 border-emerald-500 text-white shadow-sm"
                      : "bg-slate-200/90 border-slate-300 text-slate-800"
                  }`}
                >
                  <span className="text-xs font-black tracking-wide leading-none">
                    {day.short}
                  </span>
                  {isToday && (
                    <span className="text-[8px] font-bold uppercase mt-0.5 leading-none opacity-95">
                      Today
                    </span>
                  )}
                </div>

                {rows.map((slot) => renderDoorCompartment(day, slot, true))}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )

  return (
    <div className="space-y-3">
      {organizerStyles}

      {/* Row legend header in active rowOrder + Animation Help (?) button */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 min-h-[28px]">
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

          {/* Animation Help (?) popover button */}
          <div
            ref={animHelpRef}
            className="relative inline-flex items-center"
            onMouseEnter={() => setAnimHelpOpen(true)}
            onMouseLeave={() => setAnimHelpOpen(false)}
          >
            <button
              type="button"
              onClick={() => setAnimHelpOpen((v) => !v)}
              aria-label="Lid animation help"
              aria-expanded={animHelpOpen}
              title="Lids not animating? Tap for device settings help"
              className="h-6 w-6 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-400"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
            {animHelpOpen && (
              <div
                role="tooltip"
                className="absolute left-0 sm:left-1/2 sm:-translate-x-1/2 top-full mt-2 z-50 w-[min(320px,85vw)] p-3 rounded-xl bg-[#111524] border border-white/20 shadow-2xl text-[11px] leading-relaxed text-slate-200"
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="font-bold text-white text-xs">Lid Animation Help</span>
                  <button
                    type="button"
                    onClick={() => setAnimHelpOpen(false)}
                    aria-label="Close lid animation help"
                    className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p>{PILLBOX_ANIMATION_HELP_TEXT}</p>
              </div>
            )}
          </div>
        </div>
        <span className="text-[11px] text-slate-400">
          {editMode && selectedTrayMedId
            ? "Tap any door to place the selected medication"
            : editMode
              ? "Drag meds onto doors, drag pills between doors (hold Ctrl/Alt to copy), or click a door to edit"
              : "View mode: tap any lid to open or close"}
        </span>
      </div>

      {/* Physical Weekly Pill Organizer Case (Desktop wide OR Phone Portrait) */}
      {isPhonePortraitActive ? portraitPhoneOrganizerCase : wideOrganizerCase}

      {/* Phone Landscape Full-Screen Portal (with CSS 90deg fallback if device stays portrait) */}
      {mountedClient &&
        isPhoneLandscapeActive &&
        createPortal(
          <div
            data-pillbox-layout="landscape"
            className="fixed inset-0 z-[130] bg-[#0e111b] text-white overflow-hidden"
          >
            {organizerStyles}
            <div
              style={
                isPortraitOrientation
                  ? {
                      position: "fixed",
                      top: "50%",
                      left: "50%",
                      width: "100dvh",
                      height: "100dvw",
                      transform: "translate(-50%, -50%) rotate(90deg)",
                      transformOrigin: "center center",
                    }
                  : {
                      position: "fixed",
                      inset: 0,
                      width: "100dvw",
                      height: "100dvh",
                    }
              }
              className="flex flex-col bg-[#0e111b] overflow-y-auto p-2.5 sm:p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 shrink-0 px-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <Smartphone className="h-4 w-4 text-purple-400 rotate-90" />
                  <span>Weekly Pill Box — Landscape</span>
                  {isPortraitOrientation && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-semibold">
                      Rotate your phone sideways
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onChangePhoneLayout?.("portrait")}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Exit Landscape</span>
                </button>
              </div>
              {wideOrganizerCase}
              <div
                data-pillbox-detail="landscape"
                className="h-[124px] shrink-0 overflow-y-auto overscroll-contain rounded-xl bg-[#191d2b] border border-white/15 p-2.5 space-y-2"
              >
                {!openDetails ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Tap a lid to see its pills
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {PILLBOX_DAYS[openDetails.dayIdx]?.full} — {ROW_META[openDetails.slot].label}
                      </span>
                      <div className="flex items-center gap-2">
                        {enableRealDoseActions && openDetails.items.length > 0 && onTakeAllInSlot && (
                          <button
                            type="button"
                            disabled={
                              !openDayActionable?.allowed ||
                              openSlotProgress.allTaken ||
                              Boolean(busyDoseKeys[`${openDoorKey}:all`])
                            }
                            onClick={() => onTakeAllInSlot(openDetails.dayIdx, openDetails.slot)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-[11px] font-bold text-white cursor-pointer"
                          >
                            <CheckCheck className="h-3 w-3" />
                            <span>Take all</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setOpenDoorKey(null)}
                          className="px-2 py-1 rounded bg-white/10 text-[11px] text-slate-200 cursor-pointer"
                        >
                          Close lid
                        </button>
                      </div>
                    </div>
                    {openDetails.items.length === 0 ? (
                      <p className="text-xs text-slate-400">This compartment is empty.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {openDetails.items.map((item) => {
                          const doseState = enableRealDoseActions ? openSlotDoseMap[item.id] : undefined
                          const isBusy = Boolean(
                            busyDoseKeys[`${openDoorKey}:${item.id}`] || busyDoseKeys[`${openDoorKey}:all`]
                          )
                          const medFullLabel = `${item.name}${item.strength ? ` ${item.strength}` : ""}`
                          return (
                            <div
                              key={`ls-${item.id}`}
                              data-pillbox-med-card="landscape"
                              className="w-full flex flex-col gap-1.5 px-2.5 py-2 rounded-lg bg-white/5 border border-white/10"
                            >
                              {/* Row 1: Pill/product drawing + full readable name & strength (wraps up to 2 lines) */}
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span className="shrink-0 mt-0.5">
                                  <MedVisualThumb item={item} size={36} />
                                </span>
                                <span
                                  title={medFullLabel}
                                  aria-label={medFullLabel}
                                  className="text-sm font-bold text-white leading-snug line-clamp-2 break-words min-w-0 flex-1"
                                >
                                  {item.name}
                                  {item.strength ? (
                                    <span className="text-slate-200 font-semibold ml-1">{item.strength}</span>
                                  ) : null}
                                </span>
                              </div>
                              {/* Row 2: Qty badge + route badge + status + Take/Skip/Undo */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-[11px] font-bold text-sky-200 leading-none">
                                  Qty {item.quantity}
                                </span>
                                {item.route && (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-400/30 text-[10px] font-semibold text-purple-200 leading-none">
                                    {item.route}
                                  </span>
                                )}
                                {enableRealDoseActions && (
                                  doseState?.status === "taken" ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => onUndoMedInSlot?.(item.id, openDetails.dayIdx, openDetails.slot)}
                                      className="px-2 py-0.5 rounded bg-emerald-600/30 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold cursor-pointer"
                                    >
                                      Taken{doseState.timeLabel ? ` · ${doseState.timeLabel}` : ""} · Undo
                                    </button>
                                  ) : doseState?.status === "skipped" ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => onUndoMedInSlot?.(item.id, openDetails.dayIdx, openDetails.slot)}
                                      className="px-2 py-0.5 rounded bg-slate-600/40 border border-slate-400/50 text-slate-200 text-[11px] font-bold cursor-pointer"
                                    >
                                      Skipped · Undo
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        disabled={!openDayActionable?.allowed || isBusy}
                                        onClick={() => onTakeMedInSlot?.(item.id, openDetails.dayIdx, openDetails.slot)}
                                        className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                                      >
                                        Take
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!openDayActionable?.allowed || isBusy}
                                        onClick={() => onSkipMedInSlot?.(item.id, openDetails.dayIdx, openDetails.slot)}
                                        className="px-2.5 py-0.5 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40 text-slate-200 text-[11px] font-semibold cursor-pointer"
                                      >
                                        Skip
                                      </button>
                                    </>
                                  )
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Fixed-Height Detail Panel & Editor (ALWAYS mounted — 0px layout shift) */}
      <div
        ref={detailPanelRef}
        data-pillbox-detail="main"
        className="h-[210px] sm:h-[248px] overflow-y-auto overscroll-contain rounded-xl bg-[#191d2b] border border-white/15 p-3 space-y-2"
      >
        {!openDetails ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-400 select-none">
            Tap a lid to see its pills
          </div>
        ) : (
          <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-white">
                {PILLBOX_DAYS[openDetails.dayIdx]?.full} — {ROW_META[openDetails.slot].label}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                {openDetails.items.length}{" "}
                {openDetails.items.length === 1 ? "med" : "meds"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {enableRealDoseActions ? (
                openDetails.items.length > 0 && onTakeAllInSlot && (
                  <button
                    type="button"
                    disabled={
                      !openDayActionable?.allowed ||
                      openSlotProgress.allTaken ||
                      Boolean(busyDoseKeys[`${openDoorKey}:all`])
                    }
                    onClick={() => onTakeAllInSlot(openDetails.dayIdx, openDetails.slot)}
                    title={
                      !openDayActionable?.allowed
                        ? openDayActionable?.disabledReason || "Not available yet"
                        : openSlotProgress.allTaken
                          ? "All medications in this slot are already taken"
                          : `Take all medications in ${PILLBOX_DAYS[openDetails.dayIdx]?.full} ${ROW_META[openDetails.slot].label}`
                    }
                    aria-label={`Take all medications, ${PILLBOX_DAYS[openDetails.dayIdx]?.full} ${openDetails.slot}`}
                    className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>
                      {openSlotProgress.allTaken
                        ? `All taken (${openSlotProgress.takenCount}/${openSlotProgress.totalCount})`
                        : `Take all (${openSlotProgress.takenCount}/${openSlotProgress.totalCount})`}
                    </span>
                  </button>
                )
              ) : (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 bg-white/5 border border-white/10 px-2 py-1 rounded-lg cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(takenMap[openDoorKey!])}
                    onChange={() => onToggleTaken(openDoorKey!)}
                    className="h-3.5 w-3.5 rounded border-gray-500 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>Taken this week (local)</span>
                </label>
              )}

              {editMode && onAddPillToDoor && (
                <button
                  type="button"
                  onClick={() => setAddPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add pill</span>
                </button>
              )}

              {editMode && onClearDoor && openDetails.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => onClearDoor(openDetails.dayIdx, openDetails.slot)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Clear</span>
                </button>
              )}

              {!editMode && onEditCompartment && (
                <button
                  type="button"
                  onClick={() => onEditCompartment(openDetails.dayIdx, openDetails.slot)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200 text-xs font-semibold cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" />
                  <span>Edit</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setOpenDoorKey(null)}
                className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 cursor-pointer"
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
                          labelColor={med.labelColor}
                          imprint={med.imprint}
                          size={24}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            title={`${med.name}${med.strength ? ` ${med.strength}` : ""}`}
                            className="text-sm font-bold text-white leading-snug line-clamp-2 break-words"
                          >
                            {med.name}
                          </div>
                          <div className="text-[11px] text-slate-400 break-words">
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
            <div className="space-y-1.5">
              {[...openDetails.items]
                .sort((a, b) => {
                  const aHighlighted =
                    selectedPillId === a.id ||
                    Boolean(activeTooltipPillKey?.startsWith(`${openDoorKey}:${a.id}-`))
                  const bHighlighted =
                    selectedPillId === b.id ||
                    Boolean(activeTooltipPillKey?.startsWith(`${openDoorKey}:${b.id}-`))
                  if (aHighlighted === bHighlighted) return 0
                  return aHighlighted ? -1 : 1
                })
                .map((item) => {
                const isSelectedTip =
                  selectedPillId === item.id ||
                  activeTooltipPillKey?.startsWith(`${openDoorKey}:${item.id}-`)
                const isMovingThis = moveTargetItemId === item.id
                const isCopyingThis = copyTargetItem?.id === item.id
                const doseState = enableRealDoseActions ? openSlotDoseMap[item.id] : undefined
                const isBusy = Boolean(
                  busyDoseKeys[`${openDoorKey}:${item.id}`] || busyDoseKeys[`${openDoorKey}:all`]
                )
                const dayLabel = PILLBOX_DAYS[openDetails.dayIdx]?.full || "Day"
                const medLabel = `${item.name}${item.strength ? ` ${item.strength}` : ""}`

                return (
                  <div
                    key={item.id}
                    data-pillbox-med-card="main"
                    className={`w-full flex flex-col gap-2 px-3 py-2 rounded-lg border transition-colors ${
                      isSelectedTip
                        ? "bg-emerald-500/15 border-emerald-400/70 ring-1 ring-emerald-400/60"
                        : doseState?.status === "taken"
                          ? "bg-emerald-950/25 border-emerald-500/35"
                          : doseState?.status === "skipped"
                            ? "bg-slate-800/40 border-slate-500/35"
                            : "bg-white/[0.03] border-white/10"
                    }`}
                  >
                    {/* Row 1: Pill/product drawing (~40px) + full readable name & strength */}
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="shrink-0 mt-0.5">
                        <MedVisualThumb item={item} size={40} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          title={medLabel}
                          aria-label={medLabel}
                          className="text-sm font-bold text-white leading-snug line-clamp-2 break-words"
                        >
                          {item.name}
                          {item.strength ? (
                            <span className="text-slate-200 font-semibold ml-1.5">
                              {item.strength}
                            </span>
                          ) : null}
                        </div>
                        {item.mismatchWarning && (
                          <div
                            className="text-[11px] text-amber-300 leading-snug break-words mt-0.5"
                            title={item.mismatchWarning}
                          >
                            Schedule mismatch: {item.mismatchWarning}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Row 2: Qty badge + route badge + status (Taken time / Skipped) + Take / Skip / Undo buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="shrink-0 px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-[11px] font-bold text-sky-200 leading-tight">
                          Qty {item.quantity}
                        </span>
                        {item.route && (
                          <span className="shrink-0 px-2 py-0.5 rounded bg-purple-500/15 border border-purple-400/30 text-[11px] font-semibold text-purple-200 leading-tight">
                            {item.route}
                          </span>
                        )}
                        {enableRealDoseActions && doseState?.status === "taken" && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                            <Check className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              Taken{doseState.timeLabel ? ` · ${doseState.timeLabel}` : ""}
                            </span>
                          </span>
                        )}
                        {enableRealDoseActions && doseState?.status === "skipped" && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300">
                            <SkipForward className="h-3.5 w-3.5 shrink-0" />
                            <span>Skipped</span>
                          </span>
                        )}
                      </div>

                      {enableRealDoseActions && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {doseState?.status === "taken" ? (
                            onUndoMedInSlot && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  onUndoMedInSlot(item.id, openDetails.dayIdx, openDetails.slot)
                                }
                                aria-label={`Undo taken ${medLabel}, ${dayLabel} ${openDetails.slot}`}
                                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-45 text-xs font-semibold text-slate-200 cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Undo</span>
                              </button>
                            )
                          ) : doseState?.status === "skipped" ? (
                            onUndoMedInSlot && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  onUndoMedInSlot(item.id, openDetails.dayIdx, openDetails.slot)
                                }
                                aria-label={`Undo skipped ${medLabel}, ${dayLabel} ${openDetails.slot}`}
                                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-45 text-xs font-semibold text-slate-200 cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Undo</span>
                              </button>
                            )
                          ) : (
                            <>
                              {onTakeMedInSlot && (
                                <button
                                  type="button"
                                  disabled={!openDayActionable?.allowed || isBusy}
                                  onClick={() =>
                                    onTakeMedInSlot(item.id, openDetails.dayIdx, openDetails.slot)
                                  }
                                  title={
                                    !openDayActionable?.allowed
                                      ? openDayActionable?.disabledReason || "Not available yet"
                                      : `Take ${medLabel}, ${dayLabel} ${openDetails.slot}`
                                  }
                                  aria-label={`Take ${medLabel}, ${dayLabel} ${openDetails.slot}`}
                                  className="inline-flex items-center justify-center gap-1 min-h-[32px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Take</span>
                                </button>
                              )}
                              {onSkipMedInSlot && (
                                <button
                                  type="button"
                                  disabled={!openDayActionable?.allowed || isBusy}
                                  onClick={() =>
                                    onSkipMedInSlot(item.id, openDetails.dayIdx, openDetails.slot)
                                  }
                                  title={
                                    !openDayActionable?.allowed
                                      ? openDayActionable?.disabledReason || "Not available yet"
                                      : `Skip ${medLabel}, ${dayLabel} ${openDetails.slot}`
                                  }
                                  aria-label={`Skip ${medLabel}, ${dayLabel} ${openDetails.slot}`}
                                  className="inline-flex items-center justify-center gap-1 min-h-[32px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed border border-white/15 text-slate-200 text-xs font-semibold cursor-pointer"
                                >
                                  <SkipForward className="h-3 w-3" />
                                  <span>Skip</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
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
          </>
        )}
      </div>

      {/* Dismissible Reduced-Motion Notice (placed below pill box so it never shifts it) */}
      {prefersReducedMotion && !rmNoticeDismissed && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-400/35 text-xs text-sky-100"
        >
          <span>{PILLBOX_REDUCED_MOTION_NOTICE_TEXT}</span>
          <button
            type="button"
            onClick={dismissReducedMotionNotice}
            aria-label="Dismiss reduced motion notice"
            className="p-1 rounded-lg hover:bg-white/10 text-sky-200 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Compact Legend of medications in the pill box (with Low Supply badge & row order) */}
      <div className="rounded-xl bg-white/[0.03] border border-white/10 px-2.5 py-1.5">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Pill Legend ({legendItems.length})
          </span>
        </div>
        {legendItems.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            No pills placed yet. Switch to Edit mode, Grid, or Pill Setup to place medications.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5 max-h-[56px] overflow-y-auto pr-0.5">
            {legendItems.map(({ item, slotsUsed }) => {
              const legendFullLabel = `${item.name}${item.strength ? ` ${item.strength}` : ""}`
              return (
              <div
                key={`legend-${item.id}`}
                title={`${legendFullLabel}${item.imprint ? ` — ${item.imprint}` : ""}`}
                aria-label={legendFullLabel}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#1c2030] border border-white/10 max-w-full"
              >
                <span className="shrink-0">
                  <PillSvg
                    shape={item.shape || "round"}
                    primaryColor={item.primaryColor}
                    secondaryColor={item.secondaryColor}
                    labelColor={item.labelColor}
                    imprint={item.imprint}
                    size={16}
                  />
                </span>
                <span className="text-xs font-semibold text-white leading-tight truncate max-w-[180px] sm:max-w-[220px]">
                  {item.name}
                  {item.strength ? (
                    <span className="text-slate-300 font-normal ml-1">{item.strength}</span>
                  ) : null}
                </span>
                <span className="inline-flex items-center gap-0.5 shrink-0">
                  {rows
                    .filter((s) => slotsUsed.has(s))
                    .map((s) => (
                      <span
                        key={`lg-dot-${item.id}-${s}`}
                        className={`h-1.5 w-1.5 rounded-full ${ROW_META[s].dotBg}`}
                        title={ROW_META[s].label}
                      />
                    ))}
                </span>
                {item.isLowStock && (
                  <span
                    className="px-1 py-0 rounded bg-rose-500/20 border border-rose-400/40 text-[8px] font-black text-rose-200 uppercase shrink-0"
                    title={
                      item.lowStockRemaining !== null && item.lowStockRemaining !== undefined
                        ? `Low supply: about ${item.lowStockRemaining} left`
                        : "Low supply"
                    }
                  >
                    Low
                  </span>
                )}
                {item.needsDesignHint && onClickSetDesign && (
                  <button
                    type="button"
                    onClick={() => onClickSetDesign(item.id)}
                    className="text-[10px] text-amber-300 hover:text-amber-200 underline shrink-0 cursor-pointer"
                  >
                    set
                  </button>
                )}
              </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
