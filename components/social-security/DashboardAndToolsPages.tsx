"use client"

import React, { useState, useMemo } from "react"
import {
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  HelpCircle,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import { maskSensitiveValue } from "./SSSensitiveField"
import {
  computeAppealDeadline,
  daysUntilDate,
  formatUsDate,
  type SSNoteRecord,
  type SSPageId,
  type SSProfileData,
  type SSTaskRecord,
} from "@/lib/social-security-types"
import type { SocialSecuritySettings } from "@/lib/social-security-settings"
import { WhyCheckChangedChecker } from "./ChangeLedgerPage"

// ==================== D2: DASHBOARD ====================
export function SocialSecurityDashboard({
  ssRecords,
  profile,
  settings,
  onNavigatePage,
  onOpenHelpTopic,
}: {
  ssRecords: any[]
  profile: SSProfileData | null
  settings: SocialSecuritySettings
  onNavigatePage: (id: SSPageId) => void
  onOpenHelpTopic: (topicId: string) => void
}) {
  const [showChecker, setShowChecker] = useState(false)
  const [openCards, setOpenCards] = useDevicePref<Record<string, boolean>>(
    "slh_ss_dashboard_cards_v1",
    Object.fromEntries(settings.dashboard.sections.map((s) => [s.id, s.defaultState !== "collapsed"]))
  )

  const ledgers = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "ledger")
        .map((r) => ({ id: r.id, ...r.item_metadata.ledger }))
        .sort((a, b) => (b.effectiveDate || "").localeCompare(a.effectiveDate || "")),
    [ssRecords]
  )
  const notices = useMemo(
    () => ssRecords.filter((r) => r?.item_metadata?.ssKind === "notice").map((r) => ({ id: r.id, ...r.item_metadata.notice })),
    [ssRecords]
  )
  const forms = useMemo(
    () => ssRecords.filter((r) => r?.item_metadata?.ssKind === "form").map((r) => ({ id: r.id, ...r.item_metadata.form })),
    [ssRecords]
  )
  const comms = useMemo(
    () => ssRecords.filter((r) => r?.item_metadata?.ssKind === "correspondence").map((r) => ({ id: r.id, ...r.item_metadata.correspondence })),
    [ssRecords]
  )
  const tasks = useMemo(
    () => ssRecords.filter((r) => r?.item_metadata?.ssKind === "task").map((r) => ({ id: r.id, ...r.item_metadata.task })),
    [ssRecords]
  )
  const medicare = useMemo(
    () => ssRecords.find((r) => r?.item_metadata?.ssKind === "medicare_decision")?.item_metadata?.medicareDecision || null,
    [ssRecords]
  )

  // Collect upcoming deadlines across notices, forms, tasks, correspondence
  const deadlines = useMemo(() => {
    const list: Array<{ label: string; date: string; days: number; page: SSPageId }> = []
    notices.forEach((n) => {
      if (n.status === "Resolved") return
      const app = computeAppealDeadline(n.datePrinted, n.appealOverrideDate)
      if (app && app.daysRemaining !== null) {
        list.push({ label: `Appeal deadline: ${n.noticeType}`, date: app.deadlineIso, days: app.daysRemaining, page: "notices" })
      }
    })
    forms.forEach((f) => {
      if (f.submitByDate && !["Submitted", "Confirmed", "Closed"].includes(f.status)) {
        const d = daysUntilDate(f.submitByDate)
        if (d !== null) list.push({ label: `Submit ${f.formNumber}`, date: f.submitByDate, days: d, page: "forms" })
      }
    })
    tasks.forEach((t) => {
      if (!t.done && t.dueDate) {
        const d = daysUntilDate(t.dueDate)
        if (d !== null) list.push({ label: `Task: ${t.title}`, date: t.dueDate, days: d, page: "tasks" })
      }
    })
    return list.sort((a, b) => a.days - b.days).slice(0, 6)
  }, [notices, forms, tasks])

  const needsAttentionCount =
    ledgers.filter((l) => l.understandWhy !== "yes" || l.status === "Question for SSA").length +
    notices.filter((n) => n.status === "New" || n.status === "Action needed").length

  const openFollowUps = comms.filter((c) => c.followUpStatus !== "Done")
  const awaitingReply = comms.filter((c) => c.followUpStatus === "Waiting on them")
  const activeForms = forms.filter((f) => !["Confirmed", "Closed"].includes(f.status))

  const visibleSections = settings.dashboard.sections.filter((s) => s.visible)
  const allOpen = visibleSections.every((s) => openCards[s.id] !== false)
  const toggleAll = () => {
    const n = !allOpen
    const next: Record<string, boolean> = {}
    visibleSections.forEach((s) => (next[s.id] = n))
    setOpenCards(next)
  }

  // One-page printable SSA Call/Visit Summary (NO sensitive numbers!)
  const handlePrintSummary = () => {
    const w = window.open("", "_blank", "width=850,height=900")
    if (!w) {
      window.print()
      return
    }
    const html = `<!doctype html><html><head><title>SSA Call / Visit Summary</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px;color:#111;font-size:12px}h1{font-size:18px;margin:0 0 8px}h2{font-size:14px;border-bottom:1px solid #ccc;padding-bottom:4px;margin-top:16px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ddd;padding:5px;text-align:left}</style>
      </head><body>
      <h1>Social Security — One-Page Call / Visit Summary</h1>
      <div>Generated: ${new Date().toLocaleDateString()} • Sensitive numbers (SSN/Medicare #/bank) intentionally excluded.</div>
      <div><strong>Name:</strong> ${profile?.fullName || "—"} | <strong>Local SSA Office:</strong> ${profile?.ssaOffice || "—"} | <strong>Status:</strong> ${profile?.claimingStatus || "—"}</div>
      <h2>Medicare Decision Status</h2>
      <div>Status: ${medicare?.status || "Not recorded"} | Confirmation Ref: ${maskSensitiveValue(medicare?.ssaConfirmationRef)} | Tracking: ${maskSensitiveValue(medicare?.trackingNumber)}</div>
      <h2>Forms in Progress (${activeForms.length})</h2>
      <table><tr><th>Form</th><th>Status</th><th>Submitted</th><th>Ref/Tracking</th></tr>
      ${activeForms.map((f) => `<tr><td>${f.formNumber}</td><td>${f.status}</td><td>${f.submittedDate || "—"}</td><td>${maskSensitiveValue(f.trackingOrFaxRef)}</td></tr>`).join("") || "<tr><td colspan='4'>None</td></tr>"}
      </table>
      <h2>Recent Benefit Changes (${ledgers.slice(0, 6).length})</h2>
      <table><tr><th>Date</th><th>Type</th><th>Gross</th><th>Net</th><th>Status</th></tr>
      ${ledgers.slice(0, 6).map((l) => `<tr><td>${l.effectiveDate}</td><td>${l.changeType}</td><td>$${l.grossBefore} → $${l.grossAfter}</td><td>$${l.netBefore} → $${l.netAfter}</td><td>${l.status}</td></tr>`).join("") || "<tr><td colspan='5'>None</td></tr>"}
      </table>
      <h2>Open Correspondence / References (${openFollowUps.length})</h2>
      <table><tr><th>Date</th><th>Agency</th><th>Subject</th><th>Ref #</th></tr>
      ${openFollowUps.slice(0, 6).map((c) => `<tr><td>${(c.dateTime || "").slice(0, 10)}</td><td>${c.agency}</td><td>${c.subject}</td><td>${maskSensitiveValue(c.referenceNumber)}</td></tr>`).join("") || "<tr><td colspan='4'>None</td></tr>"}
      </table>
      <script>window.print()</script></body></html>`
    w.document.write(html)
    w.document.close()
  }

  const Card = ({ id, title, badge, children }: { id: string; title: string; badge?: string; children: React.ReactNode }) => {
    const isOpen = openCards[id] !== false
    return (
      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenCards((p) => ({ ...p, [id]: !isOpen }))}
          className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="text-xs sm:text-sm font-black text-white">{title}</span>
            {badge && <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-200 font-bold">{badge}</span>}
          </div>
          {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
        </button>
        {isOpen && <div className="px-4 pb-4 pt-1 border-t border-slate-800/80 text-xs space-y-2">{children}</div>}
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Social Security Dashboard</h1>
          <p className="text-xs text-slate-400">Deadlines, payment changes, Medicare decision, and quick actions.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <CollapseAllToggle allExpanded={allOpen} onToggle={toggleAll} />
          <button
            type="button"
            onClick={handlePrintSummary}
            className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="h-4 w-4" /> Print 1-Page SSA Summary
          </button>
        </div>
      </div>

      {/* Quick Actions Bar */}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => onNavigatePage("forms")} className="min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Form
        </button>
        <button type="button" onClick={() => onNavigatePage("correspondence")} className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
          <MessageSquare className="h-3.5 w-3.5" /> Log Contact
        </button>
        <button type="button" onClick={() => onNavigatePage("documents")} className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
          <FileText className="h-3.5 w-3.5" /> Add Document
        </button>
        <button type="button" onClick={() => onNavigatePage("notices")} className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
          <AlertTriangle className="h-3.5 w-3.5" /> Add Notice
        </button>
        <button type="button" onClick={() => setShowChecker((v) => !v)} className="min-h-[40px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
          <HelpCircle className="h-3.5 w-3.5" /> Why did my check change?
        </button>
        <button type="button" onClick={() => onNavigatePage("help-center")} className="min-h-[40px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
          <HelpCircle className="h-3.5 w-3.5" /> Help: What happened?
        </button>
      </div>

      {showChecker && <WhyCheckChangedChecker onNavigatePage={onNavigatePage} onOpenHelpTopic={onOpenHelpTopic} />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visibleSections.map((sec) => {
          if (sec.id === "deadlines") {
            return (
              <Card key={sec.id} id={sec.id} title="Next Deadlines" badge={String(deadlines.length)}>
                {deadlines.length === 0 ? (
                  <p className="text-slate-400">No upcoming deadlines.</p>
                ) : (
                  deadlines.map((d, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onNavigatePage(d.page)}
                      className="w-full p-2 rounded-xl bg-slate-950 hover:bg-slate-800 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="text-slate-200 truncate">{d.label} ({formatUsDate(d.date)})</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${d.days <= 0 ? "bg-rose-500/30 text-rose-200" : d.days <= settings.reminders.leadDays ? "bg-amber-500/30 text-amber-200" : "bg-slate-800 text-slate-300"}`}>
                        {d.days > 0 ? `${d.days}d` : `${Math.abs(d.days)}d late`}
                      </span>
                    </button>
                  ))
                )}
              </Card>
            )
          }
          if (sec.id === "needsAttention") {
            return (
              <Card key={sec.id} id={sec.id} title="Needs Attention" badge={String(needsAttentionCount)}>
                {needsAttentionCount === 0 ? (
                  <p className="text-emerald-300">Nothing flagged for attention right now.</p>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-amber-200">{needsAttentionCount} item(s) need review (unexplained changes or notices needing action).</div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => onNavigatePage("change-ledger")} className="px-2.5 py-1 rounded-lg bg-slate-800 text-blue-300 font-bold cursor-pointer">Review Ledger</button>
                      <button type="button" onClick={() => onNavigatePage("notices")} className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-300 font-bold cursor-pointer">Review Notices</button>
                    </div>
                  </div>
                )}
              </Card>
            )
          }
          if (sec.id === "latestChange") {
            const latest = ledgers[0]
            return (
              <Card key={sec.id} id={sec.id} title="Latest Benefit Change">
                {latest ? (
                  <div className="space-y-1">
                    <div className="font-bold text-white">{latest.changeType} ({formatUsDate(latest.effectiveDate)})</div>
                    <div className="text-slate-300">Net: ${Number(latest.netBefore).toFixed(2)} → <strong className="text-emerald-300">${Number(latest.netAfter).toFixed(2)}</strong></div>
                    <button type="button" onClick={() => onNavigatePage("change-ledger")} className="text-blue-400 hover:underline font-bold cursor-pointer">Open Change Ledger →</button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">No ledger entries yet.</span>
                    <button type="button" onClick={() => onNavigatePage("change-ledger")} className="text-blue-400 font-bold cursor-pointer">Add entry →</button>
                  </div>
                )}
              </Card>
            )
          }
          if (sec.id === "colaThisYear") {
            return (
              <Card key={sec.id} id={sec.id} title="COLA This Year">
                <div className="text-slate-200">Verified SSA COLA: <strong className="text-emerald-300">2027 = 3.6%</strong> (announced 10-14-2026) • 2026 = 2.8%.</div>
                <button type="button" onClick={() => onNavigatePage("cola-tracker")} className="text-blue-400 hover:underline font-bold cursor-pointer">Open COLA Tracker &amp; expected check →</button>
              </Card>
            )
          }
          if (sec.id === "medicareDecision") {
            return (
              <Card key={sec.id} id={sec.id} title="Medicare Decision">
                <div className="text-slate-200">Status: <strong>{medicare?.status ? medicare.status.replace(/_/g, " ") : "Not recorded yet"}</strong></div>
                <button type="button" onClick={() => onNavigatePage("medicare-decision")} className="text-blue-400 hover:underline font-bold cursor-pointer">Open Medicare Decision File →</button>
              </Card>
            )
          }
          if (sec.id === "formsInProgress") {
            return (
              <Card key={sec.id} id={sec.id} title="Forms in Progress" badge={String(activeForms.length)}>
                {activeForms.length === 0 ? (
                  <p className="text-slate-400">No forms in progress.</p>
                ) : (
                  activeForms.slice(0, 4).map((f) => (
                    <div key={f.id} className="flex justify-between text-slate-300">
                      <span>{f.formNumber}</span>
                      <span className="text-blue-300 font-semibold">{f.status}</span>
                    </div>
                  ))
                )}
                <button type="button" onClick={() => onNavigatePage("forms")} className="text-blue-400 hover:underline font-bold cursor-pointer">Open Forms →</button>
              </Card>
            )
          }
          if (sec.id === "awaitingReply") {
            return (
              <Card key={sec.id} id={sec.id} title="Awaiting Reply & Open Follow-Ups" badge={String(openFollowUps.length)}>
                <div className="text-slate-300">
                  <Clock className="h-3.5 w-3.5 inline mr-1 text-amber-400" />
                  Awaiting reply: <strong>{awaitingReply.length}</strong> • Total open follow-ups: <strong>{openFollowUps.length}</strong>
                </div>
                <button type="button" onClick={() => onNavigatePage("correspondence")} className="text-blue-400 hover:underline font-bold cursor-pointer">Open Correspondence Log →</button>
              </Card>
            )
          }
          return null
        })}
      </div>
    </div>
  )
}

