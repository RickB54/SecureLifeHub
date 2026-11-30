"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { useAuth } from "@/components/auth-provider"
import { useHealthIssuesCache } from "@/components/health-ui/health-issue-picker"
import {
  ISSUE_STATUS_STYLES,
  fetchAllConditionWatch,
  fetchFamilyHistoryEntries,
  formatIsoDateFriendly,
  formatIssueSince,
  getCachedAllConditionWatch,
  getCachedFamilyHistory,
  type HealthConditionWatch,
  type HealthIssueEntry,
} from "@/lib/health-issues-api"
import { HEALTH_LABELS } from "@/lib/health-labels"
import { formatAppointmentDateFriendly, getAppointmentStatus, isAppointmentDateInPast } from "@/lib/health-appointments"
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  AlertTriangle,
  Heart,
  Shield,
  Phone,
  Pill,
  Stethoscope,
  Building2,
  Calendar,
  Activity,
  FlaskConical,
  Mail,
  Share2,
  HelpCircle,
  Droplet,
  FileText,
  Syringe,
  Cpu,
  Users,
  ClipboardList,
  Utensils,
  Accessibility,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Edit2,
  Plus,
  Trash2,
  Settings,
  Eye,
  EyeOff,
  GripVertical,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  RotateCcw,
  X,
  Check,
  CheckSquare,
  Square,
} from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { formatFriendlyEventRange } from "@/lib/calendar-format"
import { VITAL_TONE_STYLES } from "@/lib/vitalsReference"
import type { LabOverviewSummary } from "@/lib/lab-results-types"
import {
  ALLERGY_SEVERITY_DEFAULTS,
  BUILTIN_SECTION_MAP,
  BUILTIN_SNAPSHOT_SECTIONS,
  EMERGENCY_RELATION_DEFAULTS,
  READY_MADE_SECTION_PRESETS,
  SNAPSHOT_COLOR_MAP,
  SNAPSHOT_COLOR_PALETTE,
  createDefaultSnapshotLayout,
  getAllergyItems,
  getConditionItems,
  getEmergencyItems,
  getInsuranceItems,
  normalizeSnapshotLayout,
  serializeAllergyItems,
  serializeConditionItems,
  uid,
  type SnapshotAllergyItem,
  type SnapshotColorKey,
  type SnapshotConditionItem,
  type SnapshotCustomFormat,
  type SnapshotCustomSection,
  type SnapshotEmergencyItem,
  type SnapshotIconKey,
  type SnapshotInsuranceItem,
  type SnapshotLayoutConfig,
  type SnapshotLayoutItem,
  type SnapshotSortMode,
} from "./snapshot-config"
import type { FacilityOption } from "@/components/health-ui/health-field-helpers"
import type {
  DoctorOption,
  HealthLetter,
  HealthProfile,
  HealthQuestion,
  HealthReferral,
  MedicationSummary,
  VisitOption,
} from "./doctor-visit-types"
import { formatDateOnly } from "./doctor-visit-types"

const OPEN_STATE_KEY = "slh-snapshot-open-sections-v1"

const ICON_COMPONENTS: Record<SnapshotIconKey, React.ComponentType<{ className?: string }>> = {
  alert: AlertTriangle,
  heart: Heart,
  shield: Shield,
  phone: Phone,
  pill: Pill,
  stethoscope: Stethoscope,
  building: Building2,
  calendar: Calendar,
  activity: Activity,
  flask: FlaskConical,
  mail: Mail,
  share: Share2,
  help: HelpCircle,
  droplet: Droplet,
  file: FileText,
  syringe: Syringe,
  cpu: Cpu,
  users: Users,
  clipboard: ClipboardList,
  utensils: Utensils,
  accessibility: Accessibility,
  sparkles: Sparkles,
}

const ICON_CHOICES: SnapshotIconKey[] = [
  "file",
  "heart",
  "shield",
  "alert",
  "pill",
  "droplet",
  "syringe",
  "cpu",
  "users",
  "clipboard",
  "utensils",
  "sparkles",
]

export interface SnapshotVitalRow {
  id: string
  title: string
  value: string
  unit?: string
  date?: string
  friendlyDate?: string
  verdict?: { chip: string; tone: string } | null
}

export interface SnapshotDataBundle {
  medications: MedicationSummary[]
  doctors: DoctorOption[]
  facilities: FacilityOption[]
  appointments: VisitOption[]
  vitals: SnapshotVitalRow[]
  labSummary: LabOverviewSummary | null
  letters: HealthLetter[]
  referrals: HealthReferral[]
  questions: HealthQuestion[]
}

interface SnapshotProfileSectionProps {
  profile: HealthProfile
  profileLoaded: boolean
  onSaveProfilePatch: (patch: Partial<HealthProfile>) => Promise<void>
  data: SnapshotDataBundle
  onOpenTab: (tab: string, params?: { editId?: string; addNew?: boolean }) => void
  onOpenVisitSection?: (section: "questions" | "letters" | "referrals", opts?: { editId?: string; addNew?: boolean }) => void
}

function renderSectionIcon(iconKey: SnapshotIconKey, className = "h-4 w-4") {
  const Icon = ICON_COMPONENTS[iconKey] || FileText
  return <Icon className={className} />
}

// ==============================================================================
// SORTABLE ROW FOR CUSTOMIZE DRAWER (@dnd-kit)
// ==============================================================================

