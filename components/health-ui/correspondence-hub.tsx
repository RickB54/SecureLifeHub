"use client"

import React, { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  ExternalLink,
  FileText,
  Filter,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  Search,
  Share2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { HEALTH_LABELS } from "@/lib/health-labels"
import { HealthTooltip } from "./health-tooltip"
import { useHealthIssuesCache } from "./health-issue-picker"
import { isRecordArchived } from "@/lib/health-archive"
import {
  extractCorrespondenceEntries,
  formatLocalMmDdYyyy,
  getLocalTodayIso,
  isEntryOpenFollowUp,
  type CorrespondenceEntry,
} from "@/lib/correspondence-utils"
import {
  getCachedItem,
} from "@/components/doctor-visit-hub/doctor-visit-api"
import {
  formatDateOnly,
  type HealthLetter,
  type HealthNote,
  type HealthReferral,
} from "@/components/doctor-visit-hub/doctor-visit-types"
import {
  CorrespondenceLogModal,
  type CorrespondenceProviderRef,
} from "./correspondence-log-modal"
import { resolveDoctorInfo, resolveFacilityInfo } from "@/lib/health-store"

type CorrespondenceView = "timeline" | "to" | "from" | "contact" | "followups"
type HubItemKind = "note_letter" | "letter" | "contact" | "referral"

interface WaitingOverlay {
  waiting: boolean
  followUpDate: string
}

const WAITING_OVERLAY_LS_KEY = "slh_corr_waiting_overlay_v1"
const CAL_ADDED_LS_KEY = "slh_corr_cal_added_v1"

interface HubCorrespondenceItem {
  id: string
  sourceId: string
  kind: HubItemKind
  typeLabel: string
  direction: "to" | "from"
  date: string
  doctorId: string
  doctorName: string
  facilityId: string
  facilityName: string
  subject: string
  summary: string
  givenToDoctor: boolean
  givenMethod?: string | null
  waitingForReply: boolean
  followUpDate: string
  followUpDue: boolean
  noReplyDays: number | null
  issueIds: string[]
  rawContact?: CorrespondenceEntry
  rawNote?: HealthNote
  rawLetter?: HealthLetter
  rawReferral?: HealthReferral
}

function daysPastIso(targetIso?: string | null): number | null {
  if (!targetIso || !/^\d{4}-\d{2}-\d{2}/.test(targetIso)) return null
  const [y, m, d] = targetIso.slice(0, 10).split("-").map(Number)
  const target = new Date(y, m - 1, d)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.floor((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24))
  return diff > 0 ? diff : 0
}

export interface CorrespondenceHubProps {
  records: any[]
  doctors: any[]
  facilities: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  initialDoctorId?: string | null
  initialView?: CorrespondenceView | null
  onNavigateTab: (tab: string) => void
}

export function CorrespondenceHub({
  records,
  doctors,
  facilities,
  addItem,
  updateItem,
  deleteItem,
  initialDoctorId,
  initialView,
  onNavigateTab,
}: CorrespondenceHubProps) {
  const router = useRouter()
  const { user } = useAuth()
  const { issues: healthIssues, links: issueLinks } = useHealthIssuesCache(user?.id)

  const [view, setView] = useState<CorrespondenceView>(initialView || "timeline")
  const [search, setSearch] = useState("")
  const [doctorFilter, setDoctorFilter] = useState<string>(initialDoctorId || "all")
  const [facilityFilter, setFacilityFilter] = useState<string>("all")
  const [typeFilter, setTypeFilter] = useState<string>("all")
  const [directionFilter, setDirectionFilter] = useState<"all" | "to" | "from">("all")
  const [issueFilter, setIssueFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [yearFilter, setYearFilter] = useState<string>("all")
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "doctor">("newest")
  const [filtersVisible, setFiltersVisible] = useState(false)
  const [newMenuOpen, setNewMenuOpen] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [waitingOverlays, setWaitingOverlays] = useState<Record<string, WaitingOverlay>>({})
  const [calAddedIds, setCalAddedIds] = useState<Record<string, boolean>>({})
  const [addingCalId, setAddingCalId] = useState<string | null>(null)

  // Contact log modal state (reused for "+ Log a call, portal message or email" or opening a contact entry)
  const [contactModal, setContactModal] = useState<{
    open: boolean
    provider?: CorrespondenceProviderRef | null
    openForm?: boolean
    highlightId?: string | null
  }>({ open: false })

  // Hydrate cached notes/letters/referrals & local overlays after mount (zero new Supabase queries)
  const [cachedNotes, setCachedNotes] = useState<HealthNote[]>([])
  const [cachedLetters, setCachedLetters] = useState<HealthLetter[]>([])
  const [cachedReferrals, setCachedReferrals] = useState<HealthReferral[]>([])

  useEffect(() => {
    setCachedNotes(getCachedItem<HealthNote[]>("notes", []))
    setCachedLetters(getCachedItem<HealthLetter[]>("letters", []))
    setCachedReferrals(getCachedItem<HealthReferral[]>("referrals", []))
    try {
      const rawW = localStorage.getItem(WAITING_OVERLAY_LS_KEY)
      if (rawW) setWaitingOverlays(JSON.parse(rawW))
      const rawC = localStorage.getItem(CAL_ADDED_LS_KEY)
      if (rawC) setCalAddedIds(JSON.parse(rawC))
    } catch {}
  }, [records])

  useEffect(() => {
    if (initialDoctorId) setDoctorFilter(initialDoctorId)
  }, [initialDoctorId])

  useEffect(() => {
    if (initialView) setView(initialView)
  }, [initialView])

  const persistWaitingOverlay = (key: string, nextVal: WaitingOverlay) => {
    setWaitingOverlays((prev) => {
      const next = { ...prev, [key]: nextVal }
      try {
        localStorage.setItem(WAITING_OVERLAY_LS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const issueLinkMap = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const l of issueLinks) {
      const key = `${l.item_type}:${l.item_id}`
      const arr = map.get(key) || []
      arr.push(l.issue_id)
      map.set(key, arr)
    }
    return map
  }, [issueLinks])

  const allItems = useMemo<HubCorrespondenceItem[]>(() => {
    const out: HubCorrespondenceItem[] = []

    // 1. Health Notes typed "Letter to a doctor" (direction: To)
    for (const n of cachedNotes) {
      if ((n.note_type || "").trim() !== "Letter to a doctor") continue
      const overlayKey = `note:${n.id}`
      const ov = waitingOverlays[overlayKey]
      const waiting = Boolean(ov?.waiting)
      const followUpDate = ov?.followUpDate || ""
      const overdueDays = waiting && followUpDate ? daysPastIso(followUpDate) : null
      const docName = resolveDoctorInfo(n.doctor_id, { name: n.doctor_name }, doctors).name
      const facName = resolveFacilityInfo(n.facility_id, { name: n.facility_name }, facilities).name
      out.push({
        id: overlayKey,
        sourceId: n.id,
        kind: "note_letter",
        typeLabel: "Letter to a doctor",
        direction: "to",
        date: n.date || n.created_at?.slice(0, 10) || "",
        doctorId: n.doctor_id || "",
        doctorName: docName || "",
        facilityId: n.facility_id || "",
        facilityName: facName || "",
        subject: n.title || "Letter to a doctor",
        summary: (n.text || "").trim().slice(0, 220),
        givenToDoctor: Boolean(n.given_to_doctor),
        givenMethod: n.given_method,
        waitingForReply: waiting,
        followUpDate,
        followUpDue: Boolean(waiting && followUpDate),
        noReplyDays: overdueDays && overdueDays > 0 ? overdueDays : null,
        issueIds: issueLinkMap.get(`note:${n.id}`) || [],
        rawNote: n,
      })
    }

    // 2. Letters from Doctors (received = From, sent = To)
    for (const l of cachedLetters) {
      const dir: "to" | "from" = (l.direction || "").toLowerCase() === "sent" ? "to" : "from"
      const overlayKey = `letter:${l.id}`
      const ov = waitingOverlays[overlayKey]
      const waiting = dir === "to" && Boolean(ov?.waiting)
      const followUpDate = ov?.followUpDate || ""
      const overdueDays = waiting && followUpDate ? daysPastIso(followUpDate) : null
      const docName = resolveDoctorInfo(l.doctor_id, { name: l.doctor_name }, doctors).name
      const facName = resolveFacilityInfo(l.facility_id, { name: l.facility_name }, facilities).name
      out.push({
        id: overlayKey,
        sourceId: l.id,
        kind: "letter",
        typeLabel: dir === "to" ? "Letter sent" : "Letter from doctor",
        direction: dir,
        date: l.date || l.created_at?.slice(0, 10) || "",
        doctorId: l.doctor_id || "",
        doctorName: docName || "",
        facilityId: l.facility_id || "",
        facilityName: facName || "",
        subject: l.attachment_name || (l.notes || "").split("\n")[0]?.slice(0, 80) || "Doctor letter",
        summary: (l.notes || "").trim().slice(0, 220),
        givenToDoctor: Boolean(l.given_to_doctor),
        givenMethod: l.given_method,
        waitingForReply: waiting,
        followUpDate,
        followUpDue: Boolean(waiting && followUpDate),
        noReplyDays: overdueDays && overdueDays > 0 ? overdueDays : null,
        issueIds: issueLinkMap.get(`letter:${l.id}`) || [],
        rawLetter: l,
      })
    }

    // 3. Contact-log entries (calls, portal messages, emails, in-person, voicemail)
    const contacts = extractCorrespondenceEntries(records).filter((c) => !isRecordArchived(c.rawRecord || c))
    for (const c of contacts) {
      const dir: "to" | "from" = c.direction === "outbound" ? "to" : "from"
      const meta = c.rawRecord?.item_metadata || {}
      const waiting =
        Boolean(meta.waitingForReply) ||
        c.followUpStatus === "Waiting on them" ||
        (c.followUpNeeded && c.followUpOwedBy === "them" && c.followUpStatus !== "Done")
      const openFu = isEntryOpenFollowUp(c)
      const followUpDate = c.followUpDate || String(meta.waitingFollowUpDate || "")
      const overdueDays = (waiting || openFu) && followUpDate ? daysPastIso(followUpDate) : null
      const docObj = c.providerType === "doctor" ? doctors.find((d) => d.id === c.providerId) : null
      const facObj = c.providerType === "facility" ? facilities.find((f) => f.id === c.providerId) : null
      out.push({
        id: `contact:${c.id}`,
        sourceId: c.id,
        kind: "contact",
        typeLabel: c.method || "Contact log",
        direction: dir,
        date: c.date || "",
        doctorId: c.providerType === "doctor" ? c.providerId : "",
        doctorName: c.providerType === "doctor" ? (docObj?.title || c.providerName) : "",
        facilityId: c.providerType === "facility" ? c.providerId : "",
        facilityName: c.providerType === "facility" ? (facObj?.title || c.providerName) : "",
        subject: c.subject || `${c.method} (${c.providerName})`,
        summary: (c.summary || "").trim().slice(0, 220),
        givenToDoctor: false,
        waitingForReply: waiting,
        followUpDate,
        followUpDue: openFu || Boolean(waiting && followUpDate),
        noReplyDays: waiting && overdueDays && overdueDays > 0 ? overdueDays : null,
        issueIds: issueLinkMap.get(`correspondence:${c.id}`) || [],
        rawContact: c,
      })
    }

    // 4. Referral events (requested, scheduled, seen — read-only with link to Referrals)
    for (const r of cachedReferrals) {
      const docName = resolveDoctorInfo(r.doctor_id || r.referred_by_doctor_id, { name: r.specialist_name || r.referred_by_name }, doctors).name
      const facName = resolveFacilityInfo(r.facility_id, { name: r.facility_name }, facilities).name
      const statusLower = (r.status || "").toLowerCase()
      const waiting = statusLower === "requested" || statusLower === "pending"
      out.push({
        id: `referral:${r.id}`,
        sourceId: r.id,
        kind: "referral",
        typeLabel: `Referral (${r.status || "requested"})`,
        direction: "to",
        date: r.date || r.created_at?.slice(0, 10) || "",
        doctorId: r.doctor_id || r.referred_by_doctor_id || "",
        doctorName: docName || "",
        facilityId: r.facility_id || "",
        facilityName: facName || "",
        subject: r.specialty || r.specialist_name || r.reason || "Specialist referral",
        summary: [r.reason, r.notes].filter(Boolean).join(" — ").slice(0, 220),
        givenToDoctor: Boolean(r.given_to_doctor),
        givenMethod: r.given_method,
        waitingForReply: waiting,
        followUpDate: "",
        followUpDue: waiting,
        noReplyDays: null,
        issueIds: issueLinkMap.get(`referral:${r.id}`) || [],
        rawReferral: r,
      })
    }

    return out
  }, [cachedNotes, cachedLetters, cachedReferrals, records, doctors, facilities, waitingOverlays, issueLinkMap])

  const availableYears = useMemo(() => {
    const set = new Set<string>()
    for (const it of allItems) {
      if (it.date && /^\d{4}/.test(it.date)) set.add(it.date.slice(0, 4))
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [allItems])

  const viewCounts = useMemo(
    () => ({
      timeline: allItems.length,
      to: allItems.filter((i) => i.direction === "to").length,
      from: allItems.filter((i) => i.direction === "from").length,
      contact: allItems.filter((i) => i.kind === "contact").length,
      followups: allItems.filter((i) => i.waitingForReply || i.followUpDue).length,
    }),
    [allItems]
  )

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const selectedDocObj = doctorFilter !== "all" ? doctors.find((d) => d.id === doctorFilter) : null
    const selectedDocName = (selectedDocObj?.title || "").trim().toLowerCase()

    return allItems
      .filter((item) => {
        if (view === "to" && item.direction !== "to") return false
        if (view === "from" && item.direction !== "from") return false
        if (view === "contact" && item.kind !== "contact") return false
        if (view === "followups" && !(item.waitingForReply || item.followUpDue)) return false

        if (doctorFilter !== "all") {
          const idMatch = item.doctorId === doctorFilter
          const nameMatch = selectedDocName && item.doctorName.trim().toLowerCase() === selectedDocName
          if (!idMatch && !nameMatch) return false
        }
        if (facilityFilter !== "all" && item.facilityId !== facilityFilter) return false
        if (typeFilter !== "all" && item.kind !== typeFilter) return false
        if (directionFilter !== "all" && item.direction !== directionFilter) return false
        if (issueFilter !== "all" && !item.issueIds.includes(issueFilter)) return false
        if (statusFilter === "waiting" && !item.waitingForReply) return false
        if (statusFilter === "followup" && !item.followUpDue) return false
        if (statusFilter === "given" && !item.givenToDoctor) return false
        if (yearFilter !== "all" && !item.date.startsWith(yearFilter)) return false

        if (q) {
          const hay = `${item.subject} ${item.summary} ${item.doctorName} ${item.facilityName} ${item.typeLabel}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortBy === "oldest") return (a.date || "9999").localeCompare(b.date || "9999")
        if (sortBy === "doctor") return (a.doctorName || "zzz").localeCompare(b.doctorName || "zzz")
        return (b.date || "").localeCompare(a.date || "")
      })
  }, [
    allItems,
    view,
    doctorFilter,
    facilityFilter,
    typeFilter,
    directionFilter,
    issueFilter,
    statusFilter,
    yearFilter,
    search,
    sortBy,
    doctors,
  ])

  const allExpanded =
    filteredItems.length > 0 && filteredItems.every((it) => Boolean(expandedIds[it.id]))

  const toggleExpandAll = () => {
    const nextVal = !allExpanded
    const map: Record<string, boolean> = {}
    filteredItems.forEach((it) => {
      map[it.id] = nextVal
    })
    setExpandedIds(map)
  }

  const handleToggleWaiting = async (item: HubCorrespondenceItem, waiting: boolean, followUpDate: string) => {
    if (item.kind === "contact" && item.rawContact?.rawRecord) {
      const raw = item.rawContact.rawRecord
      try {
        await updateItem(raw.id, {
          ...raw,
          item_metadata: {
            ...(raw.item_metadata || {}),
            waitingForReply: waiting,
            followUpNeeded: waiting ? true : raw.item_metadata?.followUpNeeded,
            followUpStatus: waiting ? "Waiting on them" : raw.item_metadata?.followUpStatus === "Waiting on them" ? "Done" : raw.item_metadata?.followUpStatus,
            followUpDate: followUpDate || raw.item_metadata?.followUpDate || "",
            waitingFollowUpDate: followUpDate || "",
          },
        })
        toast.success(waiting ? "Marked as awaiting reply" : "Updated reply status")
      } catch {
        toast.error("Failed to update contact status")
      }
      return
    }
    persistWaitingOverlay(item.id, { waiting, followUpDate })
    toast.success(waiting ? "Marked as awaiting reply" : "Cleared awaiting reply")
  }

  const handleAddToCalendar = async (item: HubCorrespondenceItem) => {
    if (calAddedIds[item.id]) {
      toast.info("Already added to Calendar")
      return
    }
    const targetDate = item.followUpDate || getLocalTodayIso()
    setAddingCalId(item.id)
    try {
      const res = await fetch("/api/google-calendar/create-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendarId: "primary",
          summary: "Health follow-up",
          start: targetDate,
          end: targetDate,
          allDay: true,
          description: "",
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Connect Google Calendar first to add events")
      }
      setCalAddedIds((prev) => {
        const next = { ...prev, [item.id]: true }
        try {
          localStorage.setItem(CAL_ADDED_LS_KEY, JSON.stringify(next))
        } catch {}
        return next
      })
      toast.success(`Added generic "Health follow-up" to Calendar for ${formatLocalMmDdYyyy(targetDate)}`)
    } catch (e: any) {
      toast.error(e?.message || "Could not add to Calendar")
    } finally {
      setAddingCalId(null)
    }
  }

  const handleOpenSource = (item: HubCorrespondenceItem) => {
    if (item.kind === "note_letter") {
      onNavigateTab("notes")
    } else if (item.kind === "letter") {
      onNavigateTab("letters")
    } else if (item.kind === "referral") {
      onNavigateTab("referrals")
    } else if (item.kind === "contact") {
      setContactModal({
        open: true,
        provider: item.doctorId
          ? { id: item.doctorId, name: item.doctorName || "Provider", type: "doctor" }
          : null,
        openForm: false,
        highlightId: item.sourceId,
      })
    }
  }

  const handlePrintFiltered = () => {
    if (typeof window === "undefined") return
    const win = window.open("", "_blank", "width=900,height=900")
    if (!win) {
      toast.error("Allow popups to print or save as PDF")
      return
    }
    const esc = (s: string) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
    const rowsHtml = filteredItems
      .map(
        (it) => `<tr>
          <td>${esc(formatDateOnly(it.date))}</td>
          <td>${it.direction === "to" ? "Sent →" : "Received ←"}</td>
          <td>${esc(it.typeLabel)}</td>
          <td>${esc(it.doctorName || it.facilityName || "—")}</td>
          <td><strong>${esc(it.subject)}</strong>${it.summary ? `<div class="sum">${esc(it.summary)}</div>` : ""}</td>
          <td>${[
            it.givenToDoctor ? "Given to doctor" : "",
            it.waitingForReply ? "Awaiting reply" : "",
            it.noReplyDays ? `No reply in ${it.noReplyDays}d` : "",
          ]
            .filter(Boolean)
            .join(", ") || "—"}</td>
        </tr>`
      )
      .join("")
    win.document.write(`<!doctype html><html><head><title>Correspondence Report</title><style>
      body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111;}
      h1{font-size:20px;margin:0 0 4px;}
      p{font-size:12px;color:#555;margin:0 0 16px;}
      table{width:100%;border-collapse:collapse;font-size:12px;}
      th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top;}
      th{background:#f3f4f6;}
      .sum{color:#555;font-size:11px;margin-top:2px;}
    </style></head><body>
      <h1>${esc(HEALTH_LABELS.CORRESPONDENCE)} (${filteredItems.length})</h1>
      <p>${esc(HEALTH_LABELS.CORRESPONDENCE_SUBTITLE)}</p>
      <table><thead><tr><th>Date</th><th>Direction</th><th>Type</th><th>Doctor / Office</th><th>Subject &amp; Summary</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <script>window.onload=function(){window.print();}</script>
    </body></html>`)
    win.document.close()
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-cyan-400" />
            <span>{HEALTH_LABELS.CORRESPONDENCE}</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">{HEALTH_LABELS.CORRESPONDENCE_SUBTITLE}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 relative">
          <HealthTooltip content={allExpanded ? "Collapse all correspondence rows" : "Expand all correspondence rows"}>
            <button
              type="button"
              onClick={toggleExpandAll}
              className="min-h-[38px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
            >
              {allExpanded ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{allExpanded ? "Collapse all" : "Expand all"}</span>
            </button>
          </HealthTooltip>

          <HealthTooltip content="Print or save the filtered correspondence list as PDF">
            <button
              type="button"
              onClick={handlePrintFiltered}
              className="min-h-[38px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Print / PDF</span>
            </button>
          </HealthTooltip>

          <div className="relative">
            <HealthTooltip content="Create a new letter, log a received letter, or log a call/portal message">
              <button
                type="button"
                onClick={() => setNewMenuOpen((v) => !v)}
                className="min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
              >
                <Plus className="h-4 w-4" />
                <span>New</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </HealthTooltip>

            {newMenuOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 z-40 w-64 rounded-xl bg-slate-950 border border-slate-700 shadow-2xl p-1.5 space-y-1"
                onMouseLeave={() => setNewMenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false)
                    router.push("/?page=type-health-records&tab=notes&openNewNote=letter")
                    onNavigateTab("notes")
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Write a letter to a doctor</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false)
                    router.push("/?page=type-health-records&tab=letters&openNewLetter=received")
                    onNavigateTab("letters")
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                >
                  <Mail className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>Log a letter or record received</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false)
                    const docObj = doctorFilter !== "all" ? doctors.find((d) => d.id === doctorFilter) : null
                    setContactModal({
                      open: true,
                      provider: docObj ? { id: docObj.id, name: docObj.title, type: "doctor" } : null,
                      openForm: true,
                      highlightId: null,
                    })
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                >
                  <MessageSquare className="h-4 w-4 text-cyan-400 shrink-0" />
                  <span>Log a call, portal message or email</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Segmented Control Views */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-900/90 border border-white/10">
        {(
          [
            { id: "timeline", label: "Timeline", count: viewCounts.timeline },
            { id: "to", label: "To doctors", count: viewCounts.to },
            { id: "from", label: "From doctors", count: viewCounts.from },
            { id: "contact", label: "Contact log", count: viewCounts.contact },
            { id: "followups", label: "Follow-ups", count: viewCounts.followups },
          ] as const
        ).map((tab) => {
          const active = view === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${active ? "bg-white/20" : "bg-white/10 text-slate-400"}`}>
                {tab.count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Search + Filters + Sort Toolbar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject, doctor, notes, method..."
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Sort correspondence"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 px-2.5 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-200"
          >
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="doctor">Sort: Doctor</option>
          </select>

          <button
            type="button"
            onClick={() => setFiltersVisible((v) => !v)}
            className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              filtersVisible || doctorFilter !== "all" || facilityFilter !== "all" || typeFilter !== "all" || directionFilter !== "all" || issueFilter !== "all" || statusFilter !== "all" || yearFilter !== "all"
                ? "bg-blue-600/20 border-blue-500/40 text-blue-200"
                : "bg-slate-900 border-white/10 text-slate-300 hover:text-white"
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Filters</span>
          </button>
        </div>

        {filtersVisible && (
          <div className="p-3 rounded-2xl bg-slate-900/90 border border-white/10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
            <select value={doctorFilter} onChange={(e) => setDoctorFilter(e.target.value)} className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
              <option value="all">All doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
            <select value={facilityFilter} onChange={(e) => setFacilityFilter(e.target.value)} className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
              <option value="all">All facilities</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>{f.title}</option>
              ))}
            </select>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
              <option value="all">All types</option>
              <option value="note_letter">Letter to a doctor</option>
              <option value="letter">Letters from Doctors</option>
              <option value="contact">Contact log</option>
              <option value="referral">Referrals</option>
            </select>
            <select value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value as any)} className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
              <option value="all">All directions</option>
              <option value="to">I sent (To)</option>
              <option value="from">I received (From)</option>
            </select>
            <select value={issueFilter} onChange={(e) => setIssueFilter(e.target.value)} className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
              <option value="all">All health issues</option>
              {healthIssues.map((hi) => (
                <option key={hi.id} value={hi.id}>{hi.title}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
              <option value="all">All statuses</option>
              <option value="waiting">Awaiting reply</option>
              <option value="followup">Follow-up due</option>
              <option value="given">Given to doctor</option>
            </select>
            <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
              <option value="all">All years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Active doctor filter pill */}
      {doctorFilter !== "all" && (
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 inline-flex items-center gap-1.5 font-semibold">
            Filtered to: {doctors.find((d) => d.id === doctorFilter)?.title || "Doctor"}
            <button type="button" onClick={() => setDoctorFilter("all")} className="hover:text-white cursor-pointer" aria-label="Clear doctor filter">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
      )}

      {/* Aggregated List */}
      <div className="space-y-2">
        {filteredItems.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-900/60 border border-dashed border-white/10 text-center space-y-1">
            <MessageSquare className="h-8 w-8 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">No correspondence items match this view.</p>
            <p className="text-xs text-slate-500">Use &ldquo;+ New&rdquo; to write a letter to a doctor, log a received letter, or log a call/portal message.</p>
          </div>
        ) : (
          filteredItems.map((item) => {
            const isOpen = Boolean(expandedIds[item.id])
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-slate-900/90 border border-white/10 hover:border-white/20 transition-colors overflow-hidden"
              >
                <div
                  onClick={() => setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                  className="p-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                    <HealthTooltip content={item.direction === "to" ? "Sent by me (To doctor/office)" : "Received from doctor/office"}>
                      <span
                        className={`h-6 w-6 rounded-lg inline-flex items-center justify-center shrink-0 border ${
                          item.direction === "to"
                            ? "bg-blue-500/15 border-blue-500/35 text-blue-300"
                            : "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                        }`}
                      >
                        {item.direction === "to" ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        )}
                      </span>
                    </HealthTooltip>

                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {formatDateOnly(item.date)}
                    </span>

                    <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-bold text-slate-200 shrink-0">
                      {item.typeLabel}
                    </span>

                    {(item.doctorName || item.facilityName) && (
                      <span className="text-xs font-bold text-cyan-300 truncate max-w-[160px]">
                        {item.doctorName || item.facilityName}
                      </span>
                    )}

                    <span className="text-xs font-semibold text-white truncate max-w-[260px]">
                      {item.subject}
                    </span>
                  </div>

                  {/* Status chips + Open link */}
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0" onClick={(e) => e.stopPropagation()}>
                    {item.givenToDoctor && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-300">
                        Given to doctor
                      </span>
                    )}
                    {item.noReplyDays ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-200 inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> No reply in {item.noReplyDays}d
                      </span>
                    ) : item.waitingForReply ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-300">
                        Awaiting reply
                      </span>
                    ) : item.followUpDue ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-[10px] font-bold text-rose-300">
                        Follow-up due
                      </span>
                    ) : null}

                    {item.issueIds.slice(0, 2).map((iid) => {
                      const hi = healthIssues.find((x) => x.id === iid)
                      if (!hi) return null
                      return (
                        <span key={iid} className="px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-[10px] font-semibold text-rose-200 truncate max-w-[110px]">
                          {hi.title}
                        </span>
                      )
                    })}

                    <button
                      type="button"
                      onClick={() => handleOpenSource(item)}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-blue-600/25 border border-white/10 text-[11px] font-bold text-blue-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Open</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="px-4 pb-3 pt-2 border-t border-white/5 bg-slate-950/60 space-y-2.5 text-xs">
                    {item.summary && <p className="text-slate-300 whitespace-pre-wrap">{item.summary}</p>}

                    {/* Awaiting reply + follow-up date + Add to Calendar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {(item.direction === "to" || item.kind === "contact") && item.kind !== "referral" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={item.waitingForReply}
                              onChange={(e) =>
                                handleToggleWaiting(item, e.target.checked, item.followUpDate || getLocalTodayIso())
                              }
                              className="h-4 w-4 accent-amber-500"
                            />
                            <span className="font-semibold">Waiting for reply</span>
                          </label>
                          {item.waitingForReply && (
                            <input
                              type="date"
                              value={item.followUpDate}
                              onChange={(e) => handleToggleWaiting(item, true, e.target.value)}
                              className="h-8 px-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
                              aria-label="Follow-up date"
                            />
                          )}
                        </div>
                      )}

                      {(item.waitingForReply || item.followUpDue) && (
                        <HealthTooltip content="Adds a generic 'Health follow-up' reminder to your Calendar (no duplicates)">
                          <button
                            type="button"
                            disabled={addingCalId === item.id || Boolean(calAddedIds[item.id])}
                            onClick={() => handleAddToCalendar(item)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 border border-cyan-500/35 text-cyan-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CalendarIcon className="h-3.5 w-3.5" />
                            <span>
                              {calAddedIds[item.id]
                                ? "Added to Calendar"
                                : addingCalId === item.id
                                  ? "Adding..."
                                  : "Add to Calendar"}
                            </span>
                          </button>
                        </HealthTooltip>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Shared Contact Log Modal for logging or inspecting calls/portal messages/emails */}
      <CorrespondenceLogModal
        isOpen={contactModal.open}
        onClose={() => setContactModal((prev) => ({ ...prev, open: false }))}
        mode={contactModal.provider ? "provider" : "master"}
        provider={contactModal.provider}
        initialOpenForm={contactModal.openForm}
        initialHighlightId={contactModal.highlightId}
        records={records}
        doctors={doctors}
        facilities={facilities}
        addItem={addItem}
        updateItem={updateItem}
        deleteItem={deleteItem}
      />
    </div>
  )
}
