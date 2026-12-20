"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  KeyRound,
  Settings,
  Shield,
  Users,
  Activity,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { AdminEgressBar } from "@/components/dashboard/AdminEgressBar"
import { AdminUsersPanel } from "@/components/dashboard/AdminUsersPanel"
import { AdminUsersSettingsFields } from "@/components/dashboard/AdminUsersSettingsFields"
import { AdminHelpPanel } from "@/components/dashboard/AdminHelpPanel"
import { AdminAppAccessControl } from "@/components/settings/admin-app-access-control"
import { SupabaseEgressSection } from "@/components/settings/SupabaseEgressSection"
import {
  ADMIN_DISPLAY_PREFS_EVENT,
  getDefaultAdminDisplayPrefs,
  isAdminPanelEmail,
  loadAdminDisplayPrefs,
  loadCachedAdminSummary,
  loadPanelEgressStats,
  saveAdminDisplayPrefs,
  type AdminDisplayPrefs,
} from "@/lib/admin-activity-tracker"

type AdminSectionKey = "users" | "usersSettings" | "egressSettings" | "appAccess" | "help"

function CollapsibleAdminSection({
  title,
  icon,
  open,
  onToggle,
  children,
}: {
  title: string
  icon: React.ReactNode
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <section className="rounded-2xl bg-slate-900/75 border border-white/10 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] cursor-pointer"
      >
        <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-100">
          {open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
          {icon}
          <span>{title}</span>
        </span>
        <span className="text-[10px] font-semibold text-slate-400">{open ? "Collapse" : "Expand"}</span>
      </button>
      {open && <div className="p-3 sm:p-4 border-t border-white/10">{children}</div>}
    </section>
  )
}

export default function AdminPage() {
  const { user, loading } = useAuth()
  const isAdmin = isAdminPanelEmail(user?.email)

  // All sections collapsed by default (zero automatic queries on open)
  const [open, setOpen] = useState<Record<AdminSectionKey, boolean>>({
    users: false,
    usersSettings: false,
    egressSettings: false,
    appAccess: false,
    help: false,
  })
  const [helpOpen, setHelpOpen] = useState(false)
  const [prefs, setPrefs] = useState<AdminDisplayPrefs>(() => getDefaultAdminDisplayPrefs())
  const [lastChecked, setLastChecked] = useState<string | null>(null)
  const [egressStats, setEgressStats] = useState(() => loadPanelEgressStats())

  useEffect(() => {
    if (!isAdmin) return
    setPrefs(loadAdminDisplayPrefs())
    setLastChecked(loadCachedAdminSummary()?.asOf || null)
    setEgressStats(loadPanelEgressStats())
    const onChanged = (e: Event) => {
      const d = (e as CustomEvent<AdminDisplayPrefs>).detail
      if (d) setPrefs(d)
    }
    window.addEventListener(ADMIN_DISPLAY_PREFS_EVENT, onChanged)
    return () => window.removeEventListener(ADMIN_DISPLAY_PREFS_EVENT, onChanged)
  }, [isAdmin])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0d14] text-slate-400 flex items-center justify-center p-6 text-sm">
        Checking access...
      </div>
    )
  }

  // Non-admins never see admin tools or data
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-[#0a0d14] text-white flex flex-col items-center justify-center p-6 text-center space-y-3">
        <Shield className="h-10 w-10 text-slate-500" />
        <h1 className="text-lg font-black">Admin access required</h1>
        <p className="text-xs text-slate-400">This page is available only to the site administrator.</p>
        <Link
          href="/"
          className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
        </Link>
      </div>
    )
  }

  const toggle = (key: AdminSectionKey) => setOpen((p) => ({ ...p, [key]: !p[key] }))

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white">
      <div className="max-w-6xl mx-auto p-3 sm:p-6 space-y-4">
        {/* Page Header */}
        <header className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/"
              aria-label="Back to Dashboard"
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="h-5 w-5 text-emerald-400 shrink-0" />
              <h1 className="text-lg sm:text-xl font-black tracking-tight truncate">Admin</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="Open Admin Panel Help"
            className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="h-4 w-4 text-blue-400" />
            <span>Admin Help</span>
          </button>
        </header>

        {/* Same Egress bar at the top of the Admin page */}
        <AdminEgressBar onOpenSettings={() => setOpen((p) => ({ ...p, egressSettings: true }))} />

        {/* Collapsible Sections (all collapsed by default, reusing existing components) */}
        <div className="space-y-3">
          <CollapsibleAdminSection
            title="Users Panel (Check now, Invite, Create, Activity log, Sent notes, Recent activity, Test accounts)"
            icon={<Users className="h-4 w-4 text-emerald-400" />}
            open={open.users}
            onToggle={() => toggle("users")}
          >
            <AdminUsersPanel userEmail={user.email} />
          </CollapsibleAdminSection>

          <CollapsibleAdminSection
            title="Users & Egress Settings (Quick Tips & tooltips)"
            icon={<Settings className="h-4 w-4 text-blue-400" />}
            open={open.usersSettings}
            onToggle={() => toggle("usersSettings")}
          >
            <AdminUsersSettingsFields
              prefs={prefs}
              onChangePrefs={(next) => {
                setPrefs(next)
                saveAdminDisplayPrefs(next)
              }}
              settingsRow={null}
              egressStats={egressStats}
              lastCheckedAt={lastChecked}
              onOpenHelp={() => setHelpOpen(true)}
            />
          </CollapsibleAdminSection>

          <CollapsibleAdminSection
            title="Supabase Egress Settings"
            icon={<Activity className="h-4 w-4 text-cyan-400" />}
            open={open.egressSettings}
            onToggle={() => toggle("egressSettings")}
          >
            <SupabaseEgressSection />
          </CollapsibleAdminSection>

          <CollapsibleAdminSection
            title="App Access Control"
            icon={<KeyRound className="h-4 w-4 text-amber-400" />}
            open={open.appAccess}
            onToggle={() => toggle("appAccess")}
          >
            <AdminAppAccessControl isOpen={open.appAccess} />
          </CollapsibleAdminSection>

          <CollapsibleAdminSection
            title="Admin Panel Help"
            icon={<HelpCircle className="h-4 w-4 text-indigo-400" />}
            open={open.help}
            onToggle={() => toggle("help")}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-300">
              <p>Open the full Admin Panel Help guide covering privacy, ON-DEMAND egress rules, account actions, and limits.</p>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
              >
                Open Admin Panel Help
              </button>
            </div>
          </CollapsibleAdminSection>
        </div>

        <AdminHelpPanel open={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>
    </div>
  )
}
