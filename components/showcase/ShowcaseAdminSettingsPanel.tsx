"use client"

import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { ExternalLink, Film, Palette, RotateCcw, Settings, ShieldCheck, X } from "lucide-react"
import {
  DEFAULT_ALLOWED_SHOWCASE_DOMAINS,
  DEFAULT_STUDIO_PROFILE,
  getDefaultShowcaseSettings,
  loadShowcaseSettings,
  saveShowcaseSettings,
  type ShowcasePageKind,
  type ShowcasePlayerSettings,
  type StudioProfileSettings,
} from "@/lib/showcase-media"

export function ShowcaseAdminSettingsPanel({
  focusPage,
  onOpenPage,
  compact = false,
}: {
  focusPage?: ShowcasePageKind
  onOpenPage?: (page: ShowcasePageKind) => void
  compact?: boolean
}) {
  const [cfg, setCfg] = useState<ShowcasePlayerSettings>(() => loadShowcaseSettings())
  const [domainsDraft, setDomainsDraft] = useState<string>(() =>
    (loadShowcaseSettings().allowedDomains || DEFAULT_ALLOWED_SHOWCASE_DOMAINS).join(", ")
  )

  const updateCfg = (patch: Partial<ShowcasePlayerSettings>) => {
    const next: ShowcasePlayerSettings = { ...cfg, ...patch }
    saveShowcaseSettings(next)
    setCfg(next)
  }

  const updateStudio = (patch: Partial<StudioProfileSettings>) => {
    updateCfg({ studio: { ...cfg.studio, ...patch } })
  }

  const handleReset = () => {
    const reset = getDefaultShowcaseSettings()
    saveShowcaseSettings(reset)
    setCfg(reset)
    setDomainsDraft(reset.allowedDomains.join(", "))
  }

  return (
    <div className={`space-y-3 text-[11px] text-white ${compact ? "" : "p-1"}`}>
      {/* Access summary banner */}
      <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/30 p-2.5 flex items-start justify-between gap-2 flex-wrap">
        <div className="space-y-0.5 min-w-0">
          <div className="font-black text-emerald-300 inline-flex items-center gap-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Admin-Only Control (Memories &amp; Paintings)
          </div>
          <p className="text-[10px] text-slate-300 leading-relaxed">
            Only the admin can add, edit, import, delete, or change settings on Memories and Paintings. Other signed-in users are strictly read-only. Zero video or image files pass through Supabase or Netlify.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {onOpenPage && (
            <>
              <button
                type="button"
                onClick={() => onOpenPage("paintings")}
                className="h-7 px-2.5 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 border border-amber-400/30 text-amber-200 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Palette className="h-3 w-3" /> Paintings
              </button>
              <button
                type="button"
                onClick={() => onOpenPage("memories")}
                className="h-7 px-2.5 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/30 text-cyan-200 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Film className="h-3 w-3" /> Memories
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Reset defaults
          </button>
        </div>
      </div>

      {/* Player & Grid Settings */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
        <h5 className="font-black uppercase tracking-wider text-cyan-300 text-[10px]">
          Player, Thumbnails &amp; Slideshow ({focusPage ? focusPage : "Memories & Paintings"})
        </h5>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Autoplay on open</span>
            <input
              type="checkbox"
              aria-label="Showcase autoplay"
              checked={cfg.autoplay}
              onChange={(e) => updateCfg({ autoplay: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Start muted</span>
            <input
              type="checkbox"
              aria-label="Showcase start muted"
              checked={cfg.mute}
              onChange={(e) => updateCfg({ mute: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>YouTube nocookie</span>
            <input
              type="checkbox"
              aria-label="Use youtube-nocookie.com"
              checked={cfg.nocookie}
              onChange={(e) => updateCfg({ nocookie: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Thumbnail quality</span>
            <select
              aria-label="Showcase thumbnail quality"
              value={cfg.thumbQuality}
              onChange={(e) =>
                updateCfg({ thumbQuality: e.target.value as ShowcasePlayerSettings["thumbQuality"] })
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="mqdefault">Medium (mqdefault)</option>
              <option value="hqdefault">High (hqdefault)</option>
              <option value="sddefault">SD (sddefault)</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Items per page</span>
            <input
              type="number"
              min={8}
              max={100}
              aria-label="Showcase items per page"
              value={cfg.itemsPerPage}
              onChange={(e) =>
                updateCfg({ itemsPerPage: Math.min(100, Math.max(8, Number(e.target.value || 24))) })
              }
              className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Slideshow (sec)</span>
            <input
              type="number"
              min={3}
              max={120}
              aria-label="Slideshow auto-advance seconds"
              value={cfg.slideshowSeconds}
              onChange={(e) =>
                updateCfg({ slideshowSeconds: Math.min(120, Math.max(3, Number(e.target.value || 8))) })
              }
              className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Loop slideshow</span>
            <input
              type="checkbox"
              aria-label="Loop slideshow"
              checked={cfg.slideshowLoop}
              onChange={(e) => updateCfg({ slideshowLoop: e.target.checked })}
              className="accent-cyan-500"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] text-slate-400">Allowed domains whitelist (comma-separated)</span>
          <input
            type="text"
            aria-label="Allowed showcase domains"
            value={domainsDraft}
            onChange={(e) => setDomainsDraft(e.target.value)}
            onBlur={() => {
              const parsed = domainsDraft
                .split(/[\s,]+/)
                .map((s) => s.trim().toLowerCase())
                .filter(Boolean)
              if (parsed.length > 0) updateCfg({ allowedDomains: parsed })
            }}
            className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white text-[10px]"
          />
        </label>
      </div>

      {/* Rick J Berube Art Studio Website & About Settings (Paintings) */}
      {focusPage !== "memories" && (
        <div className="rounded-xl bg-slate-950/70 border border-amber-500/25 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h5 className="font-black uppercase tracking-wider text-amber-300 text-[10px]">
              Rick J Berube Art Studio — Website, Contact &amp; About (Paintings)
            </h5>
            <a
              href={cfg.studio.websiteUrl || DEFAULT_STUDIO_PROFILE.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-bold text-amber-300 hover:underline inline-flex items-center gap-1"
            >
              Visit site <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Show Studio Hero header</span>
              <input
                type="checkbox"
                checked={cfg.studio.showStudioHero}
                onChange={(e) => updateStudio({ showStudioHero: e.target.checked })}
                className="accent-amber-500"
              />
            </label>
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Show About the Studio card</span>
              <input
                type="checkbox"
                checked={cfg.studio.showAboutCard}
                onChange={(e) => updateStudio({ showAboutCard: e.target.checked })}
                className="accent-amber-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">Studio Name</span>
              <input
                type="text"
                value={cfg.studio.studioName}
                onChange={(e) => updateStudio({ studioName: e.target.value })}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">Website URL</span>
              <input
                type="url"
                value={cfg.studio.websiteUrl}
                onChange={(e) => updateStudio({ websiteUrl: e.target.value })}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">Contact Page URL</span>
              <input
                type="url"
                value={cfg.studio.contactUrl}
                onChange={(e) => updateStudio({ contactUrl: e.target.value })}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">YouTube Channel URL</span>
              <input
                type="url"
                value={cfg.studio.youtubeUrl}
                onChange={(e) => updateStudio({ youtubeUrl: e.target.value })}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
          </div>

          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400">Studio Tagline</span>
            <input
              type="text"
              value={cfg.studio.studioTagline}
              onChange={(e) => updateStudio({ studioTagline: e.target.value })}
              className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>

          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400">About Card Text</span>
            <textarea
              rows={2}
              value={cfg.studio.aboutText}
              onChange={(e) => updateStudio({ aboutText: e.target.value })}
              className="w-full p-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
        </div>
      )}
    </div>
  )
}

export function ShowcaseAdminSettingsModal({
  open,
  onClose,
  focusPage,
  onOpenPage,
}: {
  open: boolean
  onClose: () => void
  focusPage?: ShowcasePageKind
  onOpenPage?: (page: ShowcasePageKind) => void
}) {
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

  const title =
    focusPage === "memories"
      ? "Memories — Admin Settings"
      : focusPage === "paintings"
        ? "Paintings — Admin Settings"
        : "Memories & Paintings — Admin Settings"

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[240] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[90dvh] rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl flex flex-col text-white overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="h-4 w-4 text-amber-400 shrink-0" />
            <h2 className="text-sm font-black truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin settings"
            className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 overscroll-contain">
          <ShowcaseAdminSettingsPanel
            focusPage={focusPage}
            onOpenPage={
              onOpenPage
                ? (p) => {
                    onClose()
                    onOpenPage(p)
                  }
                : undefined
            }
          />
        </div>

        <div className="px-4 py-2.5 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 shrink-0">
          <span>Changes save automatically on this device.</span>
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
