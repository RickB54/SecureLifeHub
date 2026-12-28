"use client"

import React, { useEffect } from "react"
import { createPortal } from "react-dom"
import { BookOpen, X } from "lucide-react"
import type { ShowcasePageKind } from "@/lib/showcase-media"

export function ShowcaseHelpPanel({
  open,
  page,
  onClose,
}: {
  open: boolean
  page: ShowcasePageKind
  onClose: () => void
}) {
  useEffect(() => {
    if (!open || typeof document === "undefined") return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener("keydown", onKey)
    }
  }, [open, onClose])

  if (!open || typeof document === "undefined") return null

  const sections =
    page === "memories"
      ? [
          {
            title: "Egress & Privacy",
            body: "Egress: thumbnails and videos load from Google, not from this app. Only lightweight metadata (titles, links, dates, collections) is stored in Supabase, private to your account via RLS.",
          },
          {
            title: "Google Drive Sharing Setup",
            body: "To embed a Google Drive video, right-click the file in Google Drive -> Share -> General access -> Anyone with the link (Viewer), then copy the link and paste it here. It plays directly via Drive's /preview player.",
          },
          {
            title: "Google Photos Links",
            body: "Google Photos does not allow iframe embedding for shared albums or photos. Paste any photos.google.com or photos.app.goo.gl link to create an 'Open in Google Photos' card with an optional custom cover image URL.",
          },
          {
            title: "How the Slideshow Works",
            body: "Videos play through before the slideshow moves on by itself. You can skip any video at any time with Next, Skip video, or by tapping another item. Pausing a video makes the slideshow wait for you with no time limit. The seconds-per-slide timer applies to pictures only (unless you switch to Timer mode). Your place is remembered on this device only (zero Supabase writes). Use the gear icon to change speed, shuffle, loop, transition, or clear your saved progress.",
          },
          {
            title: "In Memory Page Link",
            body: "The memorial page lives on my website and is protected by its own password. SLH controls who sees this button.",
          },
          {
            title: "Settings Groups (Admin)",
            body: "Admin Settings are split into sections — each has a Reset section button and its own gear icon on the page: (a) Slideshow (timing, transition, video behavior, resume), (b) Video setup (autoplay, mute, nocookie, start time, allowed domains), (c) Display (grid columns, aspect ratio, thumbnail quality, items per page), (d) Playlists/Collections (order, cover, visibility, sync overwrite), and (f) Memories sources & privacy (Drive, Photos, YouTube, links).",
          },
        ]
      : [
          {
            title: "Egress & Direct Playback",
            body: "Egress: thumbnails and videos load from Google, not from this app. Thumbnails come from i.ytimg.com and videos load via youtube-nocookie.com only when you tap to play.",
          },
          {
            title: "How the Slideshow Works",
            body: "Videos play through before the slideshow moves on by itself. You can skip any video at any time with Next, Skip video, or by tapping another video. Pausing a video makes the slideshow wait for you. The timer applies to pictures only. Your place is remembered on this device (localStorage only, never sent to Supabase). Use the gear icon to change speed, shuffle, loop, or video behavior.",
          },
          {
            title: "Syncing & Importing Playlists",
            body: "Admins can paste any YouTube playlist URL into a playlist and tap Sync now (or Sync all playlists) to fill all videos with pagination, preserving manual edits unless Overwrite is checked. You can also bulk paste URLs/IDs, import YouTube Studio / Takeout CSVs, or tap Fetch titles.",
          },
          {
            title: "Settings Groups (Admin)",
            body: "Each section has its own admin gear icon and Reset section button: (a) Slideshow (when a slide is a video, timing, transition, resume), (b) Video setup (autoplay, mute, nocookie, related off, start time), (c) Display (grid columns, thumbnail quality, aspect ratio, sort), (d) Playlists/Collections (order, visibility, cover, sync), and (e) Studio header (Rick J Berube Art Studio website, Contact, Gallery, Commissions, YouTube links, and About text).",
          },
        ]

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${page === "memories" ? "Memories" : "Paintings"} Help`}
      className="fixed inset-0 z-[240] bg-black/75 flex items-end sm:items-stretch sm:justify-end"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md h-[84dvh] sm:h-full bg-[#0d111a] border-t sm:border-t-0 sm:border-l border-slate-700 rounded-t-2xl sm:rounded-none shadow-2xl flex flex-col text-white"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-400" />
            <h2 className="text-sm font-black">
              {page === "memories" ? "Memories Setup & Help" : "Paintings Gallery Help"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 overscroll-contain">
          {sections.map((s) => (
            <section key={s.title} className="rounded-xl p-3 bg-slate-900/80 border border-slate-800 space-y-1">
              <h3 className="text-xs font-black text-white">{s.title}</h3>
              <p className="text-[11px] leading-relaxed text-slate-300">{s.body}</p>
            </section>
          ))}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-800 text-[10px] text-slate-400">
          Press Esc to close
        </div>
      </div>
    </div>,
    document.body
  )
}
