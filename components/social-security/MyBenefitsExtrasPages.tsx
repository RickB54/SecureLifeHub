"use client"

import React, { useState, useMemo } from "react"
import { AlertTriangle, ExternalLink, Plus, Trash2 } from "lucide-react"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import {
  formatUsDate,
  type SSColaEntry,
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
  { label: "Standard Medicare Part B Premium", year: "2026", value: "$202.90/mo", sourceUrl: "https://www.medicare.gov/basics/costs/medicare-costs", lastVerified: "2026-12-03" },
  { label: "Full Retirement Age (born 1960 or later)", year: "Current", value: "67", sourceUrl: "https://www.ssa.gov/benefits/retirement/planner/agereduction.html", lastVerified: "2026-12-03" },
  { label: "Social Security Taxable Earnings Base", year: "2027", value: "$192,300", sourceUrl: "https://www.ssa.gov/oact/cola/cbb.html", lastVerified: "2026-12-03", notes: "Verified on ssa.gov (up from $184,500 in 2026)" },
  { label: "Annual Earnings-Test Limit (under FRA)", year: "Current", value: "", sourceUrl: "https://www.ssa.gov/benefits/retirement/planner/whileworking.html", lastVerified: "", notes: "Enter current figure from ssa.gov", isUnverifiedPlaceholder: true },
  { label: "IRMAA Income Brackets (Part B surcharge)", year: "Current", value: "", sourceUrl: "https://www.medicare.gov/basics/costs/medicare-costs", lastVerified: "", notes: "Enter current brackets from medicare.gov", isUnverifiedPlaceholder: true },
]