// ==================== D3: TASKS & CHECKLISTS ====================
const TASK_PRIORITY_DEFAULTS = ["High", "Medium", "Low"]
const TASK_STATUS_DEFAULTS = ["To do", "Waiting", "Done"]
const PRIORITY_RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 }

export function TasksPage({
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
  const rawTasks = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "task")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.task as SSTaskRecord })),
    [ssRecords]
  )
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"due" | "priority" | "status">("slh_ss_tasks_sort_v1", "due")
  const [allExpanded, setAllExpanded] = useDevicePref<boolean>("slh_ss_tasks_exp_v1", true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [priority, setPriority] = useState("Medium")
  const [status, setStatus] = useState("To do")

  const tasks = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q
      ? rawTasks.filter(({ data }) => `${data.title} ${data.notes || ""} ${data.priority || ""} ${data.status || ""}`.toLowerCase().includes(q))
      : rawTasks
    return [...filtered].sort((a, b) => {
      if (sortBy === "due") {
        const da = a.data.dueDate || "9999-12-31"
        const db = b.data.dueDate || "9999-12-31"
        return da.localeCompare(db)
      }
      if (sortBy === "priority") {
        return (PRIORITY_RANK[a.data.priority || "Medium"] ?? 1) - (PRIORITY_RANK[b.data.priority || "Medium"] ?? 1)
      }
      if (sortBy === "status") {
        const sa = a.data.done ? "Done" : a.data.status || "To do"
        const sb = b.data.done ? "Done" : b.data.status || "To do"
        return sa.localeCompare(sb)
      }
      return 0
    })
  }, [rawTasks, search, sortBy])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: title.trim(),
      item_metadata: {
        ssKind: "task",
        task: {
          title: title.trim(),
          dueDate,
          done: status === "Done",
          priority,
          status,
          category: "General",
          checklist: [],
          notes: "",
        },
      },
    }
    if (editingId) {
      await updateItem(editingId, payload)
      setEditingId(null)
      toast.success("Task updated")
    } else {
      await addItem(payload)
      toast.success("Task added")
    }
    setTitle("")
    setDueDate("")
    setPriority("Medium")
    setStatus("To do")
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Tasks &amp; Checklists</h1>
          <p className="text-xs text-slate-400">In-app reminder badges only (no push notifications, email, or background jobs).</p>
        </div>
        <CollapseAllToggle allExpanded={allExpanded} onToggle={() => setAllExpanded((v) => !v)} />
      </div>
      <form onSubmit={handleSave} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
        <input type="text" required placeholder="New task or checklist item..." value={title} onChange={(e) => setTitle(e.target.value)} className="sm:col-span-2 h-9 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <SmartSelect fieldKey="ss_task_priority" value={priority} onChange={setPriority} defaults={TASK_PRIORITY_DEFAULTS} compact />
        <button type="submit" className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="h-4 w-4" /> {editingId ? "Update" : "Add Task"}
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort tasks" value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="due">Sort: Due date</option>
          <option value="priority">Sort: Priority</option>
          <option value="status">Sort: Status</option>
        </select>
      </div>
      <div className="space-y-2">
        {tasks.map(({ id, data }) => {
          const days = daysUntilDate(data.dueDate)
          const effStatus = data.done ? "Done" : data.status || "To do"
          return (
            <div key={id} className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                <input
                  type="checkbox"
                  checked={data.done}
                  onChange={(e) =>
                    updateItem(id, {
                      type: "social-security",
                      category: "Social Security",
                      title: data.title,
                      item_metadata: {
                        ssKind: "task",
                        task: { ...data, done: e.target.checked, status: e.target.checked ? "Done" : "To do" },
                      },
                    })
                  }
                  className="h-4 w-4 accent-emerald-500"
                />
                <span className={data.done ? "line-through text-slate-500" : "font-bold text-white"}>{data.title}</span>
                {allExpanded && (
                  <>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${data.priority === "High" ? "bg-rose-500/20 text-rose-200" : data.priority === "Low" ? "bg-slate-800 text-slate-400" : "bg-amber-500/20 text-amber-200"}`}>
                      {data.priority || "Medium"}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">{effStatus}</span>
                    {data.dueDate && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${!data.done && days !== null && days < 0 ? "bg-rose-500/25 text-rose-200" : "bg-slate-800 text-slate-300"}`}>
                        {formatUsDate(data.dueDate)}
                      </span>
                    )}
                  </>
                )}
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(id)
                    setTitle(data.title)
                    setDueDate(data.dueDate || "")
                    setPriority(data.priority || "Medium")
                    setStatus(effStatus)
                  }}
                  className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => deleteItem(id)} className="p-1.5 text-rose-400 cursor-pointer">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ==================== D3: NOTES ====================
