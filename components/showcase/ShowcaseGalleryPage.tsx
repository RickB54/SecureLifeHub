"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  FolderPlus,
  HelpCircle,
  Maximize2,
  Palette,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { ShowcaseHelpPanel } from "./ShowcaseHelpPanel"
import {
  bulkInsertShowcaseItems,
  deleteShowcaseCollection,
  deleteShowcaseItems,
  detectShowcaseUrl,
  extractYouTubePlaylistId,
  fetchYouTubeTitlesBatch,
  getDrivePreviewUrl,
  getYouTubeEmbedUrl,
  getYouTubePlaylistEmbedUrl,
  getYouTubeThumbUrl,
  loadLocalShowcaseFavorites,
  loadShowcasePageData,
  loadShowcaseSettings,
  parsePastedShowcaseLines,
  parseShowcaseCsv,
  readCachedShowcase,
  toggleLocalShowcaseFavorite,
  upsertShowcaseCollection,
  upsertShowcaseItem,
  writeCachedShowcase,
  type ShowcaseCollection,
  type ShowcaseItem,
  type ShowcasePageKind,
  type ShowcasePlayerSettings,
} from "@/lib/showcase-media"
import { writeInsightSnapshot } from "@/lib/insights-registry"

type ViewMode = "showcase" | "collections" | "timeline" | "slideshow"
type SortMode = "manual" | "newest" | "oldest" | "az"

