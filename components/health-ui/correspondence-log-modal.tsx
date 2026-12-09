"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import {
  X,
  Plus,
  Phone,
  MessageSquare,
  Search,
  Star,
  Edit3,
  Copy,
  Trash2,
  Download,
  Printer,
  Check,
  Clock,
  Calendar as CalendarIcon,
  Link2,
  AlertCircle,
  ArrowUpRight,
  ArrowDownLeft,
  Sparkles,
  Tag,
  CornerDownRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  GitBranch,
  SlidersHorizontal,
  ChevronsUpDown,
  ChevronsDownUp,
} from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "./health-tooltip"
import { ArchiveActionButton, ShowArchivedToggle } from "./health-archive-controls"
import { countArchivedRecords, isRecordArchived, useShowArchived } from "@/lib/health-archive"
import { VoiceInputButton } from "./voice-input-button"
import { HealthIssueMultiSelect, HealthIssueChips, useHealthIssuesCache } from "./health-issue-picker"
import { upsertSharedHealthRecord, removeSharedHealthRecord } from "@/lib/health-store"
import {
  CORRESPONDENCE_CATEGORIES,
  CORRESPONDENCE_METHODS,
  CORRESPONDENCE_QUICK_TEMPLATES,
  CORRESPONDENCE_ROLES,
  FOLLOW_UP_STATUSES,
  REQUEST_ITEM_STATUSES,
  buildCorrespondencePayload,
  exportCorrespondenceCsv,
  extractCorrespondenceEntries,
  extractLinkableRecords,
  formatLocalDateTimeStamp,
  formatLocalMmDdYyyy,
  formatTime12h,
  getLocalNowTime,
  getLocalTodayIso,
  getOpenFollowUps,
  getThreadRootId,
  isEntryOpenFollowUp,
  printCorrespondenceReport,
  type CorrespondenceDirection,
  type CorrespondenceEntry,
  type CorrespondenceFollowUpStatus,
  type CorrespondenceLinkedRecord,
  type CorrespondenceMethod,
  type CorrespondenceOwedBy,
  type CorrespondencePersonRole,
  type CorrespondenceQuickTemplate,
  type CorrespondenceRequestItem,
  type CorrespondenceRequestStatus,
} from "@/lib/correspondence-utils"

export interface CorrespondenceProviderRef {
  id: string
  name: string
  type: "doctor" | "facility"
  phone?: string
}

interface CorrespondenceLogModalProps {
  isOpen: boolean
  onClose: () => void
  mode: "provider" | "master"
  provider?: CorrespondenceProviderRef | null
  initialOpenForm?: boolean
  initialHighlightId?: string | null
  records: any[]
  doctors: any[]
  facilities: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
}

const EXPAND_PREF_KEY = "slh_corr_expand_all_v1"
const PAGE_SIZE = 25

