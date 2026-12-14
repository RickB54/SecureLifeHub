"use client"

import React, { useState } from "react"
import {
  ArrowLeft,
  Edit,
  Pencil,
  Plus,
  Pill,
  Clock,
  Calendar,
  User,
  Shield,
  AlertCircle,
  FileText,
  Sparkles,
  Check,
  X,
  ExternalLink,
  Trash2,
  Printer,
  FileDown,
  Copy,
  StickyNote,
} from "lucide-react"
import type { DoctorOption, FacilityOption } from "./health-field-helpers"
import { HealthTooltip } from "./health-tooltip"
import { SmartSelect } from "./smart-select"
import { MedDoseNotePromptBar, type PendingDoseNoteContext } from "./med-dose-note-editor"
import type { PillCountEstimate } from "@/lib/pill-count"
import {
  UNCATEGORIZED_MED_CATEGORY,
  extractNormalizedMedicationData,
  type LabelValueField,
} from "@/lib/medication-export"

interface MedicationDetailViewProps {
  medication: any
  doctors: DoctorOption[]
  facilities?: FacilityOption[]
  pillIcon: React.ReactNode
  isTracked: boolean
  isLowStock: boolean
  pillEstimate?: PillCountEstimate | null
  currentDose: string
  onBack: () => void
  onEdit: () => void
  onDuplicate?: () => void
  onAddToPillBox?: () => void
  onRefill?: () => void
  onExport?: () => void
  onLookupDrug?: (name: string, genericName?: string) => void
  onOpenDoctors?: () => void
  onDeleteLogEntry?: (logType: "taken" | "skipped", index: number) => void
  onEditLogEntry?: (
    logType: "taken" | "skipped",
    index: number,
    newIsoTimestamp: string,
    reason?: string,
    note?: string
  ) => void | Promise<void>
  onAddLogEntry?: (
    logType: "taken" | "skipped",
    isoTimestamp: string,
    reason?: string,
    note?: string
  ) => number | void | Promise<number | void>
  previousReasons?: string[]
  interactionWarnings?: Array<{
    text: string
    excerpt: string
    reviewedAt?: string
    reviewedNote?: string
  }>
}

