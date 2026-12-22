"use client"

import React, { useEffect } from "react"
import { createPortal } from "react-dom"
import { Info, X, Shield, ExternalLink, Calendar as CalendarIcon, Pencil, AlertTriangle, HelpCircle } from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import {
  GoogleCalendarGuideConfig,
  SHORT_GCAL_TOOLTIP_TEXT,
  buildGoogleCalendarGuideContent,
} from "@/lib/google-calendar-guide"

interface GoogleCalendarHelpButtonProps {
  onOpenGuide: () => void
  isAdmin?: boolean
  onEditGuideText?: () => void
  compact?: boolean
}

/**
 * Clearly visible "i" help icon with "How to connect Google Calendar" label.
 * Uses HealthTooltip (desktop hover & focus, phone long-press ~450ms, tap outside to close)
 * and opens the full setup guide bottom sheet / popup when tapped or clicked.
 */
export function GoogleCalendarHelpButton({
  onOpenGuide,
  isAdmin = false,
  onEditGuideText,
  compact = false,
}: GoogleCalendarHelpButtonProps) {
  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      <HealthTooltip
        ariaLabel="How to connect Google Calendar"
        content={
          <div className="space-y-1">
            <p className="leading-snug">{SHORT_GCAL_TOOLTIP_TEXT}</p>
            <div className="text-[11px] font-bold text-blue-300 underline">Full steps →</div>
          </div>
        }
      >
        <button
          type="button"
          data-gcal-help-btn="true"
          onClick={onOpenGuide}
          aria-label="How to connect Google Calendar"
          className={`inline-flex items-center gap-1.5 rounded-xl border border-blue-400/40 bg-blue-500/15 hover:bg-blue-500/25 text-blue-200 font-bold text-xs cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus:ring-2 focus:ring-blue-400 ${
            compact ? "h-8 px-2" : "h-8 px-2.5"
          }`}
        >
          <Info className="h-3.5 w-3.5 text-blue-300 shrink-0" />
          <span className={compact ? "hidden sm:inline" : "inline"}>
            How to connect Google Calendar
          </span>
        </button>
      </HealthTooltip>
      {isAdmin && onEditGuideText && (
        <HealthTooltip content="Edit Google Calendar setup guide text & connection mode (Admin)">
          <button
            type="button"
            onClick={onEditGuideText}
            aria-label="Edit Google Calendar setup guide text"
            className="h-8 px-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus:ring-2 focus:ring-blue-400"
          >
            <Pencil className="h-3 w-3 text-amber-300 shrink-0" />
            <span className="hidden md:inline">Edit this text</span>
          </button>
        </HealthTooltip>
      )}
    </div>
  )
}

interface GoogleCalendarConnectBannerProps {
  onOpenGuide: () => void
  onDismiss: () => void
}

/**
 * Small dismissible banner above the calendar for users who have NOT connected Google Calendar yet.
 */
export function GoogleCalendarConnectBanner({
  onOpenGuide,
  onDismiss,
}: GoogleCalendarConnectBannerProps) {
  return (
    <div
      role="region"
      aria-label="Google Calendar setup guide"
      data-gcal-connect-banner="true"
      className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-blue-500/10 border border-blue-400/35 text-xs sm:text-sm text-blue-100"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Info className="h-4 w-4 text-blue-300 shrink-0" />
        <span className="leading-snug">
          Want your own Google Calendar here? Tap for the 1-minute setup guide.
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <HealthTooltip content="Open the 1-minute step-by-step Google Calendar setup guide">
          <button
            type="button"
            onClick={onOpenGuide}
            aria-label="Open Google Calendar setup guide"
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            Open guide
          </button>
        </HealthTooltip>
        <HealthTooltip content="Dismiss this banner (the How to connect icon stays available)">
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss Google Calendar setup banner"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-blue-200 hover:text-white cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            <X className="h-4 w-4" />
          </button>
        </HealthTooltip>
      </div>
    </div>
  )
}

interface GoogleCalendarGuideModalProps {
  open: boolean
  onClose: () => void
  onConnect: () => void
  isConnected: boolean
  isExpired: boolean
  canUseGoogleCalendar: boolean
  config?: Partial<GoogleCalendarGuideConfig> | null
  isAdmin?: boolean
  onEditGuideText?: () => void
}

/**
 * Complete plain-language Google Calendar setup guide.
 * Renders as a bottom sheet on phones and a centered popup on desktop.
 * Zero network requests when opened.
 */
