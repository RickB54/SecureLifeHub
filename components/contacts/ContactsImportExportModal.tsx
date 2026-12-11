"use client"

import React, { useState, useEffect, useMemo } from "react"
import {
  X,
  Upload,
  Download,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileJson,
  FileText,
  ShieldCheck,
} from "lucide-react"
import { toast } from "sonner"
import {
  detectAndParseImport,
  exportContactsToGoogleCsv,
  exportContactsToJson,
  exportContactsToVCard,
  type ParsedImportResult,
} from "@/lib/contacts-io"
import {
  analyzeImportAgainstExisting,
  executeImportBatch,
  fetchContactsForExport,
  inspectUndoImport,
  listImportBatches,
  undoImportBatch,
  type DuplicateResolution,
  type ImportAnalysisResult,
  type ImportClassificationKind,
  type ImportDuplicateMatch,
  type ListContactsOptions,
  type UndoInspection,
} from "@/lib/contacts-service"
import {
  buildDisplayName,
  type ContactCategory,
  type ContactImportBatchSummary,
} from "@/lib/contacts-types"

interface ContactsImportExportModalProps {
  open: boolean
  initialTab?: "import" | "export"
  userId: string
  categories: ContactCategory[]
  selectedIds: string[]
  totalCount: number
  filterOpts: Omit<ListContactsOptions, "page" | "pageSize">
  onClose: () => void
  onCompleted: () => void
}

