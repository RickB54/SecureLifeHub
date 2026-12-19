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
  PANEL_OPEN_LS_KEY,
  QUICK_NOTE_TEMPLATES,
  SUMMARY_THROTTLE_MS,
  computeUserStatus,
  computeUserWarnings,
  fetchAdminPanelSettings,
  fetchAdminRecentActivity,
  fetchAdminUserDetail,
  formatKb,
  getDefaultAdminDisplayPrefs,
  getUserEffectiveLimits,
  isAdminPanelEmail,
  loadAdminDisplayPrefs,
  loadCachedAdminSummary,
  loadPanelEgressStats,
  pruneOldActivity,
  runAdminUserSummaryCheck,
  saveAdminDisplayPrefs,
  sendAdminUserNote,
  updateAdminPanelSettings,
  type AdminDisplayPrefs,
  type AdminPanelSettingsRow,
  type AdminRecentActivityRow,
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

  // Send note modal
  const [noteTarget, setNoteTarget] = useState<AdminUserSummaryRow | null>(null)
  const [noteMessage, setNoteMessage] = useState("")
  const [noteSeverity, setNoteSeverity] = useState<"info" | "warning" | "important">("info")
  const [sendingNote, setSendingNote] = useState(false)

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
  const monitoringOff = settingsRow?.monitoring_enabled === false
  const dailyCap = settingsRow?.daily_check_cap ?? 2
  const checksToday = settingsRow?.checks_today ?? 0
  const capReached = checksToday >= dailyCap

  const attentionCount = useMemo(() => {
    return rows.filter((u) => computeUserWarnings(u, prefs, detailsByUser[u.user_id]).length > 0 || u.unread_replies > 0).length
  }, [rows, prefs, detailsByUser])

  const newestSignIn = useMemo(() => {
    const valid = rows.map((r) => r.last_sign_in_at).filter(Boolean) as string[]
    if (valid.length === 0) return "—"
    valid.sort((a, b) => Date.parse(b) - Date.parse(a))
    return formatShortDate(valid[0])
  }, [rows])

  const combinedEgress30dKb = useMemo(() => rows.reduce((sum, r) => sum + (r.est_egress_30d_kb || 0), 0), [rows])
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
    setSendingNote(true)
    const ok = await sendAdminUserNote(noteTarget.user_id, noteMessage.trim(), noteSeverity)
    setSendingNote(false)
    if (ok) {
      toast.success(`Note sent to ${noteTarget.email}`)
      setNoteTarget(null)
      setNoteMessage("")
      setNoteSeverity("info")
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
            <span className="truncate">Users ({rows.length})</span>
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
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">Loading settings...</div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-800">
                <span className="text-[10px] text-slate-400">
                  Est. panel egress: {formatKb(egressStats.dayBytes / 1024)} today / {formatKb(egressStats.monthBytes / 1024)} month
                </span>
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
          )}

          {/* User Rows */}
          {rows.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-950/60 border border-white/5 text-center text-slate-400">
              No cached summary yet. Tap <strong>Check now</strong> to load user usage metrics.
            </div>
          ) : (
            <div className="space-y-2">
              {rows.map((u) => {
                const status = computeUserStatus(u, prefs)
                const detail = detailsByUser[u.user_id]
                const warnings = computeUserWarnings(u, prefs, detail)
                const limits = getUserEffectiveLimits(u.user_id, prefs)
                const dataPct = Math.min(100, (u.total_size_kb / 1024 / limits.dataMb) * 100)
                const egressPct = Math.min(100, (u.est_egress_30d_kb / 1024 / limits.egressMb) * 100)
                const isExpanded = expandedUserId === u.user_id
                const statusTone =
                  status === "Active"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : status === "Near limit"
                      ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/30"

                return (
                  <div key={u.user_id} className="rounded-xl bg-slate-950/80 border border-white/10 overflow-hidden">
                    <div className="p-2.5 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleUser(u)}
                          aria-expanded={isExpanded}
                          aria-label={`Toggle details for ${u.email}`}
                          className="flex items-center gap-1.5 text-left min-w-0 cursor-pointer"
                        >
                          {isExpanded ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
                          <span className="font-bold text-slate-100 truncate">{u.email}</span>
                          <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${statusTone}`}>
                            {status}
                          </span>
                          {u.unread_replies > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[10px] font-bold shrink-0 inline-flex items-center gap-1">
                              <Mail className="h-2.5 w-2.5" /> {u.unread_replies}
                            </span>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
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
                          <HealthTooltip content="Send a short note to this user.">
                            <button
                              type="button"
                              onClick={() => setNoteTarget(u)}
                              aria-label={`Send note to ${u.email}`}
                              className="h-7 px-2 rounded-lg bg-blue-600/80 hover:bg-blue-500 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="h-3 w-3" /> Send note
                            </button>
                          </HealthTooltip>
                        </div>
                      </div>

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
                            <div className={`h-full ${egressPct >= prefs.warnPct ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${egressPct}%` }} />
                          </div>
                        </div>
                      </div>

                      {u.top_apps?.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap">
                          {u.top_apps.slice(0, 3).map((app) => (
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
                          <div className="flex flex-wrap gap-1.5">
                            {warnings.map((w, i) => (
                              <span key={i} className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] text-amber-200 font-bold">
                                {w}
                              </span>
                            ))}
                          </div>
                        )}

                        {loadingUserId === u.user_id ? (
                          <div className="text-[11px] text-slate-400">Loading analytics...</div>
                        ) : detail ? (
                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                            {/* 30d Egress Line */}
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

                            {/* Opens by App Bar */}
                            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                              <div className="text-[10px] font-bold text-slate-300 mb-1">Apps by Opens (30d)</div>
                              <div className="h-32">
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart data={detail.opens_by_app.slice(0, 8)}>
                                    <XAxis dataKey="app_id" tick={{ fontSize: 9, fill: "#94a3b8" }} />
                                    <YAxis hide />
                                    <RechartsTooltip />
                                    <Bar dataKey="opens" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            </div>

                            {/* Size by App Donut */}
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

                            {/* Last 20 Sessions */}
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

                            {/* Last Activity per App */}
                            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 max-h-40 overflow-y-auto">
                              <div className="text-[10px] font-bold text-slate-300 mb-1">Last Activity per App</div>
                              <div className="space-y-1 text-[10px]">
                                {detail.opens_by_app.map((a) => (
                                  <div key={a.app_id} className="flex justify-between text-slate-400">
                                    <span className="truncate">{a.app_id}</span>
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
                  {feedRows.map((r, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                      <span className="text-slate-300 truncate">{r.day} · {r.app_id}</span>
                      <span className="text-slate-400 shrink-0">{r.opens} opens · {formatKb(r.est_egress_kb)}</span>
                    </div>
                  ))}
                  {feedRows.length === 0 && <div className="text-slate-500">No rows match filters.</div>}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Send Note Modal */}
      {noteTarget && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setNoteTarget(null)}>
          <form
            onSubmit={handleSendNote}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3 text-xs text-white"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black truncate">Send note to {noteTarget.email}</h3>
              <button type="button" onClick={() => setNoteTarget(null)} aria-label="Close note composer" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_NOTE_TEMPLATES.map((tpl, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setNoteMessage(tpl)}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 text-left cursor-pointer"
                >
                  {tpl.slice(0, 38)}…
                </button>
              ))}
            </div>
            <select
              aria-label="Note severity"
              value={noteSeverity}
              onChange={(e) => setNoteSeverity(e.target.value as "info" | "warning" | "important")}
              className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="important">Important</option>
            </select>
            <textarea
              value={noteMessage}
              onChange={(e) => setNoteMessage(e.target.value.slice(0, 500))}
              rows={4}
              placeholder="Write a short message (max 500 chars)..."
              aria-label="Note message"
              className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
            />
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-500">{noteMessage.length}/500</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNoteTarget(null)} className="h-8 px-3 rounded-lg bg-slate-800 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={sendingNote || !noteMessage.trim()} className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 font-black cursor-pointer">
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
