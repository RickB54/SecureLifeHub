"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Calendar as CalendarIcon,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  FlaskConical,
  HelpCircle,
  Link2,
  Loader2,
  Lock,
  Mail,
  Pill,
  Plus,
  Search,
  Share2,
  Sparkles,
  Stethoscope,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from "lucide-react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"
import { toast } from "sonner"
import { CONDITION_EXPLORER_ENABLED, HEALTH_LABELS } from "@/lib/health-labels"
import { SYMPTOM_LIBRARY_GROUPS } from "@/lib/symptom-library"
import { CollapsibleWriteupSections, MarkdownWriteupEditor } from "./health-ui/markdown-view"
import { CustomFieldsEditor, ImportWriteupModal } from "./health-issue-templates-ui"
import { saveUserIssueTemplate, type IssueCustomField } from "@/lib/health-issue-customization"
import { stripMarkdown } from "@/lib/health-markdown"
import { getTodayDateString } from "./doctor-visit-hub/doctor-visit-types"
import {
  BODY_AREA_DEFAULTS,
  CONDITION_WATCH_STATUS_OPTIONS,
  DIARY_TRIGGER_DEFAULTS,
  FAMILY_CONDITION_DEFAULTS,
  FAMILY_RELATIVE_DEFAULTS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_STATUS_STYLES,
  ISSUE_TYPE_DEFAULTS,
  REFERRAL_PIPELINE_OPTIONS,
  SPECIALIST_ROLE_DEFAULTS,
  SUGGESTED_ISSUE_QUESTIONS,
  SYMPTOM_FREQUENCY_OPTIONS,
  TEST_STATUS_OPTIONS,
  TEST_TYPE_DEFAULTS,
  TREATMENT_RESULT_OPTIONS,
  TREATMENT_TYPE_DEFAULTS,
  cleanupOrphanedLinks,
  createConditionWatch,
  createIssueEntry,
  deleteConditionWatch,
  deleteIssueEntry,
  fetchConditionWatchForIssue,
  fetchFamilyHistoryEntries,
  fetchIssueEntries,
  formatIsoDateFriendly,
  formatIssueSince,
  getIssueFileSignedUrl,
  getTodayIsoLocal,
  linkItemToIssue,
  searchHpoSymptoms,
  unlinkItemFromIssue,
  updateConditionWatch,
  updateHealthIssue,
  updateIssueEntry,
  uploadIssuePrivateFile,
  type HealthConditionWatch,
  type HealthIssue,
  type HealthIssueEntry,
  type HealthIssueLink,
  type HealthIssueLinkItemType,
  type HpoSearchResult,
} from "@/lib/health-issues-api"
import { SmartSelect } from "./health-ui/smart-select"
import {
  DoctorCombobox,
  FacilityCombobox,
  extractDoctorsFromRecords,
  extractFacilitiesFromRecords,
} from "./health-ui/health-field-helpers"
import { HealthTooltip } from "./health-ui/health-tooltip"
import { MedicationDidYouMean } from "./health-ui/medication-did-you-mean"
import { loadSectionCalendarMapping } from "@/lib/calendar-section-config"
import { supabase } from "@/lib/supabase"
import { isRealLabTest } from "@/lib/lab-results-meta-classifier"
import { fetchAllLabTrends, fetchLabReportsPage } from "@/lib/lab-results-api"
import type { LabReport, LabTrendPoint } from "@/lib/lab-results-types"
import {
  fetchHealthLetters,
  fetchHealthNotes,
  fetchHealthProfile,
  fetchHealthReferrals,
  fetchQuestions,
  fetchVisitSummaries,
  saveHealthNote,
  saveQuestion,
} from "./doctor-visit-hub/doctor-visit-api"
import type {
  HealthLetter,
  HealthNote,
  HealthProfile,
  HealthQuestion,
  HealthReferral,
  HealthVisitSummary,
} from "./doctor-visit-hub/doctor-visit-types"
import { openCaseSummaryPdf, type CaseSummaryPdfOptions } from "./health-issue-pdf"

const DETAIL_SECTIONS_STORAGE_KEY = "slh_health_issue_detail_sections_v1"

interface HealthIssueDetailProps {
  userId: string
  issue: HealthIssue
  allLinks: HealthIssueLink[]
  sharedHealthRecords: any[]
  onBack: () => void
  onIssueUpdated: (updated: HealthIssue) => void
  onNavigateHealthTab?: (tab: string) => void
  onAddMedicalHistory?: (prefill: { title: string; doctor: string; date: string; notes: string }) => Promise<string | null>
}

