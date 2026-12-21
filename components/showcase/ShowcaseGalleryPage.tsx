"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  FolderPlus,
  Globe,
  HelpCircle,
  Info,
  Layers,
  Mail,
  Maximize2,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Shuffle,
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
import {
  bulkInsertShowcaseItems,
  deleteShowcaseCollection,
  deleteShowcaseItems,
  detectShowcaseUrl,
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  fetchYouTubeTitlesBatch,
  getDrivePreviewUrl,
  getYouTubeEmbedUrl,
  getYouTubePlaylistEmbedUrl,
  getYouTubeThumbUrl,
  loadLocalShowcaseFavorites,
  loadPlaylistLastSyncedMap,
  loadShowcasePageData,
  loadShowcaseSettings,
  parsePastedShowcaseLines,
  parseShowcaseCsv,
  readCachedShowcase,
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
  type ShowcasePlayerSettings,
} from "@/lib/showcase-media"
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
  const [settings, setSettings] = useState<ShowcasePlayerSettings>(() => loadShowcaseSettings())

  // Paintings defaults to Featured Playlists view (matching Rick J Berube Art Studio)
  const [view, setView] = useState<ViewMode>(isPaintings ? "collections" : "showcase")
  const [search, setSearch] = useState("")
  const [filterCollection, setFilterCollection] = useState("")
  const [filterSource, setFilterSource] = useState("")
  const [filterYear, setFilterYear] = useState("")
  const [sortBy, setSortBy] = useState<SortMode>(isPaintings ? "newest" : "manual")
  const [visibleCount, setVisibleCount] = useState(24)
  const [aboutExpanded, setAboutExpanded] = useState(true)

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

  // Modals (Add/Import, Edit Item, Edit Playlist, Help, Admin Settings)
  const [helpOpen, setHelpOpen] = useState(false)
  const [adminSettingsOpen, setAdminSettingsOpen] = useState(false)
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
  const [overwriteOnSync, setOverwriteOnSync] = useState(false)

  useEffect(() => {
    const s = loadShowcaseSettings()
    setSettings(s)
    setVisibleCount(s.itemsPerPage || 24)
    setSlideLoop(s.slideshowLoop)
    setFavIds(loadLocalShowcaseFavorites(user?.id))
    setLastSyncedMap(loadPlaylistLastSyncedMap())

    const onSettingsChanged = (e: Event) => {
      const next = (e as CustomEvent<ShowcasePlayerSettings>).detail || loadShowcaseSettings()
      setSettings(next)
      setSlideLoop(next.slideshowLoop)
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

  const collectionNames = useMemo(() => {
    const set = new Set<string>()
    collections.forEach((c) => set.add(c.name))
    items.forEach((it) => {
      if (it.collection) set.add(it.collection)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [collections, items])

  // Unified playlist cards (explicit collections + any collection names inferred from items)
  const playlistCards = useMemo<PlaylistCardModel[]>(() => {
    const byName = new Map<string, PlaylistCardModel>()
    for (const c of collections) {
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
    const list = Array.from(byName.values())
    if (!q) return list
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.items.some((it) => it.title.toLowerCase().includes(q))
    )
  }, [collections, items, isPaintings, search])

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

  // Keyboard nav for lightbox & slideshow
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIdx(null)
        setPlayingId(null)
        setActivePlaylistId(null)
        setImportOpen(false)
        setEditingItem(null)
        setPlaylistModalOpen(false)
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
      settings.allowedDomains,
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
    const parsed = parseShowcaseCsv(text, page, existingDedupeSet, settings.allowedDomains)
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
    const det = detectShowcaseUrl(editUrl, settings.allowedDomains)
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
    setPlayingId(null)
    setLightboxIdx(idx)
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
    let workingItems = items

    for (let i = 0; i < syncable.length; i++) {
      const col = syncable[i]
      setSyncingColId(col.id)
      setSyncProgressText(`Syncing ${i + 1} / ${syncable.length}: ${col.name}...`)
      const res = await syncPlaylistFromYouTube({
        userId: user.id,
        page,
        collection: col,
        existingItems: workingItems,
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
    const nowText = new Date().toLocaleString()
    const summary = `Synced ${syncable.length - failed}/${syncable.length} playlists: +${totalAdded} added, ${totalUpdated} updated, ${totalRemoved} removed${failed > 0 ? ` (${failed} failed)` : ""} · Last synced ${nowText}`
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

  const renderFacadeThumb = (it: ShowcaseItem) => {
    if (it.source === "youtube" && it.source_id) {
      return (
        <img
          src={getYouTubeThumbUrl(it.source_id, settings.thumbQuality)}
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
    const coverVid = card.cover_video_id || firstYt?.source_id || null
    if (coverVid) {
      return (
        <img
          src={getYouTubeThumbUrl(coverVid, settings.thumbQuality)}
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
  const studio = settings.studio

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white p-3 sm:p-5 space-y-4 max-w-7xl mx-auto overflow-x-hidden">
      {/* Top Action Header */}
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
              {items.length}
            </span>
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
              <HealthTooltip content="Contact Rick J Berube Art Studio.">
                <a
                  href={studio.contactUrl || "https://rjbart.netlify.app/contact"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Mail className="h-3.5 w-3.5" /> Contact
                </a>
              </HealthTooltip>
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

          {!effectiveReadOnly && (
            <>
              <HealthTooltip content="Add URLs, paste a list, or import CSV.">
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
              <HealthTooltip content={`Open ${isPaintings ? "Paintings" : "Memories"} Admin Settings`}>
                <button
                  type="button"
                  onClick={() => setAdminSettingsOpen(true)}
                  aria-label={`${isPaintings ? "Paintings" : "Memories"} Admin Settings`}
                  title="Admin Settings"
                  className="h-8 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Admin Settings</span>
                </button>
              </HealthTooltip>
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
              <a
                href={studio.websiteUrl || "https://rjbart.netlify.app/"}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
              >
                <Globe className="h-3.5 w-3.5 text-amber-300" /> Studio Website
              </a>
              <a
                href={studio.galleryUrl || "https://rjbart.netlify.app/gallery"}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1"
              >
                Gallery <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
              <a
                href={studio.commissionsUrl || "https://rjbart.netlify.app/commissions"}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1"
              >
                Commissions &amp; Prints <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
              <a
                href={studio.contactUrl || "https://rjbart.netlify.app/contact"}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-lg bg-fuchsia-600/90 hover:bg-fuchsia-500 text-xs font-bold text-white inline-flex items-center gap-1.5"
              >
                <Mail className="h-3.5 w-3.5" /> Contact Studio
              </a>
              {studio.youtubeUrl && (
                <a
                  href={studio.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-2.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/35 text-xs font-bold text-rose-200 inline-flex items-center gap-1"
                >
                  <Youtube className="h-3.5 w-3.5 text-rose-400" /> YouTube
                </a>
              )}
            </div>
          </div>

          {studio.showAboutCard && (
            <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => setAboutExpanded((v) => !v)}
                aria-expanded={aboutExpanded}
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
              {aboutExpanded && (
                <div className="px-3 pb-3 pt-1 border-t border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300">
                  <p className="leading-relaxed">{studio.aboutText}</p>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={studio.aboutUrl || "https://rjbart.netlify.app/about"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-fuchsia-300 hover:text-fuchsia-200 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      Read Full About <ArrowRight className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* View Tabs & Filters */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-slate-900 border border-white/10 p-1 gap-1 flex-wrap">
            {(
              isPaintings
                ? [
                    { id: "collections" as ViewMode, label: `Featured Playlists (${playlistCards.length})` },
                    { id: "showcase" as ViewMode, label: "All Videos" },
                    { id: "timeline" as ViewMode, label: "Timeline" },
                    { id: "slideshow" as ViewMode, label: "Slideshow" },
                  ]
                : [
                    { id: "showcase" as ViewMode, label: "Showcase" },
                    { id: "collections" as ViewMode, label: `Albums & Playlists (${playlistCards.length})` },
                    { id: "timeline" as ViewMode, label: "Timeline" },
                    { id: "slideshow" as ViewMode, label: "Slideshow" },
                  ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (t.id === "collections") setFilterCollection("")
                  setView(t.id)
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  view === t.id ? "bg-fuchsia-600 text-white" : "text-slate-300 hover:bg-white/5"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {!effectiveReadOnly && selectedIds.length > 0 && (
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
              placeholder={view === "collections" ? "Search playlists or videos..." : "Search titles, playlists, tags..."}
              aria-label="Search gallery"
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          </div>

          {view !== "collections" && (
            <select
              value={filterCollection}
              onChange={(e) => setFilterCollection(e.target.value)}
              aria-label="Filter by playlist"
              className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            >
              <option value="">All playlists</option>
              {collectionNames.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )}

          {!isPaintings && view !== "collections" && (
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

          {years.length > 0 && view !== "collections" && (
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

          {view !== "collections" && (
            <>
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
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* VIEW: FEATURED PLAYLISTS / ALBUMS (with visual thumbnails matching Rick J Berube Art Studio) */}
      {view === "collections" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-fuchsia-400" />
              <h2 className="text-base sm:text-lg font-black font-serif text-white">
                {isPaintings ? "Featured Playlists" : "Playlists & Albums"}
              </h2>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
              <span>{playlistCards.length} {playlistCards.length === 1 ? "Playlist" : "Playlists"}</span>
              {!effectiveReadOnly && (
                <>
                  <HealthTooltip content="When OFF, keeps your manual titles, order, and cover thumbnail. When ON, overwrites them from YouTube and removes deleted videos.">
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={overwriteOnSync}
                        onChange={(e) => setOverwriteOnSync(e.target.checked)}
                        className="accent-fuchsia-500"
                      />
                      <span>Overwrite</span>
                    </label>
                  </HealthTooltip>
                  {collections.some((c) => Boolean(c.youtube_playlist_id)) && (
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
                  )}
                  <button
                    type="button"
                    onClick={() => openEditPlaylist(null)}
                    className="h-7 px-2.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" /> Add Playlist
                  </button>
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
                  : "Tap Add Playlist to create Floral, Wildlife, Watercolor Paintings, etc., then paste their YouTube video links."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {playlistCards.map((card) => {
                const count = card.items.length
                return (
                  <div
                    key={card.id || card.name}
                    className="group rounded-2xl bg-[#14101d] border border-white/10 hover:border-fuchsia-400/50 overflow-hidden flex flex-col transition-all shadow-lg"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (count > 0) {
                          setFilterCollection(card.name)
                          setView("showcase")
                          setVisibleCount(Math.max(settings.itemsPerPage || 24, count))
                        } else if (card.youtube_playlist_id) {
                          setActivePlaylistId(card.youtube_playlist_id)
                        } else {
                          setFilterCollection(card.name)
                          setView("showcase")
                        }
                      }}
                      aria-label={`Open ${card.name} playlist`}
                      className="relative aspect-video bg-slate-950 w-full overflow-hidden cursor-pointer text-left"
                    >
                      {renderPlaylistCover(card)}

                      {/* Top-right video count pill (matching screenshot) */}
                      <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-sm border border-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1.5">
                        <Layers className="h-3 w-3 text-amber-300" />
                        {count} {count === 1 ? "video" : "videos"}
                      </span>

                      {/* Center hover CTA */}
                      <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                        <span className="opacity-0 group-hover:opacity-100 transition-opacity px-3.5 py-1.5 rounded-full bg-fuchsia-600/90 text-white text-xs font-bold inline-flex items-center gap-1 shadow-lg">
                          Browse Playlist <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </span>
                    </button>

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
                        <button
                          type="button"
                          onClick={() => {
                            setFilterCollection(card.name)
                            setView("showcase")
                            setVisibleCount(Math.max(settings.itemsPerPage || 24, count))
                          }}
                          className="text-xs font-bold text-fuchsia-400 hover:text-fuchsia-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          View Videos <ArrowRight className="h-3.5 w-3.5" />
                        </button>

                        <div className="flex items-center gap-1">
                          {!effectiveReadOnly && card.collectionRow?.youtube_playlist_id && (
                            <HealthTooltip content={`Sync ${card.name} videos from YouTube`}>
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
                            <HealthTooltip content="Play full YouTube playlist">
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
                              <HealthTooltip content={`Add videos to ${card.name}`}>
                                <button
                                  type="button"
                                  onClick={() => openImportForPlaylist(card.name)}
                                  aria-label={`Add videos to ${card.name}`}
                                  className="p-1.5 rounded-lg bg-white/5 hover:bg-blue-600/30 text-blue-300 cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </HealthTooltip>
                              <HealthTooltip content={`Edit ${card.name} playlist`}>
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
                                <HealthTooltip content={`Delete ${card.name} playlist`}>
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
          {/* Active Playlist Header Banner (when browsing a specific playlist like Floral) */}
          {filterCollection && (
            <div className="rounded-xl bg-[#14101d] border border-fuchsia-500/30 p-3 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setFilterCollection("")
                    setView("collections")
                  }}
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> All Playlists
                </button>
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
                  <button
                    type="button"
                    onClick={() => setActivePlaylistId(activePlaylistCard.youtube_playlist_id)}
                    className="h-8 px-3 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" /> Play Full Playlist
                  </button>
                )}
                {filteredItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSlideIdx(0)
                      setView("slideshow")
                    }}
                    className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" /> Slideshow
                  </button>
                )}
                {!effectiveReadOnly && activePlaylistCard?.collectionRow?.youtube_playlist_id && (
                  <button
                    type="button"
                    disabled={Boolean(syncingColId) || syncAllRunning}
                    onClick={() => void handleSyncSinglePlaylist(activePlaylistCard.collectionRow!)}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncingColId === activePlaylistCard.collectionRow.id ? "animate-spin" : ""}`} />
                    <span>Sync now</span>
                  </button>
                )}
                {!effectiveReadOnly && (
                  <button
                    type="button"
                    onClick={() => openImportForPlaylist(filterCollection)}
                    className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Videos to {filterCollection}
                  </button>
                )}
              </div>
            </div>
          )}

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
                  : "Tap Add / Import to paste YouTube video URLs/IDs or import a CSV."}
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
                          {!effectiveReadOnly && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditItemModal(it)}
                                aria-label={`Edit ${it.title}`}
                                className="p-1 rounded hover:bg-white/10 text-amber-300 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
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
                onClick={() => {
                  setPlayingId(null)
                  setLightboxIdx(idx)
                }}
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
                <button
                  type="button"
                  onClick={() => openEditItemModal(it)}
                  aria-label={`Edit ${it.title}`}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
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
                  className="w-full h-full relative cursor-pointer group"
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
              <div className="min-w-0">
                <h2 className="text-sm font-black truncate">{activeLightboxItem.title}</h2>
                {activeLightboxItem.collection && (
                  <div className="text-[10px] text-fuchsia-300">{activeLightboxItem.collection}</div>
                )}
              </div>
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
                  className="w-full h-full relative cursor-pointer group"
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
                {!effectiveReadOnly && (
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
                )}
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
              <h3 className="text-sm font-black">YouTube Playlist Player</h3>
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

            {/* Bulk Paste */}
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

            {/* Single Manual Form */}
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

      {/* ADMIN ONLY: SEPARATE SHOWCASE ADMIN SETTINGS POPUP */}
      {!effectiveReadOnly && (
        <ShowcaseAdminSettingsModal
          open={adminSettingsOpen}
          focusPage={page}
          onClose={() => setAdminSettingsOpen(false)}
        />
      )}

      <ShowcaseHelpPanel open={helpOpen} page={page} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