export function ShowcaseGalleryPage({
  page,
  readOnly = false,
  onBack,
}: {
  page: ShowcasePageKind
  readOnly?: boolean
  onBack?: () => void
}) {
  const { user } = useAuth()
  const isPaintings = page === "paintings"

  const [items, setItems] = useState<ShowcaseItem[]>([])
  const [collections, setCollections] = useState<ShowcaseCollection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<ShowcasePlayerSettings>(() => loadShowcaseSettings())

  const [view, setView] = useState<ViewMode>("showcase")
  const [search, setSearch] = useState("")
  const [filterCollection, setFilterCollection] = useState("")
  const [filterSource, setFilterSource] = useState("")
  const [filterYear, setFilterYear] = useState("")
  const [sortBy, setSortBy] = useState<SortMode>(isPaintings ? "newest" : "manual")
  const [visibleCount, setVisibleCount] = useState(24)

  // Local per-user favorites
  const [favIds, setFavIds] = useState<string[]>([])
  const [onlyFavs, setOnlyFavs] = useState(false)

  // Lightbox / active video player (iframe created ONLY when user clicks play!)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null)

  // Slideshow / Showcase TV mode
  const [slideIdx, setSlideIdx] = useState(0)
  const [slidePaused, setSlidePaused] = useState(false)
  const [slideShuffle, setSlideShuffle] = useState(false)
  const [slideLoop, setSlideLoop] = useState(true)
  const [slideFullscreen, setSlideFullscreen] = useState(false)
  const slideContainerRef = useRef<HTMLDivElement | null>(null)

  // Modals (Add/Import, Collection manager, Help)
  const [helpOpen, setHelpOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [pasteText, setPasteText] = useState("")
  const [manualUrl, setManualUrl] = useState("")
  const [manualTitle, setManualTitle] = useState("")
  const [manualCollection, setManualCollection] = useState("")
  const [manualDate, setManualDate] = useState("")
  const [manualTags, setManualTags] = useState("")
  const [manualCover, setManualCover] = useState("")
  const [playlistInput, setPlaylistInput] = useState("")
  const [playlistName, setPlaylistName] = useState("")
  const [importing, setImporting] = useState(false)
  const [fetchingTitles, setFetchingTitles] = useState(false)
  const [titleProgress, setTitleProgress] = useState("")

  // Bulk select (Memories / Paintings admin)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  useEffect(() => {
    const s = loadShowcaseSettings()
    setSettings(s)
    setVisibleCount(s.itemsPerPage || 24)
    setSlideLoop(s.slideshowLoop)
    setFavIds(loadLocalShowcaseFavorites(user?.id))

    const cached = readCachedShowcase(page)
    if (cached) {
      setItems(cached.items)
      setCollections(cached.collections)
      setLoading(false)
    }

    let active = true
    void loadShowcasePageData(page).then((res) => {
      if (!active) return
      if (res.error) {
        setError(res.error)
      } else {
        setItems(res.items)
        setCollections(res.collections)
        writeInsightSnapshot(page, {
          total_items: { value: res.items.length },
          collections_count: { value: res.collections.length },
        })
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [page, user?.id])

  const collectionNames = useMemo(() => {
    const set = new Set<string>()
    collections.forEach((c) => set.add(c.name))
    items.forEach((it) => {
      if (it.collection) set.add(it.collection)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [collections, items])

  const years = useMemo(() => {
    const set = new Set<string>()
    items.forEach((it) => {
      if (it.taken_at && it.taken_at.length >= 4) set.add(it.taken_at.slice(0, 4))
    })
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [items])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = items.filter((it) => {
      if (onlyFavs && !favIds.includes(it.id)) return false
      if (filterCollection && (it.collection || "") !== filterCollection) return false
      if (filterSource && it.source !== filterSource) return false
      if (filterYear && !(it.taken_at || "").startsWith(filterYear)) return false
      if (q) {
        const hay = `${it.title} ${it.collection || ""} ${(it.tags || []).join(" ")} ${it.notes || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    const sorted = [...list]
    if (sortBy === "newest") {
      sorted.sort((a, b) => (b.taken_at || b.updated_at).localeCompare(a.taken_at || a.updated_at))
    } else if (sortBy === "oldest") {
      sorted.sort((a, b) => (a.taken_at || a.updated_at).localeCompare(b.taken_at || b.updated_at))
    } else if (sortBy === "az") {
      sorted.sort((a, b) => a.title.localeCompare(b.title))
    } else {
      sorted.sort((a, b) => a.sort - b.sort)
    }
    return sorted
  }, [items, onlyFavs, favIds, filterCollection, filterSource, filterYear, search, sortBy])

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleCount), [filteredItems, visibleCount])

  // Keyboard nav for lightbox & slideshow
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIdx(null)
        setPlayingId(null)
        setActivePlaylistId(null)
        setImportOpen(false)
      } else if (lightboxIdx !== null) {
        if (e.key === "ArrowRight") {
          setPlayingId(null)
          setLightboxIdx((i) => (i === null ? null : (i + 1) % Math.max(1, filteredItems.length)))
        } else if (e.key === "ArrowLeft") {
          setPlayingId(null)
          setLightboxIdx((i) => (i === null ? null : (i - 1 + filteredItems.length) % Math.max(1, filteredItems.length)))
        }
      } else if (view === "slideshow" && filteredItems.length > 0) {
        if (e.key === "ArrowRight") setSlideIdx((i) => (i + 1) % filteredItems.length)
        if (e.key === "ArrowLeft") setSlideIdx((i) => (i - 1 + filteredItems.length) % filteredItems.length)
        if (e.key === " ") {
          e.preventDefault()
          setSlidePaused((p) => !p)
        }
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [lightboxIdx, view, filteredItems.length])

  // Slideshow auto-advance (respects prefers-reduced-motion)
  useEffect(() => {
    if (view !== "slideshow" || slidePaused || filteredItems.length <= 1) return
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    if (reduced) return

    const ms = Math.max(3, settings.slideshowSeconds || 8) * 1000
    const timer = window.setInterval(() => {
      setSlideIdx((curr) => {
        if (slideShuffle) return Math.floor(Math.random() * filteredItems.length)
        const next = curr + 1
        if (next >= filteredItems.length) return slideLoop ? 0 : curr
        return next
      })
    }, ms)
    return () => window.clearInterval(timer)
  }, [view, slidePaused, slideShuffle, slideLoop, filteredItems.length, settings.slideshowSeconds])

  const refreshData = async () => {
    setLoading(true)
    const res = await loadShowcasePageData(page)
    setLoading(false)
    if (res.error) toast.error(res.error)
    else {
      setItems(res.items)
      setCollections(res.collections)
      toast.success("Refreshed")
    }
  }

  const existingDedupeSet = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) {
      set.add(it.source_id ? `${it.source}:${it.source_id}` : it.url)
    }
    return set
  }, [items])

  const handleBulkPasteImport = async () => {
    if (!user?.id || readOnly) return
    const parsed = parsePastedShowcaseLines(pasteText, page, existingDedupeSet, settings.allowedDomains)
    if (parsed.items.length === 0) {
      toast.error(`Nothing imported (${parsed.skippedDuplicate} duplicates, ${parsed.rejectedHost} rejected).`)
      return
    }
    setImporting(true)
    const res = await bulkInsertShowcaseItems(user.id, parsed.items)
    setImporting(false)
    if (!res.ok) {
      toast.error(res.error || "Import failed")
      return
    }
    toast.success(
      `Imported ${parsed.items.length} item(s) (${parsed.skippedDuplicate} dupes skipped, ${parsed.rejectedHost} rejected)`
    )
    setPasteText("")
    setImportOpen(false)
    await refreshData()
  }

  const handleCsvFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !user?.id || readOnly) return
    const text = await file.text()
    const parsed = parseShowcaseCsv(text, page, existingDedupeSet, settings.allowedDomains)
    if (parsed.items.length === 0) {
      toast.error(`No valid rows (${parsed.skippedDuplicate} duplicates, ${parsed.rejectedHost} rejected).`)
      return
    }
    setImporting(true)
    const res = await bulkInsertShowcaseItems(user.id, parsed.items)
    setImporting(false)
    if (!res.ok) {
      toast.error(res.error || "CSV import failed")
      return
    }
    toast.success(`Imported ${parsed.items.length} row(s) from CSV`)
    setImportOpen(false)
    await refreshData()
  }

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id || readOnly) return
    const det = detectShowcaseUrl(manualUrl, settings.allowedDomains)
    if (!det.ok || (isPaintings && det.source !== "youtube")) {
      toast.error(det.reason || "URL not allowed for this page")
      return
    }
    setImporting(true)
    const tags = manualTags.split(",").map((t) => t.trim()).filter(Boolean)
    const res = await upsertShowcaseItem(user.id, {
      page,
      source: det.source,
      source_id: det.source_id,
      url: det.url,
      title: manualTitle.trim() || (det.source_id ? `YouTube ${det.source_id}` : det.url.slice(0, 60)),
      collection: manualCollection.trim() || null,
      tags,
      taken_at: manualDate || null,
      cover_url: manualCover.trim() || null,
      sort: items.length,
    })
    setImporting(false)
    if (!res.ok) {
      toast.error(res.error || "Save failed")
      return
    }
    toast.success("Item added")
    setManualUrl("")
    setManualTitle("")
    setManualCollection("")
    setManualDate("")
    setManualTags("")
    setManualCover("")
    setImportOpen(false)
    await refreshData()
  }

  const handleAddPlaylist = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id || readOnly) return
    const plId = extractYouTubePlaylistId(playlistInput)
    if (!plId) {
      toast.error("Paste a valid YouTube playlist URL or ID")
      return
    }
    const res = await upsertShowcaseCollection(user.id, {
      page,
      name: playlistName.trim() || `Playlist ${plId.slice(0, 8)}`,
      kind: "playlist",
      youtube_playlist_id: plId,
      sort: collections.length,
    })
    if (!res.ok) {
      toast.error(res.error || "Failed to save playlist")
      return
    }
    toast.success("Playlist saved")
    setPlaylistInput("")
    setPlaylistName("")
    await refreshData()
  }

  const handleFetchMissingTitles = async () => {
    if (!user?.id || readOnly) return
    const missing = items.filter(
      (it) => it.source === "youtube" && it.source_id && /^YouTube [a-zA-Z0-9_-]{11}$/.test(it.title)
    )
    if (missing.length === 0) {
      toast.info("All YouTube items already have titles.")
      return
    }
    setFetchingTitles(true)
    const map = await fetchYouTubeTitlesBatch(
      missing.map((m) => m.source_id!),
      (done, total) => setTitleProgress(`${done}/${total}`)
    )
    let updated = 0
    const nextItems = [...items]
    for (const m of missing) {
      const title = m.source_id ? map[m.source_id] : null
      if (title) {
        await upsertShowcaseItem(user.id, { ...m, title })
        const idx = nextItems.findIndex((x) => x.id === m.id)
        if (idx >= 0) nextItems[idx] = { ...nextItems[idx], title }
        updated++
      }
    }
    setItems(nextItems)
    writeCachedShowcase(page, nextItems, collections)
    setFetchingTitles(false)
    setTitleProgress("")
    toast.success(`Updated ${updated} title(s)`)
  }

  const handleBulkDelete = async () => {
    if (!user?.id || readOnly || selectedIds.length === 0) return
    if (!window.confirm(`Delete ${selectedIds.length} selected item(s)?`)) return
    const ok = await deleteShowcaseItems(user.id, selectedIds, page)
    if (ok) {
      const next = items.filter((it) => !selectedIds.includes(it.id))
      setItems(next)
      writeCachedShowcase(page, next, collections)
      setSelectedIds([])
      toast.success("Deleted selected items")
    }
  }

  const handleRandomPainting = () => {
    if (filteredItems.length === 0) return
    const idx = Math.floor(Math.random() * filteredItems.length)
    setPlayingId(null)
    setLightboxIdx(idx)
  }

  const toggleFullscreenShowcase = () => {
    setView("slideshow")
    setSlideFullscreen(true)
    try {
      slideContainerRef.current?.requestFullscreen?.().catch(() => {})
    } catch {}
  }

  const renderFacadeThumb = (it: ShowcaseItem) => {
    if (it.source === "youtube" && it.source_id) {
      return (
        <img
          src={getYouTubeThumbUrl(it.source_id, settings.thumbQuality)}
          alt={it.title}
          loading="lazy"
          className="w-full h-full object-cover"
        />
      )
    }
    if (it.cover_url) {
      return <img src={it.cover_url} alt={it.title} loading="lazy" className="w-full h-full object-cover" />
    }
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-400 p-3 text-center gap-1">
        {isPaintings ? <Palette className="h-7 w-7 text-amber-400" /> : <Film className="h-7 w-7 text-cyan-400" />}
        <span className="text-[10px] uppercase font-bold tracking-wider">{it.source}</span>
      </div>
    )
  }

  const renderActivePlayer = (it: ShowcaseItem) => {
    if (it.source === "youtube" && it.source_id) {
      return (
        <iframe
          src={getYouTubeEmbedUrl(it.source_id, {
            autoplay: true,
            mute: settings.mute,
            nocookie: settings.nocookie,
            enableJsApi: true,
          })}
          title={it.title}
          sandbox="allow-scripts allow-same-origin allow-presentation"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          className="w-full h-full border-0 rounded-xl"
        />
      )
    }
    if (it.source === "drive" && it.source_id) {
      return (
        <iframe
          src={getDrivePreviewUrl(it.source_id)}
          title={it.title}
          sandbox="allow-scripts allow-same-origin allow-presentation"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          className="w-full h-full border-0 rounded-xl"
        />
      )
    }
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 rounded-xl p-6 text-center space-y-3">
        <p className="text-xs text-slate-300">
          {it.source === "photos"
            ? "Google Photos links open directly in Google Photos."
            : "This link opens in a new tab."}
        </p>
        <a
          href={it.url}
          target="_blank"
          rel="noopener noreferrer"
          className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white inline-flex items-center gap-1.5"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {it.source === "photos" ? "Open in Google Photos" : "Open link"}
        </a>
      </div>
    )
  }

  const activeLightboxItem = lightboxIdx !== null ? filteredItems[lightboxIdx] : null
  const activeSlideItem = filteredItems[slideIdx] || filteredItems[0]

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white p-3 sm:p-5 space-y-4 max-w-7xl mx-auto overflow-x-hidden">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <HealthTooltip content="Back to Dashboard">
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to Dashboard"
                className="h-9 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Back</span>
              </button>
            </HealthTooltip>
          )}
          <div className="flex items-center gap-2 min-w-0">
            {isPaintings ? (
              <Palette className="h-5 w-5 text-amber-400 shrink-0" />
            ) : (
              <Film className="h-5 w-5 text-cyan-400 shrink-0" />
            )}
            <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
              {isPaintings ? "Paintings" : "Memories"}
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-bold text-slate-200 shrink-0">
              {filteredItems.length}
            </span>
            {readOnly && (
              <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-[10px] font-bold text-blue-200 shrink-0">
                View only
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {isPaintings && (
            <>
              <HealthTooltip content="Pick a random painting from the gallery.">
                <button
                  type="button"
                  onClick={handleRandomPainting}
                  aria-label="Random painting"
                  className="h-8 px-2.5 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 border border-amber-400/30 text-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Random</span>
                </button>
              </HealthTooltip>
              <HealthTooltip content="Fullscreen Showcase mode for TV or tablet.">
                <button
                  type="button"
                  onClick={toggleFullscreenShowcase}
                  aria-label="Showcase fullscreen mode"
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Showcase</span>
                </button>
              </HealthTooltip>
            </>
          )}

          {!readOnly && (
            <>
              <HealthTooltip content="Add URLs, paste a list, import CSV, or add a YouTube playlist.">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  aria-label="Add or import items"
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add / Import
                </button>
              </HealthTooltip>
              {isPaintings && (
                <HealthTooltip content="Look up missing YouTube titles via keyless oEmbed (5 at a time).">
                  <button
                    type="button"
                    disabled={fetchingTitles}
                    onClick={() => void handleFetchMissingTitles()}
                    aria-label="Fetch missing YouTube titles"
                    className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    <span>{fetchingTitles ? `Fetching ${titleProgress}` : "Fetch titles"}</span>
                  </button>
                </HealthTooltip>
              )}
            </>
          )}

          <HealthTooltip content="Refresh metadata list.">
            <button
              type="button"
              onClick={() => void refreshData()}
              aria-label="Refresh list"
              className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 inline-flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </HealthTooltip>

          <HealthTooltip content="Open Setup Guide & Help.">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Open help panel"
              className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 inline-flex items-center justify-center cursor-pointer"
            >
              <HelpCircle className="h-4 w-4 text-blue-400" />
            </button>
          </HealthTooltip>
        </div>
      </header>

      {/* View Tabs & Filters */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-slate-900 border border-white/10 p-1 gap-1">
            {(
              [
                { id: "showcase", label: "Showcase" },
                { id: "collections", label: "Playlists / Albums" },
                { id: "timeline", label: "Timeline" },
                { id: "slideshow", label: "Slideshow" },
              ] as { id: ViewMode; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  view === t.id ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/5"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {!readOnly && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => void handleBulkDelete()}
              className="h-8 px-3 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete ({selectedIds.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, collections, tags..."
              aria-label="Search gallery"
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          </div>

          <select
            value={filterCollection}
            onChange={(e) => setFilterCollection(e.target.value)}
            aria-label="Filter by collection"
            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          >
            <option value="">All collections</option>
            {collectionNames.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          {!isPaintings && (
            <select
              value={filterSource}
              onChange={(e) => setFilterSource(e.target.value)}
              aria-label="Filter by source"
              className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            >
              <option value="">All sources</option>
              <option value="youtube">YouTube</option>
              <option value="drive">Google Drive</option>
              <option value="photos">Google Photos</option>
              <option value="link">Link</option>
            </select>
          )}

          {years.length > 0 && (
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              aria-label="Filter by year"
              className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            >
              <option value="">All years</option>
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            aria-label="Sort items"
            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="az">A–Z</option>
            <option value="manual">Manual</option>
          </select>

          <button
            type="button"
            onClick={() => setOnlyFavs((v) => !v)}
            aria-pressed={onlyFavs}
            aria-label="Show favorites only"
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
              onlyFavs
                ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                : "bg-slate-900 border-slate-700 text-slate-300"
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${onlyFavs ? "fill-amber-400 text-amber-400" : ""}`} />
            <span>Favorites</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* VIEW: SHOWCASE GRID (paginated 24 at a time, facade thumbnails only, zero iframes until tap) */}
      {view === "showcase" && (
        loading && items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading gallery...</div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-8 text-center space-y-2">
            <p className="text-sm font-bold text-slate-200">No items yet</p>
            <p className="text-xs text-slate-400">
              {readOnly
                ? "Nothing has been added to this gallery yet."
                : "Tap Add / Import to paste links, import a CSV, or add a YouTube playlist."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {visibleItems.map((it, idx) => {
                const isFav = favIds.includes(it.id)
                const isSelected = selectedIds.includes(it.id)
                return (
                  <div
                    key={it.id}
                    className={`rounded-xl bg-slate-900/80 border overflow-hidden flex flex-col ${
                      isSelected ? "border-blue-400 ring-2 ring-blue-500/40" : "border-white/10"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPlayingId(null)
                        setLightboxIdx(idx)
                      }}
                      aria-label={`Open ${it.title}`}
                      className="relative aspect-video bg-slate-950 w-full overflow-hidden group cursor-pointer"
                    >
                      {renderFacadeThumb(it)}
                      <span className="absolute inset-0 bg-black/25 group-hover:bg-black/40 flex items-center justify-center transition-colors">
                        <span className="h-10 w-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center">
                          <Play className="h-4 w-4 text-white fill-white ml-0.5" />
                        </span>
                      </span>
                    </button>

                    <div className="p-2.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-100 line-clamp-2">{it.title}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {it.collection || it.source}
                          {it.taken_at ? ` · ${it.taken_at}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setFavIds(toggleLocalShowcaseFavorite(user?.id, it.id))}
                          aria-label={isFav ? `Unstar ${it.title}` : `Star ${it.title}`}
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          <Star className={`h-3.5 w-3.5 ${isFav ? "fill-amber-400 text-amber-400" : "text-slate-400"}`} />
                        </button>
                        {!readOnly && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label={`Select ${it.title}`}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, it.id] : prev.filter((x) => x !== it.id)
                              )
                            }
                            className="accent-blue-500 cursor-pointer"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {visibleCount < filteredItems.length && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + (settings.itemsPerPage || 24))}
                  className="h-9 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold cursor-pointer"
                >
                  Load more ({filteredItems.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* VIEW: PLAYLISTS / ALBUMS */}
      {view === "collections" && (
        <div className="space-y-3">
          {!readOnly && (
            <form onSubmit={handleAddPlaylist} className="rounded-xl bg-slate-900 border border-white/10 p-3 flex flex-wrap gap-2 items-center text-xs">
              <FolderPlus className="h-4 w-4 text-blue-400 shrink-0" />
              <input
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder="Playlist / Album name"
                aria-label="Playlist name"
                className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white flex-1 min-w-[140px]"
              />
              <input
                value={playlistInput}
                onChange={(e) => setPlaylistInput(e.target.value)}
                placeholder="YouTube Playlist URL or ID (optional)"
                aria-label="YouTube playlist URL or ID"
                className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white flex-1 min-w-[180px]"
              />
              <button type="submit" className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 font-bold cursor-pointer">
                Add Playlist
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {collections.map((c) => {
              const count = items.filter((it) => it.collection === c.name).length
              return (
                <div key={c.id} className="rounded-xl bg-slate-900 border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-black truncate">{c.name}</div>
                      <div className="text-[10px] text-slate-400 uppercase">{c.kind} · {count} items</div>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user?.id || !window.confirm(`Delete collection "${c.name}"?`)) return
                          if (await deleteShowcaseCollection(user.id, c.id, page)) {
                            setCollections((prev) => prev.filter((x) => x.id !== c.id))
                            toast.success("Collection deleted")
                          }
                        }}
                        aria-label={`Delete ${c.name}`}
                        className="p-1 rounded text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterCollection(c.name)
                        setView("showcase")
                      }}
                      className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold cursor-pointer"
                    >
                      View items
                    </button>
                    {c.youtube_playlist_id && (
                      <button
                        type="button"
                        onClick={() => setActivePlaylistId(c.youtube_playlist_id)}
                        className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="h-3 w-3" /> Play whole playlist
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
            {collections.length === 0 && (
              <div className="col-span-full text-center text-xs text-slate-500 py-8">
                No playlists or albums yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW: TIMELINE */}
      {view === "timeline" && (
        <div className="space-y-2">
          {filteredItems.slice(0, visibleCount).map((it, idx) => (
            <button
              key={it.id}
              type="button"
              onClick={() => {
                setPlayingId(null)
                setLightboxIdx(idx)
              }}
              className="w-full rounded-xl bg-slate-900 border border-white/10 p-2.5 flex items-center gap-3 text-left hover:bg-slate-800/80 cursor-pointer"
            >
              <div className="w-24 aspect-video rounded-lg overflow-hidden bg-slate-950 shrink-0">
                {renderFacadeThumb(it)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white truncate">{it.title}</div>
                <div className="text-[10px] text-slate-400">
                  {it.taken_at || it.updated_at.slice(0, 10)} · {it.collection || it.source}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* VIEW: SLIDESHOW / SHOWCASE */}
      {view === "slideshow" && (
        <div
          ref={slideContainerRef}
          className={`rounded-2xl bg-slate-950 border border-white/10 p-3 sm:p-5 space-y-3 ${
            slideFullscreen ? "min-h-[80vh]" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            <span className="font-black text-slate-200">
              {activeSlideItem ? `${slideIdx + 1} / ${filteredItems.length} · ${activeSlideItem.title}` : "Slideshow"}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button type="button" onClick={() => setSlideIdx((i) => (i - 1 + Math.max(1, filteredItems.length)) % Math.max(1, filteredItems.length))} aria-label="Previous slide" className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => setSlidePaused((p) => !p)} aria-label={slidePaused ? "Resume slideshow" : "Pause slideshow"} className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 font-bold inline-flex items-center gap-1 cursor-pointer">
                {slidePaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{slidePaused ? "Play" : "Pause"}</span>
              </button>
              <button type="button" onClick={() => setSlideIdx((i) => (i + 1) % Math.max(1, filteredItems.length))} aria-label="Next slide" className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer">
                <ChevronRight className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => setSlideShuffle((v) => !v)} aria-pressed={slideShuffle} className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${slideShuffle ? "bg-amber-500/20 border-amber-400/40 text-amber-200" : "bg-slate-800 border-slate-700"}`}>
                Shuffle
              </button>
              <button type="button" onClick={() => setSlideLoop((v) => !v)} aria-pressed={slideLoop} className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${slideLoop ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200" : "bg-slate-800 border-slate-700"}`}>
                Loop
              </button>
            </div>
          </div>

          {activeSlideItem ? (
            <div className="aspect-video max-h-[70vh] mx-auto rounded-xl overflow-hidden bg-black relative">
              {playingId === activeSlideItem.id ? (
                renderActivePlayer(activeSlideItem)
              ) : (
                <button
                  type="button"
                  onClick={() => setPlayingId(activeSlideItem.id)}
                  className="w-full h-full relative cursor-pointer"
                  aria-label={`Play ${activeSlideItem.title}`}
                >
                  {renderFacadeThumb(activeSlideItem)}
                  <span className="absolute inset-0 bg-black/25 flex items-center justify-center">
                    <span className="h-14 w-14 rounded-full bg-black/75 border border-white/40 flex items-center justify-center">
                      <Play className="h-6 w-6 text-white fill-white ml-0.5" />
                    </span>
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">No items to display.</div>
          )}
        </div>
      )}

      {/* LIGHTBOX MODAL (facade until tapped!) */}
      {activeLightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightboxItem.title}
          className="fixed inset-0 z-[230] bg-black/85 flex items-center justify-center p-3 sm:p-6"
          onClick={() => {
            setLightboxIdx(null)
            setPlayingId(null)
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black truncate">{activeLightboxItem.title}</h2>
              <button
                type="button"
                onClick={() => {
                  setLightboxIdx(null)
                  setPlayingId(null)
                }}
                aria-label="Close viewer"
                className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="aspect-video bg-black rounded-xl overflow-hidden relative">
              {playingId === activeLightboxItem.id ? (
                renderActivePlayer(activeLightboxItem)
              ) : (
                <button
                  type="button"
                  onClick={() => setPlayingId(activeLightboxItem.id)}
                  aria-label={`Play ${activeLightboxItem.title}`}
                  className="w-full h-full relative cursor-pointer"
                >
                  {renderFacadeThumb(activeLightboxItem)}
                  <span className="absolute inset-0 bg-black/30 hover:bg-black/40 flex items-center justify-center transition-colors">
                    <span className="h-16 w-16 rounded-full bg-black/75 border border-white/40 flex items-center justify-center">
                      <Play className="h-7 w-7 text-white fill-white ml-1" />
                    </span>
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPlayingId(null)
                    setLightboxIdx((i) => (i === null ? null : (i - 1 + filteredItems.length) % filteredItems.length))
                  }}
                  className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlayingId(null)
                    setLightboxIdx((i) => (i === null ? null : (i + 1) % filteredItems.length))
                  }}
                  className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(activeLightboxItem.url)
                    toast.success("Link copied")
                  }}
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
                <a
                  href={activeLightboxItem.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 font-bold text-white inline-flex items-center gap-1"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {activeLightboxItem.source === "youtube" ? "Open on YouTube" : "Open"}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PLAYLIST EMBED MODAL (nocookie, no API key) */}
      {activePlaylistId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="YouTube Playlist Player"
          className="fixed inset-0 z-[230] bg-black/85 flex items-center justify-center p-3 sm:p-6"
          onClick={() => setActivePlaylistId(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Playlist Player</h3>
              <button type="button" onClick={() => setActivePlaylistId(null)} aria-label="Close playlist player" className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video rounded-xl overflow-hidden bg-black">
              <iframe
                src={getYouTubePlaylistEmbedUrl(activePlaylistId, settings.nocookie)}
                title="YouTube Playlist"
                sandbox="allow-scripts allow-same-origin allow-presentation"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      {/* ADD / BULK IMPORT MODAL */}
      {importOpen && !readOnly && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add or Import Showcase Items"
          className="fixed inset-0 z-[230] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setImportOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-4 text-xs text-white"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">Add / Import {isPaintings ? "Paintings" : "Memories"}</h3>
              <button type="button" onClick={() => setImportOpen(false)} aria-label="Close import modal" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Bulk Paste */}
            <div className="space-y-2">
              <label className="block font-bold text-slate-300">
                Bulk paste URLs or YouTube IDs (one per line, optional &quot;URL | Title&quot;)
              </label>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={isPaintings ? "https://youtu.be/dQw4w9WgXcQ | Sunset Oil Study" : "https://drive.google.com/file/d/.../view | Family Trip"}
                className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" /> Import CSV
                  <input type="file" accept=".csv,text/csv" onChange={handleCsvFileImport} className="hidden" />
                </label>
                <button
                  type="button"
                  disabled={importing || !pasteText.trim()}
                  onClick={() => void handleBulkPasteImport()}
                  className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 font-black cursor-pointer"
                >
                  {importing ? "Importing..." : "Import pasted list"}
                </button>
              </div>
            </div>

            {/* Single Manual Form */}
            <form onSubmit={handleManualAdd} className="space-y-2 pt-3 border-t border-slate-800">
              <div className="font-bold text-slate-300">Or add one item manually</div>
              <input required value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} placeholder="URL or YouTube ID *" className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} placeholder="Title" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                <input value={manualCollection} onChange={(e) => setManualCollection(e.target.value)} placeholder="Collection / Series" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} aria-label="Date taken" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                <input value={manualTags} onChange={(e) => setManualTags(e.target.value)} placeholder="Tags (comma separated)" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </div>
              {!isPaintings && (
                <input value={manualCover} onChange={(e) => setManualCover(e.target.value)} placeholder="Optional custom cover image URL (for Photos)" className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              )}
              <div className="flex justify-end">
                <button type="submit" disabled={importing} className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-black cursor-pointer">
                  Save item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ShowcaseHelpPanel open={helpOpen} page={page} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
