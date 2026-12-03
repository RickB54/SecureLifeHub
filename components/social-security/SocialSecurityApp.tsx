"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { HealthVoiceScope } from "@/components/health-ui/health-voice-scope"
import { useAuth } from "@/components/auth-provider"
import { normalizeSSPageId } from "@/lib/social-security-routes"
import {
  SS_LAST_PAGE_LS_KEY,
  useSocialSecuritySettings,
} from "@/lib/social-security-settings"
import type { SSPageId } from "@/lib/social-security-types"
import { SocialSecurityShell, type SSNavBadges } from "./SocialSecurityShell"
import { SocialSecuritySettingsView } from "./SocialSecuritySettingsView"

export interface SocialSecurityAppProps {
  records: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  theme?: string
  setActivePage?: (page: string) => void
  onOpenHelp?: (targetId?: string) => void
}

export default function SocialSecurityApp({
  records,
  addItem,
  updateItem,
  deleteItem,
  setActivePage,
}: SocialSecurityAppProps) {
  const { user } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { settings } = useSocialSecuritySettings(user?.id)

  const tabParam = searchParams?.get("sstab")
  const [activePageId, setActivePageId] = useState<SSPageId>(() => normalizeSSPageId(tabParam))
  const [helpTopicHint, setHelpTopicHint] = useState<string | undefined>(undefined)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const saveUnsavedRef = useRef<(() => Promise<void> | void) | null>(null)
  const discardUnsavedRef = useRef<(() => void) | null>(null)
  const appliedStartupRef = useRef(false)

  // Sync URL ?sstab= on Back/Forward/deep link
  useEffect(() => {
    if (tabParam) {
      setActivePageId(normalizeSSPageId(tabParam))
    }
  }, [tabParam])

  // Apply startup page preference when entering without an explicit ?sstab=
  useEffect(() => {
    if (appliedStartupRef.current) return
    appliedStartupRef.current = true
    if (tabParam) return
    const pref = settings.startup.landingPage
    if (pref === "last") {
      try {
        const last = localStorage.getItem(SS_LAST_PAGE_LS_KEY)
        if (last) setActivePageId(normalizeSSPageId(last))
      } catch {}
    } else if (pref && pref !== "dashboard") {
      setActivePageId(normalizeSSPageId(pref))
    }
  }, [settings.startup.landingPage, tabParam])

  // Persist last-used page
  useEffect(() => {
    try {
      localStorage.setItem(SS_LAST_PAGE_LS_KEY, activePageId)
    } catch {}
  }, [activePageId])

  const navigateToPage = (nextId: SSPageId) => {
    setActivePageId(nextId)
    if (typeof document !== "undefined") {
      document.getElementById("ss-main-scroll")?.scrollTo({ top: 0, behavior: "auto" })
    }
    if (searchParams?.get("sstab") !== nextId) {
      router.push(`/?page=type-social-security&sstab=${nextId}`, { scroll: false })
    }
  }

  const handleExitToSlh = (targetUrl: string) => {
    setHasUnsavedChanges(false)
    if (setActivePage) {
      try {
        const parsed = new URL(targetUrl, "http://localhost")
        const targetPage = parsed.searchParams.get("page") || "dashboard"
        setActivePage(targetPage)
        router.push(targetUrl, { scroll: false })
        return
      } catch {}
    }
    router.push(targetUrl)
  }

  // Filter all Social Security records from already-loaded SLH vault (zero extra Supabase queries)
  const ssRecords = useMemo(
    () => (records || []).filter((r) => r?.type === "social-security"),
    [records]
  )

  // Live menu badges
  const badges: SSNavBadges = useMemo(() => {
    let correspondence = 0
    let notices = 0
    let tasks = 0
    for (const r of ssRecords) {
      const m = r.item_metadata || {}
      if (m.ssKind === "correspondence" && m.followUpStatus !== "Done") correspondence++
      if (m.ssKind === "notice" && (m.status === "Action needed" || m.status === "New")) notices++
      if (m.ssKind === "task" && !m.done) tasks++
    }
    return { correspondence, notices, tasks }
  }, [ssRecords])

  // Suppress unused vars until Parts B/C/D wire them
  void addItem
  void updateItem
  void deleteItem
  void helpTopicHint

  return (
    <HealthVoiceScope>
      <SocialSecurityShell
        activePageId={activePageId}
        onSelectPage={navigateToPage}
        onOpenHelp={(topic) => {
          setHelpTopicHint(topic)
          navigateToPage("help-center")
        }}
        onExitToSlh={handleExitToSlh}
        badges={badges}
        hasUnsavedChanges={hasUnsavedChanges}
        onSaveUnsaved={() => saveUnsavedRef.current?.()}
        onDiscardUnsaved={() => {
          discardUnsavedRef.current?.()
          setHasUnsavedChanges(false)
        }}
      >
        {activePageId === "settings" ? (
          <SocialSecuritySettingsView
            userId={user?.id}
            currentPageId={activePageId}
            onNavigatePage={navigateToPage}
          />
        ) : (
          <div className="max-w-4xl mx-auto p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
            <h1 className="text-lg font-black text-white capitalize">
              {activePageId.replace(/-/g, " ")}
            </h1>
            <p className="text-xs text-slate-400">
              Social Security standalone shell active. Building page content in Parts B–D.
            </p>
          </div>
        )}
      </SocialSecurityShell>
    </HealthVoiceScope>
  )
}
