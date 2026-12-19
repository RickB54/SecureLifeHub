"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Copy,
  HelpCircle,
  Mail,
  RefreshCw,
  Send,
  Settings,
  Trash2,
  Users,
  X,
} from "lucide-react"
import {
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"
import { toast } from "sonner"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { AdminHelpPanel } from "@/components/dashboard/AdminHelpPanel"
import {
  EGRESS_WARNING_NOTE,
  PANEL_OPEN_LS_KEY,
  SUMMARY_THROTTLE_MS,
  buildFriendlyWarningTemplates,
  cleanupAdminTestData,
  computeEgressWarning,
  computeUserStatus,
  computeUserWarnings,
  dedupeAppsByOpens,
  fetchAdminPanelSettings,
  fetchAdminRecentActivity,
  fetchAdminSentNotesOnce,
  fetchAdminTestDataCounts,
  fetchAdminUserDetail,
  findRecentWarningOfKind,
  formatKb,
  formatReceiptText,
  getDefaultAdminDisplayPrefs,
  getUserEffectiveLimits,
  isAdminPanelEmail,
  isTestUserRow,
  loadAdminDisplayPrefs,
  loadCachedAdminSummary,
  loadPanelEgressStats,
  pruneOldActivity,
  runAdminUserSummaryCheck,
  saveAdminDisplayPrefs,
  saveCachedAdminSummary,
  sendAdminUserNote,
  setAdminUserFlag,
  summarizeTestAccountsByApp,
  updateAdminPanelSettings,
  type AdminDisplayPrefs,
  type AdminNoteKind,
  type AdminPanelSettingsRow,
  type AdminRecentActivityRow,
  type AdminSentNoteRow,
  type AdminUserDetailData,
  type AdminUserSummaryRow,
  type CachedSummary,
  type PanelEgressStats,
} from "@/lib/admin-activity-tracker"

const CHART_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#a855f7", "#ec4899", "#06b6d4"]

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleDateString()
  } catch {
    return "—"
  }
}

