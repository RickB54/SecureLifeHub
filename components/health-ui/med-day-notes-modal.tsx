"use client"

import React, { useState, useMemo, useEffect } from "react"
import { StickyNote, Plus, Pencil, Trash2, X, Search, Lock, Pill, Calendar } from "lucide-react"
import { toast } from "sonner"
import type { MedDayNote } from "@/lib/med-day-notes"
import { formatMedDateOnly } from "@/lib/medication-export"
import { HealthTooltip } from "./health-tooltip"

interface MedDayNotesModalProps {
  isOpen: boolean
  onClose: () => void
  notes: MedDayNote[]
  medications: any[]
  periodStartStr: string
  periodEndStr: string
  initialDateStr?: string | null
  initialEditingNote?: MedDayNote | null
  startCreating?: boolean
  missingTable?: boolean
  isLocked?: boolean
  onCreateNote: (payload: {
    note_date: string
    title: string
    text: string
    medication_ids: string[]
    private: boolean
  }) => Promise<MedDayNote | null>
  onUpdateNote: (
    noteId: string,
    payload: {
      note_date: string
      title: string
      text: string
      medication_ids: string[]
      private: boolean
    }
  ) => Promise<MedDayNote | null>
  onDeleteNote: (noteId: string) => Promise<boolean>
}

