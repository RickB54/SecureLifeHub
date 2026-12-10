"use client"

import React, { useState, useMemo } from "react"
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Settings2,
  Trash2,
  Wallet,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { saveAs } from "file-saver"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
import {
  formatIsoDate,
  formatUsDate,
  validateIsoDateField,
  type SSDepositEntry,
  type SSLedgerEntry,
  type SSPaymentType,
  type SSUsualSplitLine,
  type SSWhereItWentLine,
  type SSWhereItWentType,
} from "@/lib/social-security-types"
import { SSHelpTooltip } from "./SSHelpTooltip"

const PAYMENT_TYPES: SSPaymentType[] = [
  "Monthly benefit",
  "COLA adjustment",
  "Back pay",
  "Medicare premium deduction",
  "Other",
]

const WHERE_TYPES: SSWhereItWentType[] = ["Paid out", "Kept", "Owed to me", "I owe"]

const LAST_PAYMENT_LS_KEY = "slh_ss_last_payment_v1"
const USUAL_SPLIT_LS_KEY = "slh_ss_usual_split_v1"

function csvEscape(v: unknown): string {
  const s = String(v ?? "")
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

export function loadUsualSplitLines(): SSUsualSplitLine[] {
  try {
    const raw = getActiveLocalItem(USUAL_SPLIT_LS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveUsualSplitLines(lines: SSUsualSplitLine[]): void {
  setActiveLocalItem(USUAL_SPLIT_LS_KEY, JSON.stringify(lines))
}

export function DepositLogEnhanced({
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

  const [subView, setSubView] = useState<"payments" | "balances" | "summaries">("payments")
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"date_desc" | "date_asc" | "amount_desc" | "amount_asc" | "variance">(
    "slh_ss_dep_sort_v1",
    "date_desc"
  )
  const [showMissingChecklist, setShowMissingChecklist] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [showUsualSplitModal, setShowUsualSplitModal] = useState(false)
  const [expandedWhereIds, setExpandedWhereIds] = useState<Record<string, boolean>>({})

  // Last-entry memory for quick payment entry
  const loadLastPayment = () => {
    try {
      const raw = getActiveLocalItem(LAST_PAYMENT_LS_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }

  const [editingId, setEditingId] = useState<string | null>(null)
  const [date, setDate] = useState(() => formatIsoDate(new Date()))
  const [amount, setAmount] = useState("")
  const [paymentType, setPaymentType] = useState<SSPaymentType>("Monthly benefit")
  const [expectedAmount, setExpectedAmount] = useState("")
  const [note, setNote] = useState("")
  const [applyUsualOnNew, setApplyUsualOnNew] = useState(true)

  // Usual split state (per user)
  const [usualSplit, setUsualSplit] = useState<SSUsualSplitLine[]>(() => loadUsualSplitLines())
  const [newUsual, setNewUsual] = useState<{ recipient: string; purpose: string; amount: string; type: SSWhereItWentType; note: string }>({
    recipient: "",
    purpose: "",
    amount: "",
    type: "Paid out",
    note: "",
  })

  // Inline "Add where-it-went line" draft keyed by deposit id
  const [lineDrafts, setLineDrafts] = useState<
    Record<string, { recipient: string; purpose: string; amount: string; date: string; type: SSWhereItWentType; note: string }>
  >({})

  const openQuickAdd = () => {
    const last = loadLastPayment()
    setEditingId(null)
    setDate(formatIsoDate(new Date()))
    setAmount(last?.amount ? String(last.amount) : "")
    setPaymentType(last?.paymentType || "Monthly benefit")
    setExpectedAmount(last?.expectedAmount ? String(last.expectedAmount) : "")
    setNote("")
    setApplyUsualOnNew(usualSplit.length > 0)
    setShowAddForm(true)
  }

  // Gather past recipient & purpose suggestions from all payments + usual split
  const { recipientSuggestions, purposeSuggestions } = useMemo(() => {
    const recs = new Set<string>()
    const purps = new Set<string>()
    for (const u of usualSplit) {
      if (u.recipient) recs.add(u.recipient)
      if (u.purpose) purps.add(u.purpose)
    }
    for (const d of rawDeposits) {
      for (const l of d.data.whereItWent || []) {
        if (l.recipient) recs.add(l.recipient)
        if (l.purpose) purps.add(l.purpose)
      }
    }
    return {
      recipientSuggestions: Array.from(recs).sort(),
      purposeSuggestions: Array.from(purps).sort(),
    }
  }, [rawDeposits, usualSplit])

  // Month & YTD totals
  const now = new Date()
  const curMonthPrefix = formatIsoDate(now).slice(0, 7)
  const curYearPrefix = formatIsoDate(now).slice(0, 4)

  const totals = useMemo(() => {
    let monthTotal = 0
    let ytdTotal = 0
    for (const d of rawDeposits) {
      const amt = Number(d.data.amount) || 0
      if ((d.data.date || "").startsWith(curMonthPrefix)) monthTotal += amt
      if ((d.data.date || "").startsWith(curYearPrefix)) ytdTotal += amt
    }
    return { monthTotal, ytdTotal }
  }, [rawDeposits, curMonthPrefix, curYearPrefix])

  const deposits = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = rawDeposits.filter((d) => {
      if (!q) return true
      const whereText = (d.data.whereItWent || []).map((l) => `${l.recipient} ${l.purpose} ${l.note || ""}`).join(" ")
      return `${d.data.date} ${d.data.amount} ${d.data.paymentType || ""} ${d.data.note || ""} ${whereText}`
        .toLowerCase()
        .includes(q)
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

  // Running balances from "Owed to me" (+) and "I owe" (-) lines
  const balancesByRecipient = useMemo(() => {
    const map = new Map<
      string,
      {
        recipient: string
        openNet: number // positive => they owe you; negative => you owe them
        lines: Array<{ depositId: string; depositDate: string; line: SSWhereItWentLine }>
      }
    >()
    for (const dep of rawDeposits) {
      for (const line of dep.data.whereItWent || []) {
        if (line.type !== "Owed to me" && line.type !== "I owe") continue
        const key = (line.recipient || "Unspecified").trim()
        const entry = map.get(key) || { recipient: key, openNet: 0, lines: [] }
        if (!line.settled) {
          entry.openNet += line.type === "Owed to me" ? Number(line.amount) || 0 : -(Number(line.amount) || 0)
        }
        entry.lines.push({ depositId: dep.id, depositDate: dep.data.date, line })
        map.set(key, entry)
      }
    }
    return Array.from(map.values()).sort((a, b) => Math.abs(b.openNet) - Math.abs(a.openNet))
  }, [rawDeposits])

  // Summaries by recipient & by purpose (Month & YTD)
  const summaries = useMemo(() => {
    const byRecipient = new Map<string, { month: number; ytd: number }>()
    const byPurpose = new Map<string, { month: number; ytd: number }>()
    for (const dep of rawDeposits) {
      for (const line of dep.data.whereItWent || []) {
        const amt = Number(line.amount) || 0
        const dStr = line.date || dep.data.date || ""
        const inMonth = dStr.startsWith(curMonthPrefix)
        const inYear = dStr.startsWith(curYearPrefix)
        if (!inMonth && !inYear) continue

        const rKey = (line.recipient || "Unspecified").trim()
        const rCur = byRecipient.get(rKey) || { month: 0, ytd: 0 }
        if (inMonth) rCur.month += amt
        if (inYear) rCur.ytd += amt
        byRecipient.set(rKey, rCur)

        const pKey = (line.purpose || "Unspecified").trim()
        const pCur = byPurpose.get(pKey) || { month: 0, ytd: 0 }
        if (inMonth) pCur.month += amt
        if (inYear) pCur.ytd += amt
        byPurpose.set(pKey, pCur)
      }
    }
    return {
      byRecipient: Array.from(byRecipient.entries()).sort((a, b) => b[1].ytd - a[1].ytd),
      byPurpose: Array.from(byPurpose.entries()).sort((a, b) => b[1].ytd - a[1].ytd),
    }
  }, [rawDeposits, curMonthPrefix, curYearPrefix])

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault()
    const dateErr = validateIsoDateField(date, "Payment date")
    if (dateErr) {
      toast.error(dateErr)
      return
    }
    const amtNum = Number(amount)
    if (!amount || !Number.isFinite(amtNum) || amtNum <= 0) {
      toast.error("Enter a valid payment amount.")
      return
    }

    const existing = editingId ? rawDeposits.find((d) => d.id === editingId)?.data : null
    const prefilledWhere: SSWhereItWentLine[] =
      !editingId && applyUsualOnNew && usualSplit.length > 0
        ? usualSplit.map((u) => ({
            id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            recipient: u.recipient,
            purpose: u.purpose,
            amount: u.amount,
            date,
            type: u.type,
            note: u.note || "",
          }))
        : existing?.whereItWent || []

    const dep: SSDepositEntry = {
      ...(existing || {}),
      date,
      amount: amtNum,
      paymentType,
      expectedAmount: expectedAmount !== "" ? Number(expectedAmount) : undefined,
      note: note.trim(),
      whereItWent: prefilledWhere,
    }
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: `Deposit ${date} ($${amtNum.toFixed(2)})`,
      item_metadata: { ssKind: "deposit", deposit: dep },
    }
    try {
      if (editingId) {
        const res = await updateItem(editingId, payload)
        if (res === false) throw new Error("Update failed.")
        setEditingId(null)
        toast.success("Payment updated")
      } else {
        const res = await addItem(payload)
        if (!res) throw new Error("Could not save payment.")
        setActiveLocalItem(
          LAST_PAYMENT_LS_KEY,
          JSON.stringify({ amount: amtNum, paymentType, expectedAmount: expectedAmount !== "" ? Number(expectedAmount) : "" })
        )
        toast.success("Payment logged")
      }
      setShowAddForm(false)
      setAmount("")
      setExpectedAmount("")
      setNote("")
    } catch (err: any) {
      toast.error(err?.message || "Failed to save payment. Form values were kept.")
    }
  }

  const updateDepositWhereLines = async (depId: string, nextLines: SSWhereItWentLine[]) => {
    const dep = rawDeposits.find((d) => d.id === depId)
    if (!dep) return
    const nextData: SSDepositEntry = { ...dep.data, whereItWent: nextLines }
    await updateItem(depId, {
      type: "social-security",
      category: "Social Security",
      title: `Deposit ${nextData.date} ($${Number(nextData.amount).toFixed(2)})`,
      item_metadata: { ssKind: "deposit", deposit: nextData },
    })
  }

  const handleAddWhereLine = async (depId: string, depDate: string) => {
    const draft = lineDrafts[depId] || {
      recipient: "",
      purpose: "",
      amount: "",
      date: depDate,
      type: "Paid out" as SSWhereItWentType,
      note: "",
    }
    if (!draft.recipient.trim()) {
      toast.error("Enter a recipient or account.")
      return
    }
    const amtNum = Number(draft.amount)
    if (!draft.amount || !Number.isFinite(amtNum) || amtNum <= 0) {
      toast.error("Enter a valid line amount.")
      return
    }
    const dErr = validateIsoDateField(draft.date || depDate, "Line date")
    if (dErr) {
      toast.error(dErr)
      return
    }
    const dep = rawDeposits.find((d) => d.id === depId)
    if (!dep) return
    const nextLine: SSWhereItWentLine = {
      id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipient: draft.recipient.trim(),
      purpose: draft.purpose.trim(),
      amount: amtNum,
      date: draft.date || depDate,
      type: draft.type,
      note: draft.note.trim(),
    }
    await updateDepositWhereLines(depId, [...(dep.data.whereItWent || []), nextLine])
    setLineDrafts((prev) => ({
      ...prev,
      [depId]: { recipient: "", purpose: "", amount: "", date: depDate, type: "Paid out", note: "" },
    }))
    toast.success("Line added")
  }

  const handleToggleSettled = async (depId: string, lineId: string) => {
    const dep = rawDeposits.find((d) => d.id === depId)
    if (!dep) return
    const nextLines = (dep.data.whereItWent || []).map((l) =>
      l.id === lineId
        ? { ...l, settled: !l.settled, settledDate: !l.settled ? formatIsoDate(new Date()) : undefined }
        : l
    )
    await updateDepositWhereLines(depId, nextLines)
    toast.success("Balance status updated")
  }

  const handleExportPaymentsCsv = () => {
    const header = ["Date", "Amount", "Type", "Expected", "Allocated", "Remainder", "Account", "Note"]
    const rows = rawDeposits.map((d) => {
      const alloc = (d.data.whereItWent || []).reduce((s, l) => s + (Number(l.amount) || 0), 0)
      return [
        d.data.date,
        d.data.amount.toFixed(2),
        d.data.paymentType || "Monthly benefit",
        d.data.expectedAmount !== undefined ? d.data.expectedAmount.toFixed(2) : "",
        alloc.toFixed(2),
        (d.data.amount - alloc).toFixed(2),
        d.data.bankAccountLabel || "",
        d.data.note || "",
      ]
        .map(csvEscape)
        .join(",")
    })
    const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" })
    saveAs(blob, `SS_Payments_${formatIsoDate(new Date())}.csv`)
    toast.success("Payments CSV exported")
  }

  const handleExportWhereCsv = () => {
    const header = ["Payment Date", "Payment Amount", "Line Date", "Recipient / Account", "Purpose", "Type", "Amount", "Settled", "Note"]
    const rows: string[] = []
    for (const d of rawDeposits) {
      for (const l of d.data.whereItWent || []) {
        rows.push(
          [
            d.data.date,
            d.data.amount.toFixed(2),
            l.date || d.data.date,
            l.recipient,
            l.purpose,
            l.type,
            Number(l.amount).toFixed(2),
            l.settled ? "Yes" : "No",
            l.note || "",
          ]
            .map(csvEscape)
            .join(",")
        )
      }
    }
    const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" })
    saveAs(blob, `SS_Where_It_Went_${formatIsoDate(new Date())}.csv`)
    toast.success("Where-It-Went CSV exported")
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <datalist id="ss-where-recipients">
        {recipientSuggestions.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <datalist id="ss-where-purposes">
        {purposeSuggestions.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-1.5">
            <span>Deposit Log &amp; Where It Went</span>
            <SSHelpTooltip
              title="Deposit Log & Where It Went"
              content="Record each Social Security payment, track where the money went after it arrived, save your usual split to pre-fill new payments, and track running balances."
              example="Log a $1,800 monthly benefit, then expand 'Where it went' to record transfers, kept amounts, or amounts owed."
            />
          </h1>
          <p className="text-xs text-slate-400">Record benefit payments, track where each payment went, and monitor running balances.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={openQuickAdd}
            className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add payment
          </button>
          <button
            type="button"
            onClick={() => setShowUsualSplitModal(true)}
            className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings2 className="h-3.5 w-3.5" /> Usual split ({usualSplit.length})
          </button>
          <button
            type="button"
            onClick={() => setShowMissingChecklist((v) => !v)}
            className="min-h-[38px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-bold cursor-pointer"
          >
            Missing payment?
          </button>
        </div>
      </div>

      {/* Month & YTD Summary Strip + Export CSV */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-slate-400">This Month</div>
          <div className="text-base font-black text-emerald-300">${totals.monthTotal.toFixed(2)}</div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-slate-400">Year to Date ({curYearPrefix})</div>
          <div className="text-base font-black text-blue-300">${totals.ytdTotal.toFixed(2)}</div>
        </div>
        <button
          type="button"
          onClick={handleExportPaymentsCsv}
          className="p-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left flex items-center gap-2 cursor-pointer"
        >
          <Download className="h-4 w-4 text-blue-400 shrink-0" />
          <div>
            <div className="font-bold text-white">Payments CSV</div>
            <div className="text-[10px] text-slate-400">Export for records/taxes</div>
          </div>
        </button>
        <button
          type="button"
          onClick={handleExportWhereCsv}
          className="p-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left flex items-center gap-2 cursor-pointer"
        >
          <Download className="h-4 w-4 text-emerald-400 shrink-0" />
          <div>
            <div className="font-bold text-white">Where-It-Went CSV</div>
            <div className="text-[10px] text-slate-400">Export all split lines</div>
          </div>
        </button>
      </div>

      {/* Sub-View Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-800 pb-2">
        {(
          [
            { id: "payments", label: `Payments (${rawDeposits.length})`, icon: Wallet },
            { id: "balances", label: `Balances (${balancesByRecipient.length})`, icon: Scale },
            { id: "summaries", label: "Summaries", icon: CheckCircle2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon
          const active = subView === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                active ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {tab.label}
            </button>
          )
        })}
      </div>

      {showMissingChecklist && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-100 space-y-1.5">
          <div className="font-bold text-amber-200">Verified SSA Guidance — Missing or Late Payment Checklist:</div>
          <div>1. Check your bank or financial institution first (banks sometimes have posting delays).</div>
          <div>2. Allow <strong>three additional mailing/business days</strong> after your scheduled payment date before contacting SSA.</div>
          <div>3. Check your <strong>my Social Security</strong> account for any notices or direct-deposit alerts.</div>
          <div className="flex items-center gap-2 flex-wrap">
            <span>4. If still missing, call SSA at</span>
            <a href="tel:+18007721213" className="text-emerald-300 underline font-bold inline-flex items-center gap-1">
              <Phone className="h-3 w-3" /> 1-800-772-1213
            </a>
            <span>(TTY 1-800-325-0778) or contact your local SSA office.</span>
          </div>
        </div>
      )}

      {/* Quick Add / Edit Payment Form */}
      {showAddForm && (
        <form onSubmit={handleSavePayment} className="p-4 rounded-2xl bg-slate-900 border border-blue-500/40 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-black text-white flex items-center gap-1.5">
              <span>{editingId ? "Edit Payment" : "Add Payment"}</span>
              <SSHelpTooltip
                title="Recording a Payment"
                content="Enter the date, dollar amount, and payment type. Your last entry is remembered automatically to save typing next month."
              />
            </div>
            <button type="button" onClick={() => { setShowAddForm(false); setEditingId(null) }} className="text-slate-400 hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">Date</span>
              <input type="date" required min="1900-01-01" max="2100-12-31" value={date} onChange={(e) => setDate(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">Amount ($)</span>
              <input type="number" step="0.01" required placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">Payment Type</span>
              <select value={paymentType} onChange={(e) => setPaymentType(e.target.value as SSPaymentType)} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                {PAYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">Expected ($ optional)</span>
              <input type="number" step="0.01" placeholder="Optional" value={expectedAmount} onChange={(e) => setExpectedAmount(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[10px] uppercase font-bold text-slate-400">Note (optional)</span>
              <input type="text" placeholder="Optional note" value={note} onChange={(e) => setNote(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </label>
          </div>
          {!editingId && usualSplit.length > 0 && (
            <label className="inline-flex items-center gap-2 text-xs text-emerald-200 cursor-pointer">
              <input type="checkbox" checked={applyUsualOnNew} onChange={(e) => setApplyUsualOnNew(e.target.checked)} className="rounded accent-emerald-500" />
              <span>Pre-fill &ldquo;Where it went&rdquo; with my Usual Split ({usualSplit.length} lines)</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setShowAddForm(false); setEditingId(null) }} className="h-9 px-3.5 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer">Cancel</button>
            <button type="submit" className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <Check className="h-4 w-4" /> {editingId ? "Update Payment" : "Save Payment"}
            </button>
          </div>
        </form>
      )}

      {/* VIEW 1: PAYMENTS LIST */}
      {subView === "payments" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search payments, recipients, purposes..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
            </div>
            <select aria-label="Sort deposits" value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
              <option value="date_desc">Date: Newest first</option>
              <option value="date_asc">Date: Oldest first</option>
              <option value="amount_desc">Amount: Highest first</option>
              <option value="amount_asc">Amount: Lowest first</option>
              <option value="variance">Expected vs Actual diff</option>
            </select>
          </div>

          {deposits.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
              No payments logged yet. Click <strong>Add payment</strong> above to record your first Social Security deposit.
            </div>
          ) : (
            <div className="space-y-2.5">
              {deposits.map((dep, idx) => {
                const prev = deposits[idx + 1]
                const diff = prev ? dep.data.amount - prev.data.amount : 0
                const changed = prev && Math.abs(diff) > 1
                const expDiff = dep.data.expectedAmount !== undefined ? dep.data.amount - dep.data.expectedAmount : null
                const lines = dep.data.whereItWent || []
                const allocated = lines.reduce((s, l) => s + (Number(l.amount) || 0), 0)
                const remainder = dep.data.amount - allocated
                const overAllocated = allocated > dep.data.amount + 0.009
                const whereOpen = Boolean(expandedWhereIds[dep.id])
                const draft = lineDrafts[dep.id] || {
                  recipient: "",
                  purpose: "",
                  amount: "",
                  date: dep.data.date,
                  type: "Paid out" as SSWhereItWentType,
                  note: "",
                }

                return (
                  <div key={dep.id} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-white">${Number(dep.data.amount).toFixed(2)}</span>
                          <span className="text-slate-300 font-semibold">{formatUsDate(dep.data.date)}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/20 text-blue-200 border border-blue-500/30 font-bold">
                            {dep.data.paymentType || "Monthly benefit"}
                          </span>
                          {dep.data.bankAccountLabel && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                              Bank: {dep.data.bankAccountLabel}
                            </span>
                          )}
                          {expDiff !== null && (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${Math.abs(expDiff) > 1 ? "bg-amber-500/20 text-amber-200" : "bg-emerald-500/20 text-emerald-300"}`}>
                              vs Expected ${dep.data.expectedAmount?.toFixed(2)} ({expDiff >= 0 ? "+" : ""}${expDiff.toFixed(2)})
                            </span>
                          )}
                        </div>
                        {dep.data.note && <div className="text-[11px] text-slate-400">{dep.data.note}</div>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Edit payment"
                          onClick={() => {
                            setEditingId(dep.id)
                            setDate(dep.data.date)
                            setAmount(String(dep.data.amount))
                            setPaymentType(dep.data.paymentType || "Monthly benefit")
                            setExpectedAmount(dep.data.expectedAmount !== undefined ? String(dep.data.expectedAmount) : "")
                            setNote(dep.data.note || "")
                            setShowAddForm(true)
                          }}
                          className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete payment"
                          onClick={() => {
                            if (window.confirm(`Delete payment of $${dep.data.amount.toFixed(2)} on ${formatUsDate(dep.data.date)}?`)) {
                              deleteItem(dep.id)
                            }
                          }}
                          className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Where it went toggle bar */}
                    <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedWhereIds((prev) => ({ ...prev, [dep.id]: !prev[dep.id] }))}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-300 hover:text-blue-200 cursor-pointer"
                      >
                        {whereOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        <span>Where it went ({lines.length})</span>
                      </button>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="text-slate-400">Allocated: <strong className="text-white">${allocated.toFixed(2)}</strong></span>
                        <span className={overAllocated ? "text-amber-300 font-bold" : "text-emerald-300 font-bold"}>
                          Remainder: ${remainder.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {overAllocated && (
                      <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px] flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>Heads up: the lines add up to ${allocated.toFixed(2)}, which is ${(allocated - dep.data.amount).toFixed(2)} more than this payment.</span>
                      </div>
                    )}

                    {/* Expandable Where It Went Lines */}
                    {whereOpen && (
                      <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-bold text-slate-300 inline-flex items-center gap-1">
                            Split Lines
                            <SSHelpTooltip
                              title="Where It Went Lines"
                              content="Record each transfer, amount kept, or amount owed to/by another person or account. 'Owed to me' and 'I owe' lines automatically update the Balances tab."
                            />
                          </span>
                          {usualSplit.length > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                const added: SSWhereItWentLine[] = usualSplit.map((u) => ({
                                  id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                  recipient: u.recipient,
                                  purpose: u.purpose,
                                  amount: u.amount,
                                  date: dep.data.date,
                                  type: u.type,
                                  note: u.note || "",
                                }))
                                await updateDepositWhereLines(dep.id, [...lines, ...added])
                                toast.success(`Applied ${added.length} usual split lines`)
                              }}
                              className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-200 font-bold cursor-pointer"
                            >
                              + Apply usual split
                            </button>
                          )}
                        </div>

                        {lines.length > 0 && (
                          <div className="space-y-1.5">
                            {lines.map((l) => (
                              <div key={l.id} className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-white">{l.recipient}</span>
                                    {l.purpose && <span className="text-slate-400">• {l.purpose}</span>}
                                    <span
                                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                        l.type === "Owed to me"
                                          ? "bg-emerald-500/20 text-emerald-300"
                                          : l.type === "I owe"
                                          ? "bg-amber-500/20 text-amber-300"
                                          : l.type === "Kept"
                                          ? "bg-blue-500/20 text-blue-300"
                                          : "bg-slate-700 text-slate-200"
                                      }`}
                                    >
                                      {l.type}
                                    </span>
                                    {l.settled && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-600/25 text-emerald-200 font-bold">
                                        Settled
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {formatUsDate(l.date || dep.data.date)}
                                    {l.note ? ` • ${l.note}` : ""}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-white">${Number(l.amount).toFixed(2)}</span>
                                  {(l.type === "Owed to me" || l.type === "I owe") && (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleSettled(dep.id, l.id)}
                                      className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                                    >
                                      {l.settled ? "Reopen" : "Mark settled"}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => updateDepositWhereLines(dep.id, lines.filter((x) => x.id !== l.id))}
                                    className="text-rose-400 hover:text-rose-300 cursor-pointer"
                                    title="Remove line"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Add line inline */}
                        <div className="grid grid-cols-1 sm:grid-cols-6 gap-1.5 pt-2 border-t border-slate-800">
                          <input
                            type="text"
                            list="ss-where-recipients"
                            placeholder="Recipient / account"
                            value={draft.recipient}
                            onChange={(e) => setLineDrafts((p) => ({ ...p, [dep.id]: { ...draft, recipient: e.target.value } }))}
                            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                          />
                          <input
                            type="text"
                            list="ss-where-purposes"
                            placeholder="Purpose / reason"
                            value={draft.purpose}
                            onChange={(e) => setLineDrafts((p) => ({ ...p, [dep.id]: { ...draft, purpose: e.target.value } }))}
                            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                          />
                          <input
                            type="number"
                            step="0.01"
                            placeholder="Amount"
                            value={draft.amount}
                            onChange={(e) => setLineDrafts((p) => ({ ...p, [dep.id]: { ...draft, amount: e.target.value } }))}
                            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                          />
                          <select
                            value={draft.type}
                            onChange={(e) => setLineDrafts((p) => ({ ...p, [dep.id]: { ...draft, type: e.target.value as SSWhereItWentType } }))}
                            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                          >
                            {WHERE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                          <input
                            type="date"
                            min="1900-01-01"
                            max="2100-12-31"
                            value={draft.date}
                            onChange={(e) => setLineDrafts((p) => ({ ...p, [dep.id]: { ...draft, date: e.target.value } }))}
                            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddWhereLine(dep.id, dep.data.date)}
                            className="h-8 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add
                          </button>
                        </div>
                      </div>
                    )}

                    {changed && (
                      <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                        <span>Your payment changed by {diff > 0 ? "+" : ""}${diff.toFixed(2)}. Add it to the Change Ledger?</span>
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
          )}
        </>
      )}

      {/* VIEW 2: BALANCES (WHO OWES WHOM) */}
      {subView === "balances" && (
        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-1.5 text-slate-300">
            <span className="font-bold text-white">Running Balances</span>
            <SSHelpTooltip
              title="Running Balances"
              content="Automatically calculated from all 'Owed to me' and 'I owe' lines across your payments. Mark any line as settled once paid back."
            />
          </div>
          {balancesByRecipient.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center text-slate-400">
              No open or historical balances yet. Add an &ldquo;Owed to me&rdquo; or &ldquo;I owe&rdquo; line inside any payment&apos;s &ldquo;Where it went&rdquo; section.
            </div>
          ) : (
            balancesByRecipient.map((b) => (
              <div key={b.recipient} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-black text-sm text-white">{b.recipient}</div>
                  <div
                    className={`px-3 py-1 rounded-full font-black text-xs ${
                      b.openNet > 0.009
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                        : b.openNet < -0.009
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/35"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {b.openNet > 0.009
                      ? `${b.recipient} owes you $${b.openNet.toFixed(2)}`
                      : b.openNet < -0.009
                      ? `You owe ${b.recipient} $${Math.abs(b.openNet).toFixed(2)}`
                      : "All settled ($0.00)"}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {b.lines.map(({ depositId, depositDate, line }) => (
                    <div key={line.id} className="p-2 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className={`font-bold ${line.type === "Owed to me" ? "text-emerald-300" : "text-amber-300"}`}>
                          {line.type}: ${Number(line.amount).toFixed(2)}
                        </span>
                        <span className="text-slate-400 ml-2">{formatUsDate(line.date || depositDate)}</span>
                        {line.purpose && <span className="text-slate-300 ml-2">• {line.purpose}</span>}
                        {line.settled && <span className="ml-2 text-[10px] text-emerald-400 font-bold">(Settled)</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleSettled(depositId, line.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {line.settled ? <RotateCcw className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                        {line.settled ? "Reopen" : "Mark settled"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* VIEW 3: SUMMARIES BY RECIPIENT & PURPOSE */}
      {subView === "summaries" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
            <div className="font-black text-white">By Recipient / Account</div>
            {summaries.byRecipient.length === 0 ? (
              <div className="text-slate-400">No &ldquo;Where it went&rdquo; lines for {curYearPrefix} yet.</div>
            ) : (
              summaries.byRecipient.map(([name, val]) => (
                <div key={name} className="flex items-center justify-between py-1.5 border-b border-slate-800/70">
                  <span className="font-bold text-slate-200">{name}</span>
                  <span className="text-slate-300">
                    Month: <strong>${val.month.toFixed(2)}</strong> • YTD: <strong className="text-blue-300">${val.ytd.toFixed(2)}</strong>
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
            <div className="font-black text-white">By Purpose / Reason</div>
            {summaries.byPurpose.length === 0 ? (
              <div className="text-slate-400">No &ldquo;Where it went&rdquo; lines for {curYearPrefix} yet.</div>
            ) : (
              summaries.byPurpose.map(([name, val]) => (
                <div key={name} className="flex items-center justify-between py-1.5 border-b border-slate-800/70">
                  <span className="font-bold text-slate-200">{name}</span>
                  <span className="text-slate-300">
                    Month: <strong>${val.month.toFixed(2)}</strong> • YTD: <strong className="text-emerald-300">${val.ytd.toFixed(2)}</strong>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* USUAL SPLIT SETTINGS MODAL */}
      {showUsualSplitModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3" onClick={() => setShowUsualSplitModal(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="font-black text-white flex items-center gap-1.5">
                <span>Usual Split Template</span>
                <SSHelpTooltip
                  title="Usual Split Template"
                  content="Save your regular recurring split lines once. New payments can start with these lines pre-filled and editable."
                />
              </div>
              <button type="button" onClick={() => setShowUsualSplitModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            {usualSplit.length === 0 ? (
              <div className="text-slate-400 py-2">No usual split lines saved yet. Add one below.</div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {usualSplit.map((u) => (
                  <div key={u.id} className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">{u.recipient}</span>
                      {u.purpose && <span className="text-slate-400"> • {u.purpose}</span>}
                      <span className="ml-2 text-blue-300 font-bold">{u.type}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-white">${Number(u.amount).toFixed(2)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = usualSplit.filter((x) => x.id !== u.id)
                          setUsualSplit(next)
                          saveUsualSplitLines(next)
                        }}
                        className="text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-800">
              <input type="text" placeholder="Recipient / account" value={newUsual.recipient} onChange={(e) => setNewUsual({ ...newUsual, recipient: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <input type="text" placeholder="Purpose / reason" value={newUsual.purpose} onChange={(e) => setNewUsual({ ...newUsual, purpose: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <input type="number" step="0.01" placeholder="Default amount ($)" value={newUsual.amount} onChange={(e) => setNewUsual({ ...newUsual, amount: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <select value={newUsual.type} onChange={(e) => setNewUsual({ ...newUsual, type: e.target.value as SSWhereItWentType })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                {WHERE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const amt = Number(newUsual.amount)
                  if (!newUsual.recipient.trim() || !Number.isFinite(amt) || amt <= 0) {
                    toast.error("Enter a recipient and a valid amount.")
                    return
                  }
                  const next: SSUsualSplitLine[] = [
                    ...usualSplit,
                    {
                      id: `us-${Date.now()}`,
                      recipient: newUsual.recipient.trim(),
                      purpose: newUsual.purpose.trim(),
                      amount: amt,
                      type: newUsual.type,
                      note: newUsual.note.trim(),
                    },
                  ]
                  setUsualSplit(next)
                  saveUsualSplitLines(next)
                  setNewUsual({ recipient: "", purpose: "", amount: "", type: "Paid out", note: "" })
                  toast.success("Added to Usual Split")
                }}
                className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Line
              </button>
              <button type="button" onClick={() => setShowUsualSplitModal(false)} className="h-9 px-3.5 rounded-xl bg-slate-800 text-slate-200 font-bold cursor-pointer">
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
