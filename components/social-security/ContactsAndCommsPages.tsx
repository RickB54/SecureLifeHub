"use client"

import React, { useState, useMemo, useRef } from "react"
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  Key,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
import {
  extractDialablePhone,
  formatIsoDate,
  formatUsDate,
  validateIsoDateField,
  type SSContactRecord,
  type SSCorrespondenceEntry,
  type SSLinkRecord,
} from "@/lib/social-security-types"
import { SSSensitiveDisplay, SSSensitiveInput } from "./SSSensitiveField"
import { SSHelpTooltip } from "./SSHelpTooltip"

const VERIFIED_CONTACTS: SSContactRecord[] = [
  {
    name: "Social Security National Line (SSA)",
    category: "SSA national line",
    phone: "1-800-772-1213 (TTY 1-800-325-0778)",
    fax: "",
    address: "",
    hours: "Mon–Fri 8am–7pm local time (verify before use)",
    website: "https://www.ssa.gov/agency/contact/",
    verifiedOn: "2026-12-03",
    notes: "Official SSA national toll-free line. Verify before use.",
  },
  {
    name: "Local SSA Office (Enter yours)",
    category: "SSA local office",
    phone: "",
    fax: "",
    address: "",
    hours: "",
    website: "https://www.ssa.gov/locator/",
    verifiedOn: "2026-12-03",
    notes: "Look up your local SSA office phone, fax, and address at ssa.gov/locator.",
  },
  {
    name: "SHINE / MassOptions (Massachusetts)",
    category: "SHINE / MassOptions",
    phone: "1-800-243-4636 (TTY 1-877-610-0241)",
    fax: "",
    address: "",
    hours: "Verify current hours before use",
    website: "https://www.mass.gov/shine",
    verifiedOn: "2026-12-03",
    notes: "Free, unbiased Medicare counseling in Massachusetts. Verify before use.",
  },
  {
    name: "MassHealth Customer Service",
    category: "MassHealth",
    phone: "1-800-841-2900 (TDD/TTY 711)",
    fax: "",
    address: "",
    hours: "Mon–Fri 8am–5pm (verify before use)",
    website: "https://www.mass.gov/masshealth",
    verifiedOn: "2026-12-03",
    notes: "Official Massachusetts Medicaid / MassHealth line. Verify before use.",
  },
]

