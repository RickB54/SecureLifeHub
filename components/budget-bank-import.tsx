"use client"

import React, { useState, useMemo, useRef } from "react"
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  History,
  Landmark,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import {
  buildTransactionsFromCsv,
  detectCsvMapping,
  detectRecurringDeposits,
  flagDuplicates,
  loadBankAccounts,
  loadCategoryRules,
  loadImportBatches,
  loadSSRules,
  matchSSRule,
  normalizeDescStem,
  parseCsvRows,
  parseOfxOrQfx,
  saveBankAccounts,
  saveCategoryRule,
  saveImportBatches,
  saveSSRules,
  txFingerprint,
  type BankAccountProfile,
  type BankImportBatch,
  type BankSSRule,
  type CsvColumnMapping,
  type ParsedBankTx,
} from "@/lib/bank-import-engine"
import { loadUsualSplitLines } from "@/components/social-security/DepositLogEnhanced"
import { SSHelpTooltip } from "@/components/social-security/SSHelpTooltip"
import type { SSDepositEntry, SSWhereItWentLine } from "@/lib/social-security-types"

interface BudgetBankImportProps {
  userId: string
  budgetType: "personal" | "business"
  existingRecords: any[]
  canUseSocialSecurity: boolean
  addItem: (item: any) => Promise<any>
  bulkAddItems?: (items: any[]) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  onImportedFirstRealData: () => void
  isOpen: boolean
  onClose: () => void
}

const DEFAULT_CATS = ["Food", "Housing", "Utilities", "Transportation", "Health", "Entertainment", "Salary", "Investments", "Other Income", "Other"]

