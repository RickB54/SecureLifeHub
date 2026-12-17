"use client"

import dynamic from "next/dynamic"
import { Activity, BookOpen } from "lucide-react"
import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import SyncStatusIndicator from "./sync/SyncStatusIndicator"
import { ExternalAppShell, type ExternalAppPageItem } from "@/components/shared/ExternalAppShell"
import { readExternalAppEntry, writeDashboardAppSummary } from "@/lib/external-app-settings"
import { getActiveLocalItem } from "@/lib/user-storage"
import { useAuth } from "@/components/auth-provider"
import { checkIsSlhAdmin } from "@/lib/slh-app-map-api"
import SlhAppMapTab from "./SlhAppMapTab"

// Dynamic import with ssr:false — the journal uses localStorage, window, Web Speech API
const AppDevJournalInner = dynamic(
  () => import("./AppDevJournalInner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-full bg-[#121212]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    ),
  }
)

interface AppDevJournalShellProps {
  setActivePage?: (page: string) => void
  theme?: string
  initialOpenTracker?: boolean
  onOpenHelp?: (targetId?: string) => void
}

const JOURNAL_PAGES: ExternalAppPageItem[] = [
  { id: "home", label: "Home", groupId: "journal", groupLabel: "App Dev Journal", keywords: ["home", "projects", "apps"], lockedVisible: true },
  { id: "ag-tracker", label: "AG Account Tracker", groupId: "journal", groupLabel: "App Dev Journal", keywords: ["ag", "tracker", "accounts", "quota"] },
  { id: "favorites", label: "Favorites", groupId: "journal", groupLabel: "App Dev Journal", keywords: ["favorites", "starred"] },
  { id: "hidden", label: "Hidden", groupId: "journal", groupLabel: "App Dev Journal", keywords: ["hidden", "archived"] },
  { id: "slh-apps", label: "SLH Apps", groupId: "journal", groupLabel: "App Dev Journal", keywords: ["slh", "secure life hub"] },
  { id: "todo", label: "To-Do", groupId: "journal", groupLabel: "App Dev Journal", keywords: ["todo", "tasks"] },
  { id: "ideas", label: "Ideas", groupId: "journal", groupLabel: "App Dev Journal", keywords: ["ideas", "backlog"] },
  { id: "paid-services", label: "Paid Accounts & Services", groupId: "tools", groupLabel: "Tools & Data", keywords: ["paid", "subscriptions", "services", "billing"] },
  { id: "import-export", label: "Import / Export", groupId: "tools", groupLabel: "Tools & Data", keywords: ["import", "export", "backup", "json"] },
  { id: "settings", label: "Settings", groupId: "tools", groupLabel: "Tools & Data", keywords: ["settings", "preferences"], lockedVisible: true },
]

const TRACKER_PAGES: ExternalAppPageItem[] = [
  { id: "ag-tracker", label: "AG Account Tracker", groupId: "tracker", groupLabel: "AG Account Tracker", keywords: ["tracker", "accounts", "agents", "usage"], lockedVisible: true },
  { id: "journal-home", label: "Open App Dev Journal", groupId: "tracker", groupLabel: "AG Account Tracker", keywords: ["journal", "projects"] },
]