const VERIFIED_LINKS: SSLinkRecord[] = [
  { title: "Social Security Administration (SSA.gov)", url: "https://www.ssa.gov", category: "Social Security (SSA)", notes: "Main official Social Security website", verifiedOn: "2026-12-03" },
  { title: "SSA Office Locator", url: "https://www.ssa.gov/locator/", category: "Social Security (SSA)", notes: "Find your local SSA office address and fax", verifiedOn: "2026-12-03" },
  { title: "my Social Security Account Sign-In", url: "https://www.ssa.gov/myaccount/", category: "Social Security (SSA)", notes: "Link only — store credentials in Passwords & Secrets", verifiedOn: "2026-12-03" },
  { title: "SSA Retirement Planner & Estimates", url: "https://www.ssa.gov/benefits/retirement/", category: "Social Security (SSA)", notes: "Official retirement claiming & estimator pages", verifiedOn: "2026-12-03" },
  { title: "Replace Social Security Card", url: "https://www.ssa.gov/number-card/replace-card", category: "Social Security (SSA)", notes: "Official card replacement portal", verifiedOn: "2026-12-03" },
  { title: "SSA Appeals & Reconsideration", url: "https://www.ssa.gov/apply/appeal-decision-we-made", category: "Social Security (SSA)", notes: "How to appeal an SSA decision", verifiedOn: "2026-12-03" },
  { title: "Sign Up for Part B Only (SSA)", url: "https://www.ssa.gov/medicare/sign-up/part-b-only", category: "Medicare & CMS", notes: "Part B Special Enrollment after employer coverage", verifiedOn: "2026-12-03" },
  { title: "Medicare.gov", url: "https://www.medicare.gov", category: "Medicare & CMS", notes: "Official Medicare site", verifiedOn: "2026-12-03" },
  { title: "Avoid Medicare Late Enrollment Penalties", url: "https://www.medicare.gov/basics/costs/medicare-costs/avoid-penalties", category: "Medicare & CMS", notes: "Official Part B & Part D penalty rules", verifiedOn: "2026-12-03" },
  { title: "CMS Forms Directory", url: "https://www.cms.gov/medicare/cms-forms/cms-forms", category: "Medicare & CMS", notes: "Official CMS forms library", verifiedOn: "2026-12-03" },
  { title: "Form CMS-1763 PDF (Terminate Part A/B/B-ID)", url: "https://www.cms.gov/medicare/cms-forms/cms-forms/downloads/cms1763.pdf", category: "Medicare & CMS", notes: "Official CMS-1763 PDF", verifiedOn: "2026-12-03" },
  { title: "IRS: Taxes on Social Security Benefits", url: "https://www.irs.gov/faqs/social-security-income", category: "Taxes (IRS)", notes: "Official IRS rules on Social Security benefit taxation", verifiedOn: "2026-12-03" },
  { title: "Massachusetts SHINE Program", url: "https://www.mass.gov/shine", category: "Massachusetts", notes: "Serving the Health Insurance Needs of Everyone", verifiedOn: "2026-12-03" },
  { title: "Find a SHINE Counselor (MA)", url: "https://www.mass.gov/info-details/find-a-shine-counselor", category: "Massachusetts", notes: "Locate free local SHINE Medicare counseling", verifiedOn: "2026-12-03" },
  { title: "MassOptions", url: "https://www.massoptions.org", category: "Massachusetts", notes: "MA aging & disability resource hub", verifiedOn: "2026-12-03" },
  { title: "MassHealth", url: "https://www.mass.gov/masshealth", category: "Massachusetts", notes: "Massachusetts Medicaid & CHIP", verifiedOn: "2026-12-03" },
  { title: "Prescription Advantage (MA)", url: "https://www.prescriptionadvantagema.org", category: "Massachusetts", notes: "Massachusetts state pharmacy assistance program", verifiedOn: "2026-12-03" },
  { title: "MA Executive Office of Aging & Independence (EOEA)", url: "https://www.mass.gov/orgs/executive-office-of-aging-independence", category: "Massachusetts", notes: "Formerly Executive Office of Elder Affairs", verifiedOn: "2026-12-03" },
  { title: "DCU Online Banking", url: "https://www.dcu.org", category: "Banking & Direct Deposit", notes: "Opens in a new tab — stores no login information", verifiedOn: "2026-12-09" },
]

// ==================== C4: CORRESPONDENCE LOG ====================
const EMPTY_CORR: SSCorrespondenceEntry = {
  dateTime: new Date().toISOString().slice(0, 16),
  agency: "SSA",
  method: "Phone",
  direction: "Outgoing",
  subject: "",
  summary: "",
  personName: "",
  personRole: "",
  referenceNumber: "",
  trackingNumber: "",
  followUpDate: "",
  followUpStatus: "Open",
  whoOwesNextStep: "Agency",
  noticeActionByDate: "",
  tags: [],
  starred: false,
}

