"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  Check,
  Edit3,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Sliders,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react"
import { toast } from "sonner"
import {
  PILLBOX_DAYS,
  QUANTITY_PRESETS,
  getVisibleRows,
  type DayOfWeek,
  type OtherPerson,
  type OtherPill,
  type OtherSlot,
  type PillBoxDisplayItem,
  type PillBoxRowOrder,
  type PillBoxTimeSlot,
  type PillShapeId,
} from "@/lib/pillbox"
import {
  MAX_OTHER_PEOPLE,
  clearOtherPersonData,
  createOtherPerson,
  deleteOtherPerson,
  deleteOtherPill,
  fetchOtherPeopleBundle,
  loadWeeklyTakenMap,
  saveOtherPersonSlots,
  saveOtherPill,
  saveWeeklyTakenMap,
  updateOtherPersonSettings,
} from "@/lib/pillbox-api"
import { PillDesignPicker, PillSvg } from "./pill-svg"
import { PillBoxOrganizer } from "./pillbox-organizer"
import { PillBoxFillGuide } from "./pillbox-fill-guide"

export interface PillBoxOtherPersonTabProps {
  userId?: string | null
  rowOrder?: PillBoxRowOrder
  onDirtyChange?: (dirty: boolean) => void
}

export function PillBoxOtherPersonTab({
  userId,
  rowOrder = "morning_first",
  onDirtyChange,
}: PillBoxOtherPersonTabProps) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  const [people, setPeople] = useState<OtherPerson[]>([])
  const [pills, setPills] = useState<OtherPill[]>([])
  const [slots, setSlots] = useState<OtherSlot[]>([])
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null)

  const [subView, setSubView] = useState<"organizer" | "setup" | "guide">("organizer")
  const [newNickname, setNewNickname] = useState("")
  const [addingPerson, setAddingPerson] = useState(false)
  const [showAddPersonRow, setShowAddPersonRow] = useState(false)

  // Manual pill add/edit form
  const [editingPillId, setEditingPillId] = useState<string | null>(null)
  const [pillFormOpen, setPillFormOpen] = useState(false)
  const [pillName, setPillName] = useState("")
  const [pillStrength, setPillStrength] = useState("")
  const [pillShape, setPillShape] = useState<PillShapeId>("round")
  const [pillPrimaryColor, setPillPrimaryColor] = useState("#FFFFFF")
  const [pillSecondaryColor, setPillSecondaryColor] = useState<string | null>(null)
  const [pillImprint, setPillImprint] = useState("")
  const [pillDefaultQty, setPillDefaultQty] = useState("1")
  const [savingPill, setSavingPill] = useState(false)

  // Draft slots for setup
  const [draftSlots, setDraftSlots] = useState<OtherSlot[]>([])
  const [dirtySlots, setDirtySlots] = useState(false)
  const [savingSlots, setSavingSlots] = useState(false)

  useEffect(() => {
    onDirtyChange?.(dirtySlots)
  }, [dirtySlots, onDirtyChange])

  // Quick single-slot modal inside organizer
  const [quickSlotTarget, setQuickSlotTarget] = useState<{
    day: DayOfWeek
    slot: PillBoxTimeSlot
  } | null>(null)

  // Local weekly taken map per person
  const [takenMap, setTakenMap] = useState<Record<string, boolean>>({})

  const loadData = async (force = false) => {
    if (!userId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const res = await fetchOtherPeopleBundle(userId, force)
    setPeople(res.people)
    setPills(res.pills)
    setSlots(res.slots)
    setMissingTable(Boolean(res.missingTable))
    setError(res.error || null)
    if (res.people.length > 0) {
      setSelectedPersonId((prev) =>
        prev && res.people.some((p) => p.id === prev) ? prev : res.people[0].id
      )
    } else {
      setSelectedPersonId(null)
    }
    setLoading(false)
  }

  useEffect(() => {
    void loadData(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const activePerson = useMemo(
    () => people.find((p) => p.id === selectedPersonId) || null,
    [people, selectedPersonId]
  )

  const personPills = useMemo(
    () => (activePerson ? pills.filter((p) => p.person_id === activePerson.id) : []),
    [pills, activePerson]
  )

  const personSlots = useMemo(
    () => (activePerson ? slots.filter((s) => s.person_id === activePerson.id) : []),
    [slots, activePerson]
  )

  useEffect(() => {
    if (!activePerson) {
      setDraftSlots([])
      setDirtySlots(false)
      setTakenMap({})
      return
    }
    setDraftSlots(personSlots)
    setDirtySlots(false)
    setTakenMap(loadWeeklyTakenMap(userId || undefined, `other_${activePerson.id}`))
  }, [activePerson, personSlots, userId])

  const compartmentMap = useMemo(() => {
    const map: Record<string, PillBoxDisplayItem[]> = {}
    if (!activePerson) return map
    const pillById = new Map(personPills.map((p) => [p.id, p]))
    for (const s of personSlots) {
      const p = pillById.get(s.other_pill_id)
      if (!p) continue
      const key = `${s.day_of_week}:${s.time_slot}`
      if (!map[key]) map[key] = []
      map[key].push({
        id: p.id,
        name: p.name,
        strength: p.strength,
        quantity: s.quantity,
        shape: p.shape,
        primaryColor: p.primary_color,
        secondaryColor: p.secondary_color,
        imprint: p.imprint,
      })
    }
    return map
  }, [activePerson, personPills, personSlots])

  const handleToggleTaken = (compartmentKey: string) => {
    if (!activePerson) return
    setTakenMap((prev) => {
      const next = { ...prev, [compartmentKey]: !prev[compartmentKey] }
      saveWeeklyTakenMap(userId || undefined, `other_${activePerson.id}`, next)
      return next
    })
  }

  const handleCreatePerson = async () => {
    if (!userId) return
    if (!newNickname.trim()) {
      toast.error("Please enter a nickname.")
      return
    }
    setAddingPerson(true)
    const res = await createOtherPerson(userId, newNickname)
    setAddingPerson(false)
    if (res.error || !res.person) {
      toast.error(res.error || "Failed to add person")
      return
    }
    setPeople((prev) => [...prev, res.person!])
    setSelectedPersonId(res.person.id)
    setNewNickname("")
    setShowAddPersonRow(false)
    toast.success(`Added separate pill box for "${res.person.nickname}".`)
  }

  const handleToggleAfternoon = async (nextVal: boolean) => {
    if (!userId || !activePerson) return
    const res = await updateOtherPersonSettings(userId, activePerson.id, {
      include_afternoon: nextVal,
    })
    if (!res.ok) {
      toast.error(res.error || "Could not save setting")
      return
    }
    setPeople((prev) =>
      prev.map((p) => (p.id === activePerson.id ? { ...p, include_afternoon: nextVal } : p))
    )
  }

  const handleClearPerson = async () => {
    if (!userId || !activePerson) return
    if (
      !confirm(
        `Clear all pills and compartments for "${activePerson.nickname}"? This cannot be undone.`
      )
    ) {
      return
    }
    const res = await clearOtherPersonData(userId, activePerson.id)
    if (!res.ok) {
      toast.error(res.error || "Failed to clear data")
      return
    }
    setPills((prev) => prev.filter((p) => p.person_id !== activePerson.id))
    setSlots((prev) => prev.filter((s) => s.person_id !== activePerson.id))
    setDraftSlots([])
    setDirtySlots(false)
    toast.success(`Cleared all pills for "${activePerson.nickname}".`)
  }

  const handleDeletePerson = async () => {
    if (!userId || !activePerson) return
    if (
      !confirm(
        `Delete "${activePerson.nickname}" and all of their separate pill box data permanently?`
      )
    ) {
      return
    }
    const targetId = activePerson.id
    const targetName = activePerson.nickname
    const res = await deleteOtherPerson(userId, targetId)
    if (!res.ok) {
      toast.error(res.error || "Failed to delete person")
      return
    }
    const remaining = people.filter((p) => p.id !== targetId)
    setPeople(remaining)
    setPills((prev) => prev.filter((p) => p.person_id !== targetId))
    setSlots((prev) => prev.filter((s) => s.person_id !== targetId))
    setSelectedPersonId(remaining[0]?.id || null)
    toast.success(`Deleted "${targetName}".`)
  }

  const openNewPillForm = () => {
    setEditingPillId(null)
    setPillName("")
    setPillStrength("")
    setPillShape("round")
    setPillPrimaryColor("#FFFFFF")
    setPillSecondaryColor(null)
    setPillImprint("")
    setPillDefaultQty("1")
    setPillFormOpen(true)
  }

  const openEditPillForm = (pill: OtherPill) => {
    setEditingPillId(pill.id)
    setPillName(pill.name)
    setPillStrength(pill.strength)
    setPillShape(pill.shape)
    setPillPrimaryColor(pill.primary_color)
    setPillSecondaryColor(pill.secondary_color)
    setPillImprint(pill.imprint || "")
    setPillDefaultQty(pill.default_quantity || "1")
    setPillFormOpen(true)
  }

  const handleSavePill = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !activePerson) return
    if (!pillName.trim()) {
      toast.error("Please enter a medication name.")
      return
    }
    setSavingPill(true)
    const res = await saveOtherPill(userId, activePerson.id, {
      id: editingPillId || undefined,
      name: pillName,
      strength: pillStrength,
      shape: pillShape,
      primary_color: pillPrimaryColor,
      secondary_color: pillSecondaryColor,
      imprint: pillImprint || null,
      default_quantity: pillDefaultQty || "1",
    })
    setSavingPill(false)
    if (res.error || !res.pill) {
      toast.error(res.error || "Failed to save pill")
      return
    }
    setPills((prev) => {
      const exists = prev.some((p) => p.id === res.pill!.id)
      return exists ? prev.map((p) => (p.id === res.pill!.id ? res.pill! : p)) : [...prev, res.pill!]
    })
    setPillFormOpen(false)
    toast.success(editingPillId ? "Pill updated" : "Pill added")
  }

  const handleDeletePill = async (pill: OtherPill) => {
    if (!userId) return
    if (!confirm(`Remove "${pill.name}" from ${activePerson?.nickname || "this person"}'s pill box?`)) {
      return
    }
    const res = await deleteOtherPill(userId, pill.id)
    if (!res.ok) {
      toast.error(res.error || "Failed to delete pill")
      return
    }
    setPills((prev) => prev.filter((p) => p.id !== pill.id))
    setSlots((prev) => prev.filter((s) => s.other_pill_id !== pill.id))
    setDraftSlots((prev) => prev.filter((s) => s.other_pill_id !== pill.id))
    toast.success("Pill removed")
  }

  // Draft slot helpers
  const hasDraftSlot = (pillId: string, day: DayOfWeek, slot: PillBoxTimeSlot) =>
    draftSlots.some(
      (s) => s.other_pill_id === pillId && s.day_of_week === day && s.time_slot === slot
    )

  const toggleDraftSlot = (
    pill: OtherPill,
    day: DayOfWeek,
    slot: PillBoxTimeSlot,
    qtyOverride?: string
  ) => {
    if (!activePerson) return
    setDraftSlots((prev) => {
      const exists = prev.some(
        (s) => s.other_pill_id === pill.id && s.day_of_week === day && s.time_slot === slot
      )
      if (exists) {
        return prev.filter(
          (s) => !(s.other_pill_id === pill.id && s.day_of_week === day && s.time_slot === slot)
        )
      }
      return [
        ...prev,
        {
          person_id: activePerson.id,
          other_pill_id: pill.id,
          day_of_week: day,
          time_slot: slot,
          quantity: qtyOverride || pill.default_quantity || "1",
        },
      ]
    })
    setDirtySlots(true)
  }

  const applyPillPresetDays = (
    pill: OtherPill,
    days: DayOfWeek[],
    timeSlot: PillBoxTimeSlot
  ) => {
    if (!activePerson) return
    setDraftSlots((prev) => {
      const allPresent = days.every((d) =>
        prev.some(
          (s) => s.other_pill_id === pill.id && s.day_of_week === d && s.time_slot === timeSlot
        )
      )
      if (allPresent) {
        return prev.filter(
          (s) =>
            !(
              s.other_pill_id === pill.id &&
              s.time_slot === timeSlot &&
              days.includes(s.day_of_week)
            )
        )
      }
      const next = [...prev]
      for (const d of days) {
        if (
          !next.some(
            (s) => s.other_pill_id === pill.id && s.day_of_week === d && s.time_slot === timeSlot
          )
        ) {
          next.push({
            person_id: activePerson.id,
            other_pill_id: pill.id,
            day_of_week: d,
            time_slot: timeSlot,
            quantity: pill.default_quantity || "1",
          })
        }
      }
      return next
    })
    setDirtySlots(true)
  }

  const updateDraftSlotQty = (
    pillId: string,
    day: DayOfWeek,
    slot: PillBoxTimeSlot,
    qty: string
  ) => {
    setDraftSlots((prev) =>
      prev.map((s) =>
        s.other_pill_id === pillId && s.day_of_week === day && s.time_slot === slot
          ? { ...s, quantity: qty }
          : s
      )
    )
    setDirtySlots(true)
  }

  const handleSaveSlots = async () => {
    if (!userId || !activePerson) return
    setSavingSlots(true)
    const res = await saveOtherPersonSlots(userId, activePerson.id, draftSlots)
    setSavingSlots(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to save pill box layout")
      return
    }
    setSlots((prev) => [
      ...prev.filter((s) => s.person_id !== activePerson.id),
      ...res.slots,
    ])
    setDirtySlots(false)
    setQuickSlotTarget(null)
    toast.success(`Saved pill box for "${activePerson.nickname}".`)
  }

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-300">
        <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
        <span className="text-sm">Loading separate pill box...</span>
      </div>
    )
  }

  if (missingTable) {
    return (
      <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-100 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <AlertCircle className="h-4 w-4 text-amber-400" />
          <span>Pill Box database tables not set up yet</span>
        </div>
        <p className="text-xs text-amber-200/90">
          Run the migration <code className="px-1 py-0.5 rounded bg-black/40">supabase/migrations/20261214_pillbox.sql</code> in the Supabase SQL Editor, then click Retry.
        </p>
        <button
          type="button"
          onClick={() => void loadData(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 space-y-2">
        <div className="font-bold text-sm">Could not load separate pill box</div>
        <p className="text-xs">{error}</p>
        <button
          type="button"
          onClick={() => void loadData(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Hard Isolation Banner */}
      <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-400/35 flex items-start gap-2.5 text-xs text-indigo-100">
        <ShieldAlert className="h-4 w-4 text-indigo-300 shrink-0 mt-0.5" />
        <div>
          <strong className="text-indigo-200">
            Separate pill box for another person. This is not connected to your own health data.
          </strong>{" "}
          Store only a nickname, medication name/strength, shape/color, quantity, and slot — no full
          names, DOB, diagnoses, or contact info. Entries here never appear in your medication list,
          Timeline, Dr. AI, reminders, or exports.
        </div>
      </div>

      {/* People Switcher (up to 5) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white/[0.03] border border-white/10 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 mr-1">
            <Users className="h-3.5 w-3.5 text-indigo-400" />
            People ({people.length}/{MAX_OTHER_PEOPLE}):
          </span>
          {people.map((person) => {
            const active = person.id === activePerson?.id
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => {
                  setSelectedPersonId(person.id)
                  setSubView("organizer")
                  setPillFormOpen(false)
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? "bg-indigo-600 border-indigo-400 text-white"
                    : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                }`}
              >
                {person.nickname}
              </button>
            )
          })}
          {people.length < MAX_OTHER_PEOPLE && !showAddPersonRow && (
            <button
              type="button"
              onClick={() => setShowAddPersonRow(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-dashed border-white/25 text-xs font-semibold text-indigo-200 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Person</span>
            </button>
          )}
        </div>

        {showAddPersonRow && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <input
              type="text"
              maxLength={40}
              value={newNickname}
              onChange={(e) => setNewNickname(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  void handleCreatePerson()
                }
              }}
              placeholder="Nickname only (e.g., Mom, Dad)"
              className="flex-1 sm:w-56 px-3 py-1.5 rounded-lg bg-[#252836] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              disabled={addingPerson}
              onClick={() => void handleCreatePerson()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
            >
              {addingPerson ? "Adding..." : "Add"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddPersonRow(false)
                setNewNickname("")
              }}
              className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Empty state if no people added yet */}
      {!activePerson ? (
        <div className="text-center py-12 px-4 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] space-y-3">
          <Users className="h-9 w-9 text-indigo-400 mx-auto" />
          <div className="text-base font-bold text-white">No separate pill boxes yet</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Create up to {MAX_OTHER_PEOPLE} separate weekly pill boxes (for example, Mom or Partner).
            All entries stay isolated from your own medications and health records.
          </p>
          <button
            type="button"
            onClick={() => setShowAddPersonRow(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white cursor-pointer"
          >
            <UserPlus className="h-4 w-4" /> Create First Separate Pill Box
          </button>
        </div>
      ) : subView === "guide" ? (
        <PillBoxFillGuide
          title={`${activePerson.nickname}'s Pill Box`}
          subtitle="Separate pill box (not connected to your own health data)"
          includeAfternoon={activePerson.include_afternoon}
          rowOrder={rowOrder}
          compartmentMap={compartmentMap}
          onBack={() => setSubView("organizer")}
        />
      ) : (
        <div className="space-y-4">
          {/* Person Controls Toolbar */}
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
                Pill Box View
              </button>
              <button
                type="button"
                onClick={() => setSubView("setup")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  subView === "setup"
                    ? "bg-purple-600 border-purple-400 text-white"
                    : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                }`}
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Pills &amp; Setup ({personPills.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSubView("guide")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Fill Guide</span>
              </button>

              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/30 text-xs text-amber-100 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={activePerson.include_afternoon}
                  onChange={(e) => void handleToggleAfternoon(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-amber-400 text-amber-500 focus:ring-amber-400 cursor-pointer"
                />
                <span className="font-semibold">Include Afternoon (Yellow row)</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleClearPerson()}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 border border-white/10 text-[11px] font-semibold text-amber-200 cursor-pointer"
              >
                Clear all data for {activePerson.nickname}
              </button>
              <button
                type="button"
                onClick={() => void handleDeletePerson()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] font-semibold text-rose-200 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete {activePerson.nickname}</span>
              </button>
            </div>
          </div>

          {subView === "organizer" ? (
            <>
              <PillBoxOrganizer
                includeAfternoon={activePerson.include_afternoon}
                rowOrder={rowOrder}
                compartmentMap={compartmentMap}
                takenMap={takenMap}
                onToggleTaken={handleToggleTaken}
                onEditCompartment={(day, slot) => {
                  setDraftSlots(personSlots)
                  setDirtySlots(false)
                  setQuickSlotTarget({ day, slot })
                }}
              />

              {/* Quick Single-Slot Editor */}
              {quickSlotTarget && (
                <div className="rounded-xl bg-[#191d2b] border border-purple-500/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-white">
                      Edit {PILLBOX_DAYS[quickSlotTarget.day].full} — {quickSlotTarget.slot} ({activePerson.nickname})
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuickSlotTarget(null)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  {personPills.length === 0 ? (
                    <div className="text-xs text-slate-400 flex items-center gap-2">
                      <span>No pills added for {activePerson.nickname} yet.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickSlotTarget(null)
                          setSubView("setup")
                          openNewPillForm()
                        }}
                        className="text-purple-300 underline font-semibold cursor-pointer"
                      >
                        Add a pill
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {personPills.map((pill) => {
                        const checked = hasDraftSlot(
                          pill.id,
                          quickSlotTarget.day,
                          quickSlotTarget.slot
                        )
                        const existing = draftSlots.find(
                          (s) =>
                            s.other_pill_id === pill.id &&
                            s.day_of_week === quickSlotTarget.day &&
                            s.time_slot === quickSlotTarget.slot
                        )
                        return (
                          <div
                            key={pill.id}
                            className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/10"
                          >
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  toggleDraftSlot(pill, quickSlotTarget.day, quickSlotTarget.slot)
                                }
                                className="h-4 w-4 rounded border-gray-500 text-purple-600 cursor-pointer"
                              />
                              <PillSvg
                                shape={pill.shape}
                                primaryColor={pill.primary_color}
                                secondaryColor={pill.secondary_color}
                                size={22}
                              />
                              <span className="text-xs font-bold text-white">{pill.name}</span>
                              {pill.strength && (
                                <span className="text-xs text-slate-400">{pill.strength}</span>
                              )}
                            </label>
                            {checked && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] text-slate-400">Qty:</span>
                                <select
                                  value={existing?.quantity || pill.default_quantity || "1"}
                                  onChange={(e) =>
                                    updateDraftSlotQty(
                                      pill.id,
                                      quickSlotTarget.day,
                                      quickSlotTarget.slot,
                                      e.target.value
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
                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setQuickSlotTarget(null)}
                          className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingSlots}
                          onClick={() => void handleSaveSlots()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>{savingSlots ? "Saving..." : "Save Slot"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            /* SETUP VIEW FOR ANOTHER PERSON */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-white">
                    {activePerson.nickname}&apos;s Pills &amp; Weekly Placement
                  </h4>
                  <p className="text-xs text-slate-400">
                    Add pills manually, then toggle days and time slots below. Click Save Layout when done.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={openNewPillForm}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Pill
                  </button>
                  <button
                    type="button"
                    disabled={!dirtySlots || savingSlots}
                    onClick={() => void handleSaveSlots()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingSlots ? "Saving..." : "Save Layout"}</span>
                  </button>
                </div>
              </div>

              {/* Add / Edit Pill Form */}
              {pillFormOpen && (
                <form
                  onSubmit={handleSavePill}
                  className="p-4 rounded-xl bg-[#191d2b] border border-indigo-400/40 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold text-white">
                      {editingPillId ? "Edit Pill" : `Add Pill for ${activePerson.nickname}`}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPillFormOpen(false)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 uppercase mb-1 block">
                        Medication Name *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={pillName}
                        onChange={(e) => setPillName(e.target.value)}
                        placeholder="e.g., Vitamin D3"
                        className="w-full px-3 py-2 rounded-lg bg-[#252836] border border-white/15 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 uppercase mb-1 block">
                        Strength
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={pillStrength}
                        onChange={(e) => setPillStrength(e.target.value)}
                        placeholder="e.g., 1000 IU, 10mg"
                        className="w-full px-3 py-2 rounded-lg bg-[#252836] border border-white/15 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 uppercase mb-1 block">
                        Default Qty per Slot
                      </label>
                      <select
                        value={pillDefaultQty}
                        onChange={(e) => setPillDefaultQty(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#252836] border border-white/15 text-sm text-white"
                      >
                        {QUANTITY_PRESETS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <PillDesignPicker
                    shape={pillShape}
                    primaryColor={pillPrimaryColor}
                    secondaryColor={pillSecondaryColor}
                    imprint={pillImprint}
                    compact
                    onChange={(next) => {
                      setPillShape(next.shape)
                      setPillPrimaryColor(next.primaryColor)
                      setPillSecondaryColor(next.secondaryColor)
                      setPillImprint(next.imprint)
                    }}
                  />

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPillFormOpen(false)}
                      className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingPill}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{savingPill ? "Saving..." : editingPillId ? "Update Pill" : "Save Pill"}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Pills List + Slot Assignment Grid */}
              {personPills.length === 0 ? (
                <div className="text-center py-10 rounded-xl border border-dashed border-white/15 bg-white/[0.02] space-y-2">
                  <p className="text-sm font-semibold text-slate-300">
                    No pills added for {activePerson.nickname} yet
                  </p>
                  <button
                    type="button"
                    onClick={openNewPillForm}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add First Pill
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {personPills.map((pill) => {
                    const availableSlots: PillBoxTimeSlot[] = getVisibleRows(
                      activePerson.include_afternoon,
                      rowOrder
                    )
                    return (
                      <div
                        key={pill.id}
                        className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PillSvg
                              shape={pill.shape}
                              primaryColor={pill.primary_color}
                              secondaryColor={pill.secondary_color}
                              imprint={pill.imprint}
                              size={30}
                              showImprint
                            />
                            <div className="min-w-0">
                              <div
                                title={`${pill.name}${pill.strength ? ` ${pill.strength}` : ""}`}
                                className="text-sm font-bold text-white leading-snug line-clamp-2 break-words"
                              >
                                {pill.name}
                              </div>
                              <div className="text-xs text-slate-400">
                                {pill.strength || "No strength"} • Default Qty {pill.default_quantity}
                                {pill.imprint ? ` • ${pill.imprint}` : ""}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditPillForm(pill)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeletePill(pill)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-200 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" /> Remove
                            </button>
                          </div>
                        </div>

                        {/* Day x Slot toggles */}
                        <div className="space-y-2">
                          {availableSlots.map((slot) => (
                            <div
                              key={`${pill.id}-${slot}`}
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
                                const on = hasDraftSlot(pill.id, day.index, slot)
                                return (
                                  <button
                                    key={`${pill.id}-${slot}-${day.index}`}
                                    type="button"
                                    onClick={() => toggleDraftSlot(pill, day.index, slot)}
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
                                onClick={() => applyPillPresetDays(pill, [0, 1, 2, 3, 4, 5, 6], slot)}
                                className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 cursor-pointer"
                              >
                                Every day
                              </button>
                              <button
                                type="button"
                                onClick={() => applyPillPresetDays(pill, [1, 2, 3, 4, 5], slot)}
                                className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 cursor-pointer"
                              >
                                Weekdays
                              </button>
                            </div>
                          ))}
                        </div>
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
  )
}
