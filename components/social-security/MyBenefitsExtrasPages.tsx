"use client"

import React, { useState, useMemo } from "react"
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import {
  formatIsoDate,
  formatUsDate,
  type SSColaEntry,
  type SSColaReconciliation,
  type SSDepositEntry,
  type SSKeyFigure,
  type SSLedgerEntry,
} from "@/lib/social-security-types"

// Verified on ssa.gov (2026-12-03)
export const SEEDED_COLA_ROWS: SSColaEntry[] = [
  { year: 2027, percent: 3.6, announcedDate: "2026-10-14", firstPaymentMonth: "January 2027", sourceUrl: "https://www.ssa.gov/cola/", verifiedOn: "2026-12-03", isSeeded: true },
  { year: 2026, percent: 2.8, announcedDate: "2025-10-15", firstPaymentMonth: "January 2026", sourceUrl: "https://www.ssa.gov/cola/", verifiedOn: "2026-12-03", isSeeded: true },
  { year: 2025, percent: 2.5, announcedDate: "2024-10-10", firstPaymentMonth: "January 2025", sourceUrl: "https://www.ssa.gov/cola/", verifiedOn: "2026-12-03", isSeeded: true },
  { year: 2024, percent: 3.2, announcedDate: "2023-10-12", firstPaymentMonth: "January 2024", sourceUrl: "https://www.ssa.gov/cola/", verifiedOn: "2026-12-03", isSeeded: true },
]

export const SEEDED_KEY_FIGURES: SSKeyFigure[] = [
  { label: "COLA 2027", year: "2027", value: "3.6%", sourceUrl: "https://www.ssa.gov/cola/", lastVerified: "2026-12-03", notes: "Announced 10-14-2026; starts Jan 2027 payments" },
  { label: "COLA 2026", year: "2026", value: "2.8%", sourceUrl: "https://www.ssa.gov/cola/", lastVerified: "2026-12-03" },
  { label: "Standard Medicare Part B Premium", year: "2027", value: "$209.40/mo", sourceUrl: "https://www.medicare.gov/basics/costs/medicare-costs", lastVerified: "2026-12-03", notes: "2027 standard Part B premium (up from $202.90 in 2026)" },
  { label: "Full Retirement Age (born 1960 or later)", year: "Current", value: "67", sourceUrl: "https://www.ssa.gov/benefits/retirement/planner/agereduction.html", lastVerified: "2026-12-03" },
  { label: "Social Security Taxable Earnings Base", year: "2027", value: "$192,300", sourceUrl: "https://www.ssa.gov/oact/cola/cbb.html", lastVerified: "2026-12-03", notes: "Verified on ssa.gov (up from $184,500 in 2026)" },
  { label: "Annual Earnings-Test Limit (under FRA)", year: "Current", value: "", sourceUrl: "https://www.ssa.gov/benefits/retirement/planner/whileworking.html", lastVerified: "", notes: "Enter current figure from ssa.gov", isUnverifiedPlaceholder: true },
  { label: "IRMAA Income Brackets (Part B surcharge)", year: "Current", value: "", sourceUrl: "https://www.medicare.gov/basics/costs/medicare-costs", lastVerified: "", notes: "Enter current brackets from medicare.gov", isUnverifiedPlaceholder: true },
]

const POSSIBLE_GAP_REASONS = [
  "The number entered is net instead of gross",
  "The old gross is not my most recent benefit",
  "Medicare premium or other deductions are included",
  "A benefit recomputation (earnings after claiming)",
  "Spouse or dependent changes",
  "WEP/GPO changes",
  "Tax withholding",
  "A retroactive payment",
]

