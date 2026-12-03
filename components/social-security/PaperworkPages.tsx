"use client"

import React, { useState, useMemo, useRef } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Plus,
  Printer,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import {
  computeAppealDeadline,
  computeCms1763EndDate,
  daysUntilDate,
  formatUsDate,
  type SSDocumentRecord,
  type SSFormRecord,
  type SSFormStatus,
  type SSNoticeRecord,
  type SSNoticeType,
  type SSProfileData,
} from "@/lib/social-security-types"

// Verified on ssa.gov and cms.gov (2026-12-03)
export const VERIFIED_FORM_TEMPLATES: Array<{
  formNumber: string
  formName: string
  sourceUrl: string
  versionNote?: string
}> = [
  {
    formNumber: "CMS-1763",
    formName: "Request for Termination of Medicare Premium Part A, Part B, or Part B-ID",
    sourceUrl: "https://www.cms.gov/medicare/cms-forms/cms-forms/downloads/cms1763.pdf",
    versionNote: "Version 01/26 — Mail or fax to local SSA office",
  },
  {
    formNumber: "CMS-40B",
    formName: "Application for Enrollment in Medicare Part B (Medical Insurance)",
    sourceUrl: "https://www.cms.gov/medicare/cms-forms/cms-forms/cms-forms-items/cms017339",
  },
  {
    formNumber: "CMS-L564",
    formName: "Request for Employment Information",
    sourceUrl: "https://www.cms.gov/medicare/cms-forms/cms-forms/cms-forms-items/cms009718",
  },
  {
    formNumber: "CMS-10797",
    formName: "Application for Medicare Part A & Part B Special Enrollment Period (Exceptional Conditions)",
    sourceUrl: "https://www.cms.gov/medicare/cms-forms/cms-forms/cms-forms-items/cms1256241",
  },
  {
    formNumber: "SSA-521",
    formName: "Request for Withdrawal of Application",
    sourceUrl: "https://www.ssa.gov/forms/ssa-521.html",
  },
  {
    formNumber: "SSA-7004",
    formName: "Request for Social Security Statement",
    sourceUrl: "https://www.ssa.gov/forms/ssa-7004.html",
  },
  {
    formNumber: "SSA-3288",
    formName: "Consent for Release of Information",
    sourceUrl: "https://www.ssa.gov/forms/ssa-3288.html",
  },
  {
    formNumber: "SSA-1696",
    formName: "Claimant's Appointment of a Representative",
    sourceUrl: "https://www.ssa.gov/forms/ssa-1696.html",
  },
  {
    formNumber: "SSA-1-BK",
    formName: "Application for Retirement Insurance Benefits",
    sourceUrl: "https://www.ssa.gov/forms/ssa-1.html",
  },
  {
    formNumber: "SSA-561",
    formName: "Request for Reconsideration",
    sourceUrl: "https://www.ssa.gov/forms/ssa-561.html",
  },
  {
    formNumber: "SSA-632-BK",
    formName: "Request for Waiver of Overpayment Recovery",
    sourceUrl: "https://www.ssa.gov/forms/ssa-632.html",
  },
]

const ALLOWED_FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"])
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 // 5 MB safe limit for local/vault attachment

async function readSafeFile(file: File): Promise<{ name: string; type: string; size: number; dataUrl: string } | null> {
  if (!ALLOWED_FILE_TYPES.has(file.type)) {
    alert("Only PDF, JPG, and PNG files are allowed.")
    return null
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    alert("File is too large (max 5 MB).")
    return null
  }
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () =>
      resolve({ name: file.name, type: file.type, size: file.size, dataUrl: String(reader.result || "") })
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
}