export function CorrespondencePage({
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
  const entries = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "correspondence")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.correspondence as SSCorrespondenceEntry }))
        .sort((a, b) => (b.data.dateTime || "").localeCompare(a.data.dateTime || "")),
    [ssRecords]
  )

  const [showFilters, setShowFilters] = useState(false)
  const [search, setSearch] = useState("")
  const [sortOrder, setSortOrder] = useDevicePref<"newest" | "oldest">("slh_ss_corr_sort_v1", "newest")
  const [filterAgency, setFilterAgency] = useState("all")
  const [filterStatus, setFilterStatus] = useState("all")
  const [expandedIds, setExpandedIds] = useDevicePref<Record<string, boolean>>("slh_ss_corr_exp_v1", {})
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<SSCorrespondenceEntry>(EMPTY_CORR)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = entries.filter(({ data }) => {
      if (filterAgency !== "all" && data.agency !== filterAgency) return false
      if (filterStatus !== "all" && data.followUpStatus !== filterStatus) return false
      if (q) {
        const hay = `${data.subject} ${data.agency} ${data.method} ${data.summary} ${data.personName}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return [...list].sort((a, b) =>
      sortOrder === "newest"
        ? (b.data.dateTime || "").localeCompare(a.data.dateTime || "")
        : (a.data.dateTime || "").localeCompare(b.data.dateTime || "")
    )
  }, [entries, filterAgency, filterStatus, search, sortOrder])

  // Group by month YYYY-MM
  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>()
    filtered.forEach((e) => {
      const m = (e.data.dateTime || "").slice(0, 7) || "Undated"
      const arr = map.get(m) || []
      arr.push(e)
      map.set(m, arr)
    })
    return Array.from(map.entries())
  }, [filtered])

  const allOpen = filtered.length > 0 && filtered.every((e) => expandedIds[e.id])
  const toggleAll = () => {
    const n = !allOpen
    const next: Record<string, boolean> = {}
    filtered.forEach((e) => (next[e.id] = n))
    setExpandedIds(next)
  }

  const openQuickTemplate = (tpl: string) => {
    const map: Record<string, Partial<SSCorrespondenceEntry>> = {
      "Mailed a form": { agency: "SSA", method: "Letter/mail", direction: "Outgoing", subject: "Mailed official form", whoOwesNextStep: "Agency" },
      "Faxed a form": { agency: "SSA", method: "Fax", direction: "Outgoing", subject: "Faxed form to local SSA office", whoOwesNextStep: "Agency" },
      "Called SSA": { agency: "SSA", method: "Phone", direction: "Outgoing", subject: "Phone call to SSA", whoOwesNextStep: "Agency" },
      "Returned Medicare card": { agency: "Medicare/CMS", method: "Letter/mail", direction: "Outgoing", subject: "Returned Medicare card declining Part B", whoOwesNextStep: "Agency" },
      "Received a notice": { agency: "SSA", method: "Letter/mail", direction: "Incoming", subject: "Received SSA notice", whoOwesNextStep: "Me" },
    }
    setForm({ ...EMPTY_CORR, dateTime: new Date().toISOString().slice(0, 16), ...(map[tpl] || {}) })
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const dtErr = validateIsoDateField(form.dateTime, "Contact date")
    if (dtErr) {
      toast.error(dtErr)
      return
    }
    const fuErr = validateIsoDateField(form.followUpDate, "Follow-up date")
    if (fuErr) {
      toast.error(fuErr)
      return
    }
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: form.subject || `${form.agency} (${form.method})`,
      item_metadata: { ssKind: "correspondence", correspondence: form },
    }
    try {
      if (editingId) {
        const res = await updateItem(editingId, payload)
        if (res === false) throw new Error("Update did not complete.")
        toast.success("Correspondence updated")
      } else {
        const res = await addItem(payload)
        if (!res) throw new Error("Could not save correspondence to your account.")
        toast.success("Correspondence logged")
      }
      setEditingId(null)
      setModalOpen(false)
    } catch (err: any) {
      toast.error(err?.message || "Failed to save correspondence. Your form values were kept.")
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-1.5">
            <span>Correspondence Log</span>
            <SSHelpTooltip
              title="Correspondence Log"
              content="Keep a timestamped record of every call, letter, fax, or office visit with SSA, Medicare, or HR, including confirmation numbers and follow-up dates."
              example="Click '+ Called SSA' to log a phone call and set a 2-week follow-up reminder."
            />
          </h1>
          <p className="text-xs text-slate-400">Your Social Security &amp; Medicare calls, mail, faxes, and follow-ups (separate from Health).</p>
        </div>
        <div className="flex items-center gap-1.5">
          <CollapseAllToggle allExpanded={allOpen} onToggle={toggleAll} />
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
            <Filter className="h-3.5 w-3.5" /> Filters
          </button>
          <button type="button" onClick={() => { setForm(EMPTY_CORR); setModalOpen(true) }} className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
            <Plus className="h-4 w-4" /> Log Contact
          </button>
        </div>
      </div>

      {/* Search & Sort Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search calls, subject, summary..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort call log" value={sortOrder} onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="newest">Call log: Newest first</option>
          <option value="oldest">Call log: Oldest first</option>
        </select>
      </div>

      {/* Quick Templates */}
      <div className="flex flex-wrap gap-1.5">
        {["Mailed a form", "Faxed a form", "Called SSA", "Returned Medicare card", "Received a notice"].map((tpl) => (
          <button key={tpl} type="button" onClick={() => openQuickTemplate(tpl)} className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer">
            + {tpl}
          </button>
        ))}
      </div>

      {showFilters && (
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <select value={filterAgency} onChange={(e) => setFilterAgency(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="all">All agencies</option>
            {["SSA", "Medicare/CMS", "SHINE/MassHealth", "Employer HR", "Insurance company", "IRS/Tax", "Other"].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="all">All statuses</option>
            {["Open", "Waiting on them", "Done"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      )}

      {grouped.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
          No correspondence logged yet. Use a quick template above or click &quot;Log Contact&quot;.
        </div>
      ) : (
        grouped.map(([month, items]) => (
          <div key={month} className="space-y-1.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 px-1">{month}</div>
            {items.map(({ id, data }) => {
              const isOpen = Boolean(expandedIds[id])
              return (
                <div key={id} className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => setExpandedIds((p) => ({ ...p, [id]: !p[id] }))}
                    className="w-full p-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {data.starred && <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />}
                        <span className="font-bold text-white">{data.subject || data.agency}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">{data.agency} · {data.method}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${data.followUpStatus === "Done" ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-200"}`}>
                          {data.followUpStatus}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatUsDate(data.dateTime.slice(0, 10))} {data.referenceNumber && "• Ref # saved (expand to reveal)"}
                      </div>
                    </div>
                    {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                  </button>
                  {isOpen && (
                    <div className="px-3 pb-3 pt-2 border-t border-slate-800 space-y-2">
                      {data.summary && <p className="text-slate-200">{data.summary}</p>}
                      <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-3">
                        {data.personName && <span>Person: {data.personName} ({data.personRole})</span>}
                        {data.referenceNumber && (
                          <span className="inline-flex items-center gap-1">
                            Ref #: <SSSensitiveDisplay value={data.referenceNumber} kind="ref" label="Reference number" />
                          </span>
                        )}
                        {data.trackingNumber && (
                          <span className="inline-flex items-center gap-1">
                            Tracking: <SSSensitiveDisplay value={data.trackingNumber} kind="ref" label="Tracking number" />
                          </span>
                        )}
                        {data.followUpDate && <span>Follow-up: {formatUsDate(data.followUpDate)}</span>}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(id)
                            setForm({ ...EMPTY_CORR, ...data })
                            setModalOpen(true)
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(id, {
                              type: "social-security",
                              category: "Social Security",
                              title: data.subject || data.agency,
                              item_metadata: {
                                ssKind: "correspondence",
                                correspondence: { ...data, followUpStatus: data.followUpStatus === "Done" ? "Open" : "Done" },
                              },
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600/20 text-emerald-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {data.followUpStatus === "Done" ? <RotateCcw className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          {data.followUpStatus === "Done" ? "Reopen" : "Mark Done"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForm({ ...EMPTY_CORR, agency: data.agency, subject: `Follow-up: ${data.subject}`, threadId: data.threadId || id })
                            setModalOpen(true)
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-semibold cursor-pointer"
                        >
                          Log follow-up
                        </button>
                        <button type="button" onClick={() => deleteItem(id)} className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 cursor-pointer">
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ))
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3" onClick={() => setModalOpen(false)}>
          <form onSubmit={handleSave} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black text-white">Log Correspondence</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Date &amp; Time</span>
                <input type="datetime-local" min="1900-01-01T00:00" max="2100-12-31T23:59" value={form.dateTime} onChange={(e) => setForm({ ...form, dateTime: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Agency</span>
                <select value={form.agency} onChange={(e) => setForm({ ...form, agency: e.target.value as any })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  {["SSA", "Medicare/CMS", "SHINE/MassHealth", "Employer HR", "Insurance company", "IRS/Tax", "Other"].map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Method</span>
                <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as any })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  {["Phone", "Letter/mail", "Fax", "In person", "Online portal", "Email"].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Follow-up Status</span>
                <select value={form.followUpStatus} onChange={(e) => setForm({ ...form, followUpStatus: e.target.value as any })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  {["Open", "Waiting on them", "Done"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <input type="text" required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <textarea rows={2} placeholder="Summary of call / letter / outcome" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" placeholder="Person name" value={form.personName} onChange={(e) => setForm({ ...form, personName: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <SSSensitiveInput value={form.referenceNumber} onChange={(v) => setForm({ ...form, referenceNumber: v })} placeholder="Reference / Confirmation # (masked)" label="Reference number" />
              <SSSensitiveInput value={form.trackingNumber} onChange={(v) => setForm({ ...form, trackingNumber: v })} placeholder="Tracking # (masked)" label="Tracking number" />
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  Follow-up Date (optional)
                  <SSHelpTooltip
                    title="Follow-up Date"
                    content="Leave blank if no follow-up is needed, or enter a 4-digit year date (YYYY-MM-DD) to track when to check back."
                  />
                </span>
                <input type="date" min="1900-01-01" max="2100-12-31" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="min-h-[40px] px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

// ==================== C5: CONTACTS ====================
const CONTACT_CATEGORY_DEFAULTS = [
  "SSA local office",
  "SSA national line",
  "SHINE / MassOptions",
  "MassHealth",
  "Prescription Advantage",
  "Wife's employer HR",
  "Insurer",
  "Custom",
]

const HIDDEN_CONTACTS_LS_KEY = "slh_ss_hidden_default_contacts_v1"

export function ContactsPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem?: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const saved = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "contact")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.contact as SSContactRecord })),
    [ssRecords]
  )
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"name" | "organization" | "last_contacted" | "type">("slh_ss_contacts_sort_v1", "name")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({})
  const [showHiddenDefaults, setShowHiddenDefaults] = useState(false)
  const [hiddenDefaults, setHiddenDefaults] = useState<string[]>(() => {
    try {
      const raw = getActiveLocalItem(HIDDEN_CONTACTS_LS_KEY)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })

  const toggleHideDefault = (seedId: string) => {
    setHiddenDefaults((prev) => {
      const next = prev.includes(seedId) ? prev.filter((x) => x !== seedId) : [...prev, seedId]
      setActiveLocalItem(HIDDEN_CONTACTS_LS_KEY, JSON.stringify(next))
      return next
    })
  }

  const hasSavedLocalOffice = useMemo(
    () =>
      saved.some(
        (s) =>
          s.data.category === "SSA local office" ||
          (s.data.name || "").toLowerCase().includes("local ssa")
      ),
    [saved]
  )

  const combined = useMemo(() => {
    const defaultSeeds = VERIFIED_CONTACTS.map((c, i) => ({
      id: `seed-c-${i}`,
      isLocalOfficePlaceholder: c.category === "SSA local office",
      data: c,
    })).filter((seed) => {
      // Automatically replace placeholder card once user saves their own local office
      if (seed.isLocalOfficePlaceholder && hasSavedLocalOffice) return false
      if (!showHiddenDefaults && hiddenDefaults.includes(seed.id)) return false
      return true
    })

    const all = [
      ...saved.map((s) => ({ ...s, isLocalOfficePlaceholder: false })),
      ...defaultSeeds,
    ]
    const q = search.trim().toLowerCase()
    const filtered = q
      ? all.filter(({ data }) =>
          `${data.name} ${data.organization || ""} ${data.category} ${data.phone} ${data.fax} ${data.address} ${data.notes}`
            .toLowerCase()
            .includes(q)
        )
      : all
    return [...filtered].sort((a, b) => {
      if (sortBy === "name") return (a.data.name || "").localeCompare(b.data.name || "")
      if (sortBy === "organization") return (a.data.organization || a.data.name || "").localeCompare(b.data.organization || b.data.name || "")
      if (sortBy === "last_contacted") return (b.data.lastContacted || "").localeCompare(a.data.lastContacted || "")
      if (sortBy === "type") return (a.data.category || "").localeCompare(b.data.category || "")
      return 0
    })
  }, [saved, search, sortBy, hasSavedLocalOffice, hiddenDefaults, showHiddenDefaults])

  const [newC, setNewC] = useState<SSContactRecord>({
    name: "",
    organization: "",
    lastContacted: "",
    category: "Custom",
    phone: "",
    fax: "",
    address: "",
    hours: "",
    website: "",
    notes: "",
  })

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${label} copied`)
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`)
    }
  }

  const startLocalOfficePrefill = () => {
    setEditingId(null)
    setNewC({
      name: "My Local SSA Office",
      organization: "Social Security Administration",
      lastContacted: "",
      category: "SSA local office",
      phone: "",
      fax: "",
      address: "",
      hours: "",
      website: "https://www.ssa.gov/locator/",
      notes: "",
    })
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-1.5">
            <span>Contacts</span>
            <SSHelpTooltip
              title="Social Security Contacts"
              content="Keep official SSA, Medicare, and SHINE numbers alongside your own local SSA office, fax numbers, and HR contacts. Tap any phone number to dial or click Copy."
              example="Tap 'Add my local office' on the placeholder card to save your local office phone, fax, and address."
            />
          </h1>
          <p className="text-xs text-slate-400">Official defaults plus your own local SSA office, fax numbers, and HR contacts.</p>
        </div>
        {hiddenDefaults.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHiddenDefaults((v) => !v)}
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {showHiddenDefaults ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showHiddenDefaults ? "Hide hidden defaults" : `Show hidden defaults (${hiddenDefaults.length})`}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search contacts..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort contacts" value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="name">Sort: Name (A–Z)</option>
          <option value="organization">Sort: Organization</option>
          <option value="last_contacted">Sort: Last contacted</option>
          <option value="type">Sort: Type</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {combined.map(({ id, data, isLocalOfficePlaceholder }) => {
          const isSeed = id.startsWith("seed-")
          const isHidden = hiddenDefaults.includes(id)
          const dialable = extractDialablePhone(data.phone)
          const noteIsLong = (data.notes || "").length > 120
          const noteExpanded = Boolean(expandedNotes[id])

          if (isLocalOfficePlaceholder) {
            return (
              <div key={id} className="p-3.5 rounded-2xl bg-slate-900/80 border border-dashed border-blue-500/40 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-black text-white">Local SSA Office</div>
                    <div className="text-[10px] text-blue-300 font-semibold">Placeholder — save your local office details</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleHideDefault(id)}
                    title="Hide placeholder"
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  >
                    {isHidden ? "Unhide" : "Hide"}
                  </button>
                </div>
                <p className="text-[11px] text-slate-300">
                  Look up your nearest office at{" "}
                  <a href="https://www.ssa.gov/locator/" target="_blank" rel="noreferrer" className="text-blue-400 underline">
                    ssa.gov/locator
                  </a>
                  , then save its phone, fax, and address here.
                </p>
                <button
                  type="button"
                  onClick={startLocalOfficePrefill}
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add my local office
                </button>
              </div>
            )
          }

          return (
            <div key={id} className={`p-3.5 rounded-2xl bg-slate-900 border space-y-2 text-xs ${isHidden ? "border-slate-700/50 opacity-65" : "border-slate-800"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-black text-white break-words">{data.name}</span>
                    {isSeed && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-200 border border-blue-500/30 font-bold uppercase">
                        Official default
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-blue-300">
                    {data.category}{data.organization ? ` • ${data.organization}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isSeed ? (
                    <button
                      type="button"
                      onClick={() => toggleHideDefault(id)}
                      className="text-[10px] px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      {isHidden ? "Unhide" : "Hide"}
                    </button>
                  ) : (
                    <>
                      {updateItem && (
                        <button
                          type="button"
                          title="Edit contact"
                          onClick={() => {
                            setEditingId(id)
                            setNewC({ ...data })
                            formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
                          }}
                          className="p-1 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Delete contact"
                        onClick={() => {
                          if (window.confirm(`Delete contact "${data.name}"?`)) deleteItem(id)
                        }}
                        className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* All details shown directly on the card */}
              <div className="space-y-1.5">
                {data.phone && (
                  <div className="flex items-center justify-between gap-2 bg-slate-950/60 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                    {dialable ? (
                      <a href={`tel:${dialable}`} className="text-emerald-300 hover:text-emerald-200 font-bold inline-flex items-center gap-1.5 break-words">
                        <Phone className="h-3.5 w-3.5 shrink-0" /> {data.phone}
                      </a>
                    ) : (
                      <span className="text-emerald-300 font-bold inline-flex items-center gap-1.5 break-words">
                        <Phone className="h-3.5 w-3.5 shrink-0" /> {data.phone}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => copyText("Phone", data.phone)}
                      title="Copy phone"
                      className="text-slate-400 hover:text-white p-1 rounded hover:bg-white/10 cursor-pointer shrink-0"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {data.fax && (
                  <div className="flex items-center justify-between gap-2 bg-slate-950/60 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                    <span className="text-slate-200 inline-flex items-center gap-1.5 break-words">
                      <Printer className="h-3.5 w-3.5 text-slate-400 shrink-0" /> Fax: {data.fax}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("Fax", data.fax)}
                      title="Copy fax"
                      className="text-slate-400 hover:text-white p-1 rounded hover:bg-white/10 cursor-pointer shrink-0"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {data.address && (
                  <div className="flex items-start justify-between gap-2 text-slate-300">
                    <span className="inline-flex items-start gap-1.5 break-words">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" /> {data.address}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("Address", data.address)}
                      title="Copy address"
                      className="text-slate-400 hover:text-white p-1 rounded hover:bg-white/10 cursor-pointer shrink-0"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {data.hours && <div className="text-[11px] text-slate-400">Hours: {data.hours}</div>}
                {data.lastContacted && <div className="text-[11px] text-amber-200">Last contacted: {formatUsDate(data.lastContacted)}</div>}

                {data.notes && (
                  <div className="text-[11px] text-slate-300 break-words">
                    {noteIsLong && !noteExpanded ? `${data.notes.slice(0, 120)}…` : data.notes}
                    {noteIsLong && (
                      <button
                        type="button"
                        onClick={() => setExpandedNotes((prev) => ({ ...prev, [id]: !prev[id] }))}
                        className="ml-1.5 text-blue-400 hover:underline font-semibold cursor-pointer"
                      >
                        {noteExpanded ? "Collapse" : "Expand"}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
                  {data.verifiedOn && <span>Verified: {formatUsDate(data.verifiedOn)}</span>}
                  {data.website && (
                    <a href={data.website} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline inline-flex items-center gap-0.5">
                      Website <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <form
        ref={formRef}
        onSubmit={async (e) => {
          e.preventDefault()
          if (!newC.name.trim()) {
            toast.error("Please enter a contact name.")
            return
          }
          const dateErr = validateIsoDateField(newC.lastContacted, "Last contacted date")
          if (dateErr) {
            toast.error(dateErr)
            return
          }
          const payload = {
            type: "social-security",
            category: "Social Security",
            title: `Contact: ${newC.name.trim()}`,
            item_metadata: { ssKind: "contact", contact: { ...newC, name: newC.name.trim(), verifiedOn: formatIsoDate(new Date()) } },
          }
          try {
            if (editingId && updateItem) {
              const res = await updateItem(editingId, payload)
              if (res === false) throw new Error("Update did not complete.")
              setEditingId(null)
              toast.success("Contact updated")
            } else {
              const res = await addItem(payload)
              if (!res) throw new Error("Could not save contact to your account.")
              toast.success("Contact added")
            }
            setNewC({ name: "", organization: "", lastContacted: "", category: "Custom", phone: "", fax: "", address: "", hours: "", website: "", notes: "" })
          } catch (err: any) {
            toast.error(err?.message || "Failed to save contact. Your form values were kept.")
          }
        }}
        className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs"
      >
        <div className="flex items-center justify-between">
          <div className="font-bold text-white">{editingId ? "Edit Contact" : "Add New Contact"}</div>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null)
                setNewC({ name: "", organization: "", lastContacted: "", category: "Custom", phone: "", fax: "", address: "", hours: "", website: "", notes: "" })
              }}
              className="text-slate-400 hover:text-white text-[11px] cursor-pointer"
            >
              Cancel edit
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input type="text" required placeholder="Contact name (e.g. Local SSA Office)" value={newC.name} onChange={(e) => setNewC({ ...newC, name: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input type="text" placeholder="Organization" value={newC.organization || ""} onChange={(e) => setNewC({ ...newC, organization: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <SmartSelect
            fieldKey="ss_contact_category"
            value={newC.category}
            onChange={(v) => setNewC({ ...newC, category: v })}
            defaults={CONTACT_CATEGORY_DEFAULTS}
            compact
          />
          <input type="text" placeholder="Phone (e.g. 555-0100)" value={newC.phone} onChange={(e) => setNewC({ ...newC, phone: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input type="text" placeholder="Fax (e.g. 555-0199)" value={newC.fax} onChange={(e) => setNewC({ ...newC, fax: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input type="date" min="1900-01-01" max="2100-12-31" title="Last contacted" value={newC.lastContacted || ""} onChange={(e) => setNewC({ ...newC, lastContacted: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input type="text" placeholder="Address" value={newC.address} onChange={(e) => setNewC({ ...newC, address: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white sm:col-span-2" />
          <input type="url" placeholder="Website (https://...)" value={newC.website} onChange={(e) => setNewC({ ...newC, website: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input type="text" placeholder="Notes (optional)" value={newC.notes} onChange={(e) => setNewC({ ...newC, notes: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white sm:col-span-2" />
          <button type="submit" className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> {editingId ? "Update Contact" : "Add Contact"}
          </button>
        </div>
      </form>
    </div>
  )
}

// ==================== C5: WEBSITES & LINKS ====================
export function LinksPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
  onOpenVault,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem?: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  onOpenVault: () => void
}) {
  const saved = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "link")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.link as SSLinkRecord })),
    [ssRecords]
  )
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"title" | "category">("slh_ss_links_sort_v1", "category")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [newLink, setNewLink] = useState({ title: "", url: "", notes: "" })

  const combined = useMemo(() => {
    const all = [...saved, ...VERIFIED_LINKS.map((l, i) => ({ id: `seed-l-${i}`, data: l }))]
    const q = search.trim().toLowerCase()
    const filtered = q
      ? all.filter(({ data }) => `${data.title} ${data.category} ${data.notes} ${data.url}`.toLowerCase().includes(q))
      : all
    return [...filtered].sort((a, b) =>
      sortBy === "title"
        ? a.data.title.localeCompare(b.data.title)
        : a.data.category.localeCompare(b.data.category) || a.data.title.localeCompare(b.data.title)
    )
  }, [saved, search, sortBy])

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Websites &amp; Official Links</h1>
          <p className="text-xs text-slate-400">Verified official portals. Never store passwords here — use Passwords &amp; Secrets.</p>
        </div>
        <button type="button" onClick={onOpenVault} className="min-h-[38px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Key className="h-3.5 w-3.5" /> Open Passwords &amp; Secrets
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search links..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort links" value={sortBy} onChange={(e) => setSortBy(e.target.value as "title" | "category")} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="category">Sort: Category</option>
          <option value="title">Sort: Name (A–Z)</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {combined.map(({ id, data }) => (
          <div key={id} className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-2 text-xs">
            <div className="min-w-0">
              <a href={data.url} target="_blank" rel="noreferrer" className="font-bold text-blue-300 hover:underline inline-flex items-center gap-1">
                <span>{data.title}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
              <div className="text-[11px] text-slate-400">{data.notes}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {data.category} • Verified on {formatUsDate(data.verifiedOn)}
              </div>
            </div>
            {!id.startsWith("seed-") && (
              <div className="flex items-center gap-1">
                {updateItem && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(id)
                      setNewLink({ title: data.title, url: data.url, notes: data.notes || "" })
                    }}
                    className="text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                <button type="button" onClick={() => deleteItem(id)} className="text-rose-400 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!newLink.title.trim() || !newLink.url.trim()) {
            toast.error("Please enter both a title and a URL.")
            return
          }
          const payload = {
            type: "social-security",
            category: "Social Security",
            title: `Link: ${newLink.title.trim()}`,
            item_metadata: {
              ssKind: "link",
              link: {
                title: newLink.title.trim(),
                url: newLink.url.trim(),
                category: "Custom",
                notes: newLink.notes,
                verifiedOn: formatIsoDate(new Date()),
              },
            },
          }
          try {
            if (editingId && updateItem) {
              const res = await updateItem(editingId, payload)
              if (res === false) throw new Error("Update did not complete.")
              setEditingId(null)
              toast.success("Link updated")
            } else {
              const res = await addItem(payload)
              if (!res) throw new Error("Could not save link to your account.")
              toast.success("Link added")
            }
            setNewLink({ title: "", url: "", notes: "" })
          } catch (err: any) {
            toast.error(err?.message || "Failed to save link. Your form values were kept.")
          }
        }}
        className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
      >
        <input type="text" required placeholder="Title" value={newLink.title} onChange={(e) => setNewLink({ ...newLink, title: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="url" required placeholder="https://..." value={newLink.url} onChange={(e) => setNewLink({ ...newLink, url: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Notes" value={newLink.notes} onChange={(e) => setNewLink({ ...newLink, notes: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <button type="submit" className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> {editingId ? "Update Link" : "Add Link"}
        </button>
      </form>
    </div>
  )
}
