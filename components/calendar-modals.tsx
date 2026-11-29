"use client"

import React, { useState, useEffect } from "react"
import {
  X,
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  ExternalLink,
  Stethoscope,
  Link2,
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
} from "lucide-react"
import { toast } from "sonner"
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
import { SmartSelect } from "@/components/health-ui/smart-select"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { exportCalendarAgendaPdf, PrintableCalendarRow } from "@/lib/calendar-pdf-export"

// ==============================================================================
// 1. EVENT DETAIL / ACTION SHEET
// ==============================================================================

interface EventActionSheetProps {
  event: UnifiedCalendarEvent | null
  onClose: () => void
  slhAppointments: SlhCalendarItem[]
  calendars: GoogleCalendarItem[]
  selectedCalendarIds: string[]
  onImportAsAppointment: (ev: UnifiedCalendarEvent, copyDetails: boolean) => Promise<void>
  onLinkToAppointment: (ev: UnifiedCalendarEvent, slhApptId: string, copyDetails: boolean) => Promise<void>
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
}

export function EventActionSheet({
  event,
  onClose,
  slhAppointments,
  calendars,
  onImportAsAppointment,
  onLinkToAppointment,
  onUpdateLinkedAppointment,
  onUseGoogleTime,
  onRecreateInGoogle,
}: EventActionSheetProps) {
  const [linkingMode, setLinkingMode] = useState(false)
  const [selectedApptId, setSelectedApptId] = useState("")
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

  useEffect(() => {
    if (!event) return
    setLinkingMode(false)
    setSelectedApptId("")
    setEditingSlh(false)
    setMissingInGoogleCalId(null)
    setShowFullDetails(false)
    setGmailHintOpen(false)
    setCopyDetailsToAppt(true)
    if (event.slhItem) {
      setEditTitle(event.slhItem.title || "")
      const raw = event.slhItem.date || ""
      setEditDate(raw.length >= 16 ? raw.slice(0, 16) : raw.slice(0, 10))
      setEditLocation(event.slhItem.location || "")
      setEditNotes(event.slhItem.notes || "")
    }
  }, [event])

  if (!event) return null

  const writableCals = calendars.filter(isWritableCalendar)
  const targetRecreateCal =
    writableCals.find((c) => c.id === event.googleEvent?.calendarId) ||
    writableCals.find((c) => c.primary) ||
    writableCals[0]

  const apptOptions = slhAppointments.map((a) => ({
    value: a.id,
    label: `${a.title}${a.date ? ` (${a.date.slice(0, 10)})` : ""}`,
  }))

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
              {event.isAppointment && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                  <Stethoscope className="h-3 w-3" /> SLH Appointment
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
            <h3 className="text-base font-black text-white leading-snug">{event.title}</h3>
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

        {/* Copy event details checkbox for Import / Link */}
        {event.source === "google" && plainDetails && (
          <label className="flex items-center gap-2 text-xs text-gray-300 px-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={copyDetailsToAppt}
              onChange={(e) => setCopyDetailsToAppt(e.target.checked)}
            />
            <span>Copy event details into the appointment notes</span>
          </label>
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

        {/* Link Google Event to Existing SLH Appointment */}
        {linkingMode && event.source === "google" && (
          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
            <SmartSelect
              compact
              fieldKey="calendar_link_appointment"
              label="Select existing SLH appointment"
              value={selectedApptId}
              onChange={setSelectedApptId}
              defaults={apptOptions}
              placeholder="Choose SLH appointment..."
            />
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

        </div>

        {/* Sticky Footer Action Buttons */}
        <div className="sticky bottom-0 px-5 py-3.5 bg-[#151820]/95 backdrop-blur-md border-t border-white/10 flex flex-wrap items-center gap-2 shrink-0">
          {event.googleEvent?.htmlLink && (
            <a
              href={event.googleEvent.htmlLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200"
            >
              <ExternalLink className="h-3.5 w-3.5 text-blue-400" /> Open in Google Calendar
            </a>
          )}

          {event.slhItem && !editingSlh && (
            <button
              type="button"
              onClick={() => setEditingSlh(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-bold text-emerald-300 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" /> Edit SLH Item
            </button>
          )}

          {event.source === "google" && !linkingMode && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await onImportAsAppointment(event, copyDetailsToAppt)
                    onClose()
                  } finally {
                    setBusy(false)
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-xs font-bold text-blue-300 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Import as appointment
              </button>
              <button
                type="button"
                onClick={() => setLinkingMode(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-xs font-bold text-purple-300 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" /> Link to existing appointment
              </button>
            </>
          )}
        </div>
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
  }) => Promise<void>
}

export function AddEventModal({
  open,
  initialDate,
  onClose,
  calendars,
  defaultCalendarId,
  defaultReminders,
  defaultMedical = false,
  onCreateEvent,
}: AddEventModalProps) {
  const writableCals = calendars.filter(isWritableCalendar)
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

  useEffect(() => {
    if (open) {
      setDateStr(initialDate || new Date().toISOString().slice(0, 10))
      setTitle(defaultMedical ? "Doctor appointment" : "")
      setIsMedical(defaultMedical)
      setIncludeDetails(false)
      const fallbackCal =
        writableCals.find((c) => c.id === defaultCalendarId)?.id ||
        writableCals.find((c) => c.primary)?.id ||
        writableCals[0]?.id ||
        "primary"
      setCalendarId(fallbackCal)
      setReminderVal(String(defaultReminders[0] ?? 30))
    }
  }, [open, initialDate, defaultCalendarId, defaultMedical])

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dateStr) {
      toast.error("Please select a date.")
      return
    }
    setSaving(true)
    try {
      const start = allDay ? dateStr : `${dateStr}T${startTime}:00`
      const end = allDay ? dateStr : `${dateStr}T${endTime}:00`
      const mins = parseInt(reminderVal, 10)
      await onCreateEvent({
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
      onClose()
    } finally {
      setSaving(false)
    }
  }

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
            <Plus className="h-4 w-4 text-blue-400" /> Add Event
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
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
            <SmartSelect
              compact
              fieldKey="calendar_target"
              label="Calendar (Writable)"
              value={calendarId}
              onChange={setCalendarId}
              defaults={calOptions.length > 0 ? calOptions : [{ value: "primary", label: "Primary" }]}
              placeholder="Select calendar..."
            />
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
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold cursor-pointer"
            >
              {saving ? "Creating..." : "Create in Google Calendar"}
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
  selectedCalendarIds: string[]
  onToggleCalendar: (id: string) => void
  settings: CalendarAppSettings
  onUpdateSettings: (next: CalendarAppSettings) => void
}

export function CalendarSettingsDrawer({
  open,
  onClose,
  isConnected,
  isExpired,
  onConnect,
  onDisconnect,
  calendars,
  selectedCalendarIds,
  onToggleCalendar,
  settings,
  onUpdateSettings,
}: CalendarSettingsDrawerProps) {
  if (!open) return null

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
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">Google Calendar</span>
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
        </div>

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