// ==================== C2: FORMS & APPLICATIONS ====================
export function FormsPage({
  ssRecords,
  profile,
  addItem,
  updateItem,
  deleteItem,
  initialTemplate,
  onClearTemplate,
}: {
  ssRecords: any[]
  profile: SSProfileData | null
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  initialTemplate?: string | null
  onClearTemplate?: () => void
}) {
  const forms = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "form")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.form as SSFormRecord })),
    [ssRecords]
  )

  const [selectedFormId, setSelectedFormId] = useState<string | null>(null)
  const [showTemplates, setShowTemplates] = useState(Boolean(initialTemplate))
  const [customOpen, setCustomOpen] = useState(false)
  const [customForm, setCustomForm] = useState({ formNumber: "", formName: "", sourceUrl: "" })
  const importDataRef = useRef<HTMLInputElement | null>(null)

  const createFromTemplate = async (tpl: { formNumber: string; formName: string; sourceUrl: string; versionNote?: string }) => {
    const nameParts = (profile?.fullName || "").trim().split(/\s+/)
    const is1763 = tpl.formNumber.toUpperCase() === "CMS-1763"
    const rec: SSFormRecord = {
      formNumber: tpl.formNumber,
      formName: tpl.formName,
      sourceUrl: tpl.sourceUrl,
      versionNote: tpl.versionNote,
      status: "Not started",
      completedBy: profile?.fullName || "",
      targetEffectiveDate: "",
      submitByDate: "",
      signedDate: "",
      submissionMethod: "",
      submittedWhere: profile?.ssaOffice || "",
      submittedDate: "",
      trackingOrFaxRef: "",
      copyKeptDocId: "",
      responseDueDate: "",
      responseReceivedDate: "",
      outcome: "",
      notes: "",
      supportingDocs: [],
      statusHistory: [{ date: new Date().toISOString().slice(0, 10), status: "Not started" }],
      cms1763Worksheet: is1763
        ? {
            firstName: nameParts[0] || "",
            middleName: nameParts.length > 2 ? nameParts.slice(1, -1).join(" ") : "",
            lastName: nameParts.length > 1 ? nameParts[nameParts.length - 1] : "",
            suffix: "",
            medicareLast4: "",
            mailingAddress: profile?.mailingAddress || "",
            city: "",
            state: "MA",
            zip: "",
            phone: profile?.phone || "",
            email: profile?.email || "",
            completerName: "",
            coverageToEnd: "part_b",
            endMonth: "2026-12",
            reasons: "",
            dateSigned: "",
            signedByMark: false,
            witnessName: "",
            witnessDate: "",
          }
        : undefined,
    }
    const created = await addItem({
      type: "social-security",
      category: "Social Security",
      title: `${tpl.formNumber} — ${tpl.formName}`,
      item_metadata: { ssKind: "form", form: rec },
    })
    if (created?.id) setSelectedFormId(created.id)
    setShowTemplates(false)
  }

  React.useEffect(() => {
    if (initialTemplate) {
      const existing = forms.find((f) => f.data.formNumber.toUpperCase() === initialTemplate.toUpperCase())
      if (existing) {
        setSelectedFormId(existing.id)
      } else {
        const tpl = VERIFIED_FORM_TEMPLATES.find((t) => t.formNumber.toUpperCase() === initialTemplate.toUpperCase())
        if (tpl) createFromTemplate(tpl)
      }
      onClearTemplate?.()
    }
  }, [initialTemplate])

  const selectedForm = forms.find((f) => f.id === selectedFormId) || null

  const updateSelected = async (updater: (f: SSFormRecord) => SSFormRecord) => {
    if (!selectedForm) return
    const next = updater(selectedForm.data)
    await updateItem(selectedForm.id, {
      type: "social-security",
      category: "Social Security",
      title: `${next.formNumber} — ${next.formName}`,
      item_metadata: { ssKind: "form", form: next },
    })
  }

  const handleExportAllData = () => {
    const clean = ssRecords.map((r) => ({ title: r.title, item_metadata: r.item_metadata }))
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `social-security-data-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleImportAllData = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || "[]"))
        const list = Array.isArray(parsed) ? parsed : [parsed]
        const existingTitles = new Set(ssRecords.map((r) => `${r.item_metadata?.ssKind}:${r.title}`))
        let added = 0
        for (const item of list) {
          const meta = item?.item_metadata
          if (!meta?.ssKind) continue
          const key = `${meta.ssKind}:${item.title || ""}`
          if (existingTitles.has(key)) continue
          await addItem({
            type: "social-security",
            category: "Social Security",
            title: item.title || "Imported item",
            item_metadata: meta,
          })
          added++
        }
        alert(`Imported ${added} new record(s) without duplicates.`)
      } catch {
        alert("Could not parse JSON file.")
      }
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Forms &amp; Applications</h1>
          <p className="text-xs text-slate-400">
            Track official SSA/CMS forms, worksheets, and submissions. Always check the official site for the current version before signing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setShowTemplates((v) => !v)} className="min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="h-4 w-4" /> Add Form
          </button>
          <button type="button" onClick={() => setCustomOpen(true)} className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer">
            Add by Link / Custom
          </button>
          <button type="button" onClick={handleExportAllData} className="min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Export Data
          </button>
          <button type="button" onClick={() => importDataRef.current?.click()} className="min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer">
            <Upload className="h-3.5 w-3.5" /> Import Data
          </button>
          <input ref={importDataRef} type="file" accept="application/json" onChange={handleImportAllData} className="hidden" />
        </div>
      </div>

      {/* Verified Templates Picker */}
      {showTemplates && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-blue-500/30 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-blue-300">Verified Official SSA &amp; CMS Form Templates</span>
            <button type="button" onClick={() => setShowTemplates(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {VERIFIED_FORM_TEMPLATES.map((tpl) => (
              <div key={tpl.formNumber} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">{tpl.formNumber}</div>
                  <div className="text-[11px] text-slate-400 truncate">{tpl.formName}</div>
                </div>
                <button
                  type="button"
                  onClick={() => createFromTemplate(tpl)}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Custom / Add by Link modal */}
      {customOpen && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-700 space-y-2 text-xs">
          <div className="font-bold text-white">Add Custom Form or Official URL</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" placeholder="Form number (e.g. SSA-44)" value={customForm.formNumber} onChange={(e) => setCustomForm({ ...customForm, formNumber: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input type="text" placeholder="Form title" value={customForm.formName} onChange={(e) => setCustomForm({ ...customForm, formName: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input type="url" placeholder="Official URL (stored only, never fetched)" value={customForm.sourceUrl} onChange={(e) => setCustomForm({ ...customForm, sourceUrl: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (!customForm.formNumber && !customForm.formName) return
                createFromTemplate({
                  formNumber: customForm.formNumber || "Custom",
                  formName: customForm.formName || customForm.formNumber,
                  sourceUrl: customForm.sourceUrl,
                })
                setCustomForm({ formNumber: "", formName: "", sourceUrl: "" })
                setCustomOpen(false)
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold cursor-pointer"
            >
              Save Form
            </button>
            <button type="button" onClick={() => setCustomOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
          </div>
        </div>
      )}

      {/* Forms List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {forms.length === 0 ? (
          <div className="md:col-span-2 p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
            No forms tracked yet. Click &quot;Add Form&quot; to pick CMS-1763, SSA-561, or another official form.
          </div>
        ) : (
          forms.map(({ id, data }) => {
            const dueIn = daysUntilDate(data.submitByDate)
            return (
              <div
                key={id}
                onClick={() => setSelectedFormId(id)}
                className={`p-3.5 rounded-2xl border cursor-pointer transition-colors ${
                  selectedFormId === id ? "bg-slate-900 border-blue-500" : "bg-slate-900/80 border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white">{data.formNumber}</div>
                    <div className="text-[11px] text-slate-300 line-clamp-1">{data.formName}</div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-200 font-bold shrink-0">
                    {data.status}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>{data.submitByDate ? `Submit by ${formatUsDate(data.submitByDate)}` : "No submit-by date"}</span>
                  {dueIn !== null && dueIn <= 7 && data.status !== "Submitted" && data.status !== "Confirmed" && data.status !== "Closed" && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${dueIn < 0 ? "bg-rose-500/25 text-rose-200" : "bg-amber-500/25 text-amber-200"}`}>
                      {dueIn < 0 ? `${Math.abs(dueIn)}d overdue` : `${dueIn}d left`}
                    </span>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Selected Form Detail + CMS-1763 Worksheet */}
      {selectedForm && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-700 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-black text-white">{selectedForm.data.formNumber} — {selectedForm.data.formName}</h2>
              <div className="text-[11px] text-amber-300 mt-0.5">
                Check the official site for the current version before you sign.{" "}
                {selectedForm.data.sourceUrl && (
                  <a href={selectedForm.data.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-400 underline inline-flex items-center gap-0.5">
                    Official form page <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {selectedForm.data.status !== "Submitted" && (
                <button
                  type="button"
                  onClick={() =>
                    updateSelected((f) => ({
                      ...f,
                      status: "Submitted",
                      submittedDate: new Date().toISOString().slice(0, 10),
                      statusHistory: [...(f.statusHistory || []), { date: new Date().toISOString().slice(0, 10), status: "Submitted" }],
                    }))
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark Submitted
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Delete this form record?")) {
                    deleteItem(selectedForm.id)
                    setSelectedFormId(null)
                  }
                }}
                className="p-2 rounded-lg bg-rose-500/15 text-rose-300 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="text-slate-400 font-bold block mb-1">Status</label>
              <select
                value={selectedForm.data.status}
                onChange={(e) =>
                  updateSelected((f) => ({
                    ...f,
                    status: e.target.value as SSFormStatus,
                    statusHistory: [...(f.statusHistory || []), { date: new Date().toISOString().slice(0, 10), status: e.target.value }],
                  }))
                }
                className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                {(["Not started", "Gathering info", "Ready to sign", "Signed", "Submitted", "Confirmed", "Needs more info", "Closed"] as SSFormStatus[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Submit By</label>
              <input type="date" value={selectedForm.data.submitByDate} onChange={(e) => updateSelected((f) => ({ ...f, submitByDate: e.target.value }))} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Submission Method</label>
              <select value={selectedForm.data.submissionMethod} onChange={(e) => updateSelected((f) => ({ ...f, submissionMethod: e.target.value as any }))} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                <option value="">Select...</option>
                <option value="mail">Mail</option>
                <option value="certified_mail">Certified mail</option>
                <option value="fax">Fax</option>
                <option value="in_person">In person</option>
                <option value="online">Online</option>
              </select>
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Submitted Date</label>
              <input type="date" value={selectedForm.data.submittedDate} onChange={(e) => updateSelected((f) => ({ ...f, submittedDate: e.target.value }))} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Tracking / Fax Ref</label>
              <input type="text" value={selectedForm.data.trackingOrFaxRef} onChange={(e) => updateSelected((f) => ({ ...f, trackingOrFaxRef: e.target.value }))} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="text-slate-400 font-bold block mb-1">Submitted Where</label>
              <input type="text" value={selectedForm.data.submittedWhere} onChange={(e) => updateSelected((f) => ({ ...f, submittedWhere: e.target.value }))} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            </div>
          </div>

          {/* CMS-1763 WORKSHEET + TERMINATION CALCULATOR */}
          {selectedForm.data.cms1763Worksheet && (() => {
            const w = selectedForm.data.cms1763Worksheet
            const endIso = computeCms1763EndDate(w.endMonth, w.coverageToEnd)
            const copyWorksheet = () => {
              const txt = [
                "CMS-1763 PREPARATION WORKSHEET (Not an official form — copy onto official CMS-1763)",
                `Name: ${w.firstName} ${w.middleName} ${w.lastName} ${w.suffix}`.trim(),
                `Medicare # (last 4): ${w.medicareLast4 || "see card"}`,
                `Address: ${w.mailingAddress}, ${w.city}, ${w.state} ${w.zip}`,
                `Phone: ${w.phone} | Email: ${w.email}`,
                `Completer (if not enrollee): ${w.completerName || "Self"}`,
                `Coverage to end: ${w.coverageToEnd}`,
                `Submission month: ${w.endMonth} -> Coverage ends: ${formatUsDate(endIso)}`,
                `Reasons: ${w.reasons}`,
              ].join("\n")
              navigator.clipboard?.writeText(txt)
              alert("Worksheet copied to clipboard.")
            }
            return (
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-blue-500/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-black text-blue-300">CMS-1763 Preparation Worksheet (Official Question Order)</div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={copyWorksheet} className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                    <button type="button" onClick={() => window.print()} className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
                      <Printer className="h-3.5 w-3.5" /> Print
                    </button>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200">
                  <strong>Warning:</strong> Ending Part B can mean a late enrollment penalty or a gap if you enroll later. Confirm with SSA or a SHINE counselor first. Part A can be terminated only if a premium is paid; ending Part B also ends premium Part A.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input type="text" placeholder="First name" value={w.firstName} onChange={(e) => updateSelected((f) => ({ ...f, cms1763Worksheet: { ...w, firstName: e.target.value } }))} className="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                  <input type="text" placeholder="Middle" value={w.middleName} onChange={(e) => updateSelected((f) => ({ ...f, cms1763Worksheet: { ...w, middleName: e.target.value } }))} className="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                  <input type="text" placeholder="Last name" value={w.lastName} onChange={(e) => updateSelected((f) => ({ ...f, cms1763Worksheet: { ...w, lastName: e.target.value } }))} className="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                  <input type="text" placeholder="Suffix" value={w.suffix} onChange={(e) => updateSelected((f) => ({ ...f, cms1763Worksheet: { ...w, suffix: e.target.value } }))} className="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select value={w.coverageToEnd} onChange={(e) => updateSelected((f) => ({ ...f, cms1763Worksheet: { ...w, coverageToEnd: e.target.value as any } }))} className="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white">
                    <option value="part_b">Part B (Medical Insurance)</option>
                    <option value="premium_part_a">Premium Part A (only if paying premium)</option>
                    <option value="part_b_id">Part B-ID (Immunosuppressive Drug)</option>
                  </select>
                  <div>
                    <input type="month" value={w.endMonth} onChange={(e) => updateSelected((f) => ({ ...f, cms1763Worksheet: { ...w, endMonth: e.target.value } }))} className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-bold flex items-center">
                    Ends: {formatUsDate(endIso)}
                  </div>
                </div>
                <div className="text-[11px] text-slate-300">
                  If you change your mind, contact SSA before the end date ({formatUsDate(endIso)}).
                </div>
                <textarea rows={2} placeholder="Optional reasons for ending coverage" value={w.reasons} onChange={(e) => updateSelected((f) => ({ ...f, cms1763Worksheet: { ...w, reasons: e.target.value } }))} className="w-full p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </div>
            )
          })()}

          <div>
            <label className="text-slate-400 font-bold block mb-1">Notes</label>
            <textarea rows={2} value={selectedForm.data.notes} onChange={(e) => updateSelected((f) => ({ ...f, notes: e.target.value }))} className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          </div>
        </div>
      )}
    </div>
  )
}

