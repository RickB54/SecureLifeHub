"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  HelpCircle,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "./auth-provider"
import { HEALTH_LABELS } from "@/lib/health-labels"
import {
  BODY_AREA_DEFAULTS,
  ISSUE_STARTER_TEMPLATES,
  ISSUE_STATUS_OPTIONS,
  ISSUE_STATUS_STYLES,
  ISSUE_TYPE_DEFAULTS,
  createHealthIssue,
  createIssueEntry,
  deleteHealthIssue,
  fetchAllIssueLinks,
  fetchHealthIssues,
  formatIsoDateFriendly,
  formatIssueSince,
  getCachedAllIssueLinks,
  getCachedHealthIssues,
  getTodayIsoLocal,
  linkItemToIssue,
  subscribeHealthIssues,
  type HealthIssue,
  type HealthIssueLink,
  type IssueStarterTemplate,
} from "@/lib/health-issues-api"
import { loadSharedHealthRecords, getCachedHealthRecords } from "@/lib/health-store"
import { saveQuestion } from "./doctor-visit-hub/doctor-visit-api"
import { SmartSelect } from "./health-ui/smart-select"
import { HealthTooltip } from "./health-ui/health-tooltip"
import { HealthIssueDetail } from "./health-issue-detail"
import { MarkdownWriteupEditor } from "./health-ui/markdown-view"
import { stripMarkdown } from "@/lib/health-markdown"
import {
  CustomFieldsEditor,
  ImportWriteupModal,
  ManageListsModal,
  TemplateManagerModal,
} from "./health-issue-templates-ui"
import {
  applySummarySkeleton,
  fetchUserIssueTemplates,
  getCachedUserTemplates,
  getVisibleListValues,
  loadEditableLists,
  loadHiddenBuiltinTemplateKeys,
  saveUserIssueTemplate,
  type IssueCustomField,
  type IssueEditableLists,
  type UserIssueTemplate,
} from "@/lib/health-issue-customization"

const ISSUE_CARDS_OPEN_KEY = "slh_health_issue_cards_open_v1"

const STATUS_SORT_ORDER: Record<string, number> = {
  Undiagnosed: 0,
  "Under investigation": 1,
  "Active - treating": 2,
  Monitoring: 3,
  Diagnosed: 4,
  Resolved: 5,
}

export interface HealthIssuesProps {
  initialIssueId?: string | null
  sharedHealthRecords?: any[]
  onOpenHelp?: (targetId?: string) => void
  onNavigateHealthTab?: (tab: string) => void
  onAddMedicalHistory?: (prefill: { title: string; doctor: string; date: string; notes: string }) => Promise<string | null>
}

