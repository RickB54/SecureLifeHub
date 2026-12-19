"use client"

import React, { useEffect, useState } from "react"
import { AlertTriangle, Bell, Check, Info, MessageSquareReply, X } from "lucide-react"
import { toast } from "sonner"
import {
  fetchUnreadUserNotesOnce,
  markUserNoteRead,
  replyToAdmin,
  type UserNoteRow,
} from "@/lib/admin-activity-tracker"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

export function UserNotesBanner({ userId }: { userId?: string | null }) {
  const [notes, setNotes] = useState<UserNoteRow[]>([])
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState("")
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!userId) return
    let active = true
    void fetchUnreadUserNotesOnce(userId).then((rows) => {
      if (active) setNotes(rows)
    })
    return () => {
      active = false
    }
  }, [userId])

  if (!userId || notes.length === 0) return null

  const handleMark = async (id: string, dismiss: boolean) => {
    const ok = await markUserNoteRead(id, dismiss)
    if (ok) {
      setNotes((prev) => prev.filter((n) => n.id !== id))
      toast.success(dismiss ? "Note dismissed" : "Marked as read")
    }
  }

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!replyText.trim()) return
    setSending(true)
    const ok = await replyToAdmin(replyText.trim(), "info")
    setSending(false)
    if (ok) {
      toast.success("Reply sent to admin")
      setReplyText("")
      setReplyOpen(false)
    } else {
      toast.error("Could not send reply")
    }
  }

  return (
    <div className="space-y-2" data-testid="user-notes-banner">
      {notes.map((n) => {
        const tone =
          n.severity === "important"
            ? "bg-rose-950/70 border-rose-500/40 text-rose-100"
            : n.severity === "warning"
              ? "bg-amber-950/70 border-amber-500/40 text-amber-100"
              : "bg-blue-950/70 border-blue-500/40 text-blue-100"
        const Icon = n.severity === "info" ? Info : AlertTriangle
        return (
          <div
            key={n.id}
            className={`rounded-xl border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${tone}`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <Icon className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-bold flex items-center gap-1.5">
                  <Bell className="h-3 w-3 opacity-80" />
                  <span>Message from owner</span>
                  <span className="text-[10px] opacity-70 font-normal">
                    {new Date(n.created_at).toLocaleDateString()}
                  </span>
                </div>
                <p className="mt-0.5 break-words">{n.message}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <HealthTooltip content="Send a short reply back to the app owner.">
                <button
                  type="button"
                  onClick={() => setReplyOpen((v) => !v)}
                  aria-label="Reply to admin"
                  className="h-7 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <MessageSquareReply className="h-3 w-3" /> Reply
                </button>
              </HealthTooltip>
              <HealthTooltip content="Mark this note as read.">
                <button
                  type="button"
                  onClick={() => void handleMark(n.id, false)}
                  aria-label="Mark note as read"
                  className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="h-3 w-3" /> Mark as read
                </button>
              </HealthTooltip>
              <HealthTooltip content="Dismiss this banner.">
                <button
                  type="button"
                  onClick={() => void handleMark(n.id, true)}
                  aria-label="Dismiss note"
                  className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </HealthTooltip>
            </div>
          </div>
        )
      })}

      {replyOpen && (
        <form onSubmit={handleReply} className="rounded-xl bg-slate-900 border border-slate-700 p-2.5 flex flex-col sm:flex-row gap-2">
          <input
            value={replyText}
            onChange={(e) => setReplyText(e.target.value.slice(0, 500))}
            placeholder="Write a short reply to admin (max 500 chars)..."
            aria-label="Reply message to admin"
            className="flex-1 h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <div className="flex items-center gap-1.5 justify-end">
            <button
              type="button"
              onClick={() => setReplyOpen(false)}
              className="h-8 px-2.5 rounded-lg bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || !replyText.trim()}
              className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
            >
              {sending ? "Sending..." : "Send reply"}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
