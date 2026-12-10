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
import { SSHelpTooltip } from "./SSHelpTooltip"

const PAGE_HELP_TIPS: Record<SSPageId, { title: string; content: string; example?: string }> = {
  dashboard: { title: "Today Overview", content: "Your Social Security & Medicare home screen showing upcoming deadlines, open correspondence follow-ups, and quick links.", example: "Check here first for any upcoming Medicare or SSA action dates." },
  "benefit-summary": { title: "Benefit Summary", content: "Store your claiming status, monthly gross/net amounts, deductions, and yearly SSA-1099 / statement checklist.", example: "Record your monthly gross and Medicare deductions so the COLA Tracker can reconcile notices." },
  "change-ledger": { title: "Change Ledger", content: "Track every time your benefit amount changes (COLA, Medicare Part B, tax withholding, or recomputation) and why.", example: "When a payment changes in Deposit Log, click 'Add to Ledger' to record the reason." },
  "cola-tracker": { title: "COLA Tracker", content: "Compare your prior benefit and annual COLA % against your SSA notice to reconcile gross vs. net amounts.", example: "Choose whether the notice shows Gross or Net to see the exact breakdown." },
  "deposit-log": { title: "Deposit Log & Where It Went", content: "Log each Social Security payment, track where the money went after arrival, save a Usual Split, and track running Balances.", example: "Add 'Owed to me' or 'I owe' lines to track who owes whom in the Balances tab." },
  "key-figures": { title: "Key Figures", content: "Quick reference for current Social Security & Medicare yearly figures (Part B premium, COLA %, earnings limits).", example: "Add custom figures for your own records." },
  "medicare-decision": { title: "Medicare & Part B Refusal", content: "Track your Medicare card, employer coverage proof, and the step-by-step Part B refusal checklist with linked documents.", example: "Link your proof of mailing or CMS-1763 from Paperwork to each checklist step." },
  forms: { title: "Forms", content: "Track official SSA and CMS forms (CMS-1763, CMS-40B, CMS-L564), dates signed, submission methods, and outcomes.", example: "Record tracking numbers and attach copies in Paperwork." },
  notices: { title: "Notices", content: "Log official SSA or Medicare letters, printed/received dates, and appeal or response deadlines.", example: "Mark a notice 'Action needed' so it appears on your Today screen." },
  documents: { title: "Paperwork Vault", content: "Upload PDFs or scan phone photos into a private encrypted bucket. Files load only when you open them.", example: "Click '+ Add document' to upload or scan multiple pages into one PDF." },
  correspondence: { title: "Correspondence Log", content: "Log every phone call, letter, fax, or office visit with confirmation numbers and optional follow-up dates.", example: "Use quick templates like '+ Called SSA' to log a call in seconds." },
  contacts: { title: "Contacts", content: "Official SSA, Medicare, and SHINE numbers plus your own local SSA office, fax numbers, and HR contacts. Tap any phone number to call.", example: "Tap 'Add my local office' on the placeholder card to save your office details." },
  links: { title: "Websites & Links", content: "Direct links to official SSA, Medicare, IRS, Massachusetts, and DCU banking portals. Stores no passwords.", example: "Click 'DCU Online Banking' to open DCU in a new tab." },
  "help-center": { title: "Help Center", content: "Plain-language walkthroughs for Social Security, Medicare Part B refusal, COLA reconciliation, and appeals." },
  "info-cards": { title: "Info Cards", content: "Quick reference cards explaining key rules and timelines." },
  tasks: { title: "Tasks", content: "Track your Social Security & Medicare to-dos with due dates and checklists." },
  notes: { title: "Notes", content: "Private free-form notes for your Social Security and Medicare planning (kept separate from Vault Secure Notes)." },
  settings: { title: "Social Security Settings", content: "Choose your startup tab, reminder lead times, and collapsible section defaults." },
}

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
        {activePageId !== "help-center" && PAGE_HELP_TIPS[activePageId] && (
          <div className="max-w-4xl mx-auto mb-3 flex items-center justify-end">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/90 border border-slate-800 text-[11px] text-slate-300">
              <span>Section help</span>
              <SSHelpTooltip
                title={PAGE_HELP_TIPS[activePageId].title}
                content={PAGE_HELP_TIPS[activePageId].content}
                example={PAGE_HELP_TIPS[activePageId].example}
                helpTopicId={PAGE_TO_HELP_TOPIC[activePageId]}
                onOpenHelpTopic={openHelpTopic}
              />
            </div>
          </div>
        )}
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
