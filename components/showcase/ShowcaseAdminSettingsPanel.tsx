"use client"

import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import {
  Check,
  ExternalLink,
  Film,
  Palette,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import {
  saveAdminShowcaseSettingsToDb,
  SHOWCASE_SETTINGS_EVENT,
  type ShowcasePageKind,
} from "@/lib/showcase-media"
import {
  DEFAULT_ALLOWED_DOMAINS,
  getDefaultShowcasePageSettings,
  isValidMemorialHttpsUrl,
  mergeShowcasePageSettings,
  readCachedAdminDefaults,
  resetShowcaseSettingsSection,
  writeCachedAdminDefaults,
  type ShowcasePageSettings,
  type ShowcaseSettingsSectionKey,
  type ShowcaseTransition,
  type ShowcaseVideoBehavior,
} from "@/lib/showcase-slideshow"

export function ShowcaseAdminSettingsPanel({
  focusPage = "paintings",
  initialSection,
  playlistNames = [],
  onOpenPage,
  compact = false,
}: {
  focusPage?: ShowcasePageKind
  initialSection?: ShowcaseSettingsSectionKey | null
  playlistNames?: string[]
  onOpenPage?: (page: ShowcasePageKind) => void
  compact?: boolean
}) {
  const [activePage, setActivePage] = useState<ShowcasePageKind>(focusPage)
  const [cfg, setCfg] = useState<ShowcasePageSettings>(() =>
    mergeShowcasePageSettings(focusPage, readCachedAdminDefaults(focusPage))
  )
  const [domainsDraft, setDomainsDraft] = useState<string>(() =>
    mergeShowcasePageSettings(focusPage, readCachedAdminDefaults(focusPage)).video.allowedDomains.join(", ")
  )
  const [saving, setSaving] = useState(false)
  const [savedFlag, setSavedFlag] = useState(false)

  useEffect(() => {
    setActivePage(focusPage)
  }, [focusPage])

  useEffect(() => {
    const loaded = mergeShowcasePageSettings(activePage, readCachedAdminDefaults(activePage))
    setCfg(loaded)
    setDomainsDraft(loaded.video.allowedDomains.join(", "))
  }, [activePage])

  // Scroll to and highlight requested section when opened from a section gear
  useEffect(() => {
    if (!initialSection) return
    const t = window.setTimeout(() => {
      const el = document.getElementById(`showcase-sec-${initialSection}`)
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" })
        el.classList.add("ring-2", "ring-amber-400")
        window.setTimeout(() => el.classList.remove("ring-2", "ring-amber-400"), 1600)
      }
    }, 80)
    return () => window.clearTimeout(t)
  }, [initialSection])

  const patchCfg = (updater: (prev: ShowcasePageSettings) => ShowcasePageSettings) => {
    setCfg((prev) => {
      const next = updater(prev)
      writeCachedAdminDefaults(activePage, next)
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(SHOWCASE_SETTINGS_EVENT, { detail: { page: activePage, settings: next } }))
      }
      setSavedFlag(false)
      return next
    })
  }

  const handleResetSection = (section: ShowcaseSettingsSectionKey) => {
    patchCfg((prev) => {
      const next = resetShowcaseSettingsSection(activePage, prev, section)
      if (section === "video") setDomainsDraft(next.video.allowedDomains.join(", "))
      return next
    })
    toast.success(`Reset ${section} section to defaults`)
  }

  const handleSaveForEveryone = async () => {
    if (activePage === "memories" && cfg.memories.memorialUrl.trim() && !isValidMemorialHttpsUrl(cfg.memories.memorialUrl)) {
      toast.error("In Memory URL must start with https://")
      return
    }
    setSaving(true)
    const res = await saveAdminShowcaseSettingsToDb(activePage, cfg)
    setSaving(false)
    if (!res.ok) {
      toast.error(res.error || "Saved locally, but database save failed (run 20261222_showcase_settings.sql)")
      return
    }
    setSavedFlag(true)
    toast.success(`Saved ${activePage} defaults for everyone`)
  }

  const handleResetAll = () => {
    const def = getDefaultShowcasePageSettings(activePage)
    setCfg(def)
    setDomainsDraft(def.video.allowedDomains.join(", "))
    writeCachedAdminDefaults(activePage, def)
    toast.success("Reset all sections to factory defaults")
  }

  return (
    <div className={`space-y-3 text-[11px] text-white ${compact ? "" : "p-1"}`}>
      {/* Top admin control bar */}
      <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/30 p-2.5 flex items-start justify-between gap-2 flex-wrap">
        <div className="space-y-1 min-w-0">
          <div className="font-black text-emerald-300 inline-flex items-center gap-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Admin-Only Control (Memories &amp; Paintings)
          </div>
          <p className="text-[10px] text-slate-300 leading-relaxed">
            Only the admin can save defaults for everyone (1 tiny row in <code>showcase_settings</code>, return=minimal). Viewers can override slideshow speed, shuffle, loop, and video mode locally on their own device.
          </p>
          <div className="flex items-center gap-1.5 pt-1 flex-wrap">
            <HealthTooltip content="Edit Paintings admin settings.">
              <button
                type="button"
                onClick={() => setActivePage("paintings")}
                aria-label="Configure Paintings settings"
                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                  activePage === "paintings"
                    ? "bg-amber-600/35 border-amber-400/50 text-amber-100"
                    : "bg-slate-900 border-slate-700 text-slate-300"
                }`}
              >
                <Palette className="h-3 w-3" /> Paintings
              </button>
            </HealthTooltip>
            <HealthTooltip content="Edit Memories admin settings.">
              <button
                type="button"
                onClick={() => setActivePage("memories")}
                aria-label="Configure Memories settings"
                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                  activePage === "memories"
                    ? "bg-cyan-600/35 border-cyan-400/50 text-cyan-100"
                    : "bg-slate-900 border-slate-700 text-slate-300"
                }`}
              >
                <Film className="h-3 w-3" /> Memories
              </button>
            </HealthTooltip>
            {onOpenPage && (
              <HealthTooltip content={`Open the ${activePage} page.`}>
                <button
                  type="button"
                  onClick={() => onOpenPage(activePage)}
                  aria-label={`Open ${activePage} page`}
                  className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  Open page <ExternalLink className="h-3 w-3" />
                </button>
              </HealthTooltip>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <HealthTooltip content="Save these defaults to Supabase for all viewers (one tiny upsert).">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveForEveryone()}
              aria-label="Save as default for everyone"
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              {savedFlag ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              <span>{saving ? "Saving..." : savedFlag ? "Saved for everyone" : "Save as default for everyone"}</span>
            </button>
          </HealthTooltip>
          <HealthTooltip content="Reset all sections for this page to factory defaults.">
            <button
              type="button"
              onClick={handleResetAll}
              aria-label="Reset all sections"
              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset all
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* (a) SLIDESHOW */}
      <section id="showcase-sec-slideshow" className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-2.5 transition-all">
        <div className="flex items-center justify-between gap-2">
          <h5 className="font-black uppercase tracking-wider text-fuchsia-300 text-[10px]">
            a. Slideshow
          </h5>
          <HealthTooltip content="Restore default slideshow timing and video playback settings.">
            <button
              type="button"
              onClick={() => handleResetSection("slideshow")}
              aria-label="Reset Slideshow section"
              className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset section
            </button>
          </HealthTooltip>
        </div>

        {/* When a slide is a video */}
        <div className="rounded-lg bg-slate-900 border border-fuchsia-500/25 p-2.5 space-y-2">
          <div className="font-bold text-slate-100 text-[11px]">When a slide is a video</div>
          <div className="space-y-1.5">
            {(
              [
                {
                  id: "finish" as ShowcaseVideoBehavior,
                  label: "Let it finish, then go to the next slide (Default)",
                  desc: "Videos play through before the slideshow moves on by itself. You can skip any video at any time with Next, or by tapping another video.",
                },
                {
                  id: "skip_after" as ShowcaseVideoBehavior,
                  label: "Skip after N seconds of video",
                  desc: "Automatically advances after the chosen watch time (pausing waits indefinitely).",
                },
                {
                  id: "timer" as ShowcaseVideoBehavior,
                  label: "Use the timer and cut it off",
                  desc: "Uses the seconds-per-slide picture timer even for videos.",
                },
              ]
            ).map((opt) => (
              <label key={opt.id} className="flex items-start gap-2 p-1.5 rounded hover:bg-white/5 cursor-pointer">
                <input
                  type="radio"
                  name={`videoBehavior-${activePage}`}
                  checked={cfg.slideshow.videoBehavior === opt.id}
                  onChange={() => patchCfg((p) => ({ ...p, slideshow: { ...p.slideshow, videoBehavior: opt.id } }))}
                  className="mt-0.5 accent-fuchsia-500"
                />
                <span className="space-y-0.5">
                  <span className="block font-bold text-slate-100">{opt.label}</span>
                  <span className="block text-[10px] text-slate-400">{opt.desc}</span>
                </span>
              </label>
            ))}
          </div>

          {cfg.slideshow.videoBehavior === "skip_after" && (
            <label className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
              <span className="text-slate-300">Skip video after</span>
              <select
                aria-label="Skip video after N seconds"
                value={cfg.slideshow.videoSkipSeconds}
                onChange={(e) =>
                  patchCfg((p) => ({
                    ...p,
                    slideshow: { ...p.slideshow, videoSkipSeconds: Number(e.target.value) as 15 | 30 | 60 | 120 },
                  }))
                }
                className="h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
              >
                <option value={15}>15 seconds</option>
                <option value={30}>30 seconds (default)</option>
                <option value={60}>60 seconds</option>
                <option value={120}>120 seconds</option>
              </select>
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <HealthTooltip content="How long picture or thumbnail slides stay on screen (2–60 seconds).">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
              <span>Seconds per slide</span>
              <input
                type="number"
                min={2}
                max={60}
                aria-label="Default seconds per slide"
                value={cfg.slideshow.secondsPerSlide}
                onChange={(e) =>
                  patchCfg((p) => ({
                    ...p,
                    slideshow: {
                      ...p.slideshow,
                      secondsPerSlide: Math.min(60, Math.max(2, Number(e.target.value) || 5)),
                    },
                  }))
                }
                className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
              />
            </label>
          </HealthTooltip>

          <HealthTooltip content="Visual effect between slides (disabled automatically when Reduce Motion is on).">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
              <span>Transition</span>
              <select
                aria-label="Default slide transition"
                value={cfg.slideshow.transition}
                onChange={(e) =>
                  patchCfg((p) => ({
                    ...p,
                    slideshow: { ...p.slideshow, transition: e.target.value as ShowcaseTransition },
                  }))
                }
                className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
              >
                <option value="none">None</option>
                <option value="fade">Fade</option>
                <option value="slide">Slide</option>
              </select>
            </label>
          </HealthTooltip>

          <HealthTooltip content="Start from the first slide or a random slide.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
              <span>Start from</span>
              <select
                aria-label="Slideshow start from"
                value={cfg.slideshow.startFrom}
                onChange={(e) =>
                  patchCfg((p) => ({
                    ...p,
                    slideshow: { ...p.slideshow, startFrom: e.target.value as "first" | "random" },
                  }))
                }
                className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
              >
                <option value="first">First</option>
                <option value="random">Random</option>
              </select>
            </label>
          </HealthTooltip>

          <HealthTooltip content="Play slides in random order by default.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Shuffle</span>
              <input
                type="checkbox"
                aria-label="Default shuffle"
                checked={cfg.slideshow.shuffle}
                onChange={(e) => patchCfg((p) => ({ ...p, slideshow: { ...p.slideshow, shuffle: e.target.checked } }))}
                className="accent-fuchsia-500"
              />
            </label>
          </HealthTooltip>

          <HealthTooltip content="Restart at the beginning after the last slide.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Loop</span>
              <input
                type="checkbox"
                aria-label="Default loop"
                checked={cfg.slideshow.loop}
                onChange={(e) => patchCfg((p) => ({ ...p, slideshow: { ...p.slideshow, loop: e.target.checked } }))}
                className="accent-fuchsia-500"
              />
            </label>
          </HealthTooltip>

          <HealthTooltip content="Display the video or photo title bar during the slideshow.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Show titles</span>
              <input
                type="checkbox"
                aria-label="Show slideshow titles"
                checked={cfg.slideshow.showTitles}
                onChange={(e) => patchCfg((p) => ({ ...p, slideshow: { ...p.slideshow, showTitles: e.target.checked } }))}
                className="accent-fuchsia-500"
              />
            </label>
          </HealthTooltip>

          <HealthTooltip content="Save playback time and slide position in this browser (never sent to Supabase).">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Remember where I left off</span>
              <input
                type="checkbox"
                aria-label="Remember where viewer left off"
                checked={cfg.slideshow.rememberPosition}
                onChange={(e) =>
                  patchCfg((p) => ({ ...p, slideshow: { ...p.slideshow, rememberPosition: e.target.checked } }))
                }
                className="accent-emerald-500"
              />
            </label>
          </HealthTooltip>

          <HealthTooltip content="Automatically resume from the saved timestamp without asking first.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Auto-resume</span>
              <input
                type="checkbox"
                aria-label="Auto-resume saved playback time"
                checked={cfg.slideshow.autoResume}
                onChange={(e) =>
                  patchCfg((p) => ({ ...p, slideshow: { ...p.slideshow, autoResume: e.target.checked } }))
                }
                className="accent-emerald-500"
              />
            </label>
          </HealthTooltip>
        </div>
      </section>

      {/* (b) VIDEO SETUP */}
      <section id="showcase-sec-video" className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-2 transition-all">
        <div className="flex items-center justify-between gap-2">
          <h5 className="font-black uppercase tracking-wider text-cyan-300 text-[10px]">
            b. Video setup
          </h5>
          <HealthTooltip content="Restore default video player and domain whitelist settings.">
            <button
              type="button"
              onClick={() => handleResetSection("video")}
              aria-label="Reset Video setup section"
              className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset section
            </button>
          </HealthTooltip>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <HealthTooltip content="Start playing immediately when a video opens.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Autoplay</span>
              <input
                type="checkbox"
                aria-label="Video autoplay"
                checked={cfg.video.autoplay}
                onChange={(e) => patchCfg((p) => ({ ...p, video: { ...p.video, autoplay: e.target.checked } }))}
                className="accent-cyan-500"
              />
            </label>
          </HealthTooltip>
          <HealthTooltip content="Start videos muted by default.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Start muted</span>
              <input
                type="checkbox"
                aria-label="Video start muted"
                checked={cfg.video.mute}
                onChange={(e) => patchCfg((p) => ({ ...p, video: { ...p.video, mute: e.target.checked } }))}
                className="accent-cyan-500"
              />
            </label>
          </HealthTooltip>
          <HealthTooltip content="Use privacy-enhanced youtube-nocookie.com embeds.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>YouTube nocookie</span>
              <input
                type="checkbox"
                aria-label="Use youtube-nocookie.com"
                checked={cfg.video.nocookie}
                onChange={(e) => patchCfg((p) => ({ ...p, video: { ...p.video, nocookie: e.target.checked } }))}
                className="accent-cyan-500"
              />
            </label>
          </HealthTooltip>
          <HealthTooltip content="Hide unrelated suggested videos at the end (rel=0).">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span>Related videos off</span>
              <input
                type="checkbox"
                aria-label="Related videos off"
                checked={cfg.video.relatedOff}
                onChange={(e) => patchCfg((p) => ({ ...p, video: { ...p.video, relatedOff: e.target.checked } }))}
                className="accent-cyan-500"
              />
            </label>
          </HealthTooltip>
          <HealthTooltip content="Default start time in seconds when no saved resume position exists.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
              <span>Start time (sec)</span>
              <input
                type="number"
                min={0}
                max={3600}
                aria-label="Default video start time"
                value={cfg.video.startTime}
                onChange={(e) =>
                  patchCfg((p) => ({ ...p, video: { ...p.video, startTime: Math.max(0, Number(e.target.value) || 0) } }))
                }
                className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
              />
            </label>
          </HealthTooltip>
          <HealthTooltip content="Choose whether tapping a playlist shows the video grid or opens the embedded playlist player.">
            <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
              <span>Playlist play mode</span>
              <select
                aria-label="Playlist play mode"
                value={cfg.video.playlistPlayMode}
                onChange={(e) =>
                  patchCfg((p) => ({
                    ...p,
                    video: { ...p.video, playlistPlayMode: e.target.value as "grid" | "embed" },
                  }))
                }
                className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
              >
                <option value="grid">Thumbnail grid</option>
                <option value="embed">Playlist player</option>
              </select>
            </label>
          </HealthTooltip>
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
              if (parsed.length > 0) patchCfg((p) => ({ ...p, video: { ...p.video, allowedDomains: parsed } }))
            }}
            className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white text-[10px]"
          />
        </label>
      </section>

      {/* (c) DISPLAY */}
      <section id="showcase-sec-display" className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-2 transition-all">
        <div className="flex items-center justify-between gap-2">
          <h5 className="font-black uppercase tracking-wider text-blue-300 text-[10px]">
            c. Display
          </h5>
          <HealthTooltip content="Restore default grid columns, thumbnail quality, and card appearance.">
            <button
              type="button"
              onClick={() => handleResetSection("display")}
              aria-label="Reset Display section"
              className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset section
            </button>
          </HealthTooltip>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Grid columns</span>
            <select
              aria-label="Grid columns"
              value={String(cfg.display.gridColumns)}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  display: {
                    ...p.display,
                    gridColumns: e.target.value === "auto" ? "auto" : (Number(e.target.value) as 2 | 3 | 4 | 5 | 6),
                  },
                }))
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="auto">Auto (responsive)</option>
              <option value="2">2 columns</option>
              <option value="3">3 columns</option>
              <option value="4">4 columns</option>
              <option value="5">5 columns</option>
              <option value="6">6 columns</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Thumbnail quality</span>
            <select
              aria-label="Thumbnail quality"
              value={cfg.display.thumbQuality}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  display: { ...p.display, thumbQuality: e.target.value as "hqdefault" | "mqdefault" | "sddefault" },
                }))
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="mqdefault">Medium (mqdefault)</option>
              <option value="hqdefault">High (hqdefault)</option>
              <option value="sddefault">SD (sddefault)</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Aspect ratio</span>
            <select
              aria-label="Thumbnail aspect ratio"
              value={cfg.display.aspectRatio}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  display: { ...p.display, aspectRatio: e.target.value as "16:9" | "4:3" | "1:1" },
                }))
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="16:9">16:9 (Widescreen)</option>
              <option value="4:3">4:3 (Classic)</option>
              <option value="1:1">1:1 (Square)</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Items per page</span>
            <input
              type="number"
              min={8}
              max={100}
              aria-label="Items per page"
              value={cfg.display.itemsPerPage}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  display: { ...p.display, itemsPerPage: Math.min(100, Math.max(8, Number(e.target.value) || 24)) },
                }))
              }
              className="w-16 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Default sort</span>
            <select
              aria-label="Default sort order"
              value={cfg.display.sortDefault}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  display: { ...p.display, sortDefault: e.target.value as "manual" | "newest" | "oldest" | "az" },
                }))
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="az">A–Z</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Show counts &amp; dates</span>
            <input
              type="checkbox"
              aria-label="Show counts and dates"
              checked={cfg.display.showDates}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  display: { ...p.display, showDates: e.target.checked, showCounts: e.target.checked },
                }))
              }
              className="accent-blue-500"
            />
          </label>
        </div>
      </section>

      {/* (d) PLAYLISTS / COLLECTIONS */}
      <section id="showcase-sec-playlists" className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-2 transition-all">
        <div className="flex items-center justify-between gap-2">
          <h5 className="font-black uppercase tracking-wider text-emerald-300 text-[10px]">
            d. Playlists / Collections
          </h5>
          <HealthTooltip content="Restore default playlist order, cover, and sync settings.">
            <button
              type="button"
              onClick={() => handleResetSection("playlists")}
              aria-label="Reset Playlists section"
              className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset section
            </button>
          </HealthTooltip>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Playlist order</span>
            <select
              aria-label="Playlist display order"
              value={cfg.playlists.orderMode}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  playlists: { ...p.playlists, orderMode: e.target.value as "manual" | "az" | "count" },
                }))
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="manual">Manual</option>
              <option value="az">A–Z</option>
              <option value="count">Most videos</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
            <span>Cover choice</span>
            <select
              aria-label="Playlist cover choice"
              value={cfg.playlists.coverChoice}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  playlists: { ...p.playlists, coverChoice: e.target.value as "first" | "custom" },
                }))
              }
              className="h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="first">First video</option>
              <option value="custom">Custom cover ID</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
            <span>Overwrite on sync</span>
            <input
              type="checkbox"
              aria-label="Overwrite manual edits on sync by default"
              checked={cfg.playlists.overwriteOnSyncDefault}
              onChange={(e) =>
                patchCfg((p) => ({
                  ...p,
                  playlists: { ...p.playlists, overwriteOnSyncDefault: e.target.checked },
                }))
              }
              className="accent-emerald-500"
            />
          </label>
        </div>

        {playlistNames.length > 0 && (
          <div className="space-y-1 pt-1">
            <div className="text-[10px] text-slate-400">Visible playlists (uncheck to hide from viewers):</div>
            <div className="flex flex-wrap gap-1.5">
              {playlistNames.map((name) => {
                const hidden = cfg.playlists.hiddenPlaylists.includes(name)
                return (
                  <label
                    key={name}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      hidden ? "bg-slate-950 border-slate-800 text-slate-500" : "bg-slate-900 border-slate-700 text-slate-200"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!hidden}
                      onChange={(e) =>
                        patchCfg((p) => ({
                          ...p,
                          playlists: {
                            ...p.playlists,
                            hiddenPlaylists: e.target.checked
                              ? p.playlists.hiddenPlaylists.filter((x) => x !== name)
                              : [...p.playlists.hiddenPlaylists, name],
                          },
                        }))
                      }
                      className="accent-emerald-500"
                    />
                    <span>{name}</span>
                  </label>
                )
              })}
            </div>
          </div>
        )}
      </section>

      {/* (e) STUDIO HEADER (Paintings only) */}
      {activePage === "paintings" && (
        <section id="showcase-sec-studio" className="rounded-xl bg-slate-950/75 border border-amber-500/25 p-3 space-y-2 transition-all">
          <div className="flex items-center justify-between gap-2">
            <h5 className="font-black uppercase tracking-wider text-amber-300 text-[10px]">
              e. Studio header (Paintings)
            </h5>
            <HealthTooltip content="Restore default Rick J Berube Art Studio links and About text.">
              <button
                type="button"
                onClick={() => handleResetSection("studio")}
                aria-label="Reset Studio header section"
                className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Reset section
              </button>
            </HealthTooltip>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ["showStudioHero", "Studio Hero"],
                ["showAboutCard", "About card"],
                ["showContactBtn", "Contact btn"],
                ["showWebsiteBtn", "Website btn"],
                ["showGalleryBtn", "Gallery btn"],
                ["showCommissionsBtn", "Commissions btn"],
                ["showYouTubeBtn", "YouTube btn"],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.studio[field]}
                  onChange={(e) => patchCfg((p) => ({ ...p, studio: { ...p.studio, [field]: e.target.checked } }))}
                  className="accent-amber-500"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">Studio Name</span>
              <input
                type="text"
                value={cfg.studio.studioName}
                onChange={(e) => patchCfg((p) => ({ ...p, studio: { ...p.studio, studioName: e.target.value } }))}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">Website URL</span>
              <input
                type="url"
                value={cfg.studio.websiteUrl}
                onChange={(e) => patchCfg((p) => ({ ...p, studio: { ...p.studio, websiteUrl: e.target.value } }))}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">Contact Page URL</span>
              <input
                type="url"
                value={cfg.studio.contactUrl}
                onChange={(e) => patchCfg((p) => ({ ...p, studio: { ...p.studio, contactUrl: e.target.value } }))}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-0.5 block">
              <span className="text-[10px] text-slate-400">YouTube URL</span>
              <input
                type="url"
                value={cfg.studio.youtubeUrl}
                onChange={(e) => patchCfg((p) => ({ ...p, studio: { ...p.studio, youtubeUrl: e.target.value } }))}
                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
              />
            </label>
          </div>
          <label className="space-y-0.5 block">
            <span className="text-[10px] text-slate-400">About Text</span>
            <textarea
              rows={2}
              value={cfg.studio.aboutText}
              onChange={(e) => patchCfg((p) => ({ ...p, studio: { ...p.studio, aboutText: e.target.value } }))}
              className="w-full p-2 rounded bg-slate-900 border border-slate-700 text-white"
            />
          </label>
        </section>
      )}

      {/* (f) MEMORIES ONLY */}
      {activePage === "memories" && (
        <section id="showcase-sec-memories" className="rounded-xl bg-slate-950/75 border border-cyan-500/25 p-3 space-y-2 transition-all">
          <div className="flex items-center justify-between gap-2">
            <h5 className="font-black uppercase tracking-wider text-cyan-300 text-[10px]">
              f. Memories sources &amp; privacy
            </h5>
            <HealthTooltip content="Restore default Memories source and privacy options.">
              <button
                type="button"
                onClick={() => handleResetSection("memories")}
                aria-label="Reset Memories section"
                className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Reset section
              </button>
            </HealthTooltip>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                ["enableDrive", "Google Drive"],
                ["enablePhotos", "Google Photos"],
                ["enableYouTube", "YouTube"],
                ["enableLinks", "Other whitelisted links"],
                ["defaultPrivate", "Admin-only private default"],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={cfg.memories[field]}
                  onChange={(e) => patchCfg((p) => ({ ...p, memories: { ...p.memories, [field]: e.target.checked } }))}
                  className="accent-cyan-500"
                />
              </label>
            ))}
          </div>

          <div className="pt-2 border-t border-cyan-500/20 space-y-2">
            <div className="font-bold text-amber-200 text-[11px]">&quot;In Memory&quot; link card</div>
            <p className="text-[10px] text-slate-400">
              Link only — opens your website&apos;s password-protected memorial page in a new tab (no iframe, proxy, or password stored in SLH).
            </p>
            <div className="flex flex-wrap gap-2">
              <HealthTooltip content="Show or hide the In Memory link card at the top of the Memories page.">
                <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    aria-label="Show In Memory card"
                    checked={cfg.memories.showMemorialCard}
                    onChange={(e) =>
                      patchCfg((p) => ({ ...p, memories: { ...p.memories, showMemorialCard: e.target.checked } }))
                    }
                    className="accent-amber-500"
                  />
                  <span>Show card</span>
                </label>
              </HealthTooltip>
              <HealthTooltip content="Add a small In Memory button beside Contact Studio in the Paintings header.">
                <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    aria-label="Show In Memory button on Paintings header too"
                    checked={cfg.memories.showMemorialOnPaintingsHeader}
                    onChange={(e) =>
                      patchCfg((p) => ({
                        ...p,
                        memories: { ...p.memories, showMemorialOnPaintingsHeader: e.target.checked },
                      }))
                    }
                    className="accent-amber-500"
                  />
                  <span>Show on Paintings header too</span>
                </label>
              </HealthTooltip>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">Card title</span>
                <input
                  type="text"
                  aria-label="In Memory card title"
                  placeholder="In Memory"
                  value={cfg.memories.memorialTitle}
                  onChange={(e) =>
                    patchCfg((p) => ({ ...p, memories: { ...p.memories, memorialTitle: e.target.value } }))
                  }
                  className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
                />
              </label>
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">Subtitle (optional)</span>
                <input
                  type="text"
                  aria-label="In Memory card subtitle"
                  placeholder="Optional short note"
                  value={cfg.memories.memorialSubtitle}
                  onChange={(e) =>
                    patchCfg((p) => ({ ...p, memories: { ...p.memories, memorialSubtitle: e.target.value } }))
                  }
                  className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
                />
              </label>
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">Button label</span>
                <input
                  type="text"
                  aria-label="In Memory button label"
                  placeholder="Open In Memory page"
                  value={cfg.memories.memorialButtonLabel}
                  onChange={(e) =>
                    patchCfg((p) => ({ ...p, memories: { ...p.memories, memorialButtonLabel: e.target.value } }))
                  }
                  className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white"
                />
              </label>
              <label className="space-y-0.5 block">
                <span className="text-[10px] text-slate-400">Memorial URL (https:// required)</span>
                <input
                  type="url"
                  aria-label="In Memory page URL"
                  placeholder="https://rjbart.netlify.app/memorial"
                  value={cfg.memories.memorialUrl}
                  onChange={(e) =>
                    patchCfg((p) => ({ ...p, memories: { ...p.memories, memorialUrl: e.target.value } }))
                  }
                  className={`w-full h-7 px-2 rounded bg-slate-900 border text-white ${
                    cfg.memories.memorialUrl.trim() && !isValidMemorialHttpsUrl(cfg.memories.memorialUrl)
                      ? "border-rose-500"
                      : "border-slate-700"
                  }`}
                />
                {cfg.memories.memorialUrl.trim() && !isValidMemorialHttpsUrl(cfg.memories.memorialUrl) && (
                  <span className="text-[10px] text-rose-400 block">URL must start with https://</span>
                )}
              </label>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

export function ShowcaseAdminSettingsModal({
  open,
  onClose,
  focusPage = "paintings",
  initialSection,
  playlistNames,
  onOpenPage,
}: {
  open: boolean
  onClose: () => void
  focusPage?: ShowcasePageKind
  initialSection?: ShowcaseSettingsSectionKey | null
  playlistNames?: string[]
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
        className="w-full sm:max-w-3xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl flex flex-col text-white overflow-hidden"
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
            initialSection={initialSection}
            playlistNames={playlistNames}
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
          <span>Click &quot;Save as default for everyone&quot; to publish admin defaults.</span>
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
