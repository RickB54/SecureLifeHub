"use client"

import React, { useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronRight, ExternalLink, Info, Mail, RotateCcw, Trash2 } from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import {
  WHY_THESE_NUMBERS_TEXT,
  computePlannedUsersMath,
  formatDateTimeLocal,
  formatKb,
  formatRelativeHint,
  getDefaultAdminDisplayPrefs,
  type AdminDisplayPrefs,
  type AdminPanelSettingsRow,
  type PanelEgressStats,
} from "@/lib/admin-activity-tracker"
import { APP_ACCESS_CATALOG, APP_ACCESS_GROUPS } from "@/lib/user-app-access"
import {
  DEFAULT_ALLOWED_SHOWCASE_DOMAINS,
  getDefaultShowcaseSettings,
  loadShowcaseSettings,
  saveShowcaseSettings,
  type ShowcasePlayerSettings,
} from "@/lib/showcase-media"

function SettingInfoTip({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDocClick)
    window.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDocClick)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <span
      ref={ref}
      className="relative inline-flex items-center shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={`About ${label}`}
        aria-expanded={open}
        className="p-0.5 rounded-full text-slate-400 hover:text-blue-300 focus:text-blue-300 focus:outline-none focus:ring-1 focus:ring-blue-400 cursor-pointer"
      >
        <Info className="h-3 w-3" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute z-50 left-0 top-full mt-1 w-60 max-w-[80vw] rounded-lg bg-slate-950 border border-slate-700 p-2 text-[10px] leading-relaxed text-slate-200 shadow-xl font-normal normal-case tracking-normal"
        >
          {text}
        </span>
      )}
    </span>
  )
}

const SETTING_TIPS = {
  dataLimit:
    "Soft per-user database storage warning limit (recommended: 25 MB). Users approaching this limit show a warning badge; nothing is blocked or deleted.",
  egressLimit:
    "Soft per-user 30-day estimated egress warning limit (recommended: 300 MB). Helps spot heavy report or file re-opening before hitting the 5 GB monthly plan limit.",
  plannedUsers:
    "Expected number of real users for capacity math. Updates the helper lines showing total database and egress share (never affects limits or queries).",
  warnPct:
    "Early egress warning threshold as a percentage of the 30-day limit (default: 50%). Shows a soft notice chip on the user row and header.",
  amberPct:
    "High egress warning threshold (default: 75%). Turns the user's egress bar amber so you know to check in soon.",
  redPct:
    "Critical egress warning threshold (default: 90%). Turns the user's egress bar red so you can send a friendly heads-up.",
  dailyCheckCap:
    "Maximum number of Check now calls allowed per day (1–10, default: 2). Protects Supabase egress by preventing accidental repeated scans.",
  mode:
    "ON-DEMAND (default) makes zero automatic reads until you tap Check now. LIVE runs one summary check on first expand per session (never polls).",
  monitoring:
    "Master switch for usage monitoring. Turning it OFF stops all tracking writes, note checks, and panel reads for everyone.",
  collectUsage:
    "Turns per-app open counts and estimated response-size tracking on or off for all users. Content is never collected.",
  notesEnabled:
    "Turns user note checks and the unread message banner on or off across the app. Existing notes remain stored safely.",
  inactiveDays:
    "Number of days without signing in before a real user is flagged as Inactive (default: 30). Display-only warning; accounts stay active.",
  pruneOldData:
    "Manually deletes daily activity and session rows older than 90 days to keep database size small. Never deletes accounts or app content.",
} as const

