"use client"

import React, { useState, useMemo } from "react"
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  HelpCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from "lucide-react"
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import {
  formatIsoDate,
  formatUsDate,
  type SSLedgerChangeType,
  type SSLedgerEntry,
  type SSPageId,
} from "@/lib/social-security-types"

const CHANGE_TYPES: SSLedgerChangeType[] = [
  "Initial award",
  "COLA increase",
  "Recalculation / earnings record update",
  "Earnings-test withholding",
  "Overpayment recovery / withholding",
  "Medicare Part B premium start / change / stop",
  "Medicare income-related surcharge (IRMAA)",
  "Voluntary tax withholding start / change",
  "Family / spousal / survivor change",
  "Suspension / termination / reinstatement",
  "Retroactive / lump-sum payment",
  "Representative payee or direct-deposit change",
  "Other",
]

const EMPTY_LEDGER: SSLedgerEntry = {
  effectiveDate: formatIsoDate(new Date()),
  changeType: "COLA increase",
  grossBefore: 0,
  grossAfter: 0,
  netBefore: 0,
  netAfter: 0,
  reason: "",
  noticeDate: "",
  receivedDate: "",
  understandWhy: "yes",
  matchesSsaRecord: "not_checked",
  matchesCheckedDate: "",
  actionNeededBy: "",
  status: "New",
  notes: "",
}

interface WhyCheckChangedProps {
  onNavigatePage: (id: SSPageId) => void
  onOpenHelpTopic: (topicId: string) => void
}

