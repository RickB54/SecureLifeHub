"use client"

import React, { useState, useEffect, useMemo } from "react"
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronRight,
  FileText,
  Key,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import { createSSCalendarReminder } from "@/lib/ss-calendar-reminder"
import type { SSDocumentRow } from "@/lib/ss-paperwork-service"
import { SSSensitiveInput } from "./SSSensitiveField"
import {
  computeCms1763EndDate,
  computeMedicareTimeline,
  computeSepDeadline,
  daysUntilDate,
  formatUsDate,
  maskLast4,
  type SSMedicareChecklistItem,
  type SSMedicareDecision,
  type SSMedicareStatus,
  type SSPageId,
  type SSProfileData,
} from "@/lib/social-security-types"

export const DEFAULT_PART_B_REFUSAL_CHECKLIST: SSMedicareChecklistItem[] = [
  { id: "pb-1", title: "Find the Medicare card or Welcome packet", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
  { id: "pb-2", title: "Get the spouse's employer coverage statement", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
  { id: "pb-3", title: "Refuse Part B before the coverage start date (return the card or CMS-1763)", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
  { id: "pb-4", title: "Keep the proof of mailing and the date", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
  { id: "pb-5", title: "Confirm with SSA and record the reference number", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
  { id: "pb-6", title: "Watch for the Part A-only card", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
  { id: "pb-7", title: "Check the first 2027 payment for a Part B deduction", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
  { id: "pb-8", title: "Keep the CMS-L564 for a later special enrollment", status: "To do", dueDate: "", linkedDocId: "", notes: "" },
]

const CHECKLIST_STATUS_DEFAULTS = ["To do", "Waiting", "Done", "Needs action", "Not applicable"]

const DEFAULT_MEDICARE: SSMedicareDecision = {
  status: "not_receiving_not_signed_up",
  medicareNumberStatus: "not_assigned",
  medicareNumberLast4: "",
  cardReceivedDate: "",
  partAStartDate: "",
  partBStartDate: "",
  cardPhotoDocId: "",
  cardReturnedDate: "",
  returnMethod: "",
  trackingNumber: "",
  copyKept: false,
  partAOnlyCardDate: "",
  ssaConfirmationRef: "",
  notes: "",
  afterJanNoPartBDeductionChecked: false,
  afterJanWrittenConfirmationKept: false,
  wifeCoverage: {
    employer: "",
    insurer: "",
    policyholder: "",
    plan: "",
    employerSizeBand: "",
    coverageStart: "",
    coverageEnd: "",
    employmentEnd: "",
    creditableDrugNoticeReceived: false,
    proofDocId: "",
    hrContact: "",
  },
}

const STATUS_GUIDANCE: Record<SSMedicareStatus, { label: string; nextStep: string; checklist: string[] }> = {
  not_receiving_not_signed_up: {
    label: "Not receiving Social Security, haven't signed up",
    nextStep: "Nothing is automatic when you are not receiving Social Security. Keep proof of other creditable coverage if applicable.",
    checklist: [
      "Confirm you have NOT submitted a Medicare application.",
      "Keep proof of spouse's active employer group health plan (if relying on it to avoid a Part B penalty later).",
      "Review your 7-month Initial Enrollment Window dates below.",
    ],
  },
  receiving_got_card: {
    label: "Receiving Social Security and got a Medicare card",
    nextStep: "Return the card declining Part B BEFORE the coverage start date printed on the card.",
    checklist: [
      "Photo/scan the front and back of the Medicare card and save in Documents.",
      "Follow the instructions on the back of the card to decline Part B, sign, and date.",
      "Return via Certified Mail (or in person at local SSA office) BEFORE the coverage start date.",
      "Log the tracking number and keep a copy.",
    ],
  },
  card_returned_declining_part_b: {
    label: "Card returned declining Part B",
    nextStep: "Watch for your Part A-only replacement card and verify no Part B premium is deducted from your check.",
    checklist: [
      "Save postal tracking / delivery confirmation.",
      "Confirm arrival of Part A-only replacement card.",
      "After coverage start month, confirm Social Security deposit has NO Part B premium deduction.",
    ],
  },
  medicare_started_ending_it: {
    label: "Medicare started and I'm ending it",
    nextStep: "Submit Form CMS-1763 to your local SSA office (mail or fax) and log the confirmation.",
    checklist: [
      "Review CMS-1763 worksheet and termination date calculator below.",
      "Confirm with SSA or a SHINE counselor before signing (ending Part B can trigger a penalty or gap later).",
      "Mail or fax signed CMS-1763 to your local SSA office and keep confirmation.",
    ],
  },
  declined_confirmed: {
    label: "Declined in writing, confirmed",
    nextStep: "Keep SSA's written confirmation and verify your monthly check has no Part B deduction.",
    checklist: [
      "Store SSA's written confirmation in Documents.",
      "Confirm no Part B deduction on your Social Security payment.",
    ],
  },
  other: {
    label: "Other",
    nextStep: "Document your status in Notes and log any SSA/SHINE conversations in Correspondence.",
    checklist: ["Record details and confirmation numbers below."],
  },
}

interface MedicareDecisionPageProps {
  decisionRecord: any | null
  profile: SSProfileData | null
  showWifeCoverage: boolean
  ssDocuments?: SSDocumentRow[]
  allRecords?: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  onNavigatePage: (id: SSPageId) => void
  onOpenCms1763: () => void
  onOpenVault: () => void
  onDirtyChange?: (dirty: boolean, saveFn?: () => Promise<void>, discardFn?: () => void) => void
}

export function MedicareDecisionPage({
  decisionRecord,
  profile,
  showWifeCoverage,
  ssDocuments = [],
  allRecords = [],
  addItem,
  updateItem,
  onNavigatePage,
  onOpenCms1763,
  onOpenVault,
  onDirtyChange,
}: MedicareDecisionPageProps) {
  const initial: SSMedicareDecision = useMemo(() => {
    const m = decisionRecord?.item_metadata?.medicareDecision
    return m
      ? {
          ...DEFAULT_MEDICARE,
          ...m,
          partBRefusalChecklist:
            Array.isArray(m.partBRefusalChecklist) && m.partBRefusalChecklist.length > 0
              ? m.partBRefusalChecklist
              : DEFAULT_PART_B_REFUSAL_CHECKLIST,
          wifeCoverage: { ...DEFAULT_MEDICARE.wifeCoverage, ...(m.wifeCoverage || {}) },
        }
      : { ...DEFAULT_MEDICARE, partBRefusalChecklist: DEFAULT_PART_B_REFUSAL_CHECKLIST }
  }, [decisionRecord])

  const [form, setForm] = useState<SSMedicareDecision>(initial)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [calcMonth, setCalcMonth] = useState("2026-12")
  const [openSec, setOpenSec] = useDevicePref<Record<string, boolean>>("slh_ss_medicare_sec_v1", {
    status: true,
    partBChecklist: true,
    timeline: true,
    card: true,
    ending: true,
    afterJan: true,
    wife: true,
  })

  useEffect(() => {
    if (!dirty) setForm(initial)
  }, [initial, dirty])

  const patch = (updater: (p: SSMedicareDecision) => SSMedicareDecision) => {
    setForm((prev) => updater(prev))
    setDirty(true)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const payload = {
        type: "social-security",
        category: "Social Security",
        title: "Medicare Decision File",
        item_metadata: {
          ssKind: "medicare_decision",
          medicareDecision: {
            ...form,
            medicareNumberLast4: (form.medicareNumberLast4 || "").replace(/[^a-zA-Z0-9]/g, "").slice(-4),
          },
        },
      }
      if (decisionRecord?.id) {
        await updateItem(decisionRecord.id, payload)
      } else {
        await addItem(payload)
      }
      setDirty(false)
      setSavedMsg("Saved")
      setTimeout(() => setSavedMsg(null), 2200)
    } finally {
      setSaving(false)
    }
  }

  const handleDiscard = () => {
    setForm(initial)
    setDirty(false)
  }

  useEffect(() => {
    onDirtyChange?.(dirty, handleSave, handleDiscard)
    return () => onDirtyChange?.(false)
  }, [dirty, form])

  const timeline = useMemo(() => computeMedicareTimeline(profile?.dob || ""), [profile?.dob])
  const sep = useMemo(
    () => computeSepDeadline(form.wifeCoverage.employmentEnd, form.wifeCoverage.coverageEnd),
    [form.wifeCoverage.employmentEnd, form.wifeCoverage.coverageEnd]
  )
  const cardStartCountdown = daysUntilDate(form.partBStartDate || timeline?.autoStart)
  const calcEndIso = computeCms1763EndDate(calcMonth, "part_b")
  const guidance = STATUS_GUIDANCE[form.status]

  const allOpen = Object.values(openSec).every(Boolean)
  const toggleAll = () => {
    const n = !allOpen
    setOpenSec({ status: n, partBChecklist: n, timeline: n, card: n, ending: n, afterJan: n, wife: n })
  }

  const checklist = form.partBRefusalChecklist || DEFAULT_PART_B_REFUSAL_CHECKLIST
  const updateChecklistItem = (id: string, updater: (it: SSMedicareChecklistItem) => SSMedicareChecklistItem) => {
    patch((p) => ({
      ...p,
      partBRefusalChecklist: (p.partBRefusalChecklist || DEFAULT_PART_B_REFUSAL_CHECKLIST).map((it) =>
        it.id === id ? updater(it) : it
      ),
    }))
  }
  const addChecklistItem = () => {
    patch((p) => ({
      ...p,
      partBRefusalChecklist: [
        ...(p.partBRefusalChecklist || DEFAULT_PART_B_REFUSAL_CHECKLIST),
        {
          id: `pb-${Date.now()}`,
          title: "New Part B refusal step",
          status: "To do",
          dueDate: "",
          linkedDocId: "",
          notes: "",
        },
      ],
    }))
  }
  const removeChecklistItem = (id: string) => {
    patch((p) => ({
      ...p,
      partBRefusalChecklist: (p.partBRefusalChecklist || DEFAULT_PART_B_REFUSAL_CHECKLIST).filter((it) => it.id !== id),
    }))
  }

  const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
    <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpenSec((p) => ({ ...p, [id]: !p[id] }))}
        className="w-full min-h-[46px] px-4 py-3 flex items-center justify-between text-left hover:bg-white/[0.03] cursor-pointer"
      >
        <span className="text-sm font-bold text-white">{title}</span>
        {openSec[id] ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
      </button>
      {openSec[id] && <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-3">{children}</div>}
    </div>
  )

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Medicare Decision File</h1>
          <p className="text-xs text-slate-400">
            Records your decision to decline Medicare and keeps dates, tracking, and confirmations for future questions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {savedMsg && <span className="text-xs font-semibold text-emerald-300">{savedMsg}</span>}
          <CollapseAllToggle allExpanded={allOpen} onToggle={toggleAll} />
          <button
            type="button"
            disabled={saving || !dirty}
            onClick={handleSave}
            className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {/* 1. STATUS & CHECKLIST */}
      <Section id="status" title="Current Decision Status & Next Step">
        <div>
          <label className="text-[11px] font-bold text-slate-400 block mb-1">My Medicare Decision Status</label>
          <select
            value={form.status}
            onChange={(e) => patch((p) => ({ ...p, status: e.target.value as SSMedicareStatus }))}
            className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          >
            {(Object.keys(STATUS_GUIDANCE) as SSMedicareStatus[]).map((k) => (
              <option key={k} value={k}>
                {STATUS_GUIDANCE[k].label}
              </option>
            ))}
          </select>
        </div>

        <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-100 space-y-1.5">
          <div className="font-bold text-blue-200">Next step: {guidance.nextStep}</div>
          <ul className="space-y-1 text-[11px] text-slate-200">
            {guidance.checklist.map((c, i) => (
              <li key={i}>• {c}</li>
            ))}
          </ul>
        </div>

        {form.status === "receiving_got_card" && (
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              Return the card before the coverage start date shown on it
              {(form.partBStartDate || timeline?.autoStart) && ` (${formatUsDate(form.partBStartDate || timeline?.autoStart)})`}
            </span>
            {cardStartCountdown !== null && (
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-black ${
                  cardStartCountdown <= 0
                    ? "bg-rose-500/30 text-rose-200"
                    : cardStartCountdown <= 14
                    ? "bg-amber-500/30 text-amber-100"
                    : "bg-slate-800 text-slate-200"
                }`}
              >
                {cardStartCountdown > 0 ? `${cardStartCountdown} days left` : `${Math.abs(cardStartCountdown)} days past`}
              </span>
            )}
          </div>
        )}
      </Section>

      {/* 1B. EDITABLE PART B REFUSAL CHECKLIST */}
      <Section id="partBChecklist" title={`Part B Refusal Checklist (${checklist.filter((c) => c.status === "Done").length}/${checklist.length} done)`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-400">
            Editable step-by-step template — link uploaded Paperwork, set due dates, and add generic Calendar reminders.
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => patch((p) => ({ ...p, partBRefusalChecklist: DEFAULT_PART_B_REFUSAL_CHECKLIST }))}
              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset template
            </button>
            <button
              type="button"
              onClick={addChecklistItem}
              className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add step
            </button>
          </div>
        </div>
        <div className="space-y-2">
          {checklist.map((item) => (
            <div key={item.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={item.title}
                  onChange={(e) => updateChecklistItem(item.id, (it) => ({ ...it, title: e.target.value }))}
                  className="flex-1 min-w-[200px] h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-semibold"
                />
                <div className="w-36">
                  <SmartSelect
                    fieldKey="ss_medicare_checklist_status"
                    value={item.status}
                    onChange={(v) => updateChecklistItem(item.id, (it) => ({ ...it, status: v }))}
                    defaults={CHECKLIST_STATUS_DEFAULTS}
                    compact
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeChecklistItem(item.id)}
                  className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                  aria-label="Remove checklist step"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-0.5">Due Date</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="date"
                      value={item.dueDate}
                      onChange={(e) => updateChecklistItem(item.id, (it) => ({ ...it, dueDate: e.target.value }))}
                      className="flex-1 h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                    />
                    {item.dueDate && (
                      <HealthTooltip content="Add generic Calendar reminder (no sensitive details in title)">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await createSSCalendarReminder({
                              sourceKey: `ss_medicare_chk:${item.id}`,
                              dateIso: item.dueDate,
                              genericTitle: "Medicare checklist reminder",
                              records: allRecords,
                              addItem,
                            })
                            if (res.created || res.duplicate) {
                              updateChecklistItem(item.id, (it) => ({ ...it, calendarReminderSet: true }))
                            }
                          }}
                          className={`h-8 px-2 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                            item.calendarReminderSet
                              ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                              : "bg-slate-800 border-slate-700 text-cyan-300 hover:bg-slate-700"
                          }`}
                        >
                          <Calendar className="h-3 w-3" /> {item.calendarReminderSet ? "Set" : "Remind"}
                        </button>
                      </HealthTooltip>
                    )}
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-0.5">Linked Paperwork Document</label>
                  <select
                    value={item.linkedDocId}
                    onChange={(e) => updateChecklistItem(item.id, (it) => ({ ...it, linkedDocId: e.target.value }))}
                    className="w-full h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                  >
                    <option value="">No document linked</option>
                    {ssDocuments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} {d.doc_date ? `(${formatUsDate(d.doc_date)})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-0.5">Notes</label>
                  <input
                    type="text"
                    value={item.notes}
                    onChange={(e) => updateChecklistItem(item.id, (it) => ({ ...it, notes: e.target.value }))}
                    placeholder="Confirmation #, date mailed..."
                    className="w-full h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* 2. 65TH BIRTHDAY TIMELINE */}
      <Section id="timeline" title="65th Birthday Timeline (Computed from DOB)">
        {timeline ? (
          <div className="space-y-2">
            {timeline.isFirstOfMonth && (
              <div className="text-[11px] text-amber-300">
                Note: Because your birthday is on the 1st of the month, Medicare treats the previous month as your 65th birthday month.
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[10px] uppercase font-bold text-slate-400">Initial Enrollment Window (7 mos)</div>
                <div className="text-xs font-black text-white mt-0.5">
                  {formatUsDate(timeline.iepStart)} to {formatUsDate(timeline.iepEnd)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-amber-500/30">
                <div className="text-[10px] uppercase font-bold text-amber-300">Auto-Enrollment Coverage Start</div>
                <div className="text-xs font-black text-white mt-0.5">{formatUsDate(timeline.autoStart)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[10px] uppercase font-bold text-slate-400">Expected Card Arrival (~3 mos before)</div>
                <div className="text-xs font-black text-white mt-0.5">{formatUsDate(timeline.expectedCard)}</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <span>Enter your Date of Birth in Benefit Summary to compute your Medicare timeline.</span>
            <button
              type="button"
              onClick={() => onNavigatePage("benefit-summary")}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
            >
              Open Benefit Summary
            </button>
          </div>
        )}
      </Section>

      {/* 3. CARD & RETURN RECORD */}
      <Section id="card" title="Medicare Card, Return Log & SSA Confirmation">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-slate-400 font-bold block mb-1">Medicare Number Status</label>
            <select
              value={form.medicareNumberStatus}
              onChange={(e) => patch((p) => ({ ...p, medicareNumberStatus: e.target.value as any }))}
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="not_assigned">Not assigned</option>
              <option value="assigned">Assigned</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Medicare Number (Last 4 only — masked)</label>
            <div className="flex items-center gap-1.5">
              <div className="flex-1">
                <SSSensitiveInput
                  value={form.medicareNumberLast4}
                  maxLength={4}
                  onChange={(v) => patch((p) => ({ ...p, medicareNumberLast4: v.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4) }))}
                  placeholder="Last 4 chars"
                  label="Medicare last 4"
                />
              </div>
              <HealthTooltip content="Open Passwords & Secrets Vault">
                <button type="button" onClick={onOpenVault} className="h-9 w-9 rounded-lg bg-slate-800 flex items-center justify-center text-amber-300 shrink-0 cursor-pointer">
                  <Key className="h-4 w-4" />
                </button>
              </HealthTooltip>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Masked: {maskLast4(form.medicareNumberLast4, "mbi")}</div>
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Card Received Date</label>
            <input type="date" value={form.cardReceivedDate} onChange={(e) => patch((p) => ({ ...p, cardReceivedDate: e.target.value }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Part A Start Date (printed on card)</label>
            <input type="date" value={form.partAStartDate} onChange={(e) => patch((p) => ({ ...p, partAStartDate: e.target.value }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Part B Start Date (printed on card)</label>
            <input type="date" value={form.partBStartDate} onChange={(e) => patch((p) => ({ ...p, partBStartDate: e.target.value }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Date Card Returned</label>
            <input type="date" value={form.cardReturnedDate} onChange={(e) => patch((p) => ({ ...p, cardReturnedDate: e.target.value }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Return Method</label>
            <select value={form.returnMethod} onChange={(e) => patch((p) => ({ ...p, returnMethod: e.target.value as any }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white">
              <option value="">Select method...</option>
              <option value="mail">Mail</option>
              <option value="certified_mail">Certified mail</option>
              <option value="in_person">In person at SSA office</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Tracking Number (masked)</label>
            <SSSensitiveInput
              value={form.trackingNumber}
              onChange={(v) => patch((p) => ({ ...p, trackingNumber: v }))}
              placeholder="Certified mail tracking #"
              label="Tracking number"
            />
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">Part A-Only Replacement Card Date</label>
            <input type="date" value={form.partAOnlyCardDate} onChange={(e) => patch((p) => ({ ...p, partAOnlyCardDate: e.target.value }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="text-slate-400 font-bold block mb-1">SSA Confirmation / Call Reference (masked)</label>
            <SSSensitiveInput
              value={form.ssaConfirmationRef}
              onChange={(v) => patch((p) => ({ ...p, ssaConfirmationRef: v }))}
              placeholder="SSA confirmation reference #"
              label="SSA confirmation reference"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
          <input type="checkbox" checked={form.copyKept} onChange={(e) => patch((p) => ({ ...p, copyKept: e.target.checked }))} className="h-4 w-4 accent-emerald-500" />
          Copy of signed card / return receipt saved in Documents
        </label>
        <textarea rows={2} value={form.notes} onChange={(e) => patch((p) => ({ ...p, notes: e.target.value }))} placeholder="Notes..." className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white" />
      </Section>

      {/* 4. ENDING MEDICARE AFTER IT STARTS (CMS-1763) */}
      <Section id="ending" title="Ending Medicare After It Starts (Form CMS-1763)">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="h-4 w-4 text-blue-400" />
            <span>Submit CMS-1763 during:</span>
            <input
              type="month"
              value={calcMonth}
              onChange={(e) => setCalcMonth(e.target.value)}
              className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            />
            {calcEndIso && (
              <span className="text-emerald-300 font-bold">
                → Coverage ends on {formatUsDate(calcEndIso)} (last day of the next month)
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenCms1763}
            className="min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" /> Open CMS-1763 Worksheet
          </button>
        </div>
      </Section>

      {/* 5. AFTER-JANUARY CHECKLIST */}
      <Section id="afterJan" title="After-January Confirmation Checklist">
        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={form.afterJanNoPartBDeductionChecked}
            onChange={(e) => patch((p) => ({ ...p, afterJanNoPartBDeductionChecked: e.target.checked }))}
            className="h-4 w-4 accent-emerald-500"
          />
          Confirm my Social Security deposit doesn&apos;t include a Part B premium deduction
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={form.afterJanWrittenConfirmationKept}
            onChange={(e) => patch((p) => ({ ...p, afterJanWrittenConfirmationKept: e.target.checked }))}
            className="h-4 w-4 accent-emerald-500"
          />
          Keep SSA&apos;s written confirmation
        </label>
      </Section>

      {/* 6. WIFE'S EMPLOYER COVERAGE (OPTIONAL, HIDEABLE) */}
      {showWifeCoverage && (
        <Section id="wife" title="Wife's Employer Coverage (Optional — Special Enrollment Reference)">
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300">
            Informational only: Rules differ by situation. Confirm with SSA or a SHINE counselor. This app doesn&apos;t give legal or financial advice.
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input type="text" placeholder="Employer name" value={form.wifeCoverage.employer} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, employer: e.target.value } }))} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <input type="text" placeholder="Insurer" value={form.wifeCoverage.insurer} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, insurer: e.target.value } }))} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <input type="text" placeholder="Policyholder" value={form.wifeCoverage.policyholder} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, policyholder: e.target.value } }))} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <input type="text" placeholder="Plan name" value={form.wifeCoverage.plan} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, plan: e.target.value } }))} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <select value={form.wifeCoverage.employerSizeBand} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, employerSizeBand: e.target.value as any } }))} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white">
              <option value="">Employer size band...</option>
              <option value="under_20">Under 20 employees (Medicare may be primary)</option>
              <option value="20_99">20–99 employees</option>
              <option value="100_plus">100+ employees</option>
            </select>
            <input type="text" placeholder="HR contact" value={form.wifeCoverage.hrContact} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, hrContact: e.target.value } }))} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <div>
              <label className="text-slate-400 font-bold block mb-1">Coverage Start</label>
              <input type="date" value={form.wifeCoverage.coverageStart} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, coverageStart: e.target.value } }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Employment End Date</label>
              <input type="date" value={form.wifeCoverage.employmentEnd} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, employmentEnd: e.target.value } }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Coverage End Date</label>
              <input type="date" value={form.wifeCoverage.coverageEnd} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, coverageEnd: e.target.value } }))} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            </div>
            <label className="flex items-center gap-2 text-slate-200 cursor-pointer pt-5">
              <input type="checkbox" checked={form.wifeCoverage.creditableDrugNoticeReceived} onChange={(e) => patch((p) => ({ ...p, wifeCoverage: { ...p.wifeCoverage, creditableDrugNoticeReceived: e.target.checked } }))} className="h-4 w-4 accent-emerald-500" />
              Creditable drug coverage notice received
            </label>
          </div>
          {sep && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-100 space-y-1">
              <div className="font-bold">
                8-Month Special Enrollment Window: {formatUsDate(sep.startDate)} → {formatUsDate(sep.endDate)}
                {sep.daysRemaining !== null && ` (${sep.daysRemaining > 0 ? `${sep.daysRemaining} days remaining` : "Ended"})`}
              </div>
              <div>Needed if enrolling later: <strong>CMS-40B</strong> (Application for Enrollment in Part B) and <strong>CMS-L564</strong> (Request for Employment Information).</div>
            </div>
          )}
        </Section>
      )}
    </div>
  )
}