export default function HealthIssuesPage({
  initialIssueId,
  sharedHealthRecords: propRecords,
  onOpenHelp,
  onNavigateHealthTab,
  onAddMedicalHistory,
}: HealthIssuesProps) {
  const { user } = useAuth()
  const userId = user?.id || ""

  const [loading, setLoading] = useState(true)
  const [issues, setIssues] = useState<HealthIssue[]>(() => getCachedHealthIssues(userId) || [])
  const [allLinks, setAllLinks] = useState<HealthIssueLink[]>(() => getCachedAllIssueLinks(userId) || [])
  const [sharedRecords, setSharedRecords] = useState<any[]>(() => propRecords || getCachedHealthRecords() || [])
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(initialIssueId || null)

  // Search, status filter, sort
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [sortMode, setSortMode] = useState<"status" | "newest" | "oldest" | "az" | "severe">("status")

  // Per-card expanded/collapsed state remembered on this device (read in useEffect)
  const [cardOpenMap, setCardOpenMap] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try {
      const raw = localStorage.getItem(ISSUE_CARDS_OPEN_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setCardOpenMap(parsed)
      }
    } catch {
      // ignore
    }
  }, [])

  const isCardOpen = (id: string) => (id in cardOpenMap ? cardOpenMap[id] : true)
  const toggleCard = (id: string) => {
    const next = { ...cardOpenMap, [id]: !isCardOpen(id) }
    setCardOpenMap(next)
    try {
      localStorage.setItem(ISSUE_CARDS_OPEN_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  // Sync deep-link ?issue=<id>
  useEffect(() => {
    if (initialIssueId) {
      setSelectedIssueId(initialIssueId)
    }
  }, [initialIssueId])

  useEffect(() => {
    if (propRecords && propRecords.length > 0) {
      setSharedRecords(propRecords)
    }
  }, [propRecords])

  // Load light list once per session (zero polling)
  useEffect(() => {
    if (!userId) {
      setLoading(false)
      return
    }
    let mounted = true
    setLoading(true)
    Promise.all([
      fetchHealthIssues(userId),
      fetchAllIssueLinks(userId),
      propRecords ? Promise.resolve(propRecords) : loadSharedHealthRecords(userId),
    ])
      .then(([iss, lnk, recs]) => {
        if (!mounted) return
        setIssues(iss)
        setAllLinks(lnk)
        setSharedRecords(recs)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })

    const unsub = subscribeHealthIssues(() => {
      setIssues(getCachedHealthIssues(userId) || [])
      setAllLinks(getCachedAllIssueLinks(userId) || [])
    })
    return () => {
      mounted = false
      unsub()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  // New Issue Modal + Starter Templates
  const [showNewModal, setShowNewModal] = useState(false)
  const [savingNew, setSavingNew] = useState(false)
  const [selectedTemplateKey, setSelectedTemplateKey] = useState("blank")
  const [newTitle, setNewTitle] = useState("")
  const [newType, setNewType] = useState("Condition")
  const [newStatus, setNewStatus] = useState<string>("Undiagnosed")
  const [newStartedOn, setNewStartedOn] = useState("")
  const [newStartedApprox, setNewStartedApprox] = useState(true)
  const [newStartedText, setNewStartedText] = useState("")
  const [newBodyAreas, setNewBodyAreas] = useState<string[]>([])
  const [customBodyArea, setCustomBodyArea] = useState("")
  const [newSeverity, setNewSeverity] = useState(5)
  const [newSummary, setNewSummary] = useState("")
  const [newFullWriteup, setNewFullWriteup] = useState("")
  const [newCustomFields, setNewCustomFields] = useState<IssueCustomField[]>([])
  const [newPrivate, setNewPrivate] = useState(false)
  const [newNextStep, setNewNextStep] = useState("")
  const [newFollowUpOn, setNewFollowUpOn] = useState("")
  const [newColor, setNewColor] = useState("rose")
  const [newIcon, setNewIcon] = useState("activity")

  // Customization: user templates, editable lists, modals
  const [userTemplates, setUserTemplates] = useState<UserIssueTemplate[]>(() => getCachedUserTemplates(userId))
  const [hiddenBuiltins, setHiddenBuiltins] = useState<string[]>([])
  const [editableLists, setEditableLists] = useState<IssueEditableLists>(() => loadEditableLists(userId))
  const [showTemplateMgr, setShowTemplateMgr] = useState(false)
  const [showManageLists, setShowManageLists] = useState(false)
  const [showImportWriteup, setShowImportWriteup] = useState(false)

  useEffect(() => {
    setHiddenBuiltins(loadHiddenBuiltinTemplateKeys(userId))
    setEditableLists(loadEditableLists(userId))
    if (userId) {
      fetchUserIssueTemplates(userId).then(setUserTemplates).catch(() => {})
    }
  }, [userId])

  const applyTemplate = (tpl: IssueStarterTemplate) => {
    setSelectedTemplateKey(tpl.key)
    setNewType(tpl.issue_type)
    setNewStatus(tpl.status)
    setNewBodyAreas([...tpl.body_areas])
    setNewColor(tpl.color)
    setNewIcon(tpl.icon)
    // Intentionally leave Title empty so user enters their own title
  }

  const applyUserTemplate = (tpl: UserIssueTemplate) => {
    setSelectedTemplateKey(`user:${tpl.id}`)
    setNewType(tpl.issue_type || "Condition")
    setNewStatus(tpl.status || "Under investigation")
    setNewStartedText(tpl.started_text || "")
    setNewBodyAreas([...(tpl.body_areas || [])])
    setNewColor(tpl.color || "blue")
    setNewIcon(tpl.icon || "activity")
    if (Array.isArray(tpl.custom_fields) && tpl.custom_fields.length > 0) {
      setNewCustomFields(
        tpl.custom_fields.map((cf) => ({
          ...cf,
          id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        }))
      )
    }
    if (tpl.summary_skeleton && !newSummary.trim()) {
      setNewSummary(
        applySummarySkeleton(tpl.summary_skeleton, {
          since: newStartedText || newStartedOn || "...",
          areas: tpl.body_areas || [],
          doctor: "...",
        })
      )
    }
    // Intentionally leave Title empty
  }

  const handleSaveFormAsTemplate = async () => {
    const name = window.prompt("Template name:", newType || "My custom template")
    if (!name || !name.trim()) return
    const saved = await saveUserIssueTemplate(
      {
        name: name.trim(),
        issue_type: newType,
        status: newStatus,
        started_text: newStartedText,
        body_areas: newBodyAreas,
        default_symptoms: [],
        default_questions: [],
        default_treatments: [],
        default_tests: [],
        custom_fields: newCustomFields,
        summary_skeleton: newSummary.trim() || null,
        color: newColor,
        icon: newIcon,
        sort_order: userTemplates.length,
      },
      userId
    )
    setUserTemplates((prev) => [...prev, saved])
    toast.success(`Saved template "${saved.name}"`)
  }

  const resetNewForm = () => {
    setSelectedTemplateKey("blank")
    setNewTitle("")
    setNewType("Condition")
    setNewStatus("Undiagnosed")
    setNewStartedOn("")
    setNewStartedApprox(true)
    setNewStartedText("")
    setNewBodyAreas([])
    setCustomBodyArea("")
    setNewSeverity(5)
    setNewSummary("")
    setNewFullWriteup("")
    setNewCustomFields([])
    setNewPrivate(false)
    setNewNextStep("")
    setNewFollowUpOn("")
    setNewColor("rose")
    setNewIcon("activity")
  }

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) {
      toast.error("Please enter an issue title")
      return
    }
    setSavingNew(true)
    try {
      const created = await createHealthIssue(userId, {
        title: newTitle.trim(),
        issue_type: newType || "Condition",
        status: newStatus || "Undiagnosed",
        started_on: newStartedOn || null,
        started_approx: newStartedApprox,
        started_text: newStartedText.trim() || null,
        body_areas: newBodyAreas,
        severity: newSeverity,
        summary: newSummary.trim() || null,
        full_writeup: newFullWriteup.trim() || null,
        custom_fields: newCustomFields,
        private: newPrivate,
        next_step: newNextStep.trim() || null,
        follow_up_on: newFollowUpOn || null,
        color: newColor,
        icon: newIcon,
        sort_order: issues.length,
      })

      // Seed editable starter template lists (symptoms, planned tests, questions)
      const tpl = ISSUE_STARTER_TEMPLATES.find((t) => t.key === selectedTemplateKey)
      if (tpl && tpl.key !== "blank") {
        for (const sym of tpl.defaultSymptoms) {
          await createIssueEntry(userId, {
            issue_id: created.id,
            entry_type: "symptom",
            entry_date: created.started_on,
            date_text: created.started_text,
            data: { name: sym, severity: newSeverity, frequency: "Comes and goes", last_noticed: getTodayIsoLocal() },
          }).catch(() => {})
        }
        for (const tst of tpl.defaultTests) {
          await createIssueEntry(userId, {
            issue_id: created.id,
            entry_type: "test",
            entry_date: null,
            date_text: null,
            data: { test_type: tst, status: "Planned" },
          }).catch(() => {})
        }
        for (const qText of tpl.defaultQuestions) {
          const savedQ = await saveQuestion({ question: qText, answered: false }, userId).catch(() => null)
          if (savedQ?.id) {
            await linkItemToIssue(userId, created.id, "question", savedQ.id).catch(() => {})
          }
        }
      }

      setIssues((prev) => [created, ...prev])
      setShowNewModal(false)
      resetNewForm()
      setSelectedIssueId(created.id)
      toast.success(`Created "${created.title}"`)
    } catch (err: any) {
      toast.error(err?.message || "Could not create health issue (make sure the Health Issues SQL has been run)")
    } finally {
      setSavingNew(false)
    }
  }

  const handleDeleteIssue = async (iss: HealthIssue) => {
    if (!confirm(`Delete "${iss.title}" and its entries/links? Linked appointments, labs, and notes will NOT be deleted.`)) return
    try {
      await deleteHealthIssue(userId, iss.id)
      setIssues((prev) => prev.filter((i) => i.id !== iss.id))
      if (selectedIssueId === iss.id) setSelectedIssueId(null)
      toast.success("Issue deleted")
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete issue")
    }
  }

  const filteredSortedIssues = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = issues.filter((iss) => {
      if (statusFilter !== "all" && iss.status !== statusFilter) return false
      if (!q) return true
      return (
        iss.title.toLowerCase().includes(q) ||
        (iss.summary || "").toLowerCase().includes(q) ||
        iss.body_areas.some((a) => a.toLowerCase().includes(q)) ||
        (iss.next_step || "").toLowerCase().includes(q)
      )
    })
    return [...list].sort((a, b) => {
      if (sortMode === "status") {
        const sa = STATUS_SORT_ORDER[a.status] ?? 99
        const sb = STATUS_SORT_ORDER[b.status] ?? 99
        if (sa !== sb) return sa - sb
        return (b.updated_at || "").localeCompare(a.updated_at || "")
      }
      if (sortMode === "newest") return (b.created_at || "").localeCompare(a.created_at || "")
      if (sortMode === "oldest") return (a.created_at || "").localeCompare(b.created_at || "")
      if (sortMode === "az") return a.title.localeCompare(b.title)
      if (sortMode === "severe") return (b.severity || 0) - (a.severity || 0)
      return 0
    })
  }, [issues, search, statusFilter, sortMode])

  const selectedIssue = useMemo(
    () => (selectedIssueId ? issues.find((i) => i.id === selectedIssueId) || null : null),
    [selectedIssueId, issues]
  )

  if (!userId) {
    return (
      <div className="p-8 text-center text-sm text-gray-400">
        Sign in to manage your {HEALTH_LABELS.HEALTH_ISSUES}.
      </div>
    )
  }

  if (selectedIssue) {
    return (
      <HealthIssueDetail
        userId={userId}
        issue={selectedIssue}
        allLinks={allLinks}
        sharedHealthRecords={sharedRecords}
        onBack={() => setSelectedIssueId(null)}
        onIssueUpdated={(upd) => setIssues((prev) => prev.map((i) => (i.id === upd.id ? upd : i)))}
        onNavigateHealthTab={onNavigateHealthTab}
        onAddMedicalHistory={onAddMedicalHistory}
      />
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-white flex items-center gap-2">
            <Activity className="h-5 w-5 text-rose-400" />
            {HEALTH_LABELS.HEALTH_ISSUES}
            {onOpenHelp && (
              <HealthTooltip content={`Open ${HEALTH_LABELS.HEALTH_ISSUES} Help guide`}>
                <button
                  type="button"
                  onClick={() => onOpenHelp("health-issues")}
                  className="p-1 text-gray-400 hover:text-rose-400 cursor-pointer"
                  aria-label={`${HEALTH_LABELS.HEALTH_ISSUES} Help`}
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}
          </h2>
          <p className="text-xs text-gray-400">
            One organized case file per condition or medical issue — symptoms, diary, treatments, tests, referrals, and doctor-ready PDF.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {filteredSortedIssues.length > 0 && (() => {
            const allCardsOpen = filteredSortedIssues.every((i) => isCardOpen(i.id))
            return (
              <HealthTooltip content={allCardsOpen ? "Collapse all issue cards" : "Expand all issue cards"}>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<string, boolean> = { ...cardOpenMap }
                    for (const iss of filteredSortedIssues) next[iss.id] = !allCardsOpen
                    setCardOpenMap(next)
                    try {
                      localStorage.setItem(ISSUE_CARDS_OPEN_KEY, JSON.stringify(next))
                    } catch {
                      // ignore
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {allCardsOpen ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
                  <span>{allCardsOpen ? "Collapse all" : "Expand all"}</span>
                </button>
              </HealthTooltip>
            )
          })()}
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-md shadow-rose-600/20"
          >
            <Plus className="h-3.5 w-3.5" /> New Issue
          </button>
        </div>
      </div>

      {/* Search, Filter, Sort toolbar */}
      <div className="p-3 rounded-2xl bg-black border border-white/15 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-3.5 w-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search issues, body areas, summary..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
        >
          <option value="all" className="bg-slate-900">All statuses</option>
          {ISSUE_STATUS_OPTIONS.map((s) => (
            <option key={s} value={s} className="bg-slate-900">{s}</option>
          ))}
        </select>
        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as any)}
          className="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
        >
          <option value="status" className="bg-slate-900">Sort: Status</option>
          <option value="newest" className="bg-slate-900">Sort: Newest</option>
          <option value="oldest" className="bg-slate-900">Sort: Oldest</option>
          <option value="az" className="bg-slate-900">Sort: A–Z</option>
          <option value="severe" className="bg-slate-900">Sort: Most severe</option>
        </select>
      </div>

      {/* List of collapsible issue cards */}
      {loading ? (
        <div className="py-10 text-center text-xs text-gray-400">
          <Loader2 className="h-5 w-5 inline mr-2 animate-spin text-rose-400" /> Loading {HEALTH_LABELS.HEALTH_ISSUES.toLowerCase()}...
        </div>
      ) : filteredSortedIssues.length === 0 ? (
        <div className="p-8 rounded-2xl bg-black border border-white/15 text-center space-y-2">
          <Activity className="h-8 w-8 mx-auto text-rose-400/60" />
          <p className="text-sm font-bold text-white">No {HEALTH_LABELS.HEALTH_ISSUES.toLowerCase()} yet</p>
          <p className="text-xs text-gray-400">
            Create your first case file to track symptoms, specialist referrals, treatments tried, lab links, and generate a doctor-ready Case Summary PDF.
          </p>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="mt-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            + Create First Issue
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSortedIssues.map((iss) => {
            const open = isCardOpen(iss.id)
            const linksForThis = allLinks.filter((l) => l.issue_id === iss.id)
            const refCount = linksForThis.filter((l) => l.item_type === "referral").length
            const apptCount = linksForThis.filter((l) => l.item_type === "appointment" || l.item_type === "visit_summary").length
            return (
              <article key={iss.id} className="rounded-2xl bg-black border border-white/15 overflow-hidden">
                <div className="px-4 py-3 flex items-center justify-between gap-2 bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => toggleCard(iss.id)}
                    aria-expanded={open}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {open ? <ChevronUp className="h-4 w-4 text-gray-400 shrink-0" /> : <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-white truncate">{iss.title}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ISSUE_STATUS_STYLES[iss.status] || "bg-white/10 text-gray-200 border-white/15"}`}>
                          {iss.status}
                        </span>
                        <span className="text-[11px] font-bold text-rose-300">{iss.severity}/10</span>
                        {iss.private && <Lock className="h-3 w-3 text-amber-400" />}
                      </div>
                      <div className="text-[11px] text-gray-400 mt-0.5">
                        {formatIssueSince(iss)}
                        {iss.follow_up_on && ` • Follow-up ${formatIsoDateFriendly(iss.follow_up_on)}`}
                        {refCount > 0 && ` • ${refCount} referral${refCount === 1 ? "" : "s"}`}
                        {apptCount > 0 && ` • ${apptCount} visit${apptCount === 1 ? "" : "s"}`}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedIssueId(iss.id)}
                      className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/35 text-xs font-bold text-rose-200 cursor-pointer"
                    >
                      Open case
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteIssue(iss)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/20 text-gray-400 hover:text-red-300 cursor-pointer"
                      aria-label="Delete issue"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="px-4 py-3 border-t border-white/10 space-y-2 text-xs">
                    {iss.body_areas.length > 0 && !iss.private && (
                      <div className="flex flex-wrap gap-1">
                        {iss.body_areas.slice(0, 6).map((a) => (
                          <span key={a} className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] text-gray-300">
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                    {iss.summary && <p className="text-gray-300 line-clamp-2">{stripMarkdown(iss.summary)}</p>}
                    {iss.next_step && (
                      <p className="text-cyan-300 text-[11px]">
                        <strong>Next step:</strong> {iss.next_step}
                      </p>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* NEW ISSUE MODAL */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateIssue}
            className="w-full max-w-2xl rounded-2xl bg-slate-950 border border-white/15 p-5 space-y-4 text-xs my-auto max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">New Health Issue</h3>
              <button type="button" onClick={() => setShowNewModal(false)} className="text-gray-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Starter Templates */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Starter template (leaves Title empty)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowManageLists(true)}
                    className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-300 cursor-pointer"
                  >
                    Manage lists
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTemplateMgr(true)}
                    className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-300 cursor-pointer"
                  >
                    Manage templates
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ISSUE_STARTER_TEMPLATES.filter((t) => !hiddenBuiltins.includes(t.key)).map((tpl) => (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                      selectedTemplateKey === tpl.key
                        ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                        : "bg-white/5 border-white/10 text-gray-300 hover:border-white/25"
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
                {userTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyUserTemplate(tpl)}
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                      selectedTemplateKey === `user:${tpl.id}`
                        ? "bg-blue-500/25 border-blue-400/50 text-blue-200"
                        : "bg-blue-500/10 border-blue-400/25 text-blue-200 hover:border-blue-400/50"
                    }`}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-gray-400 block mb-1">Issue Title *</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Recurring severely itchy skin condition"
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white"
                />
              </div>

              <SmartSelect
                fieldKey="health_issue_type"
                label="Type"
                value={newType}
                onChange={setNewType}
                defaults={getVisibleListValues(editableLists, "issueTypes")}
                compact
              />
              <SmartSelect
                fieldKey="health_issue_status"
                label="Status"
                value={newStatus}
                onChange={setNewStatus}
                defaults={getVisibleListValues(editableLists, "statuses")}
                compact
              />

              <div>
                <label className="text-[11px] font-bold text-gray-400 block mb-1">Started Date (optional)</label>
                <input
                  type="date"
                  value={newStartedOn}
                  onChange={(e) => setNewStartedOn(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-400 block mb-1">Or Started Text</label>
                <input
                  value={newStartedText}
                  onChange={(e) => setNewStartedText(e.target.value)}
                  placeholder='e.g. "about 1.75 years ago"'
                  className="w-full px-3 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-gray-300 cursor-pointer">
                <input type="checkbox" checked={newStartedApprox} onChange={(e) => setNewStartedApprox(e.target.checked)} className="rounded accent-rose-500" />
                <span>Approximate start date</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-gray-300 cursor-pointer">
                <input type="checkbox" checked={newPrivate} onChange={(e) => setNewPrivate(e.target.checked)} className="rounded accent-amber-500" />
                <span>Private (hide sensitive details in Visit Mode &amp; PDF by default)</span>
              </label>
            </div>

            {/* Body areas */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 block">Body Areas</label>
              <div className="flex flex-wrap gap-1.5">
                {BODY_AREA_DEFAULTS.map((area) => {
                  const active = newBodyAreas.includes(area)
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() =>
                        setNewBodyAreas((prev) => (prev.includes(area) ? prev.filter((x) => x !== area) : [...prev, area]))
                      }
                      className={`px-2 py-0.5 rounded-full border text-[11px] cursor-pointer ${
                        active ? "bg-rose-500/20 border-rose-500/40 text-rose-200 font-bold" : "bg-white/5 border-white/10 text-gray-400"
                      }`}
                    >
                      {area}
                    </button>
                  )
                })}
                {newBodyAreas
                  .filter((a) => !BODY_AREA_DEFAULTS.includes(a))
                  .map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setNewBodyAreas((prev) => prev.filter((x) => x !== a))}
                      className="px-2 py-0.5 rounded-full border bg-rose-500/20 border-rose-500/40 text-rose-200 text-[11px] font-bold cursor-pointer"
                    >
                      {a} ×
                    </button>
                  ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  value={customBodyArea}
                  onChange={(e) => setCustomBodyArea(e.target.value)}
                  placeholder="+ Custom body area..."
                  className="flex-1 px-2.5 py-1 rounded-xl bg-black border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customBodyArea.trim() && !newBodyAreas.includes(customBodyArea.trim())) {
                      setNewBodyAreas((prev) => [...prev, customBodyArea.trim()])
                      setCustomBodyArea("")
                    }
                  }}
                  className="px-2.5 py-1 rounded-xl bg-white/10 text-white font-bold cursor-pointer"
                >
                  + Add
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <label className="text-[11px] font-bold text-gray-400 block mb-1">Severity Now ({newSeverity}/10)</label>
                <input type="range" min={0} max={10} value={newSeverity} onChange={(e) => setNewSeverity(Number(e.target.value))} className="w-full accent-rose-500" />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-400 block mb-1">Next Step</label>
                <input value={newNextStep} onChange={(e) => setNewNextStep(e.target.value)} placeholder="e.g. Dermatology referral" className="w-full px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-400 block mb-1">Follow-up Date</label>
                <input type="date" value={newFollowUpOn} onChange={(e) => setNewFollowUpOn(e.target.value)} className="w-full px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-400 block mb-1">Doctor-Ready Summary (short, 2–5 sentences)</label>
              <textarea
                rows={3}
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Brief clinical summary you can hand to any specialist..."
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-gray-400">Full write-up (unlimited markdown)</label>
                <button
                  type="button"
                  onClick={() => setShowImportWriteup(true)}
                  className="px-2 py-0.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[10px] font-bold text-sky-200 cursor-pointer"
                >
                  Import write-up
                </button>
              </div>
              <MarkdownWriteupEditor value={newFullWriteup} onChange={setNewFullWriteup} />
            </div>

            <CustomFieldsEditor
              fields={newCustomFields}
              onChange={setNewCustomFields}
              showPdfCheckboxes
            />

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 flex-wrap">
              <button
                type="button"
                onClick={handleSaveFormAsTemplate}
                className="px-3 py-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/35 text-blue-200 font-bold cursor-pointer"
              >
                Save as template
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowNewModal(false)} className="px-3.5 py-2 rounded-xl bg-white/5 text-gray-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingNew ? "Creating..." : "Create Issue"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {showTemplateMgr && (
        <TemplateManagerModal
          userId={userId}
          userTemplates={userTemplates}
          onTemplatesChange={(next) => {
            setUserTemplates(next)
            setHiddenBuiltins(loadHiddenBuiltinTemplateKeys(userId))
          }}
          onClose={() => {
            setHiddenBuiltins(loadHiddenBuiltinTemplateKeys(userId))
            setShowTemplateMgr(false)
          }}
        />
      )}
      {showManageLists && (
        <ManageListsModal
          userId={userId}
          onSaved={setEditableLists}
          onClose={() => setShowManageLists(false)}
        />
      )}
      {showImportWriteup && (
        <ImportWriteupModal
          onImport={(md) => setNewFullWriteup((prev) => (prev.trim() ? `${prev.trim()}\n\n${md}` : md))}
          onClose={() => setShowImportWriteup(false)}
        />
      )}
    </div>
  )
}
