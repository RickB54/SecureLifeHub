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
import { AdminUsersSettingsFields } from "@/components/dashboard/AdminUsersSettingsFields"
import {
  ADMIN_DISPLAY_PREFS_EVENT,
  EGRESS_WARNING_NOTE,
  PANEL_OPEN_LS_KEY,
  SUMMARY_THROTTLE_MS,
  buildFriendlyWarningTemplates,
  buildMailtoHref,
  cleanupAdminTestData,
  clearCachedUserDetails,
  computeEgressWarning,
  computeUserStatus,
  computeUserWarnings,
  dedupeAppsByOpens,
  isDisplayableAdminAppId,
  fetchAdminAuditLogOnce,
  fetchAdminPanelSettings,
  fetchAdminRecentActivity,
  fetchAdminSentNotesOnce,
  fetchAdminTestDataCounts,
  fetchAdminUserDetail,
  findRecentWarningOfKind,
  formatDateTimeLocal,
  formatKb,
  formatReceiptText,
  formatRelativeHint,
  getDefaultAdminDisplayPrefs,
  getUserEffectiveLimits,
  invokeAdminUserAction,
  isAdminPanelEmail,
  isTestUserRow,
  loadAdminDisplayPrefs,
  loadCachedAdminSummary,
  loadPanelEgressStats,
  pruneOldActivity,
  runAdminUserSummaryCheck,
  saveAdminDisplayPrefs,
  saveAdminUserPrivateNotes,
  saveCachedAdminSummary,
  sendAdminUserNote,
  sendPasswordResetLink,
  setAdminUserFlag,
  summarizeTestAccountsByApp,
  updateAdminPanelSettings,
  type AdminAuditLogRow,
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
import {
  APP_ACCESS_CATALOG,
  APP_ACCESS_GROUPS,
  computeDefaultDisabledApps,
  getEnabledAppCount,
  getUserAppAccess,
  saveUserAppAccessBatch,
} from "@/lib/user-app-access"
import { UserAppAccessChip } from "@/components/dashboard/UserAppAccessChip"

const CHART_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#a855f7", "#ec4899", "#06b6d4"]

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleDateString()
  } catch {
    return "—"
  }
}

