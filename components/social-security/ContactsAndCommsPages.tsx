"use client"

import React, { useState, useMemo } from "react"
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Filter,
  Key,
  Phone,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  X,
} from "lucide-react"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import {
  formatUsDate,
  type SSContactRecord,
  type SSCorrespondenceEntry,
  type SSLinkRecord,
} from "@/lib/social-security-types"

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
  const [filterAgency, setFilterAgency] = useState("all")
  const [filterStatus, setFilterStatus] = useState("all")
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<SSCorrespondenceEntry>(EMPTY_CORR)

  const filtered = useMemo(
    () =>
      entries.filter(({ data }) => {
        if (filterAgency !== "all" && data.agency !== filterAgency) return false
        if (filterStatus !== "all" && data.followUpStatus !== filterStatus) return false
        return true
      }),
    [entries, filterAgency, filterStatus]
  )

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
    await addItem({
      type: "social-security",
      category: "Social Security",
      title: form.subject || `${form.agency} (${form.method})`,
      item_metadata: { ssKind: "correspondence", correspondence: form },
    })
    setModalOpen(false)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Correspondence Log</h1>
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
                        {formatUsDate(data.dateTime.slice(0, 10))} {data.referenceNumber && `• Ref: ${data.referenceNumber}`}
                      </div>
                    </div>
                    {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                  </button>
                  {isOpen && (
                    <div className="px-3 pb-3 pt-2 border-t border-slate-800 space-y-2">
                      {data.summary && <p className="text-slate-200">{data.summary}</p>}
                      <div className="text-[11px] text-slate-400 flex flex-wrap gap-3">
                        {data.personName && <span>Person: {data.personName} ({data.personRole})</span>}
                        {data.trackingNumber && <span>Tracking: {data.trackingNumber}</span>}
                        {data.followUpDate && <span>Follow-up: {formatUsDate(data.followUpDate)}</span>}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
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
              <input type="datetime-local" value={form.dateTime} onChange={(e) => setForm({ ...form, dateTime: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <select value={form.agency} onChange={(e) => setForm({ ...form, agency: e.target.value as any })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                {["SSA", "Medicare/CMS", "SHINE/MassHealth", "Employer HR", "Insurance company", "IRS/Tax", "Other"].map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as any })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                {["Phone", "Letter/mail", "Fax", "In person", "Online portal", "Email"].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <select value={form.followUpStatus} onChange={(e) => setForm({ ...form, followUpStatus: e.target.value as any })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                {["Open", "Waiting on them", "Done"].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <input type="text" required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <textarea rows={2} placeholder="Summary of call / letter / outcome" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" placeholder="Person name" value={form.personName} onChange={(e) => setForm({ ...form, personName: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <input type="text" placeholder="Reference / Confirmation #" value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <input type="text" placeholder="Tracking #" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              <input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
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
export function ContactsPage({
  ssRecords,
  addItem,
  deleteItem,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
}) {
  const saved = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "contact")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.contact as SSContactRecord })),
    [ssRecords]
  )
  const combined = [...saved, ...VERIFIED_CONTACTS.map((c, i) => ({ id: `seed-c-${i}`, data: c }))]

  const [newC, setNewC] = useState<SSContactRecord>({
    name: "",
    category: "Custom",
    phone: "",
    fax: "",
    address: "",
    hours: "",
    website: "",
    notes: "",
  })

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div>
        <h1 className="text-base sm:text-lg font-black text-white">Contacts</h1>
        <p className="text-xs text-slate-400">Official SSA, SHINE/MassOptions, and MassHealth numbers (verify before use) plus your local office &amp; HR.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {combined.map(({ id, data }) => (
          <div key={id} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-black text-white">{data.name}</div>
                <div className="text-[11px] text-blue-300">{data.category}</div>
              </div>
              {!id.startsWith("seed-") && (
                <button type="button" onClick={() => deleteItem(id)} className="text-rose-400 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
            {data.phone && (
              <div className="text-emerald-300 font-bold flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" /> {data.phone}
              </div>
            )}
            {data.fax && <div className="text-slate-300">Fax: {data.fax}</div>}
            {data.address && <div className="text-slate-300">{data.address}</div>}
            {data.notes && <div className="text-[11px] text-slate-400">{data.notes}</div>}
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 pt-1">
              {data.verifiedOn && <span>Verified: {formatUsDate(data.verifiedOn)} (verify before use)</span>}
              {data.website && (
                <a href={data.website} target="_blank" rel="noreferrer" className="text-blue-400 underline inline-flex items-center gap-0.5">
                  Website <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!newC.name) return
          await addItem({
            type: "social-security",
            category: "Social Security",
            title: `Contact: ${newC.name}`,
            item_metadata: { ssKind: "contact", contact: { ...newC, verifiedOn: new Date().toISOString().slice(0, 10) } },
          })
          setNewC({ name: "", category: "Custom", phone: "", fax: "", address: "", hours: "", website: "", notes: "" })
        }}
        className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"
      >
        <input type="text" required placeholder="Contact name (e.g. Local SSA Office)" value={newC.name} onChange={(e) => setNewC({ ...newC, name: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Phone" value={newC.phone} onChange={(e) => setNewC({ ...newC, phone: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Fax" value={newC.fax} onChange={(e) => setNewC({ ...newC, fax: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Address" value={newC.address} onChange={(e) => setNewC({ ...newC, address: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white sm:col-span-2" />
        <button type="submit" className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Contact
        </button>
      </form>
    </div>
  )
}

// ==================== C5: WEBSITES & LINKS ====================
export function LinksPage({
  ssRecords,
  addItem,
  deleteItem,
  onOpenVault,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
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
  const combined = [...saved, ...VERIFIED_LINKS.map((l, i) => ({ id: `seed-l-${i}`, data: l }))]
  const [newLink, setNewLink] = useState({ title: "", url: "", notes: "" })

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
              <button type="button" onClick={() => deleteItem(id)} className="text-rose-400 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!newLink.title || !newLink.url) return
          await addItem({
            type: "social-security",
            category: "Social Security",
            title: `Link: ${newLink.title}`,
            item_metadata: {
              ssKind: "link",
              link: {
                title: newLink.title,
                url: newLink.url,
                category: "Custom",
                notes: newLink.notes,
                verifiedOn: new Date().toISOString().slice(0, 10),
              },
            },
          })
          setNewLink({ title: "", url: "", notes: "" })
        }}
        className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
      >
        <input type="text" required placeholder="Title" value={newLink.title} onChange={(e) => setNewLink({ ...newLink, title: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="url" required placeholder="https://..." value={newLink.url} onChange={(e) => setNewLink({ ...newLink, url: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <input type="text" placeholder="Notes" value={newLink.notes} onChange={(e) => setNewLink({ ...newLink, notes: e.target.value })} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <button type="submit" className="h-9 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Link
        </button>
      </form>
    </div>
  )
}