const FORMAT_LABELS: Record<string, string> = {
  google_csv: "Google CSV",
  outlook_csv: "Outlook CSV",
  vcard: "vCard (.vcf)",
  json: "SLH JSON",
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ContactsImportExportModal({
  open,
  initialTab = "import",
  userId,
  categories,
  selectedIds,
  totalCount,
  filterOpts,
  onClose,
  onCompleted,
}: ContactsImportExportModalProps) {
  const [tab, setTab] = useState<"import" | "export">(initialTab)

  // Import mode: default to "add_new_only" whenever contacts already exist
  const [importMode, setImportMode] = useState<"add_new_only" | "standard">(
    totalCount > 0 ? "add_new_only" : "standard"
  )
  const [userChoseMode, setUserChoseMode] = useState(false)

  // Import state
  const [fileName, setFileName] = useState("")
  const [parsed, setParsed] = useState<ParsedImportResult | null>(null)
  const [analysis, setAnalysis] = useState<ImportAnalysisResult | null>(null)
  const [reviewAddSet, setReviewAddSet] = useState<Set<number>>(new Set())
  const [previewFilter, setPreviewFilter] = useState<"all" | ImportClassificationKind>("all")

  // Standard mode state
  const [dupMatches, setDupMatches] = useState<Map<number, ImportDuplicateMatch>>(new Map())
  const [resolutions, setResolutions] = useState<Map<number, DuplicateResolution>>(new Map())
  const [bulkDupAction, setBulkDupAction] = useState<DuplicateResolution>("skip")

  const [checkingDups, setCheckingDups] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importSummary, setImportSummary] = useState<{
    added: number
    merged: number
    skipped: number
    failed: number
    errors: string[]
  } | null>(null)

  // Recent batches / Undo state
  const [batches, setBatches] = useState<ContactImportBatchSummary[]>([])
  const [loadingBatches, setLoadingBatches] = useState(false)
  const [undoInspect, setUndoInspect] = useState<UndoInspection | null>(null)
  const [undoing, setUndoing] = useState(false)

  // Export state
  const [exportScope, setExportScope] = useState<"all" | "filtered" | "selected">("all")
  const [exportFormat, setExportFormat] = useState<"google_csv" | "vcard" | "json">("google_csv")
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    setImportMode(totalCount > 0 ? "add_new_only" : "standard")
    setUserChoseMode(false)
    setExportScope(selectedIds.length > 0 ? "selected" : "all")
    setParsed(null)
    setAnalysis(null)
    setReviewAddSet(new Set())
    setPreviewFilter("all")
    setFileName("")
    setDupMatches(new Map())
    setResolutions(new Map())
    setImportSummary(null)
    setUndoInspect(null)

    setLoadingBatches(true)
    listImportBatches(userId)
      .then(setBatches)
      .catch(() => {})
      .finally(() => setLoadingBatches(false))
  }, [open, initialTab, userId, selectedIds.length, totalCount])

  const addNewOnlyToAddCount = useMemo(() => {
    if (!analysis) return 0
    return analysis.counts.newCount + reviewAddSet.size
  }, [analysis, reviewAddSet])

  const visiblePreviewRows = useMemo(() => {
    if (!parsed) return []
    const rows = parsed.contacts.map((contact, idx) => ({
      idx,
      contact,
      classification: analysis?.classifications[idx],
    }))
    if (importMode === "add_new_only" && previewFilter !== "all") {
      return rows.filter((r) => r.classification?.status === previewFilter)
    }
    return rows
  }, [parsed, analysis, importMode, previewFilter])

  if (!open) return null

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    setImportSummary(null)
    setFileName(file.name)
    setReviewAddSet(new Set())
    setPreviewFilter("all")
    try {
      const text = await file.text()
      const res = detectAndParseImport(file.name, text)
      setParsed(res)
      setCheckingDups(true)
      // Fetches ONLY matching fields across ALL contacts (including Trash) ONCE per import
      const result = await analyzeImportAgainstExisting(userId, res.contacts)
      setAnalysis(result)
      setDupMatches(result.standardMatches)
      if (!userChoseMode && result.existingTotalCount > 0) {
        setImportMode("add_new_only")
      }
      const initialRes = new Map<number, DuplicateResolution>()
      for (const idx of result.standardMatches.keys()) {
        initialRes.set(idx, bulkDupAction)
      }
      setResolutions(initialRes)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not read file")
      setParsed(null)
      setAnalysis(null)
    } finally {
      setCheckingDups(false)
    }
  }

  const applyBulkDupAction = (action: DuplicateResolution) => {
    setBulkDupAction(action)
    const next = new Map<number, DuplicateResolution>()
    for (const idx of dupMatches.keys()) {
      next.set(idx, action)
    }
    setResolutions(next)
  }

  const toggleReviewRow = (idx: number) => {
    setReviewAddSet((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const handleRunImport = async () => {
    if (!parsed || parsed.contacts.length === 0) return

    if (importMode === "add_new_only") {
      if (!analysis) return
      if (addNewOnlyToAddCount === 0) {
        toast.info("No new contacts to add.")
        return
      }
      const explicitActions = new Map<number, "add" | "skip">()
      analysis.classifications.forEach((cls) => {
        if (cls.status === "new") {
          explicitActions.set(cls.index, "add")
        } else if (cls.status === "review" && reviewAddSet.has(cls.index)) {
          explicitActions.set(cls.index, "add")
        } else {
          explicitActions.set(cls.index, "skip")
        }
      })

      setImporting(true)
      try {
        const res = await executeImportBatch(userId, {
          format: parsed.format,
          fileName,
          drafts: parsed.contacts,
          duplicateMatches: new Map(),
          resolutions: new Map(),
          explicitActions,
        })
        setImportSummary({
          added: res.added,
          merged: 0,
          skipped: res.skipped,
          failed: res.failed,
          errors: res.errors,
        })
        toast.success(
          `Import complete: ${res.added} added, ${res.skipped} skipped${
            res.failed ? `, ${res.failed} failed` : ""
          }`
        )
        const freshBatches = await listImportBatches(userId)
        setBatches(freshBatches)
        onCompleted()
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Import failed")
      } finally {
        setImporting(false)
      }
      return
    }

    // Standard mode (Skip / Merge / Add)
    setImporting(true)
    try {
      const res = await executeImportBatch(userId, {
        format: parsed.format,
        fileName,
        drafts: parsed.contacts,
        duplicateMatches: dupMatches,
        resolutions,
      })
      setImportSummary({
        added: res.added,
        merged: res.merged,
        skipped: res.skipped,
        failed: res.failed,
        errors: res.errors,
      })
      toast.success(
        `Import complete: ${res.added} added, ${res.merged} merged, ${res.skipped} skipped${
          res.failed ? `, ${res.failed} failed` : ""
        }`
      )
      const freshBatches = await listImportBatches(userId)
      setBatches(freshBatches)
      onCompleted()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Import failed")
    } finally {
      setImporting(false)
    }
  }

  const handleStartUndo = async (batchId: string) => {
    try {
      const info = await inspectUndoImport(userId, batchId)
      setUndoInspect(info)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not inspect import batch")
    }
  }

  const handleConfirmUndo = async (overwriteEdited: boolean) => {
    if (!undoInspect) return
    setUndoing(true)
    try {
      const res = await undoImportBatch(userId, undoInspect.batchId, { overwriteEdited })
      toast.success(
        `Undone: ${res.deletedAdded} added removed, ${res.restoredMerged} merged restored${
          res.skippedEdited ? `, ${res.skippedEdited} edited kept` : ""
        }`
      )
      setUndoInspect(null)
      const freshBatches = await listImportBatches(userId)
      setBatches(freshBatches)
      onCompleted()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Undo failed")
    } finally {
      setUndoing(false)
    }
  }

  const handleExport = async () => {
    setExporting(true)
    try {
      const contacts = await fetchContactsForExport(userId, {
        scope: exportScope,
        selectedIds,
        filterOpts,
      })
      if (contacts.length === 0) {
        toast.info("No contacts to export for that selection.")
        return
      }
      const stamp = new Date().toISOString().slice(0, 10)
      if (exportFormat === "google_csv") {
        const csv = exportContactsToGoogleCsv(contacts, categories)
        downloadBlob(csv, `slh-contacts-google-${stamp}.csv`, "text/csv;charset=utf-8")
      } else if (exportFormat === "vcard") {
        const vcf = exportContactsToVCard(contacts, categories)
        downloadBlob(vcf, `slh-contacts-${stamp}.vcf`, "text/vcard;charset=utf-8")
      } else {
        const json = exportContactsToJson(contacts, categories)
        downloadBlob(json, `slh-contacts-${stamp}.json`, "application/json;charset=utf-8")
      }
      toast.success(`Exported ${contacts.length} contact${contacts.length === 1 ? "" : "s"}.`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Export failed")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("import")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === "import" ? "bg-cyan-600 text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Upload className="h-4 w-4" /> Import
            </button>
            <button
              type="button"
              onClick={() => setTab("export")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === "export" ? "bg-cyan-600 text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Download className="h-4 w-4" /> Export
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
          {tab === "import" ? (
            <>
              {/* Import Mode Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="text-xs">
                    <div className="font-semibold text-white">Import Mode</div>
                    <div className="text-[11px] text-slate-400">
                      {importMode === "add_new_only"
                        ? "Never edits existing contacts. Checks all contacts (including Trash) and removes duplicates in the file."
                        : "Standard mode lets you skip, merge into existing contacts, or add as new."}
                    </div>
                  </div>
                </div>
                <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setImportMode("add_new_only")
                      setUserChoseMode(true)
                    }}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      importMode === "add_new_only"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Add new contacts only
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportMode("standard")
                      setUserChoseMode(true)
                    }}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      importMode === "standard"
                        ? "bg-cyan-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Standard (Merge/Skip)
                  </button>
                </div>
              </div>

              {/* File picker */}
              <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center">
                <p className="text-sm font-medium text-slate-200">
                  Import Google CSV, Outlook CSV, vCard (.vcf), or SLH JSON
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Parsed locally in your browser. Leading zeros, + signs, accents, yearless birthdays,
                  multi-line notes, and unknown columns (saved as custom fields) are preserved.
                </p>
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500">
                  <Upload className="h-4 w-4" />
                  {fileName ? `Choose another file (${fileName})` : "Choose file"}
                  <input
                    type="file"
                    accept=".csv,.vcf,.vcard,.json,text/csv,text/vcard,application/json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Preview */}
              {parsed && (
                <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-cyan-500/20 px-2 py-0.5 text-xs font-semibold text-cyan-300">
                        {FORMAT_LABELS[parsed.format] || parsed.format}
                      </span>

                      {importMode === "add_new_only" && analysis ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setPreviewFilter("all")}
                            className={`rounded-md px-2 py-0.5 font-medium ${
                              previewFilter === "all"
                                ? "bg-slate-700 text-white"
                                : "bg-slate-900 text-slate-400 hover:text-white"
                            }`}
                          >
                            All ({parsed.contacts.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewFilter("new")}
                            className={`rounded-md px-2 py-0.5 font-semibold ${
                              previewFilter === "new"
                                ? "bg-emerald-600 text-white"
                                : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                            }`}
                          >
                            New ({analysis.counts.newCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewFilter("already_have")}
                            className={`rounded-md px-2 py-0.5 font-semibold ${
                              previewFilter === "already_have"
                                ? "bg-slate-600 text-white"
                                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                            }`}
                          >
                            Already have ({analysis.counts.alreadyHaveCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewFilter("review")}
                            className={`rounded-md px-2 py-0.5 font-semibold ${
                              previewFilter === "review"
                                ? "bg-amber-600 text-white"
                                : "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                            }`}
                          >
                            Review ({analysis.counts.reviewCount})
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="text-sm font-medium text-white">
                            {parsed.contacts.length} ready to import
                          </span>
                          {dupMatches.size > 0 && (
                            <span className="text-xs text-amber-300">
                              • {dupMatches.size} possible duplicate{dupMatches.size === 1 ? "" : "s"}
                            </span>
                          )}
                        </>
                      )}

                      {parsed.errors.length > 0 && (
                        <span className="text-xs text-rose-400">
                          • {parsed.errors.length} row error{parsed.errors.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>

                    {importMode === "standard" && dupMatches.size > 0 && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-slate-400">Duplicates:</span>
                        {(["skip", "merge", "add"] as DuplicateResolution[]).map((act) => (
                          <button
                            key={act}
                            type="button"
                            onClick={() => applyBulkDupAction(act)}
                            className={`rounded-md px-2 py-1 capitalize ${
                              bulkDupAction === act
                                ? "bg-cyan-600 text-white"
                                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                            }`}
                          >
                            {act} all
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {parsed.unknownColumns.length > 0 && (
                    <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-3 py-2 text-xs text-cyan-200">
                      <strong>Unmapped columns preserved as custom fields:</strong>{" "}
                      {parsed.unknownColumns.join(", ")}
                    </div>
                  )}

                  {parsed.errors.length > 0 && (
                    <div className="max-h-28 overflow-y-auto rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
                      {parsed.errors.slice(0, 20).map((err, i) => (
                        <div key={i}>
                          Row {err.row}: {err.reason}
                        </div>
                      ))}
                    </div>
                  )}

                  {checkingDups ? (
                    <p className="text-xs text-slate-400">Checking against all contacts (including Trash)...</p>
                  ) : (
                    <div className="max-h-64 overflow-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-slate-900 text-slate-400">
                          <tr>
                            <th className="px-2.5 py-2">Name / Company</th>
                            <th className="px-2.5 py-2">Phone / Email</th>
                            <th className="px-2.5 py-2">Categories</th>
                            <th className="px-2.5 py-2">Status / Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {visiblePreviewRows.slice(0, 100).map(({ idx, contact: c, classification }) => {
                            if (importMode === "add_new_only" && classification) {
                              const checkedToAdd = reviewAddSet.has(idx)
                              return (
                                <tr key={idx} className="hover:bg-slate-900/60">
                                  <td className="px-2.5 py-2 font-medium text-slate-100">
                                    {buildDisplayName(c)}
                                    {c.company && buildDisplayName(c) !== c.company && (
                                      <div className="text-[11px] font-normal text-slate-400">{c.company}</div>
                                    )}
                                  </td>
                                  <td className="px-2.5 py-2 text-slate-300">
                                    <div>{c.phones[0]?.value || ""}</div>
                                    <div className="text-[11px] text-slate-400">{c.emails[0]?.value || ""}</div>
                                  </td>
                                  <td className="px-2.5 py-2 text-slate-300">
                                    {(c.category_names || []).join(", ") || "—"}
                                  </td>
                                  <td className="px-2.5 py-2">
                                    {classification.status === "new" ? (
                                      <span className="font-medium text-emerald-400">New (will add)</span>
                                    ) : classification.status === "already_have" ? (
                                      <div>
                                        <span className="font-medium text-slate-400">Already have (skip)</span>
                                        <div className="text-[11px] text-slate-500">{classification.reason}</div>
                                      </div>
                                    ) : (
                                      <div className="space-y-1">
                                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-amber-300">
                                          <input
                                            type="checkbox"
                                            checked={checkedToAdd}
                                            onChange={() => toggleReviewRow(idx)}
                                            className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                                          />
                                          {checkedToAdd ? "Review → Add" : "Review → Skip"}
                                        </label>
                                        <div className="text-[11px] text-amber-200/80">{classification.reason}</div>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              )
                            }

                            // Standard mode row
                            const dup = dupMatches.get(idx)
                            const res = resolutions.get(idx) || "skip"
                            return (
                              <tr key={idx} className="hover:bg-slate-900/60">
                                <td className="px-2.5 py-2 font-medium text-slate-100">
                                  {buildDisplayName(c)}
                                  {c.company && buildDisplayName(c) !== c.company && (
                                    <div className="text-[11px] font-normal text-slate-400">{c.company}</div>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 text-slate-300">
                                  <div>{c.phones[0]?.value || ""}</div>
                                  <div className="text-[11px] text-slate-400">{c.emails[0]?.value || ""}</div>
                                </td>
                                <td className="px-2.5 py-2 text-slate-300">
                                  {(c.category_names || []).join(", ") || "—"}
                                </td>
                                <td className="px-2.5 py-2">
                                  {dup ? (
                                    <div className="flex flex-col gap-1">
                                      <span className="text-[11px] text-amber-300">
                                        Matches {dup.existingName} ({dup.reason})
                                      </span>
                                      <select
                                        value={res}
                                        onChange={(e) => {
                                          const next = new Map(resolutions)
                                          next.set(idx, e.target.value as DuplicateResolution)
                                          setResolutions(next)
                                        }}
                                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-white"
                                      >
                                        <option value="skip">Skip</option>
                                        <option value="merge">Merge into existing</option>
                                        <option value="add">Add as new</option>
                                      </select>
                                    </div>
                                  ) : (
                                    <span className="text-emerald-400">Add new</span>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                      {visiblePreviewRows.length > 100 && (
                        <div className="bg-slate-900 px-3 py-1.5 text-center text-[11px] text-slate-400">
                          Showing first 100 of {visiblePreviewRows.length} rows
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-400">
                      {importMode === "add_new_only" && analysis ? (
                        addNewOnlyToAddCount === 0 ? (
                          <span>0 contacts selected to add (all rows already exist or are unchecked).</span>
                        ) : (
                          <span>
                            Will add <strong className="text-emerald-300">{addNewOnlyToAddCount}</strong>{" "}
                            contact{addNewOnlyToAddCount === 1 ? "" : "s"} ({analysis.counts.newCount} New +{" "}
                            {reviewAddSet.size} checked Review). Existing contacts will not be edited.
                          </span>
                        )
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setParsed(null)
                          setAnalysis(null)
                          setFileName("")
                        }}
                        className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={
                          importing ||
                          checkingDups ||
                          parsed.contacts.length === 0 ||
                          (importMode === "add_new_only" && addNewOnlyToAddCount === 0)
                        }
                        onClick={handleRunImport}
                        className="rounded-lg bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                      >
                        {importing
                          ? "Importing..."
                          : importMode === "add_new_only"
                          ? `Add ${addNewOnlyToAddCount} new contact${addNewOnlyToAddCount === 1 ? "" : "s"}`
                          : `Import ${parsed.contacts.length} contacts`}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {importSummary && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs text-emerald-200">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    Import finished: {importSummary.added} added
                    {importSummary.merged > 0 ? `, ${importSummary.merged} merged` : ""},{" "}
                    {importSummary.skipped} skipped
                    {importSummary.failed > 0 ? `, ${importSummary.failed} failed` : ""}
                  </div>
                  {importSummary.errors.length > 0 && (
                    <div className="mt-2 max-h-24 overflow-y-auto text-rose-300">
                      {importSummary.errors.map((e, i) => (
                        <div key={i}>{e}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Undo confirmation warning (edited-after-import protection) */}
              {undoInspect && (
                <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-100">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div className="space-y-1">
                      <p className="font-semibold text-amber-200">Confirm Undo Import</p>
                      <p>
                        This will remove {undoInspect.addedCount} added contact
                        {undoInspect.addedCount === 1 ? "" : "s"} and restore {undoInspect.mergedCount} merged
                        contact{undoInspect.mergedCount === 1 ? "" : "s"}.
                      </p>
                      {undoInspect.editedAfterImport.length > 0 && (
                        <div className="mt-2 rounded-lg border border-amber-500/40 bg-slate-950/70 p-2.5 text-amber-200">
                          <p className="font-semibold">
                            Warning: {undoInspect.editedAfterImport.length} merged contact
                            {undoInspect.editedAfterImport.length === 1 ? " was" : "s were"} edited after this
                            import:
                          </p>
                          <ul className="mt-1 list-disc pl-4">
                            {undoInspect.editedAfterImport.map((c) => (
                              <li key={c.id}>{c.display_name}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setUndoInspect(null)}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    {undoInspect.editedAfterImport.length > 0 ? (
                      <>
                        <button
                          type="button"
                          disabled={undoing}
                          onClick={() => handleConfirmUndo(false)}
                          className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                        >
                          {undoing ? "Undoing..." : "Undo & keep my edits"}
                        </button>
                        <button
                          type="button"
                          disabled={undoing}
                          onClick={() => handleConfirmUndo(true)}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                        >
                          {undoing ? "Undoing..." : "Undo & overwrite my edits"}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={undoing}
                        onClick={() => handleConfirmUndo(false)}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        {undoing ? "Undoing..." : "Confirm Undo"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Recent Imports */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Recent Imports (Undoable)
                </h3>
                {loadingBatches ? (
                  <p className="text-xs text-slate-500">Loading recent imports...</p>
                ) : batches.length === 0 ? (
                  <p className="text-xs text-slate-500">No imports yet.</p>
                ) : (
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/60">
                    {batches.map((b) => (
                      <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                        <div>
                          <span className="font-medium text-slate-200">
                            {b.file_name || FORMAT_LABELS[b.source_format] || b.source_format}
                          </span>
                          <span className="ml-2 text-slate-400">
                            {new Date(b.created_at).toLocaleString()}
                          </span>
                          <div className="text-[11px] text-slate-400">
                            +{b.added_count} added • {b.merged_count} merged • {b.skipped_count} skipped
                          </div>
                        </div>
                        {b.undone_at ? (
                          <span className="rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-400">
                            Undone
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartUndo(b.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Undo
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* EXPORT TAB */
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Which contacts to export
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setExportScope("all")}
                    className={`rounded-xl border p-3 text-left text-xs transition ${
                      exportScope === "all"
                        ? "border-cyan-500 bg-cyan-500/15 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="font-semibold">All active contacts</div>
                    <div className="mt-0.5 text-slate-400">Every non-trashed contact</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope("filtered")}
                    className={`rounded-xl border p-3 text-left text-xs transition ${
                      exportScope === "filtered"
                        ? "border-cyan-500 bg-cyan-500/15 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="font-semibold">Current filtered list</div>
                    <div className="mt-0.5 text-slate-400">{totalCount} matching filters</div>
                  </button>
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => setExportScope("selected")}
                    className={`rounded-xl border p-3 text-left text-xs transition disabled:opacity-40 ${
                      exportScope === "selected"
                        ? "border-cyan-500 bg-cyan-500/15 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="font-semibold">Selected contacts</div>
                    <div className="mt-0.5 text-slate-400">{selectedIds.length} selected</div>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Export format
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setExportFormat("google_csv")}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition ${
                      exportFormat === "google_csv"
                        ? "border-cyan-500 bg-cyan-500/15 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <div>
                      <div className="font-semibold">Google CSV</div>
                      <div className="mt-0.5 text-slate-400">Compatible with Google Contacts &amp; Excel</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportFormat("vcard")}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition ${
                      exportFormat === "vcard"
                        ? "border-cyan-500 bg-cyan-500/15 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                    <div>
                      <div className="font-semibold">vCard (.vcf)</div>
                      <div className="mt-0.5 text-slate-400">Works with iPhone, Android, Apple &amp; Outlook</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportFormat("json")}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition ${
                      exportFormat === "json"
                        ? "border-cyan-500 bg-cyan-500/15 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <FileJson className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div>
                      <div className="font-semibold">JSON (Full Backup)</div>
                      <div className="mt-0.5 text-slate-400">Preserves every field, category &amp; photo</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExport}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-5 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {exporting ? "Exporting..." : "Download Export"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
