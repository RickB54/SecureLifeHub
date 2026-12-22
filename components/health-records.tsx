"use client"

import { useState, useRef, useMemo, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Search, Plus, Filter, Calendar as CalendarIcon, FileText, Upload, MoreHorizontal, X, User, MapPin, Clock, Activity, Heart, Droplets, Utensils, LayoutDashboard, TrendingUp, Loader2, Baby, Weight, ChevronDown, ChevronUp, ChevronsUpDown, ChevronsDownUp, SlidersHorizontal, FileDown, Image, Pill, Edit, Sparkles, Mic, HelpCircle, Archive, Trash2, Moon, Flame, GlassWater, Stethoscope, Hospital, AlertTriangle, Mail, Share2, FileCheck2, Info, BarChart3, Bell, FlaskConical, MessageSquare } from "lucide-react"
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths, isAfter, subDays, differenceInCalendarDays } from "date-fns"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, AreaChart, Area } from 'recharts'
import { toast } from "sonner"
import Lightbox from "./media/lightbox"
import Medications, { PillLibraryModal } from "./medications"
import { PillBoxModal } from "./health-ui/pillbox-modal"
import HealthAI from "./health-ai"
import GoogleCalendarIntegration from "./google-calendar-integration"
import { MOCKED_HEALTH } from "../lib/mock-data"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
import { useDemoMode } from "@/lib/demo-mode"
import MockDataBanner from "./ui/mock-data-banner"
import { supabase } from "@/lib/supabase"
import { useAuth } from "./auth-provider"
import Doctors from "./doctors"
import {
    DoctorCombobox,
    FacilityCombobox,
    FieldSuggestionInput,
    formatForDateTimeInput,
    extractDoctorsFromRecords,
    extractFacilitiesFromRecords,
    extractHealthSuggestions,
    findSingleLinkedFacility,
} from "./health-ui/health-field-helpers"
import {
    getCachedHealthRecords,
    loadSharedHealthRecords,
    subscribeHealthStore,
    upsertSharedHealthRecord,
    removeSharedHealthRecord,
    resolveDoctorInfo,
    resolveFacilityInfo,
} from "@/lib/health-store"
import { DASHBOARD_APPOINTMENTS_CHANGED_EVENT } from "@/lib/dashboard-appointments-api"
import {
    APPOINTMENT_STATUS_OPTIONS,
    buildHealthAppointmentPayload,
    createHealthAppointment,
    formatAppointmentDateFriendly,
    getAppointmentStatus,
    isAppointmentDateInPast,
    isAppointmentDoneOrCancelled,
    isAppointmentCancelled,
    isAppointmentUpcoming,
    isAppointmentPast,
} from "@/lib/health-appointments"
import { fetchVisitSummaries } from "./doctor-visit-hub/doctor-visit-api"
import DoctorVisitHub from "./doctor-visit-hub/DoctorVisitHub"
import { prepareHealthAttachment } from "@/lib/image-downsize"
import { HealthTooltip } from "./health-ui/health-tooltip"
import { CollapseAllToggle } from "./health-ui/collapse-all-toggle"
import {
    ArchivedBadge,
    ArchivedItemsPage,
    ArchiveActionButton,
    ShowArchivedToggle,
} from "./health-ui/health-archive-controls"
import {
    batchSetArchived,
    countArchivedRecords,
    isRecordArchived,
    useShowArchived,
} from "@/lib/health-archive"
import { HealthAppShell } from "./health-ui/health-app-shell"
import { HealthHubNav } from "./health-ui/health-hub-nav"
import { CorrespondenceHub } from "./health-ui/correspondence-hub"
import {
    navigateToHealthPage,
    resolveFirstLoadDefault,
    resolveHealthPageFromSearchParams,
    type HealthHubPageId,
    type HealthNavParams,
} from "@/lib/health-nav-controller"
import { HealthHubSettingsModal } from "./health-ui/health-hub-settings-modal"
import {
    ALL_HEALTH_PAGE_DEFS,
    HEALTH_HUB_LAST_PAGE_LS_KEY,
    useHealthHubSettings,
} from "@/lib/health-hub-settings"
import { BloodPressureReference } from "./health-ui/blood-pressure-reference"
import { VitalReferencePanel, VitalVerdictChip } from "./health-ui/vital-reference-panel"
import { VitalsProfileControl } from "./health-ui/vitals-profile-control"
import {
    extractCorrespondenceEntries,
    formatLocalMmDdYyyy,
    getOpenFollowUps,
} from "@/lib/correspondence-utils"
import { useVitalsProfile, useGlucoseContextOverrides } from "@/lib/vitalsProfile"
import { evaluateVital, VitalEvalResult } from "@/lib/vitalsEvaluate"
import { VITAL_TONE_STYLES, VITALS_FOOTER_DISCLAIMER } from "@/lib/vitalsReference"
import { useVitalsLayoutPrefs, formatVitalDateNoShift } from "@/lib/vitalsLayoutPrefs"
import { getBpCardVerdict, VitalExportBlockInput } from "@/lib/vitalsPdfExport"
import { VitalsSparkline } from "./health-ui/vitals-sparkline"
import { VitalsArrangeModal, ArrangeVitalItem } from "./health-ui/vitals-arrange-modal"
import { VitalsPdfModal } from "./health-ui/vitals-pdf-modal"
import { SmartSelect } from "./health-ui/smart-select"
import { parseReminderTimes, formatReminderTime12h, getScheduledNextDose } from "@/lib/pill-count"
import LabResultsPage from "./lab-results"
import HealthIssuesPage from "./health-issues"
import HealthNotesPage from "./health-notes-page"
import { fetchHealthNotes, getCachedItem as getVisitHubCached } from "./doctor-visit-hub/doctor-visit-api"
import { formatDateOnly, type HealthNote } from "./doctor-visit-hub/doctor-visit-types"
import { updateHealthHubSettings } from "@/lib/health-hub-settings"
import ConditionExplorerPage from "./condition-explorer"
import { HEALTH_LABELS } from "@/lib/health-labels"
import { HealthIssueMultiSelect, HealthIssueChips, useHealthIssuesCache } from "./health-ui/health-issue-picker"
import { syncItemIssueLinks } from "@/lib/health-issues-api"
import { CalendarShortcut } from "./calendar-shortcut"
import { fetchLabOverviewSummary, fetchLabTimelineEvents } from "@/lib/lab-results-api"
import type { LabOverviewSummary } from "@/lib/lab-results-types"

// Helper to format date safely
const safeFormat = (date: any, formatStr: string) => {
    if (!date) return "";
    try {
        const d = typeof date === 'string' ? new Date(date) : date;
        if (isNaN(d.getTime())) return "Invalid Date";
        return format(d, formatStr);
    } catch (e) {
        return "Invalid Date";
    }
};

interface HealthDashboardProps {
    records: any[]
    addItem: (item: any) => Promise<any>
    updateItem: (id: string, updates: any) => Promise<any>
    deleteItem: (id: string) => Promise<any>
    theme: string
    setRecords?: any
    onOpenHelp?: (targetId?: string) => void
    setActivePage?: (page: string) => void
    initialTab?: "dashboard" | "issues" | "conditions" | "records" | "meds" | "pillbox" | "vitals" | "labs" | "calendar" | "appointments" | "correspondence" | "ai" | "checkin" | "doctors" | "letters" | "referrals" | "notes" | "questions" | "summary" | "snapshot" | "archived"
    mockSettings?: Record<string, boolean>
}

// Helper to normalize and match Health Hub tab IDs and common aliases
export const normalizeHealthTab = (tabStr?: string | null): any => {
    if (!tabStr) return null
    const lower = tabStr.toLowerCase().trim()
    const map: Record<string, string> = {
        "dr-ai": "ai",
        "dr_ai": "ai",
        "ai": "ai",
        "correspondence": "correspondence",
        "master-log": "correspondence",
        "medical-history": "records",
        "medical_history": "records",
        "history": "records",
        "records": "records",
        "my-doctors": "doctors",
        "my_doctors": "doctors",
        "doctor": "doctors",
        "doctors": "doctors",
        "visits": "appointments",
        "appointments": "appointments",
        "meds": "meds",
        "medications": "meds",
        "pillbox": "pillbox",
        "pill-box": "pillbox",
        "weekly-pill-box": "pillbox",
        "vitals": "vitals",
        "labs": "labs",
        "lab-results": "labs",
        "lab_results": "labs",
        "timeline": "calendar",
        "calendar": "calendar",
        "checkin": "checkin",
        "check-in": "checkin",
        "dashboard": "dashboard",
        "overview": "dashboard",
        "issues": "issues",
        "health-issues": "issues",
        "health_issues": "issues",
        "conditions": "conditions",
        "condition-explorer": "conditions",
        "condition_explorer": "conditions",
        "letters": "letters",
        "doctor-letters": "letters",
        "referrals": "referrals",
        "notes": "notes",
        "health-notes": "notes",
        "questions": "questions",
        "summary": "summary",
        "visit-summary": "summary",
        "snapshot": "snapshot",
        "medical-snapshot": "snapshot",
        "archived": "archived",
        "archived-items": "archived",
    }
    const target = map[lower] || lower
    const valid = ["dashboard", "issues", "conditions", "records", "meds", "pillbox", "vitals", "labs", "calendar", "appointments", "correspondence", "ai", "checkin", "doctors", "letters", "referrals", "notes", "questions", "summary", "snapshot", "archived"]
    return valid.includes(target) ? target : null
}

const getLocalDateTimeString = () => {
    const d = new Date()
    const offset = d.getTimezoneOffset()
    const local = new Date(d.getTime() - offset * 60 * 1000)
    return local.toISOString().slice(0, 16)
}

const fetchWithTimeout = async (url: string, options: RequestInit, timeoutMs = 10000): Promise<Response> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        return await fetch(url, { ...options, signal: controller.signal })
    } finally {
        clearTimeout(timer)
    }
}

const getAppointmentRelativeBadge = (dateStr?: string): { label: string; tone: "today" | "tomorrow" | "soon" | "past" } | null => {
    if (!dateStr) return null
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return null
    const now = new Date()
    const diff = differenceInCalendarDays(d, now)
    if (diff === 0) return { label: "Today", tone: "today" }
    if (diff === 1) return { label: "Tomorrow", tone: "tomorrow" }
    if (diff > 1) return { label: `in ${diff} days`, tone: "soon" }
    return { label: "Past", tone: "past" }
}

