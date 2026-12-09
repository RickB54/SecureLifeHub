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
import type { SSLedgerEntry, SSPageId } from "@/lib/social-security-types"
import { SocialSecurityShell, type SSNavBadges } from "./SocialSecurityShell"
import { SocialSecuritySettingsView } from "./SocialSecuritySettingsView"
import { BenefitSummaryPage } from "./BenefitSummaryPage"
import { ChangeLedgerPage } from "./ChangeLedgerPage"
import { ColaTrackerPage, DepositLogPage, KeyFiguresPage } from "./MyBenefitsExtrasPages"
import { MedicareDecisionPage } from "./MedicareDecisionPage"
import { FormsPage, NoticesPage } from "./PaperworkPages"
import { SSDocumentsPage } from "./SSDocumentsPage"
import { listSSDocuments, type SSDocumentRow } from "@/lib/ss-paperwork-service"
import { ContactsPage, CorrespondencePage, LinksPage } from "./ContactsAndCommsPages"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
import { HelpCenterPage, InfoCardsPage } from "./HelpAndInfoPages"
import { NotesPage, SocialSecurityDashboard, TasksPage } from "./DashboardAndToolsPages"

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
  const [ssDocuments, setSsDocuments] = useState<SSDocumentRow[]>([])
  const [ledgerPrefill, setLedgerPrefill] = useState<Partial<SSLedgerEntry> | null>(null)
  const [formTemplateHint, setFormTemplateHint] = useState<string | null>(null)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const saveUnsavedRef = useRef<(() => Promise<void> | void) | null>(null)
  const discardUnsavedRef = useRef<(() => void) | null>(null)
  const appliedStartupRef = useRef(false)

  // Map every SS page to its exact Help Center walkthrough section
  const PAGE_TO_HELP_TOPIC: Record<SSPageId, string> = {
    dashboard: "how-ss-works",
    "benefit-summary": "how-ss-works",
    "change-ledger": "why-check-changed",
    "cola-tracker": "cola",
    "deposit-log": "why-check-changed",
    "key-figures": "cola",
    "medicare-decision": "medicare-timeline",
    forms: "medicare-and-check",
    notices: "overpayments",
    documents: "changes-and-card",
    correspondence: "office-visit",
    contacts: "office-visit",
    links: "how-ss-works",
    "help-center": "how-ss-works",
    "info-cards": "medicare-timeline",
    tasks: "how-ss-works",
    notes: "how-ss-works",
    settings: "how-ss-works",
  }

  // Load light document metadata once when entering Medicare tab if not yet loaded
  useEffect(() => {
    if (activePageId === "medicare-decision" && user?.id && ssDocuments.length === 0) {
      listSSDocuments(user.id).then((res) => {
        if (!res.error && res.data.length > 0) setSsDocuments(res.data)
      })
    }
  }, [activePageId, user?.id])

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
        const last = getActiveLocalItem(SS_LAST_PAGE_LS_KEY)
        if (last) setActivePageId(normalizeSSPageId(last))
      } catch {}
    } else if (pref && pref !== "dashboard") {
      setActivePageId(normalizeSSPageId(pref))
    }
  }, [settings.startup.landingPage, tabParam])

  // Persist last-used page per user
  useEffect(() => {
    try {
      setActiveLocalItem(SS_LAST_PAGE_LS_KEY, activePageId)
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

  // Filter all Social Security records from already-loaded SLH vault (zero extra Supabase queries).
  // Matches both type === "social-security" AND rows coerced to type === "note" by useVault (category/ssKind).
  const ssRecords = useMemo(
    () =>
      (records || []).filter(
        (r) =>
          r?.type === "social-security" ||
          r?.category === "Social Security" ||
          Boolean(r?.item_metadata?.ssKind)
      ),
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

  const profileRecord = useMemo(
    () => ssRecords.find((r) => r?.item_metadata?.ssKind === "profile") || null,
    [ssRecords]
  )
  const medicareRecord = useMemo(
    () => ssRecords.find((r) => r?.item_metadata?.ssKind === "medicare_decision") || null,
    [ssRecords]
  )
  const profileData = profileRecord?.item_metadata?.profile || null

  const openVault = () => {
    handleExitToSlh("/?page=passwords")
  }

  const openHelpTopic = (topicId: string) => {
    setHelpTopicHint(topicId)
    navigateToPage("help-center")
  }

  const handleDirtyChange = (
    dirty: boolean,
    saveFn?: () => Promise<void>,
    discardFn?: () => void
  ) => {
    setHasUnsavedChanges(dirty)
    saveUnsavedRef.current = saveFn || null
    discardUnsavedRef.current = discardFn || null
  }

  void helpTopicHint

  return (
    <HealthVoiceScope>
      <SocialSecurityShell
        activePageId={activePageId}
        onSelectPage={navigateToPage}
        onOpenHelp={(pageOrTopic) => {
          const mapped =
            pageOrTopic && pageOrTopic in PAGE_TO_HELP_TOPIC
              ? PAGE_TO_HELP_TOPIC[pageOrTopic as SSPageId]
              : pageOrTopic || "how-ss-works"
          setHelpTopicHint(mapped)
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
        ) : activePageId === "benefit-summary" ? (
          <BenefitSummaryPage
            profileRecord={profileRecord}
            addItem={addItem}
            updateItem={updateItem}
            onOpenVault={openVault}
            onDirtyChange={handleDirtyChange}
            rememberCollapse={settings.rememberCollapse}
          />
        ) : activePageId === "change-ledger" ? (
          <ChangeLedgerPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            prefillEntry={ledgerPrefill}
            onClearPrefill={() => setLedgerPrefill(null)}
            onNavigatePage={navigateToPage}
            onOpenHelpTopic={openHelpTopic}
          />
        ) : activePageId === "cola-tracker" ? (
          <ColaTrackerPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            onCreateLedgerFromCola={(prefill) => {
              setLedgerPrefill(prefill)
              navigateToPage("change-ledger")
            }}
          />
        ) : activePageId === "deposit-log" ? (
          <DepositLogPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            onPrefillLedger={(prefill) => {
              setLedgerPrefill(prefill)
              navigateToPage("change-ledger")
            }}
          />
        ) : activePageId === "key-figures" ? (
          <KeyFiguresPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
          />
        ) : activePageId === "medicare-decision" ? (
          <MedicareDecisionPage
            decisionRecord={medicareRecord}
            profile={profileData}
            showWifeCoverage={settings.features.showWifeCoverage}
            ssDocuments={ssDocuments}
            allRecords={records}
            addItem={addItem}
            updateItem={updateItem}
            onNavigatePage={navigateToPage}
            onOpenCms1763={() => {
              setFormTemplateHint("CMS-1763")
              navigateToPage("forms")
            }}
            onOpenVault={openVault}
            onDirtyChange={handleDirtyChange}
          />
        ) : activePageId === "forms" ? (
          <FormsPage
            ssRecords={ssRecords}
            profile={profileData}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            initialTemplate={formTemplateHint}
            onClearTemplate={() => setFormTemplateHint(null)}
          />
        ) : activePageId === "notices" ? (
          <NoticesPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            appealLeadDays={settings.reminders.appealLeadDays}
            onOpenFormTemplate={(num) => {
              setFormTemplateHint(num)
              navigateToPage("forms")
            }}
          />
        ) : activePageId === "documents" ? (
          <SSDocumentsPage
            ssRecords={ssRecords}
            allRecords={records}
            addItem={addItem}
            onDocumentsLoaded={setSsDocuments}
          />
        ) : activePageId === "correspondence" ? (
          <CorrespondencePage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
          />
        ) : activePageId === "contacts" ? (
          <ContactsPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
          />
        ) : activePageId === "links" ? (
          <LinksPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            onOpenVault={openVault}
          />
        ) : activePageId === "help-center" ? (
          <HelpCenterPage
            initialTopicId={helpTopicHint}
            onNavigatePage={navigateToPage}
            onAddTaskFromHelp={async (title) => {
              await addItem({
                type: "social-security",
                category: "Social Security",
                title,
                item_metadata: {
                  ssKind: "task",
                  task: { title, dueDate: "", done: false, category: "Help Follow-up", checklist: [], notes: "" },
                },
              })
              navigateToPage("tasks")
            }}
          />
        ) : activePageId === "info-cards" ? (
          <InfoCardsPage
            profile={profileData}
            onOpenWalkthrough={openHelpTopic}
            onNavigatePage={navigateToPage}
          />
        ) : activePageId === "tasks" ? (
          <TasksPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
          />
        ) : activePageId === "notes" ? (
          <NotesPage
            ssRecords={ssRecords}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            onDirtyChange={handleDirtyChange}
          />
        ) : (
          <SocialSecurityDashboard
            ssRecords={ssRecords}
            profile={profileData}
            settings={settings}
            onNavigatePage={navigateToPage}
            onOpenHelpTopic={openHelpTopic}
          />
        )}
      </SocialSecurityShell>
    </HealthVoiceScope>
  )
}
