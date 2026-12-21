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
            title: "Collections, Bulk Paste & Slideshow",
            body: "Paste multiple links (one per line, optionally 'URL | Title') or import a CSV (title,url,collection,date,tags). Use Slideshow to play a collection in order or shuffle with fullscreen, keyboard arrows, and loop.",
          },
        ]
      : [
          {
            title: "Egress & Direct Playback",
            body: "Egress: thumbnails and videos load from Google, not from this app. Thumbnails come from i.ytimg.com and videos load via youtube-nocookie.com only when you tap to play.",
          },
          {
            title: "Importing 460+ Videos Without an API Key",
            body: "Use Paste URLs/IDs (one per line, optionally 'URL | Title'), CSV Import (url,title,collection,date), or add a YouTube Playlist ID/URL to play an entire playlist directly via YouTube's nocookie playlist embed.",
          },
          {
            title: "Exporting Titles from YouTube Studio or Google Takeout",
            body: "In YouTube Studio, open Content or Analytics -> Export current view to CSV. Or visit takeout.google.com, select only YouTube and YouTube Music -> videos/playlists, download the CSV, and import it here. You can also tap 'Fetch titles' to look up missing titles via YouTube's keyless oEmbed endpoint (5 at a time).",
          },
          {
            title: "Showcase & View-Only Access",
            body: "Family and friends get View-only access to browse, star local favorites, pick a Random painting, or run fullscreen Showcase mode on a TV or tablet. Only the admin can add, edit, import, or delete.",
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