export function GoogleCalendarGuideModal({
  open,
  onClose,
  onConnect,
  isConnected,
  isExpired,
  canUseGoogleCalendar,
  config,
  isAdmin = false,
  onEditGuideText,
}: GoogleCalendarGuideModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open || typeof document === "undefined") return null

  const guide = buildGoogleCalendarGuideContent(config)

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gcal-setup-guide-title"
      data-gcal-guide-modal="true"
      className="fixed inset-0 z-[100085] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[#111520] border border-white/15 shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-blue-500/20 border border-blue-400/35 flex items-center justify-center shrink-0">
              <CalendarIcon className="h-5 w-5 text-blue-300" />
            </div>
            <h2
              id="gcal-setup-guide-title"
              className="text-base sm:text-lg font-black text-white leading-tight truncate"
            >
              {guide.title}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isAdmin && onEditGuideText && (
              <HealthTooltip content="Edit connection mode, app name, and contact text (Admin)">
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onEditGuideText()
                  }}
                  aria-label="Edit this text"
                  className="h-9 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-amber-200 inline-flex items-center gap-1 cursor-pointer transition-colors motion-reduce:transition-none"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit this text</span>
                </button>
              </HealthTooltip>
            )}
            <HealthTooltip content="Close setup guide">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close setup guide"
                className="h-9 w-9 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors motion-reduce:transition-none"
              >
                <X className="h-5 w-5" />
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Scrollable Plain-Language Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-sm sm:text-[15px] leading-relaxed">
          {guide.modeNotice && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-100 text-sm flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
              <span>{guide.modeNotice}</span>
            </div>
          )}

          {/* What this does & never does */}
          <div className="space-y-2.5">
            <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-400/25">
              <div className="font-bold text-blue-200 mb-1">What this does</div>
              <p className="text-slate-200">{guide.whatThisDoes}</p>
            </div>
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/25">
              <div className="font-bold text-emerald-200 mb-1">What it never does</div>
              <p className="text-slate-200">{guide.whatItNeverDoes}</p>
            </div>
          </div>

          {/* Numbered Steps */}
          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              Step-by-step setup
            </h3>
            <ol className="space-y-2.5">
              {guide.steps.map((stepText, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10"
                >
                  <span className="h-6 w-6 rounded-full bg-blue-600 text-white text-xs font-black inline-flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="text-slate-100 [overflow-wrap:anywhere]">{stepText}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Why the warning? */}
          {guide.whyTheWarning && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/25 space-y-1">
              <div className="font-bold text-amber-200">Why the warning?</div>
              <p className="text-slate-200">{guide.whyTheWarning}</p>
            </div>
          )}

          {/* No Google account? Local Calendar option */}
          <div className="p-3.5 rounded-2xl bg-teal-500/10 border border-teal-400/30 space-y-1">
            <div className="font-bold text-teal-200">No Google account?</div>
            <p className="text-slate-200">
              Use the Local Calendar. It lives only in this app and is not connected to Google.
            </p>
          </div>

          {/* Connect Google Tasks */}
          <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-400/30 space-y-1.5">
            <div className="font-bold text-indigo-200">Connect Google Tasks (optional, from To-Do)</div>
            <p className="text-slate-200">
              Syncs your SLH To-Do lists two-way with Google Tasks. It asks for a separate Google Tasks permission screen only when you tap <strong>Connect Google Tasks</strong> on the To-Do page.
            </p>
            <p className="text-slate-300 text-xs sm:text-sm">
              <strong>Date-only due dates:</strong> Google Tasks stores due dates without a time — SLH keeps your due time safely on the same day. Priorities, tags, and reminders stay in SLH, and medications are never synced. Disconnect anytime from To-Do → Google Tasks or at{" "}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-300 underline"
              >
                myaccount.google.com/permissions
              </a>
              .
            </p>
          </div>

          {/* To stop sharing */}
          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
            <div className="font-bold text-white">To stop sharing</div>
            <p className="text-slate-200">
              Tap <strong>Disconnect</strong> on the Calendar page, or remove access any time at{" "}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-300 hover:text-blue-200 underline inline-flex items-center gap-1 break-all"
              >
                myaccount.google.com/permissions
                <ExternalLink className="h-3.5 w-3.5 inline shrink-0" />
              </a>
              .
            </p>
          </div>

          {/* Troubleshooting */}
          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
              Troubleshooting
            </h3>
            <div className="space-y-2">
              {guide.troubleshooting.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-black/35 border border-white/10 space-y-0.5"
                >
                  <div className="font-bold text-white text-sm">{item.issue}</div>
                  <p className="text-slate-300 text-xs sm:text-sm leading-snug">{item.fix}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div
          className="px-5 pt-3 border-t border-white/10 bg-[#0d111a] flex flex-wrap items-center justify-end gap-2 shrink-0"
          style={{ paddingBottom: "max(0.85rem, env(safe-area-inset-bottom, 0px))" }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-sm font-bold cursor-pointer transition-colors motion-reduce:transition-none"
          >
            Close
          </button>
          {canUseGoogleCalendar && (!isConnected || isExpired) && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onConnect()
              }}
              aria-label="Connect Google Calendar"
              className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-black inline-flex items-center gap-2 cursor-pointer transition-colors motion-reduce:transition-none"
            >
              <Shield className="h-4 w-4" />
              <span>{isExpired ? "Reconnect Google Calendar" : "Connect Google Calendar"}</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