export function AdminUsersPanel({ userEmail }: { userEmail?: string | null }) {
  const isAdmin = isAdminPanelEmail(userEmail)

  const [open, setOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [loadingSummary, setLoadingSummary] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cached, setCached] = useState<CachedSummary | null>(null)
  const [settingsRow, setSettingsRow] = useState<AdminPanelSettingsRow | null>(null)
  const [prefs, setPrefs] = useState<AdminDisplayPrefs>(() => getDefaultAdminDisplayPrefs())
  const [egressStats, setEgressStats] = useState<PanelEgressStats>(() => loadPanelEgressStats())
  const [lastCheckLocalMs, setLastCheckLocalMs] = useState(0)
  const [liveCheckedSession, setLiveCheckedSession] = useState(false)

  // Expanded per-user detail state (cached per session)
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null)
  const [detailsByUser, setDetailsByUser] = useState<Record<string, AdminUserDetailData>>({})
  const [loadingUserId, setLoadingUserId] = useState<string | null>(null)

  // Recent-activity feed (on tap, LIMIT 25)
  const [feedOpen, setFeedOpen] = useState(false)
  const [feedLoading, setFeedLoading] = useState(false)
  const [feedRows, setFeedRows] = useState<AdminRecentActivityRow[]>([])
  const [feedUserFilter, setFeedUserFilter] = useState("")
  const [feedDayFilter, setFeedDayFilter] = useState("")

  // Send note / warning modal
  const [noteTarget, setNoteTarget] = useState<AdminUserSummaryRow | null>(null)
  const [noteMessage, setNoteMessage] = useState("")
  const [noteSeverity, setNoteSeverity] = useState<"info" | "warning" | "important">("warning")
  const [noteKind, setNoteKind] = useState<AdminNoteKind>("warning")
  const [noteTriggerReason, setNoteTriggerReason] = useState<string>("")
  const [noteNotifyAdmin, setNoteNotifyAdmin] = useState(false)
  const [sendingNote, setSendingNote] = useState(false)
  const [lastReceipt, setLastReceipt] = useState<{ email: string; sentAt: string; kind: string; message: string } | null>(null)

  // Sent notes list (collapsed, loaded on tap, LIMIT 25)
  const [sentNotesOpen, setSentNotesOpen] = useState(false)
  const [sentNotesLoading, setSentNotesLoading] = useState(false)
  const [sentNotes, setSentNotes] = useState<AdminSentNoteRow[]>([])
  const [expandedTestApp, setExpandedTestApp] = useState<string | null>(null)

  // Load ONLY local cache on mount — ZERO Supabase queries on dashboard open!
  useEffect(() => {
    if (!isAdmin) return
    setCached(loadCachedAdminSummary())
    setPrefs(loadAdminDisplayPrefs())
    setEgressStats(loadPanelEgressStats())
    try {
      setOpen(localStorage.getItem(PANEL_OPEN_LS_KEY) === "1")
    } catch {}
  }, [isAdmin])

  const rows = cached?.rows || []
  const realUsers = useMemo(() => rows.filter((u) => !isTestUserRow(u)), [rows])
  const testUsers = useMemo(() => rows.filter((u) => isTestUserRow(u)), [rows])
  const countedUsers = prefs.includeTestInTotals ? rows : realUsers
  const testAppSummary = useMemo(() => summarizeTestAccountsByApp(testUsers), [testUsers])

  const monitoringOff = settingsRow?.monitoring_enabled === false
  const dailyCap = settingsRow?.daily_check_cap ?? 2
  const checksToday = settingsRow?.checks_today ?? 0
  const capReached = checksToday >= dailyCap

  const egressWarningUsers = useMemo(() => {
    return countedUsers
      .map((u) => ({ user: u, warn: computeEgressWarning(u, prefs) }))
      .filter((x) => x.warn.level !== "none")
  }, [countedUsers, prefs])

  const attentionCount = useMemo(() => {
    return countedUsers.filter(
      (u) => computeUserWarnings(u, prefs, detailsByUser[u.user_id]).length > 0 || u.unread_replies > 0
    ).length
  }, [countedUsers, prefs, detailsByUser])

  const newestSignIn = useMemo(() => {
    const valid = countedUsers.map((r) => r.last_sign_in_at).filter(Boolean) as string[]
    if (valid.length === 0) return "—"
    valid.sort((a, b) => Date.parse(b) - Date.parse(a))
    return formatShortDate(valid[0])
  }, [countedUsers])

  const combinedEgress30dKb = useMemo(
    () => countedUsers.reduce((sum, r) => sum + (r.est_egress_30d_kb || 0), 0),
    [countedUsers]
  )
  const planEgressKb = (settingsRow?.plan_egress_gb ?? 5) * 1024 * 1024

  // Non-admins see NOTHING: no panel, no empty box, no queries
  if (!isAdmin) return null

  const refreshStats = () => setEgressStats(loadPanelEgressStats())

  const handleToggleOpen = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(PANEL_OPEN_LS_KEY, next ? "1" : "0")
    } catch {}
    // In LIVE mode only, load summary once on first expand per session
    if (next && !liveCheckedSession && settingsRow?.mode === "live" && settingsRow.monitoring_enabled) {
      setLiveCheckedSession(true)
      void handleCheckNow()
    }
  }

  const handleCheckNow = async () => {
    setError(null)
    if (monitoringOff) {
      setError("Monitoring is OFF. No data is being collected or read.")
      return
    }
    const now = Date.now()
    if (lastCheckLocalMs > 0 && now - lastCheckLocalMs < SUMMARY_THROTTLE_MS) {
      setError("Please wait 60 seconds between checks.")
      return
    }
    setLoadingSummary(true)
    try {
      const s = await fetchAdminPanelSettings()
      if (s) setSettingsRow(s)
      if (s && !s.monitoring_enabled) {
        setError("Monitoring is OFF. No data is being collected or read.")
        refreshStats()
        return
      }
      if (s && s.checks_today >= s.daily_check_cap) {
        setError("Daily check limit reached. Raise it in Settings.")
        refreshStats()
        return
      }
      const res = await runAdminUserSummaryCheck(false)
      if (res.error) {
        setError(res.error)
      } else {
        setCached({ asOf: new Date().toISOString(), rows: res.rows })
        setLastCheckLocalMs(Date.now())
        if (s) {
          setSettingsRow({ ...s, checks_today: s.checks_today + 1, last_check_at: new Date().toISOString() })
        }
        toast.success(`Checked ${res.rows.length} user(s)`)
      }
    } finally {
      setLoadingSummary(false)
      refreshStats()
    }
  }

  const handleToggleUser = async (u: AdminUserSummaryRow) => {
    if (expandedUserId === u.user_id) {
      setExpandedUserId(null)
      return
    }
    setExpandedUserId(u.user_id)
    if (monitoringOff || detailsByUser[u.user_id]) return
    setLoadingUserId(u.user_id)
    const res = await fetchAdminUserDetail(u.user_id)
    setLoadingUserId(null)
    refreshStats()
    if (res.data) {
      setDetailsByUser((prev) => ({ ...prev, [u.user_id]: res.data! }))
    } else if (res.error) {
      toast.error(res.error)
    }
  }

  const handleLoadFeed = async () => {
    if (monitoringOff) return
    setFeedOpen(true)
    setFeedLoading(true)
    const res = await fetchAdminRecentActivity({
      userId: feedUserFilter || null,
      day: feedDayFilter || null,
    })
    setFeedLoading(false)
    refreshStats()
    if (res.error) toast.error(res.error)
    else setFeedRows(res.rows)
  }

  const handleOpenSettings = async () => {
    const next = !settingsOpen
    setSettingsOpen(next)
    if (next && !settingsRow) {
      const s = await fetchAdminPanelSettings()
      if (s) setSettingsRow(s)
      refreshStats()
    }
  }

  const handleSettingChange = async (patch: Partial<AdminPanelSettingsRow>) => {
    if (!settingsRow) return
    const next = { ...settingsRow, ...patch }
    setSettingsRow(next)
    const ok = await updateAdminPanelSettings(patch)
    if (ok) toast.success("Setting saved")
    else toast.error("Failed to save setting")
  }

  const handleDisplayPrefChange = (next: AdminDisplayPrefs) => {
    setPrefs(next)
    saveAdminDisplayPrefs(next)
  }

  const handleToggleTestFlag = async (u: AdminUserSummaryRow) => {
    const nextIsTest = !isTestUserRow(u)
    const ok = await setAdminUserFlag(u.user_id, nextIsTest, u.label ?? null)
    if (!ok) {
      toast.error("Could not update test flag")
      return
    }
    const nextRows = rows.map((r) => (r.user_id === u.user_id ? { ...r, is_test: nextIsTest } : r))
    const nextCached = { asOf: cached?.asOf || new Date().toISOString(), rows: nextRows }
    setCached(nextCached)
    saveCachedAdminSummary(nextCached)
    toast.success(nextIsTest ? `Marked ${u.email} as test` : `Marked ${u.email} as real`)
  }

  const handleEditLabel = async (u: AdminUserSummaryRow) => {
    const next = window.prompt(`Label for ${u.email}:`, u.label || "")
    if (next === null) return
    const ok = await setAdminUserFlag(u.user_id, isTestUserRow(u), next.trim() || null)
    if (!ok) {
      toast.error("Could not save label")
      return
    }
    const nextRows = rows.map((r) => (r.user_id === u.user_id ? { ...r, label: next.trim() || null } : r))
    const nextCached = { asOf: cached?.asOf || new Date().toISOString(), rows: nextRows }
    setCached(nextCached)
    saveCachedAdminSummary(nextCached)
    toast.success("Label saved")
  }

  const handleOpenEgressNote = (u: AdminUserSummaryRow, level: "warn" | "amber" | "red", reason?: string) => {
    const templates = buildFriendlyWarningTemplates(u.email)
    const egressTpl = templates[0]
    setNoteTarget(u)
    setNoteMessage(egressTpl.text || EGRESS_WARNING_NOTE)
    setNoteSeverity("warning")
    setNoteKind("warning")
    setNoteTriggerReason(reason || `egress ${level}`)
    setNoteNotifyAdmin(false)
  }

  const handleOpenWarningComposer = (u: AdminUserSummaryRow, templateId: "egress" | "storage" | "welcome" = "egress", reason?: string) => {
    const templates = buildFriendlyWarningTemplates(u.email)
    const tpl = templates.find((t) => t.id === templateId) || templates[0]
    setNoteTarget(u)
    setNoteMessage(tpl.text)
    setNoteSeverity(tpl.severity)
    setNoteKind(tpl.kind)
    setNoteTriggerReason(reason || tpl.label)
    setNoteNotifyAdmin(false)
  }

  const handleToggleSentNotes = async () => {
    const next = !sentNotesOpen
    setSentNotesOpen(next)
    if (next && sentNotes.length === 0) {
      setSentNotesLoading(true)
      const list = await fetchAdminSentNotesOnce()
      setSentNotes(list)
      setSentNotesLoading(false)
      refreshStats()
    }
  }

  const handleCleanupTestData = async () => {
    const counts = await fetchAdminTestDataCounts()
    refreshStats()
    if (!counts) {
      toast.error("Could not load test data counts")
      return
    }
    const msg =
      `Delete usage data for ${counts.test_users} test account(s)?\n` +
      `- Daily activity rows: ${counts.daily_rows}\n` +
      `- Session rows: ${counts.session_rows}\n` +
      `- Note rows: ${counts.note_rows}\n` +
      `- Size cache rows: ${counts.size_cache_rows}\n\n` +
      `Auth users and app content will NOT be deleted.`
    if (!window.confirm(msg)) return
    const res = await cleanupAdminTestData()
    refreshStats()
    if (res) {
      toast.success(`Cleaned ${res.deleted_daily} daily, ${res.deleted_sessions} sessions, ${res.deleted_notes} notes`)
    } else {
      toast.error("Cleanup failed")
    }
  }

  const handlePrune = async () => {
    if (!window.confirm("Delete activity and session rows older than 90 days?")) return
    const res = await pruneOldActivity()
    refreshStats()
    if (res) {
      toast.success(`Pruned ${res.deletedDaily} daily rows and ${res.deletedSessions} sessions`)
    } else {
      toast.error("Prune failed")
    }
  }

  const handleSendNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!noteTarget || !noteMessage.trim()) return

    // 7-day repeat guard for warnings of the same kind
    if (noteKind === "warning" && sentNotes.length > 0) {
      const recent = findRecentWarningOfKind(sentNotes, noteTarget.user_id, noteKind)
      if (recent) {
        const sentDate = formatShortDate(recent.created_at)
        if (!window.confirm(`You sent a warning on ${sentDate}. Send again?`)) return
      }
    } else if (noteKind === "warning" && noteTarget.last_warning_at) {
      const ageDays = (Date.now() - Date.parse(noteTarget.last_warning_at)) / 86400000
      if (Number.isFinite(ageDays) && ageDays <= 7) {
        if (!window.confirm(`You sent a warning on ${formatShortDate(noteTarget.last_warning_at)}. Send again?`)) return
      }
    }

    if (!window.confirm(`Send this to ${noteTarget.email}?`)) return

    setSendingNote(true)
    const cleanMsg = noteMessage.trim().slice(0, 500)
    const ok = await sendAdminUserNote(noteTarget.user_id, cleanMsg, noteSeverity, {
      kind: noteKind,
      triggerReason: noteTriggerReason || null,
      notifyAdminOnRead: noteNotifyAdmin,
    })
    setSendingNote(false)
    if (ok) {
      const nowIso = new Date().toISOString()
      const timeStr = new Date(nowIso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      setLastReceipt({ email: noteTarget.email, sentAt: nowIso, kind: noteKind, message: cleanMsg })
      const nextRows = rows.map((r) =>
        r.user_id === noteTarget.user_id && noteKind === "warning"
          ? { ...r, last_warning_at: nowIso, last_warning_read_at: null }
          : r
      )
      const nextCached = { asOf: cached?.asOf || nowIso, rows: nextRows }
      setCached(nextCached)
      saveCachedAdminSummary(nextCached)
      setSentNotes((prev) => [
        {
          id: `local-${Date.now()}`,
          to_user_id: noteTarget.user_id,
          to_email: noteTarget.email,
          message: cleanMsg,
          severity: noteSeverity,
          kind: noteKind,
          trigger_reason: noteTriggerReason || null,
          created_at: nowIso,
          delivered_at: nowIso,
          read_at: null,
          dismissed_at: null,
          notify_admin_on_read: noteNotifyAdmin,
        },
        ...prev,
      ])
      toast.success(`Warning sent to ${noteTarget.email} at ${timeStr}.`)
      setNoteTarget(null)
      setNoteMessage("")
      setNoteSeverity("warning")
      setNoteKind("warning")
      setNoteTriggerReason("")
      setNoteNotifyAdmin(false)
    } else {
      toast.error("Failed to send note")
    }
  }

  return (
    <section
      data-testid="admin-users-panel"
      className="rounded-2xl bg-slate-900/85 border border-emerald-500/25 overflow-hidden min-w-0"
    >
      {/* Collapsed Header */}
      <div className="px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
        <HealthTooltip content="Expand or collapse the admin-only Users & Usage panel. Expanding makes zero queries in ON-DEMAND mode.">
          <button
            type="button"
            onClick={handleToggleOpen}
            aria-expanded={open}
            aria-label={open ? "Collapse Users panel" : "Expand Users panel"}
            className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-300 hover:text-emerald-200 cursor-pointer min-w-0"
          >
            {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Users ({countedUsers.length})</span>
            {egressWarningUsers.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold shrink-0">
                {egressWarningUsers.length} egress warning{egressWarningUsers.length === 1 ? "" : "s"}
              </span>
            )}
            {attentionCount > 0 && (
              <span
                aria-label={`${attentionCount} user(s) need attention`}
                className="h-2 w-2 rounded-full bg-amber-400 shrink-0"
              />
            )}
          </button>
        </HealthTooltip>

        <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
          <span className="hidden sm:inline">Newest: {newestSignIn}</span>
          <span>as of {cached?.asOf ? formatShortDate(cached.asOf) : "never"}</span>
          <HealthTooltip content="Open Admin Panel help.">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Admin panel help"
              className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </HealthTooltip>
          <HealthTooltip content="Admin panel settings & limits.">
            <button
              type="button"
              onClick={() => void handleOpenSettings()}
              aria-label="Admin panel settings"
              className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Expanded Body */}
      {open && (
        <div className="p-3 pt-2 border-t border-white/10 space-y-3 text-xs text-white min-w-0">
          {monitoringOff ? (
            <div className="rounded-xl bg-amber-950/50 border border-amber-500/30 p-3 text-amber-200 text-xs">
              Monitoring is OFF. No data is being collected or read.
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <HealthTooltip content={capReached ? "Daily check limit reached. Raise it in Settings." : "Run one admin_user_summary() check (max 50 users, throttled 60s)."}>
                  <button
                    type="button"
                    disabled={loadingSummary || capReached}
                    onClick={() => void handleCheckNow()}
                    aria-label="Check user activity now"
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-black text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingSummary ? "animate-spin" : ""}`} />
                    {loadingSummary ? "Checking..." : "Check now"}
                  </button>
                </HealthTooltip>
                <span className="text-[11px] text-slate-400">
                  Checks today: <strong className="text-slate-200">{checksToday} / {dailyCap}</strong>
                </span>
                {capReached && (
                  <span className="text-[10px] text-amber-300">Daily check limit reached. Raise it in Settings.</span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <HealthTooltip content="View sent warnings and notes (LIMIT 25, loaded on tap).">
                  <button
                    type="button"
                    onClick={() => void handleToggleSentNotes()}
                    aria-expanded={sentNotesOpen}
                    aria-label="Toggle sent notes list"
                    className="h-7 px-2.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Mail className="h-3 w-3" /> Sent notes
                  </button>
                </HealthTooltip>
                <HealthTooltip content="Load last 25 daily activity rows on demand.">
                  <button
                    type="button"
                    onClick={() => void handleLoadFeed()}
                    aria-label="Open recent activity feed"
                    className="h-7 px-2.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Activity className="h-3 w-3" /> Recent activity
                  </button>
                </HealthTooltip>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-[11px] text-rose-200">
              {error}
            </div>
          )}

          {/* Top Egress Warnings Banner */}
          {egressWarningUsers.length > 0 && (
            <div className="rounded-xl bg-amber-950/45 border border-amber-500/35 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-black text-amber-200">
                <span>{egressWarningUsers.length} Egress warning{egressWarningUsers.length === 1 ? "" : "s"}</span>
                <span className="text-[10px] font-normal text-amber-300/80">as of {cached?.asOf ? formatShortDate(cached.asOf) : "never"}</span>
              </div>
              {egressWarningUsers.map(({ user: u, warn }) => (
                <div key={u.user_id} className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                  <span className={warn.level === "red" ? "text-rose-200 font-bold" : "text-amber-100"}>
                    {u.email}: {warn.messages.join(" · ")}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenEgressNote(u, warn.level === "red" ? "red" : "amber", `egress ${Math.round(warn.pct)}% of limit`)}
                    aria-label={`Send warning to ${u.email}`}
                    className="h-6 px-2 rounded bg-amber-600/80 hover:bg-amber-500 text-[10px] font-bold text-white cursor-pointer"
                  >
                    Send warning
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Last receipt quick copy */}
          {lastReceipt && (
            <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/30 px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[10px] text-emerald-200">
              <span>
                Sent to <strong>{lastReceipt.email}</strong> at {new Date(lastReceipt.sentAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </span>
              <HealthTooltip content="Copy a short text receipt to paste elsewhere.">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(formatReceiptText(lastReceipt))
                    toast.success("Receipt copied")
                  }}
                  aria-label="Copy last sent receipt"
                  className="h-6 px-2 rounded bg-emerald-700/70 hover:bg-emerald-600 font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="h-3 w-3" /> Copy receipt
                </button>
              </HealthTooltip>
            </div>
          )}

          {/* Panel self-measured egress */}
          <div className="text-[10px] text-slate-400">
            Admin panel egress: about <strong className="text-slate-200">{formatKb(egressStats.sessionBytes / 1024)}</strong> this session /{" "}
            <strong className="text-slate-200">{formatKb(egressStats.dayBytes / 1024)}</strong> today /{" "}
            <strong className="text-slate-200">{formatKb(egressStats.monthBytes / 1024)}</strong> this month
          </div>

          {/* Collapsible Settings Drawer inside panel */}
          {settingsOpen && (
            <div className="rounded-xl bg-slate-950 border border-slate-700 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-emerald-300">Admin Panel Settings</h4>
                <button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close panel settings" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {settingsRow ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
                  <HealthTooltip content="Turn OFF to stop all tracking writes, note checks, and panel reads.">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <span>Monitoring enabled</span>
                      <input
                        type="checkbox"
                        aria-label="Monitoring master switch"
                        checked={settingsRow.monitoring_enabled}
                        onChange={(e) => void handleSettingChange({ monitoring_enabled: e.target.checked })}
                        className="accent-emerald-500"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="ON-DEMAND makes zero automatic reads. LIVE reads once on first expand per session.">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Mode</span>
                      <select
                        aria-label="Monitoring mode"
                        value={settingsRow.mode}
                        onChange={(e) => void handleSettingChange({ mode: e.target.value as "on_demand" | "live" })}
                        className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                      >
                        <option value="on_demand">ON-DEMAND</option>
                        <option value="live">LIVE</option>
                      </select>
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Maximum Check now calls allowed per day (1-10).">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Daily check cap</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        aria-label="Daily check cap"
                        value={settingsRow.daily_check_cap}
                        onChange={(e) => void handleSettingChange({ daily_check_cap: Math.min(10, Math.max(1, Number(e.target.value || 2))) })}
                        className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Stop or resume collecting app opens and response sizes from users.">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <span>Collect usage</span>
                      <input
                        type="checkbox"
                        aria-label="Collect usage from users"
                        checked={settingsRow.collect_usage}
                        onChange={(e) => void handleSettingChange({ collect_usage: e.target.checked })}
                        className="accent-emerald-500"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Enable or pause user note checks.">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <span>Notes enabled</span>
                      <input
                        type="checkbox"
                        aria-label="Enable user notes"
                        checked={settingsRow.notes_enabled}
                        onChange={(e) => void handleSettingChange({ notes_enabled: e.target.checked })}
                        className="accent-emerald-500"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Soft warning limit for stored user data (MB).">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Data limit (MB)</span>
                      <input
                        type="number"
                        min={5}
                        max={500}
                        aria-label="Global data soft limit MB"
                        value={prefs.softLimitDataMb}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, softLimitDataMb: Math.max(5, Number(e.target.value || 50)) })}
                        className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Soft warning limit for 30-day estimated egress (MB).">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Egress 30d (MB)</span>
                      <input
                        type="number"
                        min={10}
                        max={50000}
                        aria-label="Global egress soft limit MB"
                        value={prefs.softLimitEgressMb}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, softLimitEgressMb: Math.max(10, Number(e.target.value || 500)) })}
                        className="w-20 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Days without sign-in before flagging user as Inactive.">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Inactive (days)</span>
                      <input
                        type="number"
                        min={7}
                        max={365}
                        aria-label="Inactive days threshold"
                        value={prefs.inactiveDays}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, inactiveDays: Math.max(7, Number(e.target.value || 30)) })}
                        className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Percentage of soft limit that triggers a warning.">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Warn at (%)</span>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        aria-label="Warning percentage threshold"
                        value={prefs.warnPct}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, warnPct: Math.min(100, Math.max(50, Number(e.target.value || 80))) })}
                        className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Egress soft-limit warning threshold (default 50%).">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Egress warn (%)</span>
                      <input
                        type="number"
                        min={10}
                        max={95}
                        aria-label="Egress warning threshold"
                        value={prefs.egressWarnPct}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, egressWarnPct: Math.min(95, Math.max(10, Number(e.target.value || 50))) })}
                        className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Egress amber escalation threshold (default 75%).">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Egress amber (%)</span>
                      <input
                        type="number"
                        min={20}
                        max={99}
                        aria-label="Egress amber threshold"
                        value={prefs.egressAmberPct}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, egressAmberPct: Math.min(99, Math.max(20, Number(e.target.value || 75))) })}
                        className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Egress red critical threshold (default 90%).">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <span>Egress red (%)</span>
                      <input
                        type="number"
                        min={30}
                        max={100}
                        aria-label="Egress red threshold"
                        value={prefs.egressRedPct}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, egressRedPct: Math.min(100, Math.max(30, Number(e.target.value || 90))) })}
                        className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Hide test accounts completely from the Users list.">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <span>Hide test accounts</span>
                      <input
                        type="checkbox"
                        aria-label="Hide test accounts"
                        checked={prefs.hideTestAccounts}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, hideTestAccounts: e.target.checked })}
                        className="accent-emerald-500"
                      />
                    </label>
                  </HealthTooltip>

                  <HealthTooltip content="Include test accounts in header counts, totals, and warnings (default OFF).">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <span>Include test in totals</span>
                      <input
                        type="checkbox"
                        aria-label="Include test accounts in totals"
                        checked={prefs.includeTestInTotals}
                        onChange={(e) => handleDisplayPrefChange({ ...prefs, includeTestInTotals: e.target.checked })}
                        className="accent-emerald-500"
                      />
                    </label>
                  </HealthTooltip>
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">Loading settings...</div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-800">
                <span className="text-[10px] text-slate-400">
                  Est. panel egress: {formatKb(egressStats.dayBytes / 1024)} today / {formatKb(egressStats.monthBytes / 1024)} month
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <HealthTooltip content="Delete usage rows (daily, sessions, notes, cache) belonging only to users flagged as test.">
                    <button
                      type="button"
                      onClick={() => void handleCleanupTestData()}
                      aria-label="Clean up test account data"
                      className="h-7 px-2.5 rounded-lg bg-amber-950/60 border border-amber-500/30 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Clean up test data
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Delete activity and session rows older than 90 days.">
                    <button
                      type="button"
                      onClick={() => void handlePrune()}
                      aria-label="Prune activity data older than 90 days"
                      className="h-7 px-2.5 rounded-lg bg-rose-950/60 border border-rose-500/30 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Prune old data now
                    </button>
                  </HealthTooltip>
                </div>
              </div>
            </div>
          )}

          {/* User Rows (real users first, then collapsible Test accounts group) */}
          {rows.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-950/60 border border-white/5 text-center text-slate-400">
              No cached summary yet. Tap <strong>Check now</strong> to load user usage metrics.
            </div>
          ) : (
            <div className="space-y-2">
              {realUsers.map((u) => {
                const status = computeUserStatus(u, prefs)
                const detail = detailsByUser[u.user_id]
                const warnings = computeUserWarnings(u, prefs, detail)
                const ew = computeEgressWarning(u, prefs)
                const limits = getUserEffectiveLimits(u.user_id, prefs)
                const dataPct = Math.min(100, (u.total_size_kb / 1024 / limits.dataMb) * 100)
                const egressPct = Math.min(100, (u.est_egress_30d_kb / 1024 / limits.egressMb) * 100)
                const isExpanded = expandedUserId === u.user_id
                const dedupedApps = detail ? dedupeAppsByOpens(detail.opens_by_app) : []
                const uniqueTopApps = Array.from(new Set(u.top_apps || [])).slice(0, 3)
                const statusTone =
                  status === "Active"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : status === "Near limit"
                      ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                const egressBarColor =
                  ew.level === "red"
                    ? "bg-rose-500"
                    : ew.level === "amber"
                      ? "bg-amber-500"
                      : ew.level === "warn"
                        ? "bg-yellow-400"
                        : "bg-emerald-500"

                return (
                  <div key={u.user_id} className="rounded-xl bg-slate-950/80 border border-white/10 overflow-hidden">
                    <div className="p-2.5 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleUser(u)}
                          aria-expanded={isExpanded}
                          aria-label={`Toggle details for ${u.email}`}
                          className="flex items-center gap-1.5 text-left min-w-0 cursor-pointer flex-wrap"
                        >
                          {isExpanded ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
                          <span className="font-bold text-slate-100 truncate">{u.email}</span>
                          {u.label && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300">{u.label}</span>
                          )}
                          <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${statusTone}`}>
                            {status}
                          </span>
                          {ew.level !== "none" && (
                            <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${
                              ew.level === "red"
                                ? "bg-rose-500/20 border-rose-400/40 text-rose-200"
                                : "bg-amber-500/20 border-amber-400/40 text-amber-200"
                            }`}>
                              {Math.round(ew.pct)}% egress
                            </span>
                          )}
                          {u.unread_replies > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[10px] font-bold shrink-0 inline-flex items-center gap-1">
                              <Mail className="h-2.5 w-2.5" /> {u.unread_replies}
                            </span>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0 flex-wrap">
                          <HealthTooltip content="Edit label for this user.">
                            <button
                              type="button"
                              onClick={() => void handleEditLabel(u)}
                              className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold cursor-pointer"
                            >
                              Label
                            </button>
                          </HealthTooltip>
                          <HealthTooltip content="Move this account into the Test accounts group.">
                            <button
                              type="button"
                              onClick={() => void handleToggleTestFlag(u)}
                              className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold cursor-pointer"
                            >
                              Mark as test
                            </button>
                          </HealthTooltip>
                          <HealthTooltip content="Copy user email address.">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(u.email)
                                toast.success("Email copied")
                              }}
                              aria-label={`Copy email for ${u.email}`}
                              className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="h-3 w-3" /> Copy
                            </button>
                          </HealthTooltip>
                          <HealthTooltip content="Send a friendly editable warning message to this user.">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenWarningComposer(
                                  u,
                                  ew.level !== "none" ? "egress" : dataPct >= prefs.warnPct ? "storage" : "egress",
                                  ew.level !== "none"
                                    ? `egress ${Math.round(ew.pct)}% of limit`
                                    : dataPct >= prefs.warnPct
                                      ? `data size ${Math.round(dataPct)}% of limit`
                                      : "manual warning"
                                )
                              }
                              aria-label={`Send warning to ${u.email}`}
                              className="h-7 px-2 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="h-3 w-3" /> Send warning
                            </button>
                          </HealthTooltip>
                        </div>
                      </div>

                      {u.last_warning_at && (
                        <div className="text-[10px] text-amber-200/90">
                          Last warning sent: <strong>{formatShortDate(u.last_warning_at)}</strong>,{" "}
                          {u.last_warning_read_at ? `Seen ${formatShortDate(u.last_warning_read_at)}` : "Not seen yet"}
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] text-slate-400">
                        <div>Last sign-in: <strong className="text-slate-200">{formatShortDate(u.last_sign_in_at)}</strong></div>
                        <div>Signed up: <strong className="text-slate-200">{formatShortDate(u.created_at)}</strong></div>
                        <div>Devices: <strong className="text-slate-200">{u.device_types?.join(", ") || "—"}</strong></div>
                        <div>7d egress: <strong className="text-slate-200">{formatKb(u.est_egress_7d_kb)}</strong></div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                        <div>
                          <div className="flex justify-between text-slate-400 mb-0.5">
                            <span>Data size</span>
                            <span>{formatKb(u.total_size_kb)} / {limits.dataMb} MB</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div className={`h-full ${dataPct >= prefs.warnPct ? "bg-rose-500" : "bg-blue-500"}`} style={{ width: `${dataPct}%` }} />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-400 mb-0.5">
                            <span>Est. egress (30d)</span>
                            <span>{formatKb(u.est_egress_30d_kb)} / {limits.egressMb} MB</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div className={`h-full ${egressBarColor}`} style={{ width: `${egressPct}%` }} />
                          </div>
                        </div>
                      </div>

                      {uniqueTopApps.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap">
                          {uniqueTopApps.map((app) => (
                            <span key={app} className="px-2 py-0.5 rounded-full bg-slate-800 text-[10px] text-slate-300">
                              {app}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Expanded Per-User Deep Analytics */}
                    {isExpanded && (
                      <div className="p-3 border-t border-white/10 bg-slate-900/50 space-y-3">
                        {warnings.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 items-center">
                            {warnings.map((w, i) => (
                              <span key={i} className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] text-amber-200 font-bold">
                                {w}
                              </span>
                            ))}
                            <span className="text-[10px] text-slate-500">as of {cached?.asOf ? formatShortDate(cached.asOf) : "never"}</span>
                          </div>
                        )}

                        {loadingUserId === u.user_id ? (
                          <div className="text-[11px] text-slate-400">Loading analytics...</div>
                        ) : detail ? (
                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                              <div className="text-[10px] font-bold text-slate-300 mb-1">Est. Egress by Day (30d)</div>
                              <div className="h-32">
                                <ResponsiveContainer width="100%" height="100%">
                                  <LineChart data={detail.egress_by_day}>
                                    <XAxis dataKey="day" hide />
                                    <YAxis hide />
                                    <RechartsTooltip />
                                    <Line type="monotone" dataKey="egress_kb" stroke="#10b981" strokeWidth={2} dot={false} />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                              <div className="text-[10px] font-bold text-slate-300 mb-1">Apps by Opens (30d)</div>
                              <div className="h-32">
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart data={dedupedApps.slice(0, 8)}>
                                    <XAxis dataKey="app_id" tick={{ fontSize: 9, fill: "#94a3b8" }} />
                                    <YAxis hide />
                                    <RechartsTooltip />
                                    <Bar dataKey="opens" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                              <div className="text-[10px] font-bold text-slate-300 mb-1">Data Size by App (KB)</div>
                              <div className="h-32">
                                <ResponsiveContainer width="100%" height="100%">
                                  <PieChart>
                                    <Pie
                                      data={Object.entries(detail.size_by_app_kb || {}).map(([name, value]) => ({ name, value }))}
                                      dataKey="value"
                                      nameKey="name"
                                      innerRadius={24}
                                      outerRadius={44}
                                    >
                                      {Object.keys(detail.size_by_app_kb || {}).map((_, i) => (
                                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                                      ))}
                                    </Pie>
                                    <RechartsTooltip />
                                  </PieChart>
                                </ResponsiveContainer>
                              </div>
                            </div>

                            <div className="lg:col-span-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 max-h-40 overflow-y-auto">
                              <div className="text-[10px] font-bold text-slate-300 mb-1">Last 20 Sign-ins</div>
                              <div className="space-y-1 text-[10px]">
                                {detail.recent_sessions.map((s, i) => (
                                  <div key={i} className="flex justify-between text-slate-400">
                                    <span>{new Date(s.started_at).toLocaleString()}</span>
                                    <span className="capitalize text-slate-200">{s.device_type} · {s.app_build}</span>
                                  </div>
                                ))}
                                {detail.recent_sessions.length === 0 && <div className="text-slate-500">No sessions recorded.</div>}
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 max-h-40 overflow-y-auto">
                              <div className="text-[10px] font-bold text-slate-300 mb-1">Last Activity per App</div>
                              <div className="space-y-1 text-[10px]">
                                {dedupedApps.map((a) => (
                                  <div key={a.app_id} className="flex justify-between text-slate-400">
                                    <span className="truncate">{a.app_id} ({a.opens})</span>
                                    <span className="shrink-0 text-slate-200">{a.last_day}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">No detailed analytics loaded.</div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Collapsible Test Accounts Group (collapsed by default, remembered) */}
              {!prefs.hideTestAccounts && testUsers.length > 0 && (
                <div className="rounded-xl bg-slate-950/60 border border-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleDisplayPrefChange({ ...prefs, testGroupOpen: !prefs.testGroupOpen })}
                    aria-expanded={prefs.testGroupOpen}
                    className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-slate-300 hover:bg-slate-900 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      {prefs.testGroupOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      Test accounts ({testUsers.length})
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {prefs.includeTestInTotals ? "Included in totals" : "Excluded from totals & warnings"}
                    </span>
                  </button>

                  {prefs.testGroupOpen && (
                    <div className="p-3 pt-2 border-t border-slate-800 space-y-2">
                      {testAppSummary.length > 0 && (
                        <div className="space-y-1">
                          {testAppSummary.map((s) => (
                            <div key={s.app_id} className="rounded-lg bg-slate-900/80 border border-slate-800 px-2.5 py-1.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setExpandedTestApp(expandedTestApp === s.app_id ? null : s.app_id)}
                                className="w-full flex items-center justify-between text-left cursor-pointer"
                              >
                                <span className="font-semibold text-slate-200">{s.app_id}: {s.count} test account{s.count === 1 ? "" : "s"}</span>
                                <span className="text-[10px] text-slate-400">{expandedTestApp === s.app_id ? "Hide" : "Show"}</span>
                              </button>
                              {expandedTestApp === s.app_id && (
                                <div className="mt-1 pt-1 border-t border-slate-800 text-[10px] text-slate-400 space-y-0.5">
                                  {s.emails.map((em) => (
                                    <div key={em}>{em}</div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {testUsers.map((u) => (
                          <div key={u.user_id} className="flex items-center justify-between gap-2 flex-wrap px-2.5 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800 text-[11px]">
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-300 truncate">{u.email}</span>
                              {u.label && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-400">{u.label}</span>}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleEditLabel(u)}
                                className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] cursor-pointer"
                              >
                                Label
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleTestFlag(u)}
                                className="h-6 px-2 rounded bg-emerald-800/70 hover:bg-emerald-700 text-[10px] font-bold cursor-pointer"
                              >
                                Mark as real
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Combined Total Row */}
              <div className="rounded-xl bg-slate-950 border border-emerald-500/20 p-2.5 text-[11px] space-y-1">
                <div className="flex justify-between gap-2 flex-wrap">
                  <span className="font-bold text-slate-200">Combined Est. Egress (30d)</span>
                  <span className="font-black text-emerald-300">
                    {formatKb(combinedEgress30dKb)} / {formatKb(planEgressKb)} plan
                  </span>
                </div>
                <p className="text-[10px] text-slate-400">
                  These estimates cover app traffic only. My Supabase Usage page is the source of truth.
                </p>
              </div>
            </div>
          )}

          {/* Sent Notes List (collapsed, loaded on tap, LIMIT 25) */}
          {sentNotesOpen && (
            <div className="rounded-xl bg-slate-950 border border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-black text-slate-200">Sent notes (max 25)</h4>
                <button type="button" onClick={() => setSentNotesOpen(false)} aria-label="Close sent notes list" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {sentNotesLoading ? (
                <div className="text-[11px] text-slate-400">Loading sent notes...</div>
              ) : sentNotes.length === 0 ? (
                <div className="text-[11px] text-slate-500">No sent notes recorded yet.</div>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5 text-[10px]">
                  {sentNotes.map((n) => {
                    const statusLabel = n.dismissed_at
                      ? `Dismissed at ${new Date(n.dismissed_at).toLocaleString()}`
                      : n.read_at
                        ? `Seen at ${new Date(n.read_at).toLocaleString()}`
                        : "Sent"
                    const statusCls = n.read_at
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : n.dismissed_at
                        ? "bg-slate-700/60 text-slate-300 border-slate-600"
                        : "bg-amber-500/15 text-amber-200 border-amber-500/30"
                    return (
                      <div key={n.id} className="rounded-lg bg-slate-900 border border-slate-800 p-2 space-y-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-slate-200">{n.to_email}</span>
                          <span className={`px-1.5 py-0.5 rounded-full border text-[9px] font-bold ${statusCls}`}>{statusLabel}</span>
                        </div>
                        <div className="text-slate-400">
                          {new Date(n.created_at).toLocaleString()} · {n.kind}
                          {n.trigger_reason ? ` · ${n.trigger_reason}` : ""}
                        </div>
                        <p className="text-slate-300 line-clamp-2">{n.message}</p>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(
                              formatReceiptText({
                                email: n.to_email,
                                sentAt: n.created_at,
                                kind: n.kind,
                                message: n.message,
                              })
                            )
                            toast.success("Receipt copied")
                          }}
                          aria-label={`Copy receipt for ${n.to_email}`}
                          className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="h-3 w-3" /> Copy receipt
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Recent Activity Feed (on tap, LIMIT 25) */}
          {feedOpen && (
            <div className="rounded-xl bg-slate-950 border border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-black text-slate-200">Recent Activity (max 25)</h4>
                <button type="button" onClick={() => setFeedOpen(false)} aria-label="Close activity feed" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Filter activity by user"
                  value={feedUserFilter}
                  onChange={(e) => setFeedUserFilter(e.target.value)}
                  className="h-7 px-2 rounded bg-slate-900 border border-slate-700 text-[11px]"
                >
                  <option value="">All users</option>
                  {rows.map((u) => (
                    <option key={u.user_id} value={u.user_id}>{u.email}</option>
                  ))}
                </select>
                <input
                  type="date"
                  aria-label="Filter activity by date"
                  value={feedDayFilter}
                  onChange={(e) => setFeedDayFilter(e.target.value)}
                  className="h-7 px-2 rounded bg-slate-900 border border-slate-700 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void handleLoadFeed()}
                  className="h-7 px-2.5 rounded bg-blue-600 text-[11px] font-bold cursor-pointer"
                >
                  Apply
                </button>
              </div>
              {feedLoading ? (
                <div className="text-[11px] text-slate-400">Loading...</div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1 text-[10px]">
                  {feedRows.map((r, i) => {
                    const who = rows.find((u) => u.user_id === r.user_id)?.email || r.user_id.slice(0, 8)
                    return (
                      <div key={i} className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                        <span className="text-slate-300 truncate">{who} opened {r.app_id} x{r.opens}</span>
                        <span className="text-slate-400 shrink-0">{r.day} · {formatKb(r.est_egress_kb)}</span>
                      </div>
                    )
                  })}
                  {feedRows.length === 0 && <div className="text-slate-500">No rows match filters.</div>}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Send Warning / Note Modal */}
      {noteTarget && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setNoteTarget(null)}>
          <form
            onSubmit={handleSendNote}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3 text-xs text-white"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black truncate">Send warning to {noteTarget.email}</h3>
              <button type="button" onClick={() => setNoteTarget(null)} aria-label="Close note composer" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {buildFriendlyWarningTemplates(noteTarget.email).map((tpl) => (
                <HealthTooltip key={tpl.id} content={`Fill composer with the "${tpl.label}" template.`}>
                  <button
                    type="button"
                    onClick={() => {
                      setNoteMessage(tpl.text)
                      setNoteSeverity(tpl.severity)
                      setNoteKind(tpl.kind)
                      setNoteTriggerReason(tpl.label)
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                </HealthTooltip>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Note severity"
                value={noteSeverity}
                onChange={(e) => setNoteSeverity(e.target.value as "info" | "warning" | "important")}
                className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              >
                <option value="warning">Warning (friendly amber)</option>
                <option value="info">Info (soft blue)</option>
              </select>
              <input
                value={noteTriggerReason}
                onChange={(e) => setNoteTriggerReason(e.target.value)}
                placeholder="Reason (optional)"
                aria-label="Trigger reason"
                className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              />
            </div>
            <textarea
              value={noteMessage}
              onChange={(e) => setNoteMessage(e.target.value.slice(0, 500))}
              rows={5}
              placeholder="Write a friendly message (max 500 chars)..."
              aria-label="Note message"
              className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
            />
            <div className={`rounded-xl border p-2.5 text-[11px] space-y-1 ${noteSeverity === "warning" ? "bg-amber-950/60 border-amber-400/35 text-amber-100" : "bg-blue-950/60 border-blue-400/35 text-blue-100"}`}>
              <div className="text-[10px] font-bold opacity-80">Preview (what the user sees)</div>
              <p className="break-words">{noteMessage || "Your message preview appears here."}</p>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={noteNotifyAdmin}
                onChange={(e) => setNoteNotifyAdmin(e.target.checked)}
                aria-label="Also keep a copy in my Notifications"
                className="accent-blue-500"
              />
              <span>Also keep a copy in my Notifications</span>
            </label>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-500">{noteMessage.length}/500</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNoteTarget(null)} className="h-8 px-3 rounded-lg bg-slate-800 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={sendingNote || !noteMessage.trim()} className="h-8 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 font-black cursor-pointer">
                  {sendingNote ? "Sending..." : "Send"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <AdminHelpPanel open={helpOpen} onClose={() => setHelpOpen(false)} />
    </section>
  )
}
