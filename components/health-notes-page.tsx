"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  FileText,
  Filter,
  HelpCircle,
  Pencil,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "./auth-provider"
import { HEALTH_LABELS } from "@/lib/health-labels"
import {
  DATE_TYPE_OPTIONS,
  HEALTH_NOTE_TYPES,
  compareOptionalDates,
  formatDateOnly,
  getTodayDateString,
  type HealthNote,
} from "./doctor-visit-hub/doctor-visit-types"
import {
  deleteHealthNote,
  fetchHealthNotes,
  getCachedItem,
  saveHealthNote,
} from "./doctor-visit-hub/doctor-visit-api"
import { SmartSelect } from "./health-ui/smart-select"
import { HealthTooltip } from "./health-ui/health-tooltip"
import { extractDoctorsFromRecords, extractFacilitiesFromRecords } from "./health-ui/health-field-helpers"
import { useHealthIssuesCache } from "./health-ui/health-issue-picker"
import { linkItemToIssue } from "@/lib/health-issues-api"
import { MarkdownView } from "./health-ui/markdown-view"
import { markdownToSafeHtml } from "@/lib/health-markdown"

const NOTES_EXPAND_KEY = "slh_my_notes_expand_v1"

const NOTE_TYPE_STYLES: Record<string, string> = {
  "Letter to a doctor": "bg-blue-500/20 text-blue-200 border-blue-400/40",
  "Symptom summary": "bg-amber-500/20 text-amber-200 border-amber-400/40",
  "Visit prep": "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  "After-visit note": "bg-violet-500/20 text-violet-200 border-violet-400/40",
  "Private note": "bg-slate-700/80 text-slate-200 border-slate-600",
}

export interface HealthNotesPageProps {
  sharedHealthRecords?: any[]
  initialOpenNew?: boolean
  initialNoteId?: string | null
  onOpenHelp?: (targetId?: string) => void
  onOpenInVisitHub?: () => void
  onNotesChanged?: (notes: HealthNote[]) => void
}

function isRecentlyAdded(note: HealthNote): boolean {
  const ts = note.created_at || note.updated_at
  if (!ts) return false
  const ms = Date.now() - new Date(ts).getTime()
  return ms >= 0 && ms < 1000 * 60 * 60 * 48 // 48h
}