// ==================== B3: COLA TRACKER ====================
export function ColaTrackerPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
  onCreateLedgerFromCola,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  onCreateLedgerFromCola: (prefill: Partial<SSLedgerEntry>) => void
}) {
  const savedRows = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "cola")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.cola as SSColaEntry })),
    [ssRecords]
  )

  const savedReconciliations = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "cola_reconciliation")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.reconciliation as SSColaReconciliation }))
        .sort((a, b) => (b.data?.year || 0) - (a.data?.year || 0)),
    [ssRecords]
  )

  const [recYear, setRecYear] = useState("2027")
  const [oldGross, setOldGross] = useState("")
  const [colaPct, setColaPct] = useState("3.6")
  const [colaSourceNote, setColaSourceNote] = useState("SSA announced 10-14-2026")
  const [noticeAmount, setNoticeAmount] = useState("")
  const [noticeBasis, setNoticeBasis] = useState<"" | "gross" | "net">("")
  const [partBPremium, setPartBPremium] = useState("209.40")
  const [partDOrIrmaa, setPartDOrIrmaa] = useState("0")
  const [federalTax, setFederalTax] = useState("0")
  const [otherDeductions, setOtherDeductions] = useState("0")
  const [checkedReasons, setCheckedReasons] = useState<string[]>([])
  const [recNotes, setRecNotes] = useState("")

  const [tableSort, setTableSort] = useDevicePref<"desc" | "asc">("slh_ss_cola_sort_v1", "desc")
  const [sectionsOpen, setSectionsOpen] = useDevicePref<Record<string, boolean>>("slh_ss_cola_sec_v1", {
    reminders: true,
    helper: true,
    savedRecs: true,
    table: true,
  })
  const allOpen = Object.values(sectionsOpen).every(Boolean)

  // Add / Edit COLA table row
  const [newRow, setNewRow] = useState({
    year: "",
    percent: "",
    announcedDate: "",
    firstPaymentMonth: "",
    grossBefore: "",
    grossAfter: "",
  })
  const [editingRowId, setEditingRowId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState({
    year: "",
    percent: "",
    announcedDate: "",
    firstPaymentMonth: "",
    grossBefore: "",
    grossAfter: "",
  })

  // Reconciliation math
  const oldGrossNum = Number(oldGross) || 0
  const colaPctNum = Number(colaPct) || 0
  const noticeNum = Number(noticeAmount) || 0
  const totalDeductions =
    (Number(partBPremium) || 0) +
    (Number(partDOrIrmaa) || 0) +
    (Number(federalTax) || 0) +
    (Number(otherDeductions) || 0)

  const hasInputs = oldGrossNum > 0 && colaPct !== "" && noticeNum > 0 && (noticeBasis === "gross" || noticeBasis === "net")
  const expectedNewGross = oldGrossNum > 0 ? oldGrossNum * (1 + colaPctNum / 100) : null
  const expectedNewNet = expectedNewGross !== null ? Math.max(0, expectedNewGross - totalDeductions) : null
  const noticeGrossBackedOut = noticeBasis === "net" ? noticeNum + totalDeductions : noticeNum
  const noticeNetComputed = noticeBasis === "net" ? noticeNum : Math.max(0, noticeNum - totalDeductions)
  const impliedOldGross =
    hasInputs && 1 + colaPctNum / 100 > 0 ? noticeGrossBackedOut / (1 + colaPctNum / 100) : null
  const gapAmount = hasInputs && expectedNewGross !== null ? noticeGrossBackedOut - expectedNewGross : null
  const gapPercent =
    hasInputs && expectedNewGross && expectedNewGross > 0 && gapAmount !== null
      ? (Math.abs(gapAmount) / expectedNewGross) * 100
      : null

  const combinedRows = useMemo(() => {
    const customYears = new Set(savedRows.map((r) => r.data.year))
    const merged = [
      ...savedRows,
      ...SEEDED_COLA_ROWS.filter((s) => !customYears.has(s.year)).map((s) => ({ id: `seed-${s.year}`, data: s })),
    ]
    return merged.sort((a, b) => (tableSort === "desc" ? b.data.year - a.data.year : a.data.year - b.data.year))
  }, [savedRows, tableSort])

  const handleSaveReconciliation = async () => {
    if (!hasInputs || expectedNewGross === null || impliedOldGross === null || gapAmount === null || gapPercent === null) {
      toast.error("Enter old gross, COLA %, notice amount, and choose Gross or Net first.")
      return
    }
    const yr = Number(recYear) || new Date().getFullYear()
    const rec: SSColaReconciliation = {
      year: yr,
      oldGross: oldGrossNum,
      colaPct: colaPctNum,
      colaSourceNote,
      noticeAmount: noticeNum,
      noticeBasis: noticeBasis as "gross" | "net",
      partBPremium: Number(partBPremium) || 0,
      partDOrIrmaa: Number(partDOrIrmaa) || 0,
      federalTax: Number(federalTax) || 0,
      otherDeductions: Number(otherDeductions) || 0,
      expectedNewGross: Number(expectedNewGross.toFixed(2)),
      impliedNoticeGross: Number(noticeGrossBackedOut.toFixed(2)),
      impliedOldGross: Number(impliedOldGross.toFixed(2)),
      gapAmount: Number(gapAmount.toFixed(2)),
      gapPercent: Number(gapPercent.toFixed(2)),
      checkedReasons,
      notes: recNotes.trim(),
      savedAt: new Date().toISOString(),
    }
    const existing = savedReconciliations.find((r) => r.data.year === yr)
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: `COLA Reconciliation ${yr}`,
      item_metadata: { ssKind: "cola_reconciliation", reconciliation: rec },
    }
    if (existing) {
      await updateItem(existing.id, payload)
      toast.success(`Updated ${yr} COLA reconciliation`)
    } else {
      await addItem(payload)
      toast.success(`Saved ${yr} COLA reconciliation`)
    }
  }

  const loadReconciliation = (rec: SSColaReconciliation) => {
    setRecYear(String(rec.year))
    setOldGross(String(rec.oldGross))
    setColaPct(String(rec.colaPct))
    setColaSourceNote(rec.colaSourceNote || "SSA announced")
    setNoticeAmount(String(rec.noticeAmount))
    setNoticeBasis(rec.noticeBasis)
    setPartBPremium(String(rec.partBPremium))
    setPartDOrIrmaa(String(rec.partDOrIrmaa))
    setFederalTax(String(rec.federalTax))
    setOtherDeductions(String(rec.otherDeductions))
    setCheckedReasons(rec.checkedReasons || [])
    setRecNotes(rec.notes || "")
    toast.success(`Loaded ${rec.year} reconciliation`)
  }

  const askSsaScript = hasInputs && expectedNewGross !== null && impliedOldGross !== null
    ? `Hi, I'm calling about my ${recYear} COLA notice. My previous monthly gross was $${oldGrossNum.toFixed(2)}. With the ${colaPctNum}% COLA, I expected about $${expectedNewGross.toFixed(2)} gross, but my notice shows $${noticeNum.toFixed(2)} (${noticeBasis === "net" ? `net after $${totalDeductions.toFixed(2)} in deductions, which equals $${noticeGrossBackedOut.toFixed(2)} gross` : "gross"}). That implies a prior gross of about $${impliedOldGross.toFixed(2)}. Could you walk me through the exact gross benefit, any recomputation, and each deduction on my ${recYear} benefit?`
    : ""

  const handleAddCola = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRow.year || !newRow.percent) return
    const yr = Number(newRow.year)
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: `COLA ${yr} (${newRow.percent}%)`,
      item_metadata: {
        ssKind: "cola",
        cola: {
          year: yr,
          percent: Number(newRow.percent),
          announcedDate: newRow.announcedDate,
          firstPaymentMonth: newRow.firstPaymentMonth || `January ${yr}`,
          grossBefore: newRow.grossBefore !== "" ? Number(newRow.grossBefore) : undefined,
          grossAfter: newRow.grossAfter !== "" ? Number(newRow.grossAfter) : undefined,
        },
      },
    }
    const existing = savedRows.find((r) => r.data.year === yr)
    if (existing) {
      await updateItem(existing.id, payload)
      toast.success(`Updated COLA ${yr}`)
    } else {
      await addItem(payload)
      toast.success(`Added COLA ${yr}`)
    }
    setNewRow({ year: "", percent: "", announcedDate: "", firstPaymentMonth: "", grossBefore: "", grossAfter: "" })
  }

  const startEditRow = (item: { id: string; data: SSColaEntry }) => {
    setEditingRowId(item.id)
    setEditDraft({
      year: String(item.data.year),
      percent: String(item.data.percent),
      announcedDate: item.data.announcedDate || "",
      firstPaymentMonth: item.data.firstPaymentMonth || `January ${item.data.year}`,
      grossBefore: item.data.grossBefore !== undefined ? String(item.data.grossBefore) : "",
      grossAfter: item.data.grossAfter !== undefined ? String(item.data.grossAfter) : "",
    })
  }

  const saveEditRow = async (item: { id: string; data: SSColaEntry }) => {
    const yr = Number(editDraft.year) || item.data.year
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: `COLA ${yr} (${editDraft.percent}%)`,
      item_metadata: {
        ssKind: "cola",
        cola: {
          ...item.data,
          year: yr,
          percent: Number(editDraft.percent) || 0,
          announcedDate: editDraft.announcedDate,
          firstPaymentMonth: editDraft.firstPaymentMonth || `January ${yr}`,
          grossBefore: editDraft.grossBefore !== "" ? Number(editDraft.grossBefore) : undefined,
          grossAfter: editDraft.grossAfter !== "" ? Number(editDraft.grossAfter) : undefined,
          isSeeded: false,
        },
      },
    }
    if (item.id.startsWith("seed-")) {
      await addItem(payload)
    } else {
      await updateItem(item.id, payload)
    }
    setEditingRowId(null)
    toast.success(`Saved COLA ${yr}`)
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">COLA Tracker &amp; Notice Reconciler</h1>
          <p className="text-xs text-slate-400">
            Compare your SSA COLA notice against gross &amp; net estimates, check deductions, and save reconciliations by year.
          </p>
        </div>
        <CollapseAllToggle
          allExpanded={allOpen}
          onToggle={() => {
            const n = !allOpen
            setSectionsOpen({ reminders: n, helper: n, savedRecs: n, table: n })
          }}
        />
      </div>

      {/* In-app reminders */}
      {sectionsOpen.reminders && (
        <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-200 space-y-1">
          <div>• <strong>COLA is announced each October.</strong> 2027 COLA: <strong>3.6%</strong> (SSA announced 10-14-2026).</div>
          <div>• <strong>Watch for your COLA notice</strong> in the mail or my Social Security account (usually December).</div>
        </div>
      )}

      {/* Reconciler */}
      {sectionsOpen.helper && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-black text-white">COLA Notice Reconciler (Estimate Only)</div>
              <div className="text-[11px] text-slate-400">
                Always verify gross vs. net and deductions — SSA rounding may differ slightly.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-400 font-bold">Year:</label>
              <input
                type="number"
                value={recYear}
                onChange={(e) => setRecYear(e.target.value)}
                className="w-20 h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-bold"
              />
            </div>
          </div>

          {/* Core Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="text-slate-400 font-bold block mb-1">Old Monthly Gross (before deductions)</label>
              <input
                type="number"
                step="0.01"
                value={oldGross}
                onChange={(e) => setOldGross(e.target.value)}
                placeholder="e.g. 1800.00"
                className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-400 font-bold">COLA %</label>
                <span className="text-[10px] text-emerald-300">{colaSourceNote}</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  value={colaPct}
                  onChange={(e) => setColaPct(e.target.value)}
                  className="w-24 h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
                <input
                  type="text"
                  value={colaSourceNote}
                  onChange={(e) => setColaSourceNote(e.target.value)}
                  placeholder="Source note (editable)"
                  className="flex-1 h-9 px-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300"
                />
              </div>
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Amount Shown on Notice ($)</label>
              <input
                type="number"
                step="0.01"
                value={noticeAmount}
                onChange={(e) => setNoticeAmount(e.target.value)}
                placeholder="e.g. 1850.00"
                className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
            </div>
          </div>

          {/* REQUIRED Gross vs Net Selector */}
          <div className="p-3 rounded-xl bg-slate-950 border border-blue-500/35 space-y-1.5">
            <div className="font-bold text-blue-200">
              This notice number is: <span className="text-rose-400">* Required</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setNoticeBasis("gross")}
                className={`min-h-[38px] px-3.5 rounded-xl border font-bold cursor-pointer ${
                  noticeBasis === "gross"
                    ? "bg-blue-600 border-blue-400 text-white"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                }`}
              >
                Gross before deductions
              </button>
              <button
                type="button"
                onClick={() => setNoticeBasis("net")}
                className={`min-h-[38px] px-3.5 rounded-xl border font-bold cursor-pointer ${
                  noticeBasis === "net"
                    ? "bg-blue-600 border-blue-400 text-white"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                }`}
              >
                Net deposit after deductions
              </button>
            </div>
          </div>

          {/* Deductions */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="text-slate-400 font-bold block mb-1">Part B Premium ($)</label>
              <input
                type="number"
                step="0.01"
                value={partBPremium}
                onChange={(e) => setPartBPremium(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
              <span className="text-[10px] text-slate-500">Default 2027 std $209.40 (editable; $0 if declined)</span>
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Part D / IRMAA ($)</label>
              <input
                type="number"
                step="0.01"
                value={partDOrIrmaa}
                onChange={(e) => setPartDOrIrmaa(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Federal Tax Withholding ($)</label>
              <input
                type="number"
                step="0.01"
                value={federalTax}
                onChange={(e) => setFederalTax(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Other Deductions ($)</label>
              <input
                type="number"
                step="0.01"
                value={otherDeductions}
                onChange={(e) => setOtherDeductions(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
            </div>
          </div>

          {/* Side-by-Side Comparison */}
          {expectedNewGross !== null && (
            <div className="space-y-3">
              {!noticeBasis && noticeNum > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 font-semibold">
                  Select whether ${noticeNum.toFixed(2)} is Gross before deductions or Net deposit after deductions to reconcile.
                </div>
              )}

              {hasInputs && expectedNewNet !== null && impliedOldGross !== null && gapAmount !== null && gapPercent !== null && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Gross Comparison</div>
                      <div>Expected new gross: <strong className="text-emerald-300">${expectedNewGross.toFixed(2)}</strong></div>
                      <div>
                        {noticeBasis === "net" ? "Backed-out notice gross" : "Notice gross"}:{" "}
                        <strong className="text-white">${noticeGrossBackedOut.toFixed(2)}</strong>
                      </div>
                      <div className={gapPercent > 1.5 ? "text-amber-300 font-bold" : "text-emerald-300 font-bold"}>
                        Difference: {gapAmount >= 0 ? "+" : ""}${gapAmount.toFixed(2)} ({gapPercent.toFixed(1)}%)
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Net Deposit Comparison</div>
                      <div>Expected new net: <strong className="text-emerald-300">${expectedNewNet.toFixed(2)}</strong></div>
                      <div>
                        {noticeBasis === "net" ? "Notice net" : "Notice net (after deductions)"}:{" "}
                        <strong className="text-white">${noticeNetComputed.toFixed(2)}</strong>
                      </div>
                      <div className="text-[11px] text-slate-400">Total deductions: ${totalDeductions.toFixed(2)}</div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-blue-500/30 space-y-1">
                      <div className="text-[10px] font-bold uppercase text-blue-300">Reverse Check</div>
                      <div>Old gross implied by the notice:</div>
                      <div className="text-base font-black text-blue-200">${impliedOldGross.toFixed(2)}</div>
                      <div className="text-[10px] text-slate-400">
                        = ${noticeGrossBackedOut.toFixed(2)} / (1 + {colaPctNum}%)
                      </div>
                    </div>
                  </div>

                  {/* > 1.5% Gap: Possible Reasons + Ask SSA Script + Create Ledger Entry */}
                  {gapPercent > 1.5 && (
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-amber-200 flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          Gap is {gapPercent.toFixed(1)}% ({gapAmount >= 0 ? "+" : ""}${gapAmount.toFixed(2)}). Possible reasons to check (not conclusions):
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onCreateLedgerFromCola({
                              effectiveDate: `${recYear}-01-01`,
                              changeType: "COLA increase",
                              grossBefore: oldGrossNum,
                              grossAfter: Number(noticeGrossBackedOut.toFixed(2)),
                              netBefore: Math.max(0, Number((oldGrossNum - totalDeductions).toFixed(2))),
                              netAfter: Number(noticeNetComputed.toFixed(2)),
                              reason: `COLA ${colaPctNum}% (${recYear}) — gap ${gapAmount >= 0 ? "+" : ""}$${gapAmount.toFixed(2)} (${gapPercent.toFixed(1)}%)`,
                              understandWhy: "not_sure",
                              status: "Question for SSA",
                              notes: checkedReasons.length ? `Possible reasons checked: ${checkedReasons.join("; ")}` : recNotes,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                        >
                          Create ledger entry
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {POSSIBLE_GAP_REASONS.map((reason) => {
                          const checked = checkedReasons.includes(reason)
                          return (
                            <label key={reason} className="flex items-center gap-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800 cursor-pointer text-slate-200">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCheckedReasons((prev) =>
                                    checked ? prev.filter((r) => r !== reason) : [...prev, reason]
                                  )
                                }
                                className="h-3.5 w-3.5 accent-amber-500"
                              />
                              <span>{reason}</span>
                            </label>
                          )
                        })}
                      </div>

                      <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-blue-300">&quot;Ask SSA&quot; Call Script</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(askSsaScript)
                              toast.success("Call script copied")
                            }}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy script
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed">{askSsaScript}</p>
                      </div>
                    </div>
                  )}

                  {/* Save Reconciliation */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={recNotes}
                      onChange={(e) => setRecNotes(e.target.value)}
                      placeholder="Reconciliation notes (e.g. confirmed with SSA rep)..."
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white"
                    />
                    <button
                      type="button"
                      onClick={handleSaveReconciliation}
                      className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" /> Save {recYear} reconciliation
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Saved Reconciliations by Year */}
      {sectionsOpen.savedRecs && savedReconciliations.length > 0 && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2 text-xs">
          <div className="font-black text-white">Saved Reconciliations by Year ({savedReconciliations.length})</div>
          <div className="space-y-1.5">
            {savedReconciliations.map(({ id, data }) => (
              <div key={id} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-white">{data.year}</span>
                  <span className="text-slate-400 ml-2">
                    Old ${data.oldGross.toFixed(2)} × {data.colaPct}% → Exp ${data.expectedNewGross.toFixed(2)} vs Notice ${data.impliedNoticeGross.toFixed(2)} ({data.gapPercent.toFixed(1)}% gap)
                  </span>
                  {data.notes && <div className="text-[11px] text-slate-400 mt-0.5">{data.notes}</div>}
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => loadReconciliation(data)} className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 font-bold cursor-pointer">
                    Load
                  </button>
                  <button type="button" onClick={() => deleteItem(id)} className="p-1.5 text-rose-400 cursor-pointer">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* COLA Table + Editable Rows + Add Row */}
      {sectionsOpen.table && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black text-white">COLA History &amp; My Gross</span>
            <select
              aria-label="Sort COLA table"
              value={tableSort}
              onChange={(e) => setTableSort(e.target.value as "desc" | "asc")}
              className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            >
              <option value="desc">Year: Newest first</option>
              <option value="asc">Year: Oldest first</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Year</th>
                  <th className="py-2 pr-3">COLA %</th>
                  <th className="py-2 pr-3">Announced</th>
                  <th className="py-2 pr-3">First Payment</th>
                  <th className="py-2 pr-3">My Gross</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {combinedRows.map((item) => {
                  const { id, data } = item
                  const isEditing = editingRowId === id
                  if (isEditing) {
                    return (
                      <tr key={id} className="bg-slate-950/70">
                        <td className="py-2 pr-2"><input type="number" value={editDraft.year} onChange={(e) => setEditDraft({ ...editDraft, year: e.target.value })} className="w-16 h-8 px-1.5 rounded bg-slate-900 border border-slate-700 text-white" /></td>
                        <td className="py-2 pr-2"><input type="number" step="0.1" value={editDraft.percent} onChange={(e) => setEditDraft({ ...editDraft, percent: e.target.value })} className="w-16 h-8 px-1.5 rounded bg-slate-900 border border-slate-700 text-white" /></td>
                        <td className="py-2 pr-2"><input type="date" value={editDraft.announcedDate} onChange={(e) => setEditDraft({ ...editDraft, announcedDate: e.target.value })} className="h-8 px-1.5 rounded bg-slate-900 border border-slate-700 text-white" /></td>
                        <td className="py-2 pr-2"><input type="text" value={editDraft.firstPaymentMonth} onChange={(e) => setEditDraft({ ...editDraft, firstPaymentMonth: e.target.value })} className="w-28 h-8 px-1.5 rounded bg-slate-900 border border-slate-700 text-white" /></td>
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-1">
                            <input type="number" step="0.01" placeholder="Before" value={editDraft.grossBefore} onChange={(e) => setEditDraft({ ...editDraft, grossBefore: e.target.value })} className="w-20 h-8 px-1.5 rounded bg-slate-900 border border-slate-700 text-white" />
                            <span>→</span>
                            <input type="number" step="0.01" placeholder="After" value={editDraft.grossAfter} onChange={(e) => setEditDraft({ ...editDraft, grossAfter: e.target.value })} className="w-20 h-8 px-1.5 rounded bg-slate-900 border border-slate-700 text-white" />
                          </div>
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          <button type="button" onClick={() => saveEditRow(item)} className="px-2 py-1 rounded bg-emerald-600 text-white font-bold mr-1 cursor-pointer"><Check className="h-3.5 w-3.5 inline" /></button>
                          <button type="button" onClick={() => setEditingRowId(null)} className="px-2 py-1 rounded bg-slate-800 text-slate-300 cursor-pointer"><X className="h-3.5 w-3.5 inline" /></button>
                        </td>
                      </tr>
                    )
                  }
                  return (
                    <tr key={id}>
                      <td className="py-2 pr-3 font-bold text-white">{data.year}</td>
                      <td className="py-2 pr-3 font-bold text-emerald-300">{data.percent}%</td>
                      <td className="py-2 pr-3 text-slate-300">{formatUsDate(data.announcedDate)}</td>
                      <td className="py-2 pr-3 text-slate-300">{data.firstPaymentMonth || "—"}</td>
                      <td className="py-2 pr-3 text-slate-300">
                        {data.grossBefore !== undefined || data.grossAfter !== undefined
                          ? `$${data.grossBefore ?? "?"} → $${data.grossAfter ?? "?"}`
                          : "—"}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap space-x-1">
                        <HealthTooltip content="Edit row & My Gross">
                          <button type="button" onClick={() => startEditRow(item)} className="p-1 text-slate-300 hover:text-white cursor-pointer">
                            <Pencil className="h-3.5 w-3.5 inline" />
                          </button>
                        </HealthTooltip>
                        {!id.startsWith("seed-") && (
                          <button type="button" onClick={() => deleteItem(id)} className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer">
                            <Trash2 className="h-3.5 w-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleAddCola} className="pt-3 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <input type="number" placeholder="Year" required value={newRow.year} onChange={(e) => setNewRow({ ...newRow, year: e.target.value })} className="h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input type="number" step="0.1" placeholder="%" required value={newRow.percent} onChange={(e) => setNewRow({ ...newRow, percent: e.target.value })} className="h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input type="date" value={newRow.announcedDate} onChange={(e) => setNewRow({ ...newRow, announcedDate: e.target.value })} className="h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input type="number" step="0.01" placeholder="Gross before" value={newRow.grossBefore} onChange={(e) => setNewRow({ ...newRow, grossBefore: e.target.value })} className="h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input type="number" step="0.01" placeholder="Gross after" value={newRow.grossAfter} onChange={(e) => setNewRow({ ...newRow, grossAfter: e.target.value })} className="h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <button type="submit" className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

// ==================== B4: DEPOSIT LOG ====================
export function DepositLogPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
  onPrefillLedger,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  onPrefillLedger: (prefill: Partial<SSLedgerEntry>) => void
}) {
  const rawDeposits = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "deposit")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.deposit as SSDepositEntry })),
    [ssRecords]
  )

  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"date_desc" | "date_asc" | "amount_desc" | "amount_asc" | "variance">("slh_ss_dep_sort_v1", "date_desc")
  const [date, setDate] = useState(() => formatIsoDate(new Date()))
  const [amount, setAmount] = useState("")
  const [expectedAmount, setExpectedAmount] = useState("")
  const [note, setNote] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showMissingChecklist, setShowMissingChecklist] = useState(false)

  const deposits = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = rawDeposits.filter((d) => {
      if (!q) return true
      return `${d.data.date} ${d.data.amount} ${d.data.note || ""}`.toLowerCase().includes(q)
    })
    return [...filtered].sort((a, b) => {
      if (sortBy === "date_desc") return (b.data.date || "").localeCompare(a.data.date || "")
      if (sortBy === "date_asc") return (a.data.date || "").localeCompare(b.data.date || "")
      if (sortBy === "amount_desc") return (b.data.amount || 0) - (a.data.amount || 0)
      if (sortBy === "amount_asc") return (a.data.amount || 0) - (b.data.amount || 0)
      if (sortBy === "variance") {
        const va = a.data.expectedAmount !== undefined ? Math.abs(a.data.amount - a.data.expectedAmount) : 0
        const vb = b.data.expectedAmount !== undefined ? Math.abs(b.data.amount - b.data.expectedAmount) : 0
        return vb - va
      }
      return 0
    })
  }, [rawDeposits, search, sortBy])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!amount) return
    const dep: SSDepositEntry = {
      date,
      amount: Number(amount),
      expectedAmount: expectedAmount !== "" ? Number(expectedAmount) : undefined,
      note: note.trim(),
    }
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: `Deposit ${date} ($${amount})`,
      item_metadata: { ssKind: "deposit", deposit: dep },
    }
    if (editingId) {
      await updateItem(editingId, payload)
      setEditingId(null)
      toast.success("Deposit updated")
    } else {
      await addItem(payload)
      toast.success("Deposit logged")
    }
    setAmount("")
    setExpectedAmount("")
    setNote("")
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Deposit Log</h1>
          <p className="text-xs text-slate-400">Record monthly deposits, compare expected vs actual, and spot changes over $1.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowMissingChecklist((v) => !v)}
          className="min-h-[40px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-bold cursor-pointer"
        >
          Payment not received?
        </button>
      </div>

      {showMissingChecklist && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-100 space-y-1.5">
          <div className="font-bold text-amber-200">Verified SSA Guidance — Missing or Late Payment Checklist:</div>
          <div>1. Check your bank or financial institution first (banks sometimes have posting delays).</div>
          <div>2. Allow <strong>three additional mailing/business days</strong> after your scheduled payment date before contacting SSA.</div>
          <div>3. Check your <strong>my Social Security</strong> account for any notices or direct-deposit alerts.</div>
          <div>4. If still missing, call SSA at <strong>1-800-772-1213</strong> (TTY 1-800-325-0778) or contact your local SSA office.</div>
        </div>
      )}

      <form onSubmit={handleSave} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
        <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <input type="number" step="0.01" required placeholder="Actual received ($)" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <input type="number" step="0.01" placeholder="Expected ($ opt.)" value={expectedAmount} onChange={(e) => setExpectedAmount(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <button type="submit" className="h-10 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> {editingId ? "Update" : "Log Deposit"}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search deposits..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort deposits" value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="date_desc">Date: Newest first</option>
          <option value="date_asc">Date: Oldest first</option>
          <option value="amount_desc">Amount: Highest first</option>
          <option value="amount_asc">Amount: Lowest first</option>
          <option value="variance">Expected vs Actual diff</option>
        </select>
      </div>

      <div className="space-y-2">
        {deposits.map((dep, idx) => {
          const prev = deposits[idx + 1]
          const diff = prev ? dep.data.amount - prev.data.amount : 0
          const changed = prev && Math.abs(diff) > 1
          const expDiff = dep.data.expectedAmount !== undefined ? dep.data.amount - dep.data.expectedAmount : null
          return (
            <div key={dep.id} className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-black text-white">${dep.data.amount.toFixed(2)}</span>
                  <span className="text-xs text-slate-400 ml-2">{formatUsDate(dep.data.date)}</span>
                  {expDiff !== null && (
                    <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded font-bold ${Math.abs(expDiff) > 1 ? "bg-amber-500/20 text-amber-200" : "bg-emerald-500/20 text-emerald-300"}`}>
                      vs Expected ${dep.data.expectedAmount?.toFixed(2)} ({expDiff >= 0 ? "+" : ""}${expDiff.toFixed(2)})
                    </span>
                  )}
                  {dep.data.note && <div className="text-[11px] text-slate-400">{dep.data.note}</div>}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(dep.id)
                      setDate(dep.data.date)
                      setAmount(String(dep.data.amount))
                      setExpectedAmount(dep.data.expectedAmount !== undefined ? String(dep.data.expectedAmount) : "")
                      setNote(dep.data.note || "")
                    }}
                    className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => deleteItem(dep.id)} className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {changed && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                  <span>
                    Your payment changed by {diff > 0 ? "+" : ""}${diff.toFixed(2)}. Add it to the ledger?
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onPrefillLedger({
                        effectiveDate: dep.data.date,
                        netBefore: prev.data.amount,
                        netAfter: dep.data.amount,
                        grossBefore: prev.data.amount,
                        grossAfter: dep.data.amount,
                        reason: `Detected from Deposit Log (${diff > 0 ? "+" : ""}$${diff.toFixed(2)})`,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                  >
                    Add to Ledger
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ==================== B5: KEY FIGURES ====================
export function KeyFiguresPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
}) {
  const saved = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "key_figure")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.keyFigure as SSKeyFigure })),
    [ssRecords]
  )

  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"az" | "za">("slh_ss_kf_sort_v1", "az")

  const combined = useMemo(() => {
    const savedLabels = new Set(saved.map((s) => s.data.label.toLowerCase()))
    const all = [
      ...saved,
      ...SEEDED_KEY_FIGURES.filter((k) => !savedLabels.has(k.label.toLowerCase())).map((k, i) => ({
        id: `seed-kf-${i}`,
        data: k,
      })),
    ]
    const q = search.trim().toLowerCase()
    const filtered = q
      ? all.filter((it) => `${it.data.label} ${it.data.value} ${it.data.notes || ""}`.toLowerCase().includes(q))
      : all
    return [...filtered].sort((a, b) =>
      sortBy === "az" ? a.data.label.localeCompare(b.data.label) : b.data.label.localeCompare(a.data.label)
    )
  }, [saved, search, sortBy])

  const [newFig, setNewFig] = useState<SSKeyFigure>({
    label: "",
    year: String(new Date().getFullYear()),
    value: "",
    sourceUrl: "https://www.ssa.gov",
    lastVerified: formatIsoDate(new Date()),
    notes: "",
  })

  const isStale = (iso?: string) => {
    if (!iso) return true
    const d = new Date(iso)
    if (isNaN(d.getTime())) return true
    return Date.now() - d.getTime() > 365 * 24 * 60 * 60 * 1000
  }

  const handleSaveValue = async (item: { id: string; data: SSKeyFigure }, nextVal: string) => {
    const updated: SSKeyFigure = {
      ...item.data,
      value: nextVal,
      lastVerified: formatIsoDate(new Date()),
      isUnverifiedPlaceholder: false,
    }
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: `Key Figure: ${updated.label}`,
      item_metadata: { ssKind: "key_figure", keyFigure: updated },
    }
    if (item.id.startsWith("seed-")) {
      await addItem(payload)
    } else {
      await updateItem(item.id, payload)
    }
    toast.success("Key figure saved")
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div>
        <h1 className="text-base sm:text-lg font-black text-white">Key Figures (Editable &amp; Source-Dated)</h1>
        <p className="text-xs text-slate-400">
          Every figure shows its official source and last-verified date. Figures older than 1 year are flagged stale.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search key figures..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort key figures" value={sortBy} onChange={(e) => setSortBy(e.target.value as "az" | "za")} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="az">Name: A–Z</option>
          <option value="za">Name: Z–A</option>
        </select>
      </div>

      <div className="space-y-2">
        {combined.map((item) => {
          const stale = isStale(item.data.lastVerified)
          return (
            <div key={item.id} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black text-white">{item.data.label}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">{item.data.year}</span>
                  {stale && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                      {item.data.lastVerified ? "Stale (>1 yr)" : "Enter from official page"}
                    </span>
                  )}
                </div>
                {item.data.notes && <div className="text-[11px] text-slate-400 mt-0.5">{item.data.notes}</div>}
                <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                  <span>Verified: {item.data.lastVerified ? formatUsDate(item.data.lastVerified) : "Not yet"}</span>
                  {item.data.sourceUrl && (
                    <a href={item.data.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline inline-flex items-center gap-1">
                      Official source <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  defaultValue={item.data.value}
                  placeholder="Enter figure..."
                  onBlur={(e) => {
                    if (e.target.value !== item.data.value) {
                      handleSaveValue(item, e.target.value)
                    }
                  }}
                  className="w-36 h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-bold"
                />
                {!item.id.startsWith("seed-") && (
                  <button type="button" onClick={() => deleteItem(item.id)} className="p-1.5 text-rose-400 cursor-pointer">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!newFig.label.trim()) return
          await addItem({
            type: "social-security",
            category: "Social Security",
            title: `Key Figure: ${newFig.label}`,
            item_metadata: { ssKind: "key_figure", keyFigure: { ...newFig, lastVerified: formatIsoDate(new Date()) } },
          })
          setNewFig({ label: "", year: String(new Date().getFullYear()), value: "", sourceUrl: "https://www.ssa.gov", lastVerified: formatIsoDate(new Date()), notes: "" })
          toast.success("Key figure added")
        }}
        className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
      >
        <input type="text" required placeholder="Figure name" value={newFig.label} onChange={(e) => setNewFig({ ...newFig, label: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Value (e.g. $209.40)" value={newFig.value} onChange={(e) => setNewFig({ ...newFig, value: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="url" placeholder="Official URL" value={newFig.sourceUrl} onChange={(e) => setNewFig({ ...newFig, sourceUrl: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <button type="submit" className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Figure
        </button>
      </form>
    </div>
  )
}
