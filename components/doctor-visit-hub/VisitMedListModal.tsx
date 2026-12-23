"use client"

import React, { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import {
  AlertTriangle,
  Check,
  Copy,
  Pill,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { upsertSharedHealthRecord } from "@/lib/health-store"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { PillSvg } from "@/components/health-ui/pill-svg"
import { formatMedProductSummaryLine } from "@/lib/med-product-types"
import {
  computeMedLastTaken,
  formatVisitMedListPlainText,
  LAST_VISIT_MED_LIST_LS_KEY,
  type VisitCustomMedItem,
  type VisitMedListData,
  type VisitMedSelection,
} from "@/lib/visit-sections-registry"

interface VisitMedListModalProps {
  open: boolean
  onClose: () => void
  userId?: string
  doctorName: string
  appointmentRecord?: any | null
  allMedRecords: any[]
  profileAllergies?: string
  interactionSummaries?: string[]
  onSaved?: (data: VisitMedListData) => void
}

function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function PillSwatch({ color, shape }: { color?: string; shape?: string }) {
  const fill = color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : "#60a5fa"
  const isRound = /round|circle/i.test(shape || "")
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 border border-white/30 shadow-inner ${
        isRound ? "h-4 w-4 rounded-full" : "h-3.5 w-6 rounded-full"
      }`}
      style={{ backgroundColor: fill }}
    />
  )
}

export function VisitMedListModal({
  open,
  onClose,
  userId,
  doctorName,
  appointmentRecord,
  allMedRecords,
  profileAllergies = "",
  interactionSummaries = [],
  onSaved,
}: VisitMedListModalProps) {
  const [search, setSearch] = useState("")
  const [showEndedArchived, setShowEndedArchived] = useState(false)
  const [allergies, setAllergies] = useState(profileAllergies)
  const [includeInteractions, setIncludeInteractions] = useState(false)
  const [selections, setSelections] = useState<Record<string, VisitMedSelection>>({})
  const [customItems, setCustomItems] = useState<VisitCustomMedItem[]>([])
  const [saving, setSaving] = useState(false)
  const [phoneShowDoctorOpen, setPhoneShowDoctorOpen] = useState(false)

  // "+ Add item not in my list" form
  const [showAddCustom, setShowAddCustom] = useState(false)
  const [customName, setCustomName] = useState("")
  const [customDose, setCustomDose] = useState("")
  const [customHow, setCustomHow] = useState("")
  const [customReason, setCustomReason] = useState("")
  const [saveCustomToMeds, setSaveCustomToMeds] = useState(false)

  // Build baseline selections from allMedRecords + any saved visit_med_list on this appointment
  useEffect(() => {
    if (!open) return
    const saved = appointmentRecord?.item_metadata?.visit_med_list as VisitMedListData | undefined
    setAllergies(saved?.allergies ?? profileAllergies ?? "")
    setIncludeInteractions(Boolean(saved?.includeInteractions))
    setCustomItems(Array.isArray(saved?.customItems) ? saved!.customItems : [])

    const nextSel: Record<string, VisitMedSelection> = {}
    for (const m of allMedRecords) {
      const meta = m?.item_metadata || {}
      const status = String(meta.status || "Active").toLowerCase()
      const isInactive =
        status === "ended" ||
        status === "discontinued" ||
        status === "inactive" ||
        status === "stopped" ||
        Boolean(meta.archived) ||
        Boolean(meta.is_archived)
      const prev = saved?.selections?.[m.id]
      const defaultHow = [meta.dosage, meta.frequency, meta.schedule_time || meta.time_of_day]
        .filter(Boolean)
        .join(" · ")
      nextSel[m.id] = {
        medId: m.id,
        included: prev ? prev.included : !isInactive,
        takingNow: prev ? prev.takingNow : !isInactive,
        howTakenNow: prev ? prev.howTakenNow : defaultHow || "As directed",
        name: String(m.title || "Medication"),
        strength: String(meta.dosage || meta.strength || ""),
        prescriber: String(meta.prescriber || meta.doctor || ""),
        startDate: String(meta.start_date || meta.startDate || "").slice(0, 10),
        lastTaken: computeMedLastTaken(m),
        pillColor: String(meta.pill_color || meta.pillColor || meta.color || "#FFFFFF"),
        pillShape: String(meta.pill_shape || meta.pillShape || meta.shape || "round"),
      }
    }
    setSelections(nextSel)
  }, [open, appointmentRecord, allMedRecords, profileAllergies])

  useEffect(() => {
    if (!open || typeof document === "undefined") return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (phoneShowDoctorOpen) setPhoneShowDoctorOpen(false)
        else onClose()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, phoneShowDoctorOpen, onClose])

  const filteredMeds = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allMedRecords.filter((m) => {
      const meta = m?.item_metadata || {}
      const status = String(meta.status || "Active").toLowerCase()
      const isInactive =
        status === "ended" ||
        status === "discontinued" ||
        status === "inactive" ||
        status === "stopped" ||
        Boolean(meta.archived) ||
        Boolean(meta.is_archived)
      if (!showEndedArchived && isInactive) return false
      if (!q) return true
      const hay = `${m.title || ""} ${meta.dosage || ""} ${meta.prescriber || ""} ${meta.category || ""}`.toLowerCase()
      return hay.includes(q)
    })
  }, [allMedRecords, search, showEndedArchived])

  const includedMedsList = useMemo(
    () => Object.values(selections).filter((s) => s.included),
    [selections]
  )

  const handleUseLastVisitsList = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(LAST_VISIT_MED_LIST_LS_KEY) || "null") as VisitMedListData | null
      if (!raw || typeof raw !== "object") {
        toast.info("No previous visit medication list saved on this device yet.")
        return
      }
      if (raw.allergies !== undefined) setAllergies(raw.allergies)
      if (Array.isArray(raw.customItems)) setCustomItems(raw.customItems)
      if (raw.selections && typeof raw.selections === "object") {
        setSelections((prev) => {
          const next = { ...prev }
          for (const [id, item] of Object.entries(raw.selections)) {
            if (next[id]) {
              next[id] = {
                ...next[id],
                included: item.included,
                takingNow: item.takingNow,
                howTakenNow: item.howTakenNow || next[id].howTakenNow,
              }
            }
          }
          return next
        })
      }
      toast.success("Loaded last visit's medication list")
    } catch {
      toast.error("Could not load last visit's list")
    }
  }

  const handleAddCustomItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customName.trim()) return
    const item: VisitCustomMedItem = {
      id: `custom-${Date.now()}`,
      name: customName.trim(),
      dose: customDose.trim(),
      howUsed: customHow.trim(),
      reason: customReason.trim(),
      takingNow: true,
      savedToMeds: saveCustomToMeds,
    }
    setCustomItems((prev) => [...prev, item])

    if (saveCustomToMeds && userId) {
      try {
        const { data } = await supabase
          .from("items")
          .insert({
            user_id: userId,
            type: "note",
            category: "Medications",
            title: item.name,
            item_metadata: {
              is_medication: true,
              dosage: item.dose,
              frequency: item.howUsed || "As needed",
              notes: item.reason,
              status: "Active",
            },
          })
          .select("id, user_id, type, category, title, item_metadata, created_at, updated_at")
          .single()
        if (data) upsertSharedHealthRecord(data)
        toast.success(`Added "${item.name}" to this visit and My Medications`)
      } catch {
        toast.error("Added to this visit, but saving to My Medications failed")
      }
    } else {
      toast.success(`Added "${item.name}" to this visit list`)
    }

    setCustomName("")
    setCustomDose("")
    setCustomHow("")
    setCustomReason("")
    setSaveCustomToMeds(false)
    setShowAddCustom(false)
  }

  const buildPayload = (): VisitMedListData => ({
    allergies: allergies.trim(),
    includeInteractions,
    selections,
    customItems,
    updatedAt: new Date().toISOString(),
  })

  const handleSaveForVisit = async () => {
    const payload = buildPayload()
    try {
      localStorage.setItem(LAST_VISIT_MED_LIST_LS_KEY, JSON.stringify(payload))
    } catch {}

    if (appointmentRecord?.id && userId) {
      setSaving(true)
      try {
        const nextMeta = {
          ...(appointmentRecord.item_metadata || {}),
          visit_med_list: payload,
        }
        const { data, error } = await supabase
          .from("items")
          .update({ item_metadata: nextMeta, updated_at: new Date().toISOString() })
          .eq("id", appointmentRecord.id)
          .eq("user_id", userId)
          .select("id, user_id, type, category, title, item_metadata, created_at, updated_at")
          .single()
        if (error) throw error
        if (data) upsertSharedHealthRecord(data)
        toast.success("Saved medication list to this visit")
      } catch (err: any) {
        toast.error(err?.message || "Saved locally, but could not update appointment")
      } finally {
        setSaving(false)
      }
    } else {
      toast.success("Saved medication list for this visit on this device")
    }
    onSaved?.(payload)
    onClose()
  }

  const datePrepared = new Date().toLocaleDateString()
  const activeInteractionNotes = includeInteractions ? interactionSummaries : []

  const handleCopyAsText = async () => {
    const txt = formatVisitMedListPlainText({
      doctorName,
      datePrepared,
      allergies,
      meds: Object.values(selections),
      customItems,
      interactionNotes: activeInteractionNotes,
    })
    try {
      await navigator.clipboard.writeText(txt)
      toast.success("Medication list copied as text")
    } catch {
      toast.error("Could not copy to clipboard")
    }
  }

  const handlePrintOnePage = () => {
    const rowsHtml = includedMedsList
      .map(
        (m) => `<tr>
          <td><strong>${escapeHtml(m.name)}</strong>${m.strength ? ` <span class="muted">${escapeHtml(m.strength)}</span>` : ""}</td>
          <td>${escapeHtml(m.howTakenNow || "—")}</td>
          <td>${m.takingNow ? "Taking now" : "Not taking"}</td>
          <td>${escapeHtml(m.prescriber || "—")}</td>
          <td>${escapeHtml(m.startDate || "—")}</td>
          <td>${escapeHtml(m.lastTaken || "—")}</td>
        </tr>`
      )
      .join("")
    const customHtml = customItems
      .map(
        (c) => `<tr>
          <td><strong>${escapeHtml(c.name)}</strong>${c.dose ? ` <span class="muted">${escapeHtml(c.dose)}</span>` : ""}</td>
          <td>${escapeHtml(c.howUsed || "—")}${c.reason ? ` (${escapeHtml(c.reason)})` : ""}</td>
          <td>${c.takingNow ? "Taking now" : "Not taking"}</td>
          <td>OTC / Visit item</td>
          <td>—</td>
          <td>—</td>
        </tr>`
      )
      .join("")
    const interHtml =
      activeInteractionNotes.length > 0
        ? `<div class="box warn"><h3>Label-Based Interaction Notes</h3><ul>${activeInteractionNotes
            .map((n) => `<li>Possible interaction noted on the label. For clinician review. — ${escapeHtml(n)}</li>`)
            .join("")}</ul></div>`
        : ""

    const w = window.open("", "_blank", "width=880,height=700")
    if (!w) {
      toast.error("Allow popups to print / save PDF")
      return
    }
    w.document.write(`<!doctype html><html><head><title>Medication List - ${escapeHtml(doctorName)}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #111; padding: 24px; max-width: 900px; margin: 0 auto; font-size: 12px; }
        h1 { font-size: 18px; margin: 0 0 4px; }
        .meta { color: #444; margin-bottom: 12px; }
        .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
        .allergy { background: #fef2f2; border-color: #fca5a5; color: #7f1d1d; }
        .warn { background: #fffbeb; border-color: #fcd34d; color: #78350f; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        th, td { border-bottom: 1px solid #e2e8f0; text-align: left; padding: 6px 8px; vertical-align: top; }
        th { background: #f8fafc; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
        .muted { color: #555; font-weight: normal; }
        .footer { margin-top: 14px; font-size: 10px; color: #666; }
      </style></head><body>
      <h1>Current Medication List</h1>
      <div class="meta"><strong>Doctor:</strong> ${escapeHtml(doctorName || "My Doctor")} &nbsp;·&nbsp; <strong>Date prepared:</strong> ${escapeHtml(datePrepared)}</div>
      <div class="box allergy"><strong>Allergies:</strong> ${escapeHtml(allergies.trim() || "None listed")}</div>
      <table><thead><tr><th>Medication</th><th>How I take it now</th><th>Status</th><th>Prescriber</th><th>Start date</th><th>Last taken</th></tr></thead>
      <tbody>${rowsHtml}${customHtml || (!rowsHtml ? '<tr><td colspan="6">No medications selected.</td></tr>' : "")}</tbody></table>
      ${interHtml}
      <div class="footer">Prepared for clinician review. Contains no card numbers or passwords.</div>
      </body></html>`)
    w.document.close()
    w.focus()
    w.print()
  }

  if (!open || typeof document === "undefined") return null

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose meds for this visit"
        className="fixed inset-0 z-[240] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-3xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl flex flex-col text-white overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Pill className="h-4 w-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-black truncate">Choose meds for this visit</h2>
                <p className="text-[11px] text-slate-400 truncate">
                  {doctorName} · {includedMedsList.length + customItems.length} item(s) selected
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <HealthTooltip content="Copy medication selections and custom items from your last saved visit.">
                <button
                  type="button"
                  onClick={handleUseLastVisitsList}
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-blue-300" />
                  <span className="hidden sm:inline">Use last visit&apos;s list</span>
                </button>
              </HealthTooltip>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close medication chooser"
                className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 overscroll-contain text-xs">
            {/* Allergies editable for this visit */}
            <div className="rounded-xl bg-rose-950/30 border border-rose-500/30 p-3 space-y-1">
              <label htmlFor="visit-meds-allergies" className="font-bold text-rose-200 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-400" /> Allergies (editable for this visit)
              </label>
              <input
                id="visit-meds-allergies"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="e.g. Penicillin, Sulfa, Latex — or None known"
                className="w-full h-8 px-2.5 rounded-lg bg-slate-950 border border-rose-500/30 text-white"
              />
            </div>

            {/* Search + Show ended/archived + Add custom */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search all medications, OTC, supplements..."
                  aria-label="Search medications"
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEndedArchived}
                  onChange={(e) => setShowEndedArchived(e.target.checked)}
                  className="accent-blue-500"
                />
                <span>Show ended &amp; archived</span>
              </label>
              <HealthTooltip content="Add eye drops, eyelid cream, OTC, or supplement just for this visit (or save to My Meds).">
                <button
                  type="button"
                  onClick={() => setShowAddCustom((v) => !v)}
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add item not in my list
                </button>
              </HealthTooltip>
            </div>

            {/* + Add item not in my list form */}
            {showAddCustom && (
              <form
                onSubmit={handleAddCustomItem}
                className="rounded-xl bg-slate-900 border border-blue-500/30 p-3 space-y-2"
              >
                <div className="font-bold text-blue-200">Add item not in my list (eye drops, cream, supplement)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input required value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="Name * (e.g. Systane Eye Drops)" className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                  <input value={customDose} onChange={(e) => setCustomDose(e.target.value)} placeholder="Dose / strength (e.g. 1 drop)" className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                  <input value={customHow} onChange={(e) => setCustomHow(e.target.value)} placeholder="How used (e.g. twice daily)" className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                  <input value={customReason} onChange={(e) => setCustomReason(e.target.value)} placeholder="Reason (e.g. dry eyes)" className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveCustomToMeds}
                      onChange={(e) => setSaveCustomToMeds(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>Save to my meds library too</span>
                  </label>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setShowAddCustom(false)} className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-black cursor-pointer">
                      Add item
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Medication library rows */}
            <div className="space-y-2">
              {filteredMeds.map((m) => {
                const row = selections[m.id]
                if (!row) return null
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-2.5 space-y-2 ${
                      row.included ? "bg-slate-900/90 border-emerald-500/35" : "bg-slate-950/50 border-white/10 opacity-75"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.included}
                          onChange={(e) =>
                            setSelections((prev) => ({
                              ...prev,
                              [m.id]: { ...prev[m.id], included: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 accent-emerald-500 shrink-0"
                        />
                        <PillSvg
                          shape={row.pillShape}
                          primaryColor={row.pillColor}
                          secondaryColor={(m.item_metadata?.pillSecondaryColor as string | null) || null}
                          labelColor={(m.item_metadata?.pillLabelColor as string | null) || null}
                          size={22}
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-white truncate block">{row.name}</span>
                          {formatMedProductSummaryLine(m) && (
                            <span className="text-[10px] text-purple-200/80 truncate block">
                              {formatMedProductSummaryLine(m)}
                            </span>
                          )}
                        </div>
                        {row.strength && <span className="text-slate-400 shrink-0">{row.strength}</span>}
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={row.takingNow}
                          onChange={(e) =>
                            setSelections((prev) => ({
                              ...prev,
                              [m.id]: { ...prev[m.id], takingNow: e.target.checked },
                            }))
                          }
                          className="accent-emerald-500"
                        />
                        <span>Taking now</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-6">
                      <input
                        value={row.howTakenNow}
                        onChange={(e) =>
                          setSelections((prev) => ({
                            ...prev,
                            [m.id]: { ...prev[m.id], howTakenNow: e.target.value },
                          }))
                        }
                        aria-label={`How I take ${row.name} now`}
                        placeholder="How I take it now (e.g. 1/2 tablet at night)"
                        className="h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white text-[11px]"
                      />
                      <div className="text-[10px] text-slate-400 flex items-center gap-2 flex-wrap">
                        {row.prescriber && <span>Prescriber: {row.prescriber}</span>}
                        {row.startDate && <span>Started: {row.startDate}</span>}
                        <span>Last taken: {row.lastTaken}</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Custom items for this visit */}
            {customItems.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <div className="text-[11px] font-bold text-blue-300">Added for this visit only ({customItems.length})</div>
                {customItems.map((c) => (
                  <div key={c.id} className="rounded-xl bg-blue-950/25 border border-blue-500/30 p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {c.name} {c.dose && <span className="text-slate-400 font-normal">· {c.dose}</span>}
                      </div>
                      <div className="text-[10px] text-slate-300">
                        {[c.howUsed, c.reason ? `Reason: ${c.reason}` : ""].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCustomItems((prev) => prev.filter((x) => x.id !== c.id))}
                      aria-label={`Remove ${c.name}`}
                      className="p-1.5 rounded-lg text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Interaction notes toggle (default OFF) */}
            <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-950/25 border border-amber-500/30 cursor-pointer">
              <input
                type="checkbox"
                checked={includeInteractions}
                onChange={(e) => setIncludeInteractions(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <span className="text-[11px] text-amber-200">
                <strong>Include label-based interaction notes</strong> (default OFF) — adds &quot;Possible interaction noted on the label. For clinician review.&quot; to Show Doctor, Print / PDF, and Copy.
              </span>
            </label>
          </div>

          {/* Footer: Show Doctor (Phone / Print / Copy) + Save */}
          <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap shrink-0 bg-slate-950/90">
            <div className="flex items-center gap-1.5 flex-wrap">
              <HealthTooltip content="Open full-screen large-text view to hand your phone to the doctor.">
                <button
                  type="button"
                  onClick={() => setPhoneShowDoctorOpen(true)}
                  className="h-8 px-3 rounded-lg bg-emerald-700/80 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="h-3.5 w-3.5" /> Show doctor (Phone)
                </button>
              </HealthTooltip>
              <HealthTooltip content="One-page Print / PDF with allergies, meds, prescriber, start date, and last taken (no card numbers or passwords).">
                <button
                  type="button"
                  onClick={handlePrintOnePage}
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / PDF
                </button>
              </HealthTooltip>
              <HealthTooltip content="Copy this visit medication list as plain text.">
                <button
                  type="button"
                  onClick={() => void handleCopyAsText()}
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
              </HealthTooltip>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveForVisit()}
              className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save for this visit"}
            </button>
          </div>
        </div>
      </div>

      {/* Full-screen Large-Text Phone View for handing to doctor */}
      {phoneShowDoctorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Show Doctor Large Text Medication List"
          className="fixed inset-0 z-[260] bg-white text-slate-950 overflow-y-auto p-4 sm:p-8 space-y-5"
        >
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="flex items-start justify-between gap-3 border-b-2 border-slate-200 pb-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight">My Current Medications</h1>
                <p className="text-base text-slate-600 font-semibold mt-1">
                  For: {doctorName} · Prepared {datePrepared}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhoneShowDoctorOpen(false)}
                aria-label="Close Show Doctor phone view"
                className="h-11 px-4 rounded-xl bg-slate-900 text-white text-sm font-black shrink-0 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="rounded-2xl bg-rose-50 border-2 border-rose-300 p-4">
              <div className="text-sm font-black uppercase tracking-wider text-rose-800">Allergies</div>
              <div className="text-xl font-bold text-rose-950 mt-1">{allergies.trim() || "None listed"}</div>
            </div>

            <div className="space-y-3">
              {includedMedsList.map((m) => (
                <div key={m.medId} className="rounded-2xl border-2 border-slate-200 p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xl font-black text-slate-950">
                      {m.name} {m.strength && <span className="font-semibold text-slate-700">{m.strength}</span>}
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-sm font-black ${
                        m.takingNow ? "bg-emerald-100 text-emerald-900" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {m.takingNow ? "Taking now" : "Not taking"}
                    </span>
                  </div>
                  <div className="text-lg font-semibold text-slate-800">{m.howTakenNow}</div>
                  <div className="text-sm text-slate-600">
                    {[
                      m.prescriber ? `Prescriber: ${m.prescriber}` : null,
                      m.startDate ? `Started: ${m.startDate}` : null,
                      m.lastTaken !== "—" ? `Last taken: ${m.lastTaken}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              ))}

              {customItems.map((c) => (
                <div key={c.id} className="rounded-2xl border-2 border-blue-200 bg-blue-50/40 p-4 space-y-1">
                  <div className="text-xl font-black text-slate-950">
                    {c.name} {c.dose && <span className="font-semibold text-slate-700">{c.dose}</span>}
                  </div>
                  <div className="text-lg font-semibold text-slate-800">
                    {[c.howUsed, c.reason ? `Reason: ${c.reason}` : ""].filter(Boolean).join(" · ")}
                  </div>
                </div>
              ))}
            </div>

            {activeInteractionNotes.length > 0 && (
              <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 space-y-2">
                <div className="text-sm font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4" /> Label-Based Interaction Notes
                </div>
                <ul className="list-disc pl-5 space-y-1 text-base text-amber-950">
                  {activeInteractionNotes.map((n, i) => (
                    <li key={i}>Possible interaction noted on the label. For clinician review. ({n})</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </>,
    document.body
  )
}
