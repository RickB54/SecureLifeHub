"use client"

import React, { useState, useEffect } from "react"
import {
  X,
  Calendar as CalendarIcon,
  CalendarPlus,
  Clock,
  MapPin,
  ExternalLink,
  Stethoscope,
  Link2,
  Unlink,
  Plus,
  Edit3,
  AlertTriangle,
  Printer,
  FileDown,
  Shield,
  LogOut,
  Check,
  RefreshCw,
  SlidersHorizontal,
  User,
  Building2,
  Copy,
  Bell,
  Users,
  Mail,
  ChevronDown,
  ChevronUp,
  Archive,
  Trash2,
  CheckSquare,
  Square,
  Flag,
} from "lucide-react"
import { getCalendarItemKind, getOpenTarget } from "@/lib/calendar-item-routing"
import { toast } from "sonner"
import { getCachedHealthRecords } from "@/lib/health-store"
import { findAppCreatedMedGoogleEvents } from "@/lib/google-calendar-med-guard"
import { supabase } from "@/lib/supabase"
import type { GoogleCalendarItem } from "@/lib/google-calendar"
import {
  CALENDAR_SECTIONS,
  CalendarAppSettings,
  CalendarSectionKey,
  SlhCalendarItem,
  UnifiedCalendarEvent,
  formatShortTime,
  isLikelyBusinessCalendar,
  isWritableCalendar,
} from "@/lib/calendar-section-config"
import {
  descriptionToPlainText,
  formatFriendlyEventRange,
  formatGoogleReminders,
  isGmailCreatedEvent,
  sanitizeEventDescriptionHtml,
} from "@/lib/calendar-format"
import {
  findMatchingSlhAppointment,
  sortAppointmentsByProximity,
  suggestDoctorAndFacility,
  toDateTimeLocalValue,
} from "@/lib/health-appointments"
import type { DoctorOption, FacilityOption } from "@/components/health-ui/health-field-helpers"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { exportCalendarAgendaPdf, PrintableCalendarRow } from "@/lib/calendar-pdf-export"
import {
  DEFAULT_GCAL_GUIDE_CONFIG,
  normalizeGcalGuideConfig,
  type GoogleConnectionMode,
} from "@/lib/google-calendar-guide"
import {
  GOOGLE_NOT_CONNECTED_ERROR,
  LOCAL_CALENDAR_COLOR,
  resolveAddEventDestination,
  type AdminDefaultCalendarDestination,
  type CalendarEventDestination,
  type GoogleWriteVerificationResult,
  type LocalCalendarEvent,
  type LocalCalendarEventInput,
} from "@/lib/local-calendar-helpers"
import { GoogleCalendarHelpButton } from "./google-calendar-setup-guide"

// ==============================================================================
// 1. EVENT DETAIL / ACTION SHEET
// ==============================================================================

export interface QuickAddAppointmentPayload {
  title: string
  date: string
  location: string
  doctor: string
  doctor_id: string | null
  facility_name: string
  facility_id: string | null
  specialty: string
  copyDetails: boolean
}

interface EventActionSheetProps {
  event: UnifiedCalendarEvent | null
  onClose: () => void
  slhAppointments: SlhCalendarItem[]
  savedDoctors: DoctorOption[]
  savedFacilities: FacilityOption[]
  calendars: GoogleCalendarItem[]
  selectedCalendarIds: string[]
  onQuickAddAppointment: (ev: UnifiedCalendarEvent, data: QuickAddAppointmentPayload) => Promise<void>
  onLinkToAppointment: (ev: UnifiedCalendarEvent, slhApptId: string, copyDetails: boolean) => Promise<void>
  onUnlinkAppointment: (ev: UnifiedCalendarEvent) => Promise<void>
  onOpenAppointment: (slhApptId: string) => void
  onUpdateLinkedAppointment: (params: {
    slhItem: SlhCalendarItem
    title: string
    date: string
    location: string
    notes: string
    syncToGoogle: boolean
  }) => Promise<{ notFoundInGoogle?: boolean; movedToCalendarId?: string | null }>
  onUseGoogleTime: (ev: UnifiedCalendarEvent) => Promise<void>
  onRecreateInGoogle: (ev: UnifiedCalendarEvent, calendarId: string) => Promise<void>
  onDeleteSlhAppointment?: (slhItem: SlhCalendarItem) => Promise<void>
  onArchiveSlhAppointment?: (slhItem: SlhCalendarItem) => Promise<void>
  onDeleteGoogleEvent?: (ev: UnifiedCalendarEvent) => Promise<{ ok: boolean; needsGoogleCalendar?: boolean; error?: string }>
  isConnected?: boolean
  isExpired?: boolean
  allowLocalCalendar?: boolean
  onEditLocalEvent?: (localEv: LocalCalendarEvent) => void
  onDuplicateLocalEvent?: (localEv: LocalCalendarEvent) => Promise<void>
  onDeleteLocalEvent?: (localEv: LocalCalendarEvent) => Promise<boolean>
  onCopyLocalToGoogle?: (localEv: LocalCalendarEvent) => Promise<GoogleWriteVerificationResult>
  onMoveGoogleToLocal?: (ev: UnifiedCalendarEvent) => Promise<{ ok: boolean; error?: string }>
  hideDetails?: boolean
  onOpenTarget?: (route: string) => void
  onUpdateTodo?: (
    todoItem: any,
    patch: {
      title: string
      due_date: string | null
      due_time: string | null
      priority: "none" | "low" | "medium" | "high"
      notes: string
    }
  ) => Promise<{ ok: boolean; error?: string }>
  onToggleTodoComplete?: (todoItem: any) => Promise<{ ok: boolean; error?: string }>
  onDeleteTodo?: (todoItem: any) => Promise<{ ok: boolean; error?: string }>
}