export function BudgetBankImportModal({
  userId,
  budgetType,
  existingRecords,
  canUseSocialSecurity,
  addItem,
  bulkAddItems,
  deleteItem,
  onImportedFirstRealData,
  isOpen,
  onClose,
}: BudgetBankImportProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<"import" | "review" | "rules" | "history">("import")

  // Accounts
  const [accounts, setAccounts] = useState<BankAccountProfile[]>(() => loadBankAccounts(userId))
  const [selectedAccountId, setSelectedAccountId] = useState<string>(() => loadBankAccounts(userId)[0]?.id || "")
  const [newAcctName, setNewAcctName] = useState("")
  const [newAcctType, setNewAcctType] = useState<BankAccountProfile["type"]>("Checking")
  const [newAcctLast4, setNewAcctLast4] = useState("")

  // File parsing & preview
  const [fileName, setFileName] = useState("")
  const [csvRawRows, setCsvRawRows] = useState<string[][] | null>(null)
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping | null>(null)
  const [previewTxs, setPreviewTxs] = useState<ParsedBankTx[]>([])
  const [importing, setImporting] = useState(false)

  // Rules, Review, History
  const [ssRules, setSsRules] = useState<BankSSRule[]>(() => loadSSRules(userId))
  const [batches, setBatches] = useState<BankImportBatch[]>(() => loadImportBatches(userId))
  const [reviewQueue, setReviewQueue] = useState<Array<{ tx: ParsedBankTx; rule: BankSSRule; suggestedSplits: ParsedBankTx[] }>>([])
  const [recurringSuggestions, setRecurringSuggestions] = useState<ParsedBankTx[]>([])

  // New/Edit SS rule
  const [newRulePattern, setNewRulePattern] = useState("")
  const [newRuleMin, setNewRuleMin] = useState("")
  const [newRuleMax, setNewRuleMax] = useState("")
  const [newRuleAuto, setNewRuleAuto] = useState(false)

  const existingBudgetRecords = useMemo(
    () => existingRecords.filter((r) => r.category === "Budget"),
    [existingRecords]
  )

  const existingSSBankTxIds = useMemo(() => {
    const set = new Set<string>()
    for (const r of existingRecords) {
      if (r?.item_metadata?.ssKind === "deposit" && r?.item_metadata?.deposit?.bankTxId) {
        set.add(String(r.item_metadata.deposit.bankTxId))
      }
    }
    return set
  }, [existingRecords])

  if (!isOpen) return null

  const activeAccount = accounts.find((a) => a.id === selectedAccountId) || null

  const handleAddAccount = () => {
    if (!newAcctName.trim()) {
      toast.error("Enter an account nickname (e.g. Checking).")
      return
    }
    const created: BankAccountProfile = {
      id: `acct-${Date.now()}`,
      nickname: newAcctName.trim(),
      type: newAcctType,
      last4: newAcctLast4.replace(/\D/g, "").slice(-4) || undefined,
    }
    const next = [...accounts, created]
    setAccounts(next)
    saveBankAccounts(userId, next)
    setSelectedAccountId(created.id)
    setNewAcctName("")
    setNewAcctLast4("")
    toast.success(`Account "${created.nickname}" added`)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    const lower = file.name.toLowerCase()
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const text = String(ev.target?.result || "")
        const userCatRules = loadCategoryRules(userId)
        setFileName(file.name)

        if (lower.endsWith(".qfx") || lower.endsWith(".ofx") || text.includes("<OFX>") || text.includes("<STMTTRN>")) {
          setCsvRawRows(null)
          setCsvMapping(null)
          const { transactions, detectedLast4 } = parseOfxOrQfx(text, userCatRules)
          const flagged = flagDuplicates(transactions, existingBudgetRecords)
          setPreviewTxs(flagged)
          if (detectedLast4 && !newAcctLast4) setNewAcctLast4(detectedLast4)
          toast.success(`Parsed ${flagged.length} transaction(s) from ${file.name}`)
          return
        }

        const rows = parseCsvRows(text)
        if (rows.length < 2) {
          toast.error("File has no transaction rows.")
          return
        }
        const mapping = detectCsvMapping(rows[0])
        setCsvRawRows(rows)
        setCsvMapping(mapping)
        const txs = buildTransactionsFromCsv(rows, mapping, userCatRules)
        const flagged = flagDuplicates(txs, existingBudgetRecords)
        setPreviewTxs(flagged)
        toast.success(`Parsed ${flagged.length} transaction(s) from ${file.name}`)
      } catch (err: any) {
        toast.error(err?.message || "Could not parse transaction file.")
      }
    }
    reader.readAsText(file)
  }

  const applyCsvMapping = (nextMap: CsvColumnMapping) => {
    setCsvMapping(nextMap)
    if (!csvRawRows) return
    const userCatRules = loadCategoryRules(userId)
    const txs = buildTransactionsFromCsv(csvRawRows, nextMap, userCatRules)
    setPreviewTxs(flagDuplicates(txs, existingBudgetRecords))
  }

  const previewSummary = useMemo(() => {
    const fresh = previewTxs.filter((t) => !t.isDuplicate)
    const dupes = previewTxs.filter((t) => t.isDuplicate)
    const totalIn = fresh.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0)
    const totalOut = fresh.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0)
    const dates = fresh.map((t) => t.date).sort()
    return {
      totalRows: previewTxs.length,
      newCount: fresh.length,
      dupeCount: dupes.length,
      totalIn,
      totalOut,
      dateRange: dates.length > 0 ? `${dates[0]} to ${dates[dates.length - 1]}` : "—",
    }
  }, [previewTxs])

  const sendTxToDepositLog = async (
    tx: ParsedBankTx,
    ruleId?: string,
    acctNickname?: string,
    confirmedSplits?: ParsedBankTx[]
  ) => {
    const linkId = tx.bankTxId || txFingerprint(tx.date, tx.amount, tx.description)
    if (existingSSBankTxIds.has(linkId)) {
      toast.info("Already linked in Social Security Deposit Log (skipped duplicate).")
      return false
    }
    const whereLines: SSWhereItWentLine[] = (confirmedSplits || []).map((s) => ({
      id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipient: s.description.slice(0, 40),
      purpose: s.suggestedCategory || "Transfer",
      amount: Math.abs(s.amount),
      date: s.date,
      type: "Paid out",
      note: "Suggested from bank import",
      linkedBankTxId: s.bankTxId || txFingerprint(s.date, s.amount, s.description),
    }))

    const dep: SSDepositEntry = {
      date: tx.date,
      amount: Math.abs(tx.amount),
      paymentType: "Monthly benefit",
      note: tx.description,
      whereItWent: whereLines,
      bankTxId: linkId,
      bankAccountLabel: acctNickname || activeAccount?.nickname || "Bank",
      bankRuleId: ruleId,
    }
    await addItem({
      type: "social-security",
      category: "Social Security",
      title: `Deposit ${tx.date} ($${Math.abs(tx.amount).toFixed(2)})`,
      item_metadata: { ssKind: "deposit", deposit: dep },
    })
    return true
  }

  const handleConfirmImport = async () => {
    const toImport = previewTxs.filter((t) => !t.isDuplicate)
    if (toImport.length === 0) {
      toast.error("No new (non-duplicate) transactions to import.")
      return
    }
    const acctLabel = activeAccount ? `${activeAccount.nickname}${activeAccount.last4 ? ` (••${activeAccount.last4})` : ""}` : "Primary Account"
    const batchId = `batch-${Date.now()}`

    setImporting(true)
    try {
      const payloads = toImport.map((tx) => ({
        type: "note",
        category: "Budget",
        title: tx.description,
        item_metadata: {
          budget_type: budgetType,
          entry_type: tx.amount >= 0 ? "income" : "expense",
          amount: Math.abs(tx.amount),
          category: tx.suggestedCategory || (tx.amount >= 0 ? "Other Income" : "Other"),
          date: tx.date,
          bank_account: acctLabel,
          bank_tx_id: tx.bankTxId || txFingerprint(tx.date, tx.amount, tx.description),
          import_batch_id: batchId,
        },
      }))

      const createdIds: string[] = []
      if (bulkAddItems) {
        const res = await bulkAddItems(payloads)
        if (Array.isArray(res)) {
          res.forEach((r: any) => {
            if (r?.id) createdIds.push(r.id)
          })
        }
      } else {
        for (const p of payloads) {
          const r = await addItem(p)
          if (r?.id) createdIds.push(r.id)
        }
      }

      const nextBatches: BankImportBatch[] = [
        {
          id: batchId,
          importedAt: new Date().toISOString(),
          fileName: fileName || "Transactions",
          accountNickname: acctLabel,
          count: payloads.length,
          vaultItemIds: createdIds,
        },
        ...batches,
      ]
      setBatches(nextBatches)
      saveImportBatches(userId, nextBatches)
      onImportedFirstRealData()

      // Social Security detection (only if user has SS access)
      if (canUseSocialSecurity) {
        const usual = loadUsualSplitLines()
        const newReview: typeof reviewQueue = []
        let autoAdded = 0
        for (const tx of toImport) {
          const matchedRule = matchSSRule(tx, ssRules)
          if (!matchedRule) continue
          // Look for nearby outgoing transactions (±5 days) if user has a usual split
          const nearbyOut =
            usual.length > 0
              ? toImport.filter((o) => {
                  if (o.amount >= 0) return false
                  const dDiff = Math.abs(new Date(o.date).getTime() - new Date(tx.date).getTime()) / (1000 * 60 * 60 * 24)
                  return dDiff <= 5
                })
              : []
          if (matchedRule.autoAdd) {
            const added = await sendTxToDepositLog(tx, matchedRule.id, acctLabel)
            if (added) autoAdded++
          } else {
            newReview.push({ tx, rule: matchedRule, suggestedSplits: nearbyOut })
          }
        }
        const recurring = detectRecurringDeposits(toImport, ssRules)
        setRecurringSuggestions(recurring)
        if (newReview.length > 0) {
          setReviewQueue((prev) => [...newReview, ...prev])
          setTab("review")
        }
        if (autoAdded > 0) {
          toast.success(`Auto-added ${autoAdded} Social Security payment(s) to Deposit Log.`)
        }
      }

      toast.success(`Imported ${payloads.length} transaction(s) (${previewSummary.dupeCount} duplicates skipped).`)
      setPreviewTxs([])
      setCsvRawRows(null)
    } catch (err: any) {
      toast.error(err?.message || "Import failed.")
    } finally {
      setImporting(false)
    }
  }

  const handleUndoBatch = async (batch: BankImportBatch) => {
    if (!window.confirm(`Undo import "${batch.fileName}" (${batch.count} transactions)?`)) return
    try {
      const matchingIds =
        batch.vaultItemIds.length > 0
          ? batch.vaultItemIds
          : existingBudgetRecords
              .filter((r) => r.item_metadata?.import_batch_id === batch.id)
              .map((r) => r.id)
      for (const id of matchingIds) {
        await deleteItem(id)
      }
      const next = batches.filter((b) => b.id !== batch.id)
      setBatches(next)
      saveImportBatches(userId, next)
      toast.success(`Removed ${matchingIds.length} transaction(s) from batch "${batch.fileName}".`)
    } catch (err: any) {
      toast.error(err?.message || "Could not undo import batch.")
    }
  }

  const handleCreateRule = () => {
    if (!newRulePattern.trim()) {
      toast.error("Enter description text to match.")
      return
    }
    const rule: BankSSRule = {
      id: `ssrule-${Date.now()}`,
      pattern: newRulePattern.trim(),
      minAmount: newRuleMin !== "" ? Number(newRuleMin) : undefined,
      maxAmount: newRuleMax !== "" ? Number(newRuleMax) : undefined,
      autoAdd: newRuleAuto,
      paused: false,
      createdAt: new Date().toISOString(),
    }
    const next = [rule, ...ssRules]
    setSsRules(next)
    saveSSRules(userId, next)
    setNewRulePattern("")
    setNewRuleMin("")
    setNewRuleMax("")
    setNewRuleAuto(false)
    toast.success("Social Security rule saved")
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#14171f] border border-white/15 p-4 sm:p-6 space-y-4 text-xs text-slate-200 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-black text-white flex items-center gap-1.5">
                <span>Bank Transaction Import</span>
                <SSHelpTooltip
                  title="Bank Transaction Import"
                  content="Upload CSV or QFX/OFX files downloaded from your bank (such as DCU). Files are parsed privately in your browser — raw files and full account numbers are never stored."
                  example="Download a CSV or QFX file from DCU Online Banking, pick your account nickname, check the preview, and confirm."
                />
              </h2>
              <p className="text-[11px] text-slate-400">CSV &amp; QFX/OFX • Parsed in browser • Duplicate protection &amp; Undo</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "import", label: "Import File", icon: Upload },
            ...(canUseSocialSecurity
              ? [
                  { id: "review", label: `SS Review (${reviewQueue.length + recurringSuggestions.length})`, icon: ShieldCheck },
                  { id: "rules", label: `SS Rules (${ssRules.length})`, icon: Sliders },
                ]
              : []),
            { id: "history", label: `History / Undo (${batches.length})`, icon: History },
          ].map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  active ? "bg-emerald-600 text-white" : "bg-white/5 hover:bg-white/10 text-slate-300"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            )
          })}
        </div>

        {/* TAB 1: IMPORT FILE */}
        {tab === "import" && (
          <div className="space-y-4">
            {/* Account Picker (nickname + type + optional last 4 ONLY) */}
            <div className="p-3.5 rounded-2xl bg-black/30 border border-white/10 space-y-2.5">
              <div className="font-bold text-white flex items-center gap-1.5">
                <span>1. Choose or Create Account</span>
                <SSHelpTooltip
                  title="Bank Account Nickname"
                  content="Choose a nickname and type (e.g. Checking or Savings). Never enter full account numbers — only an optional last 4 digits is kept."
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {accounts.length > 0 && (
                  <select
                    value={selectedAccountId}
                    onChange={(e) => setSelectedAccountId(e.target.value)}
                    className="h-9 px-3 rounded-xl bg-slate-950 border border-white/15 text-white"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nickname} ({a.type}{a.last4 ? ` ••${a.last4}` : ""})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  placeholder="New nickname (e.g. Checking)"
                  value={newAcctName}
                  onChange={(e) => setNewAcctName(e.target.value)}
                  className="h-9 px-2.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                />
                <select
                  value={newAcctType}
                  onChange={(e) => setNewAcctType(e.target.value as any)}
                  className="h-9 px-2.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                >
                  {["Checking", "Savings", "Credit Card", "Other"].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={4}
                  placeholder="Last 4 (opt.)"
                  value={newAcctLast4}
                  onChange={(e) => setNewAcctLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="w-24 h-9 px-2.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                />
                <button
                  type="button"
                  onClick={handleAddAccount}
                  className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>

            {/* File Picker */}
            <div className="p-4 rounded-2xl bg-black/30 border border-dashed border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-6 w-6 text-emerald-400 shrink-0" />
                <div>
                  <div className="font-bold text-white">2. Select CSV, QFX, or OFX Transaction File</div>
                  <div className="text-[11px] text-slate-400">Parsed locally in your browser. Nothing is saved until you confirm the preview.</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="h-4 w-4" /> Choose File
              </button>
              <input ref={fileInputRef} type="file" accept=".csv,.qfx,.ofx,.txt" className="hidden" onChange={handleFileChange} />
            </div>

            {/* CSV Column Mapping Override */}
            {csvRawRows && csvMapping && (
              <div className="p-3 rounded-2xl bg-slate-900 border border-white/10 space-y-2">
                <div className="font-bold text-slate-200">CSV Column Mapping (auto-detected — adjust if needed)</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      { label: "Date", key: "dateCol" },
                      { label: "Description", key: "descCol" },
                      { label: "Amount (single)", key: "amountCol", allowNone: true },
                      { label: "Debit (opt.)", key: "debitCol", allowNone: true },
                      { label: "Credit (opt.)", key: "creditCol", allowNone: true },
                    ] as const
                  ).map((f) => (
                    <label key={f.key} className="space-y-1">
                      <span className="text-[10px] text-slate-400 font-bold uppercase">{f.label}</span>
                      <select
                        value={csvMapping[f.key]}
                        onChange={(e) => applyCsvMapping({ ...csvMapping, [f.key]: Number(e.target.value) })}
                        className="w-full h-8 px-2 rounded-lg bg-slate-950 border border-white/15 text-white"
                      >
                        {"allowNone" in f && f.allowNone && <option value={-1}>None</option>}
                        {csvRawRows[0].map((h, i) => (
                          <option key={i} value={i}>{h || `Column ${i + 1}`}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Summary & Rows */}
            {previewTxs.length > 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">New Rows</div>
                    <div className="text-sm font-black text-white">{previewSummary.newCount}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                      Duplicates
                      <SSHelpTooltip title="Duplicate Protection" content="Rows matching an existing bank transaction ID or the same date, amount, and description are automatically skipped so overlapping bank exports never double-count." />
                    </div>
                    <div className="text-sm font-black text-amber-300">{previewSummary.dupeCount} skipped</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Total In</div>
                    <div className="text-sm font-black text-emerald-300">+${previewSummary.totalIn.toFixed(2)}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Total Out</div>
                    <div className="text-sm font-black text-rose-300">-${previewSummary.totalOut.toFixed(2)}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Date Range</div>
                    <div className="text-[11px] font-bold text-slate-200">{previewSummary.dateRange}</div>
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto rounded-xl border border-white/10 divide-y divide-white/5">
                  {previewTxs.slice(0, 100).map((tx, idx) => (
                    <div key={tx.tempId} className={`p-2 flex flex-wrap items-center justify-between gap-2 ${tx.isDuplicate ? "opacity-45 bg-amber-500/5" : "bg-black/20"}`}>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-white truncate">{tx.description}</div>
                        <div className="text-[10px] text-slate-400">
                          {tx.date} {tx.isDuplicate ? `• Skipped: ${tx.duplicateReason}` : ""}
                        </div>
                      </div>
                      <select
                        disabled={tx.isDuplicate}
                        value={tx.suggestedCategory}
                        onChange={(e) => {
                          const cat = e.target.value
                          saveCategoryRule(userId, tx.description, cat)
                          setPreviewTxs((prev) => prev.map((p, i) => (i === idx ? { ...p, suggestedCategory: cat } : p)))
                        }}
                        className="h-7 px-2 rounded-lg bg-slate-900 border border-white/15 text-[11px] text-white"
                      >
                        {DEFAULT_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <span className={`font-black w-20 text-right ${tx.amount >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                        {tx.amount >= 0 ? "+" : "-"}${Math.abs(tx.amount).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setPreviewTxs([])} className="px-3.5 py-2 rounded-xl bg-white/10 text-slate-200 font-bold cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={importing || previewSummary.newCount === 0}
                    onClick={handleConfirmImport}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="h-4 w-4" /> {importing ? "Importing..." : `Confirm & Import ${previewSummary.newCount} Row(s)`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SOCIAL SECURITY REVIEW LIST */}
        {tab === "review" && canUseSocialSecurity && (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <span>Social Security Payment Review</span>
              <SSHelpTooltip
                title="Social Security Review List"
                content="Deposits matching your Social Security rules appear here so you can confirm or skip them before adding to the Deposit Log. Linked deposits never duplicate on re-import."
              />
            </div>

            {recurringSuggestions.length > 0 && (
              <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/30 space-y-2">
                <div className="font-bold text-blue-200">These look like regular income. Are any of them Social Security?</div>
                {recurringSuggestions.map((tx) => (
                  <div key={tx.tempId} className="p-2 rounded-xl bg-black/30 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">{tx.description}</div>
                      <div className="text-[10px] text-slate-400">{tx.date} • ${tx.amount.toFixed(2)}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const stem = normalizeDescStem(tx.description)
                          const newRule: BankSSRule = {
                            id: `ssrule-${Date.now()}`,
                            pattern: stem || tx.description,
                            autoAdd: false,
                            paused: false,
                            createdAt: new Date().toISOString(),
                          }
                          const nextRules = [newRule, ...ssRules]
                          setSsRules(nextRules)
                          saveSSRules(userId, nextRules)
                          await sendTxToDepositLog(tx, newRule.id)
                          setRecurringSuggestions((prev) => prev.filter((x) => x.tempId !== tx.tempId))
                          toast.success("Rule created and payment added to Social Security Deposit Log!")
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                      >
                        Yes — Add &amp; Create Rule
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecurringSuggestions((prev) => prev.filter((x) => x.tempId !== tx.tempId))}
                        className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-300 cursor-pointer"
                      >
                        Not SS
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {reviewQueue.length === 0 ? (
              <div className="p-6 rounded-2xl bg-black/25 border border-white/10 text-center text-slate-400">
                No pending matched Social Security deposits to review.
              </div>
            ) : (
              reviewQueue.map((item) => (
                <div key={item.tx.tempId} className="p-3 rounded-2xl bg-black/30 border border-emerald-500/30 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">{item.tx.description} — ${item.tx.amount.toFixed(2)}</div>
                      <div className="text-[10px] text-emerald-300">{item.tx.date} • Matched rule: &ldquo;{item.rule.pattern}&rdquo;</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await sendTxToDepositLog(item.tx, item.rule.id, activeAccount?.nickname, item.suggestedSplits)
                          setReviewQueue((prev) => prev.filter((x) => x.tx.tempId !== item.tx.tempId))
                          toast.success("Added to Social Security Deposit Log")
                        }}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                      >
                        Confirm{item.suggestedSplits.length > 0 ? ` (+${item.suggestedSplits.length} split suggestions)` : ""}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewQueue((prev) => prev.filter((x) => x.tx.tempId !== item.tx.tempId))}
                        className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-300 cursor-pointer"
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: SS RULES MANAGER */}
        {tab === "rules" && canUseSocialSecurity && (
          <div className="space-y-3">
            <div className="font-bold text-white flex items-center gap-1.5">
              <span>Social Security Detection Rules</span>
              <SSHelpTooltip
                title="Social Security Rules"
                content="Create rules that match incoming bank deposit descriptions (with optional min/max amounts). Pause, edit, delete, or toggle Auto-Add at any time."
              />
            </div>
            <div className="p-3 rounded-2xl bg-black/30 border border-white/10 grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input type="text" placeholder="Description text to match" value={newRulePattern} onChange={(e) => setNewRulePattern(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-white/15 text-white sm:col-span-2" />
              <input type="number" step="0.01" placeholder="Min $ (opt.)" value={newRuleMin} onChange={(e) => setNewRuleMin(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-white/15 text-white" />
              <input type="number" step="0.01" placeholder="Max $ (opt.)" value={newRuleMax} onChange={(e) => setNewRuleMax(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-white/15 text-white" />
              <button type="button" onClick={handleCreateRule} className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer">
                + Add Rule
              </button>
              <label className="sm:col-span-5 inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input type="checkbox" checked={newRuleAuto} onChange={(e) => setNewRuleAuto(e.target.checked)} className="rounded accent-emerald-500" />
                <span>Add matched deposits to Deposit Log automatically without asking</span>
              </label>
            </div>

            {ssRules.length === 0 ? (
              <div className="p-5 rounded-2xl bg-black/25 border border-white/10 text-center text-slate-400">No rules yet.</div>
            ) : (
              <div className="space-y-1.5">
                {ssRules.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-black/30 border border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">
                        &ldquo;{r.pattern}&rdquo; {r.paused && <span className="text-amber-300 text-[10px] ml-1">(Paused)</span>}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {r.minAmount !== undefined || r.maxAmount !== undefined
                          ? `Range: $${r.minAmount ?? 0} – $${r.maxAmount ?? "∞"} • `
                          : ""}
                        {r.autoAdd ? "Auto-add ON" : "Review first"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = ssRules.map((x) => (x.id === r.id ? { ...x, autoAdd: !x.autoAdd } : x))
                          setSsRules(next)
                          saveSSRules(userId, next)
                        }}
                        className="px-2 py-1 rounded-lg bg-white/10 text-slate-200 text-[10px] font-bold cursor-pointer"
                      >
                        {r.autoAdd ? "Switch to Review" : "Enable Auto-Add"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = ssRules.map((x) => (x.id === r.id ? { ...x, paused: !x.paused } : x))
                          setSsRules(next)
                          saveSSRules(userId, next)
                        }}
                        className="p-1.5 rounded-lg bg-white/10 text-amber-300 cursor-pointer"
                        title={r.paused ? "Resume rule" : "Pause rule"}
                      >
                        {r.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = ssRules.filter((x) => x.id !== r.id)
                          setSsRules(next)
                          saveSSRules(userId, next)
                        }}
                        className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 cursor-pointer"
                        title="Delete rule"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: IMPORT HISTORY & UNDO */}
        {tab === "history" && (
          <div className="space-y-2.5">
            <div className="font-bold text-white flex items-center gap-1.5">
              <span>Import History &amp; Undo</span>
              <SSHelpTooltip
                title="Undo an Import Batch"
                content="Every file import is tracked as a batch. Click Undo import to remove only the transactions created by that specific file."
              />
            </div>
            {batches.length === 0 ? (
              <div className="p-5 rounded-2xl bg-black/25 border border-white/10 text-center text-slate-400">No bank imports yet.</div>
            ) : (
              batches.map((b) => (
                <div key={b.id} className="p-3 rounded-xl bg-black/30 border border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white">{b.fileName}</div>
                    <div className="text-[10px] text-slate-400">
                      {new Date(b.importedAt).toLocaleString()} • {b.accountNickname} • {b.count} transactions
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUndoBatch(b)}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/35 text-rose-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Undo import
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