function SortableCustomizeRow({
  item,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onToggleVisible,
  onToggleVisitMode,
}: {
  item: SnapshotLayoutItem
  index: number
  total: number
  onMoveUp: () => void
  onMoveDown: () => void
  onToggleVisible: () => void
  onToggleVisitMode: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  }
  const colorMeta = SNAPSHOT_COLOR_MAP[item.color] || SNAPSHOT_COLOR_MAP.slate

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="p-1 text-slate-500 hover:text-slate-200 cursor-grab active:cursor-grabbing touch-none"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <span className={`h-2 w-2 rounded-full shrink-0 ${colorMeta.dot}`} />
        <span className={`font-semibold truncate ${item.visible ? "text-white" : "text-slate-500 line-through"}`}>
          {item.title}
        </span>
        {item.kind === "custom" && (
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold uppercase text-slate-400">
            Custom
          </span>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={index === 0}
          onClick={onMoveUp}
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300 cursor-pointer"
          title="Move up"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={onMoveDown}
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300 cursor-pointer"
          title="Move down"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <HealthTooltip content={item.showInVisitMode ? "Shown in Visit Mode & PDF" : "Hidden from Visit Mode & PDF"}>
          <button
            type="button"
            onClick={onToggleVisitMode}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
              item.showInVisitMode
                ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                : "bg-slate-800 border-slate-700 text-slate-500"
            }`}
          >
            Visit
          </button>
        </HealthTooltip>
        <HealthTooltip content={item.visible ? "Hide section" : "Show section"}>
          <button
            type="button"
            onClick={onToggleVisible}
            className={`p-1.5 rounded-lg border cursor-pointer ${
              item.visible
                ? "bg-blue-500/15 border-blue-500/35 text-blue-300"
                : "bg-slate-800 border-slate-700 text-slate-500"
            }`}
          >
            {item.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        </HealthTooltip>
      </div>
    </div>
  )
}

// ==============================================================================
// MAIN SNAPSHOT & PROFILE COMPONENT
// ==============================================================================

export default function SnapshotProfileSection({
  profile,
  profileLoaded,
  onSaveProfilePatch,
  data,
  onOpenTab,
  onOpenVisitSection,
}: SnapshotProfileSectionProps) {
  const { user } = useAuth()
  const effectiveUserId = profile.user_id || user?.id || ""
  const { issues: allHealthIssues, links: allIssueLinks } = useHealthIssuesCache(effectiveUserId)
  const [familyHistory, setFamilyHistory] = useState<HealthIssueEntry[]>(() => getCachedFamilyHistory(effectiveUserId) || [])
  const [conditionsWatchList, setConditionsWatchList] = useState<HealthConditionWatch[]>(() => getCachedAllConditionWatch(effectiveUserId) || [])
  const [revealPrivateIssues, setRevealPrivateIssues] = useState(false)

  useEffect(() => {
    if (!effectiveUserId) return
    let mounted = true
    Promise.all([
      fetchFamilyHistoryEntries(effectiveUserId),
      fetchAllConditionWatch(effectiveUserId),
    ]).then(([famRows, watchRows]) => {
      if (!mounted) return
      setFamilyHistory(famRows)
      setConditionsWatchList(watchRows)
    })
    return () => {
      mounted = false
    }
  }, [effectiveUserId])

  const activeHealthIssues = useMemo(
    () => allHealthIssues.filter((i) => i.status !== "Resolved"),
    [allHealthIssues]
  )
  const recentPastVisits = useMemo(
    () =>
      [...(data.appointments || [])]
        .filter((v) => isAppointmentDateInPast(v.date))
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
        .slice(0, 5),
    [data.appointments]
  )

  const [layout, setLayout] = useState<SnapshotLayoutConfig>(() =>
    normalizeSnapshotLayout(profile.snapshot_layout, profile.custom_sections || [])
  )
  const [customSections, setCustomSections] = useState<SnapshotCustomSection[]>(
    () => (Array.isArray(profile.custom_sections) ? profile.custom_sections : [])
  )

  // Local device-only collapse state (ALL expanded by default; read from localStorage in useEffect to avoid hydration mismatch)
  const [closedMap, setClosedMap] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try {
      const raw = localStorage.getItem(OPEN_STATE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setClosedMap(parsed)
      }
    } catch {
      // ignore
    }
  }, [])

  // Sync from profile when profile finishes loading from Supabase
  const hydratedFromProfileRef = useRef(false)
  useEffect(() => {
    if (!profileLoaded) return
    const nextCustom = Array.isArray(profile.custom_sections) ? profile.custom_sections : []
    setCustomSections(nextCustom)
    setLayout(normalizeSnapshotLayout(profile.snapshot_layout, nextCustom))
    hydratedFromProfileRef.current = true
  }, [profileLoaded, profile.snapshot_layout, profile.custom_sections])

  // Debounced save (~1s) for layout & custom_sections changes ONLY (never before profileLoaded)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const schedulePersistLayout = (nextLayout: SnapshotLayoutConfig, nextCustom?: SnapshotCustomSection[]) => {
    if (!profileLoaded || !hydratedFromProfileRef.current) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const patch: Partial<HealthProfile> = { snapshot_layout: nextLayout }
      if (nextCustom !== undefined) patch.custom_sections = nextCustom
      onSaveProfilePatch(patch).catch((err) => {
        toast.error(err?.message || "Could not sync Snapshot layout")
      })
    }, 950)
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  const updateClosedMap = (next: Record<string, boolean>) => {
    setClosedMap(next)
    try {
      localStorage.setItem(OPEN_STATE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  const isCardOpen = (id: string) => !closedMap[id]
  const toggleCardOpen = (id: string) => {
    updateClosedMap({ ...closedMap, [id]: !closedMap[id] })
  }

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [allergyDraft, setAllergyDraft] = useState<SnapshotAllergyItem[]>([])
  const [conditionDraft, setConditionDraft] = useState<SnapshotConditionItem[]>([])
  const [insuranceDraft, setInsuranceDraft] = useState<SnapshotInsuranceItem[]>([])
  const [emergencyDraft, setEmergencyDraft] = useState<SnapshotEmergencyItem[]>([])
  const [customDraft, setCustomDraft] = useState<SnapshotCustomSection | null>(null)

  // Modals
  const [showAddModal, setShowAddModal] = useState(false)
  const [showCustomizeModal, setShowCustomizeModal] = useState(false)
  const [blankTitle, setBlankTitle] = useState("")
  const [blankFormat, setBlankFormat] = useState<SnapshotCustomFormat>("free-text")
  const [blankIcon, setBlankIcon] = useState<SnapshotIconKey>("file")
  const [blankColor, setBlankColor] = useState<SnapshotColorKey>("blue")

  // Open items matching Letters, Referrals, and Questions sections
  const openLetters = useMemo(
    () =>
      data.letters.filter((l) => {
        const s = (l.status || "needed").trim().toLowerCase()
        return s === "needed" || s === "requested"
      }),
    [data.letters]
  )
  const openReferrals = useMemo(
    () =>
      data.referrals.filter((r) => {
        const s = (r.status || "needed").trim().toLowerCase()
        return s === "needed" || s === "requested" || s === "scheduled"
      }),
    [data.referrals]
  )
  const openQuestions = useMemo(() => data.questions.filter((q) => !q.answered), [data.questions])

  const upcomingAppointments = useMemo(() => {
    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    return data.appointments
      .map((a) => {
        if (!a.date) return null
        const raw = String(a.date).trim()
        const isAllDay = /^\d{4}-\d{2}-\d{2}$/.test(raw)
        const ts = isAllDay
          ? (() => {
              const [y, m, d] = raw.split("-").map(Number)
              return new Date(y, (m || 1) - 1, d || 1).getTime()
            })()
          : new Date(raw).getTime()
        if (isNaN(ts) || ts < startOfToday) return null
        return { appt: a, ts, isAllDay }
      })
      .filter(Boolean)
      .sort((a, b) => a!.ts - b!.ts)
      .slice(0, 5) as Array<{ appt: VisitOption; ts: number; isAllDay: boolean }>
  }, [data.appointments])

  const allergiesList = useMemo(
    () => getAllergyItems(profile.allergies, layout.profileLists?.allergies),
    [profile.allergies, layout.profileLists?.allergies]
  )
  const conditionsList = useMemo(
    () => getConditionItems(profile.conditions, layout.profileLists?.conditions),
    [profile.conditions, layout.profileLists?.conditions]
  )
  const insuranceList = useMemo(
    () => getInsuranceItems(profile.insurance_provider, profile.insurance_id, layout.profileLists?.insurance),
    [profile.insurance_provider, profile.insurance_id, layout.profileLists?.insurance]
  )
  const emergencyList = useMemo(
    () =>
      getEmergencyItems(
        profile.emergency_contact_name,
        profile.emergency_contact_phone,
        profile.emergency_contact_relation,
        layout.profileLists?.emergency
      ),
    [
      profile.emergency_contact_name,
      profile.emergency_contact_phone,
      profile.emergency_contact_relation,
      layout.profileLists?.emergency,
    ]
  )

  const customById = useMemo(() => new Map(customSections.map((c) => [c.id, c])), [customSections])

  const getSectionCount = (item: SnapshotLayoutItem): number => {
    if (item.kind === "custom") {
      const c = customById.get(item.id)
      if (!c) return 0
      if (c.format === "free-text") return c.text?.trim() ? 1 : 0
      if (c.format === "checklist") return (c.checklist || []).length
      if (c.format === "label-value") return (c.rows || []).filter((r) => r.label.trim() || r.value.trim()).length
      if (c.format === "dated-list") return (c.datedItems || []).filter((d) => d.text.trim()).length
      return 0
    }
    switch (item.id) {
      case "active_issues":
        return activeHealthIssues.length
      case "family_history":
        return familyHistory.length
      case "conditions_watch":
        return conditionsWatchList.length
      case "recent_visits":
        return recentPastVisits.length
      case "allergies":
        return allergiesList.length
      case "conditions":
        return conditionsList.length
      case "insurance":
        return insuranceList.length
      case "emergency":
        return emergencyList.length
      case "medications":
        return data.medications.length
      case "doctors":
        return data.doctors.length
      case "facilities":
        return data.facilities.length
      case "appointments":
        return upcomingAppointments.length
      case "vitals":
        return data.vitals.length
      case "labs":
        return data.labSummary?.latestReportId ? Math.max(1, data.labSummary.latestFlaggedResults.length) : 0
      case "letters":
        return openLetters.length
      case "referrals":
        return openReferrals.length
      case "questions":
        return openQuestions.length
      default:
        return 0
    }
  }

  const visibleSections = useMemo(() => {
    const vis = layout.sections.filter((s) => s.visible)
    if (layout.sortMode === "az") {
      return [...vis].sort((a, b) => a.title.localeCompare(b.title))
    }
    if (layout.sortMode === "content-first") {
      return [...vis].sort((a, b) => {
        const hasA = getSectionCount(a) > 0 ? 0 : 1
        const hasB = getSectionCount(b) > 0 ? 0 : 1
        if (hasA !== hasB) return hasA - hasB
        return 0
      })
    }
    return vis
  }, [layout, customById, allergiesList, conditionsList, insuranceList, emergencyList, data, openLetters, openReferrals, openQuestions, upcomingAppointments])

  const allExpanded = visibleSections.length > 0 && visibleSections.every((s) => isCardOpen(s.id))
  const handleToggleExpandAll = () => {
    const next: Record<string, boolean> = {}
    if (allExpanded) {
      for (const s of visibleSections) next[s.id] = true
    }
    updateClosedMap(next)
  }

  // Start editing a profile or custom section inline
  const startInlineEdit = (item: SnapshotLayoutItem) => {
    if (!isCardOpen(item.id)) toggleCardOpen(item.id)
    setEditingId(item.id)
    if (item.id === "allergies") {
      setAllergyDraft(allergiesList.length > 0 ? allergiesList.map((a) => ({ ...a })) : [{ id: uid("alg"), name: "", reaction: "", severity: "" }])
    } else if (item.id === "conditions") {
      setConditionDraft(conditionsList.length > 0 ? conditionsList.map((c) => ({ ...c })) : [{ id: uid("cond"), name: "", since: "", notes: "" }])
    } else if (item.id === "insurance") {
      setInsuranceDraft(insuranceList.length > 0 ? insuranceList.map((i) => ({ ...i })) : [{ id: uid("ins"), provider: "", memberId: "", notes: "" }])
    } else if (item.id === "emergency") {
      setEmergencyDraft(emergencyList.length > 0 ? emergencyList.map((e) => ({ ...e })) : [{ id: uid("emg"), name: "", phone: "", relation: "" }])
    } else if (item.kind === "custom") {
      const found = customById.get(item.id)
      if (found) setCustomDraft(JSON.parse(JSON.stringify(found)))
    }
  }

  const saveInlineProfileSection = async (sectionId: string) => {
    if (!profileLoaded) {
      toast.info("Profile is still loading, please wait a moment.")
      return
    }
    const nextLists = { ...(layout.profileLists || {}) }
    const patch: Partial<HealthProfile> = {}

    if (sectionId === "allergies") {
      const clean = allergyDraft.filter((a) => a.name.trim())
      nextLists.allergies = clean
      patch.allergies = serializeAllergyItems(clean)
    } else if (sectionId === "conditions") {
      const clean = conditionDraft.filter((c) => c.name.trim())
      nextLists.conditions = clean
      patch.conditions = serializeConditionItems(clean)
    } else if (sectionId === "insurance") {
      const clean = insuranceDraft.filter((i) => i.provider.trim() || i.memberId.trim())
      nextLists.insurance = clean
      patch.insurance_provider = clean[0]?.provider.trim() || ""
      patch.insurance_id = clean[0]?.memberId.trim() || ""
    } else if (sectionId === "emergency") {
      const clean = emergencyDraft.filter((e) => e.name.trim() || e.phone.trim())
      nextLists.emergency = clean
      patch.emergency_contact_name = clean[0]?.name.trim() || ""
      patch.emergency_contact_phone = clean[0]?.phone.trim() || ""
      patch.emergency_contact_relation = clean[0]?.relation.trim() || ""
    }

    const nextLayout: SnapshotLayoutConfig = { ...layout, profileLists: nextLists }
    setLayout(nextLayout)
    patch.snapshot_layout = nextLayout
    try {
      await onSaveProfilePatch(patch)
      setEditingId(null)
      toast.success("Saved")
    } catch (err: any) {
      toast.error(err?.message || "Failed to save changes")
    }
  }

  const saveInlineCustomSection = () => {
    if (!customDraft || !profileLoaded) return
    const cleaned: SnapshotCustomSection = {
      ...customDraft,
      title: customDraft.title.trim() || "Custom Section",
      datedItems:
        customDraft.format === "dated-list"
          ? [...(customDraft.datedItems || [])].sort((a, b) => (b.date || "").localeCompare(a.date || ""))
          : customDraft.datedItems,
    }
    const nextCustom = customSections.map((c) => (c.id === cleaned.id ? cleaned : c))
    const nextLayout: SnapshotLayoutConfig = {
      ...layout,
      sections: layout.sections.map((s) =>
        s.id === cleaned.id
          ? { ...s, title: cleaned.title, icon: cleaned.icon, color: cleaned.color }
          : s
      ),
    }
    setCustomSections(nextCustom)
    setLayout(nextLayout)
    setEditingId(null)
    schedulePersistLayout(nextLayout, nextCustom)
    toast.success("Section updated")
  }

  const deleteCustomSection = (id: string, title: string) => {
    if (!confirm(`Delete custom section "${title}"? This removes the section and its notes.`)) return
    const nextCustom = customSections.filter((c) => c.id !== id)
    const nextLayout: SnapshotLayoutConfig = {
      ...layout,
      sections: layout.sections.filter((s) => s.id !== id),
    }
    setCustomSections(nextCustom)
    setLayout(nextLayout)
    if (editingId === id) setEditingId(null)
    schedulePersistLayout(nextLayout, nextCustom)
    toast.success("Custom section deleted")
  }

  const addCustomOrPresetSection = (sec: SnapshotCustomSection) => {
    const nextCustom = [...customSections, sec]
    const nextLayoutItem: SnapshotLayoutItem = {
      id: sec.id,
      kind: "custom",
      title: sec.title,
      visible: true,
      showInVisitMode: true,
      icon: sec.icon,
      color: sec.color,
    }
    const nextLayout: SnapshotLayoutConfig = {
      ...layout,
      sections: [...layout.sections, nextLayoutItem],
    }
    setCustomSections(nextCustom)
    setLayout(nextLayout)
    schedulePersistLayout(nextLayout, nextCustom)
    setShowAddModal(false)
    setBlankTitle("")
    setEditingId(sec.id)
    setCustomDraft(JSON.parse(JSON.stringify(sec)))
    toast.success(`Added "${sec.title}"`)
  }

  const toggleSectionVisibility = (item: SnapshotLayoutItem) => {
    if (item.visible && item.kind === "builtin") {
      if (
        !confirm(
          `Hide "${item.title}" from Snapshot? Hiding a built-in section only hides it here — your underlying data is untouched.`
        )
      ) {
        return
      }
    }
    const nextLayout: SnapshotLayoutConfig = {
      ...layout,
      sections: layout.sections.map((s) => (s.id === item.id ? { ...s, visible: !s.visible } : s)),
    }
    setLayout(nextLayout)
    schedulePersistLayout(nextLayout)
  }

  const toggleSectionVisitMode = (id: string) => {
    const nextLayout: SnapshotLayoutConfig = {
      ...layout,
      sections: layout.sections.map((s) =>
        s.id === id ? { ...s, showInVisitMode: !s.showInVisitMode } : s
      ),
    }
    setLayout(nextLayout)
    schedulePersistLayout(nextLayout)
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = layout.sections.findIndex((s) => s.id === active.id)
    const newIndex = layout.sections.findIndex((s) => s.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return
    const nextLayout: SnapshotLayoutConfig = {
      ...layout,
      sortMode: "custom",
      sections: arrayMove(layout.sections, oldIndex, newIndex),
    }
    setLayout(nextLayout)
    schedulePersistLayout(nextLayout)
  }

  const moveSectionByDelta = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= layout.sections.length) return
    const nextLayout: SnapshotLayoutConfig = {
      ...layout,
      sortMode: "custom",
      sections: arrayMove(layout.sections, index, target),
    }
    setLayout(nextLayout)
    schedulePersistLayout(nextLayout)
  }

  const hiddenBuiltIns = useMemo(
    () => layout.sections.filter((s) => s.kind === "builtin" && !s.visible),
    [layout.sections]
  )

  const openDataTab = (metaId: string, opts?: { editId?: string; addNew?: boolean }) => {
    if (metaId === "letters" && onOpenVisitSection) {
      onOpenVisitSection("letters", opts)
      return
    }
    if (metaId === "referrals" && onOpenVisitSection) {
      onOpenVisitSection("referrals", opts)
      return
    }
    if (metaId === "questions" && onOpenVisitSection) {
      onOpenVisitSection("questions", opts)
      return
    }
    const meta = BUILTIN_SECTION_MAP[metaId]
    if (meta?.tabTarget) {
      onOpenTab(meta.tabTarget, opts)
    }
  }

  return (
    <div className="space-y-3">
      {/* Snapshot Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <HealthTooltip content={allExpanded ? "Collapse all Snapshot sections" : "Expand all Snapshot sections"}>
            <button
              type="button"
              onClick={handleToggleExpandAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              {allExpanded ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{allExpanded ? "Collapse all" : "Expand all"}</span>
            </button>
          </HealthTooltip>

          <div className="w-44">
            <SmartSelect
              compact
              fieldKey="snapshot_sort_mode"
              value={layout.sortMode}
              onChange={(val) => {
                const mode = (["custom", "az", "content-first"].includes(val) ? val : "custom") as SnapshotSortMode
                const nextLayout: SnapshotLayoutConfig = { ...layout, sortMode: mode }
                setLayout(nextLayout)
                schedulePersistLayout(nextLayout)
              }}
              defaults={[
                { value: "custom", label: "Sort: My order" },
                { value: "az", label: "Sort: A to Z" },
                { value: "content-first", label: "Sort: Content first" },
              ]}
              placeholder="Sort..."
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <HealthTooltip content="Add a hidden built-in section, ready-made medical section, or blank custom section">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add section</span>
            </button>
          </HealthTooltip>

          <HealthTooltip content="Show, hide, reorder sections, or configure Visit Mode & PDF visibility">
            <button
              type="button"
              onClick={() => setShowCustomizeModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-slate-300" />
              <span>Customize</span>
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Collapsible Section Cards */}
      <div className="space-y-2.5">
        {visibleSections.map((sec) => {
          const open = isCardOpen(sec.id)
          const count = getSectionCount(sec)
          const colorMeta = SNAPSHOT_COLOR_MAP[sec.color] || SNAPSHOT_COLOR_MAP.slate
          const builtInMeta = sec.kind === "builtin" ? BUILTIN_SECTION_MAP[sec.id] : null
          const isProfileSection = builtInMeta?.category === "profile"
          const isDataSection = builtInMeta?.category === "data"
          const isEditing = editingId === sec.id
          const customSec = sec.kind === "custom" ? customById.get(sec.id) : null

          return (
            <div
              key={sec.id}
              className={`rounded-2xl bg-slate-950 border ${colorMeta.border} overflow-hidden transition-colors`}
            >
              {/* Card Header */}
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => toggleCardOpen(sec.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className={`p-1.5 rounded-lg border shrink-0 ${colorMeta.badge}`}>
                    {renderSectionIcon(sec.icon, "h-3.5 w-3.5")}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-white truncate">{sec.title}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-[10px] font-bold text-slate-400 shrink-0">
                    {count}
                  </span>
                  {!sec.showInVisitMode && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-[9px] font-semibold text-slate-500 hidden sm:inline">
                      Not in Visit Mode
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isDataSection && builtInMeta && (
                    <>
                      <HealthTooltip content={`Open ${builtInMeta.tabLabel}`}>
                        <button
                          type="button"
                          onClick={() => openDataTab(sec.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-semibold text-blue-300 cursor-pointer"
                        >
                          <span className="hidden sm:inline">Open {builtInMeta.tabLabel}</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </HealthTooltip>
                      <HealthTooltip content={`Add new item in ${builtInMeta.tabLabel}`}>
                        <button
                          type="button"
                          onClick={() => openDataTab(sec.id, { addNew: true })}
                          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-[10px] font-bold text-blue-300 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Add
                        </button>
                      </HealthTooltip>
                    </>
                  )}

                  {(isProfileSection || sec.kind === "custom") && (
                    <HealthTooltip content={isEditing ? "Close editor" : `Edit ${sec.title}`}>
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : startInlineEdit(sec))}
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          isEditing
                            ? "bg-blue-600 border-blue-500 text-white"
                            : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300"
                        }`}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </HealthTooltip>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleCardOpen(sec.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    aria-label={open ? `Collapse ${sec.title}` : `Expand ${sec.title}`}
                  >
                    {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Card Body */}
              {open && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-800/80 text-xs space-y-2">
                  {/* ===== PROFILE SECTIONS (INLINE EDITABLE) ===== */}
                  {sec.id === "allergies" &&
                    (!isEditing ? (
                      allergiesList.length === 0 ? (
                        <p className="text-slate-500 italic">None reported</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {allergiesList.map((a) => (
                            <div
                              key={a.id}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-100"
                            >
                              <span className="font-bold">{a.name}</span>
                              {a.reaction && <span className="text-rose-300"> &bull; {a.reaction}</span>}
                              {a.severity && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-500/20 text-[10px] font-bold text-rose-200">
                                  {a.severity}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="space-y-2">
                        {allergyDraft.map((a, idx) => (
                          <div key={a.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Allergy</label>
                              <input
                                value={a.name}
                                onChange={(e) =>
                                  setAllergyDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                                  )
                                }
                                placeholder="e.g. Penicillin, Niacin"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Reaction</label>
                              <input
                                value={a.reaction}
                                onChange={(e) =>
                                  setAllergyDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, reaction: e.target.value } : x))
                                  )
                                }
                                placeholder="e.g. Full flush, hives"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <SmartSelect
                                compact
                                fieldKey="allergy_severity"
                                label="Severity"
                                value={a.severity}
                                onChange={(val) =>
                                  setAllergyDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, severity: val } : x))
                                  )
                                }
                                defaults={ALLERGY_SEVERITY_DEFAULTS}
                                placeholder="Severity..."
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => setAllergyDraft((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                title="Remove allergy"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setAllergyDraft((prev) => [...prev, { id: uid("alg"), name: "", reaction: "", severity: "" }])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add allergy
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={!profileLoaded}
                              onClick={() => saveInlineProfileSection("allergies")}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}

                  {sec.id === "conditions" &&
                    (!isEditing ? (
                      conditionsList.length === 0 ? (
                        <p className="text-slate-500 italic">None listed</p>
                      ) : (
                        <div className="space-y-1.5">
                          {conditionsList.map((c) => (
                            <div key={c.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-amber-200">{c.name}</span>
                                {c.notes && <span className="text-slate-400 ml-2">{c.notes}</span>}
                              </div>
                              {c.since && (
                                <span className="text-[10px] font-semibold text-slate-400">Since {c.since}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="space-y-2">
                        {conditionDraft.map((c, idx) => (
                          <div key={c.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Condition</label>
                              <input
                                value={c.name}
                                onChange={(e) =>
                                  setConditionDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                                  )
                                }
                                placeholder="e.g. Hypertension"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Since</label>
                              <input
                                value={c.since}
                                onChange={(e) =>
                                  setConditionDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, since: e.target.value } : x))
                                  )
                                }
                                placeholder="e.g. 2021"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Notes</label>
                              <input
                                value={c.notes}
                                onChange={(e) =>
                                  setConditionDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, notes: e.target.value } : x))
                                  )
                                }
                                placeholder="Optional notes..."
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => setConditionDraft((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setConditionDraft((prev) => [...prev, { id: uid("cond"), name: "", since: "", notes: "" }])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add condition
                          </button>
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => setEditingId(null)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={!profileLoaded}
                              onClick={() => saveInlineProfileSection("conditions")}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}

                  {sec.id === "insurance" &&
                    (!isEditing ? (
                      insuranceList.length === 0 ? (
                        <p className="text-slate-500 italic">No insurance listed</p>
                      ) : (
                        <div className="space-y-1.5">
                          {insuranceList.map((ins) => (
                            <div key={ins.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-teal-200">{ins.provider || "Insurance"}</span>
                                {ins.memberId && <span className="text-slate-300 ml-2">ID: {ins.memberId}</span>}
                                {ins.notes && <span className="text-slate-400 ml-2">&bull; {ins.notes}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="space-y-2">
                        {insuranceDraft.map((ins, idx) => (
                          <div key={ins.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Provider</label>
                              <input
                                value={ins.provider}
                                onChange={(e) =>
                                  setInsuranceDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, provider: e.target.value } : x))
                                  )
                                }
                                placeholder="e.g. Cigna, BCBS"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Member / Policy ID</label>
                              <input
                                value={ins.memberId}
                                onChange={(e) =>
                                  setInsuranceDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, memberId: e.target.value } : x))
                                  )
                                }
                                placeholder="Member ID..."
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Group / Notes</label>
                              <input
                                value={ins.notes}
                                onChange={(e) =>
                                  setInsuranceDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, notes: e.target.value } : x))
                                  )
                                }
                                placeholder="Optional..."
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => setInsuranceDraft((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setInsuranceDraft((prev) => [...prev, { id: uid("ins"), provider: "", memberId: "", notes: "" }])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add insurance
                          </button>
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => setEditingId(null)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={!profileLoaded}
                              onClick={() => saveInlineProfileSection("insurance")}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}

                  {sec.id === "emergency" &&
                    (!isEditing ? (
                      emergencyList.length === 0 ? (
                        <p className="text-slate-500 italic">No emergency contact listed</p>
                      ) : (
                        <div className="space-y-1.5">
                          {emergencyList.map((em) => (
                            <div key={em.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-blue-200">{em.name}</span>
                                {em.relation && <span className="text-slate-400 ml-2">&bull; {em.relation}</span>}
                              </div>
                              {em.phone && (
                                <a href={`tel:${em.phone}`} className="text-emerald-400 font-semibold hover:underline">
                                  {em.phone}
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="space-y-2">
                        {emergencyDraft.map((em, idx) => (
                          <div key={em.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Name</label>
                              <input
                                value={em.name}
                                onChange={(e) =>
                                  setEmergencyDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                                  )
                                }
                                placeholder="Contact name"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Phone</label>
                              <input
                                value={em.phone}
                                onChange={(e) =>
                                  setEmergencyDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, phone: e.target.value } : x))
                                  )
                                }
                                placeholder="555-0199"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <SmartSelect
                                compact
                                fieldKey="emergency_relation"
                                label="Relation"
                                value={em.relation}
                                onChange={(val) =>
                                  setEmergencyDraft((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, relation: val } : x))
                                  )
                                }
                                defaults={EMERGENCY_RELATION_DEFAULTS}
                                placeholder="Relation..."
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => setEmergencyDraft((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setEmergencyDraft((prev) => [...prev, { id: uid("emg"), name: "", phone: "", relation: "" }])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add contact
                          </button>
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => setEditingId(null)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={!profileLoaded}
                              onClick={() => saveInlineProfileSection("emergency")}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}

                  {/* ===== DATA-TYPE SECTIONS (FROM LOADED DATA, ZERO EXTRA QUERIES) ===== */}
                  {sec.id === "medications" &&
                    (data.medications.length === 0 ? (
                      <p className="text-slate-500 italic">No medications recorded in Meds tab.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {data.medications.map((m) => (
                          <div key={m.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-white block truncate">{m.name}</span>
                              {m.dose && <span className="text-purple-300 block">{m.dose}</span>}
                              {m.frequency && <span className="text-slate-400 text-[11px] block">{m.frequency}</span>}
                            </div>
                            <button
                              type="button"
                              onClick={() => openDataTab("medications", { editId: m.id })}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                              title={`Edit ${m.name}`}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}

                  {sec.id === "doctors" &&
                    (data.doctors.length === 0 ? (
                      <p className="text-slate-500 italic">No doctors added yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {data.doctors.map((d) => (
                          <div key={d.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-white block truncate">{d.name}</span>
                              {d.specialty && <span className="text-blue-300 text-[11px] block truncate">{d.specialty}</span>}
                              {d.phone && (
                                <a href={`tel:${d.phone}`} className="text-emerald-400 text-[11px] hover:underline block mt-0.5">
                                  {d.phone}
                                </a>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => openDataTab("doctors", { editId: d.id })}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                              title={`Edit ${d.name}`}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}

                  {sec.id === "facilities" &&
                    (data.facilities.length === 0 ? (
                      <p className="text-slate-500 italic">No facilities saved yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {data.facilities.map((f) => (
                          <div key={f.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-white block truncate">{f.name}</span>
                              {f.address && <span className="text-slate-400 text-[11px] block truncate">{f.address}</span>}
                              {f.phone && <span className="text-teal-300 text-[11px] block">{f.phone}</span>}
                            </div>
                            <button
                              type="button"
                              onClick={() => openDataTab("facilities", { editId: f.id })}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                              title={`Edit ${f.name}`}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}

                  {sec.id === "appointments" &&
                    (upcomingAppointments.length === 0 ? (
                      <p className="text-slate-500 italic">No upcoming appointments scheduled.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {upcomingAppointments.map(({ appt: a, isAllDay }) => {
                          const friendly = formatFriendlyEventRange(a.date, undefined, isAllDay).label
                          return (
                            <div key={a.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-bold text-white block truncate">{a.title}</span>
                                <span className="text-indigo-300 text-[11px] block">
                                  {friendly}
                                  {a.doctor ? ` • ${a.doctor}` : ""}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => openDataTab("appointments", { editId: a.id })}
                                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                                title={`Edit ${a.title}`}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    ))}

                  {sec.id === "vitals" &&
                    (data.vitals.length === 0 ? (
                      <p className="text-slate-500 italic">No vitals recorded yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {data.vitals.map((v) => {
                          const toneCls = v.verdict
                            ? (VITAL_TONE_STYLES as Record<string, { badge?: string }>)[v.verdict.tone]?.badge ||
                              "bg-slate-800 text-slate-300 border-slate-700"
                            : ""
                          return (
                            <div key={v.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <span className="text-[11px] font-semibold text-slate-400 block truncate">{v.title}</span>
                                <div className="flex flex-wrap items-baseline gap-1">
                                  <span className="font-black font-mono text-white text-sm">{v.value}</span>
                                  {v.unit && <span className="text-[10px] text-slate-400 uppercase">{v.unit}</span>}
                                  {(v.friendlyDate || v.date) && (
                                    <span className="text-[10px] text-slate-500">
                                      &bull; {v.friendlyDate || formatDateOnly(v.date)}
                                    </span>
                                  )}
                                </div>
                                {v.verdict && (
                                  <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${toneCls}`}>
                                    {v.verdict.chip}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => openDataTab("vitals", { editId: v.id })}
                                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                                title={`Edit ${v.title}`}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    ))}

                  {sec.id === "labs" &&
                    (!data.labSummary?.latestReportId ? (
                      <p className="text-slate-500 italic">No lab reports uploaded yet.</p>
                    ) : (
                      <div className="space-y-2">
                        <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-cyan-200">{data.labSummary.latestLabName || "Latest Lab Report"}</span>
                            {data.labSummary.latestDateCollected && (
                              <span className="text-slate-400 ml-2">{formatDateOnly(data.labSummary.latestDateCollected)}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => openDataTab("labs", { editId: data.labSummary?.latestReportId || undefined })}
                            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            title="Open Lab Results"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {data.labSummary.latestFlaggedResults.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {data.labSummary.latestFlaggedResults.slice(0, 6).map((r, idx) => (
                              <span
                                key={`${r.test_name}-${idx}`}
                                className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-200"
                              >
                                {r.test_name}: {r.value_text} {r.unit} ({r.flag_status.toUpperCase()})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                  {sec.id === "letters" &&
                    (openLetters.length === 0 ? (
                      <p className="text-slate-500 italic">No open letters.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {openLetters.slice(0, 6).map((l) => {
                          const letterLabel = (l as any).title || (l as any).letter_type || l.doctor_name || "Doctor Letter"
                          return (
                          <div key={l.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-white block truncate">{letterLabel}</span>
                              <span className="text-amber-300 text-[11px]">{l.status || "Open"}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openDataTab("letters", { editId: l.id })}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                              title={`Edit ${letterLabel}`}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          )
                        })}
                      </div>
                    ))}

                  {sec.id === "referrals" &&
                    (openReferrals.length === 0 ? (
                      <p className="text-slate-500 italic">No open referrals.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {openReferrals.slice(0, 6).map((r) => (
                          <div key={r.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-white block truncate">{r.specialist_name || r.specialty}</span>
                              <span className="text-emerald-300 text-[11px]">{r.status || "Pending"}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openDataTab("referrals", { editId: r.id })}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                              title={`Edit ${r.specialist_name || r.specialty}`}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}

                  {sec.id === "active_issues" && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {activeHealthIssues.some((i) => i.private) && (
                          <button
                            type="button"
                            onClick={() => setRevealPrivateIssues((v) => !v)}
                            className="text-[11px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                          >
                            {revealPrivateIssues ? "Hide private details" : "Reveal private details"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenTab?.("issues")}
                          className="ml-auto px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-[11px] font-bold text-rose-200 cursor-pointer"
                        >
                          + Add
                        </button>
                      </div>
                      {activeHealthIssues.length === 0 ? (
                        <p className="text-slate-500 italic">No active health issues recorded.</p>
                      ) : (
                        <div className="space-y-2">
                          {activeHealthIssues.map((iss) => {
                            const refCount = allIssueLinks.filter((l) => l.issue_id === iss.id && l.item_type === "referral").length
                            const isHiddenPrivate = iss.private && !revealPrivateIssues
                            return (
                              <div key={iss.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                    <span className="font-bold text-white truncate">
                                      {isHiddenPrivate ? "Private Health Issue" : iss.title}
                                    </span>
                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${ISSUE_STATUS_STYLES[iss.status] || "bg-white/10 text-gray-200 border-white/15"}`}>
                                      {iss.status}
                                    </span>
                                    <span className="text-[10px] font-bold text-rose-300">{iss.severity}/10</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      window.location.href = `/?page=type-health-records&tab=issues&issue=${encodeURIComponent(iss.id)}`
                                    }}
                                    className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 text-[10px] font-bold text-cyan-300 shrink-0 cursor-pointer"
                                  >
                                    Open issue
                                  </button>
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {formatIssueSince(iss)}
                                  {refCount > 0 && ` • ${refCount} open referral${refCount === 1 ? "" : "s"}`}
                                  {iss.follow_up_on && ` • Follow-up ${formatIsoDateFriendly(iss.follow_up_on)}`}
                                </div>
                                {!isHiddenPrivate && iss.next_step && (
                                  <div className="text-[11px] text-cyan-300">Next: {iss.next_step}</div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {sec.id === "family_history" && (
                    familyHistory.length === 0 ? (
                      <p className="text-slate-500 italic">No family history recorded yet. Add entries inside any Health Issue.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {familyHistory.map((fh) => (
                          <div key={fh.id} className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-xs">
                            <span className="font-bold text-teal-300">{fh.data?.relative}:</span>{" "}
                            <span className="font-semibold text-white">{fh.data?.condition}</span>
                            {fh.data?.age_at_diagnosis && <span className="text-slate-400"> (age {fh.data.age_at_diagnosis})</span>}
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {sec.id === "conditions_watch" && (
                    conditionsWatchList.length === 0 ? (
                      <p className="text-slate-500 italic">No conditions currently under consideration. Add from {HEALTH_LABELS.CONDITION_EXPLORER} or any Health Issue.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {conditionsWatchList.map((cw) => (
                          <div key={cw.id} className="p-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <span className="font-bold text-white">{cw.condition_name}</span>
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] font-semibold">
                                {cw.status}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const target = cw.mondo_id || cw.condition_name
                                window.location.href = `/?page=type-health-records&tab=conditions&condition=${encodeURIComponent(target)}`
                              }}
                              className="text-cyan-300 hover:text-cyan-200 text-[10px] font-bold shrink-0 cursor-pointer"
                            >
                              Explore →
                            </button>
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {sec.id === "recent_visits" && (
                    recentPastVisits.length === 0 ? (
                      <p className="text-slate-500 italic">No past visits logged yet.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {recentPastVisits.map((v) => (
                          <div key={v.id} className="p-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <span className="font-bold text-white truncate block">{v.doctor || v.title || "Doctor visit"}</span>
                              <span className="text-[11px] text-slate-400">
                                {formatAppointmentDateFriendly(v.date)}
                              </span>
                            </div>
                            <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-semibold text-slate-300 shrink-0">
                              {getAppointmentStatus(v)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {sec.id === "questions" &&
                    (openQuestions.length === 0 ? (
                      <p className="text-slate-500 italic">No open questions for your doctor.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {openQuestions.slice(0, 6).map((q) => (
                          <div key={q.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="text-slate-200 truncate">{q.question}</span>
                            <button
                              type="button"
                              onClick={() => openDataTab("questions", { editId: q.id })}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                              title="Edit question"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}

                  {/* ===== CUSTOM SECTIONS ===== */}
                  {sec.kind === "custom" && customSec && !isEditing && (
                    <CustomSectionReadView
                      section={customSec}
                      onToggleCheck={(rowId) => {
                        const updated: SnapshotCustomSection = {
                          ...customSec,
                          checklist: (customSec.checklist || []).map((r) =>
                            r.id === rowId ? { ...r, checked: !r.checked } : r
                          ),
                        }
                        const nextCustom = customSections.map((c) => (c.id === updated.id ? updated : c))
                        setCustomSections(nextCustom)
                        schedulePersistLayout(layout, nextCustom)
                      }}
                    />
                  )}

                  {sec.kind === "custom" && isEditing && customDraft && (
                    <div className="space-y-3 bg-slate-900 p-3 rounded-xl border border-slate-800">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-400 font-semibold block mb-1">Section Title</label>
                          <input
                            value={customDraft.title}
                            onChange={(e) => setCustomDraft({ ...customDraft, title: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                          />
                        </div>
                        <div className="flex items-end gap-2">
                          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer pb-1.5">
                            <input
                              type="checkbox"
                              checked={sec.showInVisitMode}
                              onChange={() => toggleSectionVisitMode(sec.id)}
                            />
                            <span>Show in Visit Mode &amp; PDF</span>
                          </label>
                        </div>
                      </div>

                      {/* Color & Icon Palette */}
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1">
                          {SNAPSHOT_COLOR_PALETTE.map((c) => (
                            <button
                              key={c.key}
                              type="button"
                              onClick={() => setCustomDraft({ ...customDraft, color: c.key })}
                              className={`h-5 w-5 rounded-full ${c.dot} cursor-pointer ${
                                customDraft.color === c.key ? "ring-2 ring-white ring-offset-2 ring-offset-slate-900" : "opacity-60"
                              }`}
                              title={c.label}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                          {ICON_CHOICES.map((ic) => (
                            <button
                              key={ic}
                              type="button"
                              onClick={() => setCustomDraft({ ...customDraft, icon: ic })}
                              className={`p-1.5 rounded-lg border cursor-pointer ${
                                customDraft.icon === ic
                                  ? "bg-blue-600 border-blue-500 text-white"
                                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                              }`}
                            >
                              {renderSectionIcon(ic, "h-3.5 w-3.5")}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Format-specific editor */}
                      {customDraft.format === "free-text" && (
                        <textarea
                          rows={3}
                          value={customDraft.text || ""}
                          onChange={(e) => setCustomDraft({ ...customDraft, text: e.target.value })}
                          placeholder="Enter notes..."
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                        />
                      )}

                      {customDraft.format === "checklist" && (
                        <div className="space-y-1.5">
                          {(customDraft.checklist || []).map((row, idx) => (
                            <div key={row.id} className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={row.checked}
                                onChange={() =>
                                  setCustomDraft({
                                    ...customDraft,
                                    checklist: (customDraft.checklist || []).map((r, i) =>
                                      i === idx ? { ...r, checked: !r.checked } : r
                                    ),
                                  })
                                }
                              />
                              <input
                                value={row.text}
                                onChange={(e) =>
                                  setCustomDraft({
                                    ...customDraft,
                                    checklist: (customDraft.checklist || []).map((r, i) =>
                                      i === idx ? { ...r, text: e.target.value } : r
                                    ),
                                  })
                                }
                                placeholder="Checklist item..."
                                className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomDraft({
                                    ...customDraft,
                                    checklist: (customDraft.checklist || []).filter((_, i) => i !== idx),
                                  })
                                }
                                className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setCustomDraft({
                                ...customDraft,
                                checklist: [...(customDraft.checklist || []), { id: uid("chk"), text: "", checked: false }],
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-semibold cursor-pointer"
                          >
                            <Plus className="h-3 w-3" /> Add item
                          </button>
                        </div>
                      )}

                      {customDraft.format === "label-value" && (
                        <div className="space-y-1.5">
                          {(customDraft.rows || []).map((row, idx) => (
                            <div key={row.id} className="grid grid-cols-11 gap-2 items-center">
                              <input
                                value={row.label}
                                onChange={(e) =>
                                  setCustomDraft({
                                    ...customDraft,
                                    rows: (customDraft.rows || []).map((r, i) =>
                                      i === idx ? { ...r, label: e.target.value } : r
                                    ),
                                  })
                                }
                                placeholder="Label"
                                className="col-span-5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                              <input
                                value={row.value}
                                onChange={(e) =>
                                  setCustomDraft({
                                    ...customDraft,
                                    rows: (customDraft.rows || []).map((r, i) =>
                                      i === idx ? { ...r, value: e.target.value } : r
                                    ),
                                  })
                                }
                                placeholder="Value"
                                className="col-span-5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomDraft({
                                    ...customDraft,
                                    rows: (customDraft.rows || []).filter((_, i) => i !== idx),
                                  })
                                }
                                className="col-span-1 p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setCustomDraft({
                                ...customDraft,
                                rows: [...(customDraft.rows || []), { id: uid("row"), label: "", value: "" }],
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-semibold cursor-pointer"
                          >
                            <Plus className="h-3 w-3" /> Add row
                          </button>
                        </div>
                      )}

                      {customDraft.format === "dated-list" && (
                        <div className="space-y-1.5">
                          {(customDraft.datedItems || []).map((row, idx) => (
                            <div key={row.id} className="grid grid-cols-11 gap-2 items-center">
                              <input
                                type="date"
                                value={row.date}
                                onChange={(e) =>
                                  setCustomDraft({
                                    ...customDraft,
                                    datedItems: (customDraft.datedItems || []).map((r, i) =>
                                      i === idx ? { ...r, date: e.target.value } : r
                                    ),
                                  })
                                }
                                className="col-span-4 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                                style={{ colorScheme: "dark" }}
                              />
                              <input
                                value={row.text}
                                onChange={(e) =>
                                  setCustomDraft({
                                    ...customDraft,
                                    datedItems: (customDraft.datedItems || []).map((r, i) =>
                                      i === idx ? { ...r, text: e.target.value } : r
                                    ),
                                  })
                                }
                                placeholder="Procedure, vaccine, or note..."
                                className="col-span-6 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomDraft({
                                    ...customDraft,
                                    datedItems: (customDraft.datedItems || []).filter((_, i) => i !== idx),
                                  })
                                }
                                className="col-span-1 p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setCustomDraft({
                                ...customDraft,
                                datedItems: [...(customDraft.datedItems || []), { id: uid("dt"), date: "", text: "" }],
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-semibold cursor-pointer"
                          >
                            <Plus className="h-3 w-3" /> Add dated entry
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => deleteCustomSection(customDraft.id, customDraft.title)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-semibold cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete section
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={saveInlineCustomSection}
                            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* ===== ADD SECTION PICKER MODAL ===== */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-[100060] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full max-w-xl rounded-3xl bg-slate-950 border border-slate-800 p-5 space-y-4 max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-blue-400" /> Add Snapshot Section
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {hiddenBuiltIns.length > 0 && (
              <div className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Hidden Built-In Sections
                </div>
                <div className="flex flex-wrap gap-2">
                  {hiddenBuiltIns.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        toggleSectionVisibility(h)
                        setShowAddModal(false)
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-xs font-bold text-blue-200 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> {h.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Ready-Made Medical Sections
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {READY_MADE_SECTION_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() =>
                      addCustomOrPresetSection({
                        id: uid("sec"),
                        title: p.title,
                        format: p.format,
                        icon: p.icon,
                        color: p.color,
                        text: "",
                        checklist: p.format === "checklist" ? [{ id: uid("chk"), text: "", checked: false }] : [],
                        rows:
                          p.format === "label-value"
                            ? [{ id: uid("row"), label: p.sampleLabel || "", value: "" }]
                            : [],
                        datedItems: p.format === "dated-list" ? [{ id: uid("dt"), date: "", text: "" }] : [],
                      })
                    }
                    className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <span className={`p-1.5 rounded-lg border ${SNAPSHOT_COLOR_MAP[p.color].badge}`}>
                      {renderSectionIcon(p.icon, "h-3.5 w-3.5")}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{p.title}</div>
                      <div className="text-[10px] text-slate-400 capitalize">{p.format.replace("-", " ")}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-800 text-xs">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Blank Custom Section
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={blankTitle}
                  onChange={(e) => setBlankTitle(e.target.value)}
                  placeholder="Section title..."
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
                <SmartSelect
                  compact
                  fieldKey="snapshot_custom_format"
                  value={blankFormat}
                  onChange={(v) =>
                    setBlankFormat(
                      (["free-text", "checklist", "label-value", "dated-list"].includes(v)
                        ? v
                        : "free-text") as SnapshotCustomFormat
                    )
                  }
                  defaults={[
                    { value: "free-text", label: "Free text" },
                    { value: "checklist", label: "Checklist" },
                    { value: "label-value", label: "Label / value rows" },
                    { value: "dated-list", label: "Dated list (sorted)" },
                  ]}
                />
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {SNAPSHOT_COLOR_PALETTE.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setBlankColor(c.key)}
                      className={`h-5 w-5 rounded-full ${c.dot} cursor-pointer ${
                        blankColor === c.key ? "ring-2 ring-white ring-offset-2 ring-offset-slate-950" : "opacity-60"
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!blankTitle.trim()) {
                      toast.error("Please enter a section title.")
                      return
                    }
                    addCustomOrPresetSection({
                      id: uid("sec"),
                      title: blankTitle.trim(),
                      format: blankFormat,
                      icon: blankIcon,
                      color: blankColor,
                      text: "",
                      checklist: blankFormat === "checklist" ? [{ id: uid("chk"), text: "", checked: false }] : [],
                      rows: blankFormat === "label-value" ? [{ id: uid("row"), label: "", value: "" }] : [],
                      datedItems: blankFormat === "dated-list" ? [{ id: uid("dt"), date: "", text: "" }] : [],
                    })
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                >
                  Create Custom Section
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== CUSTOMIZE DRAWER / MODAL (DRAG & DROP + ARROWS + VISIT MODE + RESET) ===== */}
      {showCustomizeModal && (
        <div
          className="fixed inset-0 z-[100060] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCustomizeModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-slate-950 border border-slate-800 p-5 space-y-4 max-h-[88vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Settings className="h-4 w-4 text-blue-400" /> Customize Snapshot Layout
                </h3>
                <p className="text-[11px] text-slate-400">
                  Drag handles or use arrows to reorder. Toggle visibility and Visit Mode &amp; PDF inclusion.
                </p>
              </div>
              <button type="button" onClick={() => setShowCustomizeModal(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={layout.sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                  {layout.sections.map((item, idx) => (
                    <SortableCustomizeRow
                      key={item.id}
                      item={item}
                      index={idx}
                      total={layout.sections.length}
                      onMoveUp={() => moveSectionByDelta(idx, -1)}
                      onMoveDown={() => moveSectionByDelta(idx, 1)}
                      onToggleVisible={() => toggleSectionVisibility(item)}
                      onToggleVisitMode={() => toggleSectionVisitMode(item.id)}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  if (!confirm("Reset section order and visibility to defaults? Custom sections will be kept.")) return
                  const reset = normalizeSnapshotLayout(createDefaultSnapshotLayout(), customSections)
                  reset.profileLists = layout.profileLists
                  setLayout(reset)
                  schedulePersistLayout(reset)
                  toast.success("Reset to default layout")
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset to default
              </button>
              <button
                type="button"
                onClick={() => setShowCustomizeModal(false)}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" /> Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function CustomSectionReadView({
  section,
  onToggleCheck,
  readOnly = false,
}: {
  section: SnapshotCustomSection
  onToggleCheck?: (id: string) => void
  readOnly?: boolean
}) {
  if (section.format === "free-text") {
    return section.text?.trim() ? (
      <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">{section.text}</p>
    ) : (
      <p className="text-slate-500 italic">No notes added yet.</p>
    )
  }

  if (section.format === "checklist") {
    const items = (section.checklist || []).filter((r) => r.text.trim())
    if (items.length === 0) return <p className="text-slate-500 italic">No checklist items yet.</p>
    return (
      <div className="space-y-1.5">
        {items.map((r) => (
          <div
            key={r.id}
            onClick={() => !readOnly && onToggleCheck?.(r.id)}
            className={`flex items-center gap-2 ${readOnly ? "" : "cursor-pointer hover:text-white"}`}
          >
            {r.checked ? (
              <CheckSquare className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <Square className="h-4 w-4 text-slate-500 shrink-0" />
            )}
            <span className={r.checked ? "line-through text-slate-500" : "text-slate-200"}>{r.text}</span>
          </div>
        ))}
      </div>
    )
  }

  if (section.format === "label-value") {
    const rows = (section.rows || []).filter((r) => r.label.trim() || r.value.trim())
    if (rows.length === 0) return <p className="text-slate-500 italic">No entries yet.</p>
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {rows.map((r) => (
          <div key={r.id} className="p-2 rounded-xl bg-slate-900 border border-slate-800">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">{r.label}</span>
            <span className="text-slate-100 font-semibold">{r.value || "—"}</span>
          </div>
        ))}
      </div>
    )
  }

  if (section.format === "dated-list") {
    const items = [...(section.datedItems || [])]
      .filter((d) => d.text.trim())
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    if (items.length === 0) return <p className="text-slate-500 italic">No dated entries yet.</p>
    return (
      <div className="space-y-1.5">
        {items.map((d) => (
          <div key={d.id} className="p-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
            <span className="text-slate-100 font-medium">{d.text}</span>
            <span className="text-[11px] font-semibold text-slate-400 shrink-0">
              {d.date ? formatDateOnly(d.date) : "No date"}
            </span>
          </div>
        ))}
      </div>
    )
  }

  return null
}

// ==============================================================================
// READ-ONLY VISIT MODE & PDF RENDERER (same sections, same order, all expanded)
// ==============================================================================

export function SnapshotVisitModeCustomSections({
  profile,
}: {
  profile: HealthProfile
}) {
  const customSections = Array.isArray(profile.custom_sections) ? profile.custom_sections : []
  const layout = normalizeSnapshotLayout(profile.snapshot_layout, customSections)
  const customById = new Map(customSections.map((c) => [c.id, c]))

  const visitCustomSections = layout.sections.filter(
    (s) => s.kind === "custom" && s.visible && s.showInVisitMode
  )
  if (visitCustomSections.length === 0) return null

  return (
    <div className="space-y-4">
      {visitCustomSections.map((sec) => {
        const custom = customById.get(sec.id)
        if (!custom) return null
        return (
          <section key={sec.id} className="print-section rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-2">
            <h3 className="text-lg font-black uppercase tracking-wider text-white flex items-center gap-2">
              {renderSectionIcon(sec.icon, "h-5 w-5 text-blue-400")}
              <span>{sec.title}</span>
            </h3>
            <div className="text-sm">
              <CustomSectionReadView section={custom} readOnly />
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function SnapshotVisitModeHealthIssues({
  profile,
}: {
  profile: HealthProfile
}) {
  const { user } = useAuth()
  const effectiveUserId = profile.user_id || user?.id || ""
  const { issues } = useHealthIssuesCache(effectiveUserId)
  const [familyHistory, setFamilyHistory] = useState<HealthIssueEntry[]>(() => getCachedFamilyHistory(effectiveUserId) || [])
  const [revealPrivate, setRevealPrivate] = useState(false)

  useEffect(() => {
    if (!effectiveUserId) return
    let mounted = true
    fetchFamilyHistoryEntries(effectiveUserId).then((rows) => {
      if (mounted) setFamilyHistory(rows)
    })
    return () => {
      mounted = false
    }
  }, [effectiveUserId])

  const layout = normalizeSnapshotLayout(profile.snapshot_layout, profile.custom_sections || [])
  const showIssues = layout.sections.some((s) => s.id === "active_issues" && s.visible && s.showInVisitMode)
  const showFamily = layout.sections.some((s) => s.id === "family_history" && s.visible && s.showInVisitMode)
  const activeIssues = issues.filter((i) => i.status !== "Resolved")

  return (
    <div className="space-y-4">
      {showIssues && activeIssues.length > 0 && (
        <section className="print-section rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-black uppercase tracking-wider text-rose-300 flex items-center gap-2">
              {renderSectionIcon("activity", "h-5 w-5 text-rose-400")}
              <span>{HEALTH_LABELS.SNAPSHOT_ACTIVE_ISSUES}</span>
            </h3>
            {activeIssues.some((i) => i.private) && (
              <button
                type="button"
                onClick={() => setRevealPrivate((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs font-bold text-amber-300 cursor-pointer"
              >
                {revealPrivate ? "Hide private details" : "Reveal private details"}
              </button>
            )}
          </div>
          <div className="space-y-3">
            {activeIssues.map((iss) => {
              const hidden = iss.private && !revealPrivate
              return (
                <div key={iss.id} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-black text-white">{hidden ? "Private Health Issue" : iss.title}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${ISSUE_STATUS_STYLES[iss.status] || "bg-white/10 text-gray-200 border-white/15"}`}>
                      {iss.status}
                    </span>
                    <span className="text-xs font-bold text-rose-300">Severity {iss.severity}/10</span>
                    <span className="text-xs text-slate-400">{formatIssueSince(iss)}</span>
                  </div>
                  {!hidden && iss.summary && (
                    <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">{iss.summary}</p>
                  )}
                  {!hidden && iss.next_step && (
                    <p className="text-xs text-cyan-300 font-semibold">Next step: {iss.next_step}</p>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {showFamily && familyHistory.length > 0 && (
        <section className="print-section rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-2">
          <h3 className="text-lg font-black uppercase tracking-wider text-teal-300 flex items-center gap-2">
            {renderSectionIcon("users", "h-5 w-5 text-teal-400")}
            <span>{HEALTH_LABELS.SNAPSHOT_FAMILY_HISTORY}</span>
          </h3>
          <ul className="space-y-1 text-sm text-slate-200">
            {familyHistory.map((fh) => (
              <li key={fh.id}>
                <strong className="text-teal-300">{fh.data?.relative}:</strong> {fh.data?.condition}
                {fh.data?.age_at_diagnosis ? ` (age ${fh.data.age_at_diagnosis})` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
