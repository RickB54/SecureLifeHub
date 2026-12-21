"use client"

import React, { useEffect } from "react"
import { createPortal } from "react-dom"
import { BookOpen, X } from "lucide-react"

const ADMIN_HELP_SECTIONS = [
  {
    id: "overview",
    title: "Privacy & Metadata Only",
    body: "This panel tracks only who signed in, when, which apps were opened, approximate data size, and estimated egress. It never reads titles, notes, vault, health, or finance contents.",
  },
  {
    id: "egress",
    title: "Strict Egress Rules",
    body: "Opening the dashboard or expanding this panel makes zero queries in ON-DEMAND mode. Only tapping Check now runs admin_user_summary() (max 50 users, throttled 60s, capped daily). Expanding a user fetches one pre-aggregated JSON payload cached for the session.",
  },
  {
    id: "modes",
    title: "ON-DEMAND vs LIVE & Monitoring",
    body: "Monitoring OFF stops all tracking writes and note checks for every user and stops panel reads. ON-DEMAND waits for Check now. LIVE loads the summary once on first expand per session (never polls).",
  },
  {
    id: "notes",
    title: "Notes & Replies",
    body: "Send short notes (up to 500 characters) with info, warning, or important severity. Users see unread notes as a dismissible banner (checked at most once per 30 minutes) and can reply back to you.",
  },
  {
    id: "limits",
    title: "Soft Limits & Warnings",
    body: "Warnings flag users near data or egress soft limits, email unconfirmed, inactive 30+ days, or egress jumping 3x vs the previous week. Estimates cover app traffic only; your Supabase Usage page is the source of truth.",
  },
  {
    id: "warnings-receipts",
    title: "Sending warnings and receipts",
    body: "Use Send message on any real or test user row to open the editable composer with templates (Data use warning, Storage size warning, Welcome check-in, or Freeform/blank) pre-filled with the user's name. Send in-app note delivers a banner after confirmation; Email this opens a mailto: draft in your own email app (never claims delivered); Copy message copies the text. The 7-day repeat guard applies to warning kinds only, never freeform.",
  },
  {
    id: "consolidated-settings",
    title: "Consolidated settings & recommended limits",
    body: "Both the Users panel gear and Dashboard Settings > USERS & EGRESS (ADMIN) share one settings object (25 MB stored data, 300 MB monthly egress, 50/75/90% warnings, 10 planned users). Changes sync immediately between both places with zero network requests.",
  },
  {
    id: "app-access",
    title: "Per-user app access",
    body: "Expand any user row to open their App access checklist (grouped Health, Money, Home, Work, Personal). Use Enable all, Disable all, or Copy from another user, then save with one batched write. Disabled apps are hidden for that user and show a friendly message if opened directly. Sensitive apps (Vault, Health Hub, Financial Cards) are labeled and each user's data always stays private to them. The admin account always ignores restrictions.",
  },
  {
    id: "account-actions",
    title: "Account actions, Invite vs Create & audit log",
    body: "Invite user sends an email so the user chooses their own password. Create user creates a confirmed account immediately with a random 16-character temporary password you share privately (must change at next sign-in). Send password reset link uses Supabase Auth directly (note: free plans limit email sends per hour). Set temporary password, Sign out everywhere, Disable/Enable, Confirm email, Resend confirmation, Invite, Create, and Delete run inside the admin-user-actions Edge Function (JWT verified admin + confirmed email, rate-limited 10/min, never acts on admin). Temporary passwords show ONCE with a 60-second auto-hide and are never logged. Every action is recorded in Admin activity log (LIMIT 50, no secrets).",
  },
  {
    id: "memories-paintings",
    title: "Memories & Paintings setup",
    body: "Memories (private videos & albums) is Admin-only by default (No access for new users). Paintings (YouTube art gallery) defaults to View only for new users so family and friends can watch, favorite, and run slideshows without editing. Both pages store metadata only in showcase_items and showcase_collections — zero video or image bytes pass through Supabase or Netlify. Configure default player behavior, pagination, slideshow timing, and the allowed-domains whitelist under Memories & Paintings setup.",
  },
]

export function AdminHelpPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open || typeof document === "undefined") return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener("keydown", onKey)
    }
  }, [open, onClose])

  if (!open || typeof document === "undefined") return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Panel Help"
      className="fixed inset-0 z-[230] bg-black/70 flex items-end sm:items-stretch sm:justify-end"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[82dvh] sm:h-full bg-[#0d111a] border-t sm:border-t-0 sm:border-l border-slate-700 rounded-t-2xl sm:rounded-none shadow-2xl flex flex-col text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-black">Admin Panel Help</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin help"
            className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 overscroll-contain">
          {ADMIN_HELP_SECTIONS.map((s) => (
            <section key={s.id} className="rounded-xl p-3 bg-slate-900/80 border border-slate-800">
              <h3 className="text-xs font-black text-white mb-1">{s.title}</h3>
              <p className="text-[11px] leading-relaxed text-slate-300">{s.body}</p>
            </section>
          ))}
        </div>
        <div className="px-4 py-2.5 border-t border-slate-800 text-[10px] text-slate-500">
          Press Esc to close
        </div>
      </div>
    </div>,
    document.body
  )
}