export function AdminUsersPanel({
  userEmail,
  hideSettingsGear = false,
  onSettingsRowLoaded,
}: {
  userEmail?: string | null
  hideSettingsGear?: boolean
  onSettingsRowLoaded?: (row: AdminPanelSettingsRow | null) => void
}) {
  const isAdmin = isAdminPanelEmail(userEmail)

  const [open, setOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [loadingSummary, setLoadingSummary] = useState(false)
  const [refreshingAll, setRefreshingAll] = useState(false)
  const [updatedTimeLabel, setUpdatedTimeLabel] = useState<string | null>(null)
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

  // Send note / message / email modal
  const [noteTarget, setNoteTarget] = useState<AdminUserSummaryRow | null>(null)
  const [noteSubject, setNoteSubject] = useState("")
  const [noteTemplateId, setNoteTemplateId] = useState("egress")
  const [noteMessage, setNoteMessage] = useState("")
  const [noteSeverity, setNoteSeverity] = useState<"info" | "warning" | "important">("warning")
  const [noteKind, setNoteKind] = useState<AdminNoteKind>("warning")
  const [noteTriggerReason, setNoteTriggerReason] = useState<string>("")
  const [noteNotifyAdmin, setNoteNotifyAdmin] = useState(false)
  const [sendingNote, setSendingNote] = useState(false)
  const [lastReceipt, setLastReceipt] = useState<{ label?: string; email: string; sentAt: string; kind: string; message: string } | null>(null)

  // Sent notes list (collapsed, loaded on tap, LIMIT 25)
  const [sentNotesOpen, setSentNotesOpen] = useState(false)
  const [sentNotesLoading, setSentNotesLoading] = useState(false)
  const [sentNotes, setSentNotes] = useState<AdminSentNoteRow[]>([])
  const [expandedTestApp, setExpandedTestApp] = useState<string | null>(null)

  // Per-user app access draft edits
  const [accessDrafts, setAccessDrafts] = useState<Record<string, string[]>>({})
  const [savingAccessUserId, setSavingAccessUserId] = useState<string | null>(null)
  const [copySourceUserId, setCopySourceUserId] = useState<string>("")

  // Account actions, one-time temp password (60s auto-hide), private admin notes, audit log
  const [accountBusyKey, setAccountBusyKey] = useState<string | null>(null)
  const [tempPwReveal, setTempPwReveal] = useState<{ email: string; value: string } | null>(null)
  const [adminNotesDrafts, setAdminNotesDrafts] = useState<Record<string, string>>({})
  const [auditOpen, setAuditOpen] = useState(false)
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditRows, setAuditRows] = useState<AdminAuditLogRow[]>([])
  const [inviteModalOpen, setInviteModalOpen] = useState(false)
  const [inviteEmailInput, setInviteEmailInput] = useState("")
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [createEmailInput, setCreateEmailInput] = useState("")
  const [createFirstNameInput, setCreateFirstNameInput] = useState("")

  // Esc closes whichever admin modal is open
  useEffect(() => {
    const anyOpen = inviteModalOpen || createModalOpen || auditOpen || sentNotesOpen || feedOpen || Boolean(noteTarget)
    if (!anyOpen || typeof window === "undefined") return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setInviteModalOpen(false)
      setCreateModalOpen(false)
      setAuditOpen(false)
      setSentNotesOpen(false)
      setFeedOpen(false)
      setNoteTarget(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [inviteModalOpen, createModalOpen, auditOpen, sentNotesOpen, feedOpen, noteTarget])

  // Load ONLY local cache on mount — ZERO Supabase queries on dashboard open!
  useEffect(() => {
    if (!isAdmin) return
    setCached(loadCachedAdminSummary())
    const loadedPrefs = loadAdminDisplayPrefs()
    setPrefs(loadedPrefs)
    setEgressStats(loadPanelEgressStats())
    try {
      const stored = localStorage.getItem(PANEL_OPEN_LS_KEY)
      setOpen(stored !== null ? stored === "1" : !loadedPrefs.defaultCollapsed)
    } catch {}
    const onPrefsChanged = (e: Event) => {
      const d = (e as CustomEvent<AdminDisplayPrefs>).detail
      if (d) setPrefs(d)
    }
    window.addEventListener(ADMIN_DISPLAY_PREFS_EVENT, onPrefsChanged)
    return () => window.removeEventListener(ADMIN_DISPLAY_PREFS_EVENT, onPrefsChanged)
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
    if (!open) {
      setOpen(true)
      try { localStorage.setItem(PANEL_OPEN_LS_KEY, "1") } catch {}
    }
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
      if (s) {
        setSettingsRow(s)
        onSettingsRowLoaded?.(s)
      }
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
        clearCachedUserDetails()
        setDetailsByUser({})
        setCached({ asOf: new Date().toISOString(), rows: res.rows })
        setLastCheckLocalMs(Date.now())
        if (s) {
          const updated = { ...s, checks_today: s.checks_today + 1, last_check_at: new Date().toISOString() }
          setSettingsRow(updated)
          onSettingsRowLoaded?.(updated)
        }
        toast.success(`Checked ${res.rows.length} user(s)`)
      }
    } finally {
      setLoadingSummary(false)
      refreshStats()
    }
  }

  // Bypass every cache & reload user summary + expanded user detail (60s cooldown, does NOT count against daily cap)
  const handleRefreshAll = async () => {
    setError(null)
    if (!open) {
      setOpen(true)
      try { localStorage.setItem(PANEL_OPEN_LS_KEY, "1") } catch {}
    }
    const now = Date.now()
    if (lastCheckLocalMs > 0 && now - lastCheckLocalMs < SUMMARY_THROTTLE_MS) {
      const waitSec = Math.ceil((SUMMARY_THROTTLE_MS - (now - lastCheckLocalMs)) / 1000)
      setError(`Please wait ${waitSec}s before refreshing again.`)
      return
    }
    setRefreshingAll(true)
    try {
      clearCachedUserDetails()
      setDetailsByUser({})
      const res = await runAdminUserSummaryCheck(false)
      if (res.error) {
        setError(res.error)
      } else {
        const nowIso = new Date().toISOString()
        setCached({ asOf: nowIso, rows: res.rows })
        setLastCheckLocalMs(Date.now())
        setUpdatedTimeLabel(new Date(nowIso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }))
        if (expandedUserId) {
          setLoadingUserId(expandedUserId)
          const dRes = await fetchAdminUserDetail(expandedUserId)
          setLoadingUserId(null)
          if (dRes.data) {
            setDetailsByUser((prev) => ({ ...prev, [expandedUserId]: dRes.data! }))
          } else if (dRes.error) {
            setError(dRes.error)
          }
        }
        toast.success(`Updated ${res.rows.length} user(s)`)
      }
    } finally {
      setRefreshingAll(false)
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
    const next = open ? !settingsOpen : true
    setSettingsOpen(next)
    if (next && !open) {
      setOpen(true)
      try { localStorage.setItem(PANEL_OPEN_LS_KEY, "1") } catch {}
    }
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

  const getUserDraftDisabled = (u: AdminUserSummaryRow): string[] => {
    return accessDrafts[u.user_id] ?? u.disabled_app_ids ?? []
  }

  const setUserDraftDisabled = (userId: string, nextDisabled: string[]) => {
    setAccessDrafts((prev) => ({ ...prev, [userId]: nextDisabled }))
  }

  const handleSaveUserAppAccess = async (u: AdminUserSummaryRow) => {
    const nextDisabled = getUserDraftDisabled(u)
    const enabledCount = getEnabledAppCount(nextDisabled)
    if (!window.confirm(`Save app access for ${u.email} (${enabledCount} of ${APP_ACCESS_CATALOG.length} apps enabled)?`)) return
    setSavingAccessUserId(u.user_id)
    const ok = await saveUserAppAccessBatch(u.user_id, nextDisabled)
    setSavingAccessUserId(null)
    if (!ok) {
      toast.error("Failed to save app access")
      return
    }
    const nextRows = rows.map((r) => (r.user_id === u.user_id ? { ...r, disabled_app_ids: nextDisabled } : r))
    const nextCached = { asOf: cached?.asOf || new Date().toISOString(), rows: nextRows }
    setCached(nextCached)
    saveCachedAdminSummary(nextCached)
    toast.success(`Saved app access for ${u.email}`)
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
    setNoteTemplateId("egress")
    setNoteSubject(prefs.mailtoSubject || "Message from SecureLifeHub")
    setNoteMessage(egressTpl.text || EGRESS_WARNING_NOTE)
    setNoteSeverity("warning")
    setNoteKind("warning")
    setNoteTriggerReason(reason || `egress ${level}`)
    setNoteNotifyAdmin(Boolean(prefs.defaultNotifyAdmin))
  }

  const handleOpenWarningComposer = (u: AdminUserSummaryRow, templateId: "egress" | "storage" | "welcome" | "freeform" = "egress", reason?: string) => {
    const templates = buildFriendlyWarningTemplates(u.email)
    const tpl = templates.find((t) => t.id === templateId) || templates[0]
    setNoteTarget(u)
    setNoteTemplateId(tpl.id)
    setNoteSubject(prefs.mailtoSubject || "Message from SecureLifeHub")
    setNoteMessage(tpl.text)
    setNoteSeverity(tpl.severity)
    setNoteKind(tpl.kind)
    setNoteTriggerReason(reason || tpl.label)
    setNoteNotifyAdmin(Boolean(prefs.defaultNotifyAdmin))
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

  const handleToggleAuditLog = async () => {
    const next = !auditOpen
    setAuditOpen(next)
    if (next && auditRows.length === 0) {
      setAuditLoading(true)
      const list = await fetchAdminAuditLogOnce()
      setAuditRows(list)
      setAuditLoading(false)
      refreshStats()
    }
  }

  const handleInviteUser = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const email = inviteEmailInput.trim()
    if (!email) return
    if (!window.confirm(`Send an invite email to ${email}?`)) return
    setAccountBusyKey("invite")
    const disabledAppIds = computeDefaultDisabledApps(prefs.newUserDefaultMode, prefs.newUserAllowedAppIds)
    const res = await invokeAdminUserAction("invite_user", { email, disabled_app_ids: disabledAppIds })
    setAccountBusyKey(null)
    if (res.ok) {
      toast.success(`Invited ${email} at ${formatDateTimeLocal(new Date().toISOString())}`)
      setInviteEmailInput("")
      setInviteModalOpen(false)
    } else toast.error(res.error || "Invite failed")
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    const email = createEmailInput.trim()
    if (!email) return
    if (!window.confirm(`Create confirmed account for ${email} with a temporary password?`)) return
    setAccountBusyKey("create")
    const disabledAppIds = computeDefaultDisabledApps(prefs.newUserDefaultMode, prefs.newUserAllowedAppIds)
    const res = await invokeAdminUserAction("create_user", {
      email,
      first_name: createFirstNameInput.trim(),
      disabled_app_ids: disabledAppIds,
    })
    setAccountBusyKey(null)
    if (!res.ok) {
      toast.error(res.error || "Create user failed")
      return
    }
    if (res.data?.temp_password) {
      setTempPwReveal({ email, value: String(res.data.temp_password) })
      window.setTimeout(() => {
        setTempPwReveal((curr) => (curr?.email === email ? null : curr))
      }, 60_000)
    }
    toast.success(`Created ${email} at ${formatDateTimeLocal(new Date().toISOString())}`)
    setCreateEmailInput("")
    setCreateFirstNameInput("")
    setCreateModalOpen(false)
  }

  const handleResetPasswordLink = async (u: AdminUserSummaryRow) => {
    if (!window.confirm(`Send a password reset link to ${u.email}?`)) return
    setAccountBusyKey(`reset:${u.user_id}`)
    const res = await sendPasswordResetLink(u.email)
    setAccountBusyKey(null)
    if (res.ok) toast.success("If that email has an account, a reset link is on its way.")
    else toast.error(res.error || "Reset link failed")
  }

  const handleAccountAction = async (
    u: AdminUserSummaryRow,
    action: "set_temp_password" | "sign_out_everywhere" | "disable_account" | "enable_account" | "confirm_email" | "resend_confirmation" | "delete_user",
    confirmMsg: string
  ) => {
    if (action === "delete_user") {
      const typed = window.prompt(`Type ${u.email} to permanently delete this user and their data:`)
      if (typed === null || typed.trim().toLowerCase() !== u.email.toLowerCase()) {
        toast.info("Delete cancelled: email did not match")
        return
      }
      setAccountBusyKey(`${action}:${u.user_id}`)
      const res = await invokeAdminUserAction(action, { target_user_id: u.user_id, confirm_email: typed.trim() })
      setAccountBusyKey(null)
      if (res.ok) {
        const nextRows = rows.filter((r) => r.user_id !== u.user_id)
        const nextCached = { asOf: cached?.asOf || new Date().toISOString(), rows: nextRows }
        setCached(nextCached)
        saveCachedAdminSummary(nextCached)
        toast.success(`Deleted ${u.email}`)
      } else toast.error(res.error || "Delete failed")
      return
    }

    if (!window.confirm(confirmMsg)) return
    setAccountBusyKey(`${action}:${u.user_id}`)
    const res = await invokeAdminUserAction(action, {
      target_user_id: u.user_id,
      ...(action === "set_temp_password" ? { require_change: prefs.requirePasswordChangeOnTemp } : {}),
    })
    setAccountBusyKey(null)
    if (!res.ok) {
      toast.error(res.error || "Action failed")
      return
    }
    if (action === "set_temp_password" && res.data?.temp_password) {
      setTempPwReveal({ email: u.email, value: String(res.data.temp_password) })
      window.setTimeout(() => {
        setTempPwReveal((curr) => (curr?.email === u.email ? null : curr))
      }, 60_000)
      toast.success(`Temporary password created for ${u.email}`)
      return
    }
    toast.success(`${action.replace(/_/g, " ")} completed at ${formatDateTimeLocal(new Date().toISOString())}`)
  }

  const handleSaveAdminNotes = async (u: AdminUserSummaryRow) => {
    const val = (adminNotesDrafts[u.user_id] ?? u.admin_notes ?? "").slice(0, 300)
    const ok = await saveAdminUserPrivateNotes(u.user_id, val)
    if (ok) {
      const nextRows = rows.map((r) => (r.user_id === u.user_id ? { ...r, admin_notes: val } : r))
      const nextCached = { asOf: cached?.asOf || new Date().toISOString(), rows: nextRows }
      setCached(nextCached)
      saveCachedAdminSummary(nextCached)
      toast.success("Admin notes saved")
    } else toast.error("Failed to save admin notes")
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
      handleDisplayPrefChange({ ...prefs, lastCleanupAt: new Date().toISOString() })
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
      handleDisplayPrefChange({ ...prefs, lastPruneAt: new Date().toISOString() })
      toast.success(`Pruned ${res.deletedDaily} daily rows and ${res.deletedSessions} sessions`)
    } else {
      toast.error("Prune failed")
    }
  }

  const handleSendNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!noteTarget || !noteMessage.trim()) return

    // 7-day repeat guard for warning kinds ONLY (never freeform/welcome/info)
    if (prefs.repeatGuardEnabled && noteKind === "warning") {
      if (sentNotes.length > 0) {
        const recent = findRecentWarningOfKind(sentNotes, noteTarget.user_id, noteKind)
        if (recent) {
          const sentDate = formatDateTimeLocal(recent.created_at)
          if (!window.confirm(`You sent a warning on ${sentDate}. Send again?`)) return
        }
      } else if (noteTarget.last_warning_at) {
        const ageDays = (Date.now() - Date.parse(noteTarget.last_warning_at)) / 86400000
        if (Number.isFinite(ageDays) && ageDays <= 7) {
          if (!window.confirm(`You sent a warning on ${formatDateTimeLocal(noteTarget.last_warning_at)}. Send again?`)) return
        }
      }
    }

    if (!window.confirm(`Send this to ${noteTarget.email}?`)) return

    setSendingNote(true)
    const cleanMsg = noteMessage.trim().slice(0, 500)
    const dbKind = noteKind === "freeform" ? "info" : noteKind
    const ok = await sendAdminUserNote(noteTarget.user_id, cleanMsg, noteSeverity, {
      kind: dbKind,
      triggerReason: noteTriggerReason || noteKind,
      notifyAdminOnRead: noteNotifyAdmin,
    })
    setSendingNote(false)
    if (ok) {
      const nowIso = new Date().toISOString()
      const timeStr = new Date(nowIso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      setLastReceipt({ label: "In-app note sent", email: noteTarget.email, sentAt: nowIso, kind: noteKind, message: cleanMsg })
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
          <span>
            {updatedTimeLabel ? (
              <>Updated <strong className="text-emerald-300">{updatedTimeLabel}</strong></>
            ) : (
              <>
                Last checked: <strong className="text-slate-200">{formatDateTimeLocal(cached?.asOf)}</strong>
                {cached?.asOf && prefs.showRelativeHints && (
                  <span className="ml-1 text-slate-500">({formatRelativeHint(cached.asOf)})</span>
                )}
              </>
            )}
          </span>
          <HealthTooltip content="Reload all user data bypassing caches (60s cooldown, does not count against daily cap).">
            <button
              type="button"
              disabled={refreshingAll || loadingSummary}
              onClick={() => void handleRefreshAll()}
              aria-label="Refresh user data"
              className="p-1 rounded-full text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingAll ? "animate-spin" : ""}`} />
            </button>
          </HealthTooltip>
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
          {!hideSettingsGear && (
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
          )}
        </div>
      </div>

      {/* Always-visible slim toolbar (collapsing hides only the user list) */}
      <div className="px-3 py-2 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap bg-slate-950/40">
        {monitoringOff ? (
          <span className="text-[11px] text-amber-200 font-semibold">
            Monitoring is OFF. No data is being collected or read.
          </span>
        ) : (
          <div className="flex items-center gap-1.5 flex-wrap">
            <HealthTooltip content={capReached ? "Daily check limit reached. Raise it in Settings." : "Run one admin_user_summary() check (max 50 users, throttled 60s)."}>
              <button
                type="button"
                disabled={loadingSummary || capReached}
                onClick={() => void handleCheckNow()}
                aria-label="Check user activity now"
                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-black text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${loadingSummary ? "animate-spin" : ""}`} />
                {loadingSummary ? "Checking..." : "Check now"}
              </button>
            </HealthTooltip>
            <span className="text-[10px] text-slate-400">
              {checksToday}/{dailyCap}
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-wrap">
          {prefs.allowInvites && (
            <>
              <HealthTooltip content="Invite a new user by email (they choose their own password).">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(true)}
                  aria-label="Open invite user popup"
                  className="h-7 px-2 rounded-lg bg-emerald-700/80 hover:bg-emerald-600 text-[10px] font-bold text-white cursor-pointer"
                >
                  Invite
                </button>
              </HealthTooltip>
              <HealthTooltip content="Create a confirmed user account with a one-time temporary password.">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  aria-label="Open create user popup"
                  className="h-7 px-2 rounded-lg bg-blue-700/80 hover:bg-blue-600 text-[10px] font-bold text-white cursor-pointer"
                >
                  Create
                </button>
              </HealthTooltip>
            </>
          )}
          <HealthTooltip content="View admin account actions audit log (LIMIT 50, loaded on tap).">
            <button
              type="button"
              onClick={() => void handleToggleAuditLog()}
              aria-expanded={auditOpen}
              aria-label="Open admin activity log popup"
              className="h-7 px-2 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
            >
              Activity log
            </button>
          </HealthTooltip>
          <HealthTooltip content="View sent warnings and notes (LIMIT 25, loaded on tap).">
            <button
              type="button"
              onClick={() => void handleToggleSentNotes()}
              aria-expanded={sentNotesOpen}
              aria-label="Open sent notes popup"
              className="h-7 px-2 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Mail className="h-3 w-3" /> Sent notes
            </button>
          </HealthTooltip>
          <HealthTooltip content="Load last 25 daily activity rows on demand.">
            <button
              type="button"
              onClick={() => void handleLoadFeed()}
              aria-label="Open recent activity popup"
              className="h-7 px-2 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Activity className="h-3 w-3" /> Recent activity
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Expanded Body (user list & warnings only; collapsing hides only this) */}
      {open && (
        <div className="p-3 pt-2 border-t border-white/10 space-y-3 text-xs text-white min-w-0">
          {capReached && !monitoringOff && (
            <div className="text-[10px] text-amber-300">Daily check limit reached. Raise it in Settings.</div>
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
                <span className="text-[10px] font-normal text-amber-300/80">Last checked: {formatDateTimeLocal(cached?.asOf)}</span>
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

          {/* One-time temporary password reveal (auto-hides in 60s, never logged) */}
          {tempPwReveal && (
            <div className="rounded-xl bg-amber-950/70 border border-amber-400/50 p-3 space-y-2 text-xs text-amber-100">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black">Temporary password for {tempPwReveal.email} (hides in 60s)</span>
                <button type="button" onClick={() => setTempPwReveal(null)} aria-label="Hide temporary password" className="text-amber-300 hover:text-white cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded bg-slate-950 border border-amber-500/40 font-mono text-sm select-all">
                  {tempPwReveal.value}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(tempPwReveal.value)
                    toast.success("Temporary password copied")
                  }}
                  className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                >
                  Copy
                </button>
              </div>
              <p className="text-[11px]">Share this privately. The user must change it at next sign-in.</p>
            </div>
          )}

          {/* Last receipt quick copy */}
          {lastReceipt && (
            <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/30 px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[10px] text-emerald-200">
              <span>
                {lastReceipt.label || "Sent"} to <strong>{lastReceipt.email}</strong> at {formatDateTimeLocal(lastReceipt.sentAt)}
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

          {/* Collapsible Settings Drawer inside panel (shared component with Dashboard Settings) */}
          {settingsOpen && (
            <div className="rounded-xl bg-slate-950 border border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-emerald-300">Users & Egress Settings</h4>
                <button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close panel settings" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <AdminUsersSettingsFields
                prefs={prefs}
                onChangePrefs={handleDisplayPrefChange}
                settingsRow={settingsRow}
                onChangeSettingsRow={(patch) => void handleSettingChange(patch)}
                egressStats={egressStats}
                lastCheckedAt={cached?.asOf}
                onPrune={() => void handlePrune()}
                onCleanupTestData={() => void handleCleanupTestData()}
                onViewSentNotes={() => void handleToggleSentNotes()}
                onOpenHelp={() => setHelpOpen(true)}
                onOpenInDashboardSettings={() => {
                  const el = document.getElementById("settings-users-egress-admin")
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" })
                  else toast.info("Open Dashboard Settings → Users & Egress (Admin)")
                }}
                compact
              />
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
                const uniqueTopApps = Array.from(
                  new Set((u.top_apps || []).filter((id) => isDisplayableAdminAppId(id)))
                ).slice(0, 3)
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
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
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
                              {u.disabled ? "Disabled" : u.invited ? "Invited" : u.must_change_password ? "Must change password" : status}
                            </span>
                          </button>
                          <UserAppAccessChip
                            summary={getUserAppAccess(u.user_id, {
                              isAdmin: isAdminPanelEmail(u.email),
                              disabledAppIds: u.disabled_app_ids || [],
                            })}
                            notLoaded={!cached}
                            label={`Allowed apps for ${u.email}`}
                          />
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
                        </div>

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
                              aria-label={`Send message to ${u.email}`}
                              className="h-7 px-2 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="h-3 w-3" /> Send message
                            </button>
                          </HealthTooltip>
                        </div>
                      </div>

                      {u.last_warning_at && (
                        <div className="text-[10px] text-amber-200/90">
                          Last warning sent: <strong>{formatDateTimeLocal(u.last_warning_at)}</strong>,{" "}
                          {u.last_warning_read_at ? `Seen ${formatDateTimeLocal(u.last_warning_read_at)}` : "Not seen yet"}
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] text-slate-400">
                        <div>
                          Last sign-in: <strong className="text-slate-200">{formatDateTimeLocal(u.last_sign_in_at)}</strong>
                          {u.last_sign_in_at && prefs.showRelativeHints && <span className="ml-1 text-slate-500">({formatRelativeHint(u.last_sign_in_at)})</span>}
                        </div>
                        <div>Signed up: <strong className="text-slate-200">{formatDateTimeLocal(u.created_at)}</strong></div>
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

                            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 max-h-48 overflow-y-auto">
                              <div className="text-[10px] font-bold text-slate-300 mb-1.5">Most-Used Apps (Last 30 Days)</div>
                              {dedupedApps.length === 0 ? (
                                <div className="text-[10px] text-slate-500">No app opens recorded in the last 30 days.</div>
                              ) : (
                                <div className="space-y-0.5 text-[10px]">
                                  <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-x-2.5 pb-1 border-b border-white/10 text-[9px] font-bold uppercase tracking-wider text-slate-500">
                                    <span>App</span>
                                    <span className="text-right">Opens</span>
                                    <span className="text-right">Edits</span>
                                    <span className="text-right">Last used</span>
                                  </div>
                                  {dedupedApps.map((a) => {
                                    const catalogMatch = APP_ACCESS_CATALOG.find(
                                      (c) => c.id.toLowerCase() === String(a.app_id || "").trim().toLowerCase()
                                    )
                                    const appLabel = catalogMatch ? catalogMatch.label : a.app_id
                                    return (
                                      <div
                                        key={a.app_id}
                                        className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-x-2.5 py-0.5 items-center border-b border-white/[0.04] last:border-b-0"
                                      >
                                        <span className="truncate text-slate-200 font-medium" title={appLabel}>{appLabel}</span>
                                        <span className="text-right text-sky-300 font-bold tabular-nums">{a.opens}</span>
                                        <span className="text-right text-emerald-300 font-bold tabular-nums">{a.writes || 0}</span>
                                        <span className="text-right text-slate-400 tabular-nums shrink-0">{a.last_day || "—"}</span>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">No detailed analytics loaded.</div>
                        )}

                        {/* Per-User App Access Checklist */}
                        <div className="rounded-xl bg-slate-950 border border-cyan-500/25 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <h5 className="text-[11px] font-black text-cyan-300">
                              App access ({getEnabledAppCount(getUserDraftDisabled(u))} of {APP_ACCESS_CATALOG.length})
                            </h5>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setUserDraftDisabled(u.user_id, [])}
                                aria-label={`Enable all apps for ${u.email}`}
                                className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold cursor-pointer"
                              >
                                Enable all
                              </button>
                              <button
                                type="button"
                                onClick={() => setUserDraftDisabled(u.user_id, APP_ACCESS_CATALOG.map((a) => a.id))}
                                aria-label={`Disable all apps for ${u.email}`}
                                className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold cursor-pointer"
                              >
                                Disable all
                              </button>
                              <select
                                aria-label={`Copy app access from another user for ${u.email}`}
                                value={copySourceUserId}
                                onChange={(e) => {
                                  const srcId = e.target.value
                                  setCopySourceUserId("")
                                  const src = rows.find((r) => r.user_id === srcId)
                                  if (src) {
                                    setUserDraftDisabled(u.user_id, [...(src.disabled_app_ids || [])])
                                    toast.info(`Copied access from ${src.email} (click Save to apply)`)
                                  }
                                }}
                                className="h-6 px-1.5 rounded bg-slate-900 border border-slate-700 text-[10px]"
                              >
                                <option value="">Copy from…</option>
                                {rows.filter((r) => r.user_id !== u.user_id).map((r) => (
                                  <option key={r.user_id} value={r.user_id}>{r.email}</option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                            {APP_ACCESS_GROUPS.map((grp) => (
                              <div key={grp} className="space-y-1">
                                <div className="text-[10px] font-bold text-slate-400">{grp}</div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
                                  {APP_ACCESS_CATALOG.filter((a) => a.group === grp).map((app) => {
                                    const draftDisabled = getUserDraftDisabled(u)
                                    const isEnabled = !draftDisabled.includes(app.id)
                                    return (
                                      <label key={app.id} className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-900 border border-slate-800 cursor-pointer text-[10px]">
                                        <input
                                          type="checkbox"
                                          checked={isEnabled}
                                          aria-label={`Allow ${app.label} for ${u.email}`}
                                          onChange={(e) => {
                                            const next = e.target.checked
                                              ? draftDisabled.filter((id) => id !== app.id)
                                              : Array.from(new Set([...draftDisabled, app.id]))
                                            setUserDraftDisabled(u.user_id, next)
                                          }}
                                          className="accent-cyan-500"
                                        />
                                        <span className="truncate">{app.label}</span>
                                        {app.sensitive && (
                                          <span className="px-1 rounded bg-amber-500/20 text-amber-300 text-[9px] shrink-0">Sensitive</span>
                                        )}
                                      </label>
                                    )
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-800">
                            <span className="text-[10px] text-slate-400">
                              Each user&apos;s Vault, Health, and Financial Cards data stays strictly private to them.
                            </span>
                            <button
                              type="button"
                              disabled={savingAccessUserId === u.user_id}
                              onClick={() => void handleSaveUserAppAccess(u)}
                              aria-label={`Save app access for ${u.email}`}
                              className="h-7 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-[10px] font-black text-white cursor-pointer"
                            >
                              {savingAccessUserId === u.user_id ? "Saving..." : "Save app access"}
                            </button>
                          </div>
                        </div>

                        {/* Account Actions & Private Admin Notes */}
                        <div className="rounded-xl bg-slate-950 border border-slate-700 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-slate-400">
                            <h5 className="text-[11px] font-black text-slate-200">Account</h5>
                            <span>
                              Confirmed: <strong className="text-slate-200">{u.confirmed ? "Yes" : "No"}</strong> ·{" "}
                              Provider: <strong className="text-slate-200">{u.provider || "email"}</strong>
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5 text-[10px]">
                            <button
                              type="button"
                              disabled={accountBusyKey === `reset:${u.user_id}`}
                              onClick={() => void handleResetPasswordLink(u)}
                              aria-label={`Send password reset link to ${u.email}`}
                              className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                            >
                              Send reset link
                            </button>
                            <button
                              type="button"
                              disabled={accountBusyKey === `set_temp_password:${u.user_id}`}
                              onClick={() => void handleAccountAction(u, "set_temp_password", `Generate a temporary 16-character password for ${u.email}?`)}
                              aria-label={`Set temporary password for ${u.email}`}
                              className="h-7 px-2 rounded-lg bg-amber-700/80 hover:bg-amber-600 font-bold cursor-pointer"
                            >
                              Set temporary password
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAccountAction(u, "sign_out_everywhere", `Sign out all active sessions for ${u.email}?`)}
                              aria-label={`Sign out ${u.email} everywhere`}
                              className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                            >
                              Sign out everywhere
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleAccountAction(
                                  u,
                                  u.disabled ? "enable_account" : "disable_account",
                                  u.disabled ? `Re-enable account for ${u.email}?` : `Disable account for ${u.email}? Their data is kept.`
                                )
                              }
                              aria-label={u.disabled ? `Enable account for ${u.email}` : `Disable account for ${u.email}`}
                              className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                            >
                              {u.disabled ? "Enable account" : "Disable account"}
                            </button>
                            {!u.confirmed && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleAccountAction(u, "confirm_email", `Manually mark ${u.email} as confirmed?`)}
                                  className="h-7 px-2 rounded-lg bg-emerald-800/80 hover:bg-emerald-700 font-bold cursor-pointer"
                                >
                                  Confirm email manually
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleAccountAction(u, "resend_confirmation", `Resend confirmation email to ${u.email}?`)}
                                  className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                                >
                                  Resend confirmation
                                </button>
                              </>
                            )}
                            {prefs.showDeleteUser && (
                              <button
                                type="button"
                                onClick={() => void handleAccountAction(u, "delete_user", "")}
                                aria-label={`Delete user ${u.email}`}
                                className="h-7 px-2 rounded-lg bg-rose-900/80 hover:bg-rose-800 border border-rose-500/40 text-rose-100 font-bold cursor-pointer"
                              >
                                Delete user
                              </button>
                            )}
                          </div>

                          <div className="space-y-1 pt-1 border-t border-slate-800">
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span>Admin notes (private, max 300 chars)</span>
                              <button
                                type="button"
                                onClick={() => void handleSaveAdminNotes(u)}
                                className="text-blue-400 hover:text-blue-300 font-bold cursor-pointer"
                              >
                                Save notes
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={adminNotesDrafts[u.user_id] ?? u.admin_notes ?? ""}
                              onChange={(e) => setAdminNotesDrafts((prev) => ({ ...prev, [u.user_id]: e.target.value.slice(0, 300) }))}
                              placeholder="Private note about this user (only you can see this)..."
                              aria-label={`Private admin notes for ${u.email}`}
                              className="w-full p-2 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-white"
                            />
                          </div>
                        </div>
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
                                onClick={() => handleOpenWarningComposer(u, "freeform", "test account message")}
                                className="h-6 px-2 rounded bg-blue-700/80 hover:bg-blue-600 text-[10px] font-bold cursor-pointer"
                              >
                                Send message
                              </button>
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

        </div>
      )}

      {/* Invite User Modal (bottom sheet on phone) */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setInviteModalOpen(false)}>
          <form onSubmit={handleInviteUser} onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3 text-xs text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Invite user</h3>
              <button type="button" onClick={() => setInviteModalOpen(false)} aria-label="Close invite modal" className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-[11px] text-slate-400">Sends an invite email so the user chooses their own password.</p>
            <input type="email" required value={inviteEmailInput} onChange={(e) => setInviteEmailInput(e.target.value)} placeholder="user@example.com" aria-label="Invite email" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setInviteModalOpen(false)} className="h-8 px-3 rounded-lg bg-slate-800 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={accountBusyKey === "invite"} className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-black cursor-pointer">{accountBusyKey === "invite" ? "Sending..." : "Send invite"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Create User Modal (bottom sheet on phone) */}
      {createModalOpen && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setCreateModalOpen(false)}>
          <form onSubmit={handleCreateUser} onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3 text-xs text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Create user</h3>
              <button type="button" onClick={() => setCreateModalOpen(false)} aria-label="Close create user modal" className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-[11px] text-slate-400">Creates a confirmed account immediately with a random 16-character temporary password to share privately.</p>
            <input type="email" required value={createEmailInput} onChange={(e) => setCreateEmailInput(e.target.value)} placeholder="user@example.com" aria-label="Create user email" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            <input type="text" value={createFirstNameInput} onChange={(e) => setCreateFirstNameInput(e.target.value)} placeholder="First name (optional)" aria-label="Create user first name" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreateModalOpen(false)} className="h-8 px-3 rounded-lg bg-slate-800 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={accountBusyKey === "create"} className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 font-black cursor-pointer">{accountBusyKey === "create" ? "Creating..." : "Create account"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Activity Log Modal */}
      {auditOpen && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setAuditOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-2 text-xs text-white">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <h3 className="text-sm font-black">Admin activity log (max 50)</h3>
              <button type="button" onClick={() => setAuditOpen(false)} aria-label="Close admin activity log" className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            {auditLoading ? (
              <div className="text-[11px] text-slate-400 py-4">Loading audit log...</div>
            ) : auditRows.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-4">No admin actions recorded yet.</div>
            ) : (
              <div className="space-y-1 text-[10px]">
                {auditRows.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-white/5 flex-wrap">
                    <span className="text-slate-200">
                      <strong>{a.action}</strong> {a.target_email ? `· ${a.target_email}` : ""} {a.detail ? `(${a.detail})` : ""}
                    </span>
                    <span className={a.ok ? "text-emerald-400" : "text-rose-400"}>
                      {formatDateTimeLocal(a.at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sent Notes Modal */}
      {sentNotesOpen && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setSentNotesOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-2 text-xs text-white">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <h3 className="text-sm font-black">Sent notes (max 25)</h3>
              <button type="button" onClick={() => setSentNotesOpen(false)} aria-label="Close sent notes list" className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            {sentNotesLoading ? (
              <div className="text-[11px] text-slate-400 py-4">Loading sent notes...</div>
            ) : sentNotes.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-4">No sent notes recorded yet.</div>
            ) : (
              <div className="space-y-1.5 text-[10px]">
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
                          void navigator.clipboard?.writeText(formatReceiptText({ email: n.to_email, sentAt: n.created_at, kind: n.kind, message: n.message }))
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
        </div>
      )}

      {/* Recent Activity Modal */}
      {feedOpen && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setFeedOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-2 text-xs text-white">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <h3 className="text-sm font-black">Recent activity (max 25)</h3>
              <button type="button" onClick={() => setFeedOpen(false)} aria-label="Close activity feed" className="p-1 text-slate-400 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select aria-label="Filter activity by user" value={feedUserFilter} onChange={(e) => setFeedUserFilter(e.target.value)} className="h-7 px-2 rounded bg-slate-900 border border-slate-700 text-[11px]">
                <option value="">All users</option>
                {rows.map((u) => (
                  <option key={u.user_id} value={u.user_id}>{u.email}</option>
                ))}
              </select>
              <input type="date" aria-label="Filter activity by date" value={feedDayFilter} onChange={(e) => setFeedDayFilter(e.target.value)} className="h-7 px-2 rounded bg-slate-900 border border-slate-700 text-[11px]" />
              <button type="button" onClick={() => void handleLoadFeed()} className="h-7 px-2.5 rounded bg-blue-600 text-[11px] font-bold cursor-pointer">Apply</button>
            </div>
            {feedLoading ? (
              <div className="text-[11px] text-slate-400 py-4">Loading...</div>
            ) : (
              <div className="space-y-1 text-[10px]">
                {feedRows
                  .filter((r) => isDisplayableAdminAppId(r.app_id))
                  .map((r, i) => {
                  const who = rows.find((u) => u.user_id === r.user_id)?.email || r.user_id.slice(0, 8)
                  return (
                    <div key={i} className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                      <span className="text-slate-300 truncate">{who} opened {r.app_id} x{r.opens}</span>
                      <span className="text-slate-400 shrink-0">{r.day} · {formatKb(r.est_egress_kb)}</span>
                    </div>
                  )
                })}
                {feedRows.length === 0 && <div className="text-slate-500 py-4">No rows match filters.</div>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Send Message / Warning / Email Modal */}
      {noteTarget && (
        <div className="fixed inset-0 z-[220] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setNoteTarget(null)}>
          <form
            onSubmit={handleSendNote}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3 text-xs text-white"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black truncate">Send message</h3>
              <button type="button" onClick={() => setNoteTarget(null)} aria-label="Close note composer" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">To (read-only)</span>
                <input
                  readOnly
                  value={noteTarget.email}
                  aria-label="Recipient email"
                  className="w-full h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300"
                />
              </label>
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">Template</span>
                <select
                  aria-label="Message template"
                  value={noteTemplateId}
                  onChange={(e) => {
                    const id = e.target.value
                    setNoteTemplateId(id)
                    const tpl = buildFriendlyWarningTemplates(noteTarget.email).find((t) => t.id === id)
                    if (tpl) {
                      setNoteMessage(tpl.text)
                      setNoteSeverity(tpl.severity)
                      setNoteKind(tpl.kind)
                      setNoteTriggerReason(tpl.label)
                    }
                  }}
                  className="w-full h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  {buildFriendlyWarningTemplates(noteTarget.email).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>{tpl.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">Subject (email)</span>
                <input
                  value={noteSubject}
                  onChange={(e) => setNoteSubject(e.target.value)}
                  aria-label="Email subject"
                  className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
              </label>
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">In-app severity</span>
                <select
                  aria-label="Note severity"
                  value={noteSeverity}
                  onChange={(e) => setNoteSeverity(e.target.value as "info" | "warning" | "important")}
                  className="w-full h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  <option value="warning">Warning (friendly amber)</option>
                  <option value="info">Info (soft blue)</option>
                </select>
              </label>
            </div>

            <textarea
              value={noteMessage}
              onChange={(e) => setNoteMessage(e.target.value)}
              rows={5}
              placeholder="Write a friendly message (500 char limit for in-app note; unlimited for email)..."
              aria-label="Message text"
              className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>{noteMessage.length} chars {noteMessage.length > 500 ? "(in-app note trims to 500)" : "(max 500 for in-app)"}</span>
              <span>Kind: <strong>{noteKind}</strong></span>
            </div>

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

            <p className="text-[10px] text-slate-400">
              The in-app note is sent when you press Send. Email is sent by you from your own email app. Nothing is sent automatically.
            </p>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-800">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(noteMessage)
                    const nowIso = new Date().toISOString()
                    setLastReceipt({ label: "Message copied", email: noteTarget.email, sentAt: nowIso, kind: noteKind, message: noteMessage })
                    toast.success("Message copied")
                  }}
                  aria-label="Copy message"
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="h-3 w-3" /> Copy message
                </button>
                <a
                  href={buildMailtoHref(noteTarget.email, noteSubject, noteMessage)}
                  onClick={() => {
                    const nowIso = new Date().toISOString()
                    const timeStr = new Date(nowIso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
                    setLastReceipt({ label: "Email draft opened", email: noteTarget.email, sentAt: nowIso, kind: noteKind, message: noteMessage })
                    toast.success(`Email draft opened ${timeStr}`)
                  }}
                  aria-label="Open email draft"
                  className="h-8 px-2.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Mail className="h-3 w-3" /> Email this
                </a>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNoteTarget(null)} className="h-8 px-3 rounded-lg bg-slate-800 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={sendingNote || !noteMessage.trim()} className="h-8 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 font-black cursor-pointer">
                  {sendingNote ? "Sending..." : "Send in-app note"}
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