export function WhyCheckChangedChecker({ onNavigatePage, onOpenHelpTopic }: WhyCheckChangedProps) {
  const [delta, setDelta] = useState("")
  const [answers, setAnswers] = useState<Record<string, "yes" | "no" | "">>({})
  const [showResults, setShowResults] = useState(false)

  const questions = [
    { key: "january", q: "Did the change happen in January (or after an October COLA announcement)?", cause: "COLA (Cost-of-Living Adjustment)", topic: "cola" },
    { key: "medicare", q: "Did Medicare Part B start, stop, or change its premium?", cause: "Medicare Part B premium start/change", topic: "medicare-and-check" },
    { key: "irmaa", q: "Was your modified adjusted gross income from 2 years ago above Medicare's threshold?", cause: "Income-related monthly adjustment (IRMAA)", topic: "medicare-and-check" },
    { key: "worked", q: "Did you claim before Full Retirement Age (67) and have earned income from work?", cause: "Earnings test withholding", topic: "working-while-collecting" },
    { key: "overpay", q: "Did you receive an overpayment notice from SSA?", cause: "Overpayment recovery withholding", topic: "overpayments" },
    { key: "tax", q: "Did you start, stop, or change voluntary federal tax withholding (W-4V)?", cause: "Voluntary tax withholding changed", topic: "taxes-on-benefits" },
    { key: "recalc", q: "Did you have recent earnings that could trigger a benefit recalculation?", cause: "Earnings record recalculation", topic: "earnings-record" },
    { key: "family", q: "Did a spouse's or family member's benefit status change?", cause: "Family / spousal / survivor benefit change", topic: "spousal-survivor" },
    { key: "bank", q: "Did you recently change direct deposit or mailing address?", cause: "Direct deposit or address update", topic: "changes-and-card" },
  ]

  const matchingCauses = questions.filter((q) => answers[q.key] === "yes")

  return (
    <div className="p-4 rounded-2xl bg-slate-900 border border-blue-500/30 space-y-3">
      <div>
        <h3 className="text-sm font-black text-white">&quot;Why Did My Check Change?&quot; Checker</h3>
        <p className="text-[11px] text-slate-400">
          Lists possible causes to CHECK — never a conclusion. Always confirm on your SSA notice or my Social Security account.
        </p>
      </div>
      <div className="max-w-xs">
        <label className="text-[11px] font-bold text-slate-300 block mb-1">Amount changed ($)</label>
        <input
          type="number"
          step="0.01"
          value={delta}
          onChange={(e) => setDelta(e.target.value)}
          placeholder="e.g. -202.90 or +85.00"
          className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
        />
      </div>
      <div className="space-y-1.5">
        {questions.map((item) => (
          <div
            key={item.key}
            className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="text-xs text-slate-200 flex-1 min-w-[200px]">{item.q}</span>
            <div className="flex gap-1.5">
              {(["yes", "no"] as const).map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAnswers((p) => ({ ...p, [item.key]: val }))}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    answers[item.key] === val
                      ? val === "yes"
                        ? "bg-blue-600 text-white"
                        : "bg-slate-700 text-white"
                      : "bg-slate-900 text-slate-400 border border-slate-700"
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setShowResults(true)}
        className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
      >
        Show Possible Causes to Check
      </button>

      {showResults && (
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-700 space-y-2">
          <div className="text-xs font-bold text-blue-300">
            Possible causes to check{delta ? ` (for ${Number(delta) >= 0 ? "+" : ""}$${delta})` : ""}:
          </div>
          {matchingCauses.length === 0 ? (
            <p className="text-xs text-slate-400">
              No specific &quot;Yes&quot; matches selected. Review your latest SSA notice or my Social Security account.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {matchingCauses.map((m) => (
                <li key={m.key} className="flex items-center justify-between gap-2 text-xs text-slate-200">
                  <span>• {m.cause}</span>
                  <button
                    type="button"
                    onClick={() => onOpenHelpTopic(m.topic)}
                    className="text-blue-400 hover:underline font-semibold cursor-pointer shrink-0"
                  >
                    Read walkthrough →
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span>If you can&apos;t explain it:</span>
            <button
              type="button"
              onClick={() => onNavigatePage("contacts")}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 font-bold cursor-pointer"
            >
              Contact SSA (Contacts)
            </button>
            <button
              type="button"
              onClick={() => onNavigatePage("correspondence")}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold cursor-pointer"
            >
              Log the call (Correspondence)
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

interface ChangeLedgerPageProps {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  prefillEntry?: Partial<SSLedgerEntry> | null
  onClearPrefill?: () => void
  onNavigatePage: (id: SSPageId) => void
  onOpenHelpTopic: (topicId: string) => void
}

export function ChangeLedgerPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
  prefillEntry,
  onClearPrefill,
  onNavigatePage,
  onOpenHelpTopic,
}: ChangeLedgerPageProps) {
  const entries = useMemo(() => {
    return ssRecords
      .filter((r) => r?.item_metadata?.ssKind === "ledger")
      .map((r) => ({ id: r.id as string, data: (r.item_metadata.ledger || EMPTY_LEDGER) as SSLedgerEntry }))
      .sort((a, b) => (b.data.effectiveDate || "").localeCompare(a.data.effectiveDate || ""))
  }, [ssRecords])

  const [showFilters, setShowFilters] = useState(false)
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"date_desc" | "date_asc" | "amount_desc" | "amount_asc" | "type">("slh_ss_ledger_sort_v1", "date_desc")
  const [filterType, setFilterType] = useState("all")
  const [filterYear, setFilterYear] = useState("all")
  const [filterStatus, setFilterStatus] = useState("all")
  const [needsAttentionOnly, setNeedsAttentionOnly] = useState(false)
  const [showChart, setShowChart] = useState(true)
  const [showChecker, setShowChecker] = useState(false)
  const [expandedIds, setExpandedIds] = useDevicePref<Record<string, boolean>>("slh_ss_ledger_exp_v1", {})

  const [modalOpen, setModalOpen] = useState(Boolean(prefillEntry))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<SSLedgerEntry>(() => ({ ...EMPTY_LEDGER, ...(prefillEntry || {}) }))

  React.useEffect(() => {
    if (prefillEntry) {
      setEditingId(null)
      setForm({ ...EMPTY_LEDGER, ...prefillEntry })
      setModalOpen(true)
      onClearPrefill?.()
    }
  }, [prefillEntry])

  const years = useMemo(() => {
    const s = new Set<string>()
    entries.forEach((e) => {
      if (e.data.effectiveDate) s.add(e.data.effectiveDate.slice(0, 4))
    })
    return Array.from(s).sort().reverse()
  }, [entries])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = entries.filter(({ data }) => {
      if (filterType !== "all" && data.changeType !== filterType) return false
      if (filterYear !== "all" && !data.effectiveDate?.startsWith(filterYear)) return false
      if (filterStatus !== "all" && data.status !== filterStatus) return false
      if (needsAttentionOnly) {
        const needs =
          data.understandWhy !== "yes" ||
          data.matchesSsaRecord === "no" ||
          data.status === "Question for SSA" ||
          data.status === "Appealed" ||
          Boolean(data.actionNeededBy)
        if (!needs) return false
      }
      if (q) {
        const hay = `${data.changeType} ${data.reason} ${data.notes} ${data.effectiveDate} ${data.status}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return [...list].sort((a, b) => {
      if (sortBy === "date_desc") return (b.data.effectiveDate || "").localeCompare(a.data.effectiveDate || "")
      if (sortBy === "date_asc") return (a.data.effectiveDate || "").localeCompare(b.data.effectiveDate || "")
      if (sortBy === "amount_desc") return (Number(b.data.netAfter) || 0) - (Number(a.data.netAfter) || 0)
      if (sortBy === "amount_asc") return (Number(a.data.netAfter) || 0) - (Number(b.data.netAfter) || 0)
      if (sortBy === "type") return (a.data.changeType || "").localeCompare(b.data.changeType || "")
      return 0
    })
  }, [entries, filterType, filterYear, filterStatus, needsAttentionOnly, search, sortBy])

  const summary = useMemo(() => {
    if (entries.length === 0) return { gross: 0, net: 0, totalChange: 0, inc: 0, dec: 0 }
    const newest = entries[0].data
    const oldest = entries[entries.length - 1].data
    let inc = 0
    let dec = 0
    entries.forEach((e) => {
      const diff = (Number(e.data.netAfter) || 0) - (Number(e.data.netBefore) || 0)
      if (diff > 0) inc++
      else if (diff < 0) dec++
    })
    return {
      gross: Number(newest.grossAfter) || 0,
      net: Number(newest.netAfter) || 0,
      totalChange: (Number(newest.netAfter) || 0) - (Number(oldest.netBefore || oldest.netAfter) || 0),
      inc,
      dec,
    }
  }, [entries])

  const chartData = useMemo(() => {
    return [...entries]
      .reverse()
      .map((e) => ({
        date: e.data.effectiveDate,
        gross: Number(e.data.grossAfter) || 0,
        net: Number(e.data.netAfter) || 0,
        isDecrease: (Number(e.data.netAfter) || 0) < (Number(e.data.netBefore) || 0),
      }))
  }, [entries])

  const allExpanded = filtered.length > 0 && filtered.every((e) => expandedIds[e.id])
  const toggleAll = () => {
    const nextVal = !allExpanded
    const map: Record<string, boolean> = {}
    filtered.forEach((e) => (map[e.id] = nextVal))
    setExpandedIds(map)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: `${form.changeType} (${form.effectiveDate})`,
      item_metadata: { ssKind: "ledger", ledger: form },
    }
    if (editingId) {
      await updateItem(editingId, payload)
    } else {
      await addItem(payload)
    }
    setModalOpen(false)
    setEditingId(null)
  }

  const exportCsv = () => {
    const header = ["Effective Date", "Type", "Gross Before", "Gross After", "Net Before", "Net After", "Status", "Understand Why", "Matches SSA", "Reason"]
    const rows = filtered.map(({ data }) => [
      data.effectiveDate,
      `"${(data.changeType || "").replace(/"/g, '""')}"`,
      data.grossBefore,
      data.grossAfter,
      data.netBefore,
      data.netAfter,
      data.status,
      data.understandWhy,
      data.matchesSsaRecord,
      `"${(data.reason || "").replace(/"/g, '""')}"`,
    ])
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `social-security-ledger-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(filtered.map((e) => e.data), null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `social-security-ledger-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Benefit Changes Ledger</h1>
          <p className="text-xs text-slate-400">Every change to your Social Security payment, newest first.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <CollapseAllToggle allExpanded={allExpanded} onToggle={toggleAll} />
          <HealthTooltip content="Toggle Why Did My Check Change checker">
            <button
              type="button"
              onClick={() => setShowChecker((v) => !v)}
              className="min-h-[40px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" /> Why did my check change?
            </button>
          </HealthTooltip>
          <button
            type="button"
            onClick={() => {
              setEditingId(null)
              setForm(EMPTY_LEDGER)
              setModalOpen(true)
            }}
            className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add Entry
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-slate-400">Current Gross</div>
          <div className="text-base font-black text-white">${summary.gross.toFixed(2)}</div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-slate-400">Current Net</div>
          <div className="text-base font-black text-emerald-300">${summary.net.toFixed(2)}</div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-slate-400">Total Net Change</div>
          <div className={`text-base font-black ${summary.totalChange >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
            {summary.totalChange >= 0 ? "+" : ""}${summary.totalChange.toFixed(2)}
          </div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-slate-400">Increases / Decreases</div>
          <div className="text-base font-black text-white">
            <span className="text-emerald-300">+{summary.inc}</span> / <span className="text-rose-300">-{summary.dec}</span>
          </div>
        </div>
      </div>

      {showChecker && <WhyCheckChangedChecker onNavigatePage={onNavigatePage} onOpenHelpTopic={onOpenHelpTopic} />}

      {/* Collapsible Chart */}
      {chartData.length > 0 && (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowChart((v) => !v)}
            className="w-full min-h-[44px] px-4 flex items-center justify-between text-xs font-bold text-white cursor-pointer"
          >
            <span>Gross vs Net Payment Chart (decreases marked in red)</span>
            {showChart ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
          </button>
          {showChart && (
            <div className="p-3 h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <RechartsTooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 12 }} />
                  <Legend />
                  <Line type="monotone" dataKey="gross" name="Gross ($)" stroke="#3b82f6" strokeWidth={2} />
                  <Line type="monotone" dataKey="net" name="Net ($)" stroke="#10b981" strokeWidth={2} />
                  {chartData
                    .filter((d) => d.isDecrease)
                    .map((d) => (
                      <ReferenceDot key={d.date} x={d.date} y={d.net} r={6} fill="#f43f5e" stroke="#fff" />
                    ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Search + Sort Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ledger type, reason, notes..."
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
        </div>
        <select
          aria-label="Sort Change Ledger"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
        >
          <option value="date_desc">Date: Newest first</option>
          <option value="date_asc">Date: Oldest first</option>
          <option value="amount_desc">Amount: Highest first</option>
          <option value="amount_asc">Amount: Lowest first</option>
          <option value="type">Type (A–Z)</option>
        </select>
      </div>

      {/* Toolbar: Filters + Needs Attention + Export/Print */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Filter className="h-3.5 w-3.5" /> Filters
          </button>
          <button
            type="button"
            onClick={() => setNeedsAttentionOnly((v) => !v)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              needsAttentionOnly
                ? "bg-amber-500/25 text-amber-200 border border-amber-500/40"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" /> Needs attention
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={exportCsv} className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer">
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button type="button" onClick={exportJson} className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer">
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
          <button type="button" onClick={() => window.print()} className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer">
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white">
            <option value="all">All types</option>
            {CHANGE_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white">
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white">
            <option value="all">All statuses</option>
            {["New", "Reviewed", "Question for SSA", "Appealed", "Resolved"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      )}

      {/* Entries List */}
      {filtered.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
          No ledger entries yet. Click &quot;Add Entry&quot; to record an award, COLA increase, deduction, or adjustment.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(({ id, data }) => {
            const netDiff = (Number(data.netAfter) || 0) - (Number(data.netBefore) || 0)
            const grossDiff = (Number(data.grossAfter) || 0) - (Number(data.grossBefore) || 0)
            const pct = data.grossBefore ? ((grossDiff / data.grossBefore) * 100).toFixed(1) : null
            const isOpen = Boolean(expandedIds[id])
            return (
              <div key={id} className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedIds((p) => ({ ...p, [id]: !p[id] }))}
                  className="w-full p-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-white/[0.02] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-white">{data.changeType}</span>
                      <span className="text-[11px] text-slate-400">{formatUsDate(data.effectiveDate)}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 font-semibold">
                        {data.status}
                      </span>
                    </div>
                    {data.reason && <div className="text-[11px] text-slate-400 truncate mt-0.5">{data.reason}</div>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className={`text-xs font-black ${netDiff >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                        Net {netDiff >= 0 ? "+" : ""}${netDiff.toFixed(2)}
                      </div>
                      {pct !== null && (
                        <div className="text-[10px] text-slate-400">Gross {Number(pct) >= 0 ? "+" : ""}{pct}%</div>
                      )}
                    </div>
                    {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                  </div>
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 pt-2 border-t border-slate-800 text-xs space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div>Gross: ${Number(data.grossBefore).toFixed(2)} → <strong>${Number(data.grossAfter).toFixed(2)}</strong></div>
                      <div>Net: ${Number(data.netBefore).toFixed(2)} → <strong>${Number(data.netAfter).toFixed(2)}</strong></div>
                      <div>Understand why: <strong>{data.understandWhy}</strong></div>
                      <div>Matches SSA: <strong>{data.matchesSsaRecord}</strong></div>
                    </div>
                    {data.notes && <p className="text-slate-300">{data.notes}</p>}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(id)
                          setForm(data)
                          setModalOpen(true)
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm("Delete this ledger entry?")) deleteItem(id)
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3" onClick={() => setModalOpen(false)}>
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-4 sm:p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black text-white">{editingId ? "Edit Ledger Entry" : "New Benefit Change Entry"}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-slate-400 font-bold block mb-1">Effective Date</label>
                <input type="date" required value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Change Type</label>
                <select value={form.changeType} onChange={(e) => setForm({ ...form, changeType: e.target.value as SSLedgerChangeType })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  {CHANGE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Gross Before ($)</label>
                <input type="number" step="0.01" value={form.grossBefore} onChange={(e) => setForm({ ...form, grossBefore: Number(e.target.value) })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Gross After ($)</label>
                <input type="number" step="0.01" value={form.grossAfter} onChange={(e) => setForm({ ...form, grossAfter: Number(e.target.value) })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Net Before ($)</label>
                <input type="number" step="0.01" value={form.netBefore} onChange={(e) => setForm({ ...form, netBefore: Number(e.target.value) })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Net After ($)</label>
                <input type="number" step="0.01" value={form.netAfter} onChange={(e) => setForm({ ...form, netAfter: Number(e.target.value) })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Notice Date</label>
                <input type="date" value={form.noticeDate} onChange={(e) => setForm({ ...form, noticeDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Received Date</label>
                <input type="date" value={form.receivedDate} onChange={(e) => setForm({ ...form, receivedDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">I understand why</label>
                <select value={form.understandWhy} onChange={(e) => setForm({ ...form, understandWhy: e.target.value as any })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                  <option value="not_sure">Not sure</option>
                </select>
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Matches SSA record</label>
                <select value={form.matchesSsaRecord} onChange={(e) => setForm({ ...form, matchesSsaRecord: e.target.value as any })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  <option value="not_checked">Not checked yet</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Status</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as any })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  {["New", "Reviewed", "Question for SSA", "Appealed", "Resolved"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Action Needed By</label>
                <input type="date" value={form.actionNeededBy} onChange={(e) => setForm({ ...form, actionNeededBy: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Reason (in your words)</label>
              <input type="text" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. 2027 3.6% COLA increase" className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Notes</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="min-h-[40px] px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer">Save Entry</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