function toLocalDateTimeInputValue(isoOrDate?: string | Date): string {
  const d = isoOrDate ? new Date(isoOrDate) : new Date()
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function DetailRow({ label, value }: { label: string; value?: React.ReactNode }) {
  if (value === undefined || value === null || value === "") return null
  return (
    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 py-2 border-b border-white/5 last:border-b-0">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 shrink-0">
        {label}
      </span>
      <span className="text-sm text-gray-100 sm:text-right break-words whitespace-pre-wrap">{value}</span>
    </div>
  )
}

function renderFieldRows(
  rows: LabelValueField[],
  overrideRender?: Partial<Record<string, React.ReactNode>>
) {
  return rows.map((row) => (
    <DetailRow
      key={row.key}
      label={row.label}
      value={overrideRender && row.key in overrideRender ? overrideRender[row.key] : row.value}
    />
  ))
}

export default function MedicationDetailView({
  medication,
  doctors,
  facilities = [],
  pillIcon,
  onBack,
  onEdit,
  onDuplicate,
  onAddToPillBox,
  onRefill,
  onExport,
  onLookupDrug,
  onOpenDoctors,
  onDeleteLogEntry,
  onEditLogEntry,
  onAddLogEntry,
  previousReasons = [],
  interactionWarnings = [],
}: MedicationDetailViewProps) {
  // Single shared source of fields (identical to Full Details & Quick Reference export)
  const data = extractNormalizedMedicationData(medication, doctors, facilities)
  const safetyList = data.safetyRows(true)

  // Inline edit & add-past-dose state for Adherence Log
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editDateTime, setEditDateTime] = useState<string>("")
  const [editReason, setEditReason] = useState<string>("")
  const [editNote, setEditNote] = useState<string>("")
  const [pendingNotePrompt, setPendingNotePrompt] = useState<PendingDoseNoteContext | null>(null)
  const [addingDose, setAddingDose] = useState(false)
  const [newDoseType, setNewDoseType] = useState<"taken" | "skipped">("taken")
  const [newDoseDateTime, setNewDoseDateTime] = useState<string>("")

  return (
    <div className="fixed inset-0 z-[100] bg-[#121212] text-white flex flex-col overflow-hidden">
      {/* Sticky Compact Header */}
      <header className="sticky top-0 z-10 bg-[#181818]/95 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <HealthTooltip content="Back to Medications list">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
        </HealthTooltip>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {onExport && (
            <>
              <HealthTooltip content="Print this medication">
                <button
                  type="button"
                  onClick={onExport}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                  aria-label="Print medication"
                >
                  <Printer className="h-4 w-4" />
                </button>
              </HealthTooltip>
              <HealthTooltip content="Export PDF or copy plain text for this medication">
                <button
                  type="button"
                  onClick={onExport}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                  aria-label="Export PDF"
                >
                  <FileDown className="h-4 w-4" />
                </button>
              </HealthTooltip>
            </>
          )}
          {onLookupDrug && (
            <HealthTooltip content="Look up official FDA & DailyMed drug label (uses, side effects, warnings, and interactions)">
              <button
                type="button"
                onClick={() => onLookupDrug(data.name, data.genericName)}
                aria-label="Look up official FDA Drug Info"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/25 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Med Info</span>
              </button>
            </HealthTooltip>
          )}
          {onAddToPillBox && (
            <HealthTooltip content="Place this medication into your weekly Pill Box (choose days, slots, and quantity)">
              <button
                type="button"
                onClick={onAddToPillBox}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Pill className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Add to Pill Box</span>
              </button>
            </HealthTooltip>
          )}
          {onDuplicate && (
            <HealthTooltip content="Duplicate this medication to create another entry you can customize without changing the original">
              <button
                type="button"
                onClick={onDuplicate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Duplicate</span>
              </button>
            </HealthTooltip>
          )}
          <HealthTooltip content="Edit medication fields, category, schedule, or pill count">
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Edit className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
          </HealthTooltip>
          <HealthTooltip content="Close detail view">
            <button
              type="button"
              onClick={onBack}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </HealthTooltip>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Top Identity Strip */}
          <section className="rounded-xl bg-[#1a1a1a] border border-white/10 p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
              {pillIcon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-white truncate">
                  {data.name}
                </h1>
                {data.category && data.category !== UNCATEGORIZED_MED_CATEGORY && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
                    {data.category}
                  </span>
                )}
                {data.isLowStock && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/30">
                    <AlertCircle className="h-3 w-3" /> Low Stock
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
                {data.dosage && <span className="text-gray-200 font-medium">{data.dosage}</span>}
                {data.dosage && data.form && <span>&bull;</span>}
                {data.form && <span>{data.form}</span>}
                {(data.dosage || data.form) && data.frequency && <span>&bull;</span>}
                {data.frequency && <span>{data.frequency}</span>}
                {data.genericName && (
                  <>
                    <span>&bull;</span>
                    <span className="italic">{data.genericName}</span>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* 1. Medication Overview */}
          {data.overviewRows.length > 0 && (
            <section className="rounded-xl bg-[#1a1a1a] border border-white/10 p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-purple-400 mb-2 flex items-center gap-1.5">
                <Pill className="h-3.5 w-3.5" /> Medication Overview
              </h2>
              {renderFieldRows(data.overviewRows)}
            </section>
          )}

          {/* 2. Schedule & Dosing */}
          {(data.scheduleRows.length > 0 ||
            data.doseScheduleRows.length > 0 ||
            data.adherenceEntries.length > 0) && (
            <section className="rounded-xl bg-[#1a1a1a] border border-white/10 p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-blue-400 mb-2 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> Schedule &amp; Dosing
              </h2>
              {renderFieldRows(data.scheduleRows)}

              {/* Periodic Dose Schedule Table */}
              {data.doseScheduleRows.length > 0 && (
                <div className="pt-3 mt-2 border-t border-white/10 space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 block">
                    Periodic Dose Schedule
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {data.doseScheduleRows.map((dr, i) => (
                      <div
                        key={i}
                        className="px-3 py-2 rounded-lg bg-white/[0.03] border border-white/5 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-gray-200">{dr.dayLabel}</div>
                          {dr.dateLabel && <div className="text-[10px] text-gray-400">{dr.dateLabel}</div>}
                        </div>
                        <span className="font-bold text-purple-300">{dr.quantityLabel}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Adherence Log (always visible when entries exist or when logging/editing is available) */}
              {(data.adherenceEntries.length > 0 || onAddLogEntry) && (
                <div className="pt-3 mt-2 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      Adherence Log ({data.adherenceEntries.length})
                    </span>
                    <div className="inline-flex items-center gap-2.5 text-xs">
                      {data.takenCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <Check className="h-3.5 w-3.5" /> Taken {data.takenCount}x
                        </span>
                      )}
                      {data.skippedCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <X className="h-3.5 w-3.5" /> Skipped {data.skippedCount}x
                        </span>
                      )}
                      {onAddLogEntry && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewDoseType("taken")
                            setNewDoseDateTime(toLocalDateTimeInputValue(new Date()))
                            setAddingDose((v) => !v)
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Log Dose
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Add Past/Actual Dose Form */}
                  {addingDose && onAddLogEntry && (
                    <div className="p-2.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 flex flex-wrap items-center gap-2 text-xs">
                      <select
                        aria-label="Dose status"
                        value={newDoseType}
                        onChange={(e) => setNewDoseType(e.target.value as "taken" | "skipped")}
                        className="h-8 px-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white"
                      >
                        <option value="taken">Taken</option>
                        <option value="skipped">Skipped</option>
                      </select>
                      <input
                        type="datetime-local"
                        aria-label="Date and time taken"
                        value={newDoseDateTime}
                        onChange={(e) => setNewDoseDateTime(e.target.value)}
                        className="h-8 px-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white flex-1 min-w-[180px]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!newDoseDateTime) return
                          const iso = new Date(newDoseDateTime).toISOString()
                          const savedIdx = await onAddLogEntry(newDoseType, iso)
                          setAddingDose(false)
                          if (typeof savedIdx === "number" && savedIdx >= 0) {
                            setPendingNotePrompt({
                              medId: medication.id,
                              medTitle: data.name,
                              logType: newDoseType,
                              index: savedIdx,
                              timestamp: iso,
                            })
                          }
                        }}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" /> Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingDose(false)}
                        className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {pendingNotePrompt && onEditLogEntry && (
                    <MedDoseNotePromptBar
                      pending={pendingNotePrompt}
                      previousReasons={previousReasons}
                      onSave={async (reason, note) => {
                        await onEditLogEntry(
                          pendingNotePrompt.logType,
                          pendingNotePrompt.index,
                          pendingNotePrompt.timestamp,
                          reason,
                          note
                        )
                        setPendingNotePrompt(null)
                      }}
                      onDismiss={() => setPendingNotePrompt(null)}
                      compact
                    />
                  )}

                  {data.adherenceEntries.length > 0 && (
                    <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                      {data.adherenceEntries.map((entry) => {
                        const rowKey = `${entry.logType}-${entry.index}-${entry.timestamp}`
                        const isEditing = editingKey === rowKey
                        const hasNoteOrReason = Boolean(entry.reason || entry.note)
                        return (
                          <div
                            key={rowKey}
                            className="flex flex-col gap-1.5 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold shrink-0 ${
                                    entry.logType === "taken"
                                      ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                      : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                                  }`}
                                >
                                  {entry.logType === "taken" ? (
                                    <Check className="h-3 w-3" />
                                  ) : (
                                    <X className="h-3 w-3" />
                                  )}
                                  {entry.logType === "taken" ? "Taken" : "Skipped"}
                                </span>
                                <span className="text-gray-200 truncate">{entry.formattedTime}</span>
                                {hasNoteOrReason && !isEditing && (
                                  <StickyNote className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-label="Has reason or note" />
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (!editDateTime || !onEditLogEntry) return
                                        await onEditLogEntry(
                                          entry.logType,
                                          entry.index,
                                          new Date(editDateTime).toISOString(),
                                          editReason.trim(),
                                          editNote.trim()
                                        )
                                        setEditingKey(null)
                                      }}
                                      className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                                      title="Save dose details"
                                      aria-label="Save dose details"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingKey(null)}
                                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 transition-colors cursor-pointer"
                                      title="Cancel edit"
                                      aria-label="Cancel edit"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    {onEditLogEntry && (
                                      <HealthTooltip content="Edit date/time, reason, or note">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingKey(rowKey)
                                            setEditDateTime(toLocalDateTimeInputValue(entry.timestamp))
                                            setEditReason(entry.reason || "")
                                            setEditNote(entry.note || "")
                                          }}
                                          className="p-1.5 rounded-lg hover:bg-blue-500/20 text-gray-400 hover:text-blue-300 transition-colors cursor-pointer"
                                          aria-label="Edit date, reason, and note"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                      </HealthTooltip>
                                    )}
                                    {onDeleteLogEntry && (
                                      <HealthTooltip content="Delete this adherence log entry">
                                        <button
                                          type="button"
                                          onClick={() => onDeleteLogEntry(entry.logType, entry.index)}
                                          className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-400 hover:text-red-400 transition-colors cursor-pointer"
                                          aria-label="Delete log entry"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </HealthTooltip>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {isEditing ? (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                <input
                                  type="datetime-local"
                                  aria-label="Edit date and time"
                                  value={editDateTime}
                                  onChange={(e) => setEditDateTime(e.target.value)}
                                  className="h-8 px-2 rounded-lg bg-black/60 border border-cyan-500/50 text-xs text-white"
                                />
                                <SmartSelect
                                  fieldKey="med_dose_reason"
                                  value={editReason}
                                  onChange={setEditReason}
                                  previousValues={previousReasons}
                                  placeholder="Reason (optional)..."
                                  compact
                                  allowClear
                                />
                                <input
                                  type="text"
                                  aria-label="Edit dose note"
                                  placeholder="Note (optional)..."
                                  value={editNote}
                                  onChange={(e) => setEditNote(e.target.value)}
                                  className="h-8 px-2.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white"
                                />
                              </div>
                            ) : hasNoteOrReason ? (
                              <div className="pl-2 border-l-2 border-amber-500/40 text-[11px] text-amber-100/90 space-y-0.5">
                                {entry.reason && <div className="font-semibold text-amber-200">{entry.reason}</div>}
                                {entry.note && <div className="text-gray-200 whitespace-pre-wrap">{entry.note}</div>}
                              </div>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 3. Prescriber & Pharmacy */}
          {data.prescriberPharmacyRows.length > 0 && (
            <section className="rounded-xl bg-[#1a1a1a] border border-white/10 p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-teal-400 mb-2 flex items-center gap-1.5">
                <User className="h-3.5 w-3.5" /> Prescriber &amp; Pharmacy
              </h2>
              {renderFieldRows(data.prescriberPharmacyRows, {
                ...(data.doctorName && onOpenDoctors
                  ? {
                      doctor: (
                        <HealthTooltip content="Open provider in My Doctors">
                          <button
                            type="button"
                            onClick={onOpenDoctors}
                            className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 font-medium underline underline-offset-2 cursor-pointer"
                          >
                            <span>{data.doctorName}</span>
                            {data.doctorSpecialty && (
                              <span className="text-gray-400 no-underline text-xs">
                                ({data.doctorSpecialty})
                              </span>
                            )}
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </HealthTooltip>
                      ),
                    }
                  : {}),
              })}
            </section>
          )}

          {/* 4. Inventory & Refills — ONLY shown when pill tracking is ON */}
          {data.isTracked && data.inventoryRows.length > 0 && (
            <section className="rounded-xl bg-[#1a1a1a] border border-white/10 p-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" /> Inventory &amp; Refills (Estimate)
                </h2>
                {onRefill && (
                  <HealthTooltip content="Record a refill and reset the remaining pill count baseline to today">
                    <button
                      type="button"
                      onClick={onRefill}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      Refill
                    </button>
                  </HealthTooltip>
                )}
              </div>
              {renderFieldRows(data.inventoryRows)}
            </section>
          )}

          {/* 5. Safety, Instructions & Private Notes */}
          {interactionWarnings.length > 0 && (
            <section className="rounded-xl bg-amber-950/25 border border-amber-500/35 p-4 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5" /> Possible Interactions to Review
              </h2>
              <div className="space-y-2">
                {interactionWarnings.map((w, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-black/30 border border-amber-500/25 text-xs space-y-1">
                    <div className="font-semibold text-amber-200">{w.text}</div>
                    <div className="text-[11px] text-gray-300">&ldquo;{w.excerpt}&rdquo;</div>
                    {w.reviewedAt && (
                      <div className="text-[10px] text-emerald-300 font-semibold">
                        Reviewed with pharmacist on {w.reviewedAt}{w.reviewedNote ? ` — ${w.reviewedNote}` : ""}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {(safetyList.length > 0 || data.medInfoText) && (
            <section className="rounded-xl bg-[#1a1a1a] border border-white/10 p-4 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" /> Safety, Instructions &amp; Notes
              </h2>
              {renderFieldRows(safetyList)}
              {data.medInfoText && (
                <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 p-3 text-xs text-blue-200 space-y-1 mt-2">
                  <div className="font-semibold text-blue-300">Saved Medication Reference Info</div>
                  <p className="whitespace-pre-wrap">{data.medInfoText}</p>
                </div>
              )}
            </section>
          )}

          <div className="flex items-center gap-2 text-[11px] text-gray-400 px-1 pt-1">
            <Shield className="h-3.5 w-3.5 text-purple-400 shrink-0" />
            <span>Verify with your pharmacist or doctor.</span>
          </div>
        </div>
      </main>
    </div>
  )
}