export function MedDayNotesModal({
  isOpen,
  onClose,
  notes,
  medications,
  periodStartStr,
  periodEndStr,
  initialDateStr,
  initialEditingNote,
  startCreating = false,
  missingTable = false,
  isLocked = false,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}: MedDayNotesModalProps) {
  const [search, setSearch] = useState("")
  const [filterStart, setFilterStart] = useState(periodStartStr)
  const [filterEnd, setFilterEnd] = useState(periodEndStr)
  const [filterMedId, setFilterMedId] = useState<string>("all")

  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formDate, setFormDate] = useState("")
  const [formTitle, setFormTitle] = useState("")
  const [formText, setFormText] = useState("")
  const [formMedIds, setFormMedIds] = useState<string[]>([])
  const [formPrivate, setFormPrivate] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setFilterStart(periodStartStr)
    setFilterEnd(periodEndStr)
    if (initialEditingNote) {
      setEditingId(initialEditingNote.id)
      setFormDate(initialEditingNote.note_date)
      setFormTitle(initialEditingNote.title)
      setFormText(initialEditingNote.text)
      setFormMedIds(initialEditingNote.medication_ids || [])
      setFormPrivate(Boolean(initialEditingNote.private))
      setFormOpen(true)
    } else if (startCreating) {
      setEditingId(null)
      setFormDate(initialDateStr || periodStartStr)
      setFormTitle("")
      setFormText("")
      setFormMedIds([])
      setFormPrivate(false)
      setFormOpen(true)
    } else {
      setFormOpen(false)
      setEditingId(null)
    }
  }, [isOpen, periodStartStr, periodEndStr, initialDateStr, initialEditingNote, startCreating])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen, onClose])

  const medById = useMemo(() => {
    const m = new Map<string, any>()
    for (const item of medications) {
      if (item?.id) m.set(item.id, item)
    }
    return m
  }, [medications])

  const filteredNotes = useMemo(() => {
    if (isLocked) return []
    const q = search.trim().toLowerCase()
    return notes.filter((n) => {
      if (filterStart && n.note_date < filterStart) return false
      if (filterEnd && n.note_date > filterEnd) return false
      if (filterMedId !== "all" && !(n.medication_ids || []).includes(filterMedId)) return false
      if (!q) return true
      const linkedNames = (n.medication_ids || [])
        .map((id) => String(medById.get(id)?.title || ""))
        .join(" ")
        .toLowerCase()
      return (
        n.title.toLowerCase().includes(q) ||
        n.text.toLowerCase().includes(q) ||
        n.note_date.includes(q) ||
        linkedNames.includes(q)
      )
    })
  }, [notes, filterStart, filterEnd, filterMedId, search, medById, isLocked])

  if (!isOpen) return null

  const openNewForm = (dateOverride?: string) => {
    setEditingId(null)
    setFormDate(dateOverride || initialDateStr || periodStartStr)
    setFormTitle("")
    setFormText("")
    setFormMedIds([])
    setFormPrivate(false)
    setFormOpen(true)
  }

  const openEditForm = (n: MedDayNote) => {
    setEditingId(n.id)
    setFormDate(n.note_date)
    setFormTitle(n.title)
    setFormText(n.text)
    setFormMedIds(n.medication_ids || [])
    setFormPrivate(Boolean(n.private))
    setFormOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formDate) {
      toast.error("Please select a note date")
      return
    }
    if (!formTitle.trim() && !formText.trim()) {
      toast.error("Please enter a title or note text")
      return
    }
    setBusy(true)
    try {
      const payload = {
        note_date: formDate,
        title: formTitle.trim(),
        text: formText.trim(),
        medication_ids: formMedIds,
        private: formPrivate,
      }
      const saved = editingId
        ? await onUpdateNote(editingId, payload)
        : await onCreateNote(payload)
      if (saved) {
        setFormOpen(false)
        setEditingId(null)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[135] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Medication Day Notes"
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto custom-scrollbar bg-[#18181b] border border-white/15 rounded-2xl p-4 sm:p-5 shadow-2xl text-white space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-amber-200 flex items-center gap-2">
              <StickyNote className="h-5 w-5 text-amber-400" />
              <span>Day Notes ({filteredNotes.length})</span>
            </h3>
            <p className="text-[11px] text-gray-400">
              Journal notes by day, optionally tagged with medications
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!isLocked && (
              <HealthTooltip content="Create a new day note">
                <button
                  type="button"
                  onClick={() => openNewForm()}
                  className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add note
                </button>
              </HealthTooltip>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close day notes"
              className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {isLocked ? (
          <div className="p-6 rounded-xl bg-black/40 border border-white/10 text-center space-y-2 text-xs text-gray-300">
            <Lock className="h-6 w-6 text-amber-400 mx-auto" />
            <p>Vault / App PIN Lock is active. Unlock to view or edit day notes.</p>
          </div>
        ) : (
          <>
            {missingTable && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
                The <code className="font-mono">med_day_notes</code> table is not created in Supabase yet. Run the SQL migration to save day notes across devices.
              </div>
            )}

            {/* Add / Edit Form */}
            {formOpen && (
              <form
                onSubmit={handleSave}
                className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/35 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-200">
                    {editingId ? "Edit Day Note" : "New Day Note"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false)
                      setEditingId(null)
                    }}
                    className="text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold uppercase text-gray-400 block mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#242429] border border-white/15 text-white text-xs"
                      style={{ colorScheme: "dark" }}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold uppercase text-gray-400 block mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Short summary (e.g., Tiredness after dose)"
                      className="w-full h-9 px-3 rounded-lg bg-[#242429] border border-white/15 text-white text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase text-gray-400 block mb-1">
                    Note Text
                  </label>
                  <textarea
                    rows={3}
                    value={formText}
                    onChange={(e) => setFormText(e.target.value)}
                    placeholder="Write details about symptoms, side effects, doctor guidance, or how the day went..."
                    className="w-full px-3 py-2 rounded-lg bg-[#242429] border border-white/15 text-white text-xs resize-y"
                  />
                </div>

                {medications.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase text-gray-400 block">
                      Tag Medications (Optional)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {medications.map((m) => {
                        const selected = formMedIds.includes(m.id)
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setFormMedIds((prev) =>
                                selected ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                              )
                            }
                            className={`px-2 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                              selected
                                ? "bg-purple-600/35 border-purple-400 text-white"
                                : "bg-black/30 border-white/10 text-gray-300 hover:bg-white/10"
                            }`}
                          >
                            <Pill className="h-3 w-3 shrink-0" />
                            <span>{m.title}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <HealthTooltip content="Private day notes are excluded from PDFs and printouts unless 'Include private notes' is checked">
                    <label className="inline-flex items-center gap-2 text-xs text-gray-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={formPrivate}
                        onChange={(e) => setFormPrivate(e.target.checked)}
                        className="rounded border-gray-600 text-amber-500 focus:ring-0"
                      />
                      <Lock className="h-3.5 w-3.5 text-amber-300" />
                      <span>Private note (hidden from default exports)</span>
                    </label>
                  </HealthTooltip>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormOpen(false)
                        setEditingId(null)
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                    >
                      {busy ? "Saving..." : editingId ? "Save Changes" : "Save Note"}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Search & Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <div className="relative sm:col-span-2">
                <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search notes..."
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#242429] border border-white/10 text-white text-xs"
                />
              </div>
              <select
                aria-label="Filter notes by medication"
                value={filterMedId}
                onChange={(e) => setFilterMedId(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-[#242429] border border-white/10 text-white text-xs"
              >
                <option value="all">All medications</option>
                {medications.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setFilterStart("")
                  setFilterEnd("")
                  setFilterMedId("all")
                  setSearch("")
                }}
                className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 text-xs font-semibold cursor-pointer"
              >
                Show all dates
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-400">
              <Calendar className="h-3.5 w-3.5 text-gray-400" />
              <span>Date range:</span>
              <input
                type="date"
                aria-label="Notes filter start date"
                value={filterStart}
                onChange={(e) => setFilterStart(e.target.value)}
                className="h-7 px-2 rounded bg-[#242429] border border-white/10 text-white text-[11px]"
                style={{ colorScheme: "dark" }}
              />
              <span>to</span>
              <input
                type="date"
                aria-label="Notes filter end date"
                value={filterEnd}
                onChange={(e) => setFilterEnd(e.target.value)}
                className="h-7 px-2 rounded bg-[#242429] border border-white/10 text-white text-[11px]"
                style={{ colorScheme: "dark" }}
              />
            </div>

            {/* Notes List */}
            {filteredNotes.length === 0 ? (
              <div className="p-6 rounded-xl bg-black/25 border border-white/10 text-center text-xs text-gray-400">
                No day notes match the selected period or filters.
              </div>
            ) : (
              <div className="space-y-2 max-h-[42vh] overflow-y-auto pr-1 custom-scrollbar">
                {filteredNotes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-200 font-bold text-[10px]">
                            {formatMedDateOnly(n.note_date)}
                          </span>
                          {n.private && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/35 text-purple-200 text-[10px] font-semibold inline-flex items-center gap-1">
                              <Lock className="h-2.5 w-2.5" /> Private
                            </span>
                          )}
                          {n.title && (
                            <span className="font-bold text-white truncate">{n.title}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <HealthTooltip content="Edit note">
                          <button
                            type="button"
                            onClick={() => openEditForm(n)}
                            aria-label="Edit day note"
                            className="p-1.5 rounded-lg hover:bg-blue-500/20 text-gray-400 hover:text-blue-300 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>
                        <HealthTooltip content="Delete note">
                          <button
                            type="button"
                            onClick={async () => {
                              if (confirm("Delete this day note?")) {
                                await onDeleteNote(n.id)
                              }
                            }}
                            aria-label="Delete day note"
                            className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>
                      </div>
                    </div>

                    {n.text && (
                      <p className="text-gray-200 whitespace-pre-wrap leading-relaxed">{n.text}</p>
                    )}

                    {(n.medication_ids || []).length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {n.medication_ids.map((mid) => {
                          const m = medById.get(mid)
                          if (!m) return null
                          return (
                            <span
                              key={`${n.id}-${mid}`}
                              className="px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-200 text-[10px] font-semibold inline-flex items-center gap-1"
                            >
                              <Pill className="h-2.5 w-2.5" />
                              {m.title}
                            </span>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
