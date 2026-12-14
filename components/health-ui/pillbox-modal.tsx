"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Loader2,
  Lock,
  Pill,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Sparkles,
  Users,
  X,
} from "lucide-react"
import { toast } from "sonner"
import {
  PILLBOX_DAYS,
  QUANTITY_PRESETS,
  autoFillFromSchedules,
  getPillVisualFromMed,
  getScheduleMismatchWarning,
  isMedActiveForPillBox,
  type AutoFillPreviewResult,
  type DayOfWeek,
  type PillBoxDisplayItem,
  type PillBoxSlot,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import {
  fetchMyPillBox,
  loadWeeklyTakenMap,
  removeMedicationsFromPillBox,
  saveMyPillBoxLayout,
  saveMyPillBoxSettings,
  saveWeeklyTakenMap,
} from "@/lib/pillbox-api"
import { getMedCategory } from "@/lib/medication-export"
import { PillSvg } from "./pill-svg"
import { PillBoxOrganizer } from "./pillbox-organizer"
import { PillBoxFillGuide } from "./pillbox-fill-guide"
import { PillBoxOtherPersonTab } from "./pillbox-other-person-tab"

export interface PillBoxModalProps {
  isOpen: boolean
  initialSubView?: "organizer" | "setup"
  onClose: () => void
  userId?: string | null
  isLocked?: boolean
  allMedRecords: any[]
  onOpenAddMed: () => void
  onOpenEditMed: (med: any) => void
}

export function PillBoxModal({
  isOpen,
  initialSubView = "organizer",
  onClose,
  userId,
  isLocked = false,
  allMedRecords,
  onOpenAddMed,
  onOpenEditMed,
}: PillBoxModalProps) {
  const [activeTab, setActiveTab] = useState<"mine" | "other">("mine")
  const [subView, setSubView] = useState<"organizer" | "setup" | "guide">(initialSubView)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  const [includeAfternoon, setIncludeAfternoon] = useState(false)
  const [savedSlots, setSavedSlots] = useState<PillBoxSlot[]>([])
  const [draftSlots, setDraftSlots] = useState<PillBoxSlot[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  // Deactivated/deleted med notice
  const [removedNotice, setRemovedNotice] = useState<string | null>(null)

  // Setup filters
  const [searchQuery, setSearchQuery] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("ALL")
  const [showInactiveMeds, setShowInactiveMeds] = useState(false)

  // Auto-fill preview state
  const [autoFillPreview, setAutoFillPreview] = useState<AutoFillPreviewResult | null>(null)

  // Single-slot quick editor in Organizer view
  const [quickSlotTarget, setQuickSlotTarget] = useState<{
    day: DayOfWeek
    slot: PillBoxTimeSlot
  } | null>(null)

  // Local weekly "Taken" checkboxes (separate from adherence data)
  const [takenMap, setTakenMap] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (isOpen) {
      setSubView(initialSubView)
      setActiveTab("mine")
      setAutoFillPreview(null)
      setQuickSlotTarget(null)
    }
  }, [isOpen, initialSubView])

  // Escape key to close
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, onClose])

  const activeMeds = useMemo(
    () => allMedRecords.filter((m) => isMedActiveForPillBox(m)),
    [allMedRecords]
  )

  const medById = useMemo(() => {
    const map = new Map<string, any>()
    for (const m of allMedRecords) {
      if (m?.id) map.set(String(m.id), m)
    }
    return map
  }, [allMedRecords])

  // Fetch once per modal open (cached in pillbox-api.ts)
  const loadMyPillBox = async (force = false) => {
    if (!userId || isLocked) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const res = await fetchMyPillBox(userId, force)
    setIncludeAfternoon(res.includeAfternoon)
    setMissingTable(Boolean(res.missingTable))
    setError(res.error || null)

    // Auto-remove any slots belonging to deactivated or deleted meds
    const activeIdSet = new Set(activeMeds.map((m) => String(m.id)))
    const staleMedIds = Array.from(
      new Set(res.slots.map((s) => s.medication_id).filter((id) => !activeIdSet.has(id)))
    )
    let cleanSlots = res.slots
    if (staleMedIds.length > 0 && !res.error) {
      await removeMedicationsFromPillBox(userId, staleMedIds)
      const staleSet = new Set(staleMedIds)
      cleanSlots = res.slots.filter((s) => !staleSet.has(s.medication_id))
      setRemovedNotice(
        `Removed ${staleMedIds.length} inactive or deleted ${
          staleMedIds.length === 1 ? "medication" : "medications"
        } from your pill box.`
      )
    }

    setSavedSlots(cleanSlots)
    setDraftSlots(cleanSlots)
    setDirty(false)
    setTakenMap(loadWeeklyTakenMap(userId, "mine"))
    setLoading(false)
  }

  useEffect(() => {
    if (isOpen && !isLocked) {
      void loadMyPillBox(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userId, isLocked])

  const compartmentMap = useMemo(() => {
    const map: Record<string, PillBoxDisplayItem[]> = {}
    for (const s of savedSlots) {
      const med = medById.get(s.medication_id)
      if (!med || !isMedActiveForPillBox(med)) continue
      const visual = getPillVisualFromMed(med)
      const key = `${s.day_of_week}:${s.time_slot}`
      if (!map[key]) map[key] = []
      map[key].push({
        id: String(med.id),
        name: String(med.title || "Medication"),
        strength: String(med.item_metadata?.dosage || "").trim(),
        quantity: s.quantity,
        shape: visual.shape,
        primaryColor: visual.primaryColor,
        secondaryColor: visual.secondaryColor,
        imprint: visual.imprint,
        notes: String(med.item_metadata?.rxInstructions || med.item_metadata?.notes || "").trim() || null,
        needsDesignHint: visual.needsDesignHint,
      })
    }
    return map
  }, [savedSlots, medById])

  const allCategories = useMemo(() => {
    const set = new Set<string>()
    for (const m of allMedRecords) {
      const c = getMedCategory(m)
      if (c) set.add(c)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [allMedRecords])

  const setupFilteredMeds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = showInactiveMeds ? allMedRecords : activeMeds
    return base.filter((m) => {
      if (categoryFilter !== "ALL" && getMedCategory(m) !== categoryFilter) return false
      if (!q) return true
      const name = String(m.title || "").toLowerCase()
      const strength = String(m.item_metadata?.dosage || "").toLowerCase()
      const generic = String(m.item_metadata?.genericName || "").toLowerCase()
      const cat = getMedCategory(m).toLowerCase()
      return name.includes(q) || strength.includes(q) || generic.includes(q) || cat.includes(q)
    })
  }, [allMedRecords, activeMeds, showInactiveMeds, categoryFilter, searchQuery])

  const handleToggleTaken = (key: string) => {
    setTakenMap((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      saveWeeklyTakenMap(userId || undefined, "mine", next)
      return next
    })
  }

  const handleToggleAfternoon = async (nextVal: boolean) => {
    setIncludeAfternoon(nextVal)
    if (!userId) return
    const res = await saveMyPillBoxSettings(userId, nextVal)
    if (!res.ok) {
      toast.error(res.error || "Could not save Afternoon preference")
    }
  }

  // Draft slot manipulation helpers
  const hasDraftSlot = (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) =>
    draftSlots.some(
      (s) => s.medication_id === medId && s.day_of_week === day && s.time_slot === slot
    )

  const toggleDraftSlot = (med: any, day: DayOfWeek, slot: PillBoxTimeSlot) => {
    const medId = String(med.id)
    const defaultQty = String(Number(med.item_metadata?.pillsPerDose) || 1)
    setDraftSlots((prev) => {
      const exists = prev.some(
        (s) => s.medication_id === medId && s.day_of_week === day && s.time_slot === slot
      )
      if (exists) {
        return prev.filter(
          (s) => !(s.medication_id === medId && s.day_of_week === day && s.time_slot === slot)
        )
      }
      return [
        ...prev,
        { medication_id: medId, day_of_week: day, time_slot: slot, quantity: defaultQty },
      ]
    })
    setDirty(true)
  }

  const applyPresetDays = (med: any, days: DayOfWeek[], slot: PillBoxTimeSlot) => {
    const medId = String(med.id)
    const defaultQty = String(Number(med.item_metadata?.pillsPerDose) || 1)
    setDraftSlots((prev) => {
      const allPresent = days.every((d) =>
        prev.some((s) => s.medication_id === medId && s.day_of_week === d && s.time_slot === slot)
      )
      if (allPresent) {
        return prev.filter(
          (s) => !(s.medication_id === medId && s.time_slot === slot && days.includes(s.day_of_week))
        )
      }
      const next = [...prev]
      for (const d of days) {
        if (
          !next.some((s) => s.medication_id === medId && s.day_of_week === d && s.time_slot === slot)
        ) {
          next.push({ medication_id: medId, day_of_week: d, time_slot: slot, quantity: defaultQty })
        }
      }
      return next
    })
    setDirty(true)
  }

  const updateMedSlotQty = (
    medId: string,
    slot: PillBoxTimeSlot,
    qty: string,
    specificDay?: DayOfWeek
  ) => {
    setDraftSlots((prev) =>
      prev.map((s) => {
        if (s.medication_id !== medId || s.time_slot !== slot) return s
        if (specificDay !== undefined && s.day_of_week !== specificDay) return s
        return { ...s, quantity: qty }
      })
    )
    setDirty(true)
  }

  const handleSaveLayout = async () => {
    if (!userId) return
    setSaving(true)
    const res = await saveMyPillBoxLayout(userId, draftSlots, includeAfternoon)
    setSaving(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to save pill box layout")
      return
    }
    setSavedSlots(res.slots)
    setDraftSlots(res.slots)
    setDirty(false)
    setQuickSlotTarget(null)
    toast.success("Pill box layout saved")
  }

  const handleRunAutoFillPreview = () => {
    const preview = autoFillFromSchedules(activeMeds, includeAfternoon)
    setAutoFillPreview(preview)
  }

  const handleApplyAutoFillPreview = () => {
    if (!autoFillPreview) return
    setDraftSlots(autoFillPreview.slots)
    setDirty(true)
    setAutoFillPreview(null)
    toast.info("Auto-fill applied to draft. Review or edit any day, then click Save Layout.")
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Weekly Pill Box View"
    >
      <div className="w-full max-w-[96vw] xl:max-w-7xl max-h-[92vh] bg-[#121520] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#171b29] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-500 to-purple-600 flex items-center justify-center shadow">
              <Pill className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white leading-tight">
                Weekly Pill Box View
              </h2>
              <p className="text-[11px] text-slate-400">
                Visual Sun–Sat organizer with hinged compartments &amp; printable Fill Guide
              </p>
            </div>
          </div>

          {/* Primary Tabs: My Pill Box vs Another Person */}
          <div className="flex items-center gap-1.5 bg-black/30 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setActiveTab("mine")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === "mine"
                  ? "bg-purple-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              My Pill Box
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("other")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === "other"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Another Person</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pill Box View"
            className="h-9 w-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Required Safety Disclaimer Banner */}
        <div className="px-4 sm:px-6 py-2 bg-amber-500/10 border-b border-amber-500/20 text-[11px] text-amber-200 flex items-center justify-between gap-2">
          <span>
            <strong>Planning and reminder tool only.</strong> Always follow your doctor&apos;s and
            pharmacist&apos;s instructions.
          </span>
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {isLocked ? (
            <div className="py-16 flex flex-col items-center justify-center text-center gap-3 text-slate-300">
              <Lock className="h-8 w-8 text-amber-400" />
              <div className="text-sm font-bold text-white">Module is locked</div>
              <p className="text-xs text-slate-400 max-w-sm">
                Unlock Health Hub with your PIN to view or edit your Pill Box.
              </p>
            </div>
          ) : activeTab === "other" ? (
            <PillBoxOtherPersonTab userId={userId} />
          ) : loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-300">
              <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
              <span className="text-sm">Loading your weekly pill box...</span>
            </div>
          ) : missingTable ? (
            <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-100 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                <AlertCircle className="h-4 w-4 text-amber-400" />
                <span>Pill Box database tables not set up yet</span>
              </div>
              <p className="text-xs text-amber-200/90">
                Run <code className="px-1 py-0.5 rounded bg-black/40">supabase/migrations/20261214_pillbox.sql</code> in the Supabase SQL Editor, then click Retry.
              </p>
              <button
                type="button"
                onClick={() => void loadMyPillBox(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : error ? (
            <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 space-y-2">
              <div className="font-bold text-sm">Could not load your pill box</div>
              <p className="text-xs">{error}</p>
              <button
                type="button"
                onClick={() => void loadMyPillBox(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : subView === "guide" ? (
            <PillBoxFillGuide
              title="My Weekly Pill Box"
              subtitle="Your active medications assigned to this organizer"
              includeAfternoon={includeAfternoon}
              compartmentMap={compartmentMap}
              onBack={() => setSubView("organizer")}
            />
          ) : (
            <div className="space-y-4">
              {/* Deactivated / deleted notice */}
              {removedNotice && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <span>{removedNotice}</span>
                  <button
                    type="button"
                    onClick={() => setRemovedNotice(null)}
                    className="text-amber-300 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* My Pill Box Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSubView("organizer")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      subView === "organizer"
                        ? "bg-purple-600 border-purple-400 text-white"
                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    Organizer View
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSlots(savedSlots)
                      setDirty(false)
                      setSubView("setup")
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      subView === "setup"
                        ? "bg-purple-600 border-purple-400 text-white"
                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Pill Setup</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubView("guide")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Fill Guide</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/30 text-xs text-amber-100 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeAfternoon}
                    onChange={(e) => void handleToggleAfternoon(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-amber-400 text-amber-500 focus:ring-amber-400 cursor-pointer"
                  />
                  <span className="font-semibold">Include Afternoon (Yellow row)</span>
                </label>
              </div>

              {/* Empty state when user has no active medications */}
              {activeMeds.length === 0 ? (
                <div className="text-center py-14 px-4 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] space-y-3">
                  <Pill className="h-9 w-9 text-purple-400 mx-auto" />
                  <div className="text-base font-bold text-white">No active medications yet</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Add your medications first, then place them into your weekly pill organizer.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenAddMed()
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-4 w-4" /> Add Medication
                  </button>
                </div>
              ) : subView === "organizer" ? (
                <>
                  <PillBoxOrganizer
                    includeAfternoon={includeAfternoon}
                    compartmentMap={compartmentMap}
                    takenMap={takenMap}
                    onToggleTaken={handleToggleTaken}
                    onEditCompartment={(day, slot) => {
                      setDraftSlots(savedSlots)
                      setDirty(false)
                      setQuickSlotTarget({ day, slot })
                    }}
                    onClickSetDesign={(medId) => {
                      const med = medById.get(medId)
                      if (med) {
                        onClose()
                        onOpenEditMed(med)
                      }
                    }}
                  />

                  {/* Single-Day / Single-Slot Quick Editor */}
                  {quickSlotTarget && (
                    <div className="rounded-xl bg-[#191d2b] border border-purple-500/45 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-bold text-white">
                          Edit {PILLBOX_DAYS[quickSlotTarget.day].full} — {quickSlotTarget.slot}
                        </div>
                        <button
                          type="button"
                          onClick={() => setQuickSlotTarget(null)}
                          className="text-xs text-slate-400 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Changes here affect only {PILLBOX_DAYS[quickSlotTarget.day].full}{" "}
                        {quickSlotTarget.slot} without altering other days.
                      </p>
                      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {activeMeds.map((med) => {
                          const medId = String(med.id)
                          const visual = getPillVisualFromMed(med)
                          const checked = hasDraftSlot(
                            medId,
                            quickSlotTarget.day,
                            quickSlotTarget.slot
                          )
                          const existing = draftSlots.find(
                            (s) =>
                              s.medication_id === medId &&
                              s.day_of_week === quickSlotTarget.day &&
                              s.time_slot === quickSlotTarget.slot
                          )
                          return (
                            <div
                              key={medId}
                              className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/10"
                            >
                              <label className="flex items-center gap-2 cursor-pointer min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    toggleDraftSlot(med, quickSlotTarget.day, quickSlotTarget.slot)
                                  }
                                  className="h-4 w-4 rounded border-gray-500 text-purple-600 cursor-pointer"
                                />
                                <PillSvg
                                  shape={visual.shape}
                                  primaryColor={visual.primaryColor}
                                  secondaryColor={visual.secondaryColor}
                                  size={22}
                                />
                                <span className="text-xs font-bold text-white truncate">
                                  {med.title}
                                </span>
                                {med.item_metadata?.dosage && (
                                  <span className="text-xs text-slate-400 shrink-0">
                                    {med.item_metadata.dosage}
                                  </span>
                                )}
                              </label>
                              {checked && (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] text-slate-400">Qty:</span>
                                  <select
                                    value={existing?.quantity || "1"}
                                    onChange={(e) =>
                                      updateMedSlotQty(
                                        medId,
                                        quickSlotTarget.slot,
                                        e.target.value,
                                        quickSlotTarget.day
                                      )
                                    }
                                    className="px-2 py-1 rounded bg-[#252836] border border-white/15 text-xs text-white"
                                  >
                                    {QUANTITY_PRESETS.map((q) => (
                                      <option key={q} value={q}>
                                        {q}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setQuickSlotTarget(null)}
                          className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveLayout()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>{saving ? "Saving..." : "Save Slot"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* PILL SETUP VIEW */
                <div className="space-y-4">
                  {/* Top action row: Search, Category Filter, Show Inactive, Auto-Fill, Save */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white/[0.03] border border-white/10 rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                      <div className="relative flex-1 min-w-[180px] max-w-xs">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search medications..."
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>

                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-xs text-white"
                        aria-label="Filter medications by category"
                      >
                        <option value="ALL">All Categories</option>
                        {allCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>

                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={showInactiveMeds}
                          onChange={(e) => setShowInactiveMeds(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-gray-500 text-purple-500 cursor-pointer"
                        />
                        <span>Show inactive</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRunAutoFillPreview}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Auto-fill from my med schedules</span>
                      </button>
                      <button
                        type="button"
                        disabled={!dirty || saving}
                        onClick={() => void handleSaveLayout()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>{saving ? "Saving..." : "Save Layout"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Auto-fill Preview Panel */}
                  {autoFillPreview && (
                    <div className="p-4 rounded-xl bg-sky-950/35 border border-sky-400/40 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-sky-100">
                          Auto-fill Preview ({autoFillPreview.placedMedIds.length} placed,{" "}
                          {autoFillPreview.notPlaced.length} not placed)
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAutoFillPreview(null)}
                            className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleApplyAutoFillPreview}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" /> Apply Preview to Draft
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-sky-200/80">
                        Nothing is saved until you click &ldquo;Save Layout&rdquo;. You can edit any
                        day or quantity after applying.
                      </p>
                      {autoFillPreview.notPlaced.length > 0 && (
                        <div className="rounded-lg bg-black/30 border border-white/10 p-3 space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                            Not placed: needs manual setup
                          </div>
                          <ul className="space-y-1 text-xs text-slate-200">
                            {autoFillPreview.notPlaced.map((np) => (
                              <li key={np.medicationId} className="flex flex-wrap gap-1.5">
                                <strong className="text-white">
                                  {np.name}
                                  {np.strength ? ` (${np.strength})` : ""}:
                                </strong>
                                <span className="text-slate-300">{np.reason}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Medication Setup Cards */}
                  {setupFilteredMeds.length === 0 ? (
                    <div className="text-center py-10 text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
                      No medications match your search or category filter.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {setupFilteredMeds.map((med) => {
                        const medId = String(med.id)
                        const isActive = isMedActiveForPillBox(med)
                        const visual = getPillVisualFromMed(med)
                        const medDraftSlots = draftSlots.filter((s) => s.medication_id === medId)
                        const mismatchWarning = getScheduleMismatchWarning(med, medDraftSlots)
                        const availableSlots: PillBoxTimeSlot[] = includeAfternoon
                          ? ["morning", "afternoon", "night"]
                          : ["morning", "night"]

                        return (
                          <div
                            key={medId}
                            className={`rounded-xl border p-3.5 space-y-3 ${
                              isActive
                                ? "bg-white/[0.03] border-white/10"
                                : "bg-slate-900/50 border-slate-700/60 opacity-75"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <PillSvg
                                  shape={visual.shape}
                                  primaryColor={visual.primaryColor}
                                  secondaryColor={visual.secondaryColor}
                                  imprint={visual.imprint}
                                  size={30}
                                  showImprint
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-bold text-white truncate max-w-[260px]" title={med.title}>
                                      {med.title}
                                    </span>
                                    {med.item_metadata?.dosage && (
                                      <span className="text-xs px-1.5 py-0.5 rounded bg-white/10 text-slate-200">
                                        {med.item_metadata.dosage}
                                      </span>
                                    )}
                                    {!isActive && (
                                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">
                                        Inactive
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                                    <span>{getMedCategory(med)}</span>
                                    {med.item_metadata?.frequency && (
                                      <span>• Saved: {med.item_metadata.frequency}</span>
                                    )}
                                    {visual.needsDesignHint && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onClose()
                                          onOpenEditMed(med)
                                        }}
                                        className="text-amber-300 hover:text-amber-200 underline cursor-pointer"
                                      >
                                        set shape/color
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <span className="text-[11px] font-semibold text-slate-300">
                                {medDraftSlots.length}{" "}
                                {medDraftSlots.length === 1 ? "slot" : "slots"} assigned
                              </span>
                            </div>

                            {mismatchWarning && (
                              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-200">
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                <span>{mismatchWarning}</span>
                              </div>
                            )}

                            {!isActive ? (
                              <p className="text-[11px] text-slate-400 italic">
                                Inactive/archived medications cannot be placed in the active pill box.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {availableSlots.map((slot) => {
                                  const slotRows = medDraftSlots.filter((s) => s.time_slot === slot)
                                  const currentQty = slotRows[0]?.quantity || String(Number(med.item_metadata?.pillsPerDose) || 1)
                                  return (
                                    <div
                                      key={`${medId}-${slot}`}
                                      className="flex flex-wrap items-center gap-1.5 text-xs"
                                    >
                                      <span
                                        className={`w-20 shrink-0 font-bold uppercase text-[10px] px-2 py-1 rounded text-center ${
                                          slot === "morning"
                                            ? "bg-sky-500/20 text-sky-200 border border-sky-400/30"
                                            : slot === "afternoon"
                                              ? "bg-amber-400/20 text-amber-200 border border-amber-400/30"
                                              : "bg-purple-500/20 text-purple-200 border border-purple-400/30"
                                        }`}
                                      >
                                        {slot}
                                      </span>

                                      {PILLBOX_DAYS.map((day) => {
                                        const on = hasDraftSlot(medId, day.index, slot)
                                        return (
                                          <button
                                            key={`${medId}-${slot}-${day.index}`}
                                            type="button"
                                            onClick={() => toggleDraftSlot(med, day.index, slot)}
                                            className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                                              on
                                                ? "bg-emerald-600 border-emerald-400 text-white"
                                                : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                                            }`}
                                          >
                                            {day.short}
                                          </button>
                                        )
                                      })}

                                      <button
                                        type="button"
                                        onClick={() =>
                                          applyPresetDays(med, [0, 1, 2, 3, 4, 5, 6], slot)
                                        }
                                        className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 cursor-pointer"
                                      >
                                        Every day
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          applyPresetDays(med, [1, 2, 3, 4, 5], slot)
                                        }
                                        className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 cursor-pointer"
                                      >
                                        Weekdays
                                      </button>

                                      {slotRows.length > 0 && (
                                        <label className="inline-flex items-center gap-1 ml-auto text-[11px] text-slate-300">
                                          <span>Qty:</span>
                                          <select
                                            value={currentQty}
                                            onChange={(e) =>
                                              updateMedSlotQty(medId, slot, e.target.value)
                                            }
                                            className="px-2 py-1 rounded bg-[#232736] border border-white/15 text-xs text-white"
                                          >
                                            {QUANTITY_PRESETS.map((q) => (
                                              <option key={q} value={q}>
                                                {q}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
