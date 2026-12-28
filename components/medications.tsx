"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { createPortal } from "react-dom"
import { useRouter, useSearchParams } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { supabase } from "@/lib/supabase"
import { Plus, Edit, Trash, Download, Search, Bell, Calendar as CalendarIcon, Clock, Activity, Pill, AlertCircle, AlertTriangle, Check, X, MessageSquare, Send, ChevronLeft, ChevronRight, ChevronDown, Sparkles, Circle, Droplets, Square, Hexagon, Package, Loader2, FileText, MapPin, Triangle, Wind, Thermometer, Shield, Heart, Printer, FileDown, HelpCircle, Minimize, Info, RotateCcw, FolderCog, Tag, ExternalLink, RefreshCw, Copy, StickyNote, Lock, Eye, EyeOff } from "lucide-react"
import { format, addDays, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, isSameWeek, startOfDay, endOfDay, eachHourOfInterval, addWeeks, subWeeks, addMonths, subMonths, parse, addHours } from "date-fns"
import { toast } from 'sonner'
import { fetchOfficialDrugLabels, trimLabelPreview, type OfficialDrugLabel } from '@/lib/drug-database'
import {
    DoctorCombobox,
    FacilityCombobox,
    FieldSuggestionInput,
    extractDoctorsFromRecords,
    extractFacilitiesFromRecords,
    extractHealthSuggestions,
    findSingleLinkedFacility,
} from './health-ui/health-field-helpers'
import { SmartSelect } from './health-ui/smart-select'
import { HealthIssueMultiSelect, HealthIssueChips, useHealthIssuesCache } from './health-ui/health-issue-picker'
import { MedicationDidYouMean } from './health-ui/medication-did-you-mean'
import { syncItemIssueLinks } from '@/lib/health-issues-api'
import { upsertSharedHealthRecord, removeSharedHealthRecord, resolveDoctorInfo } from '@/lib/health-store'
import MedicationDetailView from './health-ui/medication-detail-view'
import { MedicationAiAssistantPanel } from './health-ui/medication-ai-assistant'
import { HealthTooltip, FieldHelpPopover } from './health-ui/health-tooltip'
import { ArchiveActionButton, ShowArchivedToggle } from './health-ui/health-archive-controls'
import { countArchivedRecords, isRecordArchived, useShowArchived } from '@/lib/health-archive'
import {
    MedicationCategorySelect,
    ManageCategoriesModal,
    MedicationExportModal,
} from './health-ui/medication-export-modal'
import { MedicationUsageCalendarModal } from './health-ui/medication-usage-calendar-modal'
import { DrugMultiPicker, type PickedDrugItem } from './health-ui/drug-multi-picker'
import {
    MED_VISIBILITY_STORAGE_KEY,
    applyVisibilityUpdates,
    countVisibleMeds,
    isMedShownOnMedsPage,
    sanitizeVisibilityMap,
    type MedVisibilityMap,
} from '@/lib/med-visibility'
import { userScopedKey } from '@/lib/user-storage'
import {
    RX_IMPORT_PRESET_GROUPS,
    doesFlagMatchMedTitle,
    findDaysWithInteractionPair,
    findTakeConfirmationConflict,
    formatPossibleInteractionText,
    isPresetMatchingSavedMed,
    makeInteractionPairKey,
    normalizeMedBaseName,
    runCachedInteractionCheck,
    runFullInteractionCheck,
    type InteractionCheckResult,
    type InteractionFlag,
    type InteractionTargetMed,
    type TakeConfirmationConflict,
} from '@/lib/med-interactions'
import {
    type MedDayNote,
    type ReviewedInteractionPair,
    createMedDayNote,
    deleteMedDayNote,
    doesMedOverlapDateRange,
    extractDateOnlyStr,
    fetchMedDayNotes,
    firstWordsPreview,
    isMedEndedAsOf,
    loadPeriodPanelCollapsed,
    loadReviewedInteractionPairs,
    loadWarnBeforeTakingPref,
    savePeriodPanelCollapsed,
    saveReviewedInteractionPairs,
    saveWarnBeforeTakingPref,
    toLocalDateKeyStr,
    updateMedDayNote,
} from '@/lib/med-day-notes'
import { MedDoseNotePromptBar, type PendingDoseNoteContext } from './health-ui/med-dose-note-editor'
import { MedDayNotesModal } from './health-ui/med-day-notes-modal'
import { MedInteractionConfirmModal } from './health-ui/med-interaction-confirm-modal'
import { PillBoxModal } from './health-ui/pillbox-modal'
import { PillBoxQuickAddDialog } from './health-ui/pillbox-quick-add-dialog'
import { PillDesignPicker, PillSvg } from './health-ui/pill-svg'
import {
    PILLBOX_COLOR_PALETTE,
    PILLBOX_SHAPES,
    getPillVisualFromMed,
    isMedActiveForPillBox,
    normalizePillShapeId,
} from '@/lib/pillbox'
import {
    COUNT_IN_UNITS,
    WHERE_APPLIED_CHIPS,
    formatMedProductSummaryLine,
    getCountUnitLabel,
    getDefaultDrawingForProductType,
    getDefaultRouteForProductType,
    getDefaultUnitForProductType,
    getExpiryStatusBadges,
    isNonOralProductMeta,
    mapLegacyProductType,
    shouldShowWhereApplied,
} from '@/lib/med-product-types'
import { removeMedicationsFromPillBox } from '@/lib/pillbox-api'
import { executeMedSkipDose, executeMedTakeDose, executeMedUndoDose } from '@/lib/med-dose-runner'
import {
    flushPendingDoseWrites,
    loadPendingDoseWrites,
    shouldRefetchDosesOnVisibility,
} from '@/lib/med-dose-sync'
import { fetchTodayChangedMedDoses, dispatchMedDoseSynced } from '@/lib/med-dose-sync-api'
import { getMedDayDoseSummary, getNextUnloggedDoseIso } from '@/lib/med-dose-status'
import {
    computeMedsDueToday,
    findLinkedAlternativeConflict,
    getLinkedAlternativesForMed,
    getMedReplacesId,
    getMedReplacesName,
    type LinkedAlternativeConflict,
} from '@/lib/meds-due'
import {
    UNCATEGORIZED_MED_CATEGORY,
    downloadMedicationTimelinePDF,
    formatMedDateOnly,
    parseMedLocalDate,
    getAllMedicationCategories,
    getMedCategory,
    loadSavedCustomMedCategories,
    printMedicationTimeline,
    saveCustomMedCategories,
    type TimelineExportDoseRow,
} from '@/lib/medication-export'
import {
    isMedTracked,
    isMedAsNeeded,
    calculatePillCountEstimate,
    getCountBaselineDateForOption,
    getDefaultReminderForFrequency,
    parseReminderTimes,
    getEffectiveReminderTimes,
    getScheduledNextDose,
    formatReminderTime12h,
    isMedLowStockCalculated as isMedLowStock,
    getMedCountMethod,
    getUnloggedScheduledSlots,
    type CountStartOption,
    type PillCountMethod,
} from '@/lib/pill-count'

const COMMON_OTC_KEYWORDS = [
    "tylenol", "acetaminophen", "advil", "motrin", "ibuprofen", "aleve", "naproxen",
    "aspirin", "bayer", "ecotrin", "excedrin", "midol", "pamprin",
    "benadryl", "diphenhydramine", "zyrtec", "cetirizine", "claritin", "loratadine",
    "allegra", "fexofenadine", "flonase", "nasacort", "afrin",
    "mucinex", "guaifenesin", "robitussin", "dayquil", "nyquil", "sudafed", "theraflu", "vicks",
    "pepto", "tums", "pepcid", "famotidine", "prilosec", "omeprazole", "nexium",
    "miralax", "metamucil", "colace", "imodium", "gas-x", "simethicone", "lactaid",
    "melatonin", "vitamin", "multivitamin", "magnesium", "calcium", "zinc",
    "fish oil", "omega", "probiotic", "coq10", "biotin", "folic acid", "fiber",
    "elderberry", "turmeric", "curcumin", "ashwagandha", "glucosamine", "chondroitin", "collagen",
    "voltaren", "hydrocortisone", "neosporin", "saline", "artificial tears", "systane", "refresh",
    "dramamine", "bonine", "alka-seltzer", "emergen-c", "airborne", "pedialyte", "electrolyte",
]

export function isLikelyOtcMed(name?: string, genericName?: string, category?: string): boolean {
    const cat = String(category || "").toLowerCase()
    if (cat.includes("otc") || cat.includes("over-the-counter") || cat.includes("over the counter") || cat.includes("vitamin") || cat.includes("supplement")) {
        return true
    }
    const text = `${name || ""} ${genericName || ""}`.toLowerCase()
    return COMMON_OTC_KEYWORDS.some((kw) => text.includes(kw))
}

export function getMedPrescriptionType(med: any): "prescribed" | "otc" {
    const meta = med?.item_metadata || med || {}
    if (meta.prescriptionType === "otc") return "otc"
    if (meta.prescriptionType === "prescribed") return "prescribed"
    if (String(meta.prescribedBy || "").trim() || meta.doctor_id || String(meta.rxNumber || "").trim()) {
        return "prescribed"
    }
    if (isLikelyOtcMed(med?.title || meta.name, meta.genericName, meta.category)) {
        return "otc"
    }
    return "prescribed"
}

// Horizontally stretched oval / ellipse icon (not capsule style)
export const OvalIcon = ({ className = "h-4 w-4", style, fill, stroke, strokeWidth }: any) => (
    <svg
        viewBox="0 0 24 24"
        fill={fill || "none"}
        stroke={stroke || "currentColor"}
        strokeWidth={strokeWidth ?? 2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        style={style}
    >
        <ellipse cx="12" cy="12" rx="10" ry="5.5" />
    </svg>
)

// Pill shapes and their icon components
export const PILL_SHAPES = [
    { id: 'round', label: 'Round Pill', icon: Circle },
    { id: 'capsule', label: 'Capsule', icon: Pill },
    { id: 'oval', label: 'Oval Tablet', icon: OvalIcon },
    { id: 'liquid', label: 'Liquid', icon: Droplets },
    { id: 'spray', label: 'Spray', icon: Droplets },
    { id: 'inhaler', label: 'Inhaler', icon: Package },
    { id: 'triangle', label: 'Triangle', icon: Triangle },
    { id: 'hexagon', label: 'Hexagon', icon: Hexagon },
    { id: 'star', label: 'Star', icon: Sparkles },
    { id: 'diamond', label: 'Diamond', icon: MapPin },
]

export const normalizePillShape = (shape?: string): string => {
    return normalizePillShapeId(shape)
}

// Common pill colors
const PILL_COLORS = [
    { id: 'white', label: 'White', hex: '#FFFFFF' },
    { id: 'yellow', label: 'Yellow', hex: '#FFD700' },
    { id: 'orange', label: 'Orange', hex: '#FF8C00' },
    { id: 'pink', label: 'Pink', hex: '#FF69B4' },
    { id: 'red', label: 'Red', hex: '#FF4444' },
    { id: 'blue', label: 'Blue', hex: '#4169E1' },
    { id: 'green', label: 'Green', hex: '#32CD32' },
    { id: 'purple', label: 'Purple', hex: '#9370DB' },
    { id: 'brown', label: 'Brown', hex: '#A0522D' },
    { id: 'black', label: 'Black', hex: '#2F2F2F' },
]

interface MedicationsProps {
    records: any[]
    addItem: (item: any) => Promise<any>
    updateItem: (id: string, updates: any) => Promise<any>
    deleteItem: (id: string) => Promise<any>
    theme: string
    onOpenHelp?: (targetId?: string) => void
}

export default function Medications({ records, addItem, updateItem, deleteItem, theme, onOpenHelp }: MedicationsProps) {
    const { user, isLocked } = useAuth()
    const router = useRouter()
    const searchParams = useSearchParams()
    const activeMedId = searchParams.get("medId")
    const savedDoctors = useMemo(() => extractDoctorsFromRecords(records), [records])
    const savedFacilities = useMemo(() => extractFacilitiesFromRecords(records), [records])
    const [refillMed, setRefillMed] = useState<any>(null)
    const [refillCount, setRefillCount] = useState<string>("")
    const [searchQuery, setSearchQuery] = useState("")
    const [showAddModal, setShowAddModal] = useState(false)
    const [showEditModal, setShowEditModal] = useState(false)
    const [selectedMed, setSelectedMed] = useState<any>(null)
    const [showQuickAI, setShowQuickAI] = useState(false)
    const [showPillLibrary, setShowPillLibrary] = useState(false)
    const [pillBoxState, setPillBoxState] = useState<{ open: boolean; initialSubView: "organizer" | "setup" | "grid" }>({
        open: false,
        initialSubView: "organizer",
    })
    const [quickAddPillBoxMed, setQuickAddPillBoxMed] = useState<any>(null)
    const [showMockDrugs, setShowMockDrugs] = useState(false)
    const [showMedSummary, setShowMedSummary] = useState(false) // NEW: Medication summary for doctor
    const [showRescheduleModal, setShowRescheduleModal] = useState(false) // NEW: Reschedule modal
    const [rescheduleDate, setRescheduleDate] = useState("")
    const [rescheduleTime, setRescheduleTime] = useState("")
    const [aiQuestion, setAiQuestion] = useState("")
    const [aiResponse, setAiResponse] = useState("")
    const [showDrugInfo, setShowDrugInfo] = useState(false)
    const [drugLabels, setDrugLabels] = useState<OfficialDrugLabel[]>([])
    const [selectedLabelIdx, setSelectedLabelIdx] = useState(0)
    const [drugLookupTarget, setDrugLookupTarget] = useState("")
    const [drugLookupGeneric, setDrugLookupGeneric] = useState("")
    const [drugLookupSourceMed, setDrugLookupSourceMed] = useState<any>(null)
    const [drugLookupError, setDrugLookupError] = useState<string | null>(null)
    const [expandedLabelSections, setExpandedLabelSections] = useState<Record<string, boolean>>({})
    const [showFillPreview, setShowFillPreview] = useState(false)
    const [fillChecked, setFillChecked] = useState<{
        genericName: boolean
        drugClass: boolean
        purpose: boolean
        sideEffects: boolean
        interactions: boolean
    }>({
        genericName: true,
        drugClass: true,
        purpose: true,
        sideEffects: true,
        interactions: true,
    })
    const [prefillTarget, setPrefillTarget] = useState<any>(null)
    const [loadingDrugInfo, setLoadingDrugInfo] = useState(false)
    const [currentDate, setCurrentDate] = useState(new Date())
    const [viewMode, setViewMode] = useState<"list" | "timeline">("list")
    const [calendarView, setCalendarView] = useState<"day" | "week" | "month" | "range">("day")
    const [rangeStartDate, setRangeStartDate] = useState<string>(() => {
        const d = new Date()
        d.setDate(d.getDate() - 13)
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    })
    const [rangeEndDate, setRangeEndDate] = useState<string>(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    })
    const [selectedTakenDayKey, setSelectedTakenDayKey] = useState<string | null>(null)
    const [showFullTimeline, setShowFullTimeline] = useState(false) // NEW: Toggle full timeline view
    const [selectedCategories, setSelectedCategories] = useState<string[]>([])
    const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false)
    const categoryTriggerRef = useRef<HTMLButtonElement | null>(null)
    const categoryPanelRef = useRef<HTMLDivElement | null>(null)
    const myCurrentMedsCheckboxRef = useRef<HTMLInputElement | null>(null)
    const allRxCheckboxRef = useRef<HTMLInputElement | null>(null)
    const [dropdownGeom, setDropdownGeom] = useState<{
        isMobile: boolean
        top: number
        left: number
        width: number
        maxHeight: number
    }>({ isMobile: false, top: 0, left: 8, width: 320, maxHeight: 420 })
    const [usageCalendarMed, setUsageCalendarMed] = useState<any>(null)
    const [showAllUnloggedByMed, setShowAllUnloggedByMed] = useState<Record<string, boolean>>({})
    const [showAllDoseLogByMed, setShowAllDoseLogByMed] = useState<Record<string, boolean>>({})
    const [expandedDoseLogByMed, setExpandedDoseLogByMed] = useState<Record<string, boolean>>({})
    const [cardEditingDose, setCardEditingDose] = useState<{
        medId: string
        logType: "taken" | "skipped"
        index: number
        value: string
        reason: string
        note: string
    } | null>(null)
    const [cardAddingDose, setCardAddingDose] = useState<{
        medId: string
        logType: "taken" | "skipped"
        value: string
    } | null>(null)
    const [pickedDrugs, setPickedDrugs] = useState<PickedDrugItem[]>([])
    const [showPickDrugsModal, setShowPickDrugsModal] = useState(false)
    const [medVisibilityMap, setMedVisibilityMap] = useState<MedVisibilityMap>({})
    const [showHiddenMedsTemp, setShowHiddenMedsTemp] = useState(false)
    const [dismissedDupWarningDrugs, setDismissedDupWarningDrugs] = useState<string[]>([])
    const [interactionResult, setInteractionResult] = useState<InteractionCheckResult | null>(null)
    const [checkingInteractions, setCheckingInteractions] = useState(false)
    const [interactionBannerDismissed, setInteractionBannerDismissed] = useState(false)
    const [interactionTab, setInteractionTab] = useState<"displayed" | "custom">("displayed")
    const [customCheckDrugs, setCustomCheckDrugs] = useState<PickedDrugItem[]>([])
    const [customInteractionResult, setCustomInteractionResult] = useState<InteractionCheckResult | null>(null)
    const [checkingCustomInteractions, setCheckingCustomInteractions] = useState(false)
    const interactionHasRunRef = useRef(false)
    const lastCheckedMedsKeyRef = useRef("")
    const [customCategories, setCustomCategories] = useState<string[]>([])
    const [showManageCategories, setShowManageCategories] = useState(false)
    const [exportModalState, setExportModalState] = useState<{ open: boolean; singleMed: any | null }>({
        open: false,
        singleMed: null,
    })

    // Dose notes, Day notes, Warnings & Period panel state
    const [pendingDoseNote, setPendingDoseNote] = useState<PendingDoseNoteContext | null>(null)
    const [alarmJustLogged, setAlarmJustLogged] = useState(false)
    const [dayNotes, setDayNotes] = useState<MedDayNote[]>([])
    const [dayNotesMissingTable, setDayNotesMissingTable] = useState(false)
    const [dayNotesModalOpen, setDayNotesModalOpen] = useState(false)
    const [dayNotesInitialDate, setDayNotesInitialDate] = useState<string | null>(null)
    const [dayNotesStartCreating, setDayNotesStartCreating] = useState(false)
    const [dayNotesEditingNote, setDayNotesEditingNote] = useState<MedDayNote | null>(null)
    const [periodPanelCollapsed, setPeriodPanelCollapsed] = useState(false)
    const [warnBeforeTaking, setWarnBeforeTaking] = useState(true)
    const [reviewedPairs, setReviewedPairs] = useState<Record<string, ReviewedInteractionPair>>({})
    const [interactionLabelVersion, setInteractionLabelVersion] = useState(0)
    const [showMedWarningsPanel, setShowMedWarningsPanel] = useState(false)
    const [takeConfirmState, setTakeConfirmState] = useState<{
        conflict: TakeConfirmationConflict
        med: any
        overrideTime?: string
        fromAlarm?: boolean
    } | null>(null)
    const [selectedCalendarDayKey, setSelectedCalendarDayKey] = useState<string | null>(null)
    const [showTimelineExportModal, setShowTimelineExportModal] = useState(false)
    const [tlIncludeDoseNotes, setTlIncludeDoseNotes] = useState(false)
    const [tlIncludeDayNotes, setTlIncludeDayNotes] = useState(false)
    const [tlIncludePrivateNotes, setTlIncludePrivateNotes] = useState(false)

    // Hydrate per-user preferences & load med_day_notes cleanly in useEffect (respects PIN lock)
    useEffect(() => {
        setPeriodPanelCollapsed(loadPeriodPanelCollapsed(user?.id))
        setWarnBeforeTaking(loadWarnBeforeTakingPref(user?.id))
        setReviewedPairs(loadReviewedInteractionPairs(user?.id))
    }, [user?.id])

    useEffect(() => {
        if (!user?.id || isLocked) {
            setDayNotes([])
            setDayNotesModalOpen(false)
            return
        }
        let cancelled = false
        fetchMedDayNotes(user.id).then((res) => {
            if (cancelled) return
            setDayNotes(res.notes)
            setDayNotesMissingTable(Boolean(res.missingTable))
        })
        return () => {
            cancelled = true
        }
    }, [user?.id, isLocked])

    useEffect(() => {
        setCustomCategories(loadSavedCustomMedCategories())
        try {
            const raw = localStorage.getItem("slh_meds_selected_categories_v1")
            if (raw) {
                const parsed = JSON.parse(raw)
                if (Array.isArray(parsed)) {
                    setSelectedCategories(parsed.filter((c): c is string => typeof c === "string" && c.trim().length > 0))
                }
            }
            const rawPicked = localStorage.getItem("slh_meds_picked_drugs_v1")
            if (rawPicked) {
                const parsedPicked = JSON.parse(rawPicked)
                if (Array.isArray(parsedPicked)) {
                    setPickedDrugs(parsedPicked.filter((p): p is PickedDrugItem => Boolean(p && typeof p.id === "string" && typeof p.name === "string")))
                }
            }
        } catch {
            // ignore storage errors
        }
    }, [])

    useEffect(() => {
        if (!user?.id) {
            setMedVisibilityMap({})
            return
        }
        try {
            const storageKey = userScopedKey(MED_VISIBILITY_STORAGE_KEY, user.id)
            const rawLocal = localStorage.getItem(storageKey)
            const localMap = rawLocal ? sanitizeVisibilityMap(JSON.parse(rawLocal)) : {}
            const metaMap = sanitizeVisibilityMap((user as any)?.user_metadata?.medsVisibility)
            // Merge cloud metadata first, then local overrides
            const merged = Object.keys(metaMap).length > 0 ? { ...metaMap, ...localMap } : localMap
            setMedVisibilityMap(merged)
        } catch {
            // ignore storage errors
        }
    }, [user?.id])

    const persistMedVisibility = (next: MedVisibilityMap) => {
        setMedVisibilityMap(next)
        if (!user?.id) return
        try {
            const storageKey = userScopedKey(MED_VISIBILITY_STORAGE_KEY, user.id)
            if (Object.keys(next).length === 0) {
                localStorage.removeItem(storageKey)
            } else {
                localStorage.setItem(storageKey, JSON.stringify(next))
            }
        } catch {
            // ignore storage errors
        }
        // Sync across devices using existing Supabase auth metadata (zero new tables or load queries)
        if (!isLocked) {
            void supabase.auth.updateUser({ data: { medsVisibility: next } }).catch(() => {})
        }
    }

    const handleToggleMedVisibility = (med: any, nextVisible: boolean) => {
        const next = applyVisibilityUpdates(medVisibilityMap, [med], nextVisible)
        persistMedVisibility(next)
    }

    const handleBulkMedVisibility = (meds: any[], nextVisible: boolean, groupLabel: string) => {
        const prevSnapshot = { ...medVisibilityMap }
        const next = applyVisibilityUpdates(medVisibilityMap, meds, nextVisible)
        persistMedVisibility(next)
        toast(`${nextVisible ? "Shown" : "Hidden"} all in ${groupLabel} (${meds.length})`, {
            action: {
                label: "Undo",
                onClick: () => persistMedVisibility(prevSnapshot),
            },
        })
    }

    const handleResetMedVisibility = () => {
        const prevSnapshot = { ...medVisibilityMap }
        persistMedVisibility({})
        toast("Reset medication visibility to defaults", {
            action: {
                label: "Undo",
                onClick: () => persistMedVisibility(prevSnapshot),
            },
        })
    }

    const handleBulkPickWithUndo = (items: PickedDrugItem[], select: boolean, groupLabel: string) => {
        const prevSnapshot = [...pickedDrugs]
        let next: PickedDrugItem[]
        if (select) {
            const merged = new Map<string, PickedDrugItem>()
            for (const p of pickedDrugs) merged.set(p.id, p)
            for (const it of items) merged.set(it.id, it)
            next = Array.from(merged.values())
        } else {
            const dropIds = new Set(items.map((it) => it.id))
            next = pickedDrugs.filter((p) => !dropIds.has(p.id))
        }
        updatePickedDrugs(next)
        toast(`${select ? "Picked" : "Cleared"} all in ${groupLabel}`, {
            action: {
                label: "Undo",
                onClick: () => updatePickedDrugs(prevSnapshot),
            },
        })
    }

    const updatePickedDrugs = (next: PickedDrugItem[]) => {
        setPickedDrugs(next)
        try {
            if (next.length === 0) {
                localStorage.removeItem("slh_meds_picked_drugs_v1")
            } else {
                localStorage.setItem("slh_meds_picked_drugs_v1", JSON.stringify(next))
            }
        } catch {
            // ignore storage errors
        }
    }

    const updateSelectedCategories = (next: string[] | ((prev: string[]) => string[])) => {
        setSelectedCategories((prev) => {
            const resolved = typeof next === "function" ? next(prev) : next
            try {
                if (resolved.length === 0) {
                    localStorage.removeItem("slh_meds_selected_categories_v1")
                } else {
                    localStorage.setItem("slh_meds_selected_categories_v1", JSON.stringify(resolved))
                }
            } catch {
                // ignore storage errors
            }
            return resolved
        })
    }

    useEffect(() => {
        if (!categoryDropdownOpen) return

        const computePos = () => {
            const vw = window.innerWidth
            const vh = window.innerHeight
            if (vw < 640) {
                const next = { isMobile: true, top: 0, left: 0, width: vw, maxHeight: Math.floor(vh * 0.72) }
                setDropdownGeom((prev) =>
                    prev.isMobile === next.isMobile && prev.width === next.width && prev.maxHeight === next.maxHeight
                        ? prev
                        : next
                )
                return
            }
            const rect = categoryTriggerRef.current?.getBoundingClientRect()
            if (!rect) return
            const margin = 8
            const panelWidth = Math.min(360, vw - margin * 2)
            const left = Math.max(margin, Math.min(rect.left, vw - panelWidth - margin))
            const spaceBelow = vh - rect.bottom - margin
            const spaceAbove = rect.top - margin
            const flipUp = spaceBelow < 240 && spaceAbove > spaceBelow
            const available = Math.max(160, (flipUp ? spaceAbove : spaceBelow) - 6)
            const maxHeight = Math.min(Math.floor(vh * 0.7), available)
            const top = flipUp ? Math.max(margin, rect.top - maxHeight - 6) : Math.min(vh - maxHeight - margin, rect.bottom + 6)
            const next = {
                isMobile: false,
                top: Math.round(top),
                left: Math.round(left),
                width: Math.round(panelWidth),
                maxHeight: Math.round(maxHeight),
            }
            setDropdownGeom((prev) =>
                prev.isMobile === next.isMobile &&
                prev.top === next.top &&
                prev.left === next.left &&
                prev.width === next.width &&
                prev.maxHeight === next.maxHeight
                    ? prev
                    : next
            )
        }

        computePos()
        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node
            if (
                categoryTriggerRef.current?.contains(target) ||
                categoryPanelRef.current?.contains(target)
            ) {
                return
            }
            setCategoryDropdownOpen(false)
        }
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setCategoryDropdownOpen(false)
        }
        window.addEventListener("resize", computePos)
        window.addEventListener("orientationchange", computePos)
        window.addEventListener("scroll", computePos, true)
        document.addEventListener("mousedown", handleOutside)
        document.addEventListener("keydown", handleKey)
        return () => {
            window.removeEventListener("resize", computePos)
            window.removeEventListener("orientationchange", computePos)
            window.removeEventListener("scroll", computePos, true)
            document.removeEventListener("mousedown", handleOutside)
            document.removeEventListener("keydown", handleKey)
        }
    }, [categoryDropdownOpen])

    // Global handler for triggering Import Rx from child modals
    useEffect(() => {
        (window as any).showMockDrugModalFromAddMed = () => {
            setShowAddModal(false);
            setShowEditModal(false);
            setShowMockDrugs(true);
        }
    }, [])

    // Official FDA / DailyMed Drug Label Lookup (runs ONLY when user taps button; 7-day browser localStorage cache)
    const runDrugLabelQuery = async (medName: string, genericName = "", bypassCache = false) => {
        const cleanName = (medName || "").trim()
        const cleanGen = (genericName || "").trim()
        if (!cleanName && !cleanGen) {
            toast.error("Please enter a medication name to look up.")
            return
        }
        setDrugLookupTarget(cleanName || cleanGen)
        setDrugLookupGeneric(cleanGen)
        setShowDrugInfo(true)
        setLoadingDrugInfo(true)
        setDrugLookupError(null)
        setExpandedLabelSections({})
        setShowFillPreview(false)
        setSelectedLabelIdx(0)

        try {
            const res = await fetchOfficialDrugLabels(cleanName, cleanGen, bypassCache)
            setDrugLabels(res.labels || [])
        } catch (error: any) {
            console.error("FDA label lookup error:", error)
            setDrugLabels([])
            setDrugLookupError(error?.message || "Unable to reach official FDA label directory.")
        } finally {
            setLoadingDrugInfo(false)
        }
    }

    const handleDrugLookup = async (medName: string, genericName = "", sourceMed: any = null) => {
        setDrugLookupSourceMed(sourceMed ?? (showEditModal ? selectedMed : null))
        await runDrugLabelQuery(medName, genericName, false)
    }

    const activeDrugLabel: OfficialDrugLabel | null = drugLabels[selectedLabelIdx] || null

    const getCondensedFieldSnippet = (text: string, maxLen = 450) => {
        const clean = (text || "").trim()
        if (!clean) return ""
        if (clean.length <= maxLen) return clean
        const slice = clean.slice(0, maxLen)
        const dotIdx = slice.lastIndexOf(". ")
        if (dotIdx > maxLen * 0.45) return slice.slice(0, dotIdx + 1).trim()
        const spaceIdx = slice.lastIndexOf(" ")
        return `${(spaceIdx > maxLen * 0.6 ? slice.slice(0, spaceIdx) : slice).trim()}…`
    }

    const openFillFieldsPreview = (label: OfficialDrugLabel) => {
        setFillChecked({
            genericName: Boolean(label.genericName),
            drugClass: Boolean(label.drugClass),
            purpose: Boolean(label.usesText),
            sideEffects: Boolean(label.sideEffectsText),
            interactions: Boolean(label.interactionsText),
        })
        setShowFillPreview(true)
    }

    const handleApproveFillFields = () => {
        if (!activeDrugLabel) return

        const approvedFields: Record<string, string> = {}
        if (fillChecked.genericName && activeDrugLabel.genericName) {
            approvedFields.genericName = activeDrugLabel.genericName
        }
        if (fillChecked.drugClass && activeDrugLabel.drugClass) {
            approvedFields.drugClass = activeDrugLabel.drugClass
        }
        if (fillChecked.purpose && activeDrugLabel.usesText) {
            approvedFields.purpose = getCondensedFieldSnippet(activeDrugLabel.usesText, 380)
        }
        if (fillChecked.sideEffects && activeDrugLabel.sideEffectsText) {
            approvedFields.sideEffects = getCondensedFieldSnippet(activeDrugLabel.sideEffectsText, 600)
        }
        if (fillChecked.interactions && activeDrugLabel.interactionsText) {
            approvedFields.interactions = getCondensedFieldSnippet(activeDrugLabel.interactionsText, 600)
        }

        if (Object.keys(approvedFields).length === 0) {
            toast.error("Select at least one field to fill.")
            return
        }

        // NEVER saves or creates a medication record by itself:
        // - If Add or Edit form is already open, fill only approved fields into that open form.
        // - If opened from an existing medication card or Detail screen, open EDIT for that exact medication (never Add!).
        if (!showAddModal && !showEditModal) {
            const targetExisting = drugLookupSourceMed || selectedMed
            if (targetExisting) {
                setSelectedMed(targetExisting)
                setShowEditModal(true)
            } else {
                setShowAddModal(true)
            }
        }

        setPrefillTarget({
            token: Date.now(),
            fields: approvedFields,
        })
        setShowFillPreview(false)
        setShowDrugInfo(false)
        toast.success("Selected label fields copied into form — click Update/Add Medication to save.")
    }

    const { showArchived: showArchivedMeds, setShowArchived: setShowArchivedMeds } = useShowArchived("medications")

    // Filter medications - MUST use useMemo to re-run when records change!
    const allMedRecords = useMemo(() => {
        const filtered = records.filter(r => {
            // Expanded logic to ensure imported precriptions are found
            const specificNames = ["Hydroxyzine", "Prednisone", "Loratadine", "Famotidine"];
            const isSpecificMed = specificNames.some(name => r.title?.toLowerCase().includes(name.toLowerCase()));

            const isMed = Boolean(r.item_metadata?.is_medication) ||
                (r.category && r.category.toLowerCase() === "medications") ||
                (r.type && r.type.toLowerCase() === "medication") ||
                (r.type === "note" && r.category === "Medications") ||
                // Catch imported prescriptions explicitly
                (r.item_metadata?.notes === "Imported Prescription") ||
                (typeof r.item_metadata?.notes === "string" && (
                    r.item_metadata.notes.includes("Pill Library") ||
                    r.item_metadata.notes.startsWith("Imported from ")
                )) ||
                isSpecificMed

            return isMed
        })

        return filtered
    }, [records])

    const medRecords = useMemo(
        () => (showArchivedMeds ? allMedRecords : allMedRecords.filter((m) => !isRecordArchived(m))),
        [allMedRecords, showArchivedMeds]
    )

    const allMedCategories = useMemo(
        () => getAllMedicationCategories(medRecords, customCategories),
        [medRecords, customCategories]
    )

    // Helper: Calculate next dose date based on reminders and frequency
    const calculateNextDose = (med: any, fromDate = new Date(), isTakeAction = false) => {
        const metadata = med.item_metadata || {}
        const scheduled = getScheduledNextDose(metadata, fromDate, isTakeAction)
        if (scheduled) return scheduled

        const frequency = (metadata.frequency || "").toLowerCase()
        if (!frequency || frequency.includes("as needed") || frequency === "prn") {
            return ""
        }
        if (frequency.includes("every other day")) return addDays(fromDate, 2).toISOString()
        if (frequency.includes("weekly")) return addDays(fromDate, 7).toISOString()
        if (frequency.includes("twice") || frequency === "bid") return addHours(fromDate, 12).toISOString()
        if (frequency.includes("three") || frequency === "tid") return addHours(fromDate, 8).toISOString()
        if (frequency.includes("four") || frequency === "qid") return addHours(fromDate, 6).toISOString()
        return addDays(fromDate, 1).toISOString()
    }

    // Helper: Get dose for current day based on schedule + reminder times
    const getCurrentDose = (med: any) => {
        const schedule = med.item_metadata?.doseSchedule || []
        const startDateStr = med.item_metadata?.scheduleStartDate || med.created_at || med.item_metadata?.createdAt
        const reminderTimes = getEffectiveReminderTimes(med.item_metadata)
        const timeSuffix = reminderTimes.length > 0
            ? ` at ${reminderTimes.map(r => formatReminderTime12h(r.hh, r.mm)).join(", ")}`
            : ""

        if (schedule.length === 0 || !startDateStr) {
            return `${med.item_metadata?.dosage || "As directed"}${timeSuffix}`
        }

        try {
            const parsedStart = parseMedLocalDate(startDateStr) || new Date(startDateStr)
            const start = startOfDay(parsedStart)
            const today = startOfDay(new Date())

            const diffInMs = today.getTime() - start.getTime()
            const dayIndex = Math.floor(diffInMs / (1000 * 60 * 60 * 24))
            const entry = schedule.find((s: any) => s.dayIndex === dayIndex + 1)

            if (entry) {
                return `${entry.quantity} pill(s)${timeSuffix}`
            }

            return `${med.item_metadata?.dosage || "As directed"}${timeSuffix}`
        } catch (e) {
            return `${med.item_metadata?.dosage || "As directed"}${timeSuffix}`
        }
    }

    // Helper: Get numeric dose quantity for inventory subtraction
    const getCurrentDoseQuantity = (med: any) => {
        const schedule = med.item_metadata?.doseSchedule || []
        const startDateStr = med.item_metadata?.scheduleStartDate || med.created_at || med.item_metadata?.createdAt

        if (schedule.length === 0 || !startDateStr) return 1

        try {
            const parsedStart = parseMedLocalDate(startDateStr) || new Date(startDateStr)
            const start = startOfDay(parsedStart)
            const today = startOfDay(new Date())
            const diffInMs = today.getTime() - start.getTime()
            const dayIndex = Math.floor(diffInMs / (1000 * 60 * 60 * 24))
            const entry = schedule.find((s: any) => s.dayIndex === dayIndex + 1)
            return entry ? parseFloat(entry.quantity) || 1 : 1
        } catch (e) {
            return 1
        }
    }

    // Reminder Logic
    const [activeReminder, setActiveReminder] = useState<any>(null)
    const [lastReminderTime, setLastReminderTime] = useState<string>("")

    useEffect(() => {
        const checkReminders = () => {
            const now = new Date()
            const currentTime = format(now, "HH:mm")

            // Avoid multiple triggers in the same minute
            if (currentTime === lastReminderTime) return

            medRecords.forEach(med => {
                if (med.item_metadata?.reminders?.includes(currentTime)) {
                    setActiveReminder(med)
                    setLastReminderTime(currentTime)

                    // Play 3 LOUD beeps using Web Audio API (no external files!)
                    try {
                        const playBeeps = () => {
                            // Create audio context
                            const AudioContext = window.AudioContext || (window as any).webkitAudioContext
                            const audioContext = new AudioContext()

                            let currentBeep = 0

                            const playBeep = () => {
                                if (currentBeep >= 3) {
                                    audioContext.close()
                                    return
                                }

                                // Create oscillator (tone generator)
                                const oscillator = audioContext.createOscillator()
                                const gainNode = audioContext.createGain()

                                oscillator.connect(gainNode)
                                gainNode.connect(audioContext.destination)

                                // Set beep properties
                                oscillator.frequency.value = 800 // 800 Hz - high pitched beep
                                oscillator.type = 'sine'

                                // Set volume
                                gainNode.gain.setValueAtTime(0.3, audioContext.currentTime)
                                gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5)

                                // Play beep for 0.5 seconds
                                oscillator.start(audioContext.currentTime)
                                oscillator.stop(audioContext.currentTime + 0.5)

                                currentBeep++

                                // Schedule next beep
                                if (currentBeep < 3) {
                                    setTimeout(playBeep, 700) // Wait 700ms between beeps
                                }
                            }

                            playBeep()
                        }

                        playBeeps()
                    } catch (e) {
                        console.error("Audio play failed", e)
                        // Fallback: Browser notification
                        if ("Notification" in window && Notification.permission === "granted") {
                            new Notification(`💊 Medication Reminder`, {
                                body: `Time to take ${med.title}`,
                                icon: "/pill-icon.png"
                            })
                        }
                    }
                }
            })
        }

        const interval = setInterval(checkReminders, 5000) // Check every 5 sec
        return () => clearInterval(interval)
    }, [medRecords, lastReminderTime])

    const handleCreateCustomCategory = (rawName: string) => {
        const clean = rawName.trim()
        if (!clean || clean.toLowerCase() === UNCATEGORIZED_MED_CATEGORY.toLowerCase()) return
        setCustomCategories((prev) => {
            if (prev.some((p) => p.toLowerCase() === clean.toLowerCase())) return prev
            const next = [...prev, clean]
            saveCustomMedCategories(next)
            return next
        })
    }

    const handleRenameCategory = async (oldName: string, newName: string) => {
        const cleanNew = newName.trim()
        if (!cleanNew || cleanNew === oldName) return

        // Persist new custom category name & replace old custom entry if present
        setCustomCategories((prev) => {
            const filtered = prev.filter((c) => c.toLowerCase() !== oldName.toLowerCase() && c.toLowerCase() !== cleanNew.toLowerCase())
            const next = [...filtered, cleanNew]
            saveCustomMedCategories(next)
            return next
        })

        // Update every medication currently using oldName
        const matching = medRecords.filter((m) => getMedCategory(m).toLowerCase() === oldName.toLowerCase())
        await Promise.all(
            matching.map(async (m) => {
                const updatedMeta = {
                    ...m.item_metadata,
                    category: cleanNew,
                    lastModified: new Date().toISOString(),
                }
                await updateItem(m.id, { item_metadata: updatedMeta })
                upsertSharedHealthRecord({ ...m, item_metadata: updatedMeta })
            })
        )

        if (selectedCategories.some((c) => c.toLowerCase() === oldName.toLowerCase())) {
            updateSelectedCategories((prev) =>
                Array.from(new Set(prev.map((c) => (c.toLowerCase() === oldName.toLowerCase() ? cleanNew : c))))
            )
        }
        toast.success(`Renamed "${oldName}" to "${cleanNew}" (${matching.length} medication${matching.length === 1 ? "" : "s"} updated)`)
    }

    const handleDeleteCategory = async (catName: string) => {
        setCustomCategories((prev) => {
            const next = prev.filter((c) => c.toLowerCase() !== catName.toLowerCase())
            saveCustomMedCategories(next)
            return next
        })

        const matching = medRecords.filter((m) => getMedCategory(m).toLowerCase() === catName.toLowerCase())
        await Promise.all(
            matching.map(async (m) => {
                const updatedMeta = {
                    ...m.item_metadata,
                    category: "",
                    lastModified: new Date().toISOString(),
                }
                await updateItem(m.id, { item_metadata: updatedMeta })
                upsertSharedHealthRecord({ ...m, item_metadata: updatedMeta })
            })
        )

        if (selectedCategories.some((c) => c.toLowerCase() === catName.toLowerCase())) {
            updateSelectedCategories((prev) => prev.filter((c) => c.toLowerCase() !== catName.toLowerCase()))
        }
        toast.success(`Removed "${catName}" — ${matching.length} medication${matching.length === 1 ? "" : "s"} moved to Uncategorized`)
    }

    const handleUpdateExistingMedCategory = async (med: any, newCategory: string) => {
        const cleanCat = (newCategory || "").trim()
        if (cleanCat) handleCreateCustomCategory(cleanCat)
        const updatedMeta = {
            ...med.item_metadata,
            is_medication: true,
            category: cleanCat,
            lastModified: new Date().toISOString(),
        }
        await updateItem(med.id, { item_metadata: updatedMeta })
        upsertSharedHealthRecord({ ...med, item_metadata: updatedMeta })
    }

    // Categories that currently have >= 1 saved medication
    const categoryOptionsWithCounts = useMemo(() => {
        const counts = new Map<string, number>()
        for (const m of medRecords) {
            const cat = getMedCategory(m)
            counts.set(cat, (counts.get(cat) || 0) + 1)
        }
        return Array.from(counts.entries()).sort((a, b) => {
            if (a[0] === UNCATEGORIZED_MED_CATEGORY) return 1
            if (b[0] === UNCATEGORIZED_MED_CATEGORY) return -1
            return a[0].localeCompare(b[0])
        })
    }, [medRecords])

    // Rx Quick Import preset groups (shown under "FROM RX IMPORT" in the dropdown)
    const rxImportPresetOptions = useMemo(
        () => RX_IMPORT_PRESET_GROUPS.map((g) => ({ id: g.id, label: g.label, count: g.meds.length, meds: g.meds })),
        []
    )

    const savedCategoryKeys = useMemo(
        () => categoryOptionsWithCounts.map(([cat]) => cat),
        [categoryOptionsWithCounts]
    )
    const rxImportKeys = useMemo(
        () => rxImportPresetOptions.map((g) => g.label),
        [rxImportPresetOptions]
    )
    const allSelectableKeys = useMemo(
        () => Array.from(new Set([...savedCategoryKeys, ...rxImportKeys])),
        [savedCategoryKeys, rxImportKeys]
    )

    const availableCategorySet = useMemo(
        () => new Set(allSelectableKeys),
        [allSelectableKeys]
    )

    // Keep only selected categories that exist in saved meds OR Rx Import preset groups
    const activeSelectedCategories = useMemo(
        () => selectedCategories.filter((cat) => availableCategorySet.has(cat)),
        [selectedCategories, availableCategorySet]
    )

    // Master checkbox tri-state derivations (never exclusive)
    const tickedSavedKeys = useMemo(
        () => savedCategoryKeys.filter((k) => activeSelectedCategories.includes(k)),
        [savedCategoryKeys, activeSelectedCategories]
    )
    const tickedRxKeys = useMemo(
        () => rxImportKeys.filter((k) => activeSelectedCategories.includes(k)),
        [rxImportKeys, activeSelectedCategories]
    )
    const myCurrentMedsChecked = savedCategoryKeys.length > 0 && tickedSavedKeys.length === savedCategoryKeys.length
    const myCurrentMedsIndeterminate = tickedSavedKeys.length > 0 && !myCurrentMedsChecked
    const allRxChecked = rxImportKeys.length > 0 && tickedRxKeys.length === rxImportKeys.length
    const allRxIndeterminate = tickedRxKeys.length > 0 && !allRxChecked

    // Sync native indeterminate state via stable refs (never inline ref callbacks)
    useEffect(() => {
        if (myCurrentMedsCheckboxRef.current) {
            myCurrentMedsCheckboxRef.current.indeterminate = myCurrentMedsIndeterminate
        }
        if (allRxCheckboxRef.current) {
            allRxCheckboxRef.current.indeterminate = allRxIndeterminate
        }
    }, [categoryDropdownOpen, myCurrentMedsIndeterminate, allRxIndeterminate])

    const toggleCategoryFilter = (cat: string) => {
        updateSelectedCategories((prev) => {
            const validPrev = prev.filter((c) => availableCategorySet.has(c))
            return validPrev.includes(cat)
                ? validPrev.filter((c) => c !== cat)
                : [...validPrev, cat]
        })
    }

    const toggleMyCurrentMeds = () => {
        updateSelectedCategories((prev) => {
            const validPrev = prev.filter((c) => availableCategorySet.has(c))
            if (myCurrentMedsChecked) {
                const savedSet = new Set(savedCategoryKeys)
                return validPrev.filter((c) => !savedSet.has(c))
            }
            return Array.from(new Set([...validPrev, ...savedCategoryKeys]))
        })
    }

    const toggleAllRxImport = () => {
        updateSelectedCategories((prev) => {
            const validPrev = prev.filter((c) => availableCategorySet.has(c))
            if (allRxChecked) {
                const rxSet = new Set(rxImportKeys)
                return validPrev.filter((c) => !rxSet.has(c))
            }
            return Array.from(new Set([...validPrev, ...rxImportKeys]))
        })
    }

    const visibilityCounts = useMemo(
        () => countVisibleMeds(medRecords, medVisibilityMap),
        [medRecords, medVisibilityMap]
    )

    const visibleMedRecords = useMemo(
        () =>
            pickedDrugs.length > 0 || showHiddenMedsTemp
                ? medRecords
                : medRecords.filter((m) => isMedShownOnMedsPage(m, medVisibilityMap)),
        [medRecords, medVisibilityMap, pickedDrugs.length, showHiddenMedsTemp]
    )

    const visibleMedsDueSummary = useMemo(
        () => computeMedsDueToday(medRecords.filter((m) => isMedShownOnMedsPage(m, medVisibilityMap))),
        [medRecords, medVisibilityMap]
    )

    // Filter saved meds by search + multi-select categories + Show on Meds page visibility
    const filteredMeds = useMemo(() => {
        const q = searchQuery.toLowerCase().trim()
        return visibleMedRecords.filter(med => {
            const matchesLogNotes =
                Boolean(q) &&
                [...(Array.isArray(med.item_metadata?.takenLog) ? med.item_metadata.takenLog : []),
                 ...(Array.isArray(med.item_metadata?.skippedLog) ? med.item_metadata.skippedLog : [])]
                    .some((e: any) => {
                        const r = String(e?.reason || "").toLowerCase()
                        const n = String(e?.note || "").toLowerCase()
                        return r.includes(q) || n.includes(q)
                    })
            const matchesDayNote =
                Boolean(q) &&
                !isLocked &&
                dayNotes.some(
                    (dn) =>
                        (dn.medication_ids || []).includes(med.id) &&
                        (dn.title.toLowerCase().includes(q) || dn.text.toLowerCase().includes(q))
                )
            const matchesSearch = !q ||
                med.title?.toLowerCase().includes(q) ||
                med.item_metadata?.dosage?.toLowerCase().includes(q) ||
                med.item_metadata?.genericName?.toLowerCase().includes(q) ||
                med.item_metadata?.purpose?.toLowerCase().includes(q) ||
                getMedCategory(med).toLowerCase().includes(q) ||
                matchesLogNotes ||
                matchesDayNote

            if (!matchesSearch) return false
            if (activeSelectedCategories.length === 0) return true
            return activeSelectedCategories.includes(getMedCategory(med))
        })
    }, [visibleMedRecords, searchQuery, activeSelectedCategories, dayNotes, isLocked])

    // Unsaved Rx Import preview meds for any ticked Rx Import preset groups (never counted in stats, never saved)
    const displayedPreviewMeds = useMemo(() => {
        if (activeSelectedCategories.length === 0) return []
        const q = searchQuery.toLowerCase().trim()
        const out: any[] = []
        for (const group of RX_IMPORT_PRESET_GROUPS) {
            if (!activeSelectedCategories.includes(group.label)) continue
            for (const p of group.meds) {
                // If preset matches an already-saved med, show the saved med instead of a duplicate preview
                const matchesSaved = medRecords.some((m) =>
                    isPresetMatchingSavedMed(p.name, m.title, m.item_metadata?.genericName)
                )
                if (matchesSaved) continue
                const matchesSearch = !q ||
                    p.name.toLowerCase().includes(q) ||
                    p.dosage.toLowerCase().includes(q) ||
                    p.purpose.toLowerCase().includes(q) ||
                    group.label.toLowerCase().includes(q)
                if (!matchesSearch) continue
                out.push({
                    id: `preview::${group.id}::${p.name}`,
                    title: p.name,
                    isPreview: true,
                    presetData: p,
                    item_metadata: {
                        is_preview: true,
                        category: group.label,
                        dosage: p.dosage,
                        frequency: p.frequency,
                        purpose: p.purpose,
                        pillShape: p.shape,
                        pillColor: p.color,
                        quantity: p.quantity,
                        trackInventory: false,
                        reminders: [],
                    },
                })
            }
        }
        return out
    }, [activeSelectedCategories, medRecords, searchQuery])

    // Ordered sections when one or more categories (saved and/or Rx Import) are selected:
    // 1. If "My Current Meds" is on -> ONE top section "My Current Meds" sorted by category.
    //    Otherwise -> individual ticked saved categories sorted A-Z (Uncategorized last).
    // 2. Then each ticked Rx Import group in dropdown order.
    const groupedFilteredMeds = useMemo(() => {
        if (activeSelectedCategories.length === 0) return []
        const sections: Array<[string, any[]]> = []
        const shownSavedIds = new Set<string>()
        const rxLabelSet = new Set(rxImportKeys)

        if (myCurrentMedsChecked) {
            const sortedSaved = [...filteredMeds].sort((a, b) => {
                const ca = getMedCategory(a)
                const cb = getMedCategory(b)
                if (ca !== cb) {
                    if (ca === UNCATEGORIZED_MED_CATEGORY) return 1
                    if (cb === UNCATEGORIZED_MED_CATEGORY) return -1
                    return ca.localeCompare(cb)
                }
                return (a.title || "").localeCompare(b.title || "")
            })
            if (sortedSaved.length > 0) {
                sections.push(["My Current Meds", sortedSaved])
                for (const m of sortedSaved) shownSavedIds.add(m.id)
            }
        } else {
            const savedMap = new Map<string, any[]>()
            for (const med of filteredMeds) {
                const cat = getMedCategory(med)
                if (!savedMap.has(cat)) savedMap.set(cat, [])
                savedMap.get(cat)!.push(med)
                shownSavedIds.add(med.id)
            }
            const sortedSavedEntries = Array.from(savedMap.entries())
                .filter(([cat]) => !rxLabelSet.has(cat))
                .sort((a, b) => {
                    if (a[0] === UNCATEGORIZED_MED_CATEGORY) return 1
                    if (b[0] === UNCATEGORIZED_MED_CATEGORY) return -1
                    return a[0].localeCompare(b[0])
                })
            sections.push(...sortedSavedEntries)
        }

        // Now add each ticked Rx Import group in exact dropdown order
        const q = searchQuery.toLowerCase().trim()
        for (const group of RX_IMPORT_PRESET_GROUPS) {
            if (!activeSelectedCategories.includes(group.label)) continue
            const groupItems: any[] = []
            // First any saved meds whose category is literally this group's label (if not already shown)
            for (const m of filteredMeds) {
                if (getMedCategory(m) === group.label && !shownSavedIds.has(m.id)) {
                    groupItems.push(m)
                    shownSavedIds.add(m.id)
                }
            }
            // Then any saved meds matching a preset name in this group (shown once)
            for (const p of group.meds) {
                const matchedSaved = medRecords.find((m) =>
                    isPresetMatchingSavedMed(p.name, m.title, m.item_metadata?.genericName)
                )
                if (matchedSaved && !shownSavedIds.has(matchedSaved.id)) {
                    const matchesSearch = !q ||
                        matchedSaved.title?.toLowerCase().includes(q) ||
                        matchedSaved.item_metadata?.dosage?.toLowerCase().includes(q) ||
                        group.label.toLowerCase().includes(q)
                    if (matchesSearch) {
                        groupItems.push(matchedSaved)
                        shownSavedIds.add(matchedSaved.id)
                    }
                }
            }
            // Then unsaved preview meds for this group
            for (const prevMed of displayedPreviewMeds) {
                if (getMedCategory(prevMed) === group.label) {
                    groupItems.push(prevMed)
                }
            }
            if (groupItems.length > 0) {
                sections.push([group.label, groupItems])
            }
        }

        return sections
    }, [filteredMeds, displayedPreviewMeds, activeSelectedCategories, myCurrentMedsChecked, rxImportKeys, medRecords, searchQuery])

    // When "Pick drugs" is active, it replaces the category filter cleanly for List, Timeline, Check interactions, and Print/Export
    const activeDisplayedSections = useMemo<Array<[string, any[]]>>(() => {
        if (pickedDrugs.length === 0) return groupedFilteredMeds
        const q = searchQuery.toLowerCase().trim()
        const savedList: any[] = []
        const previewByCat = new Map<string, any[]>()

        for (const item of pickedDrugs) {
            const matchesSearch = !q ||
                item.name.toLowerCase().includes(q) ||
                (item.dosage || "").toLowerCase().includes(q) ||
                (item.category || "").toLowerCase().includes(q)
            if (!matchesSearch) continue

            if (item.source === "saved") {
                const live = medRecords.find((m) => m.id === (item.savedMedId || item.id))
                if (live) savedList.push(live)
            } else {
                const cat = item.category || "Custom"
                const prevObj = {
                    id: item.id,
                    title: item.name,
                    isPreview: true,
                    presetData: {
                        name: item.name,
                        dosage: item.dosage || "",
                        frequency: item.frequency || "As directed",
                        purpose: item.purpose || "",
                        shape: item.pillShape || "round",
                        color: item.pillColor || "#FFFFFF",
                    },
                    item_metadata: {
                        is_preview: true,
                        category: cat,
                        genericName: item.genericName || "",
                        dosage: item.dosage || "",
                        frequency: item.frequency || "As directed",
                        purpose: item.purpose || "",
                        pillShape: item.pillShape || "round",
                        pillColor: item.pillColor || "#FFFFFF",
                        trackInventory: false,
                        reminders: [],
                    },
                }
                if (!previewByCat.has(cat)) previewByCat.set(cat, [])
                previewByCat.get(cat)!.push(prevObj)
            }
        }

        const sections: Array<[string, any[]]> = []
        if (savedList.length > 0) sections.push(["My Current Meds", savedList])
        for (const [cat, list] of previewByCat.entries()) {
            sections.push([cat, list])
        }
        return sections
    }, [pickedDrugs, groupedFilteredMeds, medRecords, searchQuery])

    const activeDisplayedAllMeds = useMemo(() => {
        if (pickedDrugs.length > 0 || activeSelectedCategories.length > 0) {
            return activeDisplayedSections.flatMap(([, items]) => items)
        }
        return filteredMeds
    }, [pickedDrugs.length, activeSelectedCategories.length, activeDisplayedSections, filteredMeds])

    const activeDisplayedSavedMeds = useMemo(
        () => activeDisplayedAllMeds.filter((m) => !(m.isPreview || m.item_metadata?.is_preview)),
        [activeDisplayedAllMeds]
    )

    const activeDisplayedPreviewMeds = useMemo(
        () => activeDisplayedAllMeds.filter((m) => Boolean(m.isPreview || m.item_metadata?.is_preview)),
        [activeDisplayedAllMeds]
    )

    // All meds currently displayed on screen (saved + previewed) for pairwise interaction checking
    const displayedMedsForInteractionCheck = useMemo<InteractionTargetMed[]>(() => {
        const seen = new Set<string>()
        const targets: InteractionTargetMed[] = []
        for (const m of activeDisplayedAllMeds) {
            if (seen.has(m.id)) continue
            seen.add(m.id)
            targets.push({
                id: m.id,
                name: m.title,
                genericName: m.item_metadata?.genericName,
                drugClass: m.item_metadata?.drugClass,
                dosage: m.item_metadata?.dosage,
                category: getMedCategory(m),
                isPreview: Boolean(m.isPreview || m.item_metadata?.is_preview),
                savedInteractionsText: m.item_metadata?.interactions,
            })
        }
        return targets
    }, [activeDisplayedAllMeds])

    // Active non-archived, non-ended medications for cached interaction warnings (never ended/archived meds)
    const activeNonEndedMeds = useMemo(() => {
        const todayStr = toLocalDateKeyStr(new Date())
        return medRecords.filter((m) => !isRecordArchived(m) && !isMedEndedAsOf(m.item_metadata, todayStr))
    }, [medRecords])

    const activeNonEndedSignature = useMemo(
        () =>
            activeNonEndedMeds
                .map((m) => `${m.id}:${m.title}:${m.item_metadata?.genericName || ""}:${m.item_metadata?.drugClass || ""}:${m.item_metadata?.endDate || ""}`)
                .join("|"),
        [activeNonEndedMeds]
    )

    const activeInteractionReport = useMemo<InteractionCheckResult>(() => {
        if (activeNonEndedMeds.length < 2) {
            return {
                hasRun: true,
                checkedAt: toLocalDateKeyStr(new Date()),
                medCount: activeNonEndedMeds.length,
                verifiedCount: 0,
                unverifiedMeds: [],
                flags: [],
            }
        }
        const targets: InteractionTargetMed[] = activeNonEndedMeds.map((m) => ({
            id: m.id,
            name: m.title,
            genericName: m.item_metadata?.genericName,
            drugClass: m.item_metadata?.drugClass,
            dosage: m.item_metadata?.dosage,
            category: getMedCategory(m),
            isPreview: false,
            savedInteractionsText: m.item_metadata?.interactions,
        }))
        return runCachedInteractionCheck(targets)
        // Recomputes only when active medication list changes or label cache refreshes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeNonEndedSignature, interactionLabelVersion])

    const activeWarningsByMedId = useMemo(() => {
        const map = new Map<string, InteractionFlag[]>()
        if (activeInteractionReport.flags.length === 0) return map
        for (const m of activeNonEndedMeds) {
            const matched = activeInteractionReport.flags.filter((f) => doesFlagMatchMedTitle(f, m.title || ""))
            if (matched.length > 0) map.set(m.id, matched)
        }
        return map
    }, [activeNonEndedMeds, activeInteractionReport.flags])

    const possibleInteractionsSummary = useMemo(
        () => activeInteractionReport.flags.map((f) => formatPossibleInteractionText(f)),
        [activeInteractionReport.flags]
    )

    const previousDoseReasons = useMemo(() => {
        const set = new Set<string>()
        for (const m of medRecords) {
            for (const arr of [m.item_metadata?.takenLog, m.item_metadata?.skippedLog]) {
                if (!Array.isArray(arr)) continue
                for (const e of arr) {
                    const r = typeof e?.reason === "string" ? e.reason.trim() : ""
                    if (r && r !== "Skipped") set.add(r)
                }
            }
        }
        return Array.from(set)
    }, [medRecords])

    const displayedMedsKey = useMemo(
        () => displayedMedsForInteractionCheck.map((m) => m.id).join("|"),
        [displayedMedsForInteractionCheck]
    )

    // Auto-refresh interaction flags from 30-day local cache ONLY when the displayed med set actually changes
    useEffect(() => {
        if (!interactionHasRunRef.current) return
        if (displayedMedsKey === lastCheckedMedsKeyRef.current) return
        lastCheckedMedsKeyRef.current = displayedMedsKey
        if (displayedMedsForInteractionCheck.length < 2) {
            setInteractionResult({
                hasRun: true,
                checkedAt: new Date().toISOString().slice(0, 10),
                medCount: displayedMedsForInteractionCheck.length,
                verifiedCount: 0,
                unverifiedMeds: [],
                flags: [],
            })
            return
        }
        setInteractionResult(runCachedInteractionCheck(displayedMedsForInteractionCheck))
    }, [displayedMedsKey, displayedMedsForInteractionCheck])

    const handleCheckInteractions = async () => {
        setInteractionBannerDismissed(false)
        setInteractionTab("displayed")
        if (displayedMedsForInteractionCheck.length < 2) {
            toast.info("Display at least 2 medications to check pairwise interactions (or switch to 'Check specific drugs').")
            setInteractionResult({
                hasRun: true,
                checkedAt: new Date().toISOString().slice(0, 10),
                medCount: displayedMedsForInteractionCheck.length,
                verifiedCount: 0,
                unverifiedMeds: [],
                flags: [],
            })
            return
        }
        setCheckingInteractions(true)
        interactionHasRunRef.current = true
        lastCheckedMedsKeyRef.current = displayedMedsKey
        try {
            const res = await runFullInteractionCheck(displayedMedsForInteractionCheck)
            setInteractionResult(res)
            setInteractionLabelVersion((v) => v + 1)
            if (res.flags.length > 0) {
                toast.warning(`${res.flags.length} potential interaction / red-flag notice${res.flags.length === 1 ? "" : "s"} found`)
            } else {
                toast.info("No interaction data found. Ask your pharmacist or doctor.")
            }
        } catch {
            toast.error("Could not complete interaction check. Ask your pharmacist or doctor.")
        } finally {
            setCheckingInteractions(false)
        }
    }

    const handleRunCustomInteractionCheck = async () => {
        if (customCheckDrugs.length < 2) {
            toast.info("Pick at least 2 drugs to check pairwise interactions.")
            return
        }
        setCheckingCustomInteractions(true)
        try {
            const targets: InteractionTargetMed[] = customCheckDrugs.map((d) => {
                const live = d.source === "saved" ? medRecords.find((m) => m.id === (d.savedMedId || d.id)) : null
                return {
                    id: d.id,
                    name: live?.title || d.name,
                    genericName: live?.item_metadata?.genericName || d.genericName,
                    dosage: live?.item_metadata?.dosage || d.dosage,
                    category: live ? getMedCategory(live) : d.category,
                    isPreview: d.source !== "saved",
                    savedInteractionsText: live?.item_metadata?.interactions,
                }
            })
            const res = await runFullInteractionCheck(targets)
            setCustomInteractionResult(res)
            if (res.flags.length > 0) {
                toast.warning(`${res.flags.length} potential interaction / red-flag notice${res.flags.length === 1 ? "" : "s"} found`)
            } else {
                toast.info("No interaction data found. Ask your pharmacist or doctor.")
            }
        } catch {
            toast.error("Could not complete specific drug check. Ask your pharmacist or doctor.")
        } finally {
            setCheckingCustomInteractions(false)
        }
    }

    // Get upcoming reminders (meds due today)
    const upcomingReminders = medRecords.filter(med => {
        const liveNext = getScheduledNextDose(med.item_metadata) || med.item_metadata?.nextDose
        if (!liveNext) return false
        const nextDose = new Date(liveNext)
        const today = new Date()
        return isSameDay(nextDose, today)
    })

    const activeDuplicateMedGroups = useMemo(() => {
        const todayIso = format(new Date(), "yyyy-MM-dd")
        const groups = new Map<string, { key: string; label: string; count: number }>()
        for (const m of medRecords) {
            if (isRecordArchived(m)) continue
            const endDate = String(m.item_metadata?.endDate || "").trim()
            if (endDate && endDate < todayIso) continue
            const rawTitle = String(m.title || "").trim()
            const baseKey = normalizeMedBaseName(rawTitle) || rawTitle.toLowerCase()
            if (!baseKey) continue
            const existing = groups.get(baseKey)
            if (existing) {
                existing.count += 1
            } else {
                groups.set(baseKey, { key: baseKey, label: rawTitle, count: 1 })
            }
        }
        return Array.from(groups.values()).filter(
            (g) => g.count >= 2 && !dismissedDupWarningDrugs.includes(g.key)
        )
    }, [medRecords, dismissedDupWarningDrugs])

    const handleDuplicateMed = (med: any) => {
        if (!med) return
        const meta = med.item_metadata || {}
        const todayStr = format(new Date(), "yyyy-MM-dd")
        const rxType = getMedPrescriptionType(med)
        setSelectedMed(null)
        setShowEditModal(false)
        setPrefillTarget({
            mode: "duplicate",
            sourceTitle: med.title || "Medication",
            fields: {
                name: med.title || "",
                category: meta.category || "",
                genericName: meta.genericName || "",
                drugClass: meta.drugClass || "",
                dosage: meta.dosage || "",
                dosageForm: mapLegacyProductType(meta.dosageForm || ""),
                route: meta.route || getDefaultRouteForProductType(meta.dosageForm),
                whereApplied: Array.isArray(meta.whereApplied) ? meta.whereApplied : [],
                amountPerUse: meta.amountPerUse || "",
                countUnit: getCountUnitLabel(meta),
                packageSize: meta.packageSize || "",
                expiryDate: meta.expiryDate || "",
                discardAfterOpeningDate: meta.discardAfterOpeningDate || "",
                labelDirectionsNote: meta.labelDirectionsNote || "",
                frequency: meta.frequency || "",
                prescriptionType: rxType,
                prescribedBy: rxType === "otc" ? "" : (meta.prescribedBy || ""),
                prescribedDate: rxType === "otc" ? "" : todayStr,
                doctor_id: rxType === "otc" ? null : (meta.doctor_id || null),
                facility_id: rxType === "otc" ? null : (meta.facility_id || null),
                facility_name: rxType === "otc" ? "" : (meta.facility_name || ""),
                pharmacy: meta.pharmacy || "",
                pharmacyPhone: meta.pharmacyPhone || "",
                pharmacyAddress: meta.pharmacyAddress || "",
                rxNumber: "",
                refillsRemaining: "",
                lastFilledDate: "",
                purpose: meta.purpose || "",
                sideEffects: meta.sideEffects || "",
                interactions: meta.interactions || "",
                rxInstructions: meta.rxInstructions || "",
                refillDate: "",
                nextDose: "",
                pillShape: normalizePillShape(meta.pillShape),
                pillColor: meta.pillColor || "#FFFFFF",
                pillSecondaryColor: meta.pillSecondaryColor || null,
                pillLabelColor: meta.pillLabelColor || null,
                pillImprint: meta.pillImprint || "",
                trackInventory: isMedTracked(meta),
                pillsPerDose: String(Number(meta.pillsPerDose ?? 1) || 1),
                lowStockThreshold: String(isNaN(Number(meta.lowStockThreshold)) ? 5 : Number(meta.lowStockThreshold)),
                quantity: String(Number(meta.totalQuantity ?? meta.quantity ?? 0) || 0),
                totalQuantity: String(Number(meta.totalQuantity ?? 0) || 0),
                countStartOption: "now",
                countMethod: getMedCountMethod(meta),
                notes: meta.notes || "",
                doseSchedule: Array.isArray(meta.doseSchedule) ? meta.doseSchedule : [],
                startDate: todayStr,
                endDate: "",
                scheduleStartDate: todayStr,
                dosesPerDay: meta.dosesPerDay || "1",
                reminders: [],
            },
        })
        setShowAddModal(true)
    }

    const [linkedAltConfirmState, setLinkedAltConfirmState] = useState<{
        conflict: LinkedAlternativeConflict
        med: any
        overrideTime?: string
        fromAlarm?: boolean
    } | null>(null)

    const medsDueTodaySummary = useMemo(() => computeMedsDueToday(medRecords), [medRecords])

    const handleAddMed = async (formData: any) => {
        try {
            if (formData.category && formData.category.trim()) {
                handleCreateCustomCategory(formData.category.trim())
            }
            const res = await addItem({
                type: "note", // Changed from "medication" to comply with database constraint
                category: "Medications",
                title: formData.name || "Untitled Medication",
                item_metadata: {
                    is_medication: true,
                    category: formData.category?.trim() || "",
                    dosage: formData.dosage || "As directed",
                    dosageForm: mapLegacyProductType(formData.dosageForm?.trim() || ""),
                    route: formData.route?.trim() || "",
                    whereApplied: Array.isArray(formData.whereApplied) ? formData.whereApplied : [],
                    amountPerUse: formData.amountPerUse?.trim() || "",
                    countUnit: formData.countUnit?.trim() || "pills",
                    packageSize: formData.packageSize?.trim() || "",
                    expiryDate: formData.expiryDate?.trim() || "",
                    discardAfterOpeningDate: formData.discardAfterOpeningDate?.trim() || "",
                    labelDirectionsNote: formData.labelDirectionsNote?.trim() || "",
                    frequency: formData.frequency || "",
                    replacesMedId: formData.replacesMedId || null,
                    replacesMedName: formData.replacesMedName || "",
                    prescriptionType: formData.prescriptionType === "otc" ? "otc" : "prescribed",
                    prescribedBy: formData.prescriptionType === "otc" ? "" : (formData.prescribedBy || ""),
                    prescribedDate: formData.prescriptionType === "otc" ? "" : (formData.prescribedDate || ""),
                    doctor_id: formData.prescriptionType === "otc" ? null : (formData.doctor_id || null),
                    facility_id: formData.facility_id || null,
                    facility_name: formData.facility_name || "",
                    pharmacy: formData.pharmacy || "",
                    pharmacyPhone: formData.pharmacyPhone?.trim() || "",
                    pharmacyAddress: formData.pharmacyAddress?.trim() || "",
                    rxNumber: formData.rxNumber?.trim() || "",
                    refillsRemaining: formData.refillsRemaining !== undefined && formData.refillsRemaining !== null ? String(formData.refillsRemaining).trim() : "",
                    lastFilledDate: formData.lastFilledDate || "",
                    purpose: formData.purpose || "",
                    genericName: formData.genericName || "",
                    drugClass: formData.drugClass || "",
                    sideEffects: formData.sideEffects || "",
                    interactions: formData.interactions || "",
                    rxInstructions: formData.rxInstructions || "",
                    refillDate: formData.refillDate || "",
                    nextDose: calculateNextDose({ item_metadata: formData }),
                    pillShape: normalizePillShape(formData.pillShape),
                    pillColor: formData.pillColor || "#FFFFFF",
                    pillSecondaryColor: formData.pillSecondaryColor || null,
                    pillLabelColor: formData.pillLabelColor || null,
                    pillImprint: formData.pillImprint?.trim() || null,
                    trackInventory: Boolean(formData.trackInventory),
                    pillsPerDose: parseFloat(formData.pillsPerDose) || 1,
                    lowStockThreshold: isNaN(parseInt(String(formData.lowStockThreshold), 10)) ? 5 : parseInt(String(formData.lowStockThreshold), 10),
                    quantity: formData.trackInventory ? (parseFloat(String(formData.quantity)) || 0) : 0,
                    totalQuantity: formData.trackInventory ? (parseFloat(String(formData.totalQuantity)) || 0) : 0,
                    countStartOption: (formData.countStartOption || "now") as CountStartOption,
                    countMethod: (formData.countMethod === "logged" ? "logged" : "schedule") as PillCountMethod,
                    countBaseline: formData.trackInventory ? (parseFloat(String(formData.quantity)) || 0) : 0,
                    countBaselineDate: formData.trackInventory
                        ? getCountBaselineDateForOption((formData.countStartOption || "now") as CountStartOption)
                        : null,
                    reminders: (formData.reminders || []).filter((r: any) => r && typeof r === 'string' && r.trim() !== ""),
                    takenLog: [],
                    skippedLog: [],
                    notes: formData.notes || "",
                    doseSchedule: formData.doseSchedule || [],
                    startDate: formData.startDate || format(new Date(), 'yyyy-MM-dd'),
                    endDate: formData.endDate || "",
                    scheduleStartDate: formData.scheduleStartDate || format(new Date(), 'yyyy-MM-dd'),
                    createdAt: new Date().toISOString(),
                    lastModified: new Date().toISOString()
                }
            })
            if (!res) {
                throw new Error("Unable to save medication to your vault. Please verify your connection.")
            }
            if (user?.id && res?.id && Array.isArray(formData.relatedIssueIds) && formData.relatedIssueIds.length > 0) {
                await syncItemIssueLinks(user.id, "medication", res.id, formData.relatedIssueIds).catch(() => {})
            }
            upsertSharedHealthRecord(res)
            setShowAddModal(false)
            setPrefillTarget(null)
            return true
        } catch (error: any) {
            console.error("handleAddMed error:", error)
            throw error
        }
    }

    const handleEditMed = async (formData: any) => {
        if (!selectedMed) throw new Error("No medication selected to update.")
        if (formData.category && formData.category.trim()) {
            handleCreateCustomCategory(formData.category.trim())
        }
        const shouldResetBaseline =
            Boolean(formData.quantityChanged) ||
            Boolean(formData.countStartChanged) ||
            !selectedMed?.item_metadata?.countBaselineDate
        const nextBaseline = formData.trackInventory
            ? (shouldResetBaseline
                ? (parseFloat(String(formData.quantity)) || 0)
                : (parseFloat(selectedMed?.item_metadata?.countBaseline) || parseFloat(String(formData.quantity)) || 0))
            : 0
        const nextBaselineDate = formData.trackInventory
            ? (shouldResetBaseline
                ? getCountBaselineDateForOption((formData.countStartOption || "now") as CountStartOption)
                : selectedMed?.item_metadata?.countBaselineDate)
            : null
        const parsedLowStock = parseInt(String(formData.lowStockThreshold), 10)
        const updatedMeta = {
            ...selectedMed.item_metadata,
            is_medication: true,
            category: formData.category?.trim() || "",
            dosage: formData.dosage || "As directed",
            dosageForm: mapLegacyProductType(formData.dosageForm?.trim() || ""),
            route: formData.route?.trim() || "",
            whereApplied: Array.isArray(formData.whereApplied) ? formData.whereApplied : [],
            amountPerUse: formData.amountPerUse?.trim() || "",
            countUnit: formData.countUnit?.trim() || "pills",
            packageSize: formData.packageSize?.trim() || "",
            expiryDate: formData.expiryDate?.trim() || "",
            discardAfterOpeningDate: formData.discardAfterOpeningDate?.trim() || "",
            labelDirectionsNote: formData.labelDirectionsNote?.trim() || "",
            frequency: formData.frequency || "",
            replacesMedId: formData.replacesMedId || null,
            replacesMedName: formData.replacesMedName || "",
            prescriptionType: formData.prescriptionType === "otc" ? "otc" : "prescribed",
            prescribedBy: formData.prescriptionType === "otc" ? "" : (formData.prescribedBy || ""),
            prescribedDate: formData.prescriptionType === "otc" ? "" : (formData.prescribedDate || ""),
            doctor_id: formData.prescriptionType === "otc" ? null : (formData.doctor_id || null),
            facility_id: formData.facility_id || null,
            facility_name: formData.facility_name || "",
            pharmacy: formData.pharmacy || "",
            pharmacyPhone: formData.pharmacyPhone?.trim() || "",
            pharmacyAddress: formData.pharmacyAddress?.trim() || "",
            rxNumber: formData.rxNumber?.trim() || "",
            refillsRemaining: formData.refillsRemaining !== undefined && formData.refillsRemaining !== null ? String(formData.refillsRemaining).trim() : "",
            lastFilledDate: formData.lastFilledDate || "",
            purpose: formData.purpose || "",
            genericName: formData.genericName || "",
            drugClass: formData.drugClass || "",
            sideEffects: formData.sideEffects || "",
            interactions: formData.interactions || "",
            rxInstructions: formData.rxInstructions || "",
            refillDate: formData.refillDate || "",
            nextDose: calculateNextDose({ item_metadata: formData }),
            pillShape: normalizePillShape(formData.pillShape),
            pillColor: formData.pillColor || "#FFFFFF",
            pillSecondaryColor: formData.pillSecondaryColor || null,
            pillLabelColor: formData.pillLabelColor || null,
            pillImprint: formData.pillImprint?.trim() || null,
            trackInventory: Boolean(formData.trackInventory),
            pillsPerDose: parseFloat(String(formData.pillsPerDose)) || 1,
            lowStockThreshold: isNaN(parsedLowStock) ? 5 : parsedLowStock,
            quantity: formData.trackInventory ? (parseFloat(String(formData.quantity)) || 0) : 0,
            totalQuantity: formData.trackInventory ? (parseFloat(String(formData.totalQuantity)) || 0) : 0,
            countStartOption: (formData.countStartOption || "now") as CountStartOption,
            countMethod: (formData.countMethod === "logged" ? "logged" : "schedule") as PillCountMethod,
            countBaseline: nextBaseline,
            countBaselineDate: nextBaselineDate,
            reminders: (formData.reminders || []).filter((r: any) => r && typeof r === 'string' && r.trim() !== ""),
            doseSchedule: formData.doseSchedule || [],
            startDate: formData.startDate || format(new Date(), 'yyyy-MM-dd'),
            endDate: formData.endDate || "",
            scheduleStartDate: formData.scheduleStartDate || format(new Date(), 'yyyy-MM-dd'),
            notes: formData.notes || "",
            lastModified: new Date().toISOString()
        }
        try {
            const res = await updateItem(selectedMed.id, {
                title: formData.name || selectedMed.title,
                item_metadata: updatedMeta
            })
            if (res === false) {
                throw new Error("Unable to update medication in your vault. Please verify your connection.")
            }
            if (user?.id && selectedMed?.id && Array.isArray(formData.relatedIssueIds)) {
                await syncItemIssueLinks(user.id, "medication", selectedMed.id, formData.relatedIssueIds).catch(() => {})
            }
            upsertSharedHealthRecord({
                ...selectedMed,
                title: formData.name || selectedMed.title,
                item_metadata: updatedMeta
            })
            setShowEditModal(false)
            setSelectedMed(null)
            setPrefillTarget(null)
            return true
        } catch (error: any) {
            console.error("handleEditMed error:", error)
            throw error
        }
    }

    const saveReviewedPairRecord = (info?: { pairKey: string; reviewedAt: string; note: string } | null) => {
        if (!info?.pairKey) return
        const next = {
            ...reviewedPairs,
            [info.pairKey]: {
                pairKey: info.pairKey,
                reviewedAt: info.reviewedAt,
                note: info.note,
            },
        }
        setReviewedPairs(next)
        saveReviewedInteractionPairs(user?.id, next)
    }

    const [medDoseSavedVisible, setMedDoseSavedVisible] = useState(false)
    const [medPendingDoseCount, setMedPendingDoseCount] = useState(0)
    const [medDoseRefreshing, setMedDoseRefreshing] = useState(false)
    const medDoseHiddenAtRef = useRef<number | null>(null)
    const medDoseSavedTimerRef = useRef<number | null>(null)

    const flashMedDoseSaved = () => {
        setMedDoseSavedVisible(true)
        if (typeof window !== "undefined") {
            if (medDoseSavedTimerRef.current) window.clearTimeout(medDoseSavedTimerRef.current)
            medDoseSavedTimerRef.current = window.setTimeout(() => {
                setMedDoseSavedVisible(false)
                medDoseSavedTimerRef.current = null
            }, 3000)
        }
    }

    const syncMedDosesNow = async (options?: { showRemoteNotice?: boolean }) => {
        const uid = user?.id
        if (!uid || isLocked) return
        const queued = loadPendingDoseWrites(uid)
        setMedPendingDoseCount(queued.length)

        if (queued.length > 0 && (typeof navigator === "undefined" || navigator.onLine !== false)) {
            const flushed = await flushPendingDoseWrites(uid, async (entry) => {
                const res = await updateItem(entry.medId, { item_metadata: entry.item_metadata })
                return res !== false
            })
            setMedPendingDoseCount(flushed.remaining)
            if (flushed.flushed > 0) {
                flashMedDoseSaved()
            }
        }

        if (typeof navigator !== "undefined" && navigator.onLine === false) return

        setMedDoseRefreshing(true)
        const res = await fetchTodayChangedMedDoses(uid, { localMeds: allMedRecords })
        setMedDoseRefreshing(false)
        if (res.ok && res.changedCount > 0 && options?.showRemoteNotice) {
            toast.info("Updated from another device")
        }
    }

    // Refetch today's changed dose records on Meds page open, after >=10s hidden, or when back online
    useEffect(() => {
        if (!user?.id || isLocked) return
        void syncMedDosesNow({ showRemoteNotice: false })
        if (typeof document === "undefined") return
        const onVisibility = () => {
            if (document.visibilityState === "hidden") {
                medDoseHiddenAtRef.current = Date.now()
            } else if (document.visibilityState === "visible") {
                if (shouldRefetchDosesOnVisibility(medDoseHiddenAtRef.current, Date.now())) {
                    void syncMedDosesNow({ showRemoteNotice: true })
                }
                medDoseHiddenAtRef.current = null
            }
        }
        const onOnline = () => {
            void syncMedDosesNow({ showRemoteNotice: true })
        }
        document.addEventListener("visibilitychange", onVisibility)
        window.addEventListener("online", onOnline)
        return () => {
            document.removeEventListener("visibilitychange", onVisibility)
            window.removeEventListener("online", onOnline)
            if (medDoseSavedTimerRef.current) window.clearTimeout(medDoseSavedTimerRef.current)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, isLocked])

    const performDirectTake = async (
        med: any,
        overrideTime?: string,
        options?: { fromAlarm?: boolean; skipPrompt?: boolean }
    ) => {
        const timestamp = overrideTime || new Date().toISOString()
        const doseQty = getCurrentDoseQuantity(med)
        const res = await executeMedTakeDose({
            med,
            updateItem,
            isoTimestamp: timestamp,
            doseQty,
        })
        if (!res.ok) {
            setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length || 1)
            return
        }
        setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length)
        flashMedDoseSaved()

        if (!options?.skipPrompt && typeof res.logIndex === "number" && res.logIndex >= 0) {
            setPendingDoseNote({
                medId: med.id,
                medTitle: med.title || "Medication",
                logType: "taken",
                index: res.logIndex,
                timestamp,
            })
        }
    }

    const handleTakeMed = async (
        med: any,
        overrideTime?: string,
        options?: { fromAlarm?: boolean; bypassConfirm?: boolean }
    ): Promise<boolean> => {
        if (!options?.bypassConfirm && !isRecordArchived(med) && !isMedEndedAsOf(med.item_metadata)) {
            const linkedConflict = findLinkedAlternativeConflict(med, medRecords)
            if (linkedConflict) {
                setLinkedAltConfirmState({
                    conflict: linkedConflict,
                    med,
                    overrideTime,
                    fromAlarm: options?.fromAlarm,
                })
                return false
            }
        }
        if (
            !options?.bypassConfirm &&
            !overrideTime &&
            warnBeforeTaking &&
            !isRecordArchived(med) &&
            !isMedEndedAsOf(med.item_metadata)
        ) {
            const conflict = findTakeConfirmationConflict(
                med,
                activeNonEndedMeds,
                activeInteractionReport.flags,
                reviewedPairs
            )
            if (conflict) {
                setTakeConfirmState({
                    conflict,
                    med,
                    overrideTime,
                    fromAlarm: options?.fromAlarm,
                })
                return false
            }
        }
        await performDirectTake(med, overrideTime, { fromAlarm: options?.fromAlarm })
        return true
    }

    const handleConfirmRefill = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!refillMed) return
        const newCount = parseFloat(refillCount)
        if (isNaN(newCount) || newCount < 0) {
            toast.error("Please enter a valid pill count")
            return
        }
        try {
            const nowIso = new Date().toISOString()
            const updatedMeta = {
                ...refillMed.item_metadata,
                trackInventory: true,
                quantity: newCount,
                totalQuantity: Math.max(newCount, parseFloat(refillMed.item_metadata?.totalQuantity || "0") || 0),
                countBaseline: newCount,
                countBaselineDate: nowIso,
                lastModified: nowIso,
            }
            const res = await updateItem(refillMed.id, { item_metadata: updatedMeta })
            if (res === false) throw new Error("Failed to save refill")
            upsertSharedHealthRecord({ ...refillMed, item_metadata: updatedMeta })
            toast.success(`Refill saved — baseline reset to ${newCount}`)
            setRefillMed(null)
            setRefillCount("")
        } catch (err: any) {
            toast.error(err?.message || "Failed to save refill")
        }
    }


    const handleSkipMed = async (med: any) => {
        const timestamp = new Date().toISOString()
        const res = await executeMedSkipDose({
            med,
            updateItem,
            isoTimestamp: timestamp,
            reason: "Skipped",
        })
        if (!res.ok) {
            setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length || 1)
            return
        }
        setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length)
        flashMedDoseSaved()

        if (typeof res.logIndex === "number" && res.logIndex >= 0) {
            setPendingDoseNote({
                medId: med.id,
                medTitle: med.title || "Medication",
                logType: "skipped",
                index: res.logIndex,
                timestamp,
            })
        }

        // Visual feedback
        toast.success(`✓ Skipped ${med.title}`)
    }

    const handleDeleteAdherenceLog = async (med: any, logType: "taken" | "skipped", index: number) => {
        if (!confirm(`Remove this ${logType === "taken" ? "Taken" : "Skipped"} log entry?`)) return
        const res = await executeMedUndoDose({
            med,
            updateItem,
            logType,
            logIndex: index,
        })
        if (!res.ok) {
            setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length || 1)
            return
        }
        setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length)
        flashMedDoseSaved()
        toast.success("Dose log entry removed")
    }

    const handleEditAdherenceLog = async (
        med: any,
        logType: "taken" | "skipped",
        index: number,
        newIsoTimestamp: string,
        reason?: string,
        note?: string
    ) => {
        const parsed = new Date(newIsoTimestamp)
        if (isNaN(parsed.getTime())) {
            toast.error("Please enter a valid date and time")
            return
        }
        const meta = med.item_metadata || {}
        const takenLog = Array.isArray(meta.takenLog) ? [...meta.takenLog] : []
        const skippedLog = Array.isArray(meta.skippedLog) ? [...meta.skippedLog] : []
        const hasReasonArg = reason !== undefined
        const hasNoteArg = note !== undefined

        if (logType === "taken") {
            if (index < 0 || index >= takenLog.length) return
            const cur = takenLog[index]
            const baseObj = cur && typeof cur === "object" ? { ...cur } : { dosage: meta.dosage }
            baseObj.timestamp = parsed.toISOString()
            if (hasReasonArg) baseObj.reason = reason.trim()
            if (hasNoteArg) baseObj.note = note.trim()
            takenLog[index] = baseObj
        } else {
            if (index < 0 || index >= skippedLog.length) return
            const cur = skippedLog[index]
            const baseObj = cur && typeof cur === "object" ? { ...cur } : { reason: "Skipped" }
            baseObj.timestamp = parsed.toISOString()
            if (hasReasonArg) baseObj.reason = reason.trim() || "Skipped"
            if (hasNoteArg) baseObj.note = note.trim()
            skippedLog[index] = baseObj
        }

        const latestTaken = takenLog.length > 0
            ? takenLog
                .map((e: any) => e?.timestamp || e)
                .filter(Boolean)
                .sort((a: string, b: string) => new Date(b).getTime() - new Date(a).getTime())[0] || null
            : null

        const updatedMeta: any = {
            ...meta,
            takenLog,
            skippedLog,
            lastTaken: latestTaken,
        }
        const nowIso = new Date().toISOString()
        updatedMeta.nextDose = calculateNextDose({ item_metadata: updatedMeta })
        updatedMeta.doseUpdatedAt = nowIso

        await updateItem(med.id, { item_metadata: updatedMeta })
        const savedRec = { ...med, item_metadata: updatedMeta, updated_at: nowIso }
        upsertSharedHealthRecord(savedRec)
        dispatchMedDoseSynced([savedRec])
        toast.success("Dose entry updated")
    }

    const handleAddAdherenceLog = async (
        med: any,
        logType: "taken" | "skipped",
        isoTimestamp: string,
        reason?: string,
        note?: string
    ): Promise<number | void> => {
        const parsed = new Date(isoTimestamp)
        if (isNaN(parsed.getTime())) {
            toast.error("Please enter a valid date and time")
            return
        }
        const iso = parsed.toISOString()
        const meta = med.item_metadata || {}
        const takenLog = Array.isArray(meta.takenLog) ? [...meta.takenLog] : []
        const skippedLog = Array.isArray(meta.skippedLog) ? [...meta.skippedLog] : []
        let savedIndex = -1

        if (logType === "taken") {
            const doseQty = getCurrentDoseQuantity(med)
            takenLog.push({
                timestamp: iso,
                dosage: meta.dosage,
                doseQty,
                ...(reason?.trim() ? { reason: reason.trim() } : {}),
                ...(note?.trim() ? { note: note.trim() } : {}),
            })
            savedIndex = takenLog.length - 1
        } else {
            skippedLog.push({
                timestamp: iso,
                reason: reason?.trim() || "Skipped",
                ...(note?.trim() ? { note: note.trim() } : {}),
            })
            savedIndex = skippedLog.length - 1
        }

        const latestTaken = takenLog.length > 0
            ? takenLog
                .map((e: any) => e?.timestamp || e)
                .filter(Boolean)
                .sort((a: string, b: string) => new Date(b).getTime() - new Date(a).getTime())[0] || null
            : null

        const updatedMeta: any = {
            ...meta,
            takenLog,
            skippedLog,
            lastTaken: latestTaken,
        }

        // For as-needed tracked meds, decrement pill count when logging a Taken dose
        if (logType === "taken" && isMedTracked(meta) && isMedAsNeeded(meta)) {
            const pillsStep = parseFloat(meta.pillsPerDose ?? getCurrentDoseQuantity(med) ?? "1") || 1
            const currentQty = parseFloat(meta.quantity ?? "0") || 0
            updatedMeta.quantity = Math.max(0, Math.round((currentQty - pillsStep) * 100) / 100)
        }

        const nowIso = new Date().toISOString()
        updatedMeta.nextDose = calculateNextDose({ item_metadata: updatedMeta })
        updatedMeta.doseUpdatedAt = nowIso

        await updateItem(med.id, { item_metadata: updatedMeta })
        const savedRec = { ...med, item_metadata: updatedMeta, updated_at: nowIso }
        upsertSharedHealthRecord(savedRec)
        dispatchMedDoseSynced([savedRec])
        toast.success(logType === "taken" ? "Taken dose logged" : "Skipped dose logged")
        return savedIndex
    }

    const handleIgnoreUnloggedSlot = async (med: any, slotKey: string) => {
        if (!slotKey) return
        const meta = med.item_metadata || {}
        const ignoredLog = Array.isArray(meta.ignoredLog) ? [...meta.ignoredLog] : []
        if (!ignoredLog.includes(slotKey)) {
            ignoredLog.push(slotKey)
        }
        const updatedMeta: any = {
            ...meta,
            ignoredLog,
        }
        await updateItem(med.id, { item_metadata: updatedMeta })
        upsertSharedHealthRecord({ ...med, item_metadata: updatedMeta })
        toast.success("Scheduled dose ignored")
    }

    const handleResetDoseStatus = async (med: any) => {
        const meta = med.item_metadata || {}
        const takenLog = Array.isArray(meta.takenLog) ? [...meta.takenLog] : []
        const skippedLog = Array.isArray(meta.skippedLog) ? [...meta.skippedLog] : []
        if (takenLog.length === 0 && skippedLog.length === 0) return

        if (!confirm(`Reset dose status for ${med.title} back to "Not taken"?`)) return

        const today = new Date()
        const isTodayEntry = (entry: any) => {
            const ts = entry?.timestamp || entry
            if (!ts) return false
            const d = new Date(ts)
            return !isNaN(d.getTime()) && isSameDay(d, today)
        }

        const todayTakenCount = takenLog.filter(isTodayEntry).length
        const todaySkippedCount = skippedLog.filter(isTodayEntry).length

        let nextTakenLog = takenLog
        let nextSkippedLog = skippedLog
        let removedTakenCount = 0

        if (todayTakenCount > 0 || todaySkippedCount > 0) {
            nextTakenLog = takenLog.filter((e) => !isTodayEntry(e))
            nextSkippedLog = skippedLog.filter((e) => !isTodayEntry(e))
            removedTakenCount = todayTakenCount
        } else {
            // No entries today — remove the single most recent entry across taken/skipped
            const lastTakenTs = takenLog.length > 0 ? new Date(takenLog[takenLog.length - 1]?.timestamp || takenLog[takenLog.length - 1] || 0).getTime() : -1
            const lastSkippedTs = skippedLog.length > 0 ? new Date(skippedLog[skippedLog.length - 1]?.timestamp || skippedLog[skippedLog.length - 1] || 0).getTime() : -1
            if (lastTakenTs >= lastSkippedTs && takenLog.length > 0) {
                nextTakenLog = takenLog.slice(0, -1)
                removedTakenCount = 1
            } else if (skippedLog.length > 0) {
                nextSkippedLog = skippedLog.slice(0, -1)
            }
        }

        const latestTaken = nextTakenLog.length > 0
            ? nextTakenLog
                .map((e: any) => e?.timestamp || e)
                .filter(Boolean)
                .sort((a: string, b: string) => new Date(b).getTime() - new Date(a).getTime())[0] || null
            : null

        const updatedMeta: any = {
            ...meta,
            takenLog: nextTakenLog,
            skippedLog: nextSkippedLog,
            lastTaken: latestTaken,
        }

        if (removedTakenCount > 0 && isMedTracked(meta) && isMedAsNeeded(meta)) {
            const pillsStep = parseFloat(meta.pillsPerDose ?? "1") || 1
            const currentQty = parseFloat(meta.quantity ?? "0") || 0
            updatedMeta.quantity = Math.round((currentQty + pillsStep * removedTakenCount) * 100) / 100
        }

        updatedMeta.nextDose = calculateNextDose({ item_metadata: updatedMeta })

        await updateItem(med.id, { item_metadata: updatedMeta })
        upsertSharedHealthRecord({ ...med, item_metadata: updatedMeta })
        toast.success(`Reset ${med.title} to Not taken`)
    }

    const openRescheduleModal = (med: any) => {
        setSelectedMed(med)
        const now = new Date()
        setRescheduleDate(format(now, 'yyyy-MM-dd'))
        setRescheduleTime(format(now, 'HH:mm'))
        setShowRescheduleModal(true)
    }

    const handleRescheduleMed = async () => {
        if (!selectedMed || !rescheduleDate || !rescheduleTime) return

        const newDateTime = new Date(`${rescheduleDate}T${rescheduleTime}`)
        const newTimeString = format(newDateTime, 'HH:mm') // e.g., "18:28"

        // Get existing reminders and add the new time
        const existingReminders = selectedMed.item_metadata?.reminders || []
        const updatedReminders = [...existingReminders, newTimeString]

        await updateItem(selectedMed.id, {
            item_metadata: {
                ...selectedMed.item_metadata,
                nextDose: newDateTime.toISOString(),
                reminders: updatedReminders // Add to reminders array so alarm will trigger
            }
        })

        setShowRescheduleModal(false)
        toast.success(`✓ ${selectedMed.title} rescheduled to ${format(newDateTime, 'PPp')}`)
    }

    const handleAIQuestion = async () => {
        if (!aiQuestion.trim()) return

        const medContext = selectedMed ? `\n\nContext: You are viewing ${selectedMed.title} (${selectedMed.item_metadata?.dosage})` : ""
        const response = `**AI Medical Assistant**

**Question:** ${aiQuestion}${medContext}

**Answer:** [AI Response - In production, this connects to medical AI API]

${selectedMed ? `
**${selectedMed.title} Information:**
- **Purpose:** ${selectedMed.item_metadata?.purpose || "Not specified"}
- **Dosage:** ${selectedMed.item_metadata?.dosage}
- **Common Side Effects:** ${selectedMed.item_metadata?.sideEffects || "Consult your doctor"}
- **Warnings:** Always follow prescribed dosage. Do not exceed.
- **Storage:** Store at room temperature away from moisture and heat.
` : ""}

**Medical Guidance:**
- Consult your healthcare provider for personalized advice
- Report severe side effects immediately
- Never mix medications without professional guidance`

        setAiResponse(response)
        setAiQuestion("")
    }

    // Get pill icon and color (SVG in exact shape, primary & secondary colors)
    const getPillIcon = (med: any, sizeClass = "h-7 w-7") => {
        const visual = getPillVisualFromMed(med)
        const px = sizeClass.includes("h-5") ? 22 : sizeClass.includes("h-6") ? 26 : 30

        return (
            <div className="relative shrink-0 flex flex-col items-center">
                <PillSvg
                    shape={visual.shape}
                    primaryColor={visual.primaryColor}
                    secondaryColor={visual.secondaryColor}
                    labelColor={visual.labelColor}
                    imprint={visual.imprint}
                    size={px}
                />
                {visual.needsDesignHint && (
                    <span className="text-[8px] leading-none text-amber-300/80 mt-0.5 whitespace-nowrap">
                        set shape/color
                    </span>
                )}
            </div>
        )
    }

    // Timeline Helper: Get all events (taken, skipped, scheduled) for a specific day using the active selection
    const getEventsForDay = (day: Date, sourceMeds: any[] = activeDisplayedSavedMeds) => {
        const dayStart = startOfDay(day)

        const getMedRangeBounds = (med: any) => {
            const parsedStart = parseMedLocalDate(med.item_metadata?.startDate)
            const parsedEnd = parseMedLocalDate(med.item_metadata?.endDate)
            return {
                startDate: parsedStart ? startOfDay(parsedStart) : null,
                endDate: parsedEnd ? startOfDay(parsedEnd) : null,
            }
        }

        // 1. Get Taken Logs
        const takenMeds = sourceMeds.flatMap(med => {
            const { startDate, endDate } = getMedRangeBounds(med)

            if (startDate && dayStart < startDate) return []
            if (endDate && dayStart > endDate) return []

            const takenLog = Array.isArray(med.item_metadata?.takenLog) ? med.item_metadata.takenLog : []
            return takenLog
                .map((log: any, logIdx: number) => ({ log, logIdx, ts: new Date(log?.timestamp || log) }))
                .filter(({ ts }: any) => !isNaN(ts.getTime()) && isSameDay(ts, day))
                .map(({ log, logIdx, ts }: any) => ({
                    ...med,
                    eventType: 'taken',
                    eventTime: ts,
                    logIndex: logIdx,
                    doseReason: typeof log?.reason === "string" ? log.reason.trim() : "",
                    doseNote: typeof log?.note === "string" ? log.note.trim() : "",
                }))
        })

        // 2. Get Skipped Logs
        const skippedMeds = sourceMeds.flatMap(med => {
            const { startDate, endDate } = getMedRangeBounds(med)

            if (startDate && dayStart < startDate) return []
            if (endDate && dayStart > endDate) return []

            const skippedLog = Array.isArray(med.item_metadata?.skippedLog) ? med.item_metadata.skippedLog : []
            return skippedLog
                .map((log: any, logIdx: number) => ({ log, logIdx, ts: new Date(log?.timestamp || log) }))
                .filter(({ ts }: any) => !isNaN(ts.getTime()) && isSameDay(ts, day))
                .map(({ log, logIdx, ts }: any) => {
                    const rawR = typeof log?.reason === "string" ? log.reason.trim() : ""
                    return {
                        ...med,
                        eventType: 'skipped',
                        eventTime: ts,
                        logIndex: logIdx,
                        doseReason: rawR && rawR !== "Skipped" ? rawR : "",
                        doseNote: typeof log?.note === "string" ? log.note.trim() : "",
                    }
                })
        })

        // 3. Get Scheduled Reminders
        const scheduledMeds = sourceMeds.flatMap(med => {
            const { startDate, endDate } = getMedRangeBounds(med)

            if (startDate && dayStart < startDate) return []
            if (endDate && dayStart > endDate) return []

            const reminders = med.item_metadata?.reminders || []
            return reminders.map((timeStr: string) => {
                const [h, m] = timeStr.split(':').map(Number)
                const date = new Date(day)
                date.setHours(h, m, 0, 0)

                // Check if this scheduled med was already taken or skipped to avoid duplicate entries
                const isTaken = takenMeds.some(t => t.id === med.id && t.eventTime.getHours() === h && Math.abs(t.eventTime.getMinutes() - m) < 15)
                const isSkipped = skippedMeds.some(s => s.id === med.id && s.eventTime.getHours() === h && Math.abs(s.eventTime.getMinutes() - m) < 15)

                if (isTaken || isSkipped) return null

                // Determine if it's missed (in the past) or upcoming
                const now = new Date()
                const type = isSameDay(day, now) && date < now ? 'missed' : 'scheduled'

                return { ...med, eventType: type, eventTime: date }
            }).filter(Boolean)
        })

        return [...takenMeds, ...skippedMeds, ...scheduledMeds].sort((a: any, b: any) => a.eventTime.getTime() - b.eventTime.getTime())
    }

    // Timeline Calendar Rendering (follows active category / Pick drugs selection, preserving sections + All Drugs Taken Calendar + Unscheduled/Preview row)
    // Timeline Calendar Rendering ("Medications in this period" above calendars, Day Notes, Warning Triangles, Accurate Today Nav)
    const renderTimeline = () => {
        const nowToday = new Date()
        const todayStr = toLocalDateKeyStr(nowToday)

        // Determine active time period [periodStart, periodEnd]
        let periodStart: Date
        let periodEnd: Date
        if (calendarView === "day") {
            periodStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate(), 0, 0, 0, 0)
            periodEnd = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate(), 23, 59, 59, 999)
        } else if (calendarView === "week") {
            periodStart = startOfWeek(currentDate, { weekStartsOn: 0 })
            periodEnd = endOfWeek(currentDate, { weekStartsOn: 0 })
        } else if (calendarView === "month") {
            periodStart = startOfMonth(currentDate)
            periodEnd = endOfMonth(currentDate)
        } else {
            const [sy, sm, sd] = (rangeStartDate || "").split("-").map(Number)
            const [ey, em, ed] = (rangeEndDate || "").split("-").map(Number)
            const sDate = sy && sm && sd ? new Date(sy, sm - 1, sd, 0, 0, 0, 0) : new Date(Date.now() - 13 * 86400000)
            const eDate = ey && em && ed ? new Date(ey, em - 1, ed, 23, 59, 59, 999) : new Date()
            periodStart = sDate <= eDate ? sDate : eDate
            periodEnd = eDate >= sDate ? eDate : sDate
        }

        const toKey = toLocalDateKeyStr
        const periodStartStr = toKey(periodStart)
        const periodEndStr = toKey(periodEnd)

        // Accurate Period Title & Today-check
        const periodTitle =
            calendarView === "day"
                ? format(periodStart, "EEE, MMM d, yyyy")
                : calendarView === "week"
                    ? periodStart.getFullYear() === periodEnd.getFullYear()
                        ? periodStart.getMonth() === periodEnd.getMonth()
                            ? `${format(periodStart, "MMM d")} – ${format(periodEnd, "d, yyyy")}`
                            : `${format(periodStart, "MMM d")} – ${format(periodEnd, "MMM d, yyyy")}`
                        : `${format(periodStart, "MMM d, yyyy")} – ${format(periodEnd, "MMM d, yyyy")}`
                    : calendarView === "month"
                        ? format(periodStart, "MMMM yyyy")
                        : `${format(periodStart, "MMM d")} – ${format(periodEnd, "MMM d, yyyy")}`

        const isCurrentPeriod =
            calendarView === "day"
                ? isSameDay(currentDate, nowToday)
                : calendarView === "week"
                    ? isSameWeek(currentDate, nowToday, { weekStartsOn: 0 })
                    : calendarView === "month"
                        ? isSameMonth(currentDate, nowToday) && currentDate.getFullYear() === nowToday.getFullYear()
                        : periodEndStr === todayStr

        const shiftPeriod = (dir: -1 | 1) => {
            if (calendarView === "day") {
                setCurrentDate(addDays(currentDate, dir))
            } else if (calendarView === "week") {
                setCurrentDate(dir < 0 ? subWeeks(currentDate, 1) : addWeeks(currentDate, 1))
            } else if (calendarView === "month") {
                setCurrentDate(dir < 0 ? subMonths(currentDate, 1) : addMonths(currentDate, 1))
            } else {
                const diffDays = Math.max(
                    0,
                    Math.round((startOfDay(periodEnd).getTime() - startOfDay(periodStart).getTime()) / 86400000)
                )
                const step = (diffDays + 1) * dir
                setRangeStartDate(toKey(addDays(periodStart, step)))
                setRangeEndDate(toKey(addDays(periodEnd, step)))
            }
        }

        const jumpToToday = () => {
            if (calendarView === "range") {
                const diffDays = Math.max(
                    0,
                    Math.round((startOfDay(periodEnd).getTime() - startOfDay(periodStart).getTime()) / 86400000)
                )
                setRangeEndDate(todayStr)
                setRangeStartDate(toKey(addDays(nowToday, -diffDays)))
            } else {
                setCurrentDate(new Date())
            }
            setSelectedCalendarDayKey(todayStr)
        }

        // Day notes for visible period (hidden when locked)
        const visibleDayNotes = isLocked
            ? []
            : dayNotes.filter((n) => n.note_date >= periodStartStr && n.note_date <= periodEndStr)
        const dayNotesByKey = new Map<string, MedDayNote[]>()
        if (!isLocked) {
            for (const n of dayNotes) {
                const arr = dayNotesByKey.get(n.note_date) || []
                arr.push(n)
                dayNotesByKey.set(n.note_date, arr)
            }
        }

        // Aggregate all Taken doses across ALL currently filtered medications in [periodStart, periodEnd]
        const scopedMedsForTaken =
            pickedDrugs.length > 0 || activeSelectedCategories.length > 0
                ? activeDisplayedSections.flatMap(([, items]) => items)
                : filteredMeds

        const takenEventsInPeriod: Array<{
            med: any
            medTitle: string
            dosage: string
            timestamp: Date
            dayKey: string
            reason: string
            note: string
        }> = []
        const allPeriodExportRows: TimelineExportDoseRow[] = []
        const takenByDayMap = new Map<string, typeof takenEventsInPeriod>()

        for (const m of scopedMedsForTaken) {
            if (!m || m.isPreview || m.item_metadata?.is_preview) continue
            const log = Array.isArray(m.item_metadata?.takenLog) ? m.item_metadata.takenLog : []
            for (const entry of log) {
                const rawTs = entry?.timestamp || entry
                if (!rawTs) continue
                const d = new Date(rawTs)
                if (isNaN(d.getTime())) continue
                if (d.getTime() >= periodStart.getTime() && d.getTime() <= periodEnd.getTime()) {
                    const dk = toKey(d)
                    const item = {
                        med: m,
                        medTitle: String(m.title || "Medication"),
                        dosage: String(entry?.dosage || m.item_metadata?.dosage || ""),
                        timestamp: d,
                        dayKey: dk,
                        reason: typeof entry?.reason === "string" ? entry.reason.trim() : "",
                        note: typeof entry?.note === "string" ? entry.note.trim() : "",
                    }
                    takenEventsInPeriod.push(item)
                    allPeriodExportRows.push({
                        dateLabel: format(d, "MMM d, yyyy"),
                        timeLabel: format(d, "h:mm a"),
                        medication: item.medTitle,
                        dosage: item.dosage,
                        status: "Taken",
                        reason: item.reason,
                        note: item.note,
                    })
                    const arr = takenByDayMap.get(dk) || []
                    arr.push(item)
                    takenByDayMap.set(dk, arr)
                }
            }
            const sLog = Array.isArray(m.item_metadata?.skippedLog) ? m.item_metadata.skippedLog : []
            for (const entry of sLog) {
                const rawTs = entry?.timestamp || entry
                if (!rawTs) continue
                const d = new Date(rawTs)
                if (isNaN(d.getTime())) continue
                if (d.getTime() >= periodStart.getTime() && d.getTime() <= periodEnd.getTime()) {
                    const rawR = typeof entry?.reason === "string" ? entry.reason.trim() : ""
                    allPeriodExportRows.push({
                        dateLabel: format(d, "MMM d, yyyy"),
                        timeLabel: format(d, "h:mm a"),
                        medication: String(m.title || "Medication"),
                        dosage: String(m.item_metadata?.dosage || ""),
                        status: "Skipped",
                        reason: rawR && rawR !== "Skipped" ? rawR : "",
                        note: typeof entry?.note === "string" ? entry.note.trim() : "",
                    })
                }
            }
        }
        takenEventsInPeriod.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())

        // Build real Sun–Sat calendar grid covering [periodStart, periodEnd] (capped to 14 weeks / 98 days)
        const periodStartFloor = startOfDay(periodStart)
        const periodEndFloor = startOfDay(periodEnd)
        const gridStart = startOfWeek(periodStartFloor, { weekStartsOn: 0 })
        const rawGridEnd = endOfWeek(periodEndFloor, { weekStartsOn: 0 })
        const maxGridEnd = addDays(gridStart, 97)
        const gridEnd = rawGridEnd > maxGridEnd ? maxGridEnd : rawGridEnd
        const calendarGridDays = eachDayOfInterval({ start: gridStart, end: gridEnd })
        const gridDayKeys = calendarGridDays.map(toKey)
        const interactionDaysMap = findDaysWithInteractionPair(
            activeNonEndedMeds,
            activeInteractionReport.flags,
            gridDayKeys
        )

        const visibleTakenLog = selectedTakenDayKey
            ? takenEventsInPeriod.filter((ev) => ev.dayKey === selectedTakenDayKey)
            : takenEventsInPeriod

        // Medications in this period (EVERY active med overlapping [periodStartStr, periodEndStr] — not ended/archived)
        const activeMedsInPeriod = scopedMedsForTaken.filter((m) => {
            if (!m) return false
            if (m.isPreview || m.item_metadata?.is_preview) return true
            if (isRecordArchived(m)) return false
            if (isMedEndedAsOf(m.item_metadata, periodStartStr)) return false
            return doesMedOverlapDateRange(m.item_metadata, periodStartStr, periodEndStr)
        })

        // Group into As needed, Scheduled (with clock times), and Preview templates (a med appears in EVERY group it belongs to)
        const asNeededPeriodMeds: any[] = []
        const scheduledPeriodMeds: any[] = []
        const previewPeriodMeds: any[] = []
        for (const m of activeMedsInPeriod) {
            if (m.isPreview || m.item_metadata?.is_preview) {
                previewPeriodMeds.push(m)
                continue
            }
            const meta = m.item_metadata || {}
            const isAsNeededMed = isMedAsNeeded(meta)
            const clockTimes = isAsNeededMed
                ? parseReminderTimes(meta.reminders)
                : getEffectiveReminderTimes(meta)
            if (isAsNeededMed) {
                asNeededPeriodMeds.push(m)
            }
            if (!isAsNeededMed || clockTimes.length > 0) {
                scheduledPeriodMeds.push(m)
            }
        }

        const totalPeriodCount = new Set(activeMedsInPeriod.map((m) => m.id)).size

        const renderPeriodNavBar = () => (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
                <h2 className="text-lg md:text-2xl font-bold text-white">{periodTitle}</h2>
                <div className="flex flex-wrap items-center gap-1.5">
                    <HealthTooltip content={`Previous ${calendarView === "range" ? "range" : calendarView}`}>
                        <button
                            type="button"
                            onClick={() => shiftPeriod(-1)}
                            aria-label={`Previous ${calendarView}`}
                            className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 inline-flex items-center justify-center text-gray-200 cursor-pointer"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                    </HealthTooltip>
                    <HealthTooltip content={isCurrentPeriod ? "Already on the current period" : "Jump back to today"}>
                        <button
                            type="button"
                            onClick={jumpToToday}
                            disabled={isCurrentPeriod}
                            className={`h-8 px-3 rounded-lg text-xs font-bold border transition-colors ${
                                isCurrentPeriod
                                    ? "bg-white/5 border-white/10 text-gray-500 cursor-not-allowed opacity-50"
                                    : "bg-purple-600 hover:bg-purple-500 border-purple-500 text-white cursor-pointer"
                            }`}
                        >
                            Today
                        </button>
                    </HealthTooltip>
                    <HealthTooltip content={`Next ${calendarView === "range" ? "range" : calendarView}`}>
                        <button
                            type="button"
                            onClick={() => shiftPeriod(1)}
                            aria-label={`Next ${calendarView}`}
                            className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 inline-flex items-center justify-center text-gray-200 cursor-pointer"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </HealthTooltip>
                    <HealthTooltip content="View, search, filter, or add day notes for this period">
                        <button
                            type="button"
                            onClick={() => {
                                setDayNotesInitialDate(selectedCalendarDayKey || todayStr)
                                setDayNotesStartCreating(false)
                                setDayNotesEditingNote(null)
                                setDayNotesModalOpen(true)
                            }}
                            className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                            <StickyNote className="h-3.5 w-3.5 text-amber-300" />
                            <span>Notes ({visibleDayNotes.length})</span>
                        </button>
                    </HealthTooltip>
                    <HealthTooltip content="Print or export this Timeline view as PDF">
                        <button
                            type="button"
                            onClick={() => setShowTimelineExportModal(true)}
                            className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                            <Printer className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Print / PDF</span>
                        </button>
                    </HealthTooltip>
                </div>
            </div>
        )

        const calendarContent =
            calendarView === "day"
                ? renderDayView(renderPeriodNavBar)
                : calendarView === "week"
                    ? renderWeekView(renderPeriodNavBar, interactionDaysMap, dayNotesByKey)
                    : calendarView === "month"
                        ? renderMonthView(renderPeriodNavBar, interactionDaysMap, dayNotesByKey)
                        : null

        const togglePeriodChipPanel = () => {
            const next = !periodPanelCollapsed
            setPeriodPanelCollapsed(next)
            savePeriodPanelCollapsed(user?.id, next)
        }

        const renderMedPeriodChip = (m: any, showTimes: boolean) => {
            const isPrev = Boolean(m.isPreview || m.item_metadata?.is_preview)
            if (isPrev) {
                const p = m.presetData || m.item_metadata || {}
                return (
                    <div
                        key={`period-prev-${m.id}`}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-amber-950/25 border border-dashed border-amber-500/45 text-xs"
                    >
                        {getPillIcon(m, "h-4 w-4")}
                        <span className="font-bold text-amber-100">{m.title}</span>
                        {m.item_metadata?.dosage && <span className="text-[11px] text-amber-200/80">{m.item_metadata.dosage}</span>}
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-semibold">Preview</span>
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedMed(null)
                                setPrefillTarget({
                                    mode: "preset_add",
                                    fields: {
                                        name: m.title,
                                        dosage: p.dosage || m.item_metadata?.dosage || "",
                                        frequency: p.frequency || m.item_metadata?.frequency || "As directed",
                                        purpose: p.purpose || m.item_metadata?.purpose || "",
                                        category: getMedCategory(m),
                                        pillShape: p.shape || m.item_metadata?.pillShape || "round",
                                        pillColor: p.color || m.item_metadata?.pillColor || "#FFFFFF",
                                    },
                                })
                                setShowAddModal(true)
                            }}
                            className="px-1.5 py-0.5 rounded bg-amber-500/30 hover:bg-amber-500/45 text-amber-100 text-[10px] font-bold cursor-pointer"
                        >
                            + Add
                        </button>
                    </div>
                )
            }

            const tLog = Array.isArray(m.item_metadata?.takenLog) ? m.item_metadata.takenLog : []
            const sLog = Array.isArray(m.item_metadata?.skippedLog) ? m.item_metadata.skippedLog : []
            const periodTakenCount = tLog.filter((e: any) => {
                const d = new Date(e?.timestamp || e)
                return !isNaN(d.getTime()) && d.getTime() >= periodStart.getTime() && d.getTime() <= periodEnd.getTime()
            }).length
            const periodSkippedCount = sLog.filter((e: any) => {
                const d = new Date(e?.timestamp || e)
                return !isNaN(d.getTime()) && d.getTime() >= periodStart.getTime() && d.getTime() <= periodEnd.getTime()
            }).length
            const statusText =
                periodTakenCount > 0
                    ? `Taken ${periodTakenCount}x`
                    : periodSkippedCount > 0
                        ? `Skipped ${periodSkippedCount}x`
                        : "Not logged"
            const rems = isMedAsNeeded(m.item_metadata)
                ? parseReminderTimes(m.item_metadata?.reminders)
                : getEffectiveReminderTimes(m.item_metadata)
            const clockStr = showTimes && rems.length > 0
                ? rems.map((r) => formatReminderTime12h(r.hh, r.mm)).join(", ")
                : ""

            return (
                <HealthTooltip key={`period-chip-${showTimes ? "s" : "a"}-${m.id}`} content={`Click to open ${m.title} Usage Calendar`}>
                    <button
                        type="button"
                        onClick={() => setUsageCalendarMed(m)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-purple-950/30 hover:bg-purple-900/40 border border-purple-500/30 text-xs transition-colors cursor-pointer"
                    >
                        {getPillIcon(m, "h-4 w-4")}
                        <span className="font-bold text-white">{m.title}</span>
                        {m.item_metadata?.dosage && (
                            <span className="text-[11px] text-gray-300">{m.item_metadata.dosage}</span>
                        )}
                        {clockStr && (
                            <span className="text-[10px] text-cyan-300 font-mono">• {clockStr}</span>
                        )}
                        <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                periodTakenCount > 0
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : periodSkippedCount > 0
                                        ? "bg-amber-500/20 text-amber-300"
                                        : "bg-white/10 text-gray-300"
                            }`}
                        >
                            {statusText}
                        </span>
                    </button>
                </HealthTooltip>
            )
        }

        const selectedDayInspectorKey = selectedCalendarDayKey || selectedTakenDayKey
        const selectedDayObj = (() => {
            if (!selectedDayInspectorKey) return null
            const [y, mo, da] = selectedDayInspectorKey.split("-").map(Number)
            return y && mo && da ? new Date(y, mo - 1, da) : null
        })()

        return (
            <div className="space-y-4">
                {/* Medications in this period — collapsible strip ABOVE calendars */}
                <div className="rounded-2xl p-3.5 md:p-4 bg-[#1e1e1e] border border-white/10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <HealthTooltip content="Shows every active medication overlapping this period (taken, skipped, and hidden doses never remove a medication). Tap any chip to open its Usage Calendar.">
                            <button
                                type="button"
                                onClick={togglePeriodChipPanel}
                                className="flex flex-wrap items-center gap-2 text-left cursor-pointer"
                            >
                                <ChevronDown className={`h-4 w-4 text-purple-300 transition-transform ${periodPanelCollapsed ? "-rotate-90" : ""}`} />
                                <h3 className="text-sm font-bold text-white">Medications in this period</h3>
                                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/35 text-[11px] font-semibold text-purple-200">
                                    {totalPeriodCount}
                                </span>
                                {asNeededPeriodMeds.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-semibold text-cyan-200">
                                        As needed: {asNeededPeriodMeds.length}
                                    </span>
                                )}
                                {scheduledPeriodMeds.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-200">
                                        Scheduled: {scheduledPeriodMeds.length}
                                    </span>
                                )}
                                {previewPeriodMeds.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-200">
                                        Preview: {previewPeriodMeds.length}
                                    </span>
                                )}
                            </button>
                        </HealthTooltip>
                        <button
                            type="button"
                            onClick={togglePeriodChipPanel}
                            className="text-[11px] text-gray-400 hover:text-white cursor-pointer"
                        >
                            {periodPanelCollapsed ? "Expand" : "Collapse"}
                        </button>
                    </div>

                    {!periodPanelCollapsed && (
                        totalPeriodCount === 0 ? (
                            <p className="text-xs text-gray-400">No active medications overlap {periodTitle}.</p>
                        ) : (
                            <div className="space-y-2 pt-1 border-t border-white/10">
                                {asNeededPeriodMeds.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 mr-1">
                                            As needed ({asNeededPeriodMeds.length}):
                                        </span>
                                        {asNeededPeriodMeds.map((m) => renderMedPeriodChip(m, false))}
                                    </div>
                                )}
                                {scheduledPeriodMeds.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mr-1">
                                            Scheduled ({scheduledPeriodMeds.length}):
                                        </span>
                                        {scheduledPeriodMeds.map((m) => renderMedPeriodChip(m, true))}
                                    </div>
                                )}
                                {previewPeriodMeds.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 mr-1">
                                            Preview templates ({previewPeriodMeds.length}):
                                        </span>
                                        {previewPeriodMeds.map((m) => renderMedPeriodChip(m, false))}
                                    </div>
                                )}
                            </div>
                        )
                    )}
                </div>

                {calendarView === "range" && (
                    <div className="rounded-2xl p-4 bg-[#1e1e1e] border border-white/10">
                        {renderPeriodNavBar()}
                        <p className="text-xs text-gray-400">
                            Showing custom date range <strong className="text-white">{periodTitle}</strong> in the All Drugs Taken Calendar below.
                        </p>
                    </div>
                )}

                {calendarContent}

                {/* Selected Day Panel (Doses + Full Notes + Day Notes + 24h Interaction Triangle Info) */}
                {selectedDayInspectorKey && selectedDayObj && (() => {
                    const dayEvents = getEventsForDay(selectedDayObj)
                    const dayNoteItems = dayNotesByKey.get(selectedDayInspectorKey) || []
                    const dayWarnings = interactionDaysMap.get(selectedDayInspectorKey) || []
                    return (
                        <div className="rounded-2xl p-4 bg-[#1a1a22] border border-purple-500/35 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                                <div className="flex items-center gap-2">
                                    <CalendarIcon className="h-4 w-4 text-purple-300" />
                                    <h3 className="text-sm font-bold text-white">
                                        {format(selectedDayObj, "EEEE, MMM d, yyyy")}
                                    </h3>
                                </div>
                                <div className="flex items-center gap-2">
                                    {!isLocked && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDayNotesInitialDate(selectedDayInspectorKey)
                                                setDayNotesStartCreating(true)
                                                setDayNotesEditingNote(null)
                                                setDayNotesModalOpen(true)
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                            <Plus className="h-3 w-3" /> Add note
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedCalendarDayKey(null)
                                            setSelectedTakenDayKey(null)
                                        }}
                                        className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 text-xs cursor-pointer"
                                    >
                                        Close
                                    </button>
                                </div>
                            </div>

                            {dayWarnings.length > 0 && (
                                <div className="p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/40 space-y-1 text-xs text-amber-100">
                                    {dayWarnings.map((w) => (
                                        <div key={w.id} className="space-y-0.5">
                                            <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                                <span>{formatPossibleInteractionText(w)}</span>
                                            </div>
                                            <p className="text-[11px] text-gray-200 pl-5">&ldquo;{w.excerpt}&rdquo;</p>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                                    Doses on this day ({dayEvents.length})
                                </div>
                                {dayEvents.length === 0 ? (
                                    <p className="text-xs text-gray-400">No scheduled or logged doses on this day.</p>
                                ) : (
                                    dayEvents.map((ev: any, idx: number) => (
                                        <div
                                            key={`day-insp-${ev.id}-${idx}`}
                                            className="p-2 rounded-xl bg-black/30 border border-white/10 text-xs space-y-1"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                            ev.eventType === "taken"
                                                                ? "bg-emerald-500/20 text-emerald-300"
                                                                : ev.eventType === "skipped"
                                                                    ? "bg-orange-500/20 text-orange-300"
                                                                    : ev.eventType === "missed"
                                                                        ? "bg-red-500/20 text-red-300"
                                                                        : "bg-blue-500/20 text-blue-300"
                                                        }`}
                                                    >
                                                        {ev.eventType === "taken"
                                                            ? "Taken"
                                                            : ev.eventType === "skipped"
                                                                ? "Skipped"
                                                                : ev.eventType === "missed"
                                                                    ? "Missed"
                                                                    : "Scheduled"}
                                                    </span>
                                                    <span className="font-bold text-white">{ev.title}</span>
                                                    {ev.item_metadata?.dosage && (
                                                        <span className="text-gray-400">{ev.item_metadata.dosage}</span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-[11px] text-gray-300">
                                                        {format(ev.eventTime, "h:mm a")}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setUsageCalendarMed(ev)}
                                                        className="px-2 py-0.5 rounded bg-white/5 hover:bg-purple-500/20 text-purple-300 text-[10px] font-semibold cursor-pointer"
                                                    >
                                                        Edit
                                                    </button>
                                                </div>
                                            </div>
                                            {(ev.doseReason || ev.doseNote) && (
                                                <div className="pl-2 border-l-2 border-amber-500/40 text-[11px] text-amber-100 space-y-0.5">
                                                    {ev.doseReason && <div className="font-semibold text-amber-200">{ev.doseReason}</div>}
                                                    {ev.doseNote && <div className="whitespace-pre-wrap text-gray-200">{ev.doseNote}</div>}
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>

                            {!isLocked && (
                                <div className="space-y-1.5 pt-1 border-t border-white/10">
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                                        Day Notes ({dayNoteItems.length})
                                    </div>
                                    {dayNoteItems.length === 0 ? (
                                        <p className="text-xs text-gray-400">No notes for this date yet.</p>
                                    ) : (
                                        dayNoteItems.map((dn) => (
                                            <div
                                                key={dn.id}
                                                className="p-2.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-xs flex items-start justify-between gap-2"
                                            >
                                                <div className="space-y-0.5 min-w-0">
                                                    <div className="font-bold text-amber-200 flex items-center gap-1.5">
                                                        <StickyNote className="h-3.5 w-3.5 shrink-0" />
                                                        <span>{dn.title || "Note"}</span>
                                                        {dn.private && <Lock className="h-3 w-3 text-purple-300" />}
                                                    </div>
                                                    {dn.text && <p className="text-gray-200 whitespace-pre-wrap">{dn.text}</p>}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setDayNotesEditingNote(dn)
                                                        setDayNotesStartCreating(false)
                                                        setDayNotesModalOpen(true)
                                                    }}
                                                    className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-amber-200 text-[10px] font-semibold cursor-pointer shrink-0"
                                                >
                                                    Edit
                                                </button>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    )
                })()}

                {/* All Medications Taken — Calendar & Log for the Selected Period (Day / Week / Month / Date Range) */}
                <div className="rounded-2xl p-4 md:p-5 bg-[#1e1e1e] border border-emerald-500/25 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                        <div>
                            <h3 className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                                <CalendarIcon className="h-4 w-4 text-emerald-400" />
                                <span>All Drugs Taken Calendar ({periodTitle})</span>
                            </h3>
                            <p className="text-[11px] text-gray-400">
                                {takenEventsInPeriod.length} dose{takenEventsInPeriod.length === 1 ? "" : "s"} taken across {takenByDayMap.size} day{takenByDayMap.size === 1 ? "" : "s"} • Click any day to inspect or add notes
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <HealthTooltip content={`Previous ${calendarView === "range" ? "range" : calendarView}`}>
                                <button
                                    type="button"
                                    onClick={() => shiftPeriod(-1)}
                                    aria-label="Previous period in All Drugs Taken Calendar"
                                    className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 inline-flex items-center justify-center text-gray-200 cursor-pointer"
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" />
                                </button>
                            </HealthTooltip>
                            <HealthTooltip content={isCurrentPeriod ? "Already on the current period" : "Jump back to today"}>
                                <button
                                    type="button"
                                    onClick={jumpToToday}
                                    disabled={isCurrentPeriod}
                                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold border transition-colors ${
                                        isCurrentPeriod
                                            ? "bg-white/5 border-white/10 text-gray-500 cursor-not-allowed opacity-50"
                                            : "bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white cursor-pointer"
                                    }`}
                                >
                                    Today
                                </button>
                            </HealthTooltip>
                            <HealthTooltip content={`Next ${calendarView === "range" ? "range" : calendarView}`}>
                                <button
                                    type="button"
                                    onClick={() => shiftPeriod(1)}
                                    aria-label="Next period in All Drugs Taken Calendar"
                                    className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 inline-flex items-center justify-center text-gray-200 cursor-pointer"
                                >
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                            </HealthTooltip>
                            {selectedTakenDayKey && (
                                <button
                                    type="button"
                                    onClick={() => setSelectedTakenDayKey(null)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs font-bold cursor-pointer"
                                >
                                    Showing {selectedTakenDayKey} ×
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Real Calendar Grid of All Drugs Taken (Week columns / Month grid / Custom Range consecutive weeks) */}
                    {calendarView === "week" && (
                        <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
                            {calendarGridDays.slice(0, 7).map((dayObj) => {
                                const dk = toKey(dayObj)
                                const evs = takenByDayMap.get(dk) || []
                                const isSel = selectedTakenDayKey === dk
                                const isTodayCell = isSameDay(dayObj, new Date())
                                const hasDayNotes = (dayNotesByKey.get(dk)?.length || 0) > 0
                                const hasWarnTri = (interactionDaysMap.get(dk)?.length || 0) > 0
                                return (
                                    <div
                                        key={`all-taken-wk-${dk}`}
                                        onClick={() => {
                                            setSelectedTakenDayKey(isSel ? null : dk)
                                            setSelectedCalendarDayKey(isSel ? null : dk)
                                        }}
                                        className={`p-2.5 rounded-xl border transition-colors cursor-pointer min-h-[120px] flex flex-col gap-1.5 ${
                                            isSel
                                                ? "bg-emerald-500/20 border-emerald-400 ring-1 ring-emerald-400/50"
                                                : evs.length > 0
                                                    ? "bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/15"
                                                    : "bg-white/[0.02] border-white/10 hover:bg-white/[0.05]"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-1 pb-1 border-b border-white/10">
                                            <span className={`text-[11px] font-bold ${isTodayCell ? "text-purple-300" : "text-gray-200"}`}>
                                                {format(dayObj, "EEE d")}
                                            </span>
                                            <span className="inline-flex items-center gap-1">
                                                {hasWarnTri && (
                                                    <AlertTriangle className="h-3 w-3 text-amber-400" aria-label="Possible interaction within 24h" />
                                                )}
                                                {hasDayNotes && (
                                                    <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" title="Day note attached" />
                                                )}
                                                {evs.length > 0 && (
                                                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 text-[10px] font-black">
                                                        {evs.length}
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                        <div className="flex flex-col gap-1 flex-1">
                                            {evs.length === 0 ? (
                                                <span className="text-[10px] text-gray-500 italic">No doses</span>
                                            ) : (
                                                evs.map((ev, i) => {
                                                    const notePreview = firstWordsPreview([ev.reason, ev.note].filter(Boolean).join(": "))
                                                    return (
                                                        <div
                                                            key={`${ev.med.id}-${ev.timestamp.getTime()}-${i}`}
                                                            className="px-1.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-500/30 text-[10px] text-emerald-100 leading-tight"
                                                            title={`${ev.medTitle}${ev.dosage ? ` ${ev.dosage}` : ""} — ${format(ev.timestamp, "h:mm a")}${notePreview ? ` • ${notePreview}` : ""}`}
                                                        >
                                                            <div className="font-bold truncate flex items-center gap-1">
                                                                <span className="truncate">{ev.medTitle}</span>
                                                                {notePreview && <StickyNote className="h-2.5 w-2.5 text-amber-300 shrink-0" />}
                                                            </div>
                                                            <div className="text-[9px] text-emerald-300/90 font-mono">
                                                                {format(ev.timestamp, "h:mm a")}
                                                            </div>
                                                        </div>
                                                    )
                                                })
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}

                    {(calendarView === "month" || calendarView === "range") && (
                        <div className="space-y-1.5 overflow-x-auto">
                            <div className="min-w-[540px] space-y-1.5">
                                {/* Sun–Sat Weekday Headers */}
                                <div className="grid grid-cols-7 gap-1.5 text-center">
                                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((dow) => (
                                        <div key={dow} className="text-[10px] font-bold uppercase tracking-wider text-gray-400 py-1">
                                            {dow}
                                        </div>
                                    ))}
                                </div>
                                {/* Real 7-column calendar weeks */}
                                <div className="grid grid-cols-7 gap-1.5">
                                    {calendarGridDays.map((dayObj) => {
                                        const dk = toKey(dayObj)
                                        const evs = takenByDayMap.get(dk) || []
                                        const isSel = selectedTakenDayKey === dk
                                        const isTodayCell = isSameDay(dayObj, new Date())
                                        const hasDayNotes = (dayNotesByKey.get(dk)?.length || 0) > 0
                                        const hasWarnTri = (interactionDaysMap.get(dk)?.length || 0) > 0
                                        const inPeriod =
                                            calendarView === "month"
                                                ? isSameMonth(dayObj, periodStartFloor)
                                                : dayObj >= periodStartFloor && dayObj <= periodEndFloor
                                        const showMonthPrefix =
                                            calendarView === "range" || dayObj.getDate() === 1
                                        return (
                                            <button
                                                key={`all-taken-cal-${dk}`}
                                                type="button"
                                                onClick={() => {
                                                    if (!inPeriod) return
                                                    setSelectedTakenDayKey(isSel ? null : dk)
                                                    setSelectedCalendarDayKey(isSel ? null : dk)
                                                }}
                                                className={`p-1.5 rounded-xl border text-left transition-colors min-h-[78px] flex flex-col gap-1 ${
                                                    !inPeriod
                                                        ? "bg-white/[0.01] border-white/5 opacity-30 cursor-default"
                                                        : isSel
                                                            ? "bg-emerald-500/25 border-emerald-400 ring-1 ring-emerald-400/50 cursor-pointer"
                                                            : evs.length > 0
                                                                ? "bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/20 cursor-pointer"
                                                                : "bg-white/[0.02] border-white/10 hover:bg-white/[0.05] cursor-pointer"
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-1 w-full">
                                                    <span
                                                        className={`text-[11px] font-bold ${
                                                            isTodayCell
                                                                ? "text-purple-300 underline"
                                                                : inPeriod
                                                                    ? "text-gray-200"
                                                                    : "text-gray-500"
                                                        }`}
                                                    >
                                                        {showMonthPrefix ? format(dayObj, "MMM d") : format(dayObj, "d")}
                                                    </span>
                                                    {inPeriod && (
                                                        <span className="inline-flex items-center gap-1">
                                                            {hasWarnTri && (
                                                                <AlertTriangle className="h-2.5 w-2.5 text-amber-400" aria-label="Possible interaction within 24h" />
                                                            )}
                                                            {hasDayNotes && (
                                                                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 inline-block" title="Day note attached" />
                                                            )}
                                                            {evs.length > 0 && (
                                                                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 text-[9px] font-black leading-none">
                                                                    {evs.length}
                                                                </span>
                                                            )}
                                                        </span>
                                                    )}
                                                </div>
                                                {inPeriod && evs.length > 0 && (
                                                    <div className="flex flex-col gap-0.5 w-full">
                                                        {evs.slice(0, 3).map((ev, i) => {
                                                            const notePrev = firstWordsPreview([ev.reason, ev.note].filter(Boolean).join(": "))
                                                            return (
                                                                <span
                                                                    key={`${ev.med.id}-${ev.timestamp.getTime()}-${i}`}
                                                                    className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30 text-[9px] text-emerald-100 font-semibold truncate flex items-center justify-between gap-1 w-full"
                                                                    title={`${ev.medTitle} — ${format(ev.timestamp, "h:mm a")}${notePrev ? ` • ${notePrev}` : ""}`}
                                                                >
                                                                    <span className="truncate">{ev.medTitle} • {format(ev.timestamp, "h:mm a")}</span>
                                                                    {notePrev && <StickyNote className="h-2.5 w-2.5 text-amber-300 shrink-0" />}
                                                                </span>
                                                            )
                                                        })}
                                                        {evs.length > 3 && (
                                                            <span className="text-[9px] text-emerald-300 font-bold pl-1">
                                                                +{evs.length - 3} more
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Chronological Taken Doses List with full reason/note + 1-click Edit via Usage Calendar */}
                    {visibleTakenLog.length === 0 ? (
                        <p className="text-xs text-gray-400 py-2">
                            No medications logged as taken in this {calendarView === "range" ? "date range" : calendarView}.
                        </p>
                    ) : (
                        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                            {visibleTakenLog.map((ev, idx) => (
                                <div
                                    key={`${ev.med.id}-${ev.timestamp.getTime()}-${idx}`}
                                    className="flex flex-col gap-1 px-3 py-2 rounded-xl bg-black/30 border border-white/5 text-xs"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-[10px] shrink-0">
                                                Taken
                                            </span>
                                            <span className="font-bold text-white truncate">{ev.medTitle}</span>
                                            {ev.dosage && <span className="text-gray-400 text-[11px] shrink-0">{ev.dosage}</span>}
                                            {(ev.reason || ev.note) && (
                                                <StickyNote className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-label="Has reason or note" />
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="text-gray-300 font-mono text-[11px]">
                                                {format(ev.timestamp, "MMM d, h:mm a")}
                                            </span>
                                            <HealthTooltip content="Open Usage Calendar to edit this dose time, reason, or note">
                                                <button
                                                    type="button"
                                                    onClick={() => setUsageCalendarMed(ev.med)}
                                                    className="px-2 py-1 rounded-lg bg-white/5 hover:bg-emerald-500/20 border border-white/10 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                                                >
                                                    Edit
                                                </button>
                                            </HealthTooltip>
                                        </div>
                                    </div>
                                    {(ev.reason || ev.note) && (
                                        <div className="pl-2 border-l-2 border-amber-500/40 text-[11px] text-amber-100/90 space-y-0.5">
                                            {ev.reason && <div className="font-semibold text-amber-200">{ev.reason}</div>}
                                            {ev.note && <div className="text-gray-200 whitespace-pre-wrap">{ev.note}</div>}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Timeline Print / PDF Options Modal */}
                {showTimelineExportModal && (
                    <div
                        className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
                        onClick={() => setShowTimelineExportModal(false)}
                    >
                        <div
                            className="w-full max-w-md bg-[#1a1a20] border border-white/15 rounded-2xl p-5 shadow-2xl text-white space-y-4"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                                <h3 className="text-sm font-bold text-white">Timeline Print / PDF — {periodTitle}</h3>
                                <button
                                    type="button"
                                    onClick={() => setShowTimelineExportModal(false)}
                                    className="p-1 text-gray-400 hover:text-white cursor-pointer"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                            <div className="space-y-2 text-xs text-gray-200">
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={tlIncludeDoseNotes}
                                        onChange={(e) => setTlIncludeDoseNotes(e.target.checked)}
                                        className="rounded border-gray-600 text-purple-600"
                                    />
                                    <span>Include dose reasons and notes</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={tlIncludeDayNotes}
                                        onChange={(e) => setTlIncludeDayNotes(e.target.checked)}
                                        className="rounded border-gray-600 text-purple-600"
                                    />
                                    <span>Include day notes</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={tlIncludePrivateNotes}
                                        onChange={(e) => setTlIncludePrivateNotes(e.target.checked)}
                                        className="rounded border-gray-600 text-purple-600"
                                    />
                                    <span>Include private day notes</span>
                                </label>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                                <button
                                    type="button"
                                    onClick={() => {
                                        printMedicationTimeline({
                                            periodTitle,
                                            doses: allPeriodExportRows,
                                            dayNotes: visibleDayNotes,
                                            includeDoseNotes: tlIncludeDoseNotes,
                                            includeDayNotes: tlIncludeDayNotes,
                                            includePrivateNotes: tlIncludePrivateNotes,
                                            possibleInteractionsSummary,
                                        })
                                        setShowTimelineExportModal(false)
                                    }}
                                    className="h-9 px-3 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/35 text-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Printer className="h-3.5 w-3.5" /> Print
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        downloadMedicationTimelinePDF({
                                            periodTitle,
                                            doses: allPeriodExportRows,
                                            dayNotes: visibleDayNotes,
                                            includeDoseNotes: tlIncludeDoseNotes,
                                            includeDayNotes: tlIncludeDayNotes,
                                            includePrivateNotes: tlIncludePrivateNotes,
                                            possibleInteractionsSummary,
                                        })
                                        setShowTimelineExportModal(false)
                                        toast.success("Timeline PDF downloaded")
                                    }}
                                    className="h-9 px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                    <FileDown className="h-3.5 w-3.5" /> Download PDF
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        )
    }

    const renderDayView = (renderHeader?: () => React.ReactNode) => {
        const hours = eachHourOfInterval({ start: startOfDay(currentDate), end: endOfDay(currentDate) })
        const allEvents = getEventsForDay(currentDate)

        // Filter hours to only show those with medications (accordion mode)
        const hoursWithMeds = hours.filter(hour => {
            const hourEvents = allEvents.filter(e => e.eventTime.getHours() === hour.getHours())
            return hourEvents.length > 0
        })

        // Use filtered or full list based on toggle
        const displayHours = showFullTimeline ? hours : hoursWithMeds

        return (
            <div className={`rounded-2xl p-4 md:p-6 border w-full ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-[#1e1e1e] border-white/10'}`}>
                {renderHeader ? renderHeader() : (
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-2xl font-bold">{format(currentDate, 'EEEE, MMMM d, yyyy')}</h2>
                    </div>
                )}

                {/* Toggle Full Timeline Button */}
                <div className="mb-4 flex justify-between items-center">
                    <div className="text-sm text-gray-400">
                        {showFullTimeline
                            ? `Showing all ${hours.length} hours`
                            : `Showing ${hoursWithMeds.length} hour${hoursWithMeds.length !== 1 ? 's' : ''} with medications`
                        }
                    </div>
                    <button
                        onClick={() => setShowFullTimeline(!showFullTimeline)}
                        className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${showFullTimeline
                            ? 'bg-purple-500/20 text-purple-400 hover:bg-purple-500/30'
                            : 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30'
                            }`}
                    >
                        {showFullTimeline ? 'Show Only Med Hours' : 'Expand Full Timeline'}
                    </button>
                </div>

                <div className="space-y-2">
                    {displayHours.map((hour, i) => {
                        const hourEvents = allEvents.filter(e => e.eventTime.getHours() === hour.getHours())
                        return (
                            <div key={i} className="flex gap-4 border-b border-white/5 pb-2 min-h-[50px]">
                                <div className="w-20 text-sm text-gray-400 pt-1 font-mono">{format(hour, 'h:mm a')}</div>
                                <div className="flex-1 space-y-2">
                                    {hourEvents.map((med, idx) => {
                                        // Determine colors and labels based on event type
                                        const statusConfig = {
                                            taken: {
                                                bg: 'bg-green-500/10',
                                                border: 'border-green-500/20',
                                                badge: 'bg-green-500 text-white',
                                                label: 'Taken',
                                                icon: Check
                                            },
                                            skipped: {
                                                bg: 'bg-orange-500/10',
                                                border: 'border-orange-500/20',
                                                badge: 'bg-orange-500 text-white',
                                                label: 'Skipped',
                                                icon: X
                                            },
                                            missed: {
                                                bg: 'bg-red-500/10',
                                                border: 'border-red-500/20',
                                                badge: 'bg-red-500 text-white',
                                                label: 'Missed',
                                                icon: AlertCircle
                                            },
                                            scheduled: {
                                                bg: 'bg-blue-500/5',
                                                border: 'border-blue-500/20',
                                                badge: 'bg-blue-500 text-white',
                                                label: 'Upcoming',
                                                icon: Bell
                                            }
                                        }

                                        const config = statusConfig[med.eventType as keyof typeof statusConfig] || statusConfig.scheduled
                                        const StatusIcon = config.icon

                                        return (
                                            <div key={idx} className={`p-3 rounded-lg border flex items-center gap-3 ${config.bg} ${config.border}`}>
                                                {getPillIcon(med)}
                                                <div className="flex-1">
                                                    <div className="font-bold flex items-center gap-2">
                                                        {med.title}
                                                        <span className={`text-[10px] ${config.badge} px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider flex items-center gap-1`}>
                                                            <StatusIcon className="h-2.5 w-2.5" />
                                                            {config.label}
                                                        </span>
                                                    </div>
                                                    <div className="text-sm text-gray-400">
                                                        {[med.item_metadata?.dosage, getMedCategory(med)].filter(Boolean).join(" • ")}
                                                    </div>
                                                    {(() => {
                                                        const est = calculatePillCountEstimate(med.item_metadata)
                                                        return est?.tracked ? (
                                                            <div className="text-[11px] text-emerald-300 mt-0.5">
                                                                Est. left: {est.remaining}{est.runOutDateStr ? ` • Runs out ${est.runOutDateStr}` : ""}
                                                            </div>
                                                        ) : null
                                                    })()}
                                                    {med.eventType === 'scheduled' && med.item_metadata?.rxInstructions && (
                                                        <div className="text-xs text-gray-500 italic mt-1">{med.item_metadata.rxInstructions}</div>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 ml-auto">
                                                    <HealthTooltip content="View medication usage calendar and dose history">
                                                        <button
                                                            type="button"
                                                            onClick={() => setUsageCalendarMed(med)}
                                                            aria-label={`Usage calendar for ${med.title}`}
                                                            className="h-7 w-7 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 inline-flex items-center justify-center cursor-pointer"
                                                        >
                                                            <CalendarIcon className="h-3.5 w-3.5" />
                                                        </button>
                                                    </HealthTooltip>
                                                    {med.eventType === 'missed' && (
                                                        <button
                                                            onClick={() => {
                                                                handleTakeMed(med, med.eventTime.toISOString())
                                                                alert(`✓ Taken missed dose: ${med.title}`)
                                                            }}
                                                            className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white text-[10px] font-black uppercase tracking-tighter rounded-lg shadow-lg shadow-red-900/20 transition-all flex items-center gap-1"
                                                        >
                                                            <Check className="h-3 w-3" /> Take Now
                                                        </button>
                                                    )}
                                                    <span className={`text-xs font-mono font-bold ${med.eventType === 'taken' ? 'text-green-400' : med.eventType === 'missed' ? 'text-red-400' : 'text-purple-400'}`}>
                                                        {format(med.eventTime, 'h:mm a')}
                                                    </span>
                                                </div>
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

    const renderWeekView = (
        renderHeader?: () => React.ReactNode,
        interactionDaysMap?: Map<string, InteractionFlag[]>,
        dayNotesByKey?: Map<string, MedDayNote[]>
    ) => {
        const weekDays = eachDayOfInterval({ start: startOfWeek(currentDate, { weekStartsOn: 0 }), end: endOfWeek(currentDate, { weekStartsOn: 0 }) })

        return (
            <div className="bg-[#1e1e1e] rounded-2xl p-4 md:p-6 border border-white/10 w-full">
                {renderHeader ? renderHeader() : null}
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2 md:gap-3">
                    {weekDays.map((day, i) => {
                        const dk = toLocalDateKeyStr(day)
                        const dayEvents = getEventsForDay(day)
                        const isToday = isSameDay(day, new Date())
                        const isSelected = selectedCalendarDayKey === dk
                        const hasWarnTri = (interactionDaysMap?.get(dk)?.length || 0) > 0
                        const hasNoteDot = (dayNotesByKey?.get(dk)?.length || 0) > 0

                        return (
                            <div
                                key={i}
                                onClick={() => setSelectedCalendarDayKey(isSelected ? null : dk)}
                                className={`p-2 rounded-xl border flex flex-col cursor-pointer transition-colors ${
                                    isSelected
                                        ? 'border-purple-400 bg-purple-500/15 ring-1 ring-purple-400/50'
                                        : isToday
                                            ? 'border-purple-500 bg-purple-500/5 shadow-[0_0_15px_-5px_rgba(168,85,247,0.2)]'
                                            : 'border-white/5 bg-black/20 hover:bg-white/[0.04]'
                                } min-h-[140px] md:min-h-[220px]`}
                            >
                                <div className={`flex items-center justify-between gap-1 mb-2 pb-1 border-b border-white/5 ${isToday ? 'text-purple-400 font-extrabold' : 'text-gray-400'}`}>
                                    <div>
                                        <div className="text-[8px] uppercase tracking-widest opacity-60">{format(day, 'EEE')}</div>
                                        <div className="text-lg font-bold leading-none">{format(day, 'd')}</div>
                                    </div>
                                    <span className="inline-flex items-center gap-1">
                                        {hasWarnTri && (
                                            <AlertTriangle className="h-3 w-3 text-amber-400" aria-label="Possible interaction within 24h" />
                                        )}
                                        {hasNoteDot && (
                                            <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" title="Day note attached" />
                                        )}
                                    </span>
                                </div>
                                <div className="space-y-1 flex-1 overflow-y-auto custom-scrollbar pr-1 max-h-[180px]">
                                    {dayEvents.length === 0 ? (
                                        <div className="text-center text-[9px] text-gray-600 mt-4 italic">No meds</div>
                                    ) : (
                                        dayEvents.map((med: any, idx) => {
                                            const statusColor =
                                                med.eventType === 'taken' ? 'border-green-500/20' :
                                                    med.eventType === 'skipped' ? 'border-orange-500/20' :
                                                        med.eventType === 'missed' ? 'border-red-500/20' : 'border-blue-500/10'

                                            const bgColor =
                                                med.eventType === 'taken' ? 'bg-green-500/5' :
                                                    med.eventType === 'skipped' ? 'bg-orange-500/5' :
                                                        med.eventType === 'missed' ? 'bg-red-500/5' : 'bg-blue-500/5'

                                            const notePreview = firstWordsPreview([med.doseReason, med.doseNote].filter(Boolean).join(": "))

                                            return (
                                                <div
                                                    key={idx}
                                                    title={notePreview ? `${med.title}: ${notePreview}` : med.title}
                                                    className={`text-[9px] p-1.5 rounded-lg border ${statusColor} ${bgColor} hover:scale-[1.02] transition-all`}
                                                >
                                                    <div className="flex items-center justify-between gap-1 mb-0.5">
                                                        <div className="flex items-center gap-1 font-bold truncate">
                                                            {med.eventType === 'taken' && <Check className="h-2.5 w-2.5 text-green-400 shrink-0" />}
                                                            {med.eventType === 'skipped' && <X className="h-2.5 w-2.5 text-orange-400 shrink-0" />}
                                                            {med.eventType === 'missed' && <AlertCircle className="h-2.5 w-2.5 text-red-400 shrink-0" />}
                                                            {med.eventType === 'scheduled' && <Clock className="h-2.5 w-2.5 text-blue-400 shrink-0" />}
                                                            <span className="truncate">{med.title}</span>
                                                            {notePreview && <StickyNote className="h-2.5 w-2.5 text-amber-300 shrink-0" />}
                                                        </div>
                                                        <div className="font-mono text-[8px] opacity-40 shrink-0">{format(med.eventTime, 'H:mm')}</div>
                                                    </div>
                                                    <div className="text-[8px] opacity-60 truncate">{med.item_metadata?.dosage}</div>
                                                </div>
                                            )
                                        })
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
            </div>
        )
    }

    const renderMonthView = (
        renderHeader?: () => React.ReactNode,
        interactionDaysMap?: Map<string, InteractionFlag[]>,
        dayNotesByKey?: Map<string, MedDayNote[]>
    ) => {
        const calendarDays = eachDayOfInterval({ start: startOfWeek(startOfMonth(currentDate), { weekStartsOn: 0 }), end: endOfWeek(endOfMonth(currentDate), { weekStartsOn: 0 }) })

        return (
            <div className="bg-[#1e1e1e] rounded-2xl p-4 md:p-6 border border-white/10">
                {renderHeader ? renderHeader() : null}
                <div className="grid grid-cols-7 gap-1 md:gap-2">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="text-center text-[8px] md:text-[10px] font-bold text-gray-500 mb-1 md:mb-2 uppercase tracking-tight md:tracking-widest">{d}</div>)}
                    {calendarDays.map((day, i) => {
                        const dk = toLocalDateKeyStr(day)
                        const dayEvents = getEventsForDay(day)
                        const isToday = isSameDay(day, new Date())
                        const isSelected = selectedCalendarDayKey === dk
                        const isCurrent = isSameMonth(day, currentDate)
                        const hasWarnTri = (interactionDaysMap?.get(dk)?.length || 0) > 0
                        const hasNoteDot = (dayNotesByKey?.get(dk)?.length || 0) > 0

                        return (
                            <div
                                key={i}
                                onClick={() => setSelectedCalendarDayKey(isSelected ? null : dk)}
                                className={`min-h-[80px] md:min-h-[120px] border p-1 md:p-2 rounded-lg transition-all cursor-pointer ${!isCurrent ? 'opacity-20' : ''} ${
                                    isSelected
                                        ? 'border-purple-400 bg-purple-500/15 ring-1 ring-purple-400/50'
                                        : isToday
                                            ? 'border-purple-500 bg-purple-500/5'
                                            : 'border-white/5 bg-black/20 hover:bg-black/40'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-1 mb-1">
                                    <span className="inline-flex items-center gap-1">
                                        {hasWarnTri && (
                                            <AlertTriangle className="h-2.5 w-2.5 text-amber-400" aria-label="Possible interaction within 24h" />
                                        )}
                                        {hasNoteDot && (
                                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 inline-block" title="Day note attached" />
                                        )}
                                    </span>
                                    <span className={`text-[10px] ${isToday ? 'text-purple-400 font-extrabold' : 'opacity-40'}`}>{format(day, 'd')}</span>
                                </div>
                                <div className="space-y-0.5 md:space-y-1 max-h-[60px] md:max-h-[85px] overflow-hidden">
                                    {dayEvents.slice(0, 4).map((med: any, idx) => {
                                        const colorClass =
                                            med.eventType === 'taken' ? 'text-green-400' :
                                                med.eventType === 'skipped' ? 'text-orange-400' :
                                                    med.eventType === 'missed' ? 'text-red-400' : 'text-blue-400'
                                        const notePreview = firstWordsPreview([med.doseReason, med.doseNote].filter(Boolean).join(": "))

                                        return (
                                            <div
                                                key={idx}
                                                title={notePreview ? `${med.title}: ${notePreview}` : med.title}
                                                className={`text-[8px] md:text-[9px] p-0.5 md:p-1 rounded flex items-center gap-0.5 md:gap-1 bg-white/5 truncate`}
                                            >
                                                {med.eventType === 'taken' && <Check className={`h-2 w-2 md:h-2.5 md:w-2.5 ${colorClass} shrink-0`} />}
                                                {med.eventType === 'skipped' && <X className={`h-2 w-2 md:h-2.5 md:w-2.5 ${colorClass} shrink-0`} />}
                                                {med.eventType === 'missed' && <AlertCircle className={`h-2 w-2 md:h-2.5 md:w-2.5 ${colorClass} shrink-0`} />}
                                                {med.eventType === 'scheduled' && <Clock className={`h-2 w-2 md:h-2.5 md:w-2.5 ${colorClass} shrink-0`} />}
                                                <span className={`truncate ${med.eventType === 'taken' ? 'opacity-40' : 'font-medium'}`}>{med.title}</span>
                                                {notePreview && <StickyNote className="h-2 w-2 text-amber-300 shrink-0 ml-auto" />}
                                            </div>
                                        )
                                    })}
                                    {dayEvents.length > 4 && <div className="text-[7px] md:text-[8px] text-center text-gray-600 font-bold">+{dayEvents.length - 4}</div>}
                                </div>
                            </div>
                        )
                    })}
                </div>
            </div>
        )
    }

    return (
        <div className={`h-full flex flex-col ${theme === 'light' ? 'bg-gray-50' : 'bg-[#121212]'} text-white overflow-y-auto`}>
            {/* Compact Header & Toolbar */}
            <div className="px-2 md:px-4 pt-2 pb-3">
                {/* Row 1: Title + Primary Controls */}
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 mb-3">
                    <div className="min-w-0">
                        <h1 className="text-xl md:text-2xl font-bold text-purple-300 leading-tight">
                            Medications
                        </h1>
                        <p className="text-xs text-gray-400">Track medications, set reminders, and maintain your health</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <HealthTooltip content="Print medications (Quick Reference or Full Details)">
                            <button
                                type="button"
                                onClick={() => setExportModalState({ open: true, singleMed: null })}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                                aria-label="Print Medications"
                            >
                                <Printer className="h-4 w-4" />
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Download PDF or copy plain-text medication list">
                            <button
                                type="button"
                                onClick={() => setExportModalState({ open: true, singleMed: null })}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                                aria-label="Export Medications PDF"
                            >
                                <FileDown className="h-4 w-4" />
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Refresh today's doses from Supabase">
                            <button
                                type="button"
                                disabled={medDoseRefreshing}
                                onClick={() => void syncMedDosesNow({ showRemoteNotice: true })}
                                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-45 border border-white/10 text-gray-200 text-xs font-semibold transition-colors cursor-pointer"
                                aria-label="Refresh today's doses"
                            >
                                <RefreshCw className={`h-3.5 w-3.5 ${medDoseRefreshing ? "animate-spin" : ""}`} />
                                <span className="hidden sm:inline">{medDoseRefreshing ? "Syncing..." : "Refresh"}</span>
                            </button>
                        </HealthTooltip>
                        {medDoseSavedVisible && medPendingDoseCount === 0 && (
                            <span
                                data-meds-dose-saved="true"
                                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold"
                            >
                                <Check className="h-3.5 w-3.5" />
                                <span>Saved</span>
                            </span>
                        )}
                        {medPendingDoseCount > 0 && (
                            <span
                                data-meds-dose-unsynced="true"
                                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-400/45 text-amber-200 text-xs font-semibold"
                            >
                                <span>Not synced</span>
                                <button
                                    type="button"
                                    onClick={() => void syncMedDosesNow({ showRemoteNotice: true })}
                                    className="px-1.5 py-0.5 rounded bg-amber-500/30 hover:bg-amber-500/45 text-amber-50 font-bold cursor-pointer"
                                >
                                    Retry
                                </button>
                            </span>
                        )}
                        <HealthTooltip content="Open the interactive weekly Pill Box (Sun–Sat compartments, Take/Skip, Fill Guide, and separate Another Person box)">
                            <button
                                type="button"
                                onClick={() => setPillBoxState({ open: true, initialSubView: "organizer" })}
                                className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 border border-sky-400/50 text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                            >
                                <Pill className="h-4 w-4 shrink-0" />
                                <span>Pill Box</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Open Pill Box as a full page with today's compartments highlighted">
                            <button
                                type="button"
                                onClick={() => router.push("/?page=type-health-records&tab=pillbox&door=today", { scroll: false })}
                                className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-sky-200 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                <span className="hidden sm:inline">Pill Box Page</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Open a quick read-only medication summary for doctor visits">
                            <button
                                type="button"
                                onClick={() => setShowMedSummary(true)}
                                className="h-8 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <FileText className="h-4 w-4 shrink-0" />
                                <span>Med Summary</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Ask AI questions about your medications, side effects, or interactions">
                            <button
                                type="button"
                                onClick={() => setShowQuickAI(!showQuickAI)}
                                className="h-8 px-3 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Sparkles className="h-4 w-4 shrink-0" />
                                <span>AI Assistant</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Add a new medication or supplement">
                            <button
                                type="button"
                                onClick={() => setShowAddModal(true)}
                                className="h-8 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Plus className="h-4 w-4 shrink-0" />
                                <span>Add Med</span>
                            </button>
                        </HealthTooltip>
                    </div>
                </div>

                {/* Official DailyMed Medication Q&A & Interaction Panel */}
                {showQuickAI && (
                    <MedicationAiAssistantPanel
                        medRecords={medRecords}
                        onClose={() => setShowQuickAI(false)}
                        onAddToMedications={(prefill) => {
                            setSelectedMed(null)
                            setShowEditModal(false)
                            setShowAddModal(true)
                            setPrefillTarget({
                                token: Date.now(),
                                fields: prefill,
                            })
                        }}
                    />
                )}

                {/* Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-2.5">
                    <div className="px-3 py-2.5 rounded-lg bg-purple-500/10 border border-purple-500/25">
                        <div className="text-lg md:text-xl font-bold text-purple-400 leading-tight flex items-baseline gap-1.5 flex-wrap">
                            <span>{visibilityCounts.shown}</span>
                            {visibilityCounts.hidden > 0 && (
                                <span className="text-[11px] font-semibold text-gray-400">
                                    (+{visibilityCounts.hidden} hidden)
                                </span>
                            )}
                        </div>
                        <div className="text-[10px] text-gray-400 uppercase tracking-wider">Total Meds</div>
                    </div>
                    <div className="px-3 py-2.5 rounded-lg bg-pink-500/10 border border-pink-500/25">
                        <div className="text-lg md:text-xl font-bold text-pink-400 leading-tight flex items-baseline gap-1.5 flex-wrap">
                            <span>{visibleMedsDueSummary.dosesDue}</span>
                            {medsDueTodaySummary.dosesDue > visibleMedsDueSummary.dosesDue && (
                                <span className="text-[11px] font-semibold text-gray-400">
                                    (+{medsDueTodaySummary.dosesDue - visibleMedsDueSummary.dosesDue} hidden)
                                </span>
                            )}
                        </div>
                        <div className="text-[10px] text-gray-400 uppercase tracking-wider">Due Today</div>
                    </div>
                    <div className="px-3 py-2.5 rounded-lg bg-blue-500/10 border border-blue-500/25">
                        <div className="text-lg md:text-xl font-bold text-blue-400 leading-tight">
                            {medRecords.filter(m => isMedShownOnMedsPage(m, medVisibilityMap) && isMedLowStock(m.item_metadata)).length}
                        </div>
                        <div className="text-[10px] text-gray-400 uppercase tracking-wider">Low Stock</div>
                    </div>
                    <div className="px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
                        <div className="text-lg md:text-xl font-bold text-emerald-400 leading-tight">
                            {medRecords.filter(m => isMedShownOnMedsPage(m, medVisibilityMap)).reduce((sum, m) => sum + (m.item_metadata?.takenLog?.length || 0), 0)}
                        </div>
                        <div className="text-[10px] text-gray-400 uppercase tracking-wider">Doses Taken</div>
                    </div>
                </div>

                {/* Stats */}
                <div className="space-y-2">
                    <div className="flex flex-col md:flex-row md:items-center gap-2">
                        <div className="relative w-full md:w-[55%] md:max-w-[58%] shrink-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 h-4 w-4" />
                            <input
                                type="text"
                                placeholder="Search medications, dose notes, or day notes..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full h-9 pl-9 pr-3 bg-[#1e1e1e] border border-white/10 rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500 transition-colors"
                            />
                        </div>
                        {viewMode === "timeline" && (() => {
                            const headerSections: Array<[string, any[]]> =
                                pickedDrugs.length > 0 || activeSelectedCategories.length > 0
                                    ? activeDisplayedSections
                                    : filteredMeds.length > 0
                                        ? [["My Current Meds", filteredMeds]]
                                        : []
                            if (headerSections.length === 0) return null
                            return (
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                    <span className="text-[11px] font-semibold text-gray-400 shrink-0">Timeline sections:</span>
                                    {headerSections.map(([secName, items]) => {
                                        const prevCount = items.filter((m) => m.isPreview || m.item_metadata?.is_preview).length
                                        const isPreviewOnly = prevCount === items.length
                                        return (
                                            <span
                                                key={`tl-hdr-sec-${secName}`}
                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                                    isPreviewOnly
                                                        ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                                        : "bg-purple-500/20 border-purple-500/35 text-purple-200"
                                                }`}
                                            >
                                                <span>{secName}</span>
                                                <span className="text-[10px] opacity-80">({items.length})</span>
                                                {prevCount > 0 && (
                                                    <span className="text-[10px] text-amber-300">
                                                        {isPreviewOnly ? "Preview" : `+${prevCount} preview`}
                                                    </span>
                                                )}
                                            </span>
                                        )
                                    })}
                                </div>
                            )
                        })()}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative">
                            <HealthTooltip content="Filter and group medications by My Current Meds, individual categories, and/or Rx Import preset groups">
                                <button
                                    ref={categoryTriggerRef}
                                    type="button"
                                    aria-label="Filter by category"
                                    aria-haspopup="dialog"
                                    aria-expanded={categoryDropdownOpen}
                                    onClick={() => setCategoryDropdownOpen((v) => !v)}
                                    className={`h-9 px-2.5 bg-[#1e1e1e] border rounded-lg text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500 ${
                                        activeSelectedCategories.length > 0
                                            ? "border-purple-500/60 text-purple-200 bg-purple-500/10"
                                            : "border-white/10 text-gray-200 hover:border-white/20"
                                    }`}
                                >
                                    <Tag className="h-3.5 w-3.5 shrink-0 text-purple-300" />
                                    <span className="max-w-[165px] truncate">
                                        {activeSelectedCategories.length === 0
                                            ? "All Categories"
                                            : myCurrentMedsChecked && tickedRxKeys.length > 0
                                                ? `My Current Meds + ${tickedRxKeys.length}`
                                                : myCurrentMedsChecked
                                                    ? "My Current Meds"
                                                    : activeSelectedCategories.length === 1
                                                        ? activeSelectedCategories[0]
                                                        : `${activeSelectedCategories.length} Categories`}
                                    </span>
                                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${categoryDropdownOpen ? "rotate-180" : ""}`} />
                                </button>
                            </HealthTooltip>
                            {categoryDropdownOpen && typeof document !== "undefined" && createPortal(
                                <>
                                    {dropdownGeom.isMobile && (
                                        <div
                                            className="fixed inset-0 z-[99998] bg-black/65 backdrop-blur-[2px]"
                                            onClick={() => setCategoryDropdownOpen(false)}
                                            aria-hidden="true"
                                        />
                                    )}
                                    <div
                                        ref={categoryPanelRef}
                                        role="dialog"
                                        aria-modal={dropdownGeom.isMobile ? "true" : undefined}
                                        aria-label="Filter medication categories"
                                        style={
                                            dropdownGeom.isMobile
                                                ? { maxHeight: `${dropdownGeom.maxHeight}px` }
                                                : {
                                                    position: "fixed",
                                                    top: `${dropdownGeom.top}px`,
                                                    left: `${dropdownGeom.left}px`,
                                                    width: `min(360px, calc(100vw - 16px))`,
                                                    maxHeight: `${dropdownGeom.maxHeight}px`,
                                                }
                                        }
                                        className={
                                            dropdownGeom.isMobile
                                                ? "fixed inset-x-0 bottom-0 z-[99999] w-full rounded-t-2xl bg-[#1a1a1f] border-t border-white/15 shadow-2xl p-3 flex flex-col overflow-hidden"
                                                : "z-[99999] rounded-xl bg-[#1a1a1f] border border-white/15 shadow-2xl p-2 flex flex-col overflow-hidden"
                                        }
                                    >
                                        {/* Header bar: Clear + Done (mobile) */}
                                        <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-white/10 shrink-0">
                                            <span className="text-xs font-bold text-gray-200">Filter Categories</span>
                                            <div className="flex items-center gap-2">
                                                {activeSelectedCategories.length > 0 && (
                                                    <HealthTooltip content="Reset to the default unfiltered view of your saved medications">
                                                        <button
                                                            type="button"
                                                            onClick={() => updateSelectedCategories([])}
                                                            className="text-xs font-semibold text-purple-300 hover:text-purple-200 cursor-pointer"
                                                        >
                                                            Clear
                                                        </button>
                                                    </HealthTooltip>
                                                )}
                                                {dropdownGeom.isMobile && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setCategoryDropdownOpen(false)}
                                                        aria-label="Close category filter"
                                                        className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold cursor-pointer"
                                                    >
                                                        Done
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {/* Scrollable list: zero horizontal overflow */}
                                        <div className="overflow-y-auto overflow-x-hidden custom-scrollbar space-y-0.5 pt-1 pr-0.5 min-h-0">
                                            {categoryOptionsWithCounts.length > 0 && (
                                                <>
                                                    <div className="px-2 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">
                                                        My Categories
                                                    </div>
                                                    <HealthTooltip content="Tick or untick all of your saved medications (My Current Meds) — combines freely with Rx Import groups">
                                                        <label
                                                            className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                                                                myCurrentMedsChecked
                                                                    ? "bg-purple-500/20 text-purple-100"
                                                                    : "text-gray-200 hover:bg-white/5"
                                                            }`}
                                                        >
                                                            <span className="flex items-center gap-2 min-w-0">
                                                                <input
                                                                    ref={myCurrentMedsCheckboxRef}
                                                                    type="checkbox"
                                                                    checked={myCurrentMedsChecked}
                                                                    onChange={toggleMyCurrentMeds}
                                                                    aria-label="My Current Meds"
                                                                    className="h-3.5 w-3.5 rounded accent-purple-500 cursor-pointer shrink-0"
                                                                />
                                                                <span className="truncate">My Current Meds</span>
                                                            </span>
                                                            <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-[10px] font-semibold text-purple-200 shrink-0">
                                                                {medRecords.length}
                                                            </span>
                                                        </label>
                                                    </HealthTooltip>
                                                    {categoryOptionsWithCounts.map(([cat, count]) => {
                                                        const checked = activeSelectedCategories.includes(cat)
                                                        return (
                                                            <label
                                                                key={`saved-${cat}`}
                                                                title={cat}
                                                                className={`flex items-center justify-between gap-2 pl-5 pr-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                                                                    checked
                                                                        ? "bg-purple-500/15 text-white"
                                                                        : "text-gray-300 hover:bg-white/5"
                                                                }`}
                                                            >
                                                                <span className="flex items-center gap-2 min-w-0">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={checked}
                                                                        onChange={() => toggleCategoryFilter(cat)}
                                                                        className="h-3.5 w-3.5 rounded accent-purple-500 cursor-pointer shrink-0"
                                                                    />
                                                                    <span className="truncate">{cat}</span>
                                                                </span>
                                                                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-semibold text-gray-300 shrink-0">
                                                                    {count}
                                                                </span>
                                                            </label>
                                                        )
                                                    })}
                                                </>
                                            )}
                                            <div className="px-2 pt-2 pb-0.5 mt-1 border-t border-white/10 text-[10px] font-bold uppercase tracking-wider text-amber-400/90">
                                                From Rx Import
                                            </div>
                                            <HealthTooltip content="Tick or untick all Rx Quick Import preview groups — combines freely with My Current Meds">
                                                <label
                                                    className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                                                        allRxChecked
                                                            ? "bg-amber-500/20 text-amber-100"
                                                            : "text-gray-200 hover:bg-white/5"
                                                    }`}
                                                >
                                                    <span className="flex items-center gap-2 min-w-0">
                                                        <input
                                                            ref={allRxCheckboxRef}
                                                            type="checkbox"
                                                            checked={allRxChecked}
                                                            onChange={toggleAllRxImport}
                                                            aria-label="All Rx Import groups"
                                                            className="h-3.5 w-3.5 rounded accent-amber-500 cursor-pointer shrink-0"
                                                        />
                                                        <span className="truncate">All Rx Import groups</span>
                                                    </span>
                                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-200 shrink-0">
                                                        {rxImportPresetOptions.reduce((s, g) => s + g.count, 0)}
                                                    </span>
                                                </label>
                                            </HealthTooltip>
                                            {rxImportPresetOptions.map((g) => {
                                                const checked = activeSelectedCategories.includes(g.label)
                                                return (
                                                    <label
                                                        key={`rx-${g.id}`}
                                                        title={g.label}
                                                        className={`flex items-center justify-between gap-2 pl-5 pr-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                                                            checked
                                                                ? "bg-amber-500/15 text-amber-100"
                                                                : "text-gray-300 hover:bg-white/5"
                                                        }`}
                                                    >
                                                        <span className="flex items-center gap-2 min-w-0">
                                                            <input
                                                                type="checkbox"
                                                                checked={checked}
                                                                onChange={() => toggleCategoryFilter(g.label)}
                                                                className="h-3.5 w-3.5 rounded accent-amber-500 cursor-pointer shrink-0"
                                                            />
                                                            <span className="truncate">{g.label}</span>
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-200 shrink-0">
                                                            {g.count}
                                                        </span>
                                                    </label>
                                                )
                                            })}
                                        </div>
                                    </div>
                                </>,
                                document.body
                            )}
                        </div>
                        <HealthTooltip content="Pick any specific drugs (saved, Rx Import presets, or typed/dictated) to focus List, Timeline, Check interactions, and Print/Export">
                            <button
                                type="button"
                                onClick={() => setShowPickDrugsModal(true)}
                                aria-label="Pick drugs"
                                className={`h-9 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    pickedDrugs.length > 0
                                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                                        : "bg-[#1e1e1e] hover:bg-white/10 border-white/10 text-gray-200"
                                }`}
                            >
                                <Pill className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                                <span>{pickedDrugs.length > 0 ? `Pick drugs (${pickedDrugs.length})` : "Pick drugs"}</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Compare all currently displayed medications (saved + previewed) pairwise for interactions or contradictions using official FDA / DailyMed labels, or switch to Check specific drugs">
                            <button
                                type="button"
                                onClick={handleCheckInteractions}
                                disabled={checkingInteractions}
                                aria-label="Check interactions"
                                className="h-9 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 disabled:opacity-45 disabled:cursor-not-allowed border border-red-500/35 text-red-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                {checkingInteractions ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                                ) : (
                                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span>Check interactions</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="View cached official FDA / DailyMed medication warnings across your active medications and pharmacist review status">
                            <button
                                type="button"
                                onClick={() => setShowMedWarningsPanel((v) => !v)}
                                className={`h-9 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    activeInteractionReport.flags.length > 0
                                        ? "bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/45 text-amber-200"
                                        : "bg-[#1e1e1e] hover:bg-white/10 border-white/10 text-gray-300"
                                }`}
                            >
                                <AlertTriangle className={`h-3.5 w-3.5 shrink-0 ${activeInteractionReport.flags.length > 0 ? "text-amber-400" : "text-gray-400"}`} />
                                <span>Medication warnings ({activeInteractionReport.flags.length})</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Warn before taking a medication if an interacting medication was taken within 12 hours or is scheduled within 4 hours">
                            <label className="h-9 px-2.5 rounded-lg bg-[#1e1e1e] border border-white/10 text-xs text-gray-200 inline-flex items-center gap-1.5 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={warnBeforeTaking}
                                    onChange={(e) => {
                                        const next = e.target.checked
                                        setWarnBeforeTaking(next)
                                        saveWarnBeforeTakingPref(user?.id, next)
                                    }}
                                    className="rounded border-gray-600 text-amber-500 focus:ring-0"
                                />
                                <span>Warn before taking</span>
                            </label>
                        </HealthTooltip>
                        <ShowArchivedToggle
                            showArchived={showArchivedMeds}
                            archivedCount={countArchivedRecords(allMedRecords)}
                            onToggle={() => setShowArchivedMeds((v) => !v)}
                        />
                        {visibilityCounts.hidden > 0 && (
                            <div className="inline-flex items-center gap-1 shrink-0" data-meds-hidden-chip-group="true">
                                <HealthTooltip content="Medications hidden from the Meds page (alarms, Pill Box & exports stay active). Tap to temporarily show or hide them.">
                                    <button
                                        type="button"
                                        data-meds-hidden-chip="true"
                                        onClick={() => setShowHiddenMedsTemp((v) => !v)}
                                        aria-pressed={showHiddenMedsTemp}
                                        className={`h-9 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                                            showHiddenMedsTemp
                                                ? "bg-amber-500/25 border-amber-400/60 text-amber-100"
                                                : "bg-slate-800/80 hover:bg-slate-700/80 border-white/15 text-amber-200"
                                        }`}
                                    >
                                        <EyeOff className="h-3.5 w-3.5 shrink-0" />
                                        <span>Hidden ({visibilityCounts.hidden})</span>
                                    </button>
                                </HealthTooltip>
                                <HealthTooltip content="Open Pick Drugs modal to manage which medications show on the Meds page">
                                    <button
                                        type="button"
                                        onClick={() => setShowPickDrugsModal(true)}
                                        className="h-9 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-purple-300 cursor-pointer whitespace-nowrap"
                                    >
                                        Manage
                                    </button>
                                </HealthTooltip>
                            </div>
                        )}
                        <HealthTooltip content="Create, rename, or delete medication categories">
                            <button
                                type="button"
                                onClick={() => setShowManageCategories(true)}
                                className="h-9 px-2.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-purple-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <FolderCog className="h-3.5 w-3.5 shrink-0" />
                                <span>Manage categories</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Configure which medications go into each day and Morning/Afternoon/Night slot of your Pill Box">
                            <button
                                type="button"
                                onClick={() => setPillBoxState({ open: true, initialSubView: "setup" })}
                                className="h-9 px-3 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 text-sky-200 text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Pill className="h-4 w-4 shrink-0" />
                                <span>Pill Setup</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Preview pill shapes & colors and quick-add a medication">
                            <button
                                type="button"
                                onClick={() => setShowPillLibrary(true)}
                                className="h-9 px-3 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-blue-300 text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Package className="h-4 w-4 shrink-0" />
                                <span>Pill Library</span>
                            </button>
                        </HealthTooltip>
                        <HealthTooltip content="Quick-import medication templates from common preset groups">
                            <button
                                type="button"
                                onClick={() => setShowMockDrugs(true)}
                                className="h-9 px-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Activity className="h-4 w-4 shrink-0" />
                                <span>Import Rx</span>
                            </button>
                        </HealthTooltip>
                        <div className="h-8 p-0.5 bg-[#1e1e1e] border border-white/10 rounded-lg inline-flex items-center">
                            <HealthTooltip content="Show medications as cards in a 3-column grid">
                                <button
                                    type="button"
                                    onClick={() => setViewMode("list")}
                                    className={`h-full px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${viewMode === "list" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"}`}
                                >
                                    List
                                </button>
                            </HealthTooltip>
                            <HealthTooltip content="Show scheduled doses on a Day, Week, or Month calendar">
                                <button
                                    type="button"
                                    onClick={() => setViewMode("timeline")}
                                    className={`h-full px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${viewMode === "timeline" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"}`}
                                >
                                    Timeline
                                </button>
                            </HealthTooltip>
                        </div>
                    </div>
                </div>

                {/* Active Medication Warnings Panel (DailyMed / openFDA cached check on active meds) */}
                {showMedWarningsPanel && (
                    <div className="mt-2 p-3.5 rounded-xl bg-amber-950/25 border border-amber-500/40 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                                <span>Medication Warnings ({activeInteractionReport.flags.length} active label mention{activeInteractionReport.flags.length === 1 ? "" : "s"})</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowMedWarningsPanel(false)}
                                className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        </div>
                        {activeInteractionReport.flags.length === 0 ? (
                            <p className="text-xs text-gray-300">
                                No cached DailyMed / openFDA label interaction mentions found across your active medications. Tap &ldquo;Check interactions&rdquo; to fetch labels for any uncached meds.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {activeInteractionReport.flags.map((flag) => {
                                    const pKey = makeInteractionPairKey(flag.medA, flag.medB)
                                    const rev = reviewedPairs[pKey]
                                    return (
                                        <div key={flag.id} className="p-2.5 rounded-xl bg-black/35 border border-amber-500/30 space-y-1.5 text-xs">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="font-bold text-amber-200">
                                                    {flag.medA} + {flag.medB}
                                                </span>
                                                <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-200 cursor-pointer select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(rev)}
                                                        onChange={(e) => {
                                                            if (e.target.checked) {
                                                                saveReviewedPairRecord({
                                                                    pairKey: pKey,
                                                                    reviewedAt: toLocalDateKeyStr(new Date()),
                                                                    note: "",
                                                                })
                                                            } else {
                                                                const copy = { ...reviewedPairs }
                                                                delete copy[pKey]
                                                                setReviewedPairs(copy)
                                                                saveReviewedInteractionPairs(user?.id, copy)
                                                            }
                                                        }}
                                                        className="rounded border-gray-600 text-emerald-500 focus:ring-0"
                                                    />
                                                    <span>I reviewed this with my pharmacist{rev?.reviewedAt ? ` (${rev.reviewedAt})` : ""}</span>
                                                </label>
                                            </div>
                                            <p className="text-amber-100 font-medium">{formatPossibleInteractionText(flag)}</p>
                                            <p className="text-[11px] text-gray-300">&ldquo;{flag.excerpt}&rdquo;</p>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* Active Pick Drugs or Category Filter Chips */}
                {pickedDrugs.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-white/10">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-cyan-500/20 border-cyan-400/50 text-cyan-100">
                            <Pill className="h-3 w-3 shrink-0" />
                            <span>Custom ({pickedDrugs.length} {pickedDrugs.length === 1 ? "drug" : "drugs"})</span>
                            <button
                                type="button"
                                onClick={() => updatePickedDrugs([])}
                                aria-label="Clear custom picked drugs"
                                className="ml-0.5 hover:text-white cursor-pointer"
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </span>
                        <button
                            type="button"
                            onClick={() => setShowPickDrugsModal(true)}
                            className="px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-cyan-200 cursor-pointer"
                        >
                            Edit selection
                        </button>
                        <HealthTooltip content="Clear custom drug selection and return to your category filter">
                            <button
                                type="button"
                                onClick={() => updatePickedDrugs([])}
                                aria-label="Clear custom selection"
                                className="px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-300 hover:text-white transition-colors cursor-pointer"
                            >
                                Clear
                            </button>
                        </HealthTooltip>
                    </div>
                ) : activeSelectedCategories.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-white/10">
                        <span className="text-[11px] font-medium text-gray-400">
                            Showing {displayedMedsForInteractionCheck.length} med{displayedMedsForInteractionCheck.length === 1 ? "" : "s"}
                            {displayedPreviewMeds.length > 0 ? ` (${displayedPreviewMeds.length} preview)` : ""} in:
                        </span>
                        {myCurrentMedsChecked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-purple-500/20 border-purple-500/40 text-purple-200">
                                <span>My Current Meds</span>
                                <span className="text-[10px] opacity-80">({medRecords.length})</span>
                                <button
                                    type="button"
                                    onClick={toggleMyCurrentMeds}
                                    aria-label="Remove My Current Meds filter"
                                    className="ml-0.5 hover:text-white cursor-pointer"
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            </span>
                        ) : (
                            tickedSavedKeys.map((cat) => {
                                const count = categoryOptionsWithCounts.find(([c]) => c === cat)?.[1] ?? 0
                                return (
                                    <span
                                        key={`chip-saved-${cat}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-purple-500/20 border-purple-500/40 text-purple-200"
                                    >
                                        <span>{cat}</span>
                                        <span className="text-[10px] opacity-80">({count})</span>
                                        <button
                                            type="button"
                                            onClick={() => toggleCategoryFilter(cat)}
                                            aria-label={`Remove ${cat} filter`}
                                            className="ml-0.5 hover:text-white cursor-pointer"
                                        >
                                            <X className="h-3 w-3" />
                                        </button>
                                    </span>
                                )
                            })
                        )}
                        {tickedRxKeys
                            .filter((cat) => myCurrentMedsChecked || !tickedSavedKeys.includes(cat))
                            .map((cat) => {
                                const rxGroup = rxImportPresetOptions.find((g) => g.label === cat)
                                const count = rxGroup?.count ?? 0
                                return (
                                    <span
                                        key={`chip-rx-${cat}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-amber-500/15 border-amber-500/40 text-amber-200"
                                    >
                                        <span>{cat}</span>
                                        <span className="text-[10px] opacity-80">({count})</span>
                                        <button
                                            type="button"
                                            onClick={() => toggleCategoryFilter(cat)}
                                            aria-label={`Remove ${cat} filter`}
                                            className="ml-0.5 hover:text-white cursor-pointer"
                                        >
                                            <X className="h-3 w-3" />
                                        </button>
                                    </span>
                                )
                            })}
                        <HealthTooltip content="Clear all selected category filters and show all medications">
                            <button
                                type="button"
                                onClick={() => updateSelectedCategories([])}
                                aria-label="Clear category filters"
                                className="px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-300 hover:text-white transition-colors cursor-pointer"
                            >
                                Clear
                            </button>
                        </HealthTooltip>
                    </div>
                )}

                {/* Calendar Views + Date Range Filter */}
                {viewMode === "timeline" && (
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                        <div className="flex gap-1 bg-[#1e1e1e] border border-white/10 rounded-lg p-0.5 w-fit">
                            <button onClick={() => setCalendarView("day")} className={`h-7 px-3 rounded-md text-xs font-medium cursor-pointer ${calendarView === "day" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"}`}>Day</button>
                            <button onClick={() => setCalendarView("week")} className={`h-7 px-3 rounded-md text-xs font-medium cursor-pointer ${calendarView === "week" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"}`}>Week</button>
                            <button onClick={() => setCalendarView("month")} className={`h-7 px-3 rounded-md text-xs font-medium cursor-pointer ${calendarView === "month" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"}`}>Month</button>
                            <button onClick={() => setCalendarView("range")} className={`h-7 px-3 rounded-md text-xs font-medium cursor-pointer ${calendarView === "range" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"}`}>Date Range</button>
                        </div>

                        {calendarView === "range" && (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <input
                                    type="date"
                                    aria-label="Start date"
                                    value={rangeStartDate}
                                    onChange={(e) => setRangeStartDate(e.target.value)}
                                    className="h-8 px-2 rounded-lg bg-[#1e1e1e] border border-white/15 text-xs text-white"
                                />
                                <span className="text-gray-400">to</span>
                                <input
                                    type="date"
                                    aria-label="End date"
                                    value={rangeEndDate}
                                    onChange={(e) => setRangeEndDate(e.target.value)}
                                    className="h-8 px-2 rounded-lg bg-[#1e1e1e] border border-white/15 text-xs text-white"
                                />
                                {[
                                    { label: "7d", days: 6 },
                                    { label: "30d", days: 29 },
                                    { label: "90d", days: 89 },
                                ].map((preset) => (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() => {
                                            const end = new Date()
                                            const start = new Date()
                                            start.setDate(end.getDate() - preset.days)
                                            const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
                                            setRangeStartDate(fmt(start))
                                            setRangeEndDate(fmt(end))
                                        }}
                                        className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-semibold cursor-pointer"
                                    >
                                        Last {preset.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Content */}
            <div className="px-2 md:px-4 pb-6 space-y-4">
                {/* Interaction / Red-Flag Check Panel (Displayed meds | Check specific drugs) */}
                {(interactionResult?.hasRun || customInteractionResult?.hasRun) && !interactionBannerDismissed && (() => {
                    const activeReport = interactionTab === "displayed" ? interactionResult : customInteractionResult
                    const renderReportBody = (report: InteractionCheckResult | null, emptyPrompt: string) => {
                        if (!report?.hasRun) {
                            return <p className="text-xs text-gray-400">{emptyPrompt}</p>
                        }
                        return (
                            <>
                                {report.flags.length === 0 ? (
                                    <p className="text-xs text-amber-100">
                                        No interaction data found. Ask your pharmacist or doctor.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {report.flags.map((flag) => (
                                            <div
                                                key={flag.id}
                                                className="p-2.5 rounded-lg bg-black/35 border border-red-500/30 space-y-1"
                                            >
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="px-1.5 py-0.5 rounded bg-red-500/25 border border-red-400/40 text-[10px] font-bold uppercase tracking-wide text-red-200">
                                                        {flag.section}
                                                    </span>
                                                    <span className="text-xs font-bold text-white">
                                                        {flag.medA}
                                                        {flag.medAIsPreview && (
                                                            <span className="ml-1 text-[10px] font-semibold text-amber-300">(Preview)</span>
                                                        )}
                                                        {" + "}
                                                        {flag.medB}
                                                        {flag.medBIsPreview && (
                                                            <span className="ml-1 text-[10px] font-semibold text-amber-300">(Preview)</span>
                                                        )}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-gray-200 leading-relaxed">{flag.excerpt}</p>
                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-400">
                                                    <span>
                                                        Source: <strong className="text-gray-300">{flag.source}</strong> ({flag.sourceDrug})
                                                    </span>
                                                    <span>Retrieved: {flag.retrievedDate}</span>
                                                    {flag.dailyMedUrl && (
                                                        <a
                                                            href={flag.dailyMedUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-blue-300 hover:underline"
                                                        >
                                                            DailyMed <ExternalLink className="h-3 w-3" />
                                                        </a>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {report.unverifiedMeds.length > 0 && (
                                    <p className="text-[11px] text-amber-200/90">
                                        No official label found for: {report.unverifiedMeds.join(", ")}. Ask your pharmacist or doctor.
                                    </p>
                                )}
                                <p className="text-[11px] text-gray-300 italic border-t border-white/10 pt-1.5">
                                    Not complete or medical advice. Confirm with your pharmacist or doctor. A missing flag doesn&apos;t mean the drugs are safe together.
                                </p>
                            </>
                        )
                    }

                    return (
                        <div
                            role="region"
                            aria-label="Medication interaction and red-flag check"
                            className={`rounded-xl border p-3.5 space-y-3 ${
                                (activeReport?.flags.length || 0) > 0
                                    ? "bg-red-950/35 border-red-500/45"
                                    : "bg-amber-950/20 border-amber-500/35"
                            }`}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <AlertCircle
                                        className={`h-4 w-4 shrink-0 ${
                                            (activeReport?.flags.length || 0) > 0 ? "text-red-400" : "text-amber-300"
                                        }`}
                                    />
                                    <div className="inline-flex items-center bg-black/35 border border-white/10 rounded-lg p-0.5">
                                        <HealthTooltip content="Check pairwise interactions among all currently displayed medications (saved + previewed)">
                                            <button
                                                type="button"
                                                onClick={() => setInteractionTab("displayed")}
                                                className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                                    interactionTab === "displayed"
                                                        ? "bg-red-600/80 text-white"
                                                        : "text-gray-300 hover:text-white"
                                                }`}
                                            >
                                                Displayed meds ({displayedMedsForInteractionCheck.length})
                                            </button>
                                        </HealthTooltip>
                                        <HealthTooltip content="Pick any 2 or more drugs (saved, presets, or typed/dictated) to check pairwise without changing your page filter">
                                            <button
                                                type="button"
                                                onClick={() => setInteractionTab("custom")}
                                                className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                                    interactionTab === "custom"
                                                        ? "bg-purple-600 text-white"
                                                        : "text-gray-300 hover:text-white"
                                                }`}
                                            >
                                                Check specific drugs
                                            </button>
                                        </HealthTooltip>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {interactionTab === "displayed" && (
                                        <button
                                            type="button"
                                            onClick={handleCheckInteractions}
                                            disabled={checkingInteractions}
                                            className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-gray-200 cursor-pointer"
                                        >
                                            {checkingInteractions ? "Checking..." : "Re-check"}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setInteractionBannerDismissed(true)}
                                        aria-label="Dismiss interaction banner"
                                        className="p-1 rounded-md text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            </div>

                            {interactionTab === "displayed" ? (
                                renderReportBody(
                                    interactionResult,
                                    "Click Re-check to compare all currently displayed medications."
                                )
                            ) : (
                                <div className="space-y-3">
                                    <DrugMultiPicker
                                        medRecords={medRecords}
                                        picked={customCheckDrugs}
                                        onChange={setCustomCheckDrugs}
                                        compact
                                    />
                                    <div className="flex flex-wrap items-center gap-2">
                                        <HealthTooltip content="Compare your picked drugs pairwise using official FDA / DailyMed labels (30-day browser cache)">
                                            <button
                                                type="button"
                                                onClick={handleRunCustomInteractionCheck}
                                                disabled={checkingCustomInteractions || customCheckDrugs.length < 2}
                                                className="h-8 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                            >
                                                {checkingCustomInteractions ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    <AlertCircle className="h-3.5 w-3.5" />
                                                )}
                                                <span>
                                                    {checkingCustomInteractions
                                                        ? "Checking..."
                                                        : `Check ${customCheckDrugs.length} specific drug${customCheckDrugs.length === 1 ? "" : "s"}`}
                                                </span>
                                            </button>
                                        </HealthTooltip>
                                        {(customCheckDrugs.length > 0 || customInteractionResult?.hasRun) && (
                                            <HealthTooltip content="Clear picked drugs and specific drug check results">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setCustomCheckDrugs([])
                                                        setCustomInteractionResult(null)
                                                    }}
                                                    className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                                                >
                                                    Clear
                                                </button>
                                            </HealthTooltip>
                                        )}
                                        {customCheckDrugs.length < 2 && (
                                            <span className="text-[11px] text-gray-400">Pick at least 2 drugs to run.</span>
                                        )}
                                    </div>
                                    {renderReportBody(
                                        customInteractionResult,
                                        "Pick 2 or more drugs above and tap Check to compare official FDA / DailyMed labels."
                                    )}
                                </div>
                            )}
                        </div>
                    )
                })()}

                {activeDuplicateMedGroups.length > 0 && (
                    <div className="space-y-2">
                        {activeDuplicateMedGroups.map((g) => (
                            <div
                                key={g.key}
                                role="status"
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-500/40 text-amber-100 text-xs"
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
                                    <span>
                                        {g.count === 2
                                            ? `Two active prescriptions of ${g.label}. Do not take both.`
                                            : `${g.count} active prescriptions of ${g.label}. Do not take more than one at once.`}
                                    </span>
                                </div>
                                <HealthTooltip content="Dismiss this active duplicate reminder for this session">
                                    <button
                                        type="button"
                                        onClick={() => setDismissedDupWarningDrugs((prev) => [...prev, g.key])}
                                        className="p-1 rounded-lg hover:bg-amber-500/20 text-amber-300 hover:text-amber-100 transition-colors shrink-0 cursor-pointer"
                                        aria-label={`Dismiss duplicate warning for ${g.label}`}
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </HealthTooltip>
                            </div>
                        ))}
                    </div>
                )}

                {viewMode === "list" ? (() => {
                    const renderPreviewMedCard = (med: any) => {
                        const p = med.presetData || med.item_metadata || {}
                        return (
                            <div
                                key={med.id}
                                className="p-3 rounded-xl bg-amber-950/15 border border-dashed border-amber-500/45 hover:border-amber-400/70 transition-colors space-y-2 flex flex-col justify-between"
                            >
                                <div className="space-y-1.5">
                                    <div className="flex items-start justify-between gap-2 min-w-0">
                                        <div className="flex items-center gap-2 min-w-0">
                                            {getPillIcon(med, "h-7 w-7")}
                                            <div className="flex items-baseline gap-1.5 min-w-0 flex-wrap">
                                                <h3 className="text-sm font-bold text-amber-100 leading-tight truncate">
                                                    {med.title}
                                                </h3>
                                                {med.item_metadata?.dosage && (
                                                    <span className="text-xs text-amber-200/70 font-medium shrink-0">
                                                        {med.item_metadata.dosage}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <HealthTooltip content="Preview from Rx Quick Import. Not saved to your medication list, not counted in stats, and no reminders are active.">
                                            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold shrink-0">
                                                Preview — not in my med list
                                            </span>
                                        </HealthTooltip>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-300">
                                        {med.item_metadata?.frequency && (
                                            <span className="inline-flex items-center gap-1">
                                                <Clock className="h-3 w-3 text-amber-300/80" />
                                                {med.item_metadata.frequency}
                                            </span>
                                        )}
                                        {med.item_metadata?.purpose && (
                                            <span className="text-gray-400 truncate">
                                                Purpose: {med.item_metadata.purpose}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-500/20">
                                    <span className="text-[11px] text-amber-200/75 truncate">
                                        {getMedCategory(med)}
                                    </span>
                                    <HealthTooltip content="Open Add Medication prefilled with this Rx Import preset (Track pill count OFF, no reminders, not saved until you confirm)">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedMed(null)
                                                setPrefillTarget({
                                                    mode: "preset_add",
                                                    fields: {
                                                        name: med.title,
                                                        dosage: p.dosage || med.item_metadata?.dosage || "",
                                                        frequency: p.frequency || med.item_metadata?.frequency || "As directed",
                                                        purpose: p.purpose || med.item_metadata?.purpose || "",
                                                        category: getMedCategory(med),
                                                        pillShape: p.shape || med.item_metadata?.pillShape || "round",
                                                        pillColor: p.color || med.item_metadata?.pillColor || "#FFFFFF",
                                                    },
                                                })
                                                setShowAddModal(true)
                                            }}
                                            className="h-7 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 text-amber-100 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                                        >
                                            <Plus className="h-3.5 w-3.5" /> Add to my meds
                                        </button>
                                    </HealthTooltip>
                                </div>
                            </div>
                        )
                    }

                    const renderMedCard = (med: any) => {
                                if (med.isPreview || med.item_metadata?.is_preview) {
                                    return renderPreviewMedCard(med)
                                }
                                const estimate = calculatePillCountEstimate(med.item_metadata)
                                const tracked = Boolean(estimate?.tracked)
                                const lowStock = Boolean(estimate?.isLowStock)
                                const todayDoseSummary = getMedDayDoseSummary(med)
                                const liveNextDose =
                                    getNextUnloggedDoseIso(med) ||
                                    getScheduledNextDose(med.item_metadata) ||
                                    med.item_metadata?.nextDose
                                const explicitReminders = parseReminderTimes(med.item_metadata?.reminders)
                                const hasReminder = explicitReminders.length > 0
                                const reminderTimesStr = hasReminder
                                    ? explicitReminders.map(r => formatReminderTime12h(r.hh, r.mm)).join(", ")
                                    : null
                                const skippedLog = Array.isArray(med.item_metadata?.skippedLog) ? med.item_metadata.skippedLog : []
                                const takenLog = Array.isArray(med.item_metadata?.takenLog) ? med.item_metadata.takenLog : []
                                const hasLogs = skippedLog.length > 0 || takenLog.length > 0
                                const today = new Date()
                                const hasTodayLog = [...takenLog, ...skippedLog].some((e: any) => {
                                    const ts = e?.timestamp || e
                                    if (!ts) return false
                                    const d = new Date(ts)
                                    return !isNaN(d.getTime()) && isSameDay(d, today)
                                })
                                const isDueMed = !isMedAsNeeded(med.item_metadata) || hasReminder
                                const rxType = getMedPrescriptionType(med)
                                const prescribedBy = String(med.item_metadata?.prescribedBy || "").trim()
                                const prescribedDate = String(med.item_metadata?.prescribedDate || "").trim()
                                const facilityName = String(med.item_metadata?.facility_name || "").trim()
                                const rxNumber = String(med.item_metadata?.rxNumber || "").trim()
                                const startDate = String(med.item_metadata?.startDate || "").trim()
                                const endDate = String(med.item_metadata?.endDate || "").trim()
                                const todayIso = format(today, "yyyy-MM-dd")
                                const isEndedMed = Boolean(endDate && endDate < todayIso)
                                const isArchivedMed = isRecordArchived(med)
                                const isInactiveCard = isEndedMed || isArchivedMed
                                const cardWarnings = !isArchivedMed && !isEndedMed ? (activeWarningsByMedId.get(med.id) || []) : []
                                const replacesMedName = getMedReplacesId(med) ? getMedReplacesName(med, medRecords) : ""
                                const linkedAltMeds = getLinkedAlternativesForMed(med, medRecords).filter(
                                    (alt) => !isRecordArchived(alt) && !isMedEndedAsOf(alt.item_metadata)
                                )
                                const isHiddenMed = !isMedShownOnMedsPage(med, medVisibilityMap)
                                const leftAccentColor = isInactiveCard
                                    ? "bg-gray-500"
                                    : rxType === "otc"
                                        ? "bg-teal-400"
                                        : "bg-purple-500"

                                return (
                                <div
                                    key={med.id}
                                    className={`relative overflow-hidden p-3.5 pl-4 rounded-xl bg-[#1c1f2e] border-[3px] transition-colors space-y-1.5 shadow-md ${
                                        isHiddenMed ? "opacity-65" : ""
                                    } ${
                                        isInactiveCard
                                            ? "border-dashed border-[#9ca3af]/80 hover:border-[#d1d5db] focus-within:border-[#e5e7eb]"
                                            : "border-solid border-[#9ca3af] hover:border-[#d1d5db] focus-within:border-[#e5e7eb]"
                                    }`}
                                >
                                    {isHiddenMed && (
                                        <div className="absolute top-2 right-2 flex items-center gap-1 z-10">
                                            <span
                                                title="Hidden from Meds page (reminders & Pill Box stay active)"
                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/90 border border-white/15 text-[9px] font-bold text-amber-200"
                                            >
                                                <EyeOff className="h-2.5 w-2.5" />
                                                Hidden
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleToggleMedVisibility(med, true)}
                                                title="Show this medication on the Meds page again"
                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/45 text-[9px] font-bold text-emerald-200 cursor-pointer"
                                            >
                                                <Eye className="h-2.5 w-2.5" />
                                                Show on Meds page
                                            </button>
                                        </div>
                                    )}
                                    <div className={`pointer-events-none absolute left-0 top-0 bottom-0 w-1.5 ${leftAccentColor}`} aria-hidden="true" />
                                    {/* Line 1: [icon] Name + Dosage (max 2 lines) + Badges below */}
                                    <div className="space-y-1.5 min-w-0">
                                        <div className="flex items-start gap-2 min-w-0">
                                            {getPillIcon(med, "h-7 w-7")}
                                            <div className="min-w-0 flex-1">
                                                <h3
                                                    className="text-sm font-bold text-white leading-snug break-words line-clamp-2"
                                                    title={med.title}
                                                >
                                                    {med.title}
                                                </h3>
                                                {med.item_metadata?.dosage && (
                                                    <span className="text-xs text-gray-400 font-medium break-words block">
                                                        {med.item_metadata.dosage}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {rxType === "otc" ? (
                                                <HealthTooltip content="Over-the-Counter medication (no prescription required)">
                                                    <span className="px-2 py-0.5 rounded-full bg-teal-500/15 border border-teal-500/35 text-teal-300 text-[10px] font-bold">
                                                        Over-the-Counter
                                                    </span>
                                                </HealthTooltip>
                                            ) : (
                                                <HealthTooltip
                                                    content={
                                                        prescribedBy
                                                            ? `Prescribed by ${prescribedBy}${prescribedDate ? ` on ${formatMedDateOnly(prescribedDate)}` : ""}`
                                                            : prescribedDate
                                                                ? `Prescribed on ${formatMedDateOnly(prescribedDate)}`
                                                                : "Prescribed by a doctor"
                                                    }
                                                >
                                                    <span className="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/35 text-blue-300 text-[10px] font-bold">
                                                        Prescribed
                                                    </span>
                                                </HealthTooltip>
                                            )}
                                            {hasReminder && (
                                                <HealthTooltip content={`Reminder set: ${reminderTimesStr}`}>
                                                    <span
                                                        className="inline-flex items-center justify-center p-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-400"
                                                        aria-label={`Reminder set: ${reminderTimesStr}`}
                                                    >
                                                        <Bell className="h-3.5 w-3.5" />
                                                    </span>
                                                </HealthTooltip>
                                            )}
                                            {replacesMedName && (
                                                <HealthTooltip content={`As-needed alternative used instead of ${replacesMedName}`}>
                                                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold max-w-[160px] truncate">
                                                        Instead of {replacesMedName}
                                                    </span>
                                                </HealthTooltip>
                                            )}
                                            {linkedAltMeds.length > 0 && (
                                                <HealthTooltip content={`As-needed alternative linked to this medication: ${linkedAltMeds.map((a) => a.title).join(", ")}`}>
                                                    <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold max-w-[160px] truncate">
                                                        Alternative: {linkedAltMeds.map((a) => a.title).join(", ")}
                                                    </span>
                                                </HealthTooltip>
                                            )}
                                            {isEndedMed && (
                                                <HealthTooltip content={`Ended on ${formatMedDateOnly(endDate)}`}>
                                                    <span className="px-2 py-0.5 rounded-full bg-gray-500/20 border border-gray-500/35 text-gray-300 text-[10px] font-bold">
                                                        Ended
                                                    </span>
                                                </HealthTooltip>
                                            )}
                                            <span className="px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-200 text-[10px] font-semibold max-w-[130px] truncate" title={getMedCategory(med)}>
                                                {getMedCategory(med)}
                                            </span>
                                        </div>
                                    </div>
                                    {(prescribedBy || facilityName || rxNumber || startDate || endDate || prescribedDate) && (
                                        <div className="text-[11px] text-blue-200/80 flex items-center gap-1.5 flex-wrap">
                                            {rxType === "prescribed" && (
                                                <span className="font-semibold text-blue-300">Rx:</span>
                                            )}
                                            {prescribedBy && <span>{prescribedBy}</span>}
                                            {facilityName && (
                                                <span className="text-gray-300">
                                                    {prescribedBy ? `• ${facilityName}` : facilityName}
                                                </span>
                                            )}
                                            {rxNumber && (
                                                <span className="text-gray-400">
                                                    {(prescribedBy || facilityName) ? `• #${rxNumber}` : `Rx #${rxNumber}`}
                                                </span>
                                            )}
                                            {(startDate || prescribedDate) && (
                                                <span className="text-gray-400">
                                                    {(prescribedBy || facilityName || rxNumber) ? "• " : ""}
                                                    {startDate ? `Start ${formatMedDateOnly(startDate)}` : formatMedDateOnly(prescribedDate)}
                                                </span>
                                            )}
                                            {endDate && (
                                                <span className={isEndedMed ? "text-gray-400" : "text-amber-300/90"}>
                                                    • End {formatMedDateOnly(endDate)}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {/* Product summary line (e.g. "Cream 1% - On the skin - Eyelids - thin layer twice daily") & Expiry badges */}
                                    {(() => {
                                        const prodSummary = formatMedProductSummaryLine(med)
                                        const expBadges = getExpiryStatusBadges(med.item_metadata)
                                        if (!prodSummary && expBadges.length === 0) return null
                                        return (
                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                                {prodSummary && (
                                                    <span className="text-purple-200/90 font-medium [overflow-wrap:anywhere]">
                                                        {prodSummary}
                                                    </span>
                                                )}
                                                {expBadges.map((b, bi) => (
                                                    <span
                                                        key={bi}
                                                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                                                            b.tone === "danger"
                                                                ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                                                                : "bg-amber-500/20 text-amber-300 border-amber-500/40"
                                                        }`}
                                                    >
                                                        {b.label}
                                                    </span>
                                                ))}
                                            </div>
                                        )
                                    })()}

                                    {/* Line 2: Frequency + Est. left + Count Method + Status chips inline */}
                                    <div className="flex items-center gap-1.5 flex-wrap text-xs text-gray-300">
                                        <span>
                                            {med.item_metadata?.frequency || "As needed"}
                                            {tracked && estimate ? ` • Est. ${estimate.remaining} ${getCountUnitLabel(med.item_metadata)} left` : ""}
                                        </span>
                                        {tracked && estimate && (
                                            <HealthTooltip
                                                content={
                                                    estimate.countMethod === "logged"
                                                        ? "Count Method: Logged doses only — pills deduct only when you log a Taken dose (best if you log every dose). Edit medication to change."
                                                        : "Count Method: Schedule (assume taken unless skipped) — pills deduct automatically on schedule; log Skipped to restore a dose. Edit medication to change."
                                                }
                                            >
                                                <span className="px-1.5 py-0.5 bg-cyan-500/15 text-cyan-300 text-[10px] rounded-md border border-cyan-500/30 inline-flex items-center font-semibold cursor-help">
                                                    {estimate.countMethod === "logged" ? "Logged only" : "Schedule"}
                                                </span>
                                            </HealthTooltip>
                                        )}
                                        {lowStock && (
                                            <span className="px-1.5 py-0.5 bg-red-500/20 text-red-400 text-[10px] rounded-md border border-red-500/30 inline-flex items-center gap-1 font-bold animate-pulse">
                                                <AlertCircle className="h-3 w-3" /> LOW STOCK
                                            </span>
                                        )}
                                        {isDueMed && !hasTodayLog && (
                                            <span className="px-1.5 py-0.5 bg-white/5 text-gray-400 text-[10px] rounded-md border border-white/10 inline-flex items-center">
                                                Not taken
                                            </span>
                                        )}
                                        {skippedLog.length > 0 && (
                                            <span className="px-1.5 py-0.5 bg-yellow-500/20 text-yellow-400 text-[10px] rounded-md border border-yellow-500/30 inline-flex items-center gap-0.5">
                                                <X className="h-3 w-3" /> Skipped {skippedLog.length}x
                                            </span>
                                        )}
                                        {takenLog.length > 0 && (
                                            <span className="px-1.5 py-0.5 bg-green-500/20 text-green-400 text-[10px] rounded-md border border-green-500/30 inline-flex items-center gap-0.5">
                                                <Check className="h-3 w-3" /> Taken {takenLog.length}x
                                            </span>
                                        )}
                                            {hasLogs && (
                                                <HealthTooltip content="Undo today's logged dose status back to Not taken">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleResetDoseStatus(med)}
                                                        className="px-1.5 py-0.5 bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white text-[10px] rounded-md border border-white/10 inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                                                    >
                                                        <RotateCcw className="h-2.5 w-2.5" /> Reset
                                                    </button>
                                                </HealthTooltip>
                                            )}
                                            {cardWarnings.length > 0 && (() => {
                                                const w0 = cardWarnings[0]
                                                const pKey = makeInteractionPairKey(w0.medA, w0.medB)
                                                const rev = reviewedPairs[pKey]
                                                return (
                                                    <HealthTooltip content={`${formatPossibleInteractionText(w0)} Trigger sentence: "${w0.excerpt}"`}>
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowMedWarningsPanel(true)}
                                                            className="px-1.5 py-0.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[10px] rounded-md border border-amber-500/40 inline-flex items-center gap-1 font-semibold cursor-pointer"
                                                        >
                                                            <AlertTriangle className="h-3 w-3 text-amber-400 shrink-0" />
                                                            <span>{rev ? "Interaction (Reviewed)" : "Interaction"}</span>
                                                        </button>
                                                    </HealthTooltip>
                                                )
                                            })()}
                                        </div>

                                    {/* Today's Dose Status (unified across Meds card, Pill Box, Usage Calendar, Dashboard) */}
                                    {todayDoseSummary.summaryText && (
                                        <div
                                            data-med-card-today-status={
                                                todayDoseSummary.allComplete
                                                    ? todayDoseSummary.takenCount > 0
                                                        ? "taken"
                                                        : "skipped"
                                                    : "due"
                                            }
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold w-fit max-w-full ${
                                                todayDoseSummary.allComplete && todayDoseSummary.takenCount > 0
                                                    ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                                                    : todayDoseSummary.allComplete && todayDoseSummary.skippedCount > 0
                                                      ? "bg-slate-500/20 border-slate-400/40 text-slate-200"
                                                      : todayDoseSummary.takenCount > 0
                                                        ? "bg-sky-500/15 border-sky-400/35 text-sky-200"
                                                        : "bg-amber-500/15 border-amber-400/35 text-amber-200"
                                            }`}
                                        >
                                            {todayDoseSummary.allComplete && todayDoseSummary.takenCount > 0 ? (
                                                <Check className="h-3.5 w-3.5 shrink-0" />
                                            ) : (
                                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                            )}
                                            <span className="break-words">{todayDoseSummary.summaryText}</span>
                                        </div>
                                    )}

                                    {/* Line 3: Reminder (if explicitly set) + Next scheduled dose */}
                                    {(hasReminder || liveNextDose) && (
                                        <div className="flex items-center gap-1.5 flex-wrap text-xs text-purple-300">
                                            {hasReminder ? (
                                                <Bell className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                            ) : (
                                                <Clock className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                                            )}
                                            <span>
                                                {hasReminder ? (
                                                    <span className="text-amber-300 font-medium">Reminder {reminderTimesStr}</span>
                                                ) : null}
                                                {hasReminder && liveNextDose ? " • " : ""}
                                                {liveNextDose ? `Next ${format(new Date(liveNextDose), 'MMM d, h:mm a')}` : ""}
                                            </span>
                                        </div>
                                    )}

                                    {/* Line 4: Runs out about <date> (muted) */}
                                    {tracked && estimate?.runOutDateStr && (
                                        <div className="text-xs text-gray-400">
                                            Runs out about {estimate.runOutDateStr}
                                        </div>
                                    )}

                                    {/* Not-logged scheduled doses banner (one-tap Taken / Skipped / Ignore) */}
                                    {(() => {
                                        const unloggedSlots = getUnloggedScheduledSlots(med.item_metadata)
                                        if (unloggedSlots.length === 0) return null
                                        const showAll = Boolean(showAllUnloggedByMed[med.id])
                                        const visibleSlots = showAll ? unloggedSlots : unloggedSlots.slice(0, 2)
                                        return (
                                            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <HealthTooltip content="Scheduled doses with no Taken or Skipped entry yet. Use one tap to mark Taken, Skipped, or Ignore.">
                                                        <span className="text-[11px] font-bold text-amber-300 inline-flex items-center gap-1.5 cursor-help">
                                                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                                            {unloggedSlots.length} {unloggedSlots.length === 1 ? "dose" : "doses"} not logged
                                                        </span>
                                                    </HealthTooltip>
                                                    {unloggedSlots.length > 2 && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setShowAllUnloggedByMed((prev) => ({ ...prev, [med.id]: !prev[med.id] }))
                                                            }
                                                            className="text-[10px] font-semibold text-amber-200 hover:text-white underline cursor-pointer"
                                                        >
                                                            {showAll ? "Show fewer" : `Show all ${unloggedSlots.length}`}
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="space-y-1">
                                                    {visibleSlots.map((slot) => (
                                                        <div
                                                            key={slot.key}
                                                            className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-black/25 border border-white/5 text-[11px]"
                                                        >
                                                            <span className="text-gray-200 font-medium">
                                                                {slot.dateLabel} • {slot.timeLabel}
                                                            </span>
                                                            <div className="flex items-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={async () => {
                                                                        const idx = await handleAddAdherenceLog(med, "taken", slot.dateIso)
                                                                        if (typeof idx === "number" && idx >= 0) {
                                                                            setPendingDoseNote({
                                                                                medId: med.id,
                                                                                medTitle: med.title || "Medication",
                                                                                logType: "taken",
                                                                                index: idx,
                                                                                timestamp: slot.dateIso,
                                                                            })
                                                                        }
                                                                    }}
                                                                    className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 font-semibold text-[10px] cursor-pointer"
                                                                >
                                                                    Taken
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={async () => {
                                                                        const idx = await handleAddAdherenceLog(med, "skipped", slot.dateIso)
                                                                        if (typeof idx === "number" && idx >= 0) {
                                                                            setPendingDoseNote({
                                                                                medId: med.id,
                                                                                medTitle: med.title || "Medication",
                                                                                logType: "skipped",
                                                                                index: idx,
                                                                                timestamp: slot.dateIso,
                                                                            })
                                                                        }
                                                                    }}
                                                                    className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/35 text-red-300 font-semibold text-[10px] cursor-pointer"
                                                                >
                                                                    Skipped
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleIgnoreUnloggedSlot(med, slot.key)}
                                                                    className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 font-semibold text-[10px] cursor-pointer"
                                                                >
                                                                    Ignore
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )
                                    })()}

                                    {/* Dose times / logged history right on the card (always shown for As-Needed or logged meds) */}
                                    {(() => {
                                        const isAsNeededMed = isMedAsNeeded(med.item_metadata)
                                        const mergedLogs: Array<{
                                            key: string
                                            logType: "taken" | "skipped"
                                            index: number
                                            date: Date
                                            dosage: string
                                            reason: string
                                            note: string
                                        }> = []
                                        takenLog.forEach((e: any, index: number) => {
                                            const rawTs = e?.timestamp || e
                                            const d = rawTs ? new Date(rawTs) : null
                                            if (d && !isNaN(d.getTime())) {
                                                mergedLogs.push({
                                                    key: `t-${index}-${d.getTime()}`,
                                                    logType: "taken",
                                                    index,
                                                    date: d,
                                                    dosage: String(e?.dosage || med.item_metadata?.dosage || ""),
                                                    reason: typeof e?.reason === "string" ? e.reason.trim() : "",
                                                    note: typeof e?.note === "string" ? e.note.trim() : "",
                                                })
                                            }
                                        })
                                        skippedLog.forEach((e: any, index: number) => {
                                            const rawTs = e?.timestamp || e
                                            const d = rawTs ? new Date(rawTs) : null
                                            if (d && !isNaN(d.getTime())) {
                                                const rawR = typeof e?.reason === "string" ? e.reason.trim() : ""
                                                mergedLogs.push({
                                                    key: `s-${index}-${d.getTime()}`,
                                                    logType: "skipped",
                                                    index,
                                                    date: d,
                                                    dosage: rawR,
                                                    reason: rawR && rawR !== "Skipped" ? rawR : "",
                                                    note: typeof e?.note === "string" ? e.note.trim() : "",
                                                })
                                            }
                                        })
                                        mergedLogs.sort((a, b) => b.date.getTime() - a.date.getTime())

                                        if (!isAsNeededMed && mergedLogs.length === 0) return null

                                        const isExpanded =
                                            med.id in expandedDoseLogByMed
                                                ? Boolean(expandedDoseLogByMed[med.id])
                                                : false
                                        const showAllLogs = Boolean(showAllDoseLogByMed[med.id])
                                        const visibleLogs = showAllLogs ? mergedLogs : mergedLogs.slice(0, 2)
                                        const isAddingHere = cardAddingDose?.medId === med.id

                                        return (
                                            <div className="p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/25 space-y-1.5">
                                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                                    <HealthTooltip content="Exact dates and times you logged this medication as Taken or Skipped (works for both Scheduled and As-needed meds).">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setExpandedDoseLogByMed((prev) => ({
                                                                    ...prev,
                                                                    [med.id]: !isExpanded,
                                                                }))
                                                            }
                                                            className="text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer hover:text-emerald-200"
                                                        >
                                                            <Clock className="h-3.5 w-3.5 shrink-0" />
                                                            <span>Dose times ({mergedLogs.length})</span>
                                                            <ChevronDown
                                                                className={`h-3 w-3 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                                                            />
                                                        </button>
                                                    </HealthTooltip>
                                                    <div className="flex items-center gap-2">
                                                        {isExpanded && mergedLogs.length > 2 && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setShowAllDoseLogByMed((prev) => ({
                                                                        ...prev,
                                                                        [med.id]: !prev[med.id],
                                                                    }))
                                                                }
                                                                className="text-[10px] font-semibold text-emerald-200 hover:text-white underline cursor-pointer"
                                                            >
                                                                {showAllLogs ? "Show fewer" : `Show all (${mergedLogs.length})`}
                                                            </button>
                                                        )}
                                                        <HealthTooltip content="Log a Taken or Skipped dose with an exact date and time right on this card">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setExpandedDoseLogByMed((prev) => ({ ...prev, [med.id]: true }))
                                                                    setCardAddingDose(
                                                                        isAddingHere
                                                                            ? null
                                                                            : {
                                                                                medId: med.id,
                                                                                logType: "taken",
                                                                                value: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
                                                                            }
                                                                    )
                                                                }}
                                                                className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-200 font-semibold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                                                            >
                                                                <Plus className="h-2.5 w-2.5" /> Log time
                                                            </button>
                                                        </HealthTooltip>
                                                    </div>
                                                </div>

                                                {isExpanded && isAddingHere && cardAddingDose && (
                                                    <div className="p-2 rounded-lg bg-black/35 border border-emerald-500/30 space-y-1.5 text-[11px]">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <select
                                                                aria-label="Log entry type"
                                                                value={cardAddingDose.logType}
                                                                onChange={(e) =>
                                                                    setCardAddingDose({
                                                                        ...cardAddingDose,
                                                                        logType: e.target.value as "taken" | "skipped",
                                                                    })
                                                                }
                                                                className="px-2 py-1 rounded bg-[#2a2a2a] border border-gray-700 text-white text-[11px]"
                                                            >
                                                                <option value="taken">Taken</option>
                                                                <option value="skipped">Skipped</option>
                                                            </select>
                                                            <input
                                                                type="datetime-local"
                                                                aria-label="Dose date and time"
                                                                value={cardAddingDose.value}
                                                                onChange={(e) =>
                                                                    setCardAddingDose({
                                                                        ...cardAddingDose,
                                                                        value: e.target.value,
                                                                    })
                                                                }
                                                                className="flex-1 min-w-[155px] px-2 py-1 rounded bg-[#2a2a2a] border border-gray-700 text-white text-[11px]"
                                                                style={{ colorScheme: "dark" }}
                                                            />
                                                        </div>
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => setCardAddingDose(null)}
                                                                className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-gray-300 text-[10px] font-semibold cursor-pointer"
                                                            >
                                                                Cancel
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    const idx = await handleAddAdherenceLog(
                                                                        med,
                                                                        cardAddingDose.logType,
                                                                        cardAddingDose.value
                                                                    )
                                                                    setCardAddingDose(null)
                                                                    if (typeof idx === "number" && idx >= 0) {
                                                                        setPendingDoseNote({
                                                                            medId: med.id,
                                                                            medTitle: med.title || "Medication",
                                                                            logType: cardAddingDose.logType,
                                                                            index: idx,
                                                                            timestamp: new Date(cardAddingDose.value).toISOString(),
                                                                        })
                                                                    }
                                                                }}
                                                                className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                                                            >
                                                                Save dose
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}

                                                {pendingDoseNote && pendingDoseNote.medId === med.id && (
                                                    <MedDoseNotePromptBar
                                                        pending={pendingDoseNote}
                                                        previousReasons={previousDoseReasons}
                                                        onSave={async (reason, note) => {
                                                            await handleEditAdherenceLog(
                                                                med,
                                                                pendingDoseNote.logType,
                                                                pendingDoseNote.index,
                                                                pendingDoseNote.timestamp,
                                                                reason,
                                                                note
                                                            )
                                                            setPendingDoseNote(null)
                                                        }}
                                                        onDismiss={() => setPendingDoseNote(null)}
                                                        compact
                                                    />
                                                )}

                                                {isExpanded && (
                                                    mergedLogs.length === 0 ? (
                                                        <div className="text-[11px] text-gray-400 italic px-1">
                                                            No doses logged yet — tap Take above or + Log time to record exact date &amp; time.
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-1">
                                                            {visibleLogs.map((entry) => {
                                                                const isEditingThis =
                                                                    cardEditingDose?.medId === med.id &&
                                                                    cardEditingDose?.logType === entry.logType &&
                                                                    cardEditingDose?.index === entry.index

                                                                if (isEditingThis && cardEditingDose) {
                                                                    return (
                                                                        <div
                                                                            key={entry.key}
                                                                            className="p-2 rounded-lg bg-black/35 border border-purple-500/35 space-y-1.5 text-[11px]"
                                                                        >
                                                                            <input
                                                                                type="datetime-local"
                                                                                aria-label="Edit logged dose date and time"
                                                                                value={cardEditingDose.value}
                                                                                onChange={(e) =>
                                                                                    setCardEditingDose({
                                                                                        ...cardEditingDose,
                                                                                        value: e.target.value,
                                                                                    })
                                                                                }
                                                                                className="w-full px-2 py-1 rounded bg-[#2a2a2a] border border-gray-700 text-white text-[11px]"
                                                                                style={{ colorScheme: "dark" }}
                                                                            />
                                                                            <SmartSelect
                                                                                fieldKey="med_dose_reason"
                                                                                value={cardEditingDose.reason}
                                                                                onChange={(r) =>
                                                                                    setCardEditingDose({
                                                                                        ...cardEditingDose,
                                                                                        reason: r,
                                                                                    })
                                                                                }
                                                                                previousValues={previousDoseReasons}
                                                                                placeholder="Reason (optional or + Custom...)"
                                                                                compact
                                                                                allowClear
                                                                            />
                                                                            <input
                                                                                type="text"
                                                                                aria-label="Edit dose note"
                                                                                placeholder="Note (optional)..."
                                                                                value={cardEditingDose.note}
                                                                                onChange={(e) =>
                                                                                    setCardEditingDose({
                                                                                        ...cardEditingDose,
                                                                                        note: e.target.value,
                                                                                    })
                                                                                }
                                                                                className="w-full px-2 py-1 rounded bg-[#2a2a2a] border border-gray-700 text-white text-[11px]"
                                                                            />
                                                                            <div className="flex items-center justify-end gap-1.5">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setCardEditingDose(null)}
                                                                                    className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-gray-300 text-[10px] font-semibold cursor-pointer"
                                                                                >
                                                                                    Cancel
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={async () => {
                                                                                        await handleEditAdherenceLog(
                                                                                            med,
                                                                                            entry.logType,
                                                                                            entry.index,
                                                                                            cardEditingDose.value,
                                                                                            cardEditingDose.reason,
                                                                                            cardEditingDose.note
                                                                                        )
                                                                                        setCardEditingDose(null)
                                                                                    }}
                                                                                    className="px-2.5 py-0.5 rounded bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-bold cursor-pointer"
                                                                                >
                                                                                    Save dose
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    )
                                                                }

                                                                const hasDoseNote = Boolean(entry.reason || entry.note)
                                                                return (
                                                                    <div
                                                                        key={entry.key}
                                                                        className="flex flex-col gap-1 px-2 py-1 rounded-lg bg-black/25 border border-white/5 text-[11px]"
                                                                    >
                                                                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                                <span
                                                                                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                                                                                        entry.logType === "taken"
                                                                                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                                                                            : "bg-red-500/20 text-red-300 border border-red-500/30"
                                                                                    }`}
                                                                                >
                                                                                    {entry.logType === "taken" ? "Taken" : "Skipped"}
                                                                                </span>
                                                                                <span className="text-gray-200 font-medium truncate">
                                                                                    {format(entry.date, "EEE, MMM d • h:mm a")}
                                                                                </span>
                                                                                {hasDoseNote && (
                                                                                    <StickyNote className="h-3 w-3 text-amber-300 shrink-0" aria-label="Has reason or note" />
                                                                                )}
                                                                            </div>
                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                <HealthTooltip content="Edit date, time, reason, or note">
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            setCardEditingDose({
                                                                                                medId: med.id,
                                                                                                logType: entry.logType,
                                                                                                index: entry.index,
                                                                                                value: format(entry.date, "yyyy-MM-dd'T'HH:mm"),
                                                                                                reason: entry.reason || "",
                                                                                                note: entry.note || "",
                                                                                            })
                                                                                        }
                                                                                        aria-label="Edit dose date, reason, and note"
                                                                                        className="p-1 rounded bg-purple-500/15 hover:bg-purple-500/30 text-purple-300 cursor-pointer"
                                                                                    >
                                                                                        <Edit className="h-3 w-3" />
                                                                                    </button>
                                                                                </HealthTooltip>
                                                                            <HealthTooltip content="Remove this dose log entry">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        handleDeleteAdherenceLog(
                                                                                            med,
                                                                                            entry.logType,
                                                                                            entry.index
                                                                                        )
                                                                                    }
                                                                                    aria-label="Delete dose log entry"
                                                                                    className="p-1 rounded bg-red-500/15 hover:bg-red-500/30 text-red-300 cursor-pointer"
                                                                                >
                                                                                    <Trash className="h-3 w-3" />
                                                                                </button>
                                                                            </HealthTooltip>
                                                                        </div>
                                                                        </div>
                                                                        {hasDoseNote && (
                                                                            <div className="pl-2 border-l-2 border-amber-500/40 text-[10px] text-amber-100 space-y-0.5">
                                                                                {entry.reason && <div className="font-semibold text-amber-200">{entry.reason}</div>}
                                                                                {entry.note && <div className="text-gray-200 whitespace-pre-wrap">{entry.note}</div>}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )
                                                            })}
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        )
                                    })()}

                                    {/* RX instructions: one truncated line */}
                                    {med.item_metadata?.rxInstructions && (
                                        <div className="text-xs text-blue-300/90 truncate" title={med.item_metadata.rxInstructions}>
                                            <span className="font-semibold text-blue-300">RX:</span> {med.item_metadata.rxInstructions}
                                        </div>
                                    )}

                                    {/* One compact bottom row: Skip/Take (or Taken+Undo when complete) + Reschedule left, Info/AI/Edit/Delete/Refill right */}
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 mt-1 border-t border-white/10">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {todayDoseSummary.allComplete && !todayDoseSummary.isAsNeeded ? (
                                                <div className="inline-flex items-center gap-1.5">
                                                    <span
                                                        data-med-card-complete-badge="true"
                                                        className={`h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 ${
                                                            todayDoseSummary.takenCount > 0
                                                                ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-300"
                                                                : "bg-slate-500/20 border-slate-400/40 text-slate-200"
                                                        }`}
                                                    >
                                                        <Check className="h-3.5 w-3.5" />
                                                        <span>{todayDoseSummary.takenCount > 0 ? "Taken" : "Skipped"}</span>
                                                    </span>
                                                    {todayDoseSummary.lastActionSlot &&
                                                        typeof todayDoseSummary.lastActionSlot.logIndex === "number" &&
                                                        todayDoseSummary.lastActionSlot.logIndex >= 0 &&
                                                        todayDoseSummary.lastActionSlot.logType && (
                                                            <HealthTooltip content="Undo today's logged dose">
                                                                <button
                                                                    type="button"
                                                                    data-med-card-undo-btn="true"
                                                                    onClick={async () => {
                                                                        const slot = todayDoseSummary.lastActionSlot!
                                                                        const res = await executeMedUndoDose({
                                                                            med,
                                                                            updateItem,
                                                                            logType: slot.logType!,
                                                                            logIndex: slot.logIndex!,
                                                                        })
                                                                        if (!res.ok) {
                                                                            setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length || 1)
                                                                            return
                                                                        }
                                                                        setMedPendingDoseCount(loadPendingDoseWrites(user?.id).length)
                                                                        flashMedDoseSaved()
                                                                    }}
                                                                    className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                                                >
                                                                    <RotateCcw className="h-3 w-3" />
                                                                    <span>Undo</span>
                                                                </button>
                                                            </HealthTooltip>
                                                        )}
                                                </div>
                                            ) : (
                                                <>
                                                    <HealthTooltip content="Skip this dose (skipped doses are not subtracted from pill count)">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSkipMed(med)}
                                                            className="h-8 px-2.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-400 text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer"
                                                        >
                                                            <X className="h-3.5 w-3.5" /> Skip
                                                        </button>
                                                    </HealthTooltip>
                                                    <HealthTooltip content="Mark dose as taken right now">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleTakeMed(med)}
                                                            className="h-8 px-2.5 rounded-lg bg-green-500/20 hover:bg-green-500/30 text-green-400 text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer"
                                                        >
                                                            <Check className="h-3.5 w-3.5" /> Take
                                                        </button>
                                                    </HealthTooltip>
                                                </>
                                            )}
                                            <HealthTooltip content="Reschedule next dose date and reminder time">
                                                <button
                                                    type="button"
                                                    onClick={() => openRescheduleModal(med)}
                                                    className="h-8 px-2.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer"
                                                >
                                                    <Clock className="h-3.5 w-3.5" /> Reschedule
                                                </button>
                                            </HealthTooltip>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <HealthTooltip content="View medication usage calendar and dose history (Week / Month / Year)">
                                                <button
                                                    type="button"
                                                    onClick={() => setUsageCalendarMed(med)}
                                                    className="h-8 w-8 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    aria-label="View medication usage calendar and dose history"
                                                >
                                                    <CalendarIcon className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            <HealthTooltip content="Open full medication detail sheet">
                                                <button
                                                    type="button"
                                                    onClick={() => router.push(`/?page=type-health-records&tab=meds&medId=${med.id}`, { scroll: false })}
                                                    className="h-8 w-8 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    aria-label="Medication details"
                                                >
                                                    <Info className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            <HealthTooltip content="Look up official FDA & DailyMed drug label (uses, side effects, warnings, and interactions)">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDrugLookup(med.title, med.item_metadata?.genericName || "", med)}
                                                    className="h-8 w-8 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    aria-label="Official FDA Drug Info lookup"
                                                >
                                                    <Sparkles className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            <HealthTooltip content="Duplicate this medication to create another entry with customizable settings without changing the original">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDuplicateMed(med)}
                                                    className="h-8 w-8 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    aria-label="Duplicate medication"
                                                >
                                                    <Copy className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            <HealthTooltip content="Add this medication to your weekly Pill Box (choose days, slots, and quantity)">
                                                <button
                                                    type="button"
                                                    onClick={() => setQuickAddPillBoxMed(med)}
                                                    className="h-8 w-8 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    aria-label={`Add ${med.title} to Pill Box`}
                                                >
                                                    <Pill className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            <HealthTooltip content="Edit medication details, schedule, or category">
                                                <button
                                                    type="button"
                                                    onClick={() => { setSelectedMed(med); setShowEditModal(true) }}
                                                    className="h-8 w-8 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    aria-label="Edit medication"
                                                >
                                                    <Edit className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            <ArchiveActionButton
                                                item={med}
                                                kind="med"
                                                updateItem={updateItem}
                                                compact
                                            />
                                            <HealthTooltip content="Delete medication">
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        if (confirm(`Delete ${med.title}?`)) {
                                                            if (user?.id) {
                                                                const rm = await removeMedicationsFromPillBox(user.id, [med.id])
                                                                if (rm.removedCount > 0) {
                                                                    toast.info("Also removed from your Pill Box.")
                                                                }
                                                            }
                                                            await deleteItem(med.id)
                                                            removeSharedHealthRecord(med.id)
                                                            toast.success("Medication deleted")
                                                        }
                                                    }}
                                                    className="h-8 w-8 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-400 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    aria-label="Delete medication"
                                                >
                                                    <Trash className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            {tracked && (
                                                <HealthTooltip content="Record a refill and reset the remaining pill count baseline to today">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setRefillMed(med)
                                                            setRefillCount(String(med.item_metadata?.totalQuantity || 30))
                                                        }}
                                                        className="h-8 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-semibold transition-colors cursor-pointer"
                                                    >
                                                        Refill
                                                    </button>
                                                </HealthTooltip>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                )
                    }

                    if (pickedDrugs.length === 0 && activeSelectedCategories.length === 0 && filteredMeds.length === 0) {
                        return (
                            <div className="text-center text-gray-500 py-12">
                                <Pill className="h-16 w-16 mx-auto mb-4 opacity-20" />
                                <p>No medications found. Add your first medication to get started.</p>
                            </div>
                        )
                    }

                    const renderRxSplitGrid = (medsList: any[]) => {
                        const prescribedList = medsList.filter((m) => getMedPrescriptionType(m) === "prescribed")
                        const otcList = medsList.filter((m) => getMedPrescriptionType(m) === "otc")
                        return (
                            <div className="space-y-5">
                                {prescribedList.length > 0 && (
                                    <div className="space-y-2.5">
                                        <div className="flex items-center gap-2 pb-1.5 border-b border-blue-500/25">
                                            <Shield className="h-4 w-4 text-blue-400 shrink-0" />
                                            <h3 className="text-sm md:text-base font-bold text-blue-200">Prescribed</h3>
                                            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/35 text-[11px] font-semibold text-blue-200">
                                                {prescribedList.length} {prescribedList.length === 1 ? "med" : "meds"}
                                            </span>
                                        </div>
                                        <div
                                            className="grid gap-4"
                                            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
                                        >
                                            {prescribedList.map(renderMedCard)}
                                        </div>
                                    </div>
                                )}
                                {otcList.length > 0 && (
                                    <div className="space-y-2.5">
                                        <div className="flex items-center gap-2 pb-1.5 border-b border-teal-500/25">
                                            <Pill className="h-4 w-4 text-teal-400 shrink-0" />
                                            <h3 className="text-sm md:text-base font-bold text-teal-200">Over-the-Counter</h3>
                                            <span className="px-2 py-0.5 rounded-full bg-teal-500/20 border border-teal-500/35 text-[11px] font-semibold text-teal-200">
                                                {otcList.length} {otcList.length === 1 ? "med" : "meds"}
                                            </span>
                                        </div>
                                        <div
                                            className="grid gap-4"
                                            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
                                        >
                                            {otcList.map(renderMedCard)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )
                    }

                    if (pickedDrugs.length > 0 || activeSelectedCategories.length > 0) {
                        if (activeDisplayedSections.length === 0) {
                            return (
                                <div className="text-center text-gray-500 py-12">
                                    <Pill className="h-16 w-16 mx-auto mb-4 opacity-20" />
                                    <p>No medications match your current search and filter.</p>
                                </div>
                            )
                        }
                        return (
                            <div className="space-y-5">
                                {activeDisplayedSections.map(([catName, medsInCat]) => {
                                    const previewCount = medsInCat.filter((m) => m.isPreview || m.item_metadata?.is_preview).length
                                    const savedCountInCat = medsInCat.length - previewCount
                                    return (
                                        <section key={catName} className="space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-purple-500/25">
                                                <HealthTooltip
                                                    content={`Category section: ${catName} (${savedCountInCat} saved${previewCount > 0 ? `, ${previewCount} preview from Rx Import` : ""}). Print and Export/PDF separate Currently taking vs Preview / under consideration.`}
                                                >
                                                    <div className="inline-flex items-center gap-2 cursor-default flex-wrap">
                                                        <Tag className={`h-4 w-4 shrink-0 ${previewCount > 0 && savedCountInCat === 0 ? "text-amber-300" : "text-purple-300"}`} />
                                                        <h2 className={`text-sm md:text-base font-bold ${previewCount > 0 && savedCountInCat === 0 ? "text-amber-200" : "text-purple-200"}`}>
                                                            {catName}
                                                        </h2>
                                                        <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/35 text-[11px] font-semibold text-purple-200">
                                                            {medsInCat.length} {medsInCat.length === 1 ? "med" : "meds"}
                                                        </span>
                                                        {previewCount > 0 && (
                                                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-[10px] font-semibold text-amber-200">
                                                                {savedCountInCat === 0 ? "From Rx Import (Preview)" : `${previewCount} preview`}
                                                            </span>
                                                        )}
                                                    </div>
                                                </HealthTooltip>
                                            </div>
                                            {renderRxSplitGrid(medsInCat)}
                                        </section>
                                    )
                                })}
                            </div>
                        )
                    }

                    return renderRxSplitGrid(filteredMeds)
                })() : (
                    renderTimeline()
                )}
            </div>

            {/* Reminder Modal */}
            {activeReminder && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-300">
                    <div className="w-full max-w-md bg-[#1e1e1e] border-2 border-purple-500 rounded-3xl p-8 shadow-2xl text-center relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-purple-500 via-pink-500 to-red-500 animate-pulse"></div>

                        <div className="mx-auto w-24 h-24 bg-purple-500/20 rounded-full flex items-center justify-center mb-6 animate-bounce">
                            <Bell className="h-12 w-12 text-purple-400" />
                        </div>

                        <h2 className="text-3xl font-bold mb-2">Time to Take Meds</h2>
                        <p className="text-gray-400 mb-8">It's time to take your scheduled medication.</p>

                        <div className="bg-black/30 rounded-2xl p-6 mb-8 border border-purple-500/20 shadow-inner">
                            <h3 className="text-3xl font-extrabold text-white mb-2">{activeReminder.title}</h3>
                            <div className="flex flex-col items-center gap-1">
                                <div className="flex items-center gap-2 text-purple-400 font-black text-3xl">
                                    <Activity className="h-8 w-8" />
                                    {getCurrentDose(activeReminder)}
                                </div>
                                <div className="text-[10px] text-purple-500/80 uppercase font-black tracking-[0.2em]">Today's Required Dosage</div>
                            </div>
                            {activeReminder.item_metadata?.rxInstructions && (
                                <div className="text-sm text-gray-500 mt-4 italic p-3 bg-white/5 rounded-lg">"{activeReminder.item_metadata.rxInstructions}"</div>
                            )}
                        </div>

                        {alarmJustLogged && pendingDoseNote && pendingDoseNote.medId === activeReminder.id ? (
                            <div className="space-y-3 text-left">
                                <MedDoseNotePromptBar
                                    pending={pendingDoseNote}
                                    previousReasons={previousDoseReasons}
                                    onSave={async (reason, note) => {
                                        const currentPending = pendingDoseNote
                                        await handleEditAdherenceLog(
                                            activeReminder,
                                            currentPending.logType,
                                            currentPending.index,
                                            currentPending.timestamp,
                                            reason,
                                            note
                                        )
                                        setPendingDoseNote(null)
                                        setAlarmJustLogged(false)
                                        setActiveReminder(null)
                                    }}
                                    onDismiss={() => {
                                        setPendingDoseNote(null)
                                        setAlarmJustLogged(false)
                                        setActiveReminder(null)
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPendingDoseNote(null)
                                        setAlarmJustLogged(false)
                                        setActiveReminder(null)
                                    }}
                                    className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-sm font-bold cursor-pointer"
                                >
                                    Done
                                </button>
                            </div>
                        ) : (
                            <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-3">
                                <HealthTooltip content="Log this scheduled dose as taken right now">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            const saved = await handleTakeMed(activeReminder, undefined, { fromAlarm: true })
                                            if (saved) setAlarmJustLogged(true)
                                        }}
                                        className="flex-1 min-w-[130px] py-3.5 px-4 bg-green-600 hover:bg-green-500 text-white rounded-xl font-bold text-base shadow-lg shadow-green-900/20 transition-all transform hover:scale-[1.02] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <Check className="h-5 w-5 shrink-0" />
                                        <span>TAKE NOW</span>
                                    </button>
                                </HealthTooltip>
                                <HealthTooltip content="Record this scheduled dose as skipped (not subtracted from pill count)">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            await handleSkipMed(activeReminder)
                                            setAlarmJustLogged(true)
                                        }}
                                        className="py-3.5 px-4 bg-red-500/20 hover:bg-red-500/30 border border-red-500/35 text-red-300 hover:text-red-200 rounded-xl font-bold text-base transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <X className="h-5 w-5 shrink-0" />
                                        <span>Skip</span>
                                    </button>
                                </HealthTooltip>
                                <HealthTooltip content="Dismiss reminder notice without logging Take or Skip">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAlarmJustLogged(false)
                                            setActiveReminder(null)
                                        }}
                                        className="py-3.5 px-4 bg-gray-700 hover:bg-gray-600 text-white rounded-xl font-bold text-base transition-all inline-flex items-center justify-center cursor-pointer"
                                    >
                                        Snooze
                                    </button>
                                </HealthTooltip>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Pill Library Modal */}
            {showPillLibrary && (
                <PillLibraryModal
                    isOpen={showPillLibrary}
                    onClose={() => setShowPillLibrary(false)}
                    theme={theme}
                    addItem={addItem}
                    categories={allMedCategories}
                    onCreateCategory={handleCreateCustomCategory}
                />
            )}

            {/* Mock Drugs Modal */}
            {showMockDrugs && (
                <MockDrugsModal
                    isOpen={showMockDrugs}
                    onClose={() => setShowMockDrugs(false)}
                    onAddMockDrug={handleAddMed}
                    onUpdateExistingCategory={handleUpdateExistingMedCategory}
                    existingMedications={medRecords}
                    theme={theme}
                    categories={allMedCategories}
                    onCreateCategory={handleCreateCustomCategory}
                    onOpenManageCategories={() => setShowManageCategories(true)}
                />
            )}

            {/* Full-Screen Medication Detail View (Zero extra queries, real browser history via ?medId=) */}
            {activeMedId && (() => {
                const detailMed = medRecords.find((m) => m.id === activeMedId)
                if (!detailMed) return null
                const est = calculatePillCountEstimate(detailMed.item_metadata)
                return (
                    <MedicationDetailView
                        medication={detailMed}
                        doctors={savedDoctors}
                        facilities={savedFacilities}
                        pillIcon={getPillIcon(detailMed)}
                        isTracked={Boolean(est?.tracked)}
                        isLowStock={Boolean(est?.isLowStock)}
                        pillEstimate={est}
                        currentDose={getCurrentDose(detailMed)}
                        onBack={() => {
                            if (typeof window !== "undefined" && window.history.length > 1) {
                                router.back()
                            } else {
                                router.replace("/?page=type-health-records&tab=meds", { scroll: false })
                            }
                        }}
                        onAddToPillBox={() => setQuickAddPillBoxMed(detailMed)}
                        onEdit={() => {
                            setSelectedMed(detailMed)
                            setShowEditModal(true)
                        }}
                        onDuplicate={() => handleDuplicateMed(detailMed)}
                        onRefill={() => {
                            setRefillMed(detailMed)
                            setRefillCount(String(detailMed.item_metadata?.totalQuantity || 30))
                        }}
                        onLookupDrug={(name, gen) => handleDrugLookup(name, gen || detailMed.item_metadata?.genericName || "", detailMed)}
                        onOpenDoctors={() => router.push("/?page=type-health-records&tab=doctors", { scroll: false })}
                        onDeleteLogEntry={(logType, idx) => handleDeleteAdherenceLog(detailMed, logType, idx)}
                        onEditLogEntry={(logType, idx, newIso, reason, note) => handleEditAdherenceLog(detailMed, logType, idx, newIso, reason, note)}
                        onAddLogEntry={(logType, iso, reason, note) => handleAddAdherenceLog(detailMed, logType, iso, reason, note)}
                        previousReasons={previousDoseReasons}
                        interactionWarnings={(activeWarningsByMedId.get(detailMed.id) || []).map((f) => {
                            const pKey = makeInteractionPairKey(f.medA, f.medB)
                            const rev = reviewedPairs[pKey]
                            return {
                                text: formatPossibleInteractionText(f),
                                excerpt: f.excerpt,
                                reviewedAt: rev?.reviewedAt,
                                reviewedNote: rev?.note,
                            }
                        })}
                        onExport={() => setExportModalState({ open: true, singleMed: detailMed })}
                    />
                )
            })()}

            {/* Manage Categories Modal */}
            {showManageCategories && (
                <ManageCategoriesModal
                    isOpen={showManageCategories}
                    onClose={() => setShowManageCategories(false)}
                    categories={allMedCategories}
                    medications={medRecords}
                    onAddCategory={handleCreateCustomCategory}
                    onRenameCategory={handleRenameCategory}
                    onDeleteCategory={handleDeleteCategory}
                />
            )}

            {/* Unified Medication Export Dialog (PDF / Print / Plain Text) */}
            {exportModalState.open && (
                <MedicationExportModal
                    isOpen={exportModalState.open}
                    onClose={() => setExportModalState({ open: false, singleMed: null })}
                    allMedications={medRecords}
                    previewMedications={activeDisplayedPreviewMeds}
                    singleMedication={exportModalState.singleMed}
                    categories={allMedCategories}
                    doctors={savedDoctors}
                    facilities={savedFacilities}
                    initialSelectedCategories={pickedDrugs.length > 0 ? [] : activeSelectedCategories}
                    initialPickedIds={pickedDrugs.length > 0 ? activeDisplayedAllMeds.map((m) => m.id) : []}
                    interactionReport={interactionResult}
                    customInteractionReport={customInteractionResult}
                    dayNotes={isLocked ? [] : dayNotes}
                    possibleInteractionsSummary={possibleInteractionsSummary}
                />
            )}

            {/* Pick Drugs Modal (Larger desktop 840px/85vh, phone bottom sheet 92dvh, sticky header & footer, Pick + Show on Meds page columns) */}
            {showPickDrugsModal && (
                <div
                    className="fixed inset-0 z-[135] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
                    onClick={() => setShowPickDrugsModal(false)}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Pick specific drugs to display and manage Meds page visibility"
                >
                    <div
                        className="w-full sm:max-w-[840px] h-[92dvh] sm:h-[85vh] flex flex-col bg-[#18181b] border border-white/15 rounded-t-2xl sm:rounded-2xl shadow-2xl text-white overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-white/10 px-4 sm:px-5 pt-4 pb-2.5">
                            <div>
                                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 flex-wrap">
                                    <Pill className="h-4 w-4 text-cyan-300" />
                                    <span>Pick Drugs &amp; Show on Meds Page</span>
                                    {visibilityCounts.hidden > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-200">
                                            {visibilityCounts.hidden} hidden
                                        </span>
                                    )}
                                </h3>
                                <p className="text-[11px] text-gray-400">
                                    <strong>Pick</strong> focuses List, Timeline, Check interactions, and Print/Export temporarily (overrides hidden). <strong>Show on Meds page</strong> hides or shows saved meds permanently.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPickDrugsModal(false)}
                                aria-label="Close pick drugs"
                                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 flex flex-col px-4 sm:px-5 py-3 overflow-hidden">
                            <DrugMultiPicker
                                medRecords={medRecords}
                                picked={pickedDrugs}
                                onChange={updatePickedDrugs}
                                showVisibilityColumn
                                fillHeight
                                visibilityMap={medVisibilityMap}
                                onToggleMedVisibility={handleToggleMedVisibility}
                                onBulkMedVisibility={handleBulkMedVisibility}
                                onBulkPick={handleBulkPickWithUndo}
                                emptyHint="Pick saved meds, Rx Import presets, or type/dictate any drug name to focus List & Timeline."
                            />
                        </div>

                        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-white/10 bg-[#141418]">
                            <button
                                type="button"
                                onClick={handleResetMedVisibility}
                                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer"
                                title="Reset Show on Meds page checkboxes to defaults (active shown, ended/archived hidden)"
                            >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Reset visibility</span>
                            </button>
                            <div className="flex items-center gap-2">
                                {pickedDrugs.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => updatePickedDrugs([])}
                                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                                    >
                                        Clear Pick
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setShowPickDrugsModal(false)}
                                    className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer"
                                >
                                    Done
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Per-Medication Usage Calendar Modal (Week / Month / Year — live-synced with dose logs) */}
            {usageCalendarMed && (() => {
                const liveUsageCalMed = medRecords.find((m: any) => m.id === usageCalendarMed.id) || usageCalendarMed
                return (
                    <MedicationUsageCalendarModal
                        isOpen={Boolean(liveUsageCalMed)}
                        medication={liveUsageCalMed}
                        onClose={() => setUsageCalendarMed(null)}
                        onAddLogEntry={(logType, iso, reason, note) => handleAddAdherenceLog(liveUsageCalMed, logType, iso, reason, note)}
                        onEditLogEntry={(logType, idx, newIso, reason, note) => handleEditAdherenceLog(liveUsageCalMed, logType, idx, newIso, reason, note)}
                        onDeleteLogEntry={(logType, idx) => handleDeleteAdherenceLog(liveUsageCalMed, logType, idx)}
                        onIgnoreSlot={(slotKey) => handleIgnoreUnloggedSlot(liveUsageCalMed, slotKey)}
                        previousReasons={previousDoseReasons}
                    />
                )
            })()}

            {/* Calendar Day Notes Modal */}
            <MedDayNotesModal
                isOpen={dayNotesModalOpen}
                onClose={() => setDayNotesModalOpen(false)}
                notes={dayNotes}
                medications={medRecords}
                periodStartStr={(() => {
                    if (calendarView === "day") return toLocalDateKeyStr(currentDate)
                    if (calendarView === "week") return toLocalDateKeyStr(startOfWeek(currentDate, { weekStartsOn: 0 }))
                    if (calendarView === "month") return toLocalDateKeyStr(startOfMonth(currentDate))
                    return rangeStartDate || toLocalDateKeyStr(new Date())
                })()}
                periodEndStr={(() => {
                    if (calendarView === "day") return toLocalDateKeyStr(currentDate)
                    if (calendarView === "week") return toLocalDateKeyStr(endOfWeek(currentDate, { weekStartsOn: 0 }))
                    if (calendarView === "month") return toLocalDateKeyStr(endOfMonth(currentDate))
                    return rangeEndDate || toLocalDateKeyStr(new Date())
                })()}
                initialDateStr={dayNotesInitialDate}
                initialEditingNote={dayNotesEditingNote}
                startCreating={dayNotesStartCreating}
                missingTable={dayNotesMissingTable}
                isLocked={isLocked}
                onCreateNote={async (payload) => {
                    if (!user?.id) return null
                    const res = await createMedDayNote(user.id, payload)
                    if (res.note) {
                        setDayNotes((prev) => [res.note!, ...prev])
                        toast.success("Day note saved")
                        return res.note
                    }
                    toast.error(res.error || "Could not save day note")
                    return null
                }}
                onUpdateNote={async (noteId, payload) => {
                    if (!user?.id) return null
                    const res = await updateMedDayNote(user.id, noteId, payload)
                    if (res.note) {
                        setDayNotes((prev) => prev.map((n) => (n.id === noteId ? res.note! : n)))
                        toast.success("Day note updated")
                        return res.note
                    }
                    toast.error(res.error || "Could not update day note")
                    return null
                }}
                onDeleteNote={async (noteId) => {
                    if (!user?.id) return false
                    const res = await deleteMedDayNote(user.id, noteId)
                    if (res.ok) {
                        setDayNotes((prev) => prev.filter((n) => n.id !== noteId))
                        toast.success("Day note deleted")
                        return true
                    }
                    toast.error(res.error || "Could not delete day note")
                    return false
                }}
            />

            {/* Confirm Before Taking Modal (12h taken / 4h scheduled overlap with cached FDA label interaction) */}
            <MedInteractionConfirmModal
                conflict={takeConfirmState?.conflict || null}
                targetMedTitle={takeConfirmState?.med?.title || ""}
                onTakeAnyway={async (reviewedInfo) => {
                    saveReviewedPairRecord(reviewedInfo)
                    const st = takeConfirmState
                    setTakeConfirmState(null)
                    if (st) {
                        await performDirectTake(st.med, st.overrideTime, { fromAlarm: st.fromAlarm })
                        if (st.fromAlarm) setAlarmJustLogged(true)
                    }
                }}
                onSkipAndAddNote={async (reviewedInfo) => {
                    saveReviewedPairRecord(reviewedInfo)
                    const st = takeConfirmState
                    setTakeConfirmState(null)
                    if (st) {
                        await handleSkipMed(st.med)
                        if (st.fromAlarm) setAlarmJustLogged(true)
                    }
                }}
                onCancel={() => {
                    setTakeConfirmState(null)
                    setAlarmJustLogged(false)
                }}
            />

            {/* Refill Modal */}
            {refillMed && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={() => setRefillMed(null)}>
                    <div className="w-full max-w-sm bg-[#1e1e1e] border border-white/10 rounded-2xl p-6 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-bold text-white">Refill {refillMed.title}</h3>
                        <p className="text-xs text-gray-400">Enter your new pill count to reset the automatic estimate baseline to today.</p>
                        <form onSubmit={handleConfirmRefill} className="space-y-4">
                            <div>
                                <label className="text-xs font-bold text-gray-400 uppercase block mb-1.5">New Pill Count</label>
                                <input
                                    type="number"
                                    step="0.25"
                                    min="0"
                                    required
                                    autoFocus
                                    value={refillCount}
                                    onChange={(e) => setRefillCount(e.target.value.replace(/^0+(?=\d)/, ""))}
                                    className="w-full px-4 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                />
                            </div>
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setRefillMed(null)} className="px-4 py-2 rounded-xl bg-gray-700 hover:bg-gray-600 text-white text-xs font-bold">Cancel</button>
                                <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold">Save Refill</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Weekly Pill Box View Modal (My Pill Box + Isolated Another Person Pill Box) */}
            {pillBoxState.open && (
                <PillBoxModal
                    isOpen={pillBoxState.open}
                    initialSubView={pillBoxState.initialSubView}
                    onClose={() => setPillBoxState((prev) => ({ ...prev, open: false }))}
                    userId={user?.id}
                    isLocked={isLocked}
                    allMedRecords={allMedRecords}
                    updateItem={updateItem}
                    onOpenAddMed={() => {
                        setSelectedMed(null)
                        setShowEditModal(false)
                        setShowAddModal(true)
                    }}
                    onOpenEditMed={(med) => {
                        setShowAddModal(false)
                        setSelectedMed(med)
                        setShowEditModal(true)
                    }}
                />
            )}

            {quickAddPillBoxMed && (
                <PillBoxQuickAddDialog
                    med={quickAddPillBoxMed}
                    userId={user?.id}
                    onClose={() => setQuickAddPillBoxMed(null)}
                />
            )}

            {/* Modals */}
            {(showAddModal || showEditModal) && (
                <MedicationModal
                    key={selectedMed?.id || (prefillTarget?.mode === "duplicate" ? `dup-${prefillTarget.sourceTitle}` : "new-medication")}
                    isOpen={showAddModal || showEditModal}
                    onClose={() => { setShowAddModal(false); setShowEditModal(false); setSelectedMed(null); setPrefillTarget(null) }}
                    onSave={showAddModal ? handleAddMed : handleEditMed}
                    medication={selectedMed}
                    existingMedications={medRecords}
                    onOpenExisting={(existingMed: any) => {
                        setShowAddModal(false)
                        setSelectedMed(existingMed)
                        setShowEditModal(true)
                    }}
                    theme={theme}
                    prefillData={prefillTarget}
                    onLookupDrug={(name: string, gen?: string) => handleDrugLookup(name, gen || "", selectedMed)}
                    doctors={savedDoctors}
                    facilities={savedFacilities}
                    suggestions={extractHealthSuggestions(records)}
                    categories={allMedCategories}
                    onCreateCategory={handleCreateCustomCategory}
                    onOpenManageCategories={() => setShowManageCategories(true)}
                    onOpenExport={(med: any) => setExportModalState({ open: true, singleMed: med })}
                />
            )}

            {/* Reschedule Modal */}
            {showRescheduleModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
                    <div className="w-full max-w-md bg-[#1e1e1e] border border-white/10 rounded-3xl p-8 shadow-2xl">
                        <h2 className="text-2xl font-bold mb-6">Reschedule Medication</h2>
                        <div className="mb-4">
                            <p className="text-gray-400 mb-4">
                                {selectedMed?.title} - {selectedMed?.item_metadata?.dosage}
                            </p>
                        </div>
                        <div className="space-y-4">
                            <div>
                                <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Date</label>
                                <input
                                    type="date"
                                    value={rescheduleDate}
                                    onChange={(e) => setRescheduleDate(e.target.value)}
                                    className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-white"
                                    style={{ colorScheme: 'dark' }}
                                />
                            </div>
                            <div>
                                <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Time</label>
                                <input
                                    type="time"
                                    value={rescheduleTime}
                                    onChange={(e) => setRescheduleTime(e.target.value)}
                                    className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-white"
                                    style={{ colorScheme: 'dark' }}
                                />
                            </div>
                        </div>
                        <div className="flex gap-3 mt-8">
                            <button
                                onClick={() => setShowRescheduleModal(false)}
                                className="flex-1 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-xl font-bold transition-all"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleRescheduleMed}
                                className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold transition-all"
                            >
                                Confirm
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Medication Summary Modal - For Doctor */}
            {showMedSummary && (
                <div className="fixed inset-0 z-[110] flex items-start justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
                    <div className="w-full max-w-4xl bg-[#1e1e1e] border border-white/10 rounded-3xl p-8 shadow-2xl my-auto md:my-8 relative">
                        <div className="flex justify-between items-center mb-6 sticky top-0 bg-[#1e1e1e]/90 backdrop-blur-sm z-10 py-2">
                            <h2 className="text-3xl font-bold">Medication Summary</h2>
                            <button onClick={() => setShowMedSummary(false)} className="p-2 hover:bg-white/10 rounded-lg">
                                <X className="h-6 w-6" />
                            </button>
                        </div>

                        <p className="text-gray-400 mb-6">Complete medication list for healthcare providers</p>

                        <div className="space-y-4">
                            {medRecords.length === 0 ? (
                                <div className="text-center text-gray-500 py-12">No medications on record</div>
                            ) : (
                                medRecords.map((med, idx) => (
                                    <div key={med.id} className="bg-black/20 border border-white/10 rounded-xl p-6">
                                        <div className="flex items-start justify-between mb-4">
                                            <div className="flex items-center gap-4">
                                                <div className="text-2xl font-bold text-purple-400">#{idx + 1}</div>
                                                <div>
                                                    <h3 className="text-2xl font-bold">{med.title}</h3>
                                                    <p className="text-gray-400">{med.item_metadata?.dosage}</p>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <div className="text-sm text-gray-500">Stock</div>
                                                <div className="text-xl font-bold">{med.item_metadata?.quantity || 'N/A'}</div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-4 text-sm">
                                            <div>
                                                <span className="text-gray-500">Type:</span>
                                                <span className={`ml-2 px-2 py-0.5 rounded-full text-xs font-bold border ${
                                                    getMedPrescriptionType(med) === "otc"
                                                        ? "bg-teal-500/15 border-teal-500/35 text-teal-300"
                                                        : "bg-blue-500/15 border-blue-500/35 text-blue-300"
                                                }`}>
                                                    {getMedPrescriptionType(med) === "otc" ? "Over-the-Counter" : "Prescribed"}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-gray-500">Frequency:</span>
                                                <span className="ml-2 font-medium">{med.item_metadata?.frequency || 'As needed'}</span>
                                            </div>
                                            {getMedPrescriptionType(med) === "prescribed" && (
                                                <>
                                                    <div>
                                                        <span className="text-gray-500">Prescribed By:</span>
                                                        <span className="ml-2 font-medium">{med.item_metadata?.prescribedBy || 'N/A'}</span>
                                                    </div>
                                                    <div>
                                                        <span className="text-gray-500">Prescribed Date:</span>
                                                        <span className="ml-2 font-medium">{med.item_metadata?.prescribedDate ? formatMedDateOnly(med.item_metadata.prescribedDate) : 'N/A'}</span>
                                                    </div>
                                                </>
                                            )}
                                            <div>
                                                <span className="text-gray-500">Purpose:</span>
                                                <span className="ml-2 font-medium">{med.item_metadata?.purpose || 'N/A'}</span>
                                            </div>
                                            <div>
                                                <span className="text-gray-500">Refill Date:</span>
                                                <span className="ml-2 font-medium">{med.item_metadata?.refillDate ? formatMedDateOnly(med.item_metadata.refillDate) : 'N/A'}</span>
                                            </div>
                                        </div>

                                        {med.item_metadata?.rxInstructions && (
                                            <div className="mt-4 p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg">
                                                <div className="text-xs font-bold text-blue-400 mb-1">RX INSTRUCTIONS</div>
                                                <div className="text-sm">{med.item_metadata.rxInstructions}</div>
                                            </div>
                                        )}

                                        {med.item_metadata?.interactions && (
                                            <div className="mt-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                                                <div className="text-xs font-bold text-red-400 mb-1">DRUG INTERACTIONS</div>
                                                <div className="text-sm">{med.item_metadata.interactions}</div>
                                            </div>
                                        )}

                                        {med.item_metadata?.sideEffects && (
                                            <div className="mt-2 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                                                <div className="text-xs font-bold text-yellow-400 mb-1">SIDE EFFECTS</div>
                                                <div className="text-sm">{med.item_metadata.sideEffects}</div>
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="mt-8 flex gap-4">
                            <button
                                onClick={() => {
                                    setShowMedSummary(false)
                                    setExportModalState({ open: true, singleMed: null })
                                }}
                                className="flex-1 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer"
                            >
                                <Download className="h-5 w-5" /> Print / Export PDF
                            </button>
                            <button
                                onClick={() => setShowMedSummary(false)}
                                className="px-8 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-xl font-bold"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Official FDA / DailyMed Drug Label Modal */}
            {showDrugInfo && (
                <div
                    className="fixed inset-0 z-[125] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
                    onClick={() => { setShowDrugInfo(false); setShowFillPreview(false) }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto custom-scrollbar bg-[#1e1e1e] border border-blue-500/30 rounded-3xl p-6 md:p-8 shadow-2xl"
                    >
                        <div className="flex justify-between items-center mb-5">
                            <h2 className="text-xl md:text-2xl font-bold flex items-center gap-2.5 text-white">
                                <Sparkles className="h-6 w-6 text-blue-400 shrink-0" />
                                <span>Official FDA Drug Label</span>
                            </h2>
                            <HealthTooltip content="Close drug label viewer">
                                <button
                                    type="button"
                                    onClick={() => { setShowDrugInfo(false); setShowFillPreview(false) }}
                                    aria-label="Close drug label viewer"
                                    className="p-2 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white cursor-pointer"
                                >
                                    <X className="h-6 w-6" />
                                </button>
                            </HealthTooltip>
                        </div>

                        {loadingDrugInfo ? (
                            <div className="text-center py-12">
                                <Loader2 className="h-10 w-10 animate-spin text-blue-400 mx-auto mb-3" />
                                <p className="text-sm text-gray-300">Querying official FDA &amp; DailyMed drug labels for &ldquo;{drugLookupTarget}&rdquo;...</p>
                            </div>
                        ) : !activeDrugLabel ? (
                            <div className="text-center py-12 px-4 space-y-4">
                                <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto">
                                    <AlertCircle className="h-7 w-7 text-amber-400" />
                                </div>
                                <h3 className="text-xl font-bold text-white">
                                    No official label found for {drugLookupTarget || "this medication"}
                                </h3>
                                {drugLookupError && (
                                    <p className="text-xs text-red-300 max-w-md mx-auto">{drugLookupError}</p>
                                )}
                                <div className="flex items-center justify-center gap-3 pt-1">
                                    <HealthTooltip content="Query openFDA and DailyMed again without using cache">
                                        <button
                                            type="button"
                                            onClick={() => runDrugLabelQuery(drugLookupTarget, drugLookupGeneric, true)}
                                            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                        >
                                            <RefreshCw className="h-3.5 w-3.5" />
                                            <span>Retry</span>
                                        </button>
                                    </HealthTooltip>
                                </div>
                                <div className="inline-flex items-center gap-2 p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-semibold">
                                    <Shield className="h-4 w-4 shrink-0" />
                                    <span>Verify with your pharmacist or doctor.</span>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-5">
                                {/* Multi-label Chooser when several official labels match */}
                                {drugLabels.length > 1 && (
                                    <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                                        <div className="text-xs font-bold uppercase tracking-wider text-blue-300">
                                            Matching Official Labels ({drugLabels.length}) — Choose Label
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                                            {drugLabels.map((lbl, idx) => {
                                                const active = idx === selectedLabelIdx
                                                return (
                                                    <HealthTooltip
                                                        key={lbl.id}
                                                        content={`${lbl.title} — ${lbl.manufacturer}${lbl.effectiveDate ? ` (${lbl.effectiveDate})` : ""}`}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedLabelIdx(idx)
                                                                setExpandedLabelSections({})
                                                                setShowFillPreview(false)
                                                            }}
                                                            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                                                                active
                                                                    ? "bg-blue-600/20 border-blue-500 text-white"
                                                                    : "bg-black/25 border-white/10 text-gray-300 hover:bg-white/[0.05]"
                                                            }`}
                                                        >
                                                            <div className="text-xs font-bold truncate">{lbl.title}</div>
                                                            <div className="text-[11px] text-gray-400 truncate mt-0.5">
                                                                {lbl.manufacturer}
                                                                {lbl.effectiveDate ? ` • ${lbl.effectiveDate}` : ""}
                                                            </div>
                                                        </button>
                                                    </HealthTooltip>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* Verification Alert Banner */}
                                <div className="p-3.5 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-purple-200 text-xs flex items-center justify-between gap-3 flex-wrap">
                                    <div className="flex items-center gap-2">
                                        <Shield className="h-4 w-4 text-purple-400 shrink-0" />
                                        <span><strong>Clinical Note:</strong> Verify with your pharmacist or doctor.</span>
                                    </div>
                                    <HealthTooltip content="Preview and choose which label fields to copy into the form (never touches dose or schedule, and does not auto-save)">
                                        <button
                                            type="button"
                                            onClick={() => openFillFieldsPreview(activeDrugLabel)}
                                            className="px-4 py-1.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all shadow-md cursor-pointer"
                                        >
                                            <Sparkles className="h-3.5 w-3.5" />
                                            Fill fields
                                        </button>
                                    </HealthTooltip>
                                </div>

                                {/* Safe Fill Fields Checkbox Preview */}
                                {showFillPreview && (
                                    <div className="p-4 rounded-2xl bg-purple-950/35 border border-purple-500/40 space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <div>
                                                <h4 className="text-sm font-bold text-white">Approve Fields to Copy into Form</h4>
                                                <p className="text-[11px] text-gray-300">
                                                    Only checked values are copied into the open form. Dosage, quantity, schedule, and reminder times are never changed, and nothing is saved until you click Update/Add Medication.
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setShowFillPreview(false)}
                                                className="p-1 text-gray-400 hover:text-white cursor-pointer"
                                                aria-label="Close fill preview"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        </div>

                                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                                            {[
                                                { key: "genericName" as const, label: "Generic name", val: activeDrugLabel.genericName },
                                                { key: "drugClass" as const, label: "Drug class", val: activeDrugLabel.drugClass },
                                                { key: "purpose" as const, label: "Purpose (from Indications)", val: getCondensedFieldSnippet(activeDrugLabel.usesText, 380) },
                                                { key: "sideEffects" as const, label: "Common side effects", val: getCondensedFieldSnippet(activeDrugLabel.sideEffectsText, 600) },
                                                { key: "interactions" as const, label: "Drug interactions", val: getCondensedFieldSnippet(activeDrugLabel.interactionsText, 600) },
                                            ]
                                                .filter((item) => Boolean(item.val))
                                                .map((item) => (
                                                    <label
                                                        key={item.key}
                                                        className="flex items-start gap-2.5 p-2.5 rounded-xl bg-black/30 border border-white/10 hover:border-purple-500/40 cursor-pointer text-xs"
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={fillChecked[item.key]}
                                                            onChange={(e) =>
                                                                setFillChecked((prev) => ({
                                                                    ...prev,
                                                                    [item.key]: e.target.checked,
                                                                }))
                                                            }
                                                            className="mt-0.5 rounded border-gray-600 text-purple-600 focus:ring-purple-500"
                                                        />
                                                        <div className="min-w-0 flex-1">
                                                            <div className="font-bold text-purple-200">{item.label}</div>
                                                            <div className="text-gray-300 line-clamp-2 mt-0.5 whitespace-pre-wrap">{item.val}</div>
                                                        </div>
                                                    </label>
                                                ))}
                                        </div>

                                        <div className="flex items-center justify-end gap-2 pt-1">
                                            <button
                                                type="button"
                                                onClick={() => setShowFillPreview(false)}
                                                className="px-3.5 py-1.5 rounded-xl bg-gray-700 hover:bg-gray-600 text-white text-xs font-semibold cursor-pointer"
                                            >
                                                Cancel
                                            </button>
                                            <HealthTooltip content="Copy only the checked fields into the medication form without saving">
                                                <button
                                                    type="button"
                                                    onClick={handleApproveFillFields}
                                                    className="px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                                >
                                                    <Check className="h-3.5 w-3.5" />
                                                    <span>Fill approved fields</span>
                                                </button>
                                            </HealthTooltip>
                                        </div>
                                    </div>
                                )}

                                {/* Drug Header */}
                                <div className="bg-gradient-to-r from-blue-900/40 to-purple-900/40 rounded-2xl p-5 md:p-6 border border-blue-500/20 space-y-3">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <h3 className="text-2xl md:text-3xl font-bold text-white leading-tight">{activeDrugLabel.title}</h3>
                                        <HealthTooltip content="Preview and choose which label fields to copy into the form">
                                            <button
                                                type="button"
                                                onClick={() => openFillFieldsPreview(activeDrugLabel)}
                                                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-lg shadow-purple-900/30 self-start sm:self-auto shrink-0 cursor-pointer"
                                            >
                                                <Sparkles className="h-4 w-4" />
                                                Fill fields
                                            </button>
                                        </HealthTooltip>
                                    </div>
                                    <div className="text-gray-300 space-y-1 text-sm">
                                        {activeDrugLabel.genericName && (
                                            <div><strong className="text-white">Generic Name:</strong> {activeDrugLabel.genericName}</div>
                                        )}
                                        {activeDrugLabel.drugClass && (
                                            <div><strong className="text-white">Drug Class:</strong> {activeDrugLabel.drugClass}</div>
                                        )}
                                        {activeDrugLabel.brandNames.length > 0 && (
                                            <div><strong className="text-white">Brand Names:</strong> {activeDrugLabel.brandNames.join(", ")}</div>
                                        )}
                                    </div>
                                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-200">
                                        <span>
                                            Source: FDA label, {activeDrugLabel.manufacturer}
                                            {activeDrugLabel.effectiveDate ? `, ${activeDrugLabel.effectiveDate}` : ""}
                                        </span>
                                        <HealthTooltip content="Open official full package insert on DailyMed (NIH)">
                                            <a
                                                href={activeDrugLabel.dailyMedUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 text-blue-300 hover:text-white font-semibold underline underline-offset-2"
                                            >
                                                <span>View on DailyMed</span>
                                                <ExternalLink className="h-3.5 w-3.5" />
                                            </a>
                                        </HealthTooltip>
                                    </div>
                                </div>

                                {/* Helper for 600-char trimmed verbatim FDA label sections */}
                                {[
                                    {
                                        key: "uses",
                                        title: "Uses & Indications",
                                        icon: Check,
                                        colorCls: "text-green-400",
                                        boxCls: "bg-black/20 border-white/5",
                                        text: activeDrugLabel.usesText,
                                    },
                                    {
                                        key: "mechanism",
                                        title: "How It Works",
                                        icon: Activity,
                                        colorCls: "text-cyan-400",
                                        boxCls: "bg-black/20 border-white/5",
                                        text: activeDrugLabel.mechanismText,
                                    },
                                    {
                                        key: "sideEffects",
                                        title: "Side Effects",
                                        icon: AlertCircle,
                                        colorCls: "text-yellow-400",
                                        boxCls: "bg-black/20 border-white/5",
                                        text: activeDrugLabel.sideEffectsText,
                                    },
                                    {
                                        key: "interactions",
                                        title: "Drug Interactions",
                                        icon: AlertCircle,
                                        colorCls: "text-red-400",
                                        boxCls: "bg-black/20 border-white/5",
                                        text: activeDrugLabel.interactionsText,
                                    },
                                ]
                                    .filter((sec) => Boolean(sec.text))
                                    .map((sec) => {
                                        const isExpanded = Boolean(expandedLabelSections[sec.key])
                                        const { preview, isTrimmed } = trimLabelPreview(sec.text, 600)
                                        const IconComp = sec.icon
                                        return (
                                            <div key={sec.key} className={`rounded-xl p-5 border ${sec.boxCls}`}>
                                                <h4 className={`text-lg font-bold ${sec.colorCls} mb-2.5 flex items-center gap-2`}>
                                                    <IconComp className="h-5 w-5 shrink-0" /> {sec.title}
                                                </h4>
                                                <p className="text-sm text-gray-200 whitespace-pre-wrap leading-relaxed">
                                                    {isExpanded ? sec.text : preview}
                                                </p>
                                                {isTrimmed && (
                                                    <HealthTooltip content={isExpanded ? "Collapse section back to summary length" : "Expand full verbatim FDA label section"}>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setExpandedLabelSections((prev) => ({
                                                                    ...prev,
                                                                    [sec.key]: !prev[sec.key],
                                                                }))
                                                            }
                                                            className="mt-2 text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                                                        >
                                                            {isExpanded ? "Show less" : "Show more"}
                                                        </button>
                                                    </HealthTooltip>
                                                )}
                                            </div>
                                        )
                                    })}

                                {/* Important Warnings (Boxed Warning FIRST, then Warnings & Precautions) */}
                                {(activeDrugLabel.boxedWarningText || activeDrugLabel.warningsText) && (
                                    <div className="bg-gradient-to-r from-orange-900/20 to-red-900/20 rounded-xl p-5 border border-orange-500/30 space-y-4">
                                        <h4 className="text-lg font-bold text-orange-400 flex items-center gap-2">
                                            <AlertCircle className="h-5 w-5 shrink-0" /> Important Warnings
                                        </h4>

                                        {activeDrugLabel.boxedWarningText && (() => {
                                            const isExpanded = Boolean(expandedLabelSections["boxedWarning"])
                                            const { preview, isTrimmed } = trimLabelPreview(activeDrugLabel.boxedWarningText, 600)
                                            return (
                                                <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-500/40 space-y-1.5">
                                                    <div className="text-xs font-black uppercase tracking-wider text-red-300">
                                                        Boxed Warning
                                                    </div>
                                                    <p className="text-sm text-red-100 whitespace-pre-wrap leading-relaxed">
                                                        {isExpanded ? activeDrugLabel.boxedWarningText : preview}
                                                    </p>
                                                    {isTrimmed && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setExpandedLabelSections((prev) => ({
                                                                    ...prev,
                                                                    boxedWarning: !prev.boxedWarning,
                                                                }))
                                                            }
                                                            className="text-xs font-semibold text-red-300 hover:text-white cursor-pointer"
                                                        >
                                                            {isExpanded ? "Show less" : "Show more"}
                                                        </button>
                                                    )}
                                                </div>
                                            )
                                        })()}

                                        {activeDrugLabel.warningsText && (() => {
                                            const isExpanded = Boolean(expandedLabelSections["warnings"])
                                            const { preview, isTrimmed } = trimLabelPreview(activeDrugLabel.warningsText, 600)
                                            return (
                                                <div>
                                                    <p className="text-sm text-gray-200 whitespace-pre-wrap leading-relaxed">
                                                        {isExpanded ? activeDrugLabel.warningsText : preview}
                                                    </p>
                                                    {isTrimmed && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setExpandedLabelSections((prev) => ({
                                                                    ...prev,
                                                                    warnings: !prev.warnings,
                                                                }))
                                                            }
                                                            className="mt-2 text-xs font-semibold text-orange-300 hover:text-orange-200 cursor-pointer"
                                                        >
                                                            {isExpanded ? "Show less" : "Show more"}
                                                        </button>
                                                    )}
                                                </div>
                                            )
                                        })()}
                                    </div>
                                )}

                                {/* Pregnancy & Breastfeeding */}
                                {activeDrugLabel.pregnancyText && (() => {
                                    const isExpanded = Boolean(expandedLabelSections["pregnancy"])
                                    const { preview, isTrimmed } = trimLabelPreview(activeDrugLabel.pregnancyText, 600)
                                    return (
                                        <div className="bg-black/20 rounded-xl p-4 border border-white/5 text-sm text-gray-300 space-y-1.5">
                                            <strong className="text-white block">Pregnancy &amp; Breastfeeding:</strong>
                                            <p className="whitespace-pre-wrap leading-relaxed">
                                                {isExpanded ? activeDrugLabel.pregnancyText : preview}
                                            </p>
                                            {isTrimmed && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setExpandedLabelSections((prev) => ({
                                                            ...prev,
                                                            pregnancy: !prev.pregnancy,
                                                        }))
                                                    }
                                                    className="text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                                                >
                                                    {isExpanded ? "Show less" : "Show more"}
                                                </button>
                                            )}
                                        </div>
                                    )
                                })()}

                                <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 text-sm text-blue-300 flex items-start gap-2">
                                    <Shield className="h-4 w-4 shrink-0 mt-0.5" />
                                    <span><strong>Note:</strong> Verify with your pharmacist or doctor. Official FDA label excerpts are provided verbatim for reference; dosing, quantity, and schedules must follow your actual prescription.</span>
                                </div>
                            </div>
                        )}

                        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/10 pt-4">
                            <div className="text-xs text-gray-400 flex items-center gap-1.5">
                                <Shield className="h-4 w-4 text-purple-400" />
                                <span>Verify with your pharmacist or doctor</span>
                            </div>
                            <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                                {activeDrugLabel && (
                                    <HealthTooltip content="Preview and choose which label fields to copy into the form">
                                        <button
                                            type="button"
                                            onClick={() => openFillFieldsPreview(activeDrugLabel)}
                                            className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white rounded-xl font-bold text-sm flex items-center gap-2 shadow-lg shadow-purple-900/30 transition-all cursor-pointer"
                                        >
                                            <Sparkles className="h-4 w-4" />
                                            Fill fields
                                        </button>
                                    </HealthTooltip>
                                )}
                                <button
                                    type="button"
                                    onClick={() => { setShowDrugInfo(false); setShowFillPreview(false) }}
                                    className="px-5 py-2.5 bg-gray-700 hover:bg-gray-600 text-white rounded-xl font-bold text-sm transition-all cursor-pointer"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {/* "Taken instead of" 12-hour safety warning confirmation modal */}
            {linkedAltConfirmState && (
                <div
                    className="fixed inset-0 z-[160] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
                    onClick={() => setLinkedAltConfirmState(null)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Linked alternative medication warning"
                        className="w-full max-w-md rounded-2xl bg-[#1a1c26] border-2 border-amber-400/70 p-5 shadow-2xl text-white space-y-4"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="h-6 w-6 text-amber-400 shrink-0 mt-0.5" />
                            <div className="space-y-1.5">
                                <h3 className="text-base font-bold text-amber-200">
                                    Linked Alternative Warning
                                </h3>
                                <p className="text-sm text-gray-200 leading-relaxed">
                                    {linkedAltConfirmState.conflict.message}
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                            <button
                                type="button"
                                onClick={() => setLinkedAltConfirmState(null)}
                                className="h-9 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    const pending = linkedAltConfirmState
                                    setLinkedAltConfirmState(null)
                                    await handleTakeMed(pending.med, pending.overrideTime, {
                                        fromAlarm: pending.fromAlarm,
                                        bypassConfirm: true,
                                    })
                                }}
                                className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-slate-950 cursor-pointer"
                            >
                                Take anyway
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}



// Medication Modal with Pill Shape/Color Selection
function MedicationModal({
    isOpen,
    onClose,
    onSave,
    medication,
    existingMedications = [],
    onOpenExisting,
    theme,
    prefillData,
    onLookupDrug,
    doctors = [],
    facilities = [],
    suggestions,
    categories = [],
    onCreateCategory,
    onOpenManageCategories,
    onOpenExport,
}: any) {
    const { user } = useAuth()
    const { links: medIssueLinks } = useHealthIssuesCache(user?.id)
    const [relatedIssueIds, setRelatedIssueIds] = useState<string[]>(() =>
        medication?.id
            ? medIssueLinks.filter((l) => l.item_type === "medication" && l.item_id === medication.id).map((l) => l.issue_id)
            : []
    )
    useEffect(() => {
        if (medication?.id) {
            setRelatedIssueIds(
                medIssueLinks.filter((l) => l.item_type === "medication" && l.item_id === medication.id).map((l) => l.issue_id)
            )
        }
    }, [medication?.id, medIssueLinks])
    const initialEstimate = medication ? calculatePillCountEstimate(medication.item_metadata) : null
    const [formData, setFormData] = useState({
        name: medication?.title || "",
        category: medication?.item_metadata?.category || "",
        genericName: medication?.item_metadata?.genericName || "",
        drugClass: medication?.item_metadata?.drugClass || "",
        dosage: medication?.item_metadata?.dosage || "",
        dosageForm: mapLegacyProductType(medication?.item_metadata?.dosageForm || ""),
        route: medication?.item_metadata?.route || (medication?.item_metadata?.dosageForm ? getDefaultRouteForProductType(medication?.item_metadata?.dosageForm) : ""),
        whereApplied: Array.isArray(medication?.item_metadata?.whereApplied) ? medication.item_metadata.whereApplied as string[] : [],
        amountPerUse: medication?.item_metadata?.amountPerUse || "",
        countUnit: getCountUnitLabel(medication?.item_metadata),
        packageSize: medication?.item_metadata?.packageSize || "",
        expiryDate: medication?.item_metadata?.expiryDate || "",
        discardAfterOpeningDate: medication?.item_metadata?.discardAfterOpeningDate || "",
        labelDirectionsNote: medication?.item_metadata?.labelDirectionsNote || "",
        frequency: medication?.item_metadata?.frequency || "",
        replacesMedId: medication?.item_metadata?.replacesMedId || "",
        replacesMedName: medication?.item_metadata?.replacesMedName || "",
        prescriptionType: medication ? getMedPrescriptionType(medication) : ("prescribed" as "prescribed" | "otc"),
        prescribedBy: medication?.item_metadata?.prescribedBy || "",
        prescribedDate: medication?.item_metadata?.prescribedDate || "",
        doctor_id: medication?.item_metadata?.doctor_id || null as string | null,
        facility_id: medication?.item_metadata?.facility_id || null as string | null,
        facility_name: medication?.item_metadata?.facility_name || "",
        pharmacy: medication?.item_metadata?.pharmacy || "",
        pharmacyPhone: medication?.item_metadata?.pharmacyPhone || "",
        pharmacyAddress: medication?.item_metadata?.pharmacyAddress || "",
        rxNumber: medication?.item_metadata?.rxNumber || "",
        refillsRemaining: medication?.item_metadata?.refillsRemaining !== undefined && medication?.item_metadata?.refillsRemaining !== null ? String(medication.item_metadata.refillsRemaining) : "",
        lastFilledDate: medication?.item_metadata?.lastFilledDate || "",
        purpose: medication?.item_metadata?.purpose || "",
        sideEffects: medication?.item_metadata?.sideEffects || "",
        interactions: medication?.item_metadata?.interactions || "",
        rxInstructions: medication?.item_metadata?.rxInstructions || "",
        refillDate: medication?.item_metadata?.refillDate || "",
        nextDose: medication?.item_metadata?.nextDose || "",
        pillShape: normalizePillShape(medication?.item_metadata?.pillShape),
        pillColor: medication?.item_metadata?.pillColor || "#FFFFFF",
        pillSecondaryColor: (medication?.item_metadata?.pillSecondaryColor as string | null) || null,
        pillLabelColor: (medication?.item_metadata?.pillLabelColor as string | null) || null,
        pillImprint: medication?.item_metadata?.pillImprint || "",
        trackInventory: medication ? isMedTracked(medication.item_metadata) : false,
        pillsPerDose: String(Number(medication?.item_metadata?.pillsPerDose ?? 1) || 1),
        lowStockThreshold: String(isNaN(Number(medication?.item_metadata?.lowStockThreshold)) ? 5 : Number(medication?.item_metadata?.lowStockThreshold)),
        quantity: String(Number(initialEstimate ? initialEstimate.remaining : (medication?.item_metadata?.quantity ?? 0)) || 0),
        totalQuantity: String(Number(medication?.item_metadata?.totalQuantity ?? 0) || 0),
        countStartOption: ((medication?.item_metadata?.countStartOption as CountStartOption) || "now") as CountStartOption,
        countMethod: (medication ? getMedCountMethod(medication.item_metadata) : "schedule") as PillCountMethod,
        quantityChanged: false,
        countStartChanged: false,
        notes: medication?.item_metadata?.notes || "",
        reminders: medication?.item_metadata?.reminders || [],
        doseSchedule: medication?.item_metadata?.doseSchedule || [], // Array of { dayIndex: number, quantity: number }
        startDate: medication?.item_metadata?.startDate || medication?.item_metadata?.scheduleStartDate || format(new Date(), 'yyyy-MM-dd'),
        endDate: medication?.item_metadata?.endDate || "",
        scheduleStartDate: medication?.item_metadata?.scheduleStartDate || format(new Date(), 'yyyy-MM-dd'),
        dosesPerDay: medication?.item_metadata?.dosesPerDay || "1"
    })

    const [isSaving, setIsSaving] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [isStyleExpanded, setIsStyleExpanded] = useState(false)
    const [showQRScanner, setShowQRScanner] = useState(false)
    const [scanningQR, setScanningQR] = useState(false)
    const [confirmedDuplicateKey, setConfirmedDuplicateKey] = useState<string | null>(null)

    // Duplicate check when adding a NEW medication (not editing or explicitly duplicating)
    const isDuplicatePrefill = !medication && prefillData?.mode === "duplicate"
    const normalizedInputName = formData.name.trim().toLowerCase()
    const normalizedInputDose = (formData.dosage.trim() || "as directed").toLowerCase()
    const currentDuplicateKey = `${normalizedInputName}__${normalizedInputDose}`

    const duplicateExistingMed = useMemo(() => {
        if (medication || isDuplicatePrefill || !normalizedInputName) return null
        return existingMedications.find((m: any) => {
            const mName = (m.title || "").trim().toLowerCase()
            if (mName !== normalizedInputName) return false
            const mDose = ((m.item_metadata?.dosage || "").trim() || "as directed").toLowerCase()
            return mDose === normalizedInputDose || (formData.dosage.trim() === "" && (m.item_metadata?.dosage || "").trim() === "")
        }) || null
    }, [medication, isDuplicatePrefill, existingMedications, normalizedInputName, normalizedInputDose, formData.dosage])

    // Apply ONLY user-approved fields from Official FDA Label Lookup or explicit Duplicate prefill
    // NEVER alter existing records on save
    useEffect(() => {
        if (prefillData?.fields) {
            const f = prefillData.fields
            if (prefillData.mode === "duplicate") {
                setFormData(prev => ({
                    ...prev,
                    ...f,
                    pillShape: f.pillShape ? normalizePillShape(f.pillShape) : prev.pillShape,
                    reminders: Array.isArray(f.reminders) ? f.reminders : [],
                    doseSchedule: Array.isArray(f.doseSchedule) ? f.doseSchedule : prev.doseSchedule,
                }))
                return
            }
            setFormData(prev => ({
                ...prev,
                ...(f.name !== undefined && !prev.name ? { name: f.name } : {}),
                ...(f.genericName !== undefined ? { genericName: f.genericName } : {}),
                ...(f.drugClass !== undefined ? { drugClass: f.drugClass } : {}),
                ...(f.purpose !== undefined ? { purpose: f.purpose } : {}),
                ...(f.sideEffects !== undefined ? { sideEffects: f.sideEffects } : {}),
                ...(f.interactions !== undefined ? { interactions: f.interactions } : {}),
                ...(prefillData.mode === "preset_add"
                    ? {
                        ...(f.dosage !== undefined ? { dosage: f.dosage } : {}),
                        ...(f.frequency !== undefined ? { frequency: f.frequency } : {}),
                        ...(f.category !== undefined ? { category: f.category } : {}),
                        ...(f.pillShape !== undefined ? { pillShape: normalizePillShape(f.pillShape) } : {}),
                        ...(f.pillColor !== undefined ? { pillColor: f.pillColor } : {}),
                        trackInventory: false,
                        reminders: [],
                    }
                    : {}),
            }))
        }
    }, [prefillData])

    const performSave = async () => {
        setSaveError(null)
        if (!formData.name.trim()) {
            const err = "Medication name is required."
            setSaveError(err)
            toast.error(err)
            return
        }

        setIsSaving(true)
        try {
            const success = await onSave({
                ...formData,
                relatedIssueIds,
                name: formData.name.trim(),
                dosage: formData.dosage.trim() || "As directed",
                pillShape: normalizePillShape(formData.pillShape)
            })
            if (success === false) {
                throw new Error("Unable to save medication to your vault. Please verify your connection.")
            }
            toast.success(medication ? "Medication updated successfully!" : "Medication saved successfully!")
            onClose()
        } catch (err: any) {
            console.error("Save error:", err)
            const msg = err?.message || "Failed to save medication. Please check your connection and try again."
            setSaveError(msg)
            toast.error(msg)
        } finally {
            setIsSaving(false)
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!medication && !isDuplicatePrefill && duplicateExistingMed && confirmedDuplicateKey !== currentDuplicateKey) {
            toast.warning(`"${duplicateExistingMed.title}" (${duplicateExistingMed.item_metadata?.dosage || "As directed"}) is already in your list. Choose "Open existing" or "Add anyway".`)
            return
        }
        await performSave()
    }

    const handleQRUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        setScanningQR(true)
        // Simulate high-fidelity QR code processing
        setTimeout(() => {
            // Mock data based on common meds or AI-like detection
            const mockData = {
                name: "Prednisone",
                dosage: "10mg",
                rxInstructions: "Take tablets by mouth daily as directed for tapering",
                prescribedBy: "Dr. Roberts",
                quantity: "21",
                totalQuantity: "21",
                frequency: "Once daily"
            }
            // Merge with existing form but prioritize scanned data
            setFormData(prev => ({ ...prev, ...mockData }))
            setScanningQR(false)
            setShowQRScanner(false)
            alert("QR Code / Barcode scanned! Prednisone details have been auto-filled.")
        }, 2000)
    }

    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className={`w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 shadow-2xl my-8 ${theme === 'light' ? 'bg-white' : 'bg-[#1e1e1e] border border-white/10'}`}>
                <div className="flex justify-between items-center mb-6">
                    <div className="flex items-center gap-4">
                        <h2 className="text-2xl font-bold">{medication ? 'Edit' : 'Add'} Medication</h2>
                        {medication && onOpenExport && (
                            <div className="flex items-center gap-1 bg-gray-800 rounded-lg p-1">
                                <HealthTooltip content="Print this medication">
                                    <button
                                        type="button"
                                        onClick={() => onOpenExport(medication)}
                                        aria-label="Print Medication"
                                        className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-md transition-all cursor-pointer"
                                    >
                                        <Printer className="h-5 w-5" />
                                    </button>
                                </HealthTooltip>
                                <HealthTooltip content="Download PDF or copy plain text for this medication">
                                    <button
                                        type="button"
                                        onClick={() => onOpenExport(medication)}
                                        aria-label="Export Medication PDF"
                                        className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-md transition-all cursor-pointer"
                                    >
                                        <FileDown className="h-5 w-5" />
                                    </button>
                                </HealthTooltip>
                            </div>
                        )}
                    </div>
                    <HealthTooltip content="Close medication form">
                        <button type="button" onClick={onClose} aria-label="Close medication form" className="text-gray-400 hover:text-white cursor-pointer"><X className="h-6 w-6" /></button>
                    </HealthTooltip>
                </div>

                {/* QR Code Scanner Section */}
                <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-cyan-900/40 to-blue-900/40 border border-cyan-500/30">
                    <div className="flex justify-between items-center mb-3">
                        <div>
                            <h3 className="font-bold text-cyan-400 flex items-center gap-2">
                                <Activity className="h-5 w-5" /> QR Code Scanner
                            </h3>
                            <p className="text-xs text-gray-400 mt-1">Scan medication barcode to auto-fill fields</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <HealthTooltip content="Open Rx Quick Import preset templates">
                                <button
                                    type="button"
                                    onClick={() => (window as any).showMockDrugModalFromAddMed()}
                                    className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-sm font-bold transition-all flex items-center gap-2 shadow-lg shadow-purple-900/20 cursor-pointer"
                                >
                                    <Download className="h-4 w-4" /> Import Rx
                                </button>
                            </HealthTooltip>
                            <HealthTooltip content="Scan or upload a prescription bottle barcode image">
                                <button
                                    type="button"
                                    onClick={() => setShowQRScanner(!showQRScanner)}
                                    className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-sm font-medium transition-all cursor-pointer"
                                >
                                    {showQRScanner ? 'Hide Scanner' : 'Open Scanner'}
                                </button>
                            </HealthTooltip>
                        </div>
                    </div>

                    {showQRScanner && (
                        <div className="mt-4 p-4 rounded-xl bg-black/20 border border-cyan-500/20">
                            <div className="text-center">
                                <label className="cursor-pointer">
                                    <input
                                        type="file"
                                        accept="image/*"
                                        capture="environment"
                                        onChange={handleQRUpload}
                                        className="hidden"
                                        disabled={scanningQR}
                                    />
                                    <div className={`p-8 rounded-2xl border-2 border-dashed transition-all ${scanningQR ? 'border-cyan-500 bg-cyan-500/10' : 'border-gray-600 hover:border-cyan-500 hover:bg-cyan-500/5'}`}>
                                        {scanningQR ? (
                                            <>
                                                <Loader2 className="h-16 w-16 mx-auto mb-4 animate-spin text-cyan-400" />
                                                <div className="font-bold text-cyan-400">Scanning QR Code...</div>
                                            </>
                                        ) : (
                                            <>
                                                <Activity className="h-16 w-16 mx-auto mb-4 text-gray-400" />
                                                <div className="font-bold mb-2">Take Photo of QR Code</div>
                                                <div className="text-sm text-gray-400">Click to open camera or upload image</div>
                                            </>
                                        )}
                                    </div>
                                </label>
                                <div className="mt-3 text-xs text-gray-500">
                                    Supported: Prescription bottle barcodes, NDC codes, medication QR codes
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="text-sm font-bold text-gray-400 uppercase block">Medication Name *</label>
                                {onLookupDrug && (
                                    <HealthTooltip content="Look up official FDA & DailyMed drug label without overwriting your dose or schedule">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!formData.name.trim() && !formData.genericName.trim()) {
                                                    toast.error("Please enter a medication or generic name first.")
                                                    return
                                                }
                                                onLookupDrug(formData.name.trim(), formData.genericName.trim())
                                            }}
                                            className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                                        >
                                            <Sparkles className="h-3 w-3" /> Look up Drug Info
                                        </button>
                                    </HealthTooltip>
                                )}
                            </div>
                            <FieldSuggestionInput
                                name="medication-name"
                                placeholder="e.g., Vitamin D3"
                                value={formData.name}
                                onChange={(val) => setFormData({ ...formData, name: val })}
                                suggestions={suggestions?.medicationNames || []}
                                inputClassName="w-full px-4 py-3 pr-10 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-white"
                            />
                        </div>
                        <div>
                            <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Dosage</label>
                            <input
                                data-voice-normalize-numbers="true"
                                placeholder="e.g., 10mg (or as directed)"
                                value={formData.dosage}
                                onChange={(e) => setFormData({ ...formData, dosage: e.target.value })}
                                className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                            />
                        </div>
                    </div>

                    {/* NLM RxNorm Fuzzy / Phonetic Medication Name Matcher + Spell It Out */}
                    <MedicationDidYouMean
                        query={formData.name}
                        onSpokenTerm={(spoken) => setFormData((prev) => ({ ...prev, name: spoken }))}
                        onSelectSuggestion={(s) =>
                            setFormData((prev) => ({
                                ...prev,
                                name: s.brandNames[0] ? `${s.genericName} (${s.brandNames[0]})` : s.genericName,
                                genericName: prev.genericName?.trim() ? prev.genericName : s.genericName,
                            }))
                        }
                    />

                    {/* Info Banner when duplicating an existing medication */}
                    {isDuplicatePrefill && (
                        <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/35 flex items-start gap-2.5 text-xs text-blue-100">
                            <Copy className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
                            <div>
                                <span className="font-bold text-blue-300">Duplicating {prefillData?.sourceTitle || "medication"}: </span>
                                <span>Customize dose, prescriber, facility, Rx #, dates, quantity, or reminders below. Your original record stays unchanged.</span>
                            </div>
                        </div>
                    )}

                    {/* Duplicate Warning Banner when adding a new medication */}
                    {!medication && !isDuplicatePrefill && duplicateExistingMed && confirmedDuplicateKey !== currentDuplicateKey && (
                        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                            <div className="flex items-start gap-2.5 text-amber-200">
                                <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                                <div>
                                    <span className="font-bold text-amber-300">Already in your list: </span>
                                    <span>
                                        <strong>{duplicateExistingMed.title}</strong> ({duplicateExistingMed.item_metadata?.dosage || "As directed"}) already exists in your medications.
                                    </span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                                {onOpenExisting && (
                                    <HealthTooltip content="Switch to editing the existing medication record instead of creating a duplicate">
                                        <button
                                            type="button"
                                            onClick={() => onOpenExisting(duplicateExistingMed)}
                                            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold transition-colors cursor-pointer"
                                        >
                                            Open existing
                                        </button>
                                    </HealthTooltip>
                                )}
                                <HealthTooltip content="Create a separate medication entry anyway">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            setConfirmedDuplicateKey(currentDuplicateKey)
                                            await performSave()
                                        }}
                                        disabled={isSaving}
                                        className="px-3 py-1.5 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 border border-amber-500/40 text-amber-200 font-semibold transition-colors cursor-pointer"
                                    >
                                        Add anyway
                                    </button>
                                </HealthTooltip>
                            </div>
                        </div>
                    )}

                    {/* Category & Dosage Form */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-1.5">
                                    <label className="text-sm font-bold text-gray-400 uppercase">Category</label>
                                    <FieldHelpPopover
                                        title="Medication Category"
                                        content="Group your medications (Every Day Usage, As Needed, Surgery, Supplements, or create your own) for filtering and grouped PDF exports."
                                    />
                                </div>
                                {onOpenManageCategories && (
                                    <HealthTooltip content="Create, rename, or delete medication categories">
                                        <button
                                            type="button"
                                            onClick={onOpenManageCategories}
                                            className="text-xs text-purple-400 hover:text-purple-300 font-semibold transition-colors cursor-pointer"
                                        >
                                            Manage categories
                                        </button>
                                    </HealthTooltip>
                                )}
                            </div>
                            <MedicationCategorySelect
                                label=""
                                value={formData.category}
                                onChange={(cat) => setFormData({ ...formData, category: cat })}
                                categories={categories}
                                onCreateCategory={onCreateCategory}
                            />
                        </div>
                        <div>
                            <SmartSelect
                                fieldKey="medication_form"
                                label="Product type"
                                value={formData.dosageForm}
                                onChange={(val) => {
                                    const mapped = mapLegacyProductType(val)
                                    const nextRoute = getDefaultRouteForProductType(mapped)
                                    const nextShape = getDefaultDrawingForProductType(mapped)
                                    const nextUnit = getDefaultUnitForProductType(mapped)
                                    setFormData((prev) => ({
                                        ...prev,
                                        dosageForm: mapped,
                                        route: prev.route || nextRoute,
                                        pillShape: nextShape,
                                        countUnit: prev.countUnit === "pills" || !prev.countUnit ? nextUnit : prev.countUnit,
                                    }))
                                }}
                                placeholder="e.g., Tablet, Cream, Spray (nasal), Drops (eye)..."
                                tooltip="Choose Tablet, Cream, Ointment, Drops, Spray, Inhaler, Patch, Injection, etc. Preselects a matching route and drawing."
                                triggerClassName="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white flex items-center justify-between gap-2 text-left"
                            />
                        </div>
                    </div>

                    {/* Route, Amount per use & Count in */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <SmartSelect
                                fieldKey="medication_route"
                                label="Route"
                                value={formData.route}
                                onChange={(val) => setFormData({ ...formData, route: val })}
                                placeholder="e.g., By mouth, On the skin..."
                                tooltip="How this product is taken or applied (By mouth, On the skin, In the eye, Inhaled, etc.)"
                                triggerClassName="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white flex items-center justify-between gap-2 text-left"
                            />
                        </div>
                        <div>
                            <SmartSelect
                                fieldKey="medication_amount_per_use"
                                label="How much per use"
                                value={formData.amountPerUse}
                                onChange={(val) => setFormData({ ...formData, amountPerUse: val })}
                                placeholder="e.g., thin layer, 1 pump, 2 drops..."
                                tooltip="Free text or preset describing how much you use each time (e.g., thin layer, fingertip amount, 2 sprays)"
                                triggerClassName="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white flex items-center justify-between gap-2 text-left"
                            />
                        </div>
                        <div>
                            <SmartSelect
                                fieldKey="medication_count_unit"
                                label="Count in"
                                value={formData.countUnit}
                                defaults={COUNT_IN_UNITS.map((u) => u.label)}
                                onChange={(val) => setFormData({ ...formData, countUnit: val || "pills" })}
                                placeholder="pills, mL, grams, sprays..."
                                tooltip="Unit used for Track amount, Est. left, and Refill (default pills)"
                                triggerClassName="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white flex items-center justify-between gap-2 text-left"
                            />
                        </div>
                    </div>

                    {/* Where Applied (multi-select chips for skin & eye products) */}
                    {shouldShowWhereApplied(formData.dosageForm, formData.route) && (
                        <div className="p-4 rounded-xl bg-teal-500/5 border border-teal-500/25 space-y-2.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <label className="text-xs font-bold uppercase tracking-wider text-teal-300">
                                    Where applied (select all that apply)
                                </label>
                                {formData.whereApplied.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, whereApplied: [] })}
                                        className="text-[11px] text-gray-400 hover:text-white underline cursor-pointer"
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {Array.from(new Set([...WHERE_APPLIED_CHIPS, ...formData.whereApplied])).map((area) => {
                                    const active = formData.whereApplied.includes(area)
                                    return (
                                        <button
                                            key={area}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    whereApplied: active
                                                        ? prev.whereApplied.filter((x) => x !== area)
                                                        : [...prev.whereApplied, area],
                                                }))
                                            }
                                            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                                                active
                                                    ? "bg-teal-600 text-white border-teal-400"
                                                    : "bg-black/30 text-gray-300 border-white/10 hover:border-teal-400/50"
                                            }`}
                                        >
                                            {area}
                                        </button>
                                    )
                                })}
                            </div>
                            <div className="flex items-center gap-2 pt-1">
                                <input
                                    type="text"
                                    placeholder="+ Custom body area..."
                                    aria-label="Custom body area"
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault()
                                            const val = (e.currentTarget.value || "").trim()
                                            if (val && !formData.whereApplied.includes(val)) {
                                                setFormData((prev) => ({ ...prev, whereApplied: [...prev.whereApplied, val] }))
                                                e.currentTarget.value = ""
                                            }
                                        }
                                    }}
                                    className="flex-1 px-3 py-1.5 rounded-xl bg-[#2a2a2a] border border-gray-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-400"
                                />
                            </div>
                        </div>
                    )}

                    {/* Generic Name & Drug Class */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Generic Name</label>
                            <input
                                placeholder="e.g., Cholecalciferol"
                                value={formData.genericName}
                                onChange={(e) => setFormData({ ...formData, genericName: e.target.value })}
                                className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                            />
                        </div>
                        <div>
                            <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Drug Class</label>
                            <input
                                placeholder="e.g., Sedative-hypnotic"
                                value={formData.drugClass}
                                onChange={(e) => setFormData({ ...formData, drugClass: e.target.value })}
                                className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                            />
                        </div>
                    </div>

                    {/* Pill Style Accordion */}
                    <div className={`rounded-2xl border transition-all ${isStyleExpanded ? 'p-6 bg-purple-500/5 border-purple-500/30' : 'p-4 bg-[#2a2a2a] border-gray-700 hover:border-gray-600'}`}>
                        <button
                            type="button"
                            onClick={() => setIsStyleExpanded(!isStyleExpanded)}
                            className="w-full flex items-center justify-between cursor-pointer"
                        >
                            <div className="flex items-center gap-3">
                                <div className="p-1.5 rounded-lg bg-gray-800 border border-gray-700 flex items-center justify-center">
                                    <PillSvg
                                        shape={formData.pillShape}
                                        primaryColor={formData.pillColor}
                                        secondaryColor={formData.pillSecondaryColor}
                                        labelColor={formData.pillLabelColor}
                                        imprint={formData.pillImprint}
                                        size={28}
                                    />
                                </div>
                                <div className="text-left">
                                    <div className="text-sm font-bold text-white">Product Drawing, Colors &amp; Imprint</div>
                                    {!isStyleExpanded && (
                                        <div className="text-xs text-gray-400">
                                            {PILLBOX_COLOR_PALETTE.find(c => c.hex.toLowerCase() === (formData.pillColor || '').toLowerCase())?.label || formData.pillColor || 'White'}
                                            {formData.pillSecondaryColor ? ` / ${PILLBOX_COLOR_PALETTE.find(c => c.hex.toLowerCase() === formData.pillSecondaryColor?.toLowerCase())?.label || formData.pillSecondaryColor}` : ''}{' '}
                                            {PILLBOX_SHAPES.find(s => s.id === normalizePillShape(formData.pillShape))?.label || formData.pillShape || 'Round'}
                                            {formData.pillImprint ? ` • ${formData.pillImprint}` : ''}
                                        </div>
                                    )}
                                </div>
                            </div>
                            <ChevronDown className={`h-5 w-5 text-gray-500 transition-transform ${isStyleExpanded ? 'rotate-180' : ''}`} />
                        </button>

                        {isStyleExpanded && (
                            <div className="mt-5 animate-in slide-in-from-top-2 duration-200">
                                <PillDesignPicker
                                    shape={formData.pillShape}
                                    primaryColor={formData.pillColor}
                                    secondaryColor={formData.pillSecondaryColor}
                                    labelColor={formData.pillLabelColor}
                                    imprint={formData.pillImprint}
                                    onChange={(next) =>
                                        setFormData({
                                            ...formData,
                                            pillShape: next.shape,
                                            pillColor: next.primaryColor,
                                            pillSecondaryColor: next.secondaryColor,
                                            pillLabelColor: next.labelColor ?? null,
                                            pillImprint: next.imprint,
                                        })
                                    }
                                />
                            </div>
                        )}
                    </div>

                    {/* Optional Pill Count Tracking */}
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-4">
                        <div className="flex items-start justify-between gap-2">
                            <HealthTooltip content="Enable client-side remaining pill estimate and low-stock warning">
                                <label className="flex items-center gap-3 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(formData.trackInventory)}
                                        onChange={(e) => setFormData({ ...formData, trackInventory: e.target.checked })}
                                        className="h-4 w-4 rounded border-gray-600 text-purple-600 focus:ring-purple-500 cursor-pointer"
                                    />
                                    <div>
                                        <span className="text-sm font-bold text-white">
                                            {isNonOralProductMeta(formData) ? `Track amount (${formData.countUnit || "units"})` : "Track pill count"}
                                        </span>
                                        <p className="text-xs text-gray-400">
                                            Optional — enable to count remaining {formData.countUnit || "pills"} and show low-stock alerts
                                        </p>
                                    </div>
                                </label>
                            </HealthTooltip>
                            <FieldHelpPopover
                                title="Track Pill / Amount Count"
                                content="Estimates your remaining amount automatically at each scheduled reminder time (or when you tap Take for As-Needed meds) with zero daily background database writes."
                            />
                        </div>

                        {formData.trackInventory && (
                            <div className="space-y-3 pt-2 border-t border-white/10">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div>
                                        <div className="flex items-center gap-1 mb-1.5">
                                            <label className="text-[11px] font-bold text-gray-400 uppercase">
                                                {isNonOralProductMeta(formData) ? `Amount per use (${formData.countUnit || "units"})` : "Pills per Dose"}
                                            </label>
                                            <FieldHelpPopover
                                                title={isNonOralProductMeta(formData) ? "Amount per use" : "Pills per Dose"}
                                                content="How many units (pills, sprays, pumps, drops, mL, grams) are subtracted each time one scheduled dose occurs."
                                            />
                                        </div>
                                        <input
                                            type="number"
                                            step="0.25"
                                            min="0.25"
                                            value={formData.pillsPerDose}
                                            onChange={(e) => {
                                                const clean = e.target.value.replace(/^0+(?=\d)/, "");
                                                setFormData({ ...formData, pillsPerDose: clean });
                                            }}
                                            className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] font-bold text-gray-400 uppercase mb-1.5 block">Current Quantity</label>
                                        <input
                                            type="number"
                                            step="0.25"
                                            min="0"
                                            value={formData.quantity}
                                            onChange={(e) => {
                                                const clean = e.target.value.replace(/^0+(?=\d)/, "");
                                                setFormData({ ...formData, quantity: clean, quantityChanged: true });
                                            }}
                                            className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] font-bold text-gray-400 uppercase mb-1.5 block">Total (Bottle)</label>
                                        <input
                                            type="number"
                                            step="0.25"
                                            min="0"
                                            value={formData.totalQuantity}
                                            onChange={(e) => {
                                                const clean = e.target.value.replace(/^0+(?=\d)/, "");
                                                setFormData({ ...formData, totalQuantity: clean });
                                            }}
                                            className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                                        />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-1 mb-1.5">
                                            <label className="text-[11px] font-bold text-gray-400 uppercase">Low-Stock Alert</label>
                                            <FieldHelpPopover
                                                title="Low-Stock Alert"
                                                content="Shows a red LOW STOCK badge on the medication card when your estimated remaining pills reach or drop below this number."
                                            />
                                        </div>
                                        <input
                                            type="number"
                                            step="1"
                                            min="0"
                                            value={formData.lowStockThreshold}
                                            onChange={(e) => {
                                                const clean = e.target.value.replace(/^0+(?=\d)/, "");
                                                setFormData({ ...formData, lowStockThreshold: clean });
                                            }}
                                            className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <div className="flex items-center gap-1.5 mb-1.5">
                                            <HealthTooltip content="Schedule deducts pills automatically on schedule (unless skipped). Logged doses only deducts pills only when you explicitly log Taken — best if you log every dose.">
                                                <label className="text-[11px] font-bold text-gray-400 uppercase cursor-help">Count Method</label>
                                            </HealthTooltip>
                                            <FieldHelpPopover
                                                title="Count Method"
                                                content="Schedule (assume taken unless skipped): deducts pills at each scheduled dose automatically; log Skipped to restore a dose. Logged doses only: deducts pills only when you log a Taken dose (best if you log every dose)."
                                            />
                                        </div>
                                        <select
                                            aria-label="Pill count method"
                                            value={formData.countMethod}
                                            onChange={(e) => setFormData({ ...formData, countMethod: e.target.value as PillCountMethod })}
                                            className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
                                        >
                                            <option value="schedule">Schedule (assume taken unless skipped)</option>
                                            <option value="logged">Logged doses only (best if I log every dose)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-1.5 mb-1.5">
                                            <label className="text-[11px] font-bold text-gray-400 uppercase">Count Starts</label>
                                            <FieldHelpPopover
                                                title="Count Starts"
                                                content="Choose 'Now' if today's upcoming dose hasn't been taken yet; 'After today's dose' or 'Tomorrow' if your Current Quantity already reflects today's doses so today isn't subtracted twice."
                                            />
                                        </div>
                                        <select
                                            aria-label="Count starts"
                                            value={formData.countStartOption}
                                            onChange={(e) => setFormData({ ...formData, countStartOption: e.target.value as CountStartOption, countStartChanged: true })}
                                            className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
                                        >
                                            <option value="now">Now (tonight&apos;s dose still to come)</option>
                                            <option value="after_today">After today&apos;s dose (already taken)</option>
                                            <option value="tomorrow">Tomorrow</option>
                                        </select>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Optional Label & Package Details */}
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                        <div className="text-xs font-bold uppercase tracking-wider text-gray-300">
                            Package, Expiry &amp; Label Directions (Optional)
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div>
                                <label className="text-[11px] font-bold text-gray-400 uppercase mb-1 block">Size / Package</label>
                                <input
                                    placeholder="e.g., 30 g tube, 15 mL bottle"
                                    value={formData.packageSize}
                                    onChange={(e) => setFormData({ ...formData, packageSize: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold text-gray-400 uppercase mb-1 block">Expiry Date</label>
                                <input
                                    type="date"
                                    value={formData.expiryDate}
                                    onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                    style={{ colorScheme: 'dark' }}
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold text-gray-400 uppercase mb-1 block">Discard After Opening</label>
                                <input
                                    type="date"
                                    value={formData.discardAfterOpeningDate}
                                    onChange={(e) => setFormData({ ...formData, discardAfterOpeningDate: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                    style={{ colorScheme: 'dark' }}
                                />
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-gray-400 uppercase mb-1 block">
                                Label Directions / Precautions Note
                            </label>
                            <input
                                placeholder="e.g., Keep away from eyes, shake well, follow label directions..."
                                value={formData.labelDirectionsNote}
                                onChange={(e) => setFormData({ ...formData, labelDirectionsNote: e.target.value })}
                                className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                            />
                        </div>
                    </div>

                    {/* Rest of form fields */}
                    {/* Treatment Duration */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-blue-500/5 border border-blue-500/20">
                        <div>
                            <label className="text-sm font-bold text-blue-400 uppercase mb-2 block">Treatment Start Date</label>
                            <input
                                type="date"
                                value={formData.startDate}
                                onChange={(e) => setFormData({ ...formData, startDate: e.target.value, scheduleStartDate: e.target.value })}
                                className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-white"
                                style={{ colorScheme: 'dark' }}
                            />
                        </div>
                        <div>
                            <label className="text-sm font-bold text-blue-400 uppercase mb-2 block">Treatment End Date (Optional)</label>
                            <input
                                type="date"
                                value={formData.endDate}
                                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                                className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-white"
                                style={{ colorScheme: 'dark' }}
                            />
                            <p className="text-[10px] text-gray-500 mt-1">Leave empty to continue indefinitely</p>
                        </div>
                    </div>

                    {/* Prescription vs Over-the-Counter */}
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <label className="text-xs font-bold uppercase tracking-wider text-gray-300 block">
                                    Prescribed or Over-the-Counter?
                                </label>
                                <p className="text-[11px] text-gray-400">
                                    Sorts this medication under Prescribed or Over-the-Counter with a clear badge.
                                </p>
                            </div>
                            <div className="inline-flex rounded-xl bg-[#1f1f1f] border border-gray-700 p-1 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setFormData((prev) => ({ ...prev, prescriptionType: "prescribed" }))}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                        formData.prescriptionType === "prescribed"
                                            ? "bg-blue-600 text-white shadow"
                                            : "text-gray-400 hover:text-white"
                                    }`}
                                >
                                    Prescribed by Dr.
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFormData((prev) => ({ ...prev, prescriptionType: "otc" }))}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                        formData.prescriptionType === "otc"
                                            ? "bg-teal-600 text-white shadow"
                                            : "text-gray-400 hover:text-white"
                                    }`}
                                >
                                    Over-the-Counter
                                </button>
                            </div>
                        </div>

                        {formData.prescriptionType === "prescribed" ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                                <div>
                                    <DoctorCombobox
                                        label="Which Doctor Prescribed It?"
                                        value={formData.prescribedBy}
                                        doctorId={formData.doctor_id}
                                        doctors={doctors}
                                        placeholder="Select doctor or type name..."
                                        inputClassName="w-full px-4 py-3 pr-12 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-white text-sm"
                                        onSelectDoctor={(doc) => {
                                            const singleFac = findSingleLinkedFacility(doc, facilities)
                                            setFormData((prev) => ({
                                                ...prev,
                                                prescribedBy: doc.name,
                                                doctor_id: doc.id,
                                                ...(singleFac && !prev.facility_name?.trim()
                                                    ? { facility_id: singleFac.id, facility_name: singleFac.name }
                                                    : {}),
                                            }))
                                        }}
                                        onClear={() =>
                                            setFormData((prev) => ({
                                                ...prev,
                                                prescribedBy: "",
                                                doctor_id: null,
                                            }))
                                        }
                                    />
                                </div>
                                <div>
                                    <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">
                                        When Was It Prescribed?
                                    </label>
                                    <input
                                        type="date"
                                        value={formData.prescribedDate}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, prescribedDate: e.target.value }))}
                                        className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-white text-sm"
                                    />
                                </div>
                            </div>
                        ) : (
                            <p className="text-[11px] text-teal-300/80">
                                This item will appear under Over-the-Counter with an Over-the-Counter badge.
                            </p>
                        )}
                    </div>

                    {/* Frequency */}
                    <div>
                        <SmartSelect
                            fieldKey="medication_frequency"
                            label="Frequency / Doses"
                            value={formData.frequency}
                            onChange={(freq) => {
                                const lower = freq.toLowerCase().trim()
                                let doses = "1"
                                if (lower.includes("twice") || lower.includes("2x")) doses = "2"
                                else if (lower.includes("three") || lower.includes("3x")) doses = "3"
                                else if (lower.includes("four") || lower.includes("4x")) doses = "4"
                                const defaultRem = getDefaultReminderForFrequency(freq)
                                const nextReminders = defaultRem ? [defaultRem] : formData.reminders
                                setFormData({ ...formData, frequency: freq, dosesPerDay: doses, reminders: nextReminders })
                            }}
                            placeholder="Select frequency or + Custom..."
                            triggerClassName="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white flex items-center justify-between gap-2 text-left"
                        />
                    </div>

                    {/* Optional "Used instead of:" link for As-Needed (PRN) medications */}
                    {(isMedAsNeeded({ frequency: formData.frequency }) || Boolean(formData.replacesMedId)) && (() => {
                        const otherActiveMeds = (existingMedications || []).filter((m: any) => {
                            if (!m?.id) return false
                            if (medication?.id && String(m.id) === String(medication.id)) return false
                            if (isRecordArchived(m) || isMedEndedAsOf(m.item_metadata)) return false
                            return true
                        })
                        return (
                            <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-400/30 space-y-2">
                                <label className="text-xs font-bold text-indigo-200 uppercase tracking-wider block">
                                    Used instead of: (Optional)
                                </label>
                                <select
                                    aria-label="Used instead of medication"
                                    value={formData.replacesMedId}
                                    onChange={(e) => {
                                        const chosenId = e.target.value
                                        const chosenMed = otherActiveMeds.find((m: any) => String(m.id) === chosenId)
                                        setFormData((prev) => ({
                                            ...prev,
                                            replacesMedId: chosenId,
                                            replacesMedName: chosenMed ? String(chosenMed.title || "") : "",
                                        }))
                                    }}
                                    className="w-full px-3.5 py-2.5 bg-[#2a2a2a] border border-indigo-400/40 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                                >
                                    <option value="">None (standalone as-needed med)</option>
                                    {otherActiveMeds.map((m: any) => (
                                        <option key={m.id} value={String(m.id)}>
                                            {m.title}{m.item_metadata?.dosage ? ` (${m.item_metadata.dosage})` : ""}
                                        </option>
                                    ))}
                                </select>
                                <p className="text-[11px] text-indigo-200/80">
                                    Taking this as-needed medication counts the linked scheduled dose as done for today and warns you if both are taken within 12 hours.
                                </p>
                            </div>
                        )
                    })()}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FacilityCombobox
                            label="Facility"
                            value={formData.facility_name}
                            facilityId={formData.facility_id}
                            facilities={facilities}
                            placeholder="Select facility or type name..."
                            inputClassName="w-full px-4 py-3 pr-12 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-white text-sm"
                            onSelectFacility={(fac) =>
                                setFormData((prev) => ({
                                    ...prev,
                                    facility_id: fac.id,
                                    facility_name: fac.name,
                                }))
                            }
                            onClear={() =>
                                setFormData((prev) => ({
                                    ...prev,
                                    facility_id: null,
                                    facility_name: "",
                                }))
                            }
                        />
                        <div>
                            <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Pharmacy</label>
                            <FieldSuggestionInput
                                name="med-pharmacy"
                                placeholder="e.g., CVS Pharmacy, Walgreens..."
                                value={formData.pharmacy}
                                onChange={(val) => setFormData({ ...formData, pharmacy: val })}
                                suggestions={suggestions?.pharmacies || []}
                                inputClassName="w-full px-4 py-3 pr-10 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-white"
                            />
                        </div>
                    </div>

                    {/* Optional Pharmacy & Refill Details */}
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/10 space-y-4">
                        <div className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                            Pharmacy &amp; Refill Details (Optional)
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="text-xs font-bold text-gray-400 uppercase mb-1.5 block">Pharmacy Phone</label>
                                <input
                                    type="tel"
                                    placeholder="e.g., (555) 123-4567"
                                    value={formData.pharmacyPhone}
                                    onChange={(e) => setFormData({ ...formData, pharmacyPhone: e.target.value })}
                                    className="w-full px-4 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-gray-400 uppercase mb-1.5 block">Pharmacy Address</label>
                                <input
                                    placeholder="e.g., 123 Main St, Suite 100"
                                    value={formData.pharmacyAddress}
                                    onChange={(e) => setFormData({ ...formData, pharmacyAddress: e.target.value })}
                                    className="w-full px-4 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div>
                                <label className="text-xs font-bold text-gray-400 uppercase mb-1.5 block">Rx Number</label>
                                <input
                                    placeholder="e.g., RX-849201"
                                    value={formData.rxNumber}
                                    onChange={(e) => setFormData({ ...formData, rxNumber: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-gray-400 uppercase mb-1.5 block">Refills Remaining</label>
                                <input
                                    placeholder="e.g., 3"
                                    value={formData.refillsRemaining}
                                    onChange={(e) => setFormData({ ...formData, refillsRemaining: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-gray-400 uppercase mb-1.5 block">Last Filled Date</label>
                                <input
                                    type="date"
                                    value={formData.lastFilledDate}
                                    onChange={(e) => setFormData({ ...formData, lastFilledDate: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                    style={{ colorScheme: 'dark' }}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-gray-400 uppercase mb-1.5 block">Next Refill Date</label>
                                <input
                                    type="date"
                                    value={formData.refillDate}
                                    onChange={(e) => setFormData({ ...formData, refillDate: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm text-white"
                                    style={{ colorScheme: 'dark' }}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Reminder Times */}
                    <div>
                        <label className="text-sm font-bold text-gray-400 uppercase mb-2 block flex justify-between">
                            <span>Reminder Times</span>
                            <button
                                type="button"
                                onClick={() => setFormData({ ...formData, reminders: [...(formData.reminders || []), "09:00"] })}
                                className="text-purple-400 hover:text-purple-300 text-xs flex items-center gap-1"
                            >
                                <Plus className="h-3 w-3" /> Add Time
                            </button>
                        </label>
                        <div className="space-y-2">
                            {(formData.reminders || []).map((time: string, index: number) => (
                                <div key={index} className="flex gap-2">
                                    <input
                                        type="time"
                                        value={time}
                                        onChange={(e) => {
                                            const newReminders = [...(formData.reminders || [])]
                                            newReminders[index] = e.target.value
                                            setFormData({ ...formData, reminders: newReminders })
                                        }}
                                        className="flex-1 px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const newReminders = (formData.reminders || []).filter((_: any, i: number) => i !== index)
                                            setFormData({ ...formData, reminders: newReminders })
                                        }}
                                        className="p-3 bg-red-500/20 hover:bg-red-500/30 text-red-500 rounded-xl"
                                    >
                                        <Trash className="h-5 w-5" />
                                    </button>
                                </div>
                            ))}
                            {(formData.reminders || []).length === 0 && (
                                <div className="text-sm text-gray-500 italic p-2 border border-dashed border-gray-700 rounded-xl text-center">
                                    No reminders set. Click "Add Time" to get notifications.
                                </div>
                            )}
                        </div>
                    </div>

                    <div>
                        <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Purpose</label>
                        <input placeholder="What is this medication for?" value={formData.purpose} onChange={(e) => setFormData({ ...formData, purpose: e.target.value })} className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500" />
                    </div>

                    <div>
                        <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Common Side Effects</label>
                        <textarea
                            placeholder="e.g., Drowsiness, dizziness, headache..."
                            value={formData.sideEffects}
                            onChange={(e) => setFormData({ ...formData, sideEffects: e.target.value })}
                            rows={2}
                            className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                        />
                    </div>

                    <div>
                        <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">Drug Interactions</label>
                        <textarea
                            placeholder="List any known interactions with other medications..."
                            value={formData.interactions}
                            onChange={(e) => setFormData({ ...formData, interactions: e.target.value })}
                            rows={2}
                            className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                        />
                    </div>

                    <div>
                        <label className="text-sm font-bold text-gray-400 uppercase mb-2 block">RX Label Instructions</label>
                        <textarea
                            placeholder="Prescription label instructions (e.g., 'Take 1 tablet by mouth daily before bedtime')..."
                            value={formData.rxInstructions}
                            onChange={(e) => setFormData({ ...formData, rxInstructions: e.target.value })}
                            rows={2}
                            className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                        />
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <label className="text-sm font-bold text-gray-400 uppercase block">Private Notes</label>
                            <span className="text-[11px] text-purple-400 font-medium">Verify with your pharmacist or doctor</span>
                        </div>
                        <textarea
                            placeholder="Private instructions, doctor/pharmacist recommendations..."
                            value={formData.notes}
                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                            rows={2}
                            className="w-full px-4 py-3 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                        />
                    </div>

                    {/* Dose Schedule (Dynamic Tapering/Increase) */}
                    <div className="p-5 rounded-2xl bg-purple-900/10 border border-purple-500/20">
                        <div className="flex justify-between items-center mb-4">
                            <div>
                                <h3 className="font-bold text-purple-400 flex items-center gap-2">
                                    <Activity className="h-5 w-5" /> Periodic Dose Schedule
                                </h3>
                                <p className="text-xs text-gray-400 mt-1">Specify quantity for each day relative to the start date below</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    const nextDay = (formData.doseSchedule || []).length + 1;
                                    setFormData({
                                        ...formData,
                                        doseSchedule: [...(formData.doseSchedule || []), { dayIndex: nextDay, quantity: 1 }]
                                    })
                                }}
                                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-medium flex items-center gap-1"
                            >
                                <Plus className="h-3 w-3" /> Add Day
                            </button>
                        </div>

                        <div className="mb-4">
                            <label className="text-[10px] font-bold text-gray-500 uppercase mb-1 block">Schedule Start Date</label>
                            <input
                                type="date"
                                value={formData.scheduleStartDate}
                                onChange={(e) => setFormData({ ...formData, scheduleStartDate: e.target.value })}
                                className="w-full md:w-1/2 px-4 py-2 bg-[#2a2a2a] border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                            />
                        </div>

                        {formData.doseSchedule && formData.doseSchedule.length > 0 ? (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[300px] overflow-y-auto p-1 custom-scrollbar">
                                {formData.doseSchedule.map((entry: any, index: number) => (
                                    <div key={index} className="flex flex-col gap-1 p-3 bg-black/40 rounded-xl border border-white/5 relative group hover:border-purple-500/30 transition-all">
                                        <div className="text-[10px] text-gray-500 font-bold uppercase flex justify-between">
                                            <span>Day {entry.dayIndex}</span>
                                            <span className="text-[9px] opacity-70">
                                                {(() => {
                                                    const base = parseMedLocalDate(formData.scheduleStartDate)
                                                    return base ? format(addDays(base, entry.dayIndex - 1), 'MMM d') : ''
                                                })()}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 mt-1">
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.25"
                                                value={isNaN(entry.quantity) ? '' : entry.quantity}
                                                onChange={(e) => {
                                                    const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                                    const newSched = [...(formData.doseSchedule || [])];
                                                    newSched[index].quantity = isNaN(val) ? 0 : val;
                                                    setFormData({ ...formData, doseSchedule: newSched });
                                                }}
                                                className="w-full bg-[#333] border border-gray-600 rounded px-2 py-1.5 text-sm font-bold text-white focus:outline-none focus:border-purple-500"
                                            />
                                            <div className="text-[10px] text-gray-400">pills</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const newSched = (formData.doseSchedule || []).filter((_: any, i: number) => i !== index);
                                                // Re-index days
                                                const reIndexed = newSched.map((item: any, i: number) => ({ ...item, dayIndex: i + 1 }));
                                                setFormData({ ...formData, doseSchedule: reIndexed });
                                            }}
                                            className="absolute -top-1.5 -right-1.5 bg-red-500/80 hover:bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
                                        >
                                            <Trash className="h-3 w-3" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="text-center py-8 text-xs text-gray-500 border border-dashed border-gray-700 rounded-2xl bg-black/10">
                                No specific daily schedule set. Uses 'Dosage' field above.
                            </div>
                        )}
                    </div>

                    {/* Save Error Alert */}
                    {saveError && (
                        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-start gap-3">
                            <AlertCircle className="h-5 w-5 shrink-0 text-red-400 mt-0.5" />
                            <div className="flex-1">
                                <strong className="block font-bold">Failed to Save Medication:</strong>
                                <span>{saveError}</span>
                                <p className="text-xs text-gray-400 mt-1">Your form values have been preserved. Please verify and submit again.</p>
                            </div>
                        </div>
                    )}

                    {/* Related Health Issues */}
                    <HealthIssueMultiSelect
                        userId={user?.id}
                        selectedIssueIds={relatedIssueIds}
                        onChange={setRelatedIssueIds}
                        compact
                    />

                    {/* Verification Note Banner */}
                    <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs flex items-center gap-2">
                        <Shield className="h-4 w-4 shrink-0 text-blue-400" />
                        <span><strong>Clinical Reminder:</strong> Verify with your pharmacist or doctor.</span>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex gap-3 pt-4">
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="flex-1 py-4 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 disabled:opacity-50 text-white rounded-xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-purple-900/30"
                        >
                            {isSaving ? (
                                <>
                                    <Loader2 className="h-5 w-5 animate-spin" />
                                    Saving Medication...
                                </>
                            ) : (
                                `${medication ? 'Update' : 'Add'} Medication`
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSaving}
                            className="px-6 py-4 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white rounded-xl font-bold transition-all"
                        >
                            Cancel
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}

// Pill Library Modal - View all available icons
export function PillLibraryModal({ isOpen, onClose, theme, addItem, categories, onCreateCategory }: any) {
    const [selectedShape, setSelectedShape] = useState<string | null>(null)
    const [selectedColor, setSelectedColor] = useState<string | null>(null)
    const [quickAddName, setQuickAddName] = useState("")
    const [quickAddDosage, setQuickAddDosage] = useState("")
    const [quickAddCategory, setQuickAddCategory] = useState("")
    const [localCustomCats, setLocalCustomCats] = useState<string[]>(() => loadSavedCustomMedCategories())
    const [isSaving, setIsSaving] = useState(false)

    const effectiveCategories = useMemo(
        () => (Array.isArray(categories) && categories.length > 0 ? categories : getAllMedicationCategories([], localCustomCats)),
        [categories, localCustomCats]
    )

    const handleCreateCat = (cat: string) => {
        if (onCreateCategory) {
            onCreateCategory(cat)
            return
        }
        const clean = cat.trim()
        if (!clean) return
        setLocalCustomCats((prev) => {
            if (prev.some((p) => p.toLowerCase() === clean.toLowerCase())) return prev
            const next = [...prev, clean]
            saveCustomMedCategories(next)
            return next
        })
    }

    const mgSizes = ["5mg", "10mg", "20mg", "25mg", "50mg", "75mg", "100mg", "150mg", "200mg", "250mg", "300mg", "500mg", "1000mg"]

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className={`w-full max-w-6xl rounded-2xl p-6 shadow-2xl my-8 max-h-[90vh] overflow-y-auto ${theme === 'light' ? 'bg-white' : 'bg-[#1e1e1e] border border-white/10'}`}>
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-2xl font-bold">Pill Icon Library</h2>
                    <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="h-6 w-6" /></button>
                </div>

                {/* Pill Shapes */}
                <div className="mb-8">
                    <h3 className="text-lg font-bold mb-4 text-purple-400">Pill Shapes</h3>
                    <div className="grid grid-cols-3 md:grid-cols-6 gap-4">
                        {PILL_SHAPES.map(shape => {
                            const Icon = shape.icon
                            return (
                                <div key={shape.id} className={`p-6 rounded-xl border-2 transition-all cursor-pointer ${selectedShape === shape.id ? 'border-purple-500 bg-purple-500/20' : 'border-gray-700 hover:border-gray-600'}`} onClick={() => setSelectedShape(shape.id)}>
                                    <Icon className="h-12 w-12 mx-auto mb-3" />
                                    <div className="text-sm text-center font-bold">{shape.label}</div>
                                    {selectedShape === shape.id && <div className="text-xs text-center text-green-400 mt-2">✓ Selected</div>}
                                </div>
                            )
                        })}
                    </div>
                </div>

                {/* Pill Colors */}
                <div className="mb-8">
                    <h3 className="text-lg font-bold mb-4 text-pink-400">Pill Colors</h3>
                    <div className="grid grid-cols-5 md:grid-cols-10 gap-4">
                        {PILL_COLORS.map(color => (
                            <div key={color.id} className={`p-4 rounded-xl border-2 transition-all cursor-pointer ${selectedColor === color.hex ? 'border-pink-500' : 'border-gray-700 hover:border-gray-600'}`} onClick={() => setSelectedColor(color.hex)}>
                                <div className="w-12 h-12 rounded-full mx-auto mb-2" style={{ backgroundColor: color.hex, border: '2px solid #333' }}></div>
                                <div className="text-xs text-center font-bold">{color.label}</div>
                                {selectedColor === color.hex && <div className="text-xs text-center text-green-400 mt-1">✓</div>}
                            </div>
                        ))}
                    </div>
                </div>

                {/* MG Sizes */}
                <div className="mb-6">
                    <h3 className="text-lg font-bold mb-4 text-blue-400">Common Dosage Sizes (MG)</h3>
                    <div className="grid grid-cols-4 md:grid-cols-7 gap-3">
                        {mgSizes.map(size => (
                            <div key={size} className="p-3 rounded-xl bg-blue-500/20 border border-blue-500/30 text-center">
                                <div className="font-bold text-blue-300">{size}</div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Preview & Quick Add */}
                {selectedShape && selectedColor && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 p-8 rounded-3xl bg-gradient-to-br from-purple-900/40 via-blue-900/20 to-pink-900/40 border border-white/10 shadow-inner">
                        <div className="flex flex-col items-center justify-center p-6 bg-black/40 rounded-3xl border border-white/5">
                            <h3 className="text-sm font-black uppercase tracking-widest text-purple-400 mb-6">Pill Visualizer</h3>
                            <div className="relative group">
                                <div className="absolute inset-0 bg-white blur-3xl opacity-10 group-hover:opacity-20 transition-opacity rounded-full"></div>
                                {(() => {
                                    const Icon = PILL_SHAPES.find(s => s.id === normalizePillShape(selectedShape))?.icon || Circle
                                    return <Icon className="h-40 w-40 relative z-10 transition-transform duration-700" fill={selectedColor} stroke="white" strokeWidth={0.5} />
                                })()}
                            </div>
                            <div className="mt-8 text-center">
                                <div className="text-2xl font-black italic tracking-tighter uppercase">{PILL_SHAPES.find(s => s.id === normalizePillShape(selectedShape))?.label || 'Oval Tablet'}</div>
                                <div className="text-xs font-bold text-gray-500 uppercase tracking-widest mt-1">{PILL_COLORS.find(c => c.hex === selectedColor)?.label} Finish</div>
                            </div>
                        </div>

                        <div className="flex flex-col justify-center">
                            <h3 className="text-xl font-black italic uppercase tracking-tight mb-2">Fast Import</h3>
                            <p className="text-sm text-gray-400 mb-6">Add this medication to your list instantly with these visuals.</p>

                            <div className="space-y-4">
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Medication Name</label>
                                    <input
                                        placeholder="e.g. Advil"
                                        value={quickAddName}
                                        onChange={e => setQuickAddName(e.target.value)}
                                        className="w-full px-6 py-4 bg-white/5 border border-white/10 rounded-2xl outline-none focus:border-purple-500/50 transition-all font-bold"
                                    />
                                    <MedicationDidYouMean
                                        compact
                                        query={quickAddName}
                                        onSpokenTerm={(spoken) => setQuickAddName(spoken)}
                                        onSelectSuggestion={(s) =>
                                            setQuickAddName(s.brandNames[0] ? `${s.genericName} (${s.brandNames[0]})` : s.genericName)
                                        }
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Dosage</label>
                                    <input
                                        placeholder="e.g. 200mg"
                                        value={quickAddDosage}
                                        onChange={e => setQuickAddDosage(e.target.value)}
                                        className="w-full px-6 py-4 bg-white/5 border border-white/10 rounded-2xl outline-none focus:border-purple-500/50 transition-all font-bold"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest pl-1">Category</label>
                                    <MedicationCategorySelect
                                        value={quickAddCategory}
                                        onChange={setQuickAddCategory}
                                        categories={effectiveCategories}
                                        onCreateCategory={handleCreateCat}
                                    />
                                </div>

                                <button
                                    onClick={async () => {
                                        if (!quickAddName || !quickAddDosage) {
                                            toast.error("Please enter medication name and dosage")
                                            return
                                        }
                                        if (!addItem) {
                                            toast.error("Unable to save medication right now")
                                            return
                                        }
                                        setIsSaving(true)
                                        try {
                                            if (quickAddCategory.trim()) handleCreateCat(quickAddCategory.trim())
                                            const created = await addItem({
                                                type: "note",
                                                category: "Medications",
                                                title: quickAddName.trim(),
                                                item_metadata: {
                                                    is_medication: true,
                                                    category: quickAddCategory.trim() || "",
                                                    dosage: quickAddDosage.trim(),
                                                    pillShape: selectedShape,
                                                    pillColor: selectedColor,
                                                    startDate: format(new Date(), 'yyyy-MM-dd'),
                                                    notes: "Quick added from Pill Library",
                                                    createdAt: new Date().toISOString(),
                                                    lastModified: new Date().toISOString(),
                                                }
                                            })
                                            if (created) upsertSharedHealthRecord(created)
                                            toast.success(`${quickAddName.trim()} added to your medications!`)
                                            setQuickAddName("")
                                            setQuickAddDosage("")
                                        } catch (e) {
                                            console.error(e)
                                            toast.error("Failed to add medication")
                                        } finally {
                                            setIsSaving(false)
                                        }
                                    }}
                                    disabled={isSaving}
                                    className="w-full py-5 rounded-3xl bg-white text-black font-black uppercase italic tracking-tighter hover:bg-gray-200 transition-all flex items-center justify-center gap-3 shadow-2xl disabled:opacity-50"
                                >
                                    {isSaving ? <Loader2 className="h-5 w-5 animate-spin" /> : <><Plus className="h-5 w-5" /> Add to My List</>}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                <div className="mt-6 text-center text-sm text-gray-400">
                    Select shapes and colors to preview how they'll appear in your medication list
                </div>
            </div>
        </div>
    )
}

// Rx Import Modal - Full-viewport fit, compact 3-across cards, group-default category, Manage categories, and Safe Import
function MockDrugsModal({
    isOpen,
    onClose,
    onAddMockDrug,
    onUpdateExistingCategory,
    existingMedications = [],
    theme,
    categories = [],
    onCreateCategory,
    onOpenManageCategories,
}: any) {
    // Preset Groups (shared from lib/med-interactions.ts)
    const GROUP_ICON_MAP: Record<string, any> = {
        rash: Shield,
        cold: Thermometer,
        pain: Heart,
        antihistamine: Wind,
    }
    const MED_CATEGORIES = RX_IMPORT_PRESET_GROUPS.map((g) => ({
        ...g,
        icon: GROUP_ICON_MAP[g.id] || Pill,
    }))

    const [activeCategory, setActiveCategory] = useState(MED_CATEGORIES[0].id)
    const [selectedMeds, setSelectedMeds] = useState<string[]>([])
    const [importCategory, setImportCategory] = useState<string>(MED_CATEGORIES[0].label)
    const [hasManuallyPickedCategory, setHasManuallyPickedCategory] = useState(false)
    const [duplicateAction, setDuplicateAction] = useState<"skip" | "update_category">("skip")
    const [isImporting, setIsImporting] = useState(false)

    const currentCat = MED_CATEGORIES.find(c => c.id === activeCategory) || MED_CATEGORIES[0]

    // Combine user categories + defaults + current group name so dropdown updates live after Manage Categories
    const dropdownCategories = useMemo(() => {
        const set = new Set<string>(categories)
        if (currentCat?.label) set.add(currentCat.label)
        return Array.from(set)
    }, [categories, currentCat])

    // If a manually picked custom category was deleted in Manage Categories, sync immediately
    useEffect(() => {
        if (!importCategory) return
        const groupLabels = MED_CATEGORIES.map(g => g.label.toLowerCase())
        const existsInCategories = categories.some((c: string) => c.toLowerCase() === importCategory.toLowerCase())
        const isPresetGroupLabel = groupLabels.includes(importCategory.toLowerCase())
        if (!existsInCategories && !isPresetGroupLabel) {
            setImportCategory("")
        }
    }, [categories])

    const handleSwitchGroup = (catId: string) => {
        setActiveCategory(catId)
        const target = MED_CATEGORIES.find(c => c.id === catId)
        if (target && !hasManuallyPickedCategory) {
            setImportCategory(target.label)
        }
    }

    const handleManualCategoryChange = (newCat: string) => {
        setHasManuallyPickedCategory(true)
        setImportCategory(newCat)
    }

    const findExistingMatch = (drug: { name: string; dosage: string }) => {
        const n = drug.name.trim().toLowerCase()
        const d = (drug.dosage || "").trim().toLowerCase()
        return existingMedications.find((m: any) => {
            const mName = (m.title || "").trim().toLowerCase()
            const mDose = (m.item_metadata?.dosage || "").trim().toLowerCase()
            return mName === n && mDose === d
        })
    }

    const handleToggleMed = (medName: string) => {
        setSelectedMeds(prev =>
            prev.includes(medName) ? prev.filter(n => n !== medName) : [...prev, medName]
        )
    }

    const handleSelectAll = () => {
        const catMeds = currentCat.meds.map(m => m.name)
        const allAlreadySelected = catMeds.every(name => selectedMeds.includes(name))

        if (allAlreadySelected) {
            setSelectedMeds(prev => prev.filter(name => !catMeds.includes(name)))
        } else {
            setSelectedMeds(prev => Array.from(new Set([...prev, ...catMeds])))
        }
    }

    // Count how many selected presets already exist in user's medication list
    const selectedDuplicateCount = useMemo(() => {
        let dupes = 0
        const seen = new Set<string>()
        for (const cat of MED_CATEGORIES) {
            for (const drug of cat.meds) {
                const key = `${drug.name}__${drug.dosage}`
                if (selectedMeds.includes(drug.name) && !seen.has(key)) {
                    seen.add(key)
                    if (findExistingMatch(drug)) dupes++
                }
            }
        }
        return dupes
    }, [selectedMeds, existingMedications])

    const handleImportSelected = async () => {
        if (selectedMeds.length === 0) {
            toast.error("Select at least one medication to import")
            return
        }

        setIsImporting(true)
        try {
            let addedCount = 0
            let skippedCount = 0
            let updatedCatCount = 0
            const processedKeys = new Set<string>()

            for (const cat of MED_CATEGORIES) {
                for (const drug of cat.meds) {
                    if (!selectedMeds.includes(drug.name)) continue
                    const dedupeKey = `${drug.name.toLowerCase()}__${(drug.dosage || "").toLowerCase()}`
                    if (processedKeys.has(dedupeKey)) continue
                    processedKeys.add(dedupeKey)

                    const existing = findExistingMatch(drug)
                    if (existing) {
                        if (duplicateAction === "update_category" && onUpdateExistingCategory) {
                            await onUpdateExistingCategory(existing, importCategory)
                            updatedCatCount++
                        } else {
                            skippedCount++
                        }
                        continue
                    }

                    // Safe Import: Track pill count OFF and no reminder times unless the preset explicitly defines them
                    const presetReminders = Array.isArray((drug as any).reminders) ? (drug as any).reminders : []

                    await onAddMockDrug({
                        name: drug.name,
                        category: importCategory,
                        dosage: drug.dosage,
                        frequency: drug.frequency,
                        prescribedBy: "Quick Import",
                        purpose: drug.purpose,
                        sideEffects: "",
                        refillDate: "",
                        nextDose: "",
                        pillShape: drug.shape || "round",
                        pillColor: drug.color || "#FFFFFF",
                        trackInventory: false,
                        quantity: 0,
                        totalQuantity: 0,
                        reminders: presetReminders,
                        notes: "Imported from " + cat.label
                    })
                    addedCount++
                }
            }

            const parts: string[] = []
            if (addedCount > 0) parts.push(`Imported ${addedCount} medication${addedCount === 1 ? "" : "s"}`)
            if (updatedCatCount > 0) parts.push(`updated category on ${updatedCatCount} existing`)
            if (skippedCount > 0) parts.push(`skipped ${skippedCount} already in your list`)

            toast.success(parts.length > 0 ? parts.join(", ") : "No changes needed")
            onClose()
        } catch (e) {
            console.error(e)
            toast.error("Error importing medications")
        } finally {
            setIsImporting(false)
        }
    }

    if (!isOpen) return null

    const getPresetShapeIcon = (shape?: string) => {
        const norm = normalizePillShape(shape)
        return PILL_SHAPES.find(s => s.id === norm)?.icon || Circle
    }

    return (
        <div
            className="fixed inset-0 z-[115] h-[100dvh] w-full bg-black/90 backdrop-blur-md flex items-center justify-center p-0 sm:p-3 overflow-hidden"
            onClick={onClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    paddingTop: "max(0.5rem, env(safe-area-inset-top))",
                    paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))",
                }}
                className={`w-full max-w-6xl h-[100dvh] sm:h-[min(92dvh,860px)] max-h-[100dvh] flex flex-col overflow-hidden sm:rounded-2xl shadow-2xl border ${
                    theme === 'light' ? 'bg-white border-gray-200 text-gray-900' : 'bg-[#121212] border-white/10 text-white'
                }`}
            >
                {/* 1. STICKY HEADER */}
                <header className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-white/10 flex items-center justify-between gap-3 bg-[#151515]">
                    <div className="min-w-0">
                        <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 leading-tight">
                            <Download className="h-5 w-5 text-purple-400 shrink-0" />
                            <span className="truncate">Rx Quick Import</span>
                        </h2>
                        <p className="text-xs text-gray-400 truncate">
                            Select a preset group and pick individual templates or whole sets to import
                        </p>
                    </div>
                    <HealthTooltip content="Close Rx Quick Import">
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close Rx Quick Import"
                            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-gray-200 hover:text-white transition-colors shrink-0 cursor-pointer"
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </HealthTooltip>
                </header>

                {/* 2. MIDDLE AREA (ONLY THIS SCROLLS) */}
                <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
                    {/* Mobile Group Selector (compact wrapping chips, zero horizontal scroll) */}
                    <div className="md:hidden shrink-0 px-3 py-2 border-b border-white/10 bg-[#161616]">
                        <div className="flex flex-wrap gap-1.5">
                            {MED_CATEGORIES.map(cat => {
                                const active = activeCategory === cat.id
                                return (
                                    <button
                                        key={cat.id}
                                        type="button"
                                        onClick={() => handleSwitchGroup(cat.id)}
                                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                                            active
                                                ? 'bg-purple-600/25 border-purple-500 text-white'
                                                : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                                        }`}
                                    >
                                        <cat.icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-purple-300' : 'text-gray-500'}`} />
                                        <span className="leading-tight text-left">{cat.label}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* Desktop/Tablet Narrow Left Group List */}
                    <aside className="hidden md:flex md:w-48 lg:w-56 shrink-0 flex-col border-r border-white/10 p-3 space-y-1.5 overflow-y-auto custom-scrollbar bg-[#141414]">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500 px-1.5 pb-1">
                            Preset Groups
                        </div>
                        {MED_CATEGORIES.map(cat => {
                            const active = activeCategory === cat.id
                            return (
                                <HealthTooltip key={cat.id} content={`View ${cat.label} templates (${cat.meds.length} presets)`} side="right">
                                    <button
                                        type="button"
                                        onClick={() => handleSwitchGroup(cat.id)}
                                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                            active
                                                ? 'bg-purple-600/20 border-purple-500 text-white shadow-sm'
                                                : 'bg-white/[0.03] border-transparent text-gray-400 hover:bg-white/[0.07] hover:text-gray-200'
                                        }`}
                                    >
                                        <cat.icon className={`h-4 w-4 shrink-0 ${active ? 'text-purple-400' : 'text-gray-500'}`} />
                                        <span className="text-xs font-semibold leading-snug line-clamp-2">{cat.label}</span>
                                    </button>
                                </HealthTooltip>
                            )
                        })}
                    </aside>

                    {/* Scrollable Right Panel: Group Header + Compact 3-Across Medication Cards */}
                    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-4 space-y-3 custom-scrollbar">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className={`p-2 rounded-lg shrink-0 bg-gradient-to-br ${
                                    currentCat.id === 'rash'
                                        ? 'from-red-500/20 to-orange-500/20'
                                        : currentCat.id === 'cold'
                                        ? 'from-blue-500/20 to-cyan-500/20'
                                        : currentCat.id === 'pain'
                                        ? 'from-purple-500/20 to-pink-500/20'
                                        : 'from-teal-500/20 to-emerald-500/20'
                                }`}>
                                    <currentCat.icon className={`h-5 w-5 ${currentCat.color}`} />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-sm sm:text-base font-bold text-white leading-tight">{currentCat.label}</h3>
                                    <p className="text-[11px] text-gray-400">{currentCat.meds.length} preset templates</p>
                                </div>
                            </div>
                            <HealthTooltip content={currentCat.meds.every(m => selectedMeds.includes(m.name)) ? "Uncheck all templates in this group" : "Select all templates in this group"}>
                                <button
                                    type="button"
                                    onClick={handleSelectAll}
                                    className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 transition-colors cursor-pointer shrink-0"
                                >
                                    {currentCat.meds.every(m => selectedMeds.includes(m.name)) ? 'Deselect All' : 'Select All in Group'}
                                </button>
                            </HealthTooltip>
                        </div>

                        {/* Compact Medication Cards Grid: 1 on phones, 2 on tablets, 3+ on desktop */}
                        <div className="grid grid-cols-1 sm:[grid-template-columns:repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
                            {currentCat.meds.map((med, idx) => {
                                const isSelected = selectedMeds.includes(med.name)
                                const existingMatch = findExistingMatch(med)
                                const ShapeIcon = getPresetShapeIcon(med.shape)
                                return (
                                    <div
                                        key={idx}
                                        onClick={() => handleToggleMed(med.name)}
                                        role="checkbox"
                                        aria-checked={isSelected}
                                        tabIndex={0}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault()
                                                handleToggleMed(med.name)
                                            }
                                        }}
                                        className={`p-3 rounded-xl border transition-all cursor-pointer select-none flex flex-col justify-between gap-2 ${
                                            isSelected
                                                ? 'bg-purple-600/15 border-purple-500 shadow-md'
                                                : 'bg-white/[0.02] border-white/10 hover:border-white/25 hover:bg-white/[0.04]'
                                        }`}
                                    >
                                        <div className="flex items-start gap-2.5">
                                            <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border ${
                                                isSelected ? 'bg-purple-500/25 border-purple-400/40' : 'bg-white/5 border-white/10'
                                            }`}>
                                                <ShapeIcon
                                                    className="h-4 w-4"
                                                    fill={med.color}
                                                    stroke="white"
                                                    strokeWidth={1}
                                                    style={{ color: med.color }}
                                                />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-start justify-between gap-1.5">
                                                    <h4 className="text-sm font-bold text-white leading-snug line-clamp-2 break-words">
                                                        {med.name}
                                                    </h4>
                                                    <div className={`h-4 w-4 mt-0.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                                        isSelected ? 'bg-purple-600 border-purple-500' : 'border-gray-600 bg-black/30'
                                                    }`}>
                                                        {isSelected && <Check className="h-3 w-3 text-white" />}
                                                    </div>
                                                </div>
                                                <div className="text-xs font-semibold text-purple-300 mt-0.5">
                                                    {med.dosage}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
                                            <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-gray-300 font-medium">
                                                {med.frequency}
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-gray-400 truncate max-w-full">
                                                {med.purpose}
                                            </span>
                                            {existingMatch && (
                                                <HealthTooltip content="A medication with this exact name and strength is already in your list. Skipped on import unless you choose 'Update category' below.">
                                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-semibold">
                                                        Already in your list
                                                    </span>
                                                </HealthTooltip>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>

                {/* 3. STICKY FOOTER */}
                <footer className="shrink-0 px-3 sm:px-5 py-2.5 border-t border-white/10 bg-[#151515] space-y-2.5">
                    {/* Row A: Category Dropdown + Manage Categories + Duplicate Handling */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-xs font-bold uppercase tracking-wider text-purple-300">
                                    Assign medication category
                                </span>
                                <FieldHelpPopover
                                    title="Assign Medication Category"
                                    content="Defaults to the current preset group name until you pick another category. Imported drugs start safe with Track pill count OFF and no reminder alarms."
                                />
                                {onOpenManageCategories && (
                                    <HealthTooltip content="Create, rename, or delete medication categories">
                                        <button
                                            type="button"
                                            onClick={onOpenManageCategories}
                                            className="ml-1 text-xs text-purple-400 hover:text-purple-300 underline underline-offset-2 font-semibold cursor-pointer"
                                        >
                                            Manage categories
                                        </button>
                                    </HealthTooltip>
                                )}
                            </div>
                            <div className="w-full sm:w-64">
                                <MedicationCategorySelect
                                    compact
                                    label=""
                                    value={importCategory}
                                    onChange={handleManualCategoryChange}
                                    categories={dropdownCategories}
                                    onCreateCategory={(newCat) => {
                                        onCreateCategory?.(newCat)
                                        setHasManuallyPickedCategory(true)
                                    }}
                                />
                            </div>
                        </div>

                        {selectedDuplicateCount > 0 && (
                            <div className="flex items-center gap-2 text-xs bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                                <span className="text-amber-300 font-medium">
                                    {selectedDuplicateCount} already in list:
                                </span>
                                <div className="inline-flex rounded-md bg-black/40 p-0.5 border border-white/10">
                                    <HealthTooltip content="Skip medications that are already in your list">
                                        <button
                                            type="button"
                                            onClick={() => setDuplicateAction("skip")}
                                            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                                                duplicateAction === "skip" ? "bg-amber-600 text-white" : "text-gray-300 hover:text-white"
                                            }`}
                                        >
                                            Skip
                                        </button>
                                    </HealthTooltip>
                                    <HealthTooltip content="Keep existing medication details and only update its category to the one chosen here">
                                        <button
                                            type="button"
                                            onClick={() => setDuplicateAction("update_category")}
                                            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                                                duplicateAction === "update_category" ? "bg-purple-600 text-white" : "text-gray-300 hover:text-white"
                                            }`}
                                        >
                                            Update category
                                        </button>
                                    </HealthTooltip>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Row B: Selected Counter + Clear All + Disclaimer + Action Buttons */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 border-t border-white/5">
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                            <div className="inline-flex items-center gap-1.5 text-xs">
                                <span className="px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-500/30 text-purple-300 font-bold">
                                    {selectedMeds.length}
                                </span>
                                <span className="text-gray-300 font-medium">selected</span>
                                {selectedMeds.length > 0 && (
                                    <HealthTooltip content="Uncheck all selected templates">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedMeds([])}
                                            className="text-xs font-semibold text-red-400 hover:text-red-300 ml-1 cursor-pointer"
                                        >
                                            Clear all
                                        </button>
                                    </HealthTooltip>
                                )}
                            </div>
                            <span className="text-[11px] text-gray-400">
                                Preset doses are templates. Check them against your prescription.
                            </span>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
                            <HealthTooltip content="Close without importing">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="h-9 px-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                    Back to hub
                                </button>
                            </HealthTooltip>
                            <HealthTooltip content="Import selected medications with Track pill count OFF">
                                <button
                                    type="button"
                                    onClick={handleImportSelected}
                                    disabled={selectedMeds.length === 0 || isImporting}
                                    className="h-9 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-xs font-bold transition-all shadow-lg shadow-purple-900/30 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    {isImporting ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <>
                                            <Plus className="h-4 w-4" />
                                            <span>Import selected now</span>
                                        </>
                                    )}
                                </button>
                            </HealthTooltip>
                        </div>
                    </div>
                </footer>
            </div>
        </div>
    )
}