const QUICK_TIPS: Array<{ situation: string; setting: string }> = [
  { situation: "Keep Supabase egress as low as possible", setting: "Mode: ON-DEMAND, Daily check cap: 1–2" },
  { situation: "Pause all tracking and note checks immediately", setting: "Monitoring enabled: OFF" },
  { situation: "Stop collecting usage while keeping admin notes on", setting: "Collect usage: OFF (leave Monitoring ON)" },
  { situation: "Plan capacity for more or fewer real users", setting: "Planned users + Reset to recommended" },
  { situation: "Get earlier or later heads-up before limits", setting: "Warn / Amber / Red % (default 50 / 75 / 90)" },
  { situation: "One person legitimately uses more space or data", setting: "Data limit / Egress 30d (per-user or global)" },
  { situation: "Hide test accounts from counts and totals", setting: "Hide test accounts / Include test in totals: OFF" },
  { situation: "Free up old usage history (> 90 days)", setting: "Prune old data now" },
]

export function AdminUsersSettingsFields({
  prefs,
  onChangePrefs,
  settingsRow,
  onChangeSettingsRow,
  egressStats,
  lastCheckedAt,
  onPrune,
  onCleanupTestData,
  onViewSentNotes,
  onOpenInDashboardSettings,
  onOpenHelp,
  expandAllSignal,
  compact = false,
}: {
  prefs: AdminDisplayPrefs
  onChangePrefs: (next: AdminDisplayPrefs) => void
  settingsRow: AdminPanelSettingsRow | null
  onChangeSettingsRow?: (patch: Partial<AdminPanelSettingsRow>) => void
  egressStats: PanelEgressStats
  lastCheckedAt?: string | null
  onPrune?: () => void
  onCleanupTestData?: () => void
  onViewSentNotes?: () => void
  onOpenInDashboardSettings?: () => void
  onOpenHelp?: () => void
  expandAllSignal?: { seq: number; expand: boolean } | null
  compact?: boolean
}) {
  const [whyOpen, setWhyOpen] = useState(false)
  const [tipsOpen, setTipsOpen] = useState(false)
  const [showcaseCfg, setShowcaseCfg] = useState<ShowcasePlayerSettings>(() => loadShowcaseSettings())
  const [domainsDraft, setDomainsDraft] = useState<string>(() =>
    (loadShowcaseSettings().allowedDomains || DEFAULT_ALLOWED_SHOWCASE_DOMAINS).join(", ")
  )
  const updateShowcaseCfg = (patch: Partial<ShowcasePlayerSettings>) => {
    const next: ShowcasePlayerSettings = { ...showcaseCfg, ...patch }
    saveShowcaseSettings(next)
    setShowcaseCfg(next)
  }
  useEffect(() => {
    if (!expandAllSignal || expandAllSignal.seq === 0) return
    setTipsOpen(expandAllSignal.expand)
    setWhyOpen(expandAllSignal.expand)
  }, [expandAllSignal?.seq, expandAllSignal?.expand])
  const math = computePlannedUsersMath(prefs.plannedUsers, prefs.softLimitDataMb, prefs.softLimitEgressMb)

  const handleResetRecommended = () => {
    const def = getDefaultAdminDisplayPrefs()
    onChangePrefs({
      ...prefs,
      softLimitDataMb: def.softLimitDataMb,
      softLimitEgressMb: def.softLimitEgressMb,
      plannedUsers: def.plannedUsers,
      egressWarnPct: def.egressWarnPct,
      egressAmberPct: def.egressAmberPct,
      egressRedPct: def.egressRedPct,
      warnPct: def.warnPct,
      limitsMigratedV2: true,
    })
  }

  return (
    <div className={`space-y-3 text-[11px] text-white ${compact ? "" : "p-1"}`}>
      {/* Quick tips card (collapsible, static text only, zero network requests) */}
      <div className="rounded-xl bg-blue-950/35 border border-blue-500/25 overflow-hidden">
        <button
          type="button"
          onClick={() => setTipsOpen((v) => !v)}
          aria-expanded={tipsOpen}
          className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left text-[11px] font-bold text-blue-200 hover:bg-blue-900/20 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            {tipsOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Quick tips: which setting should I change?
          </span>
          <span className="text-[10px] font-normal text-blue-300/80">{tipsOpen ? "Hide" : "Show"}</span>
        </button>
        {tipsOpen && (
          <div className="px-2.5 pb-2.5 pt-1 border-t border-blue-500/20 space-y-2 text-[10px]">
            <ul className="space-y-1 text-slate-300">
              {QUICK_TIPS.map((tip, i) => (
                <li key={i} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 py-0.5 border-b border-white/5 last:border-b-0">
                  <span>{tip.situation}</span>
                  <span className="font-bold text-blue-200 shrink-0">→ {tip.setting}</span>
                </li>
              ))}
            </ul>
            {onOpenHelp && (
              <button
                type="button"
                onClick={onOpenHelp}
                className="text-[10px] font-bold text-blue-300 hover:text-blue-200 underline cursor-pointer"
              >
                Open full Admin Panel Help
              </button>
            )}
          </div>
        )}
      </div>

      {/* Summary line */}
      <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
        <span>
          Limits: <strong>{prefs.softLimitDataMb} MB</strong> / <strong>{prefs.softLimitEgressMb} MB</strong> ·{" "}
          Mode: <strong className="uppercase">{settingsRow?.mode || "on_demand"}</strong> ·{" "}
          Checks today: <strong>{settingsRow?.checks_today ?? 0} / {settingsRow?.daily_check_cap ?? 2}</strong>
        </span>
        <span>
          Last checked: <strong>{formatDateTimeLocal(lastCheckedAt)}</strong>
          {lastCheckedAt && prefs.showRelativeHints && (
            <span className="text-slate-500 ml-1">({formatRelativeHint(lastCheckedAt)})</span>
          )}
        </span>
      </div>

      {/* Group A: Limits & warnings */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h5 className="font-black uppercase tracking-wider text-emerald-300 text-[10px]">Limits & warnings</h5>
          <HealthTooltip content="Reset limits and thresholds to recommended defaults (25 MB data, 300 MB egress, 50/75/90% warnings, 10 planned users).">
            <button
              type="button"
              onClick={handleResetRecommended}
              aria-label="Reset limits to recommended defaults"
              className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset to recommended
            </button>
          </HealthTooltip>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
              Data limit (MB)
              <SettingInfoTip label="Data limit (MB)" text={SETTING_TIPS.dataLimit} />
            </span>
            <input
              type="number"
              min={5}
              max={500}
              aria-label="Global data soft limit MB"
              value={prefs.softLimitDataMb}
              onChange={(e) => onChangePrefs({ ...prefs, softLimitDataMb: Math.max(5, Number(e.target.value || 25)) })}
              className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
              Egress 30d (MB)
              <SettingInfoTip label="Egress 30d (MB)" text={SETTING_TIPS.egressLimit} />
            </span>
            <input
              type="number"
              min={10}
              max={50000}
              aria-label="Global egress soft limit MB"
              value={prefs.softLimitEgressMb}
              onChange={(e) => onChangePrefs({ ...prefs, softLimitEgressMb: Math.max(10, Number(e.target.value || 300)) })}
              className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
              Planned users
              <SettingInfoTip label="Planned users" text={SETTING_TIPS.plannedUsers} />
            </span>
            <input
              type="number"
              min={1}
              max={100}
              aria-label="Planned real users"
              value={prefs.plannedUsers}
              onChange={(e) => onChangePrefs({ ...prefs, plannedUsers: Math.max(1, Number(e.target.value || 10)) })}
              className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
              Warn (%)
              <SettingInfoTip label="Warn (%)" text={SETTING_TIPS.warnPct} />
            </span>
            <input
              type="number"
              min={10}
              max={95}
              aria-label="Egress warning threshold"
              value={prefs.egressWarnPct}
              onChange={(e) => onChangePrefs({ ...prefs, egressWarnPct: Math.min(95, Math.max(10, Number(e.target.value || 50))) })}
              className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
              Amber (%)
              <SettingInfoTip label="Amber (%)" text={SETTING_TIPS.amberPct} />
            </span>
            <input
              type="number"
              min={20}
              max={99}
              aria-label="Egress amber threshold"
              value={prefs.egressAmberPct}
              onChange={(e) => onChangePrefs({ ...prefs, egressAmberPct: Math.min(99, Math.max(20, Number(e.target.value || 75))) })}
              className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
              Red (%)
              <SettingInfoTip label="Red (%)" text={SETTING_TIPS.redPct} />
            </span>
            <input
              type="number"
              min={30}
              max={100}
              aria-label="Egress red threshold"
              value={prefs.egressRedPct}
              onChange={(e) => onChangePrefs({ ...prefs, egressRedPct: Math.min(100, Math.max(30, Number(e.target.value || 90))) })}
              className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
        </div>

        <div className="text-[10px] text-slate-300 space-y-0.5 pt-1">
          <div>{math.dbLine}</div>
          <div>{math.egressLine}</div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setWhyOpen((v) => !v)}
            aria-expanded={whyOpen}
            className="text-[10px] font-bold text-blue-300 hover:text-blue-200 inline-flex items-center gap-1 cursor-pointer"
          >
            {whyOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            Why these numbers?
          </button>
          {whyOpen && (
            <p className="mt-1.5 p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[10px] leading-relaxed text-slate-300">
              {WHY_THESE_NUMBERS_TEXT}
            </p>
          )}
        </div>
      </div>

      {/* Group B: Monitoring & checks */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <h5 className="font-black uppercase tracking-wider text-blue-300 text-[10px]">Monitoring & checks</h5>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {settingsRow && onChangeSettingsRow ? (
            <>
              <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  Monitoring enabled
                  <SettingInfoTip label="Monitoring enabled" text={SETTING_TIPS.monitoring} />
                </span>
                <input
                  type="checkbox"
                  aria-label="Monitoring master switch"
                  checked={settingsRow.monitoring_enabled}
                  onChange={(e) => onChangeSettingsRow({ monitoring_enabled: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                <span className="inline-flex items-center gap-1">
                  Mode
                  <SettingInfoTip label="Mode" text={SETTING_TIPS.mode} />
                </span>
                <select
                  aria-label="Monitoring mode"
                  value={settingsRow.mode}
                  onChange={(e) => onChangeSettingsRow({ mode: e.target.value as "on_demand" | "live" })}
                  className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="on_demand">ON-DEMAND</option>
                  <option value="live">LIVE</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                <span className="inline-flex items-center gap-1">
                  Daily check cap
                  <SettingInfoTip label="Daily check cap" text={SETTING_TIPS.dailyCheckCap} />
                </span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  aria-label="Daily check cap"
                  value={settingsRow.daily_check_cap}
                  onChange={(e) => onChangeSettingsRow({ daily_check_cap: Math.min(10, Math.max(1, Number(e.target.value || 2))) })}
                  className="w-14 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  Collect usage
                  <SettingInfoTip label="Collect usage" text={SETTING_TIPS.collectUsage} />
                </span>
                <input
                  type="checkbox"
                  aria-label="Collect usage from users"
                  checked={settingsRow.collect_usage}
                  onChange={(e) => onChangeSettingsRow({ collect_usage: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  Notes enabled
                  <SettingInfoTip label="Notes enabled" text={SETTING_TIPS.notesEnabled} />
                </span>
                <input
                  type="checkbox"
                  aria-label="Enable user notes"
                  checked={settingsRow.notes_enabled}
                  onChange={(e) => onChangeSettingsRow({ notes_enabled: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>
            </>
          ) : (
            <div className="sm:col-span-2 text-[10px] text-slate-400 p-2 rounded-lg bg-slate-900 border border-slate-800">
              Tap Check now in the Users Panel to load live database switches.
            </div>
          )}
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span className="inline-flex items-center gap-1">
              Inactive (days)
              <SettingInfoTip label="Inactive (days)" text={SETTING_TIPS.inactiveDays} />
            </span>
            <input
              type="number"
              min={7}
              max={365}
              aria-label="Inactive days threshold"
              value={prefs.inactiveDays}
              onChange={(e) => onChangePrefs({ ...prefs, inactiveDays: Math.max(7, Number(e.target.value || 30)) })}
              className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-slate-400 pt-1">
          <span>
            Last prune: <strong className="text-slate-200">{formatDateTimeLocal(prefs.lastPruneAt)}</strong>
          </span>
          {onPrune && (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={onPrune}
                aria-label="Prune activity data older than 90 days"
                className="h-7 px-2.5 rounded-lg bg-rose-950/60 border border-rose-500/30 text-rose-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" /> Prune old data now
              </button>
              <SettingInfoTip label="Prune old data now" text={SETTING_TIPS.pruneOldData} />
            </span>
          )}
        </div>
      </div>

      {/* Group C: Test accounts */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <h5 className="font-black uppercase tracking-wider text-amber-300 text-[10px]">Test accounts</h5>
        <div className="text-[10px] text-slate-400">
          Auto-flagged domains/keywords: <code>example.com</code>, <code>test.com</code>, <code>invalid</code>, <code>test</code>, <code>synthetic</code>, <code>demo</code>.
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              aria-label="Hide test accounts"
              checked={prefs.hideTestAccounts}
              onChange={(e) => onChangePrefs({ ...prefs, hideTestAccounts: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>Hide test accounts</span>
          </label>
          <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              aria-label="Include test accounts in totals"
              checked={prefs.includeTestInTotals}
              onChange={(e) => onChangePrefs({ ...prefs, includeTestInTotals: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>Include test accounts in totals</span>
          </label>
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-slate-400">
          <span>
            Last cleanup: <strong className="text-slate-200">{formatDateTimeLocal(prefs.lastCleanupAt)}</strong>
          </span>
          {onCleanupTestData && (
            <HealthTooltip content="Delete usage rows belonging only to users flagged as test.">
              <button
                type="button"
                onClick={onCleanupTestData}
                aria-label="Clean up test account data"
                className="h-7 px-2.5 rounded-lg bg-amber-950/60 border border-amber-500/30 text-amber-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" /> Clean up test data
              </button>
            </HealthTooltip>
          )}
        </div>
      </div>

      {/* Group D: Messages */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <h5 className="font-black uppercase tracking-wider text-indigo-300 text-[10px]">Messages</h5>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <HealthTooltip content="Default subject line used for Email this (mailto:) drafts.">
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">Default email subject</span>
              <input
                type="text"
                aria-label="Default mailto subject"
                value={prefs.mailtoSubject}
                onChange={(e) => onChangePrefs({ ...prefs, mailtoSubject: e.target.value })}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
          </HealthTooltip>
          <div className="flex flex-col gap-1.5 justify-center">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                aria-label="Enable 7-day repeat guard for warnings"
                checked={prefs.repeatGuardEnabled}
                onChange={(e) => onChangePrefs({ ...prefs, repeatGuardEnabled: e.target.checked })}
                className="accent-emerald-500"
              />
              <span>7-day repeat guard (warnings only)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                aria-label="Default copy in my Notifications"
                checked={prefs.defaultNotifyAdmin}
                onChange={(e) => onChangePrefs({ ...prefs, defaultNotifyAdmin: e.target.checked })}
                className="accent-emerald-500"
              />
              <span>Also keep a copy in my Notifications (default)</span>
            </label>
          </div>
        </div>
        <p className="text-[10px] text-slate-400">Messages are sent only when you press Send.</p>
      </div>

      {/* Group E: Display */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <h5 className="font-black uppercase tracking-wider text-slate-300 text-[10px]">Display</h5>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              aria-label="Show relative time hints"
              checked={prefs.showRelativeHints}
              onChange={(e) => onChangePrefs({ ...prefs, showRelativeHints: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>Show relative hints (&quot;2h ago&quot;)</span>
          </label>
          <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              aria-label="Start Users panel collapsed"
              checked={prefs.defaultCollapsed}
              onChange={(e) => onChangePrefs({ ...prefs, defaultCollapsed: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>Start panel collapsed</span>
          </label>
        </div>
      </div>

      {/* Group F: App access default for new users */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h5 className="font-black uppercase tracking-wider text-cyan-300 text-[10px]">App access (new users default)</h5>
          <select
            aria-label="Default apps for new users"
            value={prefs.newUserDefaultMode}
            onChange={(e) => onChangePrefs({ ...prefs, newUserDefaultMode: e.target.value as "all" | "selected" })}
            className="h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white text-[10px]"
          >
            <option value="all">New users get: All apps</option>
            <option value="selected">New users get: Only the apps checked</option>
          </select>
        </div>
        {prefs.newUserDefaultMode === "selected" && (
          <div className="space-y-2">
            {APP_ACCESS_GROUPS.map((grp) => (
              <div key={grp} className="space-y-1">
                <div className="text-[10px] font-bold text-slate-400">{grp}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
                  {APP_ACCESS_CATALOG.filter((a) => a.group === grp).map((app) => {
                    const checked = prefs.newUserAllowedAppIds.includes(app.id)
                    return (
                      <label key={app.id} className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-900 border border-slate-800 cursor-pointer text-[10px]">
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Default allow ${app.label}`}
                          onChange={(e) => {
                            const nextIds = e.target.checked
                              ? Array.from(new Set([...prefs.newUserAllowedAppIds, app.id]))
                              : prefs.newUserAllowedAppIds.filter((id) => id !== app.id)
                            onChangePrefs({ ...prefs, newUserAllowedAppIds: nextIds })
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
            <p className="text-[10px] text-slate-400">
              Sensitive apps (Vault, Health Hub, Financial Cards) always keep each user&apos;s data private to them.
            </p>
          </div>
        )}
      </div>

      {/* Group G: Accounts */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <h5 className="font-black uppercase tracking-wider text-rose-300 text-[10px]">Accounts</h5>
        <div className="flex flex-wrap gap-2">
          <HealthTooltip content="When enabled, temporary passwords force the user to choose a new password at next sign-in.">
            <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                aria-label="Require password change after temporary password"
                checked={prefs.requirePasswordChangeOnTemp}
                onChange={(e) => onChangePrefs({ ...prefs, requirePasswordChangeOnTemp: e.target.checked })}
                className="accent-rose-500"
              />
              <span>Require password change after temporary password</span>
            </label>
          </HealthTooltip>
          <HealthTooltip content="Show the Delete user danger-zone button inside expanded user rows (default OFF).">
            <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                aria-label="Show Delete user button"
                checked={prefs.showDeleteUser}
                onChange={(e) => onChangePrefs({ ...prefs, showDeleteUser: e.target.checked })}
                className="accent-rose-500"
              />
              <span>Show Delete user</span>
            </label>
          </HealthTooltip>
          <HealthTooltip content="Allow inviting new users by email from the Users panel.">
            <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                aria-label="Allow inviting new users"
                checked={prefs.allowInvites}
                onChange={(e) => onChangePrefs({ ...prefs, allowInvites: e.target.checked })}
                className="accent-emerald-500"
              />
              <span>Allow invites</span>
            </label>
          </HealthTooltip>
        </div>
      </div>

      {/* Group H: Memories & Paintings setup */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h5 className="font-black uppercase tracking-wider text-cyan-300 text-[10px]">
            Memories &amp; Paintings setup
          </h5>
          <button
            type="button"
            onClick={() => {
              const reset = getDefaultShowcaseSettings()
              saveShowcaseSettings(reset)
              setShowcaseCfg(reset)
              setDomainsDraft(reset.allowedDomains.join(", "))
            }}
            className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Reset player defaults
          </button>
        </div>
        <p className="text-[10px] text-slate-400">
          Zero Supabase media egress: playback &amp; thumbnails load directly from Google only when tapped. Memories defaults to Admin only; Paintings defaults to View only for new users.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Autoplay on open</span>
            <input
              type="checkbox"
              aria-label="Showcase autoplay"
              checked={showcaseCfg.autoplay}
              onChange={(e) => updateShowcaseCfg({ autoplay: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Start muted</span>
            <input
              type="checkbox"
              aria-label="Showcase start muted"
              checked={showcaseCfg.mute}
              onChange={(e) => updateShowcaseCfg({ mute: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>YouTube nocookie</span>
            <input
              type="checkbox"
              aria-label="Use youtube-nocookie.com"
              checked={showcaseCfg.nocookie}
              onChange={(e) => updateShowcaseCfg({ nocookie: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Thumbnail quality</span>
            <select
              aria-label="Showcase thumbnail quality"
              value={showcaseCfg.thumbQuality}
              onChange={(e) =>
                updateShowcaseCfg({ thumbQuality: e.target.value as ShowcasePlayerSettings["thumbQuality"] })
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="mqdefault">Medium (mqdefault)</option>
              <option value="hqdefault">High (hqdefault)</option>
              <option value="sddefault">SD (sddefault)</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Items per page</span>
            <input
              type="number"
              min={8}
              max={60}
              aria-label="Showcase items per page"
              value={showcaseCfg.itemsPerPage}
              onChange={(e) =>
                updateShowcaseCfg({ itemsPerPage: Math.min(60, Math.max(8, Number(e.target.value || 24))) })
              }
              className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Slideshow (sec)</span>
            <input
              type="number"
              min={3}
              max={120}
              aria-label="Slideshow auto-advance seconds"
              value={showcaseCfg.slideshowSeconds}
              onChange={(e) =>
                updateShowcaseCfg({ slideshowSeconds: Math.min(120, Math.max(3, Number(e.target.value || 8))) })
              }
              className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Loop slideshow</span>
            <input
              type="checkbox"
              aria-label="Loop slideshow"
              checked={showcaseCfg.slideshowLoop}
              onChange={(e) => updateShowcaseCfg({ slideshowLoop: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-[10px] text-slate-400">Allowed domains whitelist (comma-separated)</span>
          <div className="flex gap-1.5">
            <input
              type="text"
              aria-label="Allowed showcase domains"
              value={domainsDraft}
              onChange={(e) => setDomainsDraft(e.target.value)}
              onBlur={() => {
                const parsed = domainsDraft
                  .split(/[\s,]+/)
                  .map((s) => s.trim().toLowerCase())
                  .filter(Boolean)
                if (parsed.length > 0) updateShowcaseCfg({ allowedDomains: parsed })
              }}
              className="flex-1 h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white text-[10px]"
            />
          </div>
        </label>
      </div>

      {/* Footer shortcuts */}
      <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-800 text-[10px] text-slate-400">
        <span>
          Est. panel egress: {formatKb(egressStats.dayBytes / 1024)} today / {formatKb(egressStats.monthBytes / 1024)} month
        </span>
        <div className="flex items-center gap-1.5 flex-wrap">
          {onViewSentNotes && (
            <button
              type="button"
              onClick={onViewSentNotes}
              className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Mail className="h-3 w-3" /> View sent notes
            </button>
          )}
          {onOpenInDashboardSettings && (
            <button
              type="button"
              onClick={onOpenInDashboardSettings}
              className="h-7 px-2.5 rounded-lg bg-blue-900/60 hover:bg-blue-800/70 text-blue-200 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" /> Open in Dashboard Settings
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
