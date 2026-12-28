"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  FolderPlus,
  Globe,
  Heart,
  HelpCircle,
  Info,
  Layers,
  Lock,
  Mail,
  Maximize2,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  Share2,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
  Youtube,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { ShowcaseHelpPanel } from "./ShowcaseHelpPanel"
import { ShowcaseAdminSettingsModal } from "./ShowcaseAdminSettingsPanel"
import { YouTubeApiPlayer, type YTPlayerStatus } from "./YouTubeApiPlayer"
import {
  bulkInsertShowcaseItems,
  deleteShowcaseCollection,
  deleteShowcaseItems,
  detectShowcaseUrl,
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  fetchYouTubeTitlesBatch,
  getDrivePreviewUrl,
  getYouTubePlaylistEmbedUrl,
  getYouTubeThumbUrl,
  loadLocalShowcaseFavorites,
  loadPlaylistLastSyncedMap,
  loadShowcasePageData,
  parsePastedShowcaseLines,
  parseShowcaseCsv,
  readCachedShowcase,
  saveAdminShowcaseSettingsToDb,
  SHOWCASE_SETTINGS_EVENT,
  syncPlaylistFromYouTube,
  toggleLocalShowcaseFavorite,
  upsertShowcaseCollection,
  upsertShowcaseItem,
  writeCachedShowcase,
  type ShowcaseCollection,
  type ShowcaseCollectionKind,
  type ShowcaseItem,
  type ShowcasePageKind,
} from "@/lib/showcase-media"
import {
  clearAllViewerResumeProgress,
  clearVideoResumePosition,
  computeSlideshowAdvancePolicy,
  formatPlaybackTime,
  getSlideshowBookmark,
  getVideoResumePosition,
  isValidMemorialHttpsUrl,
  loadViewerLocalOverrides,
  mergeShowcasePageSettings,
  readCachedAdminDefaults,
  readResumeStore,
  resolveEffectiveShowcaseSettings,
  saveSlideshowBookmark,
  saveVideoResumePosition,
  saveViewerLocalOverrides,
  SLIDESHOW_HOW_IT_WORKS_TIPS,
  type ShowcasePageSettings,
  type ShowcaseSettingsSectionKey,
  type ShowcaseTransition,
  type ShowcaseVideoBehavior,
  type ViewerLocalOverrides,
} from "@/lib/showcase-slideshow"
import { writeInsightSnapshot } from "@/lib/insights-registry"

type ViewMode = "collections" | "showcase" | "timeline" | "slideshow"
type SortMode = "manual" | "newest" | "oldest" | "az"

interface PlaylistCardModel {
  id: string | null
  name: string
  kind: ShowcaseCollectionKind
  youtube_playlist_id: string | null
  cover_video_id: string | null
  items: ShowcaseItem[]
  collectionRow: ShowcaseCollection | null
}