// ==================== C3: NOTICES & DEADLINES ====================
const NOTICE_TYPES: SSNoticeType[] = [
  "Notice of Award",
  "Notice of Change in Benefits",
  "COLA notice",
  "Overpayment notice",
  "Request for information",
  "Reconsideration decision",
  "Benefit verification letter",
  "SSA-1099",
  "Medicare-related notice",
  "Other",
]

export function NoticesPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
  appealLeadDays = 14,
  onOpenFormTemplate,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  appealLeadDays?: number
  onOpenFormTemplate: (formNumber: string) => void
}) {
  const notices = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "notice")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.notice as SSNoticeRecord }))
        .sort((a, b) => (b.data.datePrinted || "").localeCompare(a.data.datePrinted || "")),
    [ssRecords]
  )

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<SSNoticeRecord>({
    noticeType: "Overpayment notice",
    datePrinted: new Date().toISOString().slice(0, 10),
    dateReceived: "",
    summary: "",
    amountInvolved: "",
    actionRequired: "",
    responseDeadline: "",
    appealOverrideDate: "",
    status: "New",
    notes: "",
  })

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    await addItem({
      type: "social-security",
      category: "Social Security",
      title: `${form.noticeType} (${form.datePrinted})`,
      item_metadata: { ssKind: "notice", notice: form },
    })
    setModalOpen(false)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Notices &amp; Deadlines</h1>
          <p className="text-xs text-slate-400">Track SSA notices with automatic 65-day appeal deadline calculation (+5 mail + 60 days).</p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> Add Notice
        </button>
      </div>

      {notices.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
          No notices logged yet. Click &quot;Add Notice&quot; to log an award, COLA, or overpayment notice.
        </div>
      ) : (
        <div className="space-y-3">
          {notices.map(({ id, data }) => {
            const appeal = computeAppealDeadline(data.datePrinted, data.appealOverrideDate)
            const isOverpayment = data.noticeType === "Overpayment notice"
            return (
              <div key={id} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-white">{data.noticeType}</span>
                      <span className="text-slate-400">Notice date: {formatUsDate(data.datePrinted)}</span>
                      {data.amountInvolved && <span className="text-amber-300 font-bold">{data.amountInvolved}</span>}
                    </div>
                    {data.summary && <div className="text-slate-300 mt-1">{data.summary}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={data.status}
                      onChange={(e) =>
                        updateItem(id, {
                          type: "social-security",
                          category: "Social Security",
                          title: `${data.noticeType} (${data.datePrinted})`,
                          item_metadata: { ssKind: "notice", notice: { ...data, status: e.target.value } },
                        })
                      }
                      className="h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white"
                    >
                      {["New", "Reviewed", "Action needed", "Responded", "Resolved"].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => deleteItem(id)} className="p-1.5 text-rose-400 cursor-pointer">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Appeal Calculator */}
                {appeal && (
                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">Appeal by: {formatUsDate(appeal.deadlineIso)}</span>
                      <span className="text-[11px] text-slate-400 ml-2">
                        ({appeal.usedOverride ? "Override received + 60 days" : "Notice date + 5 days + 60 days"}). SSA counts 60 days from the day after you receive the notice; a late request needs a good reason. Confirm on your notice.
                      </span>
                    </div>
                    {appeal.daysRemaining !== null && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                          appeal.daysRemaining <= 0
                            ? "bg-rose-500/30 text-rose-200"
                            : appeal.daysRemaining <= appealLeadDays
                            ? "bg-amber-500/30 text-amber-200"
                            : "bg-slate-800 text-slate-200"
                        }`}
                      >
                        {appeal.daysRemaining > 0 ? `${appeal.daysRemaining}d left` : `${Math.abs(appeal.daysRemaining)}d overdue`}
                      </span>
                    )}
                  </div>
                )}

                {/* Overpayment Checklist (verified on ssa.gov 2026-12-03) */}
                {isOverpayment && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2 text-[11px] text-rose-100">
                    <div className="font-bold text-rose-200 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" /> Overpayment Action Checklist (verified on ssa.gov, 2026-12-03)
                    </div>
                    <div>• Respond within <strong>30 days</strong> of the notice date: asking for an appeal (reconsideration) or waiver within 30 days pauses collection while SSA decides.</div>
                    <div>• If you don&apos;t respond, SSA&apos;s default recovery rate for Title II benefits is <strong>50% of your monthly benefit</strong> (you can request a lower rate if it causes hardship).</div>
                    <div>• Options: Appeal (disagree), Waiver (not your fault &amp; can&apos;t afford), or Repayment plan.</div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button type="button" onClick={() => onOpenFormTemplate("SSA-561")} className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold cursor-pointer">
                        Open SSA-561 (Reconsideration)
                      </button>
                      <button type="button" onClick={() => onOpenFormTemplate("SSA-632-BK")} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                        Open SSA-632-BK (Overpayment Waiver)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3" onClick={() => setModalOpen(false)}>
          <form onSubmit={handleSave} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black text-white">Add SSA Notice</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-slate-400 font-bold block mb-1">Notice Type</label>
                <select value={form.noticeType} onChange={(e) => setForm({ ...form, noticeType: e.target.value as SSNoticeType })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  {NOTICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Date Printed on Notice</label>
                <input type="date" required value={form.datePrinted} onChange={(e) => setForm({ ...form, datePrinted: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Date Received (optional override)</label>
                <input type="date" value={form.appealOverrideDate || ""} onChange={(e) => setForm({ ...form, appealOverrideDate: e.target.value, dateReceived: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-slate-400 font-bold block mb-1">Amount Involved</label>
                <input type="text" placeholder="e.g. $1,200" value={form.amountInvolved} onChange={(e) => setForm({ ...form, amountInvolved: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
            </div>
            <input type="text" placeholder="Summary" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input type="text" placeholder="Action required" value={form.actionRequired} onChange={(e) => setForm({ ...form, actionRequired: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="min-h-[40px] px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer">Save Notice</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

// ==================== C5: DOCUMENTS (Tap-to-Preview Only) ====================
export function DocumentsPage({
  ssRecords,
  addItem,
  deleteItem,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
}) {
  const docs = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "document")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.document as SSDocumentRecord })),
    [ssRecords]
  )

  const [title, setTitle] = useState("")
  const [docType, setDocType] = useState<SSDocumentRecord["docType"]>("SSA notice")
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [source, setSource] = useState("SSA")
  const [notes, setNotes] = useState("")
  const [attachment, setAttachment] = useState<SSDocumentRecord["attachment"]>()
  const [previewDoc, setPreviewDoc] = useState<{ name: string; type: string; dataUrl: string } | null>(null)
  const [allExpanded, setAllExpanded] = useState(true)

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    const res = await readSafeFile(f)
    if (res) {
      setAttachment(res)
      if (!title) setTitle(f.name)
    }
    e.target.value = ""
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title) return
    await addItem({
      type: "social-security",
      category: "Social Security",
      title,
      item_metadata: {
        ssKind: "document",
        document: { title, docType, date, source, tags: [], notes, reviewDate: "", attachment },
      },
    })
    setTitle("")
    setNotes("")
    setAttachment(undefined)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Documents</h1>
          <p className="text-xs text-slate-400">PDF, JPG, or PNG only (max 5 MB). File previews load only when tapped.</p>
        </div>
        <CollapseAllToggle allExpanded={allExpanded} onToggle={() => setAllExpanded((v) => !v)} />
      </div>

      <form onSubmit={handleAdd} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input type="text" required placeholder="Document title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <select value={docType} onChange={(e) => setDocType(e.target.value as any)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
            {["SSA notice", "Award / benefit letter", "Benefit statement", "Medicare card / return receipt", "SSA-1099", "Wife's employer coverage proof", "Other"].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            <Upload className="h-3.5 w-3.5" /> {attachment ? attachment.name : "Attach PDF / JPG / PNG"}
            <input type="file" accept=".pdf,image/jpeg,image/png" onChange={handleFile} className="hidden" />
          </label>
          <input type="text" placeholder="Source (SSA, HR...)" value={source} onChange={(e) => setSource(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <button type="submit" className="min-h-[38px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
            <Plus className="h-4 w-4" /> Save Document
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {docs.map(({ id, data }) => (
          <div key={id} className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-white flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-blue-400 shrink-0" />
                <span className="truncate">{data.title}</span>
              </div>
              {allExpanded && (
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {data.docType} • {formatUsDate(data.date)} • {data.source}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {data.attachment?.dataUrl && (
                <button
                  type="button"
                  onClick={() => setPreviewDoc({ name: data.attachment!.name, type: data.attachment!.type, dataUrl: data.attachment!.dataUrl! })}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" /> Preview
                </button>
              )}
              <button type="button" onClick={() => deleteItem(id)} className="p-1.5 text-rose-400 cursor-pointer">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setPreviewDoc(null)}>
          <div className="w-full max-w-3xl max-h-[90vh] rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-xs font-bold text-white">
              <span className="truncate">{previewDoc.name}</span>
              <button type="button" onClick={() => setPreviewDoc(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex-1 overflow-auto p-3 flex items-center justify-center bg-slate-950">
              {previewDoc.type === "application/pdf" ? (
                <iframe src={previewDoc.dataUrl} title={previewDoc.name} className="w-full h-[70vh] rounded-lg" />
              ) : (
                <img src={previewDoc.dataUrl} alt={previewDoc.name} className="max-h-[75vh] object-contain rounded-lg" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