export default function HealthDashboard({ records, addItem, updateItem, deleteItem, theme, onOpenHelp, initialTab = "dashboard", mockSettings, setActivePage }: HealthDashboardProps) {
    const { user } = useAuth()
    const router = useRouter()
    const searchParams = useSearchParams()
    // ONE SOURCE OF TRUTH: derive active Health Hub page directly from the URL (no duplicated useState)
    const activeTab: HealthHubPageId = useMemo(
        () => resolveHealthPageFromSearchParams(searchParams, initialTab),
        [searchParams, initialTab]
    )

    // Single deterministic navigation function for all Health Hub tabs & deep links
    const navigateToTab = (
        nextTab: HealthHubPageId,
        params?: HealthNavParams,
        options?: { replace?: boolean }
    ) => {
        if (typeof document !== "undefined") {
            document.getElementById("health-hub-scroll-pane")?.scrollTo({ top: 0, behavior: "auto" })
        }
        navigateToHealthPage(router, nextTab, params, {
            replace: options?.replace,
            currentSearchParams: searchParams,
        })
    }
    const [showAddModal, setShowAddModal] = useState(false)
    const [addModalType, setAddModalType] = useState<"record" | "vital" | "appointment">("record")
    const [editingVital, setEditingVital] = useState<any>(null)
    const [historicalLogDateFilter, setHistoricalLogDateFilter] = useState<'all' | '7d' | '30d' | '1y'>('all')
    const [historicalLogStatusFilter, setHistoricalLogStatusFilter] = useState<'active' | 'archived'>('active')
    const [showPillLibrary, setShowPillLibrary] = useState(false)
    const [showBpReference, setShowBpReference] = useState(false)
    // Collapsible per-vital Reference panels (collapsed by default) + shared local-only My Profile
    const [openVitalRefs, setOpenVitalRefs] = useState<Record<string, boolean>>({})
    const [showArrangeVitalsModal, setShowArrangeVitalsModal] = useState(false)
    const [showVitalsPdfModal, setShowVitalsPdfModal] = useState(false)
    const vitalsProfile = useVitalsProfile()
    const { overrides: glucoseCtxOverrides, setOverrideForEntry: setGlucoseCtxOverride } = useGlucoseContextOverrides()

    // Overview Accordion State (all non-green Health Hub sections, defaulted to expanded)
    const OVERVIEW_SECTION_KEYS = ['records', 'meds', 'ai', 'vitals', 'labs', 'doctors', 'appointments', 'calendar', 'checkin'] as const
    const [overviewLayout, setOverviewLayout] = useState<"tiles" | "detailed">("tiles")
    const [expandedOverviewSections, setExpandedOverviewSections] = useState<Record<string, boolean>>({
        records: true,
        meds: true,
        ai: true,
        vitals: true,
        labs: true,
        doctors: true,
        appointments: true,
        calendar: true,
        checkin: true,
    })

    // Lightweight Lab Results summary & timeline events (fetched once per visit, cached)
    const [labOverview, setLabOverview] = useState<LabOverviewSummary | null>(null)
    const [labTimelineEvents, setLabTimelineEvents] = useState<
        Array<{ id: string; lab_name: string; date_collected: string | null; flagged_count: number }>
    >([])
    // Shared Health Notes cache for Overview tile & "Find a note" search
    const [overviewNotes, setOverviewNotes] = useState<HealthNote[]>(() => getVisitHubCached<HealthNote[]>("notes", []))
    const [overviewNoteSearch, setOverviewNoteSearch] = useState("")
    const [overviewNewNoteFlag, setOverviewNewNoteFlag] = useState(false)
    const [overviewOpenNoteId, setOverviewOpenNoteId] = useState<string | null>(null)
    const [editTilesOpen, setEditTilesOpen] = useState(false)

    useEffect(() => {
        if (!user?.id) return
        fetchHealthNotes(user.id).then((list) => setOverviewNotes(list)).catch(() => {})
    }, [user?.id])

    const refreshLabSummary = async (force = false) => {
        if (!user?.id) return
        try {
            const [ov, tl] = await Promise.all([
                fetchLabOverviewSummary(user.id, force),
                fetchLabTimelineEvents(user.id),
            ])
            setLabOverview(ov)
            setLabTimelineEvents(tl)
        } catch {
            // Tables may not exist yet before migration is run
        }
    }

    useEffect(() => {
        if (user?.id) {
            refreshLabSummary(false)
        }
    }, [user?.id])
    const anyOverviewExpanded = OVERVIEW_SECTION_KEYS.some((k) => expandedOverviewSections[k] !== false)
    const toggleOverviewSection = (key: string) => {
        setExpandedOverviewSections((prev) => ({ ...prev, [key]: !(prev[key] !== false) }))
    }
    const toggleAllOverviewSections = () => {
        const nextVal = !anyOverviewExpanded
        const next: Record<string, boolean> = {}
        for (const k of OVERVIEW_SECTION_KEYS) next[k] = nextVal
        setExpandedOverviewSections(next)
    }

    // Calendar State
    const [currentMonth, setCurrentMonth] = useState(new Date())
    const [selectedDate, setSelectedDate] = useState<Date | null>(null)

    // Upload & Lightbox State
    const [uploading, setUploading] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [lightboxOpen, setLightboxOpen] = useState(false)
    const [lightboxItems, setLightboxItems] = useState<any[]>([])
    const [lightboxIndex, setLightboxIndex] = useState(0)
    const [isListening, setIsListening] = useState(false)
    const [activeField, setActiveField] = useState<string | null>(null)
    const [apptFormData, setApptFormData] = useState<{
        title: string
        notes: string
        doctor: string
        doctor_id: string | null
        facility_id: string | null
        facility_name: string
        location: string
        specialty: string
        date: string
        status: string
        date_approx: boolean
        google_event_id?: string | null
        google_calendar_id?: string | null
    }>({
        title: "",
        notes: "",
        doctor: "",
        doctor_id: "" as string | null,
        facility_id: "" as string | null,
        facility_name: "",
        location: "",
        specialty: "",
        date: formatForDateTimeInput(new Date()),
        status: "Scheduled",
        date_approx: false,
        google_event_id: null,
        google_calendar_id: null,
    })
    const [manualRecordForm, setManualRecordForm] = useState({
        title: "",
        doctor: "",
        doctor_id: "" as string | null,
        facility_id: "" as string | null,
        facility_name: "",
        date: formatForDateTimeInput(new Date()),
        notes: ""
    })
    const [vitalLinkForm, setVitalLinkForm] = useState({
        doctor: "",
        doctor_id: "" as string | null,
        facility_id: "" as string | null,
        facility_name: "",
        status: "Scheduled",
        date_approx: false,
    })
    const [vitalContextVal, setVitalContextVal] = useState("At Rest")
    const [vitalMoodVal, setVitalMoodVal] = useState("")

    useEffect(() => {
        if (showAddModal && addModalType === "vital") {
            setVitalContextVal(editingVital?.item_metadata?.context || "At Rest")
            setVitalMoodVal(editingVital?.item_metadata?.mood || "")
        }
    }, [showAddModal, addModalType, editingVital])

    // Google Calendar State
    const [googleCalendarEvents, setGoogleCalendarEvents] = useState<any[]>([])
    const [isGCalConnected, setIsGCalConnected] = useState(false)
    const [addToGoogleCalendar, setAddToGoogleCalendar] = useState(true)

    // Appointments UI state (compact search/filter/sort/expand + past visit mode)
    const [apptSearch, setApptSearch] = useState("")
    const [apptFilter, setApptFilter] = useState<"all" | "upcoming" | "past">("all")
    const [apptSort, setApptSort] = useState<"soonest" | "latest" | "doctor" | "status">("soonest")
    const [apptYearFilter, setApptYearFilter] = useState("all")
    const [apptDoctorFilter, setApptDoctorFilter] = useState("all")
    const [apptFacilityFilter, setApptFacilityFilter] = useState("all")
    const [apptStatusFilter, setApptStatusFilter] = useState("all")
    const [apptIssueFilter, setApptIssueFilter] = useState("all")
    const [apptPastMode, setApptPastMode] = useState(false)
    const [lastSavedPastVisit, setLastSavedPastVisit] = useState<{
        id: string
        doctor: string
        facility: string
        date: string
        issueId?: string
    } | null>(null)
    const [linkedSummaryVisitIds, setLinkedSummaryVisitIds] = useState<Set<string>>(new Set())
    const [showHubSettings, setShowHubSettings] = useState(false)
    const { settings: hubSettings } = useHealthHubSettings(user?.id)
    const { showArchived: showArchivedAppts, setShowArchived: setShowArchivedAppts } = useShowArchived(
        "appointments",
        hubSettings.archiving.showArchivedEverywhere
    )
    const [showApptTooltipGuide, setShowApptTooltipGuide] = useState(false)
    const { showArchived: showArchivedHistory, setShowArchived: setShowArchivedHistory } = useShowArchived(
        "records",
        hubSettings.archiving.showArchivedEverywhere
    )
    const { showArchived: showArchivedVitals, setShowArchived: setShowArchivedVitals } = useShowArchived(
        "vitals",
        hubSettings.archiving.showArchivedEverywhere
    )
    const { showArchived: showArchivedCheckins, setShowArchived: setShowArchivedCheckins } = useShowArchived(
        "checkin",
        hubSettings.archiving.showArchivedEverywhere
    )
    const [dismissedArchiveBanner, setDismissedArchiveBanner] = useState(false)

    // Persist last-used Health Hub tab and apply Startup preference ONCE on very first load (no URL param)
    const appliedStartupRef = useRef(false)
    useEffect(() => {
        try {
            setActiveLocalItem(HEALTH_HUB_LAST_PAGE_LS_KEY, activeTab)
        } catch {}
    }, [activeTab])
    useEffect(() => {
        // Normalize legacy ?correspondence=master alias once via router.replace (never breaks old links)
        if (searchParams?.get("correspondence") === "master") {
            navigateToHealthPage(
                router,
                "correspondence",
                { view: "followups", corrId: searchParams.get("corrId") },
                { replace: true }
            )
            return
        }
        const alreadyApplied =
            appliedStartupRef.current ||
            (typeof window !== "undefined" && sessionStorage.getItem("slh_health_startup_applied_v1") === "true")
        const lastUsed =
            typeof window !== "undefined" ? getActiveLocalItem(HEALTH_HUB_LAST_PAGE_LS_KEY) : null
        const target = resolveFirstLoadDefault(
            searchParams,
            hubSettings.startup.landingPage,
            lastUsed,
            alreadyApplied,
            initialTab
        )
        appliedStartupRef.current = true
        try {
            sessionStorage.setItem("slh_health_startup_applied_v1", "true")
        } catch {}
        if (target) {
            navigateToHealthPage(router, target, undefined, { replace: true })
        }
    }, [hubSettings.startup.landingPage, searchParams, initialTab, router])

    const [expandedApptIds, setExpandedApptIds] = useState<Record<string, boolean>>({})
    const [apptSections, setApptSections] = useState<{ summary: boolean; appointments: boolean; past: boolean }>({
        summary: true,
        appointments: true,
        past: false,
    })
    const [apptGcalCollapseCmd, setApptGcalCollapseCmd] = useState<{ action: "collapse" | "expand"; seq: number } | null>(null)
    const showPastAppts = apptSections.past
    const setShowPastAppts = (updater: boolean | ((prev: boolean) => boolean)) => {
        setApptSections((prev) => {
            const nextPast = typeof updater === "function" ? updater(prev.past) : updater
            const next = { ...prev, past: nextPast }
            try { setActiveLocalItem("slh_appt_sections_v1", JSON.stringify(next)) } catch {}
            return next
        })
    }
    const updateApptSections = (updater: (prev: { summary: boolean; appointments: boolean; past: boolean }) => { summary: boolean; appointments: boolean; past: boolean }) => {
        setApptSections((prev) => {
            const next = updater(prev)
            try { setActiveLocalItem("slh_appt_sections_v1", JSON.stringify(next)) } catch {}
            return next
        })
    }
    useEffect(() => {
        try {
            const raw = getActiveLocalItem("slh_appt_sections_v1")
            if (raw) {
                const parsed = JSON.parse(raw)
                setApptSections({
                    summary: parsed.summary !== false,
                    appointments: parsed.appointments !== false,
                    past: Boolean(parsed.past),
                })
            }
        } catch {}
    }, [])
    const anyApptSectionOpen = apptSections.summary || apptSections.appointments || apptSections.past
    const handleToggleAllApptSections = () => {
        const nextOpen = !anyApptSectionOpen
        updateApptSections(() => ({ summary: nextOpen, appointments: nextOpen, past: nextOpen }))
        setApptGcalCollapseCmd((prev) => ({ action: nextOpen ? "expand" : "collapse", seq: (prev?.seq || 0) + 1 }))
    }
    const [savingAppt, setSavingAppt] = useState(false)
    const [apptIssueIds, setApptIssueIds] = useState<string[]>([])
    const { issues: healthIssuesForFilter, links: healthIssueLinks } = useHealthIssuesCache(user?.id)

    useEffect(() => {
        if (activeTab === "appointments" && user?.id) {
            fetchVisitSummaries(user.id)
                .then((list) => {
                    setLinkedSummaryVisitIds(new Set(list.map((s) => s.visit_id).filter(Boolean) as string[]))
                })
                .catch(() => {})
        }
    }, [activeTab, user?.id])

    // Auto-open Past Visit modal when navigated with ?tab=appointments&mode=past
    useEffect(() => {
        if (activeTab === "appointments" && searchParams?.get("mode") === "past") {
            const prefillIssue = searchParams?.get("issue") || ""
            setEditingVital(null)
            setAddModalType("appointment")
            setApptPastMode(true)
            setAddToGoogleCalendar(false)
            setApptFormData({
                title: "",
                date: format(subDays(new Date(), 1), "yyyy-MM-dd'T'09:00"),
                doctor: "",
                location: "",
                specialty: "",
                notes: "",
                doctor_id: null,
                facility_id: null,
                facility_name: "",
                status: "Completed",
                date_approx: false,
            })
            setApptIssueIds(prefillIssue ? [prefillIssue] : [])
            setShowAddModal(true)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, searchParams])

    // Auto-switch to past mode whenever chosen date is in the past
    useEffect(() => {
        if (!showAddModal || addModalType !== "appointment") return
        const isPast = isAppointmentDateInPast(apptFormData.date)
        if (isPast && !apptPastMode) {
            setApptPastMode(true)
            setAddToGoogleCalendar(false)
            setApptFormData((prev) => ({
                ...prev,
                status: prev.status === "Scheduled" ? "Completed" : prev.status,
            }))
        } else if (!isPast && apptPastMode && !editingVital) {
            setApptPastMode(false)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [apptFormData.date, showAddModal, addModalType])
    useEffect(() => {
        if (showAddModal && activeTab === "appointments") {
            if (editingVital?.id) {
                setApptIssueIds(
                    healthIssueLinks
                        .filter((l) => l.item_type === "appointment" && l.item_id === editingVital.id)
                        .map((l) => l.issue_id)
                )
            } else {
                setApptIssueIds([])
            }
        }
    }, [showAddModal, activeTab, editingVital?.id, healthIssueLinks])
    const [cancellingOldReminders, setCancellingOldReminders] = useState(false)
    const [deleteApptTarget, setDeleteApptTarget] = useState<any>(null)
    const [alsoDeleteGoogleEvent, setAlsoDeleteGoogleEvent] = useState(false)
    const [deletingAppt, setDeletingAppt] = useState(false)

    // Check for scheduling conflict with Google Calendar events (skip if Cancelled/Done or already linked to same event)
    const schedulingConflict = useMemo(() => {
        if (!isGCalConnected || !apptFormData.date || googleCalendarEvents.length === 0) return null
        if (isAppointmentDoneOrCancelled(apptFormData.status || "Scheduled")) return null
        const linkedEventId = apptFormData.google_event_id
        const apptStart = new Date(apptFormData.date).getTime()
        if (isNaN(apptStart)) return null
        const apptEnd = apptStart + 60 * 60 * 1000 // 1 hour duration

        for (const ev of googleCalendarEvents) {
            if (linkedEventId && ev.id === linkedEventId) continue
            const evStartStr = ev.start?.dateTime || ev.start?.date
            const evEndStr = ev.end?.dateTime || ev.end?.date
            if (!evStartStr) continue

            const evStart = new Date(evStartStr).getTime()
            const evEnd = evEndStr ? new Date(evEndStr).getTime() : evStart + 60 * 60 * 1000

            if (apptStart < evEnd && apptEnd > evStart) {
                return {
                    eventId: ev.id,
                    calendarId: ev.calendarId || "primary",
                    htmlLink: ev.htmlLink || "",
                    eventTitle: ev.summary || "(No Title)",
                    calendarName: ev.calendarName || "Google Calendar",
                    timeStr: ev.start.dateTime
                        ? new Date(ev.start.dateTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                        : 'All day',
                }
            }
        }
        return null
    }, [isGCalConnected, apptFormData.date, apptFormData.status, apptFormData.google_event_id, googleCalendarEvents])

    // Mock data state
    const [showMockData, setShowMockData] = useState(false)
    const [isForcedMock, setIsForcedMock] = useState(false)

    // Clear any stale legacy target-tab key once on mount (URL is now the single source of truth)
    useEffect(() => {
        try {
            localStorage.removeItem("slh-health-target-tab")
        } catch {}
    }, [])

    const { check: checkDemoMode, dismiss: dismissDemoMode } = useDemoMode(user?.id)
    const realHealthCount = records.filter(r =>
        r.type === 'health-record' || r.category === 'Health Records' || r.category === 'Vitals' || r.type === 'medication' || r.category === 'Medications'
    ).length
    const demoState = checkDemoMode("type-health-records", realHealthCount)

    useEffect(() => {
        setIsForcedMock(demoState.isForced)
        setShowMockData(demoState.showDemo)
    }, [demoState.isForced, demoState.showDemo])

    const handleClearMockData = () => {
        setShowMockData(false)
        dismissDemoMode("type-health-records")
        toast.success("Demo data hidden. You can re-enable it anytime in Settings → Show demo data.")
    }

    // Speech Recognition Setup
    const startSpeechToText = (field: keyof typeof apptFormData) => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        if (!SpeechRecognition) {
            toast.error("Speech recognition is not supported in this browser.")
            return
        }

        const recognition = new SpeechRecognition()
        recognition.continuous = false
        recognition.interimResults = false
        recognition.lang = 'en-US'

        recognition.onstart = () => {
            setIsListening(true)
            setActiveField(field)
            toast.info(`Listening for ${field}...`)
        }

        recognition.onresult = (event: any) => {
            const transcript = event.results[0][0].transcript
            setApptFormData(prev => ({
                ...prev,
                [field]: prev[field] ? prev[field] + " " + transcript : transcript
            }))
            setIsListening(false)
            setActiveField(null)
        }

        recognition.onerror = (event: any) => {
            console.error(event.error)
            setIsListening(false)
            setActiveField(null)
            toast.error("Error recognizing speech.")
        }

        recognition.onend = () => {
            setIsListening(false)
            setActiveField(null)
        }

        recognition.start()
    }

    // Shared cached Health Hub store (single fetch reused across all tabs, zero refetch after save)
    const [isolatedHealthRecords, setIsolatedHealthRecords] = useState<any[] | null>(() => getCachedHealthRecords())
    const [editingRecord, setEditingRecord] = useState<any>(null)

    useEffect(() => {
        const unsub = subscribeHealthStore((data) => setIsolatedHealthRecords(data))
        loadSharedHealthRecords()
        return unsub
    }, [])

    // Consolidated records for use in ALL tabs
    const effectiveRecords = isolatedHealthRecords && isolatedHealthRecords.length > 0 ? isolatedHealthRecords : records
    const consolidatedRecords = useMemo(() => {
        return showMockData ? MOCKED_HEALTH : effectiveRecords;
    }, [showMockData, effectiveRecords])

    // Shared zero-egress doctors, facilities & field suggestions built from already-loaded records
    const savedDoctors = useMemo(() => extractDoctorsFromRecords(effectiveRecords), [effectiveRecords])
    const savedFacilities = useMemo(() => extractFacilitiesFromRecords(effectiveRecords), [effectiveRecords])
    const healthSuggestions = useMemo(() => extractHealthSuggestions(effectiveRecords), [effectiveRecords])

    const healthRecords = useMemo(() => {
        return consolidatedRecords.filter(r => 
            (r.type === "health-record" || r.category === "Health Records" || r.item_metadata?.is_health_record)
        ).sort((a, b) => new Date(b.item_metadata?.date || b.created_at || 0).getTime() - new Date(a.item_metadata?.date || a.created_at || 0).getTime())
    }, [consolidatedRecords])

    const vitalRecords = useMemo(() => {
        return consolidatedRecords.filter(r => r.category === "Vitals" || r.item_metadata?.is_vital)
            .sort((a, b) => new Date(a.item_metadata?.date || 0).getTime() - new Date(b.item_metadata?.date || 0).getTime())
    }, [consolidatedRecords])

    const activeVitalRecords = useMemo(() => {
        return showArchivedVitals
            ? vitalRecords
            : vitalRecords.filter(r => !r.item_metadata?.is_archived && !isRecordArchived(r))
    }, [vitalRecords, showArchivedVitals])

    const diaryEntries = useMemo(() => {
        return consolidatedRecords.filter(r => r.category === "Health Diary" || r.item_metadata?.is_diary || r.type === "health-checkin")
            .sort((a, b) => new Date(b.item_metadata?.date || 0).getTime() - new Date(a.item_metadata?.date || 0).getTime())
    }, [consolidatedRecords])

    const checkinHistory = useMemo(() => {
        return consolidatedRecords.filter(r => r.type === "health-checkin")
            .sort((a, b) => new Date(a.item_metadata?.date || 0).getTime() - new Date(b.item_metadata?.date || 0).getTime())
    }, [consolidatedRecords])

    const medRecords = useMemo(() => {
        return consolidatedRecords.filter(r => {
            const specificNames = ["Hydroxyzine", "Prednisone", "Loratadine", "Famotidine"];
            const isSpecificMed = specificNames.some(name => r.title?.includes(name));

            return (r.category && r.category.toLowerCase() === "medications") ||
                (r.type && r.type.toLowerCase() === "medication") ||
                (r.type === "note" && r.category === "Medications") ||
                (r.item_metadata?.notes === "Imported Prescription") ||
                isSpecificMed
        })
    }, [consolidatedRecords])

    const openCorrespondenceFollowUps = useMemo(() => {
        return getOpenFollowUps(extractCorrespondenceEntries(consolidatedRecords))
    }, [consolidatedRecords])

    const allAppointments = useMemo(() => {
        return healthRecords.filter(r => {
            return (
                r.item_metadata?.type === "Appointment" ||
                r.category === "Appointments" ||
                r.type === "appointment" ||
                (r.title && r.title.toLowerCase().includes("appointment"))
            )
        }).sort((a, b) => new Date(a.item_metadata?.date || 0).getTime() - new Date(b.item_metadata?.date || 0).getTime())
    }, [healthRecords])

    const upcomingAppts = useMemo(() => {
        return allAppointments.filter((r) => isAppointmentUpcoming(r))
    }, [allAppointments])

    const pastAppts = useMemo(() => {
        return allAppointments
            .filter((r) => isAppointmentPast(r))
            .sort((a, b) => new Date(b.item_metadata?.date || 0).getTime() - new Date(a.item_metadata?.date || 0).getTime())
    }, [allAppointments])

    const apptsWithLegacyReminders = useMemo(() => {
        return allAppointments.filter(apt => {
            const list = apt.item_metadata?.reminderEmails
            return Array.isArray(list) && list.length > 0
        })
    }, [allAppointments])

    // --- ANALYTICS ---
    // Calculate Streak
    let currentStreak = 0
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    // Check if there's an entry for today or yesterday to keep streak alive
    const hasEntryToday = diaryEntries.some(r => isSameDay(new Date(r.item_metadata.date), today))
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    const hasEntryYesterday = diaryEntries.some(r => isSameDay(new Date(r.item_metadata.date), yesterday))

    if (hasEntryToday || hasEntryYesterday) {
        // Calculate streak
        let checkDate = hasEntryToday ? today : yesterday
        let streak = 0
        while (true) {
            const hasEntry = diaryEntries.some(r => isSameDay(new Date(r.item_metadata.date), checkDate))
            if (hasEntry) {
                streak++
                checkDate.setDate(checkDate.getDate() - 1)
            } else {
                break
            }
        }
        currentStreak = streak
    }

    const weightData = activeVitalRecords.filter(r => r.title === "Weight").map(r => ({
        date: r.item_metadata?.date ? formatVitalDateNoShift(r.item_metadata.date) : 'N/A',
        value: parseFloat(r.item_metadata?.value ?? '0') || 0
    }))

    const bpData = activeVitalRecords.filter(r => r.title === "Blood Pressure").map(r => {
        const parts = (r.item_metadata?.value || "0/0").split('/')
        const sys = parseInt(parts[0]) || 0
        const dia = parseInt(parts[1]) || 0
        return {
            date: r.item_metadata?.date ? formatVitalDateNoShift(r.item_metadata.date) : 'N/A',
            systolic: sys,
            diastolic: dia
        }
    })

    const vitalsWithEntriesSet = useMemo(() => {
        const titleToId: Record<string, string> = {
            "Blood Pressure": "bp",
            "Weight": "weight",
            "Temperature": "temp",
            "Blood Oxygen": "ox",
            "Heart Rate": "hr",
            "Glucose": "gluc",
            "Sleep Duration": "sleep",
            "Sleep Score": "sleep_score",
            "Water Intake": "water",
            "Calorie Intake": "cal",
            "Steps": "steps",
            "Activity (Mins)": "activity",
        }
        const set = new Set<string>()
        for (const r of activeVitalRecords) {
            const id = titleToId[r.title]
            if (id) set.add(id)
        }
        return set
    }, [activeVitalRecords])

    const vitalsLayout = useVitalsLayoutPrefs(vitalsWithEntriesSet)

    // --- HELPERS ---
    const getVitalIcon = (type: string) => {
        switch (type) {
            case 'Blood Pressure': return <Activity className="h-5 w-5 text-red-500" />
            case 'Blood Oxygen': return <Activity className="h-5 w-5 text-blue-500" />
            case 'Cholesterol': return <Droplets className="h-5 w-5 text-yellow-500" />
            case 'Vitamin': return <Utensils className="h-5 w-5 text-green-500" />
            case 'Weight': return <Weight className="h-5 w-5 text-orange-500" />
            default: return <Heart className="h-5 w-5 text-pink-500" />
        }
    }

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        setUploading(true)
        try {
            const prepared = await prepareHealthAttachment(file, { includeDataUrl: true })
            const created = await addItem({
                type: "health-record",
                title: file.name,
                category: "Health Records",
                item_metadata: {
                    is_health_record: true,
                    date: formatForDateTimeInput(new Date()),
                    type: "document",
                    url: prepared.dataUrl || ""
                }
            })
            if (!created) throw new Error("Failed to save medical record image")
            upsertSharedHealthRecord(created)
            toast.success(prepared.isImage ? `Uploaded — ${prepared.sizeSummary}` : `Uploaded ${file.name}`)
        } catch (err: any) {
            toast.error(err?.message || "Failed to upload file")
        } finally {
            setUploading(false)
            if (e.target) e.target.value = ""
        }
    }

    const openLightbox = (item: any) => {
        if (!item.item_metadata?.url) return

        const recordImages = records
            .filter(r => r.item_metadata?.url)
            .map(r => ({
                id: r.id,
                title: r.title,
                url: r.item_metadata.url,
                description: r.item_metadata.notes || format(new Date(r.item_metadata.date || r.created_at), 'PPP')
            }))

        const index = recordImages.findIndex(img => img.id === item.id)
        setLightboxItems(recordImages)
        setLightboxIndex(index >= 0 ? index : 0)
        setLightboxOpen(true)
    }



    // Shared edit openers so Overview, Appointments, Medical History, and Timeline all open the same form
    const openNewAppointmentModal = () => {
        const defaultDate = formatForDateTimeInput(new Date())
        setEditingVital(null)
        setApptFormData({
            title: "",
            notes: "",
            doctor: "",
            doctor_id: null,
            facility_id: null,
            facility_name: "",
            location: "",
            specialty: "",
            date: defaultDate,
            status: "Scheduled",
            date_approx: false,
        })
        setApptPastMode(false)
        setAddModalType('appointment')
        setShowAddModal(true)
    }

    const openEditAppointment = (apt: any) => {
        setEditingVital(apt)
        setApptPastMode(isAppointmentDateInPast(apt.item_metadata?.date))
        setApptFormData({
            title: apt.title || "",
            notes: apt.item_metadata?.notes || "",
            doctor: resolveDoctorInfo(apt.item_metadata?.doctor_id, { name: apt.item_metadata?.doctor }, savedDoctors).name,
            doctor_id: apt.item_metadata?.doctor_id || null,
            facility_id: apt.item_metadata?.facility_id || null,
            facility_name: resolveFacilityInfo(apt.item_metadata?.facility_id, { name: apt.item_metadata?.facility_name }, savedFacilities).name,
            location: apt.item_metadata?.location || "",
            specialty: apt.item_metadata?.specialty || "",
            date: formatForDateTimeInput(apt.item_metadata?.date),
            status: getAppointmentStatus(apt),
            date_approx: Boolean(apt.item_metadata?.date_approx),
        })
        setAddModalType('appointment')
        setShowAddModal(true)
    }

    // One-time cleanup: cancel any legacy scheduled Resend emails and clear reminderEmails metadata
    const handleCancelOldEmailReminders = async () => {
        if (apptsWithLegacyReminders.length === 0 || cancellingOldReminders) return
        setCancellingOldReminders(true)
        try {
            const allResendIds: string[] = []
            for (const apt of apptsWithLegacyReminders) {
                const list = Array.isArray(apt.item_metadata?.reminderEmails) ? apt.item_metadata.reminderEmails : []
                for (const r of list) {
                    if (r?.resendId) allResendIds.push(r.resendId)
                }
            }

            let cancelledCount = 0
            if (allResendIds.length > 0) {
                const res = await fetchWithTimeout("/api/appointment-reminders", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "cancel", resendIds: allResendIds }),
                }, 12000)
                const data = await res.json().catch(() => ({}))
                if (!res.ok || !data.ok) {
                    throw new Error(data?.error || "Failed to cancel old email reminders in Resend")
                }
                cancelledCount = Array.isArray(data.results)
                    ? data.results.filter((r: any) => r.cancelled).length
                    : allResendIds.length
            }

            for (const apt of apptsWithLegacyReminders) {
                const cleanedMeta = { ...apt.item_metadata }
                delete cleanedMeta.reminderEmails
                delete cleanedMeta.reminderEmail
                await updateItem(apt.id, { item_metadata: cleanedMeta })
                upsertSharedHealthRecord({ ...apt, item_metadata: cleanedMeta })
            }

            toast.success(
                allResendIds.length > 0
                    ? `Cancelled ${cancelledCount} of ${allResendIds.length} old Resend reminder(s) and cleared ${apptsWithLegacyReminders.length} appointment(s).`
                    : `Cleared legacy reminder metadata from ${apptsWithLegacyReminders.length} appointment(s).`
            )
        } catch (err: any) {
            toast.error(err?.message || "Could not cancel old email reminders")
        } finally {
            setCancellingOldReminders(false)
        }
    }

    const openEditRecord = (item: any) => {
        if (item.item_metadata?.type === "Appointment" || item.type === "appointment" || item.category === "Appointments") {
            openEditAppointment(item)
            return
        }
        setEditingRecord(item)
        setManualRecordForm({
            title: item.title || "",
            doctor: resolveDoctorInfo(item.item_metadata?.doctor_id, { name: item.item_metadata?.doctor }, savedDoctors).name,
            doctor_id: item.item_metadata?.doctor_id || null,
            facility_id: item.item_metadata?.facility_id || null,
            facility_name: resolveFacilityInfo(item.item_metadata?.facility_id, { name: item.item_metadata?.facility_name }, savedFacilities).name,
            date: formatForDateTimeInput(item.item_metadata?.date || item.created_at),
            notes: item.item_metadata?.notes || ""
        })
        setAddModalType('record')
        setShowAddModal(true)
    }

    // --- VIEWS ---
    const renderDashboard = () => {
        const cardBg = theme === 'light' ? 'bg-white border-gray-200' : 'bg-black border-white/15'
        const subCardBg = theme === 'light' ? 'bg-gray-50 border-gray-200' : 'bg-white/[0.03] border-white/10'

        // Build ALL vitals summary grouped by vital title (zero blank chart box)
        const vitalIdByTitle: Record<string, string> = {
            'Blood Pressure': 'bp',
            'Weight': 'weight',
            'Temperature': 'temp',
            'Blood Oxygen': 'spo2',
            'Heart Rate': 'hr',
            'Glucose': 'glucose',
            'Sleep Duration': 'sleep_duration',
            'Sleep Score': 'sleep_score',
            'Water Intake': 'water',
            'Calorie Intake': 'calories',
            'Steps': 'steps',
            'Activity (Mins)': 'activity',
        }
        const evalCtx = {
            age: vitalsProfile.parsedAge,
            infantAgeDetail: vitalsProfile.profile.infantAgeDetail,
            sex: vitalsProfile.profile.sex,
            heightInches: vitalsProfile.heightInches,
            calorieActivity: vitalsProfile.profile.calorieActivity,
            glucoseOverrides: glucoseCtxOverrides,
        }
        const vitalsByTitle = new Map<string, any[]>()
        for (const v of activeVitalRecords) {
            const key = v.title || 'Vital'
            const arr = vitalsByTitle.get(key) || []
            arr.push(v)
            vitalsByTitle.set(key, arr)
        }
        const vitalSummaryCards = Array.from(vitalsByTitle.entries()).map(([title, entries]) => {
            const sorted = [...entries].sort(
                (a, b) => new Date(a.item_metadata?.date || a.created_at || 0).getTime() - new Date(b.item_metadata?.date || b.created_at || 0).getTime()
            )
            const latest = sorted[sorted.length - 1]
            const vitalId = vitalIdByTitle[title]
            const bpVerdict = vitalId === 'bp' ? getBpCardVerdict(latest, vitalsProfile.parsedAge) : null
            const evalRes = vitalId && vitalId !== 'bp' ? evaluateVital(vitalId, sorted, evalCtx) : null
            const verdict = bpVerdict
                ? { chip: bpVerdict.chip, tone: bpVerdict.tone }
                : evalRes?.verdict
                    ? { chip: evalRes.verdict.chip, tone: evalRes.verdict.tone }
                    : null
            return {
                title,
                count: sorted.length,
                latest,
                verdict,
                latestTs: new Date(latest?.item_metadata?.date || latest?.created_at || 0).getTime(),
            }
        }).sort((a, b) => b.latestTs - a.latestTs)

        // Chronological Timeline items across appointments, records, vitals, check-ins
        const timelineItems = [
            ...allAppointments.map((a) => ({
                id: `apt-${a.id}`,
                kind: 'Appointment',
                color: 'text-blue-400 bg-blue-500/15 border-blue-500/30',
                title: a.title || 'Appointment',
                date: a.item_metadata?.date || a.created_at,
                detail: resolveDoctorInfo(a.item_metadata?.doctor_id, { name: a.item_metadata?.doctor }, savedDoctors).name || a.item_metadata?.location || '',
                onClick: () => openEditAppointment(a),
            })),
            ...healthRecords
                .filter((r) => r.item_metadata?.type !== 'Appointment' && r.type !== 'appointment' && r.category !== 'Appointments')
                .map((r) => ({
                    id: `rec-${r.id}`,
                    kind: 'Record',
                    color: 'text-rose-400 bg-rose-500/15 border-rose-500/30',
                    title: r.title || 'Medical Record',
                    date: r.item_metadata?.date || r.created_at,
                    detail: resolveDoctorInfo(r.item_metadata?.doctor_id, { name: r.item_metadata?.doctor }, savedDoctors).name || '',
                    onClick: () => openEditRecord(r),
                })),
            ...activeVitalRecords.map((v) => ({
                id: `vit-${v.id}`,
                kind: 'Vital',
                color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
                title: `${v.title}: ${v.item_metadata?.value || ''} ${v.item_metadata?.unit || ''}`.trim(),
                date: v.item_metadata?.date || v.created_at,
                detail: v.item_metadata?.context || '',
                onClick: () => navigateToTab('vitals'),
            })),
            ...checkinHistory.map((c) => ({
                id: `chk-${c.id}`,
                kind: 'Check-in',
                color: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
                title: c.title || `Check-in ${c.item_metadata?.mood || ''}`,
                date: c.item_metadata?.date || c.created_at,
                detail: c.item_metadata?.notes || '',
                onClick: () => navigateToTab('checkin'),
            })),
            ...labTimelineEvents.map((lr) => ({
                id: `lab-${lr.id}`,
                kind: 'Lab Results',
                color: lr.flagged_count > 0 ? 'text-orange-300 bg-orange-500/15 border-orange-500/30' : 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30',
                title: `Lab Results – ${lr.lab_name}${lr.date_collected ? `, ${formatVitalDateNoShift(lr.date_collected)}` : ''}`,
                date: lr.date_collected || '',
                detail: lr.flagged_count > 0 ? `${lr.flagged_count} flagged` : 'All normal',
                onClick: () => navigateToTab('labs'),
            })),
        ]
            .filter((item) => item.date)
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

        const nonApptHistoryRecords = healthRecords.filter(
            (r) => r.item_metadata?.type !== 'Appointment' && r.type !== 'appointment' && r.category !== 'Appointments'
        )

        const renderAccordionSection = (opts: {
            sectionKey: string
            title: string
            icon: React.ReactNode
            countBadge?: string
            tabTarget: "records" | "meds" | "ai" | "vitals" | "labs" | "doctors" | "appointments" | "calendar" | "checkin"
            children: React.ReactNode
        }) => {
            const secPref = hubSettings.overview.sections.find((s) => s.id === opts.sectionKey)
            if (secPref && !secPref.visible) return null
            const orderIdx = hubSettings.overview.sections.findIndex((s) => s.id === opts.sectionKey)
            const isOpen =
                opts.sectionKey in expandedOverviewSections
                    ? expandedOverviewSections[opts.sectionKey] !== false
                    : secPref?.defaultState === "collapsed"
                        ? false
                        : true
            return (
                <div
                    key={opts.sectionKey}
                    style={{ order: orderIdx >= 0 ? orderIdx : 99 }}
                    className={`rounded-2xl border overflow-hidden transition-all ${cardBg} shadow-lg`}
                >
                    <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleOverviewSection(opts.sectionKey)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                toggleOverviewSection(opts.sectionKey)
                            }
                        }}
                        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.03] select-none"
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            {opts.icon}
                            <h3 className="text-sm sm:text-base font-bold tracking-tight truncate">{opts.title}</h3>
                            {opts.countBadge && (
                                <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] font-semibold text-gray-400 shrink-0">
                                    {opts.countBadge}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation()
                                    navigateToTab(opts.tabTarget)
                                }}
                                className="px-2.5 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 text-[11px] font-bold transition-colors cursor-pointer"
                            >
                                Open
                            </button>
                            <span className="p-1 rounded-lg text-gray-400">
                                {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </span>
                        </div>
                    </div>
                    {isOpen && (
                        <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-white/10">
                            {opts.children}
                        </div>
                    )}
                </div>
            )
        }

        const summaryPref = hubSettings.overview.sections.find((s) => s.id === "summary")
        const openFuPref = hubSettings.overview.sections.find((s) => s.id === "openFollowUps")

        return (
            <div className={`space-y-6 animate-in fade-in duration-300 ${hubSettings.appearance.textSize === "large" ? "text-[15px]" : hubSettings.appearance.textSize === "small" ? "text-xs" : ""}`}>
                {/* Quick Stats - Modern Dashboard-Style Summary Cards */}
                {(!summaryPref || summaryPref.visible) && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    <button
                        type="button"
                        onClick={() => navigateToTab('appointments')}
                        className="p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-blue-500/40 flex flex-col items-center justify-center text-center shadow-lg transition-all cursor-pointer"
                    >
                        <div className="text-3xl font-black text-blue-400 leading-none mb-1.5">{upcomingAppts.length}</div>
                        <div className="text-[10px] uppercase font-black text-slate-400 tracking-widest">Appointments</div>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigateToTab('checkin')}
                        className="p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-emerald-500/40 flex flex-col items-center justify-center text-center shadow-lg transition-all cursor-pointer"
                    >
                        <div className="text-3xl font-black text-emerald-400 leading-none mb-1.5">{currentStreak}</div>
                        <div className="text-[10px] uppercase font-black text-slate-400 tracking-widest">Day Streak</div>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigateToTab('meds')}
                        className="p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-purple-500/40 flex flex-col items-center justify-center text-center shadow-lg transition-all cursor-pointer"
                    >
                        <div className="text-3xl font-black text-purple-400 leading-none mb-1.5">{medRecords.length}</div>
                        <div className="text-[10px] uppercase font-black text-slate-400 tracking-widest">Medications</div>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigateToTab('records')}
                        className="p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-rose-500/40 flex flex-col items-center justify-center text-center shadow-lg transition-all cursor-pointer"
                    >
                        <div className="text-3xl font-black text-rose-400 leading-none mb-1.5">{healthRecords.length}</div>
                        <div className="text-[10px] uppercase font-black text-slate-400 tracking-widest">Records</div>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigateToTab('labs')}
                        className="col-span-2 md:col-span-1 p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-cyan-500/40 flex flex-col items-center justify-center text-center shadow-lg transition-all cursor-pointer"
                    >
                        <div className="text-3xl font-black text-cyan-400 leading-none mb-1.5">
                            {labOverview?.latestReportId ? labOverview.latestFlaggedCount : 0}
                        </div>
                        <div className="text-[10px] uppercase font-black text-slate-400 tracking-widest">Labs Flagged</div>
                        <div className="text-[10px] text-slate-500 mt-0.5 truncate max-w-full">
                            {labOverview?.latestDateCollected ? `Latest ${labOverview.latestDateCollected}` : 'No reports yet'}
                        </div>
                    </button>
                </div>
                )}

                {/* Compact Open Correspondence Follow-Ups Card */}
                {(!openFuPref || openFuPref.visible) && (
                <div className={`p-4 rounded-2xl ${cardBg} border border-amber-500/25 shadow-xl space-y-2.5`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                            <MessageSquare className="h-4 w-4 text-cyan-400" />
                            <h3 className="text-xs font-black uppercase tracking-widest text-white">
                                Open Follow-Ups
                            </h3>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                    openCorrespondenceFollowUps.length > 0
                                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/35"
                                        : "bg-white/5 text-gray-400 border border-white/10"
                                }`}
                            >
                                {openCorrespondenceFollowUps.length}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigateToTab("correspondence", { view: "followups" })}
                            className="px-3 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 text-[11px] font-bold cursor-pointer"
                        >
                            Master Correspondence Log →
                        </button>
                    </div>
                    {openCorrespondenceFollowUps.length === 0 ? (
                        <p className="text-xs text-gray-500">
                            No open follow-ups right now. Log calls or portal messages from any doctor or facility card.
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                            {openCorrespondenceFollowUps.slice(0, 3).map((fu) => (
                                <button
                                    key={fu.id}
                                    type="button"
                                    onClick={() => navigateToTab("correspondence", { view: "followups", corrId: fu.id })}
                                    className="text-left p-2.5 rounded-xl bg-black/30 hover:bg-white/[0.06] border border-white/10 transition-colors cursor-pointer space-y-1"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold text-white truncate">
                                            {fu.subject || fu.method}
                                        </span>
                                        {fu.followUpDate && (
                                            <span className="text-[10px] font-bold text-amber-300 shrink-0">
                                                {formatLocalMmDdYyyy(fu.followUpDate)}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                                        <span className="truncate">{fu.providerName || "Provider"}</span>
                                        <span className="text-[10px] text-amber-200/80 shrink-0">
                                            {fu.followUpOwedBy === "them" ? "Waiting on them" : "My follow-up"}
                                        </span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                )}

                {/* Overview Sections Header + Modern Tiles / Detailed Toggle */}
                <div className="flex items-center justify-between gap-3 px-1 flex-wrap">
                    <div className="flex items-center gap-2">
                        <h2 className="text-xs font-black uppercase tracking-widest text-slate-300">
                            Health Hub Sections Overview
                        </h2>
                        {overviewLayout === "detailed" && (
                            <HealthTooltip content={anyOverviewExpanded ? "Collapse all overview sections" : "Expand all overview sections"}>
                                <button
                                    type="button"
                                    onClick={toggleAllOverviewSections}
                                    aria-label={anyOverviewExpanded ? "Collapse all sections" : "Expand all sections"}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                                >
                                    {anyOverviewExpanded ? (
                                        <ChevronsDownUp className="h-3.5 w-3.5" />
                                    ) : (
                                        <ChevronsUpDown className="h-3.5 w-3.5" />
                                    )}
                                    <span>{anyOverviewExpanded ? "Collapse all" : "Expand all"}</span>
                                </button>
                            </HealthTooltip>
                        )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        {/* Overview Find a Note search */}
                        <div className="relative">
                            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="text"
                                value={overviewNoteSearch}
                                onChange={(e) => setOverviewNoteSearch(e.target.value)}
                                placeholder="Find a note..."
                                aria-label="Find a note"
                                className="h-8 w-44 sm:w-52 pl-8 pr-7 rounded-xl bg-slate-900 border border-white/10 text-[11px] text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                            />
                            {overviewNoteSearch && (
                                <button
                                    type="button"
                                    onClick={() => setOverviewNoteSearch("")}
                                    aria-label="Clear note search"
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            )}
                            {overviewNoteSearch.trim().length > 0 && (() => {
                                const q = overviewNoteSearch.trim().toLowerCase()
                                const matches = overviewNotes
                                    .filter((n) => `${n.title || ""} ${n.text || ""} ${n.doctor_name || ""}`.toLowerCase().includes(q))
                                    .slice(0, 6)
                                return (
                                    <div className="absolute right-0 mt-1 w-72 rounded-xl bg-slate-950 border border-slate-700 shadow-2xl z-40 overflow-hidden">
                                        {matches.length === 0 ? (
                                            <div className="p-3 text-[11px] text-slate-400">No matching notes.</div>
                                        ) : (
                                            matches.map((n) => (
                                                <button
                                                    key={n.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setOverviewNoteSearch("")
                                                        setOverviewOpenNoteId(n.id)
                                                        setOverviewNewNoteFlag(false)
                                                        navigateToTab("notes")
                                                    }}
                                                    className="w-full text-left px-3 py-2 hover:bg-white/5 border-b border-slate-800/80 last:border-0 cursor-pointer"
                                                >
                                                    <div className="text-xs font-bold text-white truncate">{n.title || "Untitled note"}</div>
                                                    <div className="text-[10px] text-slate-400 truncate">
                                                        {formatDateOnly(n.date)}{n.note_type ? ` · ${n.note_type}` : ""}{n.doctor_name ? ` · ${n.doctor_name}` : ""}
                                                    </div>
                                                </button>
                                            ))
                                        )}
                                    </div>
                                )
                            })()}
                        </div>
                        <button
                            type="button"
                            onClick={() => setEditTilesOpen(true)}
                            className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
                            title="Show, hide, or reorder Overview tiles"
                        >
                            Edit tiles
                        </button>
                        <div className="inline-flex items-center rounded-xl bg-slate-900 border border-white/10 p-0.5 text-[11px] font-bold">
                        <button
                            type="button"
                            onClick={() => setOverviewLayout("tiles")}
                            className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                                overviewLayout === "tiles" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                            }`}
                        >
                            Tiles
                        </button>
                        <button
                            type="button"
                            onClick={() => setOverviewLayout("detailed")}
                            className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                                overviewLayout === "detailed" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                            }`}
                        >
                            Detailed
                        </button>
                    </div>
                    </div>
                </div>

                {/* Edit Overview Tiles Modal */}
                {editTilesOpen && (
                    <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
                        <div className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl p-4 space-y-3 text-white">
                            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                                <h3 className="text-sm font-black">Edit Overview Tiles</h3>
                                <button
                                    type="button"
                                    onClick={() => setEditTilesOpen(false)}
                                    className="h-7 w-7 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                            <p className="text-[11px] text-slate-400">Show/hide or reorder Health Hub Overview tiles. Saved automatically with your Health settings.</p>
                            <div className="space-y-1.5">
                                {hubSettings.overview.sections.map((sec, idx) => {
                                    const label = sec.id === "summary" ? "Summary Stat Cards"
                                        : sec.id === "openFollowUps" ? "Open Follow-Ups"
                                        : sec.id === "notes" ? HEALTH_LABELS.MY_NOTES
                                        : sec.id === "letters" ? HEALTH_LABELS.LETTERS_FROM_DOCTORS
                                        : sec.id === "visitSummary" ? "Visit Summary"
                                        : sec.id === "snapshot" ? "Medical Snapshot"
                                        : sec.id === "issues" ? HEALTH_LABELS.HEALTH_ISSUES
                                        : sec.id === "conditions" ? "Conditions"
                                        : sec.id === "correspondence" ? HEALTH_LABELS.CORRESPONDENCE
                                        : sec.id === "referrals" ? "Referrals"
                                        : sec.id === "questions" ? "Questions"
                                        : sec.id === "pillbox" ? HEALTH_LABELS.PILL_BOX
                                        : sec.id === "archived" ? "Archived Items"
                                        : sec.id.charAt(0).toUpperCase() + sec.id.slice(1)
                                    return (
                                        <div key={sec.id} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs">
                                            <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                                                <input
                                                    type="checkbox"
                                                    checked={sec.visible}
                                                    onChange={(e) => {
                                                        updateHealthHubSettings((prev) => ({
                                                            ...prev,
                                                            overview: {
                                                                ...prev.overview,
                                                                sections: prev.overview.sections.map((s) =>
                                                                    s.id === sec.id ? { ...s, visible: e.target.checked } : s
                                                                ),
                                                            },
                                                        }), user?.id)
                                                    }}
                                                    className="accent-blue-500"
                                                />
                                                <span className="truncate font-semibold">{label}</span>
                                            </label>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={idx === 0}
                                                    onClick={() => {
                                                        updateHealthHubSettings((prev) => {
                                                            const arr = [...prev.overview.sections]
                                                            if (idx > 0) [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]]
                                                            return { ...prev, overview: { ...prev.overview, sections: arr } }
                                                        }, user?.id)
                                                    }}
                                                    className="h-6 w-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                                                    aria-label={`Move ${label} up`}
                                                >
                                                    ↑
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={idx === hubSettings.overview.sections.length - 1}
                                                    onClick={() => {
                                                        updateHealthHubSettings((prev) => {
                                                            const arr = [...prev.overview.sections]
                                                            if (idx < arr.length - 1) [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]]
                                                            return { ...prev, overview: { ...prev.overview, sections: arr } }
                                                        }, user?.id)
                                                    }}
                                                    className="h-6 w-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                                                    aria-label={`Move ${label} down`}
                                                >
                                                    ↓
                                                </button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                            <div className="flex justify-end pt-2 border-t border-slate-800">
                                <button
                                    type="button"
                                    onClick={() => setEditTilesOpen(false)}
                                    className="h-8 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black text-white cursor-pointer"
                                >
                                    Done
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* MODERN DASHBOARD-FORMAT TILE GRID (Default) */}
                {overviewLayout === "tiles" && (() => {
                    const modernTiles = [
                        {
                            key: "appointments",
                            tab: "appointments" as const,
                            title: "Appointments",
                            sectionLabel: "SCHEDULE & VISITS",
                            badge: `${upcomingAppts.length} UPCOMING`,
                            subheading: "NEXT VISITS",
                            bigNumber: upcomingAppts.length,
                            accent: "text-blue-400",
                            badgeBg: "bg-blue-500/15 text-blue-300 border-blue-500/30",
                            icon: <CalendarIcon className="h-5 w-5" />,
                            lines: upcomingAppts.slice(0, 3).map((a) => `${a.item_metadata?.doctor || a.title || "Visit"} (${safeFormat(a.item_metadata?.date, "MMM d")})`),
                            empty: "No upcoming appointments",
                        },
                        {
                            key: "meds",
                            tab: "meds" as const,
                            title: "Meds",
                            sectionLabel: "PRESCRIPTIONS & DOSES",
                            badge: `${medRecords.length} MEDS`,
                            subheading: "ACTIVE MEDICATIONS",
                            bigNumber: medRecords.length,
                            accent: "text-purple-400",
                            badgeBg: "bg-purple-500/15 text-purple-300 border-purple-500/30",
                            icon: <Pill className="h-5 w-5" />,
                            lines: medRecords.slice(0, 3).map((m) => `${m.title}${m.item_metadata?.dosage ? ` · ${m.item_metadata.dosage}` : ""}`),
                            empty: "No medications logged yet",
                        },
                        {
                            key: "pillbox",
                            tab: "pillbox" as const,
                            title: "Pill Box",
                            sectionLabel: "WEEKLY ORGANIZER",
                            badge: "SUN–SAT",
                            subheading: "ORGANIZER & FILL GUIDE",
                            bigNumber: medRecords.length,
                            accent: "text-sky-400",
                            badgeBg: "bg-sky-500/15 text-sky-300 border-sky-500/30",
                            icon: <Pill className="h-5 w-5" />,
                            lines: ["Open Today's compartments", "Morning, Afternoon & Night rows", "Printable Fill Guide & Another Person"],
                            empty: "Open Pill Box",
                        },
                        {
                            key: "records",
                            tab: "records" as const,
                            title: "Medical History",
                            sectionLabel: "DOCUMENTS & VISITS",
                            badge: `${nonApptHistoryRecords.length} RECORDS`,
                            subheading: "RECENT HISTORY",
                            bigNumber: nonApptHistoryRecords.length,
                            accent: "text-rose-400",
                            badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30",
                            icon: <FileText className="h-5 w-5" />,
                            lines: nonApptHistoryRecords.slice(0, 3).map((r) => `${r.title || "Medical Record"} (${safeFormat(r.item_metadata?.date || r.created_at, "MMM d")})`),
                            empty: "No medical history added yet",
                        },
                        {
                            key: "vitals",
                            tab: "vitals" as const,
                            title: "Vitals",
                            sectionLabel: "METRICS & TRENDS",
                            badge: `${vitalSummaryCards.length} METRICS`,
                            subheading: "LATEST READINGS",
                            bigNumber: activeVitalRecords.length,
                            accent: "text-emerald-400",
                            badgeBg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
                            icon: <Activity className="h-5 w-5" />,
                            lines: vitalSummaryCards.slice(0, 3).map((v: any) => `${v.label}: ${v.latestValue}${v.unit ? ` ${v.unit}` : ""}`),
                            empty: "No vitals logged yet",
                        },
                        {
                            key: "labs",
                            tab: "labs" as const,
                            title: "Lab Results",
                            sectionLabel: "BLOODWORK & PANELS",
                            badge: `${labOverview?.latestFlaggedCount || 0} FLAGGED`,
                            subheading: "LATEST PANEL",
                            bigNumber: labOverview?.totalReports || 0,
                            accent: "text-cyan-400",
                            badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
                            icon: <FlaskConical className="h-5 w-5" />,
                            lines: labOverview?.latestDateCollected
                                ? [`Latest collected: ${labOverview.latestDateCollected}`, `${labOverview.latestFlaggedCount || 0} flagged marker(s)`]
                                : [],
                            empty: "No lab reports yet",
                        },
                        {
                            key: "doctors",
                            tab: "doctors" as const,
                            title: "My Doctors",
                            sectionLabel: "CARE TEAM",
                            badge: `${savedDoctors.length} DOCTORS`,
                            subheading: "SAVED PROVIDERS",
                            bigNumber: savedDoctors.length,
                            accent: "text-sky-400",
                            badgeBg: "bg-sky-500/15 text-sky-300 border-sky-500/30",
                            icon: <Stethoscope className="h-5 w-5" />,
                            lines: savedDoctors.slice(0, 3).map((d: any) => d.title || d.name || "Doctor"),
                            empty: "No doctors saved yet",
                        },
                        {
                            key: "ai",
                            tab: "ai" as const,
                            title: "Dr. AI",
                            sectionLabel: "CLINICAL ASSISTANT",
                            badge: "READY",
                            subheading: "ASK & PREPARE",
                            bigNumber: 1,
                            accent: "text-indigo-400",
                            badgeBg: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
                            icon: <Sparkles className="h-5 w-5" />,
                            lines: ["Analyze symptoms, labs & meds", "Prep questions for your next visit"],
                            empty: "Open Dr. AI",
                        },
                        {
                            key: "calendar",
                            tab: "calendar" as const,
                            title: "Health Calendar",
                            sectionLabel: "TIMELINE VIEW",
                            badge: `${upcomingAppts.length} EVENTS`,
                            subheading: "HEALTH SCHEDULE",
                            bigNumber: upcomingAppts.length,
                            accent: "text-teal-400",
                            badgeBg: "bg-teal-500/15 text-teal-300 border-teal-500/30",
                            icon: <CalendarIcon className="h-5 w-5" />,
                            lines: ["View appointments & med schedule", "Syncs with Central Calendar"],
                            empty: "Open Calendar",
                        },
                        {
                            key: "checkin",
                            tab: "checkin" as const,
                            title: "Daily Check-In",
                            sectionLabel: "HABIT & ENERGY",
                            badge: `${currentStreak}D STREAK`,
                            subheading: "WELLNESS LOG",
                            bigNumber: currentStreak,
                            accent: "text-amber-400",
                            badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30",
                            icon: <Heart className="h-5 w-5" />,
                            lines: [`Current streak: ${currentStreak} day(s)`, "Log mood, energy & symptoms"],
                            empty: "Start today's check-in",
                        },
                        {
                            key: "notes",
                            tab: "notes" as const,
                            title: HEALTH_LABELS.MY_NOTES,
                            sectionLabel: "NOTES & LETTERS TO DOCTORS",
                            badge: `${overviewNotes.length} NOTES`,
                            subheading: "NEWEST NOTES",
                            bigNumber: overviewNotes.length,
                            accent: "text-blue-300",
                            badgeBg: "bg-blue-500/15 text-blue-200 border-blue-400/30",
                            icon: <FileText className="h-5 w-5" />,
                            lines: overviewNotes
                                .slice(0, 3)
                                .map((n) => `${n.title || "Untitled"}${n.date ? ` · ${formatDateOnly(n.date)}` : ""}${n.note_type ? ` (${n.note_type})` : ""}`),
                            empty: "No notes saved yet",
                        },
                        {
                            key: "issues",
                            tab: "issues" as const,
                            title: HEALTH_LABELS.HEALTH_ISSUES,
                            sectionLabel: "ONGOING WORK-UPS",
                            badge: `${healthIssuesForFilter.length} ISSUES`,
                            subheading: "ACTIVE ISSUES",
                            bigNumber: healthIssuesForFilter.length,
                            accent: "text-violet-400",
                            badgeBg: "bg-violet-500/15 text-violet-300 border-violet-500/30",
                            icon: <Activity className="h-5 w-5" />,
                            lines: healthIssuesForFilter.slice(0, 3).map((i) => i.title),
                            empty: "No health issues tracked yet",
                        },
                        {
                            key: "conditions",
                            tab: "conditions" as const,
                            title: HEALTH_LABELS.CONDITION_EXPLORER_TAB,
                            sectionLabel: "CONDITION EXPLORER",
                            badge: "EXPLORE",
                            subheading: "RESEARCH & WATCH LIST",
                            bigNumber: 0,
                            accent: "text-cyan-300",
                            badgeBg: "bg-cyan-500/15 text-cyan-200 border-cyan-500/30",
                            icon: <Stethoscope className="h-5 w-5" />,
                            lines: ["Browse condition summaries", "Track conditions under consideration"],
                            empty: "Open Conditions",
                        },
                        {
                            key: "correspondence",
                            tab: "correspondence" as const,
                            title: HEALTH_LABELS.CORRESPONDENCE,
                            sectionLabel: "CALLS & FOLLOW-UPS",
                            badge: `${openCorrespondenceFollowUps.length} OPEN`,
                            subheading: "CARE TEAM LOG",
                            bigNumber: openCorrespondenceFollowUps.length,
                            accent: "text-sky-300",
                            badgeBg: "bg-sky-500/15 text-sky-200 border-sky-500/30",
                            icon: <MessageSquare className="h-5 w-5" />,
                            lines: ["Calls, messages, and follow-ups", "Master log across providers"],
                            empty: "Open Correspondence",
                        },
                        {
                            key: "referrals",
                            tab: "referrals" as const,
                            title: "Referrals",
                            sectionLabel: "SPECIALISTS",
                            badge: "TRACKER",
                            subheading: "SPECIALIST REFERRALS",
                            bigNumber: 0,
                            accent: "text-indigo-300",
                            badgeBg: "bg-indigo-500/15 text-indigo-200 border-indigo-500/30",
                            icon: <Share2 className="h-5 w-5" />,
                            lines: ["Pending & completed referrals", "Linked to doctors & visits"],
                            empty: "Open Referrals",
                        },
                        {
                            key: "letters",
                            tab: "letters" as const,
                            title: HEALTH_LABELS.LETTERS_FROM_DOCTORS,
                            sectionLabel: "RECORDS RECEIVED",
                            badge: "INBOX",
                            subheading: "DOCTOR LETTERS",
                            bigNumber: 0,
                            accent: "text-emerald-300",
                            badgeBg: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30",
                            icon: <FileText className="h-5 w-5" />,
                            lines: ["Letters, results & mail received", "From doctors and facilities"],
                            empty: "Open Letters",
                        },
                        {
                            key: "questions",
                            tab: "questions" as const,
                            title: "Questions",
                            sectionLabel: "VISIT PREP",
                            badge: "ASK",
                            subheading: "QUESTIONS FOR DOCTORS",
                            bigNumber: 0,
                            accent: "text-amber-300",
                            badgeBg: "bg-amber-500/15 text-amber-200 border-amber-500/30",
                            icon: <HelpCircle className="h-5 w-5" />,
                            lines: ["Prepare questions before visits", "Track answers during appointments"],
                            empty: "Open Questions",
                        },
                        {
                            key: "visitSummary",
                            tab: "summary" as const,
                            title: "Visit Summary",
                            sectionLabel: "AFTER-VISIT NOTES",
                            badge: "SUMMARY",
                            subheading: "OUTCOMES & PLANS",
                            bigNumber: 0,
                            accent: "text-teal-300",
                            badgeBg: "bg-teal-500/15 text-teal-200 border-teal-500/30",
                            icon: <FileText className="h-5 w-5" />,
                            lines: ["After-visit summaries & plans", "Follow-up tasks from visits"],
                            empty: "Open Visit Summary",
                        },
                        {
                            key: "snapshot",
                            tab: "snapshot" as const,
                            title: "Medical Snapshot",
                            sectionLabel: "EMERGENCY PROFILE",
                            badge: "PROFILE",
                            subheading: "AT A GLANCE",
                            bigNumber: 0,
                            accent: "text-rose-300",
                            badgeBg: "bg-rose-500/15 text-rose-200 border-rose-500/30",
                            icon: <Heart className="h-5 w-5" />,
                            lines: ["Allergies, active issues & meds", "Emergency contact & insurance"],
                            empty: "Open Snapshot",
                        },
                        {
                            key: "archived",
                            tab: "archived" as const,
                            title: "Archived Items",
                            sectionLabel: "HIDDEN ITEMS",
                            badge: "ARCHIVE",
                            subheading: "RESTORE ANYTIME",
                            bigNumber: 0,
                            accent: "text-slate-300",
                            badgeBg: "bg-slate-700/60 text-slate-200 border-slate-600",
                            icon: <FileText className="h-5 w-5" />,
                            lines: ["View archived Health Hub records", "Restore items back to active lists"],
                            empty: "Open Archived Items",
                        },
                    ]
                        .filter((t) => {
                            const pref = hubSettings.overview.sections.find((s) => s.id === t.key)
                            return !pref || pref.visible
                        })
                        .sort((a, b) => {
                            const ia = hubSettings.overview.sections.findIndex((s) => s.id === a.key)
                            const ib = hubSettings.overview.sections.findIndex((s) => s.id === b.key)
                            return (ia >= 0 ? ia : 99) - (ib >= 0 ? ib : 99)
                        })

                    return (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {modernTiles.map((tile) => (
                                <div
                                    key={tile.key}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => navigateToTab(tile.tab)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault()
                                            navigateToTab(tile.tab)
                                        }
                                    }}
                                    className="group relative rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-white/10 hover:border-blue-500/40 p-4 flex flex-col justify-between gap-2.5 transition-all cursor-pointer select-none shadow-lg"
                                >
                                    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
                                        <div className={`absolute -right-3 -bottom-3 opacity-[0.06] scale-[3.2] ${tile.accent}`}>
                                            {tile.icon}
                                        </div>
                                    </div>
                                    <div className="flex items-start justify-between gap-2 relative z-10">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <div className={`h-9 w-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 ${tile.accent}`}>
                                                {tile.icon}
                                            </div>
                                            <div className="min-w-0">
                                                <h3 className="text-sm font-black text-white truncate">{tile.title}</h3>
                                                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 truncate">
                                                    {tile.sectionLabel}
                                                </div>
                                            </div>
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider shrink-0 ${tile.badgeBg}`}>
                                            {tile.badge}
                                        </span>
                                    </div>
                                    <div className="relative z-10 space-y-1 min-h-[52px]">
                                        <div className={`text-[9px] font-black uppercase tracking-widest ${tile.accent}`}>
                                            {tile.subheading}
                                        </div>
                                        {tile.lines.length === 0 ? (
                                            <p className="text-[11px] text-slate-500">{tile.empty}</p>
                                        ) : (
                                            tile.lines.slice(0, 3).map((line, i) => (
                                                <div key={i} className="text-[11px] text-slate-300 truncate leading-snug">
                                                    • {line}
                                                </div>
                                            ))
                                        )}
                                    </div>
                                    <div className="relative z-10 flex items-center justify-between gap-2 pt-1.5 border-t border-white/5">
                                        <div className="text-2xl font-black tracking-tight text-white leading-none">
                                            {tile.bigNumber}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {tile.key === "notes" && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        setOverviewOpenNoteId(null)
                                                        setOverviewNewNoteFlag(true)
                                                        navigateToTab("notes")
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/20 hover:bg-blue-500/35 border border-blue-400/40 text-[10px] font-bold text-blue-200 transition-colors cursor-pointer"
                                                    title="Create a new note"
                                                >
                                                    <Plus className="h-3 w-3" />
                                                    <span>New</span>
                                                </button>
                                            )}
                                            {tile.key === "meds" && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        navigateToTab("pillbox")
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-[10px] font-bold text-sky-200 transition-colors cursor-pointer"
                                                    title="Open Weekly Pill Box"
                                                >
                                                    <Pill className="h-3 w-3" />
                                                    <span>Pill Box</span>
                                                </button>
                                            )}
                                            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-blue-300 group-hover:text-blue-200">
                                                OPEN →
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                })()}

                {/* Collapsible Accordions for all Health Hub sections (Detailed View) */}
                {overviewLayout === "detailed" && (
                <div className="flex flex-col gap-4">
                    {/* 1. Medical History */}
                    {renderAccordionSection({
                        sectionKey: 'records',
                        title: 'Medical History',
                        icon: <FileText className="h-4 w-4 text-rose-400 shrink-0" />,
                        countBadge: `${nonApptHistoryRecords.length}`,
                        tabTarget: 'records',
                        children: nonApptHistoryRecords.length === 0 ? (
                            <div className="py-4 flex items-center justify-between gap-3 text-xs text-gray-500">
                                <span>No medical history records added yet.</span>
                                <button
                                    type="button"
                                    onClick={() => navigateToTab('records')}
                                    className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 font-bold cursor-pointer"
                                >
                                    + Add Record
                                </button>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2">
                                {nonApptHistoryRecords.slice(0, 6).map((rec) => {
                                    const docName = resolveDoctorInfo(rec.item_metadata?.doctor_id, { name: rec.item_metadata?.doctor }, savedDoctors).name
                                    const facName = resolveFacilityInfo(rec.item_metadata?.facility_id, { name: rec.item_metadata?.facility_name }, savedFacilities).name
                                    return (
                                        <div
                                            key={rec.id}
                                            onClick={() => openEditRecord(rec)}
                                            className={`p-3 rounded-xl border ${subCardBg} hover:border-rose-500/30 transition-colors cursor-pointer flex items-center justify-between gap-2`}
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold truncate">{rec.title || 'Medical Record'}</div>
                                                <div className="text-[11px] text-gray-400 truncate mt-0.5">
                                                    {safeFormat(rec.item_metadata?.date || rec.created_at, 'MMM d, yyyy')}
                                                    {docName ? ` • ${docName}` : ''}
                                                    {facName ? ` • ${facName}` : ''}
                                                </div>
                                            </div>
                                            <Edit className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                                        </div>
                                    )
                                })}
                            </div>
                        ),
                    })}

                    {/* 2. Meds */}
                    {renderAccordionSection({
                        sectionKey: 'meds',
                        title: 'Meds',
                        icon: <Pill className="h-4 w-4 text-purple-400 shrink-0" />,
                        countBadge: `${medRecords.length}`,
                        tabTarget: 'meds',
                        children: medRecords.length === 0 ? (
                            <div className="py-4 text-xs text-gray-500">No medications logged yet.</div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
                                {medRecords.slice(0, 9).map((med) => {
                                    const explicitRems = parseReminderTimes(med.item_metadata?.reminders)
                                    const hasRem = explicitRems.length > 0
                                    const remText = hasRem ? explicitRems.map((r) => formatReminderTime12h(r.hh, r.mm)).join(', ') : null
                                    const nextDose = getScheduledNextDose(med.item_metadata) || med.item_metadata?.nextDose
                                    return (
                                        <div
                                            key={med.id}
                                            onClick={() => navigateToTab('meds')}
                                            className={`p-3 rounded-xl border ${subCardBg} hover:border-purple-500/35 transition-colors cursor-pointer space-y-1`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="text-xs font-bold truncate">
                                                    {med.title}
                                                    {med.item_metadata?.dosage ? (
                                                        <span className="text-gray-400 font-normal ml-1">{med.item_metadata.dosage}</span>
                                                    ) : null}
                                                </div>
                                                {hasRem && (
                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[10px] font-bold shrink-0" title={`Reminder set: ${remText}`}>
                                                        <Bell className="h-3 w-3" />
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-[11px] text-gray-400 truncate">
                                                {med.item_metadata?.frequency || 'As needed'}
                                            </div>
                                            {nextDose && (
                                                <div className="text-[11px] text-purple-300 flex items-center gap-1">
                                                    <Clock className="h-3 w-3 shrink-0" />
                                                    <span className="truncate">Next {safeFormat(nextDose, 'MMM d, h:mm a')}</span>
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        ),
                    })}

                    {/* 3. Dr. AI */}
                    {renderAccordionSection({
                        sectionKey: 'ai',
                        title: 'Dr. AI',
                        icon: <Sparkles className="h-4 w-4 text-indigo-400 shrink-0" />,
                        tabTarget: 'ai',
                        children: (
                            <div className={`mt-2 p-3.5 rounded-xl border ${subCardBg} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
                                <div className="text-xs text-gray-300">
                                    Ask Dr. AI about your symptoms, labs, medications, or prepare questions for your next appointment.
                                </div>
                                <button
                                    type="button"
                                    onClick={() => navigateToTab('ai')}
                                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                                >
                                    Open Dr. AI
                                </button>
                            </div>
                        ),
                    })}

                    {/* 4. Vitals (ALL logged vitals data — replaces the old blank Vital Statistics box) */}
                    {renderAccordionSection({
                        sectionKey: 'vitals',
                        title: 'Vitals',
                        icon: <Activity className="h-4 w-4 text-rose-500 shrink-0" />,
                        countBadge: `${activeVitalRecords.length} entries across ${vitalSummaryCards.length} metrics`,
                        tabTarget: 'vitals',
                        children: vitalSummaryCards.length === 0 ? (
                            <div className="py-4 flex items-center justify-between gap-3 text-xs text-gray-500">
                                <span>No vitals logged yet.</span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setEditingVital(null)
                                        setAddModalType('vital')
                                        setShowAddModal(true)
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 font-bold cursor-pointer"
                                >
                                    + Log Vital
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-3 pt-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {vitalSummaryCards.map((item) => {
                                        const toneStyle = item.verdict && item.verdict.tone !== 'neutral'
                                            ? VITAL_TONE_STYLES[item.verdict.tone]
                                            : null
                                        return (
                                            <div
                                                key={item.title}
                                                onClick={() => navigateToTab('vitals')}
                                                className={`p-3 rounded-xl border ${subCardBg} hover:border-rose-500/35 transition-colors cursor-pointer space-y-1`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-black uppercase tracking-wider text-gray-300">
                                                        {item.title}
                                                    </span>
                                                    <span className="text-[10px] text-gray-500 font-semibold">
                                                        {item.count} {item.count === 1 ? 'entry' : 'entries'}
                                                    </span>
                                                </div>
                                                <div className="flex items-baseline justify-between gap-2">
                                                    <span className="text-base font-black text-white">
                                                        {item.latest?.item_metadata?.value || '—'}{' '}
                                                        <span className="text-xs font-semibold text-gray-400">
                                                            {item.latest?.item_metadata?.unit || ''}
                                                        </span>
                                                    </span>
                                                    <span className="text-[11px] text-gray-400">
                                                        {formatVitalDateNoShift(item.latest?.item_metadata?.date || item.latest?.created_at)}
                                                    </span>
                                                </div>
                                                {item.verdict && (
                                                    <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border ${toneStyle ? toneStyle.chip : 'bg-white/10 text-gray-300 border-white/15'}`}>
                                                        {item.verdict.chip}
                                                    </span>
                                                )}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        ),
                    })}

                    {/* 4b. Lab Results */}
                    {renderAccordionSection({
                        sectionKey: 'labs',
                        title: 'Lab Results',
                        icon: <FlaskConical className="h-4 w-4 text-cyan-400 shrink-0" />,
                        countBadge: labOverview?.latestReportId
                            ? `${labOverview.totalReports} reports • ${labOverview.latestFlaggedCount} flagged`
                            : '0 reports',
                        tabTarget: 'labs',
                        children: !labOverview?.latestReportId ? (
                            <div className="py-4 flex items-center justify-between gap-3 text-xs text-gray-500">
                                <span>No lab reports uploaded yet.</span>
                                <button
                                    type="button"
                                    onClick={() => navigateToTab('labs')}
                                    className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 font-bold cursor-pointer"
                                >
                                    + Upload Lab Report
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-2.5 pt-2">
                                <div className="text-xs text-gray-300">
                                    Latest: <strong className="text-white">{labOverview.latestLabName}</strong> ({labOverview.latestDateCollected || 'Recent'}) —{' '}
                                    <span className={labOverview.latestFlaggedCount > 0 ? 'text-orange-300 font-bold' : 'text-emerald-300 font-bold'}>
                                        {labOverview.latestFlaggedCount > 0 ? `${labOverview.latestFlaggedCount} flagged` : 'All normal'}
                                    </span>
                                </div>
                                {labOverview.latestSummaryText && (
                                    <p className="text-xs text-gray-400 line-clamp-2">{labOverview.latestSummaryText}</p>
                                )}
                            </div>
                        ),
                    })}

                    {/* 5. My Doctors */}
                    {renderAccordionSection({
                        sectionKey: 'doctors',
                        title: 'My Doctors',
                        icon: <User className="h-4 w-4 text-teal-400 shrink-0" />,
                        countBadge: `${savedDoctors.length} doctors • ${savedFacilities.length} facilities`,
                        tabTarget: 'doctors',
                        children: savedDoctors.length === 0 && savedFacilities.length === 0 ? (
                            <div className="py-4 text-xs text-gray-500">No doctors or medical facilities saved yet.</div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
                                {savedDoctors.slice(0, 6).map((doc) => (
                                    <div
                                        key={doc.id}
                                        onClick={() => navigateToTab('doctors')}
                                        className={`p-3 rounded-xl border ${subCardBg} hover:border-teal-500/35 transition-colors cursor-pointer`}
                                    >
                                        <div className="text-xs font-bold truncate">{doc.name}</div>
                                        {doc.specialty && (
                                            <div className="text-[11px] text-teal-400 truncate mt-0.5">{doc.specialty}</div>
                                        )}
                                        {doc.phone && (
                                            <div className="text-[11px] text-gray-400 truncate mt-0.5">{doc.phone}</div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ),
                    })}

                    {/* 6. Appointments */}
                    {renderAccordionSection({
                        sectionKey: 'appointments',
                        title: 'Appointments',
                        icon: <Clock className="h-4 w-4 text-blue-400 shrink-0" />,
                        countBadge: `${upcomingAppts.length} upcoming${pastAppts.length > 0 ? ` • ${pastAppts.length} past` : ''}`,
                        tabTarget: 'appointments',
                        children: upcomingAppts.length === 0 ? (
                            <div className="py-4 flex items-center justify-between gap-3 text-xs text-gray-500">
                                <span>No upcoming appointments scheduled.</span>
                                <button
                                    type="button"
                                    onClick={openNewAppointmentModal}
                                    className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 font-bold cursor-pointer"
                                >
                                    + Schedule Visit
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-2.5 pt-2">
                                {upcomingAppts.slice(0, 6).map((apt) => {
                                    const docInfo = resolveDoctorInfo(apt.item_metadata?.doctor_id, { name: apt.item_metadata?.doctor }, savedDoctors)
                                    const facInfo = resolveFacilityInfo(apt.item_metadata?.facility_id, { name: apt.item_metadata?.facility_name }, savedFacilities)
                                    return (
                                        <div
                                            key={apt.id}
                                            className={`flex items-start gap-3 p-3 rounded-xl border ${subCardBg} hover:border-blue-500/30 transition-all`}
                                        >
                                            <div
                                                className="p-2.5 bg-blue-500/10 text-blue-500 rounded-xl cursor-pointer shrink-0"
                                                onClick={() => openEditAppointment(apt)}
                                            >
                                                <CalendarIcon className="h-5 w-5" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <h4
                                                    onClick={() => openEditAppointment(apt)}
                                                    className="font-bold text-xs sm:text-sm truncate cursor-pointer hover:text-blue-400 transition-colors"
                                                    title="Tap to edit appointment"
                                                >
                                                    {apt.title}
                                                </h4>
                                                <p className="text-xs text-blue-400 font-medium">
                                                    {safeFormat(apt.item_metadata?.date, 'MMM d, h:mm a')}
                                                </p>
                                                <div className="flex items-center gap-1.5 text-[10px] text-gray-500 uppercase font-black flex-wrap mt-0.5">
                                                    <span className="inline-flex items-center gap-1">
                                                        <User className="h-3 w-3" /> {docInfo.name || 'Medical Provider'}
                                                    </span>
                                                    {facInfo.name && <span className="text-teal-400/90">&bull; {facInfo.name}</span>}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => openEditAppointment(apt)}
                                                className="p-2 rounded-lg hover:bg-blue-500/10 text-gray-400 hover:text-blue-400 shrink-0 cursor-pointer"
                                                title="Edit appointment"
                                            >
                                                <Edit className="h-4 w-4" />
                                            </button>
                                        </div>
                                    )
                                })}
                            </div>
                        ),
                    })}

                    {/* 7. Timeline */}
                    {renderAccordionSection({
                        sectionKey: 'calendar',
                        title: 'Timeline',
                        icon: <CalendarIcon className="h-4 w-4 text-cyan-400 shrink-0" />,
                        countBadge: `${timelineItems.length} events`,
                        tabTarget: 'calendar',
                        children: timelineItems.length === 0 ? (
                            <div className="py-4 text-xs text-gray-500">No timeline events yet.</div>
                        ) : (
                            <div className="space-y-2 pt-2">
                                {timelineItems.slice(0, 6).map((ev) => (
                                    <div
                                        key={ev.id}
                                        onClick={ev.onClick}
                                        className={`p-2.5 rounded-xl border ${subCardBg} hover:border-cyan-500/30 transition-colors cursor-pointer flex items-center justify-between gap-2`}
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${ev.color}`}>
                                                {ev.kind}
                                            </span>
                                            <span className="text-xs font-semibold truncate">{ev.title}</span>
                                            {ev.detail && (
                                                <span className="hidden sm:inline text-[11px] text-gray-400 truncate">
                                                    • {ev.detail}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[11px] text-gray-400 shrink-0">
                                            {safeFormat(ev.date, 'MMM d, yyyy')}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ),
                    })}

                    {/* 8. Check-in */}
                    {renderAccordionSection({
                        sectionKey: 'checkin',
                        title: 'Check-in',
                        icon: <Activity className="h-4 w-4 text-emerald-400 shrink-0" />,
                        countBadge: `${checkinHistory.length} check-ins • ${currentStreak}d streak`,
                        tabTarget: 'checkin',
                        children: checkinHistory.length === 0 ? (
                            <div className="py-4 text-xs text-gray-500">No daily check-ins logged yet.</div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
                                {checkinHistory.slice(0, 6).map((c) => (
                                    <div
                                        key={c.id}
                                        onClick={() => navigateToTab('checkin')}
                                        className={`p-3 rounded-xl border ${subCardBg} hover:border-emerald-500/30 transition-colors cursor-pointer flex items-center gap-3`}
                                    >
                                        <div className="text-2xl shrink-0">{c.item_metadata?.mood || '😊'}</div>
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold truncate">
                                                {safeFormat(c.item_metadata?.date || c.created_at, 'MMM d, yyyy')}
                                            </div>
                                            <div className="text-[11px] text-gray-400 truncate">
                                                Energy {c.item_metadata?.energy ?? '—'}/10
                                                {c.item_metadata?.notes ? ` • ${c.item_metadata.notes}` : ''}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ),
                    })}
                </div>
                )}
            </div>
        )
    }



    const renderRecords = () => (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                <h2 className="text-xl md:text-2xl font-bold uppercase tracking-widest text-[10px] md:text-sm opacity-50 flex items-center gap-2">
                    Medical History Accordion
                    <button onClick={() => onOpenHelp?.('type-health-records')} className="p-1 hover:text-blue-400"><HelpCircle className="h-4 w-4" /></button>
                </h2>
                <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                    <ShowArchivedToggle
                        showArchived={showArchivedHistory}
                        archivedCount={countArchivedRecords(healthRecords)}
                        onToggle={() => setShowArchivedHistory((v) => !v)}
                    />
                    <button
                        onClick={() => {
                            setEditingRecord(null)
                            setManualRecordForm({
                                title: "",
                                doctor: "",
                                doctor_id: null,
                                facility_id: null,
                                facility_name: "",
                                date: formatForDateTimeInput(new Date()),
                                notes: ""
                            })
                            setAddModalType('record')
                            setShowAddModal(true)
                        }}
                        className="flex-1 md:flex-none bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl shadow-lg transition-all font-bold text-xs flex items-center justify-center gap-2"
                    >
                        <Plus className="h-4 w-4" /> Add Record
                    </button>
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 md:flex-none bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl shadow-lg transition-all font-bold text-xs flex items-center justify-center gap-2"
                    >
                        <Upload className="h-4 w-4" /> Upload
                    </button>
                    <input type="file" className="hidden" ref={fileInputRef} onChange={handleFileUpload} accept="image/*" />
                </div>
            </div>

            <div className="grid grid-cols-1 gap-3 animate-in fade-in slide-in-from-left-4 duration-500">
                {(() => {
                    const visibleRecords = showArchivedHistory
                        ? healthRecords
                        : healthRecords.filter((r) => !isRecordArchived(r))
                    if (visibleRecords.length === 0) {
                        return (
                            <div className="text-center py-20 bg-black/20 rounded-3xl border border-dashed border-white/10">
                                <FileText className="h-16 w-16 text-gray-700 mx-auto mb-4" />
                                <p className="text-gray-500 italic">No medical records uploaded yet.</p>
                            </div>
                        )
                    }
                    return visibleRecords.map(item => {
                        const docInfo = resolveDoctorInfo(item.item_metadata?.doctor_id, { name: item.item_metadata?.doctor }, savedDoctors)
                        return (
                        <details key={item.id} className={`group rounded-2xl border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-black border-white/10 hover:border-white/20 shadow-lg'} transition-all overflow-hidden`}>
                            <summary className="p-5 flex items-center gap-4 cursor-pointer list-none">
                                <div className={`p-3 rounded-xl ${item.item_metadata?.url ? 'bg-orange-500/10 text-orange-500' : 'bg-blue-500/10 text-blue-500'}`}>
                                    {item.item_metadata?.url ? <Image className="h-6 w-6" /> : <FileText className="h-6 w-6" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3
                                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); openEditRecord(item) }}
                                        className="text-lg font-bold break-words group-hover:text-blue-400 transition-colors uppercase tracking-tight cursor-pointer"
                                        title="Tap to edit record"
                                    >
                                        {item.title}
                                    </h3>
                                    <div className="flex items-center gap-3 text-xs text-gray-500 font-bold uppercase tracking-wider">
                                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {safeFormat(item.item_metadata?.date || item.created_at, 'PPP p')}</span>
                                        {docInfo.name && <span className="flex items-center gap-1 border-l border-white/10 pl-3"><User className="h-3 w-3" /> {docInfo.name}</span>}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); openEditRecord(item) }}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-blue-500/20 text-gray-400 hover:text-blue-400 transition-colors shrink-0"
                                    title="Edit record"
                                >
                                    <Edit className="h-4 w-4" />
                                </button>
                                <ChevronDown className="h-5 w-5 text-gray-500 transition-transform duration-300 group-open:rotate-180" />
                            </summary>

                            <div className="p-6 border-t border-white/5 bg-white/[0.02] space-y-6">
                                {item.item_metadata?.url && (
                                    <div className="max-w-2xl mx-auto rounded-2xl overflow-hidden border border-white/10 shadow-2xl relative group/img cursor-zoom-in" onClick={() => openLightbox(item)}>
                                        <img src={item.item_metadata.url} alt={item.title} loading="lazy" className="w-full h-auto object-contain bg-black" />
                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
                                            <span className="bg-white/10 backdrop-blur-md px-4 py-2 rounded-full font-bold text-sm">Click to Expand</span>
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="space-y-4">
                                        <div>
                                            <h4 className="text-[10px] font-black uppercase text-blue-400 mb-2">Record Summary</h4>
                                            <p className="text-sm text-gray-300 leading-relaxed whitespace-pre-wrap">
                                                {item.item_metadata?.notes || "No detailed notes provided for this record."}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <div>
                                            <h4 className="text-[10px] font-black uppercase text-emerald-400 mb-2">Metadata Details</h4>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="p-3 rounded-xl bg-black/30 border border-white/5">
                                                    <div className="text-[8px] uppercase text-gray-500 font-black">Initial Date</div>
                                                    <div className="text-xs font-bold">{safeFormat(item.item_metadata?.date || item.created_at, 'PP')}</div>
                                                </div>
                                                <div className="p-3 rounded-xl bg-black/30 border border-white/5">
                                                    <div className="text-[8px] uppercase text-gray-500 font-black">Logged At</div>
                                                    <div className="text-xs font-bold">{safeFormat(item.created_at, 'PP')}</div>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap gap-2 justify-end pt-4">
                                            <ArchiveActionButton
                                                item={item}
                                                kind="general"
                                                updateItem={updateItem}
                                            />
                                            <button type="button" onClick={() => openEditRecord(item)} className="px-4 py-2 rounded-xl bg-blue-500/10 text-blue-400 hover:bg-blue-500 hover:text-white transition-all text-xs font-black uppercase tracking-widest">
                                                Edit Record
                                            </button>
                                            <button type="button" onClick={async () => { if (confirm("Delete this record permanently?")) { await deleteItem(item.id); removeSharedHealthRecord(item.id); toast.success("Record deleted") } }} className="px-4 py-2 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white transition-all text-xs font-black uppercase tracking-widest">
                                                Delete Record
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </details>
                        )
                    })
                })()}
            </div>
        </div>
    )

    const renderVitals = () => {
        const baseVitalGroups = [
            { id: 'bp', title: 'Blood Pressure', icon: Activity, color: 'rose', data: bpData, multi: true },
            { id: 'weight', title: 'Weight', icon: Weight, color: 'orange', data: weightData },
            { id: 'temp', title: 'Temperature', icon: Activity, color: 'yellow', data: activeVitalRecords.filter(v => v.title === "Temperature").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'ox', title: 'Blood Oxygen', icon: Droplets, color: 'cyan', data: activeVitalRecords.filter(v => v.title === "Blood Oxygen").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'hr', title: 'Heart Rate', icon: Heart, color: 'red', data: activeVitalRecords.filter(v => v.title === "Heart Rate").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'gluc', title: 'Glucose', icon: Utensils, color: 'emerald', data: activeVitalRecords.filter(v => v.title === "Glucose").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'sleep', title: 'Sleep Duration', icon: Moon, color: 'violet', data: activeVitalRecords.filter(v => v.title === "Sleep Duration").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'sleep_score', title: 'Sleep Score', icon: Sparkles, color: 'indigo', data: activeVitalRecords.filter(v => v.title === "Sleep Score").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'water', title: 'Water Intake', icon: GlassWater, color: 'blue', data: activeVitalRecords.filter(v => v.title === "Water Intake").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'cal', title: 'Calorie Intake', icon: Flame, color: 'orange', data: activeVitalRecords.filter(v => v.title === "Calorie Intake").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'steps', title: 'Steps', icon: TrendingUp, color: 'emerald', data: activeVitalRecords.filter(v => v.title === "Steps").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
            { id: 'activity', title: 'Activity (Mins)', icon: Activity, color: 'blue', data: activeVitalRecords.filter(v => v.title === "Activity (Mins)").map(r => ({ date: formatVitalDateNoShift(r.item_metadata?.date), value: parseFloat(r.item_metadata?.value ?? '0') })) },
        ]

        const colorMap: Record<string, string> = {
            rose: '#f43f5e',
            orange: '#f97316',
            yellow: '#eab308',
            cyan: '#06b6d4',
            red: '#ef4444',
            emerald: '#10b981',
            violet: '#8b5cf6',
            indigo: '#6366f1',
            blue: '#3b82f6',
        }

        const iconBadgeMap: Record<string, string> = {
            rose: 'bg-rose-500/10 text-rose-500',
            orange: 'bg-orange-500/10 text-orange-500',
            yellow: 'bg-yellow-500/10 text-yellow-500',
            cyan: 'bg-cyan-500/10 text-cyan-500',
            red: 'bg-red-500/10 text-red-500',
            emerald: 'bg-emerald-500/10 text-emerald-500',
            violet: 'bg-violet-500/10 text-violet-500',
            indigo: 'bg-indigo-500/10 text-indigo-400',
            blue: 'bg-blue-500/10 text-blue-500',
        }

        const groupsById = Object.fromEntries(baseVitalGroups.map((g) => [g.id, g]))
        const evalCtx = {
            age: vitalsProfile.parsedAge,
            infantAgeDetail: vitalsProfile.profile.infantAgeDetail,
            sex: vitalsProfile.profile.sex,
            heightInches: vitalsProfile.heightInches,
            calorieActivity: vitalsProfile.profile.calorieActivity,
            glucoseOverrides: glucoseCtxOverrides,
        }

        const arrangeItemsMap: Record<string, ArrangeVitalItem> = {}
        const orderedExportBlocks: VitalExportBlockInput[] = []
        for (const id of vitalsLayout.orderedAllIds) {
            const g = groupsById[id]
            if (!g) continue
            const entries = activeVitalRecords.filter((v) => v.title === g.title)
            arrangeItemsMap[id] = {
                id: g.id,
                title: g.title,
                entryCount: entries.length,
                icon: g.icon,
            }
            orderedExportBlocks.push({
                id: g.id,
                title: g.title,
                colorHex: colorMap[g.color] || '#3b82f6',
                multi: Boolean((g as any).multi),
                allEntries: entries,
                evalResult: g.id === 'bp' ? null : evaluateVital(g.id, entries, evalCtx),
                parsedAge: vitalsProfile.parsedAge,
            })
        }

        const visibleVitalGroups = vitalsLayout.visibleOrderedIds
            .map((id) => groupsById[id])
            .filter(Boolean)

        const areAllVisibleExpanded =
            visibleVitalGroups.length > 0 &&
            visibleVitalGroups.every((g) => Boolean(vitalsLayout.state.expandedIds[g.id]))

        const filteredHistoricalLog = vitalRecords.filter(vital => {
            const isArchived = Boolean(vital.item_metadata?.is_archived)
            if (historicalLogStatusFilter === 'active' && isArchived) return false
            if (historicalLogStatusFilter === 'archived' && !isArchived) return false
            
            if (historicalLogDateFilter !== 'all' && vital.item_metadata?.date) {
                const date = new Date(vital.item_metadata.date)
                const now = new Date()
                if (historicalLogDateFilter === '7d' && date < subDays(now, 7)) return false
                if (historicalLogDateFilter === '30d' && date < subDays(now, 30)) return false
                if (historicalLogDateFilter === '1y' && date.getFullYear() !== now.getFullYear()) return false
            }
            return true
        }).sort((a, b) => new Date(b.item_metadata.date).getTime() - new Date(a.item_metadata.date).getTime())

        return (
            <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-2.5">
                    <h2 className="text-xl sm:text-2xl font-bold">Vital Sign Trends</h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <ShowArchivedToggle
                            showArchived={showArchivedVitals}
                            archivedCount={countArchivedRecords(vitalRecords)}
                            onToggle={() => setShowArchivedVitals((v) => !v)}
                        />
                        <HealthTooltip content={areAllVisibleExpanded ? "Collapse all vital cards" : "Expand all vital cards"}>
                            <button
                                type="button"
                                onClick={() => vitalsLayout.setAllVisibleExpanded(!areAllVisibleExpanded)}
                                aria-label={areAllVisibleExpanded ? "Collapse all vitals" : "Expand all vitals"}
                                className="h-9 w-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                                {areAllVisibleExpanded ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
                            </button>
                        </HealthTooltip>

                        <HealthTooltip content="Arrange order and show or hide vitals">
                            <button
                                type="button"
                                onClick={() => setShowArrangeVitalsModal(true)}
                                className="h-9 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <SlidersHorizontal className="h-3.5 w-3.5 text-blue-400" />
                                <span>Arrange</span>
                            </button>
                        </HealthTooltip>

                        <HealthTooltip content="Save or print Vital Signs Report (PDF)">
                            <button
                                type="button"
                                onClick={() => setShowVitalsPdfModal(true)}
                                className="h-9 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <FileDown className="h-3.5 w-3.5 text-emerald-400" />
                                <span>PDF</span>
                            </button>
                        </HealthTooltip>

                        <HealthTooltip content="Log a new vital sign reading">
                            <button
                                type="button"
                                onClick={() => { setAddModalType('vital'); setShowAddModal(true) }}
                                className="h-9 bg-blue-600 hover:bg-blue-500 text-white px-4 rounded-xl shadow-lg transition-all text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                                <Plus className="h-4 w-4" /> Log Vital
                            </button>
                        </HealthTooltip>
                    </div>
                </div>

                <VitalsProfileControl />

                {visibleVitalGroups.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 bg-black/30 p-8 text-center space-y-2">
                        <p className="text-xs text-gray-400">All vitals are currently hidden in Arrange.</p>
                        <button
                            type="button"
                            onClick={() => setShowArrangeVitalsModal(true)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
                        >
                            Open Arrange
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 animate-in slide-in-from-bottom-4 duration-500">
                        {visibleVitalGroups.map((group) => {
                            const activeFilter = activeVitalRecords.filter(v => v.title === group.title)
                            const latest = activeFilter[activeFilter.length - 1]
                            const color = colorMap[group.color] || '#3b82f6'
                            const refResult: VitalEvalResult | null = group.id === 'bp' ? null : evaluateVital(group.id, activeFilter, evalCtx)
                            const bpVerdict = group.id === 'bp' ? getBpCardVerdict(latest, vitalsProfile.parsedAge) : null
                            const isRefOpen = Boolean(openVitalRefs[group.id])
                            const toggleRef = () => setOpenVitalRefs((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                            const isCardExpanded = Boolean(vitalsLayout.state.expandedIds[group.id])
                            const spanFullRow = isCardExpanded && ((group.id === 'bp' && showBpReference) || isRefOpen)

                            const renderBpChip = () => {
                                if (!bpVerdict) return null
                                const st = bpVerdict.tone === "neutral"
                                    ? { chip: "bg-white/5 text-gray-300 border-white/15", dot: "bg-gray-500" }
                                    : VITAL_TONE_STYLES[bpVerdict.tone]
                                return (
                                    <HealthTooltip content={`${bpVerdict.line} ${VITALS_FOOTER_DISCLAIMER}`}>
                                        <span className={`inline-flex max-w-full items-start gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-tight ${st.chip}`}>
                                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full mt-1 ${st.dot}`} />
                                            <span className="line-clamp-2 whitespace-normal break-words text-left">{bpVerdict.chip}</span>
                                        </span>
                                    </HealthTooltip>
                                )
                            }

                            if (!isCardExpanded) {
                                return (
                                    <div
                                        key={group.id}
                                        onClick={() => vitalsLayout.toggleCardExpanded(group.id)}
                                        className={`px-3 py-2 rounded-2xl border flex flex-col justify-center gap-0.5 transition-all cursor-pointer select-none ${
                                            theme === 'light'
                                                ? 'bg-white border-gray-200 hover:border-gray-300'
                                                : 'bg-black border-white/10 hover:border-white/25'
                                        }`}
                                    >
                                        {/* Row 1: Icon + Full Title on left; Mini 40x16 Sparkline + Chevron on right */}
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div className={`h-6 w-6 rounded-lg ${iconBadgeMap[group.color] || 'bg-blue-500/10 text-blue-500'} flex items-center justify-center shrink-0`}>
                                                    <group.icon className="h-3.5 w-3.5" />
                                                </div>
                                                <span className="text-[11px] font-bold uppercase tracking-wide text-gray-200 whitespace-nowrap leading-none">
                                                    {group.title}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {latest && (
                                                    <VitalsSparkline
                                                        id={group.id}
                                                        points={group.data}
                                                        color={color}
                                                        multi={Boolean((group as any).multi)}
                                                    />
                                                )}
                                                <HealthTooltip content={`Expand ${group.title}`}>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation()
                                                            vitalsLayout.toggleCardExpanded(group.id)
                                                        }}
                                                        aria-expanded={false}
                                                        aria-label={`Expand ${group.title}`}
                                                        className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
                                                    >
                                                        <ChevronDown className="h-3.5 w-3.5" />
                                                    </button>
                                                </HealthTooltip>
                                            </div>
                                        </div>

                                        {/* Row 2: Value + Unit + Date, followed by Verdict/Profile Chip on its own line */}
                                        <div className="pl-8 space-y-0.5 min-w-0">
                                            {latest ? (
                                                <>
                                                    <div className="flex flex-wrap items-baseline gap-x-1 text-xs leading-tight">
                                                        <span className="text-sm font-black font-mono leading-tight">
                                                            {latest.item_metadata.value}
                                                        </span>
                                                        {latest.item_metadata.unit && (
                                                            <span className="text-[10px] text-gray-400 uppercase leading-none">
                                                                {latest.item_metadata.unit}
                                                            </span>
                                                        )}
                                                        {latest.item_metadata.date && (
                                                            <span className="text-[11px] text-gray-500 whitespace-nowrap leading-none">
                                                                · {formatVitalDateNoShift(latest.item_metadata.date)}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div>
                                                        {group.id === 'bp' ? renderBpChip() : refResult ? <VitalVerdictChip result={refResult} /> : null}
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="text-xs text-gray-500 italic leading-tight py-1">No entries</div>
                                            )}
                                        </div>
                                    </div>
                                )
                            }

                            return (
                                <div key={group.id} className={`p-5 rounded-2xl border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-black border-white/10 hover:border-white/20'} ${spanFullRow ? 'md:col-span-2 lg:col-span-3' : ''} transition-all shadow-xl group overflow-hidden relative`}>
                                    <div className={`absolute top-0 right-0 w-32 h-32 bg-${group.color}-500 opacity-[0.03] rounded-full -mr-12 -mt-12 transition-transform group-hover:scale-110 duration-500 pointer-events-none`}></div>

                                    <div
                                        onClick={() => vitalsLayout.toggleCardExpanded(group.id)}
                                        className="flex justify-between items-start mb-4 relative z-10 cursor-pointer"
                                    >
                                        <div className={`p-3 rounded-2xl ${iconBadgeMap[group.color] || 'bg-blue-500/10 text-blue-500'}`}>
                                            <group.icon className="h-6 w-6" />
                                        </div>
                                        <div className="text-right flex flex-col items-end">
                                            <div className="flex items-center gap-1.5 mb-1">
                                                <div className="text-xs font-black uppercase text-gray-400">{group.title}</div>
                                                {group.id === 'bp' && (
                                                    <HealthTooltip content={showBpReference ? "Hide Blood Pressure Reference" : "Blood Pressure Reference chart"}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation()
                                                                setShowBpReference((prev) => !prev)
                                                            }}
                                                            aria-expanded={showBpReference}
                                                            aria-label="Toggle Blood Pressure Reference chart"
                                                            className={`p-1.5 rounded transition-all cursor-pointer ${
                                                                showBpReference
                                                                    ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                                                                    : "bg-white/5 hover:bg-white/10 text-gray-400 hover:text-rose-300"
                                                            }`}
                                                        >
                                                            <BarChart3 className="h-3 w-3" />
                                                        </button>
                                                    </HealthTooltip>
                                                )}
                                                {refResult && (
                                                    <HealthTooltip content={isRefOpen ? `Hide ${group.title} Reference` : `${group.title} Reference chart`}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation()
                                                                toggleRef()
                                                            }}
                                                            aria-expanded={isRefOpen}
                                                            aria-label={`Toggle ${group.title} Reference chart`}
                                                            className={`p-1.5 rounded transition-all cursor-pointer ${
                                                                isRefOpen
                                                                    ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                                                                    : "bg-white/5 hover:bg-white/10 text-gray-400 hover:text-rose-300"
                                                            }`}
                                                        >
                                                            <BarChart3 className="h-3 w-3" />
                                                        </button>
                                                    </HealthTooltip>
                                                )}
                                                {latest ? (
                                                    <HealthTooltip content="Edit latest vital reading">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation()
                                                                setEditingVital(latest)
                                                                setAddModalType('vital')
                                                                setShowAddModal(true)
                                                            }}
                                                            className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-gray-400 hover:text-blue-400 transition-all cursor-pointer"
                                                        >
                                                            <Edit className="h-3 w-3" />
                                                        </button>
                                                    </HealthTooltip>
                                                ) : (
                                                    <HealthTooltip content={`Log ${group.title}`}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation()
                                                                setEditingVital({ title: group.title, _isDummy: true })
                                                                setAddModalType('vital')
                                                                setShowAddModal(true)
                                                            }}
                                                            className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-gray-400 hover:text-blue-400 transition-all cursor-pointer"
                                                        >
                                                            <Plus className="h-3 w-3" />
                                                        </button>
                                                    </HealthTooltip>
                                                )}
                                                <HealthTooltip content={`Collapse ${group.title}`}>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation()
                                                            vitalsLayout.toggleCardExpanded(group.id)
                                                        }}
                                                        aria-expanded={true}
                                                        aria-label={`Collapse ${group.title}`}
                                                        className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-all cursor-pointer"
                                                    >
                                                        <ChevronUp className="h-3.5 w-3.5" />
                                                    </button>
                                                </HealthTooltip>
                                            </div>
                                            <div className="text-2xl font-black font-mono">
                                                {latest ? latest.item_metadata.value : '--'}
                                                <span className="text-xs text-gray-500 ml-1 font-normal uppercase">{latest?.item_metadata.unit || ""}</span>
                                            </div>
                                            {latest && (
                                                <div className="mt-1 max-w-[200px] flex justify-end">
                                                    {group.id === 'bp' ? renderBpChip() : refResult ? <VitalVerdictChip result={refResult} /> : null}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Graph Section */}
                                    <div className="h-32 w-full mb-5 mt-2">
                                        {group.data.length > 1 ? (
                                            <ResponsiveContainer width="100%" height="100%">
                                                {(group as any).multi ? (
                                                    <LineChart data={group.data}>
                                                        <Line type="monotone" dataKey="systolic" stroke="#ef4444" strokeWidth={3} dot={false} />
                                                        <Line type="monotone" dataKey="diastolic" stroke="#3b82f6" strokeWidth={3} dot={false} />
                                                    </LineChart>
                                                ) : (
                                                    <AreaChart data={group.data}>
                                                        <defs>
                                                            <linearGradient id={`color-${group.id}`} x1="0" y1="0" x2="0" y2="1">
                                                                <stop offset="5%" stopColor={color} stopOpacity={0.2} />
                                                                <stop offset="95%" stopColor={color} stopOpacity={0} />
                                                            </linearGradient>
                                                        </defs>
                                                        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={3} fillOpacity={1} fill={`url(#color-${group.id})`} />
                                                    </AreaChart>
                                                )}
                                            </ResponsiveContainer>
                                        ) : (
                                            <div className="h-full flex items-center justify-center text-xs text-gray-600 italic">Logging required for trend...</div>
                                        )}
                                    </div>

                                    {/* Notes Section in Card */}
                                    <div className="pt-4 border-t border-white/5 space-y-2">
                                        <h4 className="text-[10px] font-black uppercase text-gray-400">Notes & Observations</h4>
                                        <p className="text-xs text-gray-300 line-clamp-2 italic">
                                            {latest?.item_metadata?.notes || "No additional data recorded for latest entry."}
                                        </p>
                                        {latest?.item_metadata?.date && (
                                            <div className="text-[10px] text-blue-400 font-bold uppercase mt-2">
                                                Recorded {formatVitalDateNoShift(latest.item_metadata.date, { includeYear: true })}
                                            </div>
                                        )}
                                    </div>

                                    {group.id === 'bp' && (
                                        <BloodPressureReference
                                            isOpen={showBpReference}
                                            onToggle={() => setShowBpReference((prev) => !prev)}
                                            latestBpRecord={latest}
                                            theme={theme}
                                            onOpenHelp={onOpenHelp ? () => onOpenHelp("type-health-records") : undefined}
                                        />
                                    )}
                                    {refResult && (
                                        <VitalReferencePanel
                                            title={group.title}
                                            isOpen={isRefOpen}
                                            onToggle={toggleRef}
                                            result={refResult}
                                            theme={theme}
                                            onOpenHelp={onOpenHelp ? () => onOpenHelp("type-health-records") : undefined}
                                            onGlucoseContextChange={setGlucoseCtxOverride}
                                        />
                                    )}
                                </div>
                            )
                        })}
                    </div>
                )}

                <VitalsArrangeModal
                    isOpen={showArrangeVitalsModal}
                    onClose={() => setShowArrangeVitalsModal(false)}
                    orderedAllIds={vitalsLayout.orderedAllIds}
                    customOrder={vitalsLayout.state.customOrder}
                    hiddenSet={vitalsLayout.hiddenSet}
                    entriesFirst={vitalsLayout.state.entriesFirst}
                    itemsMap={arrangeItemsMap}
                    onMove={vitalsLayout.moveInCustomOrder}
                    onSetCustomOrder={vitalsLayout.setCustomOrder}
                    onToggleHidden={vitalsLayout.toggleVitalHidden}
                    onSetEntriesFirst={vitalsLayout.setEntriesFirst}
                    onReset={vitalsLayout.resetToDefault}
                />

                <VitalsPdfModal
                    isOpen={showVitalsPdfModal}
                    onClose={() => setShowVitalsPdfModal(false)}
                    orderedBlocks={orderedExportBlocks}
                />

                <div className="mt-12 space-y-4 animate-in fade-in slide-in-from-bottom-8 duration-700 delay-300">
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="text-xl font-bold flex items-center gap-2">
                            <CalendarIcon className="h-5 w-5 text-gray-500" /> Historical Log
                        </h3>
                        <div className="flex gap-2 text-sm">
                            <select 
                                value={historicalLogDateFilter} 
                                onChange={e => setHistoricalLogDateFilter(e.target.value as any)} 
                                className={`px-2 py-1 rounded-lg outline-none cursor-pointer text-xs font-bold ${theme === 'light' ? 'bg-gray-100 text-gray-800' : 'bg-white/5 text-gray-300'}`}
                            >
                                <option value="all" className={theme === 'light' ? 'bg-white' : 'bg-[#1a1a1a]'}>All Time</option>
                                <option value="7d" className={theme === 'light' ? 'bg-white' : 'bg-[#1a1a1a]'}>Last 7 Days</option>
                                <option value="30d" className={theme === 'light' ? 'bg-white' : 'bg-[#1a1a1a]'}>Last 30 Days</option>
                                <option value="1y" className={theme === 'light' ? 'bg-white' : 'bg-[#1a1a1a]'}>This Year</option>
                            </select>
                            <select 
                                value={historicalLogStatusFilter} 
                                onChange={e => setHistoricalLogStatusFilter(e.target.value as any)} 
                                className={`px-2 py-1 rounded-lg outline-none cursor-pointer text-xs font-bold ${theme === 'light' ? 'bg-gray-100 text-gray-800' : 'bg-white/5 text-gray-300'}`}
                            >
                                <option value="active" className={theme === 'light' ? 'bg-white' : 'bg-[#1a1a1a]'}>Active Logs</option>
                                <option value="archived" className={theme === 'light' ? 'bg-white' : 'bg-[#1a1a1a]'}>Archived</option>
                            </select>
                        </div>
                    </div>
                    <div className={`p-1 rounded-2xl border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-[#1a1a1a] border-white/10'}`}>
                        {filteredHistoricalLog.length === 0 ? (
                            <div className="p-8 text-center text-gray-500 italic text-sm">No historical vitals found.</div>
                        ) : (
                            <div className="divide-y divide-white/5">
                                {filteredHistoricalLog.map(vital => (
                                    <div key={vital.id} className="p-4 hover:bg-black/5 dark:hover:bg-white/5 transition-all flex justify-between items-center group">
                                        <div className="flex items-center gap-4">
                                            <div className="p-2 rounded-xl bg-gray-500/10 text-gray-400">
                                                <Activity className="h-4 w-4" />
                                            </div>
                                            <div>
                                                <div
                                                    onClick={() => {
                                                        setEditingVital(vital)
                                                        setAddModalType('vital')
                                                        setShowAddModal(true)
                                                    }}
                                                    className="font-bold text-sm cursor-pointer hover:text-blue-400 transition-colors"
                                                    title="Tap to edit vital"
                                                >
                                                    {vital.title}
                                                </div>
                                                <div className="text-xs text-gray-400 flex items-center gap-2">
                                                    <span>{safeFormat(vital.item_metadata.date, 'PP')}</span>
                                                    {vital.item_metadata.context && <span className="opacity-50 border-l border-gray-500/50 pl-2">{vital.item_metadata.context}</span>}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4">
                                            <div className="text-right">
                                                <div className="font-mono font-black text-blue-400">{vital.item_metadata.value} <span className="text-[10px] text-gray-500 font-normal uppercase">{vital.item_metadata.unit}</span></div>
                                            </div>
                                            <div className="flex gap-2 p-1 bg-black/20 rounded-lg">
                                                <button
                                                    onClick={() => {
                                                        setEditingVital(vital)
                                                        setAddModalType('vital')
                                                        setShowAddModal(true)
                                                    }}
                                                    className="p-1.5 hover:bg-white/10 hover:text-blue-400 rounded-md transition-all text-gray-500"
                                                >
                                                    <Edit className="h-3 w-3" />
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        const confirmMsg = vital.item_metadata?.is_archived ? "Restore this entry to active trends?" : "Archive this entry from trends?"
                                                        if (confirm(confirmMsg)) {
                                                            updateItem(vital.id, {
                                                                item_metadata: { ...vital.item_metadata, is_archived: !vital.item_metadata?.is_archived }
                                                            })
                                                        }
                                                    }}
                                                    className="p-1.5 hover:bg-white/10 hover:text-yellow-400 rounded-md transition-all text-gray-500"
                                                    title={vital.item_metadata?.is_archived ? "Restore" : "Archive"}
                                                >
                                                    <Archive className="h-3 w-3" />
                                                </button>
                                                <ArchiveActionButton
                                                    item={vital}
                                                    kind="general"
                                                    updateItem={updateItem}
                                                    compact
                                                />
                                                <button
                                                    onClick={() => { if (confirm("Delete this vital entry?")) deleteItem(vital.id) }}
                                                    className="p-1.5 hover:bg-white/10 hover:text-red-400 rounded-md transition-all text-gray-500"
                                                    title="Delete"
                                                >
                                                    <Trash2 className="h-3 w-3" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        )
    }

    const renderMeds = () => {
        return (
            <div className="space-y-4 animate-in slide-in-from-right-4 duration-300">
                {medRecords.length === 0 ? (
                    <div className="text-center text-gray-500 py-8">No medications found.</div>
                ) : (
                    medRecords.map(med => (
                        <div key={med.id} className={`p-4 rounded-xl border flex justify-between items-center ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-[#1e1e1e] border-white/10'}`}>
                            <div className="flex items-center gap-4">
                                <div className={`p-3 rounded-xl ${theme === 'light' ? 'bg-gray-100' : 'bg-white/5'}`}>
                                    <Activity className="h-5 w-5 text-blue-500" />
                                </div>
                                <div>
                                    <h3 className="font-bold">{med.title}</h3>
                                    {med.item_metadata?.dosage && <div className="text-sm text-gray-400">Dosage: {med.item_metadata.dosage}</div>}
                                    {med.item_metadata?.frequency && <div className="text-sm text-gray-400">Frequency: {med.item_metadata.frequency}</div>}
                                </div>
                            </div>
                            <div className="text-right">
                                {med.item_metadata?.refillDate && (
                                    <div className="text-xs text-gray-500 mb-1">Refill: {safeFormat(med.item_metadata.refillDate, 'PP')}</div>
                                )}
                                <button onClick={() => { if (confirm("Delete medication?")) deleteItem(med.id) }} className="text-xs text-red-500 hover:text-red-400">Delete</button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        )
    }

    // Calendar logic same as before but wrapped
    const renderCalendarView = () => {
        // ... reuse existing calendar logic simplified for brevity in this replace ...
        // For now, let's keep it simple or copy the logic if essential.
        const monthStart = startOfMonth(currentMonth)
        const monthEnd = endOfMonth(monthStart)
        const startDate = startOfWeek(monthStart)
        const endDate = endOfWeek(monthEnd)
        const calendarDays = eachDayOfInterval({ start: startDate, end: endDate })

        return (
            <div className={`rounded-xl p-6 border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-[#1e1e1e] border-white/10'}`}>
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold">{safeFormat(currentMonth, 'MMMM yyyy')}</h2>
                    <div className="flex gap-2">
                        <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-2 hover:bg-white/10 rounded-lg">&lt;</button>
                        <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-2 hover:bg-white/10 rounded-lg">&gt;</button>
                    </div>
                </div>
                <div className="grid grid-cols-7 gap-1">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="text-center text-xs font-bold text-gray-500 mb-2 uppercase">{d}</div>)}
                    {calendarDays.map((day, i) => {
                        const dayEvents = [...healthRecords, ...vitalRecords].filter(r => {
                            const d = new Date(r.item_metadata.date)
                            return !isNaN(d.getTime()) && isSameDay(d, day)
                        })
                        const isCurrent = isSameMonth(day, monthStart)
                        return (
                            <div key={i} className={`min-h-[100px] border p-2 rounded-lg ${!isCurrent ? 'opacity-30' : ''} ${theme === 'light' ? 'border-gray-200' : 'border-white/10 bg-black/20'}`}>
                                <div className="text-right text-xs mb-2 opacity-50">{safeFormat(day, 'd')}</div>
                                <div className="space-y-1">
                                    {dayEvents.slice(0, 3).map(ev => {
                                        const cancelled = isAppointmentCancelled(ev)
                                        return (
                                            <div key={ev.id} className={`text-[10px] p-1 rounded truncate ${cancelled ? 'bg-rose-500/15 text-rose-300 line-through' : 'bg-blue-500/20 text-blue-500'}`}>
                                                {cancelled ? 'Cancelled: ' : ''}{ev.title}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        )
                    })}
                </div>
            </div>
        )
    }

    const renderAppointments = () => {
        const now = new Date()
        const weekEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 23, 59, 59, 999)
        const thisWeekCount = upcomingAppts.filter(apt => {
            const d = apt.item_metadata?.date ? new Date(apt.item_metadata.date) : null
            return d && !isNaN(d.getTime()) && d <= weekEnd
        }).length

        const allApptsCombined = [...upcomingAppts, ...pastAppts]
        const distinctApptYears = Array.from(
            new Set(
                allApptsCombined
                    .map((a) => String(a.item_metadata?.date || "").slice(0, 4))
                    .filter((y) => /^\d{4}$/.test(y))
            )
        ).sort((a, b) => b.localeCompare(a))

        const q = apptSearch.trim().toLowerCase()
        const matchesSearch = (apt: any) => {
            const docInfo = resolveDoctorInfo(apt.item_metadata?.doctor_id, { name: apt.item_metadata?.doctor }, savedDoctors)
            const facInfo = resolveFacilityInfo(apt.item_metadata?.facility_id, { name: apt.item_metadata?.facility_name }, savedFacilities)
            const st = getAppointmentStatus(apt)
            if (apptYearFilter !== "all" && !String(apt.item_metadata?.date || "").startsWith(apptYearFilter)) return false
            if (apptDoctorFilter !== "all" && (docInfo.id || docInfo.name) !== apptDoctorFilter) return false
            if (apptFacilityFilter !== "all" && (facInfo.id || facInfo.name) !== apptFacilityFilter) return false
            if (apptStatusFilter !== "all" && st !== apptStatusFilter) return false
            if (apptIssueFilter !== "all") {
                const isLinked = healthIssueLinks.some(
                    (l) => l.item_type === "appointment" && l.item_id === apt.id && l.issue_id === apptIssueFilter
                )
                if (!isLinked) return false
            }
            if (!q) return true
            return (
                (apt.title || "").toLowerCase().includes(q) ||
                (docInfo.name || "").toLowerCase().includes(q) ||
                (facInfo.name || "").toLowerCase().includes(q) ||
                (apt.item_metadata?.specialty || "").toLowerCase().includes(q) ||
                (apt.item_metadata?.location || "").toLowerCase().includes(q) ||
                (apt.item_metadata?.notes || "").toLowerCase().includes(q) ||
                st.toLowerCase().includes(q)
            )
        }

        const sortAppts = (list: any[]) => {
            return [...list].sort((a, b) => {
                if (apptSort === "doctor") {
                    const da = resolveDoctorInfo(a.item_metadata?.doctor_id, { name: a.item_metadata?.doctor }, savedDoctors).name || ""
                    const db = resolveDoctorInfo(b.item_metadata?.doctor_id, { name: b.item_metadata?.doctor }, savedDoctors).name || ""
                    return da.localeCompare(db)
                }
                if (apptSort === "status") {
                    return getAppointmentStatus(a).localeCompare(getAppointmentStatus(b))
                }
                const ta = new Date(a.item_metadata?.date || 0).getTime()
                const tb = new Date(b.item_metadata?.date || 0).getTime()
                return apptSort === "latest" ? tb - ta : ta - tb
            })
        }

        const openLogPastVisitModal = () => {
            setEditingVital(null)
            setAddModalType("appointment")
            setApptPastMode(true)
            setAddToGoogleCalendar(false)
            setApptFormData({
                title: "",
                date: format(subDays(new Date(), 1), "yyyy-MM-dd'T'09:00"),
                doctor: "",
                location: "",
                specialty: "",
                notes: "",
                doctor_id: null,
                facility_id: null,
                facility_name: "",
                status: "Completed",
                date_approx: false,
            })
            setApptIssueIds([])
            setShowAddModal(true)
        }

        const filteredUpcoming = sortAppts(upcomingAppts.filter(matchesSearch))
        const archivedApptsList = sortAppts(allAppointments.filter((a) => isRecordArchived(a) && matchesSearch(a)))
        const filteredPast = sortAppts(pastAppts.filter(matchesSearch))

        const renderApptCard = (apt: any) => {
            const docInfo = resolveDoctorInfo(apt.item_metadata?.doctor_id, { name: apt.item_metadata?.doctor }, savedDoctors)
            const facInfo = resolveFacilityInfo(apt.item_metadata?.facility_id, { name: apt.item_metadata?.facility_name }, savedFacilities)
            const badge = getAppointmentRelativeBadge(apt.item_metadata?.date)
            const isPast = isAppointmentDateInPast(apt.item_metadata?.date) || badge?.tone === "past"
            const statusLabel = getAppointmentStatus(apt)
            const hasLinkedSummary = linkedSummaryVisitIds.has(apt.id)
            const isExpanded = Boolean(expandedApptIds[apt.id])
            const statusCls =
                statusLabel === "Completed"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : statusLabel === "Cancelled" || statusLabel === "No-show"
                    ? "bg-red-500/15 text-red-300 border-red-500/30"
                    : statusLabel === "Rescheduled"
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    : "bg-blue-500/15 text-blue-300 border-blue-500/30"
            const badgeCls =
                badge?.tone === "today"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                    : badge?.tone === "tomorrow"
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                    : badge?.tone === "past"
                    ? "bg-white/5 text-gray-400 border-white/10"
                    : "bg-blue-500/15 text-blue-300 border-blue-500/30"

            const specialty = apt.item_metadata?.specialty || docInfo.specialty || ""
            const providerParts = [docInfo.name || "No provider specified", facInfo.name, specialty].filter(Boolean)
            const linkedIssueId = healthIssueLinks.find((l) => l.item_type === "appointment" && l.item_id === apt.id)?.issue_id

            return (
                <div
                    key={apt.id}
                    className={`p-3 rounded-xl border transition-colors space-y-1.5 flex flex-col justify-between ${
                        isPast
                            ? 'bg-white/[0.02] border-white/10 opacity-85 hover:opacity-100'
                            : theme === 'light'
                                ? 'bg-white border-gray-200'
                                : 'bg-blue-950/15 border-blue-500/20 hover:border-blue-500/35'
                    }`}
                >
                    <div className="space-y-1.5">
                        {/* Line 1: Icon + Reason/Title + Status & Relative Badge */}
                        <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                                <CalendarIcon className={`h-4 w-4 shrink-0 ${isPast ? "text-gray-400" : "text-blue-400"}`} />
                                <h3 className="text-sm font-bold text-white leading-tight truncate" title={apt.title}>
                                    {apt.title}
                                </h3>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${statusCls}`}>
                                    {statusLabel}
                                </span>
                                {badge && !isPast && (
                                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${badgeCls}`}>
                                        {badge.label}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Line 2: Date & Time (supports approximate dates like ~Mar 2025) */}
                        <div className={`flex items-center gap-1.5 text-xs font-medium ${isPast ? "text-gray-400" : "text-blue-300"}`}>
                            <Clock className={`h-3.5 w-3.5 shrink-0 ${isPast ? "text-gray-500" : "text-blue-400"}`} />
                            <span>
                                {formatAppointmentDateFriendly(apt.item_metadata?.date, Boolean(apt.item_metadata?.date_approx))}
                            </span>
                        </div>

                        {/* Line 3: Doctor, Facility, Specialty */}
                        <div className="flex items-center gap-1.5 text-xs text-gray-300 min-w-0">
                            <User className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                            <span className="truncate" title={providerParts.join(" • ")}>
                                {providerParts.join(" • ")}
                            </span>
                        </div>

                        <HealthIssueChips userId={user?.id} itemType="appointment" itemId={apt.id} />

                        {isPast && !hasLinkedSummary && (
                            <div className="pt-0.5">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const qs = new URLSearchParams({
                                            section: "summary",
                                            prefillVisitId: apt.id,
                                            prefillDoctor: docInfo.name || "",
                                            prefillFacility: facInfo.name || "",
                                            prefillDate: String(apt.item_metadata?.date || "").slice(0, 10),
                                        })
                                        if (linkedIssueId) qs.set("issue", linkedIssueId)
                                        router.push(`/doctor-visit-hub?${qs.toString()}`)
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-[10px] font-bold cursor-pointer"
                                >
                                    <FileCheck2 className="h-3 w-3" /> Add summary
                                </button>
                            </div>
                        )}

                        {/* Line 4: Location (muted) */}
                        {apt.item_metadata?.location && (
                            <div className="flex items-center gap-1.5 text-xs text-gray-400 min-w-0">
                                <MapPin className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                                <span className="truncate" title={apt.item_metadata.location}>
                                    {apt.item_metadata.location}
                                </span>
                            </div>
                        )}

                        {/* Line 5: Compact existing email reminder labels (if present) */}
                        {Array.isArray(apt.item_metadata?.reminderEmails) && apt.item_metadata.reminderEmails.length > 0 && (
                            <div className="space-y-0.5 pt-0.5">
                                {[...apt.item_metadata.reminderEmails]
                                    .sort((a: any, b: any) => new Date(a.sendAt).getTime() - new Date(b.sendAt).getTime())
                                    .map((rem: any, idx: number) => {
                                        const sendTs = new Date(rem.sendAt).getTime()
                                        const isPast = !isNaN(sendTs) && sendTs <= Date.now()
                                        const statusLabel =
                                            rem.status === "waiting"
                                                ? "Waiting"
                                                : rem.status === "skipped"
                                                ? "Skipped"
                                                : rem.status === "failed"
                                                ? "Failed"
                                                : isPast
                                                ? "Past"
                                                : "Scheduled"
                                        const remBadgeCls =
                                            rem.status === "waiting"
                                                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                                : rem.status === "failed"
                                                ? "bg-red-500/15 text-red-400 border-red-500/30"
                                                : rem.status === "skipped" || isPast
                                                ? "bg-white/5 text-gray-400 border-white/10"
                                                : "bg-blue-500/15 text-blue-300 border-blue-500/30"
                                        return (
                                            <div key={`${rem.sendAt}-${idx}`} className="flex items-center gap-1.5 text-[11px] text-gray-400 min-w-0">
                                                <Mail className="h-3 w-3 text-blue-400 shrink-0" />
                                                <span className="truncate">{safeFormat(rem.sendAt, 'MMM d, h:mm a')}</span>
                                                <span className={`px-1.5 py-0 rounded text-[10px] font-medium border shrink-0 ${remBadgeCls}`}>
                                                    {statusLabel}
                                                </span>
                                            </div>
                                        )
                                    })}
                            </div>
                        )}

                        {/* Line 6: Notes truncated to 1 line with expand toggle */}
                        {apt.item_metadata?.notes && (
                            <div className="flex items-start justify-between gap-1.5 pt-0.5">
                                <p className={`text-xs text-gray-400 italic flex-1 ${isExpanded ? "whitespace-pre-wrap break-words" : "truncate"}`}>
                                    {apt.item_metadata.notes}
                                </p>
                                <HealthTooltip content={isExpanded ? "Collapse appointment notes" : "Expand full appointment notes"}>
                                    <button
                                        type="button"
                                        onClick={() => setExpandedApptIds(prev => ({ ...prev, [apt.id]: !prev[apt.id] }))}
                                        className="p-1 rounded-md hover:bg-white/10 text-gray-400 hover:text-white shrink-0 transition-colors cursor-pointer"
                                        aria-label={isExpanded ? "Collapse notes" : "Expand full notes"}
                                    >
                                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <Info className="h-3.5 w-3.5" />}
                                    </button>
                                </HealthTooltip>
                            </div>
                        )}
                    </div>

                    {/* Bottom Row: Open in Visit Mode + Edit, Archive & Delete */}
                    <div className="flex items-center justify-between gap-1 pt-2 mt-1 border-t border-white/10">
                        <HealthTooltip content="Open this appointment directly in Visit Mode">
                            <button
                                type="button"
                                onClick={() => router.push(`/doctor-visit-hub?view=visit_mode&visit=${encodeURIComponent(apt.id)}`)}
                                aria-label="Open in Visit Mode"
                                className="h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                                <Stethoscope className="h-3.5 w-3.5" /> Visit Mode
                            </button>
                        </HealthTooltip>
                        <div className="flex items-center gap-1">
                        <HealthTooltip content="Edit appointment">
                            <button
                                type="button"
                                onClick={() => openEditAppointment(apt)}
                                className="h-8 w-8 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                                aria-label="Edit appointment"
                            >
                                <Edit className="h-4 w-4" />
                            </button>
                        </HealthTooltip>
                        <ArchiveActionButton
                            item={apt}
                            kind="general"
                            updateItem={updateItem}
                            compact
                        />
                        <HealthTooltip content="Delete permanently">
                            <button
                                type="button"
                                onClick={async () => {
                                    const linkedGoogleId = apt.item_metadata?.google_event_id || apt.item_metadata?.googleEventId
                                    if (linkedGoogleId) {
                                        setDeleteApptTarget(apt)
                                        setAlsoDeleteGoogleEvent(false)
                                        return
                                    }
                                    if (confirm("Delete this appointment permanently?")) {
                                        await deleteItem(apt.id)
                                        removeSharedHealthRecord(apt.id)
                                        window.dispatchEvent(new CustomEvent(DASHBOARD_APPOINTMENTS_CHANGED_EVENT))
                                        toast.success("Appointment deleted")
                                    }
                                }}
                                className="h-8 w-8 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 inline-flex items-center justify-center transition-colors cursor-pointer"
                                aria-label="Delete permanently"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        </HealthTooltip>
                        </div>
                    </div>
                </div>
            )
        }

        return (
            <div className="space-y-3 animate-in fade-in duration-300">
                {/* Row 1: Compact Header */}
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
                    <div className="min-w-0">
                        <h1 className="text-xl md:text-2xl font-bold text-blue-300 leading-tight">Appointments</h1>
                        <p className="text-xs text-gray-400">Schedule visits, track providers, and keep your care plan organized</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <HealthTooltip content="Open a quick reference explaining every button, icon, badge, and filter on this page.">
                            <button
                                type="button"
                                data-appt-info-btn="true"
                                onClick={() => setShowApptTooltipGuide((v) => !v)}
                                aria-label="Appointments help and button guide"
                                className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                                    showApptTooltipGuide
                                        ? "bg-blue-600/30 border-blue-400/50 text-blue-200"
                                        : "bg-white/5 hover:bg-white/10 border-white/10 text-gray-300 hover:text-white"
                                }`}
                            >
                                <Info className="h-4 w-4" />
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Expand or collapse all sections on the Appointments page.">
                            <span>
                                <CollapseAllToggle
                                    allExpanded={anyApptSectionOpen}
                                    onToggle={handleToggleAllApptSections}
                                />
                            </span>
                        </HealthTooltip>
                        <ShowArchivedToggle
                            showArchived={showArchivedAppts}
                            archivedCount={countArchivedRecords(allAppointments)}
                            tooltip="Appointments you archived. Restore them here."
                            onToggle={() => setShowArchivedAppts((v) => !v)}
                        />
                        {pastAppts.length > 0 && (
                            <HealthTooltip content="Archives every past appointment at once.">
                                <button
                                    type="button"
                                    data-archive-all-past-btn="true"
                                    onClick={async () => {
                                        const count = pastAppts.length
                                        if (!window.confirm(`Archive ${count} past ${count === 1 ? "appointment" : "appointments"}?`)) return
                                        const runBatch = async () => {
                                            const res = await batchSetArchived(pastAppts, true, updateItem)
                                            if (!res.ok) {
                                                toast.error(res.error || "Failed to archive past appointments", {
                                                    action: { label: "Retry", onClick: () => void runBatch() },
                                                })
                                                return
                                            }
                                            toast.success(`Archived ${res.count} past ${res.count === 1 ? "appointment" : "appointments"}`)
                                        }
                                        await runBatch()
                                    }}
                                    aria-label="Archives every past appointment at once."
                                    className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                                >
                                    <span>Archive all past</span>
                                </button>
                            </HealthTooltip>
                        )}
                        {apptsWithLegacyReminders.length > 0 && (
                            <HealthTooltip content="Cancel any previously scheduled email reminders and clear legacy reminder metadata">
                                <button
                                    type="button"
                                    disabled={cancellingOldReminders}
                                    onClick={handleCancelOldEmailReminders}
                                    className="h-8 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    <Mail className="h-3.5 w-3.5 shrink-0" />
                                    <span>{cancellingOldReminders ? "Cancelling..." : "Cancel old email reminders"}</span>
                                </button>
                            </HealthTooltip>
                        )}
                        <HealthTooltip content="Log a past doctor visit (default Completed, no reminders, optional approximate date)">
                            <button
                                type="button"
                                onClick={openLogPastVisitModal}
                                className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-gray-100 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Clock className="h-4 w-4 shrink-0 text-cyan-400" />
                                <span>Log past visit</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Schedule a new medical appointment">
                            <button
                                type="button"
                                onClick={() => {
                                    setApptPastMode(false)
                                    openNewAppointmentModal()
                                }}
                                className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Plus className="h-4 w-4 shrink-0" />
                                <span>Schedule Appointment</span>
                            </button>
                        </HealthTooltip>
                    </div>
                </div>

                {/* Quick (i) Tooltip & Icon Reference Guide for Appointments */}
                {showApptTooltipGuide && (
                    <div
                        data-appt-help-guide="true"
                        className="p-3.5 rounded-xl bg-[#161a26] border border-blue-400/35 text-xs text-slate-200 space-y-2"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-blue-200">Appointments Buttons &amp; Filters Guide</span>
                            <button
                                type="button"
                                onClick={() => setShowApptTooltipGuide(false)}
                                aria-label="Close appointments guide"
                                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        </div>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-300">
                            <li><strong className="text-white">Trash icon:</strong> Delete permanently.</li>
                            <li><strong className="text-white">Archive icon:</strong> Archive: hides it from the list, keeps the record. Restore from Archived.</li>
                            <li><strong className="text-white">Archive all past:</strong> Archives every past appointment at once.</li>
                            <li><strong className="text-white">Archived (N):</strong> Appointments you archived. Restore them here.</li>
                            <li><strong className="text-white">Log past visit:</strong> Record a past doctor visit (no reminders).</li>
                            <li><strong className="text-white">Schedule Appointment:</strong> Add a new upcoming appointment.</li>
                            <li><strong className="text-white">Collapse all:</strong> Expand or collapse all sections on this page.</li>
                            <li><strong className="text-white">Search &amp; Filters:</strong> Narrow by title, status, year, doctor, facility, or health issue.</li>
                        </ul>
                    </div>
                )}

                {/* Dedicated Archived Appointments List (opens when Archived (N) is toggled on) */}
                {showArchivedAppts && (
                    <div
                        data-archived-appointments-panel="true"
                        className="rounded-xl border border-amber-500/35 bg-amber-950/15 p-3.5 space-y-2.5"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-amber-200">
                                Archived Appointments ({archivedApptsList.length})
                            </span>
                            <button
                                type="button"
                                onClick={() => setShowArchivedAppts(false)}
                                className="text-xs text-amber-300 hover:text-white underline cursor-pointer"
                            >
                                Close archived
                            </button>
                        </div>
                        {archivedApptsList.length === 0 ? (
                            <p className="text-xs text-slate-400 italic">No archived appointments.</p>
                        ) : (
                            <div
                                className="grid gap-3"
                                style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
                            >
                                {archivedApptsList.map(renderApptCard)}
                            </div>
                        )}
                    </div>
                )}

                {/* Post-save banner for past visits: quick "Add visit summary" */}
                {lastSavedPastVisit && (
                    <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-cyan-200">
                            Past visit saved ({lastSavedPastVisit.doctor || "Doctor"} &bull; {formatAppointmentDateFriendly(lastSavedPastVisit.date)}). Want to record a Visit Summary?
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    const qs = new URLSearchParams({
                                        section: "summary",
                                        prefillVisitId: lastSavedPastVisit.id,
                                        prefillDoctor: lastSavedPastVisit.doctor,
                                        prefillFacility: lastSavedPastVisit.facility,
                                        prefillDate: lastSavedPastVisit.date.slice(0, 10),
                                    })
                                    if (lastSavedPastVisit.issueId) qs.set("issue", lastSavedPastVisit.issueId)
                                    setLastSavedPastVisit(null)
                                    router.push(`/doctor-visit-hub?${qs.toString()}`)
                                }}
                                className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer"
                            >
                                Add visit summary
                            </button>
                            <button
                                type="button"
                                onClick={() => setLastSavedPastVisit(null)}
                                className="text-gray-400 hover:text-white cursor-pointer"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                )}

                {/* 1. Collapsible Summary Cards (FIRST) */}
                <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                    <button
                        type="button"
                        onClick={() => updateApptSections((p) => ({ ...p, summary: !p.summary }))}
                        aria-expanded={apptSections.summary}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-300">
                            {apptSections.summary ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                            Summary
                        </span>
                        <span className="text-[11px] text-gray-400">
                            {upcomingAppts.length} upcoming · {thisWeekCount} this week · {pastAppts.length} past
                        </span>
                    </button>
                    {apptSections.summary && (
                        <div className="px-3 pb-3 pt-1 grid grid-cols-3 gap-2.5">
                            <div className="px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/25">
                                <div className="text-lg md:text-xl font-bold text-blue-400 leading-tight">{upcomingAppts.length}</div>
                                <div className="text-[10px] text-gray-400 uppercase tracking-wider">Upcoming</div>
                            </div>
                            <div className="px-3 py-2 rounded-lg bg-purple-500/10 border border-purple-500/25">
                                <div className="text-lg md:text-xl font-bold text-purple-400 leading-tight">{thisWeekCount}</div>
                                <div className="text-[10px] text-gray-400 uppercase tracking-wider">This Week</div>
                            </div>
                            <div className="px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10">
                                <div className="text-lg md:text-xl font-bold text-gray-300 leading-tight">{pastAppts.length}</div>
                                <div className="text-[10px] text-gray-400 uppercase tracking-wider">Past</div>
                            </div>
                        </div>
                    )}
                </div>

                {/* 2. Collapsible Appointments Section (Search + Filters + Appointment Cards) */}
                <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                    <button
                        type="button"
                        onClick={() => updateApptSections((p) => ({ ...p, appointments: !p.appointments }))}
                        aria-expanded={apptSections.appointments}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-300">
                            {apptSections.appointments ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                            My Appointments ({apptFilter === "past" ? filteredPast.length : filteredUpcoming.length})
                        </span>
                        <span className="text-[11px] text-gray-500">
                            {apptFilter === "all" ? "Upcoming + Past" : apptFilter === "upcoming" ? "Upcoming" : "Past"}
                        </span>
                    </button>
                    {apptSections.appointments && (
                        <div className="px-3 pb-3 pt-1 space-y-3 border-t border-white/5">
                            {/* Toolbar Row: Search + All / Upcoming / Past + Sort */}
                            <div className="flex flex-wrap items-center gap-2 pt-2">
                                <div className="relative flex-1 min-w-[180px]">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 h-4 w-4" />
                                    <HealthTooltip content="Search appointments by title, doctor, facility, status, or notes.">
                                        <input
                                            type="text"
                                            placeholder="Search appointments..."
                                            aria-label="Search appointments by title, doctor, facility, status, or notes"
                                            value={apptSearch}
                                            onChange={(e) => setApptSearch(e.target.value)}
                                            className="w-full h-9 pl-9 pr-3 bg-[#1e1e1e] border border-white/10 rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
                                        />
                                    </HealthTooltip>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <div className="h-8 p-0.5 bg-[#1e1e1e] border border-white/10 rounded-lg inline-flex items-center">
                                        {(
                                            [
                                                { id: "all", label: "All", tip: "Show upcoming appointments with collapsible past visits below" },
                                                { id: "upcoming", label: "Upcoming", tip: "Show upcoming appointments" },
                                                { id: "past", label: "Past", tip: "Show past appointments only" },
                                            ] as const
                                        ).map((tab) => (
                                            <HealthTooltip key={tab.id} content={tab.tip}>
                                                <button
                                                    type="button"
                                                    onClick={() => setApptFilter(tab.id)}
                                                    className={`h-full px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                                                        apptFilter === tab.id ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white"
                                                    }`}
                                                >
                                                    {tab.label}
                                                </button>
                                            </HealthTooltip>
                                        ))}
                                    </div>
                                    <HealthTooltip content="Sort appointments by date, doctor, or status">
                                        <select
                                            value={apptSort}
                                            onChange={(e) => setApptSort(e.target.value as "soonest" | "latest" | "doctor" | "status")}
                                            className="h-8 px-2.5 bg-[#1e1e1e] border border-white/10 rounded-lg text-xs text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                                            aria-label="Sort appointments"
                                        >
                                            <option value="latest">Newest first</option>
                                            <option value="soonest">Oldest / Soonest</option>
                                            <option value="doctor">Doctor A–Z</option>
                                            <option value="status">Status</option>
                                        </select>
                                    </HealthTooltip>
                                </div>
                            </div>

                            {/* Secondary Filters Row: Year, Doctor, Facility, Status, Health Issue */}
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <HealthTooltip content="Filter appointments by calendar year.">
                                    <select
                                        aria-label="Filter appointments by year"
                                        value={apptYearFilter}
                                        onChange={(e) => setApptYearFilter(e.target.value)}
                                        className="h-7 px-2 bg-[#1e1e1e] border border-white/10 rounded-lg text-[11px] text-gray-200"
                                    >
                                        <option value="all">Year: All</option>
                                        {distinctApptYears.map((y) => (
                                            <option key={y} value={y}>{y}</option>
                                        ))}
                                    </select>
                                </HealthTooltip>
                                <HealthTooltip content="Filter appointments by doctor or provider.">
                                    <select
                                        aria-label="Filter appointments by doctor"
                                        value={apptDoctorFilter}
                                        onChange={(e) => setApptDoctorFilter(e.target.value)}
                                        className="h-7 px-2 bg-[#1e1e1e] border border-white/10 rounded-lg text-[11px] text-gray-200"
                                    >
                                        <option value="all">Doctor: All</option>
                                        {savedDoctors.map((d) => (
                                            <option key={d.id} value={d.id}>{d.name}</option>
                                        ))}
                                    </select>
                                </HealthTooltip>
                                <HealthTooltip content="Filter appointments by clinic or medical facility.">
                                    <select
                                        aria-label="Filter appointments by facility"
                                        value={apptFacilityFilter}
                                        onChange={(e) => setApptFacilityFilter(e.target.value)}
                                        className="h-7 px-2 bg-[#1e1e1e] border border-white/10 rounded-lg text-[11px] text-gray-200"
                                    >
                                        <option value="all">Facility: All</option>
                                        {savedFacilities.map((f) => (
                                            <option key={f.id} value={f.id}>{f.name}</option>
                                        ))}
                                    </select>
                                </HealthTooltip>
                                <HealthTooltip content="Filter appointments by status (Scheduled, Completed, Cancelled, etc.).">
                                    <select
                                        aria-label="Filter appointments by status"
                                        value={apptStatusFilter}
                                        onChange={(e) => setApptStatusFilter(e.target.value)}
                                        className="h-7 px-2 bg-[#1e1e1e] border border-white/10 rounded-lg text-[11px] text-gray-200"
                                    >
                                        <option value="all">Status: All</option>
                                        {APPOINTMENT_STATUS_OPTIONS.map((s) => (
                                            <option key={s} value={s}>{s}</option>
                                        ))}
                                    </select>
                                </HealthTooltip>
                                {healthIssuesForFilter.length > 0 && (
                                    <HealthTooltip content="Filter appointments linked to a specific health issue.">
                                        <select
                                            aria-label="Filter appointments by health issue"
                                            value={apptIssueFilter}
                                            onChange={(e) => setApptIssueFilter(e.target.value)}
                                            className="h-7 px-2 bg-[#1e1e1e] border border-white/10 rounded-lg text-[11px] text-gray-200"
                                        >
                                            <option value="all">Issue: All</option>
                                            {healthIssuesForFilter.map((iss) => (
                                                <option key={iss.id} value={iss.id}>{iss.title}</option>
                                            ))}
                                        </select>
                                    </HealthTooltip>
                                )}
                            </div>

                            {/* Main Appointments Grid (Upcoming or Past depending on toggle) */}
                            {apptFilter === "past" ? (
                                filteredPast.length === 0 ? (
                                    <div className="text-center py-10 bg-black/20 rounded-xl border border-dashed border-white/10 text-gray-500 text-sm italic">
                                        No past appointments found.
                                    </div>
                                ) : (
                                    <div
                                        className="grid gap-3"
                                        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
                                    >
                                        {filteredPast.map(renderApptCard)}
                                    </div>
                                )
                            ) : (
                                <>
                                    {filteredUpcoming.length === 0 ? (
                                        <div className="text-center py-10 bg-black/20 rounded-xl border border-dashed border-white/10">
                                            <CalendarIcon className="h-10 w-10 text-gray-700 mx-auto mb-2" />
                                            <p className="text-gray-500 text-sm italic">No upcoming appointments scheduled.</p>
                                        </div>
                                    ) : (
                                        <div
                                            className="grid gap-3"
                                            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
                                        >
                                            {filteredUpcoming.map(renderApptCard)}
                                        </div>
                                    )}

                                    {/* Collapsed Past Appointments section below */}
                                    {filteredPast.length > 0 && (
                                        <div className="pt-2">
                                            <button
                                                type="button"
                                                onClick={() => setShowPastAppts(prev => !prev)}
                                                className="flex items-center gap-2 text-xs font-semibold text-gray-400 hover:text-white transition-colors cursor-pointer mb-2"
                                            >
                                                {showPastAppts ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                                                <span>Past appointments ({filteredPast.length})</span>
                                            </button>
                                            {showPastAppts && (
                                                <div
                                                    className="grid gap-3 opacity-80"
                                                    style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
                                                >
                                                    {filteredPast.map(renderApptCard)}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* 3. Google Calendar Block (BELOW Appointments, collapsed by default) */}
                <GoogleCalendarIntegration
                    theme={theme}
                    existingAppointments={upcomingAppts}
                    onScheduleAppointment={openNewAppointmentModal}
                    onAddEventAsAppointment={(ev) => {
                        const summary = String(ev.summary || "").trim()
                        const atParts = summary.split("@").map((s) => s.trim())
                        const rawDocPart = atParts[0] || summary
                        const rawFacPart = atParts.length > 1 ? atParts[1] : ""
                        const matchedDoc = savedDoctors.find((d) => {
                            const clean = d.name.replace(/^dr\.?\s+/i, "").trim().toLowerCase()
                            return clean.length >= 3 && summary.toLowerCase().includes(clean)
                        })
                        const matchedFac = savedFacilities.find((f) => {
                            const target = (rawFacPart || ev.location || summary).toLowerCase()
                            return f.name.trim().length >= 3 && target.includes(f.name.trim().toLowerCase())
                        })
                        const drMatch = rawDocPart.match(/\b(Dr\.?\s+[A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?)/)
                        const startRaw = String(ev.start?.dateTime || ev.start?.date || "")
                        const parsedDate = startRaw ? new Date(startRaw.length === 10 ? `${startRaw}T09:00:00` : startRaw) : new Date()
                        const formattedDate = isNaN(parsedDate.getTime()) ? formatForDateTimeInput(new Date()) : formatForDateTimeInput(parsedDate)

                        setEditingVital(null)
                        setApptFormData({
                            title: summary,
                            notes: ev.description ? `${ev.description}\n(Imported from Google Calendar)` : "Imported from Google Calendar",
                            doctor: matchedDoc?.name || (drMatch ? drMatch[1] : ""),
                            doctor_id: matchedDoc?.id || null,
                            facility_id: matchedFac?.id || null,
                            facility_name: matchedFac?.name || rawFacPart || "",
                            location: ev.location || matchedFac?.address || rawFacPart || "",
                            specialty: matchedDoc?.specialty || "",
                            date: formattedDate,
                            status: "Scheduled",
                            date_approx: false,
                        })
                        setApptPastMode(isAppointmentDateInPast(formattedDate))
                        setAddModalType('appointment')
                        setShowAddModal(true)
                    }}
                    onEventsLoaded={setGoogleCalendarEvents}
                    onConnectionChange={setIsGCalConnected}
                    collapseCommand={apptGcalCollapseCmd}
                />
            </div>
        )
    }

    const renderCheckin = () => {
        return (
            <CheckinTab 
                records={effectiveRecords} 
                addItem={addItem}
                updateItem={updateItem}
                theme={theme} 
                setActiveTab={navigateToTab} 
            />
        )
    }

    return (
        <HealthAppShell
            activeItemId={activeTab}
            onSelectHealthTab={(tab) => navigateToTab(tab as any)}
            onOpenCorrespondence={() => {
                navigateToTab("correspondence")
            }}
            onOpenHelp={onOpenHelp}
        >
        <div className={`h-full flex flex-col ${theme === 'light' ? 'bg-gray-50 text-gray-900' : 'bg-[#121212] text-white'} overflow-hidden`}>
            
            {showMockData && (
                <div className="px-4 md:px-8 pt-8 -mb-4">
                    <MockDataBanner 
                        onClear={handleClearMockData} 
                        theme={theme} 
                        isForced={isForcedMock}
                        pageName="Health Hub"
                    />
                </div>
            )}

            {/* Categorized Health Hub Navigation (Desktop 2-row categories + Mobile compact chip bar & category sheets) */}
            <HealthHubNav
                activeTab={activeTab}
                theme={theme}
                settings={hubSettings}
                onOpenSettings={() => setShowHubSettings(true)}
                onSelectTab={(tab) => navigateToTab(tab as any)}
                onOpenVisitHub={(section) => {
                    if (section) {
                        navigateToTab(section as HealthHubPageId)
                    } else {
                        router.push("/doctor-visit-hub")
                    }
                }}
                onOpenCorrespondence={() => {
                    navigateToTab("correspondence")
                }}
            />
            <HealthHubSettingsModal
                isOpen={showHubSettings}
                onClose={() => setShowHubSettings(false)}
                userId={user?.id}
                currentTabId={activeTab}
                onOpenHelp={onOpenHelp}
            />

            <div id="health-hub-scroll-pane" data-scroll-container="true" className="flex-1 overflow-y-auto custom-scrollbar">
                {activeTab === 'dashboard' && <div className="px-4 md:px-8 pb-8">{renderDashboard()}</div>}
                {activeTab === 'issues' && (
                    <div className="px-4 md:px-8 pb-8">
                        <HealthIssuesPage
                            initialIssueId={searchParams?.get("issue") || null}
                            sharedHealthRecords={effectiveRecords}
                            onOpenHelp={onOpenHelp}
                            onNavigateHealthTab={(tab) => navigateToTab(tab as any)}
                            onAddMedicalHistory={async (prefill) => {
                                const created = await addItem({
                                    type: "health-record",
                                    category: "Health Records",
                                    title: prefill.title,
                                    notes: prefill.notes,
                                    item_metadata: {
                                        recordType: "Condition",
                                        doctor: prefill.doctor,
                                        date: prefill.date,
                                        status: "Active",
                                    },
                                })
                                return created?.id || null
                            }}
                        />
                    </div>
                )}
                {activeTab === 'conditions' && (
                    <div className="px-4 md:px-8 pb-8">
                        <ConditionExplorerPage
                            initialConditionId={searchParams?.get("condition") || null}
                            initialIssueId={searchParams?.get("issue") || null}
                            onOpenHelp={onOpenHelp}
                            onOpenIssue={(issueId) => {
                                router.push(`/?page=type-health-records&tab=issues&issue=${encodeURIComponent(issueId)}`, { scroll: false })
                            }}
                        />
                    </div>
                )}
                {activeTab === 'records' && <div className="px-4 md:px-8 pb-8">{renderRecords()}</div>}
                {activeTab === 'meds' && (
                    <div className="px-3 md:px-6 pb-6">
                        <Medications records={effectiveRecords} addItem={addItem} updateItem={updateItem} deleteItem={deleteItem} theme={theme} />
                        {showPillLibrary && <PillLibraryModal isOpen={showPillLibrary} onClose={() => setShowPillLibrary(false)} theme={theme} addItem={addItem} />}
                    </div>
                )}
                {activeTab === 'pillbox' && (
                    <div className="px-3 md:px-6 pb-8">
                        <PillBoxModal
                            mode="page"
                            isOpen
                            highlightDoorParam={searchParams?.get("door") || null}
                            onClose={() => router.replace("/?page=type-health-records&tab=meds", { scroll: false })}
                            onGoToMeds={() => router.replace("/?page=type-health-records&tab=meds", { scroll: false })}
                            userId={user?.id}
                            isLocked={false}
                            allMedRecords={medRecords}
                            updateItem={updateItem}
                            onOpenAddMed={() => router.push("/?page=type-health-records&tab=meds", { scroll: false })}
                            onOpenEditMed={(med) =>
                                router.push(
                                    `/?page=type-health-records&tab=meds${med?.id ? `&medId=${encodeURIComponent(med.id)}` : ""}`,
                                    { scroll: false }
                                )
                            }
                        />
                    </div>
                )}

                {activeTab === 'vitals' && <div className="px-4 md:px-8 pb-8">{renderVitals()}</div>}
                {activeTab === 'labs' && (
                    <div className="px-4 md:px-8 pb-8">
                        <LabResultsPage
                            theme={theme}
                            onOpenHelp={onOpenHelp}
                            vitalsContext={(() => {
                                const latestBpRec = activeVitalRecords.filter((v) => v.title === "Blood Pressure").slice(-1)[0]
                                const latestWeightRec = activeVitalRecords.filter((v) => v.title === "Weight").slice(-1)[0]
                                let latestBmi: string | null = null
                                if (latestWeightRec && vitalsProfile.heightInches) {
                                    const wVal = parseFloat(String(latestWeightRec.item_metadata?.value || ""))
                                    const unit = String(latestWeightRec.item_metadata?.unit || "lbs").toLowerCase()
                                    if (Number.isFinite(wVal) && wVal > 0) {
                                        const lbs = unit.includes("kg") ? wVal * 2.20462 : wVal
                                        const bmi = (lbs / (vitalsProfile.heightInches * vitalsProfile.heightInches)) * 703
                                        if (Number.isFinite(bmi)) latestBmi = bmi.toFixed(1)
                                    }
                                }
                                return {
                                    latestBp: latestBpRec?.item_metadata?.value ? `${latestBpRec.item_metadata.value} mmHg` : null,
                                    latestBmi,
                                }
                            })()}
                            syncGlucoseToVital={async (entry) => {
                                const targetDate = entry.date.slice(0, 10)
                                const alreadyExists = vitalRecords.some((v) => {
                                    if (v.title !== "Glucose") return false
                                    const vDate = String(v.item_metadata?.date || "").slice(0, 10)
                                    const vVal = String(v.item_metadata?.value || "").trim()
                                    return vDate === targetDate && vVal === entry.value.trim()
                                })
                                if (alreadyExists) return
                                const created = await addItem({
                                    type: "note",
                                    category: "Vitals",
                                    title: "Glucose",
                                    item_metadata: {
                                        is_vital: true,
                                        value: entry.value,
                                        unit: entry.unit || "mg/dL",
                                        date: targetDate,
                                        context: entry.context || "Random",
                                        notes: entry.notes || "source: lab report",
                                        source: "lab report",
                                    },
                                })
                                if (created) upsertSharedHealthRecord(created)
                            }}
                            syncMeasurementsToVitals={async (entries) => {
                                let sent = 0
                                for (const entry of entries) {
                                    const targetDate = (entry.date || new Date().toISOString().slice(0, 10)).slice(0, 10)
                                    const alreadyExists = vitalRecords.some((v) => {
                                        if (v.title !== entry.label) return false
                                        const vDate = String(v.item_metadata?.date || "").slice(0, 10)
                                        const vVal = String(v.item_metadata?.value || "").trim()
                                        return vDate === targetDate && vVal === entry.value.trim()
                                    })
                                    if (alreadyExists) continue
                                    const created = await addItem({
                                        type: "note",
                                        category: "Vitals",
                                        title: entry.label,
                                        item_metadata: {
                                            is_vital: true,
                                            value: entry.value,
                                            unit: entry.unit,
                                            systolic: entry.systolic,
                                            diastolic: entry.diastolic,
                                            date: targetDate,
                                            notes: "source: lab report",
                                            source: "lab report",
                                        },
                                    })
                                    if (created) {
                                        upsertSharedHealthRecord(created)
                                        sent++
                                    }
                                }
                                return sent
                            }}
                            onLabsChanged={() => refreshLabSummary(true)}
                        />
                    </div>
                )}
                {activeTab === 'calendar' && <div className="px-4 md:px-8 pb-8">{renderCalendarView()}</div>}
                {activeTab === 'appointments' && <div className="px-4 md:px-8 pb-8">{renderAppointments()}</div>}
                {activeTab === 'checkin' && <div className="px-4 md:px-8 pb-8">{renderCheckin()}</div>}
                {activeTab === 'correspondence' && (
                    <div className="px-4 md:px-8 pb-8">
                        <CorrespondenceHub
                            records={effectiveRecords}
                            doctors={savedDoctors}
                            facilities={effectiveRecords.filter((r) => r.type === "health-facility" || r.category === "Medical Facilities")}
                            addItem={addItem}
                            updateItem={updateItem}
                            deleteItem={deleteItem}
                            initialDoctorId={searchParams?.get("doctor")}
                            initialView={(searchParams?.get("view") as any) || null}
                            onNavigateTab={(tab) => navigateToTab(tab as any)}
                        />
                    </div>
                )}
                {activeTab === 'doctors' && (
                    <div className="pb-8">
                        <Doctors
                            records={effectiveRecords}
                            addItem={addItem}
                            updateItem={updateItem}
                            deleteItem={deleteItem}
                            theme={theme}
                            onOpenHelp={onOpenHelp}
                        />
                    </div>
                )}
                {activeTab === 'ai' && (
                    <div className="px-4 md:px-8 pb-8">
                        <HealthAI
                            theme={theme}
                            records={records}
                            onOpenHelp={onOpenHelp}
                            onScheduleAppointment={openNewAppointmentModal}
                            labSummaryContext={labOverview}
                        />
                    </div>
                )}
                {activeTab === 'archived' && (
                    <div className="px-4 md:px-8 pb-8">
                        <ArchivedItemsPage
                            records={effectiveRecords}
                            updateItem={updateItem}
                        />
                    </div>
                )}
                {activeTab === 'notes' && (
                    <HealthNotesPage
                        sharedHealthRecords={effectiveRecords}
                        initialOpenNew={overviewNewNoteFlag}
                        initialNoteId={overviewOpenNoteId}
                        onOpenHelp={(id) => onOpenHelp?.(id || "health:notes-letters-referrals-questions-summary")}
                        onOpenInVisitHub={() => router.push(`/doctor-visit-hub?section=notes`)}
                        onNotesChanged={(list) => setOverviewNotes(list)}
                    />
                )}
                {(activeTab === 'letters' || activeTab === 'referrals' || activeTab === 'questions' || activeTab === 'summary' || activeTab === 'snapshot') && (
                    <div className="px-2 md:px-6 pb-8">
                        <DoctorVisitHub
                            standaloneSection={activeTab}
                            onClose={() => navigateToTab('dashboard')}
                            onNavigateTab={(tab) => navigateToTab(tab as any)}
                            onOpenInVisitHub={(sec) => router.push(`/doctor-visit-hub?section=${sec}`)}
                            theme={theme}
                        />
                    </div>
                )}
                {showAddModal && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-xl p-4 animate-in fade-in duration-300">
                        <div className={`w-full max-w-2xl max-h-[92vh] overflow-y-auto custom-scrollbar rounded-[2.5rem] p-6 md:p-10 shadow-3xl relative ${theme === 'light' ? 'bg-white' : 'bg-black border border-white/20'}`}>
                            {/* Designer Background Gradient */}
                            <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-blue-500 via-emerald-500 to-rose-500"></div>

                            <div className="flex justify-between items-center mb-8">
                                <h2 className="text-3xl font-black italic uppercase tracking-tighter">
                                    {addModalType === 'vital' ? (
                                        <span className="flex items-center gap-3"><Activity className="h-8 w-8 text-rose-500" /> Log Vital</span>
                                    ) : addModalType === 'appointment' ? (
                                        <span className="flex items-center gap-3"><Clock className="h-8 w-8 text-blue-500" /> Schedule Visit</span>
                                    ) : (
                                        <span className="flex items-center gap-3"><FileText className="h-8 w-8 text-blue-500" /> Add Medical Record</span>
                                    )}
                                </h2>
                                <button onClick={() => { setShowAddModal(false); setEditingVital(null) }} className="p-2 rounded-full hover:bg-white/10 transition-colors">
                                    <X className="h-8 w-8 text-gray-500" />
                                </button>
                            </div>

                            {addModalType === 'vital' ? (
                                <form key="vital-form" onSubmit={async (e: any) => {
                                    e.preventDefault()
                                    const fd = new FormData(e.target)
                                    const type = fd.get("type") as string
                                    const value = fd.get("value") as string

                                    const units: any = { 
                                        'Blood Pressure': 'mmHg', 
                                        'Weight': 'lbs', 
                                        'Temperature': '°F', 
                                        'Blood Oxygen': '%', 
                                        'Heart Rate': 'bpm', 
                                        'Glucose': 'mg/dL',
                                        'Sleep Duration': 'hrs',
                                        'Sleep Score': '/100',
                                        'Steps': 'steps',
                                        'Activity (Mins)': 'mins',
                                        'Water Intake': 'oz',
                                        'Calorie Intake': 'kcal'
                                    }

                                    const payload = {
                                        type: "note",
                                        category: "Vitals",
                                        title: type,
                                        item_metadata: {
                                            is_vital: true,
                                            value: value,
                                            unit: fd.get("unit") || units[type] || '',
                                            date: fd.get("date"),
                                            notes: fd.get("notes"),
                                            // AI Fields
                                            context: fd.get("context"),
                                            mood: fd.get("mood"),
                                            doctor: vitalLinkForm.doctor || "",
                                            doctor_id: vitalLinkForm.doctor_id || null,
                                            facility_id: vitalLinkForm.facility_id || null,
                                            facility_name: vitalLinkForm.facility_name || "",
                                        }
                                    }

                                    try {
                                        if (editingVital && !editingVital._isDummy) {
                                            const res = await updateItem(editingVital.id, payload)
                                            if (res === false) throw new Error("Failed to update vital")
                                            upsertSharedHealthRecord({ ...editingVital, ...payload })
                                            toast.success("Vital updated")
                                        } else {
                                            const created = await addItem(payload)
                                            if (!created) throw new Error("Failed to save vital")
                                            upsertSharedHealthRecord(created)
                                            toast.success("Vital logged")
                                        }
                                        setShowAddModal(false)
                                        setEditingVital(null)
                                    } catch (err: any) {
                                        toast.error(err?.message || "Failed to save vital")
                                    }
                                }} className="space-y-6">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Vital Metric</label>
                                            <select name="type" defaultValue={editingVital?.title || "Blood Pressure"} className="w-full p-4 rounded-2xl bg-white/5 border border-white/10 outline-none focus:border-rose-500/50 transition-all font-bold text-white" style={{ colorScheme: 'dark' }}>
                                                <option className="bg-[#1a1a1a]">Blood Pressure</option>
                                                <option className="bg-[#1a1a1a]">Weight</option>
                                                <option className="bg-[#1a1a1a]">Heart Rate</option>
                                                <option className="bg-[#1a1a1a]">Blood Oxygen</option>
                                                <option className="bg-[#1a1a1a]">Glucose</option>
                                                <option className="bg-[#1a1a1a]">Temperature</option>
                                                <option className="bg-[#1a1a1a]">Sleep Duration</option>
                                                <option className="bg-[#1a1a1a]">Sleep Score</option>
                                                <option className="bg-[#1a1a1a]">Steps</option>
                                                <option className="bg-[#1a1a1a]">Activity (Mins)</option>
                                                <option className="bg-[#1a1a1a]">Water Intake</option>
                                                <option className="bg-[#1a1a1a]">Calorie Intake</option>
                                            </select>
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Value</label>
                                                <input name="value" required defaultValue={editingVital?.item_metadata?.value || ""} placeholder="120/80" className="w-full p-4 rounded-2xl bg-white/5 border border-white/10 outline-none focus:border-rose-500/50 transition-all font-mono font-bold text-white" />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Unit</label>
                                                <input name="unit" defaultValue={editingVital?.item_metadata?.unit || ""} placeholder="mmHg" className="w-full p-4 rounded-2xl bg-white/5 border border-white/10 outline-none focus:border-rose-500/50 transition-all text-xs font-bold text-white" />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Timestamp</label>
                                            <input type="datetime-local" name="date" required defaultValue={formatForDateTimeInput(editingVital?.item_metadata?.date)} className="w-full p-4 rounded-2xl bg-white/5 border border-white/10 outline-none focus:border-rose-500/50 transition-all font-bold text-white" style={{ colorScheme: 'dark' }} />
                                        </div>
                                        <div className="space-y-2">
                                            <SmartSelect
                                                fieldKey="vitals_context"
                                                name="context"
                                                label="State/Context (AI Informed)"
                                                value={vitalContextVal}
                                                onChange={setVitalContextVal}
                                                previousValues={effectiveRecords
                                                    .filter((r) => r.item_metadata?.is_vital || r.category === "Vitals")
                                                    .map((r) => r.item_metadata?.context)}
                                                placeholder="Select state/context..."
                                                triggerClassName="w-full p-4 rounded-2xl bg-white/5 border border-white/10 outline-none focus:border-rose-500/50 transition-all font-bold text-white flex items-center justify-between gap-2 text-left"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Current Mood/Feeling</label>
                                        <div className="flex gap-3">
                                            {['😊', '🤒', '😴', '😰', '⚡'].map(mood => (
                                                <button
                                                    key={mood}
                                                    type="button"
                                                    onClick={() => setVitalMoodVal(vitalMoodVal === mood ? "" : mood)}
                                                    className={`flex-1 p-3 text-2xl text-center rounded-2xl border transition-all cursor-pointer ${
                                                        vitalMoodVal === mood
                                                            ? "bg-rose-500/20 border-rose-500/50"
                                                            : "bg-white/5 border-white/10 hover:bg-white/10"
                                                    }`}
                                                >
                                                    {mood}
                                                </button>
                                            ))}
                                        </div>
                                        <SmartSelect
                                            fieldKey="vitals_mood"
                                            name="mood"
                                            value={vitalMoodVal}
                                            onChange={setVitalMoodVal}
                                            previousValues={effectiveRecords
                                                .filter((r) => r.item_metadata?.is_vital || r.category === "Vitals")
                                                .map((r) => r.item_metadata?.mood)}
                                            placeholder="Or pick / type mood..."
                                            compact
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <DoctorCombobox
                                            label="Doctor (Optional)"
                                            value={vitalLinkForm.doctor}
                                            doctorId={vitalLinkForm.doctor_id}
                                            doctors={savedDoctors}
                                            placeholder="Select doctor or type name..."
                                            onSelectDoctor={(doc) => {
                                                const singleFac = findSingleLinkedFacility(doc, savedFacilities)
                                                setVitalLinkForm((prev) => ({
                                                    ...prev,
                                                    doctor: doc.name,
                                                    doctor_id: doc.id,
                                                    ...(singleFac && !prev.facility_name?.trim()
                                                        ? { facility_id: singleFac.id, facility_name: singleFac.name }
                                                        : {}),
                                                }))
                                            }}
                                            onClear={() => setVitalLinkForm((prev) => ({ ...prev, doctor: "", doctor_id: null }))}
                                        />
                                        <FacilityCombobox
                                            label="Facility (Optional)"
                                            value={vitalLinkForm.facility_name}
                                            facilityId={vitalLinkForm.facility_id}
                                            facilities={savedFacilities}
                                            placeholder="Select facility or type name..."
                                            onSelectFacility={(fac) => setVitalLinkForm((prev) => ({ ...prev, facility_id: fac.id, facility_name: fac.name }))}
                                            onClear={() => setVitalLinkForm((prev) => ({ ...prev, facility_id: null, facility_name: "" }))}
                                        />
                                    </div>

                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Detailed Observations</label>
                                        <textarea name="notes" defaultValue={editingVital?.item_metadata?.notes || ""} placeholder="How are you feeling? Any specific symptoms? (AI will use this for analysis later)" className="w-full p-5 rounded-3xl bg-white/5 border border-white/10 outline-none focus:border-rose-500/50 transition-all h-32 text-sm italic" />
                                    </div>

                                    <button className="w-full py-5 rounded-[2rem] bg-gradient-to-r from-rose-600 to-red-600 text-white font-black italic uppercase tracking-tighter hover:from-rose-500 hover:to-red-500 transition-all shadow-2xl shadow-rose-500/20 active:scale-95">
                                        {(editingVital && !editingVital._isDummy) ? 'Update Vital' : 'Finalize Entry'}
                                    </button>
                                </form>
                            ) : addModalType === 'appointment' ? (
                                <form key="appointment-form" onSubmit={async (e: any) => {
                                    e.preventDefault()
                                    if (savingAppt) return
                                    if (!apptFormData.title.trim()) {
                                        toast.error("Please provide a reason for the visit")
                                        return
                                    }

                                    setSavingAppt(true)
                                    try {
                                        const apptDateVal = apptFormData.date || formatForDateTimeInput(new Date())
                                        const isPastDate = isAppointmentDateInPast(apptDateVal) || apptPastMode
                                        const apptInput = {
                                            title: apptFormData.title.trim(),
                                            date: apptDateVal,
                                            date_approx: Boolean(apptFormData.date_approx),
                                            status: apptFormData.status || (isPastDate ? "Completed" : "Scheduled"),
                                            reason: apptFormData.title.trim(),
                                            doctor: apptFormData.doctor || "",
                                            doctor_id: apptFormData.doctor_id || null,
                                            facility_id: apptFormData.facility_id || null,
                                            facility_name: apptFormData.facility_name || "",
                                            location: apptFormData.location || "",
                                            specialty: apptFormData.specialty || "",
                                            notes: apptFormData.notes || "",
                                            existingMetadata: editingVital?.item_metadata || {},
                                        }

                                        if (editingVital && !editingVital._isDummy) {
                                            const payload = buildHealthAppointmentPayload(apptInput)
                                            const res = await updateItem(editingVital.id, payload)
                                            if (res === false) throw new Error("Failed to update appointment")
                                            upsertSharedHealthRecord({ ...editingVital, ...payload })

                                            // If linked to a Google Calendar event, sync the updated date/time to Google
                                            const linkedEventId = editingVital.item_metadata?.google_event_id || editingVital.item_metadata?.googleEventId
                                            if (linkedEventId) {
                                                try {
                                                    const session = (await supabase.auth.getSession()).data.session
                                                    if (session?.access_token) {
                                                        await fetch("/api/google-calendar/update-event", {
                                                            method: "PATCH",
                                                            headers: {
                                                                Authorization: `Bearer ${session.access_token}`,
                                                                "Content-Type": "application/json",
                                                            },
                                                            body: JSON.stringify({
                                                                eventId: linkedEventId,
                                                                calendarId: editingVital.item_metadata?.google_calendar_id || "primary",
                                                                start: apptDateVal,
                                                                allDay: !apptDateVal.includes("T"),
                                                            }),
                                                        })
                                                    }
                                                } catch (err) {
                                                    console.warn("Failed to sync edited appointment to Google Calendar:", err)
                                                }
                                            }
                                            toast.success("Appointment updated successfully")
                                            if (user?.id && editingVital?.id) {
                                                await syncItemIssueLinks(user.id, "appointment", editingVital.id, apptIssueIds).catch(() => {})
                                            }
                                        } else {
                                            const created = await createHealthAppointment(apptInput, { addItem })
                                            if (user?.id && created?.id && apptIssueIds.length > 0) {
                                                await syncItemIssueLinks(user.id, "appointment", created.id, apptIssueIds).catch(() => {})
                                            }
                                            toast.success(isPastDate ? "Past visit logged" : "Appointment scheduled successfully")
                                            if (isPastDate && created?.id) {
                                                setLastSavedPastVisit({
                                                    id: created.id,
                                                    doctor: apptFormData.doctor || "",
                                                    facility: apptFormData.facility_name || "",
                                                    date: apptDateVal,
                                                    issueId: apptIssueIds[0],
                                                })
                                            }

                                            // If user opted to add to Google Calendar and connected
                                            if (isGCalConnected && addToGoogleCalendar && apptFormData.date) {
                                                try {
                                                    const session = (await supabase.auth.getSession()).data.session
                                                    if (session?.access_token) {
                                                        const startIso = new Date(apptFormData.date).toISOString()
                                                        const endIso = new Date(new Date(apptFormData.date).getTime() + 60 * 60 * 1000).toISOString()
                                                        const gcalRes = await fetch("/api/google-calendar/create-event", {
                                                            method: "POST",
                                                            headers: {
                                                                Authorization: `Bearer ${session.access_token}`,
                                                                "Content-Type": "application/json",
                                                            },
                                                            body: JSON.stringify({ start: startIso, end: endIso }),
                                                        })
                                                        const gcalData = await gcalRes.json()
                                                        if (gcalData.success) {
                                                            if (gcalData.event?.id && created?.id) {
                                                                const linkedMeta = {
                                                                    ...(created.item_metadata || {}),
                                                                    google_event_id: gcalData.event.id,
                                                                    google_calendar_id: gcalData.calendarId || "primary",
                                                                }
                                                                await updateItem(created.id, { item_metadata: linkedMeta })
                                                                upsertSharedHealthRecord({ ...created, item_metadata: linkedMeta })
                                                            }
                                                            toast.success("Added to Google Calendar as 'Doctor appointment'")
                                                        }
                                                    }
                                                } catch (err) {
                                                    console.warn("Failed to create Google Calendar event:", err)
                                                }
                                            }
                                        }

                                        setShowAddModal(false)
                                        setEditingVital(null)
                                    } catch (err: any) {
                                        console.error("Failed to schedule appointment:", err)
                                        toast.error(err?.message || "Failed to schedule appointment")
                                    } finally {
                                        setSavingAppt(false)
                                    }
                                }} className="space-y-6">
                                    <div className="space-y-2">
                                        <div className="flex justify-between items-center mb-1">
                                            <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Reason for Visit</label>
                                        </div>
                                        <FieldSuggestionInput
                                            name="title"
                                            required
                                            value={apptFormData.title || ''}
                                            onChange={(val) => setApptFormData({ ...apptFormData, title: val })}
                                            suggestions={healthSuggestions.reasons}
                                            placeholder="e.g. Annual Checkup"
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">
                                                    {apptPastMode ? "Visit Date (Past Visit Mode)" : "Date & Time"}
                                                </label>
                                                <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(apptFormData.date_approx)}
                                                        onChange={(e) => setApptFormData({ ...apptFormData, date_approx: e.target.checked })}
                                                        className="rounded accent-cyan-500"
                                                    />
                                                    <span>
                                                        Approximate{apptFormData.date_approx && apptFormData.date ? ` (${formatAppointmentDateFriendly(apptFormData.date, true)})` : ""}
                                                    </span>
                                                </label>
                                            </div>
                                            <input
                                                type="datetime-local"
                                                name="date"
                                                required
                                                value={apptFormData.date || ''}
                                                onChange={(e) => setApptFormData({ ...apptFormData, date: e.target.value })}
                                                className="w-full p-4 rounded-2xl bg-white/5 border border-white/10 outline-none focus:border-blue-500/50 transition-all font-bold"
                                                style={{ colorScheme: 'dark' }}
                                            />
                                        </div>
                                        <DoctorCombobox
                                            label="Doctor / Provider"
                                            value={apptFormData.doctor || ''}
                                            doctorId={apptFormData.doctor_id}
                                            doctors={savedDoctors}
                                            placeholder="Select doctor or type name..."
                                            onSelectDoctor={(doc) => {
                                                const singleFac = findSingleLinkedFacility(doc, savedFacilities)
                                                setApptFormData((prev) => ({
                                                    ...prev,
                                                    doctor: doc.name,
                                                    doctor_id: doc.id,
                                                    ...(singleFac && !prev.facility_name?.trim()
                                                        ? { facility_id: singleFac.id, facility_name: singleFac.name }
                                                        : {}),
                                                    location: prev.location?.trim() ? prev.location : (singleFac?.address || doc.facility || doc.address || ""),
                                                    specialty: prev.specialty?.trim() ? prev.specialty : (doc.specialty || ""),
                                                }))
                                            }}
                                            onClear={() => setApptFormData((prev) => ({ ...prev, doctor: "", doctor_id: null }))}
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        <FacilityCombobox
                                            label="Facility"
                                            value={apptFormData.facility_name || ''}
                                            facilityId={apptFormData.facility_id}
                                            facilities={savedFacilities}
                                            placeholder="Select facility or type name..."
                                            onSelectFacility={(fac) =>
                                                setApptFormData((prev) => ({
                                                    ...prev,
                                                    facility_id: fac.id,
                                                    facility_name: fac.name,
                                                    location: prev.location?.trim() ? prev.location : (fac.address || ""),
                                                }))
                                            }
                                            onClear={() => setApptFormData((prev) => ({ ...prev, facility_id: null, facility_name: "" }))}
                                        />
                                        <FieldSuggestionInput
                                            name="location"
                                            label="Location / Address"
                                            value={apptFormData.location || ''}
                                            onChange={(val) => setApptFormData({ ...apptFormData, location: val })}
                                            suggestions={healthSuggestions.locations}
                                            placeholder="123 Medic Lane"
                                            icon={<MapPin className="h-5 w-5" />}
                                        />
                                        <FieldSuggestionInput
                                            name="specialty"
                                            label="Specialty"
                                            value={apptFormData.specialty || ''}
                                            onChange={(val) => setApptFormData({ ...apptFormData, specialty: val })}
                                            suggestions={healthSuggestions.specialties}
                                            placeholder="Cardiology"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex justify-between items-center mb-1">
                                            <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Notes & Instructions</label>
                                        </div>
                                        <textarea
                                            name="notes"
                                            value={apptFormData.notes || ''}
                                            onChange={(e) => setApptFormData({ ...apptFormData, notes: e.target.value })}
                                            placeholder="Bring ID, insurance card, etc."
                                            className="w-full p-5 rounded-3xl bg-white/5 border border-white/10 outline-none focus:border-blue-500/50 transition-all h-32 text-sm italic custom-scrollbar"
                                        />
                                    </div>

                                    {schedulingConflict && (
                                        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-amber-300">
                                            <div className="flex items-start gap-3">
                                                <AlertTriangle className="h-5 w-5 text-amber-400 flex-shrink-0 mt-0.5" />
                                                <div className="text-xs leading-relaxed">
                                                    <span className="font-bold">⚠️ Scheduling Conflict:</span> You already have an event (<span className="font-semibold text-white">"{schedulingConflict.eventTitle}"</span> at {schedulingConflict.timeStr}) on this date in your <span className="font-semibold">{schedulingConflict.calendarName}</span> calendar.
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setApptFormData((prev: any) => ({
                                                        ...prev,
                                                        google_event_id: schedulingConflict.eventId,
                                                        google_calendar_id: schedulingConflict.calendarId,
                                                    }))
                                                    setAddToGoogleCalendar(false)
                                                }}
                                                className="ml-8 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-xs font-bold cursor-pointer"
                                            >
                                                This is the same visit: link it
                                            </button>
                                        </div>
                                    )}

                                    <SmartSelect
                                        fieldKey="health_appointment_status"
                                        label="Visit Status"
                                        value={apptFormData.status || (apptPastMode ? "Completed" : "Scheduled")}
                                        onChange={(val) => {
                                            setApptFormData({ ...apptFormData, status: val })
                                            if (isAppointmentDoneOrCancelled(val)) setAddToGoogleCalendar(false)
                                        }}
                                        defaults={[...APPOINTMENT_STATUS_OPTIONS]}
                                        compact
                                    />

                                    {isAppointmentDoneOrCancelled(apptFormData.status || "Scheduled") ? (
                                        <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-white/10 text-xs text-slate-300 space-y-1.5">
                                            <div>
                                                Marking this {isAppointmentCancelled(apptFormData.status) ? "cancelled" : "done"} does not cancel it with your doctor or delete the Google Calendar event.
                                            </div>
                                            {apptFormData.google_event_id && (
                                                <a
                                                    href="https://calendar.google.com/calendar/u/0/r"
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1 text-blue-400 hover:underline font-bold"
                                                >
                                                    Open in Google Calendar →
                                                </a>
                                            )}
                                        </div>
                                    ) : (
                                        isGCalConnected && (
                                            <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/10 cursor-pointer hover:bg-white/10 transition-all">
                                                <input
                                                    type="checkbox"
                                                    checked={addToGoogleCalendar}
                                                    onChange={(e) => setAddToGoogleCalendar(e.target.checked)}
                                                    className="rounded border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
                                                />
                                                <div className="flex-1">
                                                    <div className="text-xs font-bold text-white flex items-center gap-2">
                                                        <CalendarIcon className="h-3.5 w-3.5 text-blue-400" />
                                                        {apptPastMode ? "Also add to Google Calendar" : "Add to Google Calendar"}
                                                    </div>
                                                    <p className="text-[10px] text-gray-400 mt-0.5">
                                                        {apptPastMode
                                                            ? "Off by default for past visits — tick only if you want it on Google Calendar"
                                                            : 'Generic title: "Doctor appointment" (no medical details in Google)'}
                                                    </p>
                                                </div>
                                            </label>
                                        )
                                    )}

                                    <HealthIssueMultiSelect
                                        userId={user?.id}
                                        selectedIssueIds={apptIssueIds}
                                        onChange={setApptIssueIds}
                                        compact
                                    />

                                    <button
                                        disabled={savingAppt}
                                        className="w-full py-5 rounded-[2rem] bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black italic uppercase tracking-tighter hover:from-blue-500 hover:to-indigo-500 transition-all shadow-2xl shadow-blue-500/20 active:scale-95 disabled:opacity-60"
                                    >
                                        {savingAppt ? 'Saving...' : editingVital ? 'Update Appointment' : 'Confirm Appointment'}
                                    </button>
                                </form>
                            ) : (
                                <form key="manual-form" onSubmit={async (e: any) => {
                                    e.preventDefault()
                                    if (!manualRecordForm.title.trim()) {
                                        toast.error("Record title is required")
                                        return
                                    }
                                    const payload = {
                                        type: "note",
                                        title: manualRecordForm.title.trim(),
                                        category: "Health Records",
                                        item_metadata: {
                                            ...(editingRecord?.item_metadata || {}),
                                            is_health_record: true,
                                            date: manualRecordForm.date || formatForDateTimeInput(new Date()),
                                            doctor: manualRecordForm.doctor || "",
                                            doctor_id: manualRecordForm.doctor_id || null,
                                            facility_id: manualRecordForm.facility_id || null,
                                            facility_name: manualRecordForm.facility_name || "",
                                            notes: manualRecordForm.notes || "",
                                            type: editingRecord?.item_metadata?.type || "Manual Entry"
                                        }
                                    }
                                    try {
                                        if (editingRecord) {
                                            const res = await updateItem(editingRecord.id, payload)
                                            if (res === false) throw new Error("Failed to update medical record")
                                            upsertSharedHealthRecord({ ...editingRecord, ...payload })
                                            toast.success("Medical record updated")
                                        } else {
                                            const created = await addItem(payload)
                                            if (!created) throw new Error("Failed to save medical record")
                                            upsertSharedHealthRecord(created)
                                            toast.success("Medical record saved")
                                        }
                                        setManualRecordForm({
                                            title: "",
                                            doctor: "",
                                            doctor_id: null,
                                            facility_id: null,
                                            facility_name: "",
                                            date: formatForDateTimeInput(new Date()),
                                            notes: ""
                                        })
                                        setEditingRecord(null)
                                        setShowAddModal(false)
                                    } catch (err: any) {
                                        toast.error(err?.message || "Failed to save medical record")
                                    }
                                }} className="space-y-6">
                                    <FieldSuggestionInput
                                        name="title"
                                        label="Record Title"
                                        required
                                        value={manualRecordForm.title}
                                        onChange={(val) => setManualRecordForm((prev) => ({ ...prev, title: val }))}
                                        suggestions={healthSuggestions.reasons}
                                        placeholder="e.g. Annual Cardiovascular Screening"
                                    />
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        <DoctorCombobox
                                            label="Doctor / Provider"
                                            value={manualRecordForm.doctor}
                                            doctorId={manualRecordForm.doctor_id}
                                            doctors={savedDoctors}
                                            placeholder="Select doctor or type name..."
                                            onSelectDoctor={(doc) => {
                                                const singleFac = findSingleLinkedFacility(doc, savedFacilities)
                                                setManualRecordForm((prev) => ({
                                                    ...prev,
                                                    doctor: doc.name,
                                                    doctor_id: doc.id,
                                                    ...(singleFac && !prev.facility_name?.trim()
                                                        ? { facility_id: singleFac.id, facility_name: singleFac.name }
                                                        : {}),
                                                }))
                                            }}
                                            onClear={() =>
                                                setManualRecordForm((prev) => ({ ...prev, doctor: "", doctor_id: null }))
                                            }
                                        />
                                        <FacilityCombobox
                                            label="Facility"
                                            value={manualRecordForm.facility_name}
                                            facilityId={manualRecordForm.facility_id}
                                            facilities={savedFacilities}
                                            placeholder="Select facility or type name..."
                                            onSelectFacility={(fac) =>
                                                setManualRecordForm((prev) => ({
                                                    ...prev,
                                                    facility_id: fac.id,
                                                    facility_name: fac.name,
                                                }))
                                            }
                                            onClear={() =>
                                                setManualRecordForm((prev) => ({ ...prev, facility_id: null, facility_name: "" }))
                                            }
                                        />
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Record Date</label>
                                            <input
                                                type="datetime-local"
                                                name="date"
                                                required
                                                value={manualRecordForm.date}
                                                onChange={(e) => setManualRecordForm((prev) => ({ ...prev, date: e.target.value }))}
                                                className="w-full p-4 rounded-2xl bg-white/5 border border-white/10 outline-none focus:border-blue-500/50 transition-all font-bold"
                                                style={{ colorScheme: 'dark' }}
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Diagnostic Summarization</label>
                                        <textarea
                                            name="notes"
                                            value={manualRecordForm.notes}
                                            onChange={(e) => setManualRecordForm((prev) => ({ ...prev, notes: e.target.value }))}
                                            placeholder="Summarize findings, outcomes, and next steps..."
                                            className="w-full p-5 rounded-3xl bg-white/5 border border-white/10 outline-none focus:border-blue-500/50 transition-all h-32 text-sm"
                                        />
                                    </div>

                                    <button className="w-full py-5 rounded-[2rem] bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black italic uppercase tracking-tighter hover:from-blue-500 hover:to-indigo-500 transition-all shadow-2xl shadow-blue-500/20 active:scale-95">
                                        {editingRecord ? 'Update Record' : 'Securely Store Record'}
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                )}

                {/* Linked Appointment Delete Confirmation (default: do NOT delete Google event) */}
                {deleteApptTarget && (
                    <div
                        className="fixed inset-0 z-[100080] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
                        onClick={() => !deletingAppt && setDeleteApptTarget(null)}
                    >
                        <div
                            className="w-full max-w-md rounded-3xl bg-[#151820] border border-white/15 p-5 space-y-4 shadow-2xl"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1">
                                    <h3 className="text-base font-black text-white">Delete linked appointment?</h3>
                                    <p className="text-xs text-gray-400">
                                        &ldquo;{deleteApptTarget.title}&rdquo; is linked to a Google Calendar event.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    disabled={deletingAppt}
                                    onClick={() => setDeleteApptTarget(null)}
                                    className="p-1.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-black/40 border border-white/10 text-xs text-gray-200 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={alsoDeleteGoogleEvent}
                                    onChange={(e) => setAlsoDeleteGoogleEvent(e.target.checked)}
                                    className="mt-0.5"
                                />
                                <span>
                                    <strong className="text-white block">Also delete the linked Google Calendar event</strong>
                                    <span className="text-[11px] text-gray-400">
                                        Default is off — leave unchecked to keep the event in Google Calendar.
                                    </span>
                                </span>
                            </label>

                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    disabled={deletingAppt}
                                    onClick={() => setDeleteApptTarget(null)}
                                    className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-gray-300 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={deletingAppt}
                                    onClick={async () => {
                                        setDeletingAppt(true)
                                        try {
                                            const eventId =
                                                deleteApptTarget.item_metadata?.google_event_id ||
                                                deleteApptTarget.item_metadata?.googleEventId
                                            const calendarId =
                                                deleteApptTarget.item_metadata?.google_calendar_id ||
                                                deleteApptTarget.item_metadata?.googleCalendarId ||
                                                "primary"
                                            if (alsoDeleteGoogleEvent && eventId) {
                                                const session = (await supabase.auth.getSession()).data.session
                                                if (session?.access_token) {
                                                    const res = await fetch("/api/google-calendar/delete-event", {
                                                        method: "DELETE",
                                                        headers: {
                                                            Authorization: `Bearer ${session.access_token}`,
                                                            "Content-Type": "application/json",
                                                        },
                                                        body: JSON.stringify({ eventId, calendarId }),
                                                    })
                                                    if (!res.ok) {
                                                        toast.error("Could not delete Google Calendar event; removing SLH appointment only.")
                                                    }
                                                }
                                            }
                                            await deleteItem(deleteApptTarget.id)
                                            removeSharedHealthRecord(deleteApptTarget.id)
                                            toast.success(
                                                alsoDeleteGoogleEvent
                                                    ? "Appointment and linked Google event removed."
                                                    : "Appointment removed (Google Calendar event kept)."
                                            )
                                            setDeleteApptTarget(null)
                                        } finally {
                                            setDeletingAppt(false)
                                        }
                                    }}
                                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                                >
                                    {deletingAppt ? "Deleting..." : "Delete Appointment"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {
                    lightboxOpen && (
                        <Lightbox
                            items={lightboxItems}
                            currentIndex={lightboxIndex}
                            onClose={() => setLightboxOpen(false)}
                            onNext={() => setLightboxIndex((prev) => (prev + 1) % lightboxItems.length)}
                            onPrev={() => setLightboxIndex((prev) => (prev - 1 + lightboxItems.length) % lightboxItems.length)}
                            onSelect={() => {}}
                        />
                    )}
            </div>
        </div>
        </HealthAppShell>
    )
}

// Separate component for CheckinTab to avoid Hook order issues
function CheckinTab({ records, addItem, updateItem, theme, setActiveTab }: { records: any[], addItem: (item: any) => Promise<any>, updateItem: (id: string, updates: any) => Promise<any>, theme: string, setActiveTab: (tab: any) => void }) {
    const [mood, setMood] = useState('😊')
    const [energy, setEnergy] = useState(5)
    const [capacity, setCapacity] = useState('Medium')
    const [notes, setNotes] = useState('')
    const [editingCheckin, setEditingCheckin] = useState<any>(null)

    const { showArchived: showArchivedCheckins, setShowArchived: setShowArchivedCheckins } = useShowArchived("checkin")
    const allCheckinHistory = records.filter(r => r.type === "health-checkin")
        .sort((a, b) => new Date(a.item_metadata?.date || 0).getTime() - new Date(b.item_metadata?.date || 0).getTime())
    const checkinHistory = showArchivedCheckins
        ? allCheckinHistory
        : allCheckinHistory.filter((r) => !isRecordArchived(r))

    const openEditCheckin = (log: any) => {
        setEditingCheckin(log)
        setMood(log.item_metadata?.mood || '😊')
        setEnergy(log.item_metadata?.energy ?? 5)
        setCapacity(log.item_metadata?.capacity || 'Medium')
        setNotes(log.item_metadata?.notes || '')
    }

    const handleSubmitCheckin = async (e: any) => {
        e.preventDefault()
        try {
            const payload = {
                type: "health-checkin",
                title: `Daily Check-in: ${mood}`,
                category: "Health Diary",
                item_metadata: {
                    ...(editingCheckin?.item_metadata || {}),
                    date: editingCheckin?.item_metadata?.date || new Date().toISOString(),
                    mood,
                    energy,
                    capacity,
                    notes,
                    is_diary: true
                }
            }
            if (editingCheckin) {
                const res = await updateItem(editingCheckin.id, payload)
                if (res === false) throw new Error("Failed to update check-in")
                upsertSharedHealthRecord({ ...editingCheckin, ...payload })
                toast.success("Check-in updated!")
                setEditingCheckin(null)
            } else {
                const created = await addItem(payload)
                if (!created) throw new Error("Failed to save check-in")
                upsertSharedHealthRecord(created)
                toast.success("Check-in logged!")
                setActiveTab('dashboard')
            }
        } catch (err: any) {
            toast.error(err?.message || "Failed to save check-in")
        }
    }

    const chartData = checkinHistory.slice(-14).map(c => ({
        date: safeFormat(c.item_metadata.date, 'MMM d'),
        energy: c.item_metadata.energy,
        moodScore: ['😭', '😔', '😐', '😊', '🤩'].indexOf(c.item_metadata.mood) + 1
    }))

    return (
        <div className="space-y-8 animate-in zoom-in-95 duration-500 px-4 md:px-8 pb-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Log Form */}
                <div className={`p-8 rounded-[2.5rem] border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-black border-white/20 shadow-2xl relative overflow-hidden'}`}>
                    {/* Background Deco */}
                    <div className="absolute -top-12 -right-12 w-48 h-48 bg-blue-500/5 rounded-full blur-3xl pointer-events-none" />
                    
                    <h2 className="text-3xl font-black italic tracking-tighter mb-8 bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-indigo-500">DAILY VITALITY TUNE-IN</h2>
                    
                    <form onSubmit={handleSubmitCheckin} className="space-y-8 relative z-10">
                        {/* Mood Selection */}
                        <div className="space-y-4">
                            <label className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-500">Current Mood State</label>
                            <div className="flex justify-between gap-2">
                                {['😭', '😔', '😐', '😊', '🤩'].map(m => (
                                    <button 
                                        key={m} 
                                        type="button" 
                                        onClick={() => setMood(m)}
                                        className={`flex-1 aspect-square rounded-3xl text-3xl flex items-center justify-center transition-all ${mood === m ? 'bg-blue-600 scale-110 shadow-xl shadow-blue-500/30' : 'bg-white/5 hover:bg-white/10 opacity-40 hover:opacity-100 grayscale hover:grayscale-0'}`}
                                    >
                                        {m}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Energy Slider */}
                        <div className="space-y-4">
                            <div className="flex justify-between items-center">
                                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-500">Energy Level (1-10)</label>
                                <span className="text-2xl font-black text-white">{energy}</span>
                            </div>
                            <input 
                                type="range" min="1" max="10" value={energy} 
                                onChange={e => setEnergy(parseInt(e.target.value))}
                                className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-blue-600" 
                            />
                            <div className="flex justify-between text-[8px] font-black uppercase text-gray-500 opacity-50 px-1">
                                <span>Depleted</span>
                                <span>Peak Performance</span>
                            </div>
                        </div>

                        {/* Capacity Blocks */}
                        <div className="space-y-4">
                            <label className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-500">Social/Task Capacity</label>
                            <div className="grid grid-cols-3 gap-3">
                                {['Low', 'Medium', 'High'].map(c => (
                                    <button 
                                        key={c} 
                                        type="button" 
                                        onClick={() => setCapacity(c)}
                                        className={`py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${capacity === c ? 'bg-indigo-600 text-white shadow-lg' : 'bg-white/5 text-gray-500 hover:text-white hover:bg-white/10'}`}
                                    >
                                        {c}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Observations */}
                        <div className="space-y-4">
                            <label className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-500">Internal Dialogue / Notes</label>
                            <textarea 
                                value={notes} 
                                onChange={e => setNotes(e.target.value)}
                                placeholder="Brief summary of mental focus, influences, or environment..."
                                className="w-full h-32 p-5 bg-white/5 border border-white/5 rounded-3xl text-sm italic outline-none focus:border-blue-500/30 transition-all custom-scrollbar"
                            />
                        </div>

                        <div className="flex gap-3">
                            {editingCheckin && (
                                <button
                                    type="button"
                                    onClick={() => { setEditingCheckin(null); setMood('😊'); setEnergy(5); setCapacity('Medium'); setNotes('') }}
                                    className="px-6 py-5 bg-white/10 hover:bg-white/15 text-gray-300 rounded-[2rem] font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                            )}
                            <button className="flex-1 py-5 bg-blue-600 hover:bg-blue-500 text-white rounded-[2rem] font-black uppercase italic tracking-tighter shadow-2xl shadow-blue-500/20 active:scale-95 transition-all">
                                {editingCheckin ? "Update Check-in" : "Log Daily Pulse"}
                            </button>
                        </div>
                    </form>
                </div>

                {/* Trends */}
                <div className="space-y-6">
                    <div className={`p-8 rounded-[2.5rem] border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-black border-white/20 shadow-2xl'}`}>
                        <h3 className="text-sm font-black uppercase tracking-widest text-gray-500 mb-8">Vitality trends (Last 14 Logs)</h3>
                        <div className="h-[300px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={chartData}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                                    <XAxis dataKey="date" hide />
                                    <YAxis domain={[1, 10]} hide />
                                    <RechartsTooltip 
                                        contentStyle={{ backgroundColor: '#121212', borderRadius: '12px', border: '1px solid #333' }}
                                        itemStyle={{ fontSize: '12px' }}
                                    />
                                    <Line type="monotone" dataKey="energy" stroke="#3b82f6" strokeWidth={3} dot={{ fill: '#3b82f6' }} />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                        <div className="flex items-center gap-2 mt-4">
                            <Activity className="h-4 w-4 text-blue-500" />
                            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Energy Volatility Tracking</span>
                        </div>
                    </div>

                    {/* Recent History */}
                    <div className={`p-8 rounded-[2.5rem] border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-black border-white/20 shadow-2xl overflow-hidden'}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
                            <h3 className="text-sm font-black uppercase tracking-widest text-gray-500">Recent Check-ins</h3>
                            <ShowArchivedToggle
                                showArchived={showArchivedCheckins}
                                archivedCount={countArchivedRecords(allCheckinHistory)}
                                onToggle={() => setShowArchivedCheckins((v) => !v)}
                            />
                        </div>
                        <div className="space-y-4 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                            {checkinHistory.slice(-10).reverse().map((log: any) => (
                                <div key={log.id} className="flex items-center gap-4 p-4 rounded-2xl bg-white/5 border border-white/10 transition-all hover:bg-white/10">
                                    <div className="text-2xl">{log.item_metadata.mood}</div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-center mb-1">
                                            <span
                                                onClick={() => openEditCheckin(log)}
                                                className="text-xs font-bold text-white cursor-pointer hover:text-blue-400 transition-colors"
                                                title="Tap to edit check-in"
                                            >
                                                {safeFormat(log.item_metadata.date, 'MMM d, p')}
                                            </span>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-blue-400">Idx: {log.item_metadata.energy}/10</span>
                                        </div>
                                        <p className="text-[10px] text-gray-500 italic truncate w-48">{log.item_metadata.notes || 'No notes'}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openEditCheckin(log)}
                                        className="p-2 rounded-lg bg-white/5 hover:bg-blue-500/20 text-gray-400 hover:text-blue-400 shrink-0"
                                        title="Edit check-in"
                                    >
                                        <Edit className="h-3.5 w-3.5" />
                                    </button>
                                    <ArchiveActionButton
                                        item={log}
                                        kind="general"
                                        updateItem={updateItem}
                                        compact
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