export function ShowcaseGalleryPage({
  page,
  readOnly = false,
  isAdmin = false,
  onBack,
}: {
  page: ShowcasePageKind
  readOnly?: boolean
  isAdmin?: boolean
  onBack?: () => void
}) {
  const { user } = useAuth()
  const isPaintings = page === "paintings"
  // Strict admin-only write enforcement: non-admins are ALWAYS read-only
  const effectiveReadOnly = readOnly || !isAdmin

  const [items, setItems] = useState<ShowcaseItem[]>([])
  const [collections, setCollections] = useState<ShowcaseCollection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Admin defaults (from showcase_settings, cached locally) + Viewer local overrides (localStorage only)
  const [adminDefaults, setAdminDefaults] = useState<ShowcasePageSettings>(() =>
    mergeShowcasePageSettings(page, readCachedAdminDefaults(page))
  )
  const [memoriesMemorialCfg, setMemoriesMemorialCfg] = useState(() =>
    mergeShowcasePageSettings("memories", readCachedAdminDefaults("memories")).memories
  )
  const [viewerOverrides, setViewerOverrides] = useState<ViewerLocalOverrides>({})
  const effective = useMemo(
    () => resolveEffectiveShowcaseSettings(page, adminDefaults, viewerOverrides),
    [page, adminDefaults, viewerOverrides]
  )

  // Paintings defaults to Featured Playlists view
  const [view, setView] = useState<ViewMode>(isPaintings ? "collections" : "showcase")
  const [search, setSearch] = useState("")
  const [filterCollection, setFilterCollection] = useState("")
  const [filterSource, setFilterSource] = useState("")
  const [filterYear, setFilterYear] = useState("")
  const [sortBy, setSortBy] = useState<SortMode>(effective.display.sortDefault)
  const [visibleCount, setVisibleCount] = useState(effective.display.itemsPerPage || 24)
  const [aboutExpanded, setAboutExpanded] = useState(true)

  // Local per-user favorites & resume store version counter (triggers re-read from localStorage)
  const [favIds, setFavIds] = useState<string[]>([])
  const [onlyFavs, setOnlyFavs] = useState(false)
  const [resumeTick, setResumeTick] = useState(0)

  // Lightbox / active video player (iframe created ONLY when user taps play!)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [playerStartSec, setPlayerStartSec] = useState<number>(0)
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null)

  // Slideshow state (YouTube IFrame API aware)
  const [slideIdx, setSlideIdx] = useState(0)
  const [slidePaused, setSlidePaused] = useState(false)
  const [slideFullscreen, setSlideFullscreen] = useState(false)
  const [slideGearOpen, setSlideGearOpen] = useState(false)
  const [slideHowItWorksOpen, setSlideHowItWorksOpen] = useState(false)
  const [ytStatus, setYtStatus] = useState<YTPlayerStatus>("unstarted")
  const [ytDuration, setYtDuration] = useState<number>(0)
  const [ytError, setYtError] = useState<boolean>(false)
  const [slideTransitionKey, setSlideTransitionKey] = useState(0)
  const slideContainerRef = useRef<HTMLDivElement | null>(null)
  const touchStartXRef = useRef<number | null>(null)

  // Modals (Add/Import, Edit Item, Edit Playlist, Help, Admin Settings with section deep-link)
  const [helpOpen, setHelpOpen] = useState(false)
  const [adminSettingsOpen, setAdminSettingsOpen] = useState(false)
  const [adminSettingsSection, setAdminSettingsSection] = useState<ShowcaseSettingsSectionKey | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [pasteText, setPasteText] = useState("")
  const [bulkTargetCollection, setBulkTargetCollection] = useState("")
  const [manualUrl, setManualUrl] = useState("")
  const [manualTitle, setManualTitle] = useState("")
  const [manualCollection, setManualCollection] = useState("")
  const [manualDate, setManualDate] = useState("")
  const [manualTags, setManualTags] = useState("")
  const [manualCover, setManualCover] = useState("")
  const [manualNotes, setManualNotes] = useState("")

  // Playlist Add / Edit form
  const [editingCol, setEditingCol] = useState<ShowcaseCollection | null>(null)
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false)
  const [playlistName, setPlaylistName] = useState("")
  const [playlistKind, setPlaylistKind] = useState<ShowcaseCollectionKind>("playlist")
  const [playlistInput, setPlaylistInput] = useState("")
  const [playlistCoverInput, setPlaylistCoverInput] = useState("")

  // Item Edit modal
  const [editingItem, setEditingItem] = useState<ShowcaseItem | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [editUrl, setEditUrl] = useState("")
  const [editCollection, setEditCollection] = useState("")
  const [editDate, setEditDate] = useState("")
  const [editTags, setEditTags] = useState("")
  const [editNotes, setEditNotes] = useState("")
  const [editCover, setEditCover] = useState("")

  const [importing, setImporting] = useState(false)
  const [fetchingTitles, setFetchingTitles] = useState(false)
  const [titleProgress, setTitleProgress] = useState("")
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [lastSyncedMap, setLastSyncedMap] = useState<Record<string, string>>({})
  const [syncingColId, setSyncingColId] = useState<string | null>(null)
  const [syncAllRunning, setSyncAllRunning] = useState(false)
  const [syncProgressText, setSyncProgressText] = useState("")
  const [overwriteOnSync, setOverwriteOnSync] = useState(effective.playlists.overwriteOnSyncDefault)

  const openAdminSection = (section: ShowcaseSettingsSectionKey) => {
    if (effectiveReadOnly) return
    setAdminSettingsSection(section)
    setAdminSettingsOpen(true)
  }

  const updateViewerPref = useCallback(
    (patch: ViewerLocalOverrides) => {
      setViewerOverrides((prev) => {
        const next = { ...prev, ...patch }
        saveViewerLocalOverrides(page, next, user?.id)
        return next
      })
    },
    [page, user?.id]
  )

  useEffect(() => {
    setViewerOverrides(loadViewerLocalOverrides(page, user?.id))
    setFavIds(loadLocalShowcaseFavorites(user?.id))
    setLastSyncedMap(loadPlaylistLastSyncedMap())

    const onSettingsChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ page?: ShowcasePageKind; settings?: ShowcasePageSettings }>).detail
      if (!detail || !detail.page || detail.page === page) {
        const next = detail?.settings || mergeShowcasePageSettings(page, readCachedAdminDefaults(page))
        setAdminDefaults(next)
        setOverwriteOnSync(next.playlists.overwriteOnSyncDefault)
        if (page === "memories") setMemoriesMemorialCfg(next.memories)
      }
      if (!detail || detail.page === "memories") {
        const nextMem =
          detail?.page === "memories" && detail.settings
            ? detail.settings.memories
            : mergeShowcasePageSettings("memories", readCachedAdminDefaults("memories")).memories
        setMemoriesMemorialCfg(nextMem)
      }
    }
    window.addEventListener(SHOWCASE_SETTINGS_EVENT, onSettingsChanged)

    const cached = readCachedShowcase(page)
    if (cached) {
      setItems(cached.items)
      setCollections(cached.collections)
      setLoading(false)
    }

    let active = true
    void loadShowcasePageData(page).then((res) => {
      if (!active) return
      if (res.adminSettings) {
        setAdminDefaults(res.adminSettings)
        setVisibleCount(res.adminSettings.display.itemsPerPage || 24)
        setSortBy(res.adminSettings.display.sortDefault)
        setOverwriteOnSync(res.adminSettings.playlists.overwriteOnSyncDefault)
      }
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
      window.removeEventListener(SHOWCASE_SETTINGS_EVENT, onSettingsChanged)
    }
  }, [page, user?.id])

  // Resume store snapshot for badges (pure localStorage, zero network)
  const resumeStore = useMemo(() => {
    void resumeTick
    return readResumeStore(user?.id)
  }, [user?.id, resumeTick])

  const getItemResume = useCallback(
    (it: ShowcaseItem) => {
      if (!effective.slideshow.rememberPosition || !it.source_id) return null
      return getVideoResumePosition({
        userId: user?.id,
        page,
        playlist: it.collection || filterCollection || "_all",
        videoId: it.source_id,
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, page, filterCollection, effective.slideshow.rememberPosition, resumeStore]
  )

  const collectionNames = useMemo(() => {
    const set = new Set<string>()
    collections.forEach((c) => set.add(c.name))
    items.forEach((it) => {
      if (it.collection) set.add(it.collection)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [collections, items])

  const playlistCards = useMemo<PlaylistCardModel[]>(() => {
    const hiddenSet = new Set(effective.playlists.hiddenPlaylists || [])
    const byName = new Map<string, PlaylistCardModel>()
    for (const c of collections) {
      if (effectiveReadOnly && hiddenSet.has(c.name)) continue
      byName.set(c.name, {
        id: c.id,
        name: c.name,
        kind: c.kind,
        youtube_playlist_id: c.youtube_playlist_id || null,
        cover_video_id: c.cover_video_id || null,
        items: [],
        collectionRow: c,
      })
    }
    for (const it of items) {
      const colName = (it.collection || "").trim()
      if (!colName) continue
      if (effectiveReadOnly && hiddenSet.has(colName)) continue
      let card = byName.get(colName)
      if (!card) {
        card = {
          id: null,
          name: colName,
          kind: isPaintings ? "playlist" : "album",
          youtube_playlist_id: null,
          cover_video_id: null,
          items: [],
          collectionRow: null,
        }
        byName.set(colName, card)
      }
      card.items.push(it)
    }
    const q = search.trim().toLowerCase()
    let list = Array.from(byName.values())
    if (q) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.items.some((it) => it.title.toLowerCase().includes(q))
      )
    }
    if (effective.playlists.orderMode === "az") {
      list.sort((a, b) => a.name.localeCompare(b.name))
    } else if (effective.playlists.orderMode === "count") {
      list.sort((a, b) => b.items.length - a.items.length)
    }
    return list
  }, [collections, items, isPaintings, search, effectiveReadOnly, effective.playlists.hiddenPlaylists, effective.playlists.orderMode])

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

  const activePlaylistCard = useMemo(
    () => (filterCollection ? playlistCards.find((c) => c.name === filterCollection) || null : null),
    [filterCollection, playlistCards]
  )

  const activeSlideItem = filteredItems[slideIdx] || filteredItems[0] || null
  const activeLightboxItem = lightboxIdx !== null ? filteredItems[lightboxIdx] || null : null

  const activePlaylistBookmark = useMemo(() => {
    if (!effective.slideshow.rememberPosition) return null
    void resumeTick
    return getSlideshowBookmark({ userId: user?.id, page, playlist: filterCollection || "_all" })
  }, [user?.id, page, filterCollection, effective.slideshow.rememberPosition, resumeTick])

  // Immediate manual slide navigation (ALWAYS wins over any video or timer!)
  const goToSlide = useCallback(
    (nextIndex: number) => {
      if (filteredItems.length === 0) return
      const wrapped = ((nextIndex % filteredItems.length) + filteredItems.length) % filteredItems.length
      setYtStatus("unstarted")
      setYtDuration(0)
      setYtError(false)
      setSlideIdx(wrapped)
      setSlideTransitionKey((k) => k + 1)

      const target = filteredItems[wrapped]
      if (target && effective.slideshow.rememberPosition) {
        saveSlideshowBookmark({
          userId: user?.id,
          page,
          playlist: filterCollection || "_all",
          itemId: target.id,
          index: wrapped,
        })
        setResumeTick((t) => t + 1)
      }

      // If auto-playing videos in slideshow, prepare start time from resume (if autoResume is ON)
      if (target && target.source === "youtube" && target.source_id) {
        const saved = effective.slideshow.rememberPosition
          ? getVideoResumePosition({
              userId: user?.id,
              page,
              playlist: target.collection || filterCollection || "_all",
              videoId: target.source_id,
            })
          : null
        if (effective.slideshow.autoResume && saved && saved.seconds >= 3) {
          setPlayerStartSec(saved.seconds)
          setPlayingId(target.id)
        } else if (effective.video.autoplay) {
          setPlayerStartSec(effective.video.startTime || 0)
          setPlayingId(target.id)
        } else {
          setPlayingId(null)
          setPlayerStartSec(0)
        }
      } else {
        setPlayingId(null)
        setPlayerStartSec(0)
      }
    },
    [
      filteredItems,
      effective.slideshow.rememberPosition,
      effective.slideshow.autoResume,
      effective.video.autoplay,
      effective.video.startTime,
      user?.id,
      page,
      filterCollection,
    ]
  )

  const advanceNextSlide = useCallback(() => {
    if (filteredItems.length <= 1) return
    if (effective.slideshow.shuffle) {
      let next = Math.floor(Math.random() * filteredItems.length)
      if (next === slideIdx && filteredItems.length > 1) next = (next + 1) % filteredItems.length
      goToSlide(next)
      return
    }
    const next = slideIdx + 1
    if (next >= filteredItems.length) {
      if (effective.slideshow.loop) goToSlide(0)
      return
    }
    goToSlide(next)
  }, [filteredItems.length, effective.slideshow.shuffle, effective.slideshow.loop, slideIdx, goToSlide])

  const advancePrevSlide = useCallback(() => {
    if (filteredItems.length <= 1) return
    goToSlide(slideIdx - 1)
  }, [filteredItems.length, slideIdx, goToSlide])

  // Single authoritative slideshow timer & safety timeout (re-reads videoBehavior on every slide/playlist change!)
  const isSlideVideoPlaying =
    Boolean(activeSlideItem) &&
    activeSlideItem?.source === "youtube" &&
    playingId === activeSlideItem.id

  const advancePolicy = useMemo(
    () =>
      computeSlideshowAdvancePolicy({
        isVideoSlide: isSlideVideoPlaying,
        videoBehavior: effective.slideshow.videoBehavior,
        secondsPerSlide: effective.slideshow.secondsPerSlide,
        videoSkipSeconds: effective.slideshow.videoSkipSeconds,
        isPaused: slidePaused,
        isVideoPlaying: ytStatus === "playing",
        isVideoPaused: ytStatus === "paused",
        isVideoBuffering: ytStatus === "buffering",
        hasError: ytError,
        videoDurationSec: ytDuration,
      }),
    [
      isSlideVideoPlaying,
      effective.slideshow.videoBehavior,
      effective.slideshow.secondsPerSlide,
      effective.slideshow.videoSkipSeconds,
      slidePaused,
      ytStatus,
      ytError,
      ytDuration,
    ]
  )

  useEffect(() => {
    if (view !== "slideshow" || filteredItems.length <= 1) return
    let timerId: number | null = null
    let safetyId: number | null = null

    if (advancePolicy.runTimer && advancePolicy.delayMs !== null) {
      timerId = window.setTimeout(() => {
        advanceNextSlide()
      }, advancePolicy.delayMs)
    } else if (advancePolicy.safetyTimeoutMs !== null) {
      safetyId = window.setTimeout(() => {
        advanceNextSlide()
      }, advancePolicy.safetyTimeoutMs)
    }

    return () => {
      if (timerId !== null) window.clearTimeout(timerId)
      if (safetyId !== null) window.clearTimeout(safetyId)
    }
  }, [
    view,
    filteredItems.length,
    slideIdx,
    filterCollection,
    advancePolicy.runTimer,
    advancePolicy.delayMs,
    advancePolicy.safetyTimeoutMs,
    advanceNextSlide,
  ])

  // Keyboard navigation (always wins immediately!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return

      if (e.key === "Escape") {
        setLightboxIdx(null)
        setPlayingId(null)
        setActivePlaylistId(null)
        setImportOpen(false)
        setEditingItem(null)
        setPlaylistModalOpen(false)
        setSlideGearOpen(false)
        setSlideHowItWorksOpen(false)
      } else if (lightboxIdx !== null) {
        if (e.key === "ArrowRight") {
          setPlayingId(null)
          setLightboxIdx((i) => (i === null ? null : (i + 1) % Math.max(1, filteredItems.length)))
        } else if (e.key === "ArrowLeft") {
          setPlayingId(null)
          setLightboxIdx((i) => (i === null ? null : (i - 1 + filteredItems.length) % Math.max(1, filteredItems.length)))
        }
      } else if (view === "slideshow" && filteredItems.length > 0) {
        if (e.key === "ArrowRight") advanceNextSlide()
        if (e.key === "ArrowLeft") advancePrevSlide()
        if (e.key === " ") {
          e.preventDefault()
          setSlidePaused((p) => !p)
        }
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [lightboxIdx, view, filteredItems.length, advanceNextSlide, advancePrevSlide])

  const startPlayingItem = (it: ShowcaseItem, startSec = 0) => {
    setYtError(false)
    setYtStatus("unstarted")
    setPlayerStartSec(Math.max(0, Math.floor(startSec)))
    setPlayingId(it.id)
  }

  const openLightboxAt = (idx: number) => {
    const target = filteredItems[idx]
    setLightboxIdx(idx)
    setYtError(false)
    setYtStatus("unstarted")
    if (target && target.source === "youtube" && target.source_id && effective.slideshow.autoResume) {
      const saved = getItemResume(target)
      if (saved && saved.seconds >= 3) {
        setPlayerStartSec(saved.seconds)
        setPlayingId(target.id)
        return
      }
    }
    setPlayingId(null)
    setPlayerStartSec(effective.video.startTime || 0)
  }

  const refreshData = async () => {
    setLoading(true)
    const res = await loadShowcasePageData(page)
    setLoading(false)
    if (res.adminSettings) setAdminDefaults(res.adminSettings)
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

  const openImportForPlaylist = (playlistTitle?: string) => {
    setBulkTargetCollection(playlistTitle || filterCollection || "")
    setManualCollection(playlistTitle || filterCollection || "")
    setImportOpen(true)
  }

  const openEditPlaylist = (col?: ShowcaseCollection | null, presetName?: string) => {
    if (col) {
      setEditingCol(col)
      setPlaylistName(col.name)
      setPlaylistKind(col.kind)
      setPlaylistInput(col.youtube_playlist_id || "")
      setPlaylistCoverInput(col.cover_video_id || "")
    } else {
      setEditingCol(null)
      setPlaylistName(presetName || "")
      setPlaylistKind(isPaintings ? "playlist" : "album")
      setPlaylistInput("")
      setPlaylistCoverInput("")
    }
    setPlaylistModalOpen(true)
  }

  const openEditItemModal = (it: ShowcaseItem) => {
    setEditingItem(it)
    setEditTitle(it.title)
    setEditUrl(it.url)
    setEditCollection(it.collection || "")
    setEditDate(it.taken_at || "")
    setEditTags((it.tags || []).join(", "))
    setEditNotes(it.notes || "")
    setEditCover(it.cover_url || "")
  }

  const handleBulkPasteImport = async () => {
    if (!user?.id || effectiveReadOnly) return
    const targetCol = bulkTargetCollection.trim() || null
    const parsed = parsePastedShowcaseLines(
      pasteText,
      page,
      existingDedupeSet,
      effective.video.allowedDomains,
      targetCol
    )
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
      `Imported ${parsed.items.length} item(s)${targetCol ? ` into "${targetCol}"` : ""} (${parsed.skippedDuplicate} dupes skipped, ${parsed.rejectedHost} rejected)`
    )
    setPasteText("")
    setImportOpen(false)
    await refreshData()
  }

  const handleCsvFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !user?.id || effectiveReadOnly) return
    const text = await file.text()
    const parsed = parseShowcaseCsv(text, page, existingDedupeSet, effective.video.allowedDomains)
    if (parsed.items.length === 0) {
      toast.error(`No valid rows (${parsed.skippedDuplicate} duplicates, ${parsed.rejectedHost} rejected).`)
      return
    }
    const targetCol = bulkTargetCollection.trim()
    const rowsToInsert = targetCol
      ? parsed.items.map((it) => ({ ...it, collection: it.collection || targetCol }))
      : parsed.items
    setImporting(true)
    const res = await bulkInsertShowcaseItems(user.id, rowsToInsert)
    setImporting(false)
    if (!res.ok) {
      toast.error(res.error || "CSV import failed")
      return
    }
    toast.success(`Imported ${rowsToInsert.length} row(s) from CSV`)
    setImportOpen(false)
    await refreshData()
  }

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id || effectiveReadOnly) return
    const det = detectShowcaseUrl(manualUrl, effective.video.allowedDomains)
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
      notes: manualNotes.trim() || null,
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
    setManualDate("")
    setManualTags("")
    setManualNotes("")
    setManualCover("")
    setImportOpen(false)
    await refreshData()
  }

  const handleSaveEditItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id || effectiveReadOnly || !editingItem) return
    const det = detectShowcaseUrl(editUrl, effective.video.allowedDomains)
    if (!det.ok || (isPaintings && det.source !== "youtube")) {
      toast.error(det.reason || "URL not allowed for this page")
      return
    }
    setImporting(true)
    const tags = editTags.split(",").map((t) => t.trim()).filter(Boolean)
    const res = await upsertShowcaseItem(user.id, {
      id: editingItem.id,
      page,
      source: det.source,
      source_id: det.source_id,
      url: det.url,
      title: editTitle.trim() || editingItem.title,
      collection: editCollection.trim() || null,
      tags,
      taken_at: editDate || null,
      notes: editNotes.trim() || null,
      cover_url: editCover.trim() || null,
      sort: editingItem.sort,
    })
    setImporting(false)
    if (!res.ok) {
      toast.error(res.error || "Update failed")
      return
    }
    toast.success("Item updated")
    setEditingItem(null)
    await refreshData()
  }

  const handleDeleteSingleItem = async (it: ShowcaseItem) => {
    if (!user?.id || effectiveReadOnly) return
    if (!window.confirm(`Delete "${it.title}"?`)) return
    const ok = await deleteShowcaseItems(user.id, [it.id], page)
    if (ok) {
      const next = items.filter((x) => x.id !== it.id)
      setItems(next)
      writeCachedShowcase(page, next, collections)
      if (editingItem?.id === it.id) setEditingItem(null)
      toast.success("Deleted")
    }
  }

  const handleSavePlaylist = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id || effectiveReadOnly) return
    const cleanName = playlistName.trim()
    if (!cleanName) {
      toast.error("Please enter a playlist or album name")
      return
    }
    const plId = playlistInput.trim() ? extractYouTubePlaylistId(playlistInput.trim()) : null
    if (playlistInput.trim() && !plId) {
      toast.error("Invalid YouTube playlist URL or ID")
      return
    }
    const coverVid = playlistCoverInput.trim() ? extractYouTubeVideoId(playlistCoverInput.trim()) : null
    const res = await upsertShowcaseCollection(user.id, {
      ...(editingCol ? { id: editingCol.id } : {}),
      page,
      name: cleanName,
      kind: playlistKind,
      youtube_playlist_id: plId,
      cover_video_id: coverVid,
      sort: editingCol ? editingCol.sort : collections.length,
    })
    if (!res.ok) {
      toast.error(res.error || "Failed to save playlist")
      return
    }
    toast.success(editingCol ? "Playlist updated" : "Playlist created")
    setPlaylistModalOpen(false)
    setEditingCol(null)
    setPlaylistName("")
    setPlaylistInput("")
    setPlaylistCoverInput("")
    await refreshData()
  }

  const handleFetchMissingTitles = async () => {
    if (!user?.id || effectiveReadOnly) return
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
    if (!user?.id || effectiveReadOnly || selectedIds.length === 0) return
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
    openLightboxAt(idx)
  }

  const handleSyncSinglePlaylist = async (col: ShowcaseCollection) => {
    if (!user?.id || effectiveReadOnly || syncingColId || syncAllRunning) return
    if (!col.youtube_playlist_id) {
      toast.error(`Paste a YouTube playlist URL in "${col.name}" first (click Edit).`)
      return
    }
    setSyncingColId(col.id)
    setSyncProgressText(`Syncing "${col.name}" from YouTube...`)
    const res = await syncPlaylistFromYouTube({
      userId: user.id,
      page,
      collection: col,
      existingItems: items,
      overwrite: overwriteOnSync,
    })
    setSyncingColId(null)
    if (!res.ok) {
      setSyncProgressText(`Sync failed for "${col.name}": ${res.error || "Unknown error"}`)
      toast.error(res.error || "Sync failed")
      return
    }
    setLastSyncedMap(loadPlaylistLastSyncedMap())
    const summary = `Synced "${col.name}": +${res.added} added, ${res.updated} updated, ${res.removed} removed (${res.totalVideos} total) · Last synced ${new Date(res.syncedAt).toLocaleString()}`
    setSyncProgressText(summary)
    toast.success(summary)
    await refreshData()
  }

  const handleSyncAllPlaylists = async () => {
    if (!user?.id || effectiveReadOnly || syncingColId || syncAllRunning) return
    const syncable = collections.filter((c) => Boolean(c.youtube_playlist_id))
    if (syncable.length === 0) {
      toast.error("No playlists have a YouTube playlist URL/ID yet.")
      return
    }
    setSyncAllRunning(true)
    let totalAdded = 0
    let totalUpdated = 0
    let totalRemoved = 0
    let failed = 0

    for (let i = 0; i < syncable.length; i++) {
      const col = syncable[i]
      setSyncingColId(col.id)
      setSyncProgressText(`Syncing ${i + 1} / ${syncable.length}: ${col.name}...`)
      const res = await syncPlaylistFromYouTube({
        userId: user.id,
        page,
        collection: col,
        existingItems: items,
        overwrite: overwriteOnSync,
      })
      if (!res.ok) {
        failed++
        toast.error(`${col.name}: ${res.error || "Sync failed"}`)
      } else {
        totalAdded += res.added
        totalUpdated += res.updated
        totalRemoved += res.removed
      }
    }

    setSyncingColId(null)
    setSyncAllRunning(false)
    setLastSyncedMap(loadPlaylistLastSyncedMap())
    const summary = `Synced ${syncable.length - failed}/${syncable.length} playlists: +${totalAdded} added, ${totalUpdated} updated, ${totalRemoved} removed${failed > 0 ? ` (${failed} failed)` : ""} · Last synced ${new Date().toLocaleString()}`
    setSyncProgressText(summary)
    toast.success(summary)
    await refreshData()
  }

  const toggleFullscreenShowcase = () => {
    setView("slideshow")
    setSlideFullscreen(true)
    try {
      slideContainerRef.current?.requestFullscreen?.().catch(() => {})
    } catch {}
  }

  const handleSaveSlideshowAsAdminDefault = async () => {
    if (effectiveReadOnly) return
    const next: ShowcasePageSettings = {
      ...adminDefaults,
      slideshow: { ...effective.slideshow },
    }
    setAdminDefaults(next)
    const res = await saveAdminShowcaseSettingsToDb(page, next)
    if (res.ok) toast.success("Saved slideshow settings as default for everyone")
    else toast.error(res.error || "Saved locally; run 20261222_showcase_settings.sql for DB sync")
  }

  const aspectClass =
    effective.display.aspectRatio === "4:3"
      ? "aspect-[4/3]"
      : effective.display.aspectRatio === "1:1"
        ? "aspect-square"
        : "aspect-video"

  const gridColsClass =
    effective.display.gridColumns === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : effective.display.gridColumns === 3
        ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
        : effective.display.gridColumns === 4
          ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          : effective.display.gridColumns === 5
            ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
            : effective.display.gridColumns === 6
              ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
              : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"

  const renderFacadeThumb = (it: ShowcaseItem) => {
    if (it.source === "youtube" && it.source_id) {
      return (
        <img
          src={getYouTubeThumbUrl(it.source_id, effective.display.thumbQuality)}
          alt={it.title}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      )
    }
    if (it.cover_url) {
      return (
        <img
          src={it.cover_url}
          alt={it.title}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      )
    }
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-400 p-3 text-center gap-1">
        {isPaintings ? <Palette className="h-7 w-7 text-amber-400" /> : <Film className="h-7 w-7 text-cyan-400" />}
        <span className="text-[10px] uppercase font-bold tracking-wider">{it.source}</span>
      </div>
    )
  }

  const renderPlaylistCover = (card: PlaylistCardModel) => {
    const firstYt = card.items.find((x) => x.source === "youtube" && x.source_id)
    const coverVid =
      effective.playlists.coverChoice === "custom"
        ? card.cover_video_id || firstYt?.source_id || null
        : firstYt?.source_id || card.cover_video_id || null
    if (coverVid) {
      return (
        <img
          src={getYouTubeThumbUrl(coverVid, effective.display.thumbQuality)}
          alt={card.name}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      )
    }
    const firstCover = card.items.find((x) => x.cover_url)?.cover_url
    if (firstCover) {
      return (
        <img
          src={firstCover}
          alt={card.name}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      )
    }
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900/90 text-slate-500 gap-1.5">
        {isPaintings ? <Palette className="h-10 w-10 text-amber-400/60" /> : <Film className="h-10 w-10 text-cyan-400/60" />}
        <span className="text-[10px] font-bold uppercase tracking-wider">No thumbnail yet</span>
      </div>
    )
  }

  const renderActivePlayer = (it: ShowcaseItem, inSlideshow: boolean) => {
    if (it.source === "youtube" && it.source_id) {
      return (
        <YouTubeApiPlayer
          key={`${it.id}-${playerStartSec}`}
          videoId={it.source_id}
          title={it.title}
          autoplay={true}
          mute={effective.video.mute}
          nocookie={effective.video.nocookie}
          relatedOff={effective.video.relatedOff}
          startSeconds={playerStartSec}
          onStateChange={(st, dur) => {
            setYtStatus(st)
            if (dur > 0) setYtDuration(dur)
          }}
          onProgress={(cur, dur) => {
            if (effective.slideshow.rememberPosition && it.source_id) {
              saveVideoResumePosition({
                userId: user?.id,
                page,
                playlist: it.collection || filterCollection || "_all",
                videoId: it.source_id,
                seconds: cur,
                duration: dur,
              })
              setResumeTick((t) => t + 1)
            }
          }}
          onEnded={() => {
            if (it.source_id) {
              clearVideoResumePosition({
                userId: user?.id,
                page,
                playlist: it.collection || filterCollection || "_all",
                videoId: it.source_id,
              })
              setResumeTick((t) => t + 1)
            }
            if (inSlideshow) {
              advanceNextSlide()
            }
          }}
          onError={() => {
            setYtError(true)
            toast.error("Video unavailable or blocked — skipping in 3s")
          }}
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

  const studio = effective.studio
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  const activeTransition: ShowcaseTransition = reducedMotion ? "none" : effective.slideshow.transition

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white p-3 sm:p-5 space-y-4 max-w-7xl mx-auto overflow-x-hidden">
      {/* Top Action Header */}
      <header className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <HealthTooltip content="Return to the SecureLifeHub Dashboard.">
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
            {effective.display.showCounts && (
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-bold text-slate-200 shrink-0">
                {items.length}
              </span>
            )}
            {effectiveReadOnly && (
              <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-[10px] font-bold text-blue-200 shrink-0">
                View only
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {isPaintings && (
            <>
              {studio.showContactBtn && (
                <HealthTooltip content="Open the Contact page on Rick J Berube Art Studio.">
                  <a
                    href={studio.contactUrl || "https://rjbart.netlify.app/contact"}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Contact Rick J Berube Art Studio"
                    className="h-8 px-3 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <Mail className="h-3.5 w-3.5" /> Contact
                  </a>
                </HealthTooltip>
              )}
              <HealthTooltip content="Pick a random painting video from the gallery.">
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
              <HealthTooltip content="Start fullscreen Showcase slideshow for TV or tablet.">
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

          {!effectiveReadOnly && (
            <>
              <HealthTooltip content="Add a single link, bulk paste URLs, or import a CSV.">
                <button
                  type="button"
                  onClick={() => openImportForPlaylist()}
                  aria-label="Add or import items"
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add / Import
                </button>
              </HealthTooltip>
              <HealthTooltip content="Create a new playlist or album.">
                <button
                  type="button"
                  onClick={() => openEditPlaylist(null)}
                  aria-label="New playlist or album"
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-fuchsia-300" />
                  <span className="hidden md:inline">New Playlist</span>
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
                    <span className="hidden lg:inline">{fetchingTitles ? `Fetching ${titleProgress}` : "Fetch titles"}</span>
                  </button>
                </HealthTooltip>
              )}
              <HealthTooltip content={`Open ${isPaintings ? "Paintings" : "Memories"} Admin Settings.`}>
                <button
                  type="button"
                  onClick={() => openAdminSection(isPaintings ? "slideshow" : "memories")}
                  aria-label={`${isPaintings ? "Paintings" : "Memories"} Admin Settings`}
                  className="h-8 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Admin Settings</span>
                </button>
              </HealthTooltip>
            </>
          )}

          <HealthTooltip content="Reload the metadata list from Supabase.">
            <button
              type="button"
              onClick={() => void refreshData()}
              aria-label="Refresh list"
              className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 inline-flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </HealthTooltip>

          <HealthTooltip content="Open Setup Guide, Slideshow How-To, and Settings Help.">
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

      {/* Rick J Berube Art Studio Hero Banner & About Card (Paintings page) */}
      {isPaintings && studio.showStudioHero && (
        <section className="rounded-2xl bg-gradient-to-br from-[#191026] via-[#120d1d] to-[#0f1320] border border-fuchsia-500/25 p-4 sm:p-5 space-y-3 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="h-11 w-11 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                <Palette className="h-6 w-6 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg sm:text-xl font-black tracking-tight text-white font-serif">
                    {studio.studioName}
                  </h2>
                  <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30">
                    Art Studio
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  {studio.studioTagline}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              {studio.showWebsiteBtn && (
                <HealthTooltip content="Visit Rick J Berube Art Studio home website.">
                  <a
                    href={studio.websiteUrl || "https://rjbart.netlify.app/"}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Visit Studio Website"
                    className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
                  >
                    <Globe className="h-3.5 w-3.5 text-amber-300" /> Studio Website
                  </a>
                </HealthTooltip>
              )}
              {studio.showGalleryBtn && (
                <HealthTooltip content="Browse the painting gallery on rjbart.netlify.app.">
                  <a
                    href={studio.galleryUrl || "https://rjbart.netlify.app/gallery"}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open Studio Gallery"
                    className="h-8 px-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1"
                  >
                    Gallery <ExternalLink className="h-3 w-3 opacity-70" />
                  </a>
                </HealthTooltip>
              )}
              {studio.showCommissionsBtn && (
                <HealthTooltip content="View custom commissions and prints information.">
                  <a
                    href={studio.commissionsUrl || "https://rjbart.netlify.app/commissions"}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open Commissions and Prints"
                    className="h-8 px-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1"
                  >
                    Commissions &amp; Prints <ExternalLink className="h-3 w-3 opacity-70" />
                  </a>
                </HealthTooltip>
              )}
              {studio.showContactBtn && (
                <HealthTooltip content="Go directly to the Contact page on rjbart.netlify.app.">
                  <a
                    href={studio.contactUrl || "https://rjbart.netlify.app/contact"}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Contact Studio"
                    className="h-8 px-3 rounded-lg bg-fuchsia-600/90 hover:bg-fuchsia-500 text-xs font-bold text-white inline-flex items-center gap-1.5"
                  >
                    <Mail className="h-3.5 w-3.5" /> Contact Studio
                  </a>
                </HealthTooltip>
              )}
              {memoriesMemorialCfg.showMemorialOnPaintingsHeader &&
                isValidMemorialHttpsUrl(memoriesMemorialCfg.memorialUrl) && (
                  <HealthTooltip content="Opens the password-protected In Memory page on my website in a new tab.">
                    <a
                      href={memoriesMemorialCfg.memorialUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={memoriesMemorialCfg.memorialTitle || "In Memory"}
                      className="h-8 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-bold text-amber-200 inline-flex items-center gap-1.5"
                    >
                      <Heart className="h-3.5 w-3.5 text-amber-300" />
                      <span>{memoriesMemorialCfg.memorialTitle || "In Memory"}</span>
                      <ExternalLink className="h-3 w-3 opacity-70" />
                    </a>
                  </HealthTooltip>
                )}
              {studio.showYouTubeBtn && studio.youtubeUrl && (
                <HealthTooltip content="Open the Rick J Berube Art Studio YouTube channel.">
                  <a
                    href={studio.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open YouTube channel"
                    className="h-8 px-2.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/35 text-xs font-bold text-rose-200 inline-flex items-center gap-1"
                  >
                    <Youtube className="h-3.5 w-3.5 text-rose-400" /> YouTube
                  </a>
                </HealthTooltip>
              )}
              {!effectiveReadOnly && (
                <HealthTooltip content="Edit Studio header links and About text.">
                  <button
                    type="button"
                    onClick={() => openAdminSection("studio")}
                    aria-label="Studio header settings"
                    className="h-8 w-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </button>
                </HealthTooltip>
              )}
            </div>
          </div>

          {studio.showAboutCard && (
            <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
              <HealthTooltip content="Expand or collapse the About the Studio section.">
                <button
                  type="button"
                  onClick={() => setAboutExpanded((v) => !v)}
                  aria-expanded={aboutExpanded}
                  aria-label="Toggle About the Studio"
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-bold text-amber-200 hover:bg-white/[0.03] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 text-amber-400" />
                    {studio.aboutHeadline}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    {aboutExpanded ? "Hide" : "Show"}
                  </span>
                </button>
              </HealthTooltip>
              {aboutExpanded && (
                <div className="px-3 pb-3 pt-1 border-t border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300">
                  <p className="leading-relaxed">{studio.aboutText}</p>
                  <HealthTooltip content="Read the full About page on rjbart.netlify.app.">
                    <a
                      href={studio.aboutUrl || "https://rjbart.netlify.app/about"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-fuchsia-300 hover:text-fuchsia-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      Read Full About <ArrowRight className="h-3 w-3" />
                    </a>
                  </HealthTooltip>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* In Memory link card (Memories page, above tabs — link only, no iframe/proxy/password) */}
      {!isPaintings &&
        effective.memories.showMemorialCard &&
        isValidMemorialHttpsUrl(effective.memories.memorialUrl) && (
          <section
            aria-label={effective.memories.memorialTitle || "In Memory"}
            className="rounded-2xl bg-gradient-to-br from-[#211828] via-[#15121f] to-[#0f1320] border border-amber-400/30 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                <Heart className="h-5 w-5 text-amber-300" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black tracking-tight text-white font-serif">
                    {effective.memories.memorialTitle || "In Memory"}
                  </h2>
                </div>
                {effective.memories.memorialSubtitle?.trim() && (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {effective.memories.memorialSubtitle.trim()}
                  </p>
                )}
                <p className="text-[11px] text-amber-200/85 inline-flex items-center gap-1.5 flex-wrap">
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Password protected on my website. Ask Rick for the password.</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <HealthTooltip content="Opens the password-protected In Memory page on my website in a new tab.">
                <a
                  href={effective.memories.memorialUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={effective.memories.memorialButtonLabel || "Open In Memory page"}
                  className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow transition-colors"
                >
                  <span>{effective.memories.memorialButtonLabel || "Open In Memory page"}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              </HealthTooltip>
              {!effectiveReadOnly && (
                <HealthTooltip content="Edit In Memory card title, subtitle, URL, and visibility.">
                  <button
                    type="button"
                    onClick={() => openAdminSection("memories")}
                    aria-label="In Memory card settings"
                    className="h-9 w-9 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </button>
                </HealthTooltip>
              )}
            </div>
          </section>
        )}

      {/* View Tabs & Filters */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-slate-900 border border-white/10 p-1 gap-1 flex-wrap">
            {(
              isPaintings
                ? [
                    { id: "collections" as ViewMode, label: `Featured Playlists (${playlistCards.length})`, tip: "Browse painting playlists with cover thumbnails." },
                    { id: "showcase" as ViewMode, label: "All Videos", tip: "Browse all painting video thumbnails in a grid." },
                    { id: "timeline" as ViewMode, label: "Timeline", tip: "View paintings chronologically by date." },
                    { id: "slideshow" as ViewMode, label: "Slideshow", tip: "Watch slides automatically; videos play to the end by default." },
                  ]
                : [
                    { id: "showcase" as ViewMode, label: "Showcase", tip: "Browse all memory thumbnails in a grid." },
                    { id: "collections" as ViewMode, label: `Albums & Playlists (${playlistCards.length})`, tip: "Browse albums and playlists." },
                    { id: "timeline" as ViewMode, label: "Timeline", tip: "View memories chronologically by date." },
                    { id: "slideshow" as ViewMode, label: "Slideshow", tip: "Play a slideshow of memories with video playback control." },
                  ]
            ).map((t) => (
              <HealthTooltip key={t.id} content={t.tip}>
                <button
                  type="button"
                  onClick={() => {
                    if (t.id === "collections") setFilterCollection("")
                    if (t.id === "slideshow") {
                      if (effective.slideshow.startFrom === "random" && filteredItems.length > 0) {
                        goToSlide(Math.floor(Math.random() * filteredItems.length))
                      } else {
                        setPlayingId(null)
                      }
                    }
                    setView(t.id)
                  }}
                  aria-label={t.label}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    view === t.id ? "bg-fuchsia-600 text-white" : "text-slate-300 hover:bg-white/5"
                  }`}
                >
                  {t.label}
                </button>
              </HealthTooltip>
            ))}
          </div>

          {!effectiveReadOnly && selectedIds.length > 0 && (
            <HealthTooltip content="Permanently delete the checked items.">
              <button
                type="button"
                onClick={() => void handleBulkDelete()}
                aria-label={`Delete ${selectedIds.length} selected items`}
                className="h-8 px-3 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete ({selectedIds.length})
              </button>
            </HealthTooltip>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={view === "collections" ? "Search playlists or videos..." : "Search titles, playlists, tags..."}
              aria-label="Search gallery"
              title="Filter playlists and videos by keyword."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          </div>

          {view !== "collections" && (
            <HealthTooltip content="Filter videos by playlist or album.">
              <select
                value={filterCollection}
                onChange={(e) => {
                  setFilterCollection(e.target.value)
                  setSlideIdx(0)
                  setPlayingId(null)
                }}
                aria-label="Filter by playlist"
                className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              >
                <option value="">All playlists</option>
                {collectionNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </HealthTooltip>
          )}

          {!isPaintings && view !== "collections" && (
            <HealthTooltip content="Filter memories by media source.">
              <select
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                aria-label="Filter by source"
                className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              >
                <option value="">All sources</option>
                {effective.memories.enableYouTube && <option value="youtube">YouTube</option>}
                {effective.memories.enableDrive && <option value="drive">Google Drive</option>}
                {effective.memories.enablePhotos && <option value="photos">Google Photos</option>}
                {effective.memories.enableLinks && <option value="link">Link</option>}
              </select>
            </HealthTooltip>
          )}

          {years.length > 0 && view !== "collections" && (
            <HealthTooltip content="Filter items by year.">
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
            </HealthTooltip>
          )}

          {view !== "collections" && (
            <>
              <HealthTooltip content="Change how items are sorted.">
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
              </HealthTooltip>

              <HealthTooltip content="Show only items you starred on this device.">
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
              </HealthTooltip>
            </>
          )}
        </div>
      </div>

      {/* Continue Where You Left Off Banner (localStorage bookmark only) */}
      {effective.slideshow.rememberPosition && activePlaylistBookmark && filteredItems.length > 0 && view !== "collections" && (
        <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/30 px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs">
          <span className="text-emerald-200 font-semibold">
            Your place is remembered on this device (slide {Math.min(activePlaylistBookmark.index + 1, filteredItems.length)} of {filteredItems.length}).
          </span>
          <HealthTooltip content="Jump straight back to the slide you were watching last.">
            <button
              type="button"
              onClick={() => {
                const idx = filteredItems.findIndex((x) => x.id === activePlaylistBookmark.itemId)
                const targetIdx = idx >= 0 ? idx : Math.min(activePlaylistBookmark.index, filteredItems.length - 1)
                setView("slideshow")
                goToSlide(targetIdx)
              }}
              aria-label="Continue where you left off"
              className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Play className="h-3 w-3 fill-white" /> Continue where you left off
            </button>
          </HealthTooltip>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* VIEW: FEATURED PLAYLISTS / ALBUMS */}
      {view === "collections" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-fuchsia-400" />
              <h2 className="text-base sm:text-lg font-black font-serif text-white">
                {isPaintings ? "Featured Playlists" : "Playlists & Albums"}
              </h2>
              {!effectiveReadOnly && (
                <HealthTooltip content="Open Playlists & Collections admin settings.">
                  <button
                    type="button"
                    onClick={() => openAdminSection("playlists")}
                    aria-label="Playlists section settings"
                    className="h-7 w-7 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </button>
                </HealthTooltip>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
              <span>{playlistCards.length} {playlistCards.length === 1 ? "Playlist" : "Playlists"}</span>
              {!effectiveReadOnly && (
                <>
                  <HealthTooltip content="When OFF, keeps your manual titles, order, and cover thumbnail. When ON, overwrites them from YouTube and removes deleted videos.">
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label="Overwrite manual edits on sync"
                        checked={overwriteOnSync}
                        onChange={(e) => setOverwriteOnSync(e.target.checked)}
                        className="accent-fuchsia-500"
                      />
                      <span>Overwrite</span>
                    </label>
                  </HealthTooltip>
                  {collections.some((c) => Boolean(c.youtube_playlist_id)) && (
                    <HealthTooltip content="Fetch and update videos for every linked YouTube playlist.">
                      <button
                        type="button"
                        disabled={syncAllRunning || Boolean(syncingColId)}
                        onClick={() => void handleSyncAllPlaylists()}
                        aria-label="Sync all playlists from YouTube"
                        className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`h-3 w-3 ${syncAllRunning ? "animate-spin" : ""}`} />
                        <span>{syncAllRunning ? "Syncing..." : "Sync all playlists"}</span>
                      </button>
                    </HealthTooltip>
                  )}
                  <HealthTooltip content="Add a new playlist or album card.">
                    <button
                      type="button"
                      onClick={() => openEditPlaylist(null)}
                      aria-label="Add Playlist"
                      className="h-7 px-2.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add Playlist
                    </button>
                  </HealthTooltip>
                </>
              )}
            </div>
          </div>

          {!effectiveReadOnly && syncProgressText && (
            <div className="rounded-xl bg-slate-900/90 border border-emerald-500/30 px-3 py-2 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
              <span className="truncate">{syncProgressText}</span>
              {!syncAllRunning && !syncingColId && (
                <button
                  type="button"
                  onClick={() => setSyncProgressText("")}
                  aria-label="Dismiss sync status"
                  className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {loading && playlistCards.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading playlists...</div>
          ) : playlistCards.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-8 text-center space-y-2">
              <p className="text-sm font-bold text-slate-200">No playlists yet</p>
              <p className="text-xs text-slate-400">
                {effectiveReadOnly
                  ? "No playlists have been added yet."
                  : "Tap Add Playlist to create Floral, Wildlife, Watercolor Paintings, etc., then paste their YouTube playlist URL and tap Sync now."}
              </p>
            </div>
          ) : (
            <div className={`grid ${gridColsClass} gap-4`}>
              {playlistCards.map((card) => {
                const count = card.items.length
                return (
                  <div
                    key={card.id || card.name}
                    className="group rounded-2xl bg-[#14101d] border border-white/10 hover:border-fuchsia-400/50 overflow-hidden flex flex-col transition-all shadow-lg"
                  >
                    <HealthTooltip content={`Open ${card.name} to browse all ${count} videos.`}>
                      <button
                        type="button"
                        onClick={() => {
                          if (effective.video.playlistPlayMode === "embed" && card.youtube_playlist_id) {
                            setActivePlaylistId(card.youtube_playlist_id)
                            return
                          }
                          if (count > 0) {
                            setFilterCollection(card.name)
                            setView("showcase")
                            setVisibleCount(Math.max(effective.display.itemsPerPage || 24, count))
                          } else if (card.youtube_playlist_id) {
                            setActivePlaylistId(card.youtube_playlist_id)
                          } else {
                            setFilterCollection(card.name)
                            setView("showcase")
                          }
                        }}
                        aria-label={`Open ${card.name} playlist`}
                        className={`relative ${aspectClass} bg-slate-950 w-full overflow-hidden cursor-pointer text-left`}
                      >
                        {renderPlaylistCover(card)}

                        {effective.display.showCounts && (
                          <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-sm border border-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1.5">
                            <Layers className="h-3 w-3 text-amber-300" />
                            {count} {count === 1 ? "video" : "videos"}
                          </span>
                        )}

                        <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                          <span className="opacity-0 group-hover:opacity-100 transition-opacity px-3.5 py-1.5 rounded-full bg-fuchsia-600/90 text-white text-xs font-bold inline-flex items-center gap-1 shadow-lg">
                            Browse Playlist <ArrowRight className="h-3.5 w-3.5" />
                          </span>
                        </span>
                      </button>
                    </HealthTooltip>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <div>
                        <h3 className="text-base font-bold font-serif text-white truncate">{card.name}</h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {count > 0
                            ? `${count} ${count === 1 ? "video" : "videos"} in playlist`
                            : card.youtube_playlist_id
                              ? "YouTube playlist linked — tap Sync now"
                              : "No videos added yet"}
                        </p>
                        {!effectiveReadOnly && card.id && lastSyncedMap[card.id] && (
                          <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                            Last synced {new Date(lastSyncedMap[card.id]).toLocaleString()}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                        <HealthTooltip content={`Show all video thumbnails inside ${card.name}.`}>
                          <button
                            type="button"
                            onClick={() => {
                              setFilterCollection(card.name)
                              setView("showcase")
                              setVisibleCount(Math.max(effective.display.itemsPerPage || 24, count))
                            }}
                            aria-label={`View videos in ${card.name}`}
                            className="text-xs font-bold text-fuchsia-400 hover:text-fuchsia-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            View Videos <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>

                        <div className="flex items-center gap-1">
                          {!effectiveReadOnly && card.collectionRow?.youtube_playlist_id && (
                            <HealthTooltip content={`Sync ${card.name} videos from YouTube now.`}>
                              <button
                                type="button"
                                disabled={Boolean(syncingColId) || syncAllRunning}
                                onClick={() => void handleSyncSinglePlaylist(card.collectionRow!)}
                                aria-label={`Sync ${card.name} now`}
                                className="h-7 px-2 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/30 text-emerald-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw className={`h-3 w-3 ${syncingColId === card.collectionRow.id ? "animate-spin" : ""}`} />
                                <span>Sync now</span>
                              </button>
                            </HealthTooltip>
                          )}
                          {card.youtube_playlist_id && (
                            <HealthTooltip content="Play the entire YouTube playlist inside the embed player.">
                              <button
                                type="button"
                                onClick={() => setActivePlaylistId(card.youtube_playlist_id)}
                                aria-label={`Play ${card.name} YouTube playlist`}
                                className="p-1.5 rounded-lg bg-white/5 hover:bg-fuchsia-600/30 text-slate-300 hover:text-white cursor-pointer"
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                            </HealthTooltip>
                          )}
                          {!effectiveReadOnly && (
                            <>
                              <HealthTooltip content={`Add videos directly into ${card.name}.`}>
                                <button
                                  type="button"
                                  onClick={() => openImportForPlaylist(card.name)}
                                  aria-label={`Add videos to ${card.name}`}
                                  className="p-1.5 rounded-lg bg-white/5 hover:bg-blue-600/30 text-blue-300 cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </HealthTooltip>
                              <HealthTooltip content={`Edit ${card.name} name, YouTube playlist URL, or cover thumbnail.`}>
                                <button
                                  type="button"
                                  onClick={() => openEditPlaylist(card.collectionRow, card.name)}
                                  aria-label={`Edit ${card.name}`}
                                  className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-600/30 text-amber-300 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </HealthTooltip>
                              {card.collectionRow && (
                                <HealthTooltip content={`Delete ${card.name} playlist card.`}>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!user?.id || !card.collectionRow) return
                                      if (!window.confirm(`Delete playlist "${card.name}"? (Videos remain in All Videos)`)) return
                                      if (await deleteShowcaseCollection(user.id, card.collectionRow.id, page)) {
                                        setCollections((prev) => prev.filter((x) => x.id !== card.collectionRow!.id))
                                        toast.success("Playlist deleted")
                                      }
                                    }}
                                    aria-label={`Delete ${card.name}`}
                                    className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-950/70 text-rose-300 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </HealthTooltip>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW: SHOWCASE / PLAYLIST VIDEO THUMBNAIL GRID */}
      {view === "showcase" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {filterCollection ? (
              <div className="w-full rounded-xl bg-[#14101d] border border-fuchsia-500/30 p-3 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <HealthTooltip content="Return to the Featured Playlists grid.">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterCollection("")
                        setView("collections")
                      }}
                      aria-label="Back to All Playlists"
                      className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> All Playlists
                    </button>
                  </HealthTooltip>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-black font-serif text-white truncate">
                      {filterCollection}
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      {filteredItems.length} {filteredItems.length === 1 ? "video" : "videos"} shown
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {activePlaylistCard?.youtube_playlist_id && (
                    <HealthTooltip content="Play the full YouTube playlist in order.">
                      <button
                        type="button"
                        onClick={() => setActivePlaylistId(activePlaylistCard.youtube_playlist_id)}
                        className="h-8 px-3 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" /> Play Full Playlist
                      </button>
                    </HealthTooltip>
                  )}
                  {filteredItems.length > 0 && (
                    <HealthTooltip content="Watch this playlist as a slideshow.">
                      <button
                        type="button"
                        onClick={() => {
                          setView("slideshow")
                          goToSlide(0)
                        }}
                        className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Maximize2 className="h-3.5 w-3.5" /> Slideshow
                      </button>
                    </HealthTooltip>
                  )}
                  {!effectiveReadOnly && activePlaylistCard?.collectionRow?.youtube_playlist_id && (
                    <HealthTooltip content={`Sync ${filterCollection} videos from YouTube.`}>
                      <button
                        type="button"
                        disabled={Boolean(syncingColId) || syncAllRunning}
                        onClick={() => void handleSyncSinglePlaylist(activePlaylistCard.collectionRow!)}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${syncingColId === activePlaylistCard.collectionRow.id ? "animate-spin" : ""}`} />
                        <span>Sync now</span>
                      </button>
                    </HealthTooltip>
                  )}
                  {!effectiveReadOnly && (
                    <>
                      <HealthTooltip content={`Add videos to ${filterCollection}.`}>
                        <button
                          type="button"
                          onClick={() => openImportForPlaylist(filterCollection)}
                          className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Videos
                        </button>
                      </HealthTooltip>
                      <HealthTooltip content="Open Display grid settings.">
                        <button
                          type="button"
                          onClick={() => openAdminSection("display")}
                          aria-label="Display section settings"
                          className="h-8 w-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Settings className="h-3.5 w-3.5" />
                        </button>
                      </HealthTooltip>
                    </>
                  )}
                </div>
              </div>
            ) : (
              !effectiveReadOnly && (
                <div className="w-full flex items-center justify-end">
                  <HealthTooltip content="Open Display settings (columns, aspect ratio, thumbnail quality).">
                    <button
                      type="button"
                      onClick={() => openAdminSection("display")}
                      aria-label="Display section settings"
                      className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Settings className="h-3 w-3" /> Display Settings
                    </button>
                  </HealthTooltip>
                </div>
              )
            )}
          </div>

          {loading && items.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading gallery...</div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-8 text-center space-y-2">
              <p className="text-sm font-bold text-slate-200">
                {filterCollection ? `No videos in "${filterCollection}" yet` : "No items yet"}
              </p>
              <p className="text-xs text-slate-400">
                {effectiveReadOnly
                  ? "Nothing has been added here yet."
                  : "Tap Sync now or Add / Import to fill this gallery."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className={`grid ${gridColsClass} gap-3`}>
                {visibleItems.map((it, idx) => {
                  const isFav = favIds.includes(it.id)
                  const isSelected = selectedIds.includes(it.id)
                  const saved = getItemResume(it)
                  const pct =
                    saved && saved.duration > 0
                      ? Math.min(100, Math.max(4, Math.round((saved.seconds / saved.duration) * 100)))
                      : saved
                        ? 30
                        : 0

                  return (
                    <div
                      key={it.id}
                      className={`rounded-xl bg-slate-900/80 border overflow-hidden flex flex-col ${
                        isSelected ? "border-blue-400 ring-2 ring-blue-500/40" : "border-white/10"
                      }`}
                    >
                      <HealthTooltip content={saved ? `Resume "${it.title}" from ${formatPlaybackTime(saved.seconds)}.` : `Open "${it.title}" to watch.`}>
                        <button
                          type="button"
                          onClick={() => openLightboxAt(idx)}
                          aria-label={`Open ${it.title}`}
                          className={`relative ${aspectClass} bg-slate-950 w-full overflow-hidden group cursor-pointer`}
                        >
                          {renderFacadeThumb(it)}
                          <span className="absolute inset-0 bg-black/25 group-hover:bg-black/40 flex items-center justify-center transition-colors">
                            <span className="h-10 w-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center">
                              <Play className="h-4 w-4 text-white fill-white ml-0.5" />
                            </span>
                          </span>
                          {saved && (
                            <>
                              <span
                                title={`Saved on this device at ${formatPlaybackTime(saved.seconds)}`}
                                className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-emerald-600/90 text-white text-[10px] font-bold shadow"
                              >
                                Resume · {formatPlaybackTime(saved.seconds)}
                              </span>
                              <span className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                                <span className="block h-full bg-emerald-400" style={{ width: `${pct}%` }} />
                              </span>
                            </>
                          )}
                        </button>
                      </HealthTooltip>

                      <div className="p-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {effective.display.showTitles && (
                            <div className="text-xs font-bold text-slate-100 line-clamp-2">{it.title}</div>
                          )}
                          {effective.display.showDates && (
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              {it.collection || it.source}
                              {it.taken_at ? ` · ${it.taken_at}` : ""}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <HealthTooltip content={isFav ? "Remove from your local favorites." : "Save to your local favorites."}>
                            <button
                              type="button"
                              onClick={() => setFavIds(toggleLocalShowcaseFavorite(user?.id, it.id))}
                              aria-label={isFav ? `Unstar ${it.title}` : `Star ${it.title}`}
                              className="p-1 rounded hover:bg-white/10 cursor-pointer"
                            >
                              <Star className={`h-3.5 w-3.5 ${isFav ? "fill-amber-400 text-amber-400" : "text-slate-400"}`} />
                            </button>
                          </HealthTooltip>
                          {!effectiveReadOnly && (
                            <>
                              <HealthTooltip content="Edit title, playlist, date, or notes.">
                                <button
                                  type="button"
                                  onClick={() => openEditItemModal(it)}
                                  aria-label={`Edit ${it.title}`}
                                  className="p-1 rounded hover:bg-white/10 text-amber-300 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </HealthTooltip>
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
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {visibleCount < filteredItems.length && (
                <div className="flex justify-center">
                  <HealthTooltip content="Load more thumbnails into the grid.">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + (effective.display.itemsPerPage || 24))}
                      className="h-9 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Load more ({filteredItems.length - visibleCount} remaining)
                    </button>
                  </HealthTooltip>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW: TIMELINE */}
      {view === "timeline" && (
        <div className="space-y-2">
          {filteredItems.slice(0, visibleCount).map((it, idx) => (
            <div
              key={it.id}
              className="w-full rounded-xl bg-slate-900 border border-white/10 p-2.5 flex items-center gap-3 hover:bg-slate-800/80"
            >
              <button
                type="button"
                onClick={() => openLightboxAt(idx)}
                className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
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
              {!effectiveReadOnly && (
                <HealthTooltip content="Edit this item.">
                  <button
                    type="button"
                    onClick={() => openEditItemModal(it)}
                    aria-label={`Edit ${it.title}`}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </HealthTooltip>
              )}
            </div>
          ))}
        </div>
      )}

      {/* VIEW: SLIDESHOW / SHOWCASE (Video Playback Control + Resume + Live Gear + How It Works) */}
      {view === "slideshow" && (
        <div
          ref={slideContainerRef}
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null
          }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null) return
            const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current
            const diff = endX - touchStartXRef.current
            touchStartXRef.current = null
            if (Math.abs(diff) > 55) {
              if (diff < 0) advanceNextSlide()
              else advancePrevSlide()
            }
          }}
          className={`rounded-2xl bg-slate-950 border border-white/10 p-3 sm:p-5 space-y-3 ${
            slideFullscreen ? "min-h-[82vh]" : ""
          }`}
        >
          {/* Slideshow Control Bar */}
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            <div className="min-w-0 flex-1">
              {effective.slideshow.showTitles && (
                <div className="font-black text-slate-100 truncate">
                  {activeSlideItem ? `${slideIdx + 1} / ${filteredItems.length} · ${activeSlideItem.title}` : "Slideshow"}
                </div>
              )}
              {advancePolicy.statusHint && (
                <div className={`text-[11px] mt-0.5 ${ytError ? "text-rose-300" : slidePaused || ytStatus === "paused" ? "text-amber-300" : "text-slate-400"}`}>
                  {advancePolicy.statusHint}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <HealthTooltip content="Go to the previous slide immediately.">
                <button
                  type="button"
                  onClick={advancePrevSlide}
                  aria-label="Previous slide"
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </HealthTooltip>

              <HealthTooltip content={slidePaused ? "Resume automatic slide advance." : "Pause automatic advance (waits with no time limit)."}>
                <button
                  type="button"
                  onClick={() => setSlidePaused((p) => !p)}
                  aria-label={slidePaused ? "Resume slideshow" : "Pause slideshow"}
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {slidePaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  <span>{slidePaused ? "Play" : "Pause"}</span>
                </button>
              </HealthTooltip>

              {/* Next is ALWAYS enabled, never disabled while a video plays */}
              <HealthTooltip content="Move to the next slide immediately, even mid-video.">
                <button
                  type="button"
                  onClick={advanceNextSlide}
                  aria-label="Next slide"
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </HealthTooltip>

              {isSlideVideoPlaying && (
                <HealthTooltip content="Skip this video immediately and move to the next slide.">
                  <button
                    type="button"
                    onClick={advanceNextSlide}
                    aria-label="Skip video"
                    className="h-8 px-2.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" /> Skip video
                  </button>
                </HealthTooltip>
              )}

              <HealthTooltip content="Play slides in random order.">
                <button
                  type="button"
                  onClick={() => updateViewerPref({ shuffle: !effective.slideshow.shuffle })}
                  aria-pressed={effective.slideshow.shuffle}
                  aria-label="Toggle shuffle"
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    effective.slideshow.shuffle
                      ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                      : "bg-slate-800 border-slate-700"
                  }`}
                >
                  Shuffle
                </button>
              </HealthTooltip>

              <HealthTooltip content="Loop back to the first slide at the end.">
                <button
                  type="button"
                  onClick={() => updateViewerPref({ loop: !effective.slideshow.loop })}
                  aria-pressed={effective.slideshow.loop}
                  aria-label="Toggle loop"
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    effective.slideshow.loop
                      ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                      : "bg-slate-800 border-slate-700"
                  }`}
                >
                  Loop
                </button>
              </HealthTooltip>

              <HealthTooltip content="Toggle fullscreen Showcase mode.">
                <button
                  type="button"
                  onClick={() => {
                    if (document.fullscreenElement) {
                      document.exitFullscreen?.().catch(() => {})
                      setSlideFullscreen(false)
                    } else {
                      toggleFullscreenShowcase()
                    }
                  }}
                  aria-label="Toggle fullscreen"
                  className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </HealthTooltip>

              <HealthTooltip content="Change speed, transition, video behavior, or clear your saved progress.">
                <button
                  type="button"
                  onClick={() => {
                    setSlideHowItWorksOpen(false)
                    setSlideGearOpen((v) => !v)
                  }}
                  aria-expanded={slideGearOpen}
                  aria-label="Slideshow live settings"
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                    slideGearOpen
                      ? "bg-blue-600 border-blue-400 text-white"
                      : "bg-slate-800 border-slate-700 text-slate-200"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Options</span>
                </button>
              </HealthTooltip>

              <HealthTooltip content="How the slideshow works.">
                <button
                  type="button"
                  onClick={() => {
                    setSlideGearOpen(false)
                    setSlideHowItWorksOpen((v) => !v)
                  }}
                  aria-expanded={slideHowItWorksOpen}
                  aria-label="How the slideshow works"
                  className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>

              {!effectiveReadOnly && (
                <HealthTooltip content="Open Admin Slideshow defaults.">
                  <button
                    type="button"
                    onClick={() => openAdminSection("slideshow")}
                    aria-label="Admin Slideshow settings"
                    className="h-8 w-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </button>
                </HealthTooltip>
              )}
            </div>
          </div>

          {/* How the Slideshow Works Popover */}
          {slideHowItWorksOpen && (
            <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <strong className="text-blue-200">How the slideshow works</strong>
                <button
                  type="button"
                  onClick={() => setSlideHowItWorksOpen(false)}
                  aria-label="Close how slideshow works"
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-200">
                {SLIDESHOW_HOW_IT_WORKS_TIPS.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Live Slideshow Options Gear Panel (Viewer local overrides + Admin "Save as default for everyone") */}
          {slideGearOpen && (
            <div className="rounded-xl bg-slate-900 border border-slate-700 p-3 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <HealthTooltip content="Seconds per slide for picture or thumbnail slides (2–60s).">
                  <label className="space-y-1 block p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="flex items-center justify-between text-[11px]">
                      <span>Seconds per slide</span>
                      <input
                        type="number"
                        min={2}
                        max={60}
                        aria-label="Seconds per slide number"
                        value={effective.slideshow.secondsPerSlide}
                        onChange={(e) =>
                          updateViewerPref({
                            secondsPerSlide: Math.min(60, Math.max(2, Number(e.target.value) || 5)),
                          })
                        }
                        className="w-14 h-6 px-1.5 rounded bg-slate-900 border border-slate-700 text-white text-right"
                      />
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={60}
                      aria-label="Seconds per slide slider"
                      value={effective.slideshow.secondsPerSlide}
                      onChange={(e) => updateViewerPref({ secondsPerSlide: Number(e.target.value) })}
                      className="w-full accent-fuchsia-500"
                    />
                  </label>
                </HealthTooltip>

                <HealthTooltip content="Choose whether videos play to the end, skip after N seconds, or follow the picture timer.">
                  <label className="space-y-1 block p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <span className="text-[11px] block">Videos in slideshow</span>
                    <select
                      aria-label="When a slide is a video"
                      value={effective.slideshow.videoBehavior}
                      onChange={(e) => updateViewerPref({ videoBehavior: e.target.value as ShowcaseVideoBehavior })}
                      className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white text-[11px]"
                    >
                      <option value="finish">Play to the end (default)</option>
                      <option value="skip_after">Skip after {effective.slideshow.videoSkipSeconds}s</option>
                      <option value="timer">Use the timer ({effective.slideshow.secondsPerSlide}s)</option>
                    </select>
                  </label>
                </HealthTooltip>

                <HealthTooltip content="Slide transition style (disabled when Reduce Motion is enabled).">
                  <label className="space-y-1 block p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <span className="text-[11px] block">Transition</span>
                    <select
                      aria-label="Slide transition"
                      value={effective.slideshow.transition}
                      onChange={(e) => updateViewerPref({ transition: e.target.value as ShowcaseTransition })}
                      className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-700 text-white text-[11px]"
                    >
                      <option value="none">None</option>
                      <option value="fade">Fade</option>
                      <option value="slide">Slide</option>
                    </select>
                  </label>
                </HealthTooltip>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-800">
                <div className="flex items-center gap-3 flex-wrap text-[11px]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effective.slideshow.showTitles}
                      onChange={(e) => updateViewerPref({ showTitles: e.target.checked })}
                      className="accent-fuchsia-500"
                    />
                    <span>Show titles</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effective.slideshow.rememberPosition}
                      onChange={(e) => updateViewerPref({ rememberPosition: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    <span>Remember my place</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effective.slideshow.autoResume}
                      onChange={(e) => updateViewerPref({ autoResume: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    <span>Auto-resume</span>
                  </label>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <HealthTooltip content="Erase all saved video timestamps and bookmarks on this device.">
                    <button
                      type="button"
                      onClick={() => {
                        clearAllViewerResumeProgress(user?.id, page)
                        setResumeTick((t) => t + 1)
                        toast.success("Cleared your saved progress on this device")
                      }}
                      aria-label="Clear my saved progress"
                      className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Clear my saved progress
                    </button>
                  </HealthTooltip>

                  {!effectiveReadOnly && (
                    <HealthTooltip content="Save these slideshow settings as the default for all viewers.">
                      <button
                        type="button"
                        onClick={() => void handleSaveSlideshowAsAdminDefault()}
                        aria-label="Save as default for everyone"
                        className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="h-3 w-3" /> Save as default for everyone
                      </button>
                    </HealthTooltip>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Active Slide Stage */}
          {activeSlideItem ? (
            (() => {
              const saved = getItemResume(activeSlideItem)
              const animClass =
                activeTransition === "fade"
                  ? "animate-in fade-in duration-300"
                  : activeTransition === "slide"
                    ? "animate-in slide-in-from-right-4 duration-300"
                    : ""

              return (
                <div
                  key={`${activeSlideItem.id}-${slideTransitionKey}`}
                  className={`aspect-video max-h-[70vh] mx-auto rounded-xl overflow-hidden bg-black relative ${animClass}`}
                >
                  {playingId === activeSlideItem.id ? (
                    renderActivePlayer(activeSlideItem, true)
                  ) : (
                    <div className="w-full h-full relative group">
                      {renderFacadeThumb(activeSlideItem)}
                      <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-3 p-4">
                        {saved && saved.seconds >= 3 ? (
                          <div className="flex items-center gap-2 flex-wrap justify-center">
                            <HealthTooltip content={`Resume from ${formatPlaybackTime(saved.seconds)}.`}>
                              <button
                                type="button"
                                onClick={() => startPlayingItem(activeSlideItem, saved.seconds)}
                                aria-label={`Resume from ${formatPlaybackTime(saved.seconds)}`}
                                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
                              >
                                <Play className="h-4 w-4 fill-white" /> Resume from {formatPlaybackTime(saved.seconds)}
                              </button>
                            </HealthTooltip>
                            <HealthTooltip content="Start this video from the beginning.">
                              <button
                                type="button"
                                onClick={() => startPlayingItem(activeSlideItem, 0)}
                                aria-label="Start over"
                                className="h-10 px-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Start over
                              </button>
                            </HealthTooltip>
                          </div>
                        ) : (
                          <HealthTooltip content={`Play ${activeSlideItem.title}.`}>
                            <button
                              type="button"
                              onClick={() => startPlayingItem(activeSlideItem, effective.video.startTime || 0)}
                              aria-label={`Play ${activeSlideItem.title}`}
                              className="h-14 w-14 rounded-full bg-black/75 hover:bg-black/90 border border-white/40 flex items-center justify-center cursor-pointer"
                            >
                              <Play className="h-6 w-6 text-white fill-white ml-0.5" />
                            </button>
                          </HealthTooltip>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })()
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">No items to display.</div>
          )}
        </div>
      )}

      {/* LIGHTBOX MODAL (facade until tapped, with Resume / Start over + YouTubeApiPlayer) */}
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
              <div className="min-w-0">
                <h2 className="text-sm font-black truncate">{activeLightboxItem.title}</h2>
                {activeLightboxItem.collection && (
                  <div className="text-[10px] text-fuchsia-300">{activeLightboxItem.collection}</div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!effectiveReadOnly && (
                  <HealthTooltip content="Open Video setup admin settings.">
                    <button
                      type="button"
                      onClick={() => openAdminSection("video")}
                      aria-label="Video setup settings"
                      className="h-8 w-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Settings className="h-3.5 w-3.5" />
                    </button>
                  </HealthTooltip>
                )}
                <HealthTooltip content="Close video viewer.">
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
                </HealthTooltip>
              </div>
            </div>

            {(() => {
              const saved = getItemResume(activeLightboxItem)
              return (
                <div className="aspect-video bg-black rounded-xl overflow-hidden relative">
                  {playingId === activeLightboxItem.id ? (
                    renderActivePlayer(activeLightboxItem, false)
                  ) : (
                    <div className="w-full h-full relative group">
                      {renderFacadeThumb(activeLightboxItem)}
                      <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-3 p-4">
                        {saved && saved.seconds >= 3 ? (
                          <div className="flex items-center gap-2 flex-wrap justify-center">
                            <HealthTooltip content={`Resume watching from ${formatPlaybackTime(saved.seconds)}.`}>
                              <button
                                type="button"
                                onClick={() => startPlayingItem(activeLightboxItem, saved.seconds)}
                                aria-label={`Resume from ${formatPlaybackTime(saved.seconds)}`}
                                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
                              >
                                <Play className="h-4 w-4 fill-white" /> Resume from {formatPlaybackTime(saved.seconds)}
                              </button>
                            </HealthTooltip>
                            <HealthTooltip content="Start from the beginning.">
                              <button
                                type="button"
                                onClick={() => startPlayingItem(activeLightboxItem, 0)}
                                aria-label="Start over"
                                className="h-10 px-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Start over
                              </button>
                            </HealthTooltip>
                          </div>
                        ) : (
                          <HealthTooltip content={`Play ${activeLightboxItem.title}.`}>
                            <button
                              type="button"
                              onClick={() => startPlayingItem(activeLightboxItem, effective.video.startTime || 0)}
                              aria-label={`Play ${activeLightboxItem.title}`}
                              className="h-16 w-16 rounded-full bg-black/75 hover:bg-black/90 border border-white/40 flex items-center justify-center cursor-pointer"
                            >
                              <Play className="h-7 w-7 text-white fill-white ml-1" />
                            </button>
                          </HealthTooltip>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })()}

            <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="flex items-center gap-1.5">
                <HealthTooltip content="Previous item.">
                  <button
                    type="button"
                    onClick={() => {
                      setPlayingId(null)
                      setLightboxIdx((i) => (i === null ? null : (i - 1 + filteredItems.length) % filteredItems.length))
                    }}
                    aria-label="Previous item"
                    className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </button>
                </HealthTooltip>
                <HealthTooltip content="Next item.">
                  <button
                    type="button"
                    onClick={() => {
                      setPlayingId(null)
                      setLightboxIdx((i) => (i === null ? null : (i + 1) % filteredItems.length))
                    }}
                    aria-label="Next item"
                    className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </HealthTooltip>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {!effectiveReadOnly && (
                  <HealthTooltip content="Edit this item's title, playlist, date, or notes.">
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeLightboxItem
                        setLightboxIdx(null)
                        setPlayingId(null)
                        openEditItemModal(target)
                      }}
                      className="h-8 px-2.5 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 border border-amber-400/30 text-amber-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                  </HealthTooltip>
                )}
                <HealthTooltip content="Copy the video link to your clipboard.">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activeLightboxItem.url)
                      toast.success("Link copied")
                    }}
                    aria-label="Copy share link"
                    className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                </HealthTooltip>
                <HealthTooltip content="Open this video directly on YouTube in a new tab.">
                  <a
                    href={activeLightboxItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 font-bold text-white inline-flex items-center gap-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {activeLightboxItem.source === "youtube" ? "Open on YouTube" : "Open"}
                  </a>
                </HealthTooltip>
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
              <h3 className="text-sm font-black">YouTube Playlist Player</h3>
              <button type="button" onClick={() => setActivePlaylistId(null)} aria-label="Close playlist player" className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 inline-flex items-center justify-center cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video rounded-xl overflow-hidden bg-black">
              <iframe
                src={getYouTubePlaylistEmbedUrl(activePlaylistId, effective.video.nocookie)}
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

      {/* ADMIN ONLY: ADD / BULK IMPORT MODAL */}
      {importOpen && !effectiveReadOnly && (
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

            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="font-bold text-slate-300">Target Playlist / Album (optional)</span>
                <input
                  list="showcase-collections-list"
                  value={bulkTargetCollection}
                  onChange={(e) => setBulkTargetCollection(e.target.value)}
                  placeholder="e.g. Floral, Wildlife, Watercolor Paintings..."
                  className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                />
                <datalist id="showcase-collections-list">
                  {collectionNames.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>

              <label className="block font-bold text-slate-300">
                Bulk paste URLs or YouTube IDs (one per line, optional &quot;URL | Title&quot; or &quot;URL | Title | Playlist&quot;)
              </label>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={isPaintings ? "https://youtu.be/dQw4w9WgXcQ | Blue Poppies Oil Painting" : "https://drive.google.com/file/d/.../view | Family Trip"}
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

            <form onSubmit={handleManualAdd} className="space-y-2 pt-3 border-t border-slate-800">
              <div className="font-bold text-slate-300">Or add one item manually</div>
              <input required value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} placeholder="URL or YouTube ID *" className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} placeholder="Title" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                <input list="showcase-collections-list" value={manualCollection} onChange={(e) => setManualCollection(e.target.value)} placeholder="Playlist / Album" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} aria-label="Date taken" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
                <input value={manualTags} onChange={(e) => setManualTags(e.target.value)} placeholder="Tags (comma separated)" className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </div>
              <input value={manualNotes} onChange={(e) => setManualNotes(e.target.value)} placeholder="Notes (optional)" className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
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

      {/* ADMIN ONLY: EDIT ITEM MODAL */}
      {editingItem && !effectiveReadOnly && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Item"
          className="fixed inset-0 z-[235] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingItem(null)}
        >
          <form
            onSubmit={handleSaveEditItem}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3 text-xs text-white"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">Edit {isPaintings ? "Painting" : "Memory"}</h3>
              <button type="button" onClick={() => setEditingItem(null)} aria-label="Close edit modal" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-slate-400">Title *</span>
              <input required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">URL / YouTube ID *</span>
              <input required value={editUrl} onChange={(e) => setEditUrl(e.target.value)} className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-slate-400">Playlist / Album</span>
                <input list="showcase-collections-list" value={editCollection} onChange={(e) => setEditCollection(e.target.value)} className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-400">Date</span>
                <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-slate-400">Tags (comma separated)</span>
              <input value={editTags} onChange={(e) => setEditTags(e.target.value)} className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">Notes</span>
              <textarea rows={2} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 text-white" />
            </label>
            {!isPaintings && (
              <label className="block space-y-1">
                <span className="text-slate-400">Cover Image URL (optional)</span>
                <input value={editCover} onChange={(e) => setEditCover(e.target.value)} className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </label>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => void handleDeleteSingleItem(editingItem)}
                className="h-8 px-3 rounded-lg bg-rose-900/70 hover:bg-rose-800 text-rose-100 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditingItem(null)} className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={importing} className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-black cursor-pointer">
                  Save changes
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ADMIN ONLY: ADD / EDIT PLAYLIST MODAL */}
      {playlistModalOpen && !effectiveReadOnly && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingCol ? "Edit Playlist" : "Create Playlist"}
          className="fixed inset-0 z-[235] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPlaylistModalOpen(false)}
        >
          <form
            onSubmit={handleSavePlaylist}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-4 space-y-3 text-xs text-white"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">{editingCol ? "Edit Playlist / Album" : "New Playlist / Album"}</h3>
              <button type="button" onClick={() => setPlaylistModalOpen(false)} aria-label="Close playlist modal" className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-slate-400">Playlist / Album Name *</span>
              <input required value={playlistName} onChange={(e) => setPlaylistName(e.target.value)} placeholder="e.g. Floral, Wildlife, Watercolor Paintings" className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">Type</span>
              <select value={playlistKind} onChange={(e) => setPlaylistKind(e.target.value as ShowcaseCollectionKind)} className="w-full h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white">
                <option value="playlist">Playlist</option>
                <option value="album">Album</option>
                <option value="slideshow">Slideshow</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">YouTube Playlist URL or ID (paste URL — ID is extracted automatically)</span>
              <input value={playlistInput} onChange={(e) => setPlaylistInput(e.target.value)} placeholder="https://www.youtube.com/playlist?list=PL..." className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              {playlistInput.trim() && extractYouTubePlaylistId(playlistInput) && (
                <span className="text-[10px] text-emerald-300 block">
                  Extracted playlist ID: <code>{extractYouTubePlaylistId(playlistInput)}</code>
                </span>
              )}
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">Cover Thumbnail YouTube Video URL or ID (optional)</span>
              <input value={playlistCoverInput} onChange={(e) => setPlaylistCoverInput(e.target.value)} placeholder="Defaults to first video in this playlist" className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setPlaylistModalOpen(false)} className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="h-8 px-4 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 font-black cursor-pointer">
                {editingCol ? "Save Playlist" : "Create Playlist"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADMIN ONLY: SEPARATE SHOWCASE ADMIN SETTINGS POPUP WITH SECTION DEEP-LINKING */}
      {!effectiveReadOnly && (
        <ShowcaseAdminSettingsModal
          open={adminSettingsOpen}
          focusPage={page}
          initialSection={adminSettingsSection}
          playlistNames={collectionNames}
          onClose={() => setAdminSettingsOpen(false)}
        />
      )}

      <ShowcaseHelpPanel open={helpOpen} page={page} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