export function NotesPage({
  ssRecords,
  addItem,
  updateItem,
  deleteItem,
  onDirtyChange,
}: {
  ssRecords: any[]
  addItem: (item: any) => Promise<any>
  updateItem?: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  onDirtyChange?: (dirty: boolean, saveFn?: () => Promise<void>, discardFn?: () => void) => void
}) {
  const rawNotes = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "note")
        .map((r) => ({ id: r.id as string, data: r.item_metadata.note as SSNoteRecord })),
    [ssRecords]
  )
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"newest" | "az">("slh_ss_notes_sort_v1", "newest")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")

  const notes = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q
      ? rawNotes.filter(({ data }) => `${data.title} ${data.body}`.toLowerCase().includes(q))
      : rawNotes
    return [...filtered].sort((a, b) =>
      sortBy === "az"
        ? (a.data.title || "").localeCompare(b.data.title || "")
        : (b.data.updatedAt || "").localeCompare(a.data.updatedAt || "")
    )
  }, [rawNotes, search, sortBy])

  const handleSave = async () => {
    if (!title.trim() && !body.trim()) return
    const payload = {
      type: "social-security",
      category: "Social Security",
      title: title.trim() || "Untitled Note",
      item_metadata: { ssKind: "note", note: { title: title.trim() || "Untitled Note", body, category: "General", updatedAt: new Date().toISOString() } },
    }
    if (editingId && updateItem) {
      await updateItem(editingId, payload)
      setEditingId(null)
      toast.success("Note updated")
    } else {
      await addItem(payload)
      toast.success("Note saved")
    }
    setTitle("")
    setBody("")
  }

  React.useEffect(() => {
    const dirty = Boolean(title.trim() || body.trim())
    onDirtyChange?.(dirty, handleSave, () => {
      setTitle("")
      setBody("")
      setEditingId(null)
    })
    return () => onDirtyChange?.(false)
  }, [title, body])

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div>
        <h1 className="text-base sm:text-lg font-black text-white">Notes</h1>
        <p className="text-xs text-slate-400">Free-form Social Security planning and call notes.</p>
      </div>
      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
        Never store passwords, security answers, bank account/routing numbers, or full SSN/Medicare numbers in notes.
      </div>
      <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs">
        <input type="text" placeholder="Note title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <textarea rows={4} placeholder="Write your note..." value={body} onChange={(e) => setBody(e.target.value)} className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleSave} className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <CheckSquare className="h-4 w-4" /> {editingId ? "Update Note" : "Save Note"}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setTitle(""); setBody("") }} className="min-h-[40px] px-3 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer">
              Cancel
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort notes" value={sortBy} onChange={(e) => setSortBy(e.target.value as "newest" | "az")} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="newest">Sort: Newest</option>
          <option value="az">Sort: A–Z</option>
        </select>
      </div>
      <div className="space-y-2">
        {notes.map(({ id, data }) => (
          <div key={id} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white">{data.title}</span>
              <div className="flex items-center gap-1">
                {updateItem && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(id)
                      setTitle(data.title)
                      setBody(data.body)
                    }}
                    className="p-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                <button type="button" onClick={() => deleteItem(id)} className="p-1 text-rose-400 cursor-pointer"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
            <p className="text-slate-300 whitespace-pre-wrap">{data.body}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