export default function HealthNotesPage({
  sharedHealthRecords = [],
  initialOpenNew = false,
  initialNoteId = null,
  onOpenHelp,
  onOpenInVisitHub,
  onNotesChanged,
}: HealthNotesPageProps) {
  const { user } = useAuth()
  const userId = user?.id
  const { issues } = useHealthIssuesCache(userId)

  const [notes, setNotes] = useState<HealthNote[]>(() => getCachedItem<HealthNote[]>("notes", []))
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [typeChip, setTypeChip] = useState<string>("all")
  const [doctorFilter, setDoctorFilter] = useState("all")
  const [facilityFilter, setFacilityFilter] = useState("all")
  const [issueFilter, setIssueFilter] = useState("all")
  const [yearFilter, setYearFilter] = useState("all")
  const [givenFilter, setGivenFilter] = useState<"all" | "yes" | "no">("all")
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "title">("newest")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [highlightedId, setHighlightedId] = useState<string | null>(initialNoteId || null)

  // Modal state
  const [modalOpen, setModalOpen] = useState(false)
  const [editingNote, setEditingNote] = useState<HealthNote | null>(null)
  const [formTitle, setFormTitle] = useState("")
  const [formText, setFormText] = useState("")
  const [formType, setFormType] = useState<string>("Private note")
  const [formDate, setFormDate] = useState<string>(getTodayDateString())
  const [formDateType, setFormDateType] = useState<string>("Date written")
  const [formDoctor, setFormDoctor] = useState("")
  const [formFacility, setFormFacility] = useState("")
  const [formIssueId, setFormIssueId] = useState("")
  const [formTags, setFormTags] = useState("")
  const [formGiven, setFormGiven] = useState(false)
  const [formGivenDate, setFormGivenDate] = useState("")
  const [saving, setSaving] = useState(false)

  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({})

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NOTES_EXPAND_KEY)
      if (raw) setExpanded(JSON.parse(raw))
    } catch {}
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchHealthNotes(userId)
      .then((list) => {
        if (!active) return
        setNotes(list)
        onNotesChanged?.(list)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  useEffect(() => {
    if (initialOpenNew) openNew()
  }, [initialOpenNew])

  useEffect(() => {
    if (initialNoteId) {
      setHighlightedId(initialNoteId)
      setExpanded((prev) => ({ ...prev, [initialNoteId]: true }))
      setTimeout(() => {
        cardRefs.current[initialNoteId]?.scrollIntoView({ behavior: "smooth", block: "center" })
      }, 150)
    }
  }, [initialNoteId, notes.length])

  const doctors = useMemo(() => extractDoctorsFromRecords(sharedHealthRecords), [sharedHealthRecords])
  const facilities = useMemo(() => extractFacilitiesFromRecords(sharedHealthRecords), [sharedHealthRecords])

  const doctorOptions = useMemo(() => {
    const s = new Set<string>(doctors.map((d) => d.name).filter(Boolean))
    notes.forEach((n) => {
      if (n.doctor_name) s.add(n.doctor_name)
    })
    return Array.from(s).sort()
  }, [doctors, notes])

  const facilityOptions = useMemo(() => {
    const s = new Set<string>(facilities.map((f) => f.name).filter(Boolean))
    notes.forEach((n) => {
      if (n.facility_name) s.add(n.facility_name)
    })
    return Array.from(s).sort()
  }, [facilities, notes])

  const noteTypeOptions = useMemo(() => {
    const s = new Set<string>(HEALTH_NOTE_TYPES)
    notes.forEach((n) => {
      if (n.note_type) s.add(n.note_type)
    })
    return Array.from(s)
  }, [notes])

  const years = useMemo(() => {
    const s = new Set<string>()
    notes.forEach((n) => {
      const y = (n.date || n.created_at || "").slice(0, 4)
      if (/^\d{4}$/.test(y)) s.add(y)
    })
    return Array.from(s).sort((a, b) => b.localeCompare(a))
  }, [notes])

  const persistExpanded = (next: Record<string, boolean>) => {
    setExpanded(next)
    try {
      localStorage.setItem(NOTES_EXPAND_KEY, JSON.stringify(next))
    } catch {}
  }

  const isExpanded = (id: string) => (id in expanded ? expanded[id] : true)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return [...notes]
      .filter((n) => {
        if (typeChip !== "all" && (n.note_type || "Private note") !== typeChip) return false
        if (doctorFilter !== "all" && (n.doctor_name || "") !== doctorFilter) return false
        if (facilityFilter !== "all" && (n.facility_name || "") !== facilityFilter) return false
        if (issueFilter !== "all" && (n.issue_id || "") !== issueFilter) return false
        if (yearFilter !== "all" && !(n.date || n.created_at || "").startsWith(yearFilter)) return false
        if (givenFilter === "yes" && !n.given_to_doctor) return false
        if (givenFilter === "no" && n.given_to_doctor) return false
        if (q) {
          const hay = [
            n.title,
            n.text,
            n.doctor_name || "",
            n.facility_name || "",
            n.note_type || "",
            ...(Array.isArray(n.tags) ? n.tags : []),
          ]
            .join(" ")
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortBy === "title") return (a.title || "").localeCompare(b.title || "")
        const order = sortBy === "oldest" ? "oldest" : "newest"
        const cmp = compareOptionalDates(a.date || a.created_at?.slice(0, 10), b.date || b.created_at?.slice(0, 10), order)
        if (cmp !== 0) return cmp
        return (b.created_at || "").localeCompare(a.created_at || "")
      })
  }, [notes, search, typeChip, doctorFilter, facilityFilter, issueFilter, yearFilter, givenFilter, sortBy])

  const openNew = () => {
    setEditingNote(null)
    setFormTitle("")
    setFormText("")
    setFormType("Private note")
    setFormDate(getTodayDateString())
    setFormDateType("Date written")
    setFormDoctor("")
    setFormFacility("")
    setFormIssueId("")
    setFormTags("")
    setFormGiven(false)
    setFormGivenDate("")
    setModalOpen(true)
  }

  const openEdit = (note: HealthNote) => {
    setEditingNote(note)
    setFormTitle(note.title || "")
    setFormText(note.text || "")
    setFormType(note.note_type || "Private note")
    setFormDate(note.date || getTodayDateString())
    setFormDateType(note.date_type || "Date written")
    setFormDoctor(note.doctor_name || "")
    setFormFacility(note.facility_name || "")
    setFormIssueId(note.issue_id || "")
    setFormTags(Array.isArray(note.tags) ? note.tags.join(", ") : "")
    setFormGiven(Boolean(note.given_to_doctor))
    setFormGivenDate(note.given_date || "")
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formTitle.trim() && !formText.trim()) {
      toast.error("Add a title or some note text")
      return
    }
    setSaving(true)
    try {
      const matchedDoc = doctors.find((d) => d.name === formDoctor)
      const matchedFac = facilities.find((f) => f.name === formFacility)
      const tags = formTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
      const saved = await saveHealthNote(
        {
          id: editingNote?.id,
          title: formTitle.trim() || "Untitled note",
          text: formText,
          note_type: formType || "Private note",
          tags,
          issue_id: formIssueId || null,
          date: formDate || null,
          date_type: formDateType || "Date written",
          doctor_id: matchedDoc?.id || editingNote?.doctor_id || null,
          doctor_name: formDoctor.trim(),
          facility_id: matchedFac?.id || editingNote?.facility_id || null,
          facility_name: formFacility.trim(),
          given_to_doctor: formGiven,
          given_date: formGiven ? formGivenDate || getTodayDateString() : null,
          created_at: editingNote?.created_at,
        },
        userId
      )

      if (formIssueId && userId) {
        try {
          await linkItemToIssue(userId, formIssueId, "note", saved.id)
        } catch {}
      }

      setNotes((prev) => {
        const exists = prev.some((n) => n.id === saved.id)
        const next = exists ? prev.map((n) => (n.id === saved.id ? saved : n)) : [saved, ...prev]
        onNotesChanged?.(next)
        return next
      })
      setModalOpen(false)
      setHighlightedId(saved.id)
      persistExpanded({ ...expanded, [saved.id]: true })
      setTimeout(() => {
        cardRefs.current[saved.id]?.scrollIntoView({ behavior: "smooth", block: "center" })
      }, 100)
      toast.success("Note saved. Open it", {
        action: {
          label: "Open",
          onClick: () => {
            persistExpanded({ ...expanded, [saved.id]: true })
            cardRefs.current[saved.id]?.scrollIntoView({ behavior: "smooth", block: "center" })
          },
        },
      })
    } catch (err: any) {
      toast.error(err?.message || "Could not save note")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (note: HealthNote) => {
    if (!window.confirm(`Delete "${note.title || "this note"}"?`)) return
    await deleteHealthNote(note.id, userId)
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== note.id)
      onNotesChanged?.(next)
      return next
    })
    toast.success("Note deleted")
  }

  const handlePrint = (single?: HealthNote) => {
    const items = single ? [single] : filtered
    const win = window.open("", "_blank")
    if (!win) {
      toast.error("Pop-up blocked. Allow pop-ups to print / save PDF.")
      return
    }
    const body = items
      .map(
        (n) => `
      <section style="margin-bottom:20px;padding-bottom:14px;border-bottom:1px solid #d1d5db;">
        <h2 style="margin:0 0 4px;font-size:16px;">${(n.title || "Untitled").replace(/</g, "&lt;")}</h2>
        <div style="font-size:11px;color:#4b5563;margin-bottom:8px;">
          ${n.note_type ? `<strong>${n.note_type}</strong> · ` : ""}
          ${formatDateOnly(n.date)}
          ${n.doctor_name ? ` · Doctor: ${n.doctor_name}` : ""}
          ${n.facility_name ? ` · Facility: ${n.facility_name}` : ""}
          ${n.given_to_doctor ? ` · Given to doctor${n.given_date ? ` (${formatDateOnly(n.given_date)})` : ""}` : ""}
        </div>
        <div style="font-size:13px;color:#111827;">${markdownToSafeHtml(n.text)}</div>
      </section>`
      )
      .join("")
    win.document.write(`<!doctype html><html><head><title>${HEALTH_LABELS.MY_NOTES}</title>
      <style>body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111827;max-width:800px;margin:0 auto;}@media print{button{display:none;}}</style>
      </head><body>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h1 style="margin:0;font-size:20px;">${HEALTH_LABELS.MY_NOTES}</h1>
        <button onclick="window.print()" style="padding:6px 12px;cursor:pointer;">Print / Save PDF</button>
      </div>
      ${body || "<p>No notes.</p>"}
      </body></html>`)
    win.document.close()
  }

  const allExpanded = filtered.length > 0 && filtered.every((n) => isExpanded(n.id))
  const toggleAll = () => {
    const nextVal = !allExpanded
    const next: Record<string, boolean> = { ...expanded }
    filtered.forEach((n) => (next[n.id] = nextVal))
    persistExpanded(next)
  }

  const activeFilterCount =
    (doctorFilter !== "all" ? 1 : 0) +
    (facilityFilter !== "all" ? 1 : 0) +
    (issueFilter !== "all" ? 1 : 0) +
    (yearFilter !== "all" ? 1 : 0) +
    (givenFilter !== "all" ? 1 : 0)

  return (
    <div className="px-3 md:px-6 pb-10 space-y-4">
      {/* Header */}
      <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-400" />
            <h1 className="text-xl md:text-2xl font-black text-white">{HEALTH_LABELS.MY_NOTES}</h1>
            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-[11px] font-bold text-blue-200">
              {filtered.length}
            </span>
            {onOpenHelp && (
              <HealthTooltip content="How My Notes works">
                <button
                  type="button"
                  onClick={() => onOpenHelp("health:notes-letters-referrals-questions-summary")}
                  aria-label="Help for My Notes"
                  className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{HEALTH_LABELS.MY_NOTES_SUBTITLE}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenInVisitHub && (
            <HealthTooltip content="Open notes inside Doctor Visit Hub">
              <button
                type="button"
                onClick={onOpenInVisitHub}
                className="h-9 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Visit Hub</span>
              </button>
            </HealthTooltip>
          )}
          <HealthTooltip content="Print or save visible notes as PDF">
            <button
              type="button"
              onClick={() => handlePrint()}
              className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Print / PDF</span>
            </button>
          </HealthTooltip>
          <HealthTooltip content="Create a new health note">
            <button
              type="button"
              onClick={openNew}
              className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer shadow-lg shadow-blue-500/20"
            >
              <Plus className="h-4 w-4" />
              <span>New note</span>
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Search + Note Type Chips + Filter toggle + Sort + Expand/Collapse */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, text, doctor, tags..."
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              filtersOpen || activeFilterCount > 0
                ? "bg-blue-500/20 border-blue-400/40 text-blue-200"
                : "bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white"
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
          </button>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            aria-label="Sort notes"
            className="h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-xs font-bold text-slate-200"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title A–Z</option>
          </select>

          <button
            type="button"
            onClick={toggleAll}
            className="h-9 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
          >
            {allExpanded ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{allExpanded ? "Collapse all" : "Expand all"}</span>
          </button>
        </div>

        {/* Note type chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setTypeChip("all")}
            className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 border cursor-pointer transition-colors ${
              typeChip === "all"
                ? "bg-blue-600 border-blue-500 text-white"
                : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
            }`}
          >
            All ({notes.length})
          </button>
          {noteTypeOptions.map((t) => {
            const count = notes.filter((n) => (n.note_type || "Private note") === t).length
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTypeChip(t === typeChip ? "all" : t)}
                className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 border cursor-pointer transition-colors ${
                  typeChip === t
                    ? "bg-blue-600 border-blue-500 text-white"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
                }`}
              >
                {t} ({count})
              </button>
            )
          })}
        </div>

        {/* Expandable filter bar */}
        {filtersOpen && (
          <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Doctor</label>
              <select
                value={doctorFilter}
                onChange={(e) => setDoctorFilter(e.target.value)}
                className="w-full h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                <option value="all">All doctors</option>
                {doctorOptions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Facility</label>
              <select
                value={facilityFilter}
                onChange={(e) => setFacilityFilter(e.target.value)}
                className="w-full h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                <option value="all">All facilities</option>
                {facilityOptions.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Health Issue</label>
              <select
                value={issueFilter}
                onChange={(e) => setIssueFilter(e.target.value)}
                className="w-full h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                <option value="all">All issues</option>
                {issues.map((iss) => (
                  <option key={iss.id} value={iss.id}>{iss.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Year</label>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="w-full h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                <option value="all">All years</option>
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Given to doctor</label>
              <select
                value={givenFilter}
                onChange={(e) => setGivenFilter(e.target.value as any)}
                className="w-full h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                <option value="all">Any</option>
                <option value="yes">Given to doctor</option>
                <option value="no">Not given yet</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Notes list */}
      {loading && notes.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-400">Loading notes...</div>
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 text-center space-y-2">
          <FileText className="h-8 w-8 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-300">No notes match your filters.</p>
          <button
            type="button"
            onClick={openNew}
            className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Write a note
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((note) => {
            const open = isExpanded(note.id)
            const typeLabel = note.note_type || "Private note"
            const badgeStyle = NOTE_TYPE_STYLES[typeLabel] || NOTE_TYPE_STYLES["Private note"]
            const linkedIssue = note.issue_id ? issues.find((i) => i.id === note.issue_id) : null
            const isHi = highlightedId === note.id

            return (
              <div
                key={note.id}
                ref={(el) => {
                  cardRefs.current[note.id] = el
                }}
                className={`rounded-2xl bg-slate-900 border transition-all ${
                  isHi ? "border-amber-400 ring-2 ring-amber-400/40" : "border-slate-800 hover:border-slate-700"
                }`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => persistExpanded({ ...expanded, [note.id]: !open })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      persistExpanded({ ...expanded, [note.id]: !open })
                    }
                  }}
                  className="p-3.5 sm:p-4 flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm sm:text-base font-black text-white break-words">
                        {note.title || "Untitled note"}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeStyle}`}>
                        {typeLabel}
                      </span>
                      {isRecentlyAdded(note) && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold inline-flex items-center gap-1">
                          <Sparkles className="h-2.5 w-2.5" /> Recently added
                        </span>
                      )}
                      {note.given_to_doctor && (
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[10px] font-bold inline-flex items-center gap-1">
                          <Check className="h-2.5 w-2.5" /> Given{note.given_date ? ` ${formatDateOnly(note.given_date)}` : ""}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {formatDateOnly(note.date)}
                      </span>
                      {note.doctor_name && <span className="text-sky-300">Dr: {note.doctor_name}</span>}
                      {note.facility_name && <span>{note.facility_name}</span>}
                      {linkedIssue && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-violet-200 text-[10px]">
                          Issue: {linkedIssue.title}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <HealthTooltip content="Print / PDF this note">
                      <button
                        type="button"
                        onClick={() => handlePrint(note)}
                        aria-label="Print note"
                        className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Edit note">
                      <button
                        type="button"
                        onClick={() => openEdit(note)}
                        aria-label="Edit note"
                        className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-blue-500/20 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Delete note">
                      <button
                        type="button"
                        onClick={() => handleDelete(note)}
                        aria-label="Delete note"
                        className="h-8 w-8 rounded-lg bg-rose-950/50 hover:bg-rose-500/25 text-rose-300 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </HealthTooltip>
                    <button
                      type="button"
                      onClick={() => persistExpanded({ ...expanded, [note.id]: !open })}
                      aria-label={open ? "Collapse note" : "Expand note"}
                      className="h-8 w-8 rounded-lg hover:bg-white/10 text-slate-400 inline-flex items-center justify-center cursor-pointer"
                    >
                      {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-2">
                    <MarkdownView content={note.text} className="text-xs sm:text-sm" />
                    {Array.isArray(note.tags) && note.tags.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        {note.tags.map((tag) => (
                          <span key={tag} className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* New / Edit Note Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl text-white">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-[#0d111a] z-10">
              <h3 className="text-base font-black flex items-center gap-2">
                <FileText className="h-4 w-4 text-blue-400" />
                <span>{editingNote ? "Edit Note" : "New Note"}</span>
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-8 w-8 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">Title</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Pre-visit symptom notes for Dr. Smith"
                  className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Note type</label>
                  <SmartSelect
                    fieldKey="noteType"
                    value={formType}
                    onChange={setFormType}
                    defaults={[...HEALTH_NOTE_TYPES]}
                    previousValues={noteTypeOptions}
                    placeholder="Select note type..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Date</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Date type</label>
                  <SmartSelect
                    fieldKey="dateType"
                    value={formDateType}
                    onChange={setFormDateType}
                    defaults={[...DATE_TYPE_OPTIONS]}
                    placeholder="Date type..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Doctor</label>
                  <SmartSelect
                    fieldKey="doctor"
                    value={formDoctor}
                    onChange={setFormDoctor}
                    previousValues={doctorOptions}
                    placeholder="Optional doctor..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Facility</label>
                  <SmartSelect
                    fieldKey="facility"
                    value={formFacility}
                    onChange={setFormFacility}
                    previousValues={facilityOptions}
                    placeholder="Optional facility..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Health Issue</label>
                  <select
                    value={formIssueId}
                    onChange={(e) => setFormIssueId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="">None</option>
                    {issues.map((iss) => (
                      <option key={iss.id} value={iss.id}>{iss.title}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">Tags (comma-separated)</label>
                <input
                  type="text"
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder="e.g. follow-up, skin, labs"
                  className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">Note text</label>
                <textarea
                  rows={8}
                  value={formText}
                  onChange={(e) => setFormText(e.target.value)}
                  placeholder="Write your note, letter, or visit prep details..."
                  className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-blue-500 leading-relaxed"
                />
              </div>

              <div className="flex items-center gap-4 flex-wrap pt-1">
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formGiven}
                    onChange={(e) => {
                      setFormGiven(e.target.checked)
                      if (e.target.checked && !formGivenDate) setFormGivenDate(getTodayDateString())
                    }}
                    className="accent-emerald-500"
                  />
                  <span>Given to doctor</span>
                </label>
                {formGiven && (
                  <input
                    type="date"
                    value={formGivenDate}
                    onChange={(e) => setFormGivenDate(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black cursor-pointer disabled:opacity-60"
                >
                  {saving ? "Saving..." : editingNote ? "Save Changes" : "Save Note"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