export default function AppDevJournalShell({
  setActivePage,
  theme,
  initialOpenTracker = false,
  onOpenHelp,
}: AppDevJournalShellProps) {
  const router = useRouter()
  const { user } = useAuth()
  const [isTrackerOpen, setIsTrackerOpen] = useState(Boolean(initialOpenTracker))
  const [activeSubPage, setActiveSubPage] = useState<string>(initialOpenTracker ? "ag-tracker" : "home")
  const [isSlhAdmin, setIsSlhAdmin] = useState(false)

  useEffect(() => {
    let active = true
    if (!user?.id) {
      setIsSlhAdmin(false)
      return
    }
    void checkIsSlhAdmin(user.id).then((ok) => {
      if (!active) return
      setIsSlhAdmin(ok)
      if (!ok) {
        setActiveSubPage((cur) => (cur === "slh-app-map" ? "home" : cur))
      }
    })
    return () => {
      active = false
    }
  }, [user?.id])

  const visibleJournalPages = useMemo<ExternalAppPageItem[]>(() => {
    if (!isSlhAdmin) return JOURNAL_PAGES
    return [
      ...JOURNAL_PAGES.slice(0, 5),
      {
        id: "slh-app-map",
        label: "SLH App Map",
        groupId: "journal",
        groupLabel: "App Dev Journal",
        keywords: ["slh", "app map", "registry", "architecture", "admin"],
      },
      ...JOURNAL_PAGES.slice(5),
    ]
  }, [isSlhAdmin])

  useEffect(() => {
    if (initialOpenTracker) {
      setIsTrackerOpen(true)
      setActiveSubPage("ag-tracker")
    }
  }, [initialOpenTracker])

  // Cache lightweight per-device summary for Dashboard quick-view tiles (user-scoped, zero Supabase queries)
  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const raw = getActiveLocalItem("projects")
      if (raw) {
        const parsed = JSON.parse(raw)
        const apps = Array.isArray(parsed) ? parsed : []
        const slhCount = apps.filter((a: any) => a?.isSlhApp || a?.isSLHApp).length
        writeDashboardAppSummary("app-dev-journal", {
          count: apps.length,
          badge: `${apps.length} APPS`,
          lines: [
            `${apps.length} project(s) tracked`,
            `${slhCount} SLH-flagged app(s)`,
            "Tap to view recent requests & paid services",
          ],
        })
      }
      const agRaw = getActiveLocalItem("slh-ag-account-tracker-v1")
      if (agRaw) {
        const agParsed = JSON.parse(agRaw)
        const activeTracker = Array.isArray(agParsed?.trackers) ? agParsed.trackers[0] : null
        const count = Array.isArray(activeTracker?.rows) ? activeTracker.rows.length : 0
        writeDashboardAppSummary("ag-tracker", {
          count,
          badge: `${count} ACCTS`,
          lines: [`${count} tracked account(s)`, "Local status synced", "Tap to inspect quotas & paid services"],
        })
      }
    } catch {}
  }, [isTrackerOpen])

  useEffect(() => {
    if (typeof window === "undefined") return
    const handleTrackerChange = (e: any) => {
      if (typeof e.detail?.isOpen === "boolean") {
        setIsTrackerOpen(e.detail.isOpen)
        setActiveSubPage(e.detail.isOpen ? "ag-tracker" : "home")
      }
    }
    const handleTrackerOpen = () => {
      setIsTrackerOpen(true)
      setActiveSubPage("ag-tracker")
    }
    const handleTrackerClose = () => {
      setIsTrackerOpen(false)
      setActiveSubPage("home")
    }

    window.addEventListener("slh_tracker_state_changed", handleTrackerChange)
    window.addEventListener("slh_open_ag_tracker", handleTrackerOpen)
    window.addEventListener("slh_close_ag_tracker", handleTrackerClose)
    return () => {
      window.removeEventListener("slh_tracker_state_changed", handleTrackerChange)
      window.removeEventListener("slh_open_ag_tracker", handleTrackerOpen)
      window.removeEventListener("slh_close_ag_tracker", handleTrackerClose)
    }
  }, [])

  const appId = initialOpenTracker ? "ag-tracker" : isTrackerOpen ? "ag-tracker" : "app-dev-journal"
  const entryInfo = useMemo(() => readExternalAppEntry(appId), [appId])

  // NO confirm dialog on Back or Exit in the Journal or AG Tracker — both act immediately
  const handleBack = () => {
    if (isTrackerOpen && !initialOpenTracker) {
      window.dispatchEvent(new CustomEvent("slh_close_ag_tracker"))
      setIsTrackerOpen(false)
      setActiveSubPage("home")
      return
    }
    if (!isTrackerOpen && activeSubPage !== "home") {
      setActiveSubPage("home")
      window.dispatchEvent(new CustomEvent("slh_journal_nav", { detail: { tab: "home" } }))
      return
    }
    if (setActivePage) {
      const targetPage = entryInfo.url.includes("page=")
        ? new URL(entryInfo.url, "http://localhost").searchParams.get("page") || "dashboard"
        : "dashboard"
      setActivePage(targetPage)
    }
  }

  const handleExit = (targetUrl: string) => {
    if (setActivePage) {
      const targetPage = targetUrl.includes("page=")
        ? new URL(targetUrl, "http://localhost").searchParams.get("page") || "dashboard"
        : "dashboard"
      setActivePage(targetPage)
    }
  }

  const handleSelectPage = (id: string) => {
    // Hard guard: non-admins cannot reach slh-app-map
    if (id === "slh-app-map" && !isSlhAdmin) {
      setActiveSubPage("home")
      return
    }
    if (id === "paid-services") {
      router.push(
        "/?page=type-subscriptions&add=1&returnTo=type-app-dev-journal&category=AI%20Agents%20%26%20Platforms",
        { scroll: false }
      )
      return
    }
    if (id === "ag-tracker") {
      setIsTrackerOpen(true)
      setActiveSubPage("ag-tracker")
      window.dispatchEvent(new CustomEvent("slh_open_ag_tracker"))
      return
    }
    if (id === "journal-home") {
      if (initialOpenTracker && setActivePage) {
        setActivePage("type-app-dev-journal")
        return
      }
      window.dispatchEvent(new CustomEvent("slh_close_ag_tracker"))
      setIsTrackerOpen(false)
      setActiveSubPage("home")
      return
    }
    if (isTrackerOpen) {
      window.dispatchEvent(new CustomEvent("slh_close_ag_tracker"))
      setIsTrackerOpen(false)
    }
    setActiveSubPage(id)
    window.dispatchEvent(new CustomEvent("slh_journal_nav", { detail: { tab: id } }))
  }

  return (
    <ExternalAppShell
      appId={appId}
      appTitle={isTrackerOpen ? "AG Account Tracker" : "App Dev Journal"}
      appIcon={
        isTrackerOpen ? (
          <Activity className="h-4 w-4 text-cyan-400" />
        ) : (
          <BookOpen className="h-4 w-4 text-violet-400" />
        )
      }
      homePageId={initialOpenTracker ? "ag-tracker" : "home"}
      activePageId={activeSubPage}
      pages={initialOpenTracker ? TRACKER_PAGES : visibleJournalPages}
      onSelectPage={handleSelectPage}
      onBack={handleBack}
      onExit={handleExit}
      onOpenHelp={onOpenHelp ? () => onOpenHelp("app-dev-journal") : undefined}
      headerStatusBadge={<SyncStatusIndicator />}
      previousPageLabel={isTrackerOpen && !initialOpenTracker ? "App Dev Journal" : entryInfo.label}
      skipUnsavedPrompt={true}
    >
      <div className="flex-1 relative min-h-full bg-[#121212]">
        {activeSubPage === "slh-app-map" && isSlhAdmin && !isTrackerOpen ? (
          <SlhAppMapTab />
        ) : (
          <AppDevJournalInner initialOpenTracker={initialOpenTracker} />
        )}
      </div>
    </ExternalAppShell>
  )
}
