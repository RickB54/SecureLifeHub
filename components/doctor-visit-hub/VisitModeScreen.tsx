"use client"

import React, { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import {
  Activity,
  ArrowLeft,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  FileText,
  FlaskConical,
  HelpCircle,
  LayoutGrid,
  Mail,
  MessageSquare,
  Pill,
  Plus,
  Printer,
  Search,
  Settings,
  Share2,
  ShieldAlert,
  Stethoscope,
  User,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { supabase } from "@/lib/supabase"
import {
  getCachedHealthRecords,
  loadSharedHealthRecords,
  subscribeHealthStore,
  upsertSharedHealthRecord,
  removeSharedHealthRecord,
} from "@/lib/health-store"
import {
  extractDoctorsFromRecords,
  extractFacilitiesFromRecords,
} from "@/components/health-ui/health-field-helpers"
import {
  extractCorrespondenceEntries,
  formatLocalMmDdYyyy,
  getLocalTodayIso,
  isEntryOpenFollowUp,
} from "@/lib/correspondence-utils"
import { useHealthIssuesCache } from "@/components/health-ui/health-issue-picker"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { VoiceInputButton } from "@/components/health-ui/voice-input-button"
import { HealthHubSettingsModal } from "@/components/health-ui/health-hub-settings-modal"
import { useHealthHubSettings } from "@/lib/health-hub-settings"
import { isAppointmentUpcoming } from "@/lib/health-appointments"
import { isRecordArchived } from "@/lib/health-archive"
import { getSharedCalendarCache } from "@/lib/calendar-section-config"
import { getActiveLocalItem } from "@/lib/user-storage"
import type { GoogleCalendarEventItem } from "@/lib/google-calendar"
import DoctorVisitHub from "./DoctorVisitHub"
import {
  CorrespondenceLogModal,
  type CorrespondenceProviderRef,
} from "@/components/health-ui/correspondence-log-modal"
import {
  fetchHealthLetters,
  fetchHealthNotes,
  fetchHealthProfile,
  fetchHealthReferrals,
  fetchQuestions,
  fetchVisitSummaries,
  saveQuestion,
  saveVisitSummary,
} from "./doctor-visit-api"
import type {
  HealthLetter,
  HealthNote,
  HealthProfile,
  HealthQuestion,
  HealthReferral,
  HealthVisitSummary,
} from "./doctor-visit-types"
import { VisitMedListModal } from "./VisitMedListModal"
import {
  getDefaultVisitSectionLayout,
  loadVisitSectionLayout,
  matchesVisitScope,
  reorderVisitSection,
  saveVisitSectionLayout,
  UNIFIED_VISIT_SECTIONS,
  type UnifiedVisitSectionId,
  type VisitScopeMode,
  type VisitSectionLayout,
} from "@/lib/visit-sections-registry"

const DEFAULT_SCREEN_KEY = "slh_default_visit_screen_v1"
const VISIT_DRAFT_PREFIX = "slh_visit_mode_draft_v1_"
const VISIT_STAGE_PREFIX = "slh_visit_mode_stage_v1_"
const VISIT_SECTIONS_KEY = "slh_visit_mode_sections_v1"

export type VisitStage = "before" | "during" | "after"

interface VisitDraft {
  whatChanged: string
  liveNotes: string
  medChanges: string[]
  ordersRequested: string[]
  summaryText: string
  followUpPlan: string
}

const EMPTY_DRAFT: VisitDraft = {
  whatChanged: "",
  liveNotes: "",
  medChanges: [],
  ordersRequested: [],
  summaryText: "",
  followUpPlan: "",
}

export interface VisitModeScreenProps {
  initialVisitId?: string
  onVisitIdChange?: (id: string) => void
  onExit: () => void
  onSwitchToClassic: (section?: string) => void
  defaultVisitScreen: "visit_mode" | "classic"
  onChangeDefaultVisitScreen: (val: "visit_mode" | "classic") => void
}

export function VisitModeScreen({
  initialVisitId,
  onVisitIdChange,
  onExit,
  onSwitchToClassic,
  defaultVisitScreen,
  onChangeDefaultVisitScreen,
}: VisitModeScreenProps) {
  const router = useRouter()
  const { user } = useAuth()
  const userId = user?.id
  const { settings: hubSettings } = useHealthHubSettings(userId)
  const visitCfg = hubSettings.visitHub

  // Screen Wake Lock API when "Keep screen awake during visit" is enabled (graceful fallback)
  useEffect(() => {
    if (!visitCfg.keepScreenAwake) return
    let sentinel: any = null
    let cancelled = false
    const acquire = async () => {
      try {
        const nav = navigator as any
        if (nav?.wakeLock?.request) {
          const s = await nav.wakeLock.request("screen")
          if (cancelled) {
            s.release?.().catch(() => {})
          } else {
            sentinel = s
          }
        }
      } catch {
        // Unsupported or blocked by browser — fail gracefully
      }
    }
    acquire()
    return () => {
      cancelled = true
      sentinel?.release?.().catch(() => {})
    }
  }, [visitCfg.keepScreenAwake])

  // Reuse shared Health Hub cache (zero extra vault_items queries)
  const [records, setRecords] = useState<any[]>(() => getCachedHealthRecords() || [])
  const { issues: healthIssues } = useHealthIssuesCache(userId)

  // Existing Visit Hub collections (loaded once on mount, same APIs as Classic)
  const [questions, setQuestions] = useState<HealthQuestion[]>([])
  const [notes, setNotes] = useState<HealthNote[]>([])
  const [letters, setLetters] = useState<HealthLetter[]>([])
  const [referrals, setReferrals] = useState<HealthReferral[]>([])
  const [visitSummaries, setVisitSummaries] = useState<HealthVisitSummary[]>([])
  const [profile, setProfile] = useState<HealthProfile | null>(null)

  // Selected visit ("quick" or appointment record id)
  const [selectedVisitId, setSelectedVisitId] = useState<string>(initialVisitId || "auto")
  const [visitScope, setVisitScope] = useState<VisitScopeMode>("this_visit")
  const [visitLayout, setVisitLayout] = useState<VisitSectionLayout>(() => getDefaultVisitSectionLayout())
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false)
  const [medListModalOpen, setMedListModalOpen] = useState(false)
  const [savingWhatChanged, setSavingWhatChanged] = useState(false)
  const [stage, setStage] = useState<VisitStage>("before")
  const [draft, setDraft] = useState<VisitDraft>(EMPTY_DRAFT)
  const [newQuestionText, setNewQuestionText] = useState("")
  const [savingSummary, setSavingSummary] = useState(false)
  const [finishingVisit, setFinishingVisit] = useState(false)

  useEffect(() => {
    setVisitLayout(loadVisitSectionLayout("visit_mode"))
  }, [])

  useEffect(() => {
    if (selectedVisitId !== "auto") onVisitIdChange?.(selectedVisitId)
  }, [selectedVisitId, onVisitIdChange])

  // UI overlays
  const [searchOpen, setSearchOpen] = useState(false)
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [correspondenceOpen, setCorrespondenceOpen] = useState<{ open: boolean; openForm: boolean }>({
    open: false,
    openForm: false,
  })

  // Collapsible sections (remembered in localStorage)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    questions: true,
    meds: true,
    correspondence: true,
    labsVitals: true,
    issuesChanged: true,
    bringWithMe: true,
    duringNotes: true,
    duringQuestions: true,
    afterSummary: true,
    afterOrders: true,
  })

  useEffect(() => {
    try {
      const raw = localStorage.getItem(VISIT_SECTIONS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setOpenSections((prev) => ({ ...prev, ...parsed }))
      }
    } catch {}
  }, [])

  const toggleSection = (key: string) => {
    setOpenSections((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try { localStorage.setItem(VISIT_SECTIONS_KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }

  const allSectionsOpen = Object.values(openSections).some(Boolean)
  const toggleAllSections = () => {
    const nextVal = !allSectionsOpen
    const next: Record<string, boolean> = {}
    for (const k of Object.keys(openSections)) next[k] = nextVal
    setOpenSections(next)
    try { localStorage.setItem(VISIT_SECTIONS_KEY, JSON.stringify(next)) } catch {}
  }

  // Subscribe to shared health store
  useEffect(() => {
    const unsub = subscribeHealthStore((data) => setRecords(data))
    loadSharedHealthRecords(userId)
    return unsub
  }, [userId])

  // Load existing Visit Hub data once on mount (same endpoints Classic uses)
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    Promise.all([
      fetchQuestions(userId).catch(() => []),
      fetchHealthNotes(userId).catch(() => []),
      fetchHealthLetters(userId).catch(() => []),
      fetchHealthReferrals(userId).catch(() => []),
      fetchVisitSummaries(userId).catch(() => []),
      fetchHealthProfile(userId).catch(() => null),
    ]).then(([q, n, l, r, s, p]) => {
      if (cancelled) return
      setQuestions(q)
      setNotes(n)
      setLetters(l)
      setReferrals(r)
      setVisitSummaries(s)
      setProfile(p)
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  // Derived Health Hub lists from loaded records
  const activeRecords = useMemo(() => records.filter((r) => !isRecordArchived(r)), [records])
  const doctors = useMemo(() => extractDoctorsFromRecords(activeRecords), [activeRecords])
  const facilities = useMemo(() => extractFacilitiesFromRecords(records), [records])
  const rawDoctors = useMemo(
    () =>
      records.filter(
        (r) =>
          r.type === "doctor-record" ||
          r.category === "My Doctors" ||
          r.category === "Doctors" ||
          r.item_metadata?.is_doctor === true
      ),
    [records]
  )
  const rawFacilities = useMemo(
    () =>
      records.filter(
        (r) =>
          r.type === "facility-record" ||
          r.category === "Medical Facilities" ||
          r.item_metadata?.is_facility === true
      ),
    [records]
  )

  const appointments = useMemo(() => {
    return records
      .filter(
        (r) =>
          r.item_metadata?.type === "Appointment" ||
          r.category === "Appointments" ||
          r.type === "appointment" ||
          r.item_metadata?.is_appointment === true
      )
      .sort((a, b) => {
        const da = String(a.item_metadata?.date || a.created_at || "")
        const db = String(b.item_metadata?.date || b.created_at || "")
        return da.localeCompare(db)
      })
  }, [records])

  const upcomingAppointments = useMemo(() => {
    return appointments.filter((a) => isAppointmentUpcoming(a))
  }, [appointments])

  const pastAppointments = useMemo(() => {
    return appointments
      .filter((a) => !upcomingAppointments.some((u) => u.id === a.id))
      .slice()
      .reverse()
  }, [appointments, upcomingAppointments])

  const allDoctorsSorted = useMemo(() => {
    const byName = new Map<string, (typeof doctors)[number]>()
    for (const d of doctors) {
      const k = d.name.trim().toLowerCase()
      if (k && !byName.has(k)) byName.set(k, d)
    }
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [doctors])

  // Cached Google Calendar upcoming events (zero extra queries — reuses shared/dashboard cache)
  const [gcalEvents, setGcalEvents] = useState<GoogleCalendarEventItem[]>([])
  const [savingGcalAsAppt, setSavingGcalAsAppt] = useState(false)

  useEffect(() => {
    const todayIso = getLocalTodayIso()
    let rawEvents: GoogleCalendarEventItem[] = []
    const shared = getSharedCalendarCache(userId)
    if (shared && Array.isArray(shared.events) && shared.events.length > 0) {
      rawEvents = shared.events
    } else {
      try {
        const persisted = JSON.parse(getActiveLocalItem("slh_dashboard_gcal_cache_v1") || "null")
        if (persisted && Array.isArray(persisted.events)) {
          rawEvents = persisted.events
        }
      } catch {}
    }
    const upcoming = rawEvents
      .filter((ev) => {
        const startStr = String(ev?.start?.dateTime || ev?.start?.date || "").slice(0, 10)
        return startStr >= todayIso
      })
      .sort((a, b) =>
        String(a?.start?.dateTime || a?.start?.date || "").localeCompare(
          String(b?.start?.dateTime || b?.start?.date || "")
        )
      )
    setGcalEvents(upcoming)
  }, [userId])

  // Auto-select next upcoming appointment on first load
  useEffect(() => {
    if (selectedVisitId !== "auto") return
    if (upcomingAppointments.length > 0) {
      setSelectedVisitId(upcomingAppointments[0].id)
    } else if (gcalEvents.length > 0) {
      setSelectedVisitId(`gcal:${gcalEvents[0].id}`)
    } else if (appointments.length > 0) {
      setSelectedVisitId(appointments[appointments.length - 1].id)
    } else {
      setSelectedVisitId("quick")
    }
  }, [selectedVisitId, upcomingAppointments, gcalEvents, appointments])

  const activeAppointment = useMemo(
    () =>
      selectedVisitId &&
      selectedVisitId !== "quick" &&
      selectedVisitId !== "auto" &&
      !selectedVisitId.startsWith("gcal:") &&
      !selectedVisitId.startsWith("doc:")
        ? appointments.find((a) => a.id === selectedVisitId) || null
        : null,
    [appointments, selectedVisitId]
  )

  const activeGcalEvent = useMemo(
    () =>
      selectedVisitId.startsWith("gcal:")
        ? gcalEvents.find((ev) => `gcal:${ev.id}` === selectedVisitId) || null
        : null,
    [gcalEvents, selectedVisitId]
  )

  const activeSelectedDoctor = useMemo(
    () =>
      selectedVisitId.startsWith("doc:")
        ? allDoctorsSorted.find((d) => `doc:${d.id || d.name}` === selectedVisitId) || null
        : null,
    [allDoctorsSorted, selectedVisitId]
  )

  const extractDoctorFromText = (text: string): string => {
    const lower = text.toLowerCase()
    const matched = allDoctorsSorted.find((d) => {
      const clean = d.name.replace(/^dr\.?\s+/i, "").trim().toLowerCase()
      return clean.length >= 3 && lower.includes(clean)
    })
    if (matched) return matched.name
    const drMatch = text.match(/\b(Dr\.?\s+[A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?)/)
    return drMatch ? drMatch[1] : text
  }

  const activeDoctorName = activeAppointment
    ? activeAppointment.item_metadata?.doctor || activeAppointment.title || "Doctor Visit"
    : activeGcalEvent
      ? extractDoctorFromText(activeGcalEvent.summary || "Calendar Visit")
      : activeSelectedDoctor
        ? activeSelectedDoctor.name
        : "Quick Visit"

  const activeApptDateRaw = activeAppointment
    ? String(activeAppointment.item_metadata?.date || "")
    : activeGcalEvent
      ? String(activeGcalEvent.start?.dateTime || activeGcalEvent.start?.date || "")
      : ""

  const activeReason = activeAppointment
    ? activeAppointment.item_metadata?.reason || activeAppointment.title || "Doctor Visit"
    : activeGcalEvent
      ? activeGcalEvent.summary || "Calendar Event"
      : activeSelectedDoctor
        ? activeSelectedDoctor.specialty || "Doctor Visit"
        : "Doctor Visit"

  const activeProviderRef = useMemo<CorrespondenceProviderRef | null>(() => {
    if (activeSelectedDoctor) {
      return {
        id: activeSelectedDoctor.id,
        name: activeSelectedDoctor.name,
        type: "doctor",
        phone: activeSelectedDoctor.phone || "",
      }
    }
    const docName = String(
      activeAppointment?.item_metadata?.doctor || (activeGcalEvent ? activeDoctorName : "")
    ).trim()
    if (!docName) return null
    const match = doctors.find((d) => d.name.toLowerCase() === docName.toLowerCase())
    if (match) return { id: match.id, name: match.name, type: "doctor", phone: match.phone || "" }
    return { id: "", name: docName, type: "doctor" }
  }, [activeAppointment, activeGcalEvent, activeSelectedDoctor, activeDoctorName, doctors])

  const handlePromoteGcalToAppointment = async (ev: GoogleCalendarEventItem) => {
    if (!userId || savingGcalAsAppt) return
    setSavingGcalAsAppt(true)
    try {
      const summary = String(ev.summary || "Doctor Appointment").trim()
      const atParts = summary.split("@").map((s) => s.trim())
      const inferredFacility = atParts.length > 1 ? atParts[1] : ""
      const inferredDoctor = extractDoctorFromText(atParts[0] || summary)
      const matchedDoc = allDoctorsSorted.find(
        (d) => d.name.toLowerCase() === inferredDoctor.toLowerCase()
      )
      const startRaw = String(ev.start?.dateTime || ev.start?.date || "")
      const { data, error } = await supabase
        .from("items")
        .insert({
          user_id: userId,
          type: "note",
          category: "Appointments",
          title: summary,
          item_metadata: {
            type: "Appointment",
            is_appointment: true,
            date: startRaw,
            doctor: matchedDoc?.name || inferredDoctor,
            doctor_id: matchedDoc?.id || null,
            facility_name: inferredFacility || ev.location || "",
            location: ev.location || inferredFacility || "",
            status: "Scheduled",
            notes: ev.description || "Added from Google Calendar",
            google_event_id: ev.id,
          },
        })
        .select("id, user_id, type, category, title, item_metadata, created_at, updated_at")
        .single()
      if (error) throw error
      if (data) {
        upsertSharedHealthRecord(data)
        setSelectedVisitId(data.id)
        toast.success(`Added "${summary}" to My Appointments`)
      }
    } catch (err: any) {
      toast.error(err?.message || "Could not save appointment")
    } finally {
      setSavingGcalAsAppt(false)
    }
  }

  // Auto-select BEFORE / DURING / AFTER by appointment time (or restore remembered choice)
  useEffect(() => {
    const visitKey = selectedVisitId === "auto" ? "quick" : selectedVisitId
    try {
      const savedStage = localStorage.getItem(`${VISIT_STAGE_PREFIX}${visitKey}`) as VisitStage | null
      if (savedStage === "before" || savedStage === "during" || savedStage === "after") {
        setStage(savedStage)
        return
      }
    } catch {}
    if (!activeApptDateRaw) {
      setStage("during")
      return
    }
    const apptDate = new Date(activeApptDateRaw.length === 10 ? `${activeApptDateRaw}T12:00:00` : activeApptDateRaw)
    if (isNaN(apptDate.getTime())) {
      setStage("before")
      return
    }
    const diffHours = (apptDate.getTime() - Date.now()) / (1000 * 60 * 60)
    if (diffHours > 2) setStage("before")
    else if (diffHours >= -2) setStage("during")
    else setStage("after")
  }, [selectedVisitId, activeApptDateRaw])

  const handleSelectStage = (next: VisitStage) => {
    setStage(next)
    const visitKey = selectedVisitId === "auto" ? "quick" : selectedVisitId
    try { localStorage.setItem(`${VISIT_STAGE_PREFIX}${visitKey}`, next) } catch {}
  }

  // Load & autosave localStorage draft per visit (hydrated from Supabase appointment metadata if present)
  const draftKey = `${VISIT_DRAFT_PREFIX}${selectedVisitId === "auto" ? "quick" : selectedVisitId}`
  useEffect(() => {
    const dbWhatChanged = String(activeAppointment?.item_metadata?.what_changed_since_last_visit || "")
    try {
      const raw = localStorage.getItem(draftKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        setDraft({
          ...EMPTY_DRAFT,
          ...parsed,
          whatChanged: dbWhatChanged || parsed.whatChanged || "",
        })
      } else {
        setDraft({ ...EMPTY_DRAFT, whatChanged: dbWhatChanged })
      }
    } catch {
      setDraft({ ...EMPTY_DRAFT, whatChanged: dbWhatChanged })
    }
  }, [draftKey, activeAppointment?.id, activeAppointment?.item_metadata?.what_changed_since_last_visit])

  const handleSaveWhatChangedToDb = async (textOverride?: string) => {
    const val = (textOverride ?? draft.whatChanged).trim()
    if (!userId || !activeAppointment?.id) return
    if (val === String(activeAppointment.item_metadata?.what_changed_since_last_visit || "").trim()) return
    setSavingWhatChanged(true)
    try {
      const nextMeta = {
        ...(activeAppointment.item_metadata || {}),
        what_changed_since_last_visit: val,
      }
      const { data, error } = await supabase
        .from("items")
        .update({ item_metadata: nextMeta, updated_at: new Date().toISOString() })
        .eq("id", activeAppointment.id)
        .eq("user_id", userId)
        .select("id, user_id, type, category, title, item_metadata, created_at, updated_at")
        .single()
      if (!error && data) {
        upsertSharedHealthRecord(data)
        toast.success("Saved 'What changed since last visit' to Supabase")
      }
    } catch {
      // keep local draft safely
    } finally {
      setSavingWhatChanged(false)
    }
  }

  // Scope context & counts (This visit / This doctor / Everything)
  const scopeCtx = useMemo(
    () => ({
      visitId: activeAppointment?.id || null,
      doctorId: activeProviderRef?.id || null,
      doctorName: activeProviderRef?.name || (activeDoctorName !== "Quick Visit" ? activeDoctorName : null),
    }),
    [activeAppointment?.id, activeProviderRef?.id, activeProviderRef?.name, activeDoctorName]
  )

  const scopedNotes = useMemo(
    () => notes.filter((n) => matchesVisitScope(n, visitScope, scopeCtx)),
    [notes, visitScope, scopeCtx]
  )
  const scopedLetters = useMemo(
    () => letters.filter((l) => matchesVisitScope(l, visitScope, scopeCtx)),
    [letters, visitScope, scopeCtx]
  )
  const scopedReferrals = useMemo(
    () => referrals.filter((r) => matchesVisitScope(r, visitScope, scopeCtx)),
    [referrals, visitScope, scopeCtx]
  )
  const scopedSummaries = useMemo(
    () => visitSummaries.filter((s) => matchesVisitScope(s, visitScope, scopeCtx)),
    [visitSummaries, visitScope, scopeCtx]
  )
  const scopedQuestions = useMemo(
    () => questions.filter((q) => matchesVisitScope(q, visitScope, scopeCtx)),
    [questions, visitScope, scopeCtx]
  )
  const scopeCounts = useMemo(() => {
    const countFor = (mode: VisitScopeMode) =>
      questions.filter((q) => matchesVisitScope(q, mode, scopeCtx)).length +
      notes.filter((n) => matchesVisitScope(n, mode, scopeCtx)).length +
      letters.filter((l) => matchesVisitScope(l, mode, scopeCtx)).length +
      referrals.filter((r) => matchesVisitScope(r, mode, scopeCtx)).length +
      visitSummaries.filter((s) => matchesVisitScope(s, mode, scopeCtx)).length
    return {
      this_visit: countFor("this_visit"),
      this_doctor: countFor("this_doctor"),
      everything: countFor("everything"),
    }
  }, [questions, notes, letters, referrals, visitSummaries, scopeCtx])

  const allMedRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          (r.category === "Medications" || r.type === "medication" || r.item_metadata?.is_medication) &&
          !r.item_metadata?.is_preview
      ),
    [records]
  )

  const updateVisitLayout = (next: VisitSectionLayout) => {
    setVisitLayout(next)
    saveVisitSectionLayout("visit_mode", next)
  }

  const updateDraft = (updater: (prev: VisitDraft) => VisitDraft) => {
    setDraft((prev) => {
      const next = updater(prev)
      try { localStorage.setItem(draftKey, JSON.stringify(next)) } catch {}
      return next
    })
  }

  // Saved medications ONLY (never Preview meds)
  const savedMeds = useMemo(() => {
    return records.filter(
      (r) =>
        (r.category === "Medications" || r.type === "medication" || r.item_metadata?.is_medication) &&
        !r.item_metadata?.is_preview &&
        !r.item_metadata?.is_archived
    )
  }, [records])

  // Latest vitals (most recent per vital title)
  const latestVitals = useMemo(() => {
    const vitals = records
      .filter((r) => (r.category === "Vitals" || r.item_metadata?.is_vital) && !r.item_metadata?.is_archived)
      .sort((a, b) => String(b.item_metadata?.date || b.created_at || "").localeCompare(String(a.item_metadata?.date || a.created_at || "")))
    const byName = new Map<string, any>()
    for (const v of vitals) {
      const k = String(v.title || "Vital")
      if (!byName.has(k)) byName.set(k, v)
    }
    return Array.from(byName.values()).slice(0, 6)
  }, [records])

  // Correspondence for this doctor (last N configured + open follow-ups)
  const allCorrespondence = useMemo(() => extractCorrespondenceEntries(records), [records])
  const doctorCorrespondence = useMemo(() => {
    const limit = visitCfg.recentCorrespondenceCount || 5
    if (!activeProviderRef?.name) return allCorrespondence.slice(0, limit)
    const norm = activeProviderRef.name.toLowerCase()
    const matched = allCorrespondence.filter(
      (c) =>
        (activeProviderRef.id && c.providerId === activeProviderRef.id) ||
        c.providerName.toLowerCase().includes(norm)
    )
    return (matched.length > 0 ? matched : allCorrespondence).slice(0, limit)
  }, [allCorrespondence, activeProviderRef, visitCfg.recentCorrespondenceCount])

  const openDoctorFollowUps = useMemo(
    () => doctorCorrespondence.filter(isEntryOpenFollowUp),
    [doctorCorrespondence]
  )

  // Questions prioritized for this doctor
  const visitQuestions = useMemo(() => {
    if (!activeProviderRef?.name) return questions
    const norm = activeProviderRef.name.toLowerCase()
    const matching = questions.filter((q) => (q.doctor_name || "").toLowerCase().includes(norm))
    return matching.length > 0 ? matching : questions
  }, [questions, activeProviderRef])

  // Referrals & Letters for this doctor
  const visitReferrals = useMemo(() => {
    if (!activeProviderRef?.name) return referrals.slice(0, 5)
    const norm = activeProviderRef.name.toLowerCase()
    const matched = referrals.filter(
      (r) =>
        (r.referred_by_name || "").toLowerCase().includes(norm) ||
        (r.specialist_name || "").toLowerCase().includes(norm)
    )
    return matched.length > 0 ? matched : referrals.slice(0, 5)
  }, [referrals, activeProviderRef])

  const visitLetters = useMemo(() => {
    if (!activeProviderRef?.name) return letters.slice(0, 5)
    const norm = activeProviderRef.name.toLowerCase()
    const matched = letters.filter((l) => (l.doctor_name || "").toLowerCase().includes(norm))
    return matched.length > 0 ? matched : letters.slice(0, 5)
  }, [letters, activeProviderRef])

  // Add / toggle question (uses existing saveQuestion API)
  const handleAddQuestion = async () => {
    const clean = newQuestionText.trim()
    if (!clean) return
    try {
      const saved = await saveQuestion(
        {
          question: clean,
          doctor_name: activeProviderRef?.name || "",
          answered: false,
        },
        userId
      )
      setQuestions((prev) => [saved, ...prev])
      setNewQuestionText("")
      toast.success("Question added")
    } catch (err: any) {
      toast.error(err?.message || "Failed to save question")
    }
  }

  const handleToggleQuestion = async (q: HealthQuestion) => {
    const nextAnswered = !q.answered
    setQuestions((prev) => prev.map((item) => (item.id === q.id ? { ...item, answered: nextAnswered } : item)))
    try {
      await saveQuestion({ ...q, answered: nextAnswered }, userId)
    } catch {
      setQuestions((prev) => prev.map((item) => (item.id === q.id ? { ...item, answered: !nextAnswered } : item)))
      toast.error("Failed to update question")
    }
  }

  // Quick-add during visit
  const appendTimestampedNote = (prefix?: string) => {
    const nowTime = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    const line = `[${nowTime}] ${prefix ? `${prefix}: ` : ""}`
    updateDraft((p) => ({
      ...p,
      liveNotes: p.liveNotes ? `${p.liveNotes}\n${line}` : line,
    }))
    if (prefix === "Medication change") {
      updateDraft((p) => ({ ...p, medChanges: [...p.medChanges, `[${nowTime}] Medication change noted`] }))
    } else if (prefix === "Test / order requested") {
      updateDraft((p) => ({ ...p, ordersRequested: [...p.ordersRequested, `[${nowTime}] Test / order requested`] }))
    }
  }

  // Plainly assemble Visit Summary from notes, answered questions, what changed, and med changes (no AI claims)
  const buildAssembledSummary = () => {
    const parts: string[] = []
    if (draft.whatChanged.trim()) parts.push(`What changed since last visit:\n${draft.whatChanged.trim()}`)
    if (draft.liveNotes.trim()) parts.push(`Visit notes:\n${draft.liveNotes.trim()}`)
    const asked = visitQuestions.filter((q) => q.answered)
    if (asked.length > 0) {
      parts.push(`Questions discussed:\n${asked.map((q) => `- ${q.question}${q.answer_notes ? `: ${q.answer_notes}` : ""}`).join("\n")}`)
    }
    if (draft.medChanges.length > 0) {
      parts.push(`Medication changes:\n${draft.medChanges.map((m) => `- ${m}`).join("\n")}`)
    }
    if (draft.ordersRequested.length > 0) {
      parts.push(`Tests / orders requested:\n${draft.ordersRequested.map((o) => `- ${o}`).join("\n")}`)
    }
    return parts.join("\n\n")
  }

  const handleSaveSummaryOnly = async () => {
    const body = draft.summaryText.trim() || buildAssembledSummary()
    if (!body) {
      toast.error("Add some notes or summary text first.")
      return
    }
    setSavingSummary(true)
    try {
      await saveVisitSummary(
        {
          title: `Visit Summary — ${activeDoctorName}`,
          date: activeApptDateRaw ? activeApptDateRaw.slice(0, 10) : getLocalTodayIso(),
          doctor_name: activeProviderRef?.name || activeDoctorName,
          summary_text: body,
          visit_id: activeAppointment?.id || undefined,
        },
        userId
      )
      toast.success("Visit summary saved")
    } catch (err: any) {
      toast.error(err?.message || "Failed to save visit summary")
    } finally {
      setSavingSummary(false)
    }
  }

  const handleFinishVisit = async () => {
    setFinishingVisit(true)
    try {
      const body = draft.summaryText.trim() || buildAssembledSummary()
      if (body) {
        await saveVisitSummary(
          {
            title: `Visit Summary — ${activeDoctorName}`,
            date: activeApptDateRaw ? activeApptDateRaw.slice(0, 10) : getLocalTodayIso(),
            doctor_name: activeProviderRef?.name || activeDoctorName,
            summary_text: body,
            visit_id: activeAppointment?.id || undefined,
          },
          userId
        )
      }
      // Mark appointment Completed if an appointment is selected
      if (activeAppointment?.id && userId) {
        const updatedMeta = {
          ...(activeAppointment.item_metadata || {}),
          status: "Completed",
        }
        const { error } = await supabase
          .from("vault_items")
          .update({ item_metadata: updatedMeta })
          .eq("id", activeAppointment.id)
          .eq("user_id", userId)
        if (!error) {
          upsertSharedHealthRecord({ ...activeAppointment, item_metadata: updatedMeta })
        }
      }
      toast.success("Visit finished & summary saved")
    } catch (err: any) {
      toast.error(err?.message || "Failed to finish visit")
    } finally {
      setFinishingVisit(false)
    }
  }

  // Print clean Meds sheet ("Show doctor")
  const handlePrintMeds = () => {
    const win = window.open("", "_blank", "width=800,height=900")
    if (!win) return
    const rows = savedMeds
      .map(
        (m) =>
          `<tr><td><strong>${m.title}</strong></td><td>${m.item_metadata?.dosage || ""}</td><td>${m.item_metadata?.frequency || ""}</td><td>${m.item_metadata?.prescribingDoctor || ""}</td></tr>`
      )
      .join("")
    win.document.write(`<!doctype html><html><head><title>Current Medications</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ccc;padding:8px;text-align:left;font-size:13px}th{background:#f3f4f6}</style></head><body><h1>Current Medications</h1><p>Prepared for ${activeDoctorName} · ${formatLocalMmDdYyyy(getLocalTodayIso())}</p><table><thead><tr><th>Medication</th><th>Dosage</th><th>Frequency</th><th>Prescriber</th></tr></thead><tbody>${rows || "<tr><td colspan='4'>No saved medications</td></tr>"}</tbody></table><script>window.print()</script></body></html>`)
    win.document.close()
  }

  // Print clean Visit Snapshot (no card numbers or passwords)
  const handlePrintSnapshot = () => {
    const win = window.open("", "_blank", "width=850,height=950")
    if (!win) return
    const medList = savedMeds.map((m) => `<li><strong>${m.title}</strong> ${m.item_metadata?.dosage || ""} ${m.item_metadata?.frequency || ""}</li>`).join("")
    const qList = visitQuestions.map((q) => `<li>[${q.answered ? "x" : " "}] ${q.question}</li>`).join("")
    const vList = latestVitals.map((v) => `<li><strong>${v.title}:</strong> ${v.item_metadata?.value || ""} ${v.item_metadata?.unit || ""} (${formatLocalMmDdYyyy(String(v.item_metadata?.date || "").slice(0, 10))})</li>`).join("")
    const allergies = String(profile?.allergies || "").trim()
    const conditions = String(profile?.conditions || "").trim()
    win.document.write(`<!doctype html><html><head><title>Visit Snapshot</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#111;line-height:1.5}h1{margin:0 0 4px}h2{margin:18px 0 6px;font-size:15px;border-bottom:1px solid #ddd;padding-bottom:4px}ul{margin:6px 0;padding-left:20px}p{margin:4px 0;font-size:13px}</style></head><body><h1>Doctor Visit Snapshot</h1><p><strong>Provider:</strong> ${activeDoctorName} · <strong>Date:</strong> ${formatLocalMmDdYyyy(activeApptDateRaw.slice(0, 10) || getLocalTodayIso())} · <strong>Reason:</strong> ${activeReason}</p>${allergies ? `<p><strong>Allergies:</strong> ${allergies}</p>` : ""}${conditions ? `<p><strong>Conditions:</strong> ${conditions}</p>` : ""}${draft.whatChanged ? `<h2>What Changed Since Last Visit</h2><p>${draft.whatChanged.replace(/\n/g, "<br/>")}</p>` : ""}<h2>Questions for This Visit</h2><ul>${qList || "<li>None listed</li>"}</ul><h2>Current Saved Medications</h2><ul>${medList || "<li>None listed</li>"}</ul><h2>Latest Vitals</h2><ul>${vList || "<li>None recorded</li>"}</ul><script>window.print()</script></body></html>`)
    win.document.close()
  }

  // Vault item CRUD helpers for CorrespondenceLogModal (zero extra queries)
  const addVaultItem = async (item: any) => {
    if (!userId) return null
    const { data, error } = await supabase
      .from("vault_items")
      .insert([{ ...item, user_id: userId }])
      .select()
      .single()
    if (error) throw error
    return data
  }
  const updateVaultItem = async (id: string, updates: any) => {
    if (!userId) return
    const { error } = await supabase.from("vault_items").update(updates).eq("id", id).eq("user_id", userId)
    if (error) throw error
  }
  const deleteVaultItem = async (id: string) => {
    if (!userId) return
    const { error } = await supabase.from("vault_items").delete().eq("id", id).eq("user_id", userId)
    if (error) throw error
  }

  // Universal in-memory search results
  const universalResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    const hits: Array<{ id: string; kind: string; title: string; sub?: string; onOpen: () => void }> = []
    for (const m of savedMeds) {
      if (String(m.title || "").toLowerCase().includes(q)) {
        hits.push({
          id: `med-${m.id}`,
          kind: "Med",
          title: m.title,
          sub: m.item_metadata?.dosage || "",
          onOpen: () => router.push("/?page=type-health-records&tab=meds"),
        })
      }
    }
    for (const hi of healthIssues) {
      if (hi.title.toLowerCase().includes(q)) {
        hits.push({
          id: `issue-${hi.id}`,
          kind: "Issue",
          title: hi.title,
          sub: hi.status,
          onOpen: () => router.push(`/?page=type-health-records&tab=issues&issue=${encodeURIComponent(hi.id)}`),
        })
      }
    }
    for (const d of doctors) {
      if (d.name.toLowerCase().includes(q) || (d.specialty || "").toLowerCase().includes(q)) {
        hits.push({
          id: `doc-${d.id}`,
          kind: "Doctor",
          title: d.name,
          sub: d.specialty || "",
          onOpen: () => router.push("/?page=type-health-records&tab=doctors"),
        })
      }
    }
    for (const c of allCorrespondence) {
      if (c.subject.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q)) {
        hits.push({
          id: `corr-${c.id}`,
          kind: "Correspondence",
          title: c.subject,
          sub: `${c.providerName} · ${formatLocalMmDdYyyy(c.date)}`,
          onOpen: () => {
            setSearchOpen(false)
            setCorrespondenceOpen({ open: true, openForm: false })
          },
        })
      }
    }
    for (const n of notes) {
      if ((n.title || "").toLowerCase().includes(q) || (n.text || "").toLowerCase().includes(q)) {
        hits.push({
          id: `note-${n.id}`,
          kind: "Note",
          title: n.title || "Note",
          onOpen: () => onSwitchToClassic("notes"),
        })
      }
    }
    for (const qu of questions) {
      if (qu.question.toLowerCase().includes(q)) {
        hits.push({
          id: `q-${qu.id}`,
          kind: "Question",
          title: qu.question,
          onOpen: () => {
            setSearchOpen(false)
            handleSelectStage("before")
          },
        })
      }
    }
    return hits.slice(0, 25)
  }, [searchQuery, savedMeds, healthIssues, doctors, allCorrespondence, notes, questions, router, onSwitchToClassic])

  const renderSection = (
    key: string,
    title: string,
    icon: React.ReactNode,
    badge: string | undefined,
    children: React.ReactNode
  ) => {
    const phaseList =
      stage === "before"
        ? visitCfg.phases.before
        : stage === "during"
          ? visitCfg.phases.during
          : visitCfg.phases.after
    const cfgIdx = phaseList.findIndex((s) => s.id === key)
    const cfgItem = cfgIdx >= 0 ? phaseList[cfgIdx] : undefined
    if (cfgItem && !cfgItem.visible) return null
    const isOpen = key in openSections ? openSections[key] !== false : (cfgItem ? cfgItem.defaultOpen : true)
    return (
      <section
        style={{ order: cfgIdx >= 0 ? cfgIdx : 99 }}
        className="rounded-2xl border border-white/10 bg-slate-900/70 overflow-hidden"
      >
        <button
          type="button"
          onClick={() => toggleSection(key)}
          aria-expanded={isOpen}
          className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.04] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-white min-w-0">
            {isOpen ? <ChevronUp className="h-4 w-4 text-gray-400 shrink-0" /> : <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />}
            {icon}
            <span className="truncate">{title}</span>
          </span>
          {badge && (
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold text-gray-300 shrink-0">
              {badge}
            </span>
          )}
        </button>
        {isOpen && <div className="px-3.5 pb-3.5 pt-1 border-t border-white/5 space-y-2.5">{children}</div>}
      </section>
    )
  }

  return (
    <div className="h-screen w-full bg-slate-950 text-gray-100 flex flex-col overflow-hidden">
      {/* TOP HEADER */}
      <header className="shrink-0 bg-slate-900/95 border-b border-white/10 px-3 sm:px-5 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <HealthTooltip content="Back to the previous page">
              <button
                type="button"
                onClick={onExit}
                aria-label="Back to the previous page"
                className="min-h-[36px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </button>
            </HealthTooltip>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Stethoscope className="h-4 w-4 text-emerald-400 shrink-0" />
                <h1 className="text-sm sm:text-base font-bold text-white truncate">{activeDoctorName}</h1>
              </div>
              <p className="text-[11px] text-gray-400 truncate">
                {activeApptDateRaw ? formatLocalMmDdYyyy(activeApptDateRaw.slice(0, 10)) : "Today"} · {activeReason}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <HealthTooltip content="Search meds, issues, labs, doctors, notes, correspondence, and questions without losing your draft">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Universal health search"
                className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 inline-flex items-center justify-center cursor-pointer"
              >
                <Search className="h-4 w-4" />
              </button>
            </HealthTooltip>
            <HealthTooltip content="Open Notes drawer without losing your visit draft">
              <button
                type="button"
                onClick={() => setNotesDrawerOpen(true)}
                aria-label="Open Health Notes"
                className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Notes</span>
              </button>
            </HealthTooltip>
            <CollapseAllToggle allExpanded={allSectionsOpen} onToggle={toggleAllSections} showLabel={false} />
            <HealthTooltip content="Choose default visit screen (Visit Mode or Classic)">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-label="Visit Mode settings"
                className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Settings className="h-4 w-4" />
              </button>
            </HealthTooltip>
            <HealthTooltip content="Switch to the Classic Doctor Visit Hub screen">
              <button
                type="button"
                onClick={() => onSwitchToClassic()}
                className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-blue-400" />
                <span>Classic Visit Hub</span>
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Visit selector row + optional settings bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
            <label htmlFor="visit-mode-selector" className="text-[11px] font-semibold text-gray-400 shrink-0">
              Change visit:
            </label>
            <select
              id="visit-mode-selector"
              value={selectedVisitId === "auto" ? "quick" : selectedVisitId}
              onChange={(e) => setSelectedVisitId(e.target.value)}
              className="h-8 flex-1 min-w-[200px] max-w-md px-2.5 rounded-lg bg-slate-800 border border-white/15 text-xs text-white"
            >
              <option value="quick">Quick visit (no appointment)</option>
              {upcomingAppointments.length > 0 && (
                <optgroup label={`Upcoming Appointments (${upcomingAppointments.length})`}>
                  {upcomingAppointments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatLocalMmDdYyyy(String(a.item_metadata?.date || "").slice(0, 10))} · {a.item_metadata?.doctor || a.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {gcalEvents.length > 0 && (
                <optgroup label={`Google Calendar Events (${gcalEvents.length})`}>
                  {gcalEvents.map((ev) => (
                    <option key={`gcal:${ev.id}`} value={`gcal:${ev.id}`}>
                      [Cal] {formatLocalMmDdYyyy(String(ev.start?.dateTime || ev.start?.date || "").slice(0, 10))} · {ev.summary}
                    </option>
                  ))}
                </optgroup>
              )}
              {allDoctorsSorted.length > 0 && (
                <optgroup label={`All My Doctors (${allDoctorsSorted.length})`}>
                  {allDoctorsSorted.map((d) => (
                    <option key={`doc:${d.id || d.name}`} value={`doc:${d.id || d.name}`}>
                      [Doctor] {d.name}{d.specialty ? ` · ${d.specialty}` : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {pastAppointments.length > 0 && (
                <optgroup label={`Past Appointments (${pastAppointments.length})`}>
                  {pastAppointments.map((a) => (
                    <option key={a.id} value={a.id}>
                      [Past] {formatLocalMmDdYyyy(String(a.item_metadata?.date || "").slice(0, 10))} · {a.item_metadata?.doctor || a.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {activeGcalEvent && (
              <HealthTooltip content="Save this Google Calendar event as a Health Hub Appointment so it tracks with your visits.">
                <button
                  type="button"
                  disabled={savingGcalAsAppt}
                  onClick={() => void handlePromoteGcalToAppointment(activeGcalEvent)}
                  aria-label="Save Google Calendar event as Appointment"
                  className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{savingGcalAsAppt ? "Saving..." : "Save as Appointment"}</span>
                </button>
              </HealthTooltip>
            )}
          </div>

          {settingsOpen && (
            <div className="flex items-center gap-2 text-xs bg-slate-800/90 px-3 py-1.5 rounded-lg border border-white/10">
              <span className="text-gray-300 font-semibold">Default visit screen:</span>
              <button
                type="button"
                onClick={() => onChangeDefaultVisitScreen("visit_mode")}
                className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                  defaultVisitScreen === "visit_mode" ? "bg-emerald-600 text-white" : "bg-white/5 text-gray-400"
                }`}
              >
                Visit Mode
              </button>
              <button
                type="button"
                onClick={() => onChangeDefaultVisitScreen("classic")}
                className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                  defaultVisitScreen === "classic" ? "bg-blue-600 text-white" : "bg-white/5 text-gray-400"
                }`}
              >
                Classic
              </button>
            </div>
          )}
        </div>

        {/* Scope Switch (This visit / This doctor / Everything) + Customize Sections */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="inline-flex items-center rounded-xl bg-slate-900 border border-white/10 p-0.5 gap-0.5 text-[11px]">
            {(
              [
                { id: "this_visit" as VisitScopeMode, label: `This visit (${scopeCounts.this_visit})`, tip: "Show items linked to this appointment plus open items for this doctor." },
                { id: "this_doctor" as VisitScopeMode, label: `This doctor (${scopeCounts.this_doctor})`, tip: "Show items across all visits with this doctor." },
                { id: "everything" as VisitScopeMode, label: `Everything (${scopeCounts.everything})`, tip: "Show all health items across all doctors and visits." },
              ]
            ).map((opt) => (
              <HealthTooltip key={opt.id} content={opt.tip}>
                <button
                  type="button"
                  onClick={() => setVisitScope(opt.id)}
                  aria-pressed={visitScope === opt.id}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                    visitScope === opt.id
                      ? "bg-emerald-600 text-white"
                      : "text-slate-300 hover:bg-white/5"
                  }`}
                >
                  {opt.label}
                </button>
              </HealthTooltip>
            ))}
          </div>

          <HealthTooltip content="Show, hide, or reorder Visit Mode sections (saved on this device).">
            <button
              type="button"
              onClick={() => setLayoutEditorOpen((v) => !v)}
              aria-expanded={layoutEditorOpen}
              className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Settings className="h-3 w-3 text-blue-300" />
              <span>Sections ({UNIFIED_VISIT_SECTIONS.length - visitLayout.hidden.length}/{UNIFIED_VISIT_SECTIONS.length})</span>
            </button>
          </HealthTooltip>
        </div>

        {layoutEditorOpen && (
          <div className="rounded-xl bg-slate-950/90 border border-slate-700 p-2.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between text-slate-300 font-bold">
              <span>Show, hide &amp; reorder Visit Mode sections (saved per device)</span>
              <button
                type="button"
                onClick={() => updateVisitLayout(getDefaultVisitSectionLayout())}
                className="text-[10px] text-blue-300 hover:underline cursor-pointer"
              >
                Reset order
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {visitLayout.order.map((secId, idx) => {
                const def = UNIFIED_VISIT_SECTIONS.find((s) => s.id === secId)
                if (!def) return null
                const visible = !visitLayout.hidden.includes(secId)
                return (
                  <div key={secId} className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800">
                    <label className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visible}
                        onChange={(e) =>
                          updateVisitLayout({
                            ...visitLayout,
                            hidden: e.target.checked
                              ? visitLayout.hidden.filter((h) => h !== secId)
                              : [...visitLayout.hidden, secId],
                          })
                        }
                        className="accent-emerald-500"
                      />
                      <span className="truncate text-slate-200">{def.label}</span>
                    </label>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => updateVisitLayout({ ...visitLayout, order: reorderVisitSection(visitLayout.order, secId, "up") })}
                        aria-label={`Move ${def.label} up`}
                        className="p-0.5 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === visitLayout.order.length - 1}
                        onClick={() => updateVisitLayout({ ...visitLayout, order: reorderVisitSection(visitLayout.order, secId, "down") })}
                        aria-label={`Move ${def.label} down`}
                        className="p-0.5 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </header>

      {/* MAIN CONTENT (Single column on phones, 1 or 2 columns on wide screens per Visit Hub Settings) */}
      <main className={`flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 pb-24 ${visitCfg.largeTextInOffice ? "text-base" : ""}`}>
        <div className="max-w-6xl mx-auto">
          {/* ==================== BEFORE ==================== */}
          {stage === "before" && (
            <div className={`grid grid-cols-1 ${visitCfg.columnsOnWide === 2 ? "lg:grid-cols-2" : ""} gap-3.5`}>
              {/* a) Questions for this visit */}
              {!visitLayout.hidden.includes("questions") && renderSection(
                "questions",
                "Questions for this visit",
                <HelpCircle className="h-4 w-4 text-amber-400 shrink-0" />,
                `${visitQuestions.filter((q) => q.answered).length}/${visitQuestions.length} ticked`,
                <>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="text"
                        value={newQuestionText}
                        onChange={(e) => setNewQuestionText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddQuestion() } }}
                        placeholder="Add a question to ask..."
                        className="w-full h-11 pl-3 pr-10 rounded-xl bg-slate-800 border border-white/15 text-xs sm:text-sm text-white"
                      />
                      <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                        <VoiceInputButton
                          fieldLabel="Visit question"
                          onTranscript={(t) => setNewQuestionText((p) => (p ? `${p} ${t}` : t))}
                        />
                      </div>
                    </div>
                    <HealthTooltip content="Save question to your Questions list">
                      <button
                        type="button"
                        onClick={handleAddQuestion}
                        className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </HealthTooltip>
                  </div>
                  {visitQuestions.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">No questions yet. Type or dictate one above.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {visitQuestions.map((q) => (
                        <label
                          key={q.id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                            q.answered
                              ? "bg-emerald-950/20 border-emerald-500/30 text-gray-400 line-through"
                              : "bg-black/25 border-white/10 text-gray-100 hover:border-white/20"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(q.answered)}
                            onChange={() => handleToggleQuestion(q)}
                            className="mt-0.5 h-4 w-4 rounded accent-emerald-500 cursor-pointer shrink-0"
                          />
                          <span className="text-xs sm:text-sm leading-snug [overflow-wrap:anywhere]">{q.question}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* b) My current meds */}
              {!visitLayout.hidden.includes("meds") && renderSection(
                "meds",
                "My current meds",
                <Pill className="h-4 w-4 text-emerald-400 shrink-0" />,
                `${savedMeds.length} saved`,
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <HealthTooltip content="Choose which meds to bring for this visit, edit how you take them now, add OTC/eye drops, and open Show Doctor views">
                      <button
                        type="button"
                        onClick={() => setMedListModalOpen(true)}
                        aria-label="Choose meds for this visit"
                        className="min-h-[44px] px-3 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/45 text-emerald-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pill className="h-3.5 w-3.5" /> Choose meds for this visit
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Open drug interaction checker on Medications page (your Visit Mode draft is saved automatically)">
                      <button
                        type="button"
                        onClick={() => router.push("/?page=type-health-records&tab=meds")}
                        className="min-h-[44px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" /> Check interactions
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Print or save PDF of your current saved medications to show your doctor">
                      <button
                        type="button"
                        onClick={handlePrintMeds}
                        className="min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" /> Show doctor (Print / PDF)
                      </button>
                    </HealthTooltip>
                  </div>
                  {savedMeds.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">No saved medications found.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {savedMeds.map((m) => (
                        <div key={m.id} className="px-3 py-2 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white truncate">{m.title}</span>
                          <span className="text-gray-400 shrink-0">
                            {[m.item_metadata?.dosage, m.item_metadata?.frequency].filter(Boolean).join(" · ") || "Saved"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* c) Recent contact with this doctor */}
              {!visitLayout.hidden.includes("correspondence") && renderSection(
                "correspondence",
                "Recent contact with this doctor",
                <MessageSquare className="h-4 w-4 text-cyan-400 shrink-0" />,
                openDoctorFollowUps.length > 0 ? `${openDoctorFollowUps.length} open` : `${doctorCorrespondence.length}`,
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <HealthTooltip content="Log a new call, portal message, or note with this provider">
                      <button
                        type="button"
                        onClick={() => setCorrespondenceOpen({ open: true, openForm: true })}
                        className="min-h-[44px] px-3 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/45 text-cyan-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Log contact
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Open full Correspondence Log">
                      <button
                        type="button"
                        onClick={() => setCorrespondenceOpen({ open: true, openForm: false })}
                        className="min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 text-xs font-semibold cursor-pointer"
                      >
                        View all
                      </button>
                    </HealthTooltip>
                  </div>
                  {doctorCorrespondence.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">No recent correspondence logged.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {doctorCorrespondence.map((c) => (
                        <div key={c.id} className="p-2.5 rounded-xl bg-black/25 border border-white/10 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white truncate">{c.subject}</span>
                            <span className="text-[10px] text-gray-400 shrink-0">{formatLocalMmDdYyyy(c.date)}</span>
                          </div>
                          {c.summary && <p className="text-[11px] text-gray-400 line-clamp-2">{c.summary}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* d) Latest labs & vitals */}
              {!visitLayout.hidden.includes("labsVitals") && renderSection(
                "labsVitals",
                "Latest labs & vitals",
                <FlaskConical className="h-4 w-4 text-cyan-400 shrink-0" />,
                `${latestVitals.length} vitals`,
                <>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => router.push("/?page=type-health-records&tab=labs")}
                      className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-cyan-200 cursor-pointer"
                    >
                      Open Lab Results →
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push("/?page=type-health-records&tab=vitals")}
                      className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-blue-200 cursor-pointer"
                    >
                      Open Vitals →
                    </button>
                  </div>
                  {latestVitals.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">No recent vitals recorded.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {latestVitals.map((v) => (
                        <div key={v.id} className="p-2.5 rounded-xl bg-black/25 border border-white/10 text-xs">
                          <div className="text-[10px] text-gray-400 uppercase">{v.title}</div>
                          <div className="font-bold text-white mt-0.5">
                            {v.item_metadata?.value} {v.item_metadata?.unit || ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* e) Health issues & What changed since last visit */}
              {!visitLayout.hidden.includes("issues") && renderSection(
                "issues",
                "Health issues & what changed",
                <Activity className="h-4 w-4 text-rose-400 shrink-0" />,
                `${healthIssues.length} issues`,
                <>
                  {healthIssues.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {healthIssues.slice(0, 8).map((hi) => (
                        <button
                          key={hi.id}
                          type="button"
                          onClick={() => router.push(`/?page=type-health-records&tab=issues&issue=${encodeURIComponent(hi.id)}`)}
                          className="px-2.5 py-1 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-xs font-medium text-rose-200 cursor-pointer"
                        >
                          {hi.title}
                        </button>
                      ))}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-[11px] font-semibold text-gray-300">
                        What changed since last visit {activeAppointment?.id ? "(syncs to Supabase with this visit)" : "(saved locally)"}
                      </label>
                      {activeAppointment?.id && (
                        <button
                          type="button"
                          disabled={savingWhatChanged}
                          onClick={() => void handleSaveWhatChangedToDb()}
                          className="text-[10px] font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer disabled:opacity-50"
                        >
                          {savingWhatChanged ? "Saving..." : "Save to visit"}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <textarea
                        rows={3}
                        value={draft.whatChanged}
                        onChange={(e) => updateDraft((p) => ({ ...p, whatChanged: e.target.value }))}
                        onBlur={() => void handleSaveWhatChangedToDb()}
                        placeholder="New symptoms, side effects, improvements, or questions..."
                        className="w-full p-3 pr-10 rounded-xl bg-slate-800 border border-white/15 text-xs sm:text-sm text-white"
                      />
                      <div className="absolute right-2 top-2">
                        <VoiceInputButton
                          fieldLabel="What changed since last visit"
                          onTranscript={(t) => updateDraft((p) => ({ ...p, whatChanged: p.whatChanged ? `${p.whatChanged} ${t}` : t }))}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* f) Bring with me */}
              {!visitLayout.hidden.includes("bringWithMe") && renderSection(
                "bringWithMe",
                "Bring with me",
                <FileText className="h-4 w-4 text-purple-400 shrink-0" />,
                `${visitReferrals.length + visitLetters.length} docs`,
                <>
                  <HealthTooltip content="Print a clean Visit Snapshot (questions, meds, vitals, allergies — no card numbers or passwords)">
                    <button
                      type="button"
                      onClick={handlePrintSnapshot}
                      className="min-h-[44px] w-full sm:w-auto px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Printer className="h-4 w-4" /> Print Visit Snapshot
                    </button>
                  </HealthTooltip>
                  <p className="text-[11px] text-amber-300/80">
                    Never include card numbers or passwords in your visit snapshot.
                  </p>
                  <div className="space-y-1.5">
                    {visitReferrals.map((r) => (
                      <div key={r.id} className="px-3 py-2 rounded-xl bg-black/25 border border-white/10 text-xs flex items-center justify-between gap-2">
                        <span className="truncate"><strong className="text-purple-300">Referral:</strong> {r.specialist_name || r.specialty || r.reason || "Referral"}</span>
                        <button type="button" onClick={() => onSwitchToClassic("referrals")} className="text-cyan-300 hover:underline shrink-0 cursor-pointer">Open</button>
                      </div>
                    ))}
                    {visitLetters.map((l) => (
                      <div key={l.id} className="px-3 py-2 rounded-xl bg-black/25 border border-white/10 text-xs flex items-center justify-between gap-2">
                        <span className="truncate"><strong className="text-blue-300">Letter:</strong> {l.attachment_name || l.notes || l.doctor_name || "Doctor Letter"}</span>
                        <button type="button" onClick={() => onSwitchToClassic("letters")} className="text-cyan-300 hover:underline shrink-0 cursor-pointer">Open</button>
                      </div>
                    ))}
                    {visitReferrals.length === 0 && visitLetters.length === 0 && (
                      <p className="text-xs text-gray-500 italic">No referrals or letters linked for this provider.</p>
                    )}
                  </div>
                </>
              )}

              {/* Additional unified registry sections in Visit Mode (condensed cards matching Classic hub) */}
              {!visitLayout.hidden.includes("nextAppt") && renderSection(
                "nextAppt",
                "Next appointment",
                <CalendarIcon className="h-4 w-4 text-blue-400 shrink-0" />,
                activeApptDateRaw ? formatLocalMmDdYyyy(activeApptDateRaw.slice(0, 10)) : "Not set",
                <div className="text-xs space-y-1">
                  <div className="font-bold text-white">{activeDoctorName}</div>
                  <div className="text-slate-300">{activeReason}</div>
                  {activeAppointment?.item_metadata?.location && (
                    <div className="text-slate-400">{activeAppointment.item_metadata.location}</div>
                  )}
                  <button type="button" onClick={() => onSwitchToClassic("nextAppt")} className="text-blue-300 hover:underline font-semibold cursor-pointer">
                    Open full Next Appointment →
                  </button>
                </div>
              )}

              {!visitLayout.hidden.includes("snapshot") && renderSection(
                "snapshot",
                "Snapshot (allergies, conditions, insurance)",
                <User className="h-4 w-4 text-teal-400 shrink-0" />,
                profile ? "Profile loaded" : "View",
                <div className="text-xs space-y-1.5">
                  <div><strong className="text-rose-300">Allergies:</strong> <span className="text-slate-200">{profile?.allergies || "None listed"}</span></div>
                  <div><strong className="text-amber-300">Conditions:</strong> <span className="text-slate-200">{profile?.conditions || "None listed"}</span></div>
                  <div><strong className="text-blue-300">Insurance:</strong> <span className="text-slate-200">{profile?.insurance_provider || "Not listed"}</span></div>
                  <button type="button" onClick={() => onSwitchToClassic("snapshot")} className="text-teal-300 hover:underline font-semibold cursor-pointer">
                    Open full Snapshot →
                  </button>
                </div>
              )}

              {!visitLayout.hidden.includes("notes") && renderSection(
                "notes",
                "My Notes",
                <FileText className="h-4 w-4 text-amber-400 shrink-0" />,
                `${scopedNotes.length}`,
                <div className="space-y-1.5 text-xs">
                  {scopedNotes.length === 0 ? (
                    <p className="text-gray-500 italic">No notes in this scope.</p>
                  ) : (
                    scopedNotes.slice(0, 4).map((n) => (
                      <div key={n.id} className="p-2 rounded-xl bg-black/25 border border-white/10">
                        <div className="font-semibold text-white truncate">{n.title || "Note"}</div>
                        {n.text && <p className="text-[11px] text-slate-400 line-clamp-2">{n.text}</p>}
                      </div>
                    ))
                  )}
                  <button type="button" onClick={() => onSwitchToClassic("notes")} className="text-amber-300 hover:underline font-semibold cursor-pointer">
                    Open My Notes →
                  </button>
                </div>
              )}

              {!visitLayout.hidden.includes("letters") && renderSection(
                "letters",
                "Letters from Doctors",
                <Mail className="h-4 w-4 text-sky-400 shrink-0" />,
                `${scopedLetters.length}`,
                <div className="space-y-1.5 text-xs">
                  {scopedLetters.length === 0 ? (
                    <p className="text-gray-500 italic">No doctor letters in this scope.</p>
                  ) : (
                    scopedLetters.slice(0, 4).map((l) => (
                      <div key={l.id} className="p-2 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-2">
                        <span className="truncate text-slate-200">{l.attachment_name || l.notes || l.doctor_name || "Doctor Letter"}</span>
                        <button type="button" onClick={() => onSwitchToClassic("letters")} className="text-sky-300 hover:underline shrink-0 cursor-pointer">Open</button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {!visitLayout.hidden.includes("referrals") && renderSection(
                "referrals",
                "Referrals",
                <Share2 className="h-4 w-4 text-indigo-400 shrink-0" />,
                `${scopedReferrals.length}`,
                <div className="space-y-1.5 text-xs">
                  {scopedReferrals.length === 0 ? (
                    <p className="text-gray-500 italic">No referrals in this scope.</p>
                  ) : (
                    scopedReferrals.slice(0, 4).map((r) => (
                      <div key={r.id} className="p-2 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-2">
                        <span className="truncate text-slate-200">{r.specialist_name || r.specialty || r.reason || "Referral"}</span>
                        <button type="button" onClick={() => onSwitchToClassic("referrals")} className="text-indigo-300 hover:underline shrink-0 cursor-pointer">Open</button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {!visitLayout.hidden.includes("summary") && renderSection(
                "summary",
                "Visit Summary",
                <FileCheck2 className="h-4 w-4 text-emerald-400 shrink-0" />,
                `${scopedSummaries.length}`,
                <div className="space-y-1.5 text-xs">
                  {scopedSummaries.length === 0 ? (
                    <p className="text-gray-500 italic">No visit summaries in this scope.</p>
                  ) : (
                    scopedSummaries.slice(0, 3).map((s) => (
                      <div key={s.id} className="p-2 rounded-xl bg-black/25 border border-white/10">
                        <div className="font-semibold text-white truncate">{s.doctor_name || "Visit Summary"}</div>
                        <p className="text-[11px] text-slate-400 line-clamp-2">{s.summary_text || s.title || "Saved summary"}</p>
                      </div>
                    ))
                  )}
                  <button type="button" onClick={() => onSwitchToClassic("summary")} className="text-emerald-300 hover:underline font-semibold cursor-pointer">
                    Open Visit Summaries →
                  </button>
                </div>
              )}

              {!visitLayout.hidden.includes("visits") && renderSection(
                "visits",
                "Appointments (past visits)",
                <Clock className="h-4 w-4 text-slate-300 shrink-0" />,
                `${pastAppointments.length}`,
                <div className="space-y-1.5 text-xs">
                  {pastAppointments.length === 0 ? (
                    <p className="text-gray-500 italic">No past visits logged.</p>
                  ) : (
                    pastAppointments.slice(0, 4).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedVisitId(p.id)}
                        className="w-full text-left p-2 rounded-xl bg-black/25 hover:bg-white/5 border border-white/10 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate text-slate-200">{p.item_metadata?.doctor || p.title}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">{formatLocalMmDdYyyy(String(p.item_metadata?.date || "").slice(0, 10))}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== DURING ==================== */}
          {stage === "during" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {renderSection(
                "duringNotes",
                "Live Visit Notes",
                <FileText className="h-4 w-4 text-blue-400 shrink-0" />,
                "Autosaved locally",
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["Medication change", "Add a timestamped medication change note"],
                        ["Test / order requested", "Add a timestamped test or lab order note"],
                        ["Next step / follow-up", "Add a timestamped next step or follow-up note"],
                        ["Next appointment", "Add a timestamped next appointment reminder"],
                      ] as const
                    ).map(([label, tip]) => (
                      <HealthTooltip key={label} content={tip}>
                        <button
                          type="button"
                          onClick={() => appendTimestampedNote(label)}
                          className="min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-blue-600/25 border border-white/15 hover:border-blue-400/50 text-xs font-semibold text-gray-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5 text-blue-400" /> {label}
                        </button>
                      </HealthTooltip>
                    ))}
                    <HealthTooltip content="Insert current timestamp into notes">
                      <button
                        type="button"
                        onClick={() => appendTimestampedNote()}
                        className="min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Clock className="h-3.5 w-3.5" /> Timestamp
                      </button>
                    </HealthTooltip>
                  </div>
                  <div className="relative">
                    <textarea
                      rows={10}
                      value={draft.liveNotes}
                      onChange={(e) => updateDraft((p) => ({ ...p, liveNotes: e.target.value }))}
                      placeholder="Type or tap the mic to capture what the doctor says..."
                      className="w-full p-3.5 pr-11 rounded-xl bg-slate-800 border border-white/15 text-sm text-white leading-relaxed"
                    />
                    <div className="absolute right-2 top-2">
                      <VoiceInputButton
                        fieldLabel="Live visit notes"
                        size="md"
                        onTranscript={(t) => updateDraft((p) => ({ ...p, liveNotes: p.liveNotes ? `${p.liveNotes}\n${t}` : t }))}
                      />
                    </div>
                  </div>
                </>
              )}

              {renderSection(
                "duringQuestions",
                "Question Checklist",
                <HelpCircle className="h-4 w-4 text-amber-400 shrink-0" />,
                `${visitQuestions.filter((q) => q.answered).length}/${visitQuestions.length}`,
                <>
                  {visitQuestions.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">No questions added yet. Add them in the Before tab.</p>
                  ) : (
                    <div className="space-y-2">
                      {visitQuestions.map((q) => (
                        <label
                          key={q.id}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                            q.answered
                              ? "bg-emerald-950/20 border-emerald-500/35 text-gray-400 line-through"
                              : "bg-black/25 border-white/10 text-white hover:border-white/25"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(q.answered)}
                            onChange={() => handleToggleQuestion(q)}
                            className="mt-0.5 h-5 w-5 rounded accent-emerald-500 cursor-pointer shrink-0"
                          />
                          <span className="text-sm leading-snug [overflow-wrap:anywhere]">{q.question}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ==================== AFTER ==================== */}
          {stage === "after" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {renderSection(
                "afterSummary",
                "Visit Summary",
                <FileCheck2 className="h-4 w-4 text-emerald-400 shrink-0" />,
                "Editable · plain assembly",
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <HealthTooltip content="Assemble your notes, answered questions, and medication changes into the summary box (no AI claims)">
                      <button
                        type="button"
                        onClick={() => updateDraft((p) => ({ ...p, summaryText: buildAssembledSummary() }))}
                        className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-cyan-200 cursor-pointer"
                      >
                        Assemble from my notes
                      </button>
                    </HealthTooltip>
                  </div>
                  <div className="relative">
                    <textarea
                      rows={8}
                      value={draft.summaryText || buildAssembledSummary()}
                      onChange={(e) => updateDraft((p) => ({ ...p, summaryText: e.target.value }))}
                      placeholder="Review or edit your after-visit summary..."
                      className="w-full p-3.5 pr-11 rounded-xl bg-slate-800 border border-white/15 text-xs sm:text-sm text-white leading-relaxed"
                    />
                    <div className="absolute right-2 top-2">
                      <VoiceInputButton
                        fieldLabel="Visit summary"
                        onTranscript={(t) => updateDraft((p) => ({ ...p, summaryText: `${p.summaryText || buildAssembledSummary()}\n${t}`.trim() }))}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <HealthTooltip content="Save this summary to your Visit Summaries">
                      <button
                        type="button"
                        disabled={savingSummary}
                        onClick={handleSaveSummaryOnly}
                        className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                      >
                        {savingSummary ? "Saving..." : "Save Summary"}
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Save summary and mark this appointment Completed">
                      <button
                        type="button"
                        disabled={finishingVisit}
                        onClick={handleFinishVisit}
                        className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{finishingVisit ? "Finishing..." : "Finish visit"}</span>
                      </button>
                    </HealthTooltip>
                  </div>
                </>
              )}

              {renderSection(
                "afterOrders",
                "Orders, Follow-Ups & Next Steps",
                <MessageSquare className="h-4 w-4 text-cyan-400 shrink-0" />,
                undefined,
                <>
                  <p className="text-xs text-gray-400">
                    Log any lab orders, referrals, or follow-up calls directly into Correspondence, or jump to update your medications and schedule the next visit.
                  </p>
                  <div className="flex flex-col sm:flex-row flex-wrap gap-2">
                    <HealthTooltip content="Open Correspondence Log form prefilled for this doctor to track orders and follow-ups">
                      <button
                        type="button"
                        onClick={() => setCorrespondenceOpen({ open: true, openForm: true })}
                        className="min-h-[44px] px-4 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/50 text-cyan-100 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <MessageSquare className="h-4 w-4" /> Log orders &amp; follow-ups
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Go to Medications to update dosages or add prescriptions">
                      <button
                        type="button"
                        onClick={() => router.push("/?page=type-health-records&tab=meds")}
                        className="min-h-[44px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-100 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Pill className="h-4 w-4 text-emerald-400" /> Update meds
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Go to Appointments to schedule your next visit">
                      <button
                        type="button"
                        onClick={() => router.push("/?page=type-health-records&tab=appointments")}
                        className="min-h-[44px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-100 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <CalendarIcon className="h-4 w-4 text-blue-400" /> Schedule next appointment
                      </button>
                    </HealthTooltip>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </main>

      {/* BOTTOM SEGMENTED BAR: BEFORE | DURING | AFTER */}
      <nav
        aria-label="Visit stage"
        className="shrink-0 bg-slate-900/95 border-t border-white/10 px-3 py-2 backdrop-blur-md"
      >
        <div className="max-w-lg mx-auto grid grid-cols-3 gap-2">
          {(
            [
              ["before", "BEFORE", "Prep questions, meds, labs, correspondence, and snapshot"],
              ["during", "DURING", "Live notes, quick-add buttons, and question checklist"],
              ["after", "AFTER", "Assemble summary, log orders/follow-ups, and finish visit"],
            ] as const
          ).map(([id, label, tip]) => (
            <HealthTooltip key={id} content={tip}>
              <button
                type="button"
                onClick={() => handleSelectStage(id)}
                aria-pressed={stage === id}
                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-black tracking-wider transition-all cursor-pointer ${
                  stage === id
                    ? "bg-emerald-600 text-white shadow-lg shadow-emerald-600/25"
                    : "bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10"
                }`}
              >
                {label}
              </button>
            </HealthTooltip>
          ))}
        </div>
      </nav>

      {/* UNIVERSAL IN-MEMORY SEARCH + QUICK-LINK CHIPS DRAWER */}
      {searchOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9850] flex justify-end bg-black/75 backdrop-blur-sm"
            onClick={() => setSearchOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Look up anything without losing your visit draft"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg h-full bg-[#0f172a] border-l border-white/15 shadow-2xl flex flex-col overflow-hidden text-gray-100"
            >
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#0b1120]">
                <span className="text-sm font-bold text-white inline-flex items-center gap-2">
                  <Search className="h-4 w-4 text-cyan-400" />
                  Look up anything (draft saved)
                </span>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                >
                  Back to visit
                </button>
              </div>
              <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search meds, issues, doctors, notes, correspondence, questions..."
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-800 border border-white/15 text-sm text-white"
                />
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                    Quick-link pages (draft auto-restores when you return)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: "Meds", onClick: () => router.push("/?page=type-health-records&tab=meds") },
                      { label: "Labs", onClick: () => router.push("/?page=type-health-records&tab=labs") },
                      { label: "Vitals", onClick: () => router.push("/?page=type-health-records&tab=vitals") },
                      { label: "Health Issues", onClick: () => router.push("/?page=type-health-records&tab=issues") },
                      { label: "My Doctors", onClick: () => router.push("/?page=type-health-records&tab=doctors") },
                      {
                        label: "Correspondence",
                        onClick: () => {
                          setSearchOpen(false)
                          setCorrespondenceOpen({ open: true, openForm: false })
                        },
                      },
                      { label: "Condition Explorer", onClick: () => router.push("/?page=type-health-records&tab=conditions") },
                      { label: "Notes", onClick: () => onSwitchToClassic("notes") },
                      { label: "Letters", onClick: () => onSwitchToClassic("letters") },
                      { label: "Referrals", onClick: () => onSwitchToClassic("referrals") },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={chip.onClick}
                        className="min-h-[36px] px-3 rounded-lg bg-white/5 hover:bg-blue-600/25 border border-white/10 text-xs font-semibold text-gray-200 cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
                {searchQuery.trim() && (
                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    {universalResults.length === 0 ? (
                      <p className="text-xs text-gray-500 py-4 text-center">No matching records in memory.</p>
                    ) : (
                      universalResults.map((hit) => (
                        <button
                          key={hit.id}
                          type="button"
                          onClick={hit.onOpen}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-left flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{hit.title}</div>
                            {hit.sub && <div className="text-[11px] text-gray-400 truncate">{hit.sub}</div>}
                          </div>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 text-[10px] font-bold shrink-0">
                            {hit.kind}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* IN-PLACE CORRESPONDENCE LOG MODAL */}
      <CorrespondenceLogModal
        isOpen={correspondenceOpen.open}
        onClose={() => setCorrespondenceOpen({ open: false, openForm: false })}
        mode={activeProviderRef?.id ? "provider" : "master"}
        provider={activeProviderRef}
        initialOpenForm={correspondenceOpen.openForm}
        records={records}
        doctors={rawDoctors}
        facilities={rawFacilities}
        addItem={addVaultItem}
        updateItem={updateVaultItem}
        deleteItem={deleteVaultItem}
      />

      {/* INLINE NOTES DRAWER (keeps Visit Mode mounted so typed draft stays intact) */}
      {notesDrawerOpen && (
        <div className="fixed inset-0 z-[100050] bg-slate-950/95 backdrop-blur-md flex flex-col overflow-hidden">
          <div className="shrink-0 px-3 sm:px-5 py-2.5 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setNotesDrawerOpen(false)}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Back to visit
            </button>
            <span className="text-xs font-bold text-slate-300">Health Notes (your visit draft is preserved)</span>
          </div>
          <div className="flex-1 overflow-y-auto px-3 sm:px-6 pb-8">
            <DoctorVisitHub
              standaloneSection="notes"
              onClose={() => setNotesDrawerOpen(false)}
              onNavigateTab={(tab) => {
                setNotesDrawerOpen(false)
                router.push(`/?page=type-health-records&tab=${tab}`)
              }}
              theme="dark"
            />
          </div>
        </div>
      )}

      {/* SHARED VISIT MEDICATION LIST MODAL */}
      <VisitMedListModal
        open={medListModalOpen}
        onClose={() => setMedListModalOpen(false)}
        userId={userId}
        doctorName={activeDoctorName}
        appointmentRecord={activeAppointment}
        allMedRecords={allMedRecords}
        profileAllergies={profile?.allergies || ""}
      />

      {/* SHARED HEALTH HUB SETTINGS MODAL (scrolled directly to Doctor Visit Hub section) */}
      <HealthHubSettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        userId={userId}
        initialSection="visit-hub"
      />
    </div>
  )
}