function getLocalDateDaysAgoIso(daysAgo: number): string {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

function getLocalYearStartIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-01-01`
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

function getMonthGroup(isoDate?: string): { key: string; label: string } {
  const m = String(isoDate || "").trim().match(/^(\d{4})-(\d{2})/)
  if (!m) return { key: "unknown", label: "Undated" }
  const year = m[1]
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1))
  return { key: `${year}-${m[2]}`, label: `${MONTH_NAMES[monthIdx]} ${year}` }
}

function MmDdYyyyFilterDate({
  label,
  value,
  onChange,
  tooltip,
}: {
  label: string
  value: string
  onChange: (iso: string) => void
  tooltip: string
}) {
  const nativeRef = useRef<HTMLInputElement>(null)
  const display = value ? formatLocalMmDdYyyy(value) : ""
  return (
    <div className="min-w-0">
      <HealthTooltip content={tooltip}>
        <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
          {label}
        </label>
      </HealthTooltip>
      <div className="relative flex items-center">
        <input
          type="text"
          readOnly
          value={display}
          placeholder="MM-DD-YYYY"
          aria-label={`${label} date (MM-DD-YYYY)`}
          onClick={() => {
            const el = nativeRef.current
            if (!el) return
            if (typeof (el as any).showPicker === "function") {
              try { (el as any).showPicker() } catch { el.focus() }
            } else {
              el.focus()
            }
          }}
          className="w-full h-8 pl-2.5 pr-12 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white placeholder-gray-500 cursor-pointer"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={`Clear ${label} date`}
            className="absolute right-7 text-gray-400 hover:text-white p-0.5 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            const el = nativeRef.current
            if (!el) return
            if (typeof (el as any).showPicker === "function") {
              try { (el as any).showPicker() } catch { el.focus() }
            } else {
              el.focus()
            }
          }}
          aria-label={`Pick ${label} date`}
          className="absolute right-1.5 text-gray-400 hover:text-cyan-300 p-0.5 cursor-pointer"
        >
          <CalendarIcon className="h-3.5 w-3.5" />
        </button>
        <input
          ref={nativeRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="sr-only"
          style={{ colorScheme: "dark" }}
        />
      </div>
    </div>
  )
}

const makeBlankForm = (provider?: CorrespondenceProviderRef | null) => ({
  subject: "",
  date: getLocalTodayIso(),
  time: getLocalNowTime(),
  direction: "outbound" as CorrespondenceDirection,
  method: "Phone call" as CorrespondenceMethod,
  providerId: provider?.id || "",
  providerName: provider?.name || "",
  providerType: (provider?.type || "doctor") as "doctor" | "facility",
  personName: "",
  personRole: "Secretary/Front desk" as CorrespondencePersonRole,
  category: "Appointment/scheduling",
  summary: "",
  whatIAskedFor: "",
  whatTheyToldMe: "",
  outcome: "",
  requests: [] as CorrespondenceRequestItem[],
  followUpNeeded: false,
  followUpDate: "",
  followUpStatus: "Open" as CorrespondenceFollowUpStatus,
  followUpOwedBy: "me" as CorrespondenceOwedBy,
  referenceNumber: "",
  callbackPhone: provider?.phone || "",
  duration: "",
  healthIssueIds: [] as string[],
  linkedRecords: [] as CorrespondenceLinkedRecord[],
  tags: [] as string[],
  important: false,
  replyToId: "",
  createdAtMeta: "",
})

export function CorrespondenceLogModal({
  isOpen,
  onClose,
  mode,
  provider = null,
  initialOpenForm = false,
  initialHighlightId = null,
  records,
  doctors,
  facilities,
  addItem,
  updateItem,
  deleteItem,
}: CorrespondenceLogModalProps) {
  const router = useRouter()
  const { issues: healthIssues } = useHealthIssuesCache()

  // Filters & sort
  const [search, setSearch] = useState("")
  const [providerFilter, setProviderFilter] = useState("all")
  const [methodFilter, setMethodFilter] = useState("all")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [directionFilter, setDirectionFilter] = useState("all")
  const [followUpFilter, setFollowUpFilter] = useState("all")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [quickRange, setQuickRange] = useState<"all" | "30d" | "90d" | "year" | "custom">("all")
  const [sortBy, setSortBy] = useState<"date_desc" | "date_asc" | "subject" | "followup" | "starred" | "provider">("date_desc")
  const [groupBy, setGroupBy] = useState<"month" | "provider" | "topic" | "none">("month")
  const [groupAsThreads, setGroupAsThreads] = useState(false)
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({})
  const [expandAllMode, setExpandAllMode] = useState<"collapsed" | "expanded">(() => {
    if (typeof window === "undefined") return "collapsed"
    try {
      return localStorage.getItem(EXPAND_PREF_KEY) === "expanded" ? "expanded" : "collapsed"
    } catch {
      return "collapsed"
    }
  })
  const [rowExpandOverrides, setRowExpandOverrides] = useState<Record<string, boolean>>({})
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [openFollowUpsCollapsed, setOpenFollowUpsCollapsed] = useState(false)
  const [showAllOpenFollowUps, setShowAllOpenFollowUps] = useState(false)
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(initialHighlightId)

  // Compact Filters panel (desktop anchored popover / mobile bottom sheet)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterAnchorRef = useRef<HTMLButtonElement>(null)
  const filtersPanelRef = useRef<HTMLDivElement>(null)
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null)

  // Form state
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingOriginalSnap, setEditingOriginalSnap] = useState<{
    date: string
    time: string
    direction: CorrespondenceDirection
    entry: CorrespondenceEntry
  } | null>(null)
  const [closeOutPrompt, setCloseOutPrompt] = useState<{ original: CorrespondenceEntry } | null>(null)
  const [form, setForm] = useState(() => makeBlankForm(provider))
  const [customCategory, setCustomCategory] = useState("")
  const [newRequestText, setNewRequestText] = useState("")
  const [newRequestStatus, setNewRequestStatus] = useState<CorrespondenceRequestStatus>("Requested")
  const [tagDraft, setTagDraft] = useState("")
  const [linkSearch, setLinkSearch] = useState("")
  const [showLinkPicker, setShowLinkPicker] = useState(false)
  const [saving, setSaving] = useState(false)

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const showFormRef = useRef(showForm)
  showFormRef.current = showForm
  const filtersOpenRef = useRef(filtersOpen)
  filtersOpenRef.current = filtersOpen

  // Reset UI state ONLY when opening or switching provider/mode
  useEffect(() => {
    if (!isOpen) return
    setSearch("")
    setProviderFilter("all")
    setMethodFilter("all")
    setCategoryFilter("all")
    setDirectionFilter("all")
    setFollowUpFilter("all")
    setDateFrom("")
    setDateTo("")
    setQuickRange("all")
    setSortBy("date_desc")
    setGroupBy("month")
    setGroupAsThreads(false)
    setFiltersOpen(false)
    setExpandedThreads({})
    setRowExpandOverrides({})
    setCollapsedGroups({})
    setVisibleCount(PAGE_SIZE)
    setOpenFollowUpsCollapsed(false)
    setShowAllOpenFollowUps(false)
    setActiveHighlightId(initialHighlightId)
    setEditingId(null)
    setEditingOriginalSnap(null)
    setCloseOutPrompt(null)
    setCustomCategory("")
    setNewRequestText("")
    setTagDraft("")
    setLinkSearch("")
    setShowLinkPicker(false)
    setForm(makeBlankForm(provider))
    setShowForm(Boolean(initialOpenForm))

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (filtersOpenRef.current) {
          setFiltersOpen(false)
          return
        }
        if (!showFormRef.current) onCloseRef.current()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen, mode, provider?.id, initialOpenForm])

  // Reset paging whenever filters, search, sort, or grouping change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [search, providerFilter, methodFilter, categoryFilter, directionFilter, followUpFilter, dateFrom, dateTo, sortBy, groupBy, groupAsThreads])

  // Position desktop Filters popover clamped with 8px viewport margin, or bottom sheet on phone (<640px)
  useEffect(() => {
    if (!filtersOpen) return
    const updatePosition = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const mobile = vw < 640
      setIsMobileViewport(mobile)
      if (mobile) {
        setPopoverPos(null)
        return
      }
      const anchor = filterAnchorRef.current
      if (!anchor) return
      const rect = anchor.getBoundingClientRect()
      const margin = 8
      const width = Math.min(420, vw - margin * 2)
      let left = rect.right - width
      if (left < margin) left = margin
      if (left + width > vw - margin) left = Math.max(margin, vw - margin - width)
      const spaceBelow = vh - rect.bottom - margin - 6
      const spaceAbove = rect.top - margin - 6
      const openAbove = spaceBelow < 280 && spaceAbove > spaceBelow
      const avail = openAbove ? spaceAbove : spaceBelow
      const maxHeight = Math.max(200, Math.min(Math.floor(vh * 0.7), Math.floor(avail)))
      const top = openAbove
        ? Math.max(margin, rect.top - 6 - maxHeight)
        : Math.min(vh - margin - maxHeight, rect.bottom + 6)
      setPopoverPos({ top, left, width, maxHeight })
    }
    updatePosition()
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (filtersPanelRef.current?.contains(target)) return
      if (filterAnchorRef.current?.contains(target)) return
      setFiltersOpen(false)
    }
    window.addEventListener("resize", updatePosition, { passive: true })
    window.addEventListener("orientationchange", updatePosition, { passive: true })
    window.addEventListener("scroll", updatePosition, { capture: true, passive: true })
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown, { passive: true })
    return () => {
      window.removeEventListener("resize", updatePosition)
      window.removeEventListener("orientationchange", updatePosition)
      window.removeEventListener("scroll", updatePosition, { capture: true })
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
    }
  }, [filtersOpen])

  const allProviders = useMemo<CorrespondenceProviderRef[]>(() => {
    const out: CorrespondenceProviderRef[] = []
    for (const d of doctors || []) {
      out.push({ id: String(d.id), name: String(d.title || "Doctor"), type: "doctor", phone: d.item_metadata?.phone || "" })
    }
    for (const f of facilities || []) {
      out.push({ id: String(f.id), name: String(f.title || "Facility"), type: "facility", phone: f.item_metadata?.phone || "" })
    }
    return out.sort((a, b) => a.name.localeCompare(b.name))
  }, [doctors, facilities])

  const allEntries = useMemo(() => extractCorrespondenceEntries(records), [records])

  const scopedEntries = useMemo(() => {
    if (mode === "master" || !provider) return allEntries
    const norm = provider.name.trim().toLowerCase()
    return allEntries.filter(
      (e) => e.providerId === provider.id || (norm && e.providerName.trim().toLowerCase() === norm)
    )
  }, [allEntries, mode, provider])

  const openFollowUps = useMemo(() => getOpenFollowUps(scopedEntries), [scopedEntries])

  const linkableRecords = useMemo(() => extractLinkableRecords(records), [records])

  const filteredLinkableRecords = useMemo(() => {
    const q = linkSearch.trim().toLowerCase()
    if (!q) return linkableRecords.slice(0, 40)
    return linkableRecords
      .filter((r) => r.title.toLowerCase().includes(q) || r.kind.toLowerCase().includes(q))
      .slice(0, 40)
  }, [linkableRecords, linkSearch])

  const allCategoriesInData = useMemo(() => {
    const set = new Set<string>(CORRESPONDENCE_CATEGORIES)
    for (const e of scopedEntries) if (e.category) set.add(e.category)
    return Array.from(set)
  }, [scopedEntries])

  const { showArchived: showArchivedCorr, setShowArchived: setShowArchivedCorr } = useShowArchived("correspondence")

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    return scopedEntries
      .filter((e) => {
        if (!showArchivedCorr && isRecordArchived(e.rawRecord || e)) return false
        if (mode === "master" && providerFilter !== "all" && e.providerId !== providerFilter && e.providerName !== providerFilter) return false
        if (methodFilter !== "all" && e.method !== methodFilter) return false
        if (categoryFilter !== "all" && e.category !== categoryFilter) return false
        if (directionFilter !== "all" && e.direction !== directionFilter) return false
        if (followUpFilter === "open" && !isEntryOpenFollowUp(e)) return false
        if (followUpFilter === "waiting" && !(e.followUpNeeded && e.followUpStatus === "Waiting on them")) return false
        if (followUpFilter === "done" && !(e.followUpNeeded && e.followUpStatus === "Done")) return false
        if (dateFrom && e.date < dateFrom) return false
        if (dateTo && e.date > dateTo) return false
        if (!q) return true
        return (
          e.subject.toLowerCase().includes(q) ||
          e.summary.toLowerCase().includes(q) ||
          e.personName.toLowerCase().includes(q) ||
          e.providerName.toLowerCase().includes(q) ||
          e.whatIAskedFor.toLowerCase().includes(q) ||
          e.whatTheyToldMe.toLowerCase().includes(q) ||
          e.outcome.toLowerCase().includes(q) ||
          e.requests.some((r) => r.text.toLowerCase().includes(q)) ||
          e.tags.some((t) => t.toLowerCase().includes(q))
        )
      })
      .sort((a, b) => {
        if (sortBy === "date_asc") return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
        if (sortBy === "subject") return a.subject.localeCompare(b.subject)
        if (sortBy === "provider") return a.providerName.localeCompare(b.providerName) || b.date.localeCompare(a.date)
        if (sortBy === "starred") {
          if (a.important !== b.important) return a.important ? -1 : 1
          return `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
        }
        if (sortBy === "followup") {
          const fa = a.followUpNeeded ? a.followUpDate || "9999-12-31" : "9999-12-32"
          const fb = b.followUpNeeded ? b.followUpDate || "9999-12-31" : "9999-12-32"
          return fa.localeCompare(fb)
        }
        return `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
      })
  }, [scopedEntries, showArchivedCorr, mode, providerFilter, methodFilter, categoryFilter, directionFilter, followUpFilter, dateFrom, dateTo, search, sortBy])

  const entryById = useMemo(() => {
    const map = new Map<string, CorrespondenceEntry>()
    for (const e of allEntries) map.set(e.id, e)
    return map
  }, [allEntries])

  const threadMembersByRootId = useMemo(() => {
    const map = new Map<string, CorrespondenceEntry[]>()
    for (const e of allEntries) {
      const rootId = getThreadRootId(e, entryById)
      const list = map.get(rootId) || []
      list.push(e)
      map.set(rootId, list)
    }
    for (const list of map.values()) {
      list.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
    }
    return map
  }, [allEntries, entryById])

  const sameProviderEarlierEntries = useMemo(() => {
    const pid = form.providerId
    const pname = form.providerName.trim().toLowerCase()
    if (!pid && !pname) return []
    return allEntries.filter((e) => {
      if (editingId && e.id === editingId) return false
      if (pid && e.providerId === pid) return true
      if (pname && e.providerName.trim().toLowerCase() === pname) return true
      return false
    })
  }, [allEntries, form.providerId, form.providerName, editingId])

  const visibleListEntries = useMemo(() => {
    if (!groupAsThreads) return filteredEntries
    const visibleIds = new Set(filteredEntries.map((e) => e.id))
    return filteredEntries.filter((e) => {
      if (!e.replyToId) return true
      const rootId = getThreadRootId(e, entryById)
      if (rootId === e.id) return true
      return !visibleIds.has(rootId)
    })
  }, [filteredEntries, groupAsThreads, entryById])

  const unlinkedAvailableRecords = useMemo(() => {
    const linkedIds = new Set(form.linkedRecords.map((l) => l.id))
    return filteredLinkableRecords.filter((rec) => !linkedIds.has(rec.id))
  }, [filteredLinkableRecords, form.linkedRecords])

  const newestVisibleId = visibleListEntries.length > 0 ? visibleListEntries[0].id : null

  const pagedEntries = useMemo(
    () => visibleListEntries.slice(0, visibleCount),
    [visibleListEntries, visibleCount]
  )

  const groupedEntries = useMemo(() => {
    const effectiveGroupBy = mode === "master" ? groupBy : "month"
    if (effectiveGroupBy === "none") {
      return [{ key: "all", label: "", items: pagedEntries, totalInGroup: visibleListEntries.length }]
    }
    const totalCounts = new Map<string, number>()
    const groupKeyFor = (e: CorrespondenceEntry) => {
      if (effectiveGroupBy === "provider") {
        const label = e.providerName || "Unknown provider"
        return { key: `prov-${label.toLowerCase()}`, label }
      }
      if (effectiveGroupBy === "topic") {
        const label = e.category || "Other"
        return { key: `topic-${label.toLowerCase()}`, label }
      }
      return getMonthGroup(e.date)
    }
    for (const e of visibleListEntries) {
      const { key } = groupKeyFor(e)
      totalCounts.set(key, (totalCounts.get(key) || 0) + 1)
    }
    const groups: Array<{ key: string; label: string; items: CorrespondenceEntry[]; totalInGroup: number }> = []
    const byKey = new Map<string, { key: string; label: string; items: CorrespondenceEntry[]; totalInGroup: number }>()
    for (const e of pagedEntries) {
      const { key, label } = groupKeyFor(e)
      let grp = byKey.get(key)
      if (!grp) {
        grp = { key, label, items: [], totalInGroup: totalCounts.get(key) || 0 }
        byKey.set(key, grp)
        groups.push(grp)
      }
      grp.items.push(e)
    }
    return groups
  }, [pagedEntries, visibleListEntries, groupBy, mode])

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ id: string; label: string; onRemove: () => void }> = []
    if (mode === "master" && providerFilter !== "all") {
      const provName = allProviders.find((p) => p.id === providerFilter)?.name || providerFilter
      chips.push({ id: "provider", label: provName, onRemove: () => setProviderFilter("all") })
    }
    if (methodFilter !== "all") {
      chips.push({ id: "method", label: methodFilter, onRemove: () => setMethodFilter("all") })
    }
    if (categoryFilter !== "all") {
      chips.push({ id: "category", label: categoryFilter, onRemove: () => setCategoryFilter("all") })
    }
    if (directionFilter !== "all") {
      chips.push({
        id: "direction",
        label: directionFilter === "outbound" ? "I contacted them" : "They contacted me",
        onRemove: () => setDirectionFilter("all"),
      })
    }
    if (followUpFilter !== "all") {
      const lbl =
        followUpFilter === "open"
          ? "Open follow-ups"
          : followUpFilter === "waiting"
            ? "Waiting on them"
            : "Follow-up Done"
      chips.push({ id: "followup", label: lbl, onRemove: () => setFollowUpFilter("all") })
    }
    if (quickRange === "30d") {
      chips.push({
        id: "range",
        label: "Last 30 days",
        onRemove: () => { setQuickRange("all"); setDateFrom(""); setDateTo("") },
      })
    } else if (quickRange === "90d") {
      chips.push({
        id: "range",
        label: "Last 90 days",
        onRemove: () => { setQuickRange("all"); setDateFrom(""); setDateTo("") },
      })
    } else if (quickRange === "year") {
      chips.push({
        id: "range",
        label: "This year",
        onRemove: () => { setQuickRange("all"); setDateFrom(""); setDateTo("") },
      })
    } else {
      if (dateFrom) {
        chips.push({
          id: "from",
          label: `From ${formatLocalMmDdYyyy(dateFrom)}`,
          onRemove: () => { setDateFrom(""); setQuickRange(dateTo ? "custom" : "all") },
        })
      }
      if (dateTo) {
        chips.push({
          id: "to",
          label: `To ${formatLocalMmDdYyyy(dateTo)}`,
          onRemove: () => { setDateTo(""); setQuickRange(dateFrom ? "custom" : "all") },
        })
      }
    }
    if (sortBy !== "date_desc") {
      const sortLabels: Record<string, string> = {
        date_asc: "Oldest first",
        followup: "Follow-up due soonest",
        subject: "Subject A–Z",
        starred: "Starred first",
        provider: "Provider A–Z",
      }
      chips.push({ id: "sort", label: `Sort: ${sortLabels[sortBy] || sortBy}`, onRemove: () => setSortBy("date_desc") })
    }
    if (mode === "master" && groupBy !== "month") {
      const groupLabels: Record<string, string> = { provider: "Group: Provider", topic: "Group: Topic", none: "No grouping" }
      chips.push({ id: "group", label: groupLabels[groupBy] || groupBy, onRemove: () => setGroupBy("month") })
    }
    return chips
  }, [mode, providerFilter, allProviders, methodFilter, categoryFilter, directionFilter, followUpFilter, quickRange, dateFrom, dateTo, sortBy, groupBy])

  if (!isOpen || typeof document === "undefined") return null

  const applyQuickRange = (range: "all" | "30d" | "90d" | "year") => {
    setQuickRange(range)
    if (range === "all") {
      setDateFrom("")
      setDateTo("")
    } else if (range === "30d") {
      setDateFrom(getLocalDateDaysAgoIso(30))
      setDateTo(getLocalTodayIso())
    } else if (range === "90d") {
      setDateFrom(getLocalDateDaysAgoIso(90))
      setDateTo(getLocalTodayIso())
    } else if (range === "year") {
      setDateFrom(getLocalYearStartIso())
      setDateTo(getLocalTodayIso())
    }
  }

  const clearAllFilters = () => {
    setProviderFilter("all")
    setMethodFilter("all")
    setCategoryFilter("all")
    setDirectionFilter("all")
    setFollowUpFilter("all")
    setDateFrom("")
    setDateTo("")
    setQuickRange("all")
    setSortBy("date_desc")
    setGroupBy("month")
  }

  const toggleExpandAll = () => {
    const next = expandAllMode === "expanded" ? "collapsed" : "expanded"
    setExpandAllMode(next)
    setRowExpandOverrides({})
    try {
      localStorage.setItem(EXPAND_PREF_KEY, next)
    } catch {
      // ignore
    }
  }

  const isRowExpanded = (entryId: string) => {
    if (entryId in rowExpandOverrides) return rowExpandOverrides[entryId]
    if (expandAllMode === "expanded") return true
    if (activeHighlightId && entryId === activeHighlightId) return true
    return entryId === newestVisibleId
  }

  const toggleRowExpanded = (entryId: string) => {
    setRowExpandOverrides((prev) => ({ ...prev, [entryId]: !isRowExpanded(entryId) }))
  }

  const applyTemplate = (tpl: CorrespondenceQuickTemplate) => {
    setForm((prev) => ({
      ...prev,
      direction: tpl.direction,
      method: tpl.method,
      category: tpl.category,
      subject: prev.subject || tpl.subject,
      followUpNeeded: tpl.followUpNeeded,
      followUpOwedBy: tpl.followUpOwedBy,
      requests:
        tpl.sampleRequests && prev.requests.length === 0
          ? tpl.sampleRequests.map((text, idx) => ({
              id: `req-${Date.now()}-${idx}`,
              text,
              status: "Requested" as CorrespondenceRequestStatus,
            }))
          : prev.requests,
    }))
  }

  const openNewForm = () => {
    setEditingId(null)
    setEditingOriginalSnap(null)
    setCustomCategory("")
    setNewRequestText("")
    setTagDraft("")
    setLinkSearch("")
    setShowLinkPicker(false)
    setForm(makeBlankForm(provider))
    setShowForm(true)
  }

  const openFollowUpForm = (original: CorrespondenceEntry) => {
    const isBuiltInCat = (CORRESPONDENCE_CATEGORIES as readonly string[]).includes(original.category)
    const reSubject = original.subject.trim().toLowerCase().startsWith("re:")
      ? original.subject.trim()
      : `Re: ${original.subject.trim()}`
    setEditingId(null)
    setEditingOriginalSnap(null)
    setCustomCategory(isBuiltInCat ? "" : original.category)
    setNewRequestText("")
    setTagDraft("")
    setLinkSearch("")
    setShowLinkPicker(false)
    setForm({
      subject: reSubject,
      date: getLocalTodayIso(),
      time: getLocalNowTime(),
      direction: original.direction === "outbound" ? "inbound" : "outbound",
      method: original.method,
      providerId: original.providerId,
      providerName: original.providerName,
      providerType: original.providerType,
      personName: original.personName,
      personRole: original.personRole,
      category: isBuiltInCat ? original.category : "__custom__",
      summary: "",
      whatIAskedFor: "",
      whatTheyToldMe: "",
      outcome: "",
      requests: original.requests.map((r, idx) => ({
        ...r,
        id: `req-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      })),
      followUpNeeded: false,
      followUpDate: "",
      followUpStatus: "Open",
      followUpOwedBy: "me",
      referenceNumber: original.referenceNumber,
      callbackPhone: original.callbackPhone,
      duration: "",
      healthIssueIds: [...original.healthIssueIds],
      linkedRecords: [...original.linkedRecords],
      tags: [...original.tags],
      important: false,
      replyToId: original.id,
      createdAtMeta: "",
    })
    setShowForm(true)
  }

  const openEditForm = (entry: CorrespondenceEntry) => {
    const isBuiltInCat = (CORRESPONDENCE_CATEGORIES as readonly string[]).includes(entry.category)
    setEditingId(entry.id)
    setEditingOriginalSnap({
      date: entry.date,
      time: entry.time,
      direction: entry.direction,
      entry,
    })
    setCustomCategory(isBuiltInCat ? "" : entry.category)
    setNewRequestText("")
    setTagDraft("")
    setLinkSearch("")
    setShowLinkPicker(false)
    setForm({
      subject: entry.subject,
      date: entry.date,
      time: entry.time,
      direction: entry.direction,
      method: entry.method,
      providerId: entry.providerId,
      providerName: entry.providerName,
      providerType: entry.providerType,
      personName: entry.personName,
      personRole: entry.personRole,
      category: isBuiltInCat ? entry.category : "__custom__",
      summary: entry.summary,
      whatIAskedFor: entry.whatIAskedFor,
      whatTheyToldMe: entry.whatTheyToldMe,
      outcome: entry.outcome,
      requests: entry.requests.map((r) => ({ ...r })),
      followUpNeeded: entry.followUpNeeded,
      followUpDate: entry.followUpDate,
      followUpStatus: entry.followUpStatus,
      followUpOwedBy: entry.followUpOwedBy,
      referenceNumber: entry.referenceNumber,
      callbackPhone: entry.callbackPhone,
      duration: entry.duration,
      healthIssueIds: [...entry.healthIssueIds],
      linkedRecords: [...entry.linkedRecords],
      tags: [...entry.tags],
      important: entry.important,
      replyToId: entry.replyToId || "",
      createdAtMeta: entry.createdAtMeta || entry.createdAt || "",
    })
    setShowForm(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanSubject = form.subject.trim()
    if (!cleanSubject) {
      toast.error("Please enter a subject.")
      return
    }
    if (!form.summary.trim()) {
      toast.error("Please enter a summary of what was discussed.")
      return
    }
    const resolvedCategory = form.category === "__custom__" ? customCategory.trim() || "Other" : form.category
    const payload = buildCorrespondencePayload({
      ...form,
      subject: cleanSubject,
      category: resolvedCategory,
      followUpDate: form.followUpNeeded ? form.followUpDate : "",
      followUpStatus: form.followUpNeeded ? form.followUpStatus : "Done",
      replyToId: form.replyToId || "",
      createdAtMeta: editingId ? (form.createdAtMeta || new Date().toISOString()) : new Date().toISOString(),
    })

    const replyTarget = !editingId && form.replyToId ? entryById.get(form.replyToId) : undefined

    setSaving(true)
    try {
      if (editingId) {
        await updateItem(editingId, payload)
        upsertSharedHealthRecord({ id: editingId, ...payload })
        toast.success("Correspondence updated")
      } else {
        const created = await addItem(payload)
        if (created?.id) upsertSharedHealthRecord(created)
        toast.success("Correspondence logged")
      }
      setShowForm(false)
      setEditingId(null)
      setEditingOriginalSnap(null)
      if (replyTarget && isEntryOpenFollowUp(replyTarget)) {
        setCloseOutPrompt({ original: replyTarget })
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to save correspondence")
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicate = async (entry: CorrespondenceEntry) => {
    const payload = buildCorrespondencePayload({
      ...entry,
      subject: `${entry.subject} (Copy)`,
      date: getLocalTodayIso(),
      time: getLocalNowTime(),
    })
    try {
      const created = await addItem(payload)
      if (created?.id) upsertSharedHealthRecord(created)
      toast.success("Entry duplicated")
    } catch {
      toast.error("Failed to duplicate entry")
    }
  }

  const handleDelete = async (entry: CorrespondenceEntry) => {
    if (!window.confirm(`Delete correspondence "${entry.subject}"?`)) return
    try {
      await deleteItem(entry.id)
      removeSharedHealthRecord(entry.id)
      toast.success("Correspondence deleted")
    } catch {
      toast.error("Failed to delete entry")
    }
  }

  const handleMarkFollowUpDone = async (entry: CorrespondenceEntry) => {
    const payload = buildCorrespondencePayload({
      ...entry,
      followUpStatus: "Done",
    })
    try {
      await updateItem(entry.id, payload)
      upsertSharedHealthRecord({ id: entry.id, ...payload })
      toast.success("Follow-up marked Done")
    } catch {
      toast.error("Failed to update follow-up")
    }
  }

  const handleReopenFollowUp = async (entry: CorrespondenceEntry) => {
    const payload = buildCorrespondencePayload({
      ...entry,
      followUpNeeded: true,
      followUpStatus: "Open",
    })
    try {
      await updateItem(entry.id, payload)
      upsertSharedHealthRecord({ id: entry.id, ...payload })
      toast.success("Follow-up reopened")
    } catch {
      toast.error("Failed to reopen follow-up")
    }
  }

  const jumpToEntry = (entryId: string) => {
    setActiveHighlightId(entryId)
    setRowExpandOverrides((prev) => ({ ...prev, [entryId]: true }))
    const idx = visibleListEntries.findIndex((e) => e.id === entryId)
    if (idx >= visibleCount) setVisibleCount(idx + PAGE_SIZE)
    setTimeout(() => {
      document.getElementById(`corr-entry-${entryId}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
    }, 50)
  }

  const addRequestItem = () => {
    const text = newRequestText.trim()
    if (!text) return
    setForm((prev) => ({
      ...prev,
      requests: [...prev.requests, { id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, status: newRequestStatus }],
    }))
    setNewRequestText("")
  }

  const addTag = () => {
    const clean = tagDraft.trim()
    if (!clean) return
    if (!form.tags.includes(clean)) {
      setForm((prev) => ({ ...prev, tags: [...prev.tags, clean] }))
    }
    setTagDraft("")
  }

  const toggleLinkedRecord = (rec: CorrespondenceLinkedRecord) => {
    setForm((prev) => {
      const exists = prev.linkedRecords.some((l) => l.id === rec.id)
      return {
        ...prev,
        linkedRecords: exists
          ? prev.linkedRecords.filter((l) => l.id !== rec.id)
          : [...prev.linkedRecords, rec],
      }
    })
  }

  const openLinkedRecord = (link: CorrespondenceLinkedRecord) => {
    onCloseRef.current()
    const tab = link.tab || "overview"
    router.push(`/?page=type-health-records&tab=${encodeURIComponent(tab)}&highlight=${encodeURIComponent(link.id)}`, { scroll: false })
  }

  const modalTitle =
    mode === "provider" && provider
      ? `${provider.name} — Correspondence Log`
      : "Master Correspondence Log"

  return createPortal(
    <div
      className="fixed inset-0 z-[9600] flex items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return
        if (showForm) return
        onCloseRef.current()
      }}
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
    >
      <div
        className="w-full h-full sm:h-auto sm:max-w-5xl sm:max-h-[92vh] bg-[#111827] border-0 sm:border border-white/15 rounded-none sm:rounded-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-white/10 bg-[#0b1120] shrink-0">
          <div className="flex items-center justify-between gap-2 min-w-0 sm:flex-1">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MessageSquare className="h-5 w-5 text-cyan-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] sm:text-base font-bold text-white leading-tight [overflow-wrap:anywhere] sm:truncate">{modalTitle}</h2>
                <p className="text-[11px] text-gray-400">
                  {scopedEntries.length} contact{scopedEntries.length === 1 ? "" : "s"}
                  {openFollowUps.length > 0 ? ` • ${openFollowUps.length} open follow-up${openFollowUps.length === 1 ? "" : "s"}` : ""}
                </p>
              </div>
              <ShowArchivedToggle
                showArchived={showArchivedCorr}
                archivedCount={countArchivedRecords(records.filter((r) => r?.item_metadata?.correspondence || r?.item_metadata?.recordType === "Correspondence"))}
                onToggle={() => setShowArchivedCorr((v) => !v)}
              />
            </div>
            <HealthTooltip content="Close correspondence log">
              <button
                type="button"
                onClick={() => onCloseRef.current()}
                aria-label="Close correspondence log"
                className="sm:hidden h-8 w-8 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </HealthTooltip>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 justify-end">
            <HealthTooltip content="Export visible correspondence entries as CSV">
              <button
                type="button"
                onClick={() => exportCorrespondenceCsv(filteredEntries, mode === "provider" && provider ? `Correspondence_${provider.name.replace(/[^a-z0-9]+/gi, "_")}` : "Master_Correspondence_Log")}
                aria-label="Export CSV"
                className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Print or save PDF of visible correspondence entries">
              <button
                type="button"
                onClick={() => printCorrespondenceReport(filteredEntries, modalTitle)}
                aria-label="Print correspondence log"
                className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Print / PDF</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Log a new call, portal message, email, or visit contact">
              <button
                type="button"
                onClick={openNewForm}
                aria-label="Log contact"
                className="h-8 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log contact</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Close correspondence log">
              <button
                type="button"
                onClick={() => onCloseRef.current()}
                aria-label="Close correspondence log"
                className="hidden sm:inline-flex h-8 w-8 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 space-y-3 min-h-0">
          {/* Open Follow-Ups Section (collapsible, capped to 5 most urgent with Show all) */}
          {openFollowUps.length > 0 && !showForm && (
            <div className="p-3 rounded-xl bg-amber-950/25 border border-amber-500/40 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <HealthTooltip content={openFollowUpsCollapsed ? "Expand Open Follow-Ups" : "Collapse Open Follow-Ups"}>
                  <button
                    type="button"
                    onClick={() => setOpenFollowUpsCollapsed((v) => !v)}
                    className="text-xs font-bold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer hover:text-amber-100"
                  >
                    {openFollowUpsCollapsed ? <ChevronDown className="h-4 w-4 text-amber-400 shrink-0" /> : <ChevronUp className="h-4 w-4 text-amber-400 shrink-0" />}
                    <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>Open Follow-Ups ({openFollowUps.length})</span>
                  </button>
                </HealthTooltip>
                {!openFollowUpsCollapsed && openFollowUps.length > 5 && (
                  <HealthTooltip content={showAllOpenFollowUps ? "Show only the 5 most urgent follow-ups" : "Show all open follow-ups"}>
                    <button
                      type="button"
                      onClick={() => setShowAllOpenFollowUps((v) => !v)}
                      className="text-[11px] font-semibold text-amber-300 hover:text-amber-100 underline cursor-pointer"
                    >
                      {showAllOpenFollowUps ? "Show top 5" : `Show all (${openFollowUps.length})`}
                    </button>
                  </HealthTooltip>
                )}
              </div>
              {!openFollowUpsCollapsed && (
                <div className="space-y-1.5">
                  {(showAllOpenFollowUps ? openFollowUps : openFollowUps.slice(0, 5)).map((fu) => (
                    <div
                      key={`fu-${fu.id}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-black/30 border border-amber-500/25 text-xs"
                    >
                      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <span className="font-semibold text-white">{fu.subject}</span>
                        {mode === "master" && fu.providerName && (
                          <span className="ml-1.5 text-cyan-300">({fu.providerName})</span>
                        )}
                        <div className="sm:inline sm:ml-2 text-[11px] text-amber-200/90 mt-0.5 sm:mt-0">
                          {fu.followUpDate ? `Due ${formatLocalMmDdYyyy(fu.followUpDate)}` : "No date"} · {fu.followUpStatus} · Next: {fu.followUpOwedBy === "me" ? "Me" : "Them"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                        <HealthTooltip content="Mark this follow-up Done">
                          <button
                            type="button"
                            onClick={() => handleMarkFollowUpDone(fu)}
                            className="h-6 px-2 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="h-3 w-3" /> Done
                          </button>
                        </HealthTooltip>
                        <HealthTooltip content="Edit this entry">
                          <button
                            type="button"
                            onClick={() => openEditForm(fu)}
                            className="h-6 px-2 rounded bg-white/10 hover:bg-white/20 text-[11px] text-gray-200 cursor-pointer"
                          >
                            Edit
                          </button>
                        </HealthTooltip>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Add / Edit Form */}
          {showForm && (
            <form onSubmit={handleSave} className="p-3.5 sm:p-4 rounded-xl bg-[#0b1120] border border-cyan-500/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <h3 className="text-sm font-bold text-cyan-300">
                  {editingId ? "Edit Correspondence Entry" : "Log Contact"}
                </h3>
                <button
                  type="button"
                  onClick={() => { setShowForm(false); setEditingId(null) }}
                  className="text-xs text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {/* Quick Templates */}
              {!editingId && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 inline-flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-cyan-400" /> Quick templates:
                  </span>
                  {CORRESPONDENCE_QUICK_TEMPLATES.map((tpl) => (
                    <HealthTooltip key={tpl.id} content={`Prefill form for "${tpl.label}"`}>
                      <button
                        type="button"
                        onClick={() => applyTemplate(tpl)}
                        className="px-2 py-0.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[11px] font-medium cursor-pointer"
                      >
                        {tpl.label}
                      </button>
                    </HealthTooltip>
                  ))}
                </div>
              )}

              {/* Row 1: Date, Time, Direction, Method */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <HealthTooltip content="Date of the call, message, or contact">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Date *</label>
                  </HealthTooltip>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <HealthTooltip content="Time of the contact">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Time *</label>
                  </HealthTooltip>
                  <input
                    type="time"
                    required
                    value={form.time}
                    onChange={(e) => setForm({ ...form, time: e.target.value })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <HealthTooltip content="Whether you reached out to them or they reached out to you">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Direction *</label>
                  </HealthTooltip>
                  <select
                    value={form.direction}
                    onChange={(e) => setForm({ ...form, direction: e.target.value as CorrespondenceDirection })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    <option value="outbound">I contacted them</option>
                    <option value="inbound">They contacted me</option>
                  </select>
                </div>
                <div>
                  <HealthTooltip content="How this contact took place">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Method *</label>
                  </HealthTooltip>
                  <select
                    value={form.method}
                    onChange={(e) => setForm({ ...form, method: e.target.value as CorrespondenceMethod })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {CORRESPONDENCE_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>

              {/* Gentle Edit Safety Hint when Date/Time/Direction changed on an existing entry */}
              {editingId &&
                editingOriginalSnap &&
                (form.date !== editingOriginalSnap.date ||
                  form.time !== editingOriginalSnap.time ||
                  form.direction !== editingOriginalSnap.direction) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-400/35 text-[11px] text-amber-200">
                    <span>
                      To record a new call, use <strong>Log follow-up</strong> instead of changing this entry.
                    </span>
                    <button
                      type="button"
                      onClick={() => openFollowUpForm(editingOriginalSnap.entry)}
                      className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 font-semibold cursor-pointer"
                    >
                      Log follow-up instead
                    </button>
                  </div>
                )}

              {/* Row 2: Provider, Category, Important */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <HealthTooltip content="Doctor or facility this correspondence belongs to">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Provider / facility *</label>
                  </HealthTooltip>
                  <select
                    value={form.providerId}
                    onChange={(e) => {
                      const picked = allProviders.find((p) => p.id === e.target.value)
                      setForm({
                        ...form,
                        providerId: picked?.id || "",
                        providerName: picked?.name || "",
                        providerType: picked?.type || "doctor",
                        callbackPhone: form.callbackPhone || picked?.phone || "",
                      })
                    }}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    <option value="">Select provider…</option>
                    {allProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.type === "facility" ? "Facility" : "Doctor"})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <HealthTooltip content="Topic or category of this call/message">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Category / topic</label>
                  </HealthTooltip>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {CORRESPONDENCE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    <option value="__custom__">Custom…</option>
                  </select>
                  {form.category === "__custom__" && (
                    <input
                      type="text"
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value)}
                      placeholder="Enter custom topic..."
                      className="mt-1 w-full h-8 px-2 rounded bg-[#1e293b] border border-cyan-500/40 text-xs text-white"
                    />
                  )}
                </div>
                <HealthTooltip content="Star important calls or decisions so they stand out">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, important: !form.important })}
                    aria-pressed={form.important}
                    className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      form.important
                        ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                        : "bg-white/5 border-white/10 text-gray-300 hover:bg-white/10"
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${form.important ? "fill-amber-400 text-amber-400" : ""}`} />
                    <span>{form.important ? "Important" : "Mark important"}</span>
                  </button>
                </HealthTooltip>
              </div>

              {/* In reply to / continues (optional conversation thread link) */}
              {sameProviderEarlierEntries.length > 0 && (
                <div>
                  <HealthTooltip content="Link this contact as a callback, reply, or continuation of an earlier entry for this provider">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      In reply to / continues (optional)
                    </label>
                  </HealthTooltip>
                  <select
                    aria-label="In reply to or continues"
                    value={form.replyToId}
                    onChange={(e) => setForm({ ...form, replyToId: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    <option value="">None (new conversation)</option>
                    {sameProviderEarlierEntries.map((earlier) => (
                      <option key={earlier.id} value={earlier.id}>
                        {formatLocalMmDdYyyy(earlier.date)} · {earlier.subject} ({earlier.direction === "outbound" ? "I contacted them" : "They contacted me"})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Subject + Voice (with 80-char hint) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <HealthTooltip content="Short title for this call or message (keep under 80 chars; put longer details in Summary)">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 cursor-help">Subject *</label>
                  </HealthTooltip>
                  <span
                    className={`text-[10px] font-semibold ${
                      form.subject.length > 80 ? "text-amber-300" : "text-gray-500"
                    }`}
                  >
                    {form.subject.length}/80{form.subject.length > 80 ? " — put long details in Summary" : ""}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    placeholder="e.g. Requested bloodwork panel with Dr. Morgan's office"
                    className="w-full h-9 pl-2.5 pr-10 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                    <VoiceInputButton fieldLabel="Subject" onTranscript={(t) => setForm((p) => ({ ...p, subject: p.subject ? `${p.subject} ${t}` : t }))} />
                  </div>
                </div>
              </div>

              {/* Person spoken to + Role */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <HealthTooltip content="Name of the person you spoke or messaged with">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Person spoken to</label>
                  </HealthTooltip>
                  <input
                    type="text"
                    value={form.personName}
                    onChange={(e) => setForm({ ...form, personName: e.target.value })}
                    placeholder="e.g. Front desk, Dr. Morgan..."
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <HealthTooltip content="Role of the person you contacted">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Role</label>
                  </HealthTooltip>
                  <select
                    value={form.personRole}
                    onChange={(e) => setForm({ ...form, personRole: e.target.value as CorrespondencePersonRole })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {CORRESPONDENCE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              </div>

              {/* Summary + Voice */}
              <div>
                <HealthTooltip content="Overall summary of what was discussed">
                  <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Summary of what was discussed *</label>
                </HealthTooltip>
                <div className="relative">
                  <textarea
                    rows={2}
                    required
                    value={form.summary}
                    onChange={(e) => setForm({ ...form, summary: e.target.value })}
                    placeholder="Key points from the conversation..."
                    className="w-full p-2.5 pr-10 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                  <div className="absolute right-2 top-2">
                    <VoiceInputButton fieldLabel="Summary" onTranscript={(t) => setForm((p) => ({ ...p, summary: p.summary ? `${p.summary} ${t}` : t }))} />
                  </div>
                </div>
              </div>

              {/* What I asked for | What they told me | Outcome */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <HealthTooltip content="Specific requests or questions you asked for">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">What I asked for</label>
                  </HealthTooltip>
                  <div className="relative">
                    <textarea
                      rows={2}
                      value={form.whatIAskedFor}
                      onChange={(e) => setForm({ ...form, whatIAskedFor: e.target.value })}
                      placeholder="What you requested..."
                      className="w-full p-2 pr-9 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                    />
                    <div className="absolute right-1.5 top-1.5">
                      <VoiceInputButton fieldLabel="What I asked for" onTranscript={(t) => setForm((p) => ({ ...p, whatIAskedFor: p.whatIAskedFor ? `${p.whatIAskedFor} ${t}` : t }))} />
                    </div>
                  </div>
                </div>
                <div>
                  <HealthTooltip content="What the provider or office told you">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">What they told me</label>
                  </HealthTooltip>
                  <div className="relative">
                    <textarea
                      rows={2}
                      value={form.whatTheyToldMe}
                      onChange={(e) => setForm({ ...form, whatTheyToldMe: e.target.value })}
                      placeholder="Their response..."
                      className="w-full p-2 pr-9 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                    />
                    <div className="absolute right-1.5 top-1.5">
                      <VoiceInputButton fieldLabel="What they told me" onTranscript={(t) => setForm((p) => ({ ...p, whatTheyToldMe: p.whatTheyToldMe ? `${p.whatTheyToldMe} ${t}` : t }))} />
                    </div>
                  </div>
                </div>
                <div>
                  <HealthTooltip content="Final decision or next step agreed upon">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Outcome / decision</label>
                  </HealthTooltip>
                  <div className="relative">
                    <textarea
                      rows={2}
                      value={form.outcome}
                      onChange={(e) => setForm({ ...form, outcome: e.target.value })}
                      placeholder="Decision or result..."
                      className="w-full p-2 pr-9 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                    />
                    <div className="absolute right-1.5 top-1.5">
                      <VoiceInputButton fieldLabel="Outcome" onTranscript={(t) => setForm((p) => ({ ...p, outcome: p.outcome ? `${p.outcome} ${t}` : t }))} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Requests / orders discussed */}
              <div className="p-2.5 rounded-lg bg-white/[0.025] border border-white/10 space-y-2">
                <HealthTooltip content="Track individual tests, orders, referrals, or requests discussed (e.g. Full bloodwork, Lupus panel, Ferritin) and their status">
                  <label className="inline-block text-[11px] font-semibold text-cyan-200 cursor-help">
                    Requests / orders discussed ({form.requests.length})
                  </label>
                </HealthTooltip>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="relative flex-1 min-w-[160px]">
                    <input
                      type="text"
                      value={newRequestText}
                      onChange={(e) => setNewRequestText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRequestItem() } }}
                      placeholder="e.g. Full bloodwork, Lupus panel, MS check, Ferritin..."
                      className="w-full h-8 pl-2.5 pr-9 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                    />
                    <div className="absolute right-1 top-1/2 -translate-y-1/2">
                      <VoiceInputButton fieldLabel="Request item" onTranscript={(t) => setNewRequestText((p) => (p ? `${p} ${t}` : t))} />
                    </div>
                  </div>
                  <select
                    value={newRequestStatus}
                    onChange={(e) => setNewRequestStatus(e.target.value as CorrespondenceRequestStatus)}
                    className="h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {REQUEST_ITEM_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={addRequestItem}
                    className="h-8 px-2.5 rounded-lg bg-cyan-600/30 hover:bg-cyan-600/45 border border-cyan-400/50 text-xs font-semibold text-cyan-100 cursor-pointer"
                  >
                    + Add item
                  </button>
                </div>
                {form.requests.length > 0 && (
                  <div className="space-y-1">
                    {form.requests.map((req) => (
                      <div key={req.id} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-black/30 border border-white/10 text-xs">
                        <span className="text-gray-100 truncate flex-1">{req.text}</span>
                        <select
                          value={req.status}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              requests: prev.requests.map((r) =>
                                r.id === req.id ? { ...r, status: e.target.value as CorrespondenceRequestStatus } : r
                              ),
                            }))
                          }
                          className="h-6 px-1.5 rounded bg-[#1e293b] border border-white/10 text-[11px] text-cyan-200"
                        >
                          {REQUEST_ITEM_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                        </select>
                        <button
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, requests: prev.requests.filter((r) => r.id !== req.id) }))}
                          aria-label={`Remove ${req.text}`}
                          className="text-gray-400 hover:text-red-400 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Follow-up */}
              <div className="p-2.5 rounded-lg bg-white/[0.025] border border-white/10 space-y-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.followUpNeeded}
                    onChange={(e) => setForm({ ...form, followUpNeeded: e.target.checked })}
                    className="rounded accent-amber-500 cursor-pointer"
                  />
                  <span>Follow-up needed</span>
                </label>
                {form.followUpNeeded && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-gray-300 mb-0.5">Follow-up date</label>
                      <input
                        type="date"
                        value={form.followUpDate}
                        onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                        className="w-full h-8 px-2 rounded bg-[#1e293b] border border-amber-500/40 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-300 mb-0.5">Follow-up status</label>
                      <select
                        value={form.followUpStatus}
                        onChange={(e) => setForm({ ...form, followUpStatus: e.target.value as CorrespondenceFollowUpStatus })}
                        className="w-full h-8 px-2 rounded bg-[#1e293b] border border-white/15 text-xs text-white"
                      >
                        {FOLLOW_UP_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-300 mb-0.5">Who owes next step?</label>
                      <select
                        value={form.followUpOwedBy}
                        onChange={(e) => setForm({ ...form, followUpOwedBy: e.target.value as CorrespondenceOwedBy })}
                        className="w-full h-8 px-2 rounded bg-[#1e293b] border border-white/15 text-xs text-white"
                      >
                        <option value="me">Me</option>
                        <option value="them">Them (office / provider)</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Reference #, Callback Phone, Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Reference / confirmation #</label>
                  <input
                    type="text"
                    value={form.referenceNumber}
                    onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
                    placeholder="e.g. REF-94821"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Call-back phone</label>
                  <input
                    type="tel"
                    value={form.callbackPhone}
                    onChange={(e) => setForm({ ...form, callbackPhone: e.target.value })}
                    placeholder="(555) 123-4567"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Call duration</label>
                  <input
                    type="text"
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    placeholder="e.g. 12 min"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              {/* Related Health Issues */}
              {healthIssues.length > 0 && (
                <div>
                  <HealthIssueMultiSelect
                    selectedIssueIds={form.healthIssueIds}
                    onChange={(ids) => setForm({ ...form, healthIssueIds: ids })}
                  />
                </div>
              )}

              {/* Linked Records (real linked chips vs clearly separate "Add a link" picker) */}
              {linkableRecords.length > 0 && (
                <div className="space-y-2 p-2.5 rounded-lg bg-white/[0.02] border border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <HealthTooltip content="Records actually linked to this contact as read-only chips (never modifies those records)">
                      <label className="inline-block text-[11px] font-semibold text-gray-200 cursor-help">
                        Linked records ({form.linkedRecords.length})
                      </label>
                    </HealthTooltip>
                    <HealthTooltip content="Browse available Lab Results, Appointments, Medications, Notes, and Referrals to link">
                      <button
                        type="button"
                        onClick={() => setShowLinkPicker((v) => !v)}
                        className="h-7 px-2.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-400/45 text-[11px] font-semibold text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{showLinkPicker ? "Hide picker" : "Add a link"}</span>
                      </button>
                    </HealthTooltip>
                  </div>

                  {/* Currently Linked Records ONLY */}
                  {form.linkedRecords.length === 0 ? (
                    <p className="text-[11px] text-gray-500 italic">
                      No records linked yet. Tap &ldquo;Add a link&rdquo; to attach a lab result, medication, appointment, or note.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {form.linkedRecords.map((link) => (
                        <span
                          key={link.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-600/30 border border-cyan-400/60 text-[11px] font-semibold text-cyan-100"
                        >
                          <Link2 className="h-3 w-3 text-cyan-300" />
                          <span className="opacity-80">{link.kind}:</span>
                          <span className="truncate max-w-[180px]">{link.title}</span>
                          <button
                            type="button"
                            onClick={() => toggleLinkedRecord(link)}
                            aria-label={`Remove link to ${link.title}`}
                            className="hover:text-red-300 cursor-pointer ml-0.5"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Clearly Separate "Add a link" Available Records Picker */}
                  {showLinkPicker && (
                    <div className="pt-2 border-t border-white/10 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                          Available to link (tap + to add)
                        </span>
                        <input
                          type="text"
                          value={linkSearch}
                          onChange={(e) => setLinkSearch(e.target.value)}
                          placeholder="Search available records..."
                          className="h-6 w-48 px-2 rounded bg-[#1e293b] border border-white/15 text-[11px] text-white"
                        />
                      </div>
                      {unlinkedAvailableRecords.length === 0 ? (
                        <p className="text-[11px] text-gray-500 italic px-1">
                          No matching unlinked records.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1.5 rounded-lg bg-black/30 border border-dashed border-white/15">
                          {unlinkedAvailableRecords.map((rec) => (
                            <button
                              key={rec.id}
                              type="button"
                              onClick={() => toggleLinkedRecord(rec)}
                              className="px-2 py-0.5 rounded text-[11px] border bg-white/5 border-white/15 text-gray-300 hover:bg-cyan-600/25 hover:border-cyan-400/50 hover:text-cyan-100 inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Plus className="h-2.5 w-2.5 text-cyan-400" />
                              <span className="opacity-70">{rec.kind}:</span>
                              <span className="truncate max-w-[160px]">{rec.title}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Tags */}
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag() } }}
                  placeholder="Add tag..."
                  className="h-7 w-36 px-2 rounded bg-[#1e293b] border border-white/15 text-xs text-white"
                />
                <button type="button" onClick={addTag} className="h-7 px-2 rounded bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-gray-200 cursor-pointer">
                  + Tag
                </button>
                {form.tags.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[11px] text-gray-200">
                    <Tag className="h-2.5 w-2.5" /> {t}
                    <button type="button" onClick={() => setForm((p) => ({ ...p, tags: p.tags.filter((x) => x !== t) }))} className="hover:text-red-300 cursor-pointer">
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <p className="text-[10px] text-amber-300/90">
                  Don&apos;t record full card numbers or passwords here. Personal log only — not medical advice.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setShowForm(false); setEditingId(null) }}
                    className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-8 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                  >
                    {saving ? "Saving..." : "Save"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Compact Filter Bar: 1 line on desktop, at most 2 lines on phones */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search subject, summary, person, requests..."
                  aria-label="Search correspondence"
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#1e293b] border border-white/10 text-xs text-white placeholder-gray-400"
                />
              </div>
              <div className="flex items-center gap-1.5 shrink-0 justify-end">
                <HealthTooltip content="Filter, sort, and pick date ranges for correspondence entries">
                  <button
                    ref={filterAnchorRef}
                    type="button"
                    onClick={() => setFiltersOpen((v) => !v)}
                    aria-expanded={filtersOpen}
                    aria-haspopup="dialog"
                    className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      filtersOpen || activeFilterChips.length > 0
                        ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-100"
                        : "bg-[#1e293b] border-white/10 text-gray-200 hover:bg-white/10"
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
                    <span>Filters</span>
                    {activeFilterChips.length > 0 && (
                      <HealthTooltip content={`${activeFilterChips.length} active filter${activeFilterChips.length === 1 ? "" : "s"}`}>
                        <span className="px-1.5 py-0.2 rounded-full bg-cyan-500/35 text-cyan-100 text-[10px] font-black">
                          · {activeFilterChips.length}
                        </span>
                      </HealthTooltip>
                    )}
                  </button>
                </HealthTooltip>
                <HealthTooltip content={groupAsThreads ? "Showing replies grouped under original entries (tap to ungroup)" : "Group replies and callbacks under their original entry"}>
                  <button
                    type="button"
                    onClick={() => setGroupAsThreads((v) => !v)}
                    aria-pressed={groupAsThreads}
                    aria-label="Group as threads"
                    className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors ${
                      groupAsThreads
                        ? "bg-indigo-500/25 border-indigo-400/60 text-indigo-100"
                        : "bg-[#1e293b] border-white/10 text-gray-300 hover:bg-white/10"
                    }`}
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                  </button>
                </HealthTooltip>
              </div>
            </div>

            {/* Active Filter Chips (hidden when none active) */}
            {activeFilterChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeFilterChips.map((chip) => (
                  <span
                    key={chip.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-[11px] font-medium text-cyan-100"
                  >
                    <span>{chip.label}</span>
                    <button
                      type="button"
                      onClick={chip.onRemove}
                      aria-label={`Remove filter ${chip.label}`}
                      className="hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <HealthTooltip content="Clear all active filters, date range, and sort">
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-[11px] font-semibold text-gray-400 hover:text-white underline px-1 cursor-pointer"
                  >
                    Clear all
                  </button>
                </HealthTooltip>
              </div>
            )}

            {/* Live Count + Expand all / Collapse all */}
            {visibleListEntries.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 px-0.5">
                <span>
                  Showing <strong className="text-gray-200">{Math.min(visibleCount, visibleListEntries.length)}</strong> of{" "}
                  <strong className="text-gray-200">{visibleListEntries.length}</strong>{" "}
                  {visibleListEntries.length === 1 ? "entry" : "entries"}
                  {filteredEntries.length !== scopedEntries.length ? ` (${scopedEntries.length} total)` : ""}
                </span>
                <HealthTooltip
                  content={
                    expandAllMode === "expanded"
                      ? "Collapse all entries to compact one-line rows (saved across sessions)"
                      : "Expand all entries to show full details (saved across sessions)"
                  }
                >
                  <button
                    type="button"
                    onClick={toggleExpandAll}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {expandAllMode === "expanded" ? (
                      <>
                        <ChevronsDownUp className="h-3 w-3" />
                        <span>Collapse all</span>
                      </>
                    ) : (
                      <>
                        <ChevronsUpDown className="h-3 w-3" />
                        <span>Expand all</span>
                      </>
                    )}
                  </button>
                </HealthTooltip>
              </div>
            )}
          </div>

          {/* Timeline List (grouped with sticky collapsible headers + paged 25 at a time) */}
          {visibleListEntries.length === 0 ? (
            <div className="text-center py-10 px-4 rounded-xl border border-dashed border-white/15 text-gray-400 text-xs space-y-2">
              <MessageSquare className="h-8 w-8 mx-auto opacity-30" />
              <p>
                {scopedEntries.length === 0
                  ? "No correspondence logged yet. Tap Log contact to record a call, portal message, or visit."
                  : "No correspondence entries match your current filters."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedEntries.map((grp) => {
                const isGroupCollapsed = Boolean(collapsedGroups[grp.key])
                return (
                  <div key={grp.key} className="space-y-2">
                    {grp.label && (
                      <div className="sticky top-0 z-10 -mx-1 px-1 py-1 bg-[#111827]/95 backdrop-blur-sm">
                        <HealthTooltip content={isGroupCollapsed ? `Expand ${grp.label}` : `Collapse ${grp.label}`}>
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))
                            }
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                              {isGroupCollapsed ? (
                                <ChevronDown className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                              ) : (
                                <ChevronUp className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                              )}
                              <span className="truncate">{grp.label}</span>
                            </span>
                            <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] font-bold text-gray-300 shrink-0">
                              {grp.totalInGroup}
                            </span>
                          </button>
                        </HealthTooltip>
                      </div>
                    )}
                    {!isGroupCollapsed && (
                      <div className="space-y-2">
                        {grp.items.map((entry) => {
                          const isOpenFu = isEntryOpenFollowUp(entry)
                          const isDoneFu = entry.followUpNeeded && entry.followUpStatus === "Done"
                          const isHighlighted = activeHighlightId === entry.id
                          const isCollapsed = !isRowExpanded(entry.id)
                          const parentEntry = entry.replyToId ? entryById.get(entry.replyToId) : undefined
                          const threadRootId = getThreadRootId(entry, entryById)
                          const threadMembers = threadMembersByRootId.get(threadRootId) || [entry]
                          const hasThread = threadMembers.length > 1 && (!entry.replyToId || threadMembers.some((m) => m.replyToId === entry.id))
                          const isThreadExpanded = groupAsThreads ? hasThread : Boolean(expandedThreads[entry.id])
                          const createdLabel = formatLocalDateTimeStamp(entry.createdAtMeta || entry.createdAt)
                          const editedLabel = formatLocalDateTimeStamp(entry.lastEditedAt)
                          const showEdited = Boolean(editedLabel && editedLabel !== createdLabel)
                          const linkedCount = entry.linkedRecords.length + entry.requests.length + entry.healthIssueIds.length

                          if (isCollapsed) {
                            return (
                              <article
                                id={`corr-entry-${entry.id}`}
                                key={entry.id}
                                onClick={() => toggleRowExpanded(entry.id)}
                                className={`px-3 py-2.5 rounded-xl border transition-colors min-w-0 cursor-pointer ${
                                  isHighlighted
                                    ? "bg-cyan-950/35 border-cyan-400/70 ring-1 ring-cyan-400/50"
                                    : isOpenFu
                                      ? "bg-amber-950/15 border-amber-500/35 hover:border-amber-400/60"
                                      : "bg-white/[0.03] border-white/10 hover:border-white/25"
                                }`}
                              >
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <HealthTooltip content="Expand entry">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          toggleRowExpanded(entry.id)
                                        }}
                                        aria-label={`Expand ${entry.subject}`}
                                        className="h-5 w-5 rounded bg-white/5 hover:bg-white/15 text-gray-400 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
                                      >
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    {entry.important && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />}
                                    <h4 className="text-[14px] sm:text-xs font-bold text-white truncate min-w-0 flex-1">
                                      {entry.subject}
                                    </h4>
                                  </div>
                                  <div
                                    className="flex flex-wrap items-center gap-1 shrink-0 justify-end"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <HealthTooltip content="Log a new callback or follow-up linked to this entry">
                                      <button
                                        type="button"
                                        onClick={() => openFollowUpForm(entry)}
                                        className="h-6 px-1.5 rounded bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/50 text-indigo-100 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <CornerDownRight className="h-2.5 w-2.5" /> Follow-up
                                      </button>
                                    </HealthTooltip>
                                    {isOpenFu && (
                                      <HealthTooltip content="Mark follow-up Done">
                                        <button
                                          type="button"
                                          onClick={() => handleMarkFollowUpDone(entry)}
                                          className="h-6 px-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                                        >
                                          <Check className="h-2.5 w-2.5" /> Done
                                        </button>
                                      </HealthTooltip>
                                    )}
                                    {isDoneFu && (
                                      <HealthTooltip content="Reopen follow-up">
                                        <button
                                          type="button"
                                          onClick={() => handleReopenFollowUp(entry)}
                                          className="h-6 px-1.5 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                                        >
                                          <RotateCcw className="h-2.5 w-2.5" /> Reopen
                                        </button>
                                      </HealthTooltip>
                                    )}
                                    <HealthTooltip content="Edit entry">
                                      <button
                                        type="button"
                                        onClick={() => openEditForm(entry)}
                                        aria-label={`Edit ${entry.subject}`}
                                        className="h-6 w-6 rounded bg-white/5 hover:bg-white/15 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Edit3 className="h-3 w-3" />
                                      </button>
                                    </HealthTooltip>
                                    <HealthTooltip content="Duplicate entry">
                                      <button
                                        type="button"
                                        onClick={() => handleDuplicate(entry)}
                                        aria-label={`Duplicate ${entry.subject}`}
                                        className="h-6 w-6 rounded bg-white/5 hover:bg-white/15 text-gray-300 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Copy className="h-3 w-3" />
                                      </button>
                                    </HealthTooltip>
                                    <ArchiveActionButton
                                      item={entry.rawRecord || entry}
                                      kind="correspondence"
                                      updateItem={updateItem}
                                      compact
                                    />
                                    <HealthTooltip content="Delete entry">
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(entry)}
                                        aria-label={`Delete ${entry.subject}`}
                                        className="h-6 w-6 rounded bg-red-500/10 hover:bg-red-500/25 text-red-400 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </HealthTooltip>
                                  </div>
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-gray-400 pl-6">
                                  <span className="px-1.5 py-0.2 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 font-semibold">
                                    {entry.method}
                                  </span>
                                  <span className="text-gray-300">
                                    {formatLocalMmDdYyyy(entry.date)} · {formatTime12h(entry.time)}
                                  </span>
                                  {mode === "master" && entry.providerName && (
                                    <span className="text-cyan-300 font-semibold truncate max-w-[140px]">{entry.providerName}</span>
                                  )}
                                  <span className="inline-flex items-center gap-0.5">
                                    {entry.direction === "outbound" ? (
                                      <><ArrowUpRight className="h-2.5 w-2.5 text-blue-300" /> Out</>
                                    ) : (
                                      <><ArrowDownLeft className="h-2.5 w-2.5 text-emerald-300" /> In</>
                                    )}
                                  </span>
                                  {hasThread && (
                                    <span className="px-1.5 py-0.2 rounded-full bg-indigo-500/25 border border-indigo-400/50 text-indigo-100 font-bold">
                                      Thread ({threadMembers.length})
                                    </span>
                                  )}
                                  {entry.followUpNeeded && (
                                    <span
                                      className={`px-1.5 py-0.2 rounded-full border font-bold ${
                                        isOpenFu
                                          ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                                          : "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                                      }`}
                                    >
                                      {entry.followUpStatus}
                                    </span>
                                  )}
                                  {linkedCount > 0 && (
                                    <span className="inline-flex items-center gap-0.5 text-cyan-300">
                                      <Link2 className="h-2.5 w-2.5" /> {linkedCount} linked
                                    </span>
                                  )}
                                </div>
                              </article>
                            )
                          }

                          return (
                            <article
                              id={`corr-entry-${entry.id}`}
                              key={entry.id}
                              className={`p-3 sm:p-3.5 rounded-xl border space-y-2 transition-colors min-w-0 ${
                                isHighlighted
                                  ? "bg-cyan-950/35 border-cyan-400/70 ring-1 ring-cyan-400/50"
                                  : isOpenFu
                                    ? "bg-amber-950/15 border-amber-500/35"
                                    : "bg-white/[0.03] border-white/10 hover:border-white/20"
                              }`}
                            >
                              {/* Header: Mobile stacks Row 1 (chevron+star | actions), Row 2 (full-width title), Row 3 (badges); Desktop keeps inline layout */}
                              <div className="space-y-1.5 sm:space-y-1 min-w-0">
                                {/* Mobile Row 1: chevron + star left, action buttons right */}
                                <div className="flex sm:hidden flex-wrap items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <HealthTooltip content="Collapse entry details">
                                      <button
                                        type="button"
                                        onClick={() => toggleRowExpanded(entry.id)}
                                        aria-label={`Collapse ${entry.subject}`}
                                        className="h-6 w-6 rounded bg-white/5 hover:bg-white/15 text-gray-400 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
                                      >
                                        <ChevronUp className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    {entry.important && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />}
                                  </div>
                                  <div className="flex flex-wrap items-center justify-end gap-1">
                                    <HealthTooltip content="Log a new callback or follow-up linked to this entry without modifying the original">
                                      <button
                                        type="button"
                                        onClick={() => openFollowUpForm(entry)}
                                        className="h-7 px-2 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/50 text-indigo-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <CornerDownRight className="h-3 w-3" /> Log follow-up
                                      </button>
                                    </HealthTooltip>
                                    {isOpenFu && (
                                      <HealthTooltip content="Mark follow-up Done">
                                        <button
                                          type="button"
                                          onClick={() => handleMarkFollowUpDone(entry)}
                                          className="h-7 px-2 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Check className="h-3 w-3" /> Done
                                        </button>
                                      </HealthTooltip>
                                    )}
                                    {isDoneFu && (
                                      <HealthTooltip content="Reopen this follow-up so it appears in Open Follow-Ups again">
                                        <button
                                          type="button"
                                          onClick={() => handleReopenFollowUp(entry)}
                                          className="h-7 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <RotateCcw className="h-3 w-3" /> Reopen
                                        </button>
                                      </HealthTooltip>
                                    )}
                                    <HealthTooltip content="Edit entry">
                                      <button
                                        type="button"
                                        onClick={() => openEditForm(entry)}
                                        aria-label={`Edit ${entry.subject}`}
                                        className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    <HealthTooltip content="Duplicate entry">
                                      <button
                                        type="button"
                                        onClick={() => handleDuplicate(entry)}
                                        aria-label={`Duplicate ${entry.subject}`}
                                        className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    <ArchiveActionButton
                                      item={entry.rawRecord || entry}
                                      kind="correspondence"
                                      updateItem={updateItem}
                                      compact
                                    />
                                    <HealthTooltip content="Delete entry">
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(entry)}
                                        aria-label={`Delete ${entry.subject}`}
                                        className="h-7 w-7 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                  </div>
                                </div>

                                {/* Mobile Row 2: Full-width Title */}
                                <h4 className="sm:hidden w-full min-w-0 text-[15px] font-bold text-white leading-snug [overflow-wrap:anywhere]">
                                  {entry.subject}
                                </h4>

                                {/* Mobile Row 3: Badges wrapping naturally */}
                                <div className="flex sm:hidden flex-wrap items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-semibold text-cyan-200">
                                    {entry.method}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-semibold text-gray-200">
                                    {entry.category}
                                  </span>
                                  {hasThread && (
                                    <HealthTooltip content={isThreadExpanded ? "Hide thread timeline" : "Expand conversation thread in date order"}>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedThreads((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                                        }
                                        className="px-2 py-0.5 rounded-full bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/55 text-[10px] font-bold text-indigo-100 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <GitBranch className="h-2.5 w-2.5" />
                                        <span>Thread ({threadMembers.length})</span>
                                      </button>
                                    </HealthTooltip>
                                  )}
                                  {entry.followUpNeeded && (
                                    <span
                                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                                        isOpenFu
                                          ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                                          : "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                                      }`}
                                    >
                                      Follow-up: {entry.followUpStatus}
                                      {entry.followUpDate ? ` (${formatLocalMmDdYyyy(entry.followUpDate)})` : ""}
                                    </span>
                                  )}
                                </div>

                                {/* Desktop (sm+) Header Row */}
                                <div className="hidden sm:flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <HealthTooltip content="Collapse entry details">
                                        <button
                                          type="button"
                                          onClick={() => toggleRowExpanded(entry.id)}
                                          aria-label={`Collapse ${entry.subject}`}
                                          className="h-5 w-5 rounded bg-white/5 hover:bg-white/15 text-gray-400 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
                                        >
                                          <ChevronUp className="h-3.5 w-3.5" />
                                        </button>
                                      </HealthTooltip>
                                      {entry.important && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />}
                                      <h4 className="text-sm font-bold text-white [overflow-wrap:anywhere]">{entry.subject}</h4>
                                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-semibold text-cyan-200">
                                        {entry.method}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-semibold text-gray-200">
                                        {entry.category}
                                      </span>
                                      {hasThread && (
                                        <HealthTooltip content={isThreadExpanded ? "Hide thread timeline" : "Expand conversation thread in date order"}>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedThreads((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                                            }
                                            className="px-2 py-0.5 rounded-full bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/55 text-[10px] font-bold text-indigo-100 inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <GitBranch className="h-2.5 w-2.5" />
                                            <span>Thread ({threadMembers.length})</span>
                                          </button>
                                        </HealthTooltip>
                                      )}
                                      {entry.followUpNeeded && (
                                        <span
                                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                                            isOpenFu
                                              ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                                              : "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                                          }`}
                                        >
                                          Follow-up: {entry.followUpStatus}
                                          {entry.followUpDate ? ` (${formatLocalMmDdYyyy(entry.followUpDate)})` : ""}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                                    <HealthTooltip content="Log a new callback or follow-up linked to this entry without modifying the original">
                                      <button
                                        type="button"
                                        onClick={() => openFollowUpForm(entry)}
                                        className="h-7 px-2 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/50 text-indigo-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <CornerDownRight className="h-3 w-3" /> Log follow-up
                                      </button>
                                    </HealthTooltip>
                                    {isOpenFu && (
                                      <HealthTooltip content="Mark follow-up Done">
                                        <button
                                          type="button"
                                          onClick={() => handleMarkFollowUpDone(entry)}
                                          className="h-7 px-2 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Check className="h-3 w-3" /> Done
                                        </button>
                                      </HealthTooltip>
                                    )}
                                    {isDoneFu && (
                                      <HealthTooltip content="Reopen this follow-up so it appears in Open Follow-Ups again">
                                        <button
                                          type="button"
                                          onClick={() => handleReopenFollowUp(entry)}
                                          className="h-7 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <RotateCcw className="h-3 w-3" /> Reopen
                                        </button>
                                      </HealthTooltip>
                                    )}
                                    <HealthTooltip content="Edit entry">
                                      <button
                                        type="button"
                                        onClick={() => openEditForm(entry)}
                                        aria-label={`Edit ${entry.subject}`}
                                        className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    <HealthTooltip content="Duplicate entry">
                                      <button
                                        type="button"
                                        onClick={() => handleDuplicate(entry)}
                                        aria-label={`Duplicate ${entry.subject}`}
                                        className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                    <ArchiveActionButton
                                      item={entry.rawRecord || entry}
                                      kind="correspondence"
                                      updateItem={updateItem}
                                      compact
                                    />
                                    <HealthTooltip content="Delete entry">
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(entry)}
                                        aria-label={`Delete ${entry.subject}`}
                                        className="h-7 w-7 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </HealthTooltip>
                                  </div>
                                </div>

                      {parentEntry && (
                        <div className="min-w-0">
                          <HealthTooltip content="Jump to the original entry this contact replies to">
                            <button
                              type="button"
                              onClick={() => jumpToEntry(parentEntry.id)}
                              className="text-left inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:text-indigo-200 hover:underline [overflow-wrap:anywhere] cursor-pointer"
                            >
                              <span>↳ Reply to: {parentEntry.subject}, {formatLocalMmDdYyyy(parentEntry.date)}</span>
                            </button>
                          </HealthTooltip>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-400 min-w-0">
                        <span className="inline-flex items-center gap-1 text-gray-300">
                          <CalendarIcon className="h-3 w-3 shrink-0" />
                          {formatLocalMmDdYyyy(entry.date)} · {formatTime12h(entry.time)}
                        </span>
                        {mode === "master" && entry.providerName && (
                          <span className="font-semibold text-cyan-300 [overflow-wrap:anywhere]">{entry.providerName}</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          {entry.direction === "outbound" ? (
                            <><ArrowUpRight className="h-3 w-3 text-blue-300 shrink-0" /> I contacted them</>
                          ) : (
                            <><ArrowDownLeft className="h-3 w-3 text-emerald-300 shrink-0" /> They contacted me</>
                          )}
                        </span>
                        {entry.personName && (
                          <span className="[overflow-wrap:anywhere]">Spoke with: <strong className="text-gray-200">{entry.personName}</strong> ({entry.personRole})</span>
                        )}
                      </div>
                    </div>

                    {!isCollapsed && (
                      <>
                        {entry.summary && <p className="text-xs text-gray-200 leading-relaxed min-w-0 [overflow-wrap:anywhere]">{entry.summary}</p>}

                        {(entry.whatIAskedFor || entry.whatTheyToldMe || entry.outcome) && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] min-w-0">
                            {entry.whatIAskedFor && (
                              <div className="p-2 rounded bg-black/25 border border-white/5 min-w-0 [overflow-wrap:anywhere]">
                                <span className="font-bold text-blue-300 block">What I asked for</span>
                                <span className="text-gray-300">{entry.whatIAskedFor}</span>
                              </div>
                            )}
                            {entry.whatTheyToldMe && (
                              <div className="p-2 rounded bg-black/25 border border-white/5 min-w-0 [overflow-wrap:anywhere]">
                                <span className="font-bold text-emerald-300 block">What they told me</span>
                                <span className="text-gray-300">{entry.whatTheyToldMe}</span>
                              </div>
                            )}
                            {entry.outcome && (
                              <div className="p-2 rounded bg-black/25 border border-white/5 min-w-0 [overflow-wrap:anywhere]">
                                <span className="font-bold text-purple-300 block">Outcome</span>
                                <span className="text-gray-300">{entry.outcome}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Requests / Orders */}
                        {entry.requests.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {entry.requests.map((r) => (
                              <span
                                key={r.id}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                  r.status === "Results received" || r.status === "Done"
                                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-200"
                                    : r.status === "Scheduled"
                                      ? "bg-blue-500/15 border-blue-500/35 text-blue-200"
                                      : "bg-amber-500/15 border-amber-500/35 text-amber-200"
                                }`}
                              >
                                {r.text} · <span className="opacity-80">{r.status}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Health Issues + Linked Records */}
                        {(entry.healthIssueIds.length > 0 || entry.linkedRecords.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {entry.healthIssueIds.map((issueId) => {
                              const issue = healthIssues.find((hi) => hi.id === issueId)
                              if (!issue) return null
                              return (
                                <span
                                  key={issueId}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/35 text-[11px] font-medium text-rose-200"
                                >
                                  {issue.title}
                                </span>
                              )
                            })}
                            {entry.linkedRecords.map((link) => (
                              <HealthTooltip key={link.id} content={`Open linked ${link.kind}: ${link.title}`}>
                                <button
                                  type="button"
                                  onClick={() => openLinkedRecord(link)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[11px] font-medium text-cyan-200 cursor-pointer"
                                >
                                  <Link2 className="h-3 w-3" />
                                  <span>{link.kind}: {link.title}</span>
                                </button>
                              </HealthTooltip>
                            ))}
                          </div>
                        )}

                        {/* Reference / Phone / Duration / Tags / Created & Edited Timestamps */}
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-gray-400 pt-1 border-t border-white/5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {entry.referenceNumber && <span>Ref: {entry.referenceNumber}</span>}
                            {entry.callbackPhone && (
                              <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" /> {entry.callbackPhone}</span>
                            )}
                            {entry.duration && (
                              <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {entry.duration}</span>
                            )}
                            {entry.tags.map((t) => (
                              <span key={t} className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-gray-300">#{t}</span>
                            ))}
                          </div>
                          {(createdLabel || showEdited) && (
                            <div className="flex flex-wrap items-center gap-x-2.5 text-[10px] text-gray-500 ml-auto">
                              {createdLabel && <span>Created {createdLabel}</span>}
                              {showEdited && <span>Last edited {editedLabel}</span>}
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {/* Expanded Conversation Thread Timeline (chronological order) */}
                    {hasThread && isThreadExpanded && (
                      <div className="mt-2 pt-2.5 border-t border-indigo-500/30 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-indigo-300 inline-flex items-center gap-1">
                            <GitBranch className="h-3 w-3" /> Conversation Thread ({threadMembers.length} contacts · oldest → newest)
                          </span>
                        </div>
                        <div className="space-y-1.5 pl-2.5 border-l-2 border-indigo-500/40">
                          {threadMembers.map((member, idx) => (
                            <div
                              key={member.id}
                              className={`p-2 rounded-lg border text-[11px] space-y-0.5 ${
                                member.id === entry.id
                                  ? "bg-indigo-500/15 border-indigo-400/40"
                                  : "bg-black/30 border-white/10"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-1.5 py-0.2 rounded bg-indigo-500/25 text-indigo-200 text-[10px] font-bold">
                                    #{idx + 1}
                                  </span>
                                  <span className="font-semibold text-gray-200">
                                    {formatLocalMmDdYyyy(member.date)} · {formatTime12h(member.time)}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-gray-300">
                                    {member.direction === "outbound" ? (
                                      <><ArrowUpRight className="h-3 w-3 text-blue-300" /> I contacted them</>
                                    ) : (
                                      <><ArrowDownLeft className="h-3 w-3 text-emerald-300" /> They contacted me</>
                                    )}
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-200 text-[10px]">
                                    {member.method}
                                  </span>
                                  {member.personName && (
                                    <span className="text-gray-400">
                                      · Spoke with <strong className="text-gray-200">{member.personName}</strong>
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1">
                                  {member.id !== entry.id && !groupAsThreads && (
                                    <button
                                      type="button"
                                      onClick={() => jumpToEntry(member.id)}
                                      className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[10px] text-cyan-200 cursor-pointer"
                                    >
                                      Jump
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openEditForm(member)}
                                    className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[10px] text-blue-300 cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                </div>
                              </div>
                              <div className="font-semibold text-white">{member.subject}</div>
                              {member.summary && <p className="text-gray-300 leading-snug">{member.summary}</p>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Load More (in-memory paging, zero fetches) */}
              {visibleListEntries.length > visibleCount && (
                <div className="pt-2 flex justify-center">
                  <HealthTooltip content="Show the next 25 entries from already-loaded correspondence (no network fetch)">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                      className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
                    >
                      Load more ({visibleListEntries.length - visibleCount} remaining)
                    </button>
                  </HealthTooltip>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Filters Panel: Desktop clamped popover / Phone full-width bottom sheet */}
        {filtersOpen &&
          createPortal(
            isMobileViewport ? (
              <div
                className="fixed inset-0 z-[9750] flex items-end bg-black/70 backdrop-blur-[1px]"
                onClick={() => setFiltersOpen(false)}
                role="dialog"
                aria-modal="true"
                aria-label="Filter correspondence"
              >
                <div
                  ref={filtersPanelRef}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-h-[82vh] bg-[#0f172a] border-t border-white/15 rounded-t-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
                >
                  {/* Drag / close handle */}
                  <div className="flex flex-col items-center pt-2 pb-1.5 border-b border-white/10 shrink-0">
                    <div className="w-10 h-1 rounded-full bg-white/25 mb-1.5" />
                    <div className="w-full px-4 flex items-center justify-between">
                      <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                        <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                        Filters &amp; Sort
                      </span>
                      <button
                        type="button"
                        onClick={() => setFiltersOpen(false)}
                        aria-label="Close filters"
                        className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {mode === "master" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="min-w-0">
                          <HealthTooltip content="Show contacts for a specific doctor or facility">
                            <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Provider</label>
                          </HealthTooltip>
                          <select
                            aria-label="Filter by provider"
                            value={providerFilter}
                            onChange={(e) => setProviderFilter(e.target.value)}
                            className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                          >
                            <option value="all">All Providers</option>
                            {allProviders.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </div>
                        <div className="min-w-0">
                          <HealthTooltip content="Group Master Log entries under sticky collapsible headers">
                            <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Group by</label>
                          </HealthTooltip>
                          <select
                            aria-label="Group entries by"
                            value={groupBy}
                            onChange={(e) => setGroupBy(e.target.value as any)}
                            className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                          >
                            <option value="month">Month</option>
                            <option value="provider">Provider</option>
                            <option value="topic">Topic</option>
                            <option value="none">None</option>
                          </select>
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by contact method (phone, portal, email, etc.)">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Method</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by method"
                          value={methodFilter}
                          onChange={(e) => setMethodFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">All Methods</option>
                          {CORRESPONDENCE_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by topic or category">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Topic</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by topic"
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">All Topics</option>
                          {allCategoriesInData.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by who initiated the contact">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Direction</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by direction"
                          value={directionFilter}
                          onChange={(e) => setDirectionFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">Both Directions</option>
                          <option value="outbound">I contacted them</option>
                          <option value="inbound">They contacted me</option>
                        </select>
                      </div>
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by follow-up status">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Follow-up status</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by follow-up status"
                          value={followUpFilter}
                          onChange={(e) => setFollowUpFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">All Follow-ups</option>
                          <option value="open">Open follow-ups</option>
                          <option value="waiting">Waiting on them</option>
                          <option value="done">Done</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <HealthTooltip content="Choose how entries are ordered">
                        <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Sort</label>
                      </HealthTooltip>
                      <select
                        aria-label="Sort correspondence"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                      >
                        <option value="date_desc">Newest first</option>
                        <option value="date_asc">Oldest first</option>
                        <option value="followup">Follow-up due soonest</option>
                        <option value="subject">Subject A–Z</option>
                        <option value="starred">Starred first</option>
                        {mode === "master" && <option value="provider">Provider A–Z</option>}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <MmDdYyyyFilterDate
                        label="From"
                        value={dateFrom}
                        onChange={(iso) => {
                          setDateFrom(iso)
                          setQuickRange(iso || dateTo ? "custom" : "all")
                        }}
                        tooltip="Show contacts on or after this date (MM-DD-YYYY)"
                      />
                      <MmDdYyyyFilterDate
                        label="To"
                        value={dateTo}
                        onChange={(iso) => {
                          setDateTo(iso)
                          setQuickRange(dateFrom || iso ? "custom" : "all")
                        }}
                        tooltip="Show contacts on or before this date (MM-DD-YYYY)"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-gray-300">Quick range</span>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          ["30d", "Last 30 days", "Show contacts from the last 30 days"],
                          ["90d", "Last 90 days", "Show contacts from the last 90 days"],
                          ["year", "This year", "Show contacts from January 1 of this year to today"],
                          ["all", "All time", "Show contacts from all dates"],
                        ] as const).map(([key, label, tip]) => (
                          <HealthTooltip key={key} content={tip}>
                            <button
                              type="button"
                              onClick={() => applyQuickRange(key)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                                quickRange === key
                                  ? "bg-cyan-500/25 border-cyan-400/60 text-cyan-100"
                                  : "bg-white/5 border-white/15 text-gray-300 hover:bg-white/10"
                              }`}
                            >
                              {label}
                            </button>
                          </HealthTooltip>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="px-4 py-3 border-t border-white/10 bg-[#0b1120] flex items-center justify-between gap-2 shrink-0">
                    <span className="text-[11px] text-gray-400">
                      <strong className="text-white">{filteredEntries.length}</strong> of {scopedEntries.length} entries
                    </span>
                    <div className="flex items-center gap-2">
                      <HealthTooltip content="Reset all filters, date range, and sort to defaults">
                        <button
                          type="button"
                          onClick={clearAllFilters}
                          className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 cursor-pointer"
                        >
                          Clear all
                        </button>
                      </HealthTooltip>
                      <button
                        type="button"
                        onClick={() => setFiltersOpen(false)}
                        className="h-8 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              popoverPos && (
                <div
                  ref={filtersPanelRef}
                  role="dialog"
                  aria-label="Filter correspondence"
                  style={{
                    position: "fixed",
                    top: `${popoverPos.top}px`,
                    left: `${popoverPos.left}px`,
                    width: `${popoverPos.width}px`,
                    maxHeight: `${popoverPos.maxHeight}px`,
                  }}
                  className="z-[9750] bg-[#0f172a] border border-white/15 rounded-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#0b1120] flex items-center justify-between shrink-0">
                    <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                      Filters &amp; Sort
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiltersOpen(false)}
                      aria-label="Close filters"
                      className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                    {mode === "master" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="min-w-0">
                          <HealthTooltip content="Show contacts for a specific doctor or facility">
                            <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Provider</label>
                          </HealthTooltip>
                          <select
                            aria-label="Filter by provider"
                            value={providerFilter}
                            onChange={(e) => setProviderFilter(e.target.value)}
                            className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                          >
                            <option value="all">All Providers</option>
                            {allProviders.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </div>
                        <div className="min-w-0">
                          <HealthTooltip content="Group Master Log entries under sticky collapsible headers">
                            <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Group by</label>
                          </HealthTooltip>
                          <select
                            aria-label="Group entries by"
                            value={groupBy}
                            onChange={(e) => setGroupBy(e.target.value as any)}
                            className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                          >
                            <option value="month">Month</option>
                            <option value="provider">Provider</option>
                            <option value="topic">Topic</option>
                            <option value="none">None</option>
                          </select>
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by contact method (phone, portal, email, etc.)">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Method</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by method"
                          value={methodFilter}
                          onChange={(e) => setMethodFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">All Methods</option>
                          {CORRESPONDENCE_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by topic or category">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Topic</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by topic"
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">All Topics</option>
                          {allCategoriesInData.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by who initiated the contact">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Direction</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by direction"
                          value={directionFilter}
                          onChange={(e) => setDirectionFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">Both Directions</option>
                          <option value="outbound">I contacted them</option>
                          <option value="inbound">They contacted me</option>
                        </select>
                      </div>
                      <div className="min-w-0">
                        <HealthTooltip content="Filter by follow-up status">
                          <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Follow-up status</label>
                        </HealthTooltip>
                        <select
                          aria-label="Filter by follow-up status"
                          value={followUpFilter}
                          onChange={(e) => setFollowUpFilter(e.target.value)}
                          className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                        >
                          <option value="all">All Follow-ups</option>
                          <option value="open">Open follow-ups</option>
                          <option value="waiting">Waiting on them</option>
                          <option value="done">Done</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <HealthTooltip content="Choose how entries are ordered">
                        <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">Sort</label>
                      </HealthTooltip>
                      <select
                        aria-label="Sort correspondence"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-gray-200"
                      >
                        <option value="date_desc">Newest first</option>
                        <option value="date_asc">Oldest first</option>
                        <option value="followup">Follow-up due soonest</option>
                        <option value="subject">Subject A–Z</option>
                        <option value="starred">Starred first</option>
                        {mode === "master" && <option value="provider">Provider A–Z</option>}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <MmDdYyyyFilterDate
                        label="From"
                        value={dateFrom}
                        onChange={(iso) => {
                          setDateFrom(iso)
                          setQuickRange(iso || dateTo ? "custom" : "all")
                        }}
                        tooltip="Show contacts on or after this date (MM-DD-YYYY)"
                      />
                      <MmDdYyyyFilterDate
                        label="To"
                        value={dateTo}
                        onChange={(iso) => {
                          setDateTo(iso)
                          setQuickRange(dateFrom || iso ? "custom" : "all")
                        }}
                        tooltip="Show contacts on or before this date (MM-DD-YYYY)"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-gray-300">Quick range</span>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          ["30d", "Last 30 days", "Show contacts from the last 30 days"],
                          ["90d", "Last 90 days", "Show contacts from the last 90 days"],
                          ["year", "This year", "Show contacts from January 1 of this year to today"],
                          ["all", "All time", "Show contacts from all dates"],
                        ] as const).map(([key, label, tip]) => (
                          <HealthTooltip key={key} content={tip}>
                            <button
                              type="button"
                              onClick={() => applyQuickRange(key)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                                quickRange === key
                                  ? "bg-cyan-500/25 border-cyan-400/60 text-cyan-100"
                                  : "bg-white/5 border-white/15 text-gray-300 hover:bg-white/10"
                              }`}
                            >
                              {label}
                            </button>
                          </HealthTooltip>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#0b1120] flex items-center justify-between gap-2 shrink-0">
                    <span className="text-[11px] text-gray-400">
                      <strong className="text-white">{filteredEntries.length}</strong> of {scopedEntries.length} entries
                    </span>
                    <div className="flex items-center gap-2">
                      <HealthTooltip content="Reset all filters, date range, and sort to defaults">
                        <button
                          type="button"
                          onClick={clearAllFilters}
                          className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 cursor-pointer"
                        >
                          Clear all
                        </button>
                      </HealthTooltip>
                      <button
                        type="button"
                        onClick={() => setFiltersOpen(false)}
                        className="h-7 px-3.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              )
            ),
            document.body
          )}

        {/* Follow-up Close-Out Prompt when saving a reply to an entry with an open follow-up */}
        {closeOutPrompt && (
          <div
            className="fixed inset-0 z-[9700] flex items-center justify-center bg-black/75 p-4"
            role="alertdialog"
            aria-modal="true"
            aria-label="Mark original follow-up as Done"
          >
            <div className="w-full max-w-md rounded-2xl bg-[#0f172a] border border-amber-400/40 p-5 shadow-2xl space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-white">Mark the original follow-up as Done?</h3>
                <p className="text-xs text-gray-300 leading-relaxed">
                  You logged a reply to <strong className="text-white">{closeOutPrompt.original.subject}</strong> (
                  {formatLocalMmDdYyyy(closeOutPrompt.original.date)}), which still has an open follow-up. Only its
                  follow-up status will change — its date, time, direction, and notes stay untouched, and you can
                  Reopen it anytime.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCloseOutPrompt(null)}
                  className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 cursor-pointer"
                >
                  No, keep open
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={async () => {
                    const target = closeOutPrompt.original
                    setCloseOutPrompt(null)
                    await handleMarkFollowUpDone(target)
                  }}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow cursor-pointer"
                >
                  Yes, mark Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