export function HealthIssueDetail({
  userId,
  issue,
  allLinks,
  sharedHealthRecords,
  onBack,
  onIssueUpdated,
  onNavigateHealthTab,
  onAddMedicalHistory,
}: HealthIssueDetailProps) {
  const [loading, setLoading] = useState(true)
  const [entries, setEntries] = useState<HealthIssueEntry[]>([])
  const [familyHistory, setFamilyHistory] = useState<HealthIssueEntry[]>([])
  const [conditionsWatch, setConditionsWatch] = useState<HealthConditionWatch[]>([])

  // Lazy-loaded visit-hub & lab items (fetched once when opening an issue, zero polling)
  const [visitSummaries, setVisitSummaries] = useState<HealthVisitSummary[]>([])
  const [referrals, setReferrals] = useState<HealthReferral[]>([])
  const [letters, setLetters] = useState<HealthLetter[]>([])
  const [notes, setNotes] = useState<HealthNote[]>([])
  const [questions, setQuestions] = useState<HealthQuestion[]>([])
  const [profile, setProfile] = useState<HealthProfile | null>(null)
  const [labReports, setLabReports] = useState<LabReport[]>([])
  const [labTrends, setLabTrends] = useState<LabTrendPoint[]>([])

  // Collapsible sections (ALL expanded by default; remembered on device via useEffect)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DETAIL_SECTIONS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setOpenSections(parsed)
      }
    } catch {
      // ignore
    }
  }, [])

  const ALL_DETAIL_SECTION_KEYS = [
    "summary",
    "symptoms",
    "visitLog",
    "timeline",
    "diary",
    "treatments",
    "tests",
    "specialists",
    "conditionsWatch",
    "familyHistory",
    "lettersNotes",
    "questions",
    "photos",
    "documents",
  ]
  const isSectionOpen = (key: string) => (key in openSections ? openSections[key] : true)
  const allDetailSectionsOpen = ALL_DETAIL_SECTION_KEYS.every((k) => isSectionOpen(k))
  const toggleAllDetailSections = () => {
    const nextVal = !allDetailSectionsOpen
    const next: Record<string, boolean> = {}
    ALL_DETAIL_SECTION_KEYS.forEach((k) => {
      next[k] = nextVal
    })
    setOpenSections(next)
    try {
      localStorage.setItem(DETAIL_SECTIONS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }
  const toggleSection = (key: string) => {
    const next = { ...openSections, [key]: !isSectionOpen(key) }
    setOpenSections(next)
    try {
      localStorage.setItem(DETAIL_SECTIONS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  // Doctors, facilities, appointments, medications from already-loaded sharedHealthRecords
  const doctors = useMemo(() => extractDoctorsFromRecords(sharedHealthRecords), [sharedHealthRecords])
  const facilities = useMemo(() => extractFacilitiesFromRecords(sharedHealthRecords), [sharedHealthRecords])
  const appointments = useMemo(
    () =>
      sharedHealthRecords.filter(
        (r) =>
          r.type === "appointment" ||
          r.category === "Appointments" ||
          r.item_metadata?.is_appointment === true ||
          r.item_metadata?.custom_type === "appointment"
      ),
    [sharedHealthRecords]
  )
  const medications = useMemo(
    () =>
      sharedHealthRecords.filter(
        (r) => r.type === "medication" || r.category === "Medications" || r.item_metadata?.is_medication === true
      ),
    [sharedHealthRecords]
  )

  // Lazy load issue entries, condition watch, family history, and linkable module records once when opened
  useEffect(() => {
    let mounted = true
    setLoading(true)
    Promise.all([
      fetchIssueEntries(userId, issue.id),
      fetchFamilyHistoryEntries(userId),
      fetchConditionWatchForIssue(userId, issue.id),
      fetchVisitSummaries(userId).catch(() => []),
      fetchHealthReferrals(userId).catch(() => []),
      fetchHealthLetters(userId).catch(() => []),
      fetchHealthNotes(userId).catch(() => []),
      fetchQuestions(userId).catch(() => []),
      fetchHealthProfile(userId).catch(() => null),
      fetchLabReportsPage(userId, 0, 30).then((r) => r.reports).catch(() => []),
      fetchAllLabTrends(userId).catch(() => []),
    ])
      .then(([ent, fam, cw, vs, ref, lettr, nts, qs, prof, labs, trends]) => {
        if (!mounted) return
        setEntries(ent)
        setFamilyHistory(fam)
        setConditionsWatch(cw)
        setVisitSummaries(vs)
        setReferrals(ref)
        setLetters(lettr)
        setNotes(nts)
        setQuestions(qs)
        setProfile(prof)
        setLabReports(labs)
        setLabTrends(trends)

        // Clean up orphaned links silently
        const issueLinks = allLinks.filter((l) => l.issue_id === issue.id)
        const idSets: Partial<Record<HealthIssueLinkItemType, Set<string>>> = {
          appointment: new Set(appointments.map((a) => a.id)),
          visit_summary: new Set(vs.map((x) => x.id)),
          referral: new Set(ref.map((x) => x.id)),
          letter: new Set(lettr.map((x) => x.id)),
          note: new Set(nts.map((x) => x.id)),
          question: new Set(qs.map((x) => x.id)),
          lab: new Set(labs.map((x) => x.id)),
          medication: new Set(medications.map((m) => m.id)),
          doctor: new Set(doctors.map((d) => d.id)),
          facility: new Set(facilities.map((f) => f.id)),
        }
        const orphans = issueLinks
          .filter((l) => {
            const set = idSets[l.item_type]
            return set && set.size > 0 && !set.has(l.item_id)
          })
          .map((l) => l.id)
        if (orphans.length > 0) {
          cleanupOrphanedLinks(userId, orphans).catch(() => {})
        }
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, issue.id])

  // Links for this issue
  const issueLinks = useMemo(() => allLinks.filter((l) => l.issue_id === issue.id), [allLinks, issue.id])
  const linkedIdSet = (type: HealthIssueLinkItemType) =>
    new Set(issueLinks.filter((l) => l.item_type === type).map((l) => l.item_id))

  const linkedAppointments = useMemo(() => {
    const ids = linkedIdSet("appointment")
    return appointments.filter((a) => ids.has(a.id))
  }, [appointments, issueLinks])

  const linkedVisits = useMemo(() => {
    const ids = linkedIdSet("visit_summary")
    return visitSummaries.filter((v) => ids.has(v.id))
  }, [visitSummaries, issueLinks])

  const linkedReferrals = useMemo(() => {
    const ids = linkedIdSet("referral")
    return referrals.filter((r) => ids.has(r.id))
  }, [referrals, issueLinks])

  const linkedLetters = useMemo(() => {
    const ids = linkedIdSet("letter")
    return letters.filter((l) => ids.has(l.id))
  }, [letters, issueLinks])

  const linkedNotes = useMemo(() => {
    const ids = linkedIdSet("note")
    return notes.filter((n) => ids.has(n.id))
  }, [notes, issueLinks])

  const linkedQuestions = useMemo(() => {
    const ids = linkedIdSet("question")
    return questions.filter((q) => ids.has(q.id))
  }, [questions, issueLinks])

  const linkedLabs = useMemo(() => {
    const ids = linkedIdSet("lab")
    return labReports.filter((r) => ids.has(r.id))
  }, [labReports, issueLinks])

  const linkedMeds = useMemo(() => {
    const ids = linkedIdSet("medication")
    return medications.filter((m) => ids.has(m.id))
  }, [medications, issueLinks])

  // Partition entries by entry_type
  const symptomEntries = useMemo(() => entries.filter((e) => e.entry_type === "symptom"), [entries])
  const diaryEntries = useMemo(() => entries.filter((e) => e.entry_type === "diary"), [entries])
  const treatmentEntries = useMemo(
    () =>
      entries
        .filter((e) => e.entry_type === "treatment")
        .sort((a, b) => (b.entry_date || "").localeCompare(a.entry_date || "")),
    [entries]
  )
  const testEntries = useMemo(() => entries.filter((e) => e.entry_type === "test"), [entries])
  const specialistEntries = useMemo(() => entries.filter((e) => e.entry_type === "specialist"), [entries])
  const pastEventEntries = useMemo(() => entries.filter((e) => e.entry_type === "past_event"), [entries])
  const photoEntries = useMemo(() => entries.filter((e) => e.entry_type === "photo"), [entries])
  const documentEntries = useMemo(() => entries.filter((e) => e.entry_type === "document"), [entries])

  // ============================================================================
  // SUMMARY EDITING + CALENDAR FOLLOW-UP + MEDICAL HISTORY HAND-OFF
  // ============================================================================
  const [editingSummary, setEditingSummary] = useState(false)
  const [summaryDraft, setSummaryDraft] = useState(issue.summary || "")
  const [fullWriteupDraft, setFullWriteupDraft] = useState(issue.full_writeup || "")
  const [customFieldsDraft, setCustomFieldsDraft] = useState<IssueCustomField[]>(
    Array.isArray(issue.custom_fields) ? (issue.custom_fields as IssueCustomField[]) : []
  )
  const [showImportWriteup, setShowImportWriteup] = useState(false)
  const [showLetterModal, setShowLetterModal] = useState(false)
  const [letterDoctor, setLetterDoctor] = useState("")
  const [statusDraft, setStatusDraft] = useState(issue.status)
  const [severityDraft, setSeverityDraft] = useState(issue.severity)
  const [nextStepDraft, setNextStepDraft] = useState(issue.next_step || "")
  const [followUpDraft, setFollowUpDraft] = useState(issue.follow_up_on || "")
  const [privateDraft, setPrivateDraft] = useState(issue.private)
  const [includeCalDetails, setIncludeCalDetails] = useState(false)
  const [addingToCal, setAddingToCal] = useState(false)

  useEffect(() => {
    setSummaryDraft(issue.summary || "")
    setFullWriteupDraft(issue.full_writeup || "")
    setCustomFieldsDraft(Array.isArray(issue.custom_fields) ? (issue.custom_fields as IssueCustomField[]) : [])
    setStatusDraft(issue.status)
    setSeverityDraft(issue.severity)
    setNextStepDraft(issue.next_step || "")
    setFollowUpDraft(issue.follow_up_on || "")
    setPrivateDraft(issue.private)
  }, [issue])

  const handleSaveSummary = async () => {
    try {
      const updated = await updateHealthIssue(userId, issue.id, {
        summary: summaryDraft.trim() || null,
        full_writeup: fullWriteupDraft.trim() || null,
        custom_fields: customFieldsDraft,
        status: statusDraft,
        severity: severityDraft,
        next_step: nextStepDraft.trim() || null,
        follow_up_on: followUpDraft || null,
        private: privateDraft,
      })
      onIssueUpdated(updated)
      setEditingSummary(false)
      toast.success("Case summary updated")
    } catch (err: any) {
      toast.error(err?.message || "Could not update summary")
    }
  }

  const handleSaveAsTemplate = async () => {
    const name = window.prompt("Template name:", issue.title || issue.issue_type || "My template")
    if (!name || !name.trim()) return
    await saveUserIssueTemplate(
      {
        name: name.trim(),
        issue_type: issue.issue_type,
        status: issue.status,
        started_text: issue.started_text || "",
        body_areas: issue.body_areas || [],
        default_symptoms: [],
        default_questions: [],
        default_treatments: [],
        default_tests: [],
        custom_fields: (issue.custom_fields as IssueCustomField[]) || [],
        summary_skeleton: issue.summary || null,
        color: issue.color || "blue",
        icon: issue.icon || "activity",
        sort_order: 0,
      },
      userId
    )
    toast.success(`Saved template "${name.trim()}"`)
  }

  const handleSaveAsDoctorLetter = async () => {
    const body = [
      issue.summary ? stripMarkdown(issue.summary) : "",
      issue.full_writeup ? issue.full_writeup : "",
    ]
      .filter(Boolean)
      .join("\n\n")
    try {
      const saved = await saveHealthNote(
        {
          title: `Letter regarding: ${issue.title}`,
          text: body || `Notes regarding ${issue.title}`,
          note_type: "Letter to a doctor",
          issue_id: issue.id,
          date: getTodayDateString(),
          date_type: "Date written",
          doctor_name: letterDoctor.trim(),
          given_to_doctor: false,
        },
        userId
      )
      await linkItemToIssue(userId, issue.id, "note", saved.id).catch(() => {})
      setShowLetterModal(false)
      setLetterDoctor("")
      toast.success("Saved as Letter to a doctor in My Notes")
    } catch (err: any) {
      toast.error(err?.message || "Could not create letter")
    }
  }

  const addEventToHealthCalendar = async (opts: {
    dateIso: string
    detailTitle: string
    detailDesc?: string
    existingEventId?: string | null
    onSavedEventId: (eventId: string) => Promise<void>
  }) => {
    if (!opts.dateIso) {
      toast.error("Please set a date first")
      return
    }
    if (opts.existingEventId) {
      toast.info("Already added to your Google Calendar")
      return
    }
    setAddingToCal(true)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) {
        toast.error("Sign in to add events to Google Calendar")
        return
      }
      const mapping = loadSectionCalendarMapping()
      const healthCalId = mapping.health?.[0] || "primary"
      const res = await fetch("/api/google-calendar/create-event", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          calendarId: healthCalId,
          start: opts.dateIso.slice(0, 10),
          allDay: true,
          summary: includeCalDetails ? opts.detailTitle : "Follow-up",
          description: includeCalDetails ? opts.detailDesc : undefined,
          isMedical: false,
          includeDetails: includeCalDetails,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json?.error || "Connect Google Calendar in Calendar settings first")
        return
      }
      const evId = json?.event?.id || json?.id || `cal-${Date.now()}`
      await opts.onSavedEventId(evId)
      toast.success(`Added "${includeCalDetails ? opts.detailTitle : "Follow-up"}" to your Health calendar`)
    } catch (err: any) {
      toast.error(err?.message || "Failed to add to Google Calendar")
    } finally {
      setAddingToCal(false)
    }
  }

  const handleHandOffToMedicalHistory = async () => {
    if (!onAddMedicalHistory) {
      onNavigateHealthTab?.("records")
      return
    }
    if (issue.medical_history_item_id) {
      toast.info("Already added to Medical History")
      return
    }
    const lastDoc = specialistEntries[0]?.data?.doctor_name || linkedReferrals[0]?.specialist_name || ""
    const histId = await onAddMedicalHistory({
      title: issue.title,
      doctor: lastDoc,
      date: issue.started_on || getTodayIsoLocal(),
      notes: `${issue.status}. ${issue.summary || ""}`.trim(),
    })
    if (histId) {
      const updated = await updateHealthIssue(userId, issue.id, { medical_history_item_id: histId })
      onIssueUpdated(updated)
      toast.success("Added to Medical History and linked")
    }
  }

  // ============================================================================
  // FIND RELATED ITEMS (zero extra queries — searches already-loaded records)
  // ============================================================================
  const [showRelatedModal, setShowRelatedModal] = useState(false)
  const [selectedSuggestions, setSelectedSuggestions] = useState<Record<string, boolean>>({})

  const relatedSuggestions = useMemo(() => {
    const terms = new Set<string>()
    issue.title
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 4)
      .forEach((w) => terms.add(w))
    issue.body_areas.forEach((b) =>
      b
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length >= 4)
        .forEach((w) => terms.add(w))
    )
    symptomEntries.forEach((s) =>
      String(s.data?.name || "")
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length >= 4)
        .forEach((w) => terms.add(w))
    )
    const termList = Array.from(terms)
    if (termList.length === 0) return []

    const matchesText = (txt: string) => {
      const lower = txt.toLowerCase()
      return termList.some((t) => lower.includes(t))
    }

    const existingKey = new Set(issueLinks.map((l) => `${l.item_type}:${l.item_id}`))
    const out: Array<{ key: string; type: HealthIssueLinkItemType; id: string; label: string; sub: string }> = []

    appointments.forEach((a) => {
      const k = `appointment:${a.id}`
      if (!existingKey.has(k) && matchesText(`${a.title || ""} ${a.notes || ""} ${a.item_metadata?.reason || ""}`)) {
        out.push({ key: k, type: "appointment", id: a.id, label: a.title || "Appointment", sub: "Appointment" })
      }
    })
    visitSummaries.forEach((v) => {
      const k = `visit_summary:${v.id}`
      if (!existingKey.has(k) && matchesText(`${v.title || ""} ${v.doctor_name || ""} ${v.summary_text || ""}`)) {
        out.push({ key: k, type: "visit_summary", id: v.id, label: `Visit: ${v.title || v.doctor_name || "Doctor"}`, sub: v.date || "Visit Summary" })
      }
    })
    referrals.forEach((r) => {
      const k = `referral:${r.id}`
      if (!existingKey.has(k) && matchesText(`${r.specialty || ""} ${r.reason || ""} ${r.specialist_name || ""}`)) {
        out.push({ key: k, type: "referral", id: r.id, label: `Referral: ${r.specialty || r.specialist_name}`, sub: r.status || "Referral" })
      }
    })
    letters.forEach((l) => {
      const k = `letter:${l.id}`
      if (!existingKey.has(k) && matchesText(`${l.doctor_name || ""} ${l.notes || ""}`)) {
        out.push({ key: k, type: "letter", id: l.id, label: l.doctor_name || "Doctor Letter", sub: "Letter" })
      }
    })
    notes.forEach((n) => {
      const k = `note:${n.id}`
      if (!existingKey.has(k) && matchesText(`${n.title || ""} ${n.text || ""}`)) {
        out.push({ key: k, type: "note", id: n.id, label: n.title || "Health Note", sub: "Note" })
      }
    })
    questions.forEach((q) => {
      const k = `question:${q.id}`
      if (!existingKey.has(k) && matchesText(`${q.question || ""} ${q.answer_notes || ""}`)) {
        out.push({ key: k, type: "question", id: q.id, label: q.question, sub: "Question" })
      }
    })
    medications.forEach((m) => {
      const k = `medication:${m.id}`
      if (!existingKey.has(k) && matchesText(`${m.title || ""} ${m.notes || ""} ${m.item_metadata?.purpose || ""}`)) {
        out.push({ key: k, type: "medication", id: m.id, label: m.title || "Medication", sub: "Medication" })
      }
    })
    labReports.forEach((r) => {
      const k = `lab:${r.id}`
      if (!existingKey.has(k) && matchesText(`${r.lab_name || ""} ${r.ordering_physician || ""} ${r.summary_text || ""}`)) {
        out.push({ key: k, type: "lab", id: r.id, label: `${r.lab_name} (${r.date_collected || ""})`, sub: "Lab Report" })
      }
    })
    return out
  }, [issue, symptomEntries, issueLinks, appointments, visitSummaries, referrals, letters, notes, questions, medications, labReports])

  const handleLinkSelectedSuggestions = async () => {
    const toLink = relatedSuggestions.filter((s) => selectedSuggestions[s.key])
    for (const s of toLink) {
      await linkItemToIssue(userId, issue.id, s.type, s.id)
    }
    setShowRelatedModal(false)
    setSelectedSuggestions({})
    toast.success(`Linked ${toLink.length} related item${toLink.length === 1 ? "" : "s"}`)
  }

  // ============================================================================
  // SYMPTOMS (250+ library + HPO API search + Custom)
  // ============================================================================
  const [showSymptomPicker, setShowSymptomPicker] = useState(false)
  const [symptomSearch, setSymptomSearch] = useState("")
  const [hpoResults, setHpoResults] = useState<HpoSearchResult[]>([])
  const [searchingHpo, setSearchingHpo] = useState(false)
  const [customSymptomName, setCustomSymptomName] = useState("")

  const existingSymptomNames = useMemo(
    () => new Set(symptomEntries.map((e) => String(e.data?.name || "").toLowerCase())),
    [symptomEntries]
  )

  const handleHpoSearch = async () => {
    if (symptomSearch.trim().length < 2) return
    setSearchingHpo(true)
    const items = await searchHpoSymptoms(symptomSearch)
    setHpoResults(items)
    setSearchingHpo(false)
  }

  const handleToggleLibrarySymptom = async (name: string, hpoId?: string) => {
    const existing = symptomEntries.find((e) => String(e.data?.name || "").toLowerCase() === name.toLowerCase())
    if (existing) {
      await deleteIssueEntry(userId, existing.id, issue.id, "symptom")
      setEntries((prev) => prev.filter((e) => e.id !== existing.id))
      return
    }
    const created = await createIssueEntry(userId, {
      issue_id: issue.id,
      entry_type: "symptom",
      entry_date: issue.started_on,
      date_text: issue.started_text,
      data: {
        name,
        hpo_id: hpoId || null,
        severity: 5,
        frequency: "Comes and goes",
        last_noticed: getTodayIsoLocal(),
        body_areas: [],
        notes: "",
      },
    })
    setEntries((prev) => [created, ...prev])
  }

  // ============================================================================
  // SYMPTOM DIARY + CHART (30 / 90 / 365 / all)
  // ============================================================================
  const [diaryDate, setDiaryDate] = useState(getTodayIsoLocal())
  const [diarySeverity, setDiarySeverity] = useState(5)
  const [diaryFlare, setDiaryFlare] = useState(false)
  const [diarySleepDisturbed, setDiarySleepDisturbed] = useState(false)
  const [diaryTriggers, setDiaryTriggers] = useState<string[]>([])
  const [diaryNotes, setDiaryNotes] = useState("")
  const [diaryRange, setDiaryRange] = useState<"30" | "90" | "365" | "all">("90")

  const handleAddDiary = async (e: React.FormEvent) => {
    e.preventDefault()
    const created = await createIssueEntry(userId, {
      issue_id: issue.id,
      entry_type: "diary",
      entry_date: diaryDate || getTodayIsoLocal(),
      date_text: null,
      data: {
        severity: diarySeverity,
        flare: diaryFlare,
        sleep_disturbed: diarySleepDisturbed,
        triggers: diaryTriggers,
        notes: diaryNotes.trim(),
      },
    })
    setEntries((prev) => [created, ...prev])
    setDiaryNotes("")
    setDiaryFlare(false)
    setDiarySleepDisturbed(false)
    setDiaryTriggers([])
    toast.success("Diary entry saved")
  }

  const diaryChartData = useMemo(() => {
    const nowMs = Date.now()
    const daysLimit = diaryRange === "all" ? Infinity : Number(diaryRange)
    return [...diaryEntries]
      .filter((d) => {
        if (!d.entry_date) return false
        if (daysLimit === Infinity) return true
        const parts = d.entry_date.slice(0, 10).split("-").map(Number)
        if (parts.length !== 3) return true
        const dt = new Date(parts[0], parts[1] - 1, parts[2]).getTime()
        return (nowMs - dt) / (1000 * 60 * 60 * 24) <= daysLimit
      })
      .sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date)))
      .map((d) => ({
        date: formatIsoDateFriendly(d.entry_date),
        severity: Number(d.data?.severity ?? 0),
        flare: Boolean(d.data?.flare),
      }))
  }, [diaryEntries, diaryRange])

  const diaryStats = useMemo(() => {
    if (diaryChartData.length === 0) return { avg: "—", worst: "—", flares: 0 }
    const avg = (diaryChartData.reduce((s, d) => s + d.severity, 0) / diaryChartData.length).toFixed(1)
    const worst = Math.max(...diaryChartData.map((d) => d.severity))
    const flares = diaryChartData.filter((d) => d.flare).length
    return { avg, worst, flares }
  }, [diaryChartData])

  // ============================================================================
  // TREATMENTS, TESTS, SPECIALISTS, CONDITIONS WATCH, FAMILY HISTORY, PAST EVENTS
  // ============================================================================
  const [txName, setTxName] = useState("")
  const [txType, setTxType] = useState("Prescription")
  const [txStart, setTxStart] = useState(getTodayIsoLocal())
  const [txEnd, setTxEnd] = useState("")
  const [txHow, setTxHow] = useState("")
  const [txResult, setTxResult] = useState("Partly")
  const [txPrescriber, setTxPrescriber] = useState("")
  const [txNotes, setTxNotes] = useState("")

  const handleAddTreatment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!txName.trim()) return
    const created = await createIssueEntry(userId, {
      issue_id: issue.id,
      entry_type: "treatment",
      entry_date: txStart || null,
      date_text: null,
      data: {
        name: txName.trim(),
        treatment_type: txType,
        end_date: txEnd || null,
        how_used: txHow.trim(),
        result: txResult,
        prescriber: txPrescriber,
        notes: txNotes.trim(),
      },
    })
    setEntries((prev) => [created, ...prev])
    setTxName("")
    setTxHow("")
    setTxNotes("")
    toast.success("Treatment added")
  }

  const [testType, setTestType] = useState("Patch test")
  const [testStatus, setTestStatus] = useState("Planned")
  const [testDate, setTestDate] = useState("")
  const [testDoctor, setTestDoctor] = useState("")
  const [testFacility, setTestFacility] = useState("")
  const [testSummary, setTestSummary] = useState("")

  const handleAddTest = async (e: React.FormEvent) => {
    e.preventDefault()
    const created = await createIssueEntry(userId, {
      issue_id: issue.id,
      entry_type: "test",
      entry_date: testDate || null,
      date_text: null,
      data: {
        test_type: testType,
        status: testStatus,
        doctor: testDoctor,
        facility: testFacility,
        result_summary: testSummary.trim(),
      },
    })
    setEntries((prev) => [created, ...prev])
    setTestSummary("")
    toast.success("Test added")
  }

  const [specDocName, setSpecDocName] = useState("")
  const [specDocId, setSpecDocId] = useState<string | null>(null)
  const [specRole, setSpecRole] = useState("Dermatology")
  const [specStatus, setSpecStatus] = useState("Needed")
  const [specDate, setSpecDate] = useState("")
  const [specOutcome, setSpecOutcome] = useState("")

  const handleAddSpecialist = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!specDocName.trim()) return
    const created = await createIssueEntry(userId, {
      issue_id: issue.id,
      entry_type: "specialist",
      entry_date: specDate || null,
      date_text: null,
      data: {
        doctor_id: specDocId,
        doctor_name: specDocName.trim(),
        role: specRole,
        status: specStatus,
        outcome: specOutcome.trim(),
      },
    })
    setEntries((prev) => [created, ...prev])
    setSpecDocName("")
    setSpecOutcome("")
    toast.success("Specialist added")
  }

  const [cwName, setCwName] = useState("")
  const [cwStatus, setCwStatus] = useState<string>("I am curious")
  const [cwDoctorId, setCwDoctorId] = useState<string | null>(null)
  const [cwNotes, setCwNotes] = useState("")

  const handleAddConditionWatch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cwName.trim()) return
    const created = await createConditionWatch(userId, {
      condition_name: cwName.trim(),
      mondo_id: null,
      medlineplus_url: null,
      status: cwStatus,
      issue_id: issue.id,
      doctor_id: cwDoctorId,
      notes: cwNotes.trim() || null,
      show_in_visit_mode: cwStatus !== "I am curious",
    })
    setConditionsWatch((prev) => [created, ...prev])
    setCwName("")
    setCwNotes("")
    toast.success("Condition added")
  }

  const [famRelative, setFamRelative] = useState("Mother")
  const [famCondition, setFamCondition] = useState("Lupus")
  const [famAge, setFamAge] = useState("")
  const [famNotes, setFamNotes] = useState("")

  const handleAddFamilyHistory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!famCondition.trim()) return
    const created = await createIssueEntry(userId, {
      issue_id: issue.id,
      entry_type: "family_history",
      entry_date: null,
      date_text: null,
      data: {
        relative: famRelative,
        condition: famCondition.trim(),
        age_at_diagnosis: famAge.trim(),
        notes: famNotes.trim(),
      },
    })
    setFamilyHistory((prev) => [created, ...prev])
    setFamAge("")
    setFamNotes("")
    toast.success("Family history added")
  }

  const [pastEventTitle, setPastEventTitle] = useState("")
  const [pastEventDateText, setPastEventDateText] = useState("")
  const [timelineFilter, setTimelineFilter] = useState<string>("all")

  const handleAddPastEvent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pastEventTitle.trim()) return
    const isIso = /^\d{4}-\d{2}-\d{2}$/.test(pastEventDateText.trim())
    const created = await createIssueEntry(userId, {
      issue_id: issue.id,
      entry_type: "past_event",
      entry_date: isIso ? pastEventDateText.trim() : null,
      date_text: pastEventDateText.trim() || null,
      data: { title: pastEventTitle.trim() },
    })
    setEntries((prev) => [created, ...prev])
    setPastEventTitle("")
    setPastEventDateText("")
    toast.success("Past event added to timeline")
  }

  // Photos & Documents (private, lazy signed URLs, blurred until tapped)
  const [photoArea, setPhotoArea] = useState("")
  const [photoNote, setPhotoNote] = useState("")
  const [uploadingFile, setUploadingFile] = useState(false)
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({})
  const [unblurredPhotos, setUnblurredPhotos] = useState<Record<string, boolean>>({})
  const photoInputRef = useRef<HTMLInputElement>(null)
  const docInputRef = useRef<HTMLInputElement>(null)

  const handleFileUpload = async (file: File, kind: "photo" | "document") => {
    setUploadingFile(true)
    try {
      const uploaded = await uploadIssuePrivateFile(userId, issue.id, file, kind)
      const created = await createIssueEntry(userId, {
        issue_id: issue.id,
        entry_type: kind,
        entry_date: getTodayIsoLocal(),
        date_text: null,
        data: {
          path: uploaded.path,
          name: uploaded.name,
          size: uploaded.size,
          mime: uploaded.mime,
          area: photoArea.trim(),
          note: photoNote.trim(),
        },
      })
      setEntries((prev) => [created, ...prev])
      setPhotoArea("")
      setPhotoNote("")
      toast.success(kind === "photo" ? "Private photo uploaded" : "Document uploaded")
    } catch (err: any) {
      toast.error(err?.message || "Upload failed")
    } finally {
      setUploadingFile(false)
    }
  }

  const handleRevealPhoto = async (entry: HealthIssueEntry) => {
    const path = entry.data?.path
    if (!path) return
    if (!signedUrls[entry.id]) {
      const url = await getIssueFileSignedUrl(path)
      if (url) setSignedUrls((prev) => ({ ...prev, [entry.id]: url }))
    }
    setUnblurredPhotos((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
  }

  const handleOpenDocument = async (entry: HealthIssueEntry) => {
    const path = entry.data?.path
    if (!path) return
    const url = signedUrls[entry.id] || (await getIssueFileSignedUrl(path))
    if (url) {
      setSignedUrls((prev) => ({ ...prev, [entry.id]: url }))
      window.open(url, "_blank", "noopener,noreferrer")
    } else {
      toast.error("Could not generate secure link")
    }
  }

  // Flagged REAL lab rows for linked Lab reports (never patient-info meta rows)
  const flaggedLabsForLinkedReports = useMemo(() => {
    const linkedReportMap = new Map(linkedLabs.map((r) => [r.id, r]))
    return labTrends
      .filter(
        (pt) =>
          pt.report_id &&
          linkedReportMap.has(pt.report_id) &&
          pt.source_kind !== "previous_column" &&
          isRealLabTest(pt) &&
          (pt.flag_status === "high" || pt.flag_status === "low" || pt.flag_status === "critical")
      )
      .map((pt) => {
        const rep = linkedReportMap.get(pt.report_id!)!
        return {
          reportId: rep.id,
          reportDate: rep.date_collected || pt.date_collected || "",
          labName: rep.lab_name,
          testName: pt.test_name,
          value: `${pt.value_text}${pt.unit ? ` ${pt.unit}` : ""}`,
          flag: pt.flag_status.toUpperCase(),
          ref: pt.reference_text || "",
        }
      })
  }, [linkedLabs, labTrends])

  // Merged Visit Log
  const visitLogRows = useMemo(() => {
    const out: Array<{
      id: string
      kind: "appointment" | "visit_summary"
      date: string
      doctor: string
      specialty?: string
      facility?: string
      reason?: string
      summary?: string
      plan?: string
      followUp?: string
      given?: boolean
    }> = []
    linkedAppointments.forEach((a) => {
      out.push({
        id: a.id,
        kind: "appointment",
        date: String(a.item_metadata?.date || a.created_at || "").slice(0, 10),
        doctor: a.item_metadata?.doctorName || a.item_metadata?.doctor || a.title || "Appointment",
        specialty: a.item_metadata?.specialty || "",
        facility: a.item_metadata?.location || a.item_metadata?.facility || "",
        reason: a.item_metadata?.reason || a.title || "",
        summary: a.notes || "",
      })
    })
    linkedVisits.forEach((v) => {
      out.push({
        id: v.id,
        kind: "visit_summary",
        date: String(v.date || v.created_at || "").slice(0, 10),
        doctor: v.doctor_name || "Doctor",
        specialty: "",
        facility: v.facility_name || "",
        reason: v.title || "",
        summary: v.summary_text || "",
        plan: "",
        followUp: "",
        given: Boolean(v.given_to_doctor),
      })
    })
    return out.sort((a, b) => b.date.localeCompare(a.date))
  }, [linkedAppointments, linkedVisits])

  // Merged Timeline
  const timelineItems = useMemo(() => {
    const list: Array<{ id: string; type: string; sortDate: string; displayDate: string; title: string; detail?: string }> = []
    visitLogRows.forEach((v) =>
      list.push({
        id: `vl-${v.id}`,
        type: "visit",
        sortDate: v.date || "0000-00-00",
        displayDate: formatIsoDateFriendly(v.date) || "No date",
        title: `Visit: ${v.doctor}`,
        detail: v.summary || v.reason,
      })
    )
    linkedReferrals.forEach((r) =>
      list.push({
        id: `ref-${r.id}`,
        type: "referral",
        sortDate: String(r.date || r.created_at || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(r.date || r.created_at),
        title: `Referral: ${r.specialty || r.specialist_name}`,
        detail: r.status,
      })
    )
    linkedLetters.forEach((l) =>
      list.push({
        id: `let-${l.id}`,
        type: "letter",
        sortDate: String(l.date || l.created_at || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(l.date || l.created_at),
        title: `Letter: ${l.doctor_name || "Doctor Letter"}`,
        detail: l.status,
      })
    )
    linkedNotes.forEach((n) =>
      list.push({
        id: `nt-${n.id}`,
        type: "note",
        sortDate: String(n.date || n.created_at || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(n.date || n.created_at),
        title: `Note: ${n.title}`,
      })
    )
    linkedLabs.forEach((l) =>
      list.push({
        id: `lab-${l.id}`,
        type: "lab",
        sortDate: String(l.date_collected || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(l.date_collected),
        title: `Lab Report: ${l.lab_name}`,
      })
    )
    linkedMeds.forEach((m) =>
      list.push({
        id: `med-${m.id}`,
        type: "medication",
        sortDate: String(m.item_metadata?.startDate || m.created_at || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(m.item_metadata?.startDate || m.created_at),
        title: `Medication: ${m.title}`,
        detail: m.item_metadata?.dosage || "",
      })
    )
    diaryEntries.forEach((d) =>
      list.push({
        id: `d-${d.id}`,
        type: "diary",
        sortDate: String(d.entry_date || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(d.entry_date),
        title: `Diary: Severity ${d.data?.severity}/10${d.data?.flare ? " (FLARE)" : ""}`,
        detail: d.data?.notes || "",
      })
    )
    symptomEntries.forEach((s) =>
      list.push({
        id: `sym-${s.id}`,
        type: "symptom",
        sortDate: String(s.entry_date || "").slice(0, 10),
        displayDate: s.entry_date ? formatIsoDateFriendly(s.entry_date) : s.date_text || "Noted",
        title: `Symptom: ${s.data?.name}`,
        detail: `Severity ${s.data?.severity ?? 5}/10`,
      })
    )
    testEntries.forEach((t) =>
      list.push({
        id: `tst-${t.id}`,
        type: "test",
        sortDate: String(t.entry_date || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(t.entry_date) || "Planned",
        title: `Test: ${t.data?.test_type}`,
        detail: t.data?.status,
      })
    )
    photoEntries.forEach((p) =>
      list.push({
        id: `ph-${p.id}`,
        type: "photo",
        sortDate: String(p.entry_date || "").slice(0, 10),
        displayDate: formatIsoDateFriendly(p.entry_date),
        title: `Photo: ${p.data?.area || p.data?.name || "Private photo"}`,
      })
    )
    pastEventEntries.forEach((pe) =>
      list.push({
        id: `pe-${pe.id}`,
        type: "past_event",
        sortDate: String(pe.entry_date || "0000-00-00").slice(0, 10),
        displayDate: pe.entry_date ? formatIsoDateFriendly(pe.entry_date) : pe.date_text || "Past event",
        title: pe.data?.title || "Past event",
      })
    )
    return list
      .filter((item) => timelineFilter === "all" || item.type === timelineFilter)
      .sort((a, b) => b.sortDate.localeCompare(a.sortDate))
  }, [visitLogRows, linkedReferrals, linkedLetters, linkedNotes, linkedLabs, linkedMeds, diaryEntries, symptomEntries, testEntries, photoEntries, pastEventEntries, timelineFilter])

  // Suggested Question quick-add
  const handleAddSuggestedQuestion = async (qText: string) => {
    try {
      const saved = await saveQuestion({ question: qText, answered: false }, userId)
      if (saved?.id) {
        await linkItemToIssue(userId, issue.id, "question", saved.id)
        setQuestions((prev) => [saved, ...prev])
        toast.success("Question added and linked to this issue")
      }
    } catch (err: any) {
      toast.error(err?.message || "Could not add question")
    }
  }

  // Case Summary PDF Modal
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [pdfOpts, setPdfOpts] = useState<CaseSummaryPdfOptions>({
    includePatientName: false,
    patientName: "",
    includePrivateDetails: false,
    includeNotes: true,
    includePhotos: false,
    includeCuriousConditions: false,
    historySinceDate: "",
  })

  const handleGeneratePdf = async () => {
    let photoUrls: Array<{ url: string; date?: string; area?: string; note?: string }> = []
    if (pdfOpts.includePhotos && photoEntries.length > 0) {
      const resolved = await Promise.all(
        photoEntries.slice(0, 6).map(async (p) => {
          const url = signedUrls[p.id] || (await getIssueFileSignedUrl(p.data?.path))
          return url ? { url, date: p.entry_date || undefined, area: p.data?.area, note: p.data?.note } : null
        })
      )
      photoUrls = resolved.filter((x): x is NonNullable<typeof x> => Boolean(x))
    }

    const allergies = (profile?.allergies || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    const todayIso = getTodayIsoLocal()
    const upcomingAppts = appointments
      .filter((a) => String(a.item_metadata?.date || "").slice(0, 10) >= todayIso)
      .slice(0, 5)
      .map((a) => ({
        date: String(a.item_metadata?.date || "").slice(0, 10),
        title: a.title || "Appointment",
        doctor: a.item_metadata?.doctorName || a.item_metadata?.doctor,
        location: a.item_metadata?.location,
      }))

    openCaseSummaryPdf(
      {
        issue,
        symptoms: symptomEntries,
        diary: diaryEntries,
        treatments: treatmentEntries,
        tests: testEntries,
        familyHistory,
        conditionsWatch,
        visitLog: visitLogRows,
        specialists: [
          ...specialistEntries.map((s) => ({
            name: s.data?.doctor_name || "Specialist",
            role: s.data?.role || "",
            status: s.data?.status || "",
            outcome: s.data?.outcome || "",
          })),
          ...linkedReferrals.map((r) => ({
            name: r.specialist_name || r.specialty || "Specialist",
            role: r.specialty || "Referral",
            status: r.status || "Needed",
            outcome: r.reason || "",
          })),
        ],
        flaggedLabs: flaggedLabsForLinkedReports,
        medications: medications.slice(0, 12).map((m) => ({
          name: m.title || "Medication",
          dose: m.item_metadata?.dosage,
          schedule: m.item_metadata?.frequency,
        })),
        allergies,
        upcomingAppointments: upcomingAppts,
        openQuestions: linkedQuestions.filter((q) => !q.answered).map((q) => q.question),
        photoUrls,
      },
      pdfOpts
    )
    setShowPdfModal(false)
  }

  // Helper to render collapsible section wrapper
  const renderSection = (key: string, title: string, icon: React.ReactNode, badge: string | number | null, children: React.ReactNode) => {
    const open = isSectionOpen(key)
    return (
      <section className="rounded-2xl bg-black border border-white/15 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection(key)}
          aria-expanded={open}
          className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            {icon}
            <span className="text-xs font-black uppercase tracking-wider text-white truncate">{title}</span>
            {badge !== null && badge !== undefined && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-gray-300">{badge}</span>
            )}
          </div>
          {open ? <ChevronUp className="h-4 w-4 text-gray-400 shrink-0" /> : <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />}
        </button>
        {open && <div className="p-4 border-t border-white/10 space-y-3">{children}</div>}
      </section>
    )
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to {HEALTH_LABELS.HEALTH_ISSUES}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <HealthTooltip content={allDetailSectionsOpen ? "Collapse all case sections" : "Expand all case sections"}>
            <button
              type="button"
              onClick={toggleAllDetailSections}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
            >
              {allDetailSectionsOpen ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
              <span>{allDetailSectionsOpen ? "Collapse all" : "Expand all"}</span>
            </button>
          </HealthTooltip>

          <HealthTooltip content="Search already-loaded notes, appointments, labs, referrals, and meds for matches with this issue">
            <button
              type="button"
              onClick={() => setShowRelatedModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-cyan-300 cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Find related items{relatedSuggestions.length > 0 ? ` (${relatedSuggestions.length})` : ""}</span>
            </button>
          </HealthTooltip>

          <HealthTooltip content="Generate a clean 1-3 page Letter-size Case Summary PDF for your doctor">
            <button
              type="button"
              onClick={() => setShowPdfModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Case Summary PDF</span>
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Medical History Hand-off Banner when Diagnosed or Resolved */}
      {(issue.status === "Diagnosed" || issue.status === "Resolved") && !issue.medical_history_item_id && (
        <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              This issue is marked <strong>{issue.status}</strong>. Would you like to record it in your Medical History?
            </span>
          </div>
          <button
            type="button"
            onClick={handleHandOffToMedicalHistory}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
          >
            Add to Medical History
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-10 text-center text-xs text-gray-400">
          <Loader2 className="h-5 w-5 inline mr-2 animate-spin text-rose-400" /> Loading case file...
        </div>
      ) : (
        <div className="space-y-3">
          {/* 1. SUMMARY */}
          {renderSection(
            "summary",
            HEALTH_LABELS.SECTION_SUMMARY,
            <Activity className="h-4 w-4 text-rose-400" />,
            `${issue.severity}/10`,
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-black text-white">{issue.title}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ISSUE_STATUS_STYLES[issue.status] || "bg-white/10 text-gray-200 border-white/15"}`}>
                      {issue.status}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-semibold text-gray-300">
                      {issue.issue_type}
                    </span>
                    {issue.private && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                        <Lock className="h-2.5 w-2.5" /> Private
                      </span>
                    )}
                  </div>
                  <div className="text-gray-400">
                    {formatIssueSince(issue)} &bull; Current severity: <strong className="text-white">{issue.severity}/10</strong>
                    {issue.follow_up_on && (
                      <> &bull; Follow-up: <strong className="text-cyan-300">{formatIsoDateFriendly(issue.follow_up_on)}</strong></>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowLetterModal(true)}
                    className="px-2.5 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/35 text-[11px] font-bold text-blue-200 cursor-pointer"
                    title="Create a Letter to a doctor note in My Notes linked to this issue"
                  >
                    Save as Letter
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAsTemplate}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-gray-200 cursor-pointer"
                    title="Save this issue's structure as a reusable starter template"
                  >
                    Save as template
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSummary((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-gray-200 cursor-pointer"
                  >
                    {editingSummary ? "Cancel" : "Edit summary"}
                  </button>
                </div>
              </div>

              {issue.body_areas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {issue.body_areas.map((a) => (
                    <span key={a} className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] text-gray-200">
                      {a}
                    </span>
                  ))}
                </div>
              )}

              {editingSummary ? (
                <div className="space-y-3 p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <SmartSelect
                      fieldKey="health_issue_status"
                      label="Status"
                      value={statusDraft}
                      onChange={setStatusDraft}
                      defaults={ISSUE_STATUS_OPTIONS}
                      compact
                    />
                    <div>
                      <label className="text-[11px] font-bold text-gray-400 block mb-1">Severity ({severityDraft}/10)</label>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        value={severityDraft}
                        onChange={(e) => setSeverityDraft(Number(e.target.value))}
                        className="w-full accent-rose-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-gray-400 block mb-1">Follow-up Date</label>
                      <input
                        type="date"
                        value={followUpDraft}
                        onChange={(e) => setFollowUpDraft(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 block mb-1">Doctor-ready summary (2–5 sentences)</label>
                    <textarea
                      rows={3}
                      value={summaryDraft}
                      onChange={(e) => setSummaryDraft(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-gray-400">Full write-up (unlimited markdown)</label>
                      <button
                        type="button"
                        onClick={() => setShowImportWriteup(true)}
                        className="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-400/35 text-[10px] font-bold text-sky-200 cursor-pointer"
                      >
                        Import write-up
                      </button>
                    </div>
                    <MarkdownWriteupEditor value={fullWriteupDraft} onChange={setFullWriteupDraft} />
                  </div>
                  <CustomFieldsEditor
                    fields={customFieldsDraft}
                    onChange={setCustomFieldsDraft}
                    showPdfCheckboxes
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                    <input
                      value={nextStepDraft}
                      onChange={(e) => setNextStepDraft(e.target.value)}
                      placeholder="Next step (e.g. Schedule patch testing)"
                      className="px-3 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={privateDraft}
                        onChange={(e) => setPrivateDraft(e.target.checked)}
                        className="rounded accent-amber-500"
                      />
                      <span>Private (hide details in Visit Mode / PDFs by default)</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveSummary}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                  >
                    Save changes
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 text-gray-200 leading-relaxed whitespace-pre-wrap">
                    {stripMarkdown(issue.summary) || "No doctor-ready summary yet. Click 'Edit summary' to write 2–5 sentences for your specialist."}
                  </div>
                  {issue.full_writeup && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Full Write-Up</div>
                      <CollapsibleWriteupSections markdown={issue.full_writeup} />
                    </div>
                  )}
                  {Array.isArray(issue.custom_fields) && issue.custom_fields.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {issue.custom_fields.map((cf) => (
                        <div key={cf.id} className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-xs">
                          <div className="text-[10px] font-bold text-slate-400 uppercase">{cf.label}</div>
                          <div className="text-slate-200 mt-0.5 break-words">
                            {cf.type === "checkbox" ? (cf.value ? "Yes" : "No") : cf.type === "link" && cf.value ? (
                              <a href={String(cf.value)} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">
                                {String(cf.value)}
                              </a>
                            ) : String(cf.value || "—")}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {showImportWriteup && (
                    <ImportWriteupModal
                      onImport={(md) => setFullWriteupDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${md}` : md))}
                      onClose={() => setShowImportWriteup(false)}
                    />
                  )}
                  {showLetterModal && (
                    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                      <div className="w-full max-w-md rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-xs text-white">
                        <h3 className="text-sm font-black">Save as Letter to a doctor</h3>
                        <p className="text-slate-400">Creates a My Notes entry of type &quot;Letter to a doctor&quot; linked to this issue.</p>
                        <SmartSelect
                          fieldKey="doctor"
                          label="Doctor (optional)"
                          value={letterDoctor}
                          onChange={setLetterDoctor}
                          previousValues={doctors.map((d) => d.name).filter(Boolean)}
                          placeholder="Choose or type doctor name..."
                        />
                        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                          <button type="button" onClick={() => setShowLetterModal(false)} className="h-8 px-3 rounded-lg bg-slate-800 font-bold cursor-pointer">
                            Cancel
                          </button>
                          <button type="button" onClick={handleSaveAsDoctorLetter} className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 font-black cursor-pointer">
                            Save Letter
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(issue.next_step || issue.follow_up_on) && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-cyan-500/5 border border-cyan-500/20">
                  <div className="text-cyan-200">
                    <strong>Next step:</strong> {issue.next_step || "Follow-up"}
                    {issue.follow_up_on && ` (${formatIsoDateFriendly(issue.follow_up_on)})`}
                  </div>
                  {issue.follow_up_on && (
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-[11px] text-gray-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeCalDetails}
                          onChange={(e) => setIncludeCalDetails(e.target.checked)}
                          className="rounded accent-cyan-500"
                        />
                        <span>Include details</span>
                      </label>
                      <button
                        type="button"
                        disabled={addingToCal || Boolean(issue.follow_up_google_event_id)}
                        onClick={() =>
                          addEventToHealthCalendar({
                            dateIso: issue.follow_up_on!,
                            detailTitle: `Follow-up: ${issue.title}`,
                            detailDesc: issue.next_step || issue.summary || "",
                            existingEventId: issue.follow_up_google_event_id,
                            onSavedEventId: async (evId) => {
                              const upd = await updateHealthIssue(userId, issue.id, { follow_up_google_event_id: evId })
                              onIssueUpdated(upd)
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-cyan-200 font-bold text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        <CalendarIcon className="h-3 w-3" />
                        <span>{issue.follow_up_google_event_id ? "Added to Calendar" : "Add follow-up to Calendar"}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 2. SYMPTOMS */}
          {renderSection(
            "symptoms",
            HEALTH_LABELS.SECTION_SYMPTOMS,
            <AlertTriangle className="h-4 w-4 text-amber-400" />,
            symptomEntries.length,
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowSymptomPicker((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 font-bold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showSymptomPicker ? "Close symptom library" : "Add / pick symptoms (250+ library & HPO search)"}</span>
                </button>
              </div>

              {showSymptomPicker && (
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="h-3.5 w-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={symptomSearch}
                        onChange={(e) => setSymptomSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault()
                            handleHpoSearch()
                          }
                        }}
                        placeholder="Filter library or search NLM HPO for any other symptom..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={searchingHpo || symptomSearch.trim().length < 2}
                      onClick={handleHpoSearch}
                      className="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-cyan-200 font-bold cursor-pointer disabled:opacity-50"
                    >
                      {searchingHpo ? "Searching..." : "Search HPO"}
                    </button>
                  </div>

                  {hpoResults.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-cyan-500/5 border border-cyan-500/20 space-y-1.5">
                      <div className="text-[10px] font-black uppercase text-cyan-300">NLM Clinical Tables HPO Results</div>
                      <div className="flex flex-wrap gap-1.5">
                        {hpoResults.map((h) => {
                          const active = existingSymptomNames.has(h.name.toLowerCase())
                          return (
                            <button
                              key={h.hpo_id}
                              type="button"
                              onClick={() => handleToggleLibrarySymptom(h.name, h.hpo_id)}
                              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                active
                                  ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                                  : "bg-black/60 border-white/10 text-gray-200 hover:border-cyan-500/40"
                              }`}
                            >
                              {active ? "✓ " : "+ "}
                              {h.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <div className="max-h-60 overflow-y-auto space-y-2.5 pr-1">
                    {SYMPTOM_LIBRARY_GROUPS.map((grp) => {
                      const q = symptomSearch.trim().toLowerCase()
                      const list = q ? grp.symptoms.filter((s) => s.toLowerCase().includes(q)) : grp.symptoms
                      if (list.length === 0) return null
                      return (
                        <div key={grp.system} className="space-y-1">
                          <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">{grp.system}</div>
                          <div className="flex flex-wrap gap-1.5">
                            {list.map((sym) => {
                              const checked = existingSymptomNames.has(sym.toLowerCase())
                              return (
                                <button
                                  key={sym}
                                  type="button"
                                  onClick={() => handleToggleLibrarySymptom(sym)}
                                  className={`px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                                    checked
                                      ? "bg-amber-500/20 border-amber-500/40 text-amber-200 font-bold"
                                      : "bg-black/50 border-white/10 text-gray-300 hover:border-white/25"
                                  }`}
                                >
                                  {checked ? "✓ " : ""}
                                  {sym}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div className="flex gap-2 pt-2 border-t border-white/10">
                    <input
                      value={customSymptomName}
                      onChange={(e) => setCustomSymptomName(e.target.value)}
                      placeholder="+ Custom symptom name..."
                      className="flex-1 px-3 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!customSymptomName.trim()) return
                        await handleToggleLibrarySymptom(customSymptomName.trim())
                        setCustomSymptomName("")
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold cursor-pointer"
                    >
                      + Custom
                    </button>
                  </div>
                </div>
              )}

              {symptomEntries.length === 0 ? (
                <p className="text-gray-500 italic">No symptoms added yet.</p>
              ) : (
                <div className="space-y-2">
                  {symptomEntries.map((sym) => (
                    <div key={sym.id} className="p-2.5 rounded-xl bg-white/[0.02] border border-white/10 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-white flex items-center gap-2">
                          <span>{sym.data?.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]">
                            {sym.data?.severity ?? 5}/10
                          </span>
                          <span className="text-[10px] text-gray-400">{sym.data?.frequency || "Comes and goes"}</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteIssueEntry(userId, sym.id, issue.id, "symptom")
                            setEntries((prev) => prev.filter((e) => e.id !== sym.id))
                          }}
                          className="text-gray-500 hover:text-red-400 cursor-pointer"
                          aria-label="Remove symptom"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-gray-400 shrink-0">Severity:</span>
                          <input
                            type="range"
                            min={0}
                            max={10}
                            value={Number(sym.data?.severity ?? 5)}
                            onChange={async (e) => {
                              const sev = Number(e.target.value)
                              const upd = await updateIssueEntry(userId, sym.id, issue.id, {
                                data: { ...sym.data, severity: sev },
                              })
                              setEntries((prev) => prev.map((x) => (x.id === sym.id ? upd : x)))
                            }}
                            className="flex-1 accent-amber-500"
                          />
                        </div>
                        <SmartSelect
                          fieldKey="health_symptom_frequency"
                          value={sym.data?.frequency || "Comes and goes"}
                          onChange={async (val) => {
                            const upd = await updateIssueEntry(userId, sym.id, issue.id, {
                              data: { ...sym.data, frequency: val },
                            })
                            setEntries((prev) => prev.map((x) => (x.id === sym.id ? upd : x)))
                          }}
                          defaults={SYMPTOM_FREQUENCY_OPTIONS}
                          compact
                        />
                        <input
                          defaultValue={sym.data?.notes || ""}
                          onBlur={async (e) => {
                            const val = e.target.value
                            if (val === (sym.data?.notes || "")) return
                            const upd = await updateIssueEntry(userId, sym.id, issue.id, {
                              data: { ...sym.data, notes: val },
                            })
                            setEntries((prev) => prev.map((x) => (x.id === sym.id ? upd : x)))
                          }}
                          placeholder="Notes (body areas, triggers)..."
                          className="px-2.5 py-1 rounded-lg bg-black border border-white/10 text-[11px] text-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. VISIT LOG */}
          {renderSection(
            "visitLog",
            HEALTH_LABELS.SECTION_VISIT_LOG,
            <Stethoscope className="h-4 w-4 text-blue-400" />,
            visitLogRows.length,
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/?page=type-health-records&tab=appointments&mode=past&issue=${encodeURIComponent(issue.id)}`
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-gray-100 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-cyan-400" /> Log past visit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/doctor-visit-hub?section=summary&issue=${encodeURIComponent(issue.id)}`
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/35 text-blue-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add visit summary
                </button>
                <SmartSelect
                  fieldKey="health_issue_link_appt"
                  value=""
                  onChange={async (val) => {
                    if (!val) return
                    await linkItemToIssue(userId, issue.id, "appointment", val)
                    toast.success("Appointment linked")
                  }}
                  defaults={appointments
                    .filter((a) => !linkedAppointments.some((la) => la.id === a.id))
                    .map((a) => ({
                      value: a.id,
                      label: `${formatIsoDateFriendly(a.item_metadata?.date)} — ${a.title}`,
                    }))}
                  placeholder="Link existing appointment..."
                  compact
                />
              </div>

              {visitLogRows.length === 0 ? (
                <p className="text-gray-500 italic">No linked visits or appointments yet.</p>
              ) : (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {visitLogRows.map((v) => (
                    <div key={`${v.kind}-${v.id}`} className="p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-white">
                          {formatIsoDateFriendly(v.date)} &bull; {v.doctor}
                          {v.specialty && <span className="text-cyan-300 font-normal"> ({v.specialty})</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          {v.given && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                              Given to doctor
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              window.location.href =
                                v.kind === "visit_summary"
                                  ? `/doctor-visit-hub?section=summary&issue=${encodeURIComponent(issue.id)}`
                                  : `/?page=type-health-records&tab=appointments`
                            }}
                            className="text-cyan-300 hover:text-cyan-200 font-bold inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            Open <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      {v.facility && <div className="text-gray-400">{v.facility}</div>}
                      {v.reason && <div className="text-gray-300"><strong>Reason:</strong> {v.reason}</div>}
                      {v.summary && <div className="text-gray-300">{v.summary}</div>}
                      {v.plan && <div className="text-cyan-200"><strong>Plan:</strong> {v.plan}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. TIMELINE */}
          {renderSection(
            "timeline",
            HEALTH_LABELS.SECTION_TIMELINE,
            <ClipboardList className="h-4 w-4 text-cyan-400" />,
            timelineItems.length,
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {["all", "visit", "symptom", "diary", "test", "lab", "referral", "medication", "past_event"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTimelineFilter(t)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize cursor-pointer border ${
                      timelineFilter === t
                        ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-200"
                        : "bg-white/5 border-white/10 text-gray-400"
                    }`}
                  >
                    {t.replace("_", " ")}
                  </button>
                ))}
              </div>

              <form onSubmit={handleAddPastEvent} className="flex flex-wrap gap-2">
                <input
                  value={pastEventDateText}
                  onChange={(e) => setPastEventDateText(e.target.value)}
                  placeholder='Date or approx (e.g. "Spring 2025")'
                  className="w-48 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
                />
                <input
                  value={pastEventTitle}
                  onChange={(e) => setPastEventTitle(e.target.value)}
                  placeholder="Add past event to timeline..."
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold cursor-pointer"
                >
                  + Add past event
                </button>
              </form>

              {timelineItems.length === 0 ? (
                <p className="text-gray-500 italic">No timeline items yet.</p>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-white/5 rounded-xl border border-white/10 bg-white/[0.02]">
                  {timelineItems.map((item) => (
                    <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-cyan-300 font-bold mr-2">{item.displayDate}</span>
                        <span className="text-white font-semibold">{item.title}</span>
                        {item.detail && <span className="text-gray-400 ml-2">&bull; {item.detail}</span>}
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] text-gray-400 capitalize shrink-0">
                        {item.type.replace("_", " ")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. SYMPTOM DIARY */}
          {renderSection(
            "diary",
            HEALTH_LABELS.SECTION_SYMPTOM_DIARY,
            <TrendingUp className="h-4 w-4 text-rose-400" />,
            diaryEntries.length,
            <div className="space-y-3 text-xs">
              <form onSubmit={handleAddDiary} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                  <input
                    type="date"
                    value={diaryDate}
                    onChange={(e) => setDiaryDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                  />
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400 shrink-0">Severity: <strong className="text-white">{diarySeverity}/10</strong></span>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      value={diarySeverity}
                      onChange={(e) => setDiarySeverity(Number(e.target.value))}
                      className="flex-1 accent-rose-500"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-gray-200 cursor-pointer">
                    <input type="checkbox" checked={diaryFlare} onChange={(e) => setDiaryFlare(e.target.checked)} className="rounded accent-red-500" />
                    <span>Flare day</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-gray-200 cursor-pointer">
                    <input type="checkbox" checked={diarySleepDisturbed} onChange={(e) => setDiarySleepDisturbed(e.target.checked)} className="rounded accent-purple-500" />
                    <span>Sleep disturbed</span>
                  </label>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {DIARY_TRIGGER_DEFAULTS.map((tr) => {
                    const active = diaryTriggers.includes(tr)
                    return (
                      <button
                        key={tr}
                        type="button"
                        onClick={() =>
                          setDiaryTriggers((prev) => (prev.includes(tr) ? prev.filter((x) => x !== tr) : [...prev, tr]))
                        }
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold cursor-pointer ${
                          active ? "bg-rose-500/20 border-rose-500/40 text-rose-200" : "bg-black/50 border-white/10 text-gray-400"
                        }`}
                      >
                        {tr}
                      </button>
                    )
                  })}
                </div>

                <div className="flex gap-2">
                  <input
                    value={diaryNotes}
                    onChange={(e) => setDiaryNotes(e.target.value)}
                    placeholder="Daily notes (what helped, what triggered it)..."
                    className="flex-1 px-3 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                  />
                  <button type="submit" className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer">
                    Log entry
                  </button>
                </div>
              </form>

              {diaryChartData.length > 0 && (
                <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-[11px] text-gray-300">
                      <span>Avg: <strong className="text-white">{diaryStats.avg}/10</strong></span>
                      <span>Worst: <strong className="text-rose-300">{diaryStats.worst}/10</strong></span>
                      <span>Flare days: <strong className="text-red-400">{diaryStats.flares}</strong></span>
                    </div>
                    <div className="flex items-center gap-1">
                      {(["30", "90", "365", "all"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setDiaryRange(r)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                            diaryRange === r ? "bg-rose-500/25 text-rose-200" : "bg-white/5 text-gray-400"
                          }`}
                        >
                          {r === "all" ? "All" : `${r}d`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="h-40 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={diaryChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                        <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                        <YAxis domain={[0, 10]} tick={{ fill: "#94a3b8", fontSize: 10 }} />
                        <RechartsTooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: "11px" }} />
                        <Line
                          type="monotone"
                          dataKey="severity"
                          stroke="#f43f5e"
                          strokeWidth={2}
                          dot={(props: any) => {
                            const { cx, cy, payload } = props
                            if (cx == null || cy == null) return <g key={props.key} />
                            return (
                              <circle
                                key={props.key}
                                cx={cx}
                                cy={cy}
                                r={payload?.flare ? 5 : 3}
                                fill={payload?.flare ? "#ef4444" : "#38bdf8"}
                                stroke="#000"
                                strokeWidth={1}
                              />
                            )
                          }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. TREATMENTS TRIED */}
          {renderSection(
            "treatments",
            HEALTH_LABELS.SECTION_TREATMENTS,
            <Pill className="h-4 w-4 text-purple-400" />,
            treatmentEntries.length,
            <div className="space-y-3 text-xs">
              <form onSubmit={handleAddTreatment} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={txName}
                    onChange={(e) => setTxName(e.target.value)}
                    placeholder="Treatment / medication name"
                    className="px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                  />
                  <SmartSelect fieldKey="health_treatment_type" value={txType} onChange={setTxType} defaults={TREATMENT_TYPE_DEFAULTS} compact />
                  <SmartSelect fieldKey="health_treatment_result" value={txResult} onChange={setTxResult} defaults={TREATMENT_RESULT_OPTIONS} compact />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input type="date" value={txStart} onChange={(e) => setTxStart(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <input type="date" value={txEnd} onChange={(e) => setTxEnd(e.target.value)} placeholder="End date" className="px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <DoctorCombobox
                    doctors={doctors}
                    value={txPrescriber}
                    onSelectDoctor={(doc) => setTxPrescriber(doc.name)}
                    placeholder="Prescriber (optional)"
                  />
                </div>
                <div className="flex gap-2">
                  <input value={txHow} onChange={(e) => setTxHow(e.target.value)} placeholder="How used (e.g. twice daily)" className="flex-1 px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <input value={txNotes} onChange={(e) => setTxNotes(e.target.value)} placeholder="Notes / side effects" className="flex-1 px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold cursor-pointer">
                    Add
                  </button>
                </div>
                {txName.trim().length >= 3 && (
                  <MedicationDidYouMean
                    compact
                    query={txName}
                    onSpokenTerm={(spoken) => setTxName(spoken)}
                    onSelectSuggestion={(s) =>
                      setTxName(s.brandNames[0] ? `${s.genericName} (${s.brandNames[0]})` : s.genericName)
                    }
                  />
                )}
              </form>

              {treatmentEntries.length > 0 && (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {treatmentEntries.map((t) => (
                    <div key={t.id} className="p-2.5 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">
                          {t.data?.name}{" "}
                          <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 text-[10px]">{t.data?.treatment_type}</span>{" "}
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-gray-200 text-[10px]">{t.data?.result}</span>
                        </div>
                        <div className="text-gray-400">
                          {formatIsoDateFriendly(t.entry_date)}
                          {t.data?.end_date ? ` – ${formatIsoDateFriendly(t.data.end_date)}` : ""}
                          {t.data?.prescriber ? ` • ${t.data.prescriber}` : ""}
                          {t.data?.how_used ? ` • ${t.data.how_used}` : ""}
                        </div>
                        {t.data?.notes && <div className="text-gray-300 mt-0.5">{t.data.notes}</div>}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteIssueEntry(userId, t.id, issue.id, "treatment")
                          setEntries((prev) => prev.filter((x) => x.id !== t.id))
                        }}
                        className="text-gray-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 7. TESTS AND RESULTS */}
          {renderSection(
            "tests",
            HEALTH_LABELS.SECTION_TESTS,
            <FlaskConical className="h-4 w-4 text-cyan-400" />,
            testEntries.length + linkedLabs.length,
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <SmartSelect
                  fieldKey="health_issue_link_lab"
                  value=""
                  onChange={async (val) => {
                    if (!val) return
                    await linkItemToIssue(userId, issue.id, "lab", val)
                    toast.success("Lab report linked")
                  }}
                  defaults={labReports
                    .filter((r) => !linkedLabs.some((l) => l.id === r.id))
                    .map((r) => ({ value: r.id, label: `${r.date_collected || "No date"} — ${r.lab_name}` }))}
                  placeholder="Link existing Lab Results report..."
                  compact
                />
              </div>

              {flaggedLabsForLinkedReports.length > 0 && (
                <div className="p-2.5 rounded-xl bg-orange-500/5 border border-orange-500/20 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-orange-300">Flagged Real Lab Tests</span>
                    <button
                      type="button"
                      onClick={() => onNavigateHealthTab?.("labs")}
                      className="text-[11px] font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      Open Lab Trends →
                    </button>
                  </div>
                  {flaggedLabsForLinkedReports.map((fl, i) => (
                    <div key={`${fl.reportId}-${fl.testName}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-white font-semibold">{fl.testName}</span>
                      <span className="text-orange-300 font-bold">
                        {fl.value} [{fl.flag}] ({formatIsoDateFriendly(fl.reportDate)})
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddTest} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <SmartSelect fieldKey="health_test_type" value={testType} onChange={setTestType} defaults={TEST_TYPE_DEFAULTS} compact />
                  <SmartSelect fieldKey="health_test_status" value={testStatus} onChange={setTestStatus} defaults={TEST_STATUS_OPTIONS} compact />
                  <input type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <DoctorCombobox doctors={doctors} value={testDoctor} onSelectDoctor={(d) => setTestDoctor(d.name)} placeholder="Ordering doctor" />
                  <FacilityCombobox facilities={facilities} value={testFacility} onSelectFacility={(f) => setTestFacility(f.name)} placeholder="Facility / lab" />
                </div>
                <div className="flex gap-2">
                  <input value={testSummary} onChange={(e) => setTestSummary(e.target.value)} placeholder="Result summary or notes..." className="flex-1 px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer">
                    Add test
                  </button>
                </div>
              </form>

              {testEntries.length > 0 && (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {testEntries.map((t) => (
                    <div key={t.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">
                          {t.data?.test_type}{" "}
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px]">{t.data?.status}</span>
                        </div>
                        <div className="text-gray-400">
                          {t.entry_date ? formatIsoDateFriendly(t.entry_date) : "Date TBD"}
                          {t.data?.doctor ? ` • ${t.data.doctor}` : ""}
                          {t.data?.facility ? ` • ${t.data.facility}` : ""}
                        </div>
                        {t.data?.result_summary && <div className="text-gray-300 mt-0.5">{t.data.result_summary}</div>}
                      </div>
                      <div className="flex items-center gap-2">
                        {t.data?.status === "Planned" && t.entry_date && (
                          <button
                            type="button"
                            disabled={Boolean(t.data?.google_event_id)}
                            onClick={() =>
                              addEventToHealthCalendar({
                                dateIso: t.entry_date!,
                                detailTitle: `Planned test: ${t.data?.test_type}`,
                                detailDesc: issue.title,
                                existingEventId: t.data?.google_event_id,
                                onSavedEventId: async (evId) => {
                                  const upd = await updateIssueEntry(userId, t.id, issue.id, {
                                    data: { ...t.data, google_event_id: evId },
                                  })
                                  setEntries((prev) => prev.map((x) => (x.id === t.id ? upd : x)))
                                },
                              })
                            }
                            className="px-2 py-0.5 rounded bg-cyan-600/20 text-cyan-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {t.data?.google_event_id ? "On Calendar" : "+ Calendar"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteIssueEntry(userId, t.id, issue.id, "test")
                            setEntries((prev) => prev.filter((x) => x.id !== t.id))
                          }}
                          className="text-gray-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 8. SPECIALISTS AND REFERRALS */}
          {renderSection(
            "specialists",
            HEALTH_LABELS.SECTION_SPECIALISTS,
            <Share2 className="h-4 w-4 text-emerald-400" />,
            specialistEntries.length + linkedReferrals.length,
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/doctor-visit-hub?section=referrals&issue=${encodeURIComponent(issue.id)}`
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add referral
                </button>
              </div>

              <form onSubmit={handleAddSpecialist} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <DoctorCombobox
                    doctors={doctors}
                    value={specDocName}
                    onSelectDoctor={(d) => {
                      setSpecDocName(d.name)
                      setSpecDocId(d.id || null)
                    }}
                    placeholder="Specialist doctor"
                  />
                  <SmartSelect fieldKey="health_specialist_role" value={specRole} onChange={setSpecRole} defaults={SPECIALIST_ROLE_DEFAULTS} compact />
                  <SmartSelect fieldKey="health_referral_pipeline" value={specStatus} onChange={setSpecStatus} defaults={REFERRAL_PIPELINE_OPTIONS} compact />
                </div>
                <div className="flex gap-2">
                  <input type="date" value={specDate} onChange={(e) => setSpecDate(e.target.value)} className="w-36 px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <input value={specOutcome} onChange={(e) => setSpecOutcome(e.target.value)} placeholder="One-line outcome & plan..." className="flex-1 px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer">
                    Save
                  </button>
                </div>
              </form>

              {(specialistEntries.length > 0 || linkedReferrals.length > 0) && (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {specialistEntries.map((s) => (
                    <div key={s.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">
                          {s.data?.doctor_name} <span className="text-emerald-300 font-normal">({s.data?.role})</span>{" "}
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">{s.data?.status}</span>
                        </div>
                        {s.data?.outcome && <div className="text-gray-300">{s.data.outcome}</div>}
                      </div>
                      <div className="flex items-center gap-2">
                        {s.data?.status === "Scheduled" && s.entry_date && (
                          <button
                            type="button"
                            disabled={Boolean(s.data?.google_event_id)}
                            onClick={() =>
                              addEventToHealthCalendar({
                                dateIso: s.entry_date!,
                                detailTitle: `Specialist: ${s.data?.doctor_name} (${s.data?.role})`,
                                detailDesc: issue.title,
                                existingEventId: s.data?.google_event_id,
                                onSavedEventId: async (evId) => {
                                  const upd = await updateIssueEntry(userId, s.id, issue.id, {
                                    data: { ...s.data, google_event_id: evId },
                                  })
                                  setEntries((prev) => prev.map((x) => (x.id === s.id ? upd : x)))
                                },
                              })
                            }
                            className="px-2 py-0.5 rounded bg-cyan-600/20 text-cyan-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {s.data?.google_event_id ? "On Calendar" : "+ Calendar"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteIssueEntry(userId, s.id, issue.id, "specialist")
                            setEntries((prev) => prev.filter((x) => x.id !== s.id))
                          }}
                          className="text-gray-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {linkedReferrals.map((r) => (
                    <div key={r.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">
                          {r.specialist_name || r.specialty}{" "}
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-gray-200 text-[10px]">{r.status}</span>
                        </div>
                        {r.reason && <div className="text-gray-400">{r.reason}</div>}
                      </div>
                      <span className="text-[10px] text-gray-500">Linked referral</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 9. CONDITIONS UNDER CONSIDERATION */}
          {renderSection(
            "conditionsWatch",
            HEALTH_LABELS.SECTION_CONDITIONS_WATCH,
            <Sparkles className="h-4 w-4 text-indigo-400" />,
            conditionsWatch.length,
            <div className="space-y-3 text-xs">
              {CONDITION_EXPLORER_ENABLED && (
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/?page=type-health-records&tab=conditions&issue=${encodeURIComponent(issue.id)}`
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/35 text-indigo-200 font-bold cursor-pointer"
                >
                  Explore conditions for these symptoms
                </button>
              )}
              <form onSubmit={handleAddConditionWatch} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={cwName}
                    onChange={(e) => setCwName(e.target.value)}
                    placeholder="Condition name (e.g. Contact dermatitis, Lupus)"
                    className="px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                  />
                  <SmartSelect
                    fieldKey="health_condition_watch_status"
                    value={cwStatus}
                    onChange={setCwStatus}
                    defaults={CONDITION_WATCH_STATUS_OPTIONS}
                    compact
                  />
                  <DoctorCombobox
                    doctors={doctors}
                    value={doctors.find((d) => d.id === cwDoctorId)?.name || ""}
                    onSelectDoctor={(d) => setCwDoctorId(d.id || null)}
                    placeholder="Who mentioned it?"
                  />
                </div>
                <div className="flex gap-2">
                  <input value={cwNotes} onChange={(e) => setCwNotes(e.target.value)} placeholder="Notes / linked tests..." className="flex-1 px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer">
                    Add
                  </button>
                </div>
              </form>

              {conditionsWatch.length > 0 && (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {conditionsWatch.map((cw) => (
                    <div key={cw.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-white flex items-center gap-2">
                          <span>{cw.condition_name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px]">{cw.status}</span>
                          {CONDITION_EXPLORER_ENABLED && (
                            <button
                              type="button"
                              title={`Open in ${HEALTH_LABELS.CONDITION_EXPLORER}`}
                              onClick={() => {
                                const target = cw.mondo_id || cw.condition_name
                                window.location.href = `/?page=type-health-records&tab=conditions&condition=${encodeURIComponent(
                                  target
                                )}&issue=${encodeURIComponent(issue.id)}`
                              }}
                              className="text-cyan-300 hover:text-cyan-200 cursor-pointer"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        {cw.notes && <div className="text-gray-400">{cw.notes}</div>}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <label className="inline-flex items-center gap-1 text-[10px] text-gray-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cw.show_in_visit_mode}
                            onChange={async (e) => {
                              const upd = await updateConditionWatch(userId, cw.id, issue.id, {
                                show_in_visit_mode: e.target.checked,
                              })
                              setConditionsWatch((prev) => prev.map((x) => (x.id === cw.id ? upd : x)))
                            }}
                            className="rounded accent-indigo-500"
                          />
                          <span>Show in Visit Mode</span>
                        </label>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteConditionWatch(userId, cw.id, issue.id)
                            setConditionsWatch((prev) => prev.filter((x) => x.id !== cw.id))
                          }}
                          className="text-gray-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 10. FAMILY HISTORY */}
          {renderSection(
            "familyHistory",
            HEALTH_LABELS.SECTION_FAMILY_HISTORY,
            <Users className="h-4 w-4 text-teal-400" />,
            familyHistory.length,
            <div className="space-y-3 text-xs">
              <form onSubmit={handleAddFamilyHistory} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <SmartSelect fieldKey="health_family_relative" value={famRelative} onChange={setFamRelative} defaults={FAMILY_RELATIVE_DEFAULTS} compact />
                  <SmartSelect fieldKey="health_family_condition" value={famCondition} onChange={setFamCondition} defaults={FAMILY_CONDITION_DEFAULTS} compact />
                  <input value={famAge} onChange={(e) => setFamAge(e.target.value)} placeholder="Age at diagnosis (optional)" className="px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                </div>
                <div className="flex gap-2">
                  <input value={famNotes} onChange={(e) => setFamNotes(e.target.value)} placeholder="Notes..." className="flex-1 px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white" />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold cursor-pointer">
                    Add
                  </button>
                </div>
              </form>

              {familyHistory.length > 0 && (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {familyHistory.map((f) => (
                    <div key={f.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-teal-300">{f.data?.relative}:</span>{" "}
                        <span className="font-semibold text-white">{f.data?.condition}</span>
                        {f.data?.age_at_diagnosis && <span className="text-gray-400"> (age {f.data.age_at_diagnosis})</span>}
                        {f.data?.notes && <span className="text-gray-400"> &bull; {f.data.notes}</span>}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteIssueEntry(userId, f.id, f.issue_id, "family_history")
                          setFamilyHistory((prev) => prev.filter((x) => x.id !== f.id))
                        }}
                        className="text-gray-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 11. LETTERS AND NOTES */}
          {renderSection(
            "lettersNotes",
            HEALTH_LABELS.SECTION_LETTERS_NOTES,
            <Mail className="h-4 w-4 text-amber-400" />,
            linkedLetters.length + linkedNotes.length,
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <SmartSelect
                  fieldKey="health_issue_link_letter"
                  value=""
                  onChange={async (val) => {
                    if (!val) return
                    await linkItemToIssue(userId, issue.id, "letter", val)
                    toast.success("Letter linked")
                  }}
                  defaults={letters
                    .filter((l) => !linkedLetters.some((x) => x.id === l.id))
                    .map((l) => ({ value: l.id, label: l.doctor_name || "Doctor Letter" }))}
                  placeholder="Link existing letter..."
                  compact
                />
                <SmartSelect
                  fieldKey="health_issue_link_note"
                  value=""
                  onChange={async (val) => {
                    if (!val) return
                    await linkItemToIssue(userId, issue.id, "note", val)
                    toast.success("Note linked")
                  }}
                  defaults={notes
                    .filter((n) => !linkedNotes.some((x) => x.id === n.id))
                    .map((n) => ({ value: n.id, label: n.title || "Health note" }))}
                  placeholder="Link existing note..."
                  compact
                />
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/doctor-visit-hub?section=notes&issue=${encodeURIComponent(issue.id)}`
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold cursor-pointer"
                >
                  + New Note
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/doctor-visit-hub?section=letters&issue=${encodeURIComponent(issue.id)}`
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold cursor-pointer"
                >
                  + New Letter
                </button>
              </div>
              {linkedLetters.length === 0 && linkedNotes.length === 0 ? (
                <p className="text-gray-500 italic">No linked letters or notes yet.</p>
              ) : (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {linkedLetters.map((l) => (
                    <div key={l.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-bold mr-2">Letter</span>
                        <span className="font-semibold text-white">{l.doctor_name || "Doctor Letter"}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => unlinkItemFromIssue(userId, issue.id, "letter", l.id)}
                        className="text-gray-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {linkedNotes.map((n) => (
                    <div key={n.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[10px] font-bold mr-2">Note</span>
                        <span className="font-semibold text-white">{n.title}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => unlinkItemFromIssue(userId, issue.id, "note", n.id)}
                        className="text-gray-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 12. QUESTIONS FOR DOCTORS (with Suggested Question chips) */}
          {renderSection(
            "questions",
            HEALTH_LABELS.SECTION_QUESTIONS,
            <HelpCircle className="h-4 w-4 text-purple-400" />,
            linkedQuestions.filter((q) => !q.answered).length,
            <div className="space-y-3 text-xs">
              <div className="space-y-1.5">
                <div className="text-[10px] font-black uppercase tracking-wider text-purple-300">Suggested questions (tap to add)</div>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_ISSUE_QUESTIONS.map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleAddSuggestedQuestion(sq)}
                      className="px-2.5 py-1 rounded-full bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/25 text-purple-200 text-[11px] cursor-pointer text-left"
                    >
                      + {sq}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <SmartSelect
                  fieldKey="health_issue_link_question"
                  value=""
                  onChange={async (val) => {
                    if (!val) return
                    await linkItemToIssue(userId, issue.id, "question", val)
                    toast.success("Question linked")
                  }}
                  defaults={questions
                    .filter((q) => !linkedQuestions.some((x) => x.id === q.id))
                    .map((q) => ({ value: q.id, label: q.question }))}
                  placeholder="Link existing question..."
                  compact
                />
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/doctor-visit-hub?section=questions&issue=${encodeURIComponent(issue.id)}`
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold cursor-pointer"
                >
                  Open Questions
                </button>
              </div>

              {linkedQuestions.length > 0 && (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {linkedQuestions.map((q) => (
                    <div key={q.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-white">{q.question}</div>
                        <div className="text-[10px] text-gray-400">
                          Status: {q.answered ? "Answered" : "Open (carries forward)"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => unlinkItemFromIssue(userId, issue.id, "question", q.id)}
                        className="text-gray-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 13. PHOTOS (private, compressed, blurred until tapped) */}
          {renderSection(
            "photos",
            HEALTH_LABELS.SECTION_PHOTOS,
            <Camera className="h-4 w-4 text-pink-400" />,
            photoEntries.length,
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2 items-center">
                <input
                  value={photoArea}
                  onChange={(e) => setPhotoArea(e.target.value)}
                  placeholder="Body area label (e.g. Eyelids)"
                  className="w-44 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
                />
                <input
                  value={photoNote}
                  onChange={(e) => setPhotoNote(e.target.value)}
                  placeholder="Note (optional)"
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
                />
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleFileUpload(f, "photo")
                    e.target.value = ""
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingFile}
                  onClick={() => photoInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-pink-600/20 hover:bg-pink-600/30 border border-pink-500/35 text-pink-200 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> {uploadingFile ? "Compressing..." : "Upload private photo"}
                </button>
              </div>
              <p className="text-[10px] text-gray-500">
                Compressed in your browser (~300KB, max 1600px), stored privately under your account, blurred until tapped, and excluded from PDFs &amp; Visit Mode by default.
              </p>

              {photoEntries.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {photoEntries.map((p) => {
                    const revealed = Boolean(unblurredPhotos[p.id])
                    const url = signedUrls[p.id]
                    return (
                      <div key={p.id} className="rounded-xl bg-white/[0.03] border border-white/10 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handleRevealPhoto(p)}
                          className="w-full h-28 bg-slate-900 relative flex items-center justify-center cursor-pointer overflow-hidden"
                        >
                          {url ? (
                            <img
                              src={url}
                              alt={p.data?.area || "Private photo"}
                              className={`w-full h-full object-cover transition ${revealed ? "" : "blur-xl scale-110"}`}
                            />
                          ) : (
                            <div className="text-center text-gray-400 px-2">
                              <Eye className="h-5 w-5 mx-auto mb-1 text-pink-400" />
                              <span className="text-[10px]">Tap to reveal</span>
                            </div>
                          )}
                          {url && !revealed && (
                            <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-[10px] font-bold text-white">
                              Tap to reveal
                            </div>
                          )}
                        </button>
                        <div className="p-2 flex items-center justify-between gap-1 text-[10px]">
                          <div className="truncate text-gray-300">
                            {formatIsoDateFriendly(p.entry_date)} {p.data?.area ? `• ${p.data.area}` : ""}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteIssueEntry(userId, p.id, issue.id, "photo")
                              setEntries((prev) => prev.filter((x) => x.id !== p.id))
                            }}
                            className="text-gray-500 hover:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* 14. DOCUMENTS */}
          {renderSection(
            "documents",
            HEALTH_LABELS.SECTION_DOCUMENTS,
            <FileText className="h-4 w-4 text-slate-300" />,
            documentEntries.length,
            <div className="space-y-2.5 text-xs">
              <input
                ref={docInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleFileUpload(f, "document")
                  e.target.value = ""
                }}
              />
              <button
                type="button"
                disabled={uploadingFile}
                onClick={() => docInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" /> Upload document (PDF / image)
              </button>

              {documentEntries.length > 0 && (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
                  {documentEntries.map((d) => (
                    <div key={d.id} className="p-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDocument(d)}
                        className="text-cyan-300 hover:text-cyan-200 font-semibold truncate text-left cursor-pointer"
                      >
                        {d.data?.name || "Document"} ({formatIsoDateFriendly(d.entry_date)})
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteIssueEntry(userId, d.id, issue.id, "document")
                          setEntries((prev) => prev.filter((x) => x.id !== d.id))
                        }}
                        className="text-gray-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* FIND RELATED ITEMS MODAL */}
      {showRelatedModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-950 border border-white/15 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Suggested Related Items</h3>
              <button type="button" onClick={() => setShowRelatedModal(false)} className="text-gray-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            {relatedSuggestions.length === 0 ? (
              <p className="text-gray-400 py-4 text-center">No unlinked matching items found in your loaded records.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10">
                {relatedSuggestions.map((s) => (
                  <label key={s.key} className="p-2.5 flex items-center gap-2.5 hover:bg-white/[0.03] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedSuggestions[s.key])}
                      onChange={(e) => setSelectedSuggestions((prev) => ({ ...prev, [s.key]: e.target.checked }))}
                      className="rounded accent-cyan-500"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{s.label}</div>
                      <div className="text-[10px] text-gray-400">{s.sub}</div>
                    </div>
                  </label>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRelatedModal(false)} className="px-3 py-1.5 rounded-xl bg-white/5 text-gray-300 font-bold cursor-pointer">
                Close
              </button>
              {relatedSuggestions.length > 0 && (
                <button type="button" onClick={handleLinkSelectedSuggestions} className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer">
                  Link selected
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CASE SUMMARY PDF OPTIONS MODAL */}
      {showPdfModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-950 border border-white/15 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Case Summary PDF Options</h3>
              <button type="button" onClick={() => setShowPdfModal(false)} className="text-gray-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-gray-200 cursor-pointer">
                <input type="checkbox" checked={pdfOpts.includePatientName} onChange={(e) => setPdfOpts((p) => ({ ...p, includePatientName: e.target.checked }))} className="rounded accent-cyan-500" />
                <span>Include patient name</span>
              </label>
              {pdfOpts.includePatientName && (
                <input
                  value={pdfOpts.patientName || ""}
                  onChange={(e) => setPdfOpts((p) => ({ ...p, patientName: e.target.value }))}
                  placeholder="Patient name..."
                  className="w-full px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                />
              )}
              <label className="flex items-center gap-2 text-gray-200 cursor-pointer">
                <input type="checkbox" checked={pdfOpts.includePrivateDetails} onChange={(e) => setPdfOpts((p) => ({ ...p, includePrivateDetails: e.target.checked }))} className="rounded accent-cyan-500" />
                <span>Include private details (sensitive body areas)</span>
              </label>
              <label className="flex items-center gap-2 text-gray-200 cursor-pointer">
                <input type="checkbox" checked={pdfOpts.includeNotes} onChange={(e) => setPdfOpts((p) => ({ ...p, includeNotes: e.target.checked }))} className="rounded accent-cyan-500" />
                <span>Include personal notes</span>
              </label>
              <label className="flex items-center gap-2 text-gray-200 cursor-pointer">
                <input type="checkbox" checked={pdfOpts.includeCuriousConditions} onChange={(e) => setPdfOpts((p) => ({ ...p, includeCuriousConditions: e.target.checked }))} className="rounded accent-cyan-500" />
                <span>Include &ldquo;I am curious&rdquo; conditions (OFF by default)</span>
              </label>
              <label className="flex items-center gap-2 text-gray-200 cursor-pointer">
                <input type="checkbox" checked={pdfOpts.includePhotos} onChange={(e) => setPdfOpts((p) => ({ ...p, includePhotos: e.target.checked }))} className="rounded accent-cyan-500" />
                <span>Include photos (OFF by default)</span>
              </label>
              <div>
                <label className="text-[11px] text-gray-400 block mb-1">Exclude history before date (optional)</label>
                <input
                  type="date"
                  value={pdfOpts.historySinceDate}
                  onChange={(e) => setPdfOpts((p) => ({ ...p, historySinceDate: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-black border border-white/15 text-xs text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPdfModal(false)} className="px-3 py-1.5 rounded-xl bg-white/5 text-gray-300 font-bold cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={handleGeneratePdf} className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer">
                Generate Letter PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