// ==================== B3: COLA TRACKER ====================
export function ColaTrackerPage({
  ssRecords,
  addItem,
  deleteItem,
  onCreateLedgerFromCola,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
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

  const [oldGross, setOldGross] = useState("")
  const [colaPct, setColaPct] = useState("3.6")
  const [noticeGross, setNoticeGross] = useState("")
  const [newRow, setNewRow] = useState({ year: "", percent: "", announcedDate: "", firstPaymentMonth: "", grossBefore: "", grossAfter: "" })
  const [sectionsOpen, setSectionsOpen] = useState({ helper: true, table: true, reminders: true })
  const allOpen = Object.values(sectionsOpen).every(Boolean)

  const expected = oldGross && colaPct ? Number(oldGross) * (1 + Number(colaPct) / 100) : null
  const noticeDiff = expected !== null && noticeGross ? Math.abs(Number(noticeGross) - expected) : null

  const combinedRows = useMemo(() => {
    const customYears = new Set(savedRows.map((r) => r.data.year))
    const merged = [
      ...savedRows,
      ...SEEDED_COLA_ROWS.filter((s) => !customYears.has(s.year)).map((s) => ({ id: `seed-${s.year}`, data: s })),
    ]
    return merged.sort((a, b) => b.data.year - a.data.year)
  }, [savedRows])

  const handleAddCola = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRow.year || !newRow.percent) return
    await addItem({
      type: "social-security",
      category: "Social Security",
      title: `COLA ${newRow.year} (${newRow.percent}%)`,
      item_metadata: {
        ssKind: "cola",
        cola: {
          year: Number(newRow.year),
          percent: Number(newRow.percent),
          announcedDate: newRow.announcedDate,
          firstPaymentMonth: newRow.firstPaymentMonth,
          grossBefore: newRow.grossBefore ? Number(newRow.grossBefore) : undefined,
          grossAfter: newRow.grossAfter ? Number(newRow.grossAfter) : undefined,
        },
      },
    })
    setNewRow({ year: "", percent: "", announcedDate: "", firstPaymentMonth: "", grossBefore: "", grossAfter: "" })
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">COLA Tracker</h1>
          <p className="text-xs text-slate-400">Official SSA Cost-of-Living Adjustments &amp; expected-vs-notice check.</p>
        </div>
        <CollapseAllToggle
          allExpanded={allOpen}
          onToggle={() => {
            const n = !allOpen
            setSectionsOpen({ helper: n, table: n, reminders: n })
          }}
        />
      </div>

      {/* In-app reminders */}
      {sectionsOpen.reminders && (
        <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-200 space-y-1">
          <div>• <strong>COLA is announced each October.</strong></div>
          <div>• <strong>Watch for your COLA notice</strong> in the mail or my Social Security account (usually December; verify timing on ssa.gov).</div>
        </div>
      )}

      {/* Expected After COLA Helper */}
      {sectionsOpen.helper && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="text-sm font-bold text-white">Expected After COLA Helper (Estimate Only)</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="text-slate-400 font-bold block mb-1">Old Monthly Gross ($)</label>
              <input type="number" step="0.01" value={oldGross} onChange={(e) => setOldGross(e.target.value)} placeholder="e.g. 2500" className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">COLA %</label>
              <input type="number" step="0.1" value={colaPct} onChange={(e) => setColaPct(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Gross Shown on SSA Notice ($)</label>
              <input type="number" step="0.01" value={noticeGross} onChange={(e) => setNoticeGross(e.target.value)} placeholder="Optional compare" className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
          </div>
          {expected !== null && (
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1.5">
              <div>
                Estimated new gross: <strong className="text-emerald-300 text-sm">${expected.toFixed(2)}</strong>{" "}
                <span className="text-slate-400">(ESTIMATE — SSA&apos;s rounding may differ by a dollar or so; the notice is the source of truth.)</span>
              </div>
              {noticeDiff !== null && noticeDiff > 2 && (
                <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Notice differs by ${noticeDiff.toFixed(2)}. Check why: ask SSA or review the ledger.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onCreateLedgerFromCola({
                        changeType: "COLA increase",
                        grossBefore: Number(oldGross),
                        grossAfter: Number(noticeGross),
                        netBefore: Number(oldGross),
                        netAfter: Number(noticeGross),
                        reason: `COLA ${colaPct}% (differs from estimate by $${noticeDiff.toFixed(2)})`,
                        understandWhy: "not_sure",
                        status: "Question for SSA",
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                  >
                    Create ledger entry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Table + Add Row */}
      {sectionsOpen.table && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Year</th>
                  <th className="py-2 pr-3">COLA %</th>
                  <th className="py-2 pr-3">Announced</th>
                  <th className="py-2 pr-3">First Payment</th>
                  <th className="py-2 pr-3">My Gross</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {combinedRows.map(({ id, data }) => (
                  <tr key={id}>
                    <td className="py-2 pr-3 font-bold text-white">{data.year}</td>
                    <td className="py-2 pr-3 font-bold text-emerald-300">{data.percent}%</td>
                    <td className="py-2 pr-3 text-slate-300">{formatUsDate(data.announcedDate)}</td>
                    <td className="py-2 pr-3 text-slate-300">{data.firstPaymentMonth || "—"}</td>
                    <td className="py-2 pr-3 text-slate-300">
                      {data.grossBefore || data.grossAfter ? `$${data.grossBefore ?? "?"} → $${data.grossAfter ?? "?"}` : "—"}
                    </td>
                    <td className="py-2 text-right">
                      {!id.startsWith("seed-") && (
                        <button type="button" onClick={() => deleteItem(id)} className="text-rose-400 hover:text-rose-300 cursor-pointer">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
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
  deleteItem,
  onPrefillLedger,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  onPrefillLedger: (prefill: Partial<SSLedgerEntry>) => void
}) {
  const deposits = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "deposit")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.deposit as SSDepositEntry }))
        .sort((a, b) => (b.data.date || "").localeCompare(a.data.date || "")),
    [ssRecords]
  )

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [showMissingChecklist, setShowMissingChecklist] = useState(false)

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!amount) return
    await addItem({
      type: "social-security",
      category: "Social Security",
      title: `Deposit ${date} ($${amount})`,
      item_metadata: { ssKind: "deposit", deposit: { date, amount: Number(amount), note } },
    })
    setAmount("")
    setNote("")
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Deposit Log</h1>
          <p className="text-xs text-slate-400">Record monthly deposits and automatically spot changes over $1.</p>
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

      <form onSubmit={handleAdd} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
        <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <input type="number" step="0.01" required placeholder="Amount received ($)" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <button type="submit" className="h-10 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> Log Deposit
        </button>
      </form>

      <div className="space-y-2">
        {deposits.map((dep, idx) => {
          const prev = deposits[idx + 1]
          const diff = prev ? dep.data.amount - prev.data.amount : 0
          const changed = prev && Math.abs(diff) > 1
          return (
            <div key={dep.id} className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-black text-white">${dep.data.amount.toFixed(2)}</span>
                  <span className="text-xs text-slate-400 ml-2">{formatUsDate(dep.data.date)}</span>
                  {dep.data.note && <div className="text-[11px] text-slate-400">{dep.data.note}</div>}
                </div>
                <button type="button" onClick={() => deleteItem(dep.id)} className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer">
                  <Trash2 className="h-4 w-4" />
                </button>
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

  const combined = useMemo(() => {
    const savedLabels = new Set(saved.map((s) => s.data.label.toLowerCase()))
    return [
      ...saved,
      ...SEEDED_KEY_FIGURES.filter((k) => !savedLabels.has(k.label.toLowerCase())).map((k, i) => ({
        id: `seed-kf-${i}`,
        data: k,
      })),
    ]
  }, [saved])

  const [newFig, setNewFig] = useState<SSKeyFigure>({
    label: "",
    year: String(new Date().getFullYear()),
    value: "",
    sourceUrl: "https://www.ssa.gov",
    lastVerified: new Date().toISOString().slice(0, 10),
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
      lastVerified: new Date().toISOString().slice(0, 10),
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
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div>
        <h1 className="text-base sm:text-lg font-black text-white">Key Figures (Editable &amp; Source-Dated)</h1>
        <p className="text-xs text-slate-400">
          Every figure shows its official source and last-verified date. Figures older than 1 year are flagged stale.
        </p>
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
                    if (e.target.value !== item.data.value) handleSaveValue(item, e.target.value)
                  }}
                  className="w-36 h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-bold text-emerald-300"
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
          if (!newFig.label) return
          await addItem({
            type: "social-security",
            category: "Social Security",
            title: `Key Figure: ${newFig.label}`,
            item_metadata: { ssKind: "key_figure", keyFigure: newFig },
          })
          setNewFig({ label: "", year: String(new Date().getFullYear()), value: "", sourceUrl: "https://www.ssa.gov", lastVerified: new Date().toISOString().slice(0, 10), notes: "" })
        }}
        className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
      >
        <input type="text" required placeholder="Figure label" value={newFig.label} onChange={(e) => setNewFig({ ...newFig, label: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Value" value={newFig.value} onChange={(e) => setNewFig({ ...newFig, value: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="url" placeholder="Official URL" value={newFig.sourceUrl} onChange={(e) => setNewFig({ ...newFig, sourceUrl: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <button type="submit" className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Figure
        </button>
      </form>
    </div>
  )
}