export function EventActionSheet({
  event,
  onClose,
  slhAppointments,
  savedDoctors,
  savedFacilities,
  calendars,
  onQuickAddAppointment,
  onLinkToAppointment,
  onUnlinkAppointment,
  onOpenAppointment,
  onUpdateLinkedAppointment,
  onUseGoogleTime,
  onRecreateInGoogle,
  onDeleteSlhAppointment,
  onArchiveSlhAppointment,
  onDeleteGoogleEvent,
  isConnected = false,
  isExpired = false,
  allowLocalCalendar = true,
  onEditLocalEvent,
  onDuplicateLocalEvent,
  onDeleteLocalEvent,
  onCopyLocalToGoogle,
  onMoveGoogleToLocal,
  hideDetails = false,
  onOpenTarget,
  onUpdateTodo,
  onToggleTodoComplete,
  onDeleteTodo,
}: EventActionSheetProps) {
  const [linkingMode, setLinkingMode] = useState(false)
  const [selectedApptId, setSelectedApptId] = useState("")
  const [quickAddStep, setQuickAddStep] = useState<"idle" | "smart-check" | "form">("idle")
  const [smartMatch, setSmartMatch] = useState<SlhCalendarItem | null>(null)
  const [qaTitle, setQaTitle] = useState("")
  const [qaDate, setQaDate] = useState("")
  const [qaLocation, setQaLocation] = useState("")
  const [qaDoctor, setQaDoctor] = useState("")
  const [qaDoctorId, setQaDoctorId] = useState<string | null>(null)
  const [qaFacility, setQaFacility] = useState("")
  const [qaFacilityId, setQaFacilityId] = useState<string | null>(null)
  const [qaSpecialty, setQaSpecialty] = useState("")
  const [editingSlh, setEditingSlh] = useState(false)
  const [editTitle, setEditTitle] = useState("")
  const [editDate, setEditDate] = useState("")
  const [editLocation, setEditLocation] = useState("")
  const [editNotes, setEditNotes] = useState("")
  const [busy, setBusy] = useState(false)
  const [missingInGoogleCalId, setMissingInGoogleCalId] = useState<string | null>(null)
  const [showFullDetails, setShowFullDetails] = useState(false)
  const [gmailHintOpen, setGmailHintOpen] = useState(false)
  const [copyDetailsToAppt, setCopyDetailsToAppt] = useState(true)
  const [googleDeleteFallback, setGoogleDeleteFallback] = useState<string | null>(null)
  const [editingTodo, setEditingTodo] = useState(false)
  const [todoTitle, setTodoTitle] = useState("")
  const [todoDueDate, setTodoDueDate] = useState("")
  const [todoDueTime, setTodoDueTime] = useState("")
  const [todoPriority, setTodoPriority] = useState<"none" | "low" | "medium" | "high">("none")
  const [todoNotes, setTodoNotes] = useState("")
  const [todoError, setTodoError] = useState<string | null>(null)

  useEffect(() => {
    if (!event) return
    setLinkingMode(false)
    setSelectedApptId("")
    setQuickAddStep("idle")
    setSmartMatch(null)
    setEditingSlh(false)
    setEditingTodo(false)
    setTodoError(null)
    setMissingInGoogleCalId(null)
    setShowFullDetails(false)
    setGmailHintOpen(false)
    setCopyDetailsToAppt(true)
    setGoogleDeleteFallback(null)

    const rawTodo = event.slhItem?.todoItem
    if (rawTodo) {
      setTodoTitle(String(rawTodo.title || ""))
      setTodoDueDate(String(rawTodo.due_date || ""))
      setTodoDueTime(String(rawTodo.due_time || ""))
      setTodoPriority((rawTodo.priority || "none") as "none" | "low" | "medium" | "high")
      setTodoNotes(String(rawTodo.notes || ""))
    }

    const suggested = suggestDoctorAndFacility(
      {
        title: event.title,
        location: event.location,
        description: descriptionToPlainText(event.description),
      },
      savedDoctors,
      savedFacilities
    )
    setQaTitle(event.title || "")
    setQaDate(toDateTimeLocalValue(event.startRaw, event.allDay))
    setQaLocation(event.location || suggested.facility?.address || "")
    setQaDoctor(suggested.doctor?.name || "")
    setQaDoctorId(suggested.doctor?.id || null)
    setQaFacility(suggested.facility?.name || "")
    setQaFacilityId(suggested.facility?.id || null)
    setQaSpecialty(suggested.doctor?.specialty || "")

    if (event.slhItem) {
      setEditTitle(event.slhItem.title || "")
      const raw = event.slhItem.date || ""
      setEditDate(raw.length >= 16 ? raw.slice(0, 16) : raw.slice(0, 10))
      setEditLocation(event.slhItem.location || "")
      setEditNotes(event.slhItem.notes || "")
    }
  }, [event, savedDoctors, savedFacilities])

  if (!event) return null

  const itemKind = getCalendarItemKind(event)
  const openTarget = getOpenTarget(event)
  const todoItem = event.slhItem?.todoItem || null
  const isTodoCompleted = todoItem?.status === "completed"
  const todoPriorityVal = String(todoItem?.priority || event.slhItem?.todoPriority || "none")
  const todoListNameVal = String(event.slhItem?.todoListName || "").trim()

  const writableCals = calendars.filter(isWritableCalendar)
  const targetRecreateCal =
    writableCals.find((c) => c.id === event.googleEvent?.calendarId) ||
    writableCals.find((c) => c.primary) ||
    writableCals[0]

  // Sort SLH appointments soonest-to-the-event first
  const sortedAppts = sortAppointmentsByProximity(slhAppointments, event.startTs)
  const apptOptions = sortedAppts.map((a) => {
    const labelRange = formatFriendlyEventRange(a.date, undefined, !!a.allDay).label
    return {
      value: a.id,
      label: `${a.title}${labelRange ? ` — ${labelRange}` : ""}`,
    }
  })

  const doctorOptions = savedDoctors.map((d) => ({
    value: d.name,
    label: d.specialty ? `${d.name} (${d.specialty})` : d.name,
  }))
  const facilityOptions = savedFacilities.map((f) => ({
    value: f.name,
    label: f.address ? `${f.name} — ${f.address}` : f.name,
  }))

  const handleStartAddToHealth = () => {
    setLinkingMode(false)
    const match = findMatchingSlhAppointment(event, slhAppointments)
    if (match) {
      setSmartMatch(match)
      setQuickAddStep("smart-check")
    } else {
      setSmartMatch(null)
      setQuickAddStep("form")
    }
  }

  const friendlyRange = formatFriendlyEventRange(event.startRaw, event.endRaw, event.allDay)
  const remindersLabel = formatGoogleReminders(event.googleEvent?.reminders)
  const organizerLabel =
    event.googleEvent?.organizer?.displayName || event.googleEvent?.organizer?.email || null
  const guestCount = event.googleEvent?.attendeesCount || 0
  const eventStatus = event.googleEvent?.status || null
  const fromGmail = isGmailCreatedEvent(event.googleEvent)

  const plainDetails = descriptionToPlainText(event.description)
  const isLongDetails = plainDetails.length > 600
  const displayHtml = sanitizeEventDescriptionHtml(
    isLongDetails && !showFullDetails ? `${plainDetails.slice(0, 600)}…` : event.description
  )

  return (
    <div
      className="fixed inset-0 z-[100070] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#151820] border border-white/15 flex flex-col max-h-[90vh] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scrollable Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: event.calendarColor }}
              />
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-300">
                {event.calendarName}
              </span>
              {event.source === "local" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-500/20 border border-teal-400/40 text-[10px] font-bold text-teal-200">
                  Local
                </span>
              )}
              {itemKind === "todo" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-200">
                  {isTodoCompleted ? <CheckSquare className="h-3 w-3" /> : <Square className="h-3 w-3" />}
                  {isTodoCompleted ? "To-Do · Done" : "To-Do"}
                </span>
              )}
              {itemKind === "todo" && todoPriorityVal !== "none" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold uppercase text-amber-200">
                  <Flag className="h-2.5 w-2.5" /> {todoPriorityVal}
                </span>
              )}
              {itemKind === "todo" && todoListNameVal && (
                <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-semibold text-gray-300">
                  {todoListNameVal}
                </span>
              )}
              {event.isAppointment && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                  <Stethoscope className="h-3 w-3" /> In Health Appointments
                </span>
              )}
              {eventStatus && (
                <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-semibold uppercase text-gray-400">
                  {eventStatus}
                </span>
              )}
              {event.hasConflict && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/35 text-[10px] font-bold text-red-300">
                  <AlertTriangle className="h-3 w-3" /> Conflict
                </span>
              )}
            </div>
            <h3 className="text-base font-black text-white leading-snug flex items-center gap-2">
              {itemKind === "todo" && (
                isTodoCompleted ? (
                  <CheckSquare className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <Square className="h-4 w-4 text-slate-400 shrink-0" />
                )
              )}
              <span className={itemKind === "todo" && isTodoCompleted ? "line-through text-gray-400" : ""}>
                {hideDetails && itemKind === "todo"
                  ? "To-Do item"
                  : itemKind === "todo" && todoItem?.title
                    ? todoItem.title
                    : event.title}
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Date/Time + Duration, Location w/ Maps & Copy, Reminders, Guests/Organizer, Doctor/Facility Chips */}
        <div className="space-y-2.5 text-xs text-gray-300 bg-black/40 border border-white/10 rounded-2xl p-3.5">
          <div className="flex items-center gap-2 flex-wrap">
            <Clock className="h-3.5 w-3.5 text-blue-400 shrink-0" />
            <span className="font-semibold text-white">{friendlyRange.label}</span>
            {friendlyRange.duration && (
              <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] text-gray-400 font-semibold">
                {friendlyRange.duration}
              </span>
            )}
          </div>

          {event.location && (
            <div className="space-y-1.5">
              <div className="flex items-start gap-2">
                <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span className="break-words">{event.location}</span>
              </div>
              <div className="flex items-center gap-1.5 pl-5 flex-wrap">
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-[10px] font-bold text-blue-300"
                >
                  <ExternalLink className="h-2.5 w-2.5" /> Open in Maps
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(event.location || "")
                    toast.success("Address copied")
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-gray-300 cursor-pointer"
                >
                  <Copy className="h-2.5 w-2.5" /> Copy address
                </button>
              </div>
            </div>
          )}

          {remindersLabel && (
            <div className="flex items-center gap-2">
              <Bell className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="text-gray-300">{remindersLabel}</span>
            </div>
          )}

          {(organizerLabel || guestCount > 0) && (
            <div className="flex items-center gap-3 flex-wrap text-[11px] text-gray-400">
              {organizerLabel && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3 w-3 text-gray-400" /> Organizer: <strong className="text-gray-200">{organizerLabel}</strong>
                </span>
              )}
              {guestCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3 text-gray-400" /> {guestCount} {guestCount === 1 ? "guest" : "guests"}
                </span>
              )}
            </div>
          )}

          {(event.slhItem?.doctor || event.slhItem?.facility) && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              {event.slhItem.doctor && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-500/15 border border-blue-500/30 text-[11px] font-semibold text-blue-200">
                  <User className="h-3 w-3" /> {event.slhItem.doctor}
                </span>
              )}
              {event.slhItem.facility && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-500/15 border border-teal-500/30 text-[11px] font-semibold text-teal-200">
                  <Building2 className="h-3 w-3" /> {event.slhItem.facility}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Collapsed "Created from an email" note */}
        {fromGmail && (
          <div className="rounded-2xl bg-blue-500/10 border border-blue-500/25 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setGmailHintOpen((v) => !v)}
              className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-blue-200 font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-blue-400" /> Created from an email
              </span>
              {gmailHintOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {gmailHintOpen && (
              <div className="px-3.5 pb-2.5 text-[11px] text-blue-100/80">
                Limited details from Gmail: open in Google Calendar for more.
              </div>
            )}
          </div>
        )}

        {/* Sanitized Details Section (~600 chars + Show more/less + Copy details + own scroll area) */}
        {plainDetails && (
          <div className="rounded-2xl bg-black/40 border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">Details</span>
              <HealthTooltip content="Copy plain-text event details">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(plainDetails)
                    toast.success("Details copied")
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-gray-300 cursor-pointer"
                >
                  <Copy className="h-2.5 w-2.5" /> Copy details
                </button>
              </HealthTooltip>
            </div>
            <div
              className="max-h-56 overflow-y-auto pr-1 text-xs text-gray-200 leading-relaxed space-y-1.5 [&_a]:text-blue-400 [&_a]:underline [&_h1]:text-sm [&_h1]:font-bold [&_h2]:text-xs [&_h2]:font-bold [&_h3]:text-xs [&_h3]:font-bold [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4"
              dangerouslySetInnerHTML={{ __html: displayHtml }}
            />
            {isLongDetails && (
              <button
                type="button"
                onClick={() => setShowFullDetails((v) => !v)}
                className="text-[11px] font-bold text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                {showFullDetails ? "Show less" : "Show more"}
              </button>
            )}
          </div>
        )}

        {/* Time Difference Warning for Linked Appointment */}
        {event.source === "linked" && event.timeDiffers && event.slhItem && (
          <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/35 space-y-2 text-xs">
            <div className="font-bold text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              Google time differs from SLH appointment
            </div>
            <div className="text-[11px] text-amber-100/80">
              Google: {event.dateKey} {formatShortTime(event.startRaw, event.allDay)} &bull; SLH: {event.slhItem.date}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await onUseGoogleTime(event)
                    onClose()
                  } finally {
                    setBusy(false)
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
              >
                Use Google time
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    const res = await onUpdateLinkedAppointment({
                      slhItem: event.slhItem!,
                      title: event.slhItem!.title,
                      date: event.slhItem!.date,
                      location: event.slhItem!.location || "",
                      notes: event.slhItem!.notes || "",
                      syncToGoogle: true,
                    })
                    if (res.notFoundInGoogle) {
                      setMissingInGoogleCalId(targetRecreateCal?.id || "primary")
                    } else {
                      onClose()
                    }
                  } finally {
                    setBusy(false)
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
              >
                Keep SLH time
              </button>
            </div>
          </div>
        )}

        {/* 404 Re-create prompt if linked Google event was moved/deleted */}
        {missingInGoogleCalId && (
          <div className="p-3 rounded-2xl bg-red-500/15 border border-red-500/35 space-y-2 text-xs">
            <p className="text-red-200 font-semibold">
              The linked Google event was not found in your selected calendars (it may have been deleted).
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await onRecreateInGoogle(event, missingInGoogleCalId)
                  setMissingInGoogleCalId(null)
                  onClose()
                } finally {
                  setBusy(false)
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
            >
              Re-create in {targetRecreateCal?.summary || "Primary"}
            </button>
          </div>
        )}

        {/* Smart Check before adding to Health Appointments */}
        {quickAddStep === "smart-check" && smartMatch && event.source === "google" && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-2.5 text-xs">
            <div className="font-bold text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>Looks like &ldquo;{smartMatch.title}&rdquo;</span>
            </div>
            <p className="text-[11px] text-amber-100/80">
              {formatFriendlyEventRange(smartMatch.date, undefined, !!smartMatch.allDay).label}
              {smartMatch.location ? ` • ${smartMatch.location}` : ""}
            </p>
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await onLinkToAppointment(event, smartMatch.id, copyDetailsToAppt)
                    onClose()
                  } finally {
                    setBusy(false)
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Link to it (Recommended)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setQuickAddStep("form")}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-gray-200 text-xs font-semibold cursor-pointer"
              >
                Add as new anyway
              </button>
              <button
                type="button"
                onClick={() => setQuickAddStep("idle")}
                className="px-2.5 py-1.5 rounded-lg text-gray-400 hover:text-white text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Quick Add to Health Appointments Form (one screen, prefilled, editable) */}
        {quickAddStep === "form" && event.source === "google" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!qaTitle.trim()) {
                toast.error("Please enter a title.")
                return
              }
              setBusy(true)
              try {
                await onQuickAddAppointment(event, {
                  title: qaTitle.trim(),
                  date: qaDate || toDateTimeLocalValue(event.startRaw, event.allDay),
                  location: qaLocation.trim(),
                  doctor: qaDoctor.trim(),
                  doctor_id: qaDoctorId,
                  facility_name: qaFacility.trim(),
                  facility_id: qaFacilityId,
                  specialty: qaSpecialty.trim(),
                  copyDetails: copyDetailsToAppt,
                })
                onClose()
              } finally {
                setBusy(false)
              }
            }}
            className="p-3.5 rounded-2xl bg-blue-500/[0.06] border border-blue-500/25 space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                <CalendarPlus className="h-3.5 w-3.5" /> Quick Add to Health Appointments
              </span>
              <span className="text-[10px] text-gray-400">Links to this Google event (no duplicate)</span>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Title</label>
              <input
                required
                value={qaTitle}
                onChange={(e) => setQaTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-black border border-white/10 text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Date &amp; Time</label>
                <input
                  type="datetime-local"
                  value={qaDate}
                  onChange={(e) => setQaDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-black border border-white/10 text-white"
                  style={{ colorScheme: "dark" }}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Location</label>
                <input
                  value={qaLocation}
                  onChange={(e) => setQaLocation(e.target.value)}
                  placeholder="Address or clinic..."
                  className="w-full px-3 py-1.5 rounded-xl bg-black border border-white/10 text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <SmartSelect
                compact
                fieldKey="doctor_name"
                label="Doctor"
                value={qaDoctor}
                onChange={(val) => {
                  setQaDoctor(val)
                  const doc = savedDoctors.find((d) => d.name === val)
                  setQaDoctorId(doc?.id || null)
                  if (doc?.specialty && !qaSpecialty) setQaSpecialty(doc.specialty)
                  if (doc?.facility && !qaFacility) {
                    const fac = savedFacilities.find((f) => f.name === doc.facility)
                    setQaFacility(doc.facility)
                    setQaFacilityId(fac?.id || null)
                  }
                }}
                defaults={doctorOptions}
                placeholder="Select or add doctor..."
              />
              <SmartSelect
                compact
                fieldKey="facility_name"
                label="Facility"
                value={qaFacility}
                onChange={(val) => {
                  setQaFacility(val)
                  const fac = savedFacilities.find((f) => f.name === val)
                  setQaFacilityId(fac?.id || null)
                  if (fac?.address && !qaLocation) setQaLocation(fac.address)
                }}
                defaults={facilityOptions}
                placeholder="Select or add facility..."
              />
            </div>

            <SmartSelect
              compact
              fieldKey="specialty"
              label="Specialty"
              value={qaSpecialty}
              onChange={setQaSpecialty}
              placeholder="Select or add specialty..."
            />

            {plainDetails && (
              <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={copyDetailsToAppt}
                  onChange={(e) => setCopyDetailsToAppt(e.target.checked)}
                />
                <span>Copy event details into notes</span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setQuickAddStep("idle")}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                {busy ? "Saving..." : "Save to Health Appointments"}
              </button>
            </div>
          </form>
        )}

        {/* Link Google Event to Existing SLH Appointment */}
        {linkingMode && event.source === "google" && (
          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
            <SmartSelect
              compact
              fieldKey="calendar_link_appointment"
              label="Select existing SLH appointment (closest first)"
              value={selectedApptId}
              onChange={setSelectedApptId}
              defaults={apptOptions}
              placeholder={apptOptions.length > 0 ? "Choose SLH appointment..." : "No SLH appointments found"}
            />
            {plainDetails && (
              <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={copyDetailsToAppt}
                  onChange={(e) => setCopyDetailsToAppt(e.target.checked)}
                />
                <span>Copy event details into appointment notes</span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkingMode(false)}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-xs text-gray-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedApptId || busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await onLinkToAppointment(event, selectedApptId, copyDetailsToAppt)
                    onClose()
                  } finally {
                    setBusy(false)
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
              >
                Save Link
              </button>
            </div>
          </div>
        )}

        {/* Edit SLH Appointment inline (updates Google event if linked) */}
        {editingSlh && event.slhItem && (
          <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5 text-xs">
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Title</label>
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Date &amp; Time</label>
              <input
                type={editDate.includes("T") ? "datetime-local" : "date"}
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                style={{ colorScheme: "dark" }}
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Location</label>
              <input
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingSlh(false)}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    const res = await onUpdateLinkedAppointment({
                      slhItem: event.slhItem!,
                      title: editTitle,
                      date: editDate,
                      location: editLocation,
                      notes: editNotes,
                      syncToGoogle: Boolean(event.slhItem?.google_event_id),
                    })
                    if (res.notFoundInGoogle) {
                      setMissingInGoogleCalId(targetRecreateCal?.id || "primary")
                    } else {
                      onClose()
                    }
                  } finally {
                    setBusy(false)
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        )}

        {/* Inline To-Do Edit Form */}
        {editingTodo && itemKind === "todo" && todoItem && onUpdateTodo && (
          <div className="p-3.5 rounded-2xl bg-black/50 border border-emerald-500/35 space-y-2.5 text-xs">
            <div className="font-bold text-emerald-300">Edit To-Do</div>
            {todoError && (
              <div role="alert" className="p-2 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200">
                {todoError}
              </div>
            )}
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Title</label>
              <input
                aria-label="To-Do title"
                value={todoTitle}
                onChange={(e) => setTodoTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Due Date</label>
                <input
                  type="date"
                  aria-label="To-Do due date"
                  value={todoDueDate}
                  onChange={(e) => setTodoDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                  style={{ colorScheme: "dark" }}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Due Time</label>
                <input
                  type="time"
                  aria-label="To-Do due time"
                  value={todoDueTime}
                  onChange={(e) => setTodoDueTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                  style={{ colorScheme: "dark" }}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Priority</label>
                <select
                  aria-label="To-Do priority"
                  value={todoPriority}
                  onChange={(e) => setTodoPriority(e.target.value as "none" | "low" | "medium" | "high")}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                >
                  <option value="none">None</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Notes</label>
              <textarea
                rows={2}
                aria-label="To-Do notes"
                value={todoNotes}
                onChange={(e) => setTodoNotes(e.target.value)}
                placeholder="Optional notes..."
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setEditingTodo(false)
                  setTodoError(null)
                }}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!todoTitle.trim()) {
                    setTodoError("Task title is required.")
                    return
                  }
                  setBusy(true)
                  setTodoError(null)
                  try {
                    const res = await onUpdateTodo(todoItem, {
                      title: todoTitle.trim(),
                      due_date: todoDueDate || null,
                      due_time: todoDueTime || null,
                      priority: todoPriority,
                      notes: todoNotes,
                    })
                    if (res.ok) {
                      onClose()
                    } else {
                      setTodoError(res.error || "Could not save To-Do changes.")
                    }
                  } finally {
                    setBusy(false)
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                Save To-Do
              </button>
            </div>
          </div>
        )}

        </div>

        {/* Sticky Footer Action Buttons (always visible even when Link or Quick Add form is open) */}
        <div className="sticky bottom-0 px-5 py-3.5 bg-[#151820]/95 backdrop-blur-md border-t border-white/10 flex flex-wrap items-center gap-2 shrink-0">
          {event.source === "google" && (
            <>
              <HealthTooltip content="Add this event to Health Appointments (checks for matching appointments first)">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartAddToHealth}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                    quickAddStep !== "idle"
                      ? "bg-blue-600 text-white border-blue-500"
                      : "bg-blue-600/20 hover:bg-blue-600/30 border-blue-500/30 text-blue-300"
                  }`}
                >
                  <CalendarPlus className="h-3.5 w-3.5" /> Add to Health Appointments
                </button>
              </HealthTooltip>
              <HealthTooltip content="Link this Google event to an existing Health Appointment">
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddStep("idle")
                    setLinkingMode((v) => !v)
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                    linkingMode
                      ? "bg-purple-600 text-white border-purple-500"
                      : "bg-purple-600/20 hover:bg-purple-600/30 border-purple-500/30 text-purple-300"
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" /> Link to an existing appointment
                </button>
              </HealthTooltip>
            </>
          )}

          {itemKind === "todo" && todoItem && (
            <>
              <HealthTooltip content="Open this task in the To-Do app">
                <button
                  type="button"
                  data-calendar-open-todo-btn="true"
                  aria-label="Open in To-Do"
                  onClick={() => {
                    if (onOpenTarget) onOpenTarget(openTarget.route)
                    onClose()
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  <CheckSquare className="h-3.5 w-3.5" /> Open in To-Do
                </button>
              </HealthTooltip>
              {!editingTodo && onUpdateTodo && (
                <HealthTooltip content="Edit this to-do's title, due date, time, priority, or notes">
                  <button
                    type="button"
                    data-calendar-edit-todo-btn="true"
                    aria-label="Edit to-do"
                    onClick={() => setEditingTodo(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-bold text-emerald-300 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                </HealthTooltip>
              )}
              {onToggleTodoComplete && (
                <HealthTooltip content={isTodoCompleted ? "Re-open this to-do" : "Mark this to-do as completed"}>
                  <button
                    type="button"
                    data-calendar-toggle-todo-btn="true"
                    disabled={busy}
                    aria-label={isTodoCompleted ? "Mark to-do open" : "Mark to-do done"}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        const res = await onToggleTodoComplete(todoItem)
                        if (res.ok) onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/35 text-xs font-bold text-blue-200 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" /> {isTodoCompleted ? "Mark open" : "Mark done"}
                  </button>
                </HealthTooltip>
              )}
              {onDeleteTodo && (
                <HealthTooltip content="Delete this to-do (moves to 30-day Trash in To-Do)">
                  <button
                    type="button"
                    data-calendar-delete-todo-btn="true"
                    disabled={busy}
                    aria-label="Delete to-do"
                    onClick={async () => {
                      if (!window.confirm("Delete this to-do?")) return
                      setBusy(true)
                      try {
                        const res = await onDeleteTodo(todoItem)
                        if (res.ok) onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-xs font-bold text-red-300 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </HealthTooltip>
              )}
            </>
          )}

          {event.slhItem && itemKind !== "todo" && itemKind !== "appointment" && (
            <HealthTooltip content={`Open this item in ${openTarget.appName}`}>
              <button
                type="button"
                aria-label={openTarget.label}
                onClick={() => {
                  if (onOpenTarget) onOpenTarget(openTarget.route)
                  onClose()
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" /> {openTarget.label}
              </button>
            </HealthTooltip>
          )}

          {event.slhItem && itemKind === "appointment" && (
            <>
              <HealthTooltip content="Open this appointment in Health Hub">
                <button
                  type="button"
                  onClick={() => {
                    onOpenAppointment(event.slhItem!.id)
                    onClose()
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  <Stethoscope className="h-3.5 w-3.5" /> Open appointment
                </button>
              </HealthTooltip>
              {!editingSlh && (
                <HealthTooltip content="Edit appointment details inline">
                  <button
                    type="button"
                    aria-label="Edit appointment"
                    onClick={() => setEditingSlh(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-bold text-emerald-300 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                </HealthTooltip>
              )}
              {onArchiveSlhAppointment && (
                <HealthTooltip content="Hides it from the list, keeps the record. Restore from Archived.">
                  <button
                    type="button"
                    data-calendar-archive-health-btn="true"
                    disabled={busy}
                    aria-label="Archive appointment"
                    onClick={async () => {
                      if (!window.confirm("Archive this Health Hub appointment? You can restore it anytime from Archived.")) return
                      setBusy(true)
                      try {
                        await onArchiveSlhAppointment(event.slhItem!)
                        onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-bold text-amber-200 cursor-pointer disabled:opacity-50"
                  >
                    <Archive className="h-3.5 w-3.5" /> Archive
                  </button>
                </HealthTooltip>
              )}
              {onDeleteSlhAppointment && (
                <HealthTooltip content="Delete permanently">
                  <button
                    type="button"
                    data-calendar-delete-health-btn="true"
                    disabled={busy}
                    aria-label="Delete permanently"
                    onClick={async () => {
                      if (!window.confirm(`Delete Health Appointment "${event.slhItem!.title}" permanently? This will not delete any separate Google Calendar event.`)) return
                      setBusy(true)
                      try {
                        await onDeleteSlhAppointment(event.slhItem!)
                        onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-xs font-bold text-red-300 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </HealthTooltip>
              )}
              {event.source === "linked" && (
                <HealthTooltip content="Remove link to Google event (deletes nothing)">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await onUnlinkAppointment(event)
                        onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-bold text-amber-300 cursor-pointer"
                  >
                    <Unlink className="h-3.5 w-3.5" /> Unlink
                  </button>
                </HealthTooltip>
              )}
            </>
          )}

          {event.source === "local" && event.localEvent && (
            <>
              {onEditLocalEvent && (
                <HealthTooltip content="Edit this Local Calendar event">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Edit local event"
                    onClick={() => {
                      const target = event.localEvent!
                      onClose()
                      onEditLocalEvent(target)
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/40 text-xs font-bold text-teal-200 cursor-pointer disabled:opacity-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                </HealthTooltip>
              )}
              {onDuplicateLocalEvent && (
                <HealthTooltip content="Create a duplicate copy in your Local Calendar">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Duplicate local event"
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await onDuplicateLocalEvent(event.localEvent!)
                        onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer disabled:opacity-50"
                  >
                    <Copy className="h-3.5 w-3.5" /> Duplicate
                  </button>
                </HealthTooltip>
              )}
              {onCopyLocalToGoogle && isConnected && !isExpired && (
                <HealthTooltip content="Copy this local event to your Google Calendar (keeps your local copy)">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Copy to Google Calendar"
                    onClick={async () => {
                      if (!window.confirm(`Copy "${event.title}" to your Google Calendar?`)) return
                      setBusy(true)
                      try {
                        const res = await onCopyLocalToGoogle(event.localEvent!)
                        if (res.ok) onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600/25 hover:bg-blue-600/35 border border-blue-400/40 text-xs font-bold text-blue-200 cursor-pointer disabled:opacity-50"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" /> Copy to Google Calendar
                  </button>
                </HealthTooltip>
              )}
              {onDeleteLocalEvent && (
                <HealthTooltip content="Delete this Local Calendar event permanently">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Delete local event permanently"
                    onClick={async () => {
                      if (!window.confirm(`Delete Local Calendar event "${event.title}" permanently?`)) return
                      setBusy(true)
                      try {
                        const ok = await onDeleteLocalEvent(event.localEvent!)
                        if (ok) onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-xs font-bold text-red-300 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </HealthTooltip>
              )}
            </>
          )}

          {event.googleEvent && (
            <>
              {onMoveGoogleToLocal && allowLocalCalendar && (
                <HealthTooltip content="Save a copy in your Local Calendar and remove it from Google Calendar only after saving succeeds">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Move to Local Calendar"
                    onClick={async () => {
                      if (!window.confirm(`Move "${event.title}" to your Local Calendar? It will only be deleted from Google Calendar after Local Calendar confirms saving.`)) return
                      setBusy(true)
                      try {
                        const res = await onMoveGoogleToLocal(event)
                        if (res.ok) onClose()
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-400/35 text-xs font-bold text-teal-200 cursor-pointer disabled:opacity-50"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" /> Move to Local Calendar
                  </button>
                </HealthTooltip>
              )}
              {event.googleEvent.htmlLink && (
                <HealthTooltip content="Open this event in Google Calendar">
                  <a
                    href={event.googleEvent.htmlLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open in Google Calendar"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-blue-400" /> Open in Google Calendar
                  </a>
                </HealthTooltip>
              )}
              {onDeleteGoogleEvent && (
                <HealthTooltip content="Delete permanently">
                  <button
                    type="button"
                    data-calendar-delete-google-btn="true"
                    disabled={busy}
                    aria-label="Delete Google Calendar event permanently"
                    onClick={async () => {
                      if (!window.confirm(`Delete Google Calendar event "${event.title}"? This only affects the Google Calendar event.`)) return
                      setBusy(true)
                      setGoogleDeleteFallback(null)
                      try {
                        const res = await onDeleteGoogleEvent(event)
                        if (res.ok) {
                          onClose()
                        } else {
                          setGoogleDeleteFallback(
                            res.error || "This is a Google Calendar event. Delete it in Google Calendar"
                          )
                        }
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-xs font-bold text-red-300 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete{event.slhItem ? " Google Event" : ""}
                  </button>
                </HealthTooltip>
              )}
            </>
          )}
        </div>

        {googleDeleteFallback && (
          <div
            data-google-delete-fallback="true"
            className="mx-5 mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2"
          >
            <span>This is a Google Calendar event. Delete it in Google Calendar</span>
            <a
              href={event.googleEvent?.htmlLink || "https://calendar.google.com"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold"
            >
              <ExternalLink className="h-3 w-3" /> Open in Google Calendar
            </a>
          </div>
        )}
      </div>
    </div>
  )
}

// ==============================================================================
// 2. ADD EVENT MODAL
// ==============================================================================

interface AddEventModalProps {
  open: boolean
  initialDate: string // YYYY-MM-DD
  onClose: () => void
  calendars: GoogleCalendarItem[]
  defaultCalendarId: string
  defaultReminders: number[]
  defaultMedical?: boolean
  isConnected?: boolean
  isExpired?: boolean
  allowLocalCalendar?: boolean
  adminDefaultDestination?: AdminDefaultCalendarDestination
  initialDestination?: CalendarEventDestination | null
  editingLocalEvent?: LocalCalendarEvent | null
  onConnectGoogle?: () => void
  onCreateEvent: (payload: {
    summary: string
    start: string
    end: string
    allDay: boolean
    calendarId: string
    location: string
    description: string
    reminders: number[]
    isMedical: boolean
    includeDetails: boolean
  }) => Promise<GoogleWriteVerificationResult>
  onCreateLocalEvent?: (input: LocalCalendarEventInput) => Promise<{ ok: boolean; error?: string }>
  onUpdateLocalEvent?: (id: string, input: LocalCalendarEventInput) => Promise<{ ok: boolean; error?: string }>
}

export function AddEventModal({
  open,
  initialDate,
  onClose,
  calendars,
  defaultCalendarId,
  defaultReminders,
  defaultMedical = false,
  isConnected = false,
  isExpired = false,
  allowLocalCalendar = true,
  adminDefaultDestination = "auto",
  initialDestination = null,
  editingLocalEvent = null,
  onConnectGoogle,
  onCreateEvent,
  onCreateLocalEvent,
  onUpdateLocalEvent,
}: AddEventModalProps) {
  const writableCals = calendars.filter(isWritableCalendar)
  const resolvedDest = resolveAddEventDestination({
    isConnected,
    isExpired,
    adminDefaultDestination,
    allowLocalCalendar,
    forcedDestination: editingLocalEvent ? "local" : initialDestination,
  })

  const [destination, setDestination] = useState<CalendarEventDestination>(resolvedDest.destination)
  const [title, setTitle] = useState("")
  const [dateStr, setDateStr] = useState(initialDate)
  const [startTime, setStartTime] = useState("09:00")
  const [endTime, setEndTime] = useState("10:00")
  const [allDay, setAllDay] = useState(false)
  const [calendarId, setCalendarId] = useState(defaultCalendarId || "primary")
  const [location, setLocation] = useState("")
  const [description, setDescription] = useState("")
  const [reminderVal, setReminderVal] = useState(String(defaultReminders[0] ?? 30))
  const [isMedical, setIsMedical] = useState(defaultMedical)
  const [includeDetails, setIncludeDetails] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setSubmitError(null)
      if (editingLocalEvent) {
        setDestination("local")
        setTitle(editingLocalEvent.title || "")
        setAllDay(Boolean(editingLocalEvent.all_day))
        setDateStr(String(editingLocalEvent.start_at || initialDate).slice(0, 10))
        if (!editingLocalEvent.all_day && editingLocalEvent.start_at?.includes("T")) {
          setStartTime(editingLocalEvent.start_at.slice(11, 16) || "09:00")
        } else {
          setStartTime("09:00")
        }
        if (!editingLocalEvent.all_day && editingLocalEvent.end_at?.includes("T")) {
          setEndTime(editingLocalEvent.end_at.slice(11, 16) || "10:00")
        } else {
          setEndTime("10:00")
        }
        setLocation(editingLocalEvent.location || "")
        setDescription(editingLocalEvent.description || "")
        setReminderVal(
          editingLocalEvent.reminder_minutes !== null && editingLocalEvent.reminder_minutes !== undefined
            ? String(editingLocalEvent.reminder_minutes)
            : String(defaultReminders[0] ?? 30)
        )
        setIsMedical(false)
        setIncludeDetails(true)
      } else {
        const nextDest = resolveAddEventDestination({
          isConnected,
          isExpired,
          adminDefaultDestination,
          allowLocalCalendar,
          forcedDestination: initialDestination,
        })
        setDestination(nextDest.destination)
        setDateStr(initialDate || new Date().toISOString().slice(0, 10))
        setTitle(defaultMedical && nextDest.destination === "google" ? "Doctor appointment" : "")
        setAllDay(false)
        setStartTime("09:00")
        setEndTime("10:00")
        setLocation("")
        setDescription("")
        setIsMedical(defaultMedical && nextDest.destination === "google")
        setIncludeDetails(false)
        const fallbackCal =
          writableCals.find((c) => c.id === defaultCalendarId)?.id ||
          writableCals.find((c) => c.primary)?.id ||
          writableCals[0]?.id ||
          "primary"
        setCalendarId(fallbackCal)
        setReminderVal(String(defaultReminders[0] ?? 30))
      }
    }
  }, [
    open,
    initialDate,
    defaultCalendarId,
    defaultMedical,
    isConnected,
    isExpired,
    allowLocalCalendar,
    adminDefaultDestination,
    initialDestination,
    editingLocalEvent,
  ])

  if (!open) return null

  const calOptions = writableCals.map((c) => ({
    value: c.id,
    label: c.primary ? `${c.summary} (Primary)` : c.summary,
  }))

  const reminderOptions = [
    { value: "0", label: "At time of event" },
    { value: "10", label: "10 minutes before" },
    { value: "15", label: "15 minutes before" },
    { value: "30", label: "30 minutes before" },
    { value: "60", label: "1 hour before" },
    { value: "1440", label: "1 day before" },
  ]

  const buildLocalInput = (): LocalCalendarEventInput => {
    const start_at = allDay ? dateStr : `${dateStr}T${startTime}:00`
    const end_at = allDay ? dateStr : `${dateStr}T${endTime}:00`
    const mins = parseInt(reminderVal, 10)
    return {
      title: title.trim() || "New Event",
      start_at,
      end_at,
      all_day: allDay,
      location: location.trim() || null,
      description: description.trim() || null,
      reminder_minutes: Number.isFinite(mins) ? mins : null,
      color: LOCAL_CALENDAR_COLOR,
      recurrence: null,
    }
  }

  const handleSaveToLocal = async () => {
    if (!dateStr) {
      setSubmitError("Please select a date.")
      return
    }
    setSaving(true)
    setSubmitError(null)
    try {
      const input = buildLocalInput()
      const res = editingLocalEvent && onUpdateLocalEvent
        ? await onUpdateLocalEvent(editingLocalEvent.id, input)
        : onCreateLocalEvent
          ? await onCreateLocalEvent(input)
          : { ok: false, error: "Local Calendar is not available." }

      if (res.ok) {
        onClose()
      } else {
        setSubmitError(res.error || "Failed to save to Local Calendar.")
      }
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dateStr) {
      setSubmitError("Please select a date.")
      return
    }
    if (destination === "local") {
      await handleSaveToLocal()
      return
    }

    setSaving(true)
    setSubmitError(null)
    try {
      const start = allDay ? dateStr : `${dateStr}T${startTime}:00`
      const end = allDay ? dateStr : `${dateStr}T${endTime}:00`
      const mins = parseInt(reminderVal, 10)
      const res = await onCreateEvent({
        summary: isMedical && !includeDetails ? "Doctor appointment" : title.trim() || "New Event",
        start,
        end,
        allDay,
        calendarId,
        location: location.trim(),
        description: description.trim(),
        reminders: Number.isFinite(mins) ? [mins] : [],
        isMedical,
        includeDetails,
      })
      if (res?.ok) {
        onClose()
      } else {
        // Keep form open and preserve all typed fields on any error
        setSubmitError(res?.error || GOOGLE_NOT_CONNECTED_ERROR)
      }
    } catch (err: any) {
      setSubmitError(err?.message || GOOGLE_NOT_CONNECTED_ERROR)
    } finally {
      setSaving(false)
    }
  }

  const googleEnabled = Boolean(isConnected && !isExpired)

  return (
    <div
      className="fixed inset-0 z-[100070] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-[#151820] border border-white/15 p-5 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <Plus className="h-4 w-4 text-blue-400" />{" "}
            {editingLocalEvent ? "Edit Local Event" : "Add Event"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Event modal"
            className="p-1.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Destination Selector (connected) OR Local Calendar banner (unconnected) */}
        {!editingLocalEvent && (
          googleEnabled ? (
            allowLocalCalendar ? (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase text-gray-400 block">
                  Save to
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <HealthTooltip content="Create this event in your connected Google Calendar">
                    <button
                      type="button"
                      aria-label="Save to Google Calendar"
                      onClick={() => {
                        setDestination("google")
                        setSubmitError(null)
                      }}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        destination === "google"
                          ? "bg-blue-600/25 border-blue-400/60 text-blue-100"
                          : "bg-black/40 border-white/10 text-gray-400 hover:text-white"
                      }`}
                    >
                      Google Calendar
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Save only inside this app (never sent to Google Calendar)">
                    <button
                      type="button"
                      aria-label="Save to Local Calendar"
                      onClick={() => {
                        setDestination("local")
                        setIsMedical(false)
                        setSubmitError(null)
                      }}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        destination === "local"
                          ? "bg-teal-600/25 border-teal-400/60 text-teal-100"
                          : "bg-black/40 border-white/10 text-gray-400 hover:text-white"
                      }`}
                    >
                      Local Calendar
                    </button>
                  </HealthTooltip>
                </div>
              </div>
            ) : null
          ) : (
            <div
              data-local-only-banner="true"
              className="p-3 rounded-2xl bg-teal-500/10 border border-teal-400/35 text-xs text-teal-100 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 font-bold text-teal-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-teal-400 inline-block" />
                  Local Calendar
                </span>
                {onConnectGoogle && (
                  <HealthTooltip content="Connect your Google account so you can also save events to Google Calendar">
                    <button
                      type="button"
                      onClick={onConnectGoogle}
                      aria-label="Connect Google Calendar"
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Connect Google Calendar
                    </button>
                  </HealthTooltip>
                )}
              </div>
              <p className="text-[11px] text-teal-100/85">
                Saved on this app only. Connect Google Calendar to also use Google.
              </p>
            </div>
          )
        )}

        {/* Clear Error Banner with Recovery Buttons (never drops form data) */}
        {submitError && (
          <div
            role="alert"
            data-add-event-error="true"
            className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/45 text-xs text-rose-100 space-y-2.5"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
              <span className="leading-snug">{submitError}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onConnectGoogle && (
                <button
                  type="button"
                  onClick={onConnectGoogle}
                  aria-label="Connect Google Calendar"
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                >
                  Connect Google Calendar
                </button>
              )}
              {allowLocalCalendar && onCreateLocalEvent && destination === "google" && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveToLocal()}
                  aria-label="Save to Local Calendar"
                  className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save to Local Calendar
                </button>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {destination === "google" && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isMedical}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setIsMedical(checked)
                    if (checked && !includeDetails) setTitle("Doctor appointment")
                  }}
                />
                <span className="font-semibold">Medical appointment (generic Google title)</span>
              </label>
              {isMedical && (
                <label className="inline-flex items-center gap-1.5 text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDetails}
                    onChange={(e) => setIncludeDetails(e.target.checked)}
                  />
                  <span>Include details</span>
                </label>
              )}
            </div>
          )}

          <div>
            <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Title</label>
            <input
              required
              disabled={isMedical && !includeDetails}
              value={isMedical && !includeDetails ? "Doctor appointment" : title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Event title..."
              className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Date</label>
              <input
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                style={{ colorScheme: "dark" }}
              />
            </div>
            {!allDay && (
              <>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Start</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                    style={{ colorScheme: "dark" }}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">End</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                    style={{ colorScheme: "dark" }}
                  />
                </div>
              </>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            <span>All-day event (no timezone shift)</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {destination === "google" ? (
              <SmartSelect
                compact
                fieldKey="calendar_target"
                label="Calendar (Writable)"
                value={calendarId}
                onChange={setCalendarId}
                defaults={calOptions.length > 0 ? calOptions : [{ value: "primary", label: "Primary" }]}
                placeholder="Select calendar..."
              />
            ) : (
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">
                  Calendar
                </label>
                <div className="px-3 py-2 rounded-xl bg-teal-500/10 border border-teal-400/35 text-teal-200 font-bold flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-teal-400 inline-block shrink-0" />
                  <span>Local Calendar</span>
                </div>
              </div>
            )}
            <SmartSelect
              compact
              fieldKey="calendar_reminder"
              label="Reminder"
              value={reminderVal}
              onChange={setReminderVal}
              defaults={reminderOptions}
              placeholder="Reminder..."
            />
          </div>

          {(!isMedical || includeDetails) && (
            <>
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Location</label>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Optional location..."
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional notes..."
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`px-5 py-2 rounded-xl disabled:opacity-50 text-white font-bold cursor-pointer ${
                destination === "local"
                  ? "bg-teal-600 hover:bg-teal-500"
                  : "bg-blue-600 hover:bg-blue-500"
              }`}
            >
              {saving
                ? "Saving..."
                : editingLocalEvent
                  ? "Save Local Event"
                  : destination === "local"
                    ? "Save to Local Calendar"
                    : "Create in Google Calendar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ==============================================================================
// 3. PRINT / PDF EXPORT MODAL
// ==============================================================================

interface CalendarPdfModalProps {
  open: boolean
  onClose: () => void
  viewTitle: string
  defaultFrom: string
  defaultTo: string
  events: UnifiedCalendarEvent[]
}

export function CalendarPdfModal({
  open,
  onClose,
  viewTitle,
  defaultFrom,
  defaultTo,
  events,
}: CalendarPdfModalProps) {
  const [fromDate, setFromDate] = useState(defaultFrom)
  const [toDate, setToDate] = useState(defaultTo)

  useEffect(() => {
    if (open) {
      setFromDate(defaultFrom)
      setToDate(defaultTo)
    }
  }, [open, defaultFrom, defaultTo])

  if (!open) return null

  const filtered = events.filter((e) => e.dateKey >= fromDate && e.dateKey <= toDate)

  const runExport = (mode: "download" | "print") => {
    const rows: PrintableCalendarRow[] = filtered.map((e) => ({
      date: e.dateKey,
      time: formatShortTime(e.startRaw, e.allDay),
      title: e.title,
      calendar: e.calendarName,
      location: e.location || "",
    }))
    exportCalendarAgendaPdf({
      title: `Calendar Agenda — ${viewTitle}`,
      subtitle: `${fromDate} to ${toDate} (${rows.length} items)`,
      rows,
      mode,
    })
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[100070] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-[#151820] border border-white/15 p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <Printer className="h-4 w-4 text-cyan-400" /> Print / Export Calendar PDF
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
              style={{ colorScheme: "dark" }}
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black border border-white/10 text-white"
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        <p className="text-xs text-gray-400">
          Includes <strong>{filtered.length}</strong> agenda items from your selected calendars (Letter size, generated in browser).
        </p>

        <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => runExport("print")}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
          <button
            type="button"
            onClick={() => runExport("download")}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" /> Download PDF
          </button>
        </div>
      </div>
    </div>
  )
}

// ==============================================================================
// 4. COMPACT CALENDAR SETTINGS DRAWER
// ==============================================================================

interface CalendarSettingsDrawerProps {
  open: boolean
  onClose: () => void
  isConnected: boolean
  isExpired: boolean
  onConnect: () => void
  onDisconnect: () => void
  calendars: GoogleCalendarItem[]
  googleEvents?: any[]
  selectedCalendarIds: string[]
  onToggleCalendar: (id: string) => void
  settings: CalendarAppSettings
  onUpdateSettings: (next: CalendarAppSettings) => void
  isAdmin?: boolean
  onOpenGuide?: () => void
  scrollToAdminGuide?: boolean
}

export function CalendarSettingsDrawer({
  open,
  onClose,
  isConnected,
  isExpired,
  onConnect,
  onDisconnect,
  calendars,
  googleEvents = [],
  selectedCalendarIds,
  onToggleCalendar,
  settings,
  onUpdateSettings,
  isAdmin = false,
  onOpenGuide,
  scrollToAdminGuide = false,
}: CalendarSettingsDrawerProps) {
  useEffect(() => {
    if (!open || !scrollToAdminGuide || !isAdmin) return
    const timer = window.setTimeout(() => {
      const el = document.getElementById("calendar-admin-guide-settings")
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    }, 120)
    return () => window.clearTimeout(timer)
  }, [open, scrollToAdminGuide, isAdmin])

  if (!open) return null

  const guideCfg = normalizeGcalGuideConfig(settings.googleGuideConfig)

  const writableCals = calendars.filter(isWritableCalendar)
  const writableOptions =
    writableCals.length > 0
      ? writableCals.map((c) => ({ value: c.id, label: c.primary ? `${c.summary} (Primary)` : c.summary }))
      : [{ value: "primary", label: "Primary" }]

  const sectionCalOptions = [
    { value: "primary", label: "Default (Primary)" },
    ...calendars.map((c) => ({
      value: c.id,
      label: `${c.summary}${c.primary ? " (Primary)" : ""}${isLikelyBusinessCalendar(c) ? " [Business]" : ""}`,
    })),
  ]

  return (
    <div
      className="fixed inset-0 z-[100065] bg-black/70 backdrop-blur-sm flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#151820] border-l border-white/15 p-5 overflow-y-auto space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-base font-black text-white flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-blue-400" /> Calendar Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Google Connection + Reconnect Banner */}
        <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-white">Google Calendar</span>
            <div className="flex items-center gap-1.5">
              {onOpenGuide && (
                <GoogleCalendarHelpButton onOpenGuide={onOpenGuide} compact />
              )}
              {isConnected && !isExpired ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Connected
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {isExpired ? "Session Expired" : "Disconnected"}
                </span>
              )}
            </div>
          </div>
          {isExpired && (
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200">
              Your Google session expired. Click Reconnect to resume calendar sync.
            </div>
          )}
          <div className="flex gap-2">
            {!isConnected || isExpired ? (
              <button
                type="button"
                onClick={onConnect}
                className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" /> {isExpired ? "Reconnect Google" : "Connect Google"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onDisconnect}
                className="flex-1 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" /> Disconnect
              </button>
            )}
          </div>
        </div>

        {/* Calendars to Display */}
        {calendars.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Calendars to Display
            </h3>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {calendars.map((cal) => {
                const checked = selectedCalendarIds.includes(cal.id)
                return (
                  <label
                    key={cal.id}
                    className="flex items-center gap-2.5 p-2 rounded-xl bg-black/30 border border-white/5 hover:border-white/15 cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleCalendar(cal.id)}
                    />
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cal.backgroundColor || "#3b82f6" }}
                    />
                    <span className="text-gray-200 truncate flex-1">
                      {cal.primary ? `${cal.summary} (Primary)` : cal.summary}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {/* Preferences (all SmartSelect) */}
        <div className="space-y-3">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-gray-400">Preferences</h3>
          <SmartSelect
            compact
            fieldKey="calendar_default_new"
            label="Default calendar for new events"
            value={settings.defaultNewEventCalendarId}
            onChange={(val) => onUpdateSettings({ ...settings, defaultNewEventCalendarId: val })}
            defaults={writableOptions}
          />
          <div className="grid grid-cols-2 gap-2.5">
            <SmartSelect
              compact
              fieldKey="calendar_week_start"
              label="Week starts on"
              value={String(settings.weekStartsOn)}
              onChange={(val) =>
                onUpdateSettings({ ...settings, weekStartsOn: val === "1" ? 1 : 0 })
              }
              defaults={[
                { value: "0", label: "Sunday" },
                { value: "1", label: "Monday" },
              ]}
            />
            <SmartSelect
              compact
              fieldKey="calendar_upcoming_range"
              label="Upcoming range"
              value={String(settings.upcomingDays)}
              onChange={(val) => {
                const n = parseInt(val, 10)
                onUpdateSettings({
                  ...settings,
                  upcomingDays: n === 30 || n === 90 ? n : 60,
                })
              }}
              defaults={[
                { value: "30", label: "30 days" },
                { value: "60", label: "60 days" },
                { value: "90", label: "90 days" },
              ]}
            />
          </div>

          {/* Medication Privacy Guard: default OFF for everyone */}
          <div className="p-3 rounded-xl bg-black/35 border border-white/10 space-y-2.5">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">
                  Show medications on the Calendar page
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">
                  Off by default. Keeps taken doses, refills, and medication reminders out of the in-app Calendar page.
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(settings.showMedicationsOnCalendar)}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    showMedicationsOnCalendar: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-blue-500 cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-3 cursor-pointer pt-2 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">
                  Include medication reminders in Google Calendar
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">
                  Off by default. Medications, doses, refills, and Pill Box items are never exported to Google Calendar unless you turn this on.
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(settings.includeMedicationReminders)}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    includeMedicationReminders: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-blue-500 cursor-pointer shrink-0"
              />
            </label>

            {isConnected && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const cached = getCachedHealthRecords() || []
                    const matches = findAppCreatedMedGoogleEvents(googleEvents, cached)
                    if (matches.length === 0) {
                      toast.info(
                        "No SLH-created medication events were found in Google Calendar. To remove any manually: open calendar.google.com, search the med name or 'Taken:', open the event, click Delete, and choose 'All events' if recurring.",
                        { duration: 9000 }
                      )
                      return
                    }
                    const previewTitles = matches
                      .slice(0, 8)
                      .map((m) => `• ${m.title}`)
                      .join("\n")
                    const moreLine = matches.length > 8 ? `\n...and ${matches.length - 8} more` : ""
                    const ok = window.confirm(
                      `Found ${matches.length} SLH medication event${matches.length === 1 ? "" : "s"} in Google Calendar:\n\n${previewTitles}${moreLine}\n\nDelete only these ${matches.length} medication event${matches.length === 1 ? "" : "s"}? Your other events will not be touched.`
                    )
                    if (!ok) return
                    let removed = 0
                    const { data: sessData } = await supabase.auth.getSession()
                    const token = sessData?.session?.access_token
                    for (const item of matches) {
                      try {
                        const resp = await fetch("/api/google-calendar/delete-event", {
                          method: "DELETE",
                          headers: {
                            "Content-Type": "application/json",
                            ...(token ? { Authorization: `Bearer ${token}` } : {}),
                          },
                          body: JSON.stringify({
                            eventId: item.eventId,
                            calendarId: item.calendarId,
                          }),
                        })
                        if (resp.ok || resp.status === 404) {
                          removed += 1
                        }
                      } catch {}
                    }
                    toast.success(`Removed ${removed} of ${matches.length} SLH medication event${matches.length === 1 ? "" : "s"} from Google Calendar.`)
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-bold cursor-pointer transition-colors"
                >
                  Remove medication events from Google Calendar
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Admin-only Google Calendar Setup Guide Settings */}
        {isAdmin && (
          <div
            id="calendar-admin-guide-settings"
            className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-400/30 space-y-3"
          >
            <div>
              <h3 className="text-[11px] font-black uppercase tracking-wider text-blue-300">
                Admin: Google Calendar Setup Guide
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Adapts the setup guide shown to users when connecting their Google Calendar.
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gcal-admin-connection-mode"
                className="block text-xs font-bold text-white"
              >
                Google connection mode
              </label>
              <HealthTooltip content="Controls whether users see Testing mode, Published unverified warning steps, or Verified steps">
                <select
                  id="gcal-admin-connection-mode"
                  aria-label="Google connection mode"
                  value={guideCfg.mode}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      googleGuideConfig: {
                        ...guideCfg,
                        mode: e.target.value as GoogleConnectionMode,
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white focus:outline-none focus:border-blue-400"
                >
                  <option value="testing">
                    Testing (users must be added by email, reconnect weekly)
                  </option>
                  <option value="published_unverified">
                    Published, unverified (users see the warning screen)
                  </option>
                  <option value="verified">
                    Verified (no warning)
                  </option>
                </select>
              </HealthTooltip>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gcal-admin-app-name"
                className="block text-xs font-bold text-white"
              >
                App name shown by Google
              </label>
              <HealthTooltip content="Used in Step 3: Go to [app name] (unsafe)">
                <input
                  id="gcal-admin-app-name"
                  type="text"
                  aria-label="App name shown by Google"
                  value={settings.googleGuideConfig?.appNameShownByGoogle ?? DEFAULT_GCAL_GUIDE_CONFIG.appNameShownByGoogle}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      googleGuideConfig: {
                        ...guideCfg,
                        appNameShownByGoogle: e.target.value,
                      },
                    })
                  }
                  placeholder="Secure Life Hub"
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white focus:outline-none focus:border-blue-400"
                />
              </HealthTooltip>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gcal-admin-contact-help"
                className="block text-xs font-bold text-white"
              >
                Contact for help
              </label>
              <HealthTooltip content="Shown in testing-mode and troubleshooting instructions">
                <input
                  id="gcal-admin-contact-help"
                  type="text"
                  aria-label="Contact for help"
                  value={settings.googleGuideConfig?.contactForHelp ?? DEFAULT_GCAL_GUIDE_CONFIG.contactForHelp}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      googleGuideConfig: {
                        ...guideCfg,
                        contactForHelp: e.target.value,
                      },
                    })
                  }
                  placeholder="Ask Rick"
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white focus:outline-none focus:border-blue-400"
                />
              </HealthTooltip>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="gcal-admin-default-destination"
                  className="block text-xs font-bold text-white"
                >
                  Default destination
                </label>
                <HealthTooltip content="Default calendar destination when users add a new event">
                  <select
                    id="gcal-admin-default-destination"
                    aria-label="Default destination for new calendar events"
                    value={settings.defaultDestination || "auto"}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        defaultDestination: e.target.value as AdminDefaultCalendarDestination,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-xs text-white focus:outline-none focus:border-blue-400"
                  >
                    <option value="auto">Auto: Google if connected else Local</option>
                    <option value="always_local">Always Local</option>
                    <option value="always_google">Always Google</option>
                  </select>
                </HealthTooltip>
              </div>

              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">
                    Allow users to use Local Calendar
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    On by default. Lets users store private events in this app without connecting Google.
                  </p>
                </div>
                <HealthTooltip content="Enable or disable the built-in Local Calendar for users">
                  <input
                    type="checkbox"
                    aria-label="Allow users to use Local Calendar"
                    checked={settings.allowLocalCalendar !== false}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        allowLocalCalendar: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 accent-teal-500 cursor-pointer shrink-0"
                  />
                </HealthTooltip>
              </label>

              <label className="flex items-start justify-between gap-3 cursor-pointer pt-2 border-t border-white/10">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">
                    Google Tasks (To-Do sync)
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    On by default. Lets users opt in to Google Tasks sync from To-Do. Current Google mode:{" "}
                    <strong className="text-blue-200">
                      {guideCfg.mode === "testing"
                        ? "Testing (testers must be added, weekly reconnect)"
                        : guideCfg.mode === "verified"
                          ? "Verified (no warning screen)"
                          : "Published, unverified (warning screen expected)"}
                    </strong>
                    .
                  </p>
                </div>
                <HealthTooltip content="Show or hide optional Google Tasks sync on the To-Do page for all users">
                  <input
                    type="checkbox"
                    aria-label="Allow Google Tasks sync"
                    checked={settings.allowGoogleTasks !== false}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        allowGoogleTasks: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 accent-blue-500 cursor-pointer shrink-0"
                  />
                </HealthTooltip>
              </label>
            </div>
          </div>
        )}

        {/* Compact Section -> Calendar Dropdown Mapping */}
        <div className="space-y-2.5">
          <div>
            <h3 className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Section Mapping
            </h3>
            <p className="text-[11px] text-gray-500">
              One calendar per section (default Primary). Business calendars stay hidden unless mapped here.
            </p>
          </div>
          <div className="space-y-2">
            {CALENDAR_SECTIONS.map((sec) => {
              const currentId = settings.sectionMapping[sec.key]?.[0] || "primary"
              return (
                <div
                  key={sec.key}
                  className="grid grid-cols-12 items-center gap-2 p-2 rounded-xl bg-black/30 border border-white/5"
                >
                  <span className="col-span-4 text-xs font-bold text-gray-200 truncate">
                    {sec.label}
                  </span>
                  <div className="col-span-8">
                    <SmartSelect
                      compact
                      fieldKey={`calendar_sec_${sec.key}`}
                      value={currentId}
                      onChange={(val) => {
                        const nextMap = {
                          ...settings.sectionMapping,
                          [sec.key]: val === "primary" || !val ? [] : [val],
                        }
                        onUpdateSettings({ ...settings, sectionMapping: nextMap })
                      }}
                      defaults={sectionCalOptions}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
